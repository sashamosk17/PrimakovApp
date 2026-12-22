import { createHash } from 'crypto';
import type { Request } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import type { AuthPayload } from '../../shared/types';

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
}) {
  const { windowMinutes, max, message, keyGenerator } = options;
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    max,
    message: { status: 'error', error: { code: 'RATE_LIMIT_EXCEEDED', message } },
    ...(keyGenerator && { keyGenerator }),
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode < 400 || res.statusCode >= 500,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
  });
}

/** Email и IP могут быть любыми — хеш короткий и не держит адрес в памяти. */
const hashKey = (...parts: string[]) => createHash('sha256').update(parts.join('|')).digest('hex');
const loginEmail = (req: Request) => String(req.body.email).trim().toLowerCase();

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
 */
export const createLoginAccountLimiters = () => {
  const windowMinutes = 15;
  const message = 'Too many failed login attempts for this account. Please try again in 15 minutes.';
  return [
    failedAttemptsLimiter({
      windowMinutes,
      max: 10,
      message,
      keyGenerator: (req) => hashKey(loginEmail(req), ipKeyGenerator(req.ip ?? '')),
    }),
    failedAttemptsLimiter({ windowMinutes, max: 50, message, keyGenerator: (req) => hashKey(loginEmail(req)) }),
  ];
};

/** Неверный текущий пароль при смене — по пользователю. Ставить после authMiddleware и validate. */
export const createPasswordChangeLimiter = () =>
  failedAttemptsLimiter({
    windowMinutes: 15,
    max: 10,
    message: 'Too many password change attempts. Please try again in 15 minutes.',
    keyGenerator: (req) => (req as Request & { user: AuthPayload }).user.userId,
  });

// Moderate rate limiting for write operations
export const writeRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // 30 requests per minute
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
