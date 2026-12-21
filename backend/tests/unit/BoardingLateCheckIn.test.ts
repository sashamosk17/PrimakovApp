import { AdminGetDashboardStatsUseCase } from "../../src/application/admin/AdminGetDashboardStatsUseCase";
import { BoardingCheckInUseCase } from "../../src/application/boarding/BoardingCheckInUseCase";
import { BoardingCurfewWorker } from "../../src/application/boarding/BoardingCurfewWorker";
import { BoardingRosterItem } from "../../src/domain/repositories/IBoardingRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";

// BE-120: LATE is decided by the Moscow clock, and a late student is on campus, not missing.

const UTC_OFFSETS = [-8, 0, 3, 10];

/** Emulates a server in another time zone: Jest's process.env is a copy, so TZ cannot be switched at runtime. */
const setServerOffset = (hours: number) =>
  jest.spyOn(Date.prototype, "getHours").mockImplementation(function (this: Date) {
    return (this.getUTCHours() + hours + 24) % 24;
  });

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe.each(UTC_OFFSETS)("check-in status on a server at UTC%s", (offset) => {
  it.each([
    ["21:59 MSK", "2026-12-08T18:59:59Z", "PRESENT"],
    ["22:00 MSK", "2026-12-08T19:00:00Z", "LATE"],
    ["00:30 MSK", "2026-12-08T21:30:00Z", "LATE"],
    ["05:59 MSK", "2026-12-09T02:59:59Z", "LATE"],
    ["06:00 MSK", "2026-12-09T03:00:00Z", "PRESENT"],
  ])("%s → %s", async (_name, iso, expected) => {
    jest.useFakeTimers().setSystemTime(new Date(iso));
    setServerOffset(offset);

    const result = await new BoardingCheckInUseCase(new MockBoardingRepository()).execute({ studentId: "s1" });

    expect(result.value.status).toBe(expected);
  });
});

describe("LATE in the roster is not an absence", () => {
  const rosterItem = (studentId: string, status: string): BoardingRosterItem => ({
    studentId,
    studentName: "Student",
    groupName: "10A",
    status,
    hasActiveLeave: false,
  });

  it("a student checked in at 22:30 MSK gets no curfew violation at 23:00", async () => {
    const boardingRepo = new MockBoardingRepository();
    const auditRepo = new MockAuditRepository();
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] }).setSystemTime(new Date("2026-12-08T19:30:00Z"));
    const checkIn = await new BoardingCheckInUseCase(boardingRepo).execute({ studentId: "late" });
    expect(checkIn.value.status).toBe("LATE");

    const result = await new BoardingCurfewWorker(boardingRepo, auditRepo, {
      now: () => new Date("2026-12-08T20:00:00Z"),
    }).tick();

    expect(result.value.presentCount).toBe(1);
    expect(result.value.unaccountedAbsences).toEqual([]);
    expect((await auditRepo.getRecent()).value).toEqual([]);
  });

  it("an ABSENT student is still a violation", async () => {
    const boardingRepo = new MockBoardingRepository();
    jest.spyOn(boardingRepo, "getBoardingRoster").mockResolvedValue([rosterItem("gone", "ABSENT")]);

    const result = await new BoardingCurfewWorker(boardingRepo, undefined, {
      now: () => new Date("2026-12-08T20:00:00Z"),
    }).tick();

    expect(result.value.unaccountedAbsences.map((s) => s.studentId)).toEqual(["gone"]);
  });

  it("the dashboard counts LATE as present", async () => {
    const boardingRepo = new MockBoardingRepository();
    jest
      .spyOn(boardingRepo, "getBoardingRoster")
      .mockResolvedValue([rosterItem("a", "PRESENT"), rosterItem("b", "LATE"), rosterItem("c", "ABSENT"), rosterItem("d", "ABSENT")]);

    const result = await new AdminGetDashboardStatsUseCase(
      new MockUserRepository(),
      new MockRequestRepository(),
      new MockRatingRepository(),
      undefined,
      undefined,
      boardingRepo
    ).execute();

    expect(result.value.metrics.boardingPresentRate).toBe(50);
  });
});
