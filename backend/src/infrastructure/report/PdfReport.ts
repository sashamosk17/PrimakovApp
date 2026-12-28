import path from "path";
import PDFDocument from "pdfkit";
import type { IPdfReport } from "../../domain/report/IPdfReport";
import type { SheetToWrite } from "../../domain/spreadsheet/ISpreadsheet";

const font = (file: string) => path.join(__dirname, "fonts", file);
const MARGIN = 40;
const LINE = "#cbd5e1";

export class PdfReport implements IPdfReport {
  write(sheets: SheetToWrite[]): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: "A4", margin: MARGIN });
      const chunks: Buffer[] = [];
      doc.on("data", (chunk: Buffer) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);
      // Стандартные шрифты PDF не содержат кириллицы
      doc.registerFont("text", font("Inter-Regular.ttf"));
      doc.registerFont("heading", font("Manrope-Bold.ttf"));
      sheets.forEach((sheet, index) => this.addSection(doc, sheet, index === 0));
      doc.end();
    });
  }

  private addSection(doc: PDFKit.PDFDocument, { name, rows, columnWidths }: SheetToWrite, isFirst: boolean): void {
    const bottom = doc.page.height - MARGIN;
    // Заголовок не остаётся внизу страницы без таблицы
    if (!isFirst && doc.y > bottom - 90) doc.addPage();
    else if (!isFirst) doc.moveDown(1.5);
    doc.font("heading").fontSize(14).text(name, MARGIN).moveDown(0.5);
    const data = rows.filter((row) => row.length > 0);
    if (data.length === 0) return;
    const columns = Math.max(...data.map((row) => row.length));
    const widths = Array.from({ length: columns }, (_, i) => columnWidths?.[i] ?? 20);
    const scale = (doc.page.width - 2 * MARGIN) / widths.reduce((sum, width) => sum + width, 0);
    doc.font("text").fontSize(9).table({
      columnStyles: widths.map((width) => width * scale),
      defaultStyle: { border: { top: 0, left: 0, right: 0, bottom: 0.5 }, borderColor: LINE, padding: 5 },
      data: data.map((row) => Array.from({ length: columns }, (_, i) => row[i] ?? "")),
    });
  }
}
