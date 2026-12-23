import express from "express";
import request from "supertest";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { createAuditMiddleware } from "../../src/presentation/middleware/auditMiddleware";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { signToken } from "../../src/shared/utils/jwt";

// Что настоящие маршруты админки оставляют в журнале аудита.

const ID = "3f2b9c1a-8d4e-4f6a-9b2c-1a2b3c4d5e6f";

type Method = "post" | "put" | "patch" | "delete";

/** Выполняет запрос от SUPERADMIN и возвращает единственную запись журнала. */
async function auditOf(method: Method, path: string, body?: object) {
  const auditRepo = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: new MockUserRepository(),
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      auditRepository: auditRepo,
    })
  );
  app.use(errorHandlerMiddleware);
  const token = signToken({
    userId: "root-1",
    email: "root@primakov.school",
    role: "SUPERADMIN",
    permissions: ROLE_PERMISSIONS.SUPERADMIN || [],
  });

  await request(app)[method](`/api/admin${path}`).set("Authorization", `Bearer ${token}`).send(body);
  // Аудит пишется после "finish" ответа — даём событию отработать
  await new Promise((resolve) => setImmediate(resolve));

  const logs = (await auditRepo.getRecent()).value;
  expect(logs).toHaveLength(1);
  return logs[0];
}

describe("Аудит: безопасные поля изменения (BE-123)", () => {
  it.each<[string, Method, string, object, object]>([
    ["роль и статус учётки", "put", `/users/${ID}`, { role: "STAFF", isActive: false, firstName: "Иванов" }, { role: "STAFF", isActive: false }],
    ["роль новой учётки", "post", "/users", { email: "new@primakov.school", firstName: "Иванов", lastName: "Пётр", role: "TEACHER" }, { role: "TEACHER" }],
    ["блокировка", "patch", `/users/${ID}/status`, { isActive: false }, { isActive: false }],
    ["заявка", "patch", `/requests/${ID}`, { status: "IN_PROGRESS", priority: "HIGH", notes: "Иванов" }, { status: "IN_PROGRESS", priority: "HIGH" }],
    ["отзыв", "patch", `/ratings/${ID}/status`, { status: "HIDDEN" }, { status: "HIDDEN" }],
  ])("%s", async (_name, method, path, body, changes) => {
    const log = await auditOf(method, path, body);

    expect(log.details?.changes).toEqual(changes);
    expect(JSON.stringify(log)).not.toContain("Иванов");
  });

  it("произвольный текст вместо значения из списка не сохраняется", async () => {
    const log = await auditOf("patch", `/requests/${ID}`, { status: "Иванов Пётр", priority: "URGENT" });

    expect(log.action).toBe("FAILED_UPDATE_REQUEST");
    expect(log.details?.changes).toEqual({ priority: "URGENT" });
  });

  it.each<[string, Method, string, object]>([
    ["сброс пароля", "post", `/users/${ID}/reset-password`, { role: "ADMIN" }],
    ["удаление", "delete", `/users/${ID}`, { role: "ADMIN", isActive: false }],
    ["отзыв", "patch", `/ratings/${ID}/status`, { status: "HIDDEN2", role: "ADMIN" }],
    ["объявление", "post", "/announcements", { status: "PENDING" }],
  ])("поле, которое маршрут не меняет, в журнал не попадает: %s", async (_name, method, path, body) => {
    const log = await auditOf(method, path, body);

    expect(log.details).not.toHaveProperty("changes");
  });
});

