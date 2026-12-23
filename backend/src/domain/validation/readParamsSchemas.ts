import { z } from "zod";
import { calendarDate } from "./calendarDate";

/** Параметры чтений (BE-145): неверные отклоняются с 400 до обращения к хранилищу. */

const FLOOR_MAX = 2_147_483_647;

/** Меню и расписание класса на дату: `/:date`, `/:groupId/:date`. */
export const dateParamsSchema = z.object({ date: calendarDate });

export const userScheduleParamsSchema = z.object({ userId: z.guid("Invalid user id"), date: calendarDate });

export const profileParamsSchema = z.object({ id: z.guid("Invalid user id") });

/** Пустая дата — очищенное поле в админке — то же, что её отсутствие. */
export const profileQuerySchema = z.object({ date: z.literal("").or(calendarDate).optional() });

/** Этаж — целое, помещающееся в колонку INTEGER; `1abc` не читается как 1. */
export const floorParamsSchema = z.object({
  floor: z
    .string()
    .regex(/^-?\d{1,10}$/, "Invalid floor number")
    .refine((value) => Math.abs(Number(value)) <= FLOOR_MAX, "Invalid floor number"),
});
