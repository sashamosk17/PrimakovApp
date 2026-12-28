/**
 * Создание объявлений (B5/B8): только администрация через /api/admin/announcements,
 * объявление реально сохраняется, автор — из JWT. Публичной заглушки POST /api/announcements нет.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { announcementRoutes } from "../../src/presentation/routes/announcementRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/mock/MockUserRepository";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/memory/MockAnnouncementRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";

function createApp() {
  const announcementRepo = new MockAnnouncementRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes({
    userRepository: new MockUserRepository(),
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
    announcementRepository: announcementRepo,
  }));
  app.use("/api/announcements", announcementRoutes(announcementRepo, new MockUserRepository()));
  app.use(errorHandlerMiddleware);
  return { app, announcementRepo };
}

const auth = (userId: string, role: Role) => ({
  Authorization: `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: ROLE_PERMISSIONS[role] || [] })}`,
});
const body = { title: "Собрание", category: "IMPORTANT", content: "В пятницу в 18:30", authorId: "forged-author" };

async function titles(app: express.Express): Promise<string[]> {
  const res = await request(app).get("/api/announcements").set(auth("reader-1", "STUDENT"));
  return res.body.data.map((a: { title: string }) => a.title);
}

describe("Создание объявлений", () => {
  it("публичный POST /api/announcements отсутствует и ничего не создаёт", async () => {
    const { app } = createApp();
    const anonymous = await request(app).post("/api/announcements").send(body);
    expect(anonymous.status).toBe(401);

    const res = await request(app).post("/api/announcements").set(auth("admin-7", "ADMIN")).send(body);

    expect(res.status).toBe(404);
    expect(await titles(app)).not.toContain("Собрание");
  });

  it("401 без токена на /api/admin/announcements", async () => {
    const { app } = createApp();
    const res = await request(app).post("/api/admin/announcements").send(body);
    expect(res.status).toBe(401);
  });

  it.each(["STUDENT", "TEACHER"] as const)("403 для роли %s", async (role) => {
    const { app } = createApp();
    const res = await request(app).post("/api/admin/announcements").set(auth("u-1", role)).send(body);

    expect(res.status).toBe(403);
    expect(await titles(app)).not.toContain("Собрание");
  });

  it.each(["ADMIN", "SUPERADMIN"] as const)("%s: 201, объявление сохранено, автор — из JWT", async (role) => {
    const { app, announcementRepo } = createApp();
    const res = await request(app).post("/api/admin/announcements").set(auth("admin-7", role)).send(body);

    expect(res.status).toBe(201);
    expect(await titles(app)).toContain("Собрание");
    const saved = (await announcementRepo.getById(res.body.data.id)).value;
    expect(saved?.authorId).toBe("admin-7");
  });

  it("400 без обязательных полей", async () => {
    const { app } = createApp();
    const res = await request(app).post("/api/admin/announcements").set(auth("admin-7", "ADMIN")).send({ title: "Без текста" });
    expect(res.status).toBe(400);
  });
});
