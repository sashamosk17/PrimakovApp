import dotenv from "dotenv";
import path from "path";
import { createDatabasePool, closeDatabasePool } from "../src/infrastructure/config/database";
import { runMigrations } from "../src/infrastructure/database/migrations/migrationRunner";
import { describeError } from "../src/shared/describeError";

// Load environment variables
dotenv.config({ path: path.join(__dirname, "..", ".env") });

async function migrate() {
  console.log("Running migrations manually...\n");

  const pool = await createDatabasePool();

  try {
    await runMigrations(pool);
    console.log("\n✓ Migration process completed");
  } catch (error) {
    console.error("\n✗ Migration failed:", describeError(error));
    process.exit(1);
  } finally {
    await closeDatabasePool();
  }
}

migrate().catch((error: unknown) => {
  console.error("✗ Migration failed:", describeError(error));
  process.exitCode = 1;
});
