import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { AuditLogEntry } from "../../src/domain/repositories/IAuditRepository";
import { PurgeExpiredAuditLogsUseCase } from "../../src/application/audit/PurgeExpiredAuditLogsUseCase";
import { DataRetentionWorker } from "../../src/application/audit/DataRetentionWorker";
import { Result } from "../../src/shared/Result";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-09T12:00:00Z");

const entry = (id: string, ageDays: number): AuditLogEntry => ({
  id,
  userId: null,
  action: "LOGIN",
  entity: "USER",
  ipAddress: "10.0.0.1",
  createdAt: new Date(NOW.getTime() - ageDays * DAY),
});

const remainingIds = async (repo: MockAuditRepository) =>
  (await repo.getRecent({ limit: 1000 })).value.map((e) => e.id).sort();

describe("PurgeExpiredAuditLogsUseCase", () => {
  it("удаляет записи старше срока хранения и оставляет более свежие", async () => {
    const repo = new MockAuditRepository([
      entry("fresh", 1),
      entry("day-364", 364),
      entry("day-366", 366),
      entry("day-800", 800),
    ]);
    const useCase = new PurgeExpiredAuditLogsUseCase(repo, { retentionDays: 365, now: () => NOW });

    const result = await useCase.execute();

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBe(2);
    expect(await remainingIds(repo)).toEqual(["day-364", "fresh"]);
  });

  it("ничего не удаляет, если старых записей нет", async () => {
    const repo = new MockAuditRepository([entry("fresh", 10)]);
    const useCase = new PurgeExpiredAuditLogsUseCase(repo, { retentionDays: 365, now: () => NOW });

    const result = await useCase.execute();

    expect(result.value).toBe(0);
    expect(await remainingIds(repo)).toEqual(["fresh"]);
  });

  it("передаёт в репозиторий границу now − retentionDays", async () => {
    const repo = new MockAuditRepository();
    const spy = jest.spyOn(repo, "deleteOlderThan");
    const useCase = new PurgeExpiredAuditLogsUseCase(repo, { retentionDays: 30, now: () => NOW });

    await useCase.execute();

    expect(spy).toHaveBeenCalledWith(new Date(NOW.getTime() - 30 * DAY));
  });

  it("возвращает ошибку репозитория как Result.fail", async () => {
    const repo = new MockAuditRepository();
    jest.spyOn(repo, "deleteOlderThan").mockResolvedValue(Result.fail("db down"));
    const useCase = new PurgeExpiredAuditLogsUseCase(repo, { retentionDays: 365, now: () => NOW });

    const result = await useCase.execute();

    expect(result.isFailure).toBe(true);
    expect(result.error).toBe("db down");
  });

  it.each([0, -1, 1.5, NaN])("отказывается от некорректного срока %p", (days) => {
    const repo = new MockAuditRepository();

    expect(() => new PurgeExpiredAuditLogsUseCase(repo, { retentionDays: days })).toThrow();
  });
});

describe("DataRetentionWorker", () => {
  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("выполняет все задачи очистки и возвращает число удалённых по каждой", async () => {
    const repo = new MockAuditRepository([entry("old", 400), entry("fresh", 1)]);
    const worker = new DataRetentionWorker([
      { name: "audit_logs", execute: () => new PurgeExpiredAuditLogsUseCase(repo, { retentionDays: 365, now: () => NOW }).execute() },
    ]);

    const report = await worker.tick();

    expect(report).toEqual({ audit_logs: 1 });
    expect(await remainingIds(repo)).toEqual(["fresh"]);
  });

  it("ошибка одной задачи не останавливает остальные", async () => {
    const second = jest.fn().mockResolvedValue(Result.ok(3));
    const worker = new DataRetentionWorker([
      { name: "broken", execute: async () => Result.fail<number>("db down") },
      { name: "second", execute: second },
    ]);

    const report = await worker.tick();

    expect(second).toHaveBeenCalled();
    expect(report).toEqual({ broken: "db down", second: 3 });
    expect(console.error).toHaveBeenCalled();
  });

  it("запускается сразу при старте, затем по интервалу, и останавливается в stop()", async () => {
    jest.useFakeTimers();
    const execute = jest.fn().mockResolvedValue(Result.ok(0));
    const worker = new DataRetentionWorker([{ name: "audit_logs", execute }]);

    worker.start(1000);
    await Promise.resolve();
    expect(execute).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(1000);
    expect(execute).toHaveBeenCalledTimes(2);

    worker.stop();
    await jest.advanceTimersByTimeAsync(5000);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("не запускает новый тик, пока идёт предыдущий", async () => {
    let release: () => void = () => undefined;
    const execute = jest.fn(
      () => new Promise<Result<number>>((resolve) => { release = () => resolve(Result.ok(0)); })
    );
    const worker = new DataRetentionWorker([{ name: "audit_logs", execute }]);

    const first = worker.tick();
    const second = await worker.tick();
    release();
    await first;

    expect(execute).toHaveBeenCalledTimes(1);
    expect(second).toEqual({});
  });
});
