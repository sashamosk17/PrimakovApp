import { Result } from "../../shared/Result";

export type SheetCell = string | number | boolean | Date | null;

export interface SheetToWrite {
  name: string;
  rows: string[][];
  /** Ширина колонок в символах. */
  columnWidths?: number[];
}

/** Чтение и запись файлов Excel (.xlsx) для импорта и выгрузки. */
export interface ISpreadsheet {
  /** Строки первого листа. Не .xlsx или слишком большой после распаковки — Result.fail. */
  read(file: Buffer): Promise<Result<SheetCell[][]>>;
  write(sheets: SheetToWrite[]): Promise<Buffer>;
}
