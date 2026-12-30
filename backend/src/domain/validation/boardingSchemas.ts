import { z } from "zod";
import { moscowDateKey, parseSchoolMoment } from "../../shared/utils/moscowTime";
import { leavePeriod } from "../entities/WeekendLeaveRequest";

/** Длина колонок departure_date / return_date (VARCHAR(50)) в 027_CreateHouseAndBoardingTables.sql. */
const DATE_MAX_LENGTH = 50;

/**
 * Строгий ISO, без смещения — МСК (BE-154); в БД строка хранится как прислана.
 * Без `.trim()`: длину проверяем по исходной строке, лишние пробелы не должны её скрывать.
 */
const leaveDate = (field: string) =>
  z
    .string()
    .min(1, `${field} is required`)
    .max(DATE_MAX_LENGTH, `${field} too long`)
    .refine((value) => parseSchoolMoment(value) !== undefined, `${field} must be a valid date`);

/**
 * Тело `POST /boarding/check-in`. Мобильный клиент шлёт null в пустых полях.
 * `.strict()`: ученика, время и статус отметки задаёт сервер.
 */
export const boardingCheckInSchema = z
  .object({
    notes: z.string().max(500, "Notes too long").nullish(),
    latitude: z.number().min(-90).max(90).nullish(),
    longitude: z.number().min(-180).max(180).nullish(),
  })
  .strict();

/** Тело `POST /boarding/leave-request`. Статус (PENDING) и ученика задаёт сервер. */
export const createLeaveRequestSchema = z
  .object({
    departureDate: leaveDate("departureDate"),
    returnDate: leaveDate("returnDate"),
    transportType: z.enum(["SHUTTLE", "PARENTS", "INDEPENDENT"]),
    guardianConfirmed: z.boolean().optional(),
  })
  .strict()
  .refine(
    (body) => {
      const { start, end } = leavePeriod(body.departureDate, body.returnDate);
      return start < end;
    },
    { message: "returnDate must be after departureDate", path: ["returnDate"] }
  );

/** Тело `PATCH /boarding/admin/leave-requests/:id/status`. */
export const updateLeaveRequestStatusSchema = z
  .object({
    status: z.enum(["APPROVED", "REJECTED"]),
  })
  .strict();

/** Query `GET /boarding/admin/leave-requests`: по умолчанию — PENDING и решённые за 30 дней (BE-81). */
export const leaveRequestsQuerySchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
  days: z.coerce.number().int().min(1).max(365).default(30),
  limit: z.coerce.number().int().min(1).max(100).default(100),
});
export type LeaveRequestsQuery = z.infer<typeof leaveRequestsQuerySchema>;

/** Query `GET /boarding/my-leave-requests`. `.strict()`: чей список отдать, решает токен, а не параметр (BE-306). */
export const myLeaveRequestsQuerySchema = z
  .object({ limit: z.coerce.number().int().min(1).max(50).default(20) })
  .strict();
export type MyLeaveRequestsQuery = z.infer<typeof myLeaveRequestsQuerySchema>;

/** `:id` заявки на выезд — UUID (z.guid: любой UUID, который примет Postgres). */
export const leaveRequestIdParamsSchema = z.object({
  id: z.guid("Invalid leave request id"),
});

/** Тело `POST /boarding/admin/departures`. Время и автора задаёт сервер. */
export const departureMarkSchema = z
  .object({
    studentId: z.guid("Invalid student id"),
    departed: z.boolean(),
  })
  .strict();

const MAX_HISTORY_DAYS = 366;

/** Год ограничен: за 9999-12-31 следующий день уже не дата. */
const historyDay = z.iso.date().refine((day) => day >= "2000-01-01" && day < "2100-01-01", "Year is out of range");

const historyFilters = {
  from: historyDay.optional(),
  to: historyDay.optional(),
  group: z.string().min(1).max(50).optional(),
};

const periodIsValid = ({ from, to }: { from?: string; to?: string }) => {
  // Без `from` период — 30 дней до `to`; без `to` — по сегодня
  if (!from) return true;
  const days = (Date.parse(to ?? moscowDateKey(new Date())) - Date.parse(from)) / 86_400_000;
  return days >= 0 && days < MAX_HISTORY_DAYS;
};
const PERIOD_MESSAGE = { message: `to must not be before from, period is at most ${MAX_HISTORY_DAYS} days`, path: ["to"] };

/** Query `GET /boarding/admin/departures`. */
export const departureHistoryQuerySchema = z
  .object({ ...historyFilters, limit: z.coerce.number().int().min(1).max(1000).default(200) })
  .refine(periodIsValid, PERIOD_MESSAGE);

/** Query `GET /boarding/admin/departures/export`. */
export const departureExportQuerySchema = z
  .object({ ...historyFilters, lang: z.enum(["ru", "en"]).default("ru") })
  .refine(periodIsValid, PERIOD_MESSAGE);
export type DepartureExportQuery = z.infer<typeof departureExportQuerySchema>;
