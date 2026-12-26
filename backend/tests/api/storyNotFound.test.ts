/** Сторис, которой нет, удалённая или истёкшая → 404; не-UUID → 400 (BE-161). */
import request from "supertest";
import express from "express";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import { Result } from "../../src/shared/Result";
import type { Role } from "../../src/shared/types";

const LIVE = "5b000000-0000-4000-8000-000000000001";
const EXPIRED = "5b000000-0000-4000-8000-000000000002";
const DELETED = "5b000000-0000-4000-8000-000000000003";
const UNKNOWN = "5b000000-0000-4000-8000-000000000004";

const bearer = (role: Role) => ({
  Authorization: `Bearer ${signToken({ userId: "user-1", email: "u@primakov.school", role, permissions: [] })}`,
});

async function setup() {
  const repo = new MockStoryRepository();
  const base = { title: "Т", description: "О", author: "user-1", createdAt: new Date("2026-01-01T00:00:00Z") };
  const add = (id: string, expiresAt: string) => repo.save({ ...base, id, expiresAt: new Date(expiresAt), viewedBy: [], likedBy: [] });
  await add(LIVE, "2100-01-01T00:00:00Z");
  await add(EXPIRED, "2026-01-02T00:00:00Z");
  await add(DELETED, "2100-01-01T00:00:00Z");
  await repo.delete(DELETED);

  const app = express();
  app.use(express.json());
  app.use("/api/stories", storyRoutes(repo));
  app.use(errorHandlerMiddleware);
  return { app, repo };
}

type App = express.Express;
const actions: { name: string; send: (app: App, id: string) => request.Test }[] = [
  { name: "POST /:id/view", send: (app, id) => request(app).post(`/api/stories/${id}/view`).set(bearer("STUDENT")) },
  { name: "PUT /:id", send: (app, id) => request(app).put(`/api/stories/${id}`).set(bearer("ADMIN")).send({ title: "Новое" }) },
  { name: "DELETE /:id", send: (app, id) => request(app).delete(`/api/stories/${id}`).set(bearer("ADMIN")) },
];

describe.each(actions)("$name", ({ send }) => {
  it("действующая сторис → 200", async () => {
    const { app } = await setup();
    expect((await send(app, LIVE)).status).toBe(200);
  });

  it.each([["неизвестная", UNKNOWN], ["удалённая", DELETED], ["истёкшая", EXPIRED]])("%s → 404", async (_name, id) => {
    const { app } = await setup();

    const res = await send(app, id);

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Story not found");
  });

  it("не-UUID → 400 до обращения к хранилищу", async () => {
    const { app, repo } = await setup();
    const getById = jest.spyOn(repo, "getById");

    const res = await send(app, "abc");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(getById).not.toHaveBeenCalled();
  });
});

describe("Сторис: побочные эффекты отказа", () => {
  it("просмотр истёкшей сторис не засчитывается", async () => {
    const { app, repo } = await setup();
    await actions[0].send(app, EXPIRED);
    expect((await repo.getById(EXPIRED)).value?.viewedBy).toEqual([]);
  });

  it("повторный DELETE → 404", async () => {
    const { app } = await setup();
    expect((await actions[2].send(app, LIVE)).status).toBe(200);
    expect((await actions[2].send(app, LIVE)).status).toBe(404);
  });

  it("сторис удалили между чтением и удалением → 404", async () => {
    const { app, repo } = await setup();
    const story = (await repo.getById(LIVE)).value;
    await repo.delete(LIVE);
    jest.spyOn(repo, "getById").mockResolvedValue(Result.ok(story));

    expect((await actions[2].send(app, LIVE)).status).toBe(404);
  });

  it("сторис удалили между чтением и правкой → 404, она не воскресает (BE-179)", async () => {
    const { app, repo } = await setup();
    const story = (await repo.getById(LIVE)).value;
    await repo.delete(LIVE);
    jest.spyOn(repo, "getById").mockResolvedValueOnce(Result.ok(story));

    const res = await actions[1].send(app, LIVE);

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe("Story not found");
    expect((await repo.getById(LIVE)).value).toBeNull();
  });

  it("STUDENT получает 403, а не 400 или 404: права проверяются раньше id", async () => {
    const { app } = await setup();
    expect((await request(app).delete("/api/stories/abc").set(bearer("STUDENT"))).status).toBe(403);
    expect((await request(app).delete(`/api/stories/${UNKNOWN}`).set(bearer("STUDENT"))).status).toBe(403);
  });
});
