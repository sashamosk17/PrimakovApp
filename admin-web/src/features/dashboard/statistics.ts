export interface StatisticsFilter {
  from: string;
  to: string;
  /** Пусто — все классы. */
  groupId: string;
  /** Пусто — все предметы. */
  subject: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 366;

/** Четыре недели по сегодняшний день включительно. */
export function defaultFilter(today: string): StatisticsFilter {
  const from = new Date(Date.parse(today) - 27 * DAY_MS).toISOString().slice(0, 10);
  return { from, to: today, groupId: "", subject: "" };
}

/** Ключ перевода с причиной или undefined; те же правила проверяет сервер. */
export function filterError({ from, to }: StatisticsFilter): string | undefined {
  if (!from || !to || from > to) return "stats.badPeriod";
  return Date.parse(to) - Date.parse(from) >= MAX_DAYS * DAY_MS ? "stats.longPeriod" : undefined;
}

/** Верх оси: ближайшее «круглое» число, которое делится на четыре целых деления. */
export function axisMax(values: number[]): number {
  const max = Math.max(4, ...values);
  const power = 10 ** Math.floor(Math.log10(max / 4));
  const step = [1, 2, 5, 10].map(n => n * power).find(n => n * 4 >= max)!;
  return step * 4;
}

export const shortDay = (date: string) => date.slice(5).split("-").reverse().join(".");
export const fullDay = (date: string) => date.split("-").reverse().join(".");
