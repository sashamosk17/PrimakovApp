import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { BoardingCurfewWorker } from "../../src/application/boarding/BoardingCurfewWorker";
import { BoardingCheckIn } from "../../src/domain/entities/BoardingCheckIn";
import { IAuditRepository } from "../../src/domain/repositories/IAuditRepository";
import { Result } from "../../src/shared/Result";

// Moscow is UTC+3 all year: 22:00 MSK = 19:00Z
const FIVE_MINUTES = 5 * 60 * 1000;

describe("BoardingCurfewWorker: one violation per student per night", () => {
  let boardingRepo: MockBoardingRepository;
  let auditRepo: MockAuditRepository;
  let clock: Date;

  const violations = async () =>
    ((await auditRepo.getRecent({ limit: 1000 })).value || []).filter(
      (l) => l.action === "BOARDING_CURFEW_VIOLATION"
    );

  const newWorker = (audit: IAuditRepository = auditRepo) =>
    new BoardingCurfewWorker(boardingRepo, audit, { now: () => clock });

  beforeEach(async () => {
    boardingRepo = new MockBoardingRepository();
    auditRepo = new MockAuditRepository();
    await boardingRepo.checkIn(
      new BoardingCheckIn("chk-1", "student-absent-1", new Date("2026-12-08T10:00:00Z"), "ABSENT")
    );
  });

  it("12 ticks in the same night produce a single audit record", async () => {
    // Arrange
    const worker = newWorker();
    clock = new Date("2026-12-08T19:00:00Z"); // 22:00 MSK

    // Act
    for (let i = 0; i < 12; i++) {
      await worker.tick();
      clock = new Date(clock.getTime() + FIVE_MINUTES);
    }

    // Assert
    expect(await violations()).toHaveLength(1);
  });

  it("ticks before and after Moscow midnight belong to the same night", async () => {
    const worker = newWorker();

    clock = new Date("2026-12-08T20:55:00Z"); // 23:55 MSK
    await worker.tick();
    clock = new Date("2026-12-08T21:05:00Z"); // 00:05 MSK, next calendar day
    await worker.tick();
    clock = new Date("2026-12-09T03:55:00Z"); // 06:55 MSK
    await worker.tick();

    expect(await violations()).toHaveLength(1);
  });

  it("the next night records a new violation", async () => {
    const worker = newWorker();

    clock = new Date("2026-12-08T19:00:00Z"); // 22:00 MSK, night of Dec 8
    await worker.tick();
    clock = new Date("2026-12-09T19:00:00Z"); // 22:00 MSK, night of Dec 9
    await worker.tick();

    const logs = await violations();
    expect(logs).toHaveLength(2);
  });

  it("still reports the absence on every tick", async () => {
    const worker = newWorker();
    clock = new Date("2026-12-08T19:00:00Z");

    await worker.tick();
    clock = new Date(clock.getTime() + FIVE_MINUTES);
    const second = await worker.tick();

    expect(second.value.unaccountedAbsences.map((s) => s.studentId)).toEqual(["student-absent-1"]);
  });

  it("records each absent student once", async () => {
    await boardingRepo.checkIn(
      new BoardingCheckIn("chk-2", "student-absent-2", new Date("2026-12-08T10:00:00Z"), "ABSENT")
    );
    const worker = newWorker();
    clock = new Date("2026-12-08T19:00:00Z");

    await worker.tick();
    clock = new Date(clock.getTime() + FIVE_MINUTES);
    await worker.tick();

    const ids = (await violations()).map((l) => l.entityId).sort();
    expect(ids).toEqual(["student-absent-1", "student-absent-2"]);
  });

  it("retries on the next tick when the audit write fails", async () => {
    let failNext = true;
    const flakyAudit: IAuditRepository = {
      record: async (entry) => {
        if (failNext) {
          failNext = false;
          return Result.fail("db down");
        }
        return auditRepo.record(entry);
      },
      getRecent: (o) => auditRepo.getRecent(o),
      count: (o) => auditRepo.count(o),
      deleteOlderThan: (c) => auditRepo.deleteOlderThan(c),
    };
    const worker = newWorker(flakyAudit);
    clock = new Date("2026-12-08T19:00:00Z");

    await worker.tick();
    clock = new Date(clock.getTime() + FIVE_MINUTES);
    await worker.tick();
    clock = new Date(clock.getTime() + FIVE_MINUTES);
    await worker.tick();

    expect(await violations()).toHaveLength(1);
  });
});
