/**
 * ACC-01: корпоративные учётки выдаёт администрация.
 * Временный пароль генерирует сервер и показывает один раз; при первом входе пароль нужно сменить,
 * до смены доступна только смена пароля. Сброс и блокировка завершают старые сессии.
 * Существующие учётки (сид-данные) в режим обязательной смены не переводятся.
 */
import request from "supertest";
import express from "express";
import { hashSync } from "bcrypt";
import { authRoutes } from "../../src/presentation/routes/authRoutes";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { sessionGuard } from "../../src/presentation/middleware/sessionGuardMiddleware";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { passwordPolicySchema } from "../../src/domain/validation/passwordPolicy";
import { Role } from "../../src/shared/types";

const SEED_PASSWORD = "password123";
const STUDENT_ID = "5a1c7e90-3b2d-4f6a-8c1e-2d3f4a5b6c01";
const OTHER_ADMIN_ID = "7c3e90b2-5d4f-4b8c-8e3a-4f5b6c7d8e03";
const UNKNOWN_ID = "8d4fa1c3-6e5a-4c9d-9f4b-5a6c7d8e9f04";

async function createApp() {
  const userRepo = new MockUserRepository();
  const fixtureHash = hashSync(SEED_PASSWORD, 4);
  const add = (id: string, email: string, role: Role) =>
    userRepo.save(new User(id, Email.create(email).value!, Password.fromHash(fixtureHash), "Имя", "Фамилия", role, new Date()));
  await add(STUDENT_ID, "student@primakov.school", "STUDENT");
  await add(OTHER_ADMIN_ID, "admin2@primakov.school", "ADMIN");
  await add("root-1", "root@primakov.school", "SUPERADMIN");

  const app = express();
  app.use(express.json());
  app.use("/api", sessionGuard(userRepo, userRepo.sessions));
  app.use("/api/auth", authRoutes(userRepo, userRepo.sessions));
  app.use("/api/users", userRoutes(userRepo, { sessionRepository: userRepo.sessions }));
  app.use("/api/admin", adminRoutes({
    userRepository: userRepo,
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
  }));
  app.use(errorHandlerMiddleware);
  return { app, userRepo };
}

type App = Awaited<ReturnType<typeof createApp>>["app"];

async function login(app: App, email: string, password: string) {
  return request(app).post("/api/auth/login").send({ email, password });
}

