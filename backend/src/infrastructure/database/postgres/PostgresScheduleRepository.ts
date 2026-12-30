/**
 * PostgreSQL implementation of IScheduleRepository
 *
 * Handles schedule and lesson persistence with PostgreSQL database.
 * Manages the one-to-many relationship between schedules and lessons.
 */

import { Pool, QueryResultRow, PoolClient } from "pg";
import { Schedule } from "../../../domain/entities/Schedule";
import { Lesson } from "../../../domain/entities/Lesson";
import {
  IScheduleRepository,
  LESSON_NOT_FOUND,
  RoomLessons,
  LessonCheck,
  LessonSubstitution,
  SCHEDULE_NOT_FOUND,
  SCHEDULE_OR_LESSON_NOT_FOUND,
} from "../../../domain/repositories/IScheduleRepository";
import { RoomRef } from "../../../domain/repositories/IRoomRepository";
import { Result } from "../../../shared/Result";
import { TimeSlot } from "../../../domain/value-objects/TimeSlot";
import { Room } from "../../../domain/value-objects/Room";
import { formatDateColumn } from "./PostgresUserRepository";
import { normalizedNameSql } from "../normalizedName";
import { inTransaction } from "./inTransaction";
import { isUuid } from "../../../shared/utils/isUuid";
import { describeError } from "../../../shared/describeError";

/**
 * DATE расписания в домене — UTC-полночь календарного дня (как `new Date("YYYY-MM-DD")` в контроллере).
 * pg отдаёт DATE как локальную полночь: без перевода при зоне восточнее UTC дата уезжала бы на день назад,
 * а повторный save записывал бы сдвинутую дату в БД.
 */
function toUtcDay(value: Date | string): Date {
  return new Date(`${formatDateColumn(value)}T00:00:00.000Z`);
}

interface ScheduleRow {
  id: string;
  group_name: string;
  date: Date | string;
  created_at: Date | string;
  updated_at: Date | string;
}

/** Первый ключ pg_advisory_xact_lock(int, int) для правок уроков; второй — номер дня. */
const LESSON_EDIT_LOCK_KEY = 169;

/** UUID из запроса может быть в верхнем регистре, Postgres отдаёт нижний. */
const sameId = (stored: string, requested?: string) => stored === requested?.toLowerCase();

export class PostgresScheduleRepository implements IScheduleRepository {
  constructor(private readonly pool: Pool) {}

  async getScheduleByGroup(groupId: string): Promise<Result<Schedule | null>> {
    try {
      const scheduleQuery = `
        SELECT s.id, s.group_id AS group_name, s.date, s.created_at, s.updated_at
        FROM schedules s
        WHERE s.group_id = $1
        ORDER BY s.date DESC, s.updated_at DESC, s.id
        LIMIT 1
      `;

      const scheduleResult = await this.pool.query(scheduleQuery, [groupId]);

      if (scheduleResult.rows.length === 0) {
        return Result.ok(null);
      }

      return Result.ok(await this.loadSchedule(scheduleResult.rows[0]));
    } catch (error) {
      console.error("Error getting schedule by group:", describeError(error));
      return Result.fail("Failed to get schedule");
    }
  }

  async getScheduleByDate(groupId: string, date: Date): Promise<Result<Schedule | null>> {
    try {
      // Format date as YYYY-MM-DD for comparison
      const dateString = date.toISOString().split("T")[0];

      const scheduleQuery = `
        SELECT s.id, s.group_id AS group_name, s.date, s.created_at, s.updated_at
        FROM schedules s
        WHERE s.group_id = $1 AND s.date = $2
        ORDER BY s.updated_at DESC, s.id
        LIMIT 1
      `;

      const scheduleResult = await this.pool.query(scheduleQuery, [groupId, dateString]);

      if (scheduleResult.rows.length === 0) {
        return Result.ok(null);
      }

      return Result.ok(await this.loadSchedule(scheduleResult.rows[0]));
    } catch (error) {
      console.error("Error getting schedule by date:", describeError(error));
      return Result.fail("Failed to get schedule");
    }
  }

