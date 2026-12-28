import express from "express";
import request from "supertest";
import writeExcelFile from "write-excel-file/universal";
import { readSheet } from "read-excel-file/node";
import { storyRoutes } from "../../src/presentation/routes/storyRoutes";
import { errorHandlerMiddleware } from "../../src/presentation/middleware/errorHandlerMiddleware";
import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";
import { declaredUnpackedBytes, XlsxSpreadsheet } from "../../src/infrastructure/spreadsheet/XlsxSpreadsheet";
import type { AuditLogEntry, IAuditRepository } from "../../src/domain/repositories/IAuditRepository";
import { Result } from "../../src/shared/Result";
import { signToken } from "../../src/shared/utils/jwt";

const HEADERS = [
  "Заголовок",
  "Текст",
  "Картинка (https)",
  "Видео (https)",
  "Музыка (https)",
  "Ссылка (https)",
  "Текст ссылки",
  "Срок, дней",
];
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type Cell = string | number | null;

const workbook = async (rows: Cell[][], headers: string[] = HEADERS): Promise<Buffer> => {
  const blob = await writeExcelFile([headers, ...rows].map((row) => row.map((value) => (value === null ? null : { value })))).toBlob();
  return Buffer.from(await blob.arrayBuffer());
};

const token = (role: "ADMIN" | "TEACHER" | "STUDENT" | "STAFF") =>
  signToken({ userId: `user-${role}`, email: "actor@primakov.school", role, permissions: [] });

function setup() {
  const stories = new MockStoryRepository();
  const entries: Array<Omit<AuditLogEntry, "id" | "createdAt">> = [];
  const audit = {
    record: async (entry: Omit<AuditLogEntry, "id" | "createdAt">) => {
      entries.push(entry);
      return Result.ok();
    },
  } as unknown as IAuditRepository;
  const app = express();
  app.use(express.json());
  app.use("/api/stories", storyRoutes(stories, audit, undefined, new XlsxSpreadsheet()));
  app.use(errorHandlerMiddleware);

  const post = (path: string, file: Buffer, role: Parameters<typeof token>[0] = "ADMIN") =>
    request(app)
      .post(`/api/stories/import${path}`)
      .set("Authorization", `Bearer ${token(role)}`)
      .set("Content-Type", XLSX)
      .send(file);
  const titles = async () => (await stories.getAll()).value!.map((story) => story.title);

  return { app, stories, entries, post, titles };
}

const good: Cell[] = ["Каникулы", "Расписание каникул", null, null, null, "https://school.test/k", "Читать", 10];

