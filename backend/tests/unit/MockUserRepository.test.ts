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
