import {
  IUserNotificationRepository,
  NotificationPage,
  NotificationPageQuery,
} from "../../domain/repositories/IUserNotificationRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export class GetNotificationsUseCase {
  constructor(private readonly notificationRepo: IUserNotificationRepository) {}

  public async execute(userId: string, page: NotificationPageQuery): Promise<Result<NotificationPage>> {
    const result = await this.notificationRepo.getPage(userId, page);
    return result.isFailure ? storageFailure("Failed to get notifications", result.error) : result;
  }
}
