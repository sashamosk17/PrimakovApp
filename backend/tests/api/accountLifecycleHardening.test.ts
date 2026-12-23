/**
 * ACC-01: исправления по итогам ревью — ветки sessionGuard, срок временного пароля после входа,
 * длина пароля в байтах, построчные ошибки импорта и лимит строк, одинаковая работа входа
 * для существующего и несуществующего email.
 */
import request from "supertest";
import express from "express";
import { authRoutes } from "../../src/presentation/routes/authRoutes";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { sessionGuard } from "../../src/presentation/middleware/sessionGuardMiddleware";
import { MockSessionRepository } from "../../src/infrastructure/database/memory/MockSessionRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { Password } from "../../src/domain/value-objects/Password";
import { passwordPolicySchema } from "../../src/domain/validation/passwordPolicy";
import { AuthService } from "../../src/domain/services/AuthService";
import { signToken } from "../../src/shared/utils/jwt";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { Result } from "../../src/shared/Result";

const STUDENT = "ivan.petrov@primakov.school";

function createApp(userRepo = new MockUserRepository()) {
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

const tokenFor = (userId: string, pv?: number, role: "STUDENT" | "ADMIN" = "STUDENT") =>
  signToken({ userId, email: `${userId}@primakov.school`, role, permissions: ROLE_PERMISSIONS[role], ...(pv !== undefined ? { pv } : {}) });
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const adminHeaders = () => bearer(tokenFor("admin-1", 0, "ADMIN"));

describe("sessionGuard: ветки", () => {
  it("500 (а не пропуск), если учётку не удалось загрузить из БД", async () => {
    const repo = new MockUserRepository();
    jest.spyOn(repo, "findById").mockResolvedValue(Result.fail("Failed to find user"));
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { app } = createApp(repo);

    const res = await request(app).get("/api/users/me").set(bearer(tokenFor("user-1", 0)));

    expect(res.status).toBe(500);
  });

  it("401: токен без pv после смены пароля", async () => {
    const { app, userRepo } = createApp();
    const user = (await userRepo.findById("user-1")).value!;
    user.changePassword(await Password.create("MyOwnPass2026"));

    const res = await request(app).get("/api/users/me").set(bearer(tokenFor("user-1")));

    expect(res.status).toBe(401);
  });

  it("401: токен удалённого пользователя", async () => {
    const { app, userRepo } = createApp();
    await userRepo.delete!("user-1");

    const res = await request(app).get("/api/users/me").set(bearer(tokenFor("user-1", 0)));

    expect(res.status).toBe(401);
  });

  it("путь со слешем в конце при обязательной смене обрабатывается как тот же маршрут", async () => {
    const { app, userRepo } = createApp();
    const user = (await userRepo.findById("user-1")).value!;
    user.issueTemporaryPassword(await Password.create("TempPass2026"), new Date(Date.now() + 60_000));

    const res = await request(app).get("/api/users/me/").set(bearer(tokenFor("user-1", user.passwordVersion)));

    expect(res.status).toBe(200);
  });

  it("401 TEMPORARY_PASSWORD_EXPIRED: срок временного пароля истёк уже после входа", async () => {
    const { app, userRepo } = createApp();
    const user = (await userRepo.findById("user-1")).value!;
    user.issueTemporaryPassword(await Password.create("TempPass2026"), new Date(Date.now() - 1000), new Date(Date.now() - 60_000));

    const me = await request(app).get("/api/users/me").set(bearer(tokenFor("user-1", user.passwordVersion)));
    const change = await request(app).put("/api/users/me/password").set(bearer(tokenFor("user-1", user.passwordVersion)))
      .send({ currentPassword: "TempPass2026", newPassword: "MyOwnPass2026" });

    expect(me.status).toBe(401);
    expect(me.body.error.code).toBe("TEMPORARY_PASSWORD_EXPIRED");
    expect(change.status).toBe(401);
  });
});

describe("Политика паролей: длина в байтах", () => {
  it("отклоняет пароль длиннее 72 байт, даже если символов меньше 72 (кириллица)", () => {
    const password = "Aa1" + "ж".repeat(40); // 43 символа, 83 байта
    expect(passwordPolicySchema.safeParse(password).success).toBe(false);
  });
});

describe("POST /api/admin/users/import: построчная проверка и лимит", () => {
  it("плохие строки попадают в errors, хорошие создаются", async () => {
    const { app } = createApp();

    const res = await request(app).post("/api/admin/users/import").set(adminHeaders()).send({
      users: [
        { email: "ok.one@primakov.school", firstName: "А", lastName: "Б", role: "STUDENT" },
        { email: "not-an-email", firstName: "В", lastName: "Г", role: "STUDENT" },
        { email: "bad.role@primakov.school", firstName: "Д", lastName: "Е", role: "PRINCIPAL" },
      ],
    });

    expect(res.status).toBe(200);
    expect(res.body.data.importedCount).toBe(1);
    expect(res.body.data.failedCount).toBe(2);
    expect(res.body.data.errors.map((e: { email: string }) => e.email)).toEqual(["not-an-email", "bad.role@primakov.school"]);
    expect(res.body.data.credentials).toHaveLength(1);
  });

  it("400: больше 200 строк за раз (пароли не должны потеряться из-за таймаута прокси)", async () => {
    const { app } = createApp();
    const users = Array.from({ length: 201 }, (_, i) => ({ email: `u${i}@primakov.school`, firstName: "А", lastName: "Б", role: "STUDENT" }));

    const res = await request(app).post("/api/admin/users/import").set(adminHeaders()).send({ users });

    expect(res.status).toBe(400);
  });
});

describe("Вход: одинаковая работа для существующего и несуществующего email", () => {
  it("для неизвестного email пароль всё равно сверяется с фиктивным хешем", async () => {
    const spy = jest.spyOn(Password.prototype, "compare");
    const service = new AuthService(new MockUserRepository(), new MockSessionRepository());

    const result = await service.login("nobody@primakov.school", "Whatever2026");

    expect(result.isFailure).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

it("логин находит пользователя и после этого сценария (sanity)", async () => {
  const { app } = createApp();
  const res = await request(app).post("/api/auth/login").send({ email: STUDENT, password: "password123" });
  expect(res.status).toBe(200);
});

describe("sessionGuard: смена роли", () => {
  it("401: токен с прежней ролью после понижения администратора не принимается", async () => {
    const { app, userRepo } = createApp();
    const staleAdminToken = tokenFor("admin-1", 0, "ADMIN");
    const admin = (await userRepo.findById("admin-1")).value!;
    admin.role = "TEACHER";

    const res = await request(app).get("/api/admin/users").set(bearer(staleAdminToken));

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("SESSION_REVOKED");
  });
});
