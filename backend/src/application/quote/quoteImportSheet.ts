/* Колонки файла импорта цитат, его шаблон и проверка строки. */
import type { ISpreadsheet, SheetCell } from "../../domain/spreadsheet/ISpreadsheet";
import { QuoteFields } from "../../domain/entities/Quote";
import { quoteSchema } from "../../domain/validation/quoteSchemas";
import type { ParsedRow } from "../import/SheetImport";

export const QUOTE_IMPORT_COLUMNS = {
  text: "Цитата",
  textEn: "Цитата (англ.)",
  author: "Автор",
  authorEn: "Автор (англ.)",
} as const;

export type QuoteImportColumn = keyof typeof QUOTE_IMPORT_COLUMNS;

const HINTS: [QuoteImportColumn, string][] = [
  ["text", "Обязательно, до 500 символов"],
  ["textEn", "Необязательно, до 500 символов; пусто — покажется русский текст"],
  ["author", "Необязательно, до 120 символов"],
  ["authorEn", "Необязательно, до 120 символов"],
];

/** Первый лист — только шапка: пример строки попал бы в приложение, если его забыть удалить. */
export function quoteImportTemplate(spreadsheet: ISpreadsheet): Promise<Buffer> {
  const header = Object.values(QUOTE_IMPORT_COLUMNS);
  return spreadsheet.write([
    { name: "Цитаты", rows: [header], columnWidths: [60, 60, 30, 30] },
    {
      name: "Подсказка",
      rows: [["Колонка", "Что писать"], ...HINTS.map(([key, hint]) => [QUOTE_IMPORT_COLUMNS[key], hint])],
      columnWidths: [24, 64],
    },
  ]);
}

const text = (cell: SheetCell): string => (cell === null ? "" : String(cell).trim());

/** Те же правила, что у добавления цитаты из панели. */
export function parseQuoteRow(values: Record<QuoteImportColumn, SheetCell>): ParsedRow<QuoteFields> {
  const parsed = quoteSchema.safeParse(
    Object.fromEntries(Object.keys(QUOTE_IMPORT_COLUMNS).map((key) => [key, text(values[key as QuoteImportColumn])]))
  );
  const title = text(values.text).slice(0, 255);
  if (parsed.success) return { data: parsed.data, title, errors: [] };

  const errors = parsed.error.issues.map((issue) => ({
    column: QUOTE_IMPORT_COLUMNS[issue.path[0] as QuoteImportColumn],
    code: issue.code === "too_small" ? "required" : "too_long",
  }));
  return { title, errors };
}