async function tokenOf(app: App, email: string, password = SEED_PASSWORD): Promise<string> {
  const res = await login(app, email, password);
  expect(res.status).toBe(200);
  return res.body.data.token;
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const ADMIN = "admin@primakov.school";
const SUPERADMIN = "root@primakov.school";
const STUDENT = "student@primakov.school";

const newStudent = (email = "new.student@primakov.school") => ({
  email, firstName: "Пётр", lastName: "Новиков", role: "STUDENT",
});

describe("Существующие учётки (сид-данные)", () => {
  it("входят по старому паролю без обязательной смены и пользуются API", async () => {
    const { app } = await createApp();
    const res = await login(app, STUDENT, SEED_PASSWORD);

    expect(res.status).toBe(200);
    expect(res.body.data.user.mustChangePassword).toBe(false);
    const directory = await request(app).get("/api/users/directory").set(bearer(res.body.data.token));
    expect(directory.status).toBe(200);
  });
});

describe("POST /api/admin/users — учётка с временным паролем", () => {
  it("сервер генерирует временный пароль, показывает его один раз и требует смены при входе", async () => {
    const { app } = await createApp();
    const admin = await tokenOf(app, ADMIN);

    const res = await request(app).post("/api/admin/users").set(bearer(admin)).send(newStudent());

    expect(res.status).toBe(201);
    const { user, temporaryPassword, temporaryPasswordExpiresAt } = res.body.data;
    expect(passwordPolicySchema.safeParse(temporaryPassword).success).toBe(true);
    expect(new Date(temporaryPasswordExpiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(user.mustChangePassword).toBe(true);
    expect(JSON.stringify(res.body)).not.toMatch(/\$2[aby]\$/);

    const first = await login(app, "new.student@primakov.school", temporaryPassword);
    expect(first.status).toBe(200);
    expect(first.body.data.user.mustChangePassword).toBe(true);
  });

  it("пароль из тела запроса игнорируется — задать пароль вручную нельзя", async () => {
    const { app } = await createApp();
    const admin = await tokenOf(app, ADMIN);

    await request(app).post("/api/admin/users").set(bearer(admin))
      .send({ ...newStudent(), password: "AdminChosen2026" });

    const res = await login(app, "new.student@primakov.school", "AdminChosen2026");
    expect(res.status).toBe(401);
  });
});

describe("POST /api/admin/users/import — пакетная выдача учёток", () => {
  it("возвращает временные пароли только для созданных учёток", async () => {
    const { app } = await createApp();
    const admin = await tokenOf(app, ADMIN);

    const res = await request(app).post("/api/admin/users/import").set(bearer(admin)).send({
      users: [newStudent("a.one@primakov.school"), newStudent("b.two@primakov.school"), newStudent(STUDENT)],
    });

    expect(res.status).toBe(200);
    expect(res.body.data.importedCount).toBe(2);
    expect(res.body.data.failedCount).toBe(1);
    const credentials = res.body.data.credentials as Array<{ email: string; temporaryPassword: string }>;
    expect(credentials.map((c) => c.email)).toEqual(["a.one@primakov.school", "b.two@primakov.school"]);
    for (const c of credentials) {
      expect((await login(app, c.email, c.temporaryPassword)).status).toBe(200);
    }
  });

  it("строка без обязательных полей попадает в errors, а не отменяет импорт", async () => {
    const { app } = await createApp();
    const admin = await tokenOf(app, ADMIN);

    const res = await request(app).post("/api/admin/users/import").set(bearer(admin))
      .send({ users: [{ email: "x@primakov.school", role: "STUDENT" }] });

    expect(res.status).toBe(200);
    expect(res.body.data.importedCount).toBe(0);
    expect(res.body.data.errors[0].email).toBe("x@primakov.school");
    expect((await login(app, "x@primakov.school", "anything")).status).toBe(401);
  });

  it("400: пустой список", async () => {
    const { app } = await createApp();
    const admin = await tokenOf(app, ADMIN);

    const res = await request(app).post("/api/admin/users/import").set(bearer(admin)).send({ users: [] });

    expect(res.status).toBe(400);
  });
});

describe("POST /api/admin/users/:id/reset-password", () => {
  it("выдаёт новый временный пароль, старый пароль и старые сессии перестают работать", async () => {
    const { app } = await createApp();
    const admin = await tokenOf(app, ADMIN);
    const studentToken = await tokenOf(app, STUDENT);

    const res = await request(app).post(`/api/admin/users/${STUDENT_ID}/reset-password`).set(bearer(admin));

    expect(res.status).toBe(200);
    expect(passwordPolicySchema.safeParse(res.body.data.temporaryPassword).success).toBe(true);
    expect((await login(app, STUDENT, SEED_PASSWORD)).status).toBe(401);
    const relogin = await login(app, STUDENT, res.body.data.temporaryPassword);
    expect(relogin.status).toBe(200);
    expect(relogin.body.data.user.mustChangePassword).toBe(true);

    const stale = await request(app).get("/api/users/me").set(bearer(studentToken));
    expect(stale.status).toBe(401);
  });

  it("403: ADMIN не сбрасывает пароль другому администратору", async () => {
    const { app } = await createApp();
    const admin = await tokenOf(app, ADMIN);

    const res = await request(app).post(`/api/admin/users/${OTHER_ADMIN_ID}/reset-password`).set(bearer(admin));

    expect(res.status).toBe(403);
    expect((await login(app, "admin2@primakov.school", SEED_PASSWORD)).status).toBe(200);
  });

  it("SUPERADMIN сбрасывает пароль администратору", async () => {
    const { app } = await createApp();
    const root = await tokenOf(app, SUPERADMIN);

    const res = await request(app).post(`/api/admin/users/${OTHER_ADMIN_ID}/reset-password`).set(bearer(root));

    expect(res.status).toBe(200);
  });

  it("404: неизвестный пользователь", async () => {
    const { app } = await createApp();
    const admin = await tokenOf(app, ADMIN);

    const res = await request(app).post(`/api/admin/users/${UNKNOWN_ID}/reset-password`).set(bearer(admin));

    expect(res.status).toBe(404);
  });

  it("403: ученик не может сбрасывать пароли", async () => {
    const { app } = await createApp();
    const student = await tokenOf(app, STUDENT);

    const res = await request(app).post(`/api/admin/users/${STUDENT_ID}/reset-password`).set(bearer(student));

    expect(res.status).toBe(403);
  });

  it("PATCH /api/admin/users/:id больше не задаёт пароль напрямую", async () => {
    const { app } = await createApp();
    const admin = await tokenOf(app, ADMIN);

    await request(app).patch(`/api/admin/users/${STUDENT_ID}`).set(bearer(admin)).send({ newPassword: "AdminChosen2026" });

    expect((await login(app, STUDENT, "AdminChosen2026")).status).toBe(401);
    expect((await login(app, STUDENT, SEED_PASSWORD)).status).toBe(200);
  });
});

describe("Обязательная смена пароля при первом входе", () => {
  async function firstLogin() {
    const { app, userRepo } = await createApp();
    const admin = await tokenOf(app, ADMIN);
    const reset = await request(app).post(`/api/admin/users/${STUDENT_ID}/reset-password`).set(bearer(admin));
    const temporaryPassword: string = reset.body.data.temporaryPassword;
    const token = await tokenOf(app, STUDENT, temporaryPassword);
    return { app, userRepo, token, temporaryPassword };
  }

  it("до смены пароля остальное API отвечает 403 PASSWORD_CHANGE_REQUIRED", async () => {
    const { app, token } = await firstLogin();

    const res = await request(app).get("/api/users/directory").set(bearer(token));

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("PASSWORD_CHANGE_REQUIRED");
  });

  it("свой профиль доступен, чтобы клиент мог показать экран смены пароля", async () => {
    const { app, token } = await firstLogin();

    const res = await request(app).get("/api/users/me").set(bearer(token));

    expect(res.status).toBe(200);
    expect(res.body.data.mustChangePassword).toBe(true);
  });

  it("400: новый пароль не проходит политику паролей", async () => {
    const { app, token, temporaryPassword } = await firstLogin();

    const res = await request(app).put("/api/users/me/password").set(bearer(token))
      .send({ currentPassword: temporaryPassword, newPassword: "weakpass" });

    expect(res.status).toBe(400);
  });

  it("400: неверный текущий пароль", async () => {
    const { app, token } = await firstLogin();

    const res = await request(app).put("/api/users/me/password").set(bearer(token))
      .send({ currentPassword: "WrongPass2026", newPassword: "MyOwnPass2026" });

    expect(res.status).toBe(400);
  });

  it("после смены выдаётся новый токен, API открыт, старый токен отозван", async () => {
    const { app, token, temporaryPassword } = await firstLogin();

    const res = await request(app).put("/api/users/me/password").set(bearer(token))
      .send({ currentPassword: temporaryPassword, newPassword: "MyOwnPass2026" });

    expect(res.status).toBe(200);
    const fresh: string = res.body.data.token;
    expect((await request(app).get("/api/users/directory").set(bearer(fresh))).status).toBe(200);
    expect((await request(app).get("/api/users/me").set(bearer(token))).status).toBe(401);
    const relogin = await login(app, STUDENT, "MyOwnPass2026");
    expect(relogin.body.data.user.mustChangePassword).toBe(false);
  });

  it("истёкший временный пароль не даёт войти", async () => {
    const { app, userRepo } = await createApp();
    const user = (await userRepo.findById(STUDENT_ID)).value!;
    const past = new Date(Date.now() - 60_000);
    user.issueTemporaryPassword(await Password.create("TempPass2026"), past, new Date(Date.now() - 120_000));

    const res = await login(app, STUDENT, "TempPass2026");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("TEMPORARY_PASSWORD_EXPIRED");
  });
});

describe("Сессии заблокированной учётки", () => {
  it("401: токен заблокированного пользователя больше не принимается", async () => {
    const { app, userRepo } = await createApp();
    const studentId = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
    await userRepo.save(
      new User(studentId, Email.create("blocked.student@primakov.school").value!, Password.fromHash(hashSync(SEED_PASSWORD, 4)), "Имя", "Фамилия", "STUDENT", new Date())
    );
    const admin = await tokenOf(app, ADMIN);
    const student = await tokenOf(app, "blocked.student@primakov.school");

    const block = await request(app).patch(`/api/admin/users/${studentId}/status`).set(bearer(admin)).send({ isActive: false });
    expect(block.status).toBe(200);

    const res = await request(app).get("/api/users/me").set(bearer(student));
    expect(res.status).toBe(401);
  });
});

describe("Разбор заголовка Authorization (регрессия: обход проверки сессии)", () => {
  it.each(["bearer", "Token", "Basic"])("401: отозванный токен со схемой «%s» не проходит", async (scheme) => {
    const { app } = await createApp();
    const admin = await tokenOf(app, ADMIN);
    const studentToken = await tokenOf(app, STUDENT);
    await request(app).post(`/api/admin/users/${STUDENT_ID}/reset-password`).set(bearer(admin));

    const res = await request(app).get("/api/users/me").set("Authorization", `${scheme} ${studentToken}`);

    expect(res.status).toBe(401);
  });

  it("403: до смены пароля схема в нижнем регистре не обходит ограничение", async () => {
    const { app } = await createApp();
    const admin = await tokenOf(app, ADMIN);
    const reset = await request(app).post(`/api/admin/users/${STUDENT_ID}/reset-password`).set(bearer(admin));
    const token = await tokenOf(app, STUDENT, reset.body.data.temporaryPassword);

    const res = await request(app).get("/api/users/directory").set("Authorization", `bearer ${token}`);

    expect(res.status).toBe(403);
  });
});
