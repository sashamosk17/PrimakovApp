import { z } from "zod";
import { calendarDate } from "./calendarDate";
import { normalizeName } from "../../infrastructure/database/normalizedName";
import { moscowDateKey } from "../../shared/utils/moscowTime";

/**
 * Схемы контента админки (BE-31): у каждой строки и массива есть верхний предел.
 * Для VARCHAR предел равен длине колонки в миграциях, для TEXT — разумный потолок.
 * Числа неотрицательны и помещаются в тип колонки (BE-92).
 */

const URL_MAX = 2048;
const INTEGER_MAX = 2147483647;
const DECIMAL_5_2_MAX = 999.99;
const DECIMAL_10_2_MAX = 99999999.99;

/** Колонка INTEGER. */
export const integerColumn = z.number().int().min(0).max(INTEGER_MAX);
/** Граммы БЖУ — колонка DECIMAL(5,2). */
export const nutrientGrams = z.number().min(0).max(DECIMAL_5_2_MAX);

/** Цена — колонка DECIMAL(10,2). */
export const priceColumn = z.number().min(0).max(DECIMAL_10_2_MAX);

/** Ссылки на изображения — только https (никаких javascript:, data:, http:). */
export const httpsUrl = z
  .string()
  .max(URL_MAX)
  .url()
  .refine((value) => value.startsWith("https://"), { message: "Only https URLs are allowed" });

export const moderateRatingSchema = z.object({
  status: z.enum(["APPROVED", "HIDDEN", "PENDING"]),
});

const audienceRoles = z.array(z.enum(["STUDENT", "TEACHER", "STAFF", "ADMIN", "SUPERADMIN"])).max(5);
const audienceClasses = z
  .array(z.string().trim().max(50).refine((name) => normalizeName(name) !== "", "Class name is empty"))
  .max(100);

const announcementFields = z.object({
  title: z.string().min(1).max(255),
  category: z.string().min(1).max(100),
  content: z.string().min(1).max(20000),
  description: z.string().max(5000).optional(),
  imageUrl: httpsUrl.optional(),
  /** Пусто или null — перевода нет. */
  titleEn: z.string().max(255).nullable().optional(),
  contentEn: z.string().max(20000).nullable().optional(),
  audienceRoles: audienceRoles.optional(),
  audienceClasses: audienceClasses.optional(),
  /** null — без срока. */
  expiresOn: calendarDate.nullable().optional(),
});

/** Новое объявление с прошедшим сроком никто бы не увидел: это опечатка в дате. */
export const createAnnouncementSchema = announcementFields.refine(
  (body) => !body.expiresOn || body.expiresOn >= moscowDateKey(new Date()),
  { message: "Expiry date is in the past", path: ["expiresOn"] }
);

/** Лишние поля и пустое тело → 400 (BE-93). */
export const updateAnnouncementSchema = announcementFields
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, { message: "Nothing to update" });

export const createSubjectSchema = z.object({
  name: z.string().min(1).max(150),
  description: z.string().max(2000).optional(),
});

export const assignTeacherSubjectSchema = z.object({
  subjectId: z.string().uuid(),
});

export const substituteTeacherSchema = z.object({
  newTeacherId: z.guid(),
  comment: z.string().max(1000).optional(),
  // пустая строка — «найти расписание по уроку» (админка может прислать её)
  scheduleId: z.union([z.guid(), z.literal("")]).optional(),
});

export const createScheduleSchema = z.object({
  groupId: z.string().min(1).max(50),
  date: calendarDate,
});

const HOMEWORK_MAX_LENGTH = 5000;

export const addLessonSchema = z.object({
  scheduleId: z.guid(),
  subject: z.string().min(1).max(255),
  teacherId: z.guid(),
  startTime: z.string().min(3).max(10),
  endTime: z.string().min(3).max(10),
  // Пробел в номере увёл бы урок из расписания кабинета
  roomNumber: z.string().trim().min(1).max(50),
  building: z.string().trim().max(100).optional(),
  floor: integerColumn.optional(),
  hasHomework: z.boolean().optional(),
  homeworkDescription: z.string().max(HOMEWORK_MAX_LENGTH).optional(),
});

/** null или пустая строка — убрать ДЗ (BE-256). */
export const updateLessonHomeworkSchema = z.strictObject({
  homeworkDescription: z.string().max(HOMEWORK_MAX_LENGTH).nullable(),
});

export const createCanteenMenuSchema = z.object({
  id: z.guid().optional(),
  date: calendarDate,
  mealType: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]),
  isActive: z.boolean().optional(),
});

/** Пункт меню: одна схема для создания и изменения (раньше были две одинаковые копии). */
export const canteenMenuItemSchema = z.object({
  menuId: z.guid(),
  name: z.string().min(1).max(255),
  description: z.string().max(2000).optional(),
  category: z.string().max(50).optional(),
  calories: integerColumn.optional(),
  protein: nutrientGrams.optional(),
  carbs: nutrientGrams.optional(),
  fat: nutrientGrams.optional(),
  weight: integerColumn.optional(),
  price: priceColumn.optional(),
  imageUrl: httpsUrl.optional(),
  isVegetarian: z.boolean().optional(),
  isVegan: z.boolean().optional(),
  allergens: z.array(z.string().max(100)).max(30).optional(),
  displayOrder: integerColumn.optional(),
});

/** `YYYY-MM-DD`, существующая дата и понедельник; `new Date` от такой строки — UTC-полночь. */
export const weekStartDate = z.iso
  .date("Week start must be a valid date in YYYY-MM-DD format")
  .refine((value) => new Date(value).getUTCDay() === 1, "Week start must be a Monday");

export const copyWeekMenuSchema = z
  .object({
    fromWeekStart: weekStartDate,
    toWeekStart: weekStartDate,
  })
  .refine((body) => body.fromWeekStart !== body.toWeekStart, {
    message: "Source and target weeks must differ",
    path: ["toWeekStart"],
  });
