import { BoardingDeparture } from "../../domain/entities/BoardingDeparture";
import { SheetToWrite } from "../../domain/spreadsheet/ISpreadsheet";
import { formatDateKey, moscowDateKey } from "../../shared/utils/moscowTime";

export const MAX_EXPORT_ROWS = 5000;

export type ExportLanguage = "ru" | "en";

const TEXTS = {
  ru: {
    sheet: "Отметки",
    header: ["Дата", "Время", "Ученик", "Класс", "Отметка", "Кто отметил"],
    departed: "Уехал",
    stayed: "Не уехал",
  },
  en: {
    sheet: "Marks",
    header: ["Date", "Time", "Student", "Class", "Mark", "Marked by"],
    departed: "Left",
    stayed: "Did not leave",
  },
};

const moscowTime = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit" });

/** Дата и время — московские, как их видит персонал. */
export function departureSheet(items: BoardingDeparture[], language: ExportLanguage): SheetToWrite {
  const texts = TEXTS[language];
  return {
    name: texts.sheet,
    columnWidths: [12, 8, 32, 8, 14, 32],
    rows: [
      texts.header,
      ...items.map((item) => [
        formatDateKey(moscowDateKey(item.markedAt)),
        moscowTime.format(item.markedAt),
        item.studentName,
        item.groupName,
        item.departed ? texts.departed : texts.stayed,
        item.markedByName ?? "",
      ]),
    ],
  };
}
