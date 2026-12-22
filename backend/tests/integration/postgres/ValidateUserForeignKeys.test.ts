/**
 * Миграция 040 (BE-71): ключи на users из 034 были созданы NOT VALID — «висячие» ссылки старых строк
 * обнуляются, ограничения проверяются. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const MIGRATION = join(__dirname, "../../../src/infrastructure/database/migrations/040_ValidateUserForeignKeys.sql");

const KEYS = [
  { table: "house_point_transactions", column: "awarded_by", name: "house_point_transactions_awarded_by_fkey" },
  { table: "house_point_transactions", column: "student_id", name: "house_point_transactions_student_id_fkey" },
  { table: "stories", column: "author_id", name: "stories_author_id_fkey" },
];
const VALIDATED = KEYS.map(({ name }) => ({ conname: name, convalidated: true, confdeltype: "n" }));

describeWithDb("ключи на users из 034: проверены (Postgres)", () => {
  let db: PgTestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase("validate_user_fk");
  }, 180_000);
  afterAll(() => db?.drop(), 180_000);

  async function constraints() {
    const { rows } = await db.pool.query(
      `SELECT conname, convalidated, confdeltype FROM pg_constraint
        WHERE contype = 'f' AND conname = ANY ($1) ORDER BY conname`,
      [KEYS.map((key) => key.name)],
    );
    return rows;
  }

  async function insertUser(): Promise<string> {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES ($1, $2, 'hash', 'Мария', 'Иванова', 'TEACHER', NOW(), NOW())`,
      [id, `${id}@primakov.school`],
    );
    return id;
  }

  async function insertPoints(awardedBy: string, studentId: string): Promise<string> {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO house_point_transactions (id, house, points, category, reason, awarded_by, student_id)
       VALUES ($1, 'NORTH', 5, 'SPORTS', 'Кросс', $2, $3)`,
      [id, awardedBy, studentId],
    );
    return id;
  }

  async function insertStory(authorId: string): Promise<string> {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO stories (id, title, description, expires_at, author_id)
       VALUES ($1, 'Новость', 'Текст', NOW() + INTERVAL '1 day', $2)`,
      [id, authorId],
    );
    return id;
  }

  /** Состояние до 040: ключи NOT VALID, старые строки ссылаются на несуществующих пользователей. */
  async function withUnvalidatedKeys(insert: () => Promise<void>): Promise<void> {
    for (const { table, name } of KEYS) {
      await db.pool.query(`ALTER TABLE ${table} DROP CONSTRAINT ${name}`);
    }
    await insert();
    for (const { table, column, name } of KEYS) {
      await db.pool.query(
        `ALTER TABLE ${table} ADD CONSTRAINT ${name} FOREIGN KEY (${column})
         REFERENCES users(id) ON DELETE SET NULL NOT VALID`,
      );
    }
  }

  it("после всех миграций три ключа проверены", async () => {
    expect(await constraints()).toEqual(VALIDATED);
  });

  it("обнуляет только сирот, сохраняет строки и безопасна при повторе", async () => {
    await db.truncateAll();
    const userId = await insertUser();
    const ids = { bothOrphans: "", orphanStudent: "", valid: "", orphanStory: "", validStory: "" };
    await withUnvalidatedKeys(async () => {
      ids.bothOrphans = await insertPoints(randomUUID(), randomUUID());
      ids.orphanStudent = await insertPoints(userId, randomUUID());
      ids.valid = await insertPoints(userId, userId);
      ids.orphanStory = await insertStory(randomUUID());
      ids.validStory = await insertStory(userId);
    });
    const sql = readFileSync(MIGRATION, "utf8");

    // Раннер выполняет файл в одной транзакции — так же, как один запрос из нескольких операторов.
    await db.pool.query(sql);
    await db.pool.query(sql);

    const points = await db.pool.query("SELECT id, awarded_by, student_id FROM house_point_transactions");
    expect(points.rows).toHaveLength(3);
    expect(points.rows).toEqual(
      expect.arrayContaining([
        { id: ids.bothOrphans, awarded_by: null, student_id: null },
        { id: ids.orphanStudent, awarded_by: userId, student_id: null },
        { id: ids.valid, awarded_by: userId, student_id: userId },
      ]),
    );
    const stories = await db.pool.query("SELECT id, author_id FROM stories");
    expect(stories.rows).toHaveLength(2);
    expect(stories.rows).toEqual(
      expect.arrayContaining([
        { id: ids.orphanStory, author_id: null },
        { id: ids.validStory, author_id: userId },
      ]),
    );
    expect(await constraints()).toEqual(VALIDATED);
  });
});
