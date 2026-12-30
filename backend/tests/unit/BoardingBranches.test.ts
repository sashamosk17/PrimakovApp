import { BoardingCheckInUseCase } from "../../src/application/boarding/BoardingCheckInUseCase";
import { CreateWeekendLeaveRequestUseCase } from "../../src/application/boarding/CreateWeekendLeaveRequestUseCase";
import { GetBoardingRosterUseCase } from "../../src/application/boarding/GetBoardingRosterUseCase";
import { GetStudentBoardingStatusUseCase } from "../../src/application/boarding/GetStudentBoardingStatusUseCase";
import { UpdateLeaveRequestStatusUseCase } from "../../src/application/boarding/UpdateLeaveRequestStatusUseCase";
import { BoardingCurfewWorker } from "../../src/application/boarding/BoardingCurfewWorker";
import { BoardingRosterItem, IBoardingRepository } from "../../src/domain/repositories/IBoardingRepository";
import { IAuditRepository } from "../../src/domain/repositories/IAuditRepository";
import { LeaveTransportType } from "../../src/domain/entities/WeekendLeaveRequest";
import { Result } from "../../src/shared/Result";
import { STORAGE_FAILURE } from "../../src/shared/storageFailure";

// Branch coverage for application/boarding (BE-42): validation, error and edge paths.

const stubRepo = (overrides: Partial<IBoardingRepository> = {}): IBoardingRepository => ({
  checkIn: jest.fn().mockResolvedValue(undefined),
  getStudentStatus: jest.fn().mockResolvedValue({}),
  createLeaveRequest: jest.fn().mockResolvedValue("CREATED"),
  getLeaveRequests: jest.fn().mockResolvedValue([]),
  getStudentLeaveRequests: jest.fn().mockResolvedValue([]),
  findLeaveRequestsByIds: jest.fn().mockResolvedValue([]),
  updateLeaveRequestStatus: jest.fn().mockResolvedValue("UPDATED"),
  closeEndedPendingLeaves: jest.fn().mockResolvedValue({ closedIds: [], skippedIds: [] }),
  getBoardingRoster: jest.fn().mockResolvedValue([]),
  getStudentNames: jest.fn().mockResolvedValue(new Map()),
  findUnnotifiedDecisions: jest.fn().mockResolvedValue([]),
  markDecisionsNotified: jest.fn().mockResolvedValue(undefined),
  addDepartureMark: jest.fn().mockResolvedValue(null),
  findDepartures: jest.fn().mockResolvedValue([]),
  ...overrides,
});

const rejectWith = (error: unknown) => jest.fn().mockRejectedValue(error);

const rosterItem = (studentId: string, status: string, hasActiveLeave = false): BoardingRosterItem => ({
  studentId,
  studentName: "Student",
  groupName: "10A",
  status,
  hasActiveLeave,
});

/** Remembers the ids of successful writes, as the real audit log does. */
const auditStub = (record: IAuditRepository["record"]): IAuditRepository => {
  const written: string[] = [];
  return {
    record: async (entry: Parameters<IAuditRepository["record"]>[0]) => {
      const result = await record(entry);
      if (result.isSuccess) written.push(entry.entityId!);
      return result;
    },
    getEntityIdsSince: async () => Result.ok([...written]),
  } as unknown as IAuditRepository;
};

// 23:00 MSK on 2026-12-08 (Moscow is UTC+3 all year)
const IN_CURFEW = new Date("2026-12-08T20:00:00Z");
// 12:00 MSK
const OUT_OF_CURFEW = new Date("2026-12-08T09:00:00Z");

/** В лог идёт текст ошибки, а не сам объект (BE-205, BE-231). */
const loggedCause = (error: unknown): unknown =>
  expect.stringContaining(error instanceof Error ? error.message : error === null ? "null" : "Non-Error object thrown");

