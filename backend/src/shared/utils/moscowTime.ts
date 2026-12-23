/** School wall-clock (Europe/Moscow) arithmetic, independent of the process time zone. */

const SCHOOL_TIME_ZONE = "Europe/Moscow";

const moscowFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: SCHOOL_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function moscowParts(instant: Date): Record<string, number> {
  const parts: Record<string, number> = {};
  for (const part of moscowFormat.formatToParts(instant)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return parts;
}

const pad = (n: number): string => String(n).padStart(2, "0");

/** Calendar day (YYYY-MM-DD) shown by the Moscow clock at `instant`. */
export function moscowDateKey(instant: Date): string {
  const p = moscowParts(instant);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Calendar day (YYYY-MM-DD) of a domain DATE stored as the UTC midnight of that day. */
export function utcDateKey(day: Date): string {
  return day.toISOString().slice(0, 10);
}

/** `2026-10-05` → `05.10.2026`. */
export function formatDateKey(dateKey: string): string {
  return dateKey.split("-").reverse().join(".");
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const day = new Date(`${dateKey}T00:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return utcDateKey(day);
}

function moscowOffsetMs(instant: Date): number {
  const p = moscowParts(instant);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return wallAsUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The instant when the Moscow clock shows `hhmm` on the calendar day `dateKey`. */
export function moscowWallTime(dateKey: string, hhmm: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  const [hours, minutes] = hhmm.split(":").map(Number);
  const wallAsUtc = Date.UTC(year, month - 1, day, hours, minutes);
  return new Date(wallAsUtc - moscowOffsetMs(new Date(wallAsUtc)));
}

const ISO_MOMENT = /^(\d{4}-\d{2}-\d{2})(?:T((?:[01]\d|2[0-3]):\d{2}(?::\d{2}(?:\.\d{1,9})?)?)(Z|[+-]\d{2}:\d{2})?)?$/;

/**
 * Момент времени из ISO-строки клиента. Без смещения — московское время: мобильный клиент шлёт
 * локальное время без зоны (BE-150); дата без времени — полночь. Другой формат, несуществующая
 * дата или час больше 23 (`24:00` Date перенёс бы на следующий день, BE-207) — undefined.
 */
export function parseSchoolMoment(value: string): Date | undefined {
  const match = ISO_MOMENT.exec(value);
  if (!match) return undefined;
  const [, day, time = "00:00", offset = "+03:00"] = match;

  // Date.parse переносит 30 февраля на 2 марта: сверяем день до учёта времени и смещения
  const midnight = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(midnight.getTime()) || utcDateKey(midnight) !== day) return undefined;

  const instant = new Date(`${day}T${time}${offset}`);
  return Number.isNaN(instant.getTime()) ? undefined : instant;
}
