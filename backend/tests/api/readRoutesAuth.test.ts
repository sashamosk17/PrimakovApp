import request from "supertest";
import express from "express";
import { canteenRoutes } from "../../src/presentation/routes/canteenRoutes";
import { roomRoutes } from "../../src/presentation/routes/roomRoutes";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { MockCanteenMenuRepository } from "../../src/infrastructure/database/mock/MockCanteenMenuRepository";
import { MockRoomRepository } from "../../src/infrastructure/database/mock/MockRoomRepository";
import { MockStoryRepository } from "../../src/infrastructure/database/mock/MockStoryRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import type { Role } from "../../src/shared/types";

// BE-34: столовая, аудитории и сторис больше не публичны — чтение только с токеном.

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/canteen", canteenRoutes(new MockCanteenMenuRepository()));
  app.use("/api/rooms", roomRoutes(new MockRoomRepository()));
  app.use("/api/stories", storyRoutes(new MockStoryRepository()));
  app.use(errorHandlerMiddleware);
  return app;
}

const authHeader = (role: Role) =>
  `Bearer ${signToken({ userId: `user-${role}`, email: `${role.toLowerCase()}@test.ru`, role, permissions: [] })}`;

const protectedPaths = [
  "/api/canteen/menu/today",
  "/api/canteen/menu/2026-01-15",
  "/api/canteen/menu/2026-01-15/LUNCH",
  "/api/rooms",
  "/api/rooms/101",
  "/api/rooms/building/Main",
  "/api/rooms/building/Main/floor/1",
  "/api/stories",
];

const ROLES: Role[] = ["STUDENT", "TEACHER", "STAFF", "ADMIN", "SUPERADMIN"];

describe("Столовая, аудитории, сторис — только с авторизацией (BE-34)", () => {
  it.each(protectedPaths)("GET %s без токена → 401", async (path) => {
    const res = await request(createApp()).get(path);

    expect(res.status).toBe(401);
    expect(res.body.data).toBeUndefined();
  });

  it.each(protectedPaths)("GET %s с невалидным токеном → 401", async (path) => {
    const res = await request(createApp()).get(path).set("Authorization", "Bearer not-a-jwt");

    expect(res.status).toBe(401);
    expect(res.body.data).toBeUndefined();
  });

  it.each(ROLES)("%s с токеном читает меню, аудитории и сторис → 200", async (role) => {
    const app = createApp();
    const auth = authHeader(role);

    const menu = await request(app).get("/api/canteen/menu/today").set("Authorization", auth);
    const rooms = await request(app).get("/api/rooms").set("Authorization", auth);
    const stories = await request(app).get("/api/stories").set("Authorization", auth);

    expect(menu.status).toBe(200);
    expect(rooms.status).toBe(200);
    expect(stories.status).toBe(200);
    expect(Array.isArray(stories.body.data)).toBe(true);
  });
});
