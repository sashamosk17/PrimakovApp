/** Как искать оценки по периоду из запроса: номер триместра, итоговые или подстрока. */
export type GradePeriodFilter =
  | { kind: "trimester"; number: string }
  | { kind: "final" }
  | { kind: "text"; text: string };

/** Разбирает период из запроса; `undefined` — фильтр не задан. */
export function parseGradePeriod(period?: string): GradePeriodFilter | undefined {
  if (!period) return undefined;
  // Номер триместра (1–3) — отдельное число: «2», «2 триместр»; не цифра года.
  const number = /(?:^|[^0-9])([123])(?:[^0-9]|$)/.exec(period)?.[1];
  if (number) return { kind: "trimester", number };
  if (period.toLowerCase().includes("итог")) return { kind: "final" };
  return { kind: "text", text: period };
}

/** Регулярное выражение номера триместра; одинаково понимается PostgreSQL (`~`) и JS. */
export function trimesterPattern(number: string): string {
  return `(^|[^0-9])${number}([^0-9]|$)`;
}

/** Подходит ли период оценки под запрос — те же правила, что в SQL PostgresGradeRepository. */
export function matchesGradePeriod(gradePeriod: string, requested?: string): boolean {
  const filter = parseGradePeriod(requested);
  if (!filter) return true;
  const stored = gradePeriod.toLowerCase();
  switch (filter.kind) {
    case "trimester":
      return new RegExp(trimesterPattern(filter.number)).test(gradePeriod);
    case "final":
      return stored.includes("итог") || stored.includes("год");
    case "text":
      return stored.includes(filter.text.toLowerCase());
  }
}
