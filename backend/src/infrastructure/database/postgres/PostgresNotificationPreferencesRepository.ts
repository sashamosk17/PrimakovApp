import { Pool, QueryResultRow } from "pg";
import { NotificationPreferences, NotificationPreferencesChanges } from "../../../domain/entities/NotificationPreferences";
import { INotificationRepository } from "../../../domain/repositories/INotificationRepository";
import { Result } from "../../../shared/Result";
import { describeError } from "../../../shared/describeError";

const COLUMNS =
  "push_enabled, deadline_notifications, schedule_notifications, announcement_notifications, updated_at";

function toEntity(userId: string, row: QueryResultRow): NotificationPreferences {
  return new NotificationPreferences(
    userId,
    row.push_enabled,
    row.deadline_notifications,
    row.schedule_notifications,
    row.announcement_notifications,
    row.updated_at
  );
}

export class PostgresNotificationPreferencesRepository implements INotificationRepository {
  constructor(private readonly pool: Pool) {}

  /** Настройки не сохранялись — значения по умолчанию (всё включено). */
  async findByUserId(userId: string): Promise<Result<NotificationPreferences>> {
    try {
      const { rows } = await this.pool.query(
        `SELECT ${COLUMNS}
         FROM notification_preferences
         WHERE user_id = $1`,
        [userId]
      );
      const row = rows[0];
      return Result.ok(row ? toEntity(userId, row) : new NotificationPreferences(userId));
    } catch (error) {
      console.error("Error getting notification preferences:", describeError(error));
      return Result.fail("Failed to get notification preferences");
    }
  }

  async findByUserIds(userIds: string[]): Promise<Result<NotificationPreferences[]>> {
    try {
      const { rows } = await this.pool.query(
        `SELECT user_id, ${COLUMNS}
         FROM notification_preferences
         WHERE user_id = ANY($1::uuid[])`,
        [userIds]
      );
      return Result.ok(rows.map((row) => toEntity(row.user_id, row)));
    } catch (error) {
      console.error("Error getting notification preferences:", describeError(error));
      return Result.fail("Failed to get notification preferences");
    }
  }

  /**
   * Один запрос без предварительного чтения: параллельные изменения разных полей не теряются.
   * $2–$5 — значения новой строки, $7–$10 — переданные поля (NULL — поле не передано, колонка не меняется).
   */
  async update(userId: string, changes: NotificationPreferencesChanges): Promise<Result<NotificationPreferences>> {
    const initial = new NotificationPreferences(userId);
    initial.update(changes);
    try {
      const { rows } = await this.pool.query(
        `INSERT INTO notification_preferences AS p (user_id, ${COLUMNS})
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (user_id) DO UPDATE
           SET push_enabled = COALESCE($7::boolean, p.push_enabled),
               deadline_notifications = COALESCE($8::boolean, p.deadline_notifications),
               schedule_notifications = COALESCE($9::boolean, p.schedule_notifications),
               announcement_notifications = COALESCE($10::boolean, p.announcement_notifications),
               updated_at = EXCLUDED.updated_at
         RETURNING ${COLUMNS}`,
        [
          userId,
          initial.pushEnabled,
          initial.deadlineNotifications,
          initial.scheduleNotifications,
          initial.announcementNotifications,
          initial.updatedAt,
          changes.pushEnabled ?? null,
          changes.deadlineNotifications ?? null,
          changes.scheduleNotifications ?? null,
          changes.announcementNotifications ?? null,
        ]
      );
      return Result.ok(toEntity(userId, rows[0]));
    } catch (error) {
      console.error("Error saving notification preferences:", describeError(error));
      return Result.fail("Failed to save notification preferences");
    }
  }
}
