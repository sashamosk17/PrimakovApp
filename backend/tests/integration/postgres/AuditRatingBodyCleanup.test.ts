/**
 * Миграция 037 (BE-64): стирает тело запроса из уже записанного аудита отзывов.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { readFileSync } from "fs";
import { join } from "path";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const MIGRATION = join(
  __dirname,
  "../../../src/infrastructure/database/migrations/037_RemoveRatingBodyFromAuditLogs.sql"
);

describeWithDb("Миграция 037: тело запроса в аудите отзывов (Postgres)", () => {
  let db: PgTestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase("audit_cleanup");
  }, 180_000);
  beforeEach(() => db.truncateAll());
  afterAll(() => db?.drop(), 180_000);

  const insert = (entity: string, details: object | null) =>
    db.pool.query("INSERT INTO audit_logs (action, entity, details) VALUES ('UPDATE', $1, $2)", [
      entity,
      details && JSON.stringify(details),
    ]);

  it("убирает только details.body у RATING и повторный запуск безопасен", async () => {
    await insert("RATING", { method: "POST", body: { comment: "текст", value: 2 } });
    await insert("RATING", null);
    await insert("CANTEEN", { method: "POST", body: { name: "Суп" } });
    const sql = readFileSync(MIGRATION, "utf8");

    await db.pool.query(sql);
    await db.pool.query(sql);

    const { rows } = await db.pool.query("SELECT entity, details FROM audit_logs");
    expect(rows).toHaveLength(3);
    expect(rows).toEqual(
      expect.arrayContaining([
        { entity: "RATING", details: { method: "POST" } },
        { entity: "RATING", details: null },
        { entity: "CANTEEN", details: { method: "POST", body: { name: "Суп" } } },
      ])
    );
  });
});
