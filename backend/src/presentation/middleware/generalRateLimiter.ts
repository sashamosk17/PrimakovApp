import type { Request, RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { verifyToken } from "../../shared/utils/jwt";
import { extractBearerToken } from "./bearerToken";

const USER_MAX_PER_MINUTE = 100;
/** За одним адресом — вся школа (NAT): без токена идут вход, проверка версии и файлы админки. */
const IP_MAX_PER_MINUTE = 300;

/**
 * Ключ владельца действительного токена. Проверяются только подпись и срок, без БД: блокировку и отзыв проверяет
 * sessionGuard позже. Версия пароля в ключе — чтобы украденный токен после смены пароля не расходовал лимит владельца.
 */
function tokenUserKey(req: Request): string | undefined {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) return undefined;
  try {
    const { userId, pv } = verifyToken(token);
    return typeof userId === "string" && userId ? `${userId}:${pv ?? ""}` : undefined;
  } catch {
    return undefined; // Неверный токен — запрос считается по IP, 401 вернёт authMiddleware
  }
}

const perMinute = (max: number, keyGenerator?: (req: Request) => string) =>
  rateLimit({
    windowMs: 60 * 1000,
    max,
    ...(keyGenerator && { keyGenerator }),
    message: {
      status: "error",
      error: { code: "RATE_LIMIT_EXCEEDED", message: "Too many requests. Please try again later." },
    },
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === "test",
  });

/**
 * Общий лимит: с действительным токеном — по пользователю, иначе — по IP (BE-240). Один ученик не закрывает API
 * остальным за школьным NAT, а выдуманные токены не дают новых счётчиков. Счётчики — в памяти процесса.
 * req.user не выставляет: аутентификация — дело authMiddleware.
 */
export const createGeneralRateLimiter = (): RequestHandler => {
  const userKeys = new WeakMap<Request, string>();
  const byUser = perMinute(USER_MAX_PER_MINUTE, (req) => userKeys.get(req) ?? "");
  const byIp = perMinute(IP_MAX_PER_MINUTE);

  return (req, res, next) => {
    const userKey = tokenUserKey(req);
    if (!userKey) return byIp(req, res, next);
    userKeys.set(req, userKey);
    return byUser(req, res, next);
  };
};
