import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { GetUserProfileUseCase } from "../../src/application/user/GetUserProfileUseCase";
import { Schedule } from "../../src/domain/entities/Schedule";
import { Lesson } from "../../src/domain/entities/Lesson";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { Room } from "../../src/domain/value-objects/Room";
import { Result } from "../../src/shared/Result";
import { SearchUsersDirectoryUseCase } from "../../src/application/user/SearchUsersDirectoryUseCase";

describe("User Profile and Campus Directory Use Cases (Strict TDD)", () => {
  let userRepo: MockUserRepository;
  let scheduleRepo: MockScheduleRepository;
  let getUserProfileUseCase: GetUserProfileUseCase;
  let searchDirectoryUseCase: SearchUsersDirectoryUseCase;

  // MockScheduleRepository генерирует расписание на окно недель вокруг «сейчас»,
  // поэтому фиксируем системную дату (подделываем только Date, таймеры остаются настоящими).
  const FIXED_NOW = new Date("2026-11-02T09:00:00");
  // Администратор видит все поля профиля (правила видимости проверяются в tests/api/user.test.ts)
  const viewer = { userId: "admin-1", role: "ADMIN" as const };

  beforeEach(() => {
    jest.useFakeTimers({
      now: FIXED_NOW,
      doNotFake: [
        "nextTick", "setImmediate", "clearImmediate", "setTimeout", "clearTimeout",
        "setInterval", "clearInterval", "queueMicrotask", "hrtime", "performance",
      ],
    });
    userRepo = new MockUserRepository();
    scheduleRepo = new MockScheduleRepository();
    getUserProfileUseCase = new GetUserProfileUseCase(userRepo, scheduleRepo);
    searchDirectoryUseCase = new SearchUsersDirectoryUseCase(userRepo);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("GetUserProfileUseCase", () => {
    it("should return detailed student profile with birthDate, contacts, and today lessons", async () => {
      const result = await getUserProfileUseCase.execute({
        targetUserId: "user-1",
        viewer,
        date: "2026-11-02", // Monday
      });

      expect(result.isSuccess).toBe(true);
      const profile = result.value!;
      expect(profile.id).toBe("user-1");
      expect(profile.firstName).toBe("Иван");
      expect(profile.lastName).toBe("Петров");
      expect(profile.groupName).toBe("10-А");
      expect(profile.birthDate).toBe("2010-04-12");
      expect(profile.phone).toBe("+7 (999) 111-22-33");
      expect(profile.telegram).toBe("@ivan_petrov_gym");
      expect(profile.role).toBe("STUDENT");
      expect(Array.isArray(profile.todayLessons)).toBe(true);
      expect(profile.todayLessons.length).toBeGreaterThan(0);
      expect(profile.todayLessons[0].subject).toBeDefined();
    });

    it("STAFF видит уроки ученика в профиле (BE-24e: чтение расписания)", async () => {
      const result = await getUserProfileUseCase.execute({
        targetUserId: "user-1",
        viewer: { userId: "staff-1", role: "STAFF" },
        date: "2026-11-02",
      });

      expect(result.isSuccess).toBe(true);
      expect(result.value!.todayLessons.length).toBeGreaterThan(0);
    });

    it("should return teacher profile with department and teacher schedule", async () => {
      const result = await getUserProfileUseCase.execute({
        targetUserId: "teacher-1",
        viewer,
        date: "2026-11-02",
      });

      expect(result.isSuccess).toBe(true);
      const profile = result.value!;
      expect(profile.id).toBe("teacher-1");
      expect(profile.groupName).toBe("Кафедра математики");
      expect(profile.birthDate).toBe("1980-05-18");
      expect(profile.phone).toBe("+7 (916) 123-45-67");
      expect(profile.telegram).toBe("@ivanov_math");
      expect(profile.role).toBe("TEACHER");
    });

    describe("уроки учителя (BE-167)", () => {
      const lesson = (id: string, teacherId: string, start: string, end: string, teacherName?: string) =>
        new Lesson(id, "Алгебра", teacherId, TimeSlot.create(start, end).value, Room.create("305", "A", 3).value, 3, false, undefined, teacherName);
      const saveDay = (groupId: string, day: string, lessons: Lesson[]) =>
        scheduleRepo.save(new Schedule(`${groupId}-${day}`, groupId, new Date(day), lessons, new Date()));
      const lessonIds = async (date?: string) => {
        const result = await getUserProfileUseCase.execute({ targetUserId: "teacher-1", viewer, date });
        return result.value.todayLessons.map((l) => l.id);
      };

      it("только свои уроки за дату из всех классов по времени начала, без тёзки", async () => {
        const teacher = (await userRepo.findById("teacher-1")).value!;
        const namesake = `${teacher.lastName} ${teacher.firstName}`;
        await saveDay("9A", "2027-03-01", [
          lesson("late", "teacher-1", "11:00", "11:45"),
          lesson("namesake", "teacher-namesake", "10:00", "10:45", namesake),
        ]);
        await saveDay("9B", "2027-03-01", [lesson("early", "teacher-1", "09:00", "09:45")]);
        await saveDay("9A", "2027-03-02", [lesson("other-day", "teacher-1", "09:00", "09:45")]);

        await expect(lessonIds("2027-03-01")).resolves.toEqual(["early", "late"]);
      });

      it("не читает все расписания школы", async () => {
        const getAll = jest.spyOn(scheduleRepo, "getAll");

        await lessonIds("2026-11-02");

        expect(getAll).not.toHaveBeenCalled();
      });

      it("сбой чтения уроков — профиль без уроков", async () => {
        jest.spyOn(scheduleRepo, "getLessonsByTeacher").mockResolvedValue(Result.fail("Failed to get lessons"));

        await expect(lessonIds("2026-11-02")).resolves.toEqual([]);
      });
    });

    describe("дата по умолчанию — сегодня по Москве (BE-167)", () => {
      // 00:30 МСК понедельника 02.11.2026: по UTC ещё воскресенье, уроков нет
      beforeEach(() => jest.setSystemTime(new Date("2026-11-01T21:30:00.000Z")));

      it.each(["teacher-1", "user-1"])("%s видит уроки понедельника", async (targetUserId) => {
        const byDefault = await getUserProfileUseCase.execute({ targetUserId, viewer });
        const monday = await getUserProfileUseCase.execute({ targetUserId, viewer, date: "2026-11-02" });

        expect(byDefault.value.todayLessons.length).toBeGreaterThan(0);
        expect(byDefault.value.todayLessons).toEqual(monday.value.todayLessons);
      });
    });

    it("should fail gracefully if user is not found", async () => {
      const result = await getUserProfileUseCase.execute({
        targetUserId: "non-existent-user",
        viewer,
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toMatch(/не найден|not found/i);
    });
  });

  describe("SearchUsersDirectoryUseCase", () => {
    it("should search users by name query", async () => {
      const result = await searchDirectoryUseCase.execute({
        query: "Иван",
        viewer,
      });

      expect(result.isSuccess).toBe(true);
      const users = result.value!.users;
      expect(users.length).toBeGreaterThan(0);
      expect(users.some((u) => u.firstName === "Иван")).toBe(true);
    });

    it("should filter directory by role", async () => {
      const result = await searchDirectoryUseCase.execute({
        role: "TEACHER",
        viewer,
      });

      expect(result.isSuccess).toBe(true);
      const teachers = result.value!.users;
      expect(teachers.length).toBeGreaterThan(0);
      expect(teachers.every((u) => u.role === "TEACHER")).toBe(true);
    });

    it("should filter directory by class / groupName", async () => {
      const result = await searchDirectoryUseCase.execute({
        groupName: "10-А",
        viewer,
      });

      expect(result.isSuccess).toBe(true);
      const students = result.value!.users;
      expect(students.length).toBeGreaterThan(0);
      expect(students.every((u) => u.groupName === "10-А")).toBe(true);
    });
  });
});

