import request from "supertest";
import express from "express";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/mock/MockScheduleRepository";
import { Schedule } from "../../src/domain/entities/Schedule";
import { Lesson } from "../../src/domain/entities/Lesson";
import { TimeSlot } from "../../src/domain/value-objects/TimeSlot";
import { Room } from "../../src/domain/value-objects/Room";
import { MockSessionRepository } from "../../src/infrastructure/database/memory/MockSessionRepository";
import { accessDeniedLogger } from "../../src/presentation/middleware/accessDeniedLogger";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { TEACHER_1, USER_1, USER_2, withUuidIds } from "../helpers/uuidIds";

function createApp() {
  const repo = withUuidIds(new MockUserRepository(), "users");
  const app = express();
  app.use(express.json());
  app.use("/api/users", userRoutes(repo));
  app.use(errorHandlerMiddleware);
  return { app, repo };
}

function makeToken(userId = USER_1, role: "STUDENT" | "TEACHER" | "ADMIN" = "STUDENT") {
  return signToken({
    userId,
    email: "ivan.petrov@primakov.school",
    role,
    permissions: [],
  });
}

describe("GET /api/users/teachers", () => {
  it("401 без токена авторизации", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/users/teachers");

    expect(res.status).toBe(401);
    expect(res.body).not.toHaveProperty("data");
  });

  it("401 с невалидным токеном", async () => {
    const { app } = createApp();
    const res = await request(app)
      .get("/api/users/teachers")
      .set("Authorization", "Bearer not-a-jwt");

    expect(res.status).toBe(401);
  });

  it.each(["STUDENT", "TEACHER", "ADMIN"] as const)("200 для роли %s", async (role) => {
    const { app } = createApp();
    const res = await request(app)
      .get("/api/users/teachers")
      .set("Authorization", `Bearer ${makeToken(USER_1, role)}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
  });

  it("200 и список преподавателей с токеном", async () => {
    const { app } = createApp();
    const res = await request(app)
      .get("/api/users/teachers")
      .set("Authorization", `Bearer ${makeToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data[0]).toHaveProperty("fullName");
    expect(Object.keys(res.body.data[0]).sort()).toEqual(["firstName", "fullName", "id", "lastName"]);
  });
});

