import { EventEmitter } from "events";
import fs from "fs";
import path from "path";
import { Pool, QueryConfig } from "pg";
import type { MigrationLockOptions } from "../../src/infrastructure/database/migrations/migrationRunner";

const MIGRATIONS_DIR = path.resolve(__dirname, "../../src/infrastructure/database/migrations");

type FakeQuery = string | (QueryConfig & { query_timeout?: number });

const textOf = (request: FakeQuery): string => (typeof request === "string" ? request : request.text);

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
  const client = Object.assign(new EventEmitter(), { query, release });
  const pool = { connect: jest.fn(async () => client) } as unknown as Pool;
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

interface DropOptions {
  /** The lock connection breaks while the migration client runs a matching query. */
  dropOn?: string;
  /** The lock connection breaks while the runner waits for another process. */
  dropWhileWaiting?: boolean;
  /** The migration client fails on a matching query. */
  failOn?: string;
}

const DROP_MESSAGE = "Connection terminated unexpectedly";

// The lock and each migration get their own client; the last two migrations are pending
function createDroppingPool({ dropOn, dropWhileWaiting, failOn }: DropOptions = {}) {
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith(".sql")).sort();
  const applied = files.slice(0, -2).map((name) => ({ name }));
  const migrationCalls: string[] = [];
  let dropped = false;

  const drop = () => {
    if (dropped) return;
    dropped = true;
    // Node would kill the process here; the message must not look retryable to the runner
    if (lockClient.listenerCount("error") === 0) throw new Error("unhandled 'error' event");
    lockClient.emit("error", new Error(DROP_MESSAGE));
  };

  const lockQuery = jest.fn(async (sql: string) => {
    if (sql.includes("pg_try_advisory_lock")) {
      if (!dropWhileWaiting) return { rows: [{ acquired: true }] };
      drop();
      return { rows: [{ acquired: false }] };
    }
    if (sql.includes("SELECT name FROM migrations")) return { rows: applied };
    return { rows: [] };
  });
  const lockClient = Object.assign(new EventEmitter(), { query: lockQuery, release: jest.fn() });

  const migrationQuery = jest.fn(async (request: FakeQuery) => {
    const sql = textOf(request);
    migrationCalls.push(sql);
    if (dropOn && sql.startsWith(dropOn)) drop();
    if (failOn && sql.startsWith(failOn)) throw new Error(`failed: ${failOn}`);
    return { rows: [] };
  });
  const migrationClient = Object.assign(new EventEmitter(), { query: migrationQuery, release: jest.fn() });

  const connect = jest.fn().mockResolvedValueOnce(lockClient).mockResolvedValue(migrationClient);
  const pool = { connect } as unknown as Pool;
  return { pool, connect, lockClient, lockQuery, migrationCalls };
}

describe("runMigrations lock connection loss (BE-198)", () => {
  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const expectBrokenClientDiscarded = (fake: ReturnType<typeof createDroppingPool>) => {
    expect(fake.lockClient.release).toHaveBeenCalledWith(true);
    expect(fake.lockQuery.mock.calls.some(([sql]) => sql.includes("pg_advisory_unlock"))).toBe(false);
    expect(fake.lockClient.listenerCount("error")).toBe(0);
  };

  it("does not commit the current migration or start the next one", async () => {
    const fake = createDroppingPool({ dropOn: "BEGIN" });

    await expect(run(fake.pool)).rejects.toThrow(`Migration lock connection lost: ${DROP_MESSAGE}`);

    expect(fake.migrationCalls).not.toContain("COMMIT");
    expect(fake.migrationCalls).toContain("ROLLBACK");
    expect(fake.connect).toHaveBeenCalledTimes(2);
    expectBrokenClientDiscarded(fake);
  });

  it("stops between migrations", async () => {
    const fake = createDroppingPool({ dropOn: "COMMIT" });

    await expect(run(fake.pool)).rejects.toThrow("Migration lock connection lost");

    expect(fake.migrationCalls.filter((sql) => sql === "BEGIN")).toHaveLength(1);
    expectBrokenClientDiscarded(fake);
  });

  it("reports a drop that happens while waiting for another process", async () => {
    const fake = createDroppingPool({ dropWhileWaiting: true });

    await expect(run(fake.pool, { timeoutMs: 5_000, retryMs: 1 })).rejects.toThrow("Migration lock connection lost");

    expect(fake.lockQuery).toHaveBeenCalledTimes(1);
    expectBrokenClientDiscarded(fake);
  });

  it("keeps the migration error when the lock connection is lost too", async () => {
    const fake = createDroppingPool({ dropOn: "INSERT INTO migrations", failOn: "INSERT INTO migrations" });

    await expect(run(fake.pool)).rejects.toThrow("failed: INSERT INTO migrations");

    expectBrokenClientDiscarded(fake);
  });

  it("removes its error listener after a successful run", async () => {
    const fake = createDroppingPool();

    await run(fake.pool);

    expect(fake.lockClient.listenerCount("error")).toBe(0);
    expect(fake.lockClient.release).toHaveBeenCalledWith(false);
  });
});

