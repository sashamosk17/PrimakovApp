import type { TeacherRating } from "../../types";

export interface TeacherSummary {
  teacherId: string;
  average: number;
  count: number;
}

/** Средняя по опубликованным отзывам: скрытые и ожидающие в неё не входят, как и в приложении. */
export const summarizeTeachers = (ratings: TeacherRating[]): TeacherSummary[] => {
  const values = new Map<string, number[]>();
  for (const { teacherId, value, status } of ratings) {
    if ((status ?? "APPROVED") !== "APPROVED") continue;
    values.set(teacherId, [...(values.get(teacherId) ?? []), value]);
  }
  return [...values]
    .map(([teacherId, list]) => ({
      teacherId,
      average: list.reduce((sum, value) => sum + value, 0) / list.length,
      count: list.length,
    }))
    .sort((a, b) => b.count - a.count);
};

export const ratingsCountLabel = (count: number, language: "ru" | "en"): string => {
  if (language === "en") return `from ${count} ${count === 1 ? "rating" : "ratings"}`;
  const one = count % 10 === 1 && count % 100 !== 11;
  return `по ${count} ${one ? "оценке" : "оценкам"}`;
};
