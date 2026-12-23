/**
 * BE-131: история комментариев заявки на настоящем Postgres — запись вместе с заявкой,
 * конфликт, гонка, перенос notes миграцией 050, внешние ключи.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { PostgresRequestRepository } from "../../../src/infrastructure/database/postgres/PostgresRequestRepository";
import { REQUEST_CONFLICT, Request } from "../../../src/domain/repositories/IRequestRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const MIGRATION = path.join(
  __dirname,
  "../../../src/infrastructure/database/migrations/050_CreateRequestComments.sql",
);
const CREATED = new Date("2026-10-01T10:00:00.000Z");
const UPDATED = new Date("2026-10-02T10:00:00.000Z");

describeWithDb("История комментариев заявки (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresRequestRepository;
  let creatorId: string;
  let staffId: string;

  const insertUser = async (firstName: string, role: string): Promise<string> => {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES ($1, $2, 'x', $3, 'Петров', $4, NOW(), NOW())`,
      [id, `${id}@primakov.school`, firstName, role],
    );
    return id;
  };

  const seed = async (overrides: Partial<Request> = {}): Promise<Request> => {
    const request: Request = {
      id: randomUUID(), type: "IT", title: "Проектор", description: "Не включается", status: "PENDING",
      priority: "MEDIUM", creatorId, createdAt: CREATED, updatedAt: UPDATED, ...overrides,
    };
    expect((await repo.save(request)).isSuccess).toBe(true);
    return request;
  };

  const texts = async (id: string): Promise<string[]> => (await repo.getComments(id, 100)).value.map((c) => c.text);
  const countAll = async (): Promise<number> =>
    (await db.pool.query("SELECT count(*)::int AS n FROM request_comments")).rows[0].n;

  beforeAll(async () => {
    db = await createTestDatabase("request_comments");
    repo = new PostgresRequestRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    creatorId = await insertUser("Иван", "STUDENT");
    staffId = await insertUser("Олег", "STAFF");
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  it("пишет заметку при создании и каждое изменение с автором", async () => {
    const { id } = await seed({ notes: "мигает" });
    await repo.update(id, { status: "IN_PROGRESS", notes: "взял" }, { status: "PENDING" }, staffId);

    const comments = (await repo.getComments(id, 100)).value;

    expect(comments).toEqual([
      { id: expect.any(String), authorId: creatorId, authorName: "Иван Петров", text: "мигает", createdAt: expect.any(Date) },
      { id: expect.any(String), authorId: staffId, authorName: "Олег Петров", text: "взял", createdAt: expect.any(Date) },
    ]);
  });

  it("повтор текста, другие поля, пустые и пробельные заметки записей не добавляют, очистка историю не стирает", async () => {
    const { id } = await seed({ notes: " \n " });
    const pending = { status: "PENDING" as const };

    await repo.update(id, { notes: "а" }, pending, staffId);
    await repo.update(id, { notes: "а" }, pending, staffId);
    await repo.update(id, { priority: "LOW" }, pending, staffId);
    const cleared = await repo.update(id, { notes: null }, pending, staffId);

    expect(cleared.value.notes).toBeNull();
    expect(await texts(id)).toEqual(["а"]);
  });

  it("при REQUEST_CONFLICT комментарий не пишется", async () => {
    const { id } = await seed({ status: "COMPLETED" });

    const result = await repo.update(id, { notes: "поздно" }, { status: "PENDING" }, staffId);

    expect(result.error).toBe(REQUEST_CONFLICT);
    expect(await countAll()).toBe(0);
  });

  it("сбой записи комментария откатывает и создание, и изменение заявки", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { id } = await seed({ notes: "мигает" });
    await db.pool.query("ALTER TABLE request_comments ADD CONSTRAINT be131_fail CHECK (text <> 'сбой')");
    try {
      const updated = await repo.update(id, { status: "IN_PROGRESS", notes: "сбой" }, { status: "PENDING" }, staffId);
      const newId = randomUUID();
      const created = await repo.save({
        id: newId, type: "IT", title: "т", description: "", status: "PENDING", priority: "LOW",
        creatorId, createdAt: CREATED, updatedAt: UPDATED, notes: "сбой",
      });

      expect([updated.isFailure, created.isFailure]).toEqual([true, true]);
      expect((await repo.getById(id)).value).toMatchObject({ status: "PENDING", notes: "мигает" });
      expect((await repo.getById(newId)).value).toBeNull();
      expect(await countAll()).toBe(1);
    } finally {
      await db.pool.query("ALTER TABLE request_comments DROP CONSTRAINT be131_fail");
    }
  });

  it("одновременные правки: разные тексты сохраняются все, одинаковый — один раз", async () => {
    const { id } = await seed();
    const write = (notes: string) => repo.update(id, { notes }, { status: "PENDING" }, staffId);

    // Держим строку, чтобы все правки начались до первой записи
    const holder = await db.pool.connect();
    let results;
    try {
      await holder.query("BEGIN");
      await holder.query("SELECT 1 FROM requests WHERE id = $1 FOR UPDATE", [id]);
      const running = Promise.all([write("а"), write("а"), write("а")]);
      await new Promise((resolve) => setTimeout(resolve, 300));
      await holder.query("COMMIT");
      results = await running;
    } finally {
      holder.release();
    }
    expect(results.every((r) => r.isSuccess)).toBe(true);
    expect(await texts(id)).toEqual(["а"]);

    await Promise.all([write("б"), write("в"), write("г")]);

    const history = await texts(id);
    expect([...history].sort()).toEqual(["а", "б", "в", "г"]);
    expect((await repo.getById(id)).value?.notes).toBe(history[3]);
  });

  it("отдаёт последние записи по возрастанию времени и только своей заявки", async () => {
    const { id } = await seed();
    await seed({ notes: "чужая" });
    for (const notes of ["1", "2", "3"]) {
      await repo.update(id, { notes }, { status: "PENDING" }, staffId);
    }

    expect((await repo.getComments(id, 2)).value.map((c) => c.text)).toEqual(["2", "3"]);
  });

  it("удаление заявки удаляет историю, удаление автора оставляет запись без автора", async () => {
    const { id } = await seed({ notes: "мигает" });
    await repo.update(id, { notes: "взял" }, { status: "PENDING" }, staffId);

    await db.pool.query("DELETE FROM users WHERE id = $1", [staffId]);
    expect((await repo.getComments(id, 100)).value[1]).toMatchObject({ authorId: null, authorName: null, text: "взял" });

    await db.pool.query("DELETE FROM requests WHERE id = $1", [id]);
    expect(await countAll()).toBe(0);
  });

  it("миграция 050 переносит непустые notes без автора, повторный запуск не задваивает", async () => {
    const withNotes = await seed({ notes: "старая" });
    await seed({ notes: "  " });
    await seed();
    await db.pool.query("DROP TABLE request_comments");
    const sql = fs.readFileSync(MIGRATION, "utf-8");

    await db.pool.query(sql);
    await db.pool.query(sql);

    const { rows } = await db.pool.query("SELECT request_id, author_id, text, created_at FROM request_comments");
    expect(rows).toEqual([{ request_id: withNotes.id, author_id: null, text: "старая", created_at: UPDATED }]);
  });
});
