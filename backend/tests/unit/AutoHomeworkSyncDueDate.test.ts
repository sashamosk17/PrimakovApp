import { AutoHomeworkSyncUseCase } from "../../src/application/schedule/AutoHomeworkSyncUseCase";
import { Schedule } from "../../src/domain/entities/Schedule";
import { Lesson } from "../../src/domain/entities/Lesson";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { Room } from "../../src/domain/value-objects/Room";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { User } from "../../src/domain/entities/User";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockDeadlineRepository } from "../../src/infrastructure/database/memory/MockDeadlineRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { Result } from "../../src/shared/Result";

const ZONES = ["UTC", "America/New_York", "Asia/Vladivostok"];

function lesson(subject: string, start: string, end: string): Lesson {
  return new Lesson(
    `l-${subject}-${start}`,
    subject,
    "teacher-1",
    TimeSlot.create(start, end).value!,
    Room.create("101", "main", 1).value!,
    1,
    false
  );
}

/** DATE of a schedule in the domain is the UTC midnight of the calendar day. */
function scheduleOn(dateKey: string, lessons: Lesson[]): Schedule {
  return new Schedule(`s-${dateKey}`, "10-А", new Date(`${dateKey}T00:00:00.000Z`), lessons, new Date());
}

async function dueDateFor(schedules: Schedule[], lessonDay: string): Promise<Date> {
  const assigned = lesson("Алгебра", "08:30", "09:15");
  assigned.homeworkDescription = "Параграф 3";
  const all = [...schedules, scheduleOn(lessonDay, [assigned])];
  const userRepo = new MockUserRepository();
  const deadlineRepo = new MockDeadlineRepository({ schedules: { getAll: async () => Result.ok(all) }, users: userRepo });
  await userRepo.save(
    new User(
      "student-due",
      Email.create("due@primakov.school").value,
      Password.fromHash("unused-hash"),
      "Иван",
      "Иванов",
      "STUDENT",
      new Date(),
      undefined,
      true,
      undefined,
      undefined,
      false,
      undefined,
      "10-А"
    )
  );

  const result = await new AutoHomeworkSyncUseCase(deadlineRepo).execute(assigned.id);

  expect(result.isSuccess).toBe(true);
  const deadlines = (await deadlineRepo.getByUser("student-due")).value!;
  expect(deadlines).toHaveLength(1);
  return deadlines[0].dueDate!;
}

describe("AutoHomeworkSyncUseCase: due date by Moscow time", () => {
  const originalTz = process.env.TZ;

  afterEach(() => {
    process.env.TZ = originalTz;
  });

  describe.each(ZONES)("process TZ=%s", (zone) => {
    beforeEach(() => {
      process.env.TZ = zone;
    });

    it("sets the due date to the next lesson's start by Moscow time", async () => {
      const schedules = [scheduleOn("2026-11-12", [lesson("Алгебра", "09:00", "09:45")])];

      const due = await dueDateFor(schedules, "2026-11-10");

      expect(due.toISOString()).toBe("2026-11-12T06:00:00.000Z");
    });

    it("skips another lesson on the day of the assignment", async () => {
      const schedules = [
        scheduleOn("2026-11-11", [lesson("Алгебра", "10:00", "10:45")]),
        scheduleOn("2026-11-12", [lesson("Алгебра", "11:00", "11:45")]),
      ];

      const due = await dueDateFor(schedules, "2026-11-11");

      expect(due.toISOString()).toBe("2026-11-12T08:00:00.000Z");
    });

    it("falls back to 18:00 Moscow time a week after the lesson day", async () => {
      const due = await dueDateFor([], "2026-11-11");

      expect(due.toISOString()).toBe("2026-11-18T15:00:00.000Z");
    });
  });
});

describe("MockScheduleRepository: dates as UTC midnight", () => {
  const originalTz = process.env.TZ;

  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it.each(ZONES)("stores every schedule date at UTC midnight under TZ=%s", async (zone) => {
    process.env.TZ = zone;

    const schedules = (await new MockScheduleRepository().getAll()).value!;

    expect(schedules.length).toBeGreaterThan(0);
    for (const schedule of schedules) {
      expect(schedule.date.toISOString().slice(10)).toBe("T00:00:00.000Z");
    }
  });

  it("finds a schedule by the UTC-midnight date the controller passes", async () => {
    process.env.TZ = "America/New_York";
    const repo = new MockScheduleRepository();
    const any = (await repo.getAll()).value![0];

    const found = (await repo.getScheduleByDate(any.groupId, new Date(any.date.toISOString().slice(0, 10)))).value;

    expect(found?.id).toBe(any.id);
  });
});
