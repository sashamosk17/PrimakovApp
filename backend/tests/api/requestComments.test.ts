/**
 * BE-131: история комментариев заявки — запись при создании и изменении заметки,
 * чтение только создателем и обработчиками, без имён сотрудников для создателя.
 */
import request from "supertest";
import express from "express";
import { requestRoutes } from "../../src/presentation/routes/requestRoutes";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { Request } from "../../src/domain/repositories/IRequestRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Result } from "../../src/shared/Result";
import { Role } from "../../src/shared/types";
import { signToken } from "../../src/shared/utils/jwt";

const CREATOR = "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const STAFF = "3f4e5d6c-7a8b-4c9d-8e0f-2a3b4c5d6e7f";
const STRANGER = "4a5b6c7d-8e9f-4a0b-9c1d-3b4c5d6e7f8a";
const UNKNOWN_REQUEST = "8c8f2d2b-1a6f-4d66-8e1f-4a2b3c4d5e6f";

const auth = (userId: string, role: Role) => ({
  Authorization: `Bearer ${signToken({ userId, email: `${userId}@primakov.school`, role, permissions: [] })}`,
});

function createApp() {
  const repo = new MockRequestRepository();
  repo.authorNames.set(CREATOR, "Иван Петров");
  repo.authorNames.set(STAFF, "Олег Мастеров");
  const app = express();
  app.use(express.json());
  app.use("/api/requests", requestRoutes(repo));
  app.use("/api/admin", adminRoutes({
    userRepository: new MockUserRepository(),
    requestRepository: repo,
    ratingRepository: new MockRatingRepository(),
    auditRepository: new MockAuditRepository(),
  }));
  app.use(errorHandlerMiddleware);

  const create = async (body: object = {}): Promise<string> => {
    const res = await request(app).post("/api/requests").set(auth(CREATOR, "STUDENT"))
      .send({ type: "IT", title: "Сломан монитор", ...body });
    expect(res.status).toBe(201);
    return res.body.data.id;
  };
  const patch = (id: string, body: object) =>
    request(app).patch(`/api/requests/${id}/status`).set(auth(STAFF, "STAFF")).send(body);
  const adminPatch = (id: string, body: object) =>
    request(app).patch(`/api/admin/requests/${id}`).set(auth(STAFF, "ADMIN")).send(body);
  const read = (id: string, userId = STAFF, role: Role = "STAFF") =>
    request(app).get(`/api/requests/${id}/comments`).set(auth(userId, role));
  const texts = async (id: string): Promise<string[]> =>
    (await read(id)).body.data.map((c: { text: string }) => c.text);
  return { app, repo, create, patch, adminPatch, read, texts };
}

describe("BE-131: запись комментариев", () => {
  it("заметка при создании и каждая новая заметка остаются в истории, notes — последняя", async () => {
    const { create, patch, adminPatch, texts, repo } = createApp();
    const id = await create({ notes: "мигает" });

    expect((await patch(id, { status: "IN_PROGRESS", notes: "взял" })).status).toBe(200);
    expect((await adminPatch(id, { notes: "ждём деталь" })).status).toBe(200);

    expect(await texts(id)).toEqual(["мигает", "взял", "ждём деталь"]);
    expect((await repo.getById(id)).value?.notes).toBe("ждём деталь");
  });

  it("тот же текст, запрос без заметки и пустая заметка записей не добавляют", async () => {
    const { create, patch, texts } = createApp();
    const id = await create({ notes: "   " });

    await patch(id, { status: "IN_PROGRESS", notes: "взял" });
    await patch(id, { status: "IN_PROGRESS", notes: "взял" });
    await patch(id, { status: "COMPLETED" });
    await patch(id, { status: "COMPLETED", notes: "" });

    expect(await texts(id)).toEqual(["взял"]);
  });

  it("notes: null очищает поле, но не историю", async () => {
    const { create, adminPatch, texts, repo } = createApp();
    const id = await create({ notes: "мигает" });

    expect((await adminPatch(id, { notes: null })).status).toBe(200);

    expect((await repo.getById(id)).value?.notes).toBeNull();
    expect(await texts(id)).toEqual(["мигает"]);
  });

  it("при конфликте 409 комментарий не пишется", async () => {
    const { create, patch, texts, repo } = createApp();
    const id = await create();
    const stale = { ...(await repo.getById(id)).value! };
    await patch(id, { status: "COMPLETED" });
    jest.spyOn(repo, "getById").mockResolvedValueOnce(Result.ok(stale as Request));

    expect((await patch(id, { status: "IN_PROGRESS", notes: "поздно" })).status).toBe(409);

    expect(await texts(id)).toEqual([]);
  });

  it("автор берётся из токена, а не из тела запроса", async () => {
    const { create, patch, read } = createApp();
    const id = await create({ notes: "а", authorId: STRANGER });
    await patch(id, { status: "IN_PROGRESS", notes: "б", authorId: STRANGER, actorId: STRANGER });

    const { body } = await read(id);

    expect(body.data.map((c: { author: { id: string } }) => c.author.id)).toEqual([CREATOR, STAFF]);
  });
});

