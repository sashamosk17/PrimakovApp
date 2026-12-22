/** Обрыв соединения клиентом не прячет действие от журнала: запись с итоговым статусом, ровно одна (BE-199). */
import express, { RequestHandler, Response } from "express";
import http from "http";
import { AddressInfo } from "net";
import { createAuditMiddleware } from "../../src/presentation/middleware/auditMiddleware";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";

const USER_ID = "3f2b9c1a-8d4e-4f6a-9b2c-1a2b3c4d5e6f";

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

let server: http.Server | undefined;

afterEach(async () => {
  server?.closeAllConnections();
  await new Promise((resolve) => (server ? server.close(resolve) : resolve(undefined)));
  server = undefined;
});

/** Сервер с одним маршрутом: тест сам решает, когда обработчик (или проверка перед аудитом) продолжит работу. */
async function start(respond: (res: Response) => void, { holdBeforeAudit = false } = {}) {
  const audit = new MockAuditRepository();
  const entered = deferred<Response>();
  const closed = deferred();
  const release = deferred();
  const done = deferred();

  const guard: RequestHandler = async (_req, res, next) => {
    res.once("close", () => closed.resolve());
    if (holdBeforeAudit) {
      entered.resolve(res);
      await release.promise;
    }
    next();
  };

  const app = express();
  app.delete("/users/:id", guard, createAuditMiddleware(audit), async (_req, res) => {
    if (!holdBeforeAudit) {
      entered.resolve(res);
      await release.promise;
    }
    respond(res);
    done.resolve();
  });

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server!.once("listening", resolve));

  const client = http.request({
    host: "127.0.0.1",
    port: (server.address() as AddressInfo).port,
    method: "DELETE",
    path: `/users/${USER_ID}`,
    agent: false,
  });
  client.on("error", () => undefined);
  client.end();

  const logs = async () => {
    await flush();
    return (await audit.getRecent()).value;
  };
  return { client, logs, entered: entered.promise, closed: closed.promise, release, done: done.promise };
}

const expected = (action: string, statusCode: number) => [
  expect.objectContaining({
    action,
    entity: "USER",
    entityId: USER_ID,
    details: expect.objectContaining({ path: `/users/${USER_ID}`, statusCode }),
  }),
];

describe("Аудит при обрыве соединения (настоящий HTTP-сервер)", () => {
  it.each([
    [200, "DELETE_USER"],
    [403, "FAILED_DELETE_USER"],
    [500, "FAILED_DELETE_USER"],
  ])("обрыв до ответа: запись с итоговым статусом %i", async (status, action) => {
    const ctx = await start((res) => void res.status(status).json({ ok: status < 400 }));
    await ctx.entered;
    ctx.client.destroy();
    await ctx.closed;

    // Обработчик ещё работает: статус неизвестен, записывать рано
    expect(await ctx.logs()).toEqual([]);

    ctx.release.resolve();
    await ctx.done;

    expect(await ctx.logs()).toEqual(expected(action, status));
  });

  it("обрыв до того, как запрос дошёл до аудита: действие всё равно записано", async () => {
    const ctx = await start((res) => void res.sendStatus(204), { holdBeforeAudit: true });
    await ctx.entered;
    ctx.client.destroy();
    await ctx.closed;

    ctx.release.resolve();
    await ctx.done;

    expect(await ctx.logs()).toEqual(expected("DELETE_USER", 204));
  });

  it("обрыв во время отправки, end() после обрыва: одна запись", async () => {
    const ctx = await start((res) => void res.end("tail"));
    const res = await ctx.entered;
    ctx.client.once("response", () => ctx.client.destroy());
    res.status(200).write("head");
    await ctx.closed;

    ctx.release.resolve();
    await ctx.done;

    expect(await ctx.logs()).toEqual(expected("DELETE_USER", 200));
  });

  it("обрыв после end(), пока тело ещё передаётся: одна запись", async () => {
    const ctx = await start((res) => void res.status(200).send(Buffer.alloc(32 * 1024 * 1024)));
    ctx.client.once("response", () => ctx.client.destroy());
    await ctx.entered;
    ctx.release.resolve();
    await ctx.done;
    await ctx.closed;

    expect(await ctx.logs()).toEqual(expected("DELETE_USER", 200));
  });

  it("обычный ответ и повторный end(): одна запись", async () => {
    const ctx = await start((res) => {
      res.status(200).json({ ok: true });
      res.end();
    });
    const finished = new Promise((resolve) => ctx.client.once("response", (reply) => reply.resume().once("end", resolve)));
    await ctx.entered;
    ctx.release.resolve();
    await finished;
    await ctx.closed;

    expect(await ctx.logs()).toEqual(expected("DELETE_USER", 200));
  });
});