describe("BoardingCheckInUseCase branches", () => {
  afterEach(() => jest.useRealTimers());

  it("fails without studentId and does not touch the repository", async () => {
    const repo = stubRepo();

    const result = await new BoardingCheckInUseCase(repo).execute({ studentId: "" });

    expect(result.isFailure).toBe(true);
    expect(result.error).toBe("Student ID is required");
    expect(repo.checkIn).not.toHaveBeenCalled();
  });

  it.each([
    [new Date("2026-12-08T20:00:00+03:00"), "PRESENT"],
    [new Date("2026-12-08T22:00:00+03:00"), "LATE"],
    [new Date("2026-12-09T05:59:00+03:00"), "LATE"],
    [new Date("2026-12-09T06:00:00+03:00"), "PRESENT"],
  ])("check-in at %s (Moscow time) gets status %s", async (at, expected) => {
    jest.useFakeTimers().setSystemTime(at);

    const result = await new BoardingCheckInUseCase(stubRepo()).execute({ studentId: "s1" });

    expect(result.value?.status).toBe(expected);
  });

  it("uses the default location note when notes are absent and keeps given notes", async () => {
    const useCase = new BoardingCheckInUseCase(stubRepo());

    const withDefault = await useCase.execute({ studentId: "s1" });
    const withNotes = await useCase.execute({ studentId: "s1", notes: "Корпус 2" });

    expect(withDefault.value?.notes).toBe("Кампус Раздоры");
    expect(withNotes.value?.notes).toBe("Корпус 2");
  });

  it.each([new Error("db down"), {}])("hides the repository error and logs it %#", async (error) => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const repo = stubRepo({ checkIn: rejectWith(error) });

    const result = await new BoardingCheckInUseCase(repo).execute({ studentId: "s1" });

    expect(result.error).toBe(STORAGE_FAILURE);
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), loggedCause(error));
    consoleError.mockRestore();
  });
});

describe("CreateWeekendLeaveRequestUseCase branches", () => {
  const leaveNow = () => new Date("2026-12-01T09:00:00Z");
  const valid = {
    studentId: "s1",
    departureDate: "2026-12-12",
    returnDate: "2026-12-13",
    transportType: "SHUTTLE" as LeaveTransportType,
  };

  it.each([
    [{ ...valid, studentId: "" }, "Student ID is required"],
    [{ ...valid, departureDate: "" }, "Departure date and return date are required"],
    [{ ...valid, returnDate: "" }, "Departure date and return date are required"],
    [{ ...valid, transportType: "PLANE" as LeaveTransportType }, "Invalid transport type: PLANE"],
  ])("rejects invalid input %#", async (dto, message) => {
    const repo = stubRepo();

    const result = await new CreateWeekendLeaveRequestUseCase(repo, leaveNow).execute(dto);

    expect(result.error).toBe(message);
    expect(repo.createLeaveRequest).not.toHaveBeenCalled();
  });

  it("creates a PENDING request with guardianConfirmed=false by default", async () => {
    const repo = stubRepo();

    const result = await new CreateWeekendLeaveRequestUseCase(repo, leaveNow).execute(valid);

    expect(result.value?.status).toBe("PENDING");
    expect(result.value?.guardianConfirmed).toBe(false);
    expect(repo.createLeaveRequest).toHaveBeenCalledWith(result.value);
  });

  it("keeps guardianConfirmed=true when given", async () => {
    const result = await new CreateWeekendLeaveRequestUseCase(stubRepo(), leaveNow).execute({
      ...valid,
      guardianConfirmed: true,
    });

    expect(result.value?.guardianConfirmed).toBe(true);
  });

  it.each([new Error("insert failed"), {}])("hides the repository error and logs it %#", async (error) => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const repo = stubRepo({ createLeaveRequest: rejectWith(error) });

    const result = await new CreateWeekendLeaveRequestUseCase(repo, leaveNow).execute(valid);

    expect(result.error).toBe(STORAGE_FAILURE);
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), loggedCause(error));
    consoleError.mockRestore();
  });
});

