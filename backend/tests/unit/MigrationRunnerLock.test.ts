import fs from "fs";
import path from "path";
import { Pool } from "pg";
import type { MigrationLockOptions } from "../../src/infrastructure/database/migrations/migrationRunner";

const MIGRATIONS_DIR = path.resolve(__dirname, "../../src/infrastructure/database/migrations");

interface FakeOptions {
  /** How many attempts find the lock taken by another process. */
  busyAttempts?: number;
  failOn?: string;
}

function createFakePool({ busyAttempts = 0, failOn }: FakeOptions = {}) {
  // All migrations are reported as applied, so the runner only deals with the lock
  const applied = fs.readdirSync(MIGRATIONS_DIR).map((name) => ({ name }));
  const calls: string[] = [];
  let busy = busyAttempts;
  const query = jest.fn(async (sql: string, _params?: unknown[]) => {
    calls.push(sql);
    if (failOn && sql.includes(failOn)) {
      throw new Error(`failed: ${failOn}`);
    }
    if (sql.includes("pg_try_advisory_lock")) return { rows: [{ acquired: busy-- <= 0 }] };
    if (sql.includes("SELECT name FROM migrations")) return { rows: applied };
    return { rows: [] };
  });
  const release = jest.fn((_destroy?: boolean) => {
    calls.push("release");
  });
  const pool = { connect: jest.fn(async () => ({ query, release })) } as unknown as Pool;
  return { pool, query, release, calls };
}

// The runner keeps per-process state, so every test loads a fresh module
async function run(pool: Pool, lock?: MigrationLockOptions): Promise<void> {
  let pending: Promise<void> = Promise.resolve();
  jest.isolateModules(() => {
    const runner = jest.requireActual<typeof import("../../src/infrastructure/database/migrations/migrationRunner")>(
      "../../src/infrastructure/database/migrations/migrationRunner"
    );
    pending = runner.runMigrations(pool, lock);
  });
  await pending;
}

describe("runMigrations advisory lock", () => {
  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const unlockCalls = (query: jest.Mock) =>
    query.mock.calls.filter(([sql]) => String(sql).includes("pg_advisory_unlock"));

  it("unlocks before the connection goes back to the pool", async () => {
    const { pool, query, release, calls } = createFakePool();

    await run(pool);

    const lockParams = query.mock.calls.find(([sql]) => sql.includes("pg_try_advisory_lock"))?.[1];
    expect(unlockCalls(query)).toHaveLength(1);
    expect(unlockCalls(query)[0][1]).toEqual(lockParams);
    expect(calls.findIndex((c) => c.includes("pg_advisory_unlock"))).toBeLessThan(calls.indexOf("release"));
    expect(release).toHaveBeenCalledWith(false);
  });

  it("unlocks when the run fails", async () => {
    const { pool, query } = createFakePool({ failOn: "SELECT name FROM migrations" });

    await expect(run(pool)).rejects.toThrow("failed: SELECT name FROM migrations");

    expect(unlockCalls(query)).toHaveLength(1);
  });

  it("waits for another process and then checks which migrations are missing (BE-119)", async () => {
    const { pool, query, calls } = createFakePool({ busyAttempts: 2 });

    await run(pool, { timeoutMs: 5_000, retryMs: 1 });

    const attempts = calls.filter((c) => c.includes("pg_try_advisory_lock"));
    expect(attempts).toHaveLength(3);
    expect(calls.findIndex((c) => c.includes("SELECT name FROM migrations"))).toBeGreaterThan(
      calls.lastIndexOf(attempts[0])
    );
    expect(unlockCalls(query)).toHaveLength(1);
  });

  it("refuses to start when the lock is not released in time, without unlocking it (BE-119)", async () => {
    const { pool, query, release, calls } = createFakePool({ busyAttempts: Infinity });

    await expect(run(pool, { timeoutMs: 20, retryMs: 1 })).rejects.toThrow(/migration lock/i);

    expect(calls.some((c) => c.includes("SELECT name FROM migrations"))).toBe(false);
    expect(unlockCalls(query)).toHaveLength(0);
    expect(release).toHaveBeenCalledWith(false);
  });

  it("destroys the connection when unlocking fails", async () => {
    const { pool, release } = createFakePool({ failOn: "pg_advisory_unlock" });

    await run(pool);

    expect(release).toHaveBeenCalledWith(true);
  });
});
