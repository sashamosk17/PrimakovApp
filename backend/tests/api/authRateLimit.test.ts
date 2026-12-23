/** BE-138: раздельные лимиты входа и смены пароля, успешные запросы не считаются, неудачи считаются и по учётке. */
import express from "express";
import request from "supertest";
import { authRoutes } from "../../src/presentation/routes/authRoutes";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { signToken } from "../../src/shared/utils/jwt";

const EMAIL = "ivan.petrov@primakov.school";
const OTHER_EMAIL = "admin@primakov.school";
const PASSWORD = "password123";
const SCHOOL_IP = "203.0.113.7";
const IP_FAILURES = 60;
const ACCOUNT_IP_FAILURES = 10;
const ACCOUNT_FAILURES = 50;
const PASSWORD_FAILURES = 10;
const NEW_PASSWORD = "NewStrongPass1";

const tokenOf = (userId: string) =>
  signToken({ userId, email: `${userId}@primakov.school`, role: "STUDENT", permissions: [] });

function createApp(repository = new MockUserRepository()) {
  const app = express();
  app.set("trust proxy", "loopback");
  app.use(express.json());
  app.use("/api/auth", authRoutes(repository, repository.sessions));
  app.use("/api/users", userRoutes(repository, { sessionRepository: repository.sessions }));
  app.use(errorHandlerMiddleware);

  const login = async (email: string, password: string, ip = SCHOOL_IP) =>
    request(app).post("/api/auth/login").set("X-Forwarded-For", ip).send({ email, password });
  const changePassword = async (userId: string, currentPassword: string, newPassword = NEW_PASSWORD) =>
    request(app)
      .put("/api/users/me/password")
      .set("X-Forwarded-For", SCHOOL_IP)
      .set("Authorization", `Bearer ${tokenOf(userId)}`)
      .send({ currentPassword, newPassword });
  return { app, login, changePassword };
}

/**
 * Запоминает настоящий результат bcrypt для пары «хеш + пароль»: одно сравнение идёт ~55 мс,
 * а под нагрузкой полного прогона десятки одинаковых подряд приближали тест к таймауту (BE-242).
 */
function cacheBcryptResults(): jest.SpyInstance {
  const realCompare = Password.prototype.compare;
  const results = new Map<string, Promise<boolean>>();
  return jest.spyOn(Password.prototype, "compare").mockImplementation(function (this: Password, plainText) {
    const key = `${this.hash} ${plainText}`;
    const result = results.get(key) ?? realCompare.call(this, plainText);
    results.set(key, result);
    return result;
  });
}

/**
 * Последовательно выполняет запрос `count` раз и возвращает статусы. Bcrypt кешируется только здесь:
 * параллельным тестам нужна настоящая длительность сравнения, иначе гонка не воспроизводится.
 */
async function repeat(count: number, send: (i: number) => Promise<request.Response>): Promise<number[]> {
  const bcryptCache = cacheBcryptResults();
  try {
    const statuses: number[] = [];
    for (let i = 0; i < count; i += 1) {
      statuses.push((await send(i)).status);
    }
    return statuses;
  } finally {
    bcryptCache.mockRestore();
  }
}

const all = (count: number, status: number) => Array(count).fill(status);

