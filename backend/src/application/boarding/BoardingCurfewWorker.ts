import { IBoardingRepository, BoardingRosterItem } from "../../domain/repositories/IBoardingRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { Result } from "../../shared/Result";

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

const CURFEW_TIME_ZONE = "Europe/Moscow";
const DEFAULT_CURFEW_TIME = "21:30";
const DEFAULT_WAKE_UP_TIME = "07:00";

const moscowClockFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: CURFEW_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function parseMinutes(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!match) {
    throw new Error(`Invalid time "${hhmm}", expected HH:MM`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

function moscowMinutesOfDay(now: Date): number {
  const parts = moscowClockFormat.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value);
  const minute = Number(parts.find((p) => p.type === "minute")?.value);
  return hour * 60 + minute;
}

const moscowDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: CURFEW_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Moscow calendar date (YYYY-MM-DD) on which the night containing `now` began:
 * ticks before and after midnight map to the same key.
 */
export function curfewNightKey(now: Date, curfewTime: string): string {
  const minutesSinceCurfew = (moscowMinutesOfDay(now) - parseMinutes(curfewTime) + 1440) % 1440;
  const nightStart = new Date(now.getTime() - minutesSinceCurfew * 60_000);
  return moscowDateFormat.format(nightStart);
}

/**
 * True when `now` falls in [curfewTime, wakeUpTime) by Moscow wall-clock time,
 * regardless of the server time zone. The window may cross midnight.
 */
export function isWithinCurfewWindow(now: Date, curfewTime: string, wakeUpTime: string): boolean {
  const start = parseMinutes(curfewTime);
  const end = parseMinutes(wakeUpTime);
  const current = moscowMinutesOfDay(now);
  return start <= end
    ? current >= start && current < end
    : current >= start || current < end;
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

      const roster = await this.boardingRepo.getBoardingRoster();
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
              details: {
                studentName: student.studentName,
                groupName: student.groupName,
                roomNumber: student.roomNumber,
                curfewTime: this.curfewTime,
                detectedAt: checkedAt.toISOString(),
                status: student.status,
              },
              ipAddress: "127.0.0.1",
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

