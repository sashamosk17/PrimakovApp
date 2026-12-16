/**
 * BE-08, BE-59: сервер не стартует в production, если у учётки остался демо-пароль.
 */
import { hash } from "bcrypt";
import { checkNoDemoPasswords, DEMO_PASSWORD_IN_PRODUCTION } from "../../src/application/auth/DemoPasswordGuard";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Result } from "../../src/shared/Result";
import { DEMO_PASSWORD, DEMO_PASSWORD_HASH } from "../../src/infrastructure/database/demo/demoPassword";

function account(id = "demo-admin", passwordHash = DEMO_PASSWORD_HASH, isActive = true): User {
  return new User(
    id,
    Email.create(`${id}@primakov.school`).value!,
    Password.fromHash(passwordHash),
    "Администратор",
    "Примаков",
    "ADMIN",
    new Date("2024-01-01T00:00:00Z"),
    undefined,
    isActive
  );
}

async function repositoryWith(...users: User[]): Promise<MockUserRepository> {
  const repo = new MockUserRepository([]);
  for (const user of users) {
    await repo.save(user);
  }
  return repo;
}

describe("checkNoDemoPasswords", () => {
  it("без DEMO_MODE и с демо-хешем у учётки — отказ", async () => {
    const repo = await repositoryWith(account());

    const result = await checkNoDemoPasswords(repo, false, DEMO_PASSWORD);

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain(DEMO_PASSWORD_IN_PRODUCTION);
  });

  it.each(["$2b$", "$2a$", "$2y$"])("демо-пароль с другой солью и префиксом %s — отказ", async (prefix) => {
    const ownSaltHash = (await hash(DEMO_PASSWORD, 4)).replace("$2b$", () => prefix);
    const repo = await repositoryWith(account("demo-admin", ownSaltHash));

    const result = await checkNoDemoPasswords(repo, false, DEMO_PASSWORD);

    expect(result.isFailure).toBe(true);
  });

  it("считает только учётки с демо-паролем, в том числе с общим хешем", async () => {
    const repo = await repositoryWith(
      account("first"),
      account("second"),
      account("own", await hash("own-strong-password", 4)),
      account("disabled", "!disabled-demo-password")
    );

    const result = await checkNoDemoPasswords(repo, false, DEMO_PASSWORD);

    expect(result.error).toContain("(учёток: 2)");
  });

  it("заблокированная учётка с демо-паролем тоже считается: её можно разблокировать", async () => {
    const repo = await repositoryWith(account("demo-admin", DEMO_PASSWORD_HASH, false));

    const result = await checkNoDemoPasswords(repo, false, DEMO_PASSWORD);

    expect(result.isFailure).toBe(true);
  });

  it("без DEMO_MODE и без демо-пароля — старт разрешён", async () => {
    const result = await checkNoDemoPasswords(new MockUserRepository([]), false, DEMO_PASSWORD);

    expect(result.isSuccess).toBe(true);
  });

  it("удалённая учётка с демо-паролем не мешает старту", async () => {
    const user = account();
    user.softDelete();
    const repo = await repositoryWith(user);

    const result = await checkNoDemoPasswords(repo, false, DEMO_PASSWORD);

    expect(result.isSuccess).toBe(true);
  });

  it("при DEMO_MODE=true старт разрешён, репозиторий не опрашивается", async () => {
    const repo = await repositoryWith(account());
    const read = jest.spyOn(repo, "findPasswordHashes");

    const result = await checkNoDemoPasswords(repo, true, DEMO_PASSWORD);

    expect(result.isSuccess).toBe(true);
    expect(read).not.toHaveBeenCalled();
  });

  it("ошибка репозитория — отказ (fail-closed)", async () => {
    const repo = new MockUserRepository();
    jest.spyOn(repo, "findPasswordHashes").mockResolvedValue(Result.fail("db down"));

    const result = await checkNoDemoPasswords(repo, false, DEMO_PASSWORD);

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain("db down");
  });
});
