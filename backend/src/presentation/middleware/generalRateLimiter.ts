import type { Request, RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { verifyToken } from "../../shared/utils/jwt";
import { extractBearerToken } from "./bearerToken";

const USER_MAX_PER_MINUTE = 100;
/** За одним адресом — вся школа (NAT): без токена идут проверка версии и файлы админки. */
const IP_MAX_PER_MINUTE = 300;
/**
 * Запасной потолок входа на IP (BE-248): битый JSON до лимитов входа не доходит, а поток отказов 429 они не останавливают. Намного выше входа всей
 * школы сразу, чтобы не закрывать его соседям за тем же NAT.
 */
const LOGIN_IP_MAX_PER_MINUTE = 3000;

/**
 * Ключи владельца действительного токена и его сессии. Проверяются только подпись и срок, без БД: блокировку и отзыв
 * проверяет sessionGuard позже. Версия пароля в ключе — чтобы украденный токен после смены пароля не расходовал лимит
 * владельца, id сессии — чтобы не расходовал и после её отзыва (BE-164).
 */
function tokenKeys(req: Request): { user: string; session: string } | undefined {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) return undefined;
  try {
    const { userId, pv, jti } = verifyToken(token);
    if (typeof userId !== "string" || !userId) return undefined;
    const user = `${userId}:${pv ?? ""}`;
    return { user, session: `${user}:${jti ?? ""}` };
  } catch {
    return undefined; // Неверный токен — запрос считается по IP, 401 вернёт authMiddleware
  }
}

const LOGIN_PATH = "/api/auth/login";
/** Больше любого настоящего запроса входа (email и пароль). */
const LOGIN_MAX_BODY_BYTES = 4096;

/**
 * Вход считают свои лимиты (`createLoginLimiters`), здесь — только высокий потолок на IP: им нужен email из тела, а здесь оно ещё не прочитано,
 * и запросы соседа за тем же NAT закрыли бы вход всем (BE-245). Большое, сжатое или без длины — по общему лимиту:
 * иначе разбор JSON до 1 МБ (для gzip — после распаковки) остался бы без ограничения.
 */
function isLoginRequest(req: Request): boolean {
  const length = Number(req.headers["content-length"]); // Нет заголовка — NaN, сравнение ложно
  const isSmallBody = length <= LOGIN_MAX_BODY_BYTES && req.headers["content-encoding"] === undefined;
  return req.method === "POST" && req.path === LOGIN_PATH && isSmallBody;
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
 * Общий лимит: с действительным токеном — по сессии (сумму по пользователю считает createUserRateLimiter), иначе — по IP (BE-240). Один ученик не закрывает API
 * остальным за школьным NAT, а выдуманные токены не дают новых счётчиков. У входа без токена отдельный счётчик. Счётчики — в памяти процесса.
 * req.user не выставляет: аутентификация — дело authMiddleware.
 */
export const createGeneralRateLimiter = (): RequestHandler => {
  const sessionKeys = new WeakMap<Request, string>();
  const bySession = perMinute(USER_MAX_PER_MINUTE, (req) => sessionKeys.get(req) ?? "");
  const byIp = perMinute(IP_MAX_PER_MINUTE);
  const loginByIp = perMinute(LOGIN_IP_MAX_PER_MINUTE);

  return (req, res, next) => {
    const keys = tokenKeys(req);
    if (!keys) return (isLoginRequest(req) ? loginByIp : byIp)(req, res, next);
    sessionKeys.set(req, keys.session);
    return bySession(req, res, next);
  };
};

/**
 * Лимит на пользователя по всем его сессиям. Монтируется на `/api` после sessionGuard: туда доходят только действующие
 * сессии, и отозванный токен не закрывает API владельцу (BE-164). `/auth/` sessionGuard пропускает без проверки — не считаем.
 */
export const createUserRateLimiter = (): RequestHandler => {
  const userKeys = new WeakMap<Request, string>();
  const byUser = perMinute(USER_MAX_PER_MINUTE, (req) => userKeys.get(req) ?? "");

  return (req, res, next) => {
    const keys = req.path.startsWith("/auth/") ? undefined : tokenKeys(req);
    if (!keys) return next();
    userKeys.set(req, keys.user);
    return byUser(req, res, next);
  };
};
