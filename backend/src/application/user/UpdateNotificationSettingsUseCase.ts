import { INotificationRepository } from "../../domain/repositories/INotificationRepository";
import { NotificationPreferences, NotificationPreferencesChanges } from "../../domain/entities/NotificationPreferences";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

export interface UpdateNotificationSettingsInput extends NotificationPreferencesChanges {
  userId: string;
}

export class UpdateNotificationSettingsUseCase {
  constructor(private readonly notificationRepository: INotificationRepository) {}

  public async execute(input: UpdateNotificationSettingsInput): Promise<Result<NotificationPreferences>> {
    const { userId, ...changes } = input;
    if (!userId) {
      return Result.fail("User ID is required");
    }

    const result = await this.notificationRepository.update(userId, changes);
    return result.isFailure ? storageFailure("Failed to save notification settings", result.error) : result;
  }
}
