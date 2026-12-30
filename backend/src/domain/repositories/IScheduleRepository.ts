import { Lesson } from "../entities/Lesson";
import { Schedule } from "../entities/Schedule";
import { Result } from "../../shared/Result";
import { RoomRef } from "./IRoomRepository";

export const SCHEDULE_NOT_FOUND = "Schedule not found";
export const LESSON_NOT_FOUND = "Lesson not found in schedule";
export const SCHEDULE_OR_LESSON_NOT_FOUND = "Schedule or lesson not found";

/** Доменная проверка урока; `sameDay` — свежие расписания всех классов на эту дату, включая `schedule`. */
export type LessonCheck = (schedule: Schedule, sameDay: Schedule[]) => Result<void>;
/** Новый вид урока при замене учителя; `lesson` прочитан под блокировкой. */
export type LessonSubstitution = (lesson: Lesson, schedule: Schedule, sameDay: Schedule[]) => Result<Lesson>;

/** Занятие в кабинете; `date` — календарный день YYYY-MM-DD. */
export interface RoomLesson {
  date: string;
  groupId: string;
  lesson: Lesson;
}

export interface RoomLessons {
  /** Дни, на которые расписание есть, даже если в этом кабинете занятий нет. */
  scheduledDates: string[];
  /** По дате, началу и классу. */
  lessons: RoomLesson[];
}

export interface IScheduleRepository {
  getScheduleByGroup(groupId: string): Promise<Result<Schedule | null>>;
  getScheduleByDate(groupId: string, date: Date): Promise<Result<Schedule | null>>;
  getScheduleByUserId(userId: string, date: Date): Promise<Result<Schedule | null>>;
  /** Уроки учителя за день во всех классах, по времени начала. */
  getLessonsByTeacher(teacherId: string, date: Date): Promise<Result<Lesson[]>>;
  /** Занятия в кабинете с `from` по `to` включительно; `groupId` — только этого класса. */
  getRoomLessons(room: RoomRef, from: string, to: string, groupId?: string): Promise<Result<RoomLessons>>;
  /** Предметы уроков класса с `from` по `to` включительно (YYYY-MM-DD), без повторов; `10-А` и `10а` — один класс. */
  getGroupSubjects(groupId: string, from: string, to: string): Promise<Result<string[]>>;
  /** Сбой хранилища — исключение, а не undefined. */
  findById(id: string): Promise<Schedule | undefined>;
  /** Создаёт расписание, а если у класса на этот день оно уже есть — возвращает существующее. Атомарно (BE-171). */
  createIfAbsent(schedule: Schedule): Promise<Result<Schedule>>;
  getAll(): Promise<Result<Schedule[]>>;
  save(schedule: Schedule): Promise<Result<void>>;
  /*
   * Правки одного урока (BE-169): проверка и запись — в одной транзакции, правки одной даты идут по одной.
   * Отказ проверки возвращается как есть, сбой хранилища — Result.fail(STORAGE_FAILURE).
   */
  /** Нет расписания — Result.fail(SCHEDULE_NOT_FOUND). */
  addLesson(scheduleId: string, lesson: Lesson, check: LessonCheck): Promise<Result<void>>;
  /**
   * Сохраняет учителя и комментарий к замене, остальные поля урока не меняет. Без `scheduleId` (или если такого нет) расписание ищется по уроку.
   * Не найдено — SCHEDULE_OR_LESSON_NOT_FOUND, урока нет в указанном расписании — LESSON_NOT_FOUND.
   */
  substituteTeacher(lessonId: string, scheduleId: string | undefined, substitute: LessonSubstitution): Promise<Result<Lesson>>;
  /**
   * Нет расписания или урока в нём — SCHEDULE_NOT_FOUND или LESSON_NOT_FOUND.
   * Вместе с уроком удаляются незавершённые дедлайны, созданные из его ДЗ (BE-153). Возвращает предмет урока.
   */
  deleteLesson(scheduleId: string, lessonId: string): Promise<Result<{ subject: string }>>;
  /** Меняет только ДЗ и его признак; null убирает ДЗ. Нет урока — LESSON_NOT_FOUND. */
  updateHomework(lessonId: string, description: string | null): Promise<Result<void>>;
}
