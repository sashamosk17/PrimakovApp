import request from "supertest";
import express from "express";
import { canteenRoutes } from "../../src/presentation/routes/canteenRoutes";
import { MockCanteenMenuRepository } from "../../src/infrastructure/database/mock/MockCanteenMenuRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { freezeTime } from "../helpers/freezeTime";

const TODAY = "2026-03-11";

// Маршрут за authMiddleware (BE-34): все запросы — с токеном
let AUTH: string;

function createApp() {
  const repo = new MockCanteenMenuRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/canteen", canteenRoutes(repo));
  app.use(errorHandlerMiddleware);
  return { app, repo };
}

// 00:30 МСК — это ещё 10 марта по UTC: дата «сегодня» должна быть московской (BE-197)
describe.each([
  ["00:30 МСК", "2026-03-10T21:30:00.000Z"],
  ["12:00 МСК", "2026-03-11T09:00:00.000Z"],
])("столовая в %s", (_label, now) => {
  beforeEach(() => {
    freezeTime(now);
    AUTH = `Bearer ${signToken({ userId: "user-1", email: "student@test.ru", role: "STUDENT", permissions: [] })}`;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("GET /api/canteen/menu/today", () => {
    it("200 и сегодняшнее меню столовой", async () => {
      const { app } = createApp();
      const res = await request(app).get("/api/canteen/menu/today").set("Authorization", AUTH);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("success");
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0]).toHaveProperty("mealType");
      expect(Array.isArray(res.body.data[0].items)).toBe(true);
    });
  });

  describe("GET /api/canteen/menu/:date", () => {
    it("200 и меню столовой на конкретную дату", async () => {
      const { app } = createApp();
      const res = await request(app).get(`/api/canteen/menu/${TODAY}`).set("Authorization", AUTH);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("success");
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it("400 при передаче невалидного формата даты", async () => {
      const { app } = createApp();
      const res = await request(app).get("/api/canteen/menu/not-a-date").set("Authorization", AUTH);

      expect(res.status).toBe(400);
      expect(res.body.status).toBe("error");
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("GET /api/canteen/menu/:date/:mealType", () => {
    it("200 и меню для конкретного приёма пищи (BREAKFAST)", async () => {
      const { app } = createApp();
      const res = await request(app).get(`/api/canteen/menu/${TODAY}/BREAKFAST`).set("Authorization", AUTH);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("success");
      expect(res.body.data.mealType).toBe("BREAKFAST");
      expect(Array.isArray(res.body.data.items)).toBe(true);
    });

    it("400 для невалидного типа приёма пищи", async () => {
      const { app } = createApp();
      const res = await request(app).get(`/api/canteen/menu/${TODAY}/MIDNIGHT_SNACK`).set("Authorization", AUTH);

      expect(res.status).toBe(400);
      expect(res.body.status).toBe("error");
      expect(res.body.error.message).toBe("Invalid meal type");
    });

    it("404 если меню для приёма пищи не найдено", async () => {
      const { app } = createApp();
      const res = await request(app).get(`/api/canteen/menu/${TODAY}/DINNER`).set("Authorization", AUTH);

      expect(res.status).toBe(404);
      expect(res.body.status).toBe("error");
      expect(res.body.error.message).toBe("Menu not found");
    });
  });
});
