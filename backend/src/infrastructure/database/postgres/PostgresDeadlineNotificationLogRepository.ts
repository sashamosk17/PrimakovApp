import { Pool } from "pg";
import { IDeadlineNotificationLogRepository } from "../../../domain/repositories/IDeadlineNotificationLogRepository";
import { Result } from "../../../shared/Result";
import { describeError } from "../../../shared/describeError";

export class PostgresDeadlineNotificationLogRepository implements IDeadlineNotificationLogRepository {
  constructor(private readonly pool: Pool) {}

  async hasNotificationBeenSent(deadlineId: string, hoursThreshold: 24 | 2): Promise<Result<boolean>> {
    try {
      const type = `${hoursThreshold}h`;
      const query = `
        SELECT 1 FROM deadline_notifications
        WHERE deadline_id = $1 AND notification_type = $2
        LIMIT 1
      `;
      const res = await this.pool.query(query, [deadlineId, type]);
      return Result.ok(res.rows.length > 0);
    } catch (error) {
      console.error("Error checking deadline notification status:", describeError(error));
      return Result.fail("Failed to check deadline notification status");
    }
  }

  async markNotificationSent(
    deadlineId: string,
    hoursThreshold: 24 | 2,
    sentAt: Date,
    dueDate: Date
  ): Promise<Result<boolean>> {
    try {
      const type = `${hoursThreshold}h`;
      // FOR SHARE ждёт идущий перенос срока и проверяет срок после него. Точность Date — миллисекунды
      const query = `
        INSERT INTO deadline_notifications (deadline_id, notification_type, sent_at)
        SELECT d.id, $2, $3::timestamptz
        FROM deadlines d
        WHERE d.id = $1 AND d.status = 'PENDING' AND date_trunc('milliseconds', d.due_date) = $4
        FOR SHARE OF d
        ON CONFLICT (deadline_id, notification_type) DO NOTHING
      `;
      const res = await this.pool.query(query, [deadlineId, type, sentAt, dueDate]);
      return Result.ok(res.rowCount === 1);
    } catch (error) {
      console.error("Error logging deadline notification:", describeError(error));
      return Result.fail("Failed to log deadline notification");
    }
  }

  async unmarkNotificationSent(deadlineId: string, hoursThreshold: 24 | 2): Promise<Result<void>> {
    try {
      await this.pool.query(
        "DELETE FROM deadline_notifications WHERE deadline_id = $1 AND notification_type = $2",
        [deadlineId, `${hoursThreshold}h`]
      );
      return Result.ok();
    } catch (error) {
      console.error("Error removing deadline notification log:", describeError(error));
      return Result.fail("Failed to remove deadline notification log");
    }
  }
}

