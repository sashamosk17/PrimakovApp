/** BE-266: музыка сторис — https-ссылка на трек, задают её те, кто управляет сторис. */
import request from "supertest";
import express from "express";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";

const TRACK = "https://primakov.school/music/ball.mp3";
const STORY = "/api/stories/5a000000-0000-4000-8000-000000000001";
const bearer = (role: "ADMIN" | "TEACHER" | "STUDENT") => ({
  Authorization: `Bearer ${signToken({ userId: `${role}-1`, email: "actor@primakov.school", role, permissions: [] })}`,
});

function createApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/stories", storyRoutes(new MockStoryRepository()));
  app.use(errorHandlerMiddleware);
  const create = (musicUrl?: unknown) =>
    request(app).post("/api/stories").set(bearer("ADMIN")).send({ title: "T", description: "D", musicUrl });
  const update = (body: object) => request(app).put(STORY).set(bearer("ADMIN")).send(body);
  return { app, create, update };
}

describe("musicUrl сторис (BE-266)", () => {
  it("трек сохраняется, и его видит ученик", async () => {
    const { app, create } = createApp();

    const created = await create(TRACK);
    const list = await request(app).get("/api/stories").set(bearer("STUDENT"));

    expect([created.status, created.body.data.musicUrl]).toEqual([201, TRACK]);
    const shown = list.body.data.find((story: { id: string }) => story.id === created.body.data.id);
    expect(shown.musicUrl).toBe(TRACK);
  });

  it.each([
    ["http", "http://primakov.school/a.mp3"],
    ["javascript", "javascript:alert(1)"],
    ["data", "data:audio/mpeg;base64,AAAA"],
    ["файл", "file:///etc/passwd"],
    ["число", 42],
    ["длиннее 2048", `https://primakov.school/${"a".repeat(2048)}`],
  ])("%s → 400 при создании и изменении", async (_name, musicUrl) => {
    const { create, update } = createApp();

    for (const res of [await create(musicUrl), await update({ musicUrl })]) {
      expect(res.status).toBe(400);
      expect(res.body.error.details[0].field).toBe("musicUrl");
    }
  });

  it("правка без musicUrl трек не меняет, пустое значение и null его убирают", async () => {
    const { update } = createApp();

    expect((await update({ musicUrl: TRACK })).body.data.musicUrl).toBe(TRACK);
    expect((await update({ title: "Новое" })).body.data.musicUrl).toBe(TRACK);
    expect((await update({ musicUrl: "" })).body.data.musicUrl).toBeUndefined();
    await update({ musicUrl: TRACK });
    expect((await update({ musicUrl: null })).body.data.musicUrl).toBeUndefined();
  });

  it("ученик не добавляет трек, учитель не меняет его в чужой сторис", async () => {
    const { app } = createApp();

    const student = await request(app).put(STORY).set(bearer("STUDENT")).send({ musicUrl: TRACK });
    const teacher = await request(app).put(STORY).set(bearer("TEACHER")).send({ musicUrl: TRACK });

    expect([student.status, teacher.status]).toEqual([403, 403]);
  });
});
