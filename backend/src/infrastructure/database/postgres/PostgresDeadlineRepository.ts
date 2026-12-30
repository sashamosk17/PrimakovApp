/**
 * PostgreSQL implementation of IDeadlineRepository
 *
 * Handles deadline persistence with PostgreSQL database.
 */

import { Pool, PoolClient, QueryResultRow } from "pg";
import { Deadline } from "../../../domain/entities/Deadline";
import {
  DEADLINE_NOT_FOUND,
  HomeworkDeadline,
  HomeworkPlan,
  HomeworkSyncCounts,
  IDeadlineRepository,
  LessonHomework,
} from "../../../domain/repositories/IDeadlineRepository";
import { Result } from "../../../shared/Result";
import { DeadlineStatus } from "../../../domain/value-objects/DeadlineStatus";
import { describeError } from "../../../shared/describeError";
import { normalizedNameSql as normalized } from "../normalizedName";
import { inTransaction } from "./inTransaction";
import { isUuid } from "../../../shared/utils/isUuid";

export class PostgresDeadlineRepository implements IDeadlineRepository {
  constructor(private readonly pool: Pool) {}

  async getByUser(userId: string): Promise<Result<Deadline[]>> {
    try {
      const query = `
        SELECT id, user_id, title, description, subject, due_date, status,
               completed_at, created_at, updated_at
        FROM deadlines
        WHERE user_id = $1
        ORDER BY due_date ASC NULLS LAST, created_at, id
      `;

      const result = await this.pool.query(query, [userId]);
      const deadlines = result.rows.map((row) => this.mapRowToDeadline(row));

      return Result.ok(deadlines);
    } catch (error) {
      console.error("Error getting deadlines by user:", describeError(error));
      return Result.fail("Failed to get deadlines");
    }
  }

  async getPendingDeadlines(): Promise<Result<Deadline[]>> {
    try {
      const query = `
        SELECT id, user_id, title, description, subject, due_date, status,
               completed_at, created_at, updated_at
        FROM deadlines
        WHERE status = 'PENDING'
          AND EXISTS (
            SELECT 1 FROM users u
            WHERE u.id = deadlines.user_id AND u.deleted_at IS NULL
          )
        ORDER BY due_date ASC
      `;

      const result = await this.pool.query(query);
      const deadlines = result.rows.map((row) => this.mapRowToDeadline(row));

      return Result.ok(deadlines);
    } catch (error) {
      console.error("Error getting pending deadlines:", describeError(error));
      return Result.fail("Failed to get pending deadlines");
    }
  }

  /** Сбой БД пробрасывается: иначе он неотличим от отсутствующего дедлайна (404). */
  async findById(id: string): Promise<Deadline | undefined> {
    const query = `
      SELECT id, user_id, title, description, subject, due_date, status,
             completed_at, created_at, updated_at
      FROM deadlines
      WHERE id = $1
    `;

    const result = await this.pool.query(query, [id]);

    return result.rows.length === 0 ? undefined : this.mapRowToDeadline(result.rows[0]);
  }

  async save(deadline: Deadline): Promise<Result<void>> {
    try {
      const query = `
        INSERT INTO deadlines (id, user_id, title, description, subject, due_date, status,
                              completed_at, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `;

      await this.pool.query(query, [
        deadline.id,
        deadline.userId,
        deadline.title,
        deadline.description ?? "",
        deadline.subject || null,
        deadline.dueDate,
        deadline.status,
        deadline.completedAt || null,
        deadline.createdAt,
        deadline.updatedAt,
      ]);

      return Result.ok();
    } catch (error) {
      console.error("Error saving deadline:", describeError(error));
      return Result.fail("Failed to save deadline");
    }
  }

  async updateStatus(deadline: Deadline): Promise<Result<void>> {
    try {
      const query = `
        UPDATE deadlines
        SET status = $3, completed_at = $4, updated_at = NOW()
        WHERE id = $1 AND user_id = $2
      `;

      const result = await this.pool.query(query, [
        deadline.id,
        deadline.userId,
        deadline.status,
        deadline.completedAt || null,
      ]);

      return result.rowCount ? Result.ok() : Result.fail(DEADLINE_NOT_FOUND);
    } catch (error) {
      console.error("Error updating deadline:", describeError(error));
      return Result.fail("Failed to update deadline");
    }
  }

  async syncLessonHomework(lessonId: string, plan: HomeworkPlan): Promise<Result<HomeworkSyncCounts>> {
    const none = { created: 0, updated: 0, removed: 0 };
    if (!isUuid(lessonId)) return Result.ok(none);

    return inTransaction(this.pool, "Failed to sync homework deadlines", async (client) => {
      const lesson = await this.lockLessonHomework(client, lessonId);
      if (!lesson) return Result.ok(none);

      const deadline = plan(lesson.homework);
      if (!deadline) {
        const removed = await client.query(
          "DELETE FROM deadlines WHERE source_lesson_id = $1 AND status <> 'COMPLETED'",
          [lessonId]
        );
        return Result.ok({ ...none, removed: removed.rowCount ?? 0 });
      }
      return Result.ok({ ...none, ...(await this.upsertHomework(client, lessonId, lesson.groupId, deadline)) });
    });
  }

