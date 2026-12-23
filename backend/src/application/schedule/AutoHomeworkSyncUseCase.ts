import {
  HomeworkDeadline,
  HomeworkSyncCounts,
  IDeadlineRepository,
  LessonHomework,
} from "../../domain/repositories/IDeadlineRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { addDaysToDateKey, moscowWallTime } from "../../shared/utils/moscowTime";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DEFAULT_LESSON_START = "08:30";
const FALLBACK_DUE_TIME = "18:00";
/** Колонка deadlines.subject; вместе с ней заголовок укладывается в 200 символов. */
const MAX_SUBJECT_LENGTH = 100;

/**
 * Приводит дедлайны учеников класса к текущему ДЗ урока (BE-153). Вызывать после любой записи ДЗ:
 * текст берётся из БД, поэтому повторный вызов безопасен.
 */
export class AutoHomeworkSyncUseCase {
  constructor(private readonly deadlineRepo: IDeadlineRepository) {}

  /** Не бросает: урок уже сохранён, сбой синхронизации остаётся в логе. */
  public async execute(lessonId: string): Promise<Result<HomeworkSyncCounts>> {
    const operation = `Failed to sync homework deadlines of lesson ${lessonId}`;
    try {
      const synced = await this.deadlineRepo.syncLessonHomework(lessonId, planHomeworkDeadline);
      return synced.isFailure ? storageFailure(operation, synced.error) : synced;
    } catch (error) {
      return storageFailure(operation, error);
    }
  }

  /**
   * Урок предмета добавлен в расписание или удалён из него: пересчитывает срок предыдущего ДЗ этого предмета (BE-256).
   * Не бросает; после сбоя срок обновит правка того ДЗ.
   */
  public async resyncPrevious(scheduleId: string, subject: string): Promise<void> {
    const operation = `Failed to find homework affected by schedule ${scheduleId}`;
    try {
      const affected = await this.deadlineRepo.findPreviousHomeworkLessonIds(scheduleId, subject);
      if (affected.isFailure) {
        storageFailure(operation, affected.error);
        return;
      }
      for (const lessonId of affected.value) await this.execute(lessonId);
    } catch (error) {
      storageFailure(operation, error);
    }
  }
}

function planHomeworkDeadline(homework: LessonHomework): HomeworkDeadline | null {
  const description = homework.description.trim();
  if (!description) return null;
  const subject = homework.subject.slice(0, MAX_SUBJECT_LENGTH);
  return { title: `${subject}: Домашнее задание`, description, subject, dueDate: homeworkDueDate(homework) };
}

/** Начало следующего урока предмета; его нет в расписании — 18:00 МСК через неделю после урока. */
function homeworkDueDate({ lessonDay, nextLesson }: LessonHomework): Date {
  if (!nextLesson) {
    return moscowWallTime(addDaysToDateKey(lessonDay, 7), FALLBACK_DUE_TIME);
  }
  const { day, startTime } = nextLesson;
  return moscowWallTime(day, HHMM.test(startTime) ? startTime : DEFAULT_LESSON_START);
}
