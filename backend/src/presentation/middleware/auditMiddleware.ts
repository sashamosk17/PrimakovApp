import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";

// Sanitize payload to strip sensitive credentials from audit logs
function sanitizeAuditPayload(body: unknown): unknown {
  if (!body || typeof body !== "object") return body;
  const clone: Record<string, unknown> = { ...body };
  const sensitiveKeys = ["password", "token", "refreshToken", "secret", "hash", "salt"];
  for (const key of Object.keys(clone)) {
    if (sensitiveKeys.some((s) => key.toLowerCase().includes(s))) {
      clone[key] = "********";
    }
  }
  return clone;
}

function resolveEntityFromPath(path: string): string {
  if (path.includes("/users")) return "USER";
  if (path.includes("/schedule") || path.includes("/lessons")) return "SCHEDULE";
  if (path.includes("/canteen")) return "CANTEEN";
  if (path.includes("/requests")) return "REQUEST";
  if (path.includes("/ratings")) return "RATING";
  if (path.includes("/announcements")) return "ANNOUNCEMENT";
  if (path.includes("/stories")) return "STORY";
  if (path.includes("/house")) return "HOUSE";
  if (path.includes("/boarding")) return "BOARDING";
  if (path.includes("/grades")) return "GRADE";
  if (path.includes("/deadlines")) return "DEADLINE";
  return "SYSTEM";
}

// Тело запроса хранится в аудите только там, где в нём нет ПДн и свободного текста о людях (BE-64).
// Новый маршрут по умолчанию пишется без тела: остаются действие, сущность и id.
const PATHS_WITH_STORED_BODY = /^\/canteen\//;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// id из тела не проверен схемой: без проверки формата в журнал попал бы произвольный текст
function resolveBodyId(body: unknown): string | undefined {
  const id = (body as { id?: unknown } | null | undefined)?.id;
  return typeof id === "string" && UUID_PATTERN.test(id) ? id : undefined;
}

const RESET_PASSWORD_PATH = /\/users\/([^/]+)\/reset-password\/?$/;

function resolveActionName(method: string, path: string): string {
  // Сброс пароля даёт администратору временный пароль чужой учётки — отдельное действие в журнале
  if (method.toUpperCase() === "POST" && RESET_PASSWORD_PATH.test(path)) return "RESET_USER_PASSWORD";
  const entity = resolveEntityFromPath(path);
  const prefix = method.toUpperCase();
  if (prefix === "POST") return `CREATE_${entity}`;
  if (prefix === "PUT" || prefix === "PATCH") return `UPDATE_${entity}`;
  if (prefix === "DELETE") return `DELETE_${entity}`;
  return `${prefix}_${entity}`;
}

export const createAuditMiddleware = (auditRepository: IAuditRepository) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    // Only audit mutating actions
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
      return next();
    }

    // Capture request context
    const method = req.method;
    const path = req.path || req.originalUrl || "";
    // req.ip учитывает настройку trust proxy; сырой X-Forwarded-For подделывается клиентом
    const ipAddress = req.ip || req.socket?.remoteAddress || undefined;
    const storedBody = PATHS_WITH_STORED_BODY.test(path) ? sanitizeAuditPayload(req.body) : undefined;
    const bodyId = resolveBodyId(req.body);

    res.on("finish", () => {
      // Record in background after response finishes
      try {
        const userId = req.user?.userId || null;
        const userEmail = req.user?.email || undefined;
        const entity = resolveEntityFromPath(path);
        const action = resolveActionName(method, path);
        const entityId = (req.params?.id as string) || path.match(RESET_PASSWORD_PATH)?.[1] || bodyId;

        auditRepository.record({
          userId,
          userEmail,
          action: res.statusCode >= 400 ? `FAILED_${action}` : action,
          entity,
          entityId,
          details: {
            method,
            path,
            statusCode: res.statusCode,
            params: req.params,
            ...(storedBody !== undefined && { body: storedBody }),
          },
          ipAddress,
        }).catch((err) => {
          console.error("[AuditMiddleware] Failed to write audit record:", err);
        });
      } catch (err) {
        console.error("[AuditMiddleware] Unexpected audit error:", err);
      }
    });

    return next();
  };
};
