import { z } from "zod";
import { httpsUrl, integerColumn, nutrientGrams, priceColumn } from "./adminContentSchemas";

/** Пусто и не передано — null. */
const optionalText = (max: number) =>
  z.string().trim().max(max).nullish().transform((value) => value || null);
const orNull = <T extends z.ZodType>(schema: T) => schema.nullish().transform((value) => value ?? null);

/** Блюдо меняется целиком: не переданное поле становится пустым. Лишние поля → 400. */
export const dishSchema = z.strictObject({
  name: z.string().trim().min(1).max(255),
  nameEn: optionalText(255),
  description: optionalText(2000),
  descriptionEn: optionalText(2000),
  category: optionalText(50),
  calories: orNull(integerColumn),
  protein: orNull(nutrientGrams),
  carbs: orNull(nutrientGrams),
  fat: orNull(nutrientGrams),
  weight: orNull(integerColumn),
  price: orNull(priceColumn),
  imageUrl: orNull(httpsUrl),
  isVegetarian: z.boolean().default(false),
  isVegan: z.boolean().default(false),
  allergens: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
});