describe("Аудит: id из URL и поля меню (BE-124)", () => {
  it("UUID из URL попадает в путь, параметры и entityId", async () => {
    const log = await auditOf("patch", `/users/${ID}/status`, { isActive: false });

    expect(log.entityId).toBe(ID);
    expect(log.details).toMatchObject({ path: `/users/${ID}/status`, params: { id: ID } });
  });

  it.each<[string, Method, string, string, string]>([
    ["текст", "delete", `/users/${encodeURIComponent("Иванов Пётр")}`, "FAILED_DELETE_USER", "/users/[invalid]"],
    ["длиннее колонки entity_id", "delete", `/ratings/${"Ivanov".repeat(50)}`, "FAILED_DELETE_RATING", "/ratings/[invalid]"],
    ["сброс пароля", "post", "/users/Ivanov/reset-password", "FAILED_RESET_USER_PASSWORD", "/users/[invalid]/reset-password"],
  ])("не-UUID в id не сохраняется, а действие записывается: %s", async (_name, method, path, action, storedPath) => {
    const log = await auditOf(method, path, { id: ID });

    expect(log.action).toBe(action);
    expect(log.entityId).toBeUndefined();
    expect(log.details).toMatchObject({ path: storedPath, params: { id: "[invalid]" }, statusCode: 400 });
    expect(decodeURIComponent(JSON.stringify(log))).not.toMatch(/Ivanov|Иванов/);
  });

  it("id, закодированный в URL, распознаётся: скрыть его от журнала нельзя", async () => {
    const log = await auditOf("delete", `/users/%33${ID.slice(1)}`);

    expect(log.entityId).toBe(ID);
    expect(log.details?.path).toBe(`/users/${ID}`);
  });

  it("регистр пути не меняет сущность и действие", async () => {
    const log = await auditOf("delete", `/USERS/${ID}/`);

    expect(log).toMatchObject({ entity: "USER", entityId: ID });
    expect(log.details?.path).toBe(`/users/${ID}`);
  });

  it("несуществующий маршрут пишется без текста из URL", async () => {
    const log = await auditOf("post", "/users/x/Ivanov", {});

    expect(log).toMatchObject({ action: "FAILED_CREATE_USER", entity: "USER" });
    expect(log.details).toEqual({ method: "POST", path: "[unmatched]", statusCode: 404, params: {} });
  });

  it("несуществующий маршрут не берёт id из тела", async () => {
    const log = await auditOf("delete", "/users/x/y", { id: ID });

    expect(log.entityId).toBeUndefined();
  });

  it("после ошибки обработчика id из URL сохраняется", async () => {
    const auditRepo = new MockAuditRepository();
    const router = express.Router();
    router.use(createAuditMiddleware(auditRepo));
    router.delete("/users/:id", (_req, _res, next) => next(new Error("db down")));
    const app = express();
    app.use("/api/admin", router);
    app.use((_err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(500).end();
    });

    await request(app).delete(`/api/admin/users/${ID}`);
    await new Promise((resolve) => setImmediate(resolve));

    const [log] = (await auditRepo.getRecent()).value;
    expect(log).toMatchObject({ action: "FAILED_DELETE_USER", entityId: ID });
    expect(log.details).toMatchObject({ statusCode: 500, params: { id: ID } });
  });

  it("урок: сохраняются оба id", async () => {
    const log = await auditOf("delete", `/schedules/${ID}/lessons/Ivanov`);

    expect(log.details?.params).toEqual({ scheduleId: ID, lessonId: "[invalid]" });
  });

  it("меню: поля вне схемы не сохраняются", async () => {
    const log = await auditOf("post", "/canteen/items", { menuId: ID, name: "Суп", price: 90, comment: "Иванов", token: "abc" });

    expect(log.details?.body).toEqual({ menuId: ID, name: "Суп", price: 90 });
  });

  it("отклонённое меню: значения, не прошедшие схему, не сохраняются", async () => {
    const log = await auditOf("post", "/canteen/items", { menuId: ID, name: "Иванов".repeat(100), price: 90 });

    expect(log.action).toBe("FAILED_CREATE_CANTEEN");
    expect(log.details?.body).toEqual({ menuId: ID, price: 90 });
  });

  it("удаление блюда пишется без тела", async () => {
    const log = await auditOf("delete", `/canteen/items/${ID}`, { name: "Иванов" });

    expect(log.details).not.toHaveProperty("body");
  });
});