describe("GetBoardingRosterUseCase branches", () => {
  it("during curfew asks for check-ins since 20:00 Moscow time and returns the roster", async () => {
    const roster = [rosterItem("s1", "PRESENT")];
    const repo = stubRepo({ getBoardingRoster: jest.fn().mockResolvedValue(roster) });

    const result = await new GetBoardingRosterUseCase(repo, () => IN_CURFEW).execute();

    expect(repo.getBoardingRoster).toHaveBeenCalledWith(new Date("2026-12-08T17:00:00Z"), IN_CURFEW);
    expect(result.value).toEqual(roster);
  });

  it("fails without the repository error text and logs the cause (BE-80)", async () => {
    const error = new Error("roster failed");
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const repo = stubRepo({ getBoardingRoster: rejectWith(error) });

    const result = await new GetBoardingRosterUseCase(repo).execute();

    expect(result.error).toBe("Failed to retrieve boarding roster");
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), loggedCause(error));
    consoleError.mockRestore();
  });
});

describe("GetStudentBoardingStatusUseCase branches", () => {
  it("fails without studentId and does not touch the repository", async () => {
    const repo = stubRepo();

    const result = await new GetStudentBoardingStatusUseCase(repo).execute({ studentId: "" });

    expect(result.error).toBe("Student ID is required");
    expect(repo.getStudentStatus).not.toHaveBeenCalled();
  });

  it.each([new Error("status failed"), {}])("hides the repository error and logs it %#", async (error) => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const repo = stubRepo({ getStudentStatus: rejectWith(error) });

    const result = await new GetStudentBoardingStatusUseCase(repo).execute({ studentId: "s1" });

    expect(result.error).toBe(STORAGE_FAILURE);
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), loggedCause(error));
    consoleError.mockRestore();
  });
});

describe("UpdateLeaveRequestStatusUseCase branches", () => {
  it.each([
    [{ requestId: "", status: "APPROVED" as const, actorId: "staff-1" }, "Request ID is required"],
    [
      { requestId: "r1", status: "PENDING" as unknown as "APPROVED", actorId: "staff-1" },
      "Status must be either APPROVED or REJECTED",
    ],
  ])("rejects invalid input %#", async (dto, message) => {
    const repo = stubRepo();

    const result = await new UpdateLeaveRequestStatusUseCase(repo).execute(dto);

    expect(result.error).toBe(message);
    expect(repo.updateLeaveRequestStatus).not.toHaveBeenCalled();
  });

  it.each([new Error("update failed"), {}])("hides the repository error and logs it %#", async (error) => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const repo = stubRepo({ updateLeaveRequestStatus: rejectWith(error) });

    const result = await new UpdateLeaveRequestStatusUseCase(repo).execute({
      requestId: "r1",
      status: "REJECTED",
      actorId: "staff-1",
    });

    expect(result.error).toBe(STORAGE_FAILURE);
    expect(consoleError).toHaveBeenCalledWith(expect.any(String), loggedCause(error));
    consoleError.mockRestore();
  });
});

