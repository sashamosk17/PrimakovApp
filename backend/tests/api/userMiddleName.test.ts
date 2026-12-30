/** BE-304: отчество вводит администрация; ответы отдают его добавочным полем middleName и в fullName. */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { scheduleRoutes } from "../../src/presentation/routes/scheduleRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/mock/MockAnnouncementRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Lesson } from "../../src/domain/entities/Lesson";
import { Schedule } from "../../src/domain/entities/Schedule";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Room } from "../../src/domain/value-objects/Room";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";

const TEACHER_ID = "3f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";
const STUDENT_ID = "4f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";
const OTHER_ID = "5f1c9a52-7b1e-4c2a-9d4f-1a2b3c4d5e6f";

const as = (role: Role, userId = "someone") => ({
  Authorization: `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: [] })}`,
});

function person(id: string, lastName: string, firstName: string, role: Role, middleName?: string): User {
  const user = new User(id, Email.create(`${id}@primakov.school`).value, Password.fromHash("x"), firstName, lastName, role, new Date());
  user.middleName = middleName;
  user.groupName = role === "STUDENT" ? "10-А" : undefined;
  return user;
}

function createApp() {
  const users = new MockUserRepository([
    person(TEACHER_ID, "Соколова", "Елена", "TEACHER", "Андреевна"),
    person(OTHER_ID, "Быстров", "Олег", "TEACHER"),
    person(STUDENT_ID, "Петров", "Иван", "STUDENT", "Сергеевич"),
  ]);
  const schedules = new MockScheduleRepository();
  const audit = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes({
    userRepository: users,
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
    announcementRepository: new MockAnnouncementRepository(),
    auditRepository: audit,
  }));
  app.use("/api/users", userRoutes(users, { sessionRepository: users.sessions, scheduleRepository: schedules }));
  app.use("/api/schedule", scheduleRoutes(schedules, users));
  app.use(errorHandlerMiddleware);
  const middleNameOf = async (id: string) => (await users.findById(id)).value!.middleName;
  return { app, users, schedules, audit, middleNameOf };
}

const newUser = { email: "new.teacher@primakov.school", firstName: "Анна", lastName: "Орлова", role: "TEACHER" };

describe("Отчество в учётке (администрация)", () => {
  it("создаётся вместе с учёткой, пробелы по краям срезаются", async () => {
    const { app } = createApp();
    const res = await request(app).post("/api/admin/users").set(as("ADMIN")).send({ ...newUser, middleName: " Игоревна " });

    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ firstName: "Анна", lastName: "Орлова", middleName: "Игоревна" });
  });

  it("необязательно: без него учётка создаётся как раньше", async () => {
    const { app } = createApp();
    const res = await request(app).post("/api/admin/users").set(as("ADMIN")).send(newUser);

    expect(res.status).toBe(201);
    expect(res.body.data.user.middleName).toBeNull();
  });

  it("пакетный импорт принимает отчество", async () => {
    const { app, users } = createApp();
    const res = await request(app).post("/api/admin/users/import").set(as("ADMIN")).send({ users: [{ ...newUser, middleName: "Игоревна" }] });

    expect(res.status).toBe(200);
    expect((await users.findByEmail(newUser.email)).value!.middleName).toBe("Игоревна");
  });

  it.each([null, "", "  "])("%j очищает отчество", async (empty) => {
    const { app, middleNameOf } = createApp();
    const res = await request(app).put(`/api/admin/users/${TEACHER_ID}`).set(as("ADMIN")).send({ middleName: empty });

    expect(res.status).toBe(200);
    expect(await middleNameOf(TEACHER_ID)).toBeUndefined();
  });

  it("правка других полей отчество не стирает, ответ его отдаёт", async () => {
    const { app, middleNameOf } = createApp();
    const res = await request(app).put(`/api/admin/users/${TEACHER_ID}`).set(as("ADMIN")).send({ firstName: "Алёна" });

    expect(res.body.data).toMatchObject({ firstName: "Алёна", middleName: "Андреевна" });
    expect(await middleNameOf(TEACHER_ID)).toBe("Андреевна");
  });

  it.each([{ middleName: "а".repeat(101) }, { middleName: 5 }, { middleName: { $ne: "" } }])("%j → 400", async (body) => {
    const { app, middleNameOf } = createApp();
    const res = await request(app).put(`/api/admin/users/${TEACHER_ID}`).set(as("ADMIN")).send(body);

    expect(res.status).toBe(400);
    expect(await middleNameOf(TEACHER_ID)).toBe("Андреевна");
  });

  it("без токена — 401, ученик и учитель — 403", async () => {
    const { app, middleNameOf } = createApp();
    const put = () => request(app).put(`/api/admin/users/${TEACHER_ID}`).send({ middleName: "Чужое" });

    expect((await put()).status).toBe(401);
    expect((await put().set(as("STUDENT", STUDENT_ID))).status).toBe(403);
    expect((await put().set(as("TEACHER", TEACHER_ID))).status).toBe(403);
    expect(await middleNameOf(TEACHER_ID)).toBe("Андреевна");
  });

  it("в журнал аудита отчество не попадает", async () => {
    const { app, audit } = createApp();
    await request(app).put(`/api/admin/users/${TEACHER_ID}`).set(as("ADMIN")).send({ middleName: "Игоревна" });
    await request(app).post("/api/admin/users").set(as("ADMIN")).send({ ...newUser, middleName: "Игоревна" });

    const logs = (await audit.getRecent()).value;
    expect(JSON.stringify(logs)).toContain("users");
    expect(JSON.stringify(logs)).not.toContain("Игоревна");
  });

  it("удаление учётки стирает отчество", async () => {
    const { app, users } = createApp();
    const user = (await users.findById(TEACHER_ID)).value!;
    expect((await request(app).delete(`/api/admin/users/${TEACHER_ID}`).set(as("ADMIN"))).status).toBe(200);

    expect(user.middleName).toBeUndefined();
  });
});

