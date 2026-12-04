import { z } from "zod";

const requestType = z.enum(["IT", "MAINTENANCE", "CLEANING"]);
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
