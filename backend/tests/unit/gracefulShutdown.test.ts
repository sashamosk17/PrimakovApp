/** BE-226: пул закрывается только после идущих тиков воркеров, HTTP-запросов и записей аудита. */
import http from "http";
import { AddressInfo } from "net";
import { createGracefulShutdown, GracefulShutdownDeps } from "../../src/infrastructure/config/gracefulShutdown";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe("createGracefulShutdown (BE-226)", () => {
  const log = jest.fn();
  let events: string[];

  const build = (overrides: Partial<GracefulShutdownDeps> = {}) =>
    createGracefulShutdown({
      workers: [{ stop: () => void events.push("worker") }],
      server: {
        close: (done) => {
          events.push("server");
          done();
        },
        closeIdleConnections: () => undefined, closeAllConnections: () => undefined,
      },
      waitForPendingAudits: () => {
        events.push("audits");
        return Promise.resolve();
      },
      countPendingAudits: () => 0,
      closePool: () => {
        events.push("pool");
        return Promise.resolve();
      },
      exit: (code) => void events.push(`exit ${code}`),
      log,
      ...overrides,
    });

  beforeEach(() => {
    events = [];
    log.mockReset();
  });

  it("останавливает воркеры и сервер, ждёт аудит, затем закрывает пул и выходит", async () => {
    await build()(0);

    expect(events).toEqual(["worker", "server", "audits", "pool", "exit 0"]);
  });

  it.each(["worker", "server", "audits"])("не закрывает пул, пока не завершено: %s", async (pending) => {
    const gate = deferred();
    const overrides: Record<string, Partial<GracefulShutdownDeps>> = {
      worker: { workers: [{ stop: () => gate.promise }] },
      server: { server: { close: (done) => void gate.promise.then(() => done()), closeIdleConnections: () => undefined, closeAllConnections: () => undefined } },
      audits: { waitForPendingAudits: () => gate.promise },
    };
    const finished = build(overrides[pending])(0);
    await flush();
    expect(events).not.toContain("pool");

    gate.resolve();
    await finished;

    expect(events.slice(-2)).toEqual(["pool", "exit 0"]);
  });

  it("повторный сигнал не запускает остановку второй раз, но сохраняет код фатальной ошибки", async () => {
    const gate = deferred();
    const shutdown = build({ waitForPendingAudits: () => gate.promise });

    const first = shutdown(0);
    const second = shutdown(1);
    gate.resolve();
    await Promise.all([first, second]);

    expect(events).toEqual(["worker", "server", "pool", "exit 1"]);
  });

  it("сбой воркера, сервера и пула не прерывает остановку и виден в логе", async () => {
    await build({
      workers: [
        {
          stop: () => {
            throw new Error("worker broken");
          },
        },
        { stop: () => Promise.reject(new Error("tick broken")) },
        { stop: () => void events.push("last worker") },
      ],
      server: { close: (done) => done(new Error("not running")), closeIdleConnections: () => undefined, closeAllConnections: () => undefined },
      closePool: () => Promise.reject(new Error("pool broken")),
    })(0);

    expect(events).toEqual(["last worker", "audits", "exit 0"]);
    const logged = log.mock.calls.flat().map(String).join("\n");
    for (const text of ["worker broken", "tick broken", "not running", "pool broken"]) expect(logged).toContain(text);
  });

  it("keep-alive соединение, занятое в момент остановки, закрывается сразу после ответа", async () => {
    const entered = deferred();
    const release = deferred();
    const server = http.createServer((_req, res) => {
      entered.resolve();
      void release.promise.then(() => res.end("ok"));
    });
    server.keepAliveTimeout = 60_000;
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const agent = new http.Agent({ keepAlive: true });
    const { port } = server.address() as AddressInfo;
    const replied = new Promise((resolve, reject) => {
      http
        .get({ host: "127.0.0.1", port, agent }, (res) => res.resume().once("end", () => resolve(res.statusCode)))
        .once("error", reject);
    });
    await entered.promise;

    const finished = build({ server, timeoutMs: 3000 })(0);
    release.resolve();

    expect(await replied).toBe(200);
    await finished;
    agent.destroy();
    expect(events.slice(-2)).toEqual(["pool", "exit 0"]);
  });

  it("недосланный запрос не держит остановку: соединение обрывается, пул закрывается", async () => {
    const server = http.createServer((req, res) => void req.resume().once("end", () => res.end()));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const client = http.request({ host: "127.0.0.1", port, method: "POST", headers: { "Content-Length": 10 } });
    client.on("error", () => undefined);
    const received = new Promise((resolve) => server.once("request", resolve));
    client.write("half");
    await received;

    await build({ server, timeoutMs: 1000 })(0);

    expect(events.slice(-2)).toEqual(["pool", "exit 0"]);
  });

  it("зависшая работа: выход с кодом 1 по истечении срока, в логе число записей аудита", async () => {
    jest.useFakeTimers();
    try {
      const finished = build({
        waitForPendingAudits: () => new Promise(() => undefined),
        countPendingAudits: () => 2,
        timeoutMs: 8000,
      })(0);

      await jest.advanceTimersByTimeAsync(7999);
      expect(events).not.toContain("exit 1");
      await jest.advanceTimersByTimeAsync(1);
      await finished;

      expect(events).toEqual(["worker", "server", "exit 1"]);
      expect(log).toHaveBeenCalledWith(expect.stringMatching(/8000 ms.*: 2/));
    } finally {
      jest.useRealTimers();
    }
  });
});
