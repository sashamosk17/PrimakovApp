import { Result } from "../../shared/Result";

export interface IDeadlineNotificationLogRepository {
  /** Сбой чтения — `Result.fail`: вызывающий не должен считать, что уведомления не было. */
  hasNotificationBeenSent(deadlineId: string, hoursThreshold: 24 | 2): Promise<Result<boolean>>;
  markNotificationSent(deadlineId: string, hoursThreshold: 24 | 2, sentAt: Date): Promise<Result<void>>;
}

