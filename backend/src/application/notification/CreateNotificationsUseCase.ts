import { NotificationPreferences } from "../../domain/entities/NotificationPreferences";
import { NewUserNotification } from "../../domain/entities/UserNotification";
import { INotificationRepository } from "../../domain/repositories/INotificationRepository";
import { IUserNotificationRepository } from "../../domain/repositories/IUserNotificationRepository";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

const OPERATION = "Failed to save user notifications";

/** Пишет уведомления в списки пользователей (BE-176) с учётом их настроек. Push отправляется отдельно. */
export class CreateNotificationsUseCase {
  constructor(
    private readonly notificationRepo: IUserNotificationRepository,
    private readonly preferencesRepo: INotificationRepository
  ) {}

  /** Не бросает: сбой остаётся в логе и не отменяет событие, о котором уведомляют. Возвращает число созданных. */
  public async execute(drafts: NewUserNotification[], createdAt: Date = new Date()): Promise<Result<number>> {
    if (drafts.length === 0) return Result.ok(0);
    try {
      const userIds = [...new Set(drafts.map((draft) => draft.userId))];
      const saved = await this.preferencesRepo.findByUserIds(userIds);
      // Настройки не прочитать — не пишем: пользователь мог выключить этот тип
      if (saved.isFailure) return storageFailure(OPERATION, saved.error);

      const preferences = new Map(saved.value.map((prefs) => [prefs.userId.toLowerCase(), prefs]));
      const allowed = drafts.filter(({ userId, type }) =>
        (preferences.get(userId.toLowerCase()) ?? new NotificationPreferences(userId)).allows(type)
      );
      if (allowed.length === 0) return Result.ok(0);

      const created = await this.notificationRepo.saveMany(allowed, createdAt);
      return created.isFailure ? storageFailure(OPERATION, created.error) : created;
    } catch (error) {
      return storageFailure(OPERATION, error);
    }
  }
}