interface MigrationClientOptions {
  /** The migration connection breaks on the first matching query. */
  dropOn?: string;
  /** The server has executed the query that broke the connection. */
  appliedBeforeDrop?: boolean;
  /** Matching queries fail, the connection itself stays alive. */
  failOn?: string[];
}

// Every connect() after the lock returns a new client; only the last migration is pending
function createMigrationPool({ dropOn, appliedBeforeDrop = false, failOn = [] }: MigrationClientOptions = {}) {
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith(".sql")).sort();
  const applied = files.slice(0, -1).map((name) => ({ name }));
  const lockClient = Object.assign(new EventEmitter(), {
    query: jest.fn(async (sql: string) => {
      if (sql.includes("pg_try_advisory_lock")) return { rows: [{ acquired: true }] };
      if (sql.includes("SELECT name FROM migrations")) return { rows: applied };
      return { rows: [] };
    }),
    release: jest.fn(),
  });

  let recorded = false;
  let dropped = false;
  const createClient = () => {
    const calls: string[] = [];
    const query = jest.fn(async (request: FakeQuery) => {
      const sql = textOf(request);
      calls.push(sql);
      if (dropOn && !dropped && sql.startsWith(dropOn)) {
        dropped = true;
        recorded = appliedBeforeDrop;
        const error = new Error(DROP_MESSAGE);
        if (client.listenerCount("error") === 0) throw new Error("unhandled 'error' event");
        client.emit("error", error);
        throw error;
      }
      if (failOn.some((prefix) => sql.startsWith(prefix))) throw new Error(`failed: ${sql}`);
      if (sql.startsWith("SELECT 1 FROM migrations")) return { rows: recorded ? [{}] : [] };
      return { rows: [] };
    });
    const client = Object.assign(new EventEmitter(), { query, release: jest.fn(), calls });
    return client;
  };
  const clients: ReturnType<typeof createClient>[] = [];
  const connect = jest.fn(async () => {
    if (connect.mock.calls.length === 1) return lockClient;
    const client = createClient();
    clients.push(client);
    return client;
  });
  return { pool: { connect } as unknown as Pool, clients };
}

