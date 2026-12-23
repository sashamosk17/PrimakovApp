import { createHash } from "crypto";
import { GradeDateRange, normalizeGradeText as normalize } from "../../domain/services/gradeReplacement";
import { moscowDateKey, moscowWallTime } from "../../shared/utils/moscowTime";

/** Содержание оценки в ведомости МЭШ: своего id и даты у неё в CSV нет. */
export interface ImportedGradeContent {
  studentId: string;
  subjectName: string;
  period: string;
  value: number;
  weight: number;
}

const SCHOOL_YEAR_FIRST_MONTH = 9;

/** Год начала учебного года по Москве: с 1 сентября — новый. */
export function schoolYear(now: Date): number {
  const [year, month] = moscowDateKey(now).split("-").map(Number);
  return month >= SCHOOL_YEAR_FIRST_MONTH ? year : year - 1;
}

/** Учебный год, в который попадает `now`: период его не содержит, а прошлогодние оценки заменять нельзя (BE-204). */
export function schoolYearRange(now: Date): GradeDateRange {
  const year = schoolYear(now);
  const start = (y: number) => moscowWallTime(`${y}-0${SCHOOL_YEAR_FIRST_MONTH}-01`, "00:00");
  return { from: start(year), to: start(year + 1) };
}

/**
 * Выдаёт оценкам одного импорта постоянные id (BE-148): тот же CSV даёт те же id, и повторный импорт
 * не создаёт дублей. Одинаковые оценки («5 5») различаются порядковым номером. Учебный год входит в ключ,
 * потому что период его не содержит: «1 триместр» следующего года — другие оценки.
 */
export function createGradeIdGenerator(now: Date): (grade: ImportedGradeContent) => string {
  const year = schoolYear(now);
  const occurrences = new Map<string, number>();

  return ({ studentId, subjectName, period, value, weight }) => {
    const key = JSON.stringify([year, studentId, normalize(subjectName), normalize(period), value, weight]);
    const occurrence = (occurrences.get(key) ?? 0) + 1;
    occurrences.set(key, occurrence);
    return uuidFromHash(`${key}#${occurrence}`);
  };
}

/** UUID версии 8 (RFC 9562, произвольное содержимое) из SHA-256. */
function uuidFromHash(input: string): string {
  const bytes = createHash("sha256").update(input).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
