import express from "express";
import request from "supertest";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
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
