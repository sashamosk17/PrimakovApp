import { z } from "zod";

export const roleSchema = z.enum(["STUDENT", "TEACHER", "STAFF", "ADMIN", "SUPERADMIN"]);

/** Query `GET /users/directory`: проверяется только роль, остальные параметры приводит контроллер (BE-125). */
export const directoryQuerySchema = z.looseObject({ role: roleSchema.optional() });

/** Как проверка в `UpdateProfileUseCase` (data URL фото хранится в `avatar_url TEXT`). */
export const MAX_AVATAR_URL_LENGTH = 200_000;

/** Растровые форматы; SVG запрещён — в нём бывают скрипты и внешние ссылки. */
const DATA_IMAGE = /^data:image\/(?:png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/;

/**
 * Фото открывают чужие клиенты: внешняя ссылка выдала бы её владельцу IP и время просмотра,
 * поэтому разрешена только сама картинка (BE-184). `""` — удаление фото.
 */
export function isAllowedAvatarUrl(value: string): boolean {
  if (value === "") return true;
  const base64 = DATA_IMAGE.exec(value)?.[1];
  return base64 !== undefined && base64.length % 4 === 0;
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

/** Цифры, пробелы, скобки, точки и дефисы; "+" — только в начале. */
const PHONE_CHARS = /^\+?[\d ().-]+$/;
/** Верхняя граница — E.164. */
const PHONE_MIN_DIGITS = 7;
const PHONE_MAX_DIGITS = 15;

function isPhone(value: string): boolean {
  const digits = value.replace(/\D/g, "").length;
  return PHONE_CHARS.test(value) && digits >= PHONE_MIN_DIGITS && digits <= PHONE_MAX_DIGITS;
}

/**
 * Ник, а не ссылка: клиент подставляет его в "https://t.me/<ник>". Точка, дефис и "+" в нике
 * Telegram невозможны, но разрешены: установленные APK и миграции 025/029 берут ник из
 * email ("@ivan.petrov"), и строгая проверка не дала бы таким пользователям сохранить профиль.
 */
const TELEGRAM_HANDLE = /^@?[A-Za-z0-9_][A-Za-z0-9_.+-]*$/;

/** Контакт; `""` — очистить (так шлёт Flutter). */
const contactSchema = (field: string, maxLength: number, isValid: (value: string) => boolean) =>
  z
    .string()
    .max(maxLength, `${field} too long`)
    .trim()
    .refine((value) => value === "" || isValid(value), `${field} has invalid format`);

/** Общие для профиля и админки (BE-185). */
export const phoneSchema = contactSchema("phone", 50, isPhone);
export const telegramSchema = contactSchema("telegram", 100, (value) => TELEGRAM_HANDLE.test(value));

/**
 * Тело `PUT /users/me`. `.strict()` — только поля профиля, которые пользователь
 * меняет сам: роль, email, статус, Дом, пансион и комната задаются администратором.
 * Длины — как колонки в 025_AddUserProfileFields.sql. Flutter шлёт `avatarUrl: ""`,
 * чтобы удалить фото; `""` и `null` так же очищают `birthDate`, `phone` и `telegram` (BE-87).
 */
export const updateProfileSchema = z
  .object({
    firstName: personName("firstName").optional(),
    lastName: personName("lastName").optional(),
    avatarUrl: z
      .string()
      .max(MAX_AVATAR_URL_LENGTH, "avatarUrl too large")
      .refine(isAllowedAvatarUrl, "avatarUrl must be a base64 data:image (png, jpeg, webp, gif) URL")
      .nullish(),
    twoFactorEnabled: z.boolean().optional(),
    birthDate: z.union([z.literal(""), birthDateSchema]).nullish(),
    phone: phoneSchema.nullish(),
    telegram: telegramSchema.nullish(),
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
