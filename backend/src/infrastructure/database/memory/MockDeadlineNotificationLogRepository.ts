import { IDeadlineNotificationLogRepository } from "../../../domain/repositories/IDeadlineNotificationLogRepository";
import { Result } from "../../../shared/Result";

export class MockDeadlineNotificationLogRepository implements IDeadlineNotificationLogRepository {
  private logs: Map<string, Date> = new Map();

  private key(deadlineId: string, hoursThreshold: 24 | 2): string {
    return `${deadlineId}_${hoursThreshold}h`;
  }

  async hasNotificationBeenSent(deadlineId: string, hoursThreshold: 24 | 2): Promise<Result<boolean>> {
    return Result.ok(this.logs.has(this.key(deadlineId, hoursThreshold)));
  }

  async markNotificationSent(
    deadlineId: string,
    hoursThreshold: 24 | 2,
    sentAt: Date,
    _dueDate: Date
  ): Promise<Result<boolean>> {
    const key = this.key(deadlineId, hoursThreshold);
    if (this.logs.has(key)) return Result.ok(false);
    this.logs.set(key, sentAt);
    return Result.ok(true);
  }

  async unmarkNotificationSent(deadlineId: string, hoursThreshold: 24 | 2): Promise<Result<void>> {
    this.logs.delete(this.key(deadlineId, hoursThreshold));
    return Result.ok();
  }

  clear(): void {
    this.logs.clear();
  }
}

