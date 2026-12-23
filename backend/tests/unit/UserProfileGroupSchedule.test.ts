/** BE-214: уроки ученика в профиле берутся по классу ровно как в профиле, затем — по написанию без дефиса. */
import { GetUserProfileUseCase } from "../../src/application/user/GetUserProfileUseCase";
import { Lesson } from "../../src/domain/entities/Lesson";
import { Schedule } from "../../src/domain/entities/Schedule";
import { Room } from "../../src/domain/value-objects/Room";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { Role } from "../../src/shared/types";

/** Вне недель, на которые мок расписания создаёт уроки. */
const DAY = "2020-10-01";

describe("Профиль ученика: расписание класса (BE-214)", () => {
  let schedules: MockScheduleRepository;
  let useCase: GetUserProfileUseCase;

  beforeEach(() => {
    schedules = new MockScheduleRepository();
    useCase = new GetUserProfileUseCase(new MockUserRepository(), schedules);
  });

  /** Расписание с одним уроком, id урока — `lessonId`. */
  const dayOf = (groupId: string, lessonId: string) => {
    const lesson = new Lesson(lessonId, "Алгебра", "teacher-1", TimeSlot.create("09:00", "09:45").value, Room.create("305", "A", 3).value, 3);
    return new Schedule(`s-${lessonId}`, groupId, new Date(DAY), [lesson], new Date(DAY));
  };
  /** Класс user-1 в профиле — «10-А». */
  const lessonIds = async (userId = "user-1", role: Role = "STUDENT") => {
    const result = await useCase.execute({ targetUserId: "user-1", viewer: { userId, role }, date: DAY });
    return result.value.todayLessons.map((l) => l.id);
  };

  it("есть расписания «10А» и «10-А» — берётся класс из профиля", async () => {
    await schedules.save(dayOf("10А", "normalized"));
    await schedules.save(dayOf("10-А", "exact"));

    await expect(lessonIds()).resolves.toEqual(["exact"]);
  });

  it("точного нет — берётся написание без дефиса, раньше поиска по id", async () => {
    await schedules.save(dayOf("10А", "normalized"));
    const byUser = jest.spyOn(schedules, "getScheduleByUserId");

    await expect(lessonIds()).resolves.toEqual(["normalized"]);
    expect(byUser).not.toHaveBeenCalled();
  });

  it("нет ни одного написания — поиск по id пользователя", async () => {
    await schedules.save(dayOf("10A", "by-user")); // латинская A: класс user-1 в моке

    await expect(lessonIds()).resolves.toEqual(["by-user"]);
  });

  it("другой ученик уроков не видит, расписание не читается", async () => {
    await schedules.save(dayOf("10-А", "exact"));
    const byDate = jest.spyOn(schedules, "getScheduleByDate");

    await expect(lessonIds("user-2")).resolves.toEqual([]);
    expect(byDate).not.toHaveBeenCalled();
  });
});
