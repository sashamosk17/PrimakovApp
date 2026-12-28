import { Response, NextFunction, RequestHandler } from "express";
import { AuthenticatedRequest } from "../types";
import { ZodType } from "zod";
import { AuditLogEntry, IAuditRepository } from "../../domain/repositories/IAuditRepository";
import {
  canteenMenuItemSchema,
  copyWeekMenuSchema,
  createCanteenMenuSchema,
  moderateRatingSchema,
} from "../../domain/validation/adminContentSchemas";
import { updateUserSchema, updateUserStatusSchema } from "../../domain/validation/adminUserSchemas";
import { adminUpdateRequestSchema } from "../../domain/validation/requestSchemas";
import { onResponseEnded } from "./onResponseEnded";
import { describeError } from "../../shared/describeError";

function resolveEntityFromPath(path: string): string {
  if (path.includes("/campus")) return "CAMPUS_MAP";
  if (path.includes("/users")) return "USER";
  if (path.includes("/schedule") || path.includes("/lessons")) return "SCHEDULE";
  if (path.includes("/canteen")) return "CANTEEN";
  if (path.includes("/subjects")) return "SUBJECT";
  if (path.includes("/requests")) return "REQUEST";
  if (path.includes("/ratings")) return "RATING";
  if (path.includes("/announcements")) return "ANNOUNCEMENT";
  if (path.includes("/stories")) return "STORY";
  if (path.includes("/quotes")) return "QUOTE";
  if (path.includes("/surveys")) return "SURVEY";
  if (path.includes("/house")) return "HOUSE";
  if (path.includes("/boarding")) return "BOARDING";
  if (path.includes("/grades")) return "GRADE";
  if (path.includes("/deadlines")) return "DEADLINE";
  return "SYSTEM";
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type FieldSchemas = Record<string, ZodType>;

const { role, isActive, isBoarding } = updateUserSchema.shape;
const { status, priority } = adminUpdateRequestSchema.shape;

/**
 * Поля без свободного текста (перечисления и boolean), значения которых видны в журнале (BE-123).
 * Ключ — метод и шаблон маршрута: поле, которое маршрут не меняет, не должно выглядеть изменённым.
 */
const AUDITED_CHANGES: Record<string, FieldSchemas> = {
  "POST /users": { role, isActive, isBoarding },
  "PUT /users/:id": { role, isActive, isBoarding },
  "PATCH /users/:id": { role, isActive, isBoarding },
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

/**
 * Только id из URL. id из тела не берётся: клиент указал бы на чужую сущность (BE-181).
 * Если id в URL нет, его сообщает контроллер через `setAuditEntityId`.
 */
function resolveEntityId(params: Record<string, string>): string | undefined {
  const id = params.id ?? params.storyId ?? params.subjectId ?? params.lessonId;
  return id === INVALID_ID ? undefined : id;
}

const ASSIGN_SUBJECT_ROUTE = "POST /teachers/:teacherId/subjects";

/** Назначение: предмет назван только в теле. После успеха он проверен схемой и существует (BE-174). */
function resolveAssignedSubjectId(route: string, statusCode: number, body: unknown): string | undefined {
  if (route !== ASSIGN_SUBJECT_ROUTE || statusCode >= 400) return undefined;
  return (body as { subjectId: string }).subjectId;
}

/** Контроллер сообщает журналу id созданной или найденной записи, которого нет в URL (BE-162, BE-181). */
export function setAuditEntityId(res: Response, id: string): void {
  res.locals.auditEntityId = id;
}

type RecordForId = (id: string) => Promise<void>;

/**
 * Пакетное создание: кроме итоговой записи запроса журнал получает по записи на каждый id (BE-174).
 * Пишется сразу, а не после ответа: импорт бывает дольше срока остановки сервера (BE-238). Не бросает.
 */
export async function recordAuditCreated(res: Response, id: string): Promise<void> {
  await (res.locals.auditRecordCreated as RecordForId | undefined)?.(id);
}

/**
 * Создание, исход которого неизвестен: запись могла остаться в БД, хотя хранилище вернуло ошибку (BE-243).
 * Отдельное действие `UNCONFIRMED_*`: ни успехом, ни отказом это назвать нельзя. Не бросает.
 */
export async function recordAuditUnconfirmed(res: Response, id: string): Promise<void> {
  await (res.locals.auditRecordUnconfirmed as RecordForId | undefined)?.(id);
}

type NewAuditEntry = Omit<AuditLogEntry, "id" | "createdAt">;

/** Для лога о сбое: только действие и id — в остальных полях записи бывают ПДн (BE-246). */
function describeEntry(entry: NewAuditEntry | undefined): string {
  if (!entry) return "";
  return entry.entityId ? `action=${entry.action} entityId=${entry.entityId}` : `action=${entry.action}`;
}

/** Сбой журнала не должен менять исход запроса, поэтому только логируется. */
async function recordEntry(auditRepository: IAuditRepository, buildEntry: () => NewAuditEntry): Promise<void> {
  let entry: NewAuditEntry | undefined;
  const logFailure = (error: unknown) =>
    console.error("[AuditMiddleware] Failed to write audit record:", describeEntry(entry), describeError(error));
  try {
    entry = buildEntry();
    const result = await auditRepository.record(entry);
    if (result.isFailure) logFailure(result.error);
  } catch (err) {
    logFailure(err);
  }
}

/** Изменяющие запросы, которые могут ещё оставить запись: обработчик работает либо запись идёт в БД (BE-226). */
const pendingAudits = new Set<Promise<void>>();

/** Учитывает запрос до вызова возвращённой функции. */
function trackPendingAudit(): () => void {
  let settle!: () => void;
  const pending = new Promise<void>((resolve) => (settle = resolve));
  pendingAudits.add(pending);
  return () => {
    pendingAudits.delete(pending);
    settle();
  };
}

export function countPendingAudits(): number {
  return pendingAudits.size;
}

/** Для остановки сервера. Предела времени нет: зависший обработчик ограничивает вызывающий код. */
export async function waitForPendingAudits(): Promise<void> {
  while (pendingAudits.size > 0) await Promise.all(pendingAudits);
}

const RESET_PASSWORD_PATH = /\/users\/[^/]+\/reset-password\/?$/;
const STORY_MUSIC_UPLOAD_PATH = /\/stories\/music\/?$/;
const TEACHER_SUBJECTS_PATH = /\/teachers\/[^/]+\/subjects(\/|$)/;

function resolveActionName(method: string, path: string): string {
  // Сброс пароля даёт администратору временный пароль чужой учётки — отдельное действие в журнале
  if (method.toUpperCase() === "POST" && RESET_PASSWORD_PATH.test(path)) return "RESET_USER_PASSWORD";
  // Загрузка файла — не создание сторис
  if (method.toUpperCase() === "POST" && STORY_MUSIC_UPLOAD_PATH.test(path)) return "UPLOAD_STORY_MUSIC";
  // Снятие учителя с предмета не должно выглядеть в журнале как удаление предмета (BE-174)
  const entity = TEACHER_SUBJECTS_PATH.test(path) ? "TEACHER_SUBJECT" : resolveEntityFromPath(path);
  const prefix = method.toUpperCase();
  if (prefix === "POST") return `CREATE_${entity}`;
  if (prefix === "PUT" || prefix === "PATCH") return `UPDATE_${entity}`;
  if (prefix === "DELETE") return `DELETE_${entity}`;
  return `${prefix}_${entity}`;
}

const isReadOnly = (method: string) => method === "GET" || method === "HEAD" || method === "OPTIONS";

/**
 * Учитывает изменяющий запрос, пока обработчик не завершит ответ: заявки и выезды пишут аудит сами,
 * а после обрыва соединения клиентом закрытие HTTP-сервера обработчик уже не ждёт (BE-226).
 */
export const trackPendingMutations: RequestHandler = (req, res, next) => {
  if (!isReadOnly(req.method)) onResponseEnded(res, trackPendingAudit());
  next();
};

/** `basePath` — для роутера одного модуля, в шаблонах которого нет имени сущности: `/stories` + `/:storyId`. */
export const createAuditMiddleware = (auditRepository: IAuditRepository, basePath = "") => {
  const withBase = (path: string) => (basePath && path === "/" ? basePath : basePath + path);

  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    // Only audit mutating actions
    if (isReadOnly(req.method)) {
      return next();
    }

    // Capture request context
    const method = req.method;
    const rawPath = withBase(req.path || req.originalUrl || "");
    // req.ip учитывает настройку trust proxy; сырой X-Forwarded-For подделывается клиентом
    const ipAddress = req.ip || req.socket?.remoteAddress || undefined;

    // Маршрут, пользователь и разобранное схемой тело известны только во время выполнения маршрута
    const buildEntry = (): NewAuditEntry => {
      const pattern = typeof req.route?.path === "string" ? withBase(req.route.path) : undefined;
      const { path, params } = resolveAuditedPath(pattern, rawPath);
      const route = `${method} ${pattern}`;
      const action = resolveActionName(method, pattern ?? rawPath);
      const createdId =
        (res.locals?.auditEntityId as string | undefined) ?? resolveAssignedSubjectId(route, res.statusCode, req.body);
      const changes = pickValidFields(req.body, AUDITED_CHANGES[route]);
      const storedBody = pickValidFields(req.body, STORED_BODIES[route]);

      return {
        userId: req.user?.userId || null,
        userEmail: req.user?.email || undefined,
        action: res.statusCode >= 400 ? `FAILED_${action}` : action,
        entity: resolveEntityFromPath(pattern ?? rawPath),
        entityId: pattern === undefined ? undefined : (createdId ?? resolveEntityId(params)),
        details: {
          method,
          path,
          statusCode: res.statusCode,
          params,
          ...(changes && { changes }),
          ...(storedBody && { body: storedBody }),
        },
        ipAddress,
      };
    };

    const recordCreated: RecordForId = (id) =>
      recordEntry(auditRepository, () => ({ ...buildEntry(), entityId: id }));
    const recordUnconfirmed: RecordForId = (id) =>
      recordEntry(auditRepository, () => {
        const entry = buildEntry();
        // Ответ ещё не сформирован: его статус по умолчанию (200) выглядел бы успехом
        const { statusCode: _statusCode, ...details } = entry.details ?? {};
        return { ...entry, action: `UNCONFIRMED_${entry.action}`, entityId: id, details };
      });
    // У подставного ответа в юнит-тестах нет locals
    if (res.locals) {
      res.locals.auditRecordCreated = recordCreated;
      res.locals.auditRecordUnconfirmed = recordUnconfirmed;
    }

    const auditDone = trackPendingAudit();
    // Record in background after the handler ends the response
    onResponseEnded(res, () => void recordEntry(auditRepository, buildEntry).finally(auditDone));

    return next();
  };
};
