import { NewUserNotification } from "../../domain/entities/UserNotification";
import { leavePeriod } from "../../domain/entities/WeekendLeaveRequest";
import { IBoardingRepository, LeaveDecision, UnnotifiedDecision } from "../../domain/repositories/IBoardingRepository";
import { storageFailure } from "../../shared/storageFailure";
import { formatDateKey, moscowDateKey } from "../../shared/utils/moscowTime";
import { CreateNotificationsUseCase } from "./CreateNotificationsUseCase";

/** Сколько пропущенных уведомлений досылается за раз. */
const RESEND_BATCH = 100;

export interface LeaveDecisionEvent {
  requestIds: string[];
  /** Решил не сотрудник: заявка просрочена (BE-219). */
  expired?: boolean;
}

/** Решение по заявке на выезд: уведомление её автору (BE-176). */
export class NotifyLeaveDecisionUseCase {
  constructor(
    private readonly boardingRepo: IBoardingRepository,
    private readonly createNotifications: CreateNotificationsUseCase
  ) {}

  /** Не бросает: решение уже сохранено, сбой остаётся в логе. */
  public async execute(event: LeaveDecisionEvent): Promise<void> {
    if (event.requestIds.length === 0) return;
    try {
      const leaves = await this.boardingRepo.findLeaveRequestsByIds(event.requestIds);
      await this.deliver(leaves.map((leave) => ({ leave, expired: event.expired === true })));
    } catch (error) {
      storageFailure(`Failed to notify about ${event.requestIds.length} leave decisions`, error);
    }
  }

  /** Досылает уведомления, которые не сохранились из-за сбоя (BE-257). Не бросает. */
  public async resendMissed(): Promise<void> {
    try {
      const missed = await this.boardingRepo.findUnnotifiedDecisions(RESEND_BATCH);
      if (missed.length > 0) await this.deliver(missed);
    } catch (error) {
      storageFailure("Failed to resend leave decision notifications", error);
    }
  }

  /** Повторную запись о той же заявке отсекает ключ, поэтому сбой после сохранения дубля не даёт. */
  private async deliver(decisions: UnnotifiedDecision[]): Promise<void> {
    const saved = await this.createNotifications.execute(decisions.map(leaveNotification));
    if (saved.isSuccess) await this.boardingRepo.markDecisionsNotified(decisions.map(({ leave }) => leave.id));
  }
}

/** Из заявки — только день выезда: без него не понять, о какой из заявок речь. */
function leaveNotification({ leave, expired }: UnnotifiedDecision): NewUserNotification {
  const { start } = leavePeriod(leave.departureDate, leave.returnDate);
  // Дата старой заявки может не разобраться
  const day = Number.isNaN(start) ? "" : ` ${formatDateKey(moscowDateKey(new Date(start)))}`;
  const decision: LeaveDecision = leave.status === "APPROVED" ? "APPROVED" : "REJECTED";
  const verdict = decision === "APPROVED" ? "одобрена" : "отклонена";
  const reason = expired ? " автоматически: до даты возвращения её не рассмотрели" : "";
  return {
    userId: leave.studentId,
    type: "LEAVE_DECISION",
    title: `Заявка на выезд ${verdict}`,
    body: `Ваша заявка на выезд${day} ${verdict}${reason}.`,
    data: { leaveRequestId: leave.id, decision },
    dedupeKey: `leave:${leave.id}`,
  };
}
