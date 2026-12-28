import { z } from "zod";

const TEXT_MAX = 500;
const AUTHOR_MAX = 120;

/** Необязательное поле: пустая строка — значения нет. */
const optional = (max: number) => z.string().trim().max(max).nullish().transform((value) => value || null);

/** Тело `POST /quotes` и `PUT /quotes/:id` (правка заменяет цитату целиком). Пустое необязательное поле — не указано. */
export const quoteSchema = z
  .object({
    text: z.string().trim().min(1, "text is required").max(TEXT_MAX),
    textEn: optional(TEXT_MAX),
    author: optional(AUTHOR_MAX),
    authorEn: optional(AUTHOR_MAX),
  })
  .strict();

export const quoteIdParamsSchema = z.object({ id: z.guid("Invalid quote id") });
