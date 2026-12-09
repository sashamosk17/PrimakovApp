import { z } from "zod";

/** Верхняя граница начисления за раз — как `max` поля баллов в admin-web (`HousesView.tsx`). */
export const MAX_HOUSE_POINTS = 500;

/**
 * Тело `POST /houses/award`. Значения Дома и категории — как CHECK в
 * 027_CreateHouseAndBoardingTables.sql. `.strict()`: начислившего и время задаёт сервер.
 * Мобильный клиент шлёт `studentId: null`, если ученик не выбран.
 */
export const awardHousePointsSchema = z
  .object({
    house: z.enum(["NORTH", "SOUTH", "EAST", "WEST"]),
    points: z.number().int("points must be an integer").min(1).max(MAX_HOUSE_POINTS),
    category: z.enum(["ACADEMIC", "OLYMPIAD", "SPORTS", "CHARITY", "CULTURE"]),
    reason: z
      .string()
      .max(500, "reason too long")
      .refine((value) => value.trim().length > 0, "reason is required"),
    studentId: z.guid("Invalid studentId").nullish(),
  })
  .strict();
