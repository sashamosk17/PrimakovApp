/* Колонки файла импорта меню, его шаблон и проверка строки (BE-293). */
import type { ISpreadsheet, SheetCell } from "../../domain/spreadsheet/ISpreadsheet";
import type { DishFields } from "../../domain/entities/Dish";
import type { MealType } from "../../domain/repositories/ICanteenMenuRepository";
import { dishSchema } from "../../domain/validation/dishSchemas";
import { moscowDateKey } from "../../shared/utils/moscowTime";
import { cellCode, cellDay, cellText } from "../import/cells";
import type { ParsedRow } from "../import/SheetImport";
import { addDays, MAX_WEEKS_AHEAD, mondayOf } from "./weekDates";

export const MENU_IMPORT_COLUMNS = {
  date: "Дата",
  meal: "Приём пищи",
  name: "Блюдо",
  nameEn: "Блюдо (англ.)",
  category: "Категория",
  description: "Состав",
  descriptionEn: "Состав (англ.)",
  calories: "Калории",
  protein: "Белки",
  fat: "Жиры",
  carbs: "Углеводы",
  weight: "Вес, г",
  price: "Цена, ₽",
  allergens: "Аллергены",
} as const;

export type MenuImportColumn = keyof typeof MENU_IMPORT_COLUMNS;

const MEALS: Record<MealType, string[]> = {
  BREAKFAST: ["Завтрак"], LUNCH: ["Обед"], SNACK: ["Полдник"], DINNER: ["Ужин"],
};
const NUMBERS = ["calories", "protein", "fat", "carbs", "weight", "price"] as const;

export interface MenuImportData {
  /** YYYY-MM-DD. */
  day: string;
  mealType: MealType;
  dish: DishFields;
  /** Блюда списка на время импорта: название в нижнем регистре → id. Подставляется при сверке. */
  known: Map<string, string>;
}

const HINTS: [MenuImportColumn, string][] = [
  ["date", "Обязательно, не раньше сегодняшнего дня, например 01.09.2027"],
  ["meal", `Обязательно: ${Object.values(MEALS).map(([name]) => name).join(", ")}`],
  ["name", "Обязательно. Незнакомое блюдо добавится в список блюд после подтверждения"],
  ["nameEn", "Необязательно. Эта и следующие колонки читаются только у новых блюд"],
  ["category", "Необязательно, до 50 символов"],
  ["description", "Необязательно"],
  ["descriptionEn", "Необязательно"],
  ["calories", "Необязательно, целое число"],
  ["protein", "Необязательно, граммы"],
  ["fat", "Необязательно, граммы"],
  ["carbs", "Необязательно, граммы"],
  ["weight", "Необязательно, целое число"],
  ["price", "Необязательно"],
  ["allergens", "Необязательно, через запятую: молоко, глютен"],
];

export function menuImportTemplate(spreadsheet: ISpreadsheet): Promise<Buffer> {
  const header = Object.values(MENU_IMPORT_COLUMNS);
  return spreadsheet.write([
    { name: "Меню", rows: [header], columnWidths: [12, 14, 34, 34, 20, 34, 34, 10, 10, 10, 10, 10, 10, 28] },
    {
      name: "Подсказка",
      rows: [["Колонка", "Что писать"], ...HINTS.map(([key, hint]) => [MENU_IMPORT_COLUMNS[key], hint])],
      columnWidths: [18, 70],
    },
  ]);
}

/** Пусто — null, не число — NaN: его отклонит схема. В русском Excel дробная часть текста — через запятую. */
const numberOf = (cell: SheetCell): number | null => {
  const value = cellText(cell);
  return value === "" ? null : Number(value.replace(",", "."));
};

export function parseMenuRow(values: Record<MenuImportColumn, SheetCell>): ParsedRow<MenuImportData> {
  const day = cellDay(values.date);
  const mealType = cellCode(MEALS, values.meal);
  const name = cellText(values.name);
  const today = moscowDateKey(new Date());
  const lastDay = addDays(mondayOf(today), MAX_WEEKS_AHEAD * 7 + 6);
  const dish = dishSchema.safeParse({
    name,
    nameEn: cellText(values.nameEn),
    category: cellText(values.category),
    description: cellText(values.description),
    descriptionEn: cellText(values.descriptionEn),
    ...Object.fromEntries(NUMBERS.map((key) => [key, numberOf(values[key])])),
    allergens: cellText(values.allergens).split(",").map((item) => item.trim().toLowerCase()).filter(Boolean),
  });

  const title = [day ?? cellText(values.date), mealType ? MEALS[mealType][0] : cellText(values.meal), name].join(" · ").slice(0, 255);
  const errors = (dish.error?.issues ?? []).map((issue) => {
    const column = issue.path[0] as MenuImportColumn;
    const isNumber = (NUMBERS as readonly string[]).includes(column);
    return { column: MENU_IMPORT_COLUMNS[column], code: isNumber ? "number" : column === "name" && !name ? "required" : "too_long" };
  });
  const isOpenDay = day !== undefined && day >= today && day <= lastDay;
  if (!isOpenDay) errors.push({ column: MENU_IMPORT_COLUMNS.date, code: "menu_date" });
  if (!mealType) errors.push({ column: MENU_IMPORT_COLUMNS.meal, code: "meal" });
  if (!dish.success || !isOpenDay || !mealType) return { title, errors };
  return { title, errors, data: { day, mealType, dish: dish.data, known: new Map() } };
}
