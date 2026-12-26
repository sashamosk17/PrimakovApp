import { z } from "zod";
import { httpsUrl } from "./adminContentSchemas";

/** Колонка `stories.title` — VARCHAR(255). */
const TITLE_MAX = 255;
const DESCRIPTION_MAX = 5000;
const LINK_TEXT_MAX = 255;
const EXPIRES_IN_DAYS_MAX = 30;

const nullToEmpty = (value: string | null | undefined): string | undefined => (value === null ? "" : value);

/** Только https: приложение открывает ссылку без проверки, а картинку и музыку по http блокирует CSP. Пусто и `null` — без ссылки. */
const optionalHttpsUrl = (field: string) =>
  z.union([z.literal(""), httpsUrl], `${field} must be an https URL`).nullish().transform(nullToEmpty);

/** Тело `POST /stories`. Автора и даты задаёт сервер, лишние поля → 400 (BE-99, BE-159). */
export const createStorySchema = z
  .object({
    title: z.string().trim().min(1, "title is required").max(TITLE_MAX),
    description: z.string().trim().min(1, "description is required").max(DESCRIPTION_MAX),
    imageUrl: optionalHttpsUrl("imageUrl"),
    videoUrl: optionalHttpsUrl("videoUrl"),
    musicUrl: optionalHttpsUrl("musicUrl"),
    linkUrl: optionalHttpsUrl("linkUrl"),
    linkText: z.string().max(LINK_TEXT_MAX).nullish().transform(nullToEmpty),
    expiresInDays: z.number().int().min(1).max(EXPIRES_IN_DAYS_MAX).optional(),
  })
  .strict();

/** `:storyId` — UUID (z.guid: любой UUID, который примет Postgres). */
export const storyIdParamsSchema = z.object({ storyId: z.guid("Invalid story id") });

/** Тело `PUT /stories/:storyId`: отсутствующее поле не меняется. */
export const updateStorySchema = createStorySchema.partial();
