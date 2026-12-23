/**
 * API тесты для /api/auth — login и register.
 * Используем supertest + MockUserRepository (без реальной БД).
 */
import request from "supertest";
import express from "express";
import { authRoutes } from "../../src/presentation/routes/authRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockSessionRepository } from "../../src/infrastructure/database/memory/MockSessionRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes(new MockUserRepository(), new MockSessionRepository()));
  app.use(errorHandlerMiddleware);
  return app;
}

// ───────────────────────────────────────────
// POST /api/auth/login
// ───────────────────────────────────────────
describe("POST /api/auth/login", () => {
  const app = createApp();

  it("200 + токен при верных данных", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "ivan.petrov@primakov.school", password: "password123" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(typeof res.body.data.token).toBe("string");
    expect(res.body.data.token.length).toBeGreaterThan(0);
  });

  it("ответ содержит email пользователя", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "ivan.petrov@primakov.school", password: "password123" });

    expect(res.body.data.user.email).toBe("ivan.petrov@primakov.school");
  });

  it("ответ содержит роль пользователя", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "ivan.petrov@primakov.school", password: "password123" });

    expect(res.body.data.user.role).toBe("STUDENT");
  });

  it("401 при неверном пароле", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "ivan.petrov@primakov.school", password: "wrongpassword" });

    expect(res.status).toBe(401);
    expect(res.body.status).toBe("error");
    expect(res.body.error.message).toBeDefined();
  });

  it("401 для несуществующего пользователя", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@primakov.school", password: "password123" });

    expect(res.status).toBe(401);
    expect(res.body.status).toBe("error");
  });

  it("400 для невалидного формата email (проверка схемы до обращения к БД)", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "notanemail", password: "password123" });

    expect(res.status).toBe(400);
  });

  it("200 для учителя с ролью TEACHER", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "teacher.ivanov@primakov.school", password: "password123" });

    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe("TEACHER");
  });

  it("200 для администратора с ролью ADMIN", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@primakov.school", password: "password123" });

    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe("ADMIN");
  });
});

// ───────────────────────────────────────────
// POST /api/auth/register — самостоятельная регистрация закрыта (ACC-01):
// аккаунты с корпоративной почтой выдаёт администрация гимназии.
// ───────────────────────────────────────────
describe("POST /api/auth/register", () => {
  it.each([
    [{ email: "brand.new@primakov.school", password: "password123" }],
    [{ email: "admin.wannabe@primakov.school", password: "password123", role: "ADMIN" }],
    [{}],
  ])("403 REGISTRATION_DISABLED для %j", async (body) => {
    const res = await request(createApp()).post("/api/auth/register").send(body);

    expect(res.status).toBe(403);
    expect(res.body.status).toBe("error");
    expect(res.body.error.code).toBe("REGISTRATION_DISABLED");
    expect(res.body.data).toBeUndefined();
  });

  it("попытка регистрации не создаёт пользователя: вход с этими данными невозможен", async () => {
    const app = createApp();
    const email = "register.then.login@primakov.school";
    const password = "testpassword456";

    await request(app).post("/api/auth/register").send({ email, password });
    const loginRes = await request(app).post("/api/auth/login").send({ email, password });

    expect(loginRes.status).toBe(401);
  });
});
