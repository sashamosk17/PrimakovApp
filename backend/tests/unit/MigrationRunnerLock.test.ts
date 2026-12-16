import fs from "fs";
import path from "path";
import { Pool } from "pg";

const MIGRATIONS_DIR = path.resolve(__dirname, "../../src/infrastructure/database/migrations");

interface FakeOptions {
  acquired?: boolean;
  failOn?: string;
}

function createFakePool({ acquired = true, failOn }: FakeOptions = {}) {
  // All migrations are reported as applied, so the runner only deals with the lock
  const applied = fs.readdirSync(MIGRATIONS_DIR).map((name) => ({ name }));
  const calls: string[] = [];
  const query = jest.fn(async (sql: string, _params?: unknown[]) => {
    calls.push(sql);
    if (failOn && sql.includes(failOn)) {
      throw new Error(`failed: ${failOn}`);
    }
    if (sql.includes("pg_try_advisory_lock")) return { rows: [{ acquired }] };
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
async function run(pool: Pool): Promise<void> {
  let pending: Promise<void> = Promise.resolve();
  jest.isolateModules(() => {
    const runner = jest.requireActual<typeof import("../../src/infrastructure/database/migrations/migrationRunner")>(
      "../../src/infrastructure/database/migrations/migrationRunner"
    );
    pending = runner.runMigrations(pool);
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

  it("does not unlock a lock held by another process", async () => {
    const { pool, query, release } = createFakePool({ acquired: false });

    await run(pool);

    expect(unlockCalls(query)).toHaveLength(0);
    expect(release).toHaveBeenCalledWith(false);
  });

  it("destroys the connection when unlocking fails", async () => {
    const { pool, release } = createFakePool({ failOn: "pg_advisory_unlock" });

    await run(pool);

    expect(release).toHaveBeenCalledWith(true);
  });
});
