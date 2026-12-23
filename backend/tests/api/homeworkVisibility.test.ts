/**
 * BE-96: у STAFF нет доступа к ДЗ, поэтому уроки приходят ему без текста ДЗ и отметки о нём.
 */
import request from "supertest";
import express from "express";
import { scheduleRoutes } from "../../src/presentation/routes/scheduleRoutes";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockScheduleRepository } from "../../src/infrastructure/database/mock/MockScheduleRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { Lesson } from "../../src/domain/entities/Lesson";
import { Schedule } from "../../src/domain/entities/Schedule";
import { Room } from "../../src/domain/value-objects/Room";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { Result } from "../../src/shared/Result";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";
import { TEACHER_1, USER_1, withUuidIds } from "../helpers/uuidIds";

/** Вне недель, на которые мок расписания создаёт уроки. */
const DAY = "2020-10-01";
const GROUP = "10-А";
const LESSON_ID = "44444444-0000-4000-8000-000000000001";
const HOMEWORK = "§5";

const auth = (role: Role) => {
  const userId = role === "STUDENT" ? USER_1 : `${role.toLowerCase()}-viewer`;
  const token = signToken({ userId, email: "viewer@primakov.school", role, permissions: ROLE_PERMISSIONS[role] || [] });
  return { Authorization: `Bearer ${token}` };
};

async function createApp() {
  const userRepository = withUuidIds(new MockUserRepository(), "users");
  const scheduleRepository = new MockScheduleRepository();
  const lesson = new Lesson(
    LESSON_ID, "Алгебра", TEACHER_1, TimeSlot.create("09:00", "09:45").value, Room.create("305", "A", 3).value, 3, true, HOMEWORK,
  );
  const schedule = new Schedule("55555555-0000-4000-8000-000000000001", GROUP, new Date(DAY), [lesson], new Date(DAY));
  await scheduleRepository.save(schedule);
  // Мок ищет класс по коротким id пользователей, в тесте они заменены на UUID
  jest.spyOn(scheduleRepository, "getScheduleByUserId").mockImplementation(async () => Result.ok(schedule));

  const app = express();
  app.use(express.json());
  app.use("/api/schedule", scheduleRoutes(scheduleRepository, userRepository));
  app.use("/api/users", userRoutes(userRepository, { sessionRepository: userRepository.sessions, scheduleRepository }));
  app.use(errorHandlerMiddleware);
  return app;
}

const BY_GROUP = `/api/schedule/${encodeURIComponent(GROUP)}`;
const PERSONAL_READS = [
  `/api/schedule/user/${USER_1}/${DAY}`,
  `/api/schedule/user/${TEACHER_1}/${DAY}`,
  `/api/users/${USER_1}/profile?date=${DAY}`,
  `/api/users/${TEACHER_1}/profile?date=${DAY}`,
];
const ALL_READS = [BY_GROUP, `${BY_GROUP}/${DAY}`, ...PERSONAL_READS];

const cases = (roles: Role[], urls: string[]) => roles.flatMap((role) => urls.map((url): [Role, string] => [role, url]));

async function readLesson(role: Role, url: string) {
  const res = await request(await createApp()).get(url).set(auth(role));
  expect(res.status).toBe(200);
  return { lesson: (res.body.data.lessons ?? res.body.data.todayLessons)[0], text: res.text };
}

describe("ДЗ в уроках расписания (BE-96)", () => {
  it.each(ALL_READS)("STAFF получает урок без ДЗ: %s", async (url) => {
    const { lesson, text } = await readLesson("STAFF", url);

    expect(lesson).toMatchObject({ id: LESSON_ID, subject: "Алгебра", teacherId: TEACHER_1, room: "305" });
    expect(lesson).not.toHaveProperty("homeworkDescription");
    expect(lesson).not.toHaveProperty("hasHomework");
    expect(text).not.toContain(HOMEWORK);
  });

  it.each([...cases(["STUDENT"], PERSONAL_READS), ...cases(["TEACHER", "ADMIN", "SUPERADMIN"], ALL_READS)])(
    "%s получает урок с ДЗ: %s",
    async (role, url) => {
      const { lesson } = await readLesson(role, url);

      expect(lesson).toMatchObject({ id: LESSON_ID, hasHomework: true, homeworkDescription: HOMEWORK });
    },
  );
});
