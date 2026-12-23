/**
 * C1: закрытие оставшихся дыр из ревью безопасности.
 */
import request from "supertest";
import express from "express";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { authRoutes } from "../../src/presentation/routes/authRoutes";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/memory/MockAnnouncementRepository";
import { MockCanteenMenuRepository } from "../../src/infrastructure/database/mock/MockCanteenMenuRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";

const bearer = (userId: string, role: "STUDENT" | "ADMIN" = "STUDENT") =>
  `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: ROLE_PERMISSIONS[role] || [] })}`;

describe("POST /api/stories/:id/view — только от своего имени", () => {
  function createApp() {
    const repo = new MockStoryRepository();
    const app = express();
    app.use(express.json());
    app.use("/api/stories", storyRoutes(repo));
    app.use(errorHandlerMiddleware);
    return { app, repo };
  }

  it("401 без токена", async () => {
    const { app } = createApp();
    const res = await request(app).post("/api/stories/5a000000-0000-4000-8000-000000000003/view").send({ userId: "user-9" });
    expect(res.status).toBe(401);
  });

  it("userId из тела игнорируется: просмотр записывается на владельца токена", async () => {
    const { app, repo } = createApp();
    const res = await request(app).post("/api/stories/5a000000-0000-4000-8000-000000000003/view").set("Authorization", bearer("user-5")).send({ userId: "user-9" });

    expect(res.status).toBe(200);
    const story = (await repo.getAll()).value!.find((s) => s.id === "5a000000-0000-4000-8000-000000000003")!;
    expect(story.viewedBy).toContain("user-5");
    expect(story.viewedBy).not.toContain("user-9");
  });
});

describe("errorHandlerMiddleware — внутренние ошибки не раскрываются", () => {
  it("500 с общим сообщением вместо текста исключения", async () => {
    const app = express();
    app.get("/boom", () => {
      throw new Error('relation "users" does not exist; password=secret');
    });
    app.use(errorHandlerMiddleware);
    const spy = jest.spyOn(console, "error").mockImplementation(() => undefined);

    const res = await request(app).get("/boom");

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(res.body.error.message).toBe("Internal server error");
    expect(JSON.stringify(res.body)).not.toContain("password");
    expect(spy).toHaveBeenCalled(); // контекст ошибки остаётся в серверном логе
    spy.mockRestore();
  });
});

describe("JWT: нет запасного секрета вне тестов", () => {
  const saved = { secret: process.env.JWT_SECRET, env: process.env.NODE_ENV };
  afterEach(() => {
    process.env.JWT_SECRET = saved.secret;
    process.env.NODE_ENV = saved.env;
    if (saved.secret === undefined) delete process.env.JWT_SECRET;
  });

  it("в production без JWT_SECRET подпись токена падает", () => {
    delete process.env.JWT_SECRET;
    process.env.NODE_ENV = "production";
    expect(() => signToken({ userId: "u", email: "u@primakov.school", role: "STUDENT", permissions: [] })).toThrow(/JWT_SECRET/);
  });
});

describe("POST /api/auth/login — заблокированная учётка", () => {
  it("401: заблокированный пользователь не получает токен даже с верным паролем", async () => {
    const userRepo = new MockUserRepository();
    const user = (await userRepo.findByEmail("ivan.petrov@primakov.school")).value!;
    user.toggleActive(false);
    const app = express();
    app.use(express.json());
    app.use("/api/auth", authRoutes(userRepo, userRepo.sessions));
    app.use(errorHandlerMiddleware);

    const res = await request(app).post("/api/auth/login").send({ email: "ivan.petrov@primakov.school", password: "password123" });

    expect(res.status).toBe(401);
    expect(res.body.data).toBeUndefined();
  });
});

describe("Админка: подмена id и валидация ссылок", () => {
  function createAdminApp() {
    const canteenRepo = new MockCanteenMenuRepository();
    const announcementRepo = new MockAnnouncementRepository();
    const app = express();
    app.use(express.json());
    app.use("/api/admin", adminRoutes({
      userRepository: new MockUserRepository(),
      requestRepository: new MockRequestRepository(),
      ratingRepository: new MockRatingRepository(),
      canteenMenuRepository: canteenRepo,
      announcementRepository: announcementRepo,
    }));
    app.use(errorHandlerMiddleware);
    return { app };
  }
  const admin = bearer("admin-1", "ADMIN");

  it("PUT /canteen/items/:id меняет блюдо из URL, а не id из тела", async () => {
    const { app } = createAdminApp();
    const menu = await request(app).post("/api/admin/canteen/menu").set("Authorization", admin).send({ date: "2026-11-20", mealType: "LUNCH" });
    const menuId = menu.body.data.id;
    const a = await request(app).post("/api/admin/canteen/items").set("Authorization", admin).send({ menuId, name: "Суп" });
    const b = await request(app).post("/api/admin/canteen/items").set("Authorization", admin).send({ menuId, name: "Каша" });

    const res = await request(app)
      .put(`/api/admin/canteen/items/${a.body.data.id}`)
      .set("Authorization", admin)
      .send({ id: b.body.data.id, menuId, name: "Борщ" });

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(a.body.data.id);
    const day = await request(app).get("/api/admin/canteen/menu/2026-11-20").set("Authorization", admin);
    const names = JSON.stringify(day.body.data);
    expect(names).toContain("Каша");
    expect(names).toContain("Борщ");
  });

  it.each(["javascript:alert(1)", "http://evil.example/x.png", "not a url"])("400: imageUrl объявления %s отклоняется", async (imageUrl) => {
    const { app } = createAdminApp();
    const created = await request(app)
      .post("/api/admin/announcements")
      .set("Authorization", admin)
      .send({ title: "T", category: "NEWS", content: "C", imageUrl });
    expect(created.status).toBe(400);
  });

  it("400: обновление объявления проверяется схемой, https-ссылка принимается", async () => {
    const { app } = createAdminApp();
    const created = await request(app)
      .post("/api/admin/announcements")
      .set("Authorization", admin)
      .send({ title: "T", category: "NEWS", content: "C", imageUrl: "https://primakov.school/a.png" });
    expect(created.status).toBe(201);

    const bad = await request(app)
      .put(`/api/admin/announcements/${created.body.data.id}`)
      .set("Authorization", admin)
      .send({ title: "", imageUrl: "javascript:alert(1)" });
    expect(bad.status).toBe(400);
  });
});
