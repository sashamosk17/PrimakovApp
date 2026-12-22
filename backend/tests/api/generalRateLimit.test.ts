/** BE-240: общий лимит считает запросы с действительным токеном по пользователю, остальные — по IP. */
import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { createGeneralRateLimiter } from "../../src/presentation/middleware/generalRateLimiter";
import { signToken } from "../../src/shared/utils/jwt";

const SCHOOL_IP = "203.0.113.7";
const OTHER_IP = "198.51.100.1";
const USER_MAX = 100;
const IP_MAX = 300;
const JWT_SECRET = "test-secret-".repeat(4);

const tokenOf = (userId: string) =>
  signToken({ userId, email: `${userId}@primakov.school`, role: "STUDENT", permissions: [] });

/** Токен с версией пароля `pv`, как после входа. */
const versionedToken = (userId: string, pv: number, expiresIn: "1h" | "2h" = "1h") =>
  jwt.sign({ userId, pv }, JWT_SECRET, { algorithm: "HS256", expiresIn });

function createApp() {
  const app = express();
  app.set("trust proxy", "loopback");
  app.use(createGeneralRateLimiter());
  app.get("/api/ping", (req, res) => res.json({ hasUser: "user" in req }));

  return async (authorization?: string, ip = SCHOOL_IP) => {
    const pending = request(app).get("/api/ping").set("X-Forwarded-For", ip);
    return authorization === undefined ? pending : pending.set("Authorization", authorization);
  };
}

/** Последовательно шлёт `count` запросов и возвращает, сколько из них получили 200. */
async function countAllowed(count: number, send: (i: number) => Promise<request.Response>): Promise<number> {
  let allowed = 0;
  for (let i = 0; i < count; i += 1) {
    if ((await send(i)).status === 200) allowed += 1;
  }
  return allowed;
}

describe("Общий лимит запросов (BE-240)", () => {
  const originalEnv = process.env;

  beforeAll(() => {
    // В окружении test лимиты выключены, а вне его секрет JWT обязателен
    process.env = { ...originalEnv, NODE_ENV: "development", JWT_SECRET };
  });
  afterAll(() => {
    process.env = originalEnv;
  });

  it("один ученик исчерпывает только свой лимит, а не лимит школы", async () => {
    const send = createApp();
    const noisy = `Bearer ${tokenOf("pupil-1")}`;

    expect(await countAllowed(USER_MAX + 5, () => send(noisy))).toBe(USER_MAX);

    const blocked = await send(noisy);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(blocked.headers["retry-after"]).toBeDefined();
    expect((await send(`Bearer ${tokenOf("pupil-2")}`)).status).toBe(200);
    expect((await send()).status).toBe(200);
  });

  it("смена IP и повторный вход не дают пользователю второй лимит", async () => {
    const send = createApp();
    await countAllowed(USER_MAX, () => send(`Bearer ${versionedToken("pupil-1", 1)}`));
    const reissued = `Bearer ${versionedToken("pupil-1", 1, "2h")}`;

    expect((await send(`Bearer ${versionedToken("pupil-1", 1)}`, OTHER_IP)).status).toBe(429);
    expect((await send(reissued)).status).toBe(429);
  });

  it("токен, отозванный сменой пароля, не расходует лимит владельца", async () => {
    const send = createApp();
    await countAllowed(USER_MAX + 1, () => send(`Bearer ${versionedToken("pupil-1", 1)}`, OTHER_IP));

    expect((await send(`Bearer ${versionedToken("pupil-1", 2)}`)).status).toBe(200);
  });

  it("работа класса с одного IP не упирается в порог по IP", async () => {
    const send = createApp();
    const tokens = Array.from({ length: 30 }, (_, i) => `Bearer ${tokenOf(`pupil-${i}`)}`);
    const total = IP_MAX + 60;

    expect(await countAllowed(total, (i) => send(tokens[i % tokens.length]))).toBe(total);
  });

  it("запросы без токена считаются по IP", async () => {
    const send = createApp();

    expect(await countAllowed(IP_MAX + 5, () => send())).toBe(IP_MAX);
    expect((await send(undefined, OTHER_IP)).status).toBe(200);
    expect((await send(`Bearer ${tokenOf("pupil-1")}`)).status).toBe(200);
  });

  it("неверные токены не дают отдельного счётчика: все считаются по IP", async () => {
    const send = createApp();
    const claims = (i: number) => ({ userId: `fake-${i}` });
    const invalid: Array<(i: number) => string> = [
      (i) => `Bearer garbage-${i}`,
      (i) => `Bearer ${jwt.sign(claims(i), "another-secret-".repeat(4))}`,
      (i) => `Bearer ${jwt.sign(claims(i), "", { algorithm: "none" })}`,
      (i) => `Bearer ${jwt.sign(claims(i), JWT_SECRET, { expiresIn: -60 })}`,
      () => `Bearer ${jwt.sign({ email: "no-user-id@primakov.school" }, JWT_SECRET)}`,
      (i) => `Basic ${tokenOf(`pupil-${i}`)}`,
    ];

    expect(await countAllowed(IP_MAX, (i) => send(invalid[i % invalid.length](i)))).toBe(IP_MAX);

    for (const authorization of invalid) {
      expect((await send(authorization(IP_MAX))).status).toBe(429);
    }
  });

  it("userId, равный IP, не расходует счётчик этого IP", async () => {
    const send = createApp();
    await countAllowed(USER_MAX + 1, () => send(`Bearer ${tokenOf(SCHOOL_IP)}`));

    expect(await countAllowed(IP_MAX, () => send())).toBe(IP_MAX);
  });

  it("не выставляет req.user: аутентификация остаётся за authMiddleware", async () => {
    const send = createApp();

    expect((await send(`Bearer ${tokenOf("pupil-1")}`)).body).toEqual({ hasUser: false });
  });
});
