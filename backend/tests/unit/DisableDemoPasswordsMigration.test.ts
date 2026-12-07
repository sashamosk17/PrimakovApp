/**
 * Статическая проверка миграции 033 без БД. Поведение на реальном Postgres —
 * tests/integration/MigrationsCleanDatabase.test.ts.
 */
import fs from "fs";
import path from "path";
import { Password } from "../../src/domain/value-objects/Password";

const migrationsDir = path.join(__dirname, "../../src/infrastructure/database/migrations");
const read = (name: string): string => fs.readFileSync(path.join(migrationsDir, name), "utf-8");
const hashesIn = (sql: string): string[] => [...new Set(sql.match(/\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/g) ?? [])];

describe("Миграция 033: отключение демо-паролей", () => {
  const seededHashes = hashesIn(read("007_SeedUsers.sql") + read("023_SeedLargeScaleUsersAndClasses.sql"));
  const migration = (): string => read("033_DisableDemoPasswords.sql");

  it("условие замены содержит все хеши из сидов 007 и 023", () => {
    expect(seededHashes.length).toBeGreaterThan(0);
    expect(hashesIn(migration())).toEqual(seededHashes);
  });

  it("новое значение password_hash не принимает ни один пароль", async () => {
    const replacement = /SET\s+password_hash\s*=\s*'([^']*)'/i.exec(migration())?.[1];

    expect(replacement).toBeDefined();
    await expect(Password.fromHash(replacement!).compare("password123")).resolves.toBe(false);
    await expect(Password.fromHash(replacement!).compare(replacement!)).resolves.toBe(false);
  });

  it("отзывает выданные токены и меняет только строки с демо-хешем", () => {
    expect(migration()).toMatch(/password_changed_at\s*=\s*NOW\(\)/i);
    expect(migration()).toMatch(/WHERE\s+password_hash\s*=\s*'\$2b\$10\$/i);
  });
});
