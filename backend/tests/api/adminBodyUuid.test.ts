/**
 * BE-189: id в телах админских запросов проверяются как UUID до обращения к БД.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockScheduleRepository } from "../../src/infrastructure/database/memory/MockScheduleRepository";
import { MockCanteenMenuRepository } from "../../src/infrastructure/database/memory/MockCanteenMenuRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { substituteTeacherSchema } from "../../src/domain/validation/adminContentSchemas";
import { signToken } from "../../src/shared/utils/jwt";

/** id сидов не по RFC 4122 тоже должен проходить. */
const SEED_ID = "11111111-1111-1111-1111-111111111111";
const auth = {
  Authorization: `Bearer ${signToken({ userId: SEED_ID, email: "root@primakov.school", role: "SUPERADMIN", permissions: [] })}`,
};

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes({
    userRepository: new MockUserRepository(),
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
    scheduleRepository: new MockScheduleRepository(),
    canteenMenuRepository: new MockCanteenMenuRepository(),
  }));
  app.use(errorHandlerMiddleware);
  return app;
}

const lesson = {
  scheduleId: SEED_ID, teacherId: SEED_ID, subject: "Химия", startTime: "12:00", endTime: "12:45", roomNumber: "205",
};
const substitute = { newTeacherId: SEED_ID, scheduleId: SEED_ID };
const dish = { menuId: SEED_ID, name: "Борщ" };
const substitutePath = `/schedules/lessons/${SEED_ID}/substitute`;

describe("UUID в телах админских запросов (BE-189)", () => {
  it.each<["post" | "put" | "patch", string, object, string]>([
    ["patch", substitutePath, substitute, "newTeacherId"],
    ["patch", substitutePath, substitute, "scheduleId"],
    ["post", "/schedules/lessons", lesson, "scheduleId"],
    ["post", "/schedules/lessons", lesson, "teacherId"],
    ["post", "/canteen/items", dish, "menuId"],
    ["put", `/canteen/items/${SEED_ID}`, dish, "menuId"],
  ])("%s %s: не-UUID (набор %#) → 400 VALIDATION_ERROR", async (method, path, body, field) => {
    const res = await request(createApp())[method](`/api/admin${path}`).set(auth).send({ ...body, [field]: "teacher-1" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(JSON.stringify(res.body.error)).toContain(field);
  });

  it("замена: scheduleId необязателен, пустая строка значит «найти по уроку»", () => {
    expect(substituteTeacherSchema.safeParse({ newTeacherId: SEED_ID }).success).toBe(true);
    expect(substituteTeacherSchema.safeParse({ newTeacherId: SEED_ID, scheduleId: "" }).success).toBe(true);
  });
});
