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
