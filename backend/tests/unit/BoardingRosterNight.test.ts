import { BoardingCurfewWorker } from "../../src/application/boarding/BoardingCurfewWorker";
import { GetBoardingRosterUseCase } from "../../src/application/boarding/GetBoardingRosterUseCase";
import { rosterCheckInCutoff } from "../../src/application/boarding/curfewClock";
import { BoardingCheckIn, CheckInStatus } from "../../src/domain/entities/BoardingCheckIn";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";

// BE-61: the roster counts only check-ins of the current boarding day (since wake-up, Moscow time).

const utc = (iso: string) => new Date(iso);

// BE-137: during curfew only this evening's check-ins count (since 20:00 = 17:00 UTC).

describe("rosterCheckInCutoff (07:00 Europe/Moscow = 04:00 UTC)", () => {
  it.each([
    ["evening before curfew", "2026-12-08T18:29:59Z", "2026-12-08T04:00:00.000Z"],
    ["curfew starts", "2026-12-08T18:30:00Z", "2026-12-08T17:00:00.000Z"],
    ["after midnight", "2026-12-08T23:30:00Z", "2026-12-08T17:00:00.000Z"],
    ["a minute before wake-up", "2026-12-09T03:59:59.999Z", "2026-12-08T17:00:00.000Z"],
    ["at wake-up", "2026-12-09T04:00:00Z", "2026-12-09T04:00:00.000Z"],
    ["seconds are dropped", "2026-12-09T12:34:56.789Z", "2026-12-09T04:00:00.000Z"],
  ])("%s", (_name, now, expected) => {
    expect(rosterCheckInCutoff(utc(now)).toISOString()).toBe(expected);
  });
});

describe("boarding roster: only the current boarding day counts", () => {
  let boardingRepo: MockBoardingRepository;

  const checkIn = (studentId: string, iso: string, status: CheckInStatus = "PRESENT") =>
    boardingRepo.checkIn(new BoardingCheckIn(`${studentId}-${iso}`, studentId, utc(iso), status));

  // 23:00 MSK on 2026-12-08
  const now = () => utc("2026-12-08T20:00:00Z");

  beforeEach(() => {
    boardingRepo = new MockBoardingRepository();
  });

  it("records a violation when the only PRESENT is from yesterday evening", async () => {
    await checkIn("stale", "2026-12-07T17:00:00Z");
    const auditRepo = new MockAuditRepository();

    const result = await new BoardingCurfewWorker(boardingRepo, auditRepo, { now }).tick();

    expect(result.value.unaccountedAbsences.map((s) => s.studentId)).toEqual(["stale"]);
    const logs = (await auditRepo.getRecent()).value || [];
    expect(logs.map((l) => l.entityId)).toEqual(["stale"]);
  });

  it("counts a check-in made this evening before curfew", async () => {
    await checkIn("early", "2026-12-08T17:00:00Z"); // 20:00 MSK

    const result = await new BoardingCurfewWorker(boardingRepo, undefined, { now }).tick();

    expect(result.value.presentCount).toBe(1);
    expect(result.value.unaccountedAbsences).toHaveLength(0);
  });

  it("shows ABSENT without a check-in time for a stale check-in", async () => {
    await checkIn("stale", "2026-12-07T17:00:00Z");

    const result = await new GetBoardingRosterUseCase(boardingRepo, now).execute();

    expect(result.value).toEqual([
      expect.objectContaining({ studentId: "stale", status: "ABSENT", lastCheckInTime: undefined }),
    ]);
  });

  it("takes the latest check-in of the current day", async () => {
    await checkIn("s1", "2026-12-08T10:00:00Z", "ABSENT");
    await checkIn("s1", "2026-12-08T17:00:00Z", "PRESENT");

    const result = await new GetBoardingRosterUseCase(boardingRepo, now).execute();

    expect(result.value).toEqual([
      expect.objectContaining({ status: "PRESENT", lastCheckInTime: "2026-12-08T17:00:00.000Z" }),
    ]);
  });
});