describe("Story import from Excel", () => {
  it("gives a template with the column headers and no data rows", async () => {
    const { app } = setup();

    const res = await request(app)
      .get("/api/stories/import/template")
      .set("Authorization", `Bearer ${token("ADMIN")}`)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => done(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain(XLSX);
    expect(await readSheet(res.body as Buffer)).toEqual([HEADERS]);
  });

  it("previews rows without writing anything", async () => {
    const { post, titles } = setup();
    const before = await titles();

    const res = await post(
      "/preview",
      await workbook([good, [null, "Без названия", "http://school.test/a.png", null, null, null, null, 99]])
    );

    expect(res.status).toBe(200);
    expect(res.body.data.summary).toEqual({ new: 1, duplicate: 0, error: 1 });
    expect(res.body.data.rows[0]).toEqual({ row: 2, title: "Каникулы", status: "new", errors: [] });
    expect(res.body.data.rows[1]).toEqual({
      row: 3,
      title: "",
      status: "error",
      errors: [
        { column: "Заголовок", code: "required" },
        { column: "Картинка (https)", code: "url" },
        { column: "Срок, дней", code: "days" },
      ],
    });
    expect(await titles()).toEqual(before);
  });

  it("adds the rows on confirm with the author and lifetime from the file", async () => {
    const { post, stories, entries } = setup();

    const res = await post("", await workbook([good]), "TEACHER");

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ created: 1, skipped: 0 });
    const story = (await stories.getAll()).value!.find((item) => item.title === "Каникулы")!;
    expect(story).toMatchObject({ author: "user-TEACHER", linkUrl: "https://school.test/k", linkText: "Читать" });
    expect(story.expiresAt.getTime() - story.createdAt.getTime()).toBe(10 * 24 * 60 * 60 * 1000);
    expect(entries.map((entry) => entry.entityId)).toContain(story.id);
  });

  it("does not create duplicates when the same file is uploaded again, even at once", async () => {
    const { post, titles } = setup();
    const file = await workbook([good, good]);

    const results = await Promise.all([post("", file), post("", file)]);
    const again = await post("", file);

    expect(results.map((res) => res.body.data.created).sort()).toEqual([0, 1]);
    expect(again.body.data).toEqual({ created: 0, skipped: 2 });
    expect((await titles()).filter((title) => title === "Каникулы")).toHaveLength(1);
    expect((await post("/preview", file)).body.data.summary).toEqual({ new: 0, duplicate: 2, error: 0 });
  });

  it("writes nothing when any row has an error", async () => {
    const { post, titles } = setup();
    const before = await titles();

    const res = await post("", await workbook([good, ["Только заголовок", null]]));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("IMPORT_HAS_ERRORS");
    expect(await titles()).toEqual(before);
  });

  it.each([
    ["not a spreadsheet", async () => Buffer.from("title;text\n1;2"), "IMPORT_INVALID_FILE"],
    ["an empty body", async () => Buffer.alloc(0), "IMPORT_INVALID_FILE"],
    ["missing columns", () => workbook([["a"]], ["Заголовок"]), "IMPORT_MISSING_COLUMNS"],
    ["no data rows", () => workbook([]), "IMPORT_EMPTY"],
    ["too many rows", () => workbook(Array.from({ length: 201 }, (_, i) => [`${i}`, "t"])), "IMPORT_TOO_MANY_ROWS"],
  ])("rejects %s", async (_name, file, code) => {
    const { post } = setup();

    const res = await post("/preview", await file());

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe(code);
  });

  it("rejects a file over 1 MB", async () => {
    const { post } = setup();

    const res = await post("/preview", Buffer.alloc(1024 * 1024 + 1));

    expect(res.status).toBe(413);
  });

  it("rejects an archive that declares an oversized content", async () => {
    const { post } = setup();
    const file = await workbook([good]);
    // Запись центрального каталога zip: распакованный размер — по смещению 24
    file.writeUInt32LE(0x7fffffff, file.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 24);

    const res = await post("/preview", file);

    expect(res.body.error.code).toBe("IMPORT_INVALID_FILE");
  });

  it("survives a tiny file whose one far cell would exhaust the memory", async () => {
    const { post } = setup();
    // Разрежённый лист: читатель строит плотный массив строк × колонок
    const rows: null[][] = Array.from({ length: 30000 }, () => []);
    const blob = await writeExcelFile([HEADERS.map((value) => ({ value })), ...rows, [...Array(16000).fill(null), { value: "x" }]]).toBlob();

    const res = await post("/preview", Buffer.from(await blob.arrayBuffer()));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("IMPORT_INVALID_FILE");
  }, 60000);

  it("counts a zip header hidden right after a fake one", () => {
    const signature = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
    const file = Buffer.alloc(120);
    signature.copy(file, 0);
    signature.copy(file, 30);
    file.writeUInt32LE(0x7fffffff, 30 + 24);

    expect(declaredUnpackedBytes(file)).toBeGreaterThanOrEqual(0x7fffffff);
  });

  it("does not copy a long text repeated in many cells into the answer", async () => {
    const { post } = setup();
    const long = "a".repeat(100_000);

    const res = await post("/preview", await workbook(Array.from({ length: 200 }, () => [long, "t"])));

    expect(res.status).toBe(200);
    expect(res.body.data.rows[0].title).toHaveLength(255);
    expect(res.body.data.rows[0].errors).toEqual([{ column: "Заголовок", code: "too_long" }]);
  });

  it("rejects a sheet whose text is too large altogether", async () => {
    const { post } = setup();
    const long = "a".repeat(100_000);

    const res = await post("/preview", await workbook(Array.from({ length: 200 }, () => Array(8).fill(long))));

    expect(res.body.error.code).toBe("IMPORT_INVALID_FILE");
  });

  it.each(["STUDENT", "STAFF"] as const)("is closed to %s", async (role) => {
    const { app, post } = setup();
    const file = await workbook([good]);

    expect((await post("/preview", file, role)).status).toBe(403);
    expect((await post("", file, role)).status).toBe(403);
    const template = await request(app)
      .get("/api/stories/import/template")
      .set("Authorization", `Bearer ${token(role)}`);
    expect(template.status).toBe(403);
  });

  it("requires a token", async () => {
    const { app } = setup();

    expect((await request(app).get("/api/stories/import/template")).status).toBe(401);
  });

  it("does not record the preview in the audit log", async () => {
    const { post, entries } = setup();

    await post("/preview", await workbook([good]));

    expect(entries).toEqual([]);
  });
});
