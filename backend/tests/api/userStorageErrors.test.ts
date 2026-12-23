/**
 * BE-140: сбой хранилища на /users/* — 500 INTERNAL_ERROR без текста; «не найдено» остаётся 404,
 * ошибки ввода — 400.
 */
import request from "supertest";
import express from "express";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockSessionRepository } from "../../src/infrastructure/database/memory/MockSessionRepository";
import { MockNotificationPreferencesRepository } from "../../src/infrastructure/database/memory/MockNotificationPreferencesRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";
import { USER_1, USER_2, withUuidIds } from "../helpers/uuidIds";

const DB_ERROR = "Invalid email in database: secret.person@primakov.school";
const PASSWORDS = { currentPassword: "password123", newPassword: "Novyi-parol-2026" };

const auth = (userId = USER_1) => ({
  Authorization: `Bearer ${signToken({ userId, email: "ivan.petrov@primakov.school", role: "STUDENT", permissions: [] })}`,
});

function createContext() {
  const users = withUuidIds(new MockUserRepository(), "users");
  const sessions = new MockSessionRepository();
  const notifications = new MockNotificationPreferencesRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/users", userRoutes(users, { sessionRepository: sessions, notificationRepository: notifications }));
  app.use(errorHandlerMiddleware);
  return { app, users, sessions, notifications };
}
type Context = ReturnType<typeof createContext>;
type Method = "get" | "put" | "delete";

const failed = () => Result.fail<never>(DB_ERROR);

describe("Сбой хранилища на /api/users (BE-140)", () => {
  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  const cases: Array<[Method, string, string, object | undefined, (c: Context) => unknown]> = [
    ["get", "/teachers", "findByRole", undefined, (c) => jest.spyOn(c.users, "findByRole").mockResolvedValue(failed())],
    ["get", "/me", "findById", undefined, (c) => jest.spyOn(c.users, "findById").mockResolvedValue(failed())],
    ["put", "/me", "update", { firstName: "Имя" }, (c) => jest.spyOn(c.users, "update").mockResolvedValue(failed())],
    ["put", "/me/password", "findById", PASSWORDS, (c) => jest.spyOn(c.users, "findById").mockResolvedValue(failed())],
    ["put", "/me/password", "updatePassword", PASSWORDS, (c) => jest.spyOn(c.users, "updatePassword").mockResolvedValue(failed())],
    ["get", "/directory", "findAll", undefined, (c) => jest.spyOn(c.users, "findAll").mockResolvedValue(failed())],
    ["get", "/directory", "findAll (исключение)", undefined, (c) => jest.spyOn(c.users, "findAll").mockRejectedValue(new Error(DB_ERROR))],
    ["get", `/${USER_2}/profile`, "findById", undefined, (c) => jest.spyOn(c.users, "findById").mockResolvedValue(failed())],
    ["get", `/${USER_2}/profile`, "findById (исключение)", undefined, (c) => jest.spyOn(c.users, "findById").mockRejectedValue(new Error(DB_ERROR))],
    ["get", "/me/sessions", "findActiveByUserId", undefined, (c) => jest.spyOn(c.sessions, "findActiveByUserId").mockResolvedValue(failed())],
    ["delete", "/me/sessions/s-1", "revoke", undefined, (c) => jest.spyOn(c.sessions, "revoke").mockResolvedValue(failed())],
    ["get", "/me/notifications", "findByUserId", undefined, (c) => jest.spyOn(c.notifications, "findByUserId").mockResolvedValue(failed())],
    ["put", "/me/notifications", "update", { pushEnabled: false }, (c) => jest.spyOn(c.notifications, "update").mockResolvedValue(failed())],
  ];

  it.each(cases)("%s %s: сбой %s → 500 без текста", async (method, path, _name, body, breakStorage) => {
    const context = createContext();
    breakStorage(context);

    const res = await request(context.app)[method](`/api/users${path}`).set(auth()).send(body);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ status: "error", error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
  });

  it.each(["/me", "/11111111-0000-4000-8000-0000000000ff/profile"])("GET %s: пользователя нет → 404", async (path) => {
    const { app } = createContext();

    const res = await request(app).get(`/api/users${path}`).set(auth("deleted-user"));

    expect(res.status).toBe(404);
  });

  it("ошибки ввода — не 500: неверный текущий пароль — 400, несуществующая сессия — 404", async () => {
    const { app } = createContext();

    const wrongPassword = await request(app).put("/api/users/me/password").set(auth()).send({ ...PASSWORDS, currentPassword: "nope" });
    const missingSession = await request(app).delete("/api/users/me/sessions/no-such").set(auth());

    expect([wrongPassword.status, missingSession.status]).toEqual([400, 404]);
    expect(wrongPassword.body.error.message).toBe("Current password is incorrect");
  });
});
