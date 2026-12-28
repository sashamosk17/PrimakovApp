/** BE-270: «Мысль дня» — список ведёт администрация, у каждого пользователя своя цитата, каждый день новая. */
import express from "express";
import request from "supertest";
import { quoteRoutes } from "../../src/presentation/routes/quoteRoutes";
import { MockQuoteRepository } from "../../src/infrastructure/database/memory/MockQuoteRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";
import type { Role } from "../../src/shared/types";

const ME = "a1000000-0000-4000-8000-000000000001";
const FIRST = "7c000000-0000-4000-8000-000000000001";
const UNKNOWN = "7c000000-0000-4000-8000-0000000000ff";
const ALL_ROLES: Role[] = ["STUDENT", "STAFF", "TEACHER", "ADMIN", "SUPERADMIN"];
const NOT_MANAGERS: Role[] = ["STUDENT", "STAFF", "TEACHER"];

type Method = "get" | "post" | "put" | "delete";

function setup(count = 3) {
  const repo = new MockQuoteRepository(
    Array.from({ length: count }, (_, i) => ({
      id: `7c000000-0000-4000-8000-00000000000${i + 1}`,
      text: `Цитата ${i + 1}`,
      textEn: null,
      author: i === 0 ? null : `Автор ${i + 1}`,
      authorEn: null,
      createdAt: new Date(Date.UTC(2026, 0, i + 1)),
    })),
  );
  const audit = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/quotes", quoteRoutes(repo, audit));
  app.use(errorHandlerMiddleware);
  const send = async (method: Method, path: string, role: Role, body?: object) => {
    const token = signToken({ userId: ME, email: "me@primakov.school", role, permissions: [] });
    const res = await request(app)[method](`/api/quotes${path}`).set("Authorization", `Bearer ${token}`).send(body);
    await new Promise((resolve) => setImmediate(resolve)); // аудит пишется после ответа
    return res;
  };
  return { app, repo, audit, send };
}

describe("Мысль дня (BE-270)", () => {
  afterEach(() => jest.restoreAllMocks());

  it.each(ALL_ROLES)("%s получает одну цитату дня: только id, тексты и авторы", async (role) => {
    const res = await setup().send("get", "/today", role);

    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data).sort()).toEqual(["author", "authorEn", "id", "text", "textEn"]);
    expect(res.body.data.text).toMatch(/^Цитата [123]$/);
  });

  it("пустой список → data: null", async () => {
    const res = await setup(0).send("get", "/today", "STUDENT");
    expect([res.status, res.body]).toEqual([200, { status: "success", data: null }]);
  });

  it.each([["get", "/today"], ["get", ""], ["post", ""], ["put", `/${FIRST}`], ["delete", `/${FIRST}`]] as const)(
    "%s %s без токена → 401",
    async (method, path) => {
      expect((await request(setup().app)[method](`/api/quotes${path}`)).status).toBe(401);
    },
  );

  it.each(NOT_MANAGERS)("%s не видит список и не меняет его → 403", async (role) => {
    const { send, repo } = setup();
    const body = { text: "Чужая", author: "Я" };

    const statuses = [
      await send("get", "", role),
      await send("post", "", role, body),
      await send("put", `/${FIRST}`, role, body),
      await send("delete", `/${FIRST}`, role),
    ].map((res) => res.status);

    expect(statuses).toEqual([403, 403, 403, 403]);
    expect((await repo.getAll()).value.map((q) => q.text)).toEqual(["Цитата 1", "Цитата 2", "Цитата 3"]);
  });

  it.each(["ADMIN", "SUPERADMIN"] as const)("%s добавляет, правит и удаляет цитату", async (role) => {
    const { send } = setup(0);

    const created = await send("post", "", role, { text: "  Век живи — век учись. ", author: " Пословица " });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ text: "Век живи — век учись.", author: "Пословица" });

    const { id } = created.body.data;
    const updated = await send("put", `/${id}`, role, { text: "Новый текст", author: "" });
    expect([updated.status, updated.body.data]).toMatchObject([200, { id, text: "Новый текст", author: null }]);
    expect((await send("get", "", role)).body.data).toHaveLength(1);

    expect((await send("delete", `/${id}`, role)).status).toBe(200);
    expect((await send("get", "", role)).body.data).toEqual([]);
  });

  it("неизвестная цитата → 404, не UUID → 400", async () => {
    const { send } = setup();
    expect((await send("put", `/${UNKNOWN}`, "ADMIN", { text: "Т" })).status).toBe(404);
    expect((await send("delete", `/${UNKNOWN}`, "ADMIN")).status).toBe(404);
    expect((await send("put", "/1", "ADMIN", { text: "Т" })).status).toBe(400);
    expect((await send("delete", "/1", "ADMIN")).status).toBe(400);
  });

  it.each([
    ["без текста", { author: "А" }],
    ["пробелы вместо текста", { text: "   " }],
    ["текст длиннее 500", { text: "а".repeat(501) }],
    ["автор длиннее 120", { text: "Т", author: "а".repeat(121) }],
    ["лишнее поле id", { text: "Т", id: UNKNOWN }],
  ])("%s → 400", async (_name, body) => {
    const { send, repo } = setup(0);
    expect((await send("post", "", "ADMIN", body)).status).toBe(400);
    expect((await repo.getAll()).value).toEqual([]);
  });

  it("изменения попадают в аудит с id цитаты", async () => {
    const { send, audit } = setup();

    const created = await send("post", "", "ADMIN", { text: "Новая" });
    await send("put", `/${FIRST}`, "ADMIN", { text: "Правка" });
    await send("delete", `/${FIRST}`, "ADMIN");

    const logs = (await audit.getRecent()).value.map(({ action, entity, entityId }) => ({ action, entity, entityId }));
    expect(logs).toHaveLength(3);
    expect(logs).toEqual(
      expect.arrayContaining([
        { action: "CREATE_QUOTE", entity: "QUOTE", entityId: created.body.data.id },
        { action: "UPDATE_QUOTE", entity: "QUOTE", entityId: FIRST },
        { action: "DELETE_QUOTE", entity: "QUOTE", entityId: FIRST },
      ]),
    );
  });

  it("сбой хранилища → 500 без внутреннего текста", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { send, repo } = setup();
    jest.spyOn(repo, "getAll").mockResolvedValue(Result.fail("relation quotes does not exist"));

    const res = await send("get", "/today", "STUDENT");

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("relation");
  });
});
