/**
 * BE-144: сбой хранилища в админке — 500 INTERNAL_ERROR без текста, а не 400 с ошибкой pg и не пустой список.
 * Ожидаемые отказы репозитория (занятый email, предмет с таким именем) — 409.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/memory/MockAnnouncementRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockBoardingRepository } from "../../src/infrastructure/database/memory/MockBoardingRepository";
import { MockCanteenMenuRepository } from "../../src/infrastructure/database/memory/MockCanteenMenuRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockSubjectRepository } from "../../src/infrastructure/database/memory/MockSubjectRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { Subject } from "../../src/domain/entities/Subject";
import { User } from "../../src/domain/entities/User";
import { Lesson } from "../../src/domain/entities/Lesson";
import { Schedule } from "../../src/domain/entities/Schedule";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Room } from "../../src/domain/value-objects/Room";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { USER_EMAIL_TAKEN } from "../../src/domain/repositories/IUserRepository";
import { Result } from "../../src/shared/Result";
import { STORAGE_FAILURE } from "../../src/shared/storageFailure";
import { signToken } from "../../src/shared/utils/jwt";

const INTERNAL_ERROR = { status: "error", error: { code: "INTERNAL_ERROR", message: "Internal server error" } };
const DB_ERROR = 'insert or update on table "teacher_subjects" violates foreign key constraint "secret_fkey"';
const uuid = (n: number) => `3f1f7c7e-4a57-4b5e-9a0e-0000000000${String(n).padStart(2, "0")}`;
const [USER, TEACHER, SUBJECT, SCHEDULE, LESSON, MENU, ITEM, NEWS] = [1, 2, 3, 4, 5, 6, 7, 8].map(uuid);
const DAY = "2026-11-02";
const auth = {
  Authorization: `Bearer ${signToken({ userId: uuid(99), email: "root@primakov.school", role: "SUPERADMIN", permissions: [] })}`,
};

const makeUser = (id: string, email: string, role: "STUDENT" | "TEACHER") =>
  new User(id, Email.create(email).value, Password.fromHash("x"), "Имя", "Фамилия", role, new Date(), new Date(), true);

async function createContext() {
  const users = new MockUserRepository();
  await users.save(makeUser(USER, "student@primakov.school", "STUDENT"));
  await users.save(makeUser(TEACHER, "new.teacher@primakov.school", "TEACHER"));
  const subjects = new MockSubjectRepository();
  await subjects.create(new Subject(SUBJECT, "Астрономия", undefined, new Date(), new Date()));
  const schedules = new MockScheduleRepository();
  const lesson = new Lesson(LESSON, "Физика", "teacher-1", TimeSlot.create("08:30", "09:15").value, Room.create("301", "A", 3).value, 3);
  await schedules.save(new Schedule(SCHEDULE, "10-Т", new Date(DAY), [lesson], new Date()));
  const canteen = new MockCanteenMenuRepository();
  const item = {
    id: ITEM, menuId: MENU, name: "Суп", isVegetarian: false, isVegan: false, displayOrder: 1, createdAt: new Date(),
  };
  await canteen.save({
    id: MENU, date: new Date(DAY), mealType: "LUNCH", isActive: true, items: [item], createdAt: new Date(), updatedAt: new Date(),
  });
  const announcements = new MockAnnouncementRepository();
  await announcements.save({
    id: NEWS, title: "Т", description: "О", content: "К", category: "EVENT", date: new Date(), createdAt: new Date(), authorId: USER,
  });
  const requests = new MockRequestRepository();
  const ratings = new MockRatingRepository();
  const boarding = new MockBoardingRepository();
  const auditLogs = new MockAuditRepository();

  const app = express();
  app.use(express.json());
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: users, requestRepository: requests, ratingRepository: ratings, announcementRepository: announcements,
      subjectRepository: subjects, scheduleRepository: schedules, canteenMenuRepository: canteen,
      boardingRepository: boarding, auditRepository: auditLogs,
    })
  );
  app.use(errorHandlerMiddleware);
  return { app, users, subjects, schedules, canteen, announcements, requests, ratings, boarding, auditLogs };
}
type Context = Awaited<ReturnType<typeof createContext>>;
type Method = "get" | "post" | "put" | "patch" | "delete";
type Case = [Method, string, string, object | undefined, (c: Context) => jest.SpyInstance];

const NEW_USER = { email: "fresh@primakov.school", firstName: "Имя", lastName: "Фамилия", role: "STUDENT" };
const NEW_LESSON = {
  scheduleId: SCHEDULE, subject: "Химия", teacherId: TEACHER, startTime: "12:00", endTime: "12:45", roomNumber: "205",
};
const SUBSTITUTE = { scheduleId: SCHEDULE, newTeacherId: TEACHER };
const NEW_MENU = { date: DAY, mealType: "DINNER" };
const DISH = { menuId: MENU, name: "Борщ" };
const WEEKS = { fromWeekStart: "2026-11-02", toWeekStart: "2026-11-09" };
const ANNOUNCEMENT = { title: "Т", category: "EVENT", content: "К" };

const lessonPath = `/schedules/${SCHEDULE}/lessons/${LESSON}`;
const substitutePath = `/schedules/lessons/${LESSON}/substitute`;

const cases: Case[] = [
  ["get", "/dashboard", "countByRole", undefined, (c) => jest.spyOn(c.users, "countByRole")],
  ["get", "/dashboard", "requests.getAll", undefined, (c) => jest.spyOn(c.requests, "getAll")],
  ["get", "/dashboard", "ratings.getAll", undefined, (c) => jest.spyOn(c.ratings, "getAll")],
  ["get", "/dashboard", "schedules.getAll", undefined, (c) => jest.spyOn(c.schedules, "getAll")],
  ["get", "/dashboard", "announcements.getAll", undefined, (c) => jest.spyOn(c.announcements, "getAll")],
  ["get", "/audit-logs", "getRecent", undefined, (c) => jest.spyOn(c.auditLogs, "getRecent")],
  ["get", "/audit-logs", "count", undefined, (c) => jest.spyOn(c.auditLogs, "count")],
  ["get", "/users", "findAll", undefined, (c) => jest.spyOn(c.users, "findAll")],
  ["post", "/users", "findByEmail", NEW_USER, (c) => jest.spyOn(c.users, "findByEmail")],
  ["post", "/users", "save", NEW_USER, (c) => jest.spyOn(c.users, "save")],
  ["patch", `/users/${USER}`, "findById", { firstName: "Н" }, (c) => jest.spyOn(c.users, "findById")],
  ["patch", `/users/${USER}`, "update", { firstName: "Н" }, (c) => jest.spyOn(c.users, "update")],
  ["patch", `/users/${USER}/status`, "findById", { isActive: false }, (c) => jest.spyOn(c.users, "findById")],
  ["patch", `/users/${USER}/status`, "setActive", { isActive: false }, (c) => jest.spyOn(c.users, "setActive")],
  ["delete", `/users/${USER}`, "findById", undefined, (c) => jest.spyOn(c.users, "findById")],
  ["delete", `/users/${USER}`, "delete", undefined, (c) => jest.spyOn(c.users, "delete")],
  ["post", `/users/${USER}/reset-password`, "findById", undefined, (c) => jest.spyOn(c.users, "findById")],
  ["post", `/users/${USER}/reset-password`, "updatePassword", undefined, (c) => jest.spyOn(c.users, "updatePassword")],
  ["get", "/requests", "getAll", undefined, (c) => jest.spyOn(c.requests, "getAll")],
  ["get", "/ratings", "getAll", undefined, (c) => jest.spyOn(c.ratings, "getAll")],
  ["get", "/subjects", "findAll", undefined, (c) => jest.spyOn(c.subjects, "findAll")],
  ["post", "/subjects", "create", { name: "Право" }, (c) => jest.spyOn(c.subjects, "create")],
  ["delete", `/subjects/${SUBJECT}`, "delete", undefined, (c) => jest.spyOn(c.subjects, "delete")],
  ["get", `/teachers/${TEACHER}/subjects`, "getTeacherSubjects", undefined, (c) => jest.spyOn(c.subjects, "getTeacherSubjects")],
  ["post", `/teachers/${TEACHER}/subjects`, "assignTeacherSubject", { subjectId: SUBJECT }, (c) => jest.spyOn(c.subjects, "assignTeacherSubject")],
  ["delete", `/teachers/${TEACHER}/subjects/${SUBJECT}`, "removeTeacherSubject", undefined, (c) => jest.spyOn(c.subjects, "removeTeacherSubject")],
  ["get", "/teacher-assignments", "getAllAssignments", undefined, (c) => jest.spyOn(c.subjects, "getAllAssignments")],
  ["get", "/schedules", "getAll", undefined, (c) => jest.spyOn(c.schedules, "getAll")],
  ["post", "/schedules", "getScheduleByDate", { groupId: "9-Я", date: DAY }, (c) => jest.spyOn(c.schedules, "getScheduleByDate")],
  ["post", "/schedules", "save", { groupId: "9-Я", date: DAY }, (c) => jest.spyOn(c.schedules, "save")],
  ["post", "/schedules/lessons", "users.findById", NEW_LESSON, (c) => jest.spyOn(c.users, "findById")],
  ["patch", substitutePath, "users.findById", SUBSTITUTE, (c) => jest.spyOn(c.users, "findById")],
  ["get", `/canteen/menu/${DAY}`, "getByDate", undefined, (c) => jest.spyOn(c.canteen, "getByDate")],
  ["post", "/canteen/menu", "findById", { ...NEW_MENU, id: MENU }, (c) => jest.spyOn(c.canteen, "findById")],
  ["post", "/canteen/menu", "getByDateAndMealType", NEW_MENU, (c) => jest.spyOn(c.canteen, "getByDateAndMealType")],
  ["post", "/canteen/menu", "save", NEW_MENU, (c) => jest.spyOn(c.canteen, "save")],
  ["post", "/canteen/menu", "update", { ...NEW_MENU, id: MENU }, (c) => jest.spyOn(c.canteen, "update")],
  ["post", "/canteen/items", "findById", DISH, (c) => jest.spyOn(c.canteen, "findById")],
  ["post", "/canteen/items", "addMenuItem", DISH, (c) => jest.spyOn(c.canteen, "addMenuItem")],
  ["put", `/canteen/items/${ITEM}`, "findById", DISH, (c) => jest.spyOn(c.canteen, "findById")],
  ["put", `/canteen/items/${ITEM}`, "updateMenuItem", DISH, (c) => jest.spyOn(c.canteen, "updateMenuItem")],
  ["delete", `/canteen/items/${ITEM}`, "removeMenuItem", undefined, (c) => jest.spyOn(c.canteen, "removeMenuItem")],
  ["post", "/canteen/copy-week", "getByDate", WEEKS, (c) => jest.spyOn(c.canteen, "getByDate")],
  ["post", "/canteen/copy-week", "save", WEEKS, (c) => jest.spyOn(c.canteen, "save")],
  ["post", "/announcements", "save", ANNOUNCEMENT, (c) => jest.spyOn(c.announcements, "save")],
  ["put", `/announcements/${NEWS}`, "getById", { title: "Н" }, (c) => jest.spyOn(c.announcements, "getById")],
  ["put", `/announcements/${NEWS}`, "save", { title: "Н" }, (c) => jest.spyOn(c.announcements, "save")],
  ["delete", `/announcements/${NEWS}`, "delete", undefined, (c) => jest.spyOn(c.announcements, "delete")],
];

/** Сбой — только исключение: методы без Result и правки урока (в Result у них уже STORAGE_FAILURE, тест ниже). */
const throwingCases: Case[] = [
  ["get", "/dashboard", "getBoardingRoster", undefined, (c) => jest.spyOn(c.boarding, "getBoardingRoster")],
  ["get", "/boarding/roster", "getBoardingRoster", undefined, (c) => jest.spyOn(c.boarding, "getBoardingRoster")],
  ["post", "/schedules/lessons", "addLesson", NEW_LESSON, (c) => jest.spyOn(c.schedules, "addLesson")],
  ["patch", substitutePath, "substituteTeacher", SUBSTITUTE, (c) => jest.spyOn(c.schedules, "substituteTeacher")],
  ["delete", lessonPath, "deleteLesson", undefined, (c) => jest.spyOn(c.schedules, "deleteLesson")],
];

