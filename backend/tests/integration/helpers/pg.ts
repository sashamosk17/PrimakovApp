/**
 * Харнесс интеграционных тестов Postgres-репозиториев (BE-19).
 *
 * Нужен живой Postgres с правом CREATE DATABASE в MIGRATION_TEST_DATABASE_URL, например
 * postgres://primakov:primakov@localhost:5433/postgres. Без переменной `describeWithDb`
 * пропускает набор, и обычный `npm test` БД не требует. Запуск: `npm run test:pg`.
 *
 * Использование:
 *   let db: PgTestDatabase;
 *   beforeAll(async () => { db = await createTestDatabase("my_repo"); }, 180_000);
 *   beforeEach(() => db.truncateAll());
 *   afterAll(() => db?.drop(), 180_000);
 */
import { randomBytes } from "crypto";
import { Pool } from "pg";
import { runMigrations } from "../../../src/infrastructure/database/migrations/migrationRunner";

export const pgTestUrl = process.env.MIGRATION_TEST_DATABASE_URL;

/** Ждёт, пока другой запрос в этой базе встанет на блокировке. */
export async function waitForLock(pool: Pool): Promise<void> {
  for (let attempt = 0; attempt < 500; attempt++) {
    const { rows } = await pool.query(
      "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
    );
    if (rows.length > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("No query is waiting for a lock");
}

export const describeWithDb: jest.Describe = pgTestUrl ? describe : describe.skip;

export interface PgTestDatabase {
  /** Пул к временной БД с применёнными миграциями. */
  readonly pool: Pool;
  readonly name: string;
  /** Очищает все таблицы (в том числе сиды миграций), кроме журнала `migrations`. */
  truncateAll(): Promise<void>;
  /** Закрывает пул и удаляет временную БД. */
  drop(): Promise<void>;
}

let clockShift = 0;

/** Раннер пропускает повторный запуск в течение 5 с в том же процессе — сдвигаем часы. */
async function migrate(pool: Pool): Promise<void> {
  const now = jest.spyOn(Date, "now").mockReturnValue(Date.now() + (clockShift += 3_600_000));
  try {
    await runMigrations(pool);
  } finally {
    now.mockRestore();
  }
  // Раннер молча пропускает повторный запуск в том же процессе: не даём тестам идти на пустой схеме.
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM migrations");
  if (rows[0].n === 0) throw new Error("Миграции не применены к тестовой БД");
}

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** Создаёт временную БД, применяет все миграции и возвращает пул к ней. */
export async function createTestDatabase(prefix = "test"): Promise<PgTestDatabase> {
  if (!pgTestUrl) throw new Error("MIGRATION_TEST_DATABASE_URL не задан");
  const safePrefix = prefix.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 30);
  const name = `primakov_${safePrefix}_${Date.now()}_${randomBytes(3).toString("hex")}`;

  const admin = new Pool({ connectionString: pgTestUrl, max: 1 });
  try {
    await admin.query(`CREATE DATABASE ${quoteIdent(name)}`);
  } catch (error) {
    await admin.end();
    throw error;
  }
  const url = new URL(pgTestUrl);
  url.pathname = `/${name}`;
  const pool = new Pool({ connectionString: url.toString() });

  let dropped = false;
  /** Идемпотентна и не бросает: сбой очистки не должен скрывать ошибку теста. */
  const drop = async (): Promise<void> => {
    if (dropped) return;
    dropped = true;
    try {
      await pool.end();
    } catch (error) {
      console.error(`Не удалось закрыть пул тестовой БД ${name}:`, error);
    }
    try {
      // pool.end() может завершиться до закрытия сокетов. FORCE в этот момент вызывает ошибку 57P01.
      await admin.query(`DROP DATABASE IF EXISTS ${quoteIdent(name)}`);
    } catch (error) {
      console.error(`Не удалось удалить тестовую БД ${name}:`, error);
    } finally {
      await admin.end().catch(() => undefined);
    }
  };

  try {
    await migrate(pool);
  } catch (error) {
    await drop();
    throw error;
  }

  const truncateAll = async (): Promise<void> => {
    const { rows } = await pool.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'migrations'",
    );
    if (rows.length === 0) return;
    const tables = rows.map((r) => quoteIdent(r.tablename)).join(", ");
    await pool.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
  };

  return { pool, name, truncateAll, drop };
}
