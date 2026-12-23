/**
 * Миграция 052 (BE-68): имя, класс, комната и заголовок заявки удаляются из старых записей фоновых проверок.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { readFileSync } from "fs";
import { join } from "path";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const MIGRATION = join(__dirname, "../../../src/infrastructure/database/migrations/052_AnonymisePurgedUserRecords.sql");

describeWithDb("Миграция 052: ПДн в записях фоновых проверок (Postgres)", () => {
  let db: PgTestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase("audit_system_cleanup");
  }, 180_000);
  beforeEach(() => db.truncateAll());
  afterAll(() => db?.drop(), 180_000);

  it("убирает только лишние ключи двух действий; повторный запуск безопасен", async () => {
    const person = { studentName: "Пётр", groupName: "10-А", roomNumber: "305" };
    const cases: Array<[string, unknown, unknown]> = [
      ["BOARDING_CURFEW_VIOLATION", { studentId: "s", ...person, source: "SYSTEM" }, { studentId: "s", source: "SYSTEM" }],
      ["SLA_BREACH_DETECTED", { title: "Ноутбук Пети", priority: "LOW" }, { priority: "LOW" }],
      ["SLA_BREACH_DETECTED", null, null],
      ["SLA_BREACH_DETECTED", ["title"], ["title"]],
      ["CREATE_CANTEEN", { title: "Обед", ...person }, { title: "Обед", ...person }],
    ];
    for (const [action, details] of cases) {
      await db.pool.query("INSERT INTO audit_logs (action, entity, details) VALUES ($1, 'X', $2)", [
        action,
        details && JSON.stringify(details),
      ]);
    }
    const sql = readFileSync(MIGRATION, "utf8");

    await db.pool.query(sql);
    await db.pool.query(sql);

    const { rows } = await db.pool.query("SELECT action, details FROM audit_logs");
    expect(rows).toHaveLength(cases.length);
    expect(rows).toEqual(expect.arrayContaining(cases.map(([action, , details]) => ({ action, details }))));
  });
});
