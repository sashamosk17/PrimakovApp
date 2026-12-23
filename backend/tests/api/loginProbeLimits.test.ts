/** BE-248: потолок запросов входа на IP до разбора тела и предел проб доверенных учёток с одного адреса. */
import express from "express";
import { createServer, type Server } from "http";
import request from "supertest";
import { authRoutes } from "../../src/presentation/routes/authRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { createGeneralRateLimiter } from "../../src/presentation/middleware/generalRateLimiter";
import { jsonBodyParser } from "../../src/presentation/middleware/jsonBodyParser";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Result } from "../../src/shared/Result";

const PASSWORD = "password123";
const SCHOOL_IP = "203.0.113.7";
const OTHER_IP = "198.51.100.1";
const LOGIN_IP_MAX = 3000;
const PROBE_MAX = 100;
const IP_FAILURES = 60;
const BATCH = 100;
const pupilEmail = (i: number) => `pupil${i}@primakov.school`;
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
    const password = await Password.create(PASSWORD);
    const pupil = (i: number) =>
      new User(`pupil-${i}`, Email.create(pupilEmail(i)).value, password, "Имя", "Фамилия", "STUDENT", new Date(START));
    repository = new MockUserRepository(Array.from({ length: PROBE_MAX + 2 }, (_, i) => pupil(i)));
    const app = express();
    app.set("trust proxy", "loopback");
    app.use(createGeneralRateLimiter());
    app.use(jsonBodyParser());
    app.use("/api/auth", authRoutes(repository, repository.sessions));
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
  /** Входы по списку email, пачками; возвращает набор полученных статусов. */
  const loginAll = async (emails: string[], password: string) => {
    const statuses = new Set<number>();
    for (let sent = 0; sent < emails.length; sent += IP_FAILURES / 2) {
      const batch = emails.slice(sent, sent + IP_FAILURES / 2);
      for (const { status } of await Promise.all(batch.map((email) => login(email, password)))) statuses.add(status);
    }
    return [...statuses];
  };
  const pupils = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => pupilEmail(from + i));
  const unknown = (count: number) => Array.from({ length: count }, (_, i) => `nobody${i}@primakov.school`);
  /** Все ученики уже входили с адреса школы, а лимит неудач по IP исчерпан соседом. */
  const trustAllAndExhaustIp = async () => {
    expect(await loginAll(pupils(0, PROBE_MAX + 2), PASSWORD)).toEqual([200]);
    expect(await loginAll(unknown(IP_FAILURES), "wrong")).toEqual([401]);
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

  it("выдуманные email не закрывают вход доверенным учёткам", async () => {
    await trustAllAndExhaustIp();

    expect(await loginAll(unknown(4 * PROBE_MAX), "wrong")).toEqual([429]);

    expect((await login(pupilEmail(0), PASSWORD)).status).toBe(200);
  }, 30_000);

  it("после предела проб доверенная и чужая учётки отвечают одинаково", async () => {
    await trustAllAndExhaustIp();
    expect(await loginAll(pupils(0, PROBE_MAX), "wrong")).toEqual([401]);

    const trusted = await login(pupilEmail(PROBE_MAX), "wrong");
    const stranger = await login("stranger@primakov.school", "wrong");

    expect(trusted.status).toBe(429);
    expect(stranger.status).toBe(429);
    expect(trusted.body).toEqual(stranger.body);
    // Счётчик потолка IP и время ответа меняются с каждым запросом, остальное должно совпадать
    const comparable = ({ headers }: request.Response) =>
      Object.fromEntries(Object.entries(headers).filter(([name]) => !["ratelimit-remaining", "date"].includes(name)));
    expect(comparable(trusted)).toEqual(comparable(stranger));
  }, 30_000);

  it("ответ 401 не выдаёт доверие заголовками лимитов", async () => {
    expect((await login(pupilEmail(0), PASSWORD)).status).toBe(200);

    for (const email of [pupilEmail(0), pupilEmail(1), "stranger@primakov.school"]) {
      const response = await login(email, "wrong");
      expect(response.status).toBe(401);
      expect(Object.keys(response.headers).filter((name) => name.startsWith("ratelimit"))).toEqual([]);
    }
  });

  it("сверх предела вход открыт, пока сосед не исчерпал лимит неудач по IP", async () => {
    expect(await loginAll(pupils(0, PROBE_MAX + 2), PASSWORD)).toEqual([200]);
    expect(await loginAll(pupils(0, PROBE_MAX), "wrong")).toEqual([401]);

    expect((await login(pupilEmail(PROBE_MAX), PASSWORD)).status).toBe(200);
  }, 30_000);

  it("предел снимается через 5 минут и не действует на другие адреса", async () => {
    await trustAllAndExhaustIp();
    await loginAll(pupils(0, PROBE_MAX), "wrong");
    expect((await login(pupilEmail(PROBE_MAX), PASSWORD, OTHER_IP)).status).toBe(200);
    expect((await login(pupilEmail(PROBE_MAX), PASSWORD)).status).toBe(429);

    now += 5 * 60 * 1000;

    expect((await login(pupilEmail(PROBE_MAX), PASSWORD)).status).toBe(200);
  }, 30_000);

  it("успешные входы и ответы 5xx пробами не считаются", async () => {
    await trustAllAndExhaustIp();
    expect(await loginAll(pupils(0, PROBE_MAX), PASSWORD)).toEqual([200]);
    const outage = jest.spyOn(repository, "findByEmail").mockResolvedValue(Result.fail("db down"));
    expect(await loginAll(pupils(0, PROBE_MAX), "wrong")).toEqual([500]);
    outage.mockRestore();

    expect((await login(pupilEmail(PROBE_MAX), PASSWORD)).status).toBe(200);
  }, 30_000);

  it("срабатывание пишется в лог один раз за окно, без email и IP", async () => {
    await trustAllAndExhaustIp();
    await loginAll(pupils(0, PROBE_MAX + 2), "wrong");

    const lines = jest.mocked(console.warn).mock.calls.map(String).filter((line) => line.includes("[LOGIN_PROBE_LIMIT]"));

    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toMatch(/@|pupil|203\.0\.113/);
  }, 30_000);
});
