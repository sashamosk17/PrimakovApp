import { z } from "zod";

const TEXT_MAX = 500;
const AUTHOR_MAX = 120;

/** Тело `POST /quotes` и `PUT /quotes/:id` (правка заменяет цитату целиком). Пустой автор — не указан. */
export const quoteSchema = z
  .object({
    text: z.string().trim().min(1, "text is required").max(TEXT_MAX),
    author: z.string().trim().max(AUTHOR_MAX).nullish().transform((value) => value || null),
  })
  .strict();

export const quoteIdParamsSchema = z.object({ id: z.guid("Invalid quote id") });
