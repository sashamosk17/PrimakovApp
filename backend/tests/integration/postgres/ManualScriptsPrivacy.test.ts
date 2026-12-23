/**
 * BE-244: ручные скрипты не печатают ПДн — ни в обычном выводе, ни в тексте ошибки pg.
 */
import { spawnSync } from "child_process";
import path from "path";
import { createTestDatabase, describeWithDb, PgTestDatabase, pgTestUrl } from "../helpers/pg";

const BACKEND_DIR = path.resolve(__dirname, "../../..");
const EMAIL = "ivan.petrov@primakov.school";
const HASH = "$2b$10$abcdefghijklmnopqrstuuJ9J0Q1Zc6v7Yw8XxT5sR4qP3oN2mL1k";
const DETAIL = "Failing row contains (a.orlov@primakov.school)";

/** Все DB_* заданы явно: иначе dotenv в скрипте взял бы БД из backend/.env. */
function runScript(script: string, database: string) {
  const url = new URL(pgTestUrl as string);
  const result = spawnSync(process.execPath, ["-r", "ts-node/register/transpile-only", `scripts/${script}`], {
    cwd: BACKEND_DIR,
    encoding: "utf8",
    timeout: 60_000,
    env: {
      ...process.env,
      DB_HOST: url.hostname,
      DB_PORT: url.port || "5432",
      DB_NAME: database,
      DB_USER: decodeURIComponent(url.username),
      DB_PASSWORD: decodeURIComponent(url.password),
    },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

describeWithDb("ручные скрипты БД (BE-244)", () => {
  let db: PgTestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase("manual_scripts");
    await db.truncateAll();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, $2, 'Иван', 'Петров', 'STUDENT', NOW(), NOW())`,
      [EMAIL, HASH],
    );
  }, 180_000);
  afterAll(() => db?.drop(), 180_000);

  it.each(["check-db.ts", "check-db.js"])("%s показывает число учёток по ролям без email и хеша", (script) => {
    const { status, output } = runScript(script, db.name);

    expect(output).toContain("Database check complete");
    expect(output).toContain("STUDENT: 1");
    expect(output).not.toContain("@");
    expect(output).not.toContain("$2b$");
    expect(status).toBe(0);
  }, 90_000);

  describe("при ошибке Postgres", () => {
    beforeAll(async () => {
      // Чтение журнала миграций падает с ПДн в detail, как нарушение ограничения таблицы
      await db.pool.query("ALTER TABLE migrations RENAME TO migrations_backup");
      await db.pool.query(`
        CREATE FUNCTION fail_with_detail() RETURNS SETOF migrations_backup LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'check failed' USING ERRCODE = '23514', DETAIL = '${DETAIL}';
        END $$`);
      await db.pool.query("CREATE VIEW migrations AS SELECT * FROM fail_with_detail()");
    });

    it.each(["check-db.ts", "check-db.js", "force-migrate.ts", "force-migrate.js"])(
      "%s печатает код без detail и завершается с ошибкой",
      (script) => {
        const { status, output } = runScript(script, db.name);

        expect(output).toContain("23514");
        expect(output).not.toContain("Failing row");
        expect(output).not.toContain("@primakov.school");
        expect(status).toBe(1);
      },
      90_000,
    );
  });
});

describeWithDb("ручные скрипты БД: ошибка DDL (BE-247)", () => {
  let db: PgTestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase("manual_scripts_ddl");
    // Любой DDL падает с ПДн в detail; триггер событий живёт только в этой временной БД
    await db.pool.query(`
      CREATE FUNCTION fail_ddl() RETURNS event_trigger LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION 'ddl failed' USING ERRCODE = '23514', DETAIL = '${DETAIL}';
      END $$`);
    await db.pool.query("CREATE EVENT TRIGGER fail_ddl_trigger ON ddl_command_start EXECUTE FUNCTION fail_ddl()");
  }, 180_000);
  afterAll(() => db?.drop(), 180_000);

  // test-connection.ts сам ждёт 30 секунд перед DDL
  it.each(["run-single-migration.ts", "test-connection.ts"])(
    "%s печатает код без detail и завершается с ошибкой",
    (script) => {
      const { status, output } = runScript(script, db.name);

      expect(output).toContain("23514");
      expect(output).not.toContain("Failing row");
      expect(output).not.toContain("@primakov.school");
      expect(status).toBe(1);
    },
    90_000,
  );
});
