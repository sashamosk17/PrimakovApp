/** Создание, правка и удаление сторис оставляют запись в журнале аудита — без текста сторис (BE-162). */
import request from "supertest";
import express from "express";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import type { Role } from "../../src/shared/types";

const ADMIN_STORY = "5a000000-0000-4000-8000-000000000001";
const TEXT = { title: "Секретный заголовок", description: "Секретный текст", linkUrl: "https://secret.example/x" };

function setup() {
  const audit = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/stories", storyRoutes(new MockStoryRepository(), audit));
  app.use(errorHandlerMiddleware);

  const send = async (method: "post" | "put" | "delete", path: string, role: Role, body?: object) => {
    const token = signToken({ userId: `${role}-id`, email: `${role}@primakov.school`, role, permissions: [] });
    const res = await request(app)[method](`/api/stories${path}`).set("Authorization", `Bearer ${token}`).send(body);
    // Аудит пишется после "finish" ответа — даём событию отработать
    await new Promise((resolve) => setImmediate(resolve));
    return res;
  };
  const logs = async () => (await audit.getRecent()).value;
  return { audit, send, logs };
}

describe("Аудит сторис", () => {
  afterEach(() => jest.restoreAllMocks());

  it("создание: автор действия и id новой сторис, без текста", async () => {
    const { send, logs } = setup();

    const res = await send("post", "", "TEACHER", TEXT);

    const [log, ...rest] = await logs();
    expect(rest).toEqual([]);
    expect(log).toMatchObject({
      userId: "TEACHER-id",
      userEmail: "TEACHER@primakov.school",
      action: "CREATE_STORY",
      entity: "STORY",
      entityId: res.body.data.id,
      details: { method: "POST", path: "/stories", statusCode: 201 },
    });
    expect(JSON.stringify(log)).not.toMatch(/Секретный|secret\.example/);
  });

  it.each([
    ["put", "UPDATE_STORY", TEXT],
    ["delete", "DELETE_STORY", undefined],
  ] as const)("%s → %s с id сторис, без текста", async (method, action, body) => {
    const { send, logs } = setup();

    expect((await send(method, `/${ADMIN_STORY}`, "ADMIN", body)).status).toBe(200);

    const [log, ...rest] = await logs();
    expect(rest).toEqual([]);
    expect(log).toMatchObject({
      userId: "ADMIN-id",
      action,
      entity: "STORY",
      entityId: ADMIN_STORY,
      details: { path: `/stories/${ADMIN_STORY}`, statusCode: 200 },
    });
    expect(JSON.stringify(log)).not.toMatch(/Секретный|secret\.example/);
  });

  it("попытка учителя изменить чужую сторис → FAILED_UPDATE_STORY", async () => {
    const { send, logs } = setup();

    expect((await send("put", `/${ADMIN_STORY}`, "TEACHER", TEXT)).status).toBe(403);

    expect((await logs())[0]).toMatchObject({ action: "FAILED_UPDATE_STORY", entityId: ADMIN_STORY, userId: "TEACHER-id" });
  });

  it("текст вместо id в адресе в журнал не попадает", async () => {
    const { send, logs } = setup();

    await send("delete", "/ivanov-petr", "ADMIN");

    const [log] = await logs();
    expect(log).toMatchObject({ action: "FAILED_DELETE_STORY", details: { path: "/stories/[invalid]" } });
    expect(log.entityId).toBeUndefined();
    expect(JSON.stringify(log)).not.toContain("ivanov");
  });

  it("просмотр сторис учеником не пишется в аудит", async () => {
    const { send, logs } = setup();

    expect((await send("post", `/${ADMIN_STORY}/view`, "STUDENT")).status).toBe(200);

    expect(await logs()).toEqual([]);
  });

  it("сбой журнала не ломает ответ", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { audit, send } = setup();
    jest.spyOn(audit, "record").mockRejectedValue(new Error("db down"));

    expect((await send("delete", `/${ADMIN_STORY}`, "ADMIN")).status).toBe(200);
  });
});
