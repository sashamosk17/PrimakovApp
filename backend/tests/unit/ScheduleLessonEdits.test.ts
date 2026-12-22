/** BE-169: правки урока — точечные операции репозитория, проверки идут по свежим данным внутри операции. */
import { AddLessonToScheduleUseCase } from "../../src/application/admin/AddLessonToScheduleUseCase";
import { DeleteLessonFromScheduleUseCase } from "../../src/application/admin/DeleteLessonFromScheduleUseCase";
import { SubstituteTeacherUseCase } from "../../src/application/admin/SubstituteTeacherUseCase";
import { Lesson } from "../../src/domain/entities/Lesson";
import { Schedule } from "../../src/domain/entities/Schedule";
import { Room } from "../../src/domain/value-objects/Room";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { Result } from "../../src/shared/Result";
import { STORAGE_FAILURE } from "../../src/shared/storageFailure";

const DAY = new Date("2030-10-01T00:00:00.000Z");
const CREATED = new Date("2026-09-01T06:00:00.000Z");

const lesson = (id: string, teacherId: string, homework?: string) =>
  new Lesson(id, "Физика", teacherId, TimeSlot.create("10:00", "10:45").value, Room.create(id, "A", 1).value, 1, !!homework, homework);

describe("Правки урока в расписании (BE-169)", () => {
  let repo: MockScheduleRepository;
  let add: AddLessonToScheduleUseCase;
  let substitute: SubstituteTeacherUseCase;
  let remove: DeleteLessonFromScheduleUseCase;

  beforeEach(async () => {
    repo = new MockScheduleRepository();
    const users = new MockUserRepository();
    add = new AddLessonToScheduleUseCase(repo, users);
    substitute = new SubstituteTeacherUseCase(repo, users);
    remove = new DeleteLessonFromScheduleUseCase(repo);
    await repo.save(new Schedule("s-1", "10-А", DAY, [lesson("l-1", "t-old", "§5")], CREATED));
    await repo.save(new Schedule("s-2", "10-Б", DAY, [], CREATED));
  });

  const input = (scheduleId: string, startTime: string, endTime: string) => ({
    scheduleId, subject: "Химия", teacherId: "teacher-1", startTime, endTime, roomNumber: "205",
  });
  const lessons = async (id: string) => (await repo.findById(id))!.lessons;

  it("не читает все расписания и не перезаписывает расписание целиком", async () => {
    const spies = [jest.spyOn(repo, "getAll"), jest.spyOn(repo, "update"), jest.spyOn(repo, "save")];

    expect((await add.execute(input("s-1", "12:00", "12:45"))).isSuccess).toBe(true);
    expect((await substitute.execute({ lessonId: "l-1", newTeacherId: "teacher-2" })).isSuccess).toBe(true);
    expect((await remove.execute({ scheduleId: "s-1", lessonId: "l-1" })).isSuccess).toBe(true);

    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect((await repo.findById("s-1"))!.updatedAt.getTime()).toBeGreaterThan(CREATED.getTime());
  });

  it("параллельные пересекающиеся уроки одного учителя в разных классах: проходит один", async () => {
    const results = await Promise.all(["s-1", "s-2"].map((id) => add.execute(input(id, "12:00", "12:45"))));

    expect(results.filter((r) => r.isSuccess)).toHaveLength(1);
    expect(results.find((r) => r.isFailure)!.error).toContain("[TEACHER_COLLISION]");
  });

  it("замена находит расписание по уроку, комментарий хранится отдельно от ДЗ", async () => {
    const result = await substitute.execute({ lessonId: "l-1", newTeacherId: "teacher-2", comment: "болезнь" });

    expect(result.value).toMatchObject({ teacherId: "teacher-2", homeworkDescription: "§5", substitutionComment: "болезнь" });
    expect((await lessons("s-1"))[0]).toMatchObject({ teacherId: "teacher-2", hasHomework: true });
  });

  it("нет расписания или урока — прежние тексты", async () => {
    const newTeacherId = "teacher-2";

    expect((await add.execute(input("нет", "12:00", "12:45"))).error).toBe("Schedule not found");
    expect((await substitute.execute({ lessonId: "нет", newTeacherId })).error).toBe("Schedule or lesson not found");
    expect((await substitute.execute({ scheduleId: "s-2", lessonId: "l-1", newTeacherId })).error).toBe("Lesson not found in schedule");
  });

  it("сбой хранилища возвращается как есть", async () => {
    jest.spyOn(repo, "addLesson").mockResolvedValue(Result.fail(STORAGE_FAILURE));
    jest.spyOn(repo, "substituteTeacher").mockResolvedValue(Result.fail(STORAGE_FAILURE));
    jest.spyOn(repo, "deleteLesson").mockResolvedValue(Result.fail(STORAGE_FAILURE));

    expect((await add.execute(input("s-1", "12:00", "12:45"))).error).toBe(STORAGE_FAILURE);
    expect((await substitute.execute({ lessonId: "l-1", newTeacherId: "teacher-2" })).error).toBe(STORAGE_FAILURE);
    expect((await remove.execute({ scheduleId: "s-1", lessonId: "l-1" })).error).toBe(STORAGE_FAILURE);
  });
});
