/**
 * Английские заголовок и текст объявления (BE-276): необязательны, без них клиент показывает русские.
 */
import request from "supertest";
import express from "express";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { announcementRoutes } from "../../src/presentation/routes/announcementRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockAnnouncementRepository } from "../../src/infrastructure/database/memory/MockAnnouncementRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Role } from "../../src/shared/types";
import { ROLE_PERMISSIONS } from "../../src/shared/constants";

function createApp() {
  const announcements = new MockAnnouncementRepository();
  const users = new MockUserRepository([]);
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes({
    userRepository: users,
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
    announcementRepository: announcements,
  }));
  app.use("/api/announcements", announcementRoutes(announcements, users));
  app.use(errorHandlerMiddleware);
  return app;
}

const auth = (userId: string, role: Role) => ({
  Authorization: `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: ROLE_PERMISSIONS[role] || [] })}`,
});
const admin = auth("admin-1", "ADMIN");
const russian = { title: "Собрание", category: "NEWS", content: "Текст" };

async function publish(app: express.Express, extra: Record<string, unknown> = {}) {
  return request(app).post("/api/admin/announcements").set(admin).send({ ...russian, ...extra });
}

async function shown(app: express.Express, path = "") {
  const res = await request(app).get(`/api/announcements${path}`).set(admin);
  expect(res.status).toBe(200);
  return res.body.data.find((a: { title: string }) => a.title === "Собрание");
}

async function inPanel(app: express.Express) {
  const res = await request(app).get("/api/admin/announcements").set(admin);
  return res.body.data.find((a: { title: string }) => a.title === "Собрание");
}

describe("Объявления на английском", () => {
  it("отдаёт английские поля приложению и панели", async () => {
    const app = createApp();

    const res = await publish(app, { titleEn: " Meeting ", contentEn: "Text" });

    expect(res.status).toBe(201);
    for (const path of ["", "/category/NEWS"]) {
      expect(await shown(app, path)).toMatchObject({ content: "Текст", titleEn: "Meeting", contentEn: "Text" });
    }
    expect(await inPanel(app)).toMatchObject({ titleEn: "Meeting", contentEn: "Text" });
  });

  it("без перевода не добавляет полей в ответ приложению", async () => {
    const app = createApp();

    await publish(app, { titleEn: "  ", contentEn: "" });

    const item = await shown(app);
    expect(item).not.toHaveProperty("titleEn");
    expect(item).not.toHaveProperty("contentEn");
    expect(await inPanel(app)).toMatchObject({ titleEn: null, contentEn: null });
  });

  it("правка без английских полей сохраняет перевод, пустая строка или null — стирает", async () => {
    const app = createApp();
    const id = (await publish(app, { titleEn: "Meeting", contentEn: "Text" })).body.data.id;
    const edit = (body: object) => request(app).put(`/api/admin/announcements/${id}`).set(admin).send(body);

    expect((await edit({ content: "Новый текст" })).status).toBe(200);
    expect(await inPanel(app)).toMatchObject({ titleEn: "Meeting", contentEn: "Text" });

    expect((await edit({ titleEn: "", contentEn: null })).status).toBe(200);
    expect(await inPanel(app)).toMatchObject({ titleEn: null, contentEn: null });
  });

  it.each([
    ["titleEn", "a".repeat(256)],
    ["contentEn", "a".repeat(20001)],
    ["titleEn", 5],
  ])("отклоняет неверное поле %s", async (field, value) => {
    const res = await publish(createApp(), { [field]: value });

    expect(res.status).toBe(400);
  });
});
