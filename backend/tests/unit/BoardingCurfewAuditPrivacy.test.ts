import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { BoardingCurfewWorker } from "../../src/application/boarding/BoardingCurfewWorker";
import { BoardingRosterItem } from "../../src/domain/repositories/IBoardingRepository";

// Moscow is UTC+3 all year: 22:00 MSK = 19:00Z
const CURFEW_NIGHT = new Date("2026-12-08T19:00:00Z");

const absentStudent: BoardingRosterItem = {
  studentId: "student-absent-1",
  studentName: "Иван Петров",
  groupName: "10-А",
  roomNumber: "305",
  status: "ABSENT",
  lastCheckInTime: "2026-12-08T10:00:00.000Z",
  hasActiveLeave: false,
};

class RosterStub extends MockBoardingRepository {
  async getBoardingRoster(): Promise<BoardingRosterItem[]> {
    return [absentStudent];
  }
}

describe("BoardingCurfewWorker: audit record holds no student personal data", () => {
  const recordViolation = async () => {
    const auditRepo = new MockAuditRepository();
    const worker = new BoardingCurfewWorker(new RosterStub(), auditRepo, {
      now: () => CURFEW_NIGHT,
    });
    await worker.tick();
    const logs = (await auditRepo.getRecent({ limit: 10 })).value || [];
    return logs.filter((l) => l.action === "BOARDING_CURFEW_VIOLATION");
  };

  it("details contain only the student id, the time and the system-event marker", async () => {
    // Act
    const [entry] = await recordViolation();

    // Assert
    expect(entry.entityId).toBe("student-absent-1");
    expect(entry.details).toEqual({
      studentId: "student-absent-1",
      detectedAt: CURFEW_NIGHT.toISOString(),
      source: "SYSTEM",
    });
  });

  it("does not store the student's name, room or group anywhere in the record", async () => {
    const [entry] = await recordViolation();

    const serialized = JSON.stringify(entry);
    expect(serialized).not.toContain(absentStudent.studentName);
    expect(serialized).not.toContain(absentStudent.roomNumber);
    expect(serialized).not.toContain(absentStudent.groupName);
  });

  it("does not fake a client IP address for the system event", async () => {
    const [entry] = await recordViolation();

    expect(entry.ipAddress).toBeUndefined();
    expect(entry.userId).toBeNull();
  });
});
