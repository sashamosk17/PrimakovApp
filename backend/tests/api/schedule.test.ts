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
import { TEACHER_1, USER_1, USER_2, withUuidIds } from "../helpers/uuidIds";

type TestRole = "STUDENT" | "TEACHER" | "ADMIN" | "SUPERADMIN";
const DATE = "2026-11-02";

function createApp() {
  const scheduleRepo = new MockScheduleRepository();
  const userRepo = withUuidIds(new MockUserRepository(), "users");
  const app = express();
  app.use(express.json());
  app.use("/api/schedule", scheduleRoutes(scheduleRepo, userRepo));
  app.use(errorHandlerMiddleware);
  return { app, scheduleRepo, userRepo };
}

const auth = (userId: string, role: TestRole = "STUDENT") => ({
  Authorization: `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: [] })}`,
});

describe("GET /api/schedule/user/:userId/:date (персональное расписание)", () => {
  it("401 без токена", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/user/${USER_1}/${DATE}`);
    expect(res.status).toBe(401);
  });

  it("200: ученик видит своё расписание", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/user/${USER_1}/${DATE}`).set(auth(USER_1));
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
  });

  it("200: ученик видит расписание учителя", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/user/${TEACHER_1}/${DATE}`).set(auth(USER_1));
    expect(res.status).toBe(200);
  });

  it("403: ученик не видит персональное расписание другого ученика", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/user/${USER_2}/${DATE}`).set(auth(USER_1));
    expect(res.status).toBe(403);
  });

  it("403: ученик не может перебирать несуществующие id", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/user/11111111-0000-4000-8000-0000000000ff/${DATE}`).set(auth(USER_1));
    expect(res.status).toBe(403);
  });

  it.each([
    [TEACHER_1, "TEACHER"],
    ["admin-1", "ADMIN"],
    ["root-1", "SUPERADMIN"],
  ] as const)("200: %s (%s) видит расписание ученика", async (userId, role) => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/user/${USER_2}/${DATE}`).set(auth(userId, role));
    expect(res.status).toBe(200);
  });
});

// Групповые маршруты. Расписание хранится по классу (schedules.group_id, миграции 002 и 031). Но для строк
// старой схемы, где у ученика не было класса, миграция 031 записала в group_id id самого ученика, поэтому
// групповой маршрут может отдать персональное расписание. Маршруты открыты только сотрудникам школы
// (TEACHER, STAFF, ADMIN, SUPERADMIN); менять круг ролей — решение владельца. Клиенты их не используют:
// Flutter ходит в /schedule/user/<свой id>, админка — в /admin/schedules.
describe("GET /api/schedule/:groupId и /:groupId/:date (групповые маршруты)", () => {
  const UNKNOWN_UUID = "3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c";
  const GROUP_URLS = [
    "/api/schedule/group-10a",
    `/api/schedule/group-10a/${DATE}`,
    "/api/schedule/10-А",
    `/api/schedule/${USER_2}`,
    `/api/schedule/${USER_2}/${DATE}`,
    `/api/schedule/${TEACHER_1}`,
    `/api/schedule/${UNKNOWN_UUID}`,
  ];

  it.each(GROUP_URLS)("401 без токена: %s", async (url) => {
    const { app } = createApp();
    const res = await request(app).get(url);
    expect(res.status).toBe(401);
  });

  it.each(GROUP_URLS)("403 для ученика (обход через название класса или id): %s", async (url) => {
    const { app } = createApp();
    const res = await request(app).get(encodeURI(url)).set(auth(USER_1));
    expect(res.status).toBe(403);
  });

  it.each([
    [TEACHER_1, "TEACHER"],
    ["admin-1", "ADMIN"],
    ["root-1", "SUPERADMIN"],
  ] as const)("200 для %s (%s)", async (userId, role) => {
    const { app } = createApp();
    const res = await request(app).get(`/api/schedule/group-10a/${DATE}`).set(auth(userId, role));
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
  });
});
