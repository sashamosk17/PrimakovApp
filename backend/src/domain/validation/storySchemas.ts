import { z } from "zod";
import { httpsUrl } from "./adminContentSchemas";

/**
 * Тело `POST /stories` и `PUT /stories/:storyId`: картинка — только https, остальное блокирует CSP (BE-99).
 * Пустая строка и `null` — без картинки. Остальные поля схема пока пропускает без проверки (BE-159).
 */
export const storyBodySchema = z.looseObject({
  imageUrl: z
    .union([z.literal(""), httpsUrl], "imageUrl must be an https URL")
    .nullish()
    .transform((value) => (value === null ? "" : value)),
});
