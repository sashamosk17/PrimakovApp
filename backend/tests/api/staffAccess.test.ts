/**
 * Общий abuse-тест роли STAFF (BE-24a…e): сотруднику закрыты оценки,
 * чужие дедлайны и служебные действия с ними, управление пользователями.
 * Каждая задача BE-24x добавляет сюда свои проверки при необходимости.
 */
import request from "supertest";
import express from "express";
import { gradeRoutes } from "../../src/presentation/routes/gradeRoutes";
import { deadlineRoutes } from "../../src/presentation/routes/deadlineRoutes";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockGradeRepository } from "../../src/infrastructure/database/memory/MockGradeRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockDeadlineRepository } from "../../src/infrastructure/database/memory/MockDeadlineRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";
import { DeadlineStatus } from "../../src/domain/value-objects/DeadlineStatus";

const DEADLINE_OWNER = "user-1";

function createApp() {
  const userRepo = new MockUserRepository();
  const deadlineRepo = new MockDeadlineRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/grades", gradeRoutes(new MockGradeRepository(), userRepo));
  app.use("/api/deadlines", deadlineRoutes(deadlineRepo));
  app.use(
    "/api/admin",
    adminRoutes({
      userRepository: userRepo,
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
    })
  );
  app.use(errorHandlerMiddleware);
  return { app, deadlineRepo };
}

const staff = {
  Authorization: `Bearer ${signToken({
    userId: "staff-1",
    email: "staff-1@primakov.school",
    role: "STAFF",
    permissions: ROLE_PERMISSIONS.STAFF,
  })}`,
};

describe("STAFF: оценки закрыты", () => {
  it("403 на импорт оценок", async () => {
    const { app } = createApp();
    const res = await request(app).post("/api/grades/admin/import").set(staff).send({ grades: [] });
    expect(res.status).toBe(403);
  });
});

describe("STAFF: дедлайны чужих учеников закрыты", () => {
  it("403 на запуск рассылки напоминаний", async () => {
    const { app } = createApp();
    const res = await request(app).post("/api/deadlines/check-alerts").set(staff);
    expect(res.status).toBe(403);
  });

  it("не может отметить выполненным дедлайн ученика", async () => {
    const { app, deadlineRepo } = createApp();
    const target = (await deadlineRepo.getByUser(DEADLINE_OWNER)).value!.find(
      (d) => d.status === DeadlineStatus.PENDING
    )!;

    const res = await request(app).patch(`/api/deadlines/${target.id}/complete`).set(staff);

    expect(res.status).not.toBe(200);
    expect((await deadlineRepo.findById(target.id))?.status).toBe(DeadlineStatus.PENDING);
  });

  it("не видит дедлайны ученика через ?userId", async () => {
    const { app } = createApp();
    const res = await request(app).get(`/api/deadlines?userId=${DEADLINE_OWNER}`).set(staff);

    expect(res.status).toBe(200);
    // у сотрудника своих дедлайнов нет — чужие не подставляются
    expect(res.body.data).toEqual([]);
  });
});

describe("STAFF: управление пользователями закрыто", () => {
  it.each([
    ["get", "/api/admin/users"],
    ["get", "/api/admin/users/user-1/profile"],
    ["post", "/api/admin/users"],
    ["patch", "/api/admin/users/user-1"],
    ["patch", "/api/admin/users/user-1/status"],
    ["delete", "/api/admin/users/user-1"],
    ["post", "/api/admin/users/import"],
    ["post", "/api/admin/users/user-1/reset-password"],
  ] as const)("403 на %s %s", async (method, url) => {
    const { app } = createApp();
    const res = await request(app)[method](url).set(staff).send({ role: "ADMIN" });
    expect(res.status).toBe(403);
  });
});
