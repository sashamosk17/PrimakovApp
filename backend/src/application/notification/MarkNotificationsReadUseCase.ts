import { UserNotification } from "../../domain/entities/UserNotification";
import { IUserNotificationRepository } from "../../domain/repositories/IUserNotificationRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

/** И для чужого уведомления: ответ не выдаёт, что оно существует. */
export const NOTIFICATION_NOT_FOUND = "Notification not found";

/** Отметка своих уведомлений прочитанными; повторная ничего не меняет. */
export class MarkNotificationsReadUseCase {
  constructor(
    private readonly notificationRepo: IUserNotificationRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  public async one(notificationId: string, userId: string): Promise<Result<UserNotification>> {
    const result = await this.notificationRepo.markRead(notificationId, userId, this.now());
    if (result.isFailure) return storageFailure("Failed to mark notification as read", result.error);
    return result.value ? Result.ok(result.value) : Result.fail(NOTIFICATION_NOT_FOUND);
  }

  /** Возвращает число отмеченных. */
  public async all(userId: string): Promise<Result<number>> {
    const result = await this.notificationRepo.markAllRead(userId, this.now());
    return result.isFailure ? storageFailure("Failed to mark all notifications as read", result.error) : result;
  }
}
