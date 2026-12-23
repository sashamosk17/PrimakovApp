/** BE-164: сессии на настоящем Postgres. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются. */
import { randomUUID } from "crypto";
import { User } from "../../../src/domain/entities/User";
import { UserSession } from "../../../src/domain/entities/UserSession";
import { MAX_ACTIVE_SESSIONS, SESSION_ACCOUNT_CHANGED } from "../../../src/domain/repositories/ISessionRepository";
import { USER_PASSWORD_CHANGED } from "../../../src/domain/repositories/IUserRepository";
import { Email } from "../../../src/domain/value-objects/Email";
import { Password } from "../../../src/domain/value-objects/Password";
import { PostgresSessionRepository } from "../../../src/infrastructure/database/postgres/PostgresSessionRepository";
import { PostgresUserRepository } from "../../../src/infrastructure/database/postgres/PostgresUserRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const HASH = "$2b$10$abcdefghijklmnopqrstuuJ3J0k4mY9k1oWvQ6c0b3Qv8bS4vY5Zq";
const NOW = new Date("2026-12-22T09:00:00.000Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const after = (ms: number) => new Date(NOW.getTime() + ms);

describeWithDb("PostgresSessionRepository", () => {
  let db: PgTestDatabase;
  let users: PostgresUserRepository;
  let sessions: PostgresSessionRepository;
  let user: User;
  let stranger: User;

  beforeAll(async () => {
    db = await createTestDatabase("sessions");
    users = new PostgresUserRepository(db.pool);
    sessions = new PostgresSessionRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    user = await createUser("one@primakov.school");
    stranger = await createUser("two@primakov.school");
  });

  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  async function createUser(email: string): Promise<User> {
    const created = new User(randomUUID(), Email.create(email).value, Password.fromHash(HASH), "Имя", "Фамилия", "STUDENT", NOW);
    expect((await users.save(created)).isSuccess).toBe(true);
    return created;
  }

  async function start(owner = user, now = NOW): Promise<UserSession> {
    const session = UserSession.start(owner.id, "Dart/3.5 (dart:io)", now);
    expect((await sessions.create(session)).isSuccess).toBe(true);
    return session;
  }

  const activeIds = async (owner = user, now = NOW) =>
    (await sessions.findActiveByUserId(owner.id, now)).value.map((s) => s.id);

  it("create и findActiveByUserId: свои активные, от недавно активных к давним", async () => {
    const old = await start(user, after(-DAY));
    const fresh = await start();
    await start(stranger);
    await start(user, after(-7 * DAY)); // истекла ровно сейчас

    const found = (await sessions.findActiveByUserId(user.id, NOW)).value;

    expect(found.map((s) => s.id)).toEqual([fresh.id, old.id]);
    expect(found[0]).toEqual(fresh);
  });

  it("countActiveUsersSince: разные действующие учётки, закрытая сессия тоже считается (BE-250)", async () => {
    const closed = await start();
    await start();
    await sessions.revoke(user.id, closed.id, NOW);
    await start(stranger, after(-DAY));

    expect((await sessions.countActiveUsersSince(NOW)).value).toBe(1);
    expect((await sessions.countActiveUsersSince(after(-DAY))).value).toBe(2);
    expect((await sessions.countActiveUsersSince(after(1))).value).toBe(0);

    await users.setActive(user.id, false);
    expect((await sessions.countActiveUsersSince(NOW)).value).toBe(0);
  });

  it("create: заблокированной и удалённой учётке сессия не создаётся", async () => {
    await users.setActive(user.id, false);
    await users.delete(stranger.id);

    for (const owner of [user, stranger]) {
      expect((await sessions.create(UserSession.start(owner.id, undefined, NOW))).error).toBe(SESSION_ACCOUNT_CHANGED);
    }
    expect((await db.pool.query("SELECT 1 FROM user_sessions")).rows).toEqual([]);
  });

  it("create ждёт незавершённую блокировку учётки и не оставляет сессию после неё", async () => {
    const block = await db.pool.connect();
    try {
      await block.query("BEGIN");
      await block.query("UPDATE users SET is_active = false WHERE id = $1", [user.id]);
      const pending = sessions.create(UserSession.start(user.id, undefined, NOW));
      for (let attempt = 0; attempt < 500; attempt++) {
        const { rows } = await db.pool.query(
          "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
        );
        if (rows.length > 0) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      await block.query("COMMIT");

      expect((await pending).error).toBe(SESSION_ACCOUNT_CHANGED);
    } finally {
      block.release(true);
    }
  });

  it("create по учётке из начала входа: сменились пароль или роль — сессии нет (BE-257)", async () => {
    const before = { passwordHash: HASH, role: "STUDENT" as const };
    const login = async () => (await sessions.create(UserSession.start(user.id, undefined, NOW), before)).error;

    expect(await login()).toBeUndefined();
    await db.pool.query("UPDATE users SET role = 'TEACHER' WHERE id = $1", [user.id]);
    expect(await login()).toBe(SESSION_ACCOUNT_CHANGED);
    await db.pool.query("UPDATE users SET role = 'STUDENT', password_hash = 'other' WHERE id = $1", [user.id]);
    expect(await login()).toBe(SESSION_ACCOUNT_CHANGED);

    expect(await activeIds()).toHaveLength(1);
  });

  it("create сверх предела закрывает самые давние сессии только этого пользователя", async () => {
    const other = await start(stranger, after(-DAY));
    const started: string[] = [];
    for (let i = 0; i < MAX_ACTIVE_SESSIONS + 2; i++) started.push((await start(user, after(i * MINUTE))).id);

    expect(await activeIds(user, after(DAY))).toEqual(started.slice(2).reverse());
    expect(await activeIds(stranger)).toEqual([other.id]);
  });

  it("параллельные входы не превышают предел и сохраняют все новые сессии", async () => {
    for (let i = 0; i < MAX_ACTIVE_SESSIONS - 1; i++) await start(user, after(-DAY + i * MINUTE));

    const fresh = await Promise.all(Array.from({ length: 5 }, () => start()));

    const active = await activeIds();
    expect(active).toHaveLength(MAX_ACTIVE_SESSIONS);
    expect(active).toEqual(expect.arrayContaining(fresh.map((s) => s.id)));
  });

  it("revoke: только своя активная сессия", async () => {
    const own = await start();
    const foreign = await start(stranger);

    expect((await sessions.revoke(user.id, foreign.id, NOW)).value).toBe(false);
    expect((await sessions.revoke(user.id, randomUUID(), NOW)).value).toBe(false);
    expect((await sessions.revoke(user.id, "not-a-uuid", NOW)).value).toBe(false);
    expect((await sessions.revoke(user.id, own.id, NOW)).value).toBe(true);
    expect((await sessions.revoke(user.id, own.id, NOW)).value).toBe(false);

    expect(await activeIds()).toEqual([]);
    expect(await activeIds(stranger)).toEqual([foreign.id]);
  });

  it("touch пишет не чаще раза в пять минут", async () => {
    const session = await start();
    const lastActive = async () => (await sessions.findActiveByUserId(user.id, NOW)).value[0].lastActiveAt;

    await sessions.touch(session.id, after(4 * MINUTE));
    expect(await lastActive()).toEqual(NOW);
    await sessions.touch(session.id, after(5 * MINUTE));
    expect(await lastActive()).toEqual(after(5 * MINUTE));
  });

  it("deleteInactive удаляет истёкшие и отозванные", async () => {
    const active = await start();
    const revoked = await start();
    await sessions.revoke(user.id, revoked.id, NOW);
    await start(user, after(-7 * DAY));

    expect((await sessions.deleteInactive(NOW)).value).toBe(2);

    const { rows } = await db.pool.query("SELECT id FROM user_sessions");
    expect(rows).toEqual([{ id: active.id }]);
  });

  it("deleteInactive не ждёт строки, занятые другой транзакцией: иначе возможен deadlock с блокировкой учётки", async () => {
    const busy = await start(user, after(-8 * DAY));
    await start(user, after(-9 * DAY));
    const other = await db.pool.connect();
    try {
      await other.query("BEGIN");
      await other.query("UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1", [busy.id]);

      // Таймер — чтобы при ожидании блокировки тест упал, а не завис
      let timer: NodeJS.Timeout | undefined;
      const waited = new Promise<"ждёт блокировку">((resolve) => { timer = setTimeout(() => resolve("ждёт блокировку"), 3000); });
      const deleted = sessions.deleteInactive(NOW).then((result) => result.value);
      expect(await Promise.race([deleted, waited])).toBe(1);
      clearTimeout(timer);
    } finally {
      await other.query("ROLLBACK");
      other.release();
    }
    expect((await sessions.deleteInactive(NOW)).value).toBe(1);
  }, 10_000);

  it("сбой БД — Result.fail, а не исключение", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(db.pool, "query").mockImplementation(() => Promise.reject(new Error("down")));
    jest.spyOn(db.pool, "connect").mockImplementation(() => Promise.reject(new Error("down")));

    const results = [
      await sessions.create(UserSession.start(user.id, undefined, NOW)),
      await sessions.findActiveByUserId(user.id, NOW),
      await sessions.revoke(user.id, randomUUID(), NOW),
      await sessions.touch(randomUUID(), NOW),
      await sessions.deleteInactive(NOW),
      await users.findByIdWithSession(user.id, randomUUID()),
    ];

    expect(results.map((r) => r.isFailure)).toEqual(Array(6).fill(true));
  });

  describe("PostgresUserRepository и сессии", () => {
    it("findByIdWithSession: учётка со своей сессией; чужая, неизвестная и не-UUID → session null", async () => {
      const own = await start();
      const foreign = await start(stranger);

      const found = (await users.findByIdWithSession(user.id, own.id)).value!;
      expect(found.user.email.value).toBe("one@primakov.school");
      expect(found.user.createdAt).toEqual(NOW);
      expect(found.session).toEqual(own);

      for (const id of [foreign.id, randomUUID(), "' OR 1=1 --", ""]) {
        const other = (await users.findByIdWithSession(user.id, id)).value!;
        expect(other.user.id).toBe(user.id);
        expect(other.session).toBeNull();
      }
      expect((await users.findByIdWithSession(randomUUID(), own.id)).value).toBeNull();
      expect((await users.findByIdWithSession("user-1", own.id)).value).toBeNull();
    });

    it("отозванная сессия возвращается с revokedAt и не активна", async () => {
      const own = await start();
      await sessions.revoke(user.id, own.id, NOW);

      const { session } = (await users.findByIdWithSession(user.id, own.id)).value!;

      expect(session!.revokedAt).toEqual(NOW);
      expect(session!.isActive(NOW)).toBe(false);
    });

    it.each<[string, () => Promise<{ isSuccess: boolean }>]>([
      ["updatePassword", () => users.updatePassword(user)],
      ["setActive(false)", () => users.setActive(user.id, false)],
      ["update с блокировкой", () => users.update(user.id, { isActive: false })],
      ["update со сменой роли", () => users.update(user.id, { role: "TEACHER" })],
      ["delete", () => users.delete(user.id)],
    ])("%s закрывает сессии только этого пользователя", async (_name, change) => {
      await start();
      const foreign = await start(stranger);

      expect((await change()).isSuccess).toBe(true);

      expect(await activeIds()).toEqual([]);
      expect(await activeIds(stranger)).toEqual([foreign.id]);
    });

    it("обычная правка профиля сессии не закрывает", async () => {
      const own = await start();
      await users.update(user.id, { firstName: "Пётр", role: "STUDENT", isActive: true });
      expect(await activeIds()).toEqual([own.id]);
    });

    it("updatePassword с новой сессией: остаётся только она", async () => {
      await start();
      const next = UserSession.start(user.id, undefined, NOW);

      expect((await users.updatePassword(user, undefined, { previousHash: HASH, session: next })).isSuccess).toBe(true);

      expect(await activeIds()).toEqual([next.id]);
    });

    it("новая сессия не записалась: пароль и прежние сессии не меняются", async () => {
      jest.spyOn(console, "error").mockImplementation(() => undefined);
      const own = await start();
      const changed = (await users.findById(user.id)).value!;
      changed.changePassword(Password.fromHash(HASH.replace("abc", "xyz")));

      // Повтор первичного ключа: INSERT сессии падает после UPDATE пароля
      expect((await users.updatePassword(changed, undefined, { previousHash: HASH, session: own })).isFailure).toBe(true);

      expect((await users.findById(user.id)).value!.password.hash).toBe(HASH);
      expect(await activeIds()).toEqual([own.id]);
    });

    it("смена пароля не перетирает сброс, прошедший после проверки старого пароля", async () => {
      const own = (await users.findById(user.id)).value!;
      const reset = (await users.findById(user.id)).value!;
      const resetHash = HASH.replace("abc", "rst");
      reset.issueTemporaryPassword(Password.fromHash(resetHash), after(DAY));
      await users.updatePassword(reset, "STUDENT");

      own.changePassword(Password.fromHash(HASH.replace("abc", "xyz")));
      const result = await users.updatePassword(own, undefined, {
        previousHash: HASH,
        session: UserSession.start(user.id, undefined, NOW),
      });

      expect(result.error).toBe(USER_PASSWORD_CHANGED);
      const stored = (await users.findById(user.id)).value!;
      expect(stored.password.hash).toBe(resetHash);
      expect(stored.mustChangePassword).toBe(true);
      expect(await activeIds()).toEqual([]);
    });

    it("окончательное удаление учётки стирает её сессии", async () => {
      await start();
      await db.pool.query("DELETE FROM users WHERE id = $1", [user.id]);
      expect((await db.pool.query("SELECT 1 FROM user_sessions")).rows).toEqual([]);
    });
  });
});
