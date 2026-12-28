import writeExcelFile from "write-excel-file/universal";
import { ISpreadsheet, SheetCell, SheetToWrite } from "../../domain/spreadsheet/ISpreadsheet";
import { Result } from "../../shared/Result";
import { describeError } from "../../shared/describeError";
import { readSheetIsolated } from "./readSheetIsolated";

const MAX_UNPACKED_BYTES = 20 * 1024 * 1024;
const CENTRAL_ENTRY = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
const CENTRAL_ENTRY_LENGTH = 46;

/** Сумма распакованных размеров по центральному каталогу zip — отсекает «бомбы» до распаковки. */
export function declaredUnpackedBytes(file: Buffer): number {
  let total = 0;
  let at = file.indexOf(CENTRAL_ENTRY);
  while (at !== -1 && at + CENTRAL_ENTRY_LENGTH <= file.length) {
    total += file.readUInt32LE(at + 24);
    // Шаг в один байт: ложная сигнатура перед заголовком не должна его скрыть; лишний счёт безопасен
    at = file.indexOf(CENTRAL_ENTRY, at + 1);
  }
  return total;
}

export class XlsxSpreadsheet implements ISpreadsheet {
  public async read(file: Buffer): Promise<Result<SheetCell[][]>> {
    if (file.length === 0 || declaredUnpackedBytes(file) > MAX_UNPACKED_BYTES) {
      return Result.fail("Not a readable .xlsx file");
    }
    try {
      return Result.ok(await readSheetIsolated(file));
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
