import { NotificationPreferences, NotificationPreferencesChanges } from "../entities/NotificationPreferences";
import { Result } from "../../shared/Result";

export interface INotificationRepository {
  findByUserId(userId: string): Promise<Result<NotificationPreferences>>;
  /** Только сохранённые настройки; кого нет в ответе — у того значения по умолчанию. */
  findByUserIds(userIds: string[]): Promise<Result<NotificationPreferences[]>>;
  /** Атомарно меняет только переданные поля; настроек ещё нет — остальные берутся по умолчанию. */
  update(userId: string, changes: NotificationPreferencesChanges): Promise<Result<NotificationPreferences>>;
}