describe("GET /api/users/me", () => {
  it("401 без токена авторизации", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/users/me");

    expect(res.status).toBe(401);
  });

  it("200 и данные текущего профиля с токеном", async () => {
    const { app } = createApp();
    const res = await request(app)
      .get("/api/users/me")
      .set("Authorization", `Bearer ${makeToken(USER_1)}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(res.body.data.id).toBe(USER_1);
    expect(res.body.data.email).toBe("ivan.petrov@primakov.school");
    expect(res.body.data).not.toHaveProperty("password");
    expect(res.body.data).not.toHaveProperty("passwordHash");
  });
});

describe("PUT /api/users/me", () => {
  it("401 без токена авторизации", async () => {
    const { app } = createApp();
    const res = await request(app).put("/api/users/me").send({ firstName: "Иван" });

    expect(res.status).toBe(401);
  });

  it("200 при успешном обновлении профиля", async () => {
    const { app } = createApp();
    const res = await request(app)
      .put("/api/users/me")
      .set("Authorization", `Bearer ${makeToken(USER_1)}`)
      .send({ firstName: "Иван", lastName: "Иванов" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(res.body.data.firstName).toBe("Иван");
    expect(res.body.data.lastName).toBe("Иванов");
  });

  it("400 если передано пустое имя", async () => {
    const { app } = createApp();
    const res = await request(app)
      .put("/api/users/me")
      .set("Authorization", `Bearer ${makeToken(USER_1)}`)
      .send({ firstName: "   " });

    expect(res.status).toBe(400);
    expect(res.body.status).toBe("error");
  });
});

describe("PUT /api/users/me/password", () => {
  it("401 без токена авторизации", async () => {
    const { app } = createApp();
    const res = await request(app).put("/api/users/me/password").send({
      currentPassword: "password123",
      newPassword: "NewPassword2026",
    });

    expect(res.status).toBe(401);
  });

  it("400 если не передан текущий или новый пароль", async () => {
    const { app } = createApp();
    const res = await request(app)
      .put("/api/users/me/password")
      .set("Authorization", `Bearer ${makeToken(USER_1)}`)
      .send({ currentPassword: "password123" });

    expect(res.status).toBe(400);
    expect(res.body.status).toBe("error");
  });

  it("400 если текущий пароль неверный", async () => {
    const { app } = createApp();
    const res = await request(app)
      .put("/api/users/me/password")
      .set("Authorization", `Bearer ${makeToken(USER_1)}`)
      .send({
        currentPassword: "WRONG_PASSWORD",
        newPassword: "NewPassword2026",
      });

    expect(res.status).toBe(400);
    expect(res.body.status).toBe("error");
    expect(res.body.error.message).toContain("Current password is incorrect");
  });

  it("200 при успешной смене пароля", async () => {
    const { app } = createApp();
    const res = await request(app)
      .put("/api/users/me/password")
      .set("Authorization", `Bearer ${makeToken(USER_1)}`)
      .send({
        currentPassword: "password123",
        newPassword: "NewPassword2026",
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(typeof res.body.data.token).toBe("string");
  });
});

describe("Profile extensions: avatarUrl and twoFactorEnabled", () => {
  it("200 обновление avatarUrl и twoFactorEnabled", async () => {
    const { app } = createApp();
    const res = await request(app)
      .put("/api/users/me")
      .set("Authorization", `Bearer ${makeToken(USER_1)}`)
      .send({
        avatarUrl: "data:image/jpeg;base64,/9j/4AAQ",
        twoFactorEnabled: true,
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(res.body.data.avatarUrl).toBe("data:image/jpeg;base64,/9j/4AAQ");
    expect(res.body.data.twoFactorEnabled).toBe(true);
  });
});

describe("GET /api/users/me/sessions", () => {
  it("401 без токена", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/users/me/sessions");
    expect(res.status).toBe(401);
  });

  it("200 возвращает активные сессии пользователя", async () => {
    const { app } = createApp();
    const res = await request(app)
      .get("/api/users/me/sessions")
      .set("Authorization", `Bearer ${makeToken("user-1")}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data[0]).toHaveProperty("device");
    expect(res.body.data[0]).toHaveProperty("ipAddress");
  });
});

