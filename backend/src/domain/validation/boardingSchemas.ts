import { z } from "zod";

/** Длина колонок departure_date / return_date (VARCHAR(50)) в 027_CreateHouseAndBoardingTables.sql. */
const DATE_MAX_LENGTH = 50;

/**
 * Без `.trim()`: `validate` не подменяет `req.body` результатом разбора, и в БД уходит
 * исходная строка — длину проверяем по ней, иначе строка с пробелами даст 500 на VARCHAR(50).
 */
const leaveDate = (field: string) =>
  z
    .string()
    .min(1, `${field} is required`)
    .max(DATE_MAX_LENGTH, `${field} too long`)
    .refine((value) => !Number.isNaN(Date.parse(value)), `${field} must be a valid date`);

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
  .refine((body) => Date.parse(body.returnDate) >= Date.parse(body.departureDate), {
    message: "returnDate must not be before departureDate",
    path: ["returnDate"],
  });

/** Тело `PATCH /boarding/admin/leave-requests/:id/status`. */
export const updateLeaveRequestStatusSchema = z
  .object({
    status: z.enum(["APPROVED", "REJECTED"]),
  })
  .strict();

/** `:id` заявки на выезд — UUID (z.guid: любой UUID, который примет Postgres). */
export const leaveRequestIdParamsSchema = z.object({
  id: z.guid("Invalid leave request id"),
});
