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
