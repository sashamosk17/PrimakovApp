/* Колонки файла импорта историй, его шаблон и проверка строки. */
import { ISpreadsheet, SheetCell } from "../../domain/spreadsheet/ISpreadsheet";
import { createStorySchema } from "../../domain/validation/storySchemas";
import type { z } from "zod";

export const STORY_IMPORT_COLUMNS = {
  title: "Заголовок",
  description: "Текст",
  imageUrl: "Картинка (https)",
  videoUrl: "Видео (https)",
  musicUrl: "Музыка (https)",
  linkUrl: "Ссылка (https)",
  linkText: "Текст ссылки",
  expiresInDays: "Срок, дней",
} as const;

export type StoryImportColumn = keyof typeof STORY_IMPORT_COLUMNS;
export type StoryImportErrorCode = "required" | "too_long" | "url" | "days";
export interface StoryImportError {
  column: string;
  code: StoryImportErrorCode;
}

const HINTS: [StoryImportColumn, string][] = [
  ["title", "Обязательно, до 255 символов"],
  ["description", "Обязательно, до 5000 символов"],
  ["imageUrl", "Необязательно, ссылка https://"],
  ["videoUrl", "Необязательно, ссылка https://"],
  ["musicUrl", "Необязательно, ссылка https://"],
  ["linkUrl", "Необязательно, ссылка https://"],
  ["linkText", "Необязательно, до 255 символов"],
  ["expiresInDays", "Целое число от 1 до 30; пусто — 7 дней"],
];

/** Первый лист — только шапка: пример строки попал бы в приложение, если его забыть удалить. */
export function storyImportTemplate(spreadsheet: ISpreadsheet): Promise<Buffer> {
  const header = Object.values(STORY_IMPORT_COLUMNS);
  return spreadsheet.write([
    { name: "Истории", rows: [header], columnWidths: header.map(() => 24) },
    {
      name: "Подсказка",
      rows: [["Колонка", "Что писать"], ...HINTS.map(([key, hint]) => [STORY_IMPORT_COLUMNS[key], hint])],
      columnWidths: [24, 48],
    },
  ]);
}

const URL_COLUMNS: StoryImportColumn[] = ["imageUrl", "videoUrl", "musicUrl", "linkUrl"];

const text = (cell: SheetCell): string => (cell === null ? "" : String(cell).trim());

function errorCode(column: StoryImportColumn, issue: z.core.$ZodIssue): StoryImportErrorCode {
  if (column === "expiresInDays") return "days";
  if (URL_COLUMNS.includes(column)) return "url";
  return issue.code === "too_small" ? "required" : "too_long";
}

export type StoryImportData = z.infer<typeof createStorySchema>;

/** Те же правила, что у создания истории из панели. */
export function parseStoryRow(
  values: Record<StoryImportColumn, SheetCell>
): { data?: StoryImportData; title: string; errors: StoryImportError[] } {
  const days = text(values.expiresInDays);
  const input = {
    ...Object.fromEntries(Object.keys(STORY_IMPORT_COLUMNS).map((key) => [key, text(values[key as StoryImportColumn])])),
    expiresInDays: days === "" ? undefined : Number(days),
  };
  const parsed = createStorySchema.safeParse(input);
  // Колонка заголовка — 255 символов: более длинный в ответе не нужен
  const title = text(values.title).slice(0, 255);
  if (parsed.success) return { data: parsed.data, title, errors: [] };

  const errors = parsed.error.issues.map((issue) => {
    const column = issue.path[0] as StoryImportColumn;
    return { column: STORY_IMPORT_COLUMNS[column], code: errorCode(column, issue) };
  });
  return { title, errors };
}
