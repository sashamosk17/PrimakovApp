import { Request, Response, NextFunction, RequestHandler } from "express";
import type { ISessionRepository } from "../../domain/repositories/ISessionRepository";
import type { IUserRepository, UserWithSession } from "../../domain/repositories/IUserRepository";
import { describeError } from "../../shared/describeError";
import { Result } from "../../shared/Result";
import { verifyToken } from "../../shared/utils/jwt";
import { AuthPayload } from "../../shared/types";
import { AuthenticatedRequest } from "../types";
import { AuthenticationError } from "../../shared/errors/AuthenticationError";
import { AuthorizationError } from "../../shared/errors/AuthorizationError";
import { extractBearerToken } from "./bearerToken";
import { TEMPORARY_PASSWORD_EXPIRED } from "../../domain/services/AuthService";

/** Пока пароль не сменён, доступны только свой профиль и смена пароля (ACC-01). */
const ALLOWED_DURING_PASSWORD_CHANGE = new Set(["GET /users/me", "PUT /users/me/password"]);

function decode(token: string): AuthPayload | undefined {
  try {
    return verifyToken(token);
  } catch {
    // Неверный или просроченный токен отклонит authMiddleware конкретного роута
    return undefined;
  }
}

function routeKey(req: Request): string {
  const path = req.path.length > 1 ? req.path.replace(/\/+$/, "") : req.path;
  return `${req.method} ${path}`;
}

/** Токены, выданные до BE-164, не содержат jti и действуют до истечения: для них читается только учётка. */
async function loadAccount(users: IUserRepository, payload: AuthPayload): Promise<Result<UserWithSession | null>> {
  if (payload.jti !== undefined) return users.findByIdWithSession(payload.userId, payload.jti);
  const found = await users.findById(payload.userId);
  if (found.isFailure) return Result.fail(found.error!);
  return Result.ok(found.value ? { user: found.value, session: null } : null);
}

/** Запрос её не ждёт, и сбой его не ломает: время активности — только справка для пользователя. */
async function recordActivity(sessions: ISessionRepository, sessionId: string, now: Date): Promise<void> {
  try {
    await sessions.touch(sessionId, now);
  } catch (error) {
    console.error("Failed to update session activity:", describeError(error));
  }
}

/**
 * Проверка сессии по актуальному состоянию учётки, монтируется на `/api` до роутов.
 * Токен отклоняется, если учётка удалена или заблокирована либо пароль сменён или сброшен
 * после выдачи токена (версия пароля `pv`), либо сессия из `jti` отозвана, истекла или не найдена
 * у этого пользователя. Учётка и сессия читаются одним запросом. Пока временный пароль не сменён — только смена пароля.
 */
export const sessionGuard = (userRepository: IUserRepository, sessionRepository: ISessionRepository): RequestHandler =>
  async (req: Request, _res: Response, next: NextFunction) => {
    // Вход не зависит от старой сессии: клиент может прислать устаревший токен
    if (req.path.startsWith("/auth/")) return next();

    const token = extractBearerToken(req.headers.authorization);
    const payload = token ? decode(token) : undefined;
    if (!payload) return next();

    try {
      const found = await loadAccount(userRepository, payload);
      if (found.isFailure) {
        // Без проверки сессии запрос не пропускаем
        return next(new Error(`Session check failed: ${found.error}`));
      }
      const now = new Date();
      const user = found.value?.user;
      const session = found.value?.session;
      const isSessionValid = payload.jti === undefined || session?.isActive(now);
      if (!user || !user.isActive || !isSessionValid) {
        return next(new AuthenticationError("Session is no longer valid", "SESSION_REVOKED"));
      }
      // Роль в токене должна совпадать с текущей: после понижения старый токен не даёт прежних прав
      if (payload.role !== user.role) {
        return next(new AuthenticationError("Role was changed, please sign in again", "SESSION_REVOKED"));
      }
      if ((payload.pv ?? 0) !== user.passwordVersion) {
        return next(new AuthenticationError("Password was changed, please sign in again", "SESSION_REVOKED"));
      }
      // Срок временного пароля действует и после входа: токен с ним не продлевает доступ
      if (user.isTemporaryPasswordExpired()) {
        return next(new AuthenticationError(TEMPORARY_PASSWORD_EXPIRED, "TEMPORARY_PASSWORD_EXPIRED"));
      }
      if (user.mustChangePassword && !ALLOWED_DURING_PASSWORD_CHANGE.has(routeKey(req))) {
        // До authMiddleware запрос не дойдёт: пользователь нужен логу отказов (BE-191)
        (req as AuthenticatedRequest).user = payload;
        return next(new AuthorizationError("Password change required", "PASSWORD_CHANGE_REQUIRED"));
      }
      if (session?.needsTouch(now)) void recordActivity(sessionRepository, session.id, now);
      return next();
    } catch (error) {
      return next(error);
    }
  };
