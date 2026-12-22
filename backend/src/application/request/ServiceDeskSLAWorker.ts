import { IRequestRepository, Request } from "../../domain/repositories/IRequestRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { TicketAutoRouter } from "../../domain/services/TicketAutoRouter";
import { Result } from "../../shared/Result";

export interface SlaWorkerTickResult {
  checked: number;
  breached: number;
  newlyBreached: number;
}

export class ServiceDeskSLAWorker {
  private timer: NodeJS.Timeout | null = null;
  private isTicking = false;

  constructor(
    private readonly requestRepo: IRequestRepository,
    private readonly auditRepo?: IAuditRepository
  ) {}

  public start(intervalMs = 60000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick()
        .then((result) => {
          if (result.isFailure) console.error("ServiceDeskSLAWorker tick failed:", result.error);
        })
        .catch((err) => {
          console.error("ServiceDeskSLAWorker tick error:", err);
        });
    }, intervalMs);
    // Unref so the process doesn't hang in tests or shutdown
    if (typeof this.timer?.unref === "function") {
      this.timer.unref();
    }
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async tick(): Promise<Result<SlaWorkerTickResult>> {
    if (this.isTicking) {
      return Result.ok({ checked: 0, breached: 0, newlyBreached: 0 });
    }

    this.isTicking = true;
    try {
      const activeRes = await this.requestRepo.getActive();
      if (activeRes.isFailure || !activeRes.value) {
        return Result.fail(activeRes.error || "Failed to retrieve active requests");
      }

      const now = new Date();
      let checked = 0;
      let breached = 0;
      let newlyBreached = 0;

      for (const req of activeRes.value) {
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

        // Только поля SLA: остальное могли изменить после чтения, заявку — закрыть (BE-130)
        const saved = await this.requestRepo.updateSla(req.id, slaDeadline, isBreached || Boolean(req.slaBreached));
        if (saved.isFailure) {
          console.error("Failed to update request SLA:", req.id, saved.error);
          continue;
        }
        if (!saved.value || !isNewlyBreached) continue;

        newlyBreached++;
        await this.recordBreach(req, slaDeadline, now);
      }

      return Result.ok({ checked, breached, newlyBreached });
    } finally {
      this.isTicking = false;
    }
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