describe("BoardingCurfewWorker branches", () => {
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    errorSpy.mockRestore();
    jest.useRealTimers();
  });

  it("rejects an invalid curfew or wake-up time at construction", () => {
    expect(() => new BoardingCurfewWorker(stubRepo(), undefined, { curfewTime: "25:00" })).toThrow(
      'Invalid time "25:00", expected HH:MM'
    );
    expect(() => new BoardingCurfewWorker(stubRepo(), undefined, { wakeUpTime: "7:00" })).toThrow();
  });

  it("does not read the roster outside the curfew window", async () => {
    const repo = stubRepo();
    const worker = new BoardingCurfewWorker(repo, undefined, { now: () => OUT_OF_CURFEW });

    const result = await worker.tick();

    expect(result.value?.totalBoardingStudents).toBe(0);
    expect(repo.getBoardingRoster).not.toHaveBeenCalled();
  });

  it("counts present, on-leave and unaccounted students; status is case-insensitive", async () => {
    const roster = [
      rosterItem("s1", "present"),
      rosterItem("s2", "ABSENT", true),
      rosterItem("s3", "ABSENT"),
      { ...rosterItem("s4", "ABSENT"), status: undefined as unknown as string },
    ];
    const repo = stubRepo({ getBoardingRoster: jest.fn().mockResolvedValue(roster) });
    const worker = new BoardingCurfewWorker(repo, undefined, { now: () => IN_CURFEW });

    const result = await worker.tick();

    expect(result.value).toMatchObject({ totalBoardingStudents: 4, presentCount: 1, onLeaveCount: 1 });
    expect(result.value?.unaccountedAbsences.map((s) => s.studentId)).toEqual(["s3", "s4"]);
  });

  it("retries the audit record on the next tick when recording failed", async () => {
    const repo = stubRepo({ getBoardingRoster: jest.fn().mockResolvedValue([rosterItem("s1", "ABSENT")]) });
    const record = jest
      .fn()
      .mockResolvedValueOnce(Result.fail("audit down"))
      .mockResolvedValue(Result.ok({}));
    const worker = new BoardingCurfewWorker(repo, auditStub(record), { now: () => IN_CURFEW });

    await worker.tick();
    await worker.tick();
    await worker.tick();

    expect(record).toHaveBeenCalledTimes(2);
  });

  it.each([
    [new Error("roster failed"), "roster failed"],
    [null, "Failed to execute curfew check"],
  ])("returns a failure and logs when the roster cannot be read %#", async (error, message) => {
    const repo = stubRepo({ getBoardingRoster: rejectWith(error) });
    const worker = new BoardingCurfewWorker(repo, undefined, { now: () => IN_CURFEW });

    const result = await worker.tick();

    expect(result.error).toBe(message);
    expect(errorSpy).toHaveBeenCalledWith("BoardingCurfewWorker error:", loggedCause(error));
  });

  it("skips a tick while the previous one is still running", async () => {
    let releaseRoster: (roster: BoardingRosterItem[]) => void = () => undefined;
    const pending = new Promise<BoardingRosterItem[]>((resolve) => (releaseRoster = resolve));
    const repo = stubRepo({ getBoardingRoster: jest.fn().mockReturnValue(pending) });
    const worker = new BoardingCurfewWorker(repo, undefined, { now: () => IN_CURFEW });

    const first = worker.tick();
    const overlapping = await worker.tick();
    releaseRoster([rosterItem("s1", "PRESENT")]);

    expect(overlapping.value?.totalBoardingStudents).toBe(0);
    expect((await first).value?.presentCount).toBe(1);
    expect(repo.getBoardingRoster).toHaveBeenCalledTimes(1);
  });

  it("start() schedules ticks once, stop() clears the timer and is idempotent", async () => {
    jest.useFakeTimers();
    const repo = stubRepo();
    const worker = new BoardingCurfewWorker(repo, undefined, { now: () => IN_CURFEW });

    worker.start(1000);
    worker.start(1000);
    await jest.advanceTimersByTimeAsync(1000);
    await worker.stop();
    await worker.stop();
    await jest.advanceTimersByTimeAsync(5000);

    expect(repo.getBoardingRoster).toHaveBeenCalledTimes(1);
  });

  it("logs a tick that throws instead of leaking an unhandled rejection", async () => {
    jest.useFakeTimers();
    const worker = new BoardingCurfewWorker(stubRepo(), undefined, { now: () => IN_CURFEW });
    const failure = new Error("unexpected");
    jest.spyOn(worker, "tick").mockRejectedValue(failure);

    worker.start(1000);
    await jest.advanceTimersByTimeAsync(1000);
    await worker.stop();

    expect(errorSpy).toHaveBeenCalledWith("BoardingCurfewWorker tick error:", loggedCause(failure));
  });
});
