/* Колонки файла импорта баллов Лиги, его шаблон и проверка строки. */
import type { ISpreadsheet, SheetCell } from "../../domain/spreadsheet/ISpreadsheet";
import type { HouseCategory, HouseName } from "../../domain/entities/HousePointTransaction";
import { awardHousePointsSchema, MAX_HOUSE_POINTS } from "../../domain/validation/houseSchemas";
import { moscowDateKey, parseSchoolMoment } from "../../shared/utils/moscowTime";
import type { ImportError } from "../import/SheetImport";

export const HOUSE_IMPORT_COLUMNS = {
  house: "Дом",
  points: "Баллы",
  category: "Категория",
  reason: "Причина",
  student: "Ученик (email)",
  date: "Дата",
} as const;

export type HouseImportColumn = keyof typeof HOUSE_IMPORT_COLUMNS;

/** Названия — как в панели. */
const HOUSES: Record<HouseName, string[]> = { NORTH: ["Север"], SOUTH: ["Юг"], EAST: ["Восток"], WEST: ["Запад"] };
/** Первое название — как в панели, второе — короткое. */
const CATEGORIES: Record<HouseCategory, string[]> = {
  ACADEMIC: ["Учебные успехи", "Учёба"],
  OLYMPIAD: ["ВсОШ и олимпиады", "Олимпиады"],
  SPORTS: ["Спорт и спартакиады", "Спорт"],
  CHARITY: ["Благотворительность"],
  CULTURE: ["Творчество и культура", "Культура"],
};

export interface HouseImportData {
  house: HouseName;
  points: number;
  category: HouseCategory;
  reason: string;
  /** В нижнем регистре; id подставляется при сверке с учениками. */
  studentEmail?: string;
  studentId?: string;
  /** День начисления по Москве, YYYY-MM-DD. */
  day: string;
}

const HINTS: [HouseImportColumn, string][] = [
  ["house", `Обязательно: ${Object.values(HOUSES).map(([name]) => name).join(", ")}`],
  ["points", `Обязательно, целое число от 1 до ${MAX_HOUSE_POINTS}`],
  ["category", `Обязательно: ${Object.values(CATEGORIES).map(([name]) => name).join(", ")}`],
  ["reason", "Обязательно, до 500 символов. Видят все: не пишите имена"],
  ["student", "Необязательно: почта ученика этого Дома; пусто — баллы всему Дому"],
  ["date", "Обязательно, не позже сегодняшнего дня, например 01.09.2026"],
];

/** Первый лист — только шапка: пример строки начислил бы баллы, если его забыть удалить. */
export function houseImportTemplate(spreadsheet: ISpreadsheet): Promise<Buffer> {
  const header = Object.values(HOUSE_IMPORT_COLUMNS);
  return spreadsheet.write([
    { name: "Баллы", rows: [header], columnWidths: [12, 10, 22, 50, 30, 14] },
    {
      name: "Подсказка",
      rows: [["Колонка", "Что писать"], ...HINTS.map(([key, hint]) => [HOUSE_IMPORT_COLUMNS[key], hint])],
      columnWidths: [18, 70],
    },
  ]);
}

const text = (cell: SheetCell): string => (cell === null ? "" : String(cell).trim());

/** Значение из файла по названию из панели или по коду API. */
function codeOf<T extends string>(names: Record<T, string[]>, cell: SheetCell): T | undefined {
  const plain = (name: string) => name.toLowerCase().replace(/ё/g, "е");
  const value = plain(text(cell));
  return (Object.keys(names) as T[]).find((code) => [code, ...names[code]].some((name) => plain(name) === value));
}

/** Ячейка-дата Excel или текст `ДД.ММ.ГГГГ` / `ГГГГ-ММ-ДД`; будущий и несуществующий день — undefined. */
function dayOf(cell: SheetCell): string | undefined {
  // Не instanceof: дата приходит из процесса разбора и может быть из другого контекста
  const isDate = Object.prototype.toString.call(cell) === "[object Date]" && !Number.isNaN(Number(cell));
  const value = isDate
    ? (cell as Date).toISOString().slice(0, 10)
    : text(cell).replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, "$3-$2-$1");
  const valid = /^20\d{2}-\d{2}-\d{2}$/.test(value) && parseSchoolMoment(value) !== undefined;
  return valid && value <= moscowDateKey(new Date()) ? value : undefined;
}

const ERROR_CODES: Partial<Record<HouseImportColumn, string>> = {
  house: "house",
  points: "points",
  category: "category",
};

/** Те же правила, что у начисления из панели. */
export function parseHouseRow(values: Record<HouseImportColumn, SheetCell>): {
  data?: HouseImportData;
  title: string;
  errors: ImportError[];
} {
  const house = codeOf(HOUSES, values.house);
  const points = Number(text(values.points));
  const reason = text(values.reason);
  const day = dayOf(values.date);
  const parsed = awardHousePointsSchema.safeParse({
    house,
    points,
    category: codeOf(CATEGORIES, values.category),
    reason,
  });
  const title = [`${house ? HOUSES[house][0] : text(values.house)} +${text(values.points)}`, reason]
    .join(" · ")
    .slice(0, 255);

  const errors: ImportError[] = (parsed.error?.issues ?? []).map((issue) => {
    const column = issue.path[0] as HouseImportColumn;
    const code = ERROR_CODES[column] ?? (reason ? "too_long" : "required");
    return { column: HOUSE_IMPORT_COLUMNS[column], code };
  });
  if (!day) errors.push({ column: HOUSE_IMPORT_COLUMNS.date, code: "date" });
  if (!parsed.success || !day) return { title, errors };

  const studentEmail = text(values.student).toLowerCase() || undefined;
  return { data: { ...parsed.data, studentId: undefined, studentEmail, day }, title, errors };
}
