import { z } from "zod";

/**
 * Календарный день: строго `YYYY-MM-DD` и существующая дата (`2026-02-30` не превращается в 2 марта).
 * Года 0000 в Postgres нет: такая дата дала бы ошибку БД, то есть 500 вместо 400.
 */
export const calendarDate = z.iso
  .date("Date must be a valid date in YYYY-MM-DD format")
  .refine((value) => !value.startsWith("0000"), "Date must be a valid date in YYYY-MM-DD format");
