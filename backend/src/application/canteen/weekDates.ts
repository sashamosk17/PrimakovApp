/** Дальше календарь не заполняется: по этому же числу недель расходится правка готового меню. */
export const MAX_WEEKS_AHEAD = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Календарные дни строкой YYYY-MM-DD; счёт в UTC, часовой пояс процесса не влияет. */
export const addDays = (date: string, days: number): string =>
  new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);

/** Понедельник недели, в которую входит день. */
export const mondayOf = (date: string): string => addDays(date, -((new Date(date).getUTCDay() + 6) % 7));

/** Понедельники от `from` до `to` включительно. */
export function weeksBetween(from: string, to: string): string[] {
  const count = Math.floor((Date.parse(to) - Date.parse(from)) / (7 * DAY_MS)) + 1;
  return Array.from({ length: Math.max(count, 0) }, (_, index) => addDays(from, index * 7));
}
