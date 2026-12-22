/**
 * BE-13: окончательное удаление пользователей на настоящем Postgres.
 * Проверяет SQL границы срока и что физическое удаление не падает на внешних ключах.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { PostgresUserRepository } from "../../src/infrastructure/database/postgres/PostgresUserRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "./helpers/pg";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-09T12:00:00.000Z");
const CUTOFF = new Date(NOW.getTime() - 30 * DAY);
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);

describeWithDb("Окончательное удаление пользователей (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresUserRepository;

  beforeAll(async () => {
    db = await createTestDatabase("user_purge");
    repo = new PostgresUserRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
  });

  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  const insertUser = async (deletedAt: Date | null, role = "STUDENT"): Promise<string> => {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, is_active, deleted_at, created_at, updated_at)
       VALUES ($1, $2, 'hash', 'Имя', 'Фамилия', $3, $4, $5, NOW(), NOW())`,
      [id, `${id}@primakov.school`, role, deletedAt === null, deletedAt],
    );
    return id;
  };

  const exists = async (table: string, id: string): Promise<boolean> => {
    const { rowCount } = await db.pool.query(`SELECT 1 FROM ${table} WHERE id = $1`, [id]);
    return rowCount === 1;
  };

  it("у всех внешних ключей на users задано ON DELETE (нет NO ACTION/RESTRICT)", async () => {
    const { rows } = await db.pool.query(
      `SELECT conrelid::regclass::text AS table_name, conname
         FROM pg_constraint
        WHERE contype = 'f' AND confrelid = 'users'::regclass AND confdeltype IN ('a', 'r')`,
    );

    expect(rows).toEqual([]);
  });

  it("удаляет только тех, кто удалён раньше границы: 29 дней остаётся, 31 удалён", async () => {
    const day29 = await insertUser(daysAgo(29));
    const day31 = await insertUser(daysAgo(31));
    const active = await insertUser(null);

    const result = await repo.purgeDeletedBefore(CUTOFF);

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBe(1);
    expect(await exists("users", day29)).toBe(true);
    expect(await exists("users", day31)).toBe(false);
    expect(await exists("users", active)).toBe(true);
  });

  it("удаление пользователя со связанными записями не падает на FK; зависимые записи — по ON DELETE", async () => {
    const gone = await insertUser(daysAgo(60), "TEACHER");
    const keeper = await insertUser(null, "ADMIN");

    const housePointId = randomUUID();
    await db.pool.query(
      `INSERT INTO house_point_transactions (id, house, points, category, reason, awarded_by, student_id)
       VALUES ($1, 'NORTH', 5, 'ACADEMIC', 'Олимпиада', $2, $2)`,
      [housePointId, gone],
    );
    const storyId = randomUUID();
    await db.pool.query(
      `INSERT INTO stories (id, title, description, expires_at, author_id)
       VALUES ($1, 'История', 'Описание', NOW() + INTERVAL '1 day', $2)`,
      [storyId, gone],
    );
    const auditId = randomUUID();
    await db.pool.query(
      `INSERT INTO audit_logs (id, user_id, action, entity) VALUES ($1, $2, 'LOGIN', 'auth')`,
      [auditId, gone],
    );
    const requestId = randomUUID();
    await db.pool.query(
      `INSERT INTO requests (id, type, title, description, creator_id, assignee_id)
       VALUES ($1, 'MAINTENANCE', 'Кран', 'Течёт', $2, $3)`,
      [requestId, keeper, gone],
    );
    const ratingId = randomUUID();
    await db.pool.query(
      `INSERT INTO ratings (id, teacher_id, user_id, value) VALUES ($1, $2, $3, 5)`,
      [ratingId, gone, keeper],
    );

    const result = await repo.purgeDeletedBefore(CUTOFF);

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBe(1);
    expect(await exists("users", gone)).toBe(false);

    // Баллы Дома сохраняются, связь с удалённым пользователем обнуляется
    const points = await db.pool.query(
      "SELECT awarded_by, student_id FROM house_point_transactions WHERE id = $1",
      [housePointId],
    );
    expect(points.rows).toEqual([{ awarded_by: null, student_id: null }]);
    // Сторис и заявка остаются без автора/исполнителя, аудит — без user_id
    const story = await db.pool.query("SELECT author_id FROM stories WHERE id = $1", [storyId]);
    expect(story.rows).toEqual([{ author_id: null }]);
    const request = await db.pool.query("SELECT assignee_id FROM requests WHERE id = $1", [requestId]);
    expect(request.rows).toEqual([{ assignee_id: null }]);
    const audit = await db.pool.query("SELECT user_id FROM audit_logs WHERE id = $1", [auditId]);
    expect(audit.rows).toEqual([{ user_id: null }]);
    // Отзывы об удалённом учителе удаляются вместе с ним (ON DELETE CASCADE)
    expect(await exists("ratings", ratingId)).toBe(false);
  });
});
