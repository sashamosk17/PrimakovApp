import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";

const makeUser = (id: string, createdAt: string): User =>
  new User(id, Email.create(`${id}@primakov.school`).value, Password.fromHash("hash"), "Имя", "Фамилия", "STUDENT", new Date(createdAt));

const OLD = "2026-01-01T10:00:00Z";
const NEW = "2026-03-01T10:00:00Z";

describe("MockUserRepository.findAll сортирует как Postgres: created_at DESC, id (BE-194)", () => {
  const inserted = () => [makeUser("c", OLD), makeUser("b", NEW), makeUser("d", "2026-02-01T10:00:00Z"), makeUser("a", OLD)];

  const idsOf = async (repo: MockUserRepository, page?: number, limit?: number): Promise<string[]> =>
    (await repo.findAll({ page, limit })).value.users.map((u) => u.id);

  it("новые учётки идут первыми, при равной дате — по id", async () => {
    await expect(idsOf(new MockUserRepository(inserted()))).resolves.toEqual(["b", "d", "a", "c"]);
  });

  it("сортирует до разбиения на страницы", async () => {
    const repo = new MockUserRepository(inserted());
    await expect(idsOf(repo, 1, 2)).resolves.toEqual(["b", "d"]);
    await expect(idsOf(repo, 2, 2)).resolves.toEqual(["a", "c"]);
  });

  it("не меняет порядок хранения", async () => {
    const repo = new MockUserRepository(inserted());
    await repo.findAll();
    const stored = (await repo.findByRole("STUDENT")).value.map((u) => u.id);
    expect(stored).toEqual(["c", "b", "d", "a"]);
  });
});

const named = (id: string, firstName: string, lastName: string): User =>
  new User(id, Email.create(`${id}@primakov.school`).value, Password.fromHash("hash"), firstName, lastName, "STUDENT", new Date(OLD));

describe("MockUserRepository.findAll ищет как Postgres: имя, фамилия, email (BE-224)", () => {
  const pupil = new User(
    "pupil", Email.create("pupil@primakov.school").value, Password.fromHash("hash"), "Иван", "Петров", "STUDENT",
    new Date(OLD), undefined, true, undefined, undefined, false, undefined, "10-А", "2010-04-12", "+7 (999) 111-22-33", "@nickname"
  );

  const found = async (search: string): Promise<string[]> =>
    (await new MockUserRepository([pupil]).findAll({ search })).value.users.map((u) => u.id);

  it.each(["ива", "ПЕТР", "PUPIL@", "primakov.school"])("находит по «%s»", async (search) => {
    await expect(found(search)).resolves.toEqual(["pupil"]);
  });

  it.each(["10-А", "111-22", "@nickname", "Иван Петров", "Петров Иван", "%", "_", "\\"])(
    "не находит по «%s»",
    async (search) => {
      await expect(found(search)).resolves.toEqual([]);
    }
  );

  it("% и _ ищет буквально", async () => {
    const repo = new MockUserRepository([named("a", "Имя_%", "Первый"), named("b", "Имя", "Второй")]);
    await expect(repo.findAll({ search: "_%" }).then((r) => r.value.users.map((u) => u.id))).resolves.toEqual(["a"]);
  });
});

describe("MockUserRepository.findByRole сортирует как Postgres: last_name, first_name (BE-224)", () => {
  it("по фамилии, при равной фамилии — по имени; порядок хранения не меняется", async () => {
    const repo = new MockUserRepository([
      named("1", "Борис", "Яковлев"),
      named("2", "Яна", "Антонова"),
      named("3", "Анна", "Антонова"),
      named("4", "Олег", "Ёлкин"),
    ]);

    const ids = (await repo.findByRole("STUDENT")).value.map((u) => u.id);

    expect(ids).toEqual(["3", "2", "4", "1"]);
    expect((await repo.findAll()).value.users.map((u) => u.id)).toEqual(["1", "2", "3", "4"]);
  });
});
