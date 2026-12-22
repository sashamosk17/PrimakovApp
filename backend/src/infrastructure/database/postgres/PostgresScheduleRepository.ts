/**
 * PostgreSQL implementation of IScheduleRepository
 *
 * Handles schedule and lesson persistence with PostgreSQL database.
 * Manages the one-to-many relationship between schedules and lessons.
 */

import { Pool, QueryResultRow, PoolClient } from "pg";
import { Schedule } from "../../../domain/entities/Schedule";
import { Lesson } from "../../../domain/entities/Lesson";
import { IScheduleRepository } from "../../../domain/repositories/IScheduleRepository";
import { Result } from "../../../shared/Result";
import { TimeSlot } from "../../../domain/value-objects/TimeSlot";
import { Room } from "../../../domain/value-objects/Room";
import { formatDateColumn } from "./PostgresUserRepository";
import { isUuid } from "./isUuid";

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
      console.error("Error getting schedule by group:", error);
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
      console.error("Error getting schedule by date:", error);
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
      console.error("Error resolving user group for schedule:", error);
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
                l.room_number, l.room_building, l.floor, l.has_homework, l.homework_description,
                NULLIF(TRIM(CONCAT(u.first_name, ' ', u.last_name)), '') AS teacher_name
         FROM lessons l
         JOIN schedules s ON s.id = l.schedule_id
         LEFT JOIN users u ON u.id = l.teacher_id
         WHERE l.teacher_id = $1 AND s.date = $2
         ORDER BY l.start_time, l.id`,
        [teacherId, date.toISOString().split("T")[0]]
      );
      return Result.ok(rows.map((row) => this.mapRowToLesson(row)));
    } catch (error) {
      console.error("Error getting lessons by teacher:", error);
      return Result.fail("Failed to get lessons");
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
      console.error("Error getting all schedules:", error);
      return Result.fail("Failed to get schedules");
    }
  }

  async update(schedule: Schedule): Promise<Result<void>> {
    return this.save(schedule);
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
      console.error("Error saving schedule:", error);
      return Result.fail("Failed to save schedule");
    } finally {
      client.release();
    }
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
             l.room_number, l.room_building, l.floor, l.has_homework, l.homework_description, l.created_at,
             NULLIF(TRIM(CONCAT(u.first_name, ' ', u.last_name)), '') AS teacher_name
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
                          room_number, room_building, floor, has_homework, homework_description, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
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
    ]);
  }

  /**
   * Map database row to Lesson entity
   * Reconstructs TimeSlot and Room value objects
   */
  private mapRowToLesson(row: QueryResultRow): Lesson {
    const timeSlotResult = TimeSlot.create(row.start_time, row.end_time);
    if (timeSlotResult.isFailure) {
      throw new Error(`Invalid time slot in database: ${row.start_time} - ${row.end_time}`);
    }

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
      timeSlotResult.value,
      roomResult.value,
      roomFloor,
      row.has_homework,
      row.homework_description || undefined,
      row.teacher_name || undefined
    );
  }
}
