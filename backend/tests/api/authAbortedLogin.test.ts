/** BE-229: обрыв соединения до ответа не отменяет неудачную попытку входа — лимиты BE-138 не обойти. */
import express from "express";
import http from "http";
import { AddressInfo } from "net";
import { authRoutes } from "../../src/presentation/routes/authRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { MockSessionRepository } from "../../src/infrastructure/database/memory/MockSessionRepository";

const EMAIL = "ivan.petrov@primakov.school";
const PASSWORD = "password123";
const ACCOUNT_IP_FAILURES = 10;
const IP_FAILURES = 60;
/** 60 проверок bcrypt подряд: при параллельном прогоне 5 секунд Jest мало. */
const IP_TEST_TIMEOUT_MS = 30_000;

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

/** Точки одного запроса: сервер начал искать учётку, сокет закрыт, обработчик ответил. */
function createCheckpoints() {
  return { entered: deferred(), closed: deferred(), answered: deferred<number>() };
}

let server: http.Server | undefined;
let current: ReturnType<typeof createCheckpoints> | undefined;

/** Пока клиент должен оборвать соединение, поиск учётки ждёт закрытия сокета. */
class HeldUserRepository extends MockUserRepository {
  async findByEmail(email: string) {
    const held = current;
    held?.entered.resolve();
    await held?.closed.promise;
    return super.findByEmail(email);
  }
}

async function start() {
  const app = express();
  app.use((_req, res, next) => {
    const held = current;
    res.once("close", () => held?.closed.resolve());
    const end = res.end.bind(res) as (...args: unknown[]) => typeof res;
    res.end = ((...args: unknown[]) => {
      const result = end(...args);
      held?.answered.resolve(res.statusCode);
      return result;
    }) as typeof res.end;
    next();
  });
  app.use(express.json());
  app.use("/api/auth", authRoutes(new HeldUserRepository(), new MockSessionRepository()));
  app.use(errorHandlerMiddleware);

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server!.once("listening", resolve));
}

function send(email: string, password: string) {
  const client = http.request({
    host: "127.0.0.1",
    port: (server!.address() as AddressInfo).port,
    method: "POST",
    path: "/api/auth/login",
    headers: { "Content-Type": "application/json" },
    agent: false,
  });
  client.end(JSON.stringify({ email, password }));
  return client;
}

const login = (email: string, password: string) =>
  new Promise<number | undefined>((resolve, reject) => {
    send(email, password)
      .on("error", reject)
      .on("response", (res) => res.resume().once("end", () => resolve(res.statusCode)));
  });

/** Рвёт сокет, пока сервер ищет учётку; возвращает статус, который обработчик выставил уже после обрыва. */
async function abortedLogin(email: string, password: string): Promise<number> {
  const held = (current = createCheckpoints());
  const client = send(email, password).on("error", () => undefined);
  await held.entered.promise;
  client.destroy();
  const status = await held.answered.promise;
  current = undefined;
  // Вернуть попытку лимитер мог бы только по событиям ответа — даём им сработать
  await new Promise((resolve) => setImmediate(resolve));
  return status;
}

async function abortMany(count: number, emailOf: (i: number) => string) {
  const statuses: number[] = [];
  for (let i = 0; i < count; i += 1) {
    statuses.push(await abortedLogin(emailOf(i), "wrong"));
  }
  return statuses;
}

const all = (count: number, status: number) => Array(count).fill(status);

describe("Обрыв соединения при входе (настоящий HTTP-сервер, BE-229)", () => {
  const originalEnv = process.env;

  beforeAll(() => {
    // В окружении test лимиты выключены, а вне его секрет JWT обязателен
    process.env = { ...originalEnv, NODE_ENV: "development", JWT_SECRET: "test-secret-".repeat(4) };
  });
  afterAll(() => {
    process.env = originalEnv;
  });
  beforeEach(start);
  afterEach(async () => {
    current = undefined;
    server?.closeAllConnections();
    await new Promise((resolve) => (server ? server.close(resolve) : resolve(undefined)));
    server = undefined;
  });

  it("оборванные неудачи исчерпывают лимит учётки: верный пароль получает 429", async () => {
    const statuses = await abortMany(ACCOUNT_IP_FAILURES, () => EMAIL);

    expect(statuses).toEqual(all(ACCOUNT_IP_FAILURES, 401));
    expect(await login(EMAIL, PASSWORD)).toBe(429);
  });

  it("каждый обрыв — ровно одна попытка: на одну меньше лимита вход ещё открыт", async () => {
    await abortMany(ACCOUNT_IP_FAILURES - 1, () => EMAIL);

    expect(await login(EMAIL, PASSWORD)).toBe(200);
  });

  it("оборванные неудачи по разным учёткам исчерпывают лимит IP", async () => {
    const statuses = await abortMany(IP_FAILURES, (i) => `user${i}@primakov.school`);

    expect(statuses).toEqual(all(IP_FAILURES, 401));
    expect(await login(EMAIL, PASSWORD)).toBe(429);
  }, IP_TEST_TIMEOUT_MS);
});