  /** Расписание хранится по классу (schedules.group_id), поэтому сначала находим класс пользователя. */
  async getScheduleByUserId(userId: string, date: Date): Promise<Result<Schedule | null>> {
    let groupName: string | null;
    try {
      const { rows } = await this.pool.query(
        "SELECT group_name FROM users WHERE id::text = $1 AND deleted_at IS NULL",
        [userId]
      );
      groupName = rows[0]?.group_name ?? null;
    } catch (error) {
      console.error("Error resolving user group for schedule:", describeError(error));
      return Result.fail("Failed to get schedule");
    }
    if (!groupName) {
      return Result.ok(null);
    }
    return this.getScheduleByDate(groupName, date);
  }

  async getLessonsByTeacher(teacherId: string, date: Date): Promise<Result<Lesson[]>> {
    if (!isUuid(teacherId)) return Result.ok([]);
    try {
      const { rows } = await this.pool.query(
        `SELECT l.id, l.subject, l.teacher_id, l.start_time, l.end_time,
                l.room_number, l.room_building, l.floor, l.has_homework, l.homework_description, l.substitution_comment,
                NULLIF(CONCAT_WS(' ', u.last_name, u.first_name, u.middle_name), '') AS teacher_name
         FROM lessons l
         JOIN schedules s ON s.id = l.schedule_id
         LEFT JOIN users u ON u.id = l.teacher_id
         WHERE l.teacher_id = $1 AND s.date = $2
         ORDER BY l.start_time, l.id`,
        [teacherId, date.toISOString().split("T")[0]]
      );
      return Result.ok(rows.map((row) => this.mapRowToLesson(row)));
    } catch (error) {
      console.error("Error getting lessons by teacher:", describeError(error));
      return Result.fail("Failed to get lessons");
    }
  }

  async getRoomLessons(room: RoomRef, from: string, to: string, groupId?: string): Promise<Result<RoomLessons>> {
    try {
      const { rows: days } = await this.pool.query<{ date: string }>(
        `SELECT DISTINCT to_char(date, 'YYYY-MM-DD') AS date FROM schedules
          WHERE date BETWEEN $1 AND $2 AND ($3::text IS NULL OR group_id = $3) ORDER BY 1`,
        [from, to, groupId ?? null]
      );
      const { rows } = await this.pool.query(
        `SELECT to_char(s.date, 'YYYY-MM-DD') AS date, s.group_id, l.id, l.subject, l.teacher_id, l.start_time, l.end_time,
                l.room_number, l.room_building, l.floor, l.has_homework, l.homework_description, l.substitution_comment,
                NULLIF(CONCAT_WS(' ', u.last_name, u.first_name, u.middle_name), '') AS teacher_name
           FROM schedules s
           JOIN lessons l ON l.schedule_id = s.id
           LEFT JOIN users u ON u.id = l.teacher_id
          WHERE s.date BETWEEN $1 AND $2 AND ($3::text IS NULL OR s.group_id = $3)
            AND l.room_building = $4 AND l.room_number = $5
          ORDER BY s.date, l.start_time, s.group_id, l.id`,
        [from, to, groupId ?? null, room.building, room.number]
      );
      return Result.ok({
        scheduledDates: days.map(({ date }) => date),
        lessons: rows.map((row) => ({ date: row.date, groupId: row.group_id, lesson: this.mapRowToLesson(row) })),
      });
    } catch (error) {
      console.error("Error getting room lessons:", describeError(error));
      return Result.fail("Failed to get room lessons");
    }
  }

  async getGroupSubjects(groupId: string, from: string, to: string): Promise<Result<string[]>> {
    try {
      const { rows } = await this.pool.query<{ subject: string }>(
        `SELECT DISTINCT l.subject
           FROM schedules s
           JOIN lessons l ON l.schedule_id = s.id
          WHERE s.date BETWEEN $2 AND $3
            AND ${normalizedNameSql("s.group_id")} = ${normalizedNameSql("$1::text")}
            AND ${normalizedNameSql("$1::text")} <> ''`,
        [groupId, from, to]
      );
      return Result.ok(rows.map((row) => row.subject));
    } catch (error) {
      console.error("Error getting group subjects:", describeError(error));
      return Result.fail("Failed to get group subjects");
    }
  }

