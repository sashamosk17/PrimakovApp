import type { MetricSources } from "../../types";

export function metric(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "—";
}

type Percentable = number | null | undefined;

/** Значение показателя или «нет данных»: null с сервера — не ноль (BE-250). */
export function known(value: Percentable, language: "ru" | "en", unit: "" | "%" = "") {
  if (typeof value !== "number" || !Number.isFinite(value)) return language === "en" ? "no data" : "нет данных";
  return value.toLocaleString(language) + (unit && (language === "en" ? "%" : " %"));
}

/** Показатели, которые сервер не собирает: перечисляются одной строкой, а не пустыми карточками. */
export function unavailable(sources: MetricSources | undefined, names: Record<string, string>) {
  return Object.keys(names).filter(key => sources?.[key]?.available === false).map(key => names[key]);
}
