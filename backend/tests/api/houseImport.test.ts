/** BE-284: импорт баллов Лиги домов из Excel по общему правилу импорта. */
import express from "express";
import request from "supertest";
import writeExcelFile from "write-excel-file/universal";
import { readSheet } from "read-excel-file/node";
import { houseRoutes } from "../../src/presentation/routes/houseRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockHouseRepository } from "../../src/infrastructure/database/memory/MockHouseRepository";
import { XlsxSpreadsheet } from "../../src/infrastructure/spreadsheet/XlsxSpreadsheet";
import type { AuditLogEntry, IAuditRepository } from "../../src/domain/repositories/IAuditRepository";
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";

const HEADERS = ["Дом", "Баллы", "Категория", "Причина", "Ученик (email)", "Дата"];
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const ANNA = "c4b18c64-42b7-4c07-b352-7f7229a4e99a";

type Cell = string | number | Date | null;
type Role = "ADMIN" | "SUPERADMIN" | "TEACHER" | "STUDENT" | "STAFF";

const workbook = async (rows: Cell[][]): Promise<Buffer> => {
  const cell = (value: Cell) =>
    value === null ? null : value instanceof Date ? { value, type: Date, format: "dd.mm.yyyy" } : { value };
  const blob = await writeExcelFile([HEADERS, ...rows].map((row) => row.map(cell)) as never).toBlob();
  return Buffer.from(await blob.arrayBuffer());
};

const token = (role: Role) =>
  signToken({ userId: `user-${role}`, email: "actor@primakov.school", role, permissions: [] });

function setup() {
  const houses = new MockHouseRepository([{ id: ANNA, house: "NORTH", email: "anna@primakov.school" }]);
  const entries: Array<Omit<AuditLogEntry, "id" | "createdAt">> = [];
  const audit = {
    record: async (entry: Omit<AuditLogEntry, "id" | "createdAt">) => {
      entries.push(entry);
      return Result.ok();
    },
  } as unknown as IAuditRepository;
  const app = express();
  app.use(express.json());
  app.use("/api/houses", houseRoutes(houses, { audit, spreadsheet: new XlsxSpreadsheet() }));
  app.use(errorHandlerMiddleware);

  const post = (path: string, file: Buffer, role: Role = "ADMIN") =>
    request(app)
      .post(`/api/houses/import${path}`)
      .set("Authorization", `Bearer ${token(role)}`)
      .set("Content-Type", XLSX)
      .send(file);
  const saved = () => houses.getRecentTransactions(1000);
  return { app, entries, post, saved };
}

const good: Cell[] = ["Север", 25, "Олимпиады", "Победа в олимпиаде", "Anna@primakov.school", "01.09.2026"];
const noStudent: Cell[] = ["SOUTH", "10", "charity", "Сбор вещей", null, "2026-09-02"];

describe("House points import from Excel", () => {
  it("gives a template with the column headers and no data rows", async () => {
    const { app } = setup();

    const res = await request(app)
      .get("/api/houses/import/template")
      .set("Authorization", `Bearer ${token("ADMIN")}`)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => done(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(await readSheet(res.body as Buffer)).toEqual([HEADERS]);
  });

  it("previews without writing", async () => {
    const { post, saved, entries } = setup();

    const res = await post("/preview", await workbook([good, noStudent]));

    expect(res.status).toBe(200);
    expect(res.body.data.summary).toEqual({ new: 2, duplicate: 0, error: 0 });
    expect(res.body.data.rows[0].title).toBe("Север +25 · Победа в олимпиаде");
    expect(await saved()).toHaveLength(0);
    expect(entries).toHaveLength(0);
  });

  it.each([
    ["unknown house", ["Центр", 5, "Спорт", "x", null, "01.09.2026"], "Дом", "house"],
    ["points above the limit", ["Юг", 501, "Спорт", "x", null, "01.09.2026"], "Баллы", "points"],
    ["fractional points", ["Юг", 1.5, "Спорт", "x", null, "01.09.2026"], "Баллы", "points"],
    ["unknown category", ["Юг", 5, "Прочее", "x", null, "01.09.2026"], "Категория", "category"],
    ["empty reason", ["Юг", 5, "Спорт", null, null, "01.09.2026"], "Причина", "required"],
    ["long reason", ["Юг", 5, "Спорт", "я".repeat(501), null, "01.09.2026"], "Причина", "too_long"],
    ["student of another house", ["Юг", 5, "Спорт", "x", "anna@primakov.school", "01.09.2026"], "Ученик (email)", "student"],
    ["unknown student", ["Север", 5, "Спорт", "x", "no@primakov.school", "01.09.2026"], "Ученик (email)", "student"],
    ["missing date", ["Юг", 5, "Спорт", "x", null, null], "Дата", "date"],
    ["impossible date", ["Юг", 5, "Спорт", "x", null, "31.02.2026"], "Дата", "date"],
    ["future date", ["Юг", 5, "Спорт", "x", null, "01.01.2999"], "Дата", "date"],
  ] as [string, Cell[], string, string][])("reports %s and imports nothing", async (_name, row, column, code) => {
    const { post, saved } = setup();
    const file = await workbook([good, row]);

    const preview = await post("/preview", file);
    const confirm = await post("", file);

    expect(preview.body.data.rows[1].errors).toContainEqual({ column, code });
    expect(confirm.status).toBe(400);
    expect(confirm.body.error.code).toBe("IMPORT_HAS_ERRORS");
    expect(await saved()).toHaveLength(0);
  });

  it("imports rows with the date from the file and audits it", async () => {
    const { post, saved, entries } = setup();

    const res = await post("", await workbook([good, ["Юг", 5, "Спорт", "Кросс", null, new Date(Date.UTC(2026, 8, 3))]]));

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ created: 2, skipped: 0 });
    const [run, olympiad] = await saved();
    expect(olympiad).toMatchObject({
      house: "NORTH",
      points: 25,
      category: "OLYMPIAD",
      studentId: ANNA,
      awardedBy: "user-ADMIN",
    });
    expect(olympiad.createdAt.toISOString()).toBe("2026-09-01T09:00:00.000Z");
    expect(run.createdAt.toISOString()).toBe("2026-09-03T09:00:00.000Z");
    // По записи на начисление и одна на сам импорт, как у остальных импортов
    expect(entries.map((entry) => entry.entityId)).toEqual([olympiad.id, run.id, undefined]);
  });

  it("does not add the same awards twice, neither from the file nor from a repeated upload", async () => {
    const { post, saved } = setup();
    const file = await workbook([good, good, noStudent]);

    const first = await post("", file);
    const second = await post("", file, "SUPERADMIN");

    expect(first.body.data).toEqual({ created: 2, skipped: 1 });
    expect(second.body.data).toEqual({ created: 0, skipped: 3 });
    expect(await saved()).toHaveLength(2);
  });

  it.each(["TEACHER", "STAFF", "STUDENT"] as Role[])("forbids %s", async (role) => {
    const { app, post, saved } = setup();
    const file = await workbook([good]);

    const template = await request(app)
      .get("/api/houses/import/template")
      .set("Authorization", `Bearer ${token(role)}`);

    expect(template.status).toBe(403);
    expect((await post("/preview", file, role)).status).toBe(403);
    expect((await post("", file, role)).status).toBe(403);
    expect(await saved()).toHaveLength(0);
  });
});
