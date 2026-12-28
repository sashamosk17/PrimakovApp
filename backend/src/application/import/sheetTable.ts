/* Общий разбор листа импорта: шапка с названиями колонок и строки под ней. */
import { ISpreadsheet, SheetCell } from "../../domain/spreadsheet/ISpreadsheet";
import { Result } from "../../shared/Result";

export const IMPORT_INVALID_FILE = "IMPORT_INVALID_FILE";
export const IMPORT_MISSING_COLUMNS = "IMPORT_MISSING_COLUMNS";
export const IMPORT_EMPTY = "IMPORT_EMPTY";
export const IMPORT_TOO_MANY_ROWS = "IMPORT_TOO_MANY_ROWS";
export const MAX_IMPORT_ROWS = 200;
export const MAX_IMPORT_FILE_BYTES = 1024 * 1024;

export interface TableRow<K extends string> {
  /** Номер строки в файле, как его показывает Excel. */
  row: number;
  values: Record<K, SheetCell>;
}

const isBlank = (cell: SheetCell | undefined): boolean =>
  cell === undefined || cell === null || String(cell).trim() === "";

/** `columns` — ключ поля и название колонки в файле. Порядок колонок в файле любой, пустые строки пропускаются. */
export async function readTable<K extends string>(
  spreadsheet: ISpreadsheet,
  file: Buffer,
  columns: Record<K, string>
): Promise<Result<TableRow<K>[]>> {
  const sheet = await spreadsheet.read(file);
  if (sheet.isFailure) return Result.fail(IMPORT_INVALID_FILE);

  const [header = [], ...body] = sheet.value!;
  const names = header.map((cell) => String(cell ?? "").trim().toLowerCase());
  const keys = Object.keys(columns) as K[];
  const positions = keys.map((key) => names.indexOf(columns[key].toLowerCase()));
  if (positions.includes(-1)) return Result.fail(IMPORT_MISSING_COLUMNS);

  const rows = body
    .map((cells, index) => ({ cells, row: index + 2 }))
    .filter(({ cells }) => !cells.every(isBlank));
  if (rows.length === 0) return Result.fail(IMPORT_EMPTY);
  if (rows.length > MAX_IMPORT_ROWS) return Result.fail(IMPORT_TOO_MANY_ROWS);

  return Result.ok(
    rows.map(({ cells, row }) => ({
      row,
      values: Object.fromEntries(keys.map((key, i) => [key, cells[positions[i]] ?? null])) as Record<K, SheetCell>,
    }))
  );
}
