/**
 * `npm run seed:demo` — демо-учётки и данные для демо-стенда (BE-07a, BE-07b). Только при DEMO_MODE=true.
 * Работает из собранного dist, в том числе внутри прод-контейнера:
 *   docker compose exec backend npm run seed:demo
 * Демо-учётки заведены раньше сидов и имеют другие id — взять их:
 *   npm run seed:demo -- --use-existing-accounts
 */
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(__dirname, "..", "..", ".env") });

import { closeDatabasePool, createDatabasePool } from "../infrastructure/config/database";
import { isDemoMode } from "../infrastructure/config/validateEnv";
import { DEMO_MODE_REQUIRED, seedDemo, USE_EXISTING_ACCOUNTS_FLAG } from "../infrastructure/database/demo/seedDemo";
import { describeError } from "../shared/describeError";

async function main(): Promise<void> {
  // Проверяем до подключения: без DEMO_MODE скрипт не трогает БД
  if (!isDemoMode()) {
    console.error(`✗ ${DEMO_MODE_REQUIRED}`);
    process.exitCode = 1;
    return;
  }

  const pool = await createDatabasePool();
  try {
    const summary = await seedDemo(pool, true, undefined, {
      useExistingAccounts: process.argv.includes(USE_EXISTING_ACCOUNTS_FLAG),
    });
    console.log(`✓ Демо-учёток: ${summary.accounts}, восстановлено после 033: ${summary.restored}`);
    console.log(`✓ Создано меню: ${summary.menus}, расписаний: ${summary.schedules}; сторис обновлено: ${summary.stories}; цитат добавлено: ${summary.quotes}`);
    console.log(`✓ Демо-планы этажей опубликованы, кабинетов: ${summary.indoorRooms}`);
  } catch (error) {
    console.error("✗ Демо-данные не созданы:", describeError(error));
    process.exitCode = 1;
  } finally {
    await closeDatabasePool();
  }
}

void main();
