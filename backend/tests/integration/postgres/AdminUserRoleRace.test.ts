/**
 * BE-180: гонка на настоящем Postgres. Транзакция повышения до ADMIN держит строку, use case уже прочитал
 * прежнюю роль и ждёт блокировку; после COMMIT решение принимается по новой роли, строка не меняется.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { AdminDeleteUserUseCase } from "../../../src/application/admin/AdminDeleteUserUseCase";
import { AdminResetPasswordUseCase } from "../../../src/application/admin/AdminResetPasswordUseCase";
import { AdminUpdateUserStatusUseCase } from "../../../src/application/admin/AdminUpdateUserStatusUseCase";
import { ACCOUNT_MANAGEMENT_FORBIDDEN, Actor } from "../../../src/application/admin/userManagementPolicy";
import { User } from "../../../src/domain/entities/User";
import { USER_ROLE_CHANGED } from "../../../src/domain/repositories/IUserRepository";
import { Email } from "../../../src/domain/value-objects/Email";
import { Password } from "../../../src/domain/value-objects/Password";
import { PostgresUserRepository } from "../../../src/infrastructure/database/postgres/PostgresUserRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const PASSWORD_HASH = "$2b$10$abcdefghijklmnopqrstuuJ3J0k4mY9k1oWvQ6c0b3Qv8bS4vY5Zq";
const actor: Actor = { userId: randomUUID(), role: "ADMIN" };

describeWithDb("BE-180: смена роли между чтением и записью (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresUserRepository;

  beforeAll(async () => {
    db = await createTestDatabase("user_role_race");
    repo = new PostgresUserRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
  });

  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  async function createStudent(): Promise<User> {
    const user = new User(
      randomUUID(), Email.create("race@primakov.school").value, Password.fromHash(PASSWORD_HASH),
      "Иван", "Петров", "STUDENT", new Date("2026-01-15T10:00:00.000Z")
    );
    expect((await repo.save(user)).isSuccess).toBe(true);
    return user;
  }

  const readRow = async (id: string): Promise<Record<string, unknown>> =>
    (await db.pool.query("SELECT * FROM users WHERE id = $1", [id])).rows[0];

  /** Ждёт, пока другая сессия этой БД не упрётся в блокировку строки. */
  async function waitForBlockedSession(): Promise<void> {
    for (let attempt = 0; attempt < 500; attempt++) {
      const { rows } = await db.pool.query(
        "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
      );
      if (rows.length > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error("No session is waiting for the row lock");
  }

  it.each([
    ["блокировка", (id: string) => new AdminUpdateUserStatusUseCase(repo).execute(id, false, actor)],
    ["удаление", (id: string) => new AdminDeleteUserUseCase(repo).execute(id, actor)],
    ["сброс пароля", (id: string) => new AdminResetPasswordUseCase(repo).execute(id, actor)],
  ])("%s: цель повышена до ADMIN — отказ политики, строка не меняется", async (_name, run) => {
    const user = await createStudent();
    const promotion = await db.pool.connect();
    try {
      await promotion.query("BEGIN");
      await promotion.query("UPDATE users SET role = 'ADMIN' WHERE id = $1", [user.id]);

      const pending = run(user.id);
      await waitForBlockedSession();
      await promotion.query("COMMIT");
      const promoted = await readRow(user.id);
      const result = await pending;

      expect(result.error).toBe(ACCOUNT_MANAGEMENT_FORBIDDEN);
      const row = await readRow(user.id);
      expect(row).toMatchObject({ role: "ADMIN", is_active: true, deleted_at: null, password_hash: PASSWORD_HASH });
      expect(row).toEqual(promoted);
    } finally {
      // После COMMIT это no-op; при падении снимает блокировку строки
      await promotion.query("ROLLBACK");
      promotion.release();
    }
  });

  it("setActive, delete и updatePassword: чужая ожидаемая роль — USER_ROLE_CHANGED, верная — запись", async () => {
    const user = await createStudent();
    const before = await readRow(user.id);
    user.password = Password.fromHash(PASSWORD_HASH.replace("abc", "xyz"));

    const refused = [
      await repo.setActive(user.id, false, "TEACHER"),
      await repo.delete(user.id, "TEACHER"),
      await repo.updatePassword(user, "TEACHER"),
    ];

    expect(refused.map((r) => r.error)).toEqual([USER_ROLE_CHANGED, USER_ROLE_CHANGED, USER_ROLE_CHANGED]);
    expect(await readRow(user.id)).toEqual(before);

    expect((await repo.updatePassword(user, "STUDENT")).isSuccess).toBe(true);
    expect((await repo.setActive(user.id, false, "STUDENT")).isSuccess).toBe(true);
    expect((await repo.delete(user.id, "STUDENT")).isSuccess).toBe(true);
    const after = await readRow(user.id);
    expect(after).toMatchObject({ is_active: false, password_hash: user.password.hash });
    expect(after.deleted_at).not.toBeNull();
  });
});
