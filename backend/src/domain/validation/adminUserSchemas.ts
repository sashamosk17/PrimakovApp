import { z } from "zod";
import { birthDateSchema, phoneSchema, roleSchema, telegramSchema } from "./userSchemas";

/** Отчество необязательно: `null` и `""` означают, что его нет (BE-304). */
const middleNameSchema = z
  .string()
  .trim()
  .max(100)
  .transform((value) => value || null)
  .nullish();

/** Учётка, выдаваемая администрацией. Пароль не принимается — временный генерирует сервер (ACC-01). */
export const createUserSchema = z.object({
  email: z.string().email().max(254),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  middleName: middleNameSchema,
  role: roleSchema,
  isActive: z.boolean().optional(),
  isBoarding: z.boolean().optional(),
});

/**
 * Пакетная выдача: строки проверяются по одной в use case (ошибки — в errors[]).
 * Лимит 200 строк — чтобы импорт с bcrypt успел до таймаута прокси и пароли не потерялись.
 */
export const IMPORT_MAX_ROWS = 200;
export const importUsersSchema = z.object({
  users: z.array(z.unknown()).min(1).max(IMPORT_MAX_ROWS),
});

export type CreateUserRow = z.infer<typeof createUserSchema>;

/** `""` очищает контакт так же, как `null`. */
const emptyToNull = (value: string): string | null => value || null;

/**
 * Изменение учётки админом (PUT/PATCH /admin/users/:id); пределы — по VARCHAR в `users` (email — 254 по RFC 5321).
 * `null` в контактных полях очищает их — так шлёт admin-web (`EditUserModal.tsx`).
 * Формат телефона и telegram — как в `updateProfileSchema` (BE-185).
 * Лишние поля и пустое тело → 400 (BE-93).
 */
export const updateUserSchema = z
  .object({
    email: z.string().email().max(254).optional(),
    firstName: z.string().min(1).max(100).optional(),
    lastName: z.string().min(1).max(100).optional(),
    middleName: middleNameSchema,
    role: roleSchema.optional(),
    groupName: z.string().max(50).optional(),
    isActive: z.boolean().optional(),
    isBoarding: z.boolean().optional(),
    birthDate: birthDateSchema.nullish(),
    phone: phoneSchema.transform(emptyToNull).nullish(),
    telegram: telegramSchema.transform(emptyToNull).nullish(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, { message: "Nothing to update" });

/** Блокировка/разблокировка: только `isActive`, лишние поля (role и т. п.) → 400. */
export const updateUserStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();
