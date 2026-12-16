import { z } from "zod";

/** Пределы оценки совпадают с CHECK (value >= 1 AND value <= 5) в 004_CreateRatingsTable.sql. */
export const RATING_MIN = 1;
export const RATING_MAX = 5;

/**
 * Тело `POST /ratings`. `.strict()`: автор (userId), статус модерации, id и ipHash
 * задаёт сервер, клиент их передать не может.
 */
export const rateTeacherSchema = z
  .object({
    // UUID: иначе поиск учителя на Postgres падает с ошибкой типа
    teacherId: z.guid("teacherId must be a UUID"),
    rate: z.number().int("rate must be an integer").min(RATING_MIN).max(RATING_MAX),
    comment: z.string().max(2000, "Comment too long").optional(),
  })
  .strict();

export type RateTeacherInput = z.infer<typeof rateTeacherSchema>;
