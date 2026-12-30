import { Deadline } from "../entities/Deadline";
import { Result } from "../../shared/Result";

export const DEADLINE_NOT_FOUND = "Deadline not found";

/** Свежее состояние ДЗ урока. Дни — `YYYY-MM-DD`, время — школьное (МСК). */
export interface LessonHomework {
  subject: string;
  /** "" — ДЗ не задано. */
  description: string;
  lessonDay: string;
  /** Ближайший урок этого предмета у класса после `lessonDay`. */
  nextLesson?: { day: string; startTime: string };
}

export type HomeworkDeadline = Pick<Deadline, "title" | "description"> & { dueDate: Date; subject: string };

/** Каким должен быть дедлайн по ДЗ; null — дедлайна быть не должно. */
export type HomeworkPlan = (homework: LessonHomework) => HomeworkDeadline | null;

export interface HomeworkSyncCounts {
  created: number;
  updated: number;
  removed: number;
}

export interface IDeadlineRepository {
  getByUser(userId: string): Promise<Result<Deadline[]>>;
  findById(id: string): Promise<Deadline | undefined>;
  getPendingDeadlines(): Promise<Result<Deadline[]>>;
  save(deadline: Deadline): Promise<Result<void>>;
  /**
   * Пишет только статус и время выполнения: текст и срок могла поменять правка ДЗ (BE-256).
   * Нет строки с таким id у владельца — `DEADLINE_NOT_FOUND`; другая ошибка — сбой хранилища.
   */
  updateStatus(deadline: Deadline): Promise<Result<void>>;
  /**
   * Приводит дедлайны действующих учеников класса к ДЗ урока (BE-153). Урок читается под блокировкой,
   * поэтому параллельные вызовы не создают дублей и последний видит последний текст.
   * Выполненные и созданные вручную не меняются. Урока нет — нулевые счётчики.
   */
  syncLessonHomework(lessonId: string, plan: HomeworkPlan): Promise<Result<HomeworkSyncCounts>>;
  /**
   * Уроки, срок ДЗ которых задаёт этот предмет в расписании `scheduleId`: последний предыдущий день предмета
   * у того же класса. Только уроки с невыполненными дедлайнами из ДЗ.
   */
  findPreviousHomeworkLessonIds(scheduleId: string, subject: string): Promise<Result<string[]>>;
}
