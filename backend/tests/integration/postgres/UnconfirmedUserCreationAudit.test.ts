/**
 * BE-243: клиент БД не дождался ответа на INSERT, а сервер его зафиксировал — id учётки есть в журнале.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import express from "express";
import { Pool } from "pg";
import request from "supertest";
import { MockRatingRepository } from "../../../src/infrastructure/database/memory/MockRatingRepository";
import { MockRequestRepository } from "../../../src/infrastructure/database/memory/MockRequestRepository";
import { PostgresAuditRepository } from "../../../src/infrastructure/database/postgres/PostgresAuditRepository";
import { PostgresUserRepository } from "../../../src/infrastructure/database/postgres/PostgresUserRepository";
import { waitForPendingAudits } from "../../../src/presentation/middleware/auditMiddleware";
import { errorHandlerMiddleware } from "../../../src/presentation/middleware/errorHandlerMiddleware";
import { adminRoutes } from "../../../src/presentation/routes/adminRoutes";
import { ROLE_PERMISSIONS } from "../../../src/shared/constants";
import { signToken } from "../../../src/shared/utils/jwt";
import { createTestDatabase, describeWithDb, pgTestUrl, PgTestDatabase } from "../helpers/pg";

const QUERY_TIMEOUT_MS = 1000;
const INSERT_DELAY_S = 2;
const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const EMAIL = "slow@primakov.school";
const ROW = { email: EMAIL, firstName: "Пётр", lastName: "Петров", role: "STUDENT" };

describeWithDb("Аудит учётки с неизвестным исходом INSERT (Postgres, BE-243)", () => {
  let db: PgTestDatabase;
  let impatientPool: Pool;

  beforeAll(async () => {
    db = await createTestDatabase("unconfirmed_user");
    await db.pool.query(`
      CREATE FUNCTION slow_insert() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN PERFORM pg_sleep(${INSERT_DELAY_S}); RETURN NEW; END $$`);
    await db.pool.query(`
      CREATE TRIGGER slow_insert BEFORE INSERT ON users FOR EACH ROW
      WHEN (NEW.email = '${EMAIL}') EXECUTE FUNCTION slow_insert()`);
    const url = new URL(pgTestUrl!);
    url.pathname = `/${db.name}`;
    impatientPool = new Pool({ connectionString: url.toString(), query_timeout: QUERY_TIMEOUT_MS });
    impatientPool.on("error", () => undefined);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    // Журнал ссылается на того, кто выполнил действие
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES ($1, 'admin@primakov.school', '', 'Анна', 'Иванова', 'ADMIN', NOW(), NOW())`,
      [ADMIN_ID]
    );
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await impatientPool?.end();
    await db?.drop();
  }, 180_000);

  function buildApp() {
    const app = express();
    app.use(express.json());
    app.use(
      "/api/admin",
      adminRoutes({
        userRepository: new PostgresUserRepository(impatientPool),
        requestRepository: new MockRequestRepository(),
        ratingRepository: new MockRatingRepository(),
        auditRepository: new PostgresAuditRepository(db.pool),
      })
    );
    app.use(errorHandlerMiddleware);
    return app;
  }

  async function waitForUserId(): Promise<string> {
    for (let attempt = 0; attempt < 100; attempt++) {
      const { rows } = await db.pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [EMAIL]);
      if (rows.length > 0) return rows[0].id;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("INSERT не зафиксирован");
  }

  it.each([
    ["одиночное создание", "/users", ROW, 500],
    ["импорт", "/users/import", { users: [ROW] }, 200],
  ])("%s: ответ — ошибка, учётка появилась, её id в журнале", async (_name, path, body, status) => {
    const token = signToken({
      userId: ADMIN_ID,
      email: "admin@primakov.school",
      role: "ADMIN",
      permissions: ROLE_PERMISSIONS.ADMIN || [],
    });

    const res = await request(buildApp()).post(`/api/admin${path}`).set("Authorization", `Bearer ${token}`).send(body);
    await waitForPendingAudits();

    expect(res.status).toBe(status);
    const userId = await waitForUserId();
    const { rows } = await db.pool.query("SELECT action FROM audit_logs WHERE entity_id = $1", [userId]);
    expect(rows).toEqual([{ action: "UNCONFIRMED_CREATE_USER" }]);
  }, 30_000);
});