  async findPreviousHomeworkLessonIds(scheduleId: string, subject: string): Promise<Result<string[]>> {
    if (!isUuid(scheduleId)) return Result.ok([]);
    try {
      const { rows } = await this.pool.query<{ id: string }>(
        `WITH previous AS (
           SELECT l.id, rank() OVER (ORDER BY s.date DESC) AS day_rank
           FROM schedules changed
           JOIN schedules s ON s.date < changed.date AND ${normalized("s.group_id")} = ${normalized("changed.group_id")}
           JOIN lessons l ON l.schedule_id = s.id AND ${normalized("l.subject")} = ${normalized("$2::text")}
           WHERE changed.id = $1
         )
         SELECT p.id FROM previous p
         WHERE p.day_rank = 1
           AND EXISTS (SELECT 1 FROM deadlines d WHERE d.source_lesson_id = p.id AND d.status <> 'COMPLETED')`,
        [scheduleId, subject]
      );
      return Result.ok(rows.map((row) => row.id));
    } catch (error) {
      console.error("Error finding previous homework lessons:", describeError(error));
      return Result.fail("Failed to find previous homework lessons");
    }
  }

  /** FOR UPDATE: синхронизации и правки одного урока идут по одной, текст — последний закоммиченный. */
  private async lockLessonHomework(
    client: PoolClient,
    lessonId: string
  ): Promise<{ groupId: string; homework: LessonHomework } | undefined> {
    const { rows } = await client.query(
      `SELECT s.group_id, to_char(s.date, 'YYYY-MM-DD') AS day, l.subject, COALESCE(l.homework_description, '') AS description
       FROM lessons l
       JOIN schedules s ON s.id = l.schedule_id
       WHERE l.id = $1
       FOR UPDATE OF l`,
      [lessonId]
    );
    if (rows.length === 0) return undefined;
    const { group_id: groupId, day, subject, description } = rows[0];

    // lpad: `9:30` старых строк и `09:30:00` колонки TIME → HH:MM
    const next = await client.query(
      `SELECT to_char(s.date, 'YYYY-MM-DD') AS day, lpad(l.start_time::text, 5, '0') AS start_time
       FROM schedules s
       JOIN lessons l ON l.schedule_id = s.id
       WHERE s.date > $1::date
         AND ${normalized("s.group_id")} = ${normalized("$2::text")}
         AND ${normalized("l.subject")} = ${normalized("$3::text")}
       ORDER BY s.date, 2
       LIMIT 1`,
      [day, groupId, subject]
    );
    const nextLesson = next.rows[0] && { day: next.rows[0].day, startTime: next.rows[0].start_time };
    return { groupId, homework: { subject, description, lessonDay: day, nextLesson } };
  }

  private async upsertHomework(
    client: PoolClient,
    lessonId: string,
    groupId: string,
    deadline: HomeworkDeadline
  ): Promise<{ created: number; updated: number }> {
    // Сначала строки дедлайнов: идущая отметка о напоминании успеет сохраниться и будет снята ниже (BE-257)
    await client.query("SELECT 1 FROM deadlines WHERE source_lesson_id = $1 ORDER BY id FOR NO KEY UPDATE", [lessonId]);
    // Срок сдвинулся — отправленные напоминания относятся к прежнему сроку
    await client.query(
      `DELETE FROM deadline_notifications n
       USING deadlines d
       WHERE d.id = n.deadline_id AND d.source_lesson_id = $1 AND d.status <> 'COMPLETED' AND d.due_date <> $2`,
      [lessonId, deadline.dueDate]
    );
    // Условие <> '': класс без букв и цифр совпал бы с учениками без класса
    const { rows } = await client.query(
      `INSERT INTO deadlines (id, user_id, title, description, subject, due_date, status, source_lesson_id, created_at, updated_at)
       SELECT gen_random_uuid(), u.id, $2::text, $3::text, $4::text, $5::timestamptz, 'PENDING', $1::uuid, NOW(), NOW()
       FROM users u
       WHERE u.role = 'STUDENT' AND u.is_active AND u.deleted_at IS NULL
         AND ${normalized("u.group_name")} = ${normalized("$6::text")}
         AND ${normalized("$6::text")} <> ''
       ON CONFLICT (source_lesson_id, user_id) WHERE source_lesson_id IS NOT NULL DO UPDATE
         SET title = EXCLUDED.title, description = EXCLUDED.description, subject = EXCLUDED.subject,
             due_date = EXCLUDED.due_date, updated_at = NOW()
         WHERE deadlines.status <> 'COMPLETED'
           AND (deadlines.title, deadlines.description, deadlines.subject, deadlines.due_date)
             IS DISTINCT FROM (EXCLUDED.title, EXCLUDED.description, EXCLUDED.subject, EXCLUDED.due_date)
       RETURNING (xmax = 0) AS created`,
      [lessonId, deadline.title, deadline.description, deadline.subject, deadline.dueDate, groupId]
    );
    const created = rows.filter((row) => row.created).length;
    return { created, updated: rows.length - created };
  }

  /**
   * Map database row to Deadline entity
   */
  private mapRowToDeadline(row: QueryResultRow): Deadline {
    return new Deadline(
      row.id,
      row.title,
      row.description,
      row.due_date ? new Date(row.due_date) : null,
      row.user_id,
      row.status as DeadlineStatus,
      new Date(row.created_at),
      new Date(row.updated_at),
      row.completed_at ? new Date(row.completed_at) : undefined,
      row.subject
    );
  }
}
