import { NewUserNotification } from "../../domain/entities/UserNotification";
import { leavePeriod, WeekendLeaveRequest } from "../../domain/entities/WeekendLeaveRequest";
import { IBoardingRepository, LeaveDecision } from "../../domain/repositories/IBoardingRepository";
import { storageFailure } from "../../shared/storageFailure";
import { formatDateKey, moscowDateKey } from "../../shared/utils/moscowTime";
import { CreateNotificationsUseCase } from "./CreateNotificationsUseCase";

export interface LeaveDecisionEvent {
  requestIds: string[];
  decision: LeaveDecision;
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
      await this.createNotifications.execute(leaves.map((leave) => leaveNotification(leave, event)));
    } catch (error) {
      storageFailure(`Failed to notify about ${event.requestIds.length} leave decisions`, error);
    }
  }
}

/** Из заявки — только день выезда: без него не понять, о какой из заявок речь. */
function leaveNotification(leave: WeekendLeaveRequest, { decision, expired }: LeaveDecisionEvent): NewUserNotification {
  const { start } = leavePeriod(leave.departureDate, leave.returnDate);
  // Дата старой заявки может не разобраться
  const day = Number.isNaN(start) ? "" : ` ${formatDateKey(moscowDateKey(new Date(start)))}`;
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