describe("DELETE /api/users/me/sessions/:sessionId", () => {
  it("401 без токена", async () => {
    const { app } = createApp();
    const res = await request(app).delete("/api/users/me/sessions/session-2");
    expect(res.status).toBe(401);
  });

  it("200 отзывает сессию", async () => {
    const { app } = createApp();
    const res = await request(app)
      .delete("/api/users/me/sessions/session-2")
      .set("Authorization", `Bearer ${makeToken("user-1")}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
  });
});

describe("DELETE /api/users/me/sessions/:sessionId: чужая сессия (BE-192)", () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => warn.mockRestore());

  function createSessionApp() {
    const sessions = new MockSessionRepository();
    const app = express();
    app.use(express.json());
    app.use("/api", accessDeniedLogger);
    app.use("/api/users", userRoutes(new MockUserRepository(), { sessionRepository: sessions }));
    app.use(errorHandlerMiddleware);
    return { app, sessions };
  }

  const revoke = (app: express.Express, userId: string, sessionId = "session-2") =>
    request(app).delete(`/api/users/me/sessions/${sessionId}`).set("Authorization", `Bearer ${makeToken(userId)}`);

  it("403, сессия остаётся активной, отказ записан в лог", async () => {
    const { app, sessions } = createSessionApp();

    const res = await revoke(app, USER_2);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("AUTHZ_ERROR");
    expect((await sessions.findById("session-2")).value).not.toBeNull();
    const entry = { userId: USER_2, role: "STUDENT", method: "DELETE", path: "/api/users/me/sessions/session-2" };
    expect(warn.mock.calls).toEqual([[`[ACCESS_DENIED] ${JSON.stringify(entry)}`]]);
  });

  it("своя — 200, уже отозванная и несуществующая — 400 без записи в лог", async () => {
    const { app } = createSessionApp();

    const own = await revoke(app, "user-1");
    const again = await revoke(app, "user-1");
    const missing = await revoke(app, "user-1", "no-such");

    expect([own.status, again.status, missing.status]).toEqual([200, 400, 400]);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("GET /api/users/me/notifications", () => {
  it("401 без токена", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/users/me/notifications");
    expect(res.status).toBe(401);
  });

  it("200 возвращает настройки уведомлений", async () => {
    const { app } = createApp();
    const res = await request(app)
      .get("/api/users/me/notifications")
      .set("Authorization", `Bearer ${makeToken(USER_1)}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(res.body.data).toHaveProperty("pushEnabled");
    expect(res.body.data).toHaveProperty("deadlineNotifications");
    expect(res.body.data).toHaveProperty("scheduleNotifications");
    expect(res.body.data).toHaveProperty("announcementNotifications");
  });
});

describe("PUT /api/users/me/notifications", () => {
  it("401 без токена", async () => {
    const { app } = createApp();
    const res = await request(app).put("/api/users/me/notifications").send({ pushEnabled: false });
    expect(res.status).toBe(401);
  });

  it("200 обновляет настройки уведомлений", async () => {
    const { app } = createApp();
    const res = await request(app)
      .put("/api/users/me/notifications")
      .set("Authorization", `Bearer ${makeToken(USER_1)}`)
      .send({
        pushEnabled: false,
        deadlineNotifications: true,
        scheduleNotifications: false,
        announcementNotifications: true,
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(res.body.data.pushEnabled).toBe(false);
    expect(res.body.data.scheduleNotifications).toBe(false);
    expect(res.body.data.announcementNotifications).toBe(true);
  });
});

describe("GET /api/users/me/stats", () => {
  it("401 без токена", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/users/me/stats");
    expect(res.status).toBe(401);
  });

  it("200 возвращает академическую статистику студента", async () => {
    const { app } = createApp();
    const res = await request(app)
      .get("/api/users/me/stats")
      .set("Authorization", `Bearer ${makeToken(USER_1)}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(res.body.data).toHaveProperty("gpa");
    expect(res.body.data).toHaveProperty("attendanceRate");
    expect(res.body.data).toHaveProperty("totalLessons");
    expect(res.body.data).toHaveProperty("completedDeadlines");
    expect(res.body.data).toHaveProperty("pendingDeadlines");
  });
});


// ───────────────────────────────────────────
// Видимость ПДн (VIS-01, docs/features.md §3.5):
// телефон, Telegram, VK и дату рождения видят только сам пользователь и администрация.
// MockUserRepository: user-1 — Иван Петров, user-2 — Мария Соколова (STUDENT, 10-А), teacher-1 — TEACHER.
// ───────────────────────────────────────────
const PRIVATE_FIELDS = ["phone", "telegram", "vkId", "birthDate"] as const;
const authAs = (userId: string, role: "STUDENT" | "TEACHER" | "ADMIN" | "SUPERADMIN") =>
  `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: [] })}`;

function expectNoPrivate(u: Record<string, unknown>) {
  PRIVATE_FIELDS.forEach((f) => expect(u).not.toHaveProperty(f));
}

describe("GET /api/users/directory — видимость контактов", () => {
  async function directoryAs(userId: string, role: "STUDENT" | "TEACHER" | "ADMIN" | "SUPERADMIN", query = "") {
    const { app } = createApp();
    return request(app).get(`/api/users/directory${query}`).set("Authorization", authAs(userId, role));
  }
  const find = (res: request.Response, id: string) => res.body.data.users.find((u: { id: string }) => u.id === id);

  it("401 без токена", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/users/directory");
    expect(res.status).toBe(401);
  });

  it.each([
    [USER_1, "STUDENT"],
    [TEACHER_1, "TEACHER"],
  ] as const)("%s (%s) видит публичные поля другого ученика, но не его контакты", async (userId, role) => {
    const res = await directoryAs(userId, role, "?groupName=10-А");

    expect(res.status).toBe(200);
    const other = find(res, USER_2);
    expect(other).toBeDefined();
    expect(other.fullName).toBe("Соколова Мария");
    expect(other.email).toBeDefined();
    expect(other.groupName).toBe("10-А");
    expectNoPrivate(other);
  });

  it("ученик не видит контакты учителя", async () => {
    const res = await directoryAs(USER_1, "STUDENT", "?role=TEACHER");
    const teacher = find(res, TEACHER_1);
    expect(teacher).toBeDefined();
    expectNoPrivate(teacher);
  });

  it("пользователь видит собственные контакты", async () => {
    const res = await directoryAs(USER_2, "STUDENT", "?groupName=10-А");
    expect(find(res, USER_2).phone).toBe("+7 (999) 222-33-44");
  });

  it.each(["ADMIN", "SUPERADMIN"] as const)("%s видит контакты учеников", async (role) => {
    const res = await directoryAs("admin-1", role, "?groupName=10-А");
    const other = find(res, USER_2);
    expect(other.phone).toBe("+7 (999) 222-33-44");
    expect(other.birthDate).toBe("2010-07-25");
  });

  it.each(["STUDENT", "TEACHER", "STAFF", "ADMIN", "SUPERADMIN"])("role=%s — фильтр по роли", async (role) => {
    const res = await directoryAs(USER_1, "STUDENT", `?role=${role}&limit=7`);

    expect(res.status).toBe(200);
    expect(res.body.data.limit).toBe(7);
    expect(res.body.data.users.every((u: { role: string }) => u.role === role)).toBe(true);
  });

  it.each(["?role=HACKER", "?role=student", "?role=", "?role=STUDENT&role=ADMIN", "?role[x]=STUDENT"])(
    "неизвестная роль → 400: %s",
    async (q) => {
      const res = await directoryAs(USER_1, "STUDENT", q);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(res.body.error.details[0].field).toBe("role");
    }
  );

  it("limit ограничен 100", async () => {
    const res = await directoryAs(USER_1, "STUDENT", "?limit=100000");
    expect(res.status).toBe(200);
    expect(res.body.data.limit).toBe(100);
  });

  it.each(["?limit=-5&page=-3", "?limit=abc&page=xyz", "?limit=0&page=0"])("некорректные page/limit нормализуются: %s", async (q) => {
    const res = await directoryAs(USER_1, "STUDENT", q);
    expect(res.status).toBe(200);
    expect(res.body.data.page).toBeGreaterThanOrEqual(1);
    expect(res.body.data.limit).toBeGreaterThanOrEqual(1);
    expect(res.body.data.limit).toBeLessThanOrEqual(100);
  });
});

describe("GET /api/users/:id/profile — видимость контактов", () => {
  async function profileAs(targetId: string, userId: string, role: "STUDENT" | "TEACHER" | "ADMIN" | "SUPERADMIN") {
    const { app } = createApp();
    return request(app).get(`/api/users/${targetId}/profile`).set("Authorization", authAs(userId, role));
  }

  it("401 без токена", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/users/${USER_2}/profile`);
    expect(res.status).toBe(401);
  });

  it("ученик видит профиль одноклассника без контактов и даты рождения", async () => {
    const res = await profileAs(USER_2, USER_1, "STUDENT");

    expect(res.status).toBe(200);
    expect(res.body.data.fullName).toBe("Соколова Мария");
    expect(res.body.data.groupName).toBe("10-А");
    expectNoPrivate(res.body.data);
  });

  it("ученик видит профиль учителя без личных контактов", async () => {
    const res = await profileAs(TEACHER_1, USER_1, "STUDENT");
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBeDefined();
    expectNoPrivate(res.body.data);
  });

  it("учитель не видит контакты ученика (до назначения классных руководителей, ROLE-01)", async () => {
    const res = await profileAs(USER_2, TEACHER_1, "TEACHER");
    expectNoPrivate(res.body.data);
  });

  it("собственный профиль — с контактами", async () => {
    const res = await profileAs(USER_2, USER_2, "STUDENT");
    expect(res.body.data.phone).toBe("+7 (999) 222-33-44");
    expect(res.body.data.telegram).toBe("@maria_sokolova_gym");
    expect(res.body.data.birthDate).toBe("2010-07-25");
  });

  it("администратор видит контакты", async () => {
    const res = await profileAs(USER_2, "admin-1", "ADMIN");
    expect(res.body.data.phone).toBe("+7 (999) 222-33-44");
  });
});

