/** Даты демо-данных в формате YYYY-MM-DD, независимо от часового пояса сервера. */

/** Календарный день в Москве (UTC+3 без перехода на летнее время). */
export function moscowDate(now: Date): string {
  return new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}
