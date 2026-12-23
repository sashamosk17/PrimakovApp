import { Pool, PoolClient, QueryConfig } from "pg";
import fs from "fs";
import path from "path";
import { errorMessage } from "../../../shared/errorMessage";
import { describeError, describeMessage } from "../../../shared/describeError";

class MigrationLockLostError extends Error {
  constructor(reason: Error) {
    super(`Migration lock connection lost: ${reason.message}`);
    this.name = "MigrationLockLostError";
  }
}

async function executeWithRetry<T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  baseDelay: number = 2000
): Promise<T> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const isConnectionError =
        errorMessage(error)?.includes('Connection terminated') ||
        errorMessage(error)?.includes('terminating connection') ||
        errorMessage(error)?.includes('ECONNRESET') ||
        errorMessage(error)?.includes('ETIMEDOUT');

      // A lost lock cannot be retried, although its message quotes the connection error
      if (error instanceof MigrationLockLostError || !isConnectionError || attempt === maxRetries) {
        throw error;
      }

      const delay = baseDelay * Math.pow(2, attempt - 1);
      console.log(`  ⚠ Connection error, retrying in ${delay}ms (attempt ${attempt}/${maxRetries})...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw new Error('Max retries exceeded');
}

export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inString = false;
  let inDollarQuote = false;
  let dollarTag = "";

  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];
    const nextChar = sql[i + 1] || "";

    // Handle single-line comment (-- comment\n)
    if (!inString && !inDollarQuote && char === "-" && nextChar === "-") {
      while (i < sql.length && sql[i] !== "\n") {
        current += sql[i];
        i++;
      }
      if (i < sql.length) current += sql[i];
      continue;
    }

    // Handle dollar quoting ($$...$$ or $tag$...$tag$)
    if (!inString && char === "$") {
      const remaining = sql.slice(i);
      const match = remaining.match(/^(\$[a-zA-Z0-9_]*\$)/);
      if (match) {
        const tag = match[1];
        if (!inDollarQuote) {
          inDollarQuote = true;
          dollarTag = tag;
        } else if (dollarTag === tag) {
          inDollarQuote = false;
          dollarTag = "";
        }
        current += tag;
        i += tag.length - 1;
        continue;
      }
    }

    // Handle standard single quotes ('...')
    if (!inDollarQuote && char === "'") {
      if (inString && nextChar === "'") {
        current += "''";
        i++;
        continue;
      }
      inString = !inString;
      current += char;
      continue;
    }

    // Handle semicolon delimiter outside quotes
    if (!inString && !inDollarQuote && char === ";") {
      const trimmed = current.trim();
      if (trimmed.length > 0) {
        statements.push(trimmed);
      }
      current = "";
      continue;
    }

    current += char;
  }

  const trimmed = current.trim();
  if (trimmed.length > 0) {
    statements.push(trimmed);
  }

  return statements;
}

export const MIGRATION_LOCK_ID = 123456789;

export interface MigrationLockOptions {
  /** How long to wait for another process to finish its migrations. */
  timeoutMs?: number;
  /** Pause between attempts to take the lock. */
  retryMs?: number;
}

const DEFAULT_LOCK_TIMEOUT_MS = 120_000;
const DEFAULT_LOCK_RETRY_MS = 1_000;

/**
 * A checked out client has no `error` listener, so a dropped connection would
 * otherwise kill the process.
 */
function watchConnection(client: PoolClient, label: string) {
  let failure: Error | null = null;
  const onError = (error: Error) => {
    failure ??= error;
    console.error(`  ⚠ ${label} connection failed:`, describeError(error));
  };
  client.on("error", onError);

  return {
    failure: (): Error | null => failure,
    /** Returns the client to the pool; a broken connection is destroyed instead. */
    release(destroy: boolean): void {
      try {
        client.release(destroy || failure !== null);
      } catch (releaseError) {
        console.error(`  ⚠ ${label} client release failed:`, describeError(releaseError));
      }
      // Detached after release(), when the pool is listening again
      client.removeListener("error", onError);
    },
  };
}

type WatchedConnection = ReturnType<typeof watchConnection>;

/** The advisory lock lives as long as its connection. */
function assertLockHeld(lockConnection: WatchedConnection): void {
  const failure = lockConnection.failure();
  if (failure) throw new MigrationLockLostError(failure);
}

/**
 * Waits until no other process is running migrations. Starting without the lock
 * would mean serving requests on a schema that may not be migrated yet, so a
 * timeout is an error. The clock is monotonic: system time changes do not matter.
 */
async function acquireMigrationLock(
  client: PoolClient,
  connection: WatchedConnection,
  options: MigrationLockOptions
): Promise<void> {
  const { timeoutMs = DEFAULT_LOCK_TIMEOUT_MS, retryMs = DEFAULT_LOCK_RETRY_MS } = options;
  const deadline = performance.now() + timeoutMs;

  for (let attempt = 1; ; attempt++) {
    assertLockHeld(connection);
    const { rows } = await client.query("SELECT pg_try_advisory_lock($1) as acquired", [MIGRATION_LOCK_ID]);
    if (rows[0].acquired) return;

    if (performance.now() >= deadline) {
      throw new Error(`Migration lock is still held by another process after ${timeoutMs} ms`);
    }
    if (attempt === 1) {
      console.log(`  → Another migration process is running, waiting up to ${timeoutMs} ms...`);
    }
    await new Promise((resolve) => setTimeout(resolve, retryMs));
  }
}

/**
 * A session-level advisory lock survives release() because the connection stays
 * in the pool, so it has to be unlocked explicitly. If that fails, the
 * connection is destroyed, which drops the lock on the server. A connection that
 * has already failed is destroyed without trying to unlock.
 */
async function releaseMigrationLock(
  client: PoolClient,
  connection: WatchedConnection,
  lockAcquired: boolean
): Promise<void> {
  let destroy = false;
  if (lockAcquired && !connection.failure()) {
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]);
      console.log("  → Migration lock released");
    } catch (unlockError) {
      destroy = true;
      console.error("  ⚠ Migration unlock failed, closing the connection:", describeError(unlockError));
    }
  }

  connection.release(destroy);
}

const MIGRATION_STATEMENT_TIMEOUT_MS = 300_000;
/** Longer than the server limit, so that the server cancels the query before the client stops waiting. */
const MIGRATION_QUERY_TIMEOUT_MS = MIGRATION_STATEMENT_TIMEOUT_MS + 10_000;

/** The pool's own `query_timeout` is meant for requests and is shorter than a migration may take. */
async function runSlowQuery(client: PoolClient, text: string): Promise<void> {
  const query: QueryConfig & { query_timeout: number } = { text, query_timeout: MIGRATION_QUERY_TIMEOUT_MS };
  await client.query(query);
}

async function executeStatements(client: PoolClient, sql: string): Promise<void> {
  const statements = splitSqlStatements(sql);
  console.log(`  → Executing ${statements.length} statement(s)...`);

  for (let i = 0; i < statements.length; i++) {
    console.log(`    → Statement ${i + 1}/${statements.length}...`);
    try {
      await runSlowQuery(client, statements[i]);
    } catch (stmtError) {
      console.error(`    ❌ Failed on statement ${i + 1}/${statements.length}:`);
      console.error(`       Error: ${describeMessage(stmtError)}`);
      console.error(`       Snippet: ${statements[i].slice(0, 200).replace(/\s+/g, " ")}...`);
      throw stmtError;
    }
  }
}

/**
 * Runs one migration file in its own transaction. Returns false when the file is
 * already recorded: the lock connection can break while another process is
 * committing, and a commit can succeed although its connection breaks. The table
 * lock waits for a transaction that has already recorded its file, so the check
 * after it sees the result.
 */
async function applyMigration(
  pool: Pool,
  lockConnection: WatchedConnection,
  file: string,
  sql: string
): Promise<boolean> {
  assertLockHeld(lockConnection);
  const client = await pool.connect();
  const connection = watchConnection(client, "Migration");
  let destroy = false;

  try {
    await client.query("BEGIN");
    await client.query(`SET LOCAL statement_timeout = ${MIGRATION_STATEMENT_TIMEOUT_MS}`);
    await runSlowQuery(client, "LOCK TABLE migrations IN SHARE ROW EXCLUSIVE MODE");
    const { rows } = await client.query("SELECT 1 FROM migrations WHERE name = $1", [file]);
    const pending = rows.length === 0;

    if (pending) {
      await executeStatements(client, sql);
      await client.query("INSERT INTO migrations (name) VALUES ($1)", [file]);
      assertLockHeld(lockConnection);
    }
    await runSlowQuery(client, "COMMIT");
    return pending;
  } catch (error) {
    // Queries on a broken connection fail with a generic error, the drop is the cause
    const failure = connection.failure();
    if (failure) throw failure;
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      destroy = true;
      console.error("  ⚠ Rollback failed, closing the connection:", describeError(rollbackError));
    }
    throw error;
  } finally {
    connection.release(destroy);
  }
}

let migrationRunning = false;
let lastMigrationAttempt = 0;

export async function runMigrations(pool: Pool, lock: MigrationLockOptions = {}): Promise<void> {
  // Prevent multiple migrations in the same process
  if (migrationRunning) {
    console.log("  ⊘ Migration already running in this process. Skipping...");
    return;
  }

  // Prevent rapid successive attempts (from hot reload)
  const now = Date.now();
  if (now - lastMigrationAttempt < 5000) {
    console.log("  ⊘ Migration attempted recently. Skipping...");
    return;
  }
  lastMigrationAttempt = now;

  migrationRunning = true;
  let lockClient: PoolClient | null = null;
  let lockConnection: WatchedConnection | null = null;
  let lockAcquired = false;

  try {
    console.log("Running database migrations...");

    // The advisory lock belongs to this connection's session
    lockClient = await pool.connect();
    const connection = watchConnection(lockClient, "Migration lock");
    lockConnection = connection;

    console.log("  → Acquiring migration lock...");
    await acquireMigrationLock(lockClient, connection, lock);
    lockAcquired = true;

    // Create migrations tracking table
    await lockClient.query(`
      CREATE TABLE IF NOT EXISTS migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) UNIQUE NOT NULL,
        executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Get list of executed migrations
    const executedResult = await lockClient.query(
      "SELECT name FROM migrations ORDER BY name"
    );
    const executedMigrations = new Set(
      executedResult.rows.map((row) => row.name)
    );

    // Read migration files from candidates
    const candidateDirs = [
      path.join(__dirname),
      path.resolve(__dirname, "../../../../src/infrastructure/database/migrations"),
      path.resolve(process.cwd(), "src/infrastructure/database/migrations"),
      path.resolve(process.cwd(), "dist/infrastructure/database/migrations"),
    ];

    let migrationsDir = path.join(__dirname);
    let files: string[] = [];
    for (const dir of candidateDirs) {
      if (fs.existsSync(dir)) {
        const found = fs.readdirSync(dir).filter((file) => file.endsWith(".sql")).sort();
        if (found.length > 0) {
          migrationsDir = dir;
          files = found;
          break;
        }
      }
    }

    if (files.length === 0) {
      console.log("No migration files found in candidates:", candidateDirs);
      return;
    }

    // Execute new migrations
    let executedCount = 0;
    for (const file of files) {
      if (executedMigrations.has(file)) {
        console.log(`  ⊘ ${file} (already executed)`);
        continue;
      }

      console.log(`  → Running ${file}...`);

      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf-8").replace(/^\uFEFF/, "");
      const executed = await executeWithRetry(() => applyMigration(pool, connection, file, sql), 5, 3000);

      if (executed) {
        console.log(`  ✓ ${file} completed`);
        executedCount++;
      } else {
        console.log(`  ⊘ ${file} (already executed)`);
      }
    }

    if (executedCount === 0) {
      console.log("✓ All migrations up to date");
    } else {
      console.log(`✓ Successfully executed ${executedCount} migration(s)`);
    }
  } catch (error) {
    console.error("Migration error:", describeError(error));
    throw error;
  } finally {
    if (lockClient && lockConnection) {
      await releaseMigrationLock(lockClient, lockConnection, lockAcquired);
    }
    migrationRunning = false;
  }
}

export async function resetDatabase(pool: Pool): Promise<void> {
  console.log("⚠ Resetting database...");

  await pool.query(`
    DROP SCHEMA public CASCADE;
    CREATE SCHEMA public;
    GRANT ALL ON SCHEMA public TO primakov;
    GRANT ALL ON SCHEMA public TO public;
  `);

  console.log("✓ Database reset complete");
}
