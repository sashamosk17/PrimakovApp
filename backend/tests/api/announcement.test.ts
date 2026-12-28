import request from "supertest";
import express from "express";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { announcementRoutes } from "../../src/presentation/routes/announcementRoutes";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/mock/MockAnnouncementRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";

function authHeader(role: Role = "STUDENT"): string {
  const token = signToken({
    userId: `${role.toLowerCase()}-ann-1`,
    email: `${role.toLowerCase()}.ann@primakov.school`,
    role,
    permissions: [],
  });
  return `Bearer ${token}`;
}

function createApp() {
  const repo = new MockAnnouncementRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/announcements", announcementRoutes(repo, new MockUserRepository()));
  app.use(errorHandlerMiddleware);
  return { app, repo };
}

describe("GET /api/announcements", () => {
  it("200 и список всех объявлений", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/announcements").set("Authorization", authHeader());

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data[0]).toHaveProperty("id");
    expect(res.body.data[0]).toHaveProperty("title");
    expect(res.body.data[0]).toHaveProperty("content");
  });

  it("200 и фильтрация объявлений по категории через URL path /category/:category", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/announcements/category/IMPORTANT").set("Authorization", authHeader());

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
  });

  it("200 и пустой массив для несуществующей категории", async () => {
    const { app } = createApp();
    const res = await request(app).get("/api/announcements/category/NON_EXISTENT_CAT").set("Authorization", authHeader());

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("success");
    expect(res.body.data).toEqual([]);
  });

  it("возвращает полный текст объявления без обрезания до 150 символов", async () => {
    const { app, repo } = createApp();
    const longText = "Уважаемые родители! В пятницу, 27 ноября, в 18:30 состоятся общегимназическое и классные родительские собрания, посвящённые завершению первого учебного периода и результатам успеваемости учащихся старших классов гимназии.";
    await repo.save({
      id: "announcement-long-1",
      title: "Подведение итогов 1-го триместра и собрание",
      description: "Родительские собрания",
      content: longText,
      date: new Date(),
      category: "IMPORTANT",
      createdAt: new Date(),
      authorId: "admin-1",
    });

    const res = await request(app).get("/api/announcements").set("Authorization", authHeader());
    expect(res.status).toBe(200);
    const found = res.body.data.find((a: { id: string }) => a.id === "announcement-long-1");
    expect(found).toBeDefined();
    expect(found.content).toBe(longText);
    expect(found.content.endsWith("...")).toBe(false);
  });
});

describe("GET /api/announcements — только с авторизацией (BE-32)", () => {
  const paths = ["/api/announcements", "/api/announcements/category/IMPORTANT"];

  it.each(paths)("%s без токена → 401", async (path) => {
    const { app } = createApp();
    const res = await request(app).get(path);

    expect(res.status).toBe(401);
    expect(res.body.data).toBeUndefined();
  });

  it.each(paths)("%s с невалидным токеном → 401", async (path) => {
    const { app } = createApp();
    const res = await request(app).get(path).set("Authorization", "Bearer not-a-jwt");

    expect(res.status).toBe(401);
    expect(res.body.data).toBeUndefined();
  });

  it.each<Role>(["STUDENT", "TEACHER", "STAFF", "ADMIN", "SUPERADMIN"])(
    "%s с токеном читает объявления → 200",
    async (role) => {
      const { app } = createApp();
      const res = await request(app).get("/api/announcements").set("Authorization", authHeader(role));

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    },
  );
});
