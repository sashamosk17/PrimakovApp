import { Deadline } from "../../domain/entities/Deadline";
import { IDeadlineRepository } from "../../domain/repositories/IDeadlineRepository";
import { INotificationRepository } from "../../domain/repositories/INotificationRepository";
import { IDeadlineNotificationLogRepository } from "../../domain/repositories/IDeadlineNotificationLogRepository";
import {
  IPushNotificationService,
  PushNotificationPayload,
} from "../../domain/services/IPushNotificationService";
import { CreateNotificationsUseCase } from "../notification/CreateNotificationsUseCase";
import { Result } from "../../shared/Result";
import { DeadlineStatus } from "../../domain/value-objects/DeadlineStatus";
import { storageFailure } from "../../shared/storageFailure";
import { describeError } from "../../shared/describeError";

export interface ProcessDeadlineNotificationsInput {
  referenceTime?: Date;
  /** Проверяется перед каждым дедлайном: true — остальные оставить следующему запуску. */
  shouldStop?: () => boolean;
}

export interface ProcessDeadlineNotificationsOutput {
  checkedCount: number;
  sentCount: number;
}

/** Сколько напоминаний пишется в список одним запросом. */
const LIST_BATCH = 500;

interface DeadlineReminder {
  payload: PushNotificationPayload;
  deadlineId: string;
  threshold: 24 | 2;
  /** Входит в ключ: о перенесённом сроке в списке появится новая запись. */
  dueDate: Date;
  pushEnabled: boolean;
}

export class ProcessDeadlineNotificationsUseCase {
  constructor(
    private readonly deadlineRepo: IDeadlineRepository,
    private readonly notificationRepo: INotificationRepository,
    private readonly logRepo: IDeadlineNotificationLogRepository,
    private readonly pushService: IPushNotificationService,
    private readonly createNotifications?: CreateNotificationsUseCase
  ) {}

  public async execute(
    input: ProcessDeadlineNotificationsInput = {}
  ): Promise<Result<ProcessDeadlineNotificationsOutput>> {
    try {
      const refTime = input.referenceTime || new Date();

      const deadlinesRes = await this.deadlineRepo.getPendingDeadlines();
      if (deadlinesRes.isFailure || !deadlinesRes.value) {
        return storageFailure("Failed to load pending deadlines", deadlinesRes.error);
      }

      const pendingDeadlines = deadlinesRes.value.filter(
        (d): d is Deadline & { dueDate: Date } => d.status === DeadlineStatus.PENDING && d.dueDate !== null
      );

      const reminders: DeadlineReminder[] = [];

      for (const deadline of pendingDeadlines) {
        if (input.shouldStop?.()) break;

        const diffMs = deadline.dueDate.getTime() - refTime.getTime();
        const hoursRemaining = diffMs / (1000 * 60 * 60);

        // We target deadlines within 24h and 2h windows
        let threshold: 24 | 2 | null = null;
        if (hoursRemaining <= 2 && hoursRemaining > 0) {
          threshold = 2;
        } else if (hoursRemaining <= 24 && hoursRemaining > 2) {
          threshold = 24;
        }

        if (threshold === null) {
          continue;
        }

        // Дедупликация: если журнал не прочитать, не шлём — повтор на следующем тике (BE-107)
        const sentRes = await this.logRepo.hasNotificationBeenSent(deadline.id, threshold);
        if (sentRes.isFailure) {
          console.error(
            `Deadline notification skipped: log check failed for deadline ${deadline.id} (${threshold}h): ${sentRes.error}`
          );
          continue;
        }
        if (sentRes.value) {
          continue;
        }

        // Check user notification preferences
        // Настройки не прочитать — не шлём: пользователь мог их отключить; повтор на следующем тике (BE-166)
        const prefRes = await this.notificationRepo.findByUserId(deadline.userId);
        if (prefRes.isFailure) {
          console.error(
            `Deadline notification skipped: preferences check failed for deadline ${deadline.id} (${threshold}h): ${prefRes.error}`
          );
          continue;
        }
        if (!prefRes.value.deadlineNotifications) {
          continue;
        }

        // Format push payload
        const subjectPart = deadline.subject ? ` (${deadline.subject})` : "";
        const title =
          threshold === 2
            ? "Срочно! Дедлайн через 2 часа"
            : "Напоминание о дедлайне (24 ч)";
        const body =
          threshold === 2
            ? `До сдачи задачи "${deadline.title}"${subjectPart} осталось всего 2 часа! Поторопитесь.`
            : `Напоминаем: срок сдачи задачи "${deadline.title}"${subjectPart} истекает через 24 часа.`;

        const payload: PushNotificationPayload = {
          userId: deadline.userId,
          title,
          body,
          data: {
            type: "DEADLINE_ALERT",
            deadlineId: deadline.id,
            hoursRemaining: threshold,
            title: deadline.title,
            subject: deadline.subject,
            dueDate: deadline.dueDate.toISOString(),
          },
        };

        const { pushEnabled } = prefRes.value;
        reminders.push({ payload, deadlineId: deadline.id, threshold, dueDate: deadline.dueDate, pushEnabled });
      }

      let sentCount = 0;
      for (let start = 0; start < reminders.length; start += LIST_BATCH) {
        if (input.shouldStop?.()) break;
        sentCount += await this.deliver(reminders.slice(start, start + LIST_BATCH), refTime, input.shouldStop);
      }

      return Result.ok({
        checkedCount: pendingDeadlines.length,
        sentCount,
      });
    } catch (error) {
      return storageFailure("Failed to process deadline notifications", error);
    }
  }

