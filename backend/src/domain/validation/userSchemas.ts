import { z } from "zod";

/** Как проверка в `UpdateProfileUseCase` (data URL фото хранится в `avatar_url TEXT`). */
export const MAX_AVATAR_URL_LENGTH = 200_000;

const DATA_IMAGE_PREFIX = /^data:image\/[a-z0-9][a-z0-9.+-]*[;,]/i;
const HTTP_URL = /^https?:\/\/\S+$/i;

/**
 * Фото открывают чужие клиенты, поэтому `javascript:`, `file:` и прочие схемы
 * отклоняются. `""` — удаление фото.
 */
function isAllowedAvatarUrl(value: string): boolean {
  if (value === "" || DATA_IMAGE_PREFIX.test(value)) return true;
  return HTTP_URL.test(value) && URL.canParse(value);
}

const personName =(field: string) =>
  z
    .string()
    .max(50, `${field} too long`)
    .refine((value) => value.trim().length > 0, `${field} cannot be empty`);

/** Год `0000` Postgres не принимает (500), более ранние даты рождения — опечатка. */
export const MIN_BIRTH_YEAR = 1900;

/** `YYYY-MM-DD` и существующая дата — колонка `birth_date DATE`. */
export const birthDateSchema = z
  .iso.date("birthDate must be a valid date in YYYY-MM-DD format")
  .refine((value) => Number(value.slice(0, 4)) >= MIN_BIRTH_YEAR, `birthDate must be ${MIN_BIRTH_YEAR} or later`);

/**
 * Тело `PUT /users/me`. `.strict()` — только поля профиля, которые пользователь
 * меняет сам: роль, email, статус, Дом, пансион и комната задаются администратором.
 * Длины — как колонки в 025_AddUserProfileFields.sql. Flutter шлёт `avatarUrl: ""`,
 * чтобы удалить фото; `null` пропускается, как и раньше в use case.
 */
export const updateProfileSchema = z
  .object({
    firstName: personName("firstName").optional(),
    lastName: personName("lastName").optional(),
    avatarUrl: z
      .string()
      .max(MAX_AVATAR_URL_LENGTH, "avatarUrl too large")
      .refine(isAllowedAvatarUrl, "avatarUrl must be an http(s) URL or a data:image/* URL")
      .nullish(),
    twoFactorEnabled: z.boolean().optional(),
    birthDate: birthDateSchema.optional(),
    phone: z.string().max(50, "phone too long").optional(),
    telegram: z.string().max(100, "telegram too long").optional(),
  })
  .strict();

/** Тело `PUT /users/me/notifications` — как `NotificationSettings.toJson` во Flutter. */
export const updateNotificationSettingsSchema = z
  .object({
    pushEnabled: z.boolean().optional(),
    deadlineNotifications: z.boolean().optional(),
    scheduleNotifications: z.boolean().optional(),
    announcementNotifications: z.boolean().optional(),
  })
  .strict();
