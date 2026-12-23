import { Result } from "../../shared/Result";

export interface IDeadlineNotificationLogRepository {
  /** Сбой чтения — `Result.fail`: вызывающий не должен считать, что уведомления не было. */
  hasNotificationBeenSent(deadlineId: string, hoursThreshold: 24 | 2): Promise<Result<boolean>>;
  /** Атомарно занимает порог: true — записал этот вызов, false — порог уже отмечен (в том числе параллельно). */
  markNotificationSent(deadlineId: string, hoursThreshold: 24 | 2, sentAt: Date, dueDate: Date): Promise<Result<boolean>>;
  /** Снимает отметку, если уведомление не ушло: следующий запуск повторит отправку. */
  unmarkNotificationSent(deadlineId: string, hoursThreshold: 24 | 2): Promise<Result<void>>;
}

