import type { SheetToWrite } from "../spreadsheet/ISpreadsheet";

/** PDF из тех же таблиц, что и Excel: название раздела и под ним строки. */
export interface IPdfReport {
  write(sheets: SheetToWrite[]): Promise<Buffer>;
}
