import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import {
  BoardingCurfewWorker,
  isWithinCurfewWindow,
} from "../../src/application/boarding/BoardingCurfewWorker";
import { BoardingCheckIn } from "../../src/domain/entities/BoardingCheckIn";

// Moscow is UTC+3 all year: 21:30 MSK = 18:30Z
const utc = (iso: string) => new Date(iso);

describe("isWithinCurfewWindow (Europe/Moscow)", () => {
  it.each([
    ["2026-12-08T18:29:00Z", false, "21:29 MSK — before curfew"],
    ["2026-12-08T18:30:00Z", true, "21:30 MSK — curfew starts"],
    ["2026-12-08T20:59:00Z", true, "23:59 MSK — evening"],
    ["2026-12-08T21:00:00Z", true, "00:00 MSK — after midnight (UTC date unchanged)"],
    ["2026-12-09T02:30:00Z", true, "05:30 MSK — early morning"],
    ["2026-12-09T03:59:00Z", true, "06:59 MSK — last minute of night"],
    ["2026-12-09T04:00:00Z", false, "07:00 MSK — wake-up, window closed"],
    ["2026-12-09T09:00:00Z", false, "12:00 MSK — daytime"],
  ])("%s → %s (%s)", (iso, expected) => {
    expect(isWithinCurfewWindow(utc(iso), "21:30", "07:00")).toBe(expected);
  });

  it("handles a window that does not cross midnight", () => {
    expect(isWithinCurfewWindow(utc("2026-12-08T22:00:00Z"), "00:30", "06:00")).toBe(true); // 01:00 MSK
    expect(isWithinCurfewWindow(utc("2026-12-08T20:00:00Z"), "00:30", "06:00")).toBe(false); // 23:00 MSK
  });

  it("rejects malformed time strings", () => {
    expect(() => isWithinCurfewWindow(utc("2026-12-08T20:00:00Z"), "25:00", "07:00")).toThrow();
    expect(() => isWithinCurfewWindow(utc("2026-12-08T20:00:00Z"), "21:30", "7am")).toThrow();
  });
});

describe("BoardingCurfewWorker curfew window", () => {
  let boardingRepo: MockBoardingRepository;
  let auditRepo: MockAuditRepository;

  const workerAt = (iso: string) =>
    new BoardingCurfewWorker(boardingRepo, auditRepo, { now: () => utc(iso) });

  const violations = async () =>
    ((await auditRepo.getRecent()).value || []).filter(
      (l) => l.action === "BOARDING_CURFEW_VIOLATION"
    );

  beforeEach(async () => {
    boardingRepo = new MockBoardingRepository();
    auditRepo = new MockAuditRepository();
    await boardingRepo.checkIn(
      new BoardingCheckIn("chk-1", "student-absent-1", utc("2026-12-08T10:00:00Z"), "ABSENT")
    );
  });

  it("does not record violations during the day (server clock in UTC)", async () => {
    const result = await workerAt("2026-12-08T12:00:00Z").tick(); // 15:00 MSK

    expect(result.isSuccess).toBe(true);
    expect(result.value.unaccountedAbsences).toHaveLength(0);
    expect(await violations()).toHaveLength(0);
  });

  it("does not record violations right before curfew", async () => {
    await workerAt("2026-12-08T18:29:00Z").tick(); // 21:29 MSK

    expect(await violations()).toHaveLength(0);
  });

  it("records a violation after curfew", async () => {
    const result = await workerAt("2026-12-08T19:00:00Z").tick(); // 22:00 MSK

    expect(result.value.unaccountedAbsences.map((s) => s.studentId)).toEqual(["student-absent-1"]);
    expect(await violations()).toHaveLength(1);
  });

  it("records a violation after midnight Moscow time", async () => {
    await workerAt("2026-12-08T22:00:00Z").tick(); // 01:00 MSK next day

    expect(await violations()).toHaveLength(1);
  });

  it("stops recording after wake-up time", async () => {
    await workerAt("2026-12-09T04:30:00Z").tick(); // 07:30 MSK

    expect(await violations()).toHaveLength(0);
  });

  it("uses the configured curfew and wake-up times", async () => {
    const worker = new BoardingCurfewWorker(boardingRepo, auditRepo, {
      now: () => utc("2026-12-08T19:00:00Z"), // 22:00 MSK
      curfewTime: "22:30",
      wakeUpTime: "07:00",
    });

    await worker.tick();

    expect(await violations()).toHaveLength(0);
  });
});
