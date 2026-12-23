/** BE-212: время урока хранится как HH:MM, иначе строковое сравнение пропускает пересечения. */
import { Pool } from "pg";
import { AddLessonToScheduleUseCase } from "../../src/application/admin/AddLessonToScheduleUseCase";
import { Schedule } from "../../src/domain/entities/Schedule";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { PostgresScheduleRepository } from "../../src/infrastructure/database/postgres/PostgresScheduleRepository";

const DAY = new Date("2030-10-01T00:00:00.000Z");

describe("TimeSlot.create: формат времени (BE-212)", () => {
  it.each([
    ["9:00", "9:45", "09:00", "09:45"],
    ["00:00", "23:59", "00:00", "23:59"],
    ["09:00:00", "09:45:00", "09:00", "09:45"], // колонка TIME старой схемы
  ])("%s–%s → %s–%s", (start, end, expectedStart, expectedEnd) => {
    const slot = TimeSlot.create(start, end).value;

    expect([slot.startTime, slot.endTime]).toEqual([expectedStart, expectedEnd]);
  });

  it.each(["24:00", "9:5", "09:60", "0900", "09-00", " 09:00", "09:00\n", "009:00", "09:00:60", "abc"])(
    "неверное время %j отклоняется в начале и в конце",
    (bad) => {
      expect(TimeSlot.create(bad, "23:00").isFailure).toBe(true);
      expect(TimeSlot.create("00:00", bad).isFailure).toBe(true);
    }
  );

  it("9:00 пересекается с 09:00", () => {
    const short = TimeSlot.create("9:00", "9:45").value;
    const padded = TimeSlot.create("09:00", "09:45").value;

    expect(short.overlaps(padded)).toBe(true);
    expect(padded.overlaps(short)).toBe(true);
  });
});

describe("TimeSlot.restore: сохранённые строки (BE-212)", () => {
  it("нормализует верное время, неверное оставляет как есть", () => {
    const slot = TimeSlot.restore("9:00", "24:00");

    expect([slot.startTime, slot.endTime]).toEqual(["09:00", "24:00"]);
  });
});

describe("Чтение уроков из Postgres (BE-212)", () => {
  it.each([
    ["9:00", "9:45", "09:00", "09:45"],
    ["09:00:00", "09:45:00", "09:00", "09:45"],
    ["10:45", "10:00", "10:45", "10:00"], // конец раньше начала: старую строку всё равно показываем
  ])("строка %s–%s читается", async (start_time, end_time, expectedStart, expectedEnd) => {
    const row = { id: "l-1", subject: "Физика", teacher_id: null, start_time, end_time, room_number: "101", floor: 1 };
    const pool = { query: jest.fn().mockResolvedValue({ rows: [row] }) } as unknown as Pool;

    const result = await new PostgresScheduleRepository(pool)
      .getLessonsByTeacher("5f1f7c7e-4a57-4b5e-9a0e-0c1d2e3f4a5b", DAY);

    expect(result.isSuccess).toBe(true);
    expect(result.value[0].timeSlot).toMatchObject({ startTime: expectedStart, endTime: expectedEnd });
  });
});

describe("Добавление урока: время (BE-212)", () => {
  let repo: MockScheduleRepository;
  const add = (startTime: string, endTime: string, scheduleId = "s-1", roomNumber = "205") =>
    new AddLessonToScheduleUseCase(repo, new MockUserRepository()).execute({
      scheduleId, subject: "Химия", teacherId: "teacher-1", startTime, endTime, roomNumber,
    });

  beforeEach(async () => {
    repo = new MockScheduleRepository();
    await repo.save(new Schedule("s-1", "10-А", DAY, [], DAY));
    await repo.save(new Schedule("s-2", "10-Б", DAY, [], DAY));
  });

  it("время без ведущего нуля сохраняется как HH:MM и занимает учителя", async () => {
    expect((await add("9:00", "9:45")).value.timeSlot.startTime).toBe("09:00");

    expect((await add("09:00", "09:45", "s-2", "301")).error).toContain("[TEACHER_COLLISION]");
  });

  it.each([["10:00", "10:00"], ["10:45", "10:00"], ["24:00", "24:45"]])("%s–%s отклоняется, урок не создаётся", async (start, end) => {
    expect((await add(start, end)).isFailure).toBe(true);
    expect((await repo.findById("s-1"))!.lessons).toHaveLength(0);
  });
});
