/** BE-298: PDF собирается из тех же таблиц, что и Excel. */
import { PdfReport } from "../../src/infrastructure/report/PdfReport";

const pages = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type \/Page\b/g)?.length;

describe("PdfReport", () => {
  it("пишет PDF с встроенными шрифтами, пустой строкой и пустой таблицей", async () => {
    const pdf = await new PdfReport().write([
      { name: "Сводка", rows: [["Период", "01.12.2026"], [], ["Класс", "10А"]], columnWidths: [40, 28] },
      { name: "Учителя", rows: [["Учитель", "Уроков"]] },
    ]);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const text = pdf.toString("latin1");
    expect(text).toMatch(/\+Inter\S*-Regular/);
    expect(text).toMatch(/Manrope-Bold/);
    expect(pages(pdf)).toBe(1);
  });

  it("длинная таблица переходит на следующие страницы", async () => {
    const rows = Array.from({ length: 200 }, (_, i) => [`Учитель ${i}`, String(i)]);
    expect(pages(await new PdfReport().write([{ name: "Учителя", rows }]))).toBeGreaterThan(3);
  });
});
