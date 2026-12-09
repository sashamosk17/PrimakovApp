/**
 * SQL PostgresUserRepository на настоящем Postgres (BE-19 — пример для харнесса helpers/pg.ts).
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { PostgresUserRepository } from "../../src/infrastructure/database/postgres/PostgresUserRepository";
import { User } from "../../src/domain/entities/User";
import { Email } from "../../src/domain/value-objects/Email";
import { Password } from "../../src/domain/value-objects/Password";
import { Role } from "../../src/shared/types";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "./helpers/pg";

/** Готовый bcrypt-хеш: хешировать в каждом тесте незачем. */
const PASSWORD_HASH = "$2b$10$abcdefghijklmnopqrstuuJ3J0k4mY9k1oWvQ6c0b3Qv8bS4vY5Zq";
const CREATED_AT = new Date("2026-01-15T10:00:00.000Z");

function makeUser(email: string, role: Role = "STUDENT"): User {
  return new User(
    randomUUID(),
    Email.create(email).value!,
    Password.fromHash(PASSWORD_HASH),
    "Иван",
    "Петров",
    role,
    CREATED_AT,
  );
}

describeWithDb("PostgresUserRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresUserRepository;

  beforeAll(async () => {
    db = await createTestDatabase("users_repo");
    repo = new PostgresUserRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
  });

  afterAll(async () => {
    await db?.drop();
  });

  it("truncateAll очищает сиды миграций, но сохраняет журнал миграций", async () => {
    const users = await db.pool.query("SELECT count(*)::int AS n FROM users");
    const migrations = await db.pool.query("SELECT count(*)::int AS n FROM migrations");

    expect(users.rows[0].n).toBe(0);
    expect(migrations.rows[0].n).toBeGreaterThan(0);
  });

  it("save создаёт пользователя, findById и findByEmail читают те же поля", async () => {
    const user = makeUser("ivan.petrov@primakov.school", "TEACHER");

    const saved = await repo.save(user);
    const byId = await repo.findById(user.id);
    const byEmail = await repo.findByEmail("ivan.petrov@primakov.school");

    expect(saved.isSuccess).toBe(true);
    expect(byId.value?.email.value).toBe("ivan.petrov@primakov.school");
    expect(byId.value?.role).toBe("TEACHER");
    expect(byId.value?.password.hash).toBe(PASSWORD_HASH);
    expect(byId.value?.createdAt.toISOString()).toBe(CREATED_AT.toISOString());
    expect(byEmail.value?.id).toBe(user.id);
  });

  it("save существующего пользователя обновляет профиль, но не пароль", async () => {
    const user = makeUser("old@primakov.school");
    await repo.save(user);
    user.firstName = "Пётр";
    user.password = Password.fromHash("$2b$10$zzzzzzzzzzzzzzzzzzzzzuJ3J0k4mY9k1oWvQ6c0b3Qv8bS4vY5Zq");

    await repo.save(user);
    const found = await repo.findById(user.id);

    expect(found.value?.firstName).toBe("Пётр");
    expect(found.value?.password.hash).toBe(PASSWORD_HASH);
  });

  it("delete — мягкое удаление: проставляет deleted_at и блокирует учётку", async () => {
    const user = makeUser("gone@primakov.school");
    await repo.save(user);

    await repo.delete(user.id);
    const { rows } = await db.pool.query("SELECT deleted_at, is_active FROM users WHERE id = $1", [user.id]);

    expect(rows).toHaveLength(1);
    expect(rows[0].deleted_at).not.toBeNull();
    expect(rows[0].is_active).toBe(false);
  });

  it("truncateAll стирает созданные тестом данные", async () => {
    await repo.save(makeUser("temp@primakov.school"));

    await db.truncateAll();
    const found = await repo.findByEmail("temp@primakov.school");

    expect(found.isSuccess).toBe(true);
    expect(found.value).toBeNull();
  });
});
