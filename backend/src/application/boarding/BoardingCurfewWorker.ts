import { isOnCampus } from "../../domain/entities/BoardingCheckIn";
import { IBoardingRepository, BoardingRosterItem } from "../../domain/repositories/IBoardingRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { Result } from "../../shared/Result";
import {
  BoardingHours,
  DEFAULT_BOARDING_HOURS,
  assertBoardingHours,
  curfewNightStart,
  isWithinCurfewWindow,
  rosterCheckInCutoff,
} from "./curfewClock";
import { errorMessage } from "../../shared/errorMessage";
import { describeError } from "../../shared/describeError";

export { isWithinCurfewWindow };

export interface CurfewCheckReport {
  totalBoardingStudents: number;
  presentCount: number;
  onLeaveCount: number;
  unaccountedAbsences: BoardingRosterItem[];
}

export interface CurfewWorkerOptions extends Partial<BoardingHours> {
  /** Clock, injectable for tests. */
  now?: () => Date;
}

const VIOLATION_ACTION = "BOARDING_CURFEW_VIOLATION";

const emptyReport = (): CurfewCheckReport => ({
  totalBoardingStudents: 0,
  presentCount: 0,
  onLeaveCount: 0,
  unaccountedAbsences: [],
});

export class BoardingCurfewWorker {
  private timer: NodeJS.Timeout | null = null;
  private currentTick: Promise<Result<CurfewCheckReport>> | null = null;
  private readonly now: () => Date;
  private readonly hours: BoardingHours;

  constructor(
    private readonly boardingRepo: IBoardingRepository,
    private readonly auditRepo?: IAuditRepository,
    options: CurfewWorkerOptions = {}
  ) {
    this.now = options.now ?? (() => new Date());
    this.hours = {
      curfewTime: options.curfewTime ?? DEFAULT_BOARDING_HOURS.curfewTime,
      wakeUpTime: options.wakeUpTime ?? DEFAULT_BOARDING_HOURS.wakeUpTime,
      eveningCheckInFrom: options.eveningCheckInFrom ?? DEFAULT_BOARDING_HOURS.eveningCheckInFrom,
    };
    // Fail fast on misconfiguration instead of on every tick.
    assertBoardingHours(this.hours);
  }

  public start(intervalMs = 300000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick().catch((err) => {
        console.error("BoardingCurfewWorker tick error:", describeError(err));
      });
    }, intervalMs);
    if (typeof this.timer?.unref === "function") {
      this.timer.unref();
    }
  }

  /** Waits for the running tick: violations it has not recorded may be lost once the night is over (BE-226). */
  public async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await this.currentTick;
  }

  /**
   * One record per student per night. The audit log itself says who is already recorded,
   * so a restart or a second instance does not repeat the violation (ticks running at the
   * very same moment in two instances are not covered).
   */
  private async recordViolations(absences: BoardingRosterItem[], checkedAt: Date): Promise<void> {
    if (!this.auditRepo || absences.length === 0) return;

    const recorded = await this.auditRepo.getEntityIdsSince(
      VIOLATION_ACTION,
      curfewNightStart(checkedAt, this.hours.curfewTime)
    );
    if (recorded.isFailure) {
      // Writing blindly would duplicate the night's records; the next tick retries.
      console.error("BoardingCurfewWorker: cannot read recorded violations:", recorded.error);
      return;
    }
    const alreadyRecorded = new Set(recorded.value);

    for (const { studentId } of absences) {
      if (alreadyRecorded.has(studentId)) continue;
      await this.auditRepo.record({
        userId: null,
        userEmail: "boarding-curfew@primakov.school",
        userName: "Boarding Curfew Monitor",
        action: VIOLATION_ACTION,
        entity: "BOARDING",
        entityId: studentId,
        // Data minimisation (minors): no name, group or room; no fake client IP.
        details: { studentId, detectedAt: checkedAt.toISOString(), source: "SYSTEM" },
      });
    }
  }

  public async tick(): Promise<Result<CurfewCheckReport>> {
    if (this.currentTick) {
      return Result.ok(emptyReport());
    }

    const checkedAt = this.now();
    if (!isWithinCurfewWindow(checkedAt, this.hours.curfewTime, this.hours.wakeUpTime)) {
      return Result.ok(emptyReport());
    }

    this.currentTick = this.checkRoster(checkedAt);
    try {
      return await this.currentTick;
    } finally {
      this.currentTick = null;
    }
  }

  /** Never rejects: failures are logged and returned as a Result. */
  private async checkRoster(checkedAt: Date): Promise<Result<CurfewCheckReport>> {
    try {
      const roster = await this.boardingRepo.getBoardingRoster(
        rosterCheckInCutoff(checkedAt, this.hours),
        checkedAt
      );
      const totalBoardingStudents = roster.length;
      let presentCount = 0;
      let onLeaveCount = 0;
      const unaccountedAbsences: BoardingRosterItem[] = [];

      for (const student of roster) {
        const isPresent = isOnCampus(student.status);
        const hasLeave = Boolean(student.hasActiveLeave);

        if (isPresent) {
          presentCount++;
        } else if (hasLeave) {
          onLeaveCount++;
        } else {
          // Unaccounted absence during curfew
          unaccountedAbsences.push(student);
        }
      }

      await this.recordViolations(unaccountedAbsences, checkedAt);

      return Result.ok({
        totalBoardingStudents,
        presentCount,
        onLeaveCount,
        unaccountedAbsences,
      });
    } catch (err) {
      console.error("BoardingCurfewWorker error:", describeError(err));
      return Result.fail(errorMessage(err) || "Failed to execute curfew check");
    }
  }
}

