import writeExcelFile from "write-excel-file/universal";
import { ISpreadsheet, SheetCell, SheetToWrite } from "../../domain/spreadsheet/ISpreadsheet";
import { Result } from "../../shared/Result";
import { describeError } from "../../shared/describeError";
import { readSheetIsolated } from "./readSheetIsolated";
import { repackZip } from "./repackZip";

const MAX_UNPACKED_BYTES = 20 * 1024 * 1024;

export class XlsxSpreadsheet implements ISpreadsheet {
  public async read(file: Buffer): Promise<Result<SheetCell[][]>> {
    try {
      return Result.ok(await readSheetIsolated(repackZip(file, MAX_UNPACKED_BYTES)));
    } catch (error) {
      // Без содержимого файла: только чем кончился разбор (память, время, формат)
      console.warn("[XlsxSpreadsheet] Failed to read a sheet:", describeError(error));
      return Result.fail(`Not a readable .xlsx file: ${describeError(error)}`);
    }
  }

  public async write(sheets: SheetToWrite[]): Promise<Buffer> {
    const blob = await writeExcelFile(
      sheets.map((sheet) => ({
        sheet: sheet.name,
        data: sheet.rows.map((row) => row.map((value) => ({ value }))),
        columns: sheet.columnWidths?.map((width) => ({ width })),
      }))
    ).toBlob();
    return Buffer.from(await blob.arrayBuffer());
  }
}
