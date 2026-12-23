import { createHash } from 'crypto';
import type { Request, RequestHandler } from 'express';
import rateLimit, { ipKeyGenerator, type RateLimitExceededEventHandler } from 'express-rate-limit';
import type { AuthPayload } from '../../shared/types';
import { loginSchema } from '../../domain/validation/authSchemas';
import { logger } from '../../shared/utils/logger';
import { LoginProbeStore } from './LoginProbeStore';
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
  /** Не считать отказы 429 (свои и следующих лимитов): пароль при них не проверялся. */
  ignoreRejected?: boolean;
}) {
  const { windowMinutes, max, message, keyGenerator, skip, handler, ignoreRejected = false } = options;
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    max,
    message: { status: 'error', error: { code: 'RATE_LIMIT_EXCEEDED', message } },
    ...(keyGenerator && { keyGenerator }),
    ...(handler && { handler }),
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, { statusCode }) =>
      statusCode < 400 || statusCode >= 500 || (ignoreRejected && statusCode === 429),
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => process.env.NODE_ENV === 'test' || (skip?.(req) ?? false),
  });
}

/** Email и IP могут быть любыми — хеш короткий и не держит адрес в памяти. */
const hashKey = (...parts: string[]) => createHash('sha256').update(parts.join('|')).digest('hex');
const loginEmail = (req: Request) => String(req.body.email).trim().toLowerCase();
const accountKey = (req: Request) => hashKey(loginEmail(req));
const ipKey = (req: Request) => hashKey(ipKeyGenerator(req.ip ?? ''));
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

const MINUTE_MS = 60 * 1000;
const LOGIN_IP_MESSAGE = 'Too many login attempts. Please try again in 5 minutes.';

/**
 * Тело ещё не проверено: лимит по IP стоит до validate. Запрос не по схеме доверия не получает: иначе ответы 400,
 * которых не видит лимит пары email + IP, исчерпали бы порог доверенных.
 */
const isTrustedLogin = (trusted: TrustedLoginStore, req: Request) =>
  loginSchema.safeParse(req.body).success && trusted.has(accountIpKey(req));

const PROBE_WINDOW_MS = 5 * MINUTE_MS;
const PROBE_MAX_ACCOUNTS = 100;
const PROBE_MAX_IPS = 500;

/**
 * Решает один раз на запрос, действует ли доверие к адресу. При исчерпанном лимите по IP ответ 401 вместо 429 выдаёт,
 * что с этого адреса в учётку уже входили, поэтому неудачи — не больше чем в 100 разных доверенных учёток за 5 минут
 * (BE-248). Сверх предела учётка считается недоверенной: вход открыт, пока не исчерпан обычный лимит по IP.
 * Выдуманные email предел не расходуют. Успешный вход или сбой сервера снимает отметку с учётки.
 */
const loginTrustDecision = (trusted: TrustedLoginStore, trustedRequests: WeakSet<Request>): RequestHandler => {
  const probes = new LoginProbeStore({
    windowMs: PROBE_WINDOW_MS,
    maxEmails: PROBE_MAX_ACCOUNTS,
    maxIps: PROBE_MAX_IPS,
    onLimit: () => logger.warn(`[LOGIN_PROBE_LIMIT] accounts=${PROBE_MAX_ACCOUNTS}`),
  });
  return (req, res, next) => {
    if (!isTrustedLogin(trusted, req)) return next();
    const ip = ipKey(req);
    const account = accountKey(req);
    if (!probes.tryAdd(ip, account)) return next();
    trustedRequests.add(req);
    res.on('finish', () => {
      if (res.statusCode < 400 || res.statusCode >= 500) probes.forget(ip, account);
    });
    next();
  };
};

/**
 * Неудачные входы с одного IP: 60 за 5 минут по любым учёткам. Порог больше размера класса: одновременные входы
 * считаются, пока на них не ответили. Входы в учётки, в которые с этого адреса уже входили, считаются отдельно,
 * до 300: иначе один ученик за школьным NAT закрывает вход всей школе (BE-245). Второй порог — чтобы с одного
 * адреса нельзя было перебирать все такие учётки по 10 попыток.
 */
const loginIpLimiters = (trustedRequests: WeakSet<Request>): RequestHandler[] => [
  failedAttemptsLimiter({
    windowMinutes: 5,
    max: 60,
    message: LOGIN_IP_MESSAGE,
    skip: (req) => trustedRequests.has(req),
  }),
  failedAttemptsLimiter({
    windowMinutes: 5,
    max: 300,
    message: LOGIN_IP_MESSAGE,
    skip: (req) => !trustedRequests.has(req),
    ignoreRejected: true, // Иначе порог исчерпали бы запросы в одну уже закрытую учётку
  }),
];

/**
 * Все входы в учётку с одного IP, и успешные: общий лимит вход не считает (BE-245), а каждая проверка пароля —
 * это bcrypt.
 */
const loginRequestLimiter = () =>
  rateLimit({
    windowMs: MINUTE_MS,
    max: 100,
    keyGenerator: accountIpKey,
    message: {
      status: 'error',
      error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests. Please try again later.' },
    },
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
  });

/**
 * Неудачные входы в одну учётку: 10 с одного IP и 50 со всех вместе. Два порога — чтобы подбор с одного
 * адреса не закрывал вход владельцу.
 * Считаются и несуществующие email, чтобы 429 не выдавал, есть ли учётка.
 * Общий порог не действует на адреса, с которых в эту учётку входили за последние 30 дней (BE-202): иначе подбор
 * с пяти адресов закрывает вход владельцу. Порог 10 с одного IP и лимит по IP для них остаются.
 */
const loginAccountLimiters = (trusted: TrustedLoginStore): RequestHandler[] => {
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

/**
 * Набор сработавших лимитов зависит от доверия к адресу, и `RateLimit-Limit` (10 или 50) выдавал бы его в каждом
 * ответе 401. Ответы 429 сюда не доходят: заголовки и `Retry-After` у них остаются.
 */
const hideLimitHeaders: RequestHandler = (_req, res, next) => {
  for (const name of res.getHeaderNames()) {
    if (name.startsWith('ratelimit')) res.removeHeader(name);
  }
  next();
};

/**
 * Лимиты входа с общей памятью доверенных адресов: `byIp` ставить до validate(loginSchema), `byAccount` — после:
 * ему нужен проверенный email.
 */
export const createLoginLimiters = (): { byIp: RequestHandler[]; byAccount: RequestHandler[] } => {
  const trusted = new TrustedLoginStore({ ttlMs: TRUSTED_LOGIN_TTL_MS, maxEntries: TRUSTED_LOGIN_MAX_ENTRIES });
  const trustedRequests = new WeakSet<Request>();
  return {
    byIp: [loginTrustDecision(trusted, trustedRequests), ...loginIpLimiters(trustedRequests)],
    byAccount: [loginRequestLimiter(), ...loginAccountLimiters(trusted), hideLimitHeaders],
  };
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
