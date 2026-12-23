import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { PurgeDeletedUsersUseCase } from "../../src/application/user/PurgeDeletedUsersUseCase";
import { DataRetentionWorker } from "../../src/application/audit/DataRetentionWorker";
import { Result } from "../../src/shared/Result";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-09T12:00:00Z");

const user = (id: string, deletedAgeDays?: number): User =>
  new User(
    id,
    Email.create(`${id}@primakov.school`).value!,
    Password.fromHash("$2b$10$abcdefghijklmnopqrstuuJ3J0k4mY9k1oWvQ6c0b3Qv8bS4vY5Zq"),
    "Имя",
    "Фамилия",
    "STUDENT",
    new Date("2025-01-01T00:00:00Z"),
    undefined,
    deletedAgeDays === undefined,
    undefined,
    undefined,
    false,
    deletedAgeDays === undefined ? undefined : new Date(NOW.getTime() - deletedAgeDays * DAY)
  );

const repoWith = async (...users: User[]) => {
  const repo = new MockUserRepository();
  for (const u of users) await repo.save(u);
  return repo;
};

describe("PurgeDeletedUsersUseCase", () => {
  it("удаляет физически только удалённых дольше срока: 29 дней остаётся, 31 удалён", async () => {
    const repo = await repoWith(user("day-29", 29), user("day-31", 31), user("active"));
    const useCase = new PurgeDeletedUsersUseCase(repo, { retentionDays: 30, now: () => NOW });

    const result = await useCase.execute();

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBe(1);
    // 29-дневный ещё лежит в хранилище: через 2 дня его удалит следующий прогон
    const later = new PurgeDeletedUsersUseCase(repo, { retentionDays: 30, now: () => new Date(NOW.getTime() + 2 * DAY) });
    expect((await later.execute()).value).toBe(1);
    expect((await repo.findById("active")).value?.id).toBe("active");
  });

  it("не трогает неудалённых пользователей, даже созданных давно", async () => {
    const repo = await repoWith(user("old-active"));
    const useCase = new PurgeDeletedUsersUseCase(repo, { retentionDays: 30, now: () => NOW });

    const result = await useCase.execute();

    expect(result.value).toBe(0);
    expect((await repo.findById("old-active")).value).not.toBeNull();
  });

  it("передаёт в репозиторий границу now − retentionDays", async () => {
    const repo = new MockUserRepository();
    const spy = jest.spyOn(repo, "purgeDeletedBefore");
    const useCase = new PurgeDeletedUsersUseCase(repo, { retentionDays: 30, now: () => NOW });

    await useCase.execute();

    expect(spy).toHaveBeenCalledWith(new Date(NOW.getTime() - 30 * DAY));
  });

  it("возвращает ошибку репозитория как Result.fail", async () => {
    const repo = new MockUserRepository();
    jest.spyOn(repo, "purgeDeletedBefore").mockResolvedValue(Result.fail("db down"));
    const useCase = new PurgeDeletedUsersUseCase(repo, { retentionDays: 30, now: () => NOW });

    const result = await useCase.execute();

    expect(result.isFailure).toBe(true);
    expect(result.error).toBe("db down");
  });

  it.each([0, -1, 1.5, NaN])("отказывается от некорректного срока %p", (days) => {
    expect(() => new PurgeDeletedUsersUseCase(new MockUserRepository(), { retentionDays: days })).toThrow();
  });

  it("работает задачей DataRetentionWorker", async () => {
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    const repo = await repoWith(user("gone", 45));
    const useCase = new PurgeDeletedUsersUseCase(repo, { retentionDays: 30, now: () => NOW });
    const worker = new DataRetentionWorker([{ name: "deleted_users", execute: () => useCase.execute() }]);

    const report = await worker.tick();

    expect(report).toEqual({ deleted_users: 1 });
    jest.restoreAllMocks();
  });
});

describe("MockUserRepository: удалённая учётка (BE-101)", () => {
  it("save удалённой учётки — Result.fail, профиль не меняется", async () => {
    const repo = await repoWith(user("gone"));
    await repo.delete("gone");
    const edited = user("gone");
    edited.firstName = "Призрак";

    const result = await repo.save(edited);

    expect(result.isFailure).toBe(true);
    expect((await repo.findById("gone")).value).toBeNull();
    expect((await repo.purgeDeletedBefore(new Date("2100-01-01"))).value).toBe(1);
  });

  it("повторное удаление — Result.fail", async () => {
    const repo = await repoWith(user("twice"));
    await repo.delete("twice");

    expect((await repo.delete("twice")).isFailure).toBe(true);
  });
});