describe("runMigrations migration connection (BE-225)", () => {
  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    // The pause before a retry is 3 s
    jest.spyOn(global, "setTimeout").mockImplementation((callback) => {
      setImmediate(callback);
      return 0 as unknown as NodeJS.Timeout;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const count = (calls: string[], sql: string) => calls.filter((call) => call === sql).length;

  it("survives a dropped connection, destroys it and retries on a new one", async () => {
    const { pool, clients } = createMigrationPool({ dropOn: "INSERT INTO migrations" });

    await run(pool);

    expect(clients).toHaveLength(2);
    expect(clients[0].release).toHaveBeenCalledWith(true);
    expect(clients[0].calls).not.toContain("ROLLBACK");
    expect(clients[1].release).toHaveBeenCalledWith(false);
    expect(count(clients[1].calls, "COMMIT")).toBe(1);
    expect(clients.map((client) => client.listenerCount("error"))).toEqual([0, 0]);
  });

  it("does not run a migration again when the connection dropped after the commit", async () => {
    const { pool, clients } = createMigrationPool({ dropOn: "COMMIT", appliedBeforeDrop: true });

    await run(pool);

    expect(clients).toHaveLength(2);
    expect(clients[1].calls.some((sql) => sql.startsWith("INSERT INTO migrations"))).toBe(false);
    expect(clients[1].calls.some((sql) => sql.includes("ALTER TABLE"))).toBe(false);
    expect(clients[1].release).toHaveBeenCalledWith(false);
  });

  it("returns the connection to the pool when the failed migration was rolled back", async () => {
    const { pool, clients } = createMigrationPool({ failOn: ["INSERT INTO migrations"] });

    await expect(run(pool)).rejects.toThrow("failed: INSERT INTO migrations");

    expect(clients).toHaveLength(1);
    expect(clients[0].calls).toContain("ROLLBACK");
    expect(clients[0].release).toHaveBeenCalledWith(false);
  });

  it("destroys the connection when the rollback fails", async () => {
    const { pool, clients } = createMigrationPool({ failOn: ["INSERT INTO migrations", "ROLLBACK"] });

    await expect(run(pool)).rejects.toThrow("failed: INSERT INTO migrations");

    expect(clients[0].release).toHaveBeenCalledWith(true);
  });

  it("does not log a row value quoted in the error of a failed statement (BE-239)", async () => {
    const { pool, clients } = createMigrationPool();
    const connect = pool.connect as unknown as jest.Mock;
    const originalConnect = connect.getMockImplementation() as () => Promise<unknown>;
    connect.mockImplementation(async () => {
      const client = await originalConnect();
      // The lock is taken first, so clients[0] is the migration connection
      if (client === clients[0]) {
        const query = clients[0].query.getMockImplementation() as (request: FakeQuery) => Promise<{ rows: object[] }>;
        clients[0].query.mockImplementation(async (request) => {
          const isStatement = typeof request !== "string" && !/^(LOCK TABLE|COMMIT)/.test(request.text);
          if (!isStatement) return query(request);
          throw Object.assign(new Error('invalid input syntax for type uuid: "a.orlov@primakov.school"'), {
            code: "22P02",
          });
        });
      }
      return client;
    });

    await expect(run(pool)).rejects.toThrow("invalid input syntax");

    const logged = (console.error as jest.Mock).mock.calls.flat().join("\n");
    expect(logged).toContain('Error: invalid input syntax for type uuid: "…"');
    expect(logged).toContain("Failed on statement");
    expect(logged).not.toContain("a.orlov");
  });

  it("sets the statement timeout for the transaction only", async () => {
    const { pool, clients } = createMigrationPool();

    await run(pool);

    const timeouts = clients[0].calls.filter((sql) => sql.includes("statement_timeout"));
    expect(timeouts).toEqual([expect.stringMatching(/^SET LOCAL statement_timeout/)]);
    expect(clients[0].calls.indexOf(timeouts[0])).toBeGreaterThan(clients[0].calls.indexOf("BEGIN"));
  });

  it("lets the server cancel a slow query before the client gives up on it (BE-236)", async () => {
    const { pool, clients } = createMigrationPool();

    await run(pool);

    const { calls, query } = clients[0];
    const serverTimeout = Number(calls.find((sql) => sql.includes("statement_timeout"))?.match(/\d+/)?.[0]);
    // The lock, the statements of the file and the commit
    const slow = query.mock.calls
      .map(([request]) => request)
      .filter((request) => !/^(BEGIN|SET LOCAL|SELECT 1 FROM migrations|INSERT INTO migrations)/.test(textOf(request)));
    expect(serverTimeout).toBe(300_000);
    expect(slow.length).toBeGreaterThanOrEqual(3);
    for (const request of slow) {
      expect(typeof request === "string" ? 0 : request.query_timeout).toBeGreaterThan(serverTimeout);
    }
  });
});
