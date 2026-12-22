import { Request, Response, NextFunction, RequestHandler } from "express";
import type { IUserRepository } from "../../domain/repositories/IUserRepository";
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

/**
 * Проверка сессии по актуальному состоянию учётки, монтируется на `/api` до роутов.
 * Токен отклоняется, если учётка удалена или заблокирована либо пароль сменён или сброшен
 * после выдачи токена (версия пароля `pv`). Пока временный пароль не сменён — только смена пароля.
 */
export const sessionGuard = (userRepository: IUserRepository): RequestHandler =>
  async (req: Request, _res: Response, next: NextFunction) => {
    // Вход не зависит от старой сессии: клиент может прислать устаревший токен
    if (req.path.startsWith("/auth/")) return next();

    const token = extractBearerToken(req.headers.authorization);
    const payload = token ? decode(token) : undefined;
    if (!payload) return next();

    try {
      const found = await userRepository.findById(payload.userId);
      if (found.isFailure) {
        // Без проверки сессии запрос не пропускаем
        return next(new Error(`Session check failed: ${found.error}`));
      }
      const user = found.value;
      if (!user || !user.isActive) {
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
      return next();
    } catch (error) {
      return next(error);
    }
  };
