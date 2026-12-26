/** BE-97: ответы сторис не раскрывают, кто их смотрел и кто автор. */
import express from "express";
import request from "supertest";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import type { Role } from "../../src/shared/types";

const ME = "a1000000-0000-4000-8000-000000000001";
const CLASSMATE = "a1000000-0000-4000-8000-000000000002";
const OTHER = "a1000000-0000-4000-8000-000000000003";
const AUTHOR = "a1000000-0000-4000-8000-000000000004";
const SEEN = "5b000000-0000-4000-8000-000000000001";
const UNSEEN = "5b000000-0000-4000-8000-000000000002";

const BASE_FIELDS = [
  "id", "title", "description", "imageUrl", "videoUrl", "linkUrl", "linkText", "createdAt", "expiresAt", "viewed", "viewedBy", "liked",
];
const ALL_ROLES: Role[] = ["STUDENT", "STAFF", "TEACHER", "ADMIN", "SUPERADMIN"];
const COUNTER_ROLES: Role[] = ["TEACHER", "ADMIN", "SUPERADMIN"];

const authFor = (role: Role, userId = ME) =>
  `Bearer ${signToken({ userId, email: "me@primakov.school", role, permissions: [] })}`;

async function createApp(author = AUTHOR) {
  const repo = new MockStoryRepository();
  for (const story of [...(await repo.getAll()).value]) await repo.delete(story.id);
  const base = {
    title: "Т",
    description: "О",
    imageUrl: "https://example.org/a.png",
    videoUrl: "https://example.org/a.mp4",
    linkUrl: "https://example.org",
    linkText: "Подробнее",
    author,
    createdAt: new Date("2026-10-01T09:00:00.000Z"),
    expiresAt: new Date("2100-01-01T00:00:00.000Z"),
  };
  await repo.save({ ...base, id: SEEN, viewedBy: [CLASSMATE, ME, OTHER], likedBy: [] });
  await repo.save({ ...base, id: UNSEEN, viewedBy: [CLASSMATE, OTHER], likedBy: [] });

  const app = express();
  app.use(express.json());
  app.use("/api/stories", storyRoutes(repo));
  app.use(errorHandlerMiddleware);
  return { app, repo };
}

function expectNoForeignIds(body: unknown): void {
  const text = JSON.stringify(body);
  for (const id of [CLASSMATE, OTHER, AUTHOR]) expect(text).not.toContain(id);
  expect(text).not.toContain('"author');
}

describe("GET /api/stories: состав полей (BE-97)", () => {
  it.each(ALL_ROLES)("%s видит только свой просмотр", async (role) => {
    const { app } = await createApp();

    const res = await request(app).get("/api/stories").set("Authorization", authFor(role));

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0]).toMatchObject({ id: SEEN, viewed: true, viewedBy: [ME] });
    expect(res.body.data[1]).toMatchObject({ id: UNSEEN, viewed: false, viewedBy: [] });
    expectNoForeignIds(res.body);
  });

  it.each(ALL_ROLES)("%s: viewCount только у учителей и администрации", async (role) => {
    const { app } = await createApp();
    const withCount = COUNTER_ROLES.includes(role);

    const res = await request(app).get("/api/stories").set("Authorization", authFor(role));

    for (const story of res.body.data) {
      expect(Object.keys(story).sort()).toEqual([...BASE_FIELDS, ...(withCount ? ["viewCount", "likeCount"] : [])].sort());
    }
    expect(res.body.data.map((s: { viewCount?: number }) => s.viewCount)).toEqual(
      withCount ? [3, 2] : [undefined, undefined]
    );
  });

  it("после отметки просмотра сторис приходит просмотренной, ответ отметки без данных сторис", async () => {
    const { app } = await createApp();
    const auth = authFor("STUDENT");

    const marked = await request(app).post(`/api/stories/${UNSEEN}/view`).set("Authorization", auth);
    const list = await request(app).get("/api/stories").set("Authorization", auth);

    expect(marked.body).toEqual({ status: "success", data: {} });
    expect(list.body.data[1]).toMatchObject({ id: UNSEEN, viewed: true, viewedBy: [ME] });
  });
});

describe("Создание и правка сторис: тот же состав (BE-97)", () => {
  it.each(COUNTER_ROLES)("%s: ответ POST без автора, просмотров нет", async (role) => {
    const { app } = await createApp();

    const res = await request(app)
      .post("/api/stories")
      .set("Authorization", authFor(role))
      .send({ title: "Новая", description: "О" });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ title: "Новая", viewed: false, viewedBy: [], viewCount: 0 });
    expect(JSON.stringify(res.body)).not.toContain(ME);
    expectNoForeignIds(res.body);
  });

  it.each(COUNTER_ROLES)("%s: ответ PUT без чужих id, просмотры и автор сохранены", async (role) => {
    const author = role === "TEACHER" ? ME : AUTHOR;
    const { app, repo } = await createApp(author);

    const res = await request(app)
      .put(`/api/stories/${SEEN}`)
      .set("Authorization", authFor(role))
      .send({ title: "Правка" });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ title: "Правка", viewed: true, viewedBy: [ME], viewCount: 3 });
    expectNoForeignIds(res.body);
    expect((await repo.getById(SEEN)).value).toMatchObject({ author, viewedBy: [CLASSMATE, ME, OTHER], likedBy: [] });
  });
});
