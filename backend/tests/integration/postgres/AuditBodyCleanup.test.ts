/**
 * Миграция 048 (BE-122): стирает тела запросов из старых записей аудита, кроме меню столовой.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { readFileSync } from "fs";
import { join } from "path";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const MIGRATION = join(
  __dirname,
  "../../../src/infrastructure/database/migrations/048_RemoveBodiesFromAuditLogs.sql"
);

describeWithDb("Миграция 048: тела запросов в старом аудите (Postgres)", () => {
  let db: PgTestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase("audit_bodies");
  }, 180_000);
  beforeEach(() => db.truncateAll());
  afterAll(() => db?.drop(), 180_000);

  const body = { firstName: "Иван" };

  /** Прогоняет миграцию на одной записи: details после неё и сколько строк она обновила. */
  async function migrate(details: unknown) {
    await db.pool.query("INSERT INTO audit_logs (action, entity, details) VALUES ('UPDATE', 'USER', $1)", [
      details === null ? null : JSON.stringify(details),
    ]);
    const { rowCount } = await db.pool.query(readFileSync(MIGRATION, "utf8"));
    const { rows } = await db.pool.query("SELECT details FROM audit_logs");
    expect(rows).toHaveLength(1);
    return { details: rows[0].details, updated: rowCount };
  }

  it.each([
    ["учётка", { method: "PUT", path: "/users/1", statusCode: 200, params: { id: "1" } }],
    ["импорт оценок", { method: "POST", path: "/grades/import" }],
    ["без path", { method: "POST" }],
    ["path — null", { path: null }],
    ["path — не строка", { path: { a: "/canteen/menu" } }],
    ["/canteen/ не в начале пути", { path: "/users/canteen/items" }],
    ["похожее начало", { path: "/canteen-staff/1" }],
  ])("удаляет только body: %s", async (_name, rest) => {
    expect(await migrate({ ...rest, body })).toEqual({ details: rest, updated: 1 });
  });

  it("удаляет body со значением null", async () => {
    expect(await migrate({ path: "/users", body: null })).toEqual({ details: { path: "/users" }, updated: 1 });
  });

  it.each([
    ["меню столовой", { method: "POST", path: "/canteen/menu", body: { items: [{ name: "Суп" }] } }],
    ["блюдо столовой", { method: "PUT", path: "/canteen/items/1", body: { name: "Суп" } }],
    ["body уже нет", { path: "/users/1", changes: { role: "TEACHER" } }],
    ["details — NULL", null],
    ["details — массив", ["body", 1]],
    ["details — строка", "body"],
    ["details — число", 5],
  ])("не обновляет строку: %s", async (_name, details) => {
    expect(await migrate(details)).toEqual({ details, updated: 0 });
  });

  it("повторный запуск ничего не обновляет", async () => {
    await migrate({ path: "/users/1", body });

    expect((await db.pool.query(readFileSync(MIGRATION, "utf8"))).rowCount).toBe(0);
  });
});
