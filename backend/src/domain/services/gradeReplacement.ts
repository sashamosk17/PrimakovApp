import { Grade } from "../entities/Grade";

/** Период по дате оценки: `from` входит, `to` — нет. */
export interface GradeDateRange {
  from: Date;
  to: Date;
}

/** Регистр и лишние пробелы в предмете и периоде ведомости не важны (BE-148). */
export const normalizeGradeText = (text: string): string =>
  text.normalize("NFC").trim().split(/\s+/).join(" ").toLowerCase();

/** Ключ тройки «ученик, предмет, период», которую ведомость заменяет целиком (BE-204). */
export const gradeScopeKey = (studentId: string, subjectName: string, period: string): string =>
  JSON.stringify([studentId, normalizeGradeText(subjectName), normalizeGradeText(period)]);

/** Балл и вес сравниваются как в БД: `NUMERIC(3,1)`. */
const contentKey = (g: Grade): string =>
  JSON.stringify([gradeScopeKey(g.studentId, g.subjectName, g.period), Math.round(g.value * 10), Math.round(g.weight * 10)]);

/**
 * Что добавить и удалить, чтобы в тройках из `incoming` остались только оценки ведомости.
 * Совпавшая оценка — по id, а внесённая не импортом — по баллу и весу — остаётся со своими id, датой и темой.
 */
export function planGradeReplacement(
  existing: Grade[],
  incoming: Grade[]
): { toInsert: Grade[]; removedIds: string[] } {
  const scopes = new Set(incoming.map((g) => gradeScopeKey(g.studentId, g.subjectName, g.period)));
  const inScope = existing.filter((g) => scopes.has(gradeScopeKey(g.studentId, g.subjectName, g.period)));

  const incomingIds = new Set(incoming.map((g) => g.id));
  const keptIds = new Set(inScope.filter((g) => incomingIds.has(g.id)).map((g) => g.id));

  const spareByContent = new Map<string, Grade[]>();
  for (const grade of inScope) {
    if (keptIds.has(grade.id)) continue;
    const key = contentKey(grade);
    spareByContent.set(key, [...(spareByContent.get(key) ?? []), grade]);
  }

  const toInsert: Grade[] = [];
  for (const grade of incoming) {
    if (keptIds.has(grade.id)) continue;
    const same = spareByContent.get(contentKey(grade))?.pop();
    if (same) keptIds.add(same.id);
    else toInsert.push(grade);
  }

  return { toInsert, removedIds: inScope.filter((g) => !keptIds.has(g.id)).map((g) => g.id) };
}
