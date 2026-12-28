import type { SheetCell } from "../../domain/spreadsheet/ISpreadsheet";
import { parseSchoolMoment } from "../../shared/utils/moscowTime";

export const cellText = (cell: SheetCell): string => (cell === null ? "" : String(cell).trim());

/** Ячейка-дата Excel или текст `ДД.ММ.ГГГГ` / `ГГГГ-ММ-ДД` → YYYY-MM-DD; несуществующий день — undefined. */
export function cellDay(cell: SheetCell): string | undefined {
  // Не instanceof: дата приходит из процесса разбора и может быть из другого контекста
  const isDate = Object.prototype.toString.call(cell) === "[object Date]" && !Number.isNaN(Number(cell));
  const value = isDate
    ? (cell as Date).toISOString().slice(0, 10)
    : cellText(cell).replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, "$3-$2-$1");
  return /^20\d{2}-\d{2}-\d{2}$/.test(value) && parseSchoolMoment(value) !== undefined ? value : undefined;
}

const plain = (name: string) => name.toLowerCase().replace(/ё/g, "е");

/** Значение перечисления по названию из панели или по коду API. */
export function cellCode<T extends string>(names: Record<T, string[]>, cell: SheetCell): T | undefined {
  const value = plain(cellText(cell));
  return (Object.keys(names) as T[]).find((code) => [code, ...names[code]].some((name) => plain(name) === value));
}
