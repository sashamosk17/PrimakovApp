export type NotificationType = "DEADLINE_ALERT" | "SCHEDULE_CHANGE" | "LEAVE_DECISION";

export interface NewUserNotification {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  /** Ссылка на сущность и поля для экрана. Без контактов, причин и ФИО других людей. */
  data: Record<string, unknown>;
  /** Событие с тем же ключом у того же пользователя второй раз не записывается. */
  dedupeKey?: string;
}

/** Уведомление в списке пользователя (BE-176). */
export interface UserNotification extends Omit<NewUserNotification, "dedupeKey"> {
  id: string;
  createdAt: Date;
  /** null — не прочитано. */
  readAt: Date | null;
}
