/**
 * BE-08: сервер не стартует в production, если у учётки остался демо-пароль.
 */
import { checkNoDemoPasswords, DEMO_PASSWORD_IN_PRODUCTION } from "../../src/application/auth/DemoPasswordGuard";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Result } from "../../src/shared/Result";
import { DEMO_PASSWORD_HASH } from "../../src/infrastructure/database/demo/demoPassword";

const DEMO_HASH = DEMO_PASSWORD_HASH;

function demoAdmin(isActive = true): User {
  return new User(
    "demo-admin",
    Email.create("admin@primakov.school").value!,
    Password.fromHash(DEMO_HASH),
    "Администратор",
    "Примаков",
    "ADMIN",
    new Date("2024-01-01T00:00:00Z"),
    undefined,
    isActive
  );
}

describe("checkNoDemoPasswords", () => {
  it("без DEMO_MODE и с демо-хешем у учётки — отказ", async () => {
    const repo = new MockUserRepository();
    await repo.save(demoAdmin());

    const result = await checkNoDemoPasswords(repo, false, DEMO_HASH);

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain(DEMO_PASSWORD_IN_PRODUCTION);
  });

  it("заблокированная учётка с демо-хешем тоже считается: её можно разблокировать", async () => {
    const repo = new MockUserRepository();
    await repo.save(demoAdmin(false));

    const result = await checkNoDemoPasswords(repo, false, DEMO_HASH);

    expect(result.isFailure).toBe(true);
  });

  it("без DEMO_MODE и без демо-хеша — старт разрешён", async () => {
    const result = await checkNoDemoPasswords(new MockUserRepository(), false, DEMO_HASH);

    expect(result.isSuccess).toBe(true);
  });

  it("удалённая учётка с демо-хешем не мешает старту", async () => {
    const repo = new MockUserRepository();
    const user = demoAdmin();
    user.softDelete();
    await repo.save(user);

    const result = await checkNoDemoPasswords(repo, false, DEMO_HASH);

    expect(result.isSuccess).toBe(true);
  });

  it("при DEMO_MODE=true старт разрешён, репозиторий не опрашивается", async () => {
    const repo = new MockUserRepository();
    await repo.save(demoAdmin());
    const count = jest.spyOn(repo, "countWithPasswordHash");

    const result = await checkNoDemoPasswords(repo, true, DEMO_HASH);

    expect(result.isSuccess).toBe(true);
    expect(count).not.toHaveBeenCalled();
  });

  it("ошибка репозитория — отказ (fail-closed)", async () => {
    const repo = new MockUserRepository();
    jest.spyOn(repo, "countWithPasswordHash").mockResolvedValue(Result.fail("db down"));

    const result = await checkNoDemoPasswords(repo, false, DEMO_HASH);

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain("db down");
  });
});