  /**
   * Сначала список на сервере (BE-176), затем push. Список не записался — push не шлём и порог не занимаем:
   * следующий тик повторит оба. Повторную запись в список отсекает ключ. Возвращает число отправленных push.
   */
  private async deliver(reminders: DeadlineReminder[], refTime: Date, shouldStop?: () => boolean): Promise<number> {
    const listed = await this.createNotifications?.execute(
      reminders.map(({ payload, deadlineId, threshold, dueDate }) => ({
        userId: payload.userId,
        type: "DEADLINE_ALERT",
        title: payload.title,
        body: payload.body,
        data: payload.data,
        dedupeKey: `deadline:${deadlineId}:${threshold}h:${dueDate.toISOString()}`,
      })),
      refTime
    );
    if (listed?.isFailure) {
      console.error(`Deadline notifications postponed: ${reminders.length} reminders were not saved to the list`);
      return 0;
    }

    let sentCount = 0;
    for (const reminder of reminders) {
      if (shouldStop?.()) break;
      if (reminder.pushEnabled && (await this.sendOnce(reminder, refTime))) sentCount++;
    }
    return sentCount;
  }

  /**
   * Порог занимается в журнале до отправки: из параллельных запусков (воркер и ручной) шлёт один (BE-152).
   * Неудачная отправка освобождает порог. Падение процесса между записью и отправкой теряет одно
   * напоминание — это лучше, чем дубль. Срок перенесли или дедлайн выполнили — не шлём (BE-257).
   */
  private async sendOnce(reminder: DeadlineReminder, sentAt: Date): Promise<boolean> {
    const { payload, deadlineId, threshold, dueDate } = reminder;
    const claim = await this.logRepo.markNotificationSent(deadlineId, threshold, sentAt, dueDate);
    if (claim.isFailure) {
      console.error(`Deadline notification skipped: log write failed for deadline ${deadlineId} (${threshold}h): ${claim.error}`);
      return false;
    }
    if (!claim.value) return false;

    const failure = await this.trySend(payload);
    if (failure === undefined) return true;

    console.error(`Deadline notification not sent for deadline ${deadlineId} (${threshold}h):`, describeError(failure));
    const release = await this.logRepo.unmarkNotificationSent(deadlineId, threshold);
    if (release.isFailure) {
      console.error(`Deadline notification will not be retried for deadline ${deadlineId} (${threshold}h): ${release.error}`);
    }
    return false;
  }

  /** Причина неудачи; undefined — отправлено. */
  private async trySend(payload: PushNotificationPayload): Promise<unknown> {
    try {
      const result = await this.pushService.send(payload);
      return result.isSuccess ? undefined : (result.error ?? "unknown error");
    } catch (error) {
      return error ?? "unknown error";
    }
  }
}

