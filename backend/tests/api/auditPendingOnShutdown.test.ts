/** BE-226: остановка сервера дожидается записей аудита, в том числе после обрыва соединения клиентом. */
import express from "express";
import http from "http";
import { AddressInfo } from "net";
import request from "supertest";
import {
  countPendingAudits,
  createAuditMiddleware,
  trackPendingMutations,
  waitForPendingAudits,
} from "../../src/presentation/middleware/auditMiddleware";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { Result } from "../../src/shared/Result";

const PATH = "/users/3f2b9c1a-8d4e-4f6a-9b2c-1a2b3c4d5e6f";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

async function isDrained(waiting: Promise<void>): Promise<boolean> {
  let drained = false;
  void waiting.then(() => (drained = true));
  await flush();
  return drained;
}

describe("waitForPendingAudits (BE-226)", () => {
  it("без запросов завершается сразу; GET не учитывается", async () => {
    const app = express();
    app.get(PATH, createAuditMiddleware(new MockAuditRepository()), (_req, res) => {
      res.json({ pending: countPendingAudits() });
    });

    expect((await request(app).get(PATH)).body).toEqual({ pending: 0 });
    await waitForPendingAudits();
  });

  it("ответ уже ушёл, запись ещё идёт: ждёт её окончания", async () => {
    const audit = new MockAuditRepository();
    const writing = deferred();
    const record = audit.record.bind(audit);
    jest.spyOn(audit, "record").mockImplementation(async (entry) => {
      await writing.promise;
      return record(entry);
    });
    const app = express();
    app.delete("/users/:id", createAuditMiddleware(audit), (_req, res) => void res.sendStatus(204));

    await request(app).delete(PATH).expect(204);
    const waiting = waitForPendingAudits();
    expect(await isDrained(waiting)).toBe(false);

    writing.resolve();
    await waiting;

    expect((await audit.getRecent()).value).toHaveLength(1);
    expect(countPendingAudits()).toBe(0);
  });

  it.each([
    ["ошибку", () => Promise.resolve(Result.fail<never>("audit down"))],
    ["исключение", () => Promise.reject(new Error("audit down"))],
  ])("журнал вернул %s: ожидание не зависает", async (_name, failure) => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const audit = new MockAuditRepository();
    jest.spyOn(audit, "record").mockImplementation(failure);
    const app = express();
    app.delete("/users/:id", createAuditMiddleware(audit), (_req, res) => void res.sendStatus(204));

    await request(app).delete(PATH).expect(204);
    await waitForPendingAudits();

    expect(countPendingAudits()).toBe(0);
    errorSpy.mockRestore();
  });

  it.each([
    ["аудит в middleware", createAuditMiddleware, 1],
    ["аудит пишет сам обработчик (заявки, выезды)", () => trackPendingMutations, 0],
  ])("клиент оборвал соединение, обработчик ещё работает: ожидается, %s", async (_name, middleware, records) => {
    const audit = new MockAuditRepository();
    const entered = deferred();
    const release = deferred();
    const app = express();
    app.delete("/users/:id", middleware(audit), async (_req, res) => {
      entered.resolve();
      await release.promise;
      res.sendStatus(204);
    });
    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    const client = http.request({ host: "127.0.0.1", port, method: "DELETE", path: PATH, agent: false });
    client.on("error", () => undefined);
    client.end();
    await entered.promise;

    client.destroy();
    await new Promise((resolve) => server.close(resolve));
    const waiting = waitForPendingAudits();
    expect(await isDrained(waiting)).toBe(false);

    release.resolve();
    await waiting;

    expect((await audit.getRecent()).value).toHaveLength(records);
    expect(countPendingAudits()).toBe(0);
  });
});
