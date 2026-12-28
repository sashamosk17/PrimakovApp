/**
 * BE-24e: STAFF читает расписание и объявления, но не меняет их.
 * Чтение — /api/schedule/*, /api/announcements/*; изменения — только /api/admin/* (ADMIN, SUPERADMIN).
 * MockUserRepository: user-1, user-2 — STUDENT; teacher-1 — TEACHER.
 */
import request from "supertest";
import express from "express";
import { scheduleRoutes } from "../../src/presentation/routes/scheduleRoutes";
import { announcementRoutes } from "../../src/presentation/routes/announcementRoutes";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockScheduleRepository } from "../../src/infrastructure/database/mock/MockScheduleRepository";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/mock/MockAnnouncementRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { TEACHER_1, USER_1, USER_2, withUuidIds } from "../helpers/uuidIds";

const DATE = "2026-11-02";

function createApp() {
  const userRepository = withUuidIds(new MockUserRepository(), "users");
  const scheduleRepository = new MockScheduleRepository();
  const announcementRepository = new MockAnnouncementRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/schedule", scheduleRoutes(scheduleRepository, userRepository));
  app.use("/api/announcements", announcementRoutes(announcementRepository, new MockUserRepository()));
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository,
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      scheduleRepository,
      announcementRepository,
    })
  );
  app.use(errorHandlerMiddleware);
  return app;
}

const staffAuth = {
  Authorization: `Bearer ${signToken({
    userId: "staff-1",
    email: "staff-1@primakov.school",
    role: "STAFF",
    permissions: ROLE_PERMISSIONS.STAFF || [],
  })}`,
};

describe("STAFF: чтение расписания", () => {
  it.each([
    [`/api/schedule/user/${USER_2}/${DATE}`, "персональное расписание ученика"],
    [`/api/schedule/user/${TEACHER_1}/${DATE}`, "персональное расписание учителя"],
    ["/api/schedule/group-10a", "групповое расписание"],
    [`/api/schedule/group-10a/${DATE}`, "групповое расписание на дату"],
  ])("200: %s (%s)", async (url) => {
    const res = await request(createApp()).get(url).set(staffAuth);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
  });
});

describe("Регрессия: ученику расширение не досталось", () => {
  const studentAuth = {
    Authorization: `Bearer ${signToken({ userId: USER_1, email: "user-1@primakov.school", role: "STUDENT", permissions: [] })}`,
  };

  it.each(["/api/schedule/group-10a", `/api/schedule/user/${USER_2}/${DATE}`])("403: %s", async (url) => {
    const res = await request(createApp()).get(url).set(studentAuth);
    expect(res.status).toBe(403);
  });
});

describe("STAFF: чтение объявлений", () => {
  it.each(["/api/announcements", "/api/announcements/category/general"])("200: %s", async (url) => {
    const res = await request(createApp()).get(url).set(staffAuth);
    expect(res.status).toBe(200);
  });
});

describe("STAFF: изменение расписания и объявлений закрыто", () => {
  it.each([
    ["get", "/api/admin/schedules"],
    ["post", "/api/admin/schedules"],
    ["post", "/api/admin/schedules/lessons"],
    ["patch", "/api/admin/schedules/lessons/lesson-1/substitute"],
    ["delete", "/api/admin/schedules/schedule-1/lessons/lesson-1"],
    ["post", "/api/admin/announcements"],
    ["put", "/api/admin/announcements/ann-1"],
    ["delete", "/api/admin/announcements/ann-1"],
  ] as const)("403: %s %s", async (method, url) => {
    const res = await request(createApp())[method](url).set(staffAuth).send({});
    expect(res.status).toBe(403);
  });

  it.each([
    ["post", "/api/announcements"],
    ["put", "/api/announcements/ann-1"],
    ["patch", "/api/announcements/ann-1"],
    ["delete", "/api/announcements/ann-1"],
    ["post", "/api/schedule/group-10a"],
    ["put", `/api/schedule/user/${USER_2}/${DATE}`],
    ["delete", "/api/schedule/group-10a"],
  ] as const)("нет мутаций вне админки: %s %s", async (method, url) => {
    const res = await request(createApp())[method](url).set(staffAuth).send({});
    // Сейчас маршрутов нет (404); если появятся — должны отвечать STAFF 403
    expect([403, 404]).toContain(res.status);
  });
});
