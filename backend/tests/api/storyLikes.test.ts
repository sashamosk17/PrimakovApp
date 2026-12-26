/** BE-265: лайки сторис. Свой лайк видит каждый, число — учителя и администрация, имена — только администрация. */
import express from "express";
import request from "supertest";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import type { Role } from "../../src/shared/types";

const ME = "a1000000-0000-4000-8000-000000000001";
const CLASSMATE = "a1000000-0000-4000-8000-000000000002";
const LIVE = "5b000000-0000-4000-8000-000000000001";
const EXPIRED = "5b000000-0000-4000-8000-000000000002";
const DELETED = "5b000000-0000-4000-8000-000000000003";
const UNKNOWN = "5b000000-0000-4000-8000-000000000004";

const ALL_ROLES: Role[] = ["STUDENT", "STAFF", "TEACHER", "ADMIN", "SUPERADMIN"];

const bearer = (role: Role, userId = ME) => ({
  Authorization: `Bearer ${signToken({ userId, email: "me@primakov.school", role, permissions: [] })}`,
});

async function setup() {
  const repo = new MockStoryRepository(new Map([
    [ME, { firstName: "Анна", lastName: "Орлова", role: "STUDENT", groupName: "10-А" }],
    [CLASSMATE, { firstName: "Пётр", lastName: "Ильин", role: "TEACHER" }],
  ]));
  for (const story of (await repo.getAll()).value) await repo.delete(story.id);
  const add = (id: string, expiresAt: string) => repo.save({
    id, title: "Т", description: "О", author: "author", viewedBy: [], likedBy: [],
    createdAt: new Date("2026-01-01T00:00:00Z"), expiresAt: new Date(expiresAt),
  });
  await add(LIVE, "2100-01-01T00:00:00Z");
  await add(EXPIRED, "2026-01-02T00:00:00Z");
  await add(DELETED, "2100-01-01T00:00:00Z");
  await repo.delete(DELETED);

  const audit = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/stories", storyRoutes(repo, audit));
  app.use(errorHandlerMiddleware);
  const like = (role: Role, userId = ME, id = LIVE) => request(app).put(`/api/stories/${id}/like`).set(bearer(role, userId));
  const unlike = (role: Role, userId = ME, id = LIVE) => request(app).delete(`/api/stories/${id}/like`).set(bearer(role, userId));
  const likes = (role: Role, id = LIVE) => request(app).get(`/api/stories/${id}/likes`).set(bearer(role));
  const first = async (role: Role, userId = ME) =>
    (await request(app).get("/api/stories").set(bearer(role, userId))).body.data[0];
  return { app, repo, audit, like, unlike, likes, first };
}

describe("Лайк сторис (BE-265)", () => {
  it.each(ALL_ROLES)("%s ставит и снимает свой лайк", async (role) => {
    const { like, unlike, first } = await setup();
    expect(await first(role)).toMatchObject({ liked: false });

    const liked = await like(role);
    expect([liked.status, liked.body]).toEqual([200, { status: "success", data: { liked: true } }]);
    expect(await first(role)).toMatchObject({ liked: true });

    const removed = await unlike(role);
    expect([removed.status, removed.body]).toEqual([200, { status: "success", data: { liked: false } }]);
    expect(await first(role)).toMatchObject({ liked: false });
  });

  it("повторный лайк не удваивается, повторное снятие — не ошибка", async () => {
    const { like, unlike, first } = await setup();
    await like("STUDENT");
    expect((await like("STUDENT")).status).toBe(200);
    expect(await first("ADMIN", CLASSMATE)).toMatchObject({ likeCount: 1, liked: false });

    await unlike("STUDENT");
    expect((await unlike("STUDENT")).status).toBe(200);
    expect(await first("ADMIN", CLASSMATE)).toMatchObject({ likeCount: 0 });
  });

  it("чужой лайк не снять: пользователь берётся только из токена", async () => {
    const { app, like, first } = await setup();
    await like("STUDENT", CLASSMATE);

    await request(app).delete(`/api/stories/${LIVE}/like?userId=${CLASSMATE}`).set(bearer("STUDENT")).send({ userId: CLASSMATE });
    await request(app).put(`/api/stories/${LIVE}/like`).set(bearer("STUDENT")).send({ userId: UNKNOWN });

    expect(await first("STUDENT", CLASSMATE)).toMatchObject({ liked: true });
    expect(await first("ADMIN")).toMatchObject({ liked: true, likeCount: 2 });
  });

  it.each(ALL_ROLES)("%s: число лайков только у учителей и администрации, чужих id нет", async (role) => {
    const { like, first } = await setup();
    await like("STUDENT", CLASSMATE);

    const story = await first(role);

    const counts = ["TEACHER", "ADMIN", "SUPERADMIN"].includes(role);
    expect(story.likeCount).toBe(counts ? 1 : undefined);
    expect(story).not.toHaveProperty("likedBy");
    expect(JSON.stringify(story)).not.toContain(CLASSMATE);
  });

  it("правка сторис не сбрасывает лайки", async () => {
    const { app, like } = await setup();
    await like("STUDENT");
    const res = await request(app).put(`/api/stories/${LIVE}`).set(bearer("ADMIN")).send({ title: "Правка" });
    expect(res.body.data).toMatchObject({ title: "Правка", liked: true, likeCount: 1 });
  });

  it("лайки не попадают в журнал аудита", async () => {
    const { like, unlike, audit } = await setup();
    const record = jest.spyOn(audit, "record");
    await like("STUDENT");
    await unlike("ADMIN");
    expect(record).not.toHaveBeenCalled();
  });
});

describe("GET /api/stories/:id/likes (BE-265)", () => {
  it.each<Role>(["ADMIN", "SUPERADMIN"])("%s видит, кто поставил лайк, новые первыми", async (role) => {
    const { like, likes } = await setup();
    await like("STUDENT");
    await like("TEACHER", CLASSMATE);

    const res = await likes(role);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      { userId: CLASSMATE, firstName: "Пётр", lastName: "Ильин", role: "TEACHER", likedAt: expect.any(String) },
      { userId: ME, firstName: "Анна", lastName: "Орлова", role: "STUDENT", groupName: "10-А", likedAt: expect.any(String) },
    ]);
  });

  it.each<Role>(["STUDENT", "STAFF", "TEACHER"])("%s → 403, хранилище не читается", async (role) => {
    const { likes, repo } = await setup();
    const getLikes = jest.spyOn(repo, "getLikes");
    expect((await likes(role)).status).toBe(403);
    expect(getLikes).not.toHaveBeenCalled();
  });
});

describe.each([
  ["PUT", "/like"], ["DELETE", "/like"], ["GET", "/likes"],
])("%s /api/stories/:id%s: отказы", (method, suffix) => {
  const send = (app: express.Express, id: string) =>
    request(app)[method.toLowerCase() as "put" | "delete" | "get"](`/api/stories/${id}${suffix}`);

  it("без токена → 401", async () => {
    const { app } = await setup();
    expect((await send(app, LIVE)).status).toBe(401);
  });

  it.each([["неизвестная", UNKNOWN], ["удалённая", DELETED], ["истёкшая", EXPIRED]])("%s → 404", async (_name, id) => {
    const { app, repo } = await setup();
    expect((await send(app, id).set(bearer("ADMIN"))).status).toBe(404);
    expect((await repo.getById(EXPIRED)).value?.likedBy).toEqual([]);
  });

  it("не-UUID → 400", async () => {
    const { app } = await setup();
    expect((await send(app, "abc").set(bearer("ADMIN"))).status).toBe(400);
  });
});
