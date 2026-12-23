import { IUserNotificationRepository } from "../../domain/repositories/IUserNotificationRepository";
import { Result } from "../../shared/Result";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface NotificationRetentionOptions {
  retentionDays: number;
  now?: () => Date;
}

/** Удаляет уведомления старше срока хранения, прочитанные и нет. */
export class PurgeExpiredNotificationsUseCase {
  private readonly retentionDays: number;
  private readonly now: () => Date;

  constructor(private readonly notificationRepo: IUserNotificationRepository, options: NotificationRetentionOptions) {
    if (!Number.isInteger(options.retentionDays) || options.retentionDays < 1) {
      throw new Error(`Invalid notification retention period: ${options.retentionDays}`);
    }
    this.retentionDays = options.retentionDays;
    this.now = options.now ?? (() => new Date());
  }

  public async execute(): Promise<Result<number>> {
    const cutoff = new Date(this.now().getTime() - this.retentionDays * DAY_MS);
    return this.notificationRepo.deleteOlderThan(cutoff);
  }
}
