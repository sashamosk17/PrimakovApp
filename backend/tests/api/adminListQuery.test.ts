/** BE-146: query списков админки проверяется до БД — иначе ошибка запроса становилась сбоем, а `isActive=yes` — фильтром «заблокированные». */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { signToken } from "../../src/shared/utils/jwt";

const ID = "3f1f7c7e-4a57-4b5e-9a0e-0c1d2e3f4a5b";

function setup() {
  const users = new MockUserRepository();
  const auditLogs = new MockAuditRepository();
  const findAll = jest.spyOn(users, "findAll");
  const getRecent = jest.spyOn(auditLogs, "getRecent");
  const app = express();
  app.use("/api/admin", adminRoutes({
    userRepository: users, requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(), auditRepository: auditLogs,
  }));
  app.use(errorHandlerMiddleware);
  const get = (path: string, role: "ADMIN" | "TEACHER" = "ADMIN") =>
    request(app)
      .get(`/api/admin${path}`)
      .set("Authorization", `Bearer ${signToken({ userId: ID, email: "a@primakov.school", role, permissions: [] })}`);
  return { get, findAll, getRecent };
}

describe("Query списков админки (BE-146)", () => {
  it.each([
    "/users?limit=100000", "/users?limit=501", "/users?limit=0", "/users?limit=abc", "/users?limit=10abc", "/users?limit=",
    "/users?page=0", "/users?page=-1", "/users?page=1.5", "/users?page=99999999999999999999",
    "/users?role=FOO", "/users?role=ADMIN&role=STUDENT", "/users?isActive=yes", "/users?isActive=",
    `/users?search=${"a".repeat(256)}`, "/users?search[x]=1",
    "/audit-logs?limit=201", "/audit-logs?limit=0", "/audit-logs?limit=abc", "/audit-logs?offset=-1",
    "/audit-logs?offset=99999999999999999999", "/audit-logs?userId=abc",
    `/audit-logs?entity=${"a".repeat(101)}`, `/audit-logs?action=${"a".repeat(101)}`, "/audit-logs?action[x]=1",
  ])("GET %s → 400 VALIDATION_ERROR без обращения к хранилищу", async (path) => {
    const { get, findAll, getRecent } = setup();

    const res = await get(path);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(findAll).not.toHaveBeenCalled();
    expect(getRecent).not.toHaveBeenCalled();
  });

  it.each([
    ["/users", { page: 1, limit: 20 }],
    ["/users?role=TEACHER&limit=100", { page: 1, limit: 100, role: "TEACHER" }],
    ["/users?limit=500", { page: 1, limit: 500 }],
    ["/users?page=2&limit=15&search=Иван&isActive=false", { page: 2, limit: 15, search: "Иван", isActive: false }],
    ["/users?isActive=true&search=", { page: 1, limit: 20, search: "", isActive: true }],
  ])("GET %s → 200, фильтр %j", async (path, filter) => {
    const { get, findAll } = setup();

    const res = await get(encodeURI(path));

    expect(res.status).toBe(200);
    expect(findAll).toHaveBeenCalledWith(filter);
  });

  it.each([
    ["/audit-logs", { limit: 50, offset: 0 }],
    [`/audit-logs?limit=100&offset=50&entity=USER&action=UPDATE_USER&userId=${ID}`,
      { limit: 100, offset: 50, entity: "USER", action: "UPDATE_USER", userId: ID }],
  ])("GET %s → 200, фильтр %j", async (path, filter) => {
    const { get, getRecent } = setup();

    const res = await get(path);

    expect(res.status).toBe(200);
    expect(getRecent).toHaveBeenCalledWith(filter);
  });

  it("роль проверяется раньше query: учитель получает 403", async () => {
    const { get } = setup();

    expect((await get("/users?role=FOO", "TEACHER")).status).toBe(403);
  });
});
