import { INotificationRepository } from "../../domain/repositories/INotificationRepository";
import { NotificationPreferences } from "../../domain/entities/NotificationPreferences";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export class GetNotificationSettingsUseCase {
  constructor(private readonly notificationRepository: INotificationRepository) {}

  public async execute(userId: string): Promise<Result<NotificationPreferences>> {
    if (!userId) {
      return Result.fail("User ID is required");
    }

    const result = await this.notificationRepository.findByUserId(userId);
    return result.isFailure ? storageFailure("Failed to get notification settings", result.error) : result;
  }
}

