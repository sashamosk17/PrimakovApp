import { MAX_GRADE_WEIGHT, MAX_GRADES_PER_ROW, MIN_GRADE_WEIGHT } from "../../domain/validation/gradeSchemas";

export type CsvDelimiter = "," | ";";

/** Балл с необязательным весом, отделённый от соседних пробелом, запятой или точкой с запятой. */
const GRADE_TOKEN = /(?<![^\s,;])([2-5])(?:\(([\d.,]+)\))?(?![^\s,;])/g;
const ONLY_SEPARATORS = /^[\s,;]*$/;

export type ParsedGrades = { grades: { value: number; weight: number }[] } | { error: string };

/**
 * Ячейка оценок целиком: "5(1) 4(1.5) 5(2)", "5 4 5" или "5(2), 4(1,5)". Нераспознанный остаток — ошибка:
 * импорт заменяет оценки, и пропущенный символ стёр бы верные (BE-204).
 */
export function parseGradeTokens(cell: string): ParsedGrades {
  const matches = Array.from(cell.matchAll(GRADE_TOKEN));
  if (matches.length > MAX_GRADES_PER_ROW) {
    return { error: `больше ${MAX_GRADES_PER_ROW} оценок` };
  }
  if (!ONLY_SEPARATORS.test(cell.replace(GRADE_TOKEN, ""))) {
    return { error: "в ячейке оценок есть нераспознанный текст" };
  }
  const grades = [];
  for (const [, value, rawWeight] of matches) {
    const weight = rawWeight ? Number(rawWeight.replace(",", ".")) : 1.0;
    if (!Number.isFinite(weight) || weight < MIN_GRADE_WEIGHT || weight > MAX_GRADE_WEIGHT) {
      return { error: `вес «${rawWeight}» вне диапазона [${MIN_GRADE_WEIGHT}; ${MAX_GRADE_WEIGHT}]` };
    }
    grades.push({ value: parseInt(value, 10), weight });
  }
  return { grades };
}

/** Разделитель файла — первый в строке вне кавычек: в первой колонке (класс) ни запятой, ни `;` нет. */
export function detectDelimiter(firstLine: string): CsvDelimiter {
  return firstLine.replace(/"[^"]*"/g, "").match(/[,;]/)?.[0] === ";" ? ";" : ",";
}

export function parseCsvLine(line: string, delimiter: CsvDelimiter): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (const ch of line) {
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

const count = (text: string, ch: string): number => text.split(ch).length - 1;

/** В названии периода есть слово: «1 триместр», «II четверть», «Год». Оценка или «н» на его месте — сдвиг. */
const PERIOD_NAME = /\p{L}{2}/u;

/**
 * Колонки могли сдвинуться, и период прочитан неверно: незакрытая кавычка, разрезанная скобка веса, данные
 * после периода («5,,4», «5, 4, 1 триместр» без кавычек) или период без слова («5, 4»).
 * Пустой период допустим: вместо него берётся период по умолчанию.
 */
export function hasShiftedColumns(line: string, columns: string[]): boolean {
  const [, , , gradesCell = "", period = "", ...rest] = columns;
  if (count(line, '"') % 2 !== 0 || count(gradesCell, "(") !== count(gradesCell, ")")) return true;
  return rest.some(Boolean) || (period !== "" && !PERIOD_NAME.test(period));
}
