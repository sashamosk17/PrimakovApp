/**
 * BE-13, BE-68: окончательное удаление пользователей на настоящем Postgres.
 * Проверяет SQL границы срока и что физическое удаление не падает на внешних ключах.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { PostgresUserRepository } from "../../src/infrastructure/database/postgres/PostgresUserRepository";
import { PostgresAnnouncementRepository } from "../../src/infrastructure/database/postgres/PostgresAnnouncementRepository";
import { PostgresRequestRepository } from "../../src/infrastructure/database/postgres/PostgresRequestRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "./helpers/pg";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-09T12:00:00.000Z");
const CUTOFF = new Date(NOW.getTime() - 30 * DAY);
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);

describeWithDb("Окончательное удаление пользователей (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresUserRepository;

  beforeAll(async () => {
    db = await createTestDatabase("user_purge");
    repo = new PostgresUserRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
  });

  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  const insertUser = async (deletedAt: Date | null, role = "STUDENT"): Promise<string> => {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, is_active, deleted_at, created_at, updated_at)
       VALUES ($1, $2, 'hash', 'Имя', 'Фамилия', $3, $4, $5, NOW(), NOW())`,
      [id, `${id}@primakov.school`, role, deletedAt === null, deletedAt],
    );
    return id;
  };

  const exists = async (table: string, id: string): Promise<boolean> => {
    const { rowCount } = await db.pool.query(`SELECT 1 FROM ${table} WHERE id = $1`, [id]);
    return rowCount === 1;
  };

  it("у всех внешних ключей на users задано ON DELETE (нет NO ACTION/RESTRICT)", async () => {
    const { rows } = await db.pool.query(
      `SELECT conrelid::regclass::text AS table_name, conname
         FROM pg_constraint
        WHERE contype = 'f' AND confrelid = 'users'::regclass AND confdeltype IN ('a', 'r')`,
    );

    expect(rows).toEqual([]);
  });

  it("удаляет только тех, кто удалён раньше границы: 29 дней остаётся, 31 удалён", async () => {
    const day29 = await insertUser(daysAgo(29));
    const day31 = await insertUser(daysAgo(31));
    const active = await insertUser(null);

    const result = await repo.purgeDeletedBefore(CUTOFF);

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBe(1);
    expect(await exists("users", day29)).toBe(true);
    expect(await exists("users", day31)).toBe(false);
    expect(await exists("users", active)).toBe(true);
  });

  it("удаление пользователя со связанными записями не падает на FK; зависимые записи — по ON DELETE", async () => {
    const gone = await insertUser(daysAgo(60), "TEACHER");
    const keeper = await insertUser(null, "ADMIN");

    const housePointId = randomUUID();
    await db.pool.query(
      `INSERT INTO house_point_transactions (id, house, points, category, reason, awarded_by, student_id)
       VALUES ($1, 'NORTH', 5, 'ACADEMIC', 'Олимпиада', $2, $2)`,
      [housePointId, gone],
    );
    const storyId = randomUUID();
    await db.pool.query(
      `INSERT INTO stories (id, title, description, expires_at, author_id)
       VALUES ($1, 'История', 'Описание', NOW() + INTERVAL '1 day', $2)`,
      [storyId, gone],
    );
    const auditId = randomUUID();
    await db.pool.query(
      `INSERT INTO audit_logs (id, user_id, action, entity) VALUES ($1, $2, 'LOGIN', 'auth')`,
      [auditId, gone],
    );
    const requestId = randomUUID();
    await db.pool.query(
      `INSERT INTO requests (id, type, title, description, creator_id, assignee_id)
       VALUES ($1, 'MAINTENANCE', 'Кран', 'Течёт', $2, $3)`,
      [requestId, keeper, gone],
    );
    const ratingId = randomUUID();
    await db.pool.query(
      `INSERT INTO ratings (id, teacher_id, user_id, value) VALUES ($1, $2, $3, 5)`,
      [ratingId, gone, keeper],
    );

    const result = await repo.purgeDeletedBefore(CUTOFF);

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBe(1);
    expect(await exists("users", gone)).toBe(false);

    // Баллы Дома сохраняются, связь с удалённым пользователем обнуляется
    const points = await db.pool.query(
      "SELECT awarded_by, student_id FROM house_point_transactions WHERE id = $1",
      [housePointId],
    );
    expect(points.rows).toEqual([{ awarded_by: null, student_id: null }]);
    // Сторис и заявка остаются без автора/исполнителя, аудит — без user_id
    const story = await db.pool.query("SELECT author_id FROM stories WHERE id = $1", [storyId]);
    expect(story.rows).toEqual([{ author_id: null }]);
    const request = await db.pool.query("SELECT assignee_id FROM requests WHERE id = $1", [requestId]);
    expect(request.rows).toEqual([{ assignee_id: null }]);
    const audit = await db.pool.query("SELECT user_id FROM audit_logs WHERE id = $1", [auditId]);
    expect(audit.rows).toEqual([{ user_id: null }]);
    // Отзывы об удалённом учителе удаляются вместе с ним (ON DELETE CASCADE)
    expect(await exists("ratings", ratingId)).toBe(false);
  });

  describe("BE-68: записи стёртой учётки обезличиваются", () => {
    const AUDITED_AT = new Date("2026-11-01T09:00:00.000Z");
    const REQUESTED_AT = new Date("2026-10-01T09:00:00.000Z");

    const addRequest = async (creatorId: string, notes: string | null = null): Promise<string> => {
      const id = randomUUID();
      await db.pool.query(
        `INSERT INTO requests (id, type, title, description, creator_id, room_id, notes, created_at)
         VALUES ($1, 'IT', 'Ноутбук Пети', 'Звоните маме', $2, '305', $3, $4)`,
        [id, creatorId, notes, REQUESTED_AT],
      );
      return id;
    };
    const addComment = (requestId: string, authorId: string | null, text: string, day: string) =>
      db.pool.query(
        "INSERT INTO request_comments (request_id, author_id, text, created_at) VALUES ($1, $2, $3, $4)",
        [requestId, authorId, text, day],
      );
    const addAudit = async (userId: string | null, entityId: string | null): Promise<string> => {
      const { rows } = await db.pool.query(
        `INSERT INTO audit_logs (user_id, action, entity, entity_id, details, ip_address, created_at)
         VALUES ($1, 'UPDATE_USER', 'USER', $2, '{"email": "petya@primakov.school"}', '10.0.0.1', $3)
         RETURNING id`,
        [userId, entityId, AUDITED_AT],
      );
      return rows[0].id;
    };
    const addPoints = async (studentId: string, awardedBy: string): Promise<string> => {
      const id = randomUUID();
      await db.pool.query(
        `INSERT INTO house_point_transactions (id, house, points, category, reason, awarded_by, student_id)
         VALUES ($1, 'NORTH', 5, 'ACADEMIC', 'Пете за олимпиаду', $2, $3)`,
        [id, awardedBy, studentId],
      );
      return id;
    };
    const row = async (table: string, id: string) =>
      (await db.pool.query(`SELECT * FROM ${table} WHERE id = $1`, [id])).rows[0];
    const comments = async (requestId: string) =>
      (
        await db.pool.query("SELECT author_id, text FROM request_comments WHERE request_id = $1 ORDER BY created_at", [
          requestId,
        ])
      ).rows;
    const snapshot = async () => {
      const tables = ["users", "requests", "request_comments", "audit_logs", "house_point_transactions", "announcements"];
      const read = tables.map((table) => db.pool.query(`SELECT * FROM ${table} ORDER BY id`));
      return (await Promise.all(read)).map((result) => result.rows);
    };

    it("баллы Дома остаются, причина начисления стёрта", async () => {
      const gone = await insertUser(daysAgo(31));
      const teacher = await insertUser(null, "TEACHER");
      const id = await addPoints(gone, teacher);

      await repo.purgeDeletedBefore(CUTOFF);

      expect(await row("house_point_transactions", id)).toMatchObject({
        points: 5, house: "NORTH", reason: "", awarded_by: teacher, student_id: null,
      });
    });

    it("в аудите о нём и о его действиях остаётся только факт", async () => {
      const gone = await insertUser(daysAgo(31));
      const admin = await insertUser(null, "ADMIN");
      const ids = [
        await addAudit(admin, gone),
        await addAudit(admin, gone.toUpperCase()), // id в журнал попадает из URL как есть
        await addAudit(gone, null),
      ];

      await repo.purgeDeletedBefore(CUTOFF);

      for (const id of ids) {
        expect(await row("audit_logs", id)).toMatchObject({
          action: "UPDATE_USER", entity: "USER", details: null, ip_address: null,
          created_at: AUDITED_AT,
        });
      }
    });

    it("объявление остаётся без автора, читается и редактируется", async () => {
      const gone = await insertUser(daysAgo(31), "ADMIN");
      const id = randomUUID();
      await db.pool.query(
        `INSERT INTO announcements (id, title, description, date, category, author_id)
         VALUES ($1, 'Собрание', 'В пятницу', '2026-11-01', 'NEWS', $2)`,
        [id, gone],
      );
      const announcements = new PostgresAnnouncementRepository(db.pool);

      await repo.purgeDeletedBefore(CUTOFF);

      const found = (await announcements.getById(id)).value!;
      expect(found).toMatchObject({ title: "Собрание", authorId: null });
      expect((await announcements.save({ ...found, title: "Перенос" })).isSuccess).toBe(true);
      expect(await row("announcements", id)).toMatchObject({ title: "Перенос", author_id: null });
    });

    it("заявка и история остаются, тексты стёртого человека заменены, ответ сотрудника цел", async () => {
      const gone = await insertUser(daysAgo(31));
      const staff = await insertUser(null, "STAFF");
      const id = await addRequest(gone, "Починил");
      await addComment(id, null, "Старая заметка без автора", "2026-10-01");
      await addComment(id, gone, "Мой телефон 123", "2026-10-02");
      await addComment(id, staff, "Починил", "2026-10-03");

      await repo.purgeDeletedBefore(CUTOFF);

      expect(await row("requests", id)).toMatchObject({
        title: "Текст удалён", description: "", creator_id: null, room_id: null, notes: "Починил", status: "PENDING",
        created_at: REQUESTED_AT,
      });
      expect(await comments(id)).toEqual([
        { author_id: null, text: "Текст удалён" },
        { author_id: null, text: "Текст удалён" },
        { author_id: staff, text: "Починил" },
      ]);
      // Установленные APK читают creatorId как обязательную строку
      const read = await new PostgresRequestRepository(db.pool).getById(id);
      expect(read.value?.creatorId).toBe("");
    });

    it("последняя заметка стирается, если её написал стёртый; чужая заявка не меняется", async () => {
      const gone = await insertUser(daysAgo(31), "STAFF");
      const student = await insertUser(null);
      const own = await addRequest(gone, "Мой телефон 123");
      await addComment(own, gone, "Мой телефон 123", "2026-10-02");
      const foreign = await addRequest(student, "Звоните мне");
      await addComment(foreign, student, "Не работает", "2026-10-01");
      await addComment(foreign, gone, "Звоните мне", "2026-10-02");

      await repo.purgeDeletedBefore(CUTOFF);

      expect((await row("requests", own)).notes).toBeNull();
      expect(await row("requests", foreign)).toMatchObject({
        title: "Ноутбук Пети", description: "Звоните маме", creator_id: student, room_id: "305", notes: null,
      });
      expect(await comments(foreign)).toEqual([
        { author_id: student, text: "Не работает" },
        { author_id: null, text: "Текст удалён" },
      ]);
    });

    it("данные действующих и удалённых недавно не меняются; повторное стирание ничего не делает", async () => {
      const gone = await insertUser(daysAgo(31));
      const admin = await insertUser(null, "ADMIN");
      const recent = await insertUser(daysAgo(29));
      for (const id of [admin, recent]) {
        const requestId = await addRequest(id, "Заметка");
        await addComment(requestId, id, "Заметка", "2026-10-02");
        await addPoints(id, admin);
        await addAudit(id, id);
      }
      await addAudit(null, null);
      const [users, ...records] = await snapshot();

      expect((await repo.purgeDeletedBefore(CUTOFF)).value).toBe(1);
      const after = await snapshot();
      expect(after).toEqual([users.filter((user) => user.id !== gone), ...records]);

      const again = await repo.purgeDeletedBefore(CUTOFF);
      expect(again.isSuccess).toBe(true);
      expect(again.value).toBe(0);
      expect(await snapshot()).toEqual(after);
    });

    it("сбой посередине откатывает всё", async () => {
      const gone = await insertUser(daysAgo(31));
      const requestId = await addRequest(gone, "Заметка");
      await addComment(requestId, gone, "Заметка", "2026-10-02");
      await addPoints(gone, gone);
      await addAudit(gone, gone);
      const before = await snapshot();
      const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
      await db.pool.query(`
        CREATE FUNCTION fail_purge() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'сбой'; END $$;
        CREATE TRIGGER fail_purge BEFORE DELETE ON users FOR EACH ROW EXECUTE FUNCTION fail_purge();`);

      try {
        const result = await repo.purgeDeletedBefore(CUTOFF);
        expect(result.isFailure).toBe(true);
      } finally {
        await db.pool.query("DROP TRIGGER fail_purge ON users; DROP FUNCTION fail_purge()");
        consoleError.mockRestore();
      }

      expect(await snapshot()).toEqual(before);
      expect((await repo.purgeDeletedBefore(CUTOFF)).value).toBe(1);
    });
  });
});
