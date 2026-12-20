import { z } from "zod";

/**
 * Схемы контента админки (BE-31): у каждой строки и массива есть верхний предел.
 * Для VARCHAR предел равен длине колонки в миграциях, для TEXT — разумный потолок.
 */

const ID_MAX = 100;
const URL_MAX = 2048;

/** Ссылки на изображения — только https (никаких javascript:, data:, http:). */
const httpsUrl = z
  .string()
  .max(URL_MAX)
  .url()
  .refine((value) => value.startsWith("https://"), { message: "Only https URLs are allowed" });

/** Идентификаторы контента в пути маршрутов админки — UUID (BE-90; z.guid: любой UUID, который примет Postgres). */
export const contentIdParamsSchema = z.object({ id: z.guid("Invalid id") });
export const teacherIdParamsSchema = z.object({ teacherId: z.guid("Invalid teacher id") });
export const teacherSubjectParamsSchema = teacherIdParamsSchema.extend({ subjectId: z.guid("Invalid subject id") });
export const scheduleLessonParamsSchema = z.object({
  scheduleId: z.guid("Invalid schedule id"),
  lessonId: z.guid("Invalid lesson id"),
});

export const moderateRatingSchema = z.object({
  status: z.enum(["APPROVED", "HIDDEN", "PENDING"]),
});

export const createAnnouncementSchema = z.object({
  title: z.string().min(1).max(255),
  category: z.string().min(1).max(100),
  content: z.string().min(1).max(20000),
  description: z.string().max(5000).optional(),
  imageUrl: httpsUrl.optional(),
});

export const updateAnnouncementSchema = createAnnouncementSchema.partial();

export const createSubjectSchema = z.object({
  name: z.string().min(1).max(150),
  description: z.string().max(2000).optional(),
});

export const assignTeacherSubjectSchema = z.object({
  subjectId: z.string().uuid(),
});

export const substituteTeacherSchema = z.object({
  newTeacherId: z.string().min(1).max(ID_MAX),
  comment: z.string().max(1000).optional(),
  scheduleId: z.string().max(ID_MAX).optional(),
});

export const createScheduleSchema = z.object({
  groupId: z.string().min(1).max(50),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const addLessonSchema = z.object({
  scheduleId: z.string().min(1).max(ID_MAX),
  subject: z.string().min(1).max(255),
  teacherId: z.string().min(1).max(ID_MAX),
  startTime: z.string().min(3).max(10),
  endTime: z.string().min(3).max(10),
  roomNumber: z.string().min(1).max(50),
  building: z.string().max(100).optional(),
  floor: z.number().optional(),
  hasHomework: z.boolean().optional(),
  homeworkDescription: z.string().max(5000).optional(),
});

export const createCanteenMenuSchema = z.object({
  id: z.string().max(ID_MAX).optional(),
  date: z.string().min(1).max(50),
  mealType: z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]),
  isActive: z.boolean().optional(),
});

/** Пункт меню: одна схема для создания и изменения (раньше были две одинаковые копии). */
export const canteenMenuItemSchema = z.object({
  menuId: z.string().min(1).max(ID_MAX),
  name: z.string().min(1).max(255),
  description: z.string().max(2000).optional(),
  category: z.string().max(50).optional(),
  calories: z.number().optional(),
  protein: z.number().optional(),
  carbs: z.number().optional(),
  fat: z.number().optional(),
  weight: z.number().optional(),
  price: z.number().optional(),
  imageUrl: httpsUrl.optional(),
  isVegetarian: z.boolean().optional(),
  isVegan: z.boolean().optional(),
  allergens: z.array(z.string().max(100)).max(30).optional(),
  displayOrder: z.number().optional(),
});

export const copyWeekMenuSchema = z.object({
  fromWeekStart: z.string().min(1).max(50),
  toWeekStart: z.string().min(1).max(50),
});