describe("BE-131: GET /api/requests/:id/comments", () => {
  it.each<Role>(["STAFF", "ADMIN", "SUPERADMIN"])("%s видит id и имя автора", async (role) => {
    const { create, patch, read } = createApp();
    const id = await create({ notes: "мигает" });
    await patch(id, { status: "IN_PROGRESS", notes: "взял" });

    const res = await read(id, STRANGER, role);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      { id: expect.any(String), text: "мигает", createdAt: expect.any(String),
        author: { type: "CREATOR", id: CREATOR, name: "Иван Петров" } },
      { id: expect.any(String), text: "взял", createdAt: expect.any(String),
        author: { type: "STAFF", id: STAFF, name: "Олег Мастеров" } },
    ]);
  });

  it.each<Role>(["STUDENT", "TEACHER"])("создатель (%s) видит текст и только тип автора", async (role) => {
    const { create, patch, read } = createApp();
    const id = await create({ notes: "мигает" });
    await patch(id, { status: "IN_PROGRESS", notes: "взял" });

    const res = await read(id, CREATOR, role);

    expect(res.status).toBe(200);
    expect(res.body.data.map((c: { author: object }) => c.author)).toEqual([{ type: "CREATOR" }, { type: "STAFF" }]);
    expect(JSON.stringify(res.body)).not.toContain(STAFF);
    expect(JSON.stringify(res.body)).not.toContain("Мастеров");
  });

  it.each<Role>(["STUDENT", "TEACHER"])("чужая заявка для %s неотличима от несуществующей", async (role) => {
    const { create, read } = createApp();
    const id = await create({ notes: "мигает" });

    const foreign = await read(id, STRANGER, role);
    const missing = await read(UNKNOWN_REQUEST, STRANGER, role);

    expect(foreign.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(foreign.body).toEqual(missing.body);
  });

  it("бывший исполнитель без роли обработчика историю не видит", async () => {
    const { create, repo, read } = createApp();
    const id = await create({ notes: "мигает" });
    await repo.update(id, { assigneeId: STRANGER }, { status: "PENDING" }, STAFF);

    expect((await read(id, STRANGER, "TEACHER")).status).toBe(404);
  });

  it("401 без токена, 400 на не-UUID, 404 обработчику на неизвестную заявку", async () => {
    const { app, read } = createApp();

    expect((await request(app).get(`/api/requests/${UNKNOWN_REQUEST}/comments`)).status).toBe(401);
    expect((await read("active")).status).toBe(400);
    expect((await read(UNKNOWN_REQUEST)).status).toBe(404);
  });

  it("отдаёт последние 100 по возрастанию времени", async () => {
    const { create, repo, texts } = createApp();
    const id = await create();
    for (let i = 1; i <= 103; i++) {
      await repo.update(id, { notes: `n${i}` }, { status: "PENDING" }, STAFF);
    }

    const listed = await texts(id);

    expect(listed).toHaveLength(100);
    expect([listed[0], listed[99]]).toEqual(["n4", "n103"]);
  });

  it("сбой хранилища — 500 без внутреннего текста", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { create, repo, read } = createApp();
    const id = await create();
    jest.spyOn(repo, "getComments").mockResolvedValueOnce(Result.fail("relation secret"));

    const res = await read(id);

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("secret");
    jest.restoreAllMocks();
  });
});
