import { z } from 'zod';
import { DeadlineStatus } from '../value-objects/DeadlineStatus';
import { parseSchoolMoment } from '../../shared/utils/moscowTime';

/** Границы срока относительно сегодня: отсекают опечатки в годе, а не прошедшие дедлайны (BE-150). */
const MAX_YEARS_BACK = 1;
const MAX_YEARS_AHEAD = 5;

function yearsFromNow(years: number): Date {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return date;
}

/** ISO-строка → Date; без смещения — московское время (старые APK). */
const dueDate = z.string().transform((value, ctx) => {
  const moment = parseSchoolMoment(value);
  if (!moment) {
    ctx.addIssue({ code: 'custom', message: 'Invalid date format' });
    return z.NEVER;
  }
  if (moment < yearsFromNow(-MAX_YEARS_BACK) || moment > yearsFromNow(MAX_YEARS_AHEAD)) {
    ctx.addIssue({ code: 'custom', message: 'Due date is out of range' });
    return z.NEVER;
  }
  return moment;
});

export const createDeadlineSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200, 'Title too long'),
  description: z.string().max(1000, 'Description too long').optional(),
  /** Не передан или null — дедлайн без срока (BE-302). */
  dueDate: dueDate.nullish(),
  subject: z.string().max(100, 'Subject too long').optional(),
});

/** Тело `POST /deadlines/check-alerts` пустое: время проверки — часы сервера (BE-152). */
export const checkAlertsSchema = z.object({}).strict();

/** `:deadlineId` — UUID (z.guid: любой UUID, который примет Postgres). */
export const deadlineIdParamsSchema = z.object({
  deadlineId: z.guid('Invalid deadline id'),
});

/**
 * Тело `PATCH /deadlines/:deadlineId/complete`: целевой статус. Без `status` — переключение (старые APK).
 * `.strict()`: опечатка в поле иначе молча переключила бы статус.
 */
export const completeDeadlineSchema = z
  .object({ status: z.enum([DeadlineStatus.PENDING, DeadlineStatus.COMPLETED]).optional() })
  .strict();
export type CompleteDeadlineInput = z.infer<typeof completeDeadlineSchema>;

export type CreateDeadlineInput = z.infer<typeof createDeadlineSchema>;
