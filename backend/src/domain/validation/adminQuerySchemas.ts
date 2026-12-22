import { z } from "zod";
import { integerParam, OFFSET_MAX } from "./paginationSchemas";
import { roleSchema } from "./userSchemas";

/** Query списков админки (BE-146). */

/** Админка загружает одним запросом до 500 учёток, чтобы показать имена в расписании и отзывах. */
const USERS_LIMIT_MAX = 500;
const AUDIT_LIMIT_MAX = 200;

export const adminUsersQuerySchema = z.object({
  page: integerParam(1, OFFSET_MAX).default(1),
  limit: integerParam(1, USERS_LIMIT_MAX).default(20),
  search: z.string().max(255).optional(),
  role: roleSchema.optional(),
  isActive: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
});
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;

export const auditLogsQuerySchema = z.object({
  limit: integerParam(1, AUDIT_LIMIT_MAX).default(50),
  offset: integerParam(0, OFFSET_MAX).default(0),
  entity: z.string().max(100).optional(),
  action: z.string().max(100).optional(),
  userId: z.guid("Invalid user id").optional(),
});
export type AuditLogsQuery = z.infer<typeof auditLogsQuerySchema>;
