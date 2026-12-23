/** BE-211: UUID из запроса может быть в верхнем регистре, Postgres хранит нижний — это один и тот же учитель. */
import { AddLessonToScheduleUseCase } from "../../src/application/admin/AddLessonToScheduleUseCase";
import { SubstituteTeacherUseCase } from "../../src/application/admin/SubstituteTeacherUseCase";
import { Lesson } from "../../src/domain/entities/Lesson";
import { Schedule } from "../../src/domain/entities/Schedule";
import { ScheduleCollisionGuard } from "../../src/domain/services/ScheduleCollisionGuard";
import { Room } from "../../src/domain/value-objects/Room";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";

const DAY = new Date("2030-10-01T00:00:00.000Z");
const CREATED = new Date("2026-09-01T06:00:00.000Z");
const BUSY = "5f1f7c7e-4a57-4b5e-9a0e-0c1d2e3f4a5b";
const OTHER = "6a2f7c7e-4a57-4b5e-9a0e-0c1d2e3f4a5b";
const LESSON_BUSY = "7b3f7c7e-4a57-4b5e-9a0e-0c1d2e3f4a5b";
const LESSON_OTHER = "8c4f7c7e-4a57-4b5e-9a0e-0c1d2e3f4a5b";

const slot = TimeSlot.create("10:00", "10:45").value;
const lesson = (id: string, teacherId: string, room: string) =>
  new Lesson(id, "Физика", teacherId, slot, Room.create(room, "A", 1).value, 1);
const schedules = () => [
  new Schedule("s-1", "10-А", DAY, [lesson(LESSON_BUSY, BUSY, "101")], CREATED),
  new Schedule("s-2", "10-Б", DAY, [lesson(LESSON_OTHER, OTHER, "102")], CREATED),
  new Schedule("s-3", "10-В", DAY, [], CREATED),
];

describe("Занятость учителя не зависит от регистра UUID (BE-211)", () => {
  let repo: MockScheduleRepository;
  let users: MockUserRepository;

  beforeEach(async () => {
    repo = new MockScheduleRepository();
    users = new MockUserRepository();
    // Postgres находит учителя по UUID в любом регистре
    const teacher = await users.findById("teacher-1");
    jest.spyOn(users, "findById").mockResolvedValue(teacher);
    for (const schedule of schedules()) await repo.save(schedule);
  });

  it("добавление урока занятому учителю отклоняется", async () => {
    const result = await new AddLessonToScheduleUseCase(repo, users).execute({
      scheduleId: "s-3", subject: "Химия", teacherId: BUSY.toUpperCase(),
      startTime: "10:00", endTime: "10:45", roomNumber: "205",
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain("[TEACHER_COLLISION]");
  });

  it("замена на занятого учителя отклоняется", async () => {
    const result = await new SubstituteTeacherUseCase(repo, users).execute({
      lessonId: LESSON_OTHER, newTeacherId: BUSY.toUpperCase(),
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain("[TEACHER_COLLISION]");
  });
});

describe("ScheduleCollisionGuard: сравнение id (BE-211)", () => {
  const validate = (teacherId: string, allSchedules: Schedule[], excludeLessonId?: string) =>
    new ScheduleCollisionGuard().validate({ date: DAY, timeSlot: slot, teacherId, excludeLessonId, allSchedules });

  it("исключаемый урок находится по UUID в другом регистре", () => {
    expect(validate(BUSY, schedules(), LESSON_BUSY.toUpperCase()).isSuccess).toBe(true);
  });

  it("два урока без учителя в одно время — не пересечение", () => {
    const withoutTeacher = [new Schedule("s-1", "10-А", DAY, [lesson(LESSON_BUSY, "", "101")], CREATED)];

    expect(validate("", withoutTeacher).isSuccess).toBe(true);
    expect(validate(BUSY, withoutTeacher).isSuccess).toBe(true);
  });
});
