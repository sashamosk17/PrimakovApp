/** Moscow wall-clock arithmetic of the boarding day; independent of the server time zone. */

const CURFEW_TIME_ZONE = "Europe/Moscow";

export const DEFAULT_CURFEW_TIME = "21:30";
export const DEFAULT_WAKE_UP_TIME = "07:00";

const moscowClockFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: CURFEW_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const moscowDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: CURFEW_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function parseMinutes(hhmm: string): number {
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

/** Minutes elapsed since the latest moment the Moscow clock showed `hhmm`. */
function minutesSince(now: Date, hhmm: string): number {
  return (moscowMinutesOfDay(now) - parseMinutes(hhmm) + 1440) % 1440;
}

/**
 * Moscow calendar date (YYYY-MM-DD) on which the night containing `now` began:
 * ticks before and after midnight map to the same key.
 */
export function curfewNightKey(now: Date, curfewTime: string): string {
  const nightStart = new Date(now.getTime() - minutesSince(now, curfewTime) * 60_000);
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

/**
 * Oldest check-in that still counts in the roster: the latest wake-up time at or before `now`.
 * Not the curfew start — students who check in earlier in the evening are on campus.
 */
export function rosterCheckInCutoff(now: Date, wakeUpTime: string = DEFAULT_WAKE_UP_TIME): Date {
  const wholeMinute = Math.floor(now.getTime() / 60_000) * 60_000;
  return new Date(wholeMinute - minutesSince(now, wakeUpTime) * 60_000);
}
