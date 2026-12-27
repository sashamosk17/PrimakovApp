import { z } from "zod";
import { integerParam, OFFSET_MAX } from "./paginationSchemas";

export const requestType = z.enum(["IT", "MAINTENANCE", "CLEANING", "OTHER"]);
const requestPriority = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);
const requestStatus = z.enum(["PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED"]);

/** Тело создания заявки. Лишние поля (id, status, assigneeId, creatorId) не используются контроллером. */
export const createRequestSchema = z.object({
  type: requestType,
  title: z.string().trim().min(1, "Title is required").max(200, "Title too long"),
  description: z.string().max(2000, "Description too long").optional(),
  priority: requestPriority.optional(),
  roomId: z.string().max(50, "Room id too long").optional(),
  notes: z.string().max(2000, "Notes too long").optional(),
});

/** Смена статуса: меняются только status и notes. */
export const updateRequestStatusSchema = z.object({
  status: requestStatus,
  notes: z.string().max(2000, "Notes too long").optional(),
});

export type CreateRequestInput = z.infer<typeof createRequestSchema>;
export type UpdateRequestStatusInput = z.infer<typeof updateRequestStatusSchema>;

const REQUESTS_LIMIT_MAX = 100;

/** Страница списка заявок (BE-157). Старые APK параметров не шлют и получают `limit` по умолчанию. */
export const requestListQuerySchema = z.object({
  limit: integerParam(1, REQUESTS_LIMIT_MAX).default(REQUESTS_LIMIT_MAX),
  offset: integerParam(0, OFFSET_MAX).default(0),
});
export type RequestListQuery = z.infer<typeof requestListQuerySchema>;

/** `:id` заявки — UUID. */
export const requestIdParamsSchema = z.object({
  id: z.guid("Invalid request id"),
});

/**
 * Изменение заявки администратором (`PATCH /admin/requests/:id`): статус, приоритет,
 * исполнитель, заметка. Хотя бы одно поле; лишние поля (creatorId, type и т. п.) → 400.
 */
export const adminUpdateRequestSchema = z
  .object({
    status: requestStatus.optional(),
    priority: requestPriority.optional(),
    assigneeId: z.guid("Invalid assignee id").nullable().optional(),
    notes: z.string().max(2000, "Notes too long").nullable().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, { message: "Nothing to update" });

export type AdminUpdateRequestInput = z.infer<typeof adminUpdateRequestSchema>;
