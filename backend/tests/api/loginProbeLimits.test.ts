/** BE-248: потолок запросов входа на IP до разбора тела и предел проб разных email с одного адреса. */
import express from "express";
import { createServer, type Server } from "http";
import request from "supertest";
import { authRoutes } from "../../src/presentation/routes/authRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { createGeneralRateLimiter } from "../../src/presentation/middleware/generalRateLimiter";
import { jsonBodyParser } from "../../src/presentation/middleware/jsonBodyParser";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { Password } from "../../src/domain/value-objects/Password";
import { Result } from "../../src/shared/Result";

const EMAIL = "ivan.petrov@primakov.school";
const PASSWORD = "password123";
const SCHOOL_IP = "203.0.113.7";
const OTHER_IP = "198.51.100.1";
const LOGIN_IP_MAX = 3000;
const PROBE_MAX = 300;
const BATCH = 100;
const START = Date.parse("2026-03-02T09:00:00Z");

describe("Запасные пределы входа на IP (BE-248)", () => {
  const originalEnv = process.env;
  let now: number;
  let server: Server;
  let repository: MockUserRepository;

  beforeAll(() => {
    // В окружении test лимиты выключены, а вне его секрет JWT обязателен
    process.env = { ...originalEnv, NODE_ENV: "development", JWT_SECRET: "test-secret-".repeat(4) };
  });
  afterAll(() => {
    process.env = originalEnv;
  });
  beforeEach(async () => {
    now = START;
    jest.spyOn(Date, "now").mockImplementation(() => now);
    jest.spyOn(Password.prototype, "compare").mockImplementation(async (plain) => plain === PASSWORD);
    for (const level of ["log", "warn", "error"] as const) jest.spyOn(console, level).mockImplementation(() => undefined);
    repository = new MockUserRepository();
    const app = express();
    app.set("trust proxy", "loopback");
    app.use(createGeneralRateLimiter());
    app.use(jsonBodyParser());
    app.use("/api/auth", authRoutes(repository));
    app.use(errorHandlerMiddleware);
    server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await new Promise((resolve) => server.close(resolve));
  });

  const post = async (body: string | object, ip = SCHOOL_IP) =>
    request(server)
      .post("/api/auth/login")
      .set("X-Forwarded-For", ip)
      .set("Content-Type", "application/json")
      .send(body);
  const login = async (email: string, password: string, ip = SCHOOL_IP) => post({ email, password }, ip);
  /** Пробы разных email с неверным паролем; возвращает набор полученных статусов. */
  const probe = async (count: number, prefix = "probe") => {
    const statuses = new Set<number>();
    for (let sent = 0; sent < count; sent += BATCH) {
      const size = Math.min(BATCH, count - sent);
      const responses = await Promise.all(
        Array.from({ length: size }, (_, i) => login(`${prefix}${sent + i}@primakov.school`, "wrong"))
      );
      for (const { status } of responses) statuses.add(status);
    }
    return [...statuses];
  };

  it("битый JSON на вход упирается в потолок IP до разбора тела", async () => {
    let rejected = 0;
    for (let sent = 0; sent < LOGIN_IP_MAX; sent += BATCH) {
      const responses = await Promise.all(Array.from({ length: BATCH }, () => post("{")));
      rejected += responses.filter(({ status }) => status === 429).length;
    }
    expect(rejected).toBe(0);

    const blocked = await post("{");
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(blocked.headers["retry-after"]).toBeDefined();
    expect((await post("{", OTHER_IP)).status).toBe(400);
  }, 60_000);

  it("после предела проб доверенная и чужая учётки отвечают одинаково", async () => {
    expect((await login(EMAIL, PASSWORD)).status).toBe(200);
    await probe(PROBE_MAX);

    const trusted = await login(EMAIL, "wrong");
    const unknown = await login("nobody@primakov.school", "wrong");

    expect(trusted.status).toBe(429);
    expect(trusted.headers["retry-after"]).toBe("300");
    expect(unknown.status).toBe(429);
    expect(trusted.body).toEqual(unknown.body);
    // Счётчик потолка IP и время ответа меняются с каждым запросом, остальное должно совпадать
    const comparable = ({ headers }: request.Response) =>
      Object.fromEntries(Object.entries(headers).filter(([name]) => !["ratelimit-remaining", "date"].includes(name)));
    expect(comparable(trusted)).toEqual(comparable(unknown));
  }, 30_000);

  it("предел проб снимается через 5 минут и не действует на другие адреса", async () => {
    expect((await login(EMAIL, PASSWORD)).status).toBe(200);
    await probe(PROBE_MAX);
    expect((await login(EMAIL, PASSWORD, OTHER_IP)).status).toBe(200);
    expect((await login(EMAIL, PASSWORD)).status).toBe(429);

    now += 5 * 60 * 1000;

    expect((await login(EMAIL, PASSWORD)).status).toBe(200);
  }, 30_000);

  it("до предела проб доверенная учётка входит, и вход место не занимает", async () => {
    expect((await login(EMAIL, PASSWORD)).status).toBe(200);
    await probe(PROBE_MAX - 1);

    expect((await login(EMAIL, PASSWORD)).status).toBe(200);
    expect(await probe(1, "last")).toEqual([429]);
    expect((await login(EMAIL, PASSWORD)).status).toBe(429);
  }, 30_000);

  it("срабатывание предела проб пишется в лог один раз за окно, без email и IP", async () => {
    await probe(PROBE_MAX);
    await probe(3, "extra");

    const lines = jest.mocked(console.warn).mock.calls.map(String).filter((line) => line.includes("[LOGIN_PROBE_LIMIT]"));

    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toMatch(/@|probe\d|extra|203\.0\.113/);
  }, 30_000);

  it("ответы 5xx пробами не считаются", async () => {
    const outage = jest.spyOn(repository, "findByEmail").mockResolvedValue(Result.fail("db down"));
    expect(await probe(PROBE_MAX)).toEqual([500]);
    outage.mockRestore();

    expect((await login(EMAIL, PASSWORD)).status).toBe(200);
  }, 30_000);
});
