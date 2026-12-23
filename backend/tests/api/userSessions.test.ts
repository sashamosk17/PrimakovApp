/** BE-164: сессия создаётся при входе, её id — в `jti` токена; отзыв и завершение сессии закрывают токен сразу. */
import { randomUUID } from "crypto";
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { adminRoutes } from "../../src/presentation/routes/adminRoutes";
import { authRoutes } from "../../src/presentation/routes/authRoutes";
import { userRoutes } from "../../src/presentation/routes/userRoutes";
import { sessionGuard } from "../../src/presentation/middleware/sessionGuardMiddleware";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockRatingRepository } from "../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";
import { UserSession } from "../../src/domain/entities/UserSession";
import { SESSION_ACCOUNT_CHANGED } from "../../src/domain/repositories/ISessionRepository";
import { Password } from "../../src/domain/value-objects/Password";
import { Result } from "../../src/shared/Result";
import { AuthPayload } from "../../src/shared/types";
import { signToken, verifyToken } from "../../src/shared/utils/jwt";
import { USER_1, USER_2, withUuidIds } from "../helpers/uuidIds";

const PASSWORD = "password123";
const NEW_PASSWORD = "Novyi-parol-2026";
const IVAN = "ivan.petrov@primakov.school";
const MARIA = "maria.sokolova@primakov.school";
const ADMIN = "admin@primakov.school";
const NOW = new Date("2026-12-22T09:00:00.000Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const REVOKED = { status: "error", error: { code: "SESSION_REVOKED", message: "Session is no longer valid" } };

function createContext() {
  const users = withUuidIds(new MockUserRepository(), "users");
  const { sessions } = users;
  const app = express();
  app.use(express.json());
  app.use("/api", sessionGuard(users, sessions));
  app.use("/api/auth", authRoutes(users, sessions));
  app.use("/api/users", userRoutes(users, { sessionRepository: sessions }));
  app.use("/api/admin", adminRoutes({
    userRepository: users,
    requestRepository: new MockRequestRepository(),
    ratingRepository: new MockRatingRepository(),
  }));
  app.use(errorHandlerMiddleware);

  const postLogin = async (email = IVAN, password = PASSWORD, userAgent = CHROME) =>
    request(app).post("/api/auth/login").set("User-Agent", userAgent).send({ email, password });
  const login = async (email = IVAN, password = PASSWORD): Promise<string> => {
    const res = await postLogin(email, password);
    expect(res.status).toBe(200);
    return res.body.data.token;
  };
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const me = async (token: string) => request(app).get("/api/users/me").set(as(token));
  const list = async (token: string) => request(app).get("/api/users/me/sessions").set(as(token));
  const revoke = async (token: string, id: string) => request(app).delete(`/api/users/me/sessions/${id}`).set(as(token));
  return { app, users, sessions, postLogin, login, as, me, list, revoke };
}

const idOf = (token: string): string => verifyToken(token).jti!;
const payload = (extra: Partial<AuthPayload> = {}): AuthPayload =>
  ({ userId: USER_1, email: IVAN, role: "STUDENT", permissions: [], pv: 0, ...extra });

describe("Сессии пользователя (BE-164)", () => {
  beforeEach(() => {
    // Часы фиксированы, таймеры настоящие — иначе не работает HTTP
    jest.useFakeTimers({ now: NOW, doNotFake: ["setTimeout", "setInterval", "setImmediate", "clearTimeout", "clearInterval", "clearImmediate", "nextTick", "queueMicrotask", "performance", "hrtime"] });
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe("вход", () => {
    it("создаёт сессию на 7 дней, её id — в jti токена", async () => {
      const { login, sessions } = createContext();

      const token = await login();

      const decoded = jwt.decode(token) as AuthPayload & { exp: number };
      expect(decoded).toMatchObject({ userId: USER_1, email: IVAN, role: "STUDENT" });
      expect(decoded.exp - decoded.iat!).toBe(7 * 24 * 3600);
      const [session] = (await sessions.findActiveByUserId(USER_1, NOW)).value;
      expect(session).toMatchObject({ id: decoded.jti, device: "Chrome, Windows", platform: "Windows" });
      expect(session.expiresAt).toEqual(new Date(NOW.getTime() + 7 * DAY));
    });

    it.each([
      ["ошибка", async () => Result.fail<void>("db down")],
      ["исключение", async () => Promise.reject(new Error("db down"))],
    ])("сессия не записалась (%s) → 500 и токен не выдан", async (_name, failure) => {
      const { postLogin, sessions } = createContext();
      jest.spyOn(sessions, "create").mockImplementation(failure);

      const res = await postLogin();

      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toMatch(/token|eyJ|db down/);
    });

    it("пароль сменили во время входа — вход повторяется по новой учётке и отклоняет старый пароль (BE-257)", async () => {
      const { postLogin, sessions, users } = createContext();
      const user = (await users.findByEmail(IVAN)).value!;
      const create = jest.spyOn(sessions, "create").mockImplementationOnce(async () => {
        user.password = await Password.create("AnotherPass123!");
        return Result.fail(SESSION_ACCOUNT_CHANGED);
      });

      expect((await postLogin()).status).toBe(401);

      expect(create.mock.calls[0][1]).toEqual({ passwordHash: expect.any(String), role: "STUDENT" });
      expect(create).toHaveBeenCalledTimes(1);
    });

    it("роль сменили во время входа — токен выдан с новой ролью; учётка меняется снова — вход отклонён (BE-257)", async () => {
      const { postLogin, sessions, users } = createContext();
      const user = (await users.findByEmail(IVAN)).value!;
      const changed = async () => {
        user.role = "TEACHER";
        return Result.fail<void>(SESSION_ACCOUNT_CHANGED);
      };
      const create = jest.spyOn(sessions, "create").mockImplementationOnce(changed);

      const res = await postLogin();
      expect(res.status).toBe(200);
      expect(verifyToken(res.body.data.token).role).toBe("TEACHER");

      create.mockImplementation(changed);
      const rejected = await postLogin();
      expect(rejected.status).toBe(401);
      expect(rejected.body.error.code).toBe("ACCOUNT_DISABLED");
    });

    it("неудачный вход сессию не создаёт", async () => {
      const { postLogin, sessions } = createContext();

      expect((await postLogin(IVAN, "wrong")).status).toBe(401);

      expect((await sessions.findActiveByUserId(USER_1, NOW)).value).toEqual([]);
    });
  });

  describe("GET /users/me/sessions", () => {
    it("только свои активные, текущая помечена, поля контракта приложения на месте, IP пустой", async () => {
      const { login, list } = createContext();
      const other = await login();
      const current = await login();
      await login(MARIA);

      const res = await list(current);

      expect(res.status).toBe(200);
      const byId = Object.fromEntries((res.body.data as Array<{ id: string }>).map((s) => [s.id, s]));
      expect(Object.keys(byId).sort()).toEqual([idOf(other), idOf(current)].sort());
      expect(byId[idOf(current)]).toEqual({
        id: idOf(current), userId: USER_1, device: "Chrome, Windows", platform: "Windows",
        ipAddress: "", location: "", lastActiveAt: NOW.toISOString(), createdAt: NOW.toISOString(), isCurrent: true,
      });
      expect(byId[idOf(other)]).toMatchObject({ isCurrent: false });
    });

    it("отозванные и истёкшие не показываются; у токена без jti текущей сессии нет", async () => {
      const { login, list, revoke, sessions } = createContext();
      const revoked = await login();
      const current = await login();
      await revoke(current, idOf(revoked));
      await sessions.create(new UserSession(randomUUID(), USER_1, "Старое", "Android", new Date(0), new Date(0), NOW));

      const res = await list(signToken(payload()));

      expect(res.body.data).toEqual([expect.objectContaining({ id: idOf(current), isCurrent: false })]);
    });
  });

  describe("DELETE /users/me/sessions/:id", () => {
    it("отозванный токен сразу получает 401 на обычном маршруте, остальные работают", async () => {
      const { login, me, revoke } = createContext();
      const stolen = await login();
      const current = await login();
      expect((await me(stolen)).status).toBe(200);

      expect((await revoke(current, idOf(stolen))).status).toBe(200);

      const res = await me(stolen);
      expect(res.status).toBe(401);
      expect(res.body).toEqual(REVOKED);
      expect((await me(current)).status).toBe(200);
    });

    it("текущую сессию можно отозвать: это выход", async () => {
      const { login, me, revoke } = createContext();
      const current = await login();

      expect((await revoke(current, idOf(current))).status).toBe(200);

      expect((await me(current)).status).toBe(401);
    });

    it("IDOR: чужая, несуществующая, уже отозванная и не-UUID → одинаковый 404, чужая сессия работает", async () => {
      const { login, me, revoke } = createContext();
      const victim = await login(MARIA);
      const own = await login();
      const attacker = await login();
      await revoke(attacker, idOf(own));

      const foreign = await revoke(attacker, idOf(victim));
      const others = [await revoke(attacker, randomUUID()), await revoke(attacker, idOf(own)), await revoke(attacker, "no-such")];

      expect(foreign.status).toBe(404);
      for (const res of others) {
        expect(res.status).toBe(404);
        expect(res.body).toEqual(foreign.body);
      }
      expect((await me(victim)).status).toBe(200);
    });
  });

  describe("проверка токена", () => {
    it("старый токен без jti действует", async () => {
      const { me } = createContext();
      expect((await me(signToken(payload()))).status).toBe(200);
    });

    it.each([
      ["несуществующая сессия", randomUUID()],
      ["не UUID", "' OR 1=1 --"],
      ["пустой jti", ""],
      ["число вместо строки", 1 as unknown as string],
    ])("%s → 401", async (_name, jti) => {
      const { me, login } = createContext();
      await login();

      const res = await me(signToken(payload({ jti })));

      expect(res.status).toBe(401);
      expect(res.body).toEqual(REVOKED);
    });

    it("jti чужой активной сессии → 401", async () => {
      const { me, login } = createContext();
      const victim = await login(MARIA);

      const res = await me(signToken(payload({ jti: idOf(victim) })));

      expect(res.status).toBe(401);
      expect(res.body).toEqual(REVOKED);
    });

    it("сессия истекла раньше токена → 401", async () => {
      const { me, sessions } = createContext();
      const id = randomUUID();
      await sessions.create(new UserSession(id, USER_1, "Chrome", "Windows", NOW, NOW, NOW));

      expect((await me(signToken(payload({ jti: id })))).status).toBe(401);
    });

    it("подделанная подпись с настоящим jti → 401", async () => {
      const { me, login } = createContext();
      const forged = jwt.sign(payload({ jti: idOf(await login()), role: "ADMIN" }), "another-secret", { expiresIn: "7d" });

      expect((await me(forged)).status).toBe(401);
    });

    it("сбой хранилища → 500, запрос не пропускается", async () => {
      const { me, login, users } = createContext();
      const token = await login();
      jest.spyOn(users, "findByIdWithSession").mockResolvedValue(Result.fail("db down"));

      expect((await me(token)).status).toBe(500);
    });

    it("учётка и сессия читаются одним запросом", async () => {
      const { app, login, as, users } = createContext();
      const token = await login();
      const joined = jest.spyOn(users, "findByIdWithSession");
      const plain = jest.spyOn(users, "findById");

      await request(app).get("/api/users/me/notifications").set(as(token));

      expect(joined).toHaveBeenCalledTimes(1);
      expect(plain).not.toHaveBeenCalled();
    });
  });

  describe("last_active", () => {
    it("обновляется не чаще раза в пять минут", async () => {
      const { login, me, sessions } = createContext();
      const token = await login();
      const touch = jest.spyOn(sessions, "touch");

      jest.setSystemTime(NOW.getTime() + 4 * MINUTE);
      await me(token);
      expect(touch).not.toHaveBeenCalled();

      const later = new Date(NOW.getTime() + 5 * MINUTE);
      jest.setSystemTime(later);
      await me(token);
      await me(token);

      expect(touch).toHaveBeenCalledTimes(1);
      expect((await sessions.findActiveByUserId(USER_1, later)).value[0].lastActiveAt).toEqual(later);
    });

    it("сбой обновления не ломает запрос", async () => {
      const { login, me, sessions } = createContext();
      const token = await login();
      jest.spyOn(sessions, "touch").mockRejectedValue(new Error("db down"));
      jest.setSystemTime(NOW.getTime() + 10 * MINUTE);

      expect((await me(token)).status).toBe(200);
    });
  });

  describe("завершение сессий", () => {
    const changePassword = (context: ReturnType<typeof createContext>, token: string) =>
      request(context.app).put("/api/users/me/password").set(context.as(token)).set("User-Agent", CHROME)
        .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });

    it("смена пароля: прежние сессии закрыты, ответ несёт токен новой рабочей сессии", async () => {
      const context = createContext();
      const other = await context.login();
      const current = await context.login();

      const res = await changePassword(context, current);

      expect(res.status).toBe(200);
      const fresh: string = res.body.data.token;
      expect((await context.me(fresh)).status).toBe(200);
      expect((await context.me(other)).status).toBe(401);
      expect((await context.me(current)).status).toBe(401);
      expect((await context.list(fresh)).body.data).toEqual([
        expect.objectContaining({ id: idOf(fresh), isCurrent: true, device: "Chrome, Windows" }),
      ]);
    });

    it("смена пароля по старому токену без jti тоже выдаёт токен с сессией", async () => {
      const context = createContext();

      const res = await changePassword(context, signToken(payload()));

      expect(res.status).toBe(200);
      expect((await context.me(res.body.data.token)).status).toBe(200);
      expect(idOf(res.body.data.token)).toEqual(expect.any(String));
    });

    it.each([
      ["сброс пароля", "post", `/api/admin/users/${USER_1}/reset-password`, undefined],
      ["блокировка", "patch", `/api/admin/users/${USER_1}/status`, { isActive: false }],
      ["удаление", "delete", `/api/admin/users/${USER_1}`, undefined],
    ] as const)("%s закрывает сессии пользователя и не трогает чужие", async (_name, method, path, body) => {
      const { app, login, as, me, sessions } = createContext();
      const student = await login();
      const maria = await login(MARIA);
      const admin = await login(ADMIN);

      const res = await request(app)[method](path).set(as(admin)).send(body);

      expect(res.status).toBeLessThan(300);
      expect((await sessions.findActiveByUserId(USER_1, NOW)).value).toEqual([]);
      expect((await me(student)).status).toBe(401);
      expect((await sessions.findActiveByUserId(USER_2, NOW)).value).toHaveLength(1);
      expect((await me(maria)).status).toBe(200);
    });

    it("после разблокировки прежний токен не оживает", async () => {
      const { app, login, as, me } = createContext();
      const student = await login();
      const admin = await login(ADMIN);
      const setActive = (isActive: boolean) =>
        request(app).patch(`/api/admin/users/${USER_1}/status`).set(as(admin)).send({ isActive });

      await setActive(false);
      await setActive(true);

      expect((await me(student)).status).toBe(401);
      expect((await me(await login())).status).toBe(200);
    });
  });
});
