/** BE-204: ведомость МЭШ заменяет оценки троек «ученик, предмет, период», которые в ней есть. */
import { AdminImportMeshGradesUseCase } from "../../src/application/grades/AdminImportMeshGradesUseCase";
import { MockGradeRepository } from "../../src/infrastructure/database/memory/MockGradeRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { Grade } from "../../src/domain/entities/Grade";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";

const student = (id: string, firstName: string) =>
  new User(id, Email.create(`${id}@primakov.school`).value, Password.fromHash("x"), firstName, "Орлов", "STUDENT",
    new Date("2026-09-01T00:00:00.000Z"), undefined, true, undefined, undefined, false, undefined, "10А");

async function setup() {
  let now = "2026-10-01T09:00:00.000Z";
  const grades = new MockGradeRepository();
  const users = new MockUserRepository([student("std-1", "Андрей"), student("std-2", "Игорь")]);
  const useCase = new AdminImportMeshGradesUseCase(grades, users, () => new Date(now));
  return {
    grades,
    users,
    setNow: (value: string) => (now = value),
    run: async (...rows: string[]) => (await useCase.execute({ csvData: rows.join("\n") })).value,
    runFiltered: async (classFilter: string, ...rows: string[]) =>
      (await useCase.execute({ csvData: rows.join("\n"), classFilter })).value,
    /** «предмет|период|балл|вес» всех оценок ученика. */
    saved: async (id = "std-1") =>
      (await grades.findByStudentAndPeriod(id)).map((g) => `${g.subjectName}|${g.period}|${g.value}|${g.weight}`).sort(),
  };
}

const ALGEBRA = "10А;Орлов Андрей;Алгебра";

describe("Замена оценок при импорте МЭШ (BE-204)", () => {
  it("исправленная 3 → 5: старая удалена, неизменённая сохраняет id и дату", async () => {
    const { grades, run, saved, setNow } = await setup();
    await run(`${ALGEBRA};3 4;1 триместр`);
    const four = (await grades.findByStudentAndPeriod("std-1")).find((g) => g.value === 4);
    setNow("2026-10-08T09:00:00.000Z");

    const result = await run(`${ALGEBRA};5 4;1 триместр`);

    expect(result).toMatchObject({ importedGradesCount: 1, skippedGradesCount: 1, removedGradesCount: 1, errors: [] });
    expect(await saved()).toEqual(["Алгебра|1 триместр|4|1", "Алгебра|1 триместр|5|1"]);
    expect(await grades.findByStudentAndPeriod("std-1")).toContainEqual(four);
  });

  it("повтор того же файла: 0 добавлено, 0 удалено", async () => {
    const { run } = await setup();
    await run(`${ALGEBRA};5 5 4(1.5);1 триместр`);

    expect(await run(`${ALGEBRA};5 5 4(1.5);1 триместр`)).toMatchObject({
      importedGradesCount: 0, skippedGradesCount: 3, removedGradesCount: 0,
    });
  });

  it("не трогает другой предмет, период и ученика, которых нет в файле", async () => {
    const { run, saved } = await setup();
    await run(`${ALGEBRA};3;1 триместр`, `${ALGEBRA};2;2 триместр`, "10А;Орлов Андрей;Физика;3;1 триместр",
      "10А;Орлов Игорь;Алгебра;3;1 триместр");

    expect(await run(`${ALGEBRA};5;1 триместр`)).toMatchObject({ removedGradesCount: 1 });

    expect(await saved()).toEqual(["Алгебра|1 триместр|5|1", "Алгебра|2 триместр|2|1", "Физика|1 триместр|3|1"]);
    expect(await saved("std-2")).toEqual(["Алгебра|1 триместр|3|1"]);
  });

  it("строки одной тройки объединяются, написание предмета и периода не важно", async () => {
    const { run } = await setup();
    await run(`${ALGEBRA};5 4 3;1 триместр`);

    expect(await run("10-А;Орлов Андрей;алгебра;5;1  Триместр", `${ALGEBRA};4;1 триместр`)).toMatchObject({
      importedGradesCount: 0, skippedGradesCount: 2, removedGradesCount: 1,
    });
  });

  it.each([
    ["пустая ячейка", `${ALGEBRA};;1 триместр`],
    ["в ячейке нет оценок", `${ALGEBRA};н;1 триместр`],
    ["неверный вес", `${ALGEBRA};5(0);1 триместр`],
  ])("%s: тройка не меняется целиком, остальные импортируются", async (_name, badRow) => {
    const { run, saved } = await setup();
    await run(`${ALGEBRA};3 4;1 триместр`);

    const result = await run(badRow, `${ALGEBRA};5;1 триместр`, "10А;Орлов Андрей;Физика;5;1 триместр");

    expect(result).toMatchObject({ importedGradesCount: 1, removedGradesCount: 0 });
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0]).toMatch(/^Строка 1: /);
    expect(result.errors[1]).toMatch(/^Строка 2: .*другой строке/);
    expect(await saved()).toEqual(["Алгебра|1 триместр|3|1", "Алгебра|1 триместр|4|1", "Физика|1 триместр|5|1"]);
  });

  it("неоднозначная строка блокирует тройки всех подходящих учеников", async () => {
    const { users, run, saved } = await setup();
    await run(`${ALGEBRA};3;1 триместр`);
    await users.save(student("std-3", "Андрей Петрович"));

    const result = await run("10А;Орлов Андрей Петрович;Алгебра;4;1 триместр", `${ALGEBRA};5;1 триместр`);

    expect(result).toMatchObject({ importedGradesCount: 0, removedGradesCount: 0 });
    expect(await saved()).toEqual(["Алгебра|1 триместр|3|1"]);
  });

  it("оценки прошлого учебного года с тем же периодом не удаляются", async () => {
    const { run, saved, setNow } = await setup();
    await run(`${ALGEBRA};3;1 триместр`);
    setNow("2027-10-01T09:00:00.000Z");

    expect(await run(`${ALGEBRA};5;1 триместр`)).toMatchObject({ importedGradesCount: 1, removedGradesCount: 0 });
    expect(await saved()).toHaveLength(2);
  });

  it("оценка не из импорта с тем же баллом и весом остаётся, а не дублируется", async () => {
    const { grades, run } = await setup();
    const manual = new Grade("manual", "std-1", "subj-math", "Алгебра", 5, 1, "2026-09-20T09:00:00.000Z", "1 триместр", "Тема");
    await grades.saveBatch([manual]);

    expect(await run(`${ALGEBRA};5 4;1 триместр`)).toMatchObject({ importedGradesCount: 1, removedGradesCount: 0 });
    expect(await run(`${ALGEBRA};5 4;1 триместр`)).toMatchObject({ importedGradesCount: 0, removedGradesCount: 0 });
    expect(await grades.findByStudentAndPeriod("std-1")).toContainEqual(manual);
  });
});

