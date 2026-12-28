/** SQL PostgresQuoteRepository на настоящем Postgres (BE-270). Без MIGRATION_TEST_DATABASE_URL тесты пропускаются. */
import { randomUUID } from "crypto";
import { PostgresQuoteRepository } from "../../../src/infrastructure/database/postgres/PostgresQuoteRepository";
import { Quote } from "../../../src/domain/entities/Quote";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

describeWithDb("PostgresQuoteRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresQuoteRepository;
  let seeded: Quote[];

  const quote = (fields: Partial<Quote> = {}): Quote => ({
    id: randomUUID(), text: "Текст", textEn: "Text", author: "Автор", authorEn: null, createdAt: new Date("2026-10-01T09:00:00Z"), ...fields,
  });

  beforeAll(async () => {
    db = await createTestDatabase("quote_repo");
    repo = new PostgresQuoteRepository(db.pool);
    seeded = (await repo.getAll()).value;
  }, 180_000);
  beforeEach(() => db.truncateAll());
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  it("миграция оставляет цитату, которая раньше была зашита в приложении", () => {
    expect(seeded.map((q) => q.text)).toEqual(["Учиться побеждать, оставаясь человеком — главная цель гимназиста."]);
  });

  it("create и getAll: порядок добавления, автор может отсутствовать", async () => {
    const later = quote({ createdAt: new Date("2026-10-02T09:00:00Z"), author: null, textEn: null });
    const earlier = quote();
    await repo.create(later);
    await repo.create(earlier);
    expect((await repo.getAll()).value).toEqual([earlier, later]);
  });

  it("update меняет текст и автора; неизвестная → null", async () => {
    const saved = quote();
    await repo.create(saved);
    const changed = await repo.update(saved.id, { text: "'; DROP TABLE quotes; --", textEn: null, author: null, authorEn: null });
    expect(changed.value).toEqual({ ...saved, text: "'; DROP TABLE quotes; --", textEn: null, author: null });
    expect((await repo.getAll()).value).toEqual([changed.value]);
    expect((await repo.update(randomUUID(), { text: "Т", textEn: null, author: null, authorEn: null })).value).toBeNull();
  });

  it("delete: true, повторно — false", async () => {
    const saved = quote();
    await repo.create(saved);
    expect((await repo.delete(saved.id)).value).toBe(true);
    expect((await repo.delete(saved.id)).value).toBe(false);
    expect((await repo.getAll()).value).toEqual([]);
  });

  it("сбой БД → Result.fail", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(db.pool, "query").mockImplementation(() => Promise.reject(new Error("down")));
    const results = [
      await repo.getAll(), await repo.create(quote()), await repo.update(randomUUID(), { text: "Т", textEn: null, author: null, authorEn: null }), await repo.delete(randomUUID()),
    ];
    expect(results.map((r) => r.isFailure)).toEqual([true, true, true, true]);
  });
});
