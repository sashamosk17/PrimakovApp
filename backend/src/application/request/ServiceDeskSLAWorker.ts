import { IRequestRepository, Request } from "../../domain/repositories/IRequestRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { TicketAutoRouter } from "../../domain/services/TicketAutoRouter";
import { Result } from "../../shared/Result";
import { describeError } from "../../shared/describeError";

export interface SlaWorkerTickResult {
  checked: number;
  breached: number;
  newlyBreached: number;
}

export class ServiceDeskSLAWorker {
  private timer: NodeJS.Timeout | null = null;
  private currentTick: Promise<Result<SlaWorkerTickResult>> | null = null;
  private stopRequested = false;

  constructor(
    private readonly requestRepo: IRequestRepository,
    private readonly auditRepo?: IAuditRepository
  ) {}

  public start(intervalMs = 60000): void {
    if (this.timer) return;
    this.stopRequested = false;
    this.timer = setInterval(() => {
      this.tick()
        .then((result) => {
          if (result.isFailure) console.error("ServiceDeskSLAWorker tick failed:", result.error);
        })
        .catch((err) => {
          console.error("ServiceDeskSLAWorker tick error:", describeError(err));
        });
    }, intervalMs);
    // Unref so the process doesn't hang in tests or shutdown
    if (typeof this.timer?.unref === "function") {
      this.timer.unref();
    }
  }

  /** Waits for the running tick: a saved breach without its audit record is never recorded later (BE-226). */
  public async stop(): Promise<void> {
    this.stopRequested = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    // A failed tick is reported by its caller
    await this.currentTick?.catch(() => undefined);
  }

  public async tick(): Promise<Result<SlaWorkerTickResult>> {
    if (this.currentTick) {
      return Result.ok({ checked: 0, breached: 0, newlyBreached: 0 });
    }

    this.currentTick = this.checkActiveRequests();
    try {
      return await this.currentTick;
    } finally {
      this.currentTick = null;
    }
  }

  private async checkActiveRequests(): Promise<Result<SlaWorkerTickResult>> {
    const activeRes = await this.requestRepo.getActive();
    if (activeRes.isFailure || !activeRes.value) {
      return Result.fail(activeRes.error || "Failed to retrieve active requests");
    }

    const now = new Date();
    let checked = 0;
    let breached = 0;
    let newlyBreached = 0;

    for (const req of activeRes.value) {
      if (this.stopRequested) break;
      if (req.status === "COMPLETED" || req.status === "CANCELLED") {
        continue;
      }

      checked++;

      const slaDeadline =
        req.slaDeadlineAt ?? TicketAutoRouter.calculateSlaDeadline(req.createdAt, req.priority);
      const isBreached = now > slaDeadline;
      if (isBreached) breached++;

      const isNewlyBreached = isBreached && !req.slaBreached;
      if (req.slaDeadlineAt && !isNewlyBreached) continue;

      // Только поля SLA: остальное могли изменить после чтения, заявку — закрыть (BE-130).
      // Если сменили приоритет, срок уже другой: его проверит следующий тик (BE-230)
      const saved = await this.requestRepo.updateSla(
        req.id,
        slaDeadline,
        isBreached || Boolean(req.slaBreached),
        req.priority
      );
      if (saved.isFailure) {
        console.error("Failed to update request SLA:", req.id, saved.error);
        continue;
      }
      if (!saved.value || !isNewlyBreached) continue;

      newlyBreached++;
      await this.recordBreach(req, slaDeadline, now);
    }

    return Result.ok({ checked, breached, newlyBreached });
  }

  private async recordBreach(req: Request, slaDeadline: Date, breachedAt: Date): Promise<void> {
    if (!this.auditRepo) return;
    await this.auditRepo.record({
      userId: null,
      userEmail: "sla-watchdog@primakov.school",
      userName: "SLA Watchdog Worker",
      action: "SLA_BREACH_DETECTED",
      entity: "REQUEST",
      entityId: req.id,
      details: {
        priority: req.priority,
        type: req.type,
        slaDeadlineAt: slaDeadline.toISOString(),
        breachedAt: breachedAt.toISOString(),
        source: "SYSTEM", // no fake client IP for a background job
      },
    });
  }
}
