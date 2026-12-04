/**
 * API тесты для /api/schedule.
 * Видимость (VIS-01, docs/features.md §3.5): расписание класса и учителя видит любой
 * авторизованный пользователь; персональное расписание ученика — сам ученик, учителя и администрация.
 * MockUserRepository: user-1, user-2 — STUDENT; teacher-1 — TEACHER; admin-1 — ADMIN.
 */
import request from "supertest";
import express from "express";
import { scheduleRoutes } from "../../src/presentation/routes/scheduleRoutes";
import { MockScheduleRepository } from "../../src/infrastructure/database/mock/MockScheduleRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";

type TestRole = "STUDENT" | "TEACHER" | "ADMIN" | "SUPERADMIN";
const DATE = "2026-11-02";

function createApp() {
  const scheduleRepo = new MockScheduleRepository();
  const userRepo = new MockUserRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/schedule", scheduleRoutes(scheduleRepo, userRepo));
  app.use(errorHandlerMiddleware);
  return { app, scheduleRepo, userRepo };
}

const auth = (userId: string, role: TestRole = "STUDENT") => ({
  Authorization: `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: [] })}`,
});

describe("GET /api/schedule/:groupId и /:groupId/:date (расписание класса)", () => {
  it.each(["/api/schedule/group-10a", `/api/schedule/group-10a/${DATE}`])("401 без токена: %s", async (url) => {
    const { app } = createApp();
    const res = await request(app).get(url);
    expect(res.status).toBe(401);
  });

  it("200 и расписание группы для любого ученика", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/schedule/group-10a").set(auth("user-2"));

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    if (res.body.data) {
      expect(res.body.data.groupId).toBe("group-10a");
      expect(Array.isArray(res.body.data.lessons)).toBe(true);
    }
  });

  it("200 и расписание по группе и дате", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/group-10a/${DATE}`).set(auth("user-2"));
    expect(res.status).toBe(200);
  });
});

describe("GET /api/schedule/user/:userId/:date (персональное расписание)", () => {
  it("401 без токена", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/user/user-1/${DATE}`);
    expect(res.status).toBe(401);
  });

  it("200: ученик видит своё расписание", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/user/user-1/${DATE}`).set(auth("user-1"));
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
  });

  it("200: ученик видит расписание учителя", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/user/teacher-1/${DATE}`).set(auth("user-1"));
    expect(res.status).toBe(200);
  });

  it("403: ученик не видит персональное расписание другого ученика", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/user/user-2/${DATE}`).set(auth("user-1"));
    expect(res.status).toBe(403);
  });

  it("403: ученик не может перебирать несуществующие id", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/user/no-such-user/${DATE}`).set(auth("user-1"));
    expect(res.status).toBe(403);
  });

  it.each([
    ["teacher-1", "TEACHER"],
    ["admin-1", "ADMIN"],
    ["root-1", "SUPERADMIN"],
  ] as const)("200: %s (%s) видит расписание ученика", async (userId, role) => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/user/user-2/${DATE}`).set(auth(userId, role));
    expect(res.status).toBe(200);
  });
});

// Ревью безопасности (H1): в schedules.user_id хранятся и id групп, и id пользователей,
// поэтому групповой маршрут с id ученика не должен обходить правило VIS-01.
describe("Групповые маршруты с id пользователя вместо группы", () => {
  it.each(["/api/schedule/user-2", `/api/schedule/user-2/${DATE}`])("403: ученик не получает чужое расписание через %s", async (url) => {
    const { app } = createApp();
    const res = await request(app).get(url).set(auth("user-1"));
    expect(res.status).toBe(403);
  });

  it.each(["/api/schedule/teacher-1", `/api/schedule/user-1/${DATE}`])("200: своё и учительское расписание доступны: %s", async (url) => {
    const { app } = createApp();
    const res = await request(app).get(url).set(auth("user-1"));
    expect(res.status).toBe(200);
  });

  it("200: администратор видит расписание ученика через групповой маршрут", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/user-2/${DATE}`).set(auth("admin-1", "ADMIN"));
    expect(res.status).toBe(200);
  });
});

// Автоматическое ревью: UUID-ключ, не принадлежащий активному учителю (удалённый или неизвестный
// пользователь), не должен считаться «группой» — иначе открывается расписание удалённого ученика.
describe("Групповой маршрут с UUID, не принадлежащим активному пользователю", () => {
  const UNKNOWN_UUID = "3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c";

  it.each([`/api/schedule/${UNKNOWN_UUID}`, `/api/schedule/${UNKNOWN_UUID}/${DATE}`])("403 для ученика: %s", async (url) => {
    const { app } = createApp();
    const res = await request(app).get(url).set(auth("user-1"));
    expect(res.status).toBe(403);
  });

  it("200 для администратора", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/${UNKNOWN_UUID}`).set(auth("admin-1", "ADMIN"));
    expect(res.status).toBe(200);
  });
});