describe("Сбой хранилища: админка (BE-144)", () => {
  let consoleError: jest.SpyInstance;
  beforeEach(() => {
    consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  const expectInternalError = async (testCase: Case, breakIt: (spy: jest.SpyInstance) => void) => {
    const [method, path, , body, spyOn] = testCase;
    const context = await createContext();
    const spy = spyOn(context);
    breakIt(spy);

    const res = await request(context.app)[method](`/api/admin${path}`).set(auth).send(body);

    expect(spy).toHaveBeenCalled();
    expect(res.status).toBe(500);
    expect(res.body).toEqual(INTERNAL_ERROR);
    expect(JSON.stringify(consoleError.mock.calls.map((call) => call.map(String)))).toContain("secret_fkey");
  };

  it.each([...cases, ...throwingCases])("%s %s: исключение %s → 500 без текста", async (...testCase) => {
    await expectInternalError(testCase, (spy) => spy.mockRejectedValue(new Error(DB_ERROR)));
  });

  it.each(cases)("%s %s: Result.fail %s → 500 без текста", async (...testCase) => {
    await expectInternalError(testCase, (spy) => spy.mockResolvedValue(Result.fail(DB_ERROR)));
  });

  it.each([
    ["post", "/schedules/lessons", "addLesson", NEW_LESSON],
    ["patch", substitutePath, "substituteTeacher", SUBSTITUTE],
    ["delete", lessonPath, "deleteLesson", undefined],
  ] as const)("%s %s: STORAGE_FAILURE из %s → 500 без текста (BE-169)", async (method, path, repoMethod, body) => {
    const { app, schedules } = await createContext();
    jest.spyOn(schedules, repoMethod).mockResolvedValue(Result.fail<never>(STORAGE_FAILURE));

    const res = await request(app)[method](`/api/admin${path}`).set(auth).send(body);

    expect(res.status).toBe(500);
    expect(res.body).toEqual(INTERNAL_ERROR);
  });

  it("импорт: сбой записи одной строки — в errors[] без текста БД, остальные учётки созданы", async () => {
    const context = await createContext();
    jest.spyOn(context.users, "save").mockResolvedValueOnce(Result.fail(DB_ERROR));

    const res = await request(context.app)
      .post("/api/admin/users/import")
      .set(auth)
      .send({ users: [NEW_USER, { ...NEW_USER, email: "second@primakov.school" }] });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ importedCount: 1, failedCount: 1 });
    expect(JSON.stringify(res.body)).not.toContain("secret_fkey");
  });
});

