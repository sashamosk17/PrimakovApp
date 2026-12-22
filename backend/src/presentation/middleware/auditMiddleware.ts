import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import { ZodType } from "zod";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import {
  canteenMenuItemSchema,
  copyWeekMenuSchema,
  createCanteenMenuSchema,
  moderateRatingSchema,
} from "../../domain/validation/adminContentSchemas";
import { updateUserSchema, updateUserStatusSchema } from "../../domain/validation/adminUserSchemas";
import { adminUpdateRequestSchema } from "../../domain/validation/requestSchemas";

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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// id из тела не проверен схемой: без проверки формата в журнал попал бы произвольный текст
function resolveBodyId(body: unknown): string | undefined {
  const id = (body as { id?: unknown } | null | undefined)?.id;
  return typeof id === "string" && UUID_PATTERN.test(id) ? id : undefined;
}

type FieldSchemas = Record<string, ZodType>;

const { role, isActive } = updateUserSchema.shape;
const { status, priority } = adminUpdateRequestSchema.shape;

/**
 * Поля без свободного текста (перечисления и boolean), значения которых видны в журнале (BE-123).
 * Ключ — метод и шаблон маршрута: поле, которое маршрут не меняет, не должно выглядеть изменённым.
 */
const AUDITED_CHANGES: Record<string, FieldSchemas> = {
  "POST /users": { role, isActive },
  "PUT /users/:id": { role, isActive },
  "PATCH /users/:id": { role, isActive },
  "PATCH /users/:id/status": { isActive: updateUserStatusSchema.shape.isActive },
  "PATCH /requests/:id": { status, priority },
  "PATCH /ratings/:id/status": { status: moderateRatingSchema.shape.status },
};

/** Только перечисленные поля и только со значением, которое принимает схема поля. */
function pickValidFields(body: unknown, fields: FieldSchemas | undefined): Record<string, unknown> | undefined {
  if (!fields || !body || typeof body !== "object") return undefined;
  const source = body as Record<string, unknown>;
  const picked = Object.entries(fields)
    .filter(([key, schema]) => source[key] !== undefined && schema.safeParse(source[key]).success)
    .map(([key]) => [key, source[key]]);
  return picked.length > 0 ? Object.fromEntries(picked) : undefined;
}

/**
 * Тело запроса хранится в аудите только для меню столовой: в нём нет ПДн и свободного текста о людях (BE-64).
 * Поля вне схемы отбрасываются (BE-124). Новый маршрут по умолчанию пишется без тела.
 */
const STORED_BODIES: Record<string, FieldSchemas> = {
  "POST /canteen/menu": createCanteenMenuSchema.shape,
  "POST /canteen/items": canteenMenuItemSchema.shape,
  "PUT /canteen/items/:id": canteenMenuItemSchema.shape,
  "POST /canteen/copy-week": copyWeekMenuSchema.shape,
};

const INVALID_ID = "[invalid]";
const UNMATCHED_PATH = "[unmatched]";

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Путь и параметры для журнала: слова маршрута — из его шаблона, из URL — только UUID (BE-124).
 * `req.params` не годится: после ошибки обработчика Express возвращает его к значению до маршрута.
 */
function resolveAuditedPath(pattern: string | undefined, rawPath: string) {
  const params: Record<string, string> = {};
  if (pattern === undefined) return { path: UNMATCHED_PATH, params };

  const rawSegments = rawPath.split("/");
  const segments = pattern.split("/").map((segment, index) => {
    if (!segment.startsWith(":")) return segment;
    const value = safeDecode(rawSegments[index] ?? "");
    const id = UUID_PATTERN.test(value) ? value : INVALID_ID;
    params[segment.slice(1)] = id;
    return id;
  });
  return { path: segments.join("/"), params };
}

/** Непроверенный id из URL не заменяется id из тела: запись указывала бы на чужую сущность. */
function resolveEntityId(params: Record<string, string>, body: unknown): string | undefined {
  const id = params.id ?? params.storyId;
  if (id === undefined) return resolveBodyId(body);
  return id === INVALID_ID ? undefined : id;
}

/** Контроллер сообщает журналу id созданной записи: в запросе его ещё нет (BE-162). */
export function setAuditEntityId(res: Response, id: string): void {
  res.locals.auditEntityId = id;
}

const RESET_PASSWORD_PATH = /\/users\/[^/]+\/reset-password\/?$/;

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

/** `basePath` — для роутера одного модуля, в шаблонах которого нет имени сущности: `/stories` + `/:storyId`. */
export const createAuditMiddleware = (auditRepository: IAuditRepository, basePath = "") => {
  const withBase = (path: string) => (basePath && path === "/" ? basePath : basePath + path);

  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    // Only audit mutating actions
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
      return next();
    }

    // Capture request context
    const method = req.method;
    const rawPath = withBase(req.path || req.originalUrl || "");
    // req.ip учитывает настройку trust proxy; сырой X-Forwarded-For подделывается клиентом
    const ipAddress = req.ip || req.socket?.remoteAddress || undefined;

    res.on("finish", () => {
      // Record in background after response finishes
      try {
        const userId = req.user?.userId || null;
        const userEmail = req.user?.email || undefined;
        // Маршрут и разобранное схемой тело известны только после выполнения маршрута
        const pattern = typeof req.route?.path === "string" ? withBase(req.route.path) : undefined;
        const { path, params } = resolveAuditedPath(pattern, rawPath);
        const route = `${method} ${pattern}`;
        const entity = resolveEntityFromPath(pattern ?? rawPath);
        const action = resolveActionName(method, pattern ?? rawPath);
        const createdId = res.locals?.auditEntityId as string | undefined;
        const entityId = pattern === undefined ? undefined : (createdId ?? resolveEntityId(params, req.body));
        const changes = pickValidFields(req.body, AUDITED_CHANGES[route]);
        const storedBody = pickValidFields(req.body, STORED_BODIES[route]);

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
            params,
            ...(changes && { changes }),
            ...(storedBody && { body: storedBody }),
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
