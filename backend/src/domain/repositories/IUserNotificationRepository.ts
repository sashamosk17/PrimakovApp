import { NewUserNotification, UserNotification } from "../entities/UserNotification";
import { Result } from "../../shared/Result";

export interface NotificationPageQuery {
  limit: number;
  offset: number;
}

export interface NotificationPage {
  notifications: UserNotification[];
  /** По всему списку пользователя, а не по странице. */
  unreadCount: number;
}

/** Список уведомлений пользователя (BE-176). Настройки уведомлений — в `INotificationRepository`. */
export interface IUserNotificationRepository {
  /** Одним запросом. Повторы `dedupeKey` и удалённые получатели пропускаются. Возвращает число созданных. */
  saveMany(notifications: NewUserNotification[], createdAt: Date): Promise<Result<number>>;
  /** Новые сначала. */
  getPage(userId: string, page: NotificationPageQuery): Promise<Result<NotificationPage>>;
  /** Время первого прочтения не меняется. null — у этого пользователя такого уведомления нет. */
  markRead(id: string, userId: string, readAt: Date): Promise<Result<UserNotification | null>>;
  /** Возвращает число отмеченных. */
  markAllRead(userId: string, readAt: Date): Promise<Result<number>>;
  /** Удаляет созданные раньше cutoff, прочитанные и нет. Возвращает число удалённых. */
  deleteOlderThan(cutoff: Date): Promise<Result<number>>;
}
