/**
 * Демо-скрипт (BE-07a) на чистой БД. Нужен живой Postgres: MIGRATION_TEST_DATABASE_URL,
 * как в MigrationsCleanDatabase.test.ts. Без переменной тесты пропускаются.
 */
import { Pool } from "pg";
import {
  DEMO_ACCOUNTS,
  DEMO_EMAIL_TAKEN,
  DEMO_MODE_REQUIRED,
  DEMO_PASSWORD,
  DISABLED_DEMO_PASSWORD_HASH,
  seedDemo,
} from "../../src/infrastructure/database/demo/seedDemo";
import { PostgresUserRepository } from "../../src/infrastructure/database/postgres/PostgresUserRepository";
import { AuthService } from "../../src/domain/services/AuthService";

const adminUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const describeWithDb = adminUrl ? describe : describe.skip;

async function createDatabase(admin: Pool, dbName: string): Promise<Pool> {
  await admin.query(`CREATE DATABASE ${dbName}`);
  const url = new URL(adminUrl!);
  url.pathname = `/${dbName}`;
  return new Pool({ connectionString: url.toString() });
}

describeWithDb("seedDemo на чистой БД", () => {
  const dbName = `primakov_seed_demo_${Date.now()}`;
  const demoEmails = DEMO_ACCOUNTS.map((a) => a.email);
  let admin: Pool;
  let pool: Pool;

  beforeAll(async () => {
    admin = new Pool({ connectionString: adminUrl });
    pool = await createDatabase(admin, dbName);
  });

  afterAll(async () => {
    await pool?.end();
    await admin?.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
    await admin?.end();
  });

  it("без DEMO_MODE падает, а БД остаётся пустой", async () => {
    await expect(seedDemo(pool, false)).rejects.toThrow(DEMO_MODE_REQUIRED);

    const { rows } = await pool.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'");
    expect(rows[0].n).toBe(0);
  });

  it("два запуска подряд не дают дублей, демо-вход работает", async () => {
    await seedDemo(pool, true);
    await seedDemo(pool, true);

    const { rows } = await pool.query("SELECT email, count(*)::int AS n FROM users WHERE email = ANY($1) GROUP BY email", [demoEmails]);
    expect(rows).toHaveLength(DEMO_ACCOUNTS.length);
    expect(rows.every((r) => r.n === 1)).toBe(true);

    const login = await new AuthService(new PostgresUserRepository(pool)).login("admin@primakov.school", DEMO_PASSWORD);
    expect(login.isSuccess).toBe(true);
    expect(login.value!.user.role).toBe("ADMIN");
  }, 180_000);

  it("восстанавливает учётки, отключённые миграцией 033, и не трогает сменивших пароль", async () => {
    await pool.query("UPDATE users SET password_hash = $1 WHERE email = 'elena.sokolova@primakov.school'", [DISABLED_DEMO_PASSWORD_HASH]);
    await pool.query("UPDATE users SET password_hash = 'own-hash' WHERE email = 'anna.kovaleva@primakov.school'");

    const summary = await seedDemo(pool, true);

    const auth = new AuthService(new PostgresUserRepository(pool));
    expect((await auth.login("elena.sokolova@primakov.school", DEMO_PASSWORD)).isSuccess).toBe(true);
    const { rows } = await pool.query("SELECT password_hash FROM users WHERE email = 'anna.kovaleva@primakov.school'");
    expect(rows[0].password_hash).toBe("own-hash");
    expect(summary.restored).toBe(1);
  });

  it("не захватывает чужую учётку с демо-email: ошибка и ничего не меняется", async () => {
    const realId = "b0000000-0000-4000-8000-000000000001";
    await pool.query("UPDATE users SET email = 'moved.petrov@primakov.school' WHERE email = 'ivan.petrov@primakov.school'");
    await pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES ($1, 'ivan.petrov@primakov.school', 'real-hash', 'Иван', 'Настоящий', 'STUDENT', NOW(), NOW())`,
      [realId]
    );
    try {
      await expect(seedDemo(pool, true)).rejects.toThrow(DEMO_EMAIL_TAKEN);

      const { rows } = await pool.query("SELECT id, password_hash FROM users WHERE email = 'ivan.petrov@primakov.school'");
      expect(rows).toEqual([{ id: realId, password_hash: "real-hash" }]);
    } finally {
      await pool.query("DELETE FROM users WHERE id = $1", [realId]);
      await pool.query("UPDATE users SET email = 'ivan.petrov@primakov.school' WHERE email = 'moved.petrov@primakov.school'");
    }
  });

  describe("меню, расписание и сторис (BE-07b)", () => {
    // Понедельник далеко за пределами дат, которые создают сиды миграций
    const today = "2031-03-03";
    const groups = ["10-А", "11-А"];
    const count = async (sql: string, params: unknown[] = []): Promise<number> =>
      (await pool.query(`SELECT count(*)::int AS n FROM (${sql}) q`, params)).rows[0].n;

    beforeAll(async () => {
      await seedDemo(pool, true, today);
      await seedDemo(pool, true, today);
    }, 180_000);

    it("расписание на две недели без воскресений, по одному на класс и день", async () => {
      const inWindow = "SELECT group_id, date FROM schedules WHERE group_id = ANY($1) AND date BETWEEN $2::date AND $2::date + 13";

      expect(await count(inWindow, [groups, today])).toBe(groups.length * 12);
      expect(await count(`${inWindow} GROUP BY group_id, date HAVING count(*) > 1`, [groups, today])).toBe(0);
      expect(await count(
        "SELECT s.id FROM schedules s LEFT JOIN lessons l ON l.schedule_id = s.id WHERE s.date >= $1 AND l.id IS NULL",
        [today]
      )).toBe(0);
    });

    it("демо-ученики состоят в классах, у которых есть расписание", async () => {
      const students = DEMO_ACCOUNTS.filter((a) => a.role === "STUDENT").map((a) => a.email);
      const { rows } = await pool.query("SELECT DISTINCT group_name FROM users WHERE email = ANY($1) ORDER BY 1", [students]);

      expect(rows.map((r) => r.group_name)).toEqual(groups);
    });

    it("меню на неделю: четыре приёма пищи в день без дублей и пустых меню", async () => {
      const inWindow = "SELECT date, meal_type FROM canteen_menu WHERE date BETWEEN $1::date AND $1::date + 6";

      expect(await count(inWindow, [today])).toBe(7 * 4);
      expect(await count(`${inWindow} GROUP BY date, meal_type HAVING count(*) > 1`, [today])).toBe(0);
      expect(await count(
        "SELECT m.id FROM canteen_menu m LEFT JOIN menu_items i ON i.menu_id = m.id WHERE m.date >= $1 AND i.id IS NULL",
        [today]
      )).toBe(0);
    });

    it("не дублирует меню и расписание из сидов миграций", async () => {
      await seedDemo(pool, true);

      expect(await count("SELECT date, meal_type FROM canteen_menu GROUP BY date, meal_type HAVING count(*) > 1")).toBe(0);
      expect(await count("SELECT group_id, date FROM schedules GROUP BY group_id, date HAVING count(*) > 1")).toBe(0);
    }, 180_000);

    it("сторис активны, не повторяют заголовки миграций и продлеваются повторным запуском", async () => {
      await pool.query("UPDATE stories SET expires_at = NOW() - INTERVAL '1 day'");

      const summary = await seedDemo(pool, true, today);

      expect(await count("SELECT id FROM stories WHERE expires_at > NOW() AND deleted_at IS NULL")).toBe(summary.stories);
      expect(summary.stories).toBeGreaterThan(0);
      // заголовки демо-сторис не встречаются среди сторис из миграций
      expect(await count("SELECT title FROM stories WHERE title LIKE 'Демо:%' GROUP BY title HAVING count(*) > 1")).toBe(0);
      expect(await count("SELECT id FROM stories WHERE title LIKE 'Демо:%'")).toBe(summary.stories);
    });
  });

  it("разблокирует и возвращает удалённую демо-учётку", async () => {
    await pool.query(
      "UPDATE users SET is_active = false, deleted_at = NOW(), must_change_password = true, password_hash = 'x' WHERE email = 'teacher.ivanov@primakov.school'"
    );

    await seedDemo(pool, true);

    const login = await new AuthService(new PostgresUserRepository(pool)).login("teacher.ivanov@primakov.school", DEMO_PASSWORD);
    expect(login.isSuccess).toBe(true);
    expect(login.value!.user.mustChangePassword).toBe(false);
  });
});
