import { z } from "zod";

/**
 * Параметры пути админки (BE-90). Все id в базе — UUID, иначе Postgres отвечает ошибкой 22P02.
 * `z.guid`, а не `z.uuid`: подходит любой UUID, который примет Postgres.
 */
export const pathId = (entity: string) => z.guid(`Invalid ${entity} id`);

export const userIdParamsSchema = z.object({ id: pathId("user") });
export const ratingIdParamsSchema = z.object({ id: pathId("rating") });
export const subjectIdParamsSchema = z.object({ id: pathId("subject") });
export const announcementIdParamsSchema = z.object({ id: pathId("announcement") });
export const dishIdParamsSchema = z.object({ id: pathId("dish") });
export const canteenItemIdParamsSchema = z.object({ id: pathId("menu item") });
export const lessonIdParamsSchema = z.object({ id: pathId("lesson") });
export const teacherIdParamsSchema = z.object({ teacherId: pathId("teacher") });
export const teacherSubjectParamsSchema = z.object({
  teacherId: pathId("teacher"),
  subjectId: pathId("subject"),
});
export const scheduleLessonParamsSchema = z.object({
  scheduleId: pathId("schedule"),
  lessonId: pathId("lesson"),
});
