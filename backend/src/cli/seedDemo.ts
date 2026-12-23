/**
 * `npm run seed:demo` — демо-учётки и данные для демо-стенда (BE-07a, BE-07b). Только при DEMO_MODE=true.
 * Работает из собранного dist, в том числе внутри прод-контейнера:
 *   docker compose exec backend npm run seed:demo
 */
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(__dirname, "..", "..", ".env") });

import { closeDatabasePool, createDatabasePool } from "../infrastructure/config/database";
import { isDemoMode } from "../infrastructure/config/validateEnv";
import { DEMO_MODE_REQUIRED, seedDemo } from "../infrastructure/database/demo/seedDemo";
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
    const summary = await seedDemo(pool, true);
    console.log(`✓ Демо-учёток: ${summary.accounts}, восстановлено после 033: ${summary.restored}`);
    console.log(`✓ Создано меню: ${summary.menus}, расписаний: ${summary.schedules}; сторис обновлено: ${summary.stories}`);
  } catch (error) {
    console.error("✗ Демо-данные не созданы:", describeError(error));
    process.exitCode = 1;
  } finally {
    await closeDatabasePool();
  }
}

void main();
