/**
 * BE-46: схему БД задают только миграции. Параллельного init.sql нет, и compose
 * не выполняет SQL при создании тома Postgres.
 */
import fs from "fs";
import path from "path";

const backendDir = path.join(__dirname, "../..");
const composeFiles = fs.readdirSync(backendDir).filter((name) => /^docker-compose.*\.ya?ml$/.test(name));

/** Строки без комментариев: упоминание init.sql в пояснении не считается. */
function activeLines(file: string): string {
  return fs
    .readFileSync(path.join(backendDir, file), "utf-8")
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");
}

describe("Единственный источник схемы БД — миграции", () => {
  it("в backend/ нет init.sql", () => {
    expect(fs.existsSync(path.join(backendDir, "init.sql"))).toBe(false);
  });

  it("compose-файлы найдены", () => {
    expect(composeFiles).toContain("docker-compose.dev.yml");
  });

  it.each(composeFiles)("%s не монтирует SQL-скрипты инициализации", (file) => {
    expect(activeLines(file)).not.toMatch(/init\.sql|docker-entrypoint-initdb\.d/);
  });
});
