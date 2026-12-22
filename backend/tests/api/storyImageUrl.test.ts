/** BE-99: картинка сторис — только https (остальное блокирует CSP) или пустое значение. */
import request from "supertest";
import express from "express";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";

const HTTPS_URL = "https://primakov.school/ball.jpg";
const bearer = (role: "ADMIN" | "STUDENT") => ({
  Authorization: `Bearer ${signToken({ userId: `${role}-1`, email: "actor@primakov.school", role, permissions: [] })}`,
});

function createApp() {
  const repo = new MockStoryRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/stories", storyRoutes(repo));
  app.use(errorHandlerMiddleware);
  const create = (imageUrl: unknown) =>
    request(app).post("/api/stories").set(bearer("ADMIN")).send({ title: "T", description: "D", imageUrl });
  const update = (body: object) => request(app).put("/api/stories/5a000000-0000-4000-8000-000000000001").set(bearer("ADMIN")).send(body);
  return { app, repo, create, update };
}

describe("imageUrl сторис (BE-99)", () => {
  const invalid = [
    ["http", "http://primakov.school/ball.jpg"],
    ["javascript", "javascript:alert(1)"],
    ["data", "data:image/png;base64,AAAA"],
    ["не URL", "ball.jpg"],
    ["число", 42],
    ["длиннее 2048", `https://primakov.school/${"a".repeat(2048)}`],
  ] as const;

  it.each(invalid)("POST: %s → 400", async (_name, imageUrl) => {
    const { repo, create } = createApp();
    const save = jest.spyOn(repo, "save");

    const res = await create(imageUrl);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details[0].field).toBe("imageUrl");
    expect(save).not.toHaveBeenCalled();
  });

  it.each(invalid)("PUT: %s → 400", async (_name, imageUrl) => {
    const { repo, update } = createApp();
    const save = jest.spyOn(repo, "save");

    const res = await update({ imageUrl });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(save).not.toHaveBeenCalled();
  });

  it("https принимается при создании и изменении", async () => {
    const { create, update } = createApp();

    const created = await create(HTTPS_URL);
    const updated = await update({ imageUrl: HTTPS_URL });

    expect([created.status, created.body.data.imageUrl]).toEqual([201, HTTPS_URL]);
    expect([updated.status, updated.body.data.imageUrl]).toEqual([200, HTTPS_URL]);
  });

  it.each([[""], [null]])("%p: сторис создаётся без картинки, а при изменении картинка убирается", async (empty) => {
    const { create, update } = createApp();
    await update({ imageUrl: HTTPS_URL });

    const created = await create(empty);
    const updated = await update({ imageUrl: empty });

    expect(created.status).toBe(201);
    expect(created.body.data.imageUrl).toBeUndefined();
    expect(updated.status).toBe(200);
    expect(updated.body.data.imageUrl).toBeUndefined();
  });

  it("без imageUrl картинка не меняется, остальные поля доходят до контроллера", async () => {
    const { update } = createApp();
    await update({ imageUrl: HTTPS_URL });

    const res = await update({ title: "Новое", linkText: "Подробнее" });

    expect(res.body.data).toMatchObject({ title: "Новое", linkText: "Подробнее", imageUrl: HTTPS_URL });
  });

  it("STUDENT с неверной ссылкой получает 403, а не 400", async () => {
    const { app } = createApp();

    const res = await request(app).post("/api/stories").set(bearer("STUDENT")).send({ imageUrl: "http://x.ru/a.png" });

    expect(res.status).toBe(403);
  });
});
