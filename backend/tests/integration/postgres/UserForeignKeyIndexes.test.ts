/**
 * BE-70: без индекса на FK-столбце каждое `DELETE FROM users` (окончательное удаление, BE-13)
 * читает дочернюю таблицу целиком.
 */
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";
import { listUserForeignKeys } from "../helpers/userForeignKeys";

describeWithDb("Индексы на внешние ключи, ссылающиеся на users", () => {
  let db: PgTestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase("user_fk_indexes");
  }, 180_000);

  afterAll(() => db?.drop(), 180_000);

  it("у каждого внешнего ключа на users есть индекс по его столбцам", async () => {
    const foreignKeys = await listUserForeignKeys(db.pool);

    const unindexed = foreignKeys.filter((key) => !key.indexed).map((key) => key.fk);

    expect(foreignKeys.map((key) => key.fk)).toContain("audit_logs.user_id");
    expect(unindexed).toEqual([]);
  });
});
