import { Pool } from "pg";
import { NotificationPreferences } from "../../../domain/entities/NotificationPreferences";
import { INotificationRepository } from "../../../domain/repositories/INotificationRepository";
import { Result } from "../../../shared/Result";

export class PostgresNotificationPreferencesRepository implements INotificationRepository {
  constructor(private readonly pool: Pool) {}

  /** Настройки не сохранялись — значения по умолчанию (всё включено). */
  async findByUserId(userId: string): Promise<Result<NotificationPreferences>> {
    try {
      const { rows } = await this.pool.query(
        `SELECT push_enabled, deadline_notifications, schedule_notifications, announcement_notifications, updated_at
         FROM notification_preferences
         WHERE user_id = $1`,
        [userId]
      );
      const row = rows[0];
      if (!row) return Result.ok(new NotificationPreferences(userId));

      return Result.ok(
        new NotificationPreferences(
          userId,
          row.push_enabled,
          row.deadline_notifications,
          row.schedule_notifications,
          row.announcement_notifications,
          row.updated_at
        )
      );
    } catch (error) {
      console.error("Error getting notification preferences:", error);
      return Result.fail("Failed to get notification preferences");
    }
  }

  async save(preferences: NotificationPreferences): Promise<Result<void>> {
    try {
      await this.pool.query(
        `INSERT INTO notification_preferences
           (user_id, push_enabled, deadline_notifications, schedule_notifications, announcement_notifications, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (user_id) DO UPDATE
           SET push_enabled = EXCLUDED.push_enabled,
               deadline_notifications = EXCLUDED.deadline_notifications,
               schedule_notifications = EXCLUDED.schedule_notifications,
               announcement_notifications = EXCLUDED.announcement_notifications,
               updated_at = EXCLUDED.updated_at`,
        [
          preferences.userId,
          preferences.pushEnabled,
          preferences.deadlineNotifications,
          preferences.scheduleNotifications,
          preferences.announcementNotifications,
          preferences.updatedAt,
        ]
      );
      return Result.ok();
    } catch (error) {
      console.error("Error saving notification preferences:", error);
      return Result.fail("Failed to save notification preferences");
    }
  }
}