describe("Неверно прочитанная строка не удаляет оценки (BE-204)", () => {
  const PHYSICS = "10А;Орлов Андрей;Физика";
  const HEADER = "Класс;ФИО;Предмет;Оценки;Период";

  it.each([
    ["2(1,5)", ["2|1.5"]],
    ['"5(1), 4(1.5); 3"', ["3|1", "4|1.5", "5|1"]],
    ["5,4", ["4|1", "5|1"]],
  ])("ячейка «%s» читается полностью", async (cell, expected) => {
    const { run, saved } = await setup();

    expect((await run(`${ALGEBRA};${cell};1 триместр`)).errors).toEqual([]);
    expect(await saved()).toEqual(expected.map((grade) => `Алгебра|1 триместр|${grade}`));
  });

  it.each(["5 н 4", "15", "545", "5 1", "5 4(1", "5(1.5.2)", "5(1)4(1)", "5 (2)", "5-", "2(1,5,3)"])(
    "лишнее в ячейке «%s» — ошибка строки, тройка не меняется",
    async (cell) => {
      const { run, saved } = await setup();
      await run(`${ALGEBRA};3;1 триместр`);

      const result = await run(`${ALGEBRA};${cell};1 триместр`);

      expect(result).toMatchObject({ importedGradesCount: 0, removedGradesCount: 0 });
      expect(result.errors).toHaveLength(1);
      expect(await saved()).toEqual(["Алгебра|1 триместр|3|1"]);
    }
  );

  it("разделитель один на файл: запятая в оценках и предмете не меняет колонки", async () => {
    const { run, saved } = await setup();

    const result = await run(HEADER, `${ALGEBRA};5,4;1 триместр`, "10А;Орлов Андрей;Музыка, пение;5;1 триместр");

    expect(result.errors).toEqual([]);
    expect(await saved()).toEqual(["Алгебра|1 триместр|4|1", "Алгебра|1 триместр|5|1", "Музыка, пение|1 триместр|5|1"]);
  });

  it("разделитель в кавычках не учитывается ни при выборе, ни при разборе", async () => {
    const { run, saved } = await setup();

    expect((await run('"Класс, литера";ФИО;Предмет;Оценки', `${ALGEBRA};"5;4"`)).errors).toEqual([]);
    expect(await saved()).toHaveLength(2);
    expect((await run("Класс,ФИО,Предмет,Оценки", '10А,Орлов Андрей,Физика,"5;4, 3"')).errors).toEqual([]);
    expect(await saved()).toHaveLength(5);
  });

  it.each([
    ["мало колонок", "10А;Орлов Андрей;Алгебра"],
    ["только класс и ФИО", "10А;Орлов Андрей"],
    ["пустой предмет", "10А;Орлов Андрей;;5;1 триместр"],
    ["длинный предмет", `10А;Орлов Андрей;${"а".repeat(256)};5;1 триместр`],
    ["длинный период", `${ALGEBRA};5;${"п".repeat(101)}`],
    ["незакрытая кавычка", `${ALGEBRA};"5 4;2 триместр`],
    ["оценки разрезаны разделителем", `${ALGEBRA};2(1;5);2 триместр`],
    ["оценки сдвинули период", `${ALGEBRA};5;4;2 триместр`],
    ["пустая ячейка среди оценок", `${ALGEBRA};5;;4`],
    ["пустая ячейка перед периодом", `${ALGEBRA};5;;2 триместр`],
    ["отметка «н» среди оценок", `${ALGEBRA};5;н;4;2 триместр`],
    ["вторая оценка на месте периода", `${ALGEBRA};5;4`],
    ["вторая оценка похожа на номер триместра", `${ALGEBRA};5;2`],
    ["отметка «н» на месте периода", `${ALGEBRA};5;н`],
    ["оценка с весом на месте периода", `${ALGEBRA};5;4(1.5)`],
  ])("%s: не меняется ни одна тройка этого ученика", async (_name, badRow) => {
    const { run, saved } = await setup();
    await run(`${ALGEBRA};3;2 триместр`, `${ALGEBRA};3;1 триместр`, `${PHYSICS};3;1 триместр`);
    const before = await saved();

    const result = await run(HEADER, badRow, `${ALGEBRA};5;2 триместр`, `${PHYSICS};5;1 триместр`,
      "10А;Орлов Игорь;Алгебра;5;1 триместр");

    expect(result).toMatchObject({ importedGradesCount: 1, removedGradesCount: 0 });
    expect(result.errors).toHaveLength(3);
    expect(await saved()).toEqual(before);
    expect(await saved("std-2")).toHaveLength(1);
  });

  it("неоднозначное ФИО без предмета блокирует всех подходящих учеников", async () => {
    const { users, run, saved } = await setup();
    await run(`${ALGEBRA};3;1 триместр`);
    await users.save(student("std-3", "Андрей Петрович"));

    await run("10А;Орлов Андрей Петрович;;4;1 триместр", `${ALGEBRA};5;1 триместр`);

    expect(await saved()).toEqual(["Алгебра|1 триместр|3|1"]);
  });

  it.each(["Итого", "Итого;;", "Итого;12;;;"])("посторонняя строка «%s» — запись в errors, импорт идёт", async (row) => {
    const { run } = await setup();

    const result = await run(HEADER, `${ALGEBRA};5;1 триместр`, row);

    expect(result.importedGradesCount).toBe(1);
    expect(result.errors).toHaveLength(1);
  });

  it("короткая строка другого класса при classFilter не даёт ошибок, своего — блокирует", async () => {
    const { runFiltered } = await setup();
    const rows = (group: string) => [`${group};Орлов Андрей;Алгебра`, `${ALGEBRA};5;1 триместр`];

    expect(await runFiltered("10-А", ...rows("11Б"))).toMatchObject({ importedGradesCount: 1, errors: [] });
    expect(await runFiltered("10-А", ...rows("10А"))).toMatchObject({ importedGradesCount: 0, removedGradesCount: 0 });
  });
});