describe("Отчество в ответах приложению", () => {
  it("список учителей: ФИО целиком, прежние поля на месте", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/users/teachers").set(as("STUDENT", STUDENT_ID));

    expect(res.body.data).toEqual([
      { id: OTHER_ID, firstName: "Олег", lastName: "Быстров", middleName: null, fullName: "Быстров Олег" },
      { id: TEACHER_ID, firstName: "Елена", lastName: "Соколова", middleName: "Андреевна", fullName: "Соколова Елена Андреевна" },
    ]);
  });

  it("расписание называет учителя по ФИО", async () => {
    const { app, schedules } = createApp();
    const lesson = new Lesson("l1", "Алгебра", TEACHER_ID, TimeSlot.create("09:00", "09:45").value, Room.create("305", "A", 3).value, 3, false);
    await schedules.save(new Schedule("s1", "10-А", new Date("2027-03-01"), [lesson], new Date()));

    const res = await request(app).get(`/api/schedule/${encodeURIComponent("10-А")}?date=2027-03-01`).set(as("ADMIN"));

    expect(res.body.data.lessons[0].teacherName).toBe("Соколова Елена Андреевна");
  });

  it.each(["profile", "directory"] as const)("%s: отчество учителя видят все, ученика — он сам и администрация", async (source) => {
    const { app } = createApp();
    const read = async (targetId: string, viewer: { Authorization: string }) => {
      const res = await request(app).get(source === "profile" ? `/api/users/${targetId}/profile` : "/api/users/directory").set(viewer);
      return source === "profile" ? res.body.data : res.body.data.users.find((u: { id: string }) => u.id === targetId);
    };

    expect(await read(TEACHER_ID, as("STUDENT", STUDENT_ID))).toMatchObject({ middleName: "Андреевна", fullName: "Соколова Елена Андреевна" });
    const stranger = await read(STUDENT_ID, as("STUDENT", OTHER_ID));
    expect(stranger.fullName).toBe("Петров Иван");
    expect(stranger).not.toHaveProperty("middleName");
    expect((await read(STUDENT_ID, as("STUDENT", STUDENT_ID))).fullName).toBe("Петров Иван Сергеевич");
    expect((await read(STUDENT_ID, as("ADMIN"))).middleName).toBe("Сергеевич");
  });

  it("поиск в справочнике находит учителя по отчеству, а ученика — нет", async () => {
    const { app } = createApp();
    const search = async (query: string) =>
      (await request(app).get("/api/users/directory").query({ query }).set(as("STUDENT", OTHER_ID))).body.data.users.map((u: { id: string }) => u.id);

    expect(await search("андрее")).toEqual([TEACHER_ID]);
    expect(await search("сергеев")).toEqual([]);
  });

  it("сам себе отчество через профиль не меняют", async () => {
    const { app, middleNameOf } = createApp();
    const res = await request(app).put("/api/users/me").set(as("TEACHER", TEACHER_ID)).send({ middleName: "Другая" });

    expect(res.status).toBe(400);
    expect(await middleNameOf(TEACHER_ID)).toBe("Андреевна");
  });
});
