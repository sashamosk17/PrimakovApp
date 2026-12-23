import { z } from "zod";
import { parseSchoolMoment } from "../../shared/utils/moscowTime";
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

/** `:id` заявки на выезд — UUID (z.guid: любой UUID, который примет Postgres). */
export const leaveRequestIdParamsSchema = z.object({
  id: z.guid("Invalid leave request id"),
});
