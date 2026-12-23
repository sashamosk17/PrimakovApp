/** Moscow wall-clock arithmetic of the boarding day; independent of the server time zone. */

const CURFEW_TIME_ZONE = "Europe/Moscow";

/** Boarding day schedule, "HH:MM" in Europe/Moscow. */
export interface BoardingHours {
  curfewTime: string;
  wakeUpTime: string;
  /** During curfew only check-ins made since this time of the evening count (BE-137). */
  eveningCheckInFrom: string;
}

export const DEFAULT_BOARDING_HOURS: Readonly<BoardingHours> = {
  curfewTime: "21:30",
  wakeUpTime: "07:00",
  eveningCheckInFrom: "20:00",
};

/** Check-ins in [22:00, 06:00) by Moscow time are LATE. */
const LATE_CHECK_IN_FROM = "22:00";
const LATE_CHECK_IN_UNTIL = "06:00";

const moscowClockFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: CURFEW_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function parseMinutes(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!match) {
    throw new Error(`Invalid time "${hhmm}", expected HH:MM`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Throws when a time is malformed or the evening window starts outside [wake-up, curfew]. */
export function assertBoardingHours({ curfewTime, wakeUpTime, eveningCheckInFrom }: BoardingHours): void {
  const wakeUp = parseMinutes(wakeUpTime);
  const sinceWakeUp = (hhmm: string) => (parseMinutes(hhmm) - wakeUp + 1440) % 1440;
  if (sinceWakeUp(eveningCheckInFrom) > sinceWakeUp(curfewTime)) {
    throw new Error(
      `Evening check-in start "${eveningCheckInFrom}" must be between wake-up (${wakeUpTime}) and curfew (${curfewTime})`
    );
  }
}

function moscowMinutesOfDay(now: Date): number {
  const parts = moscowClockFormat.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value);
  const minute = Number(parts.find((p) => p.type === "minute")?.value);
  return hour * 60 + minute;
}

/** Minutes elapsed since the latest moment the Moscow clock showed `hhmm`. */
function minutesSince(now: Date, hhmm: string): number {
  return (moscowMinutesOfDay(now) - parseMinutes(hhmm) + 1440) % 1440;
}

/** The latest moment, to the minute, at or before `now` when the Moscow clock showed `hhmm`. */
function latestOccurrence(now: Date, hhmm: string): Date {
  const wholeMinute = Math.floor(now.getTime() / 60_000) * 60_000;
  return new Date(wholeMinute - minutesSince(now, hhmm) * 60_000);
}

/**
 * Start of the night containing `now`: ticks before and after midnight map to the same moment.
 */
export function curfewNightStart(now: Date, curfewTime: string): Date {
  return latestOccurrence(now, curfewTime);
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

export function isLateCheckIn(at: Date): boolean {
  return isWithinCurfewWindow(at, LATE_CHECK_IN_FROM, LATE_CHECK_IN_UNTIL);
}

/**
 * Oldest check-in that still counts in the roster. During curfew it is the start of the evening window:
 * a morning check-in does not prove the student is in at night (BE-137). By day it is the latest wake-up time.
 */
export function rosterCheckInCutoff(now: Date, hours: BoardingHours = DEFAULT_BOARDING_HOURS): Date {
  const { curfewTime, wakeUpTime, eveningCheckInFrom } = hours;
  return latestOccurrence(now, isWithinCurfewWindow(now, curfewTime, wakeUpTime) ? eveningCheckInFrom : wakeUpTime);
}
