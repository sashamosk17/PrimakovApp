import { z } from "zod";
import { integerParam, OFFSET_MAX } from "./paginationSchemas";

const NOTIFICATIONS_LIMIT_DEFAULT = 50;
const NOTIFICATIONS_LIMIT_MAX = 100;

export const notificationListQuerySchema = z.object({
  limit: integerParam(1, NOTIFICATIONS_LIMIT_MAX).default(NOTIFICATIONS_LIMIT_DEFAULT),
  offset: integerParam(0, OFFSET_MAX).default(0),
});
export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;

export const notificationIdParamsSchema = z.object({
  notificationId: z.guid("Invalid notification id"),
});