describe("Ревью приватности: косвенные утечки", () => {
  it("isBirthdayToday не отдаётся чужим пользователям (иначе за год восстанавливается дата рождения)", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/users/directory?groupName=10-А").set("Authorization", authAs(USER_1, "STUDENT"));
    const other = res.body.data.users.find((u: { id: string }) => u.id === USER_2);
    expect(other).not.toHaveProperty("isBirthdayToday");
  });

  it("профиль деактивированного пользователя не виден ученику, но виден администратору", async () => {
    const { app, repo } = createApp();
    const target = (await repo.findById(USER_2)).value!;
    target.isActive = false;

    const asStudent = await request(app).get(`/api/users/${USER_2}/profile`).set("Authorization", authAs(USER_1, "STUDENT"));
    const asAdmin = await request(app).get(`/api/users/${USER_2}/profile`).set("Authorization", authAs("admin-1", "ADMIN"));

    expect(asStudent.status).toBe(404);
    expect(asAdmin.status).toBe(200);
  });
});

describe("Профиль: уроки чужого ученика не раскрываются", () => {
  // Групповой поиск расписания в Postgres возвращает персональное расписание какого-то ученика класса,
  // поэтому чужому ученику уроки профиля не показываются.
  it("ученик видит профиль одноклассника без todayLessons", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/users/${USER_2}/profile?date=2026-11-02`).set("Authorization", authAs(USER_1, "STUDENT"));
    expect(res.status).toBe(200);
    expect(res.body.data.todayLessons).toEqual([]);
  });
});

describe("Профиль учителя: только его уроки за дату (BE-167)", () => {
  const lesson = (id: string, teacherId: string, teacherName: string) =>
    new Lesson(id, "Алгебра", teacherId, TimeSlot.create("09:00", "09:45").value, Room.create("305", "A", 3).value, 3, false, undefined, teacherName);

  it("уроки тёзки и другого дня не попадают в todayLessons", async () => {
    const users = withUuidIds(new MockUserRepository(), "users");
    const schedules = new MockScheduleRepository();
    const teacher = (await users.findById(TEACHER_1)).value!;
    const name = `${teacher.firstName} ${teacher.lastName}`;
    await schedules.save(new Schedule("s1", "9A", new Date("2027-03-01"), [lesson("own", TEACHER_1, name)], new Date()));
    await schedules.save(new Schedule("s2", "9B", new Date("2027-03-01"), [lesson("namesake", USER_2, name)], new Date()));
    await schedules.save(new Schedule("s3", "9A", new Date("2027-03-02"), [lesson("other-day", TEACHER_1, name)], new Date()));
    const app = express();
    app.use("/api/users", userRoutes(users, { scheduleRepository: schedules }));
    app.use(errorHandlerMiddleware);

    const res = await request(app)
      .get(`/api/users/${TEACHER_1}/profile?date=2027-03-01`)
      .set("Authorization", `Bearer ${makeToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.data.todayLessons).toEqual([
      {
        id: "own", subject: "Алгебра", teacherId: TEACHER_1, teacherName: name,
        startTime: "09:00", endTime: "09:45", room: "305", floor: 3, hasHomework: false,
      },
    ]);
  });
});
