/** BE-148: повторный импорт того же CSV не удваивает оценки, а новые оценки в обновлённой ведомости добавляются. */
import { AdminImportMeshGradesUseCase } from "../../src/application/grades/AdminImportMeshGradesUseCase";
import { MockGradeRepository } from "../../src/infrastructure/database/memory/MockGradeRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";

const student = (id: string, email: string, firstName: string) =>
  new User(id, Email.create(email).value, Password.fromHash("x"), firstName, "Орлов", "STUDENT", new Date(),
    undefined, true, undefined, undefined, false, undefined, "10А");

async function setup(now = () => new Date("2026-10-01T09:00:00.000Z")) {
  const grades = new MockGradeRepository();
  const users = new MockUserRepository();
  await users.save(student("std-1", "a.orlov@primakov.school", "Андрей"));
  await users.save(student("std-2", "i.orlov@primakov.school", "Игорь"));
  const useCase = new AdminImportMeshGradesUseCase(grades, users, now);
  const run = async (...rows: string[]) => {
    const result = await useCase.execute({ csvData: rows.join("\n") });
    return [result.value.importedGradesCount, result.value.skippedGradesCount];
  };
  const values = async (id = "std-1") => (await grades.findByStudentAndPeriod(id)).map((g) => g.value).sort();
  return { run, values };
}

describe("Повторный импорт МЭШ (BE-148)", () => {
  it("тот же CSV: ничего не добавлено, одинаковые оценки внутри строки сохранены", async () => {
    const { run, values } = await setup();
    const row = '10А;Орлов Андрей;Алгебра;5 5 4(2);1 триместр';

    expect(await run(row)).toEqual([3, 0]);
    expect(await run(row)).toEqual([0, 3]);
    expect(await values()).toEqual([4, 5, 5]);
  });

  it("обновлённая ведомость: добавляются только новые оценки", async () => {
    const { run, values } = await setup();
    await run("10А;Орлов Андрей;Алгебра;5 4;1 триместр");

    expect(await run("10А;Орлов Андрей;Алгебра;5 4 5 3;1 триместр")).toEqual([2, 2]);
    expect(await values()).toEqual([3, 4, 5, 5]);
  });

  it("регистр и пробелы в предмете и периоде, порядок строк и запись веса не важны", async () => {
    const { run } = await setup();
    await run("10А;Орлов Андрей;Алгебра;5;1 триместр", "10А;Орлов Андрей;Русский язык;4(1.5);1 триместр");

    expect(
      await run("10А;Орлов Андрей;русский  ЯЗЫК;4(1.50);1  Триместр", "10А;Орлов Андрей;алгебра;5(1.0);1 триместр")
    ).toEqual([0, 2]);
  });

  it("тот же период следующего учебного года — новые оценки; граница — 1 сентября по Москве", async () => {
    let now = "2026-10-01T09:00:00.000Z";
    const { run } = await setup(() => new Date(now));
    const row = "10А;Орлов Андрей;Алгебра;5;1 триместр";
    await run(row);

    now = "2027-08-31T20:59:59.000Z";
    expect(await run(row)).toEqual([0, 1]);
    now = "2027-08-31T21:00:00.000Z";
    expect(await run(row)).toEqual([1, 0]);
  });

  it("другой ученик, предмет, период или вес — другая оценка", async () => {
    const { run } = await setup();
    await run("10А;Орлов Андрей;Алгебра;5;1 триместр");

    expect(
      await run(
        "10А;Орлов Игорь;Алгебра;5;1 триместр",
        "10А;Орлов Андрей;Геометрия;5;1 триместр",
        "10А;Орлов Андрей;Алгебра;5;2 триместр",
        "10А;Орлов Андрей;Алгебра;5(2);1 триместр"
      )
    ).toEqual([4, 0]);
  });
});

describe("Повторный импорт с другим написанием класса (BE-186)", () => {
  it("та же ведомость с «10-А» вместо «10А» не удваивает оценки", async () => {
    const { run, values } = await setup();
    await run("10А;Орлов Андрей;Алгебра;5 4;1 триместр");

    expect(await run("10-А;Орлов Андрей;Алгебра;5 4;1 триместр")).toEqual([0, 2]);
    expect(await values()).toEqual([4, 5]);
  });
});
