import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { IBoardingRepository } from "../../domain/repositories/IBoardingRepository";
import { NotifyLeaveDecisionUseCase } from "../notification/NotifyLeaveDecisionUseCase";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";

/** Сколько заявок закрывается одним запросом. */
export const LEAVE_EXPIRY_BATCH = 100;

const DEFAULT_INTERVAL_MS = 15 * 60 * 1000;

/** Отклоняет заявки на выезд, которые никто не решил до даты возвращения (BE-219), и досылает уведомления о решениях (BE-257). */
export class LeaveRequestExpiryWorker {
  private timer: NodeJS.Timeout | null = null;
  private currentTick: Promise<Result<number>> | null = null;
  private stopRequested = false;

  constructor(
    private readonly boardingRepository: IBoardingRepository,
    private readonly auditRepository: IAuditRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly notifyDecision?: NotifyLeaveDecisionUseCase
  ) {}

  /** Первый тик — сразу: после простоя сервера просроченные могли накопиться. */
  public start(intervalMs = DEFAULT_INTERVAL_MS): void {
    if (this.timer) return;
    this.stopRequested = false;
    // tick не бросает: сбои он возвращает в Result и пишет в лог
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref();
    void this.tick();
  }

  /** Ждёт идущий тик: закрытая заявка без записи в аудите осталась бы без следа (BE-226). */
  public async stop(): Promise<void> {
    this.stopRequested = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await this.currentTick;
  }

  /** Возвращает число закрытых заявок. */
  public async tick(): Promise<Result<number>> {
    if (this.currentTick) return Result.ok(0);

    this.currentTick = this.closeExpired();
    try {
      return await this.currentTick;
    } finally {
      this.currentTick = null;
    }
  }

  /** Не бросает. После stop() дописывает аудит и уведомления текущей пачки и не берёт следующую. */
  private async closeExpired(): Promise<Result<number>> {
    try {
      await this.notifyDecision?.resendMissed();
      const now = this.now();
      let total = 0;
      let taken: number;
      // Пропущенные ждут следующего тика, иначе они занимали бы место в каждой пачке (BE-233)
      let skipped: string[] = [];
      do {
        const batch = await this.boardingRepository.closeEndedPendingLeaves(now, LEAVE_EXPIRY_BATCH, skipped);
        for (const id of batch.closedIds) await this.recordExpiry(id);
        await this.notifyDecision?.execute({ requestIds: batch.closedIds, expired: true });
        total += batch.closedIds.length;
        taken = batch.closedIds.length + batch.skippedIds.length;
        skipped = [...skipped, ...batch.skippedIds];
      } while (taken === LEAVE_EXPIRY_BATCH && !this.stopRequested);
      return Result.ok(total);
    } catch (error) {
      return storageFailure("Failed to close expired leave requests", error);
    }
  }

  /** Ученик и даты выезда в журнал не попадают. Сбой журнала не отменяет закрытие. */
  private async recordExpiry(requestId: string): Promise<void> {
    const operation = `Failed to write expiry audit record for leave request ${requestId}`;
    try {
      const recorded = await this.auditRepository.record({
        userId: null,
        userEmail: "leave-expiry@primakov.school",
        userName: "Leave Request Expiry Worker",
        action: "LEAVE_REQUEST_STATUS_CHANGED",
        entity: "BOARDING",
        entityId: requestId,
        details: { from: "PENDING", to: "REJECTED", reason: "EXPIRED", source: "SYSTEM" },
      });
      if (recorded.isFailure) storageFailure(operation, recorded.error);
    } catch (error) {
      storageFailure(operation, error);
    }
  }
}
