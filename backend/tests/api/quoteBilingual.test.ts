/** BE-283: «Мысль дня» на двух языках и импорт списка из Excel. */
import express from "express";
import request from "supertest";
import writeExcelFile from "write-excel-file/universal";
import { readSheet } from "read-excel-file/node";
import { quoteRoutes } from "../../src/presentation/routes/quoteRoutes";
import { MockQuoteRepository } from "../../src/infrastructure/database/memory/MockQuoteRepository";
import { MockAuditRepository } from "../../src/infrastructure/database/memory/MockAuditRepository";
import { XlsxSpreadsheet } from "../../src/infrastructure/spreadsheet/XlsxSpreadsheet";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { signToken } from "../../src/shared/utils/jwt";
import type { Role } from "../../src/shared/types";

const HEADERS = ["Цитата", "Цитата (англ.)", "Автор", "Автор (англ.)"];
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type Cell = string | number | null;

const workbook = async (rows: Cell[][]): Promise<Buffer> => {
  const blob = await writeExcelFile([HEADERS, ...rows].map((row) => row.map((value) => (value === null ? null : { value })))).toBlob();
  return Buffer.from(await blob.arrayBuffer());
};

function setup() {
  const repo = new MockQuoteRepository();
  const audit = new MockAuditRepository();
  const app = express();
  app.use(express.json());
  app.use("/api/quotes", quoteRoutes(repo, audit, new XlsxSpreadsheet()));
  app.use(errorHandlerMiddleware);
  const auth = (role: Role) =>
    `Bearer ${signToken({ userId: `user-${role}`, email: "actor@primakov.school", role, permissions: [] })}`;
  const json = (method: "get" | "post" | "put", path: string, body?: object, role: Role = "ADMIN") =>
    request(app)[method](`/api/quotes${path}`).set("Authorization", auth(role)).send(body);
  const upload = async (path: string, file: Buffer, role: Role = "ADMIN") => {
    const res = await request(app)
      .post(`/api/quotes/import${path}`)
      .set("Authorization", auth(role))
      .set("Content-Type", XLSX)
      .send(file);
    await new Promise((resolve) => setImmediate(resolve)); // аудит пишется после ответа
    return res;
  };
  const stored = async () => (await repo.getAll()).value!;
  return { app, repo, audit, auth, json, upload, stored };
}

const good: Cell[] = ["Век живи — век учись.", "Live and learn.", "Пословица", "Proverb"];

describe("Цитата на двух языках", () => {
  it("сохраняет английские поля и отдаёт их в цитате дня", async () => {
    const { json } = setup();

    const created = await json("post", "", { text: "Учись", textEn: " Learn ", author: "Сенека", authorEn: "Seneca" });
    const today = await json("get", "/today", undefined, "STUDENT");

    expect(created.status).toBe(201);
    expect(today.body.data).toEqual({
      id: created.body.data.id,
      text: "Учись",
      textEn: "Learn",
      author: "Сенека",
      authorEn: "Seneca",
    });
  });

  it("без перевода английские поля — null, правка без них убирает перевод", async () => {
    const { json } = setup();

    const created = await json("post", "", { text: "Учись", textEn: "Learn" });
    const updated = await json("put", `/${created.body.data.id}`, { text: "Учись", textEn: "  " });

    expect(created.body.data.authorEn).toBeNull();
    expect(updated.body.data).toMatchObject({ textEn: null, authorEn: null });
  });

  it.each([
    ["textEn длиннее 500", { text: "Т", textEn: "a".repeat(501) }],
    ["authorEn длиннее 120", { text: "Т", authorEn: "a".repeat(121) }],
  ])("%s → 400", async (_name, body) => {
    expect((await setup().json("post", "", body)).status).toBe(400);
  });
});

describe("Импорт цитат из Excel", () => {
  it("шаблон: только шапка с колонками", async () => {
    const { app, auth } = setup();

    const res = await request(app)
      .get("/api/quotes/import/template")
      .set("Authorization", auth("ADMIN"))
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => done(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers["content-disposition"]).toContain("quotes-template.xlsx");
    expect(await readSheet(res.body as Buffer)).toEqual([HEADERS]);
  });

  it("предпросмотр показывает ошибки по строкам и ничего не пишет", async () => {
    const { upload, stored, audit } = setup();

    const res = await upload("/preview", await workbook([good, [null, "a".repeat(501), null, null]]));

    expect(res.status).toBe(200);
    expect(res.body.data.summary).toEqual({ new: 1, duplicate: 0, error: 1 });
    expect(res.body.data.rows[1]).toEqual({
      row: 3,
      title: "",
      status: "error",
      errors: [
        { column: "Цитата", code: "required" },
        { column: "Цитата (англ.)", code: "too_long" },
      ],
    });
    expect(await stored()).toEqual([]);
    expect((await audit.getRecent()).value).toEqual([]);
  });

  it("подтверждение добавляет строки в порядке файла и пишет аудит", async () => {
    const { upload, stored, audit } = setup();

    const res = await upload("", await workbook([good, ["Вторая", null, null, null]]));

    expect([res.status, res.body.data]).toEqual([201, { created: 2, skipped: 0 }]);
    const quotes = await stored();
    expect(quotes.map(({ text, textEn, author, authorEn }) => [text, textEn, author, authorEn])).toEqual([
      good,
      ["Вторая", null, null, null],
    ]);
    // Список упорядочен по времени добавления: у строк оно не должно совпадать
    expect(quotes[1].createdAt.getTime()).toBeGreaterThan(quotes[0].createdAt.getTime());
    const logs = (await audit.getRecent()).value!;
    // Две записи о цитатах и итоговая запись запроса без id
    expect(logs).toHaveLength(3);
    expect(logs.map((log) => log.entityId).filter(Boolean).sort()).toEqual(quotes.map((q) => q.id).sort());
  });

  it("повторная загрузка того же файла не создаёт дубли, даже одновременная", async () => {
    const { upload, stored } = setup();
    const file = await workbook([good, good]);

    const results = await Promise.all([upload("", file), upload("", file)]);

    expect(results.map((res) => res.body.data.created).sort()).toEqual([0, 1]);
    expect(await stored()).toHaveLength(1);
  });

  it("при ошибке хотя бы в одной строке не пишет ничего", async () => {
    const { upload, stored } = setup();

    const res = await upload("", await workbook([good, [null, "Only English", null, null]]));

    expect([res.status, res.body.error.code]).toEqual([400, "IMPORT_HAS_ERRORS"]);
    expect(await stored()).toEqual([]);
  });

  it.each(["STUDENT", "STAFF", "TEACHER"] as const)("закрыт для роли %s", async (role) => {
    const { app, auth, upload, stored } = setup();
    const file = await workbook([good]);

    const statuses = [
      (await request(app).get("/api/quotes/import/template").set("Authorization", auth(role))).status,
      (await upload("/preview", file, role)).status,
      (await upload("", file, role)).status,
    ];

    expect(statuses).toEqual([403, 403, 403]);
    expect(await stored()).toEqual([]);
  });

  it("без токена → 401", async () => {
    expect((await request(setup().app).post("/api/quotes/import")).status).toBe(401);
  });
});
