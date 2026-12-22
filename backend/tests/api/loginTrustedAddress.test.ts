/** BE-202: общий лимит неудач по email не закрывает вход с адресов, откуда в эту учётку уже входили. */
import express from "express";
import request from "supertest";
import { authRoutes } from "../../src/presentation/routes/authRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { Password } from "../../src/domain/value-objects/Password";
import { Result } from "../../src/shared/Result";

const EMAIL = "ivan.petrov@primakov.school";
const OTHER_EMAIL = "admin@primakov.school";
const PASSWORD = "password123";
const HOME_IP = "203.0.113.7";
const NEW_IP = "203.0.113.99";
const IP_FAILURES = 60;
const ACCOUNT_IP_FAILURES = 10;
const ACCOUNT_FAILURES = 50;
const DAY_MS = 24 * 60 * 60 * 1000;
const START = Date.parse("2026-03-02T09:00:00Z");
const LOG_TAG = "[LOGIN_ACCOUNT_LIMIT]";

function createApp() {
  const repository = new MockUserRepository();
  const app = express();
  app.set("trust proxy", "loopback");
  app.use(express.json());
  app.use("/api/auth", authRoutes(repository));
  app.use(errorHandlerMiddleware);

  const login = async (email: string, password: string, ip = HOME_IP) =>
    (await request(app).post("/api/auth/login").set("X-Forwarded-For", ip).send({ email, password })).status;
  /** Исчерпывает общий лимит учётки: каждая неудача с нового адреса. */
  const attack = async (failures = ACCOUNT_FAILURES) => {
    for (let i = 0; i < failures; i += 1) {
      expect(await login(EMAIL, "wrong", `198.51.100.${i}`)).toBe(401);
    }
  };
  return { repository, login, attack };
}

describe("Вход с доверенного адреса при подборе пароля (BE-202)", () => {
  const originalEnv = process.env;
  let now: number;
  let warn: jest.SpyInstance;

  beforeAll(() => {
    // В окружении test лимиты выключены, а вне его секрет JWT обязателен
    process.env = { ...originalEnv, NODE_ENV: "development", JWT_SECRET: "test-secret-".repeat(4) };
  });
  afterAll(() => {
    process.env = originalEnv;
  });
  beforeEach(() => {
    now = START;
    jest.spyOn(Date, "now").mockImplementation(() => now);
    // Сотни попыток входа: настоящий bcrypt занял бы минуту
    jest.spyOn(Password.prototype, "compare").mockImplementation(async (plain) => plain === PASSWORD);
    warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("чужие адреса исчерпали лимит: прежний адрес входит, новый получает 429", async () => {
    const { login, attack } = createApp();
    expect(await login(EMAIL.toUpperCase(), PASSWORD)).toBe(200);

    await attack();

    expect(await login(EMAIL, PASSWORD, NEW_IP)).toBe(429);
    expect(await login(EMAIL, PASSWORD)).toBe(200);
  });

  it("IPv6: доверие действует на ту же подсеть, что и лимит", async () => {
    const { login, attack } = createApp();
    expect(await login(EMAIL, PASSWORD, "2001:db8:1:1::1")).toBe(200);

    await attack();

    expect(await login(EMAIL, PASSWORD, "2001:db8:1:1::2")).toBe(200);
    expect(await login(EMAIL, PASSWORD, "2001:db8:ffff:1::1")).toBe(429);
  });

  it("неудачный вход доверия не даёт", async () => {
    const { login, attack } = createApp();
    expect(await login(EMAIL, "wrong")).toBe(401);

    await attack(ACCOUNT_FAILURES - 1);

    expect(await login(EMAIL, PASSWORD)).toBe(429);
  });

  it("сбой сервера доверия не даёт", async () => {
    const { repository, login, attack } = createApp();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const outage = jest.spyOn(repository, "findByEmail").mockResolvedValue(Result.fail("db down"));
    expect(await login(EMAIL, PASSWORD)).toBe(500);
    outage.mockRestore();

    await attack();

    expect(await login(EMAIL, PASSWORD)).toBe(429);
  });

  it("доверие к одной учётке не распространяется на другую", async () => {
    const { login, attack } = createApp();
    expect(await login(OTHER_EMAIL, PASSWORD)).toBe(200);

    await attack();

    expect(await login(EMAIL, PASSWORD)).toBe(429);
  });

  it("доверенный адрес упирается в лимит пары учётка + IP", async () => {
    const { login } = createApp();
    expect(await login(EMAIL, PASSWORD)).toBe(200);

    for (let i = 0; i < ACCOUNT_IP_FAILURES; i += 1) {
      expect(await login(EMAIL, "wrong")).toBe(401);
    }

    expect(await login(EMAIL, PASSWORD)).toBe(429);
  });

  it("доверенный адрес упирается в лимит по IP", async () => {
    const { login } = createApp();
    expect(await login(EMAIL, PASSWORD)).toBe(200);

    for (let i = 0; i < IP_FAILURES; i += 1) {
      expect(await login(`user${i}@primakov.school`, "wrong")).toBe(401);
    }

    expect(await login(EMAIL, PASSWORD)).toBe(429);
  });

  it.each([
    [29, 200],
    [31, 429],
  ])("через %i дней после входа адрес получает %i", async (days, expected) => {
    const { login, attack } = createApp();
    expect(await login(EMAIL, PASSWORD)).toBe(200);
    now += days * DAY_MS;

    await attack();

    expect(await login(EMAIL, PASSWORD)).toBe(expected);
  });

  it("срабатывание пишется в лог один раз за окно, без email и IP", async () => {
    const { login, attack } = createApp();
    await attack();
    for (let i = 0; i < 3; i += 1) {
      expect(await login(EMAIL, PASSWORD, NEW_IP)).toBe(429);
    }

    const lines = warn.mock.calls.map((call) => String(call[0])).filter((line) => line.includes(LOG_TAG));

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/account=[0-9a-f]{12}\b/);
    expect(lines[0]).not.toMatch(/ivan|petrov|@|203\.0\.113/i);
  });
});
