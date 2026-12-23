import { Pool, QueryResultRow } from "pg";
import { NewUserNotification, NotificationType, UserNotification } from "../../../domain/entities/UserNotification";
import {
  IUserNotificationRepository,
  NotificationPage,
  NotificationPageQuery,
} from "../../../domain/repositories/IUserNotificationRepository";
import { Result } from "../../../shared/Result";
import { describeError } from "../../../shared/describeError";

const COLUMNS = "id, user_id, type, title, body, data, created_at, read_at";

function toEntity(row: QueryResultRow): UserNotification {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type as NotificationType,
    title: row.title,
    body: row.body,
    data: row.data,
    createdAt: row.created_at,
    readAt: row.read_at,
  };
}

export class PostgresUserNotificationRepository implements IUserNotificationRepository {
  constructor(private readonly pool: Pool) {}

  /**
   * JOIN users: получатель, стёртый после выборки, не срывает всю пачку внешним ключом.
   * ORDER BY: параллельные пачки с общими ключами вставляются в одном порядке и не блокируют друг друга намертво.
   */
  async saveMany(notifications: NewUserNotification[], createdAt: Date): Promise<Result<number>> {
    if (notifications.length === 0) return Result.ok(0);
    try {
      const res = await this.pool.query(
        `INSERT INTO notifications (user_id, type, title, body, data, dedupe_key, created_at)
         SELECT n.user_id, n.type, n.title, n.body, n.data::jsonb, n.dedupe_key, $7::timestamptz
         FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[])
              AS n(user_id, type, title, body, data, dedupe_key)
         JOIN users u ON u.id = n.user_id AND u.deleted_at IS NULL
         ORDER BY n.user_id, n.dedupe_key
         ON CONFLICT (user_id, dedupe_key) DO NOTHING`,
        [
          notifications.map((n) => n.userId),
          notifications.map((n) => n.type),
          notifications.map((n) => n.title),
          notifications.map((n) => n.body),
          notifications.map((n) => JSON.stringify(n.data)),
          notifications.map((n) => n.dedupeKey ?? null),
          createdAt,
        ]
      );
      return Result.ok(res.rowCount ?? 0);
    } catch (error) {
      console.error("Error saving notifications:", describeError(error));
      return Result.fail("Failed to save notifications");
    }
  }

  async getPage(userId: string, { limit, offset }: NotificationPageQuery): Promise<Result<NotificationPage>> {
    try {
      const [page, unread] = await Promise.all([
        this.pool.query(
          `SELECT ${COLUMNS}
           FROM notifications
           WHERE user_id = $1
           ORDER BY created_at DESC, id DESC
           LIMIT $2 OFFSET $3`,
          [userId, limit, offset]
        ),
        this.pool.query("SELECT count(*)::int AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL", [userId]),
      ]);
      return Result.ok({ notifications: page.rows.map(toEntity), unreadCount: unread.rows[0].count });
    } catch (error) {
      console.error("Error getting notifications:", describeError(error));
      return Result.fail("Failed to get notifications");
    }
  }

  async markRead(id: string, userId: string, readAt: Date): Promise<Result<UserNotification | null>> {
    try {
      const { rows } = await this.pool.query(
        `UPDATE notifications SET read_at = COALESCE(read_at, $3)
         WHERE id = $1 AND user_id = $2
         RETURNING ${COLUMNS}`,
        [id, userId, readAt]
      );
      return Result.ok(rows[0] ? toEntity(rows[0]) : null);
    } catch (error) {
      console.error("Error marking notification as read:", describeError(error));
      return Result.fail("Failed to mark notification as read");
    }
  }

  async markAllRead(userId: string, readAt: Date): Promise<Result<number>> {
    try {
      const res = await this.pool.query(
        "UPDATE notifications SET read_at = $2 WHERE user_id = $1 AND read_at IS NULL",
        [userId, readAt]
      );
      return Result.ok(res.rowCount ?? 0);
    } catch (error) {
      console.error("Error marking notifications as read:", describeError(error));
      return Result.fail("Failed to mark notifications as read");
    }
  }

  async deleteOlderThan(cutoff: Date): Promise<Result<number>> {
    try {
      const res = await this.pool.query("DELETE FROM notifications WHERE created_at < $1", [cutoff]);
      return Result.ok(res.rowCount ?? 0);
    } catch (error) {
      console.error("Error deleting expired notifications:", describeError(error));
      return Result.fail("Failed to delete expired notifications");
    }
  }
}
