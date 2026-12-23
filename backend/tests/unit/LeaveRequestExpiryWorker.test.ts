/** BE-219: просроченные заявки на выезд закрываются автоматически, решение пишется в аудит без ПДн. */
import {
  LEAVE_EXPIRY_BATCH,
  LeaveRequestExpiryWorker,
} from "../../src/application/boarding/LeaveRequestExpiryWorker";
import { LeaveStatus, WeekendLeaveRequest } from "../../src/domain/entities/WeekendLeaveRequest";
import { ClosedLeavesBatch } from "../../src/domain/repositories/IBoardingRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { Result } from "../../src/shared/Result";
import { STORAGE_FAILURE } from "../../src/shared/storageFailure";

const NOW = new Date("2026-10-03T12:00:00.000Z"); // 15:00 по Москве
const STUDENT_ID = "student-1";

const leave = (id: string, returnDate: string, status: LeaveStatus = "PENDING") =>
  new WeekendLeaveRequest(id, `${STUDENT_ID}-${id}`, "2026-10-01T16:00", returnDate, "PARENTS", status, true, NOW);

describe("LeaveRequestExpiryWorker (BE-219)", () => {
  let repo: MockBoardingRepository;
  let audit: MockAuditRepository;
  let worker: LeaveRequestExpiryWorker;
  let errorSpy: jest.SpyInstance;

  const statuses = async () =>
    Object.fromEntries((await repo.getLeaveRequests({ limit: 1000 })).map((l) => [l.id, l.status]));
  const records = async () => (await audit.getRecent({ action: "LEAVE_REQUEST_STATUS_CHANGED" })).value;

  beforeEach(() => {
    repo = new MockBoardingRepository();
    audit = new MockAuditRepository();
    worker = new LeaveRequestExpiryWorker(repo, audit, () => NOW);
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(async () => {
    await worker.stop();
    errorSpy.mockRestore();
  });

  it("закрывает только PENDING с прошедшим возвращением", async () => {
    await repo.createLeaveRequest(leave("ended", "2026-10-03T15:00"));
    await repo.createLeaveRequest(leave("active", "2026-10-03T15:01"));
    await repo.createLeaveRequest(leave("unparseable", "воскресенье"));
    await repo.createLeaveRequest(leave("approved", "2026-10-02", "APPROVED"));

    expect((await worker.tick()).value).toBe(1);

    expect(await statuses()).toEqual({
      ended: "REJECTED",
      active: "PENDING",
      unparseable: "PENDING",
      approved: "APPROVED",
    });
  });

  it("пишет в аудит системное решение без ученика и дат; повторный тик ничего не добавляет", async () => {
    await repo.createLeaveRequest(leave("ended", "2026-10-02"));

    await worker.tick();
    expect((await worker.tick()).value).toBe(0);

    const saved = await records();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      entity: "BOARDING",
      entityId: "ended",
      details: { from: "PENDING", to: "REJECTED", reason: "EXPIRED", source: "SYSTEM" },
    });
    expect(saved[0].userId ?? null).toBeNull();
    expect(JSON.stringify(saved[0])).not.toMatch(/student-1|2026-10-02/);
  });

  it("закрывает больше одной пачки за тик", async () => {
    for (let i = 0; i <= LEAVE_EXPIRY_BATCH; i++) await repo.createLeaveRequest(leave(`l${i}`, "2026-10-02"));

    expect((await worker.tick()).value).toBe(LEAVE_EXPIRY_BATCH + 1);

    expect(new Set(Object.values(await statuses()))).toEqual(new Set(["REJECTED"]));
  });

  it("пропущенные заблокированные заявки не прерывают тик и не берутся в нём повторно (BE-233)", async () => {
    const ids = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i}`);
    const allLocked = ids("locked", LEAVE_EXPIRY_BATCH);
    const close = jest
      .spyOn(repo, "closeEndedPendingLeaves")
      .mockResolvedValueOnce({ closedIds: [], skippedIds: allLocked })
      .mockResolvedValueOnce({ closedIds: ids("a", LEAVE_EXPIRY_BATCH - 1), skippedIds: ["busy"] })
      .mockResolvedValueOnce({ closedIds: ["last"], skippedIds: [] });

    expect((await worker.tick()).value).toBe(LEAVE_EXPIRY_BATCH);

    expect(close.mock.calls.map(([, , excluded]) => excluded)).toEqual([[], allLocked, [...allLocked, "busy"]]);
  });

  it("тики не перекрываются", async () => {
    let finish: (batch: ClosedLeavesBatch) => void = () => undefined;
    const close = jest
      .spyOn(repo, "closeEndedPendingLeaves")
      .mockReturnValue(new Promise<ClosedLeavesBatch>((resolve) => { finish = resolve; }));

    const first = worker.tick();
    expect((await worker.tick()).value).toBe(0);
    finish({ closedIds: [], skippedIds: [] });
    await first;

    expect(close).toHaveBeenCalledTimes(1);
  });

  it("сбой БД: тик не бросает, в логе нет строки таблицы, следующий тик работает", async () => {
    await repo.createLeaveRequest(leave("ended", "2026-10-02"));
    jest
      .spyOn(repo, "closeEndedPendingLeaves")
      .mockRejectedValueOnce(Object.assign(new Error("db down"), { detail: "Failing row contains (student-secret)" }));

    expect((await worker.tick()).error).toBe(STORAGE_FAILURE);
    expect(errorSpy).toHaveBeenCalled();
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("student-secret");

    expect((await worker.tick()).value).toBe(1);
  });

  it.each([
    ["ошибку", () => Promise.resolve(Result.fail<never>("audit down"))],
    ["исключение", () => Promise.reject(new Error("audit down"))],
  ])("журнал вернул %s: остальные записи пишутся, сбой виден в логе", async (_name, failure) => {
    await repo.createLeaveRequest(leave("a", "2026-10-02"));
    await repo.createLeaveRequest(leave("b", "2026-10-02"));
    const record = jest.spyOn(audit, "record").mockImplementationOnce(failure);

    expect((await worker.tick()).value).toBe(2);

    expect(record).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it("start выполняет тик сразу и по интервалу, stop останавливает", async () => {
    jest.useFakeTimers();
    try {
      const tick = jest.spyOn(worker, "tick").mockResolvedValue(Result.ok(0));
      worker.start(1000);
      worker.start(1000);
      expect(tick).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(2000);
      expect(tick).toHaveBeenCalledTimes(3);
      void worker.stop();
      jest.advanceTimersByTime(5000);
      expect(tick).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });

  it("stop ждёт записи идущего тика и не начинает новую пачку (BE-226)", async () => {
    for (let i = 0; i <= LEAVE_EXPIRY_BATCH; i++) await repo.createLeaveRequest(leave(`l${i}`, "2026-10-02"));
    let resume: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (resume = resolve));
    const save = audit.record.bind(audit);
    const record = jest.spyOn(audit, "record").mockImplementation(async (entry) => {
      await gate;
      return save(entry);
    });
    const close = jest.spyOn(repo, "closeEndedPendingLeaves");
    worker.start();

    let stopped = false;
    const stopping = Promise.resolve(worker.stop()).then(() => (stopped = true));
    await new Promise((resolve) => setImmediate(resolve));
    expect(stopped).toBe(false);

    resume();
    await stopping;

    expect(record).toHaveBeenCalledTimes(LEAVE_EXPIRY_BATCH);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("stop прерывает тик, в котором все заявки пачки пропущены (BE-241)", async () => {
    let finish: (batch: ClosedLeavesBatch) => void = () => undefined;
    const close = jest
      .spyOn(repo, "closeEndedPendingLeaves")
      .mockReturnValueOnce(new Promise<ClosedLeavesBatch>((resolve) => { finish = resolve; }))
      .mockResolvedValue({ closedIds: [], skippedIds: [] });
    worker.start();

    const stopping = worker.stop();
    finish({ closedIds: [], skippedIds: Array.from({ length: LEAVE_EXPIRY_BATCH }, (_, i) => `locked${i}`) });
    await stopping;

    expect(close).toHaveBeenCalledTimes(1);
  });

  it("после stop повторный start снова закрывает все пачки", async () => {
    await worker.stop();
    for (let i = 0; i <= LEAVE_EXPIRY_BATCH; i++) await repo.createLeaveRequest(leave(`l${i}`, "2026-10-02"));
    const tick = jest.spyOn(worker, "tick");

    worker.start();

    const result = (await tick.mock.results[0].value) as Result<number>;
    expect(result.value).toBe(LEAVE_EXPIRY_BATCH + 1);
  });
});
