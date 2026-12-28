/* Колонки файла импорта баллов Лиги, его шаблон и проверка строки. */
import type { ISpreadsheet, SheetCell } from "../../domain/spreadsheet/ISpreadsheet";
import type { HouseCategory, HouseName } from "../../domain/entities/HousePointTransaction";
import { awardHousePointsSchema, MAX_HOUSE_POINTS } from "../../domain/validation/houseSchemas";
import { moscowDateKey } from "../../shared/utils/moscowTime";
import { cellCode, cellDay, cellText } from "../import/cells";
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

/** День не позже сегодняшнего. */
function dayOf(cell: SheetCell): string | undefined {
  const day = cellDay(cell);
  return day && day <= moscowDateKey(new Date()) ? day : undefined;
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
  const house = cellCode(HOUSES, values.house);
  const points = Number(cellText(values.points));
  const reason = cellText(values.reason);
  const day = dayOf(values.date);
  const parsed = awardHousePointsSchema.safeParse({
    house,
    points,
    category: cellCode(CATEGORIES, values.category),
    reason,
  });
  const title = [`${house ? HOUSES[house][0] : cellText(values.house)} +${cellText(values.points)}`, reason]
    .join(" · ")
    .slice(0, 255);

  const errors: ImportError[] = (parsed.error?.issues ?? []).map((issue) => {
    const column = issue.path[0] as HouseImportColumn;
    const code = ERROR_CODES[column] ?? (reason ? "too_long" : "required");
    return { column: HOUSE_IMPORT_COLUMNS[column], code };
  });
  if (!day) errors.push({ column: HOUSE_IMPORT_COLUMNS.date, code: "date" });
  if (!parsed.success || !day) return { title, errors };

  const studentEmail = cellText(values.student).toLowerCase() || undefined;
  return { data: { ...parsed.data, studentId: undefined, studentEmail, day }, title, errors };
}