describe("Ожидаемые отказы репозитория — не 500 (BE-144)", () => {
  afterEach(() => jest.restoreAllMocks());

  it("предмет с таким именем → 409", async () => {
    const { app } = await createContext();

    const res = await request(app).post("/api/admin/subjects").set(auth).send({ name: " астрономия " });

    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe("Subject with this name already exists");
  });

  it("создание учётки с занятым email → 409, в том числе при гонке", async () => {
    const { app, users } = await createContext();
    const taken = await request(app).post("/api/admin/users").set(auth).send({ ...NEW_USER, email: "student@primakov.school" });
    jest.spyOn(users, "save").mockResolvedValue(Result.fail(USER_EMAIL_TAKEN));
    const race = await request(app).post("/api/admin/users").set(auth).send(NEW_USER);

    for (const res of [taken, race]) {
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe(USER_EMAIL_TAKEN);
    }
  });

  it("смена email на занятый → 409, учётка не меняется", async () => {
    const { app, users } = await createContext();

    const res = await request(app)
      .patch(`/api/admin/users/${USER}`)
      .set(auth)
      .send({ firstName: "Другое", email: "new.teacher@primakov.school" });

    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe(USER_EMAIL_TAKEN);
    expect((await users.findById(USER)).value).toMatchObject({ firstName: "Имя", email: { value: "student@primakov.school" } });
  });

  it("назначение несуществующего предмета → 404", async () => {
    const { app } = await createContext();

    const res = await request(app).post(`/api/admin/teachers/${TEACHER}/subjects`).set(auth).send({ subjectId: uuid(50) });

    expect(res.status).toBe(404);
  });

  it.each([
    ["/schedules", { groupId: "9-Я", date: "2026-13-45" }],
    ["/canteen/menu", { date: "+200000-01-01", mealType: "LUNCH" }],
    ["/canteen/menu", { id: "abc", date: DAY, mealType: "LUNCH" }],
  ])("%s %j → 400 до обращения к БД", async (path, body) => {
    const { app } = await createContext();

    const res = await request(app).post(`/api/admin${path}`).set(auth).send(body);

    expect(res.status).toBe(400);
  });
});