describe("Лимиты входа и смены пароля (BE-138)", () => {
  const originalEnv = process.env;

  beforeAll(() => {
    // В окружении test лимиты выключены, а вне его секрет JWT обязателен
    process.env = { ...originalEnv, NODE_ENV: "development", JWT_SECRET: "test-secret-".repeat(4) };
  });
  afterAll(() => {
    process.env = originalEnv;
  });

  it("класс из 40 учеников одновременно входит с одного IP", async () => {
    const password = await Password.create(PASSWORD);
    const pupils = Array.from(
      { length: 40 },
      (_, i) =>
        new User(`pupil-${i}`, Email.create(`pupil${i}@primakov.school`).value, password, "Имя", "Фамилия", "STUDENT", new Date("2026-01-01"))
    );
    const { login } = createApp(new MockUserRepository(pupils));

    const responses = await Promise.all(pupils.map((pupil) => login(pupil.email.value, PASSWORD)));

    expect(responses.map((r) => r.status)).toEqual(all(40, 200));
  });

  it("неудачи с одного IP не закрывают владельцу вход с другого IP", async () => {
    const { login } = createApp();

    await repeat(ACCOUNT_IP_FAILURES * 2, () => login(EMAIL, "wrong", "198.51.100.1"));

    expect((await login(EMAIL, PASSWORD, "198.51.100.1")).status).toBe(429);
    expect((await login(OTHER_EMAIL, PASSWORD, "198.51.100.1")).status).toBe(200);
    expect((await login(EMAIL, PASSWORD)).status).toBe(200);
  });

  it("успешные входы с одного IP не исчерпывают лимит", async () => {
    const { login } = createApp();

    const statuses = await repeat(IP_FAILURES + 5, () => login(EMAIL, PASSWORD));

    expect(statuses).toEqual(all(IP_FAILURES + 5, 200));
  });

  it("неудачи с одного IP по разным учёткам: 429 после лимита, другой IP входит", async () => {
    const { login } = createApp();

    const failed = await repeat(IP_FAILURES, (i) => login(`user${i}@primakov.school`, "wrong"));
    const blocked = await login(EMAIL, PASSWORD);

    expect(failed).toEqual(all(IP_FAILURES, 401));
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect((await login(EMAIL, PASSWORD, "203.0.113.8")).status).toBe(200);
  });

  it("подбор одной учётки с разных IP и в разном регистре: 429 даже с верным паролем, другие учётки входят", async () => {
    const { login } = createApp();

    const failed = await repeat(ACCOUNT_FAILURES, (i) =>
      login(i % 2 ? EMAIL.toUpperCase() : EMAIL, "wrong", `198.51.100.${i}`)
    );
    const blocked = await login(EMAIL, PASSWORD, "198.51.100.200");

    expect(failed).toEqual(all(ACCOUNT_FAILURES, 401));
    expect(blocked.status).toBe(429);
    expect(blocked.headers["retry-after"]).toBeDefined();
    expect((await login(OTHER_EMAIL, PASSWORD, "198.51.100.200")).status).toBe(200);
  });

  it("несуществующая учётка блокируется так же: 429 не выдаёт, есть ли она", async () => {
    const { login } = createApp();
    const attack = async (email: string) => {
      await repeat(ACCOUNT_FAILURES, (i) => login(email, "wrong", `198.51.100.${i}`));
      return login(email, "wrong", "198.51.100.200");
    };

    const existing = await attack(EMAIL);
    const missing = await attack("nobody@primakov.school");

    expect(missing.status).toBe(429);
    expect(missing.body).toEqual(existing.body);
  });

  it("параллельный подбор не обходит лимит учётки", async () => {
    const { login } = createApp();

    const responses = await Promise.all(
      Array.from({ length: ACCOUNT_FAILURES + 5 }, (_, i) => login(EMAIL, "wrong", `198.51.100.${i}`))
    );

    expect(responses.filter((r) => r.status === 401)).toHaveLength(ACCOUNT_FAILURES);
    expect(responses.filter((r) => r.status === 429)).toHaveLength(5);
  });

  it("/register и смена пароля не тратят лимит входа, и наоборот", async () => {
    const { app, login, changePassword } = createApp();

    const registered = await repeat(IP_FAILURES + 1, async () =>
      request(app).post("/api/auth/register").set("X-Forwarded-For", SCHOOL_IP).send({})
    );
    await repeat(PASSWORD_FAILURES + 1, () => changePassword("user-2", "wrong"));
    expect(registered).toEqual(all(IP_FAILURES + 1, 403));
    expect((await login(EMAIL, PASSWORD)).status).toBe(200);

    await repeat(IP_FAILURES + 1, (i) => login(`user${i}@primakov.school`, "wrong"));
    expect((await changePassword("user-1", PASSWORD)).status).toBe(200);
  });

  it("подбор текущего пароля: 429 по пользователю, сосед по IP меняет пароль", async () => {
    const { changePassword } = createApp();

    const failed = await repeat(PASSWORD_FAILURES, () => changePassword("user-1", "wrong"));
    const blocked = await changePassword("user-1", PASSWORD);

    expect(failed).toEqual(all(PASSWORD_FAILURES, 400));
    expect(blocked.status).toBe(429);
    expect((await changePassword("user-2", PASSWORD)).status).toBe(200);
  });

  it("новый пароль не по политике не считается попыткой подбора", async () => {
    const { changePassword } = createApp();

    const rejected = await repeat(PASSWORD_FAILURES + 1, () => changePassword("user-1", PASSWORD, "short"));

    expect(rejected).toEqual(all(PASSWORD_FAILURES + 1, 400));
    expect((await changePassword("user-1", PASSWORD)).status).toBe(200);
  });
});
