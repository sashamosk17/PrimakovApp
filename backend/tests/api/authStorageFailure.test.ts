/** BE-201: сбой хранилища при входе — 500 без текста, а не 401, и не расходует лимиты попыток. */
import express from "express";
import request from "supertest";
import { authRoutes } from "../../src/presentation/routes/authRoutes";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";

const EMAIL = "ivan.petrov@primakov.school";
const PASSWORD = "password123";
const DB_ERROR = "connect ECONNREFUSED 10.0.0.5:5432";
/** Больше любого порога входа: по IP (60), по учётке (50) и по паре учётка+IP (10). */
const OUTAGE_ATTEMPTS = 65;
const ACCOUNT_IP_FAILURES = 10;
const PASSWORD_FAILURES = 10;
const INTERNAL_ERROR_BODY = { status: "error", error: { code: "INTERNAL_ERROR", message: "Internal server error" } };

function createApp() {
  const repository = new MockUserRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes(repository, repository.sessions));
  app.use("/api/users", userRoutes(repository, { sessionRepository: repository.sessions }));
  app.use(errorHandlerMiddleware);

  const login = async (password = PASSWORD, email = EMAIL) =>
    request(app).post("/api/auth/login").send({ email, password });
  const changePassword = async (currentPassword: string) =>
    request(app)
      .put("/api/users/me/password")
      .set("Authorization", `Bearer ${signToken({ userId: "user-1", email: EMAIL, role: "STUDENT", permissions: [] })}`)
      .send({ currentPassword, newPassword: "NewStrongPass1" });
  return { repository, login, changePassword };
}

/** Последовательно выполняет запрос `count` раз и возвращает статусы. */
async function repeat(count: number, send: () => Promise<request.Response>): Promise<number[]> {
  const statuses: number[] = [];
  for (let i = 0; i < count; i += 1) {
    statuses.push((await send()).status);
  }
  return statuses;
}

const all = (count: number, status: number) => Array(count).fill(status);

describe("Сбой хранилища при входе (BE-201)", () => {
  const originalEnv = process.env;

  beforeAll(() => {
    // В окружении test лимиты выключены, а вне его секрет JWT обязателен
    process.env = { ...originalEnv, NODE_ENV: "development", JWT_SECRET: "test-secret-".repeat(4) };
  });
  afterAll(() => {
    process.env = originalEnv;
  });
  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ["репозиторий вернул ошибку", async () => Result.fail<null>(DB_ERROR)],
    ["репозиторий бросил исключение", async () => Promise.reject(new Error(DB_ERROR))],
  ])("%s: 500 без текста внутренней ошибки", async (_name, failure) => {
    const { repository, login } = createApp();
    jest.spyOn(repository, "findByEmail").mockImplementation(failure);

    const response = await login();

    expect(response.status).toBe(500);
    expect(response.body).toEqual(INTERNAL_ERROR_BODY);
    expect(console.error).toHaveBeenCalled();
  });

  it("сбои не считаются неудачными попытками: после восстановления верный пароль даёт 200", async () => {
    const { repository, login } = createApp();
    const outage = jest.spyOn(repository, "findByEmail").mockResolvedValue(Result.fail(DB_ERROR));

    const failed = await repeat(OUTAGE_ATTEMPTS, () => login());
    outage.mockRestore();
    const recovered = await login();

    expect(failed).toEqual(all(OUTAGE_ATTEMPTS, 500));
    expect(recovered.status).toBe(200);
  });

  it("сбой не сбрасывает и не добавляет неудачи: лимит срабатывает ровно после десяти неверных паролей", async () => {
    const { repository, login } = createApp();

    const before = await repeat(ACCOUNT_IP_FAILURES - 1, () => login("wrong"));
    const outage = jest.spyOn(repository, "findByEmail").mockResolvedValue(Result.fail(DB_ERROR));
    const during = await repeat(3, () => login("wrong"));
    outage.mockRestore();
    const last = await login("wrong");
    const blocked = await login();

    expect(before).toEqual(all(ACCOUNT_IP_FAILURES - 1, 401));
    expect(during).toEqual(all(3, 500));
    expect(last.status).toBe(401);
    expect(blocked.status).toBe(429);
  });

  it("неизвестный email и неверный пароль дают одинаковый 401", async () => {
    const { login } = createApp();

    const unknown = await login("wrong", "nobody@primakov.school");
    const wrong = await login("wrong");

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
    expect(wrong.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("сбой при смене пароля не расходует лимит подбора текущего пароля", async () => {
    const { repository, changePassword } = createApp();
    const outage = jest.spyOn(repository, "findById").mockResolvedValue(Result.fail(DB_ERROR));

    const failed = await repeat(PASSWORD_FAILURES + 1, () => changePassword(PASSWORD));
    outage.mockRestore();

    expect(failed).toEqual(all(PASSWORD_FAILURES + 1, 500));
    expect((await changePassword(PASSWORD)).status).toBe(200);
  });
});
