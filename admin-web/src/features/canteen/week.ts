import type { MealType, PlanItem } from "../../types";

export const MEALS: { type: MealType; icon: string; time: string }[] = [
  { type: "BREAKFAST", icon: "bakery_dining", time: "08:15–09:30" },
  { type: "LUNCH", icon: "lunch_dining", time: "12:30–14:00" },
  { type: "SNACK", icon: "cookie", time: "15:45–16:30" },
  { type: "DINNER", icon: "dinner_dining", time: "18:00–19:30" },
];
export const DAYS = [1, 2, 3, 4, 5, 6, 7];

/** Дни считаются в UTC по строке YYYY-MM-DD: часовой пояс браузера не сдвигает дату. */
export function addDays(date: string, days: number): string {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

export const mondayOf = (date: string): string => addDays(date, -((new Date(date).getUTCDay() + 6) % 7));

const format = (date: string, language: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(language === "en" ? "en-GB" : "ru-RU", { ...options, timeZone: "UTC" }).format(new Date(date));

export const dayLabel = (date: string, language: string): string => format(date, language, { day: "numeric", month: "short" });
/** День недели: 1 — понедельник. */
export const weekdayLabel = (day: number, language: string, weekday: "short" | "long" = "short"): string =>
  format(addDays("2024-01-01", day - 1), language, { weekday });
export const weekLabel = (weekStart: string, language: string): string =>
  `${dayLabel(weekStart, language)} – ${dayLabel(addDays(weekStart, 6), language)}`;

/** Заменяет блюда одного приёма пищи; порядок остальных не меняется. */
export function setMeal(items: PlanItem[], day: number, mealType: MealType, dishIds: string[]): PlanItem[] {
  return [
    ...items.filter(item => item.day !== day || item.mealType !== mealType),
    ...dishIds.map(dishId => ({ day, mealType, dishId })),
  ];
}
