/**
 * Демо-скрипт (BE-07a) без БД: защита режимом DEMO_MODE и согласованность с миграциями.
 * Поведение на Postgres — tests/integration/SeedDemo.test.ts.
 */
import fs from "fs";
import path from "path";
import { Pool } from "pg";
import {
  DEMO_ACCOUNTS,
  DEMO_MODE_REQUIRED,
  DEMO_PASSWORD,
  DEMO_PASSWORD_HASH,
  DISABLED_DEMO_PASSWORD_HASH,
  seedDemo,
} from "../../src/infrastructure/database/demo/seedDemo";
import { Password } from "../../src/domain/value-objects/Password";

// миграции не нужны: проверяется только порядок запросов в транзакции
jest.mock("../../src/infrastructure/database/migrations/migrationRunner", () => ({
  runMigrations: jest.fn().mockResolvedValue(undefined),
}));

const migrationsDir = path.join(__dirname, "../../src/infrastructure/database/migrations");
const read = (name: string): string => fs.readFileSync(path.join(migrationsDir, name), "utf-8");

describe("seedDemo", () => {
  it("без DEMO_MODE падает и не обращается к БД", async () => {
    const query = jest.fn();
    const connect = jest.fn();
    const pool = { query, connect } as unknown as Pool;

    await expect(seedDemo(pool, false)).rejects.toThrow(DEMO_MODE_REQUIRED);
    expect(query).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });

  it("сразу после BEGIN берёт advisory lock: параллельные запуски не создают дублей", async () => {
    const queries: string[] = [];
    const client = {
      query: jest.fn(async (sql: string) => {
        queries.push(sql);
        if (queries.length === 3) throw new Error("stop after lock");
        return { rows: [], rowCount: 0 };
      }),
      release: jest.fn(),
    };
    const pool = { connect: jest.fn().mockResolvedValue(client) } as unknown as Pool;

    await expect(seedDemo(pool, true, "2031-03-03")).rejects.toThrow("stop after lock");

    expect(queries[0]).toBe("BEGIN");
    expect(queries[1]).toMatch(/pg_advisory_xact_lock/);
    expect(queries[queries.length - 1]).toBe("ROLLBACK");
    expect(client.release).toHaveBeenCalled();
  });

  it("демо-хеш принимает демо-пароль", async () => {
    await expect(Password.fromHash(DEMO_PASSWORD_HASH).compare(DEMO_PASSWORD)).resolves.toBe(true);
  });

  it("демо-хеш и маркер отключения совпадают с сидом 007 и миграцией 033", () => {
    const disable = read("033_DisableDemoPasswords.sql");

    expect(read("007_SeedUsers.sql")).toContain(DEMO_PASSWORD_HASH);
    expect(disable).toContain(`'${DISABLED_DEMO_PASSWORD_HASH}'`);
    expect(disable).toContain(DEMO_PASSWORD_HASH);
  });

  it("демо-учётки — те же, что в сиде 007, включая администратора", () => {
    const seed = read("007_SeedUsers.sql");

    for (const account of DEMO_ACCOUNTS) {
      expect(seed).toContain(`'${account.id}', '${account.email}'`);
    }
    expect(DEMO_ACCOUNTS.map((a) => a.role)).toEqual(expect.arrayContaining(["STUDENT", "TEACHER", "ADMIN"]));
  });
});
