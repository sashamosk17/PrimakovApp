/**
 * BE-213: комментарий администратора к замене («болеет») видят только учителя и администрация.
 * Ученик и STAFF поля `substitutionComment` не получают вовсе.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { scheduleRoutes } from "../../src/presentation/routes/scheduleRoutes";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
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
const SCHEDULE_ID = "55555555-0000-4000-8000-000000000001";
const COMMENT = "болеет";
const HOMEWORK = "§5";

/** У ученика id владельца профиля: свои уроки он видит, комментарий — нет. */
const auth = (role: Role) => {
  const userId = role === "STUDENT" ? USER_1 : `${role.toLowerCase()}-viewer`;
  const token = signToken({ userId, email: "viewer@primakov.school", role, permissions: ROLE_PERMISSIONS[role] || [] });
  return { Authorization: `Bearer ${token}` };
};

async function createApp() {
  const userRepository = withUuidIds(new MockUserRepository(), "users");
  const scheduleRepository = new MockScheduleRepository();
  const auditRepository = new MockAuditRepository();
  const lesson = new Lesson(
    LESSON_ID, "Алгебра", "teacher-old", TimeSlot.create("09:00", "09:45").value, Room.create("305", "A", 3).value, 3, true, HOMEWORK,
  );
  const schedule = new Schedule(SCHEDULE_ID, GROUP, new Date(DAY), [lesson], new Date(DAY));
  await scheduleRepository.save(schedule);
  // Мок ищет класс по коротким id пользователей, в тесте они заменены на UUID
  jest.spyOn(scheduleRepository, "getScheduleByUserId").mockImplementation(async () => Result.ok(schedule));

  const app = express();
  app.use(express.json());
  app.use("/api/schedule", scheduleRoutes(scheduleRepository, userRepository));
  app.use("/api/users", userRoutes(userRepository, { sessionRepository: userRepository.sessions, scheduleRepository }));
  app.use("/api/admin", adminRoutes({
    userRepository,
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
    scheduleRepository,
    auditRepository,
  }));
  app.use(errorHandlerMiddleware);

  const substitute = (comment?: string) =>
    request(app)
      .patch(`/api/admin/schedules/lessons/${LESSON_ID}/substitute`)
      .set(auth("ADMIN"))
      .send({ newTeacherId: TEACHER_1, comment });
  return { app, auditRepository, substitute };
}

const BY_GROUP = `/api/schedule/${encodeURIComponent(GROUP)}`;
const BY_DATE = `${BY_GROUP}/${DAY}`;
const BY_STUDENT = `/api/schedule/user/${USER_1}/${DAY}`;
const BY_TEACHER = `/api/schedule/user/${TEACHER_1}/${DAY}`;
const STUDENT_PROFILE = `/api/users/${USER_1}/profile?date=${DAY}`;
const TEACHER_PROFILE = `/api/users/${TEACHER_1}/profile?date=${DAY}`;
const ADMIN_PROFILE = `/api/admin/users/${USER_1}/profile?date=${DAY}`;
const ALL_READS = [BY_GROUP, BY_DATE, BY_STUDENT, BY_TEACHER, STUDENT_PROFILE, TEACHER_PROFILE];


const cases = (roles: Role[], urls: string[]) => roles.flatMap((role) => urls.map((url): [Role, string] => [role, url]));

describe("Комментарий к замене учителя (BE-213)", () => {
  const readLesson = async (role: Role, url: string) => {
    const { app, substitute } = await createApp();
    expect((await substitute(COMMENT)).status).toBe(200);
    const res = await request(app).get(url).set(auth(role));
    expect(res.status).toBe(200);
    return { lesson: (res.body.data.lessons ?? res.body.data.todayLessons)[0], text: res.text };
  };

  it.each([...cases(["STUDENT"], [BY_STUDENT, BY_TEACHER, STUDENT_PROFILE, TEACHER_PROFILE]), ...cases(["STAFF"], ALL_READS)])(
    "%s не получает комментарий: %s",
    async (role, url) => {
      const { lesson, text } = await readLesson(role, url);

      expect(lesson).toMatchObject({ id: LESSON_ID, teacherId: TEACHER_1 });
      expect(lesson).not.toHaveProperty("substitutionComment");
      expect(text).not.toContain(COMMENT);
    },
  );

  it.each([...cases(["TEACHER", "ADMIN", "SUPERADMIN"], ALL_READS), ...cases(["ADMIN", "SUPERADMIN"], [ADMIN_PROFILE])])(
    "%s получает комментарий отдельно от ДЗ: %s",
    async (role, url) => {
      const { lesson } = await readLesson(role, url);

      expect(lesson).toMatchObject({ homeworkDescription: HOMEWORK, substitutionComment: COMMENT });
    },
  );

  it("администратор видит комментарий в ответе замены и в списке расписаний", async () => {
    const { app, substitute } = await createApp();

    const substituted = await substitute(COMMENT);
    const list = await request(app).get("/api/admin/schedules").set(auth("ADMIN"));

    const expected = { id: LESSON_ID, homeworkDescription: HOMEWORK, substitutionComment: COMMENT };
    expect(substituted.body.data).toMatchObject(expected);
    const listed = list.body.data.find((s: { id: string }) => s.id === SCHEDULE_ID);
    expect(listed.lessons[0]).toMatchObject(expected);
  });

  it.each<Role>(["STUDENT", "STAFF", "TEACHER"])("%s не открывает админский список расписаний", async (role) => {
    const { app } = await createApp();

    expect((await request(app).get("/api/admin/schedules").set(auth(role))).status).toBe(403);
  });

  it("новая замена без комментария убирает прежний", async () => {
    const { app, substitute } = await createApp();
    await substitute(COMMENT);

    await substitute();

    const res = await request(app).get(BY_DATE).set(auth("TEACHER"));
    expect(res.body.data.lessons[0].homeworkDescription).toBe(HOMEWORK);
    expect(res.text).not.toContain(COMMENT);
  });

  it("комментарий не попадает в журнал аудита", async () => {
    const { auditRepository, substitute } = await createApp();

    await substitute(COMMENT);
    await new Promise((resolve) => setImmediate(resolve));

    const entries = (await auditRepository.getRecent()).value;
    expect(entries).toHaveLength(1);
    expect(JSON.stringify(entries)).not.toContain(COMMENT);
  });
});
