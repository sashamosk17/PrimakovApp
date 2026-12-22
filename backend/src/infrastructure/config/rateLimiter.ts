import { createHash } from 'crypto';
import type { Request, RequestHandler } from 'express';
import rateLimit, { ipKeyGenerator, type RateLimitExceededEventHandler } from 'express-rate-limit';
import type { AuthPayload } from '../../shared/types';
import { logger } from '../../shared/utils/logger';
import { TrustedLoginStore } from './TrustedLoginStore';

/**
 * Лимит неудачных попыток (BE-138): после успешного ответа (< 400) запрос вычитается из счётчика,
 * поэтому успешные входы школы за одним NAT лимит не исчерпывают. Ответы 5xx тоже вычитаются (BE-201): сбой сервера —
 * не попытка подбора. Каждый вызов создаёт свой счётчик. В окружении test выключен.
 */
function failedAttemptsLimiter(options: {
  windowMinutes: number;
  max: number;
  message: string;
  keyGenerator?: (req: Request) => string;
  skip?: (req: Request) => boolean;
  handler?: RateLimitExceededEventHandler;
}) {
  const { windowMinutes, max, message, keyGenerator, skip, handler } = options;
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    max,
    message: { status: 'error', error: { code: 'RATE_LIMIT_EXCEEDED', message } },
    ...(keyGenerator && { keyGenerator }),
    ...(handler && { handler }),
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode < 400 || res.statusCode >= 500,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => process.env.NODE_ENV === 'test' || (skip?.(req) ?? false),
  });
}

/** Email и IP могут быть любыми — хеш короткий и не держит адрес в памяти. */
const hashKey = (...parts: string[]) => createHash('sha256').update(parts.join('|')).digest('hex');
const loginEmail = (req: Request) => String(req.body.email).trim().toLowerCase();
const accountKey = (req: Request) => hashKey(loginEmail(req));
const accountIpKey = (req: Request) => hashKey(loginEmail(req), ipKeyGenerator(req.ip ?? ''));

const userIdKey = (req: Request) => (req as Request & { user: AuthPayload }).user.userId;

const ACCOUNT_MAX_FAILURES = 50;
const TRUSTED_LOGIN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TRUSTED_LOGIN_MAX_ENTRIES = 50_000;

/** Одна строка на учётку за окно: только первый отказ. Вместо email — начало его хеша, IP не пишем. */
const logAccountLimit: RateLimitExceededEventHandler = (req, res, _next, options) => {
  const used = (req as Request & { rateLimit?: { used: number } }).rateLimit?.used;
  if (used === ACCOUNT_MAX_FAILURES + 1) {
    logger.warn(`[LOGIN_ACCOUNT_LIMIT] account=${accountKey(req).slice(0, 12)} failures=${ACCOUNT_MAX_FAILURES}`);
  }
  res.status(options.statusCode).send(options.message);
};

/**
 * Неудачные входы с одного IP — по любым учёткам. Порог больше размера класса: одновременные входы
 * считаются, пока на них не ответили.
 */
export const createLoginIpLimiter = () =>
  failedAttemptsLimiter({
    windowMinutes: 5,
    max: 60,
    message: 'Too many login attempts. Please try again in 5 minutes.',
  });

/**
 * Неудачные входы в одну учётку: 10 с одного IP и 50 со всех вместе. Два порога — чтобы подбор с одного
 * адреса не закрывал вход владельцу. Ставить после validate(loginSchema): нужен email из тела.
 * Считаются и несуществующие email, чтобы 429 не выдавал, есть ли учётка.
 * Общий порог не действует на адреса, с которых в эту учётку входили за последние 30 дней (BE-202): иначе подбор
 * с пяти адресов закрывает вход владельцу. Порог 10 с одного IP и лимит по IP для них остаются.
 */
export const createLoginAccountLimiters = (): RequestHandler[] => {
  const trusted = new TrustedLoginStore({ ttlMs: TRUSTED_LOGIN_TTL_MS, maxEntries: TRUSTED_LOGIN_MAX_ENTRIES });
  const rememberSuccessfulLogin: RequestHandler = (req, res, next) => {
    const key = accountIpKey(req);
    res.on('finish', () => {
      if (res.statusCode === 200) trusted.add(key);
    });
    next();
  };
  const windowMinutes = 15;
  const message = 'Too many failed login attempts for this account. Please try again in 15 minutes.';
  return [
    failedAttemptsLimiter({
      windowMinutes,
      max: 10,
      message,
      keyGenerator: accountIpKey,
    }),
    failedAttemptsLimiter({
      windowMinutes,
      max: ACCOUNT_MAX_FAILURES,
      message,
      keyGenerator: accountKey,
      skip: (req) => trusted.has(accountIpKey(req)),
      handler: logAccountLimit,
    }),
    rememberSuccessfulLogin,
  ];
};

/** Неверный текущий пароль при смене — по пользователю. Ставить после authMiddleware и validate. */
export const createPasswordChangeLimiter = () =>
  failedAttemptsLimiter({
    windowMinutes: 15,
    max: 10,
    message: 'Too many password change attempts. Please try again in 15 minutes.',
    keyGenerator: userIdKey,
  });

/**
 * Частота записи — по пользователю, а не по IP: за школьным NAT один ученик не должен закрывать запись
 * остальным (BE-232). Счётчик общий для всех роутов с этим лимитом. Ставить после authMiddleware.
 */
export const writeRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // 30 requests per minute
  keyGenerator: userIdKey,
  message: {
    status: 'error',
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests. Please slow down.'
    }
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
});

// General API rate limiting
export const generalRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100, // 100 requests per minute
  message: {
    status: 'error',
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests. Please try again later.'
    }
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
});
