import { IBoardingRepository, BoardingRosterItem } from "../../domain/repositories/IBoardingRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { Result } from "../../shared/Result";
import {
  DEFAULT_CURFEW_TIME,
  DEFAULT_WAKE_UP_TIME,
  curfewNightKey,
  isWithinCurfewWindow,
  parseMinutes,
  rosterCheckInCutoff,
} from "./curfewClock";

export { curfewNightKey, isWithinCurfewWindow };

export interface CurfewCheckReport {
  totalBoardingStudents: number;
  presentCount: number;
  onLeaveCount: number;
  unaccountedAbsences: BoardingRosterItem[];
}

export interface CurfewWorkerOptions {
  /** Clock, injectable for tests. */
  now?: () => Date;
  /** Curfew start, "HH:MM" in Europe/Moscow. */
  curfewTime?: string;
  /** End of the night window, "HH:MM" in Europe/Moscow. */
  wakeUpTime?: string;
}

const emptyReport = (): CurfewCheckReport => ({
  totalBoardingStudents: 0,
  presentCount: 0,
  onLeaveCount: 0,
  unaccountedAbsences: [],
});

export class BoardingCurfewWorker {
  private timer: NodeJS.Timeout | null = null;
  private isTicking = false;
  private readonly now: () => Date;
  private readonly curfewTime: string;
  private readonly wakeUpTime: string;
  /**
   * Students already recorded for the current night (in memory; reset when the night changes).
   * Assumes a single backend instance: a restart mid-night may write one duplicate.
   */
  private recordedNight: string | null = null;
  private recordedStudents = new Set<string>();

  constructor(
    private readonly boardingRepo: IBoardingRepository,
    private readonly auditRepo?: IAuditRepository,
    options: CurfewWorkerOptions = {}
  ) {
    this.now = options.now ?? (() => new Date());
    this.curfewTime = options.curfewTime ?? DEFAULT_CURFEW_TIME;
    this.wakeUpTime = options.wakeUpTime ?? DEFAULT_WAKE_UP_TIME;
    // Fail fast on misconfiguration instead of on every tick.
    parseMinutes(this.curfewTime);
    parseMinutes(this.wakeUpTime);
  }

  public start(intervalMs = 300000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick().catch((err) => {
        console.error("BoardingCurfewWorker tick error:", err);
      });
    }, intervalMs);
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

  public async tick(): Promise<Result<CurfewCheckReport>> {
    if (this.isTicking) {
      return Result.ok(emptyReport());
    }

    const checkedAt = this.now();
    if (!isWithinCurfewWindow(checkedAt, this.curfewTime, this.wakeUpTime)) {
      return Result.ok(emptyReport());
    }

    this.isTicking = true;
    try {
      const nightKey = curfewNightKey(checkedAt, this.curfewTime);
      if (nightKey !== this.recordedNight) {
        this.recordedNight = nightKey;
        this.recordedStudents = new Set<string>();
      }

      const roster = await this.boardingRepo.getBoardingRoster(
        rosterCheckInCutoff(checkedAt, this.wakeUpTime)
      );
      const totalBoardingStudents = roster.length;
      let presentCount = 0;
      let onLeaveCount = 0;
      const unaccountedAbsences: BoardingRosterItem[] = [];

      for (const student of roster) {
        const isPresent = student.status?.toUpperCase() === "PRESENT";
        const hasLeave = Boolean(student.hasActiveLeave);

        if (isPresent) {
          presentCount++;
        } else if (hasLeave) {
          onLeaveCount++;
        } else {
          // Unaccounted absence during curfew
          unaccountedAbsences.push(student);

          if (this.auditRepo && !this.recordedStudents.has(student.studentId)) {
            const recorded = await this.auditRepo.record({
              userId: null,
              userEmail: "boarding-curfew@primakov.school",
              userName: "Boarding Curfew Monitor",
              action: "BOARDING_CURFEW_VIOLATION",
              entity: "BOARDING",
              entityId: student.studentId,
              // Data minimisation (minors): no name, group or room; no fake client IP.
              details: {
                studentId: student.studentId,
                detectedAt: checkedAt.toISOString(),
                source: "SYSTEM",
              },
            });
            if (recorded.isSuccess) {
              this.recordedStudents.add(student.studentId);
            }
          }
        }
      }

      return Result.ok({
        totalBoardingStudents,
        presentCount,
        onLeaveCount,
        unaccountedAbsences,
      });
    } catch (err: any) {
      console.error("BoardingCurfewWorker error:", err);
      return Result.fail(err?.message || "Failed to execute curfew check");
    } finally {
      this.isTicking = false;
    }
  }
}

