import { Pool } from "pg";
import dotenv from "dotenv";
import path from "path";
import { runMigrations } from "../src/infrastructure/database/migrations/migrationRunner";
import { describeError } from "../src/shared/describeError";

dotenv.config({ path: path.join(__dirname, "..", ".env") });

async function forceMigrate() {
  const pool = new Pool({
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT || "5432"),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  });
  pool.on("error", (error) => {
    console.error("Database connection error:", describeError(error));
    process.exitCode = 1;
  });

  try {
    console.log("Force running migrations...");

    // First, release ALL advisory locks
    console.log("Releasing all advisory locks...");
    await pool.query("SELECT pg_advisory_unlock_all()");

    // Wait a moment
    await new Promise(resolve => setTimeout(resolve, 500));

    // Now run migrations
    await runMigrations(pool);

    console.log("\n✓ Migration complete!");
  } finally {
    await pool.end();
  }
}

forceMigrate().catch((error: unknown) => {
  console.error("Migration failed:", describeError(error));
  process.exitCode = 1;
});
