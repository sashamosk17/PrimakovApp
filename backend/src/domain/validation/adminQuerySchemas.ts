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

/** Год ограничен: за 9999-12-31 следующий день уже не дата. */
const auditDay = z.iso.date().refine((day) => day >= "2000-01-01" && day < "2100-01-01", "Year is out of range");

const auditFilters = {
  entity: z.string().max(100).optional(),
  action: z.string().max(100).optional(),
  userId: z.guid("Invalid user id").optional(),
  /** Московские дни, оба включительно. */
  from: auditDay.optional(),
  to: auditDay.optional(),
  lang: z.enum(["ru", "en"]).default("ru"),
};

const periodIsValid = ({ from, to }: { from?: string; to?: string }) => !from || !to || from <= to;
const PERIOD_MESSAGE = { message: "to must not be before from", path: ["to"] };

export const auditLogsQuerySchema = z
  .object({
    ...auditFilters,
    limit: integerParam(1, AUDIT_LIMIT_MAX).default(50),
    offset: integerParam(0, OFFSET_MAX).default(0),
  })
  .refine(periodIsValid, PERIOD_MESSAGE);
export type AuditLogsQuery = z.infer<typeof auditLogsQuerySchema>;

export const auditExportQuerySchema = z.object(auditFilters).refine(periodIsValid, PERIOD_MESSAGE);
export type AuditExportQuery = z.infer<typeof auditExportQuerySchema>;

export const auditFilterOptionsQuerySchema = z.object({ lang: auditFilters.lang });