  /** Сбой БД — исключение: вернув undefined, мы выдали бы его за «расписание не найдено» (BE-144). */
  async findById(id: string): Promise<Schedule | undefined> {
    if (!isUuid(id)) return undefined;
    const result = await this.pool.query(
      `SELECT s.id, s.group_id AS group_name, s.date, s.created_at, s.updated_at
       FROM schedules s
       WHERE s.id = $1`,
      [id]
    );
    return result.rows.length === 0 ? undefined : this.loadSchedule(result.rows[0]);
  }

  /** Гонку решает уникальный индекс (group_id, date): проигравший запрос читает строку победителя (BE-171). */
  async createIfAbsent(schedule: Schedule): Promise<Result<Schedule>> {
    const client = await this.pool.connect();
    let created: boolean;
    try {
      await client.query("BEGIN");
      const inserted = await client.query(
        `INSERT INTO schedules (id, group_id, date, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (group_id, date) DO NOTHING`,
        [
          schedule.id,
          schedule.groupId,
          schedule.date.toISOString().split("T")[0],
          schedule.createdAt,
          schedule.updatedAt,
        ]
      );
      created = inserted.rowCount === 1;
      if (created) {
        for (const lesson of schedule.lessons) {
          await this.saveLesson(client, lesson, schedule.id);
        }
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      console.error("Error creating schedule:", describeError(error));
      return Result.fail("Failed to create schedule");
    } finally {
      client.release();
    }
    if (created) return Result.ok(schedule);

    const existing = await this.getScheduleByDate(schedule.groupId, schedule.date);
    if (existing.isFailure) return Result.fail(existing.error!);
    return existing.value ? Result.ok(existing.value) : Result.fail("Failed to create schedule");
  }

  async getAll(): Promise<Result<Schedule[]>> {
    try {
      const query = `
        SELECT s.id, s.group_id AS group_name, s.date, s.created_at, s.updated_at
        FROM schedules s
        ORDER BY s.date DESC
      `;
      const res = await this.pool.query(query);
      const schedules: Schedule[] = [];
      for (const row of res.rows) {
        schedules.push(await this.loadSchedule(row));
      }
      return Result.ok(schedules);
    } catch (error) {
      console.error("Error getting all schedules:", describeError(error));
      return Result.fail("Failed to get schedules");
    }
  }

  async save(schedule: Schedule): Promise<Result<void>> {
    const client = await this.pool.connect();

    try {
      await client.query("BEGIN");

      // Check if schedule exists
      const existsQuery = "SELECT id FROM schedules WHERE id = $1";
      const existsResult = await client.query(existsQuery, [schedule.id]);

      if (existsResult.rows.length > 0) {
        // Update existing schedule
        const updateQuery = `
          UPDATE schedules
          SET group_id = $2,
              date = $3,
              updated_at = NOW()
          WHERE id = $1
        `;

        await client.query(updateQuery, [
          schedule.id,
          schedule.groupId,
          schedule.date.toISOString().split("T")[0],
        ]);

        // Delete existing lessons
        await client.query("DELETE FROM lessons WHERE schedule_id = $1", [schedule.id]);
      } else {
        // Insert new schedule
        const insertQuery = `
          INSERT INTO schedules (id, group_id, date, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5)
        `;

        await client.query(insertQuery, [
          schedule.id,
          schedule.groupId,
          schedule.date.toISOString().split("T")[0],
          schedule.createdAt,
          schedule.updatedAt,
        ]);
      }

      // Insert lessons
      for (const lesson of schedule.lessons) {
        await this.saveLesson(client, lesson, schedule.id);
      }

      await client.query("COMMIT");
      return Result.ok();
    } catch (error) {
      await client.query("ROLLBACK");
      console.error("Error saving schedule:", describeError(error));
      return Result.fail("Failed to save schedule");
    } finally {
      client.release();
    }
  }

  async addLesson(scheduleId: string, lesson: Lesson, check: LessonCheck): Promise<Result<void>> {
    return inTransaction(this.pool, "Failed to add lesson", async (client) => {
      const day = await this.findScheduleDay(client, scheduleId);
      const sameDay = day ? await this.lockDay(client, scheduleId, day) : [];
      const schedule = sameDay.find((s) => sameId(s.id, scheduleId));
      if (!schedule) return Result.fail(SCHEDULE_NOT_FOUND);

      const checked = check(schedule, sameDay);
      if (checked.isSuccess) await this.saveLesson(client, lesson, schedule.id);
      return checked;
    });
  }

  async substituteTeacher(
    lessonId: string,
    scheduleId: string | undefined,
    substitute: LessonSubstitution
  ): Promise<Result<Lesson>> {
    return inTransaction(this.pool, "Failed to substitute teacher", async (client) => {
      let targetId = scheduleId;
      let day = targetId ? await this.findScheduleDay(client, targetId) : undefined;
      if (!day) {
        targetId = await this.findScheduleIdByLesson(client, lessonId);
        day = targetId ? await this.findScheduleDay(client, targetId) : undefined;
      }
      const sameDay = targetId && day ? await this.lockDay(client, targetId, day) : [];
      const schedule = sameDay.find((s) => sameId(s.id, targetId));
      if (!schedule) return Result.fail(SCHEDULE_OR_LESSON_NOT_FOUND);
      const lesson = schedule.lessons.find((l) => sameId(l.id, lessonId));
      if (!lesson) return Result.fail(LESSON_NOT_FOUND);

      const substituted = substitute(lesson, schedule, sameDay);
      if (substituted.isSuccess) {
        await client.query(
          "UPDATE lessons SET teacher_id = $2, substitution_comment = $3, updated_at = NOW() WHERE id = $1",
          [lesson.id, substituted.value.teacherId, substituted.value.substitutionComment || null]
        );
      }
      return substituted;
    });
  }

  async deleteLesson(scheduleId: string, lessonId: string): Promise<Result<{ subject: string }>> {
    return inTransaction(this.pool, "Failed to delete lesson", async (client) => {
      if (!isUuid(scheduleId)) return Result.fail(SCHEDULE_NOT_FOUND);
      // Удаление не создаёт пересечений: блокировки строки расписания достаточно
      const touched = await client.query("UPDATE schedules SET updated_at = NOW() WHERE id = $1", [scheduleId]);
      if (!touched.rowCount) return Result.fail(SCHEDULE_NOT_FOUND);
      if (!isUuid(lessonId)) return Result.fail(LESSON_NOT_FOUND);
      // Блокировка урока до чтения дедлайнов: идущая синхронизация ДЗ успеет их записать (BE-153)
      const locked = await client.query<{ subject: string }>(
        "SELECT subject FROM lessons WHERE id = $1 AND schedule_id = $2 FOR UPDATE",
        [lessonId, scheduleId]
      );
      if (!locked.rowCount) return Result.fail(LESSON_NOT_FOUND);
      await client.query("DELETE FROM deadlines WHERE source_lesson_id = $1 AND status <> 'COMPLETED'", [lessonId]);
      await client.query("DELETE FROM lessons WHERE id = $1", [lessonId]);
      return Result.ok({ subject: locked.rows[0].subject });
    });
  }

  async updateHomework(lessonId: string, description: string | null): Promise<Result<void>> {
    if (!isUuid(lessonId)) return Result.fail(LESSON_NOT_FOUND);
    return inTransaction(this.pool, "Failed to update lesson homework", async (client) => {
      const updated = await client.query(
        "UPDATE lessons SET homework_description = $2::text, has_homework = $2::text IS NOT NULL, updated_at = NOW() WHERE id = $1",
        [lessonId, description]
      );
      return updated.rowCount ? Result.ok() : Result.fail(LESSON_NOT_FOUND);
    });
  }

  private async findScheduleDay(client: PoolClient, scheduleId: string): Promise<string | undefined> {
    if (!isUuid(scheduleId)) return undefined;
    const { rows } = await client.query("SELECT to_char(date, 'YYYY-MM-DD') AS day FROM schedules WHERE id = $1", [scheduleId]);
    return rows[0]?.day;
  }

  private async findScheduleIdByLesson(client: PoolClient, lessonId: string): Promise<string | undefined> {
    if (!isUuid(lessonId)) return undefined;
    const { rows } = await client.query("SELECT schedule_id FROM lessons WHERE id = $1", [lessonId]);
    return rows[0]?.schedule_id;
  }

  /**
   * Блокирует дату до конца транзакции и читает её расписания: пересечения бывают между классами,
   * поэтому блокировки одного расписания мало. UPDATE дополнительно блокирует строку расписания
   * от `save` и удаления. Расписание исчезло или сменило дату — пустой список.
   */
  private async lockDay(client: PoolClient, scheduleId: string, day: string): Promise<Schedule[]> {
    await client.query("SELECT pg_advisory_xact_lock($1::int, $2::date - DATE '2000-01-01')", [LESSON_EDIT_LOCK_KEY, day]);
    const touched = await client.query("UPDATE schedules SET updated_at = NOW() WHERE id = $1 AND date = $2", [scheduleId, day]);
    if (!touched.rowCount) return [];

    const schedules = await client.query<ScheduleRow>(
      `SELECT s.id, s.group_id AS group_name, s.date, s.created_at, s.updated_at
       FROM schedules s
       WHERE s.date = $1`,
      [day]
    );
    const lessons = await client.query(
      `SELECT l.id, l.schedule_id, l.subject, l.teacher_id, l.start_time, l.end_time,
              l.room_number, l.room_building, l.floor, l.has_homework, l.homework_description, l.substitution_comment
       FROM lessons l
       JOIN schedules s ON s.id = l.schedule_id
       WHERE s.date = $1
       ORDER BY l.start_time`,
      [day]
    );
    return schedules.rows.map((row) => new Schedule(
      row.id,
      row.group_name,
      toUtcDay(row.date),
      lessons.rows.filter((l) => l.schedule_id === row.id).map((l) => this.mapRowToLesson(l)),
      new Date(row.created_at),
      new Date(row.updated_at)
    ));
  }

  /** Строка schedules (id, group_name, date, created_at, updated_at) + её уроки → Schedule. */
  private async loadSchedule(row: ScheduleRow): Promise<Schedule> {
    const lessons = await this.getLessonsByScheduleId(row.id);
    return new Schedule(
      row.id,
      row.group_name,
      toUtcDay(row.date),
      lessons,
      new Date(row.created_at),
      new Date(row.updated_at)
    );
  }

  /**
   * Get all lessons for a schedule
   */
  private async getLessonsByScheduleId(scheduleId: string): Promise<Lesson[]> {
    const query = `
      SELECT l.id, l.schedule_id, l.subject, l.teacher_id, l.start_time, l.end_time,
             l.room_number, l.room_building, l.floor, l.has_homework, l.homework_description, l.substitution_comment, l.created_at,
             NULLIF(CONCAT_WS(' ', u.last_name, u.first_name, u.middle_name), '') AS teacher_name
      FROM lessons l
      LEFT JOIN users u ON l.teacher_id = u.id
      WHERE l.schedule_id = $1
      ORDER BY l.start_time
    `;

    const result = await this.pool.query(query, [scheduleId]);
    return result.rows.map((row) => this.mapRowToLesson(row));
  }

  /**
   * Save a single lesson
   */
  private async saveLesson(client: PoolClient, lesson: Lesson, scheduleId: string): Promise<void> {
    const query = `
      INSERT INTO lessons (id, schedule_id, subject, teacher_id, start_time, end_time,
                          room_number, room_building, floor, has_homework, homework_description, substitution_comment, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
    `;

    await client.query(query, [
      lesson.id,
      scheduleId,
      lesson.subject,
      lesson.teacherId || null,
      lesson.timeSlot.startTime,
      lesson.timeSlot.endTime,
      lesson.room.number,
      lesson.room.building,
      lesson.room.floor,
      lesson.hasHomework,
      lesson.homeworkDescription || null,
      lesson.substitutionComment || null,
    ]);
  }

  /**
   * Map database row to Lesson entity
   * Reconstructs TimeSlot and Room value objects
   */
  private mapRowToLesson(row: QueryResultRow): Lesson {
    if (!row.start_time || !row.end_time) {
      throw new Error(`Invalid time slot in database: ${row.start_time} - ${row.end_time}`);
    }
    const timeSlot = TimeSlot.restore(row.start_time, row.end_time);
    const roomBuilding = row.room_building || 'A';
    const roomFloor = row.floor ?? 1;
    const roomResult = Room.create(row.room_number || '0', roomBuilding, roomFloor);
    if (roomResult.isFailure) {
      throw new Error(`Invalid room in database: ${row.room_number}`);
    }

    return new Lesson(
      row.id,
      row.subject,
      row.teacher_id ?? '',
      timeSlot,
      roomResult.value,
      roomFloor,
      row.has_homework,
      row.homework_description || undefined,
      row.teacher_name || undefined,
      row.substitution_comment || undefined
    );
  }
}
