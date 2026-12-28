import { z } from "zod";
import { weekStartDate } from "./adminContentSchemas";
import { pathId } from "./adminParamsSchemas";

const MAX_WEEKS_PER_PAGE = 26;

const planItems = z
  .array(
    z.strictObject({
      day: z.number().int().min(1).max(7),
      mealType: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]),
      dishId: z.guid(),
    })
  )
  .max(500)
  .refine(
    (items) => new Set(items.map(({ day, mealType, dishId }) => `${day} ${mealType} ${dishId}`)).size === items.length,
    "The same dish is repeated within one meal"
  );

export const menuPresetSchema = z.strictObject({ name: z.string().trim().min(1).max(100), items: planItems });
export const canteenWeekSchema = z.strictObject({ items: planItems });
export const presetIdParamsSchema = z.object({ id: pathId("menu preset") });
export const weekStartParamsSchema = z.object({ weekStart: weekStartDate });
export const canteenWeeksQuerySchema = z.strictObject({
  from: weekStartDate,
  count: z.coerce.number().int().min(1).max(MAX_WEEKS_PER_PAGE).default(6),
});
export const assignPresetsSchema = z
  .strictObject({
    from: weekStartDate,
    to: weekStartDate,
    presetIds: z.array(z.guid()).min(1).max(20),
    overwrite: z.boolean().default(false),
  })
  .refine(({ from, to }) => from <= to, { message: "The period ends before it starts", path: ["to"] });
