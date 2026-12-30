/**
 * SQL PostgresDeadlineRepository и PostgresDeadlineNotificationLogRepository на настоящем Postgres (BE-43f).
 * Каждый публичный метод вызывается на реальной БД. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { Pool } from "pg";
import { PostgresDeadlineRepository } from "../../../src/infrastructure/database/postgres/PostgresDeadlineRepository";
import { PostgresDeadlineNotificationLogRepository } from "../../../src/infrastructure/database/postgres/PostgresDeadlineNotificationLogRepository";
import { Deadline } from "../../../src/domain/entities/Deadline";
import { DeadlineStatus } from "../../../src/domain/value-objects/DeadlineStatus";
import { createTestDatabase, describeWithDb, PgTestDatabase, waitForLock } from "../helpers/pg";

const PASSWORD_HASH = "$2b$10$abcdefghijklmnopqrstuuJ3J0k4mY9k1oWvQ6c0b3Qv8bS4vY5Zq";

async function insertUser(pool: Pool): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
     VALUES ($1, $2, $3, 'Иван', 'Петров', 'STUDENT', NOW(), NOW())`,
    [id, `${id}@primakov.school`, PASSWORD_HASH],
  );
  return id;
}

const at = (day: number): Date => new Date(Date.UTC(2026, 9, day, 10, 0, 0));

interface DeadlineFields {
  title?: string;
  dueDate?: Date | null;
  status?: DeadlineStatus;
  completedAt?: Date;
  subject?: string;
}

function makeDeadline(userId: string, fields: DeadlineFields = {}): Deadline {
  return new Deadline(
    randomUUID(),
    fields.title ?? "Эссе по истории",
    "Две страницы",
    fields.dueDate !== undefined ? fields.dueDate : at(10),
    userId,
    fields.status ?? DeadlineStatus.PENDING,
    at(1),
    at(1),
    fields.completedAt,
    fields.subject,
  );
}

describeWithDb("PostgresDeadlineRepository и журнал уведомлений (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresDeadlineRepository;
  let log: PostgresDeadlineNotificationLogRepository;
  let userId: string;

  beforeAll(async () => {
    db = await createTestDatabase("deadline_repo");
    repo = new PostgresDeadlineRepository(db.pool);
    log = new PostgresDeadlineNotificationLogRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    userId = await insertUser(db.pool);
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  async function seed(...deadlines: Deadline[]): Promise<Deadline[]> {
    for (const deadline of deadlines) {
      const result = await repo.save(deadline);
      expect(result.isSuccess).toBe(true);
    }
    return deadlines;
  }

  const ids = (deadlines: Deadline[] | undefined): string[] => (deadlines ?? []).map((d) => d.id);

  const muteConsole = () => jest.spyOn(console, "error").mockImplementation(() => undefined);

  describe("save / findById", () => {
    it("сохраняет и читает все поля", async () => {
      const [deadline] = await seed(
        makeDeadline(userId, {
          status: DeadlineStatus.COMPLETED,
          completedAt: at(5),
          subject: "История",
        }),
      );

      expect(await repo.findById(deadline.id)).toEqual(deadline);
    });

    it("дедлайн без описания сохраняется с пустой строкой (BE-134)", async () => {
      const deadline = makeDeadline(userId);
      (deadline as { description?: string }).description = undefined;

      const result = await repo.save(deadline);

      expect(result.isSuccess).toBe(true);
      const row = await db.pool.query("SELECT description FROM deadlines WHERE id = $1", [deadline.id]);
      expect(row.rows[0].description).toBe("");
    });

    it("читает дедлайн без предмета и даты завершения", async () => {
      const [deadline] = await seed(makeDeadline(userId));

      const found = await repo.findById(deadline.id);

      expect(found?.completedAt).toBeUndefined();
      expect(found?.subject).toBeFalsy();
    });

    it("дедлайн без срока сохраняется и идёт в списке последним (BE-302)", async () => {
      const [undated, dated] = await seed(makeDeadline(userId, { dueDate: null }), makeDeadline(userId));

      expect((await repo.findById(undated.id))?.dueDate).toBeNull();
      expect(ids((await repo.getByUser(userId)).value)).toEqual([dated.id, undated.id]);
    });

    it("возвращает undefined для неизвестного id", async () => {
      expect(await repo.findById(randomUUID())).toBeUndefined();
    });

    it("не сохраняет повторный id и дедлайн несуществующего пользователя", async () => {
      muteConsole();
      const [deadline] = await seed(makeDeadline(userId));

      expect((await repo.save(deadline)).isFailure).toBe(true);
      expect((await repo.save(makeDeadline(randomUUID()))).isFailure).toBe(true);
    });
  });

  describe("updateStatus", () => {
    it("не меняет дедлайн, если в нём указан другой владелец", async () => {
      const [deadline] = await seed(makeDeadline(userId));
      const otherUserId = await insertUser(db.pool);
      const foreign = makeDeadline(otherUserId, { title: "Чужое название" });

      const result = await repo.updateStatus(Object.assign(foreign, { id: deadline.id }));

      expect(result.error).toBe("Deadline not found");
      expect((await repo.findById(deadline.id))?.title).toBe("Эссе по истории");
    });

    it("пишет только статус и updated_at: параллельная правка текста и срока не откатывается (BE-256)", async () => {
      const [deadline] = await seed(makeDeadline(userId));
      const changed = new Deadline(
        deadline.id,
        "Новое название",
        "Новое описание",
        at(20),
        userId,
        DeadlineStatus.COMPLETED,
        at(15),
        at(1),
        at(6),
        "Физика",
      );

      expect((await repo.updateStatus(changed)).isSuccess).toBe(true);

      const found = await repo.findById(deadline.id);
      expect(found).toMatchObject({
        title: deadline.title,
        description: deadline.description,
        dueDate: deadline.dueDate,
        status: DeadlineStatus.COMPLETED,
        completedAt: at(6),
        userId,
        createdAt: at(1),
      });
      expect(found!.subject).not.toBe("Физика");
      expect(found!.updatedAt).not.toEqual(at(1));
    });

    it("нет такой строки — ошибка, а не успех (BE-151)", async () => {
      expect((await repo.updateStatus(makeDeadline(userId))).error).toBe("Deadline not found");
    });

    it("снимает отметку о выполнении", async () => {
      const [deadline] = await seed(
        makeDeadline(userId, { status: DeadlineStatus.COMPLETED, completedAt: at(5) }),
      );
      expect(deadline.uncomplete().isSuccess).toBe(true);

      await repo.updateStatus(deadline);

      const found = await repo.findById(deadline.id);
      expect(found?.status).toBe(DeadlineStatus.PENDING);
      expect(found?.completedAt).toBeUndefined();
    });
  });

  describe("getByUser", () => {
    it("возвращает только дедлайны пользователя по возрастанию срока", async () => {
      const otherUserId = await insertUser(db.pool);
      const [later, sooner] = await seed(
        makeDeadline(userId, { dueDate: at(20) }),
        makeDeadline(userId, { dueDate: at(5), status: DeadlineStatus.COMPLETED }),
        makeDeadline(otherUserId),
      );

      const result = await repo.getByUser(userId);

      expect(ids(result.value)).toEqual([sooner.id, later.id]);
    });

    it("возвращает пустой список, если дедлайнов нет", async () => {
      expect((await repo.getByUser(userId)).value).toEqual([]);
    });
  });

  describe("getPendingDeadlines", () => {
    it("возвращает только PENDING всех пользователей по возрастанию срока", async () => {
      const otherUserId = await insertUser(db.pool);
      const [later, , sooner] = await seed(
        makeDeadline(userId, { dueDate: at(20) }),
        makeDeadline(userId, { status: DeadlineStatus.COMPLETED }),
        makeDeadline(otherUserId, { dueDate: at(5) }),
      );

      const result = await repo.getPendingDeadlines();

      expect(ids(result.value)).toEqual([sooner.id, later.id]);
    });

    it("не возвращает дедлайны удалённых пользователей", async () => {
      const deletedId = await insertUser(db.pool);
      const [kept] = await seed(makeDeadline(userId), makeDeadline(deletedId));
      await db.pool.query("UPDATE users SET deleted_at = NOW() WHERE id = $1", [deletedId]);

      const result = await repo.getPendingDeadlines();

      expect(ids(result.value)).toEqual([kept.id]);
    });
  });

  describe("сбой БД", () => {
    it("возвращает ошибку Result, а findById пробрасывает ошибку", async () => {
      muteConsole();
      const deadline = makeDeadline(userId);
      jest.spyOn(db.pool, "query").mockImplementation(() => Promise.reject(new Error("db down")));

      expect((await repo.getByUser(userId)).isFailure).toBe(true);
      expect((await repo.getPendingDeadlines()).isFailure).toBe(true);
      expect((await repo.save(deadline)).isFailure).toBe(true);
      expect((await repo.updateStatus(deadline)).isFailure).toBe(true);
      await expect(repo.findById(deadline.id)).rejects.toThrow("db down");
      expect((await log.markNotificationSent(deadline.id, 24, at(2), deadline.dueDate!)).isFailure).toBe(true);
      expect((await log.unmarkNotificationSent(deadline.id, 24)).isFailure).toBe(true);
      expect((await log.hasNotificationBeenSent(deadline.id, 24)).isFailure).toBe(true);
    });
  });

  describe("журнал уведомлений", () => {
    it("отмечает отправку отдельно для каждого порога и дедлайна", async () => {
      const [first, second] = await seed(makeDeadline(userId), makeDeadline(userId));
      expect((await log.hasNotificationBeenSent(first.id, 24)).value).toBe(false);

      expect((await log.markNotificationSent(first.id, 24, at(2), first.dueDate!)).isSuccess).toBe(true);

      expect((await log.hasNotificationBeenSent(first.id, 24)).value).toBe(true);
      expect((await log.hasNotificationBeenSent(first.id, 2)).value).toBe(false);
      expect((await log.hasNotificationBeenSent(second.id, 24)).value).toBe(false);
    });

    it("повторная отметка не создаёт дубль и не меняет время отправки", async () => {
      const [deadline] = await seed(makeDeadline(userId));
      expect((await log.markNotificationSent(deadline.id, 2, at(2), deadline.dueDate!)).value).toBe(true);

      expect((await log.markNotificationSent(deadline.id, 2, at(3), deadline.dueDate!)).value).toBe(false);

      const { rows } = await db.pool.query(
        "SELECT sent_at FROM deadline_notifications WHERE deadline_id = $1",
        [deadline.id],
      );
      expect(rows).toEqual([{ sent_at: at(2) }]);
    });

    it("из параллельных отметок одного порога успешна одна (BE-152)", async () => {
      const [deadline] = await seed(makeDeadline(userId));

      const results = await Promise.all([1, 2, 3, 4].map((day) => log.markNotificationSent(deadline.id, 24, at(day), deadline.dueDate!)));

      expect(results.filter((r) => r.value)).toHaveLength(1);
    });

    it("снятие отметки касается только своего порога и дедлайна (BE-152)", async () => {
      const [first, second] = await seed(makeDeadline(userId), makeDeadline(userId));
      await log.markNotificationSent(first.id, 24, at(2), first.dueDate!);
      await log.markNotificationSent(first.id, 2, at(2), first.dueDate!);
      await log.markNotificationSent(second.id, 24, at(2), second.dueDate!);

      expect((await log.unmarkNotificationSent(first.id, 24)).isSuccess).toBe(true);

      expect((await log.hasNotificationBeenSent(first.id, 24)).value).toBe(false);
      expect((await log.hasNotificationBeenSent(first.id, 2)).value).toBe(true);
      expect((await log.hasNotificationBeenSent(second.id, 24)).value).toBe(true);
    });

    it("не отмечает отправку по несуществующему дедлайну", async () => {
      expect((await log.markNotificationSent(randomUUID(), 24, at(2), at(3))).value).toBe(false);
    });

    it("срок перенесён или дедлайн выполнен после чтения — порог не занимается (BE-257)", async () => {
      const [moved, done] = await seed(makeDeadline(userId), makeDeadline(userId));
      await db.pool.query("UPDATE deadlines SET due_date = due_date + INTERVAL '1 day' WHERE id = $1", [moved.id]);
      await db.pool.query("UPDATE deadlines SET status = 'COMPLETED' WHERE id = $1", [done.id]);

      expect((await log.markNotificationSent(moved.id, 24, at(2), moved.dueDate!)).value).toBe(false);
      expect((await log.markNotificationSent(done.id, 24, at(2), done.dueDate!)).value).toBe(false);

      expect((await log.hasNotificationBeenSent(moved.id, 24)).value).toBe(false);
      const { rows } = await db.pool.query("SELECT due_date FROM deadlines WHERE id = $1", [moved.id]);
      expect((await log.markNotificationSent(moved.id, 24, at(2), rows[0].due_date)).value).toBe(true);
    });

    it("отметка ждёт незавершённый перенос срока и не занимает порог нового (BE-257)", async () => {
      const [deadline] = await seed(makeDeadline(userId));
      const move = await db.pool.connect();
      try {
        await move.query("BEGIN");
        await move.query("UPDATE deadlines SET due_date = due_date + INTERVAL '1 day' WHERE id = $1", [deadline.id]);
        const pending = log.markNotificationSent(deadline.id, 24, at(2), deadline.dueDate!);
        await waitForLock(db.pool);
        await move.query("COMMIT");

        expect((await pending).value).toBe(false);
      } finally {
        move.release(true);
      }
    });

    it("срок с микросекундами, которых нет у Date, совпадает (BE-257)", async () => {
      const [deadline] = await seed(makeDeadline(userId));
      await db.pool.query("UPDATE deadlines SET due_date = due_date + INTERVAL '123 microseconds' WHERE id = $1", [deadline.id]);

      expect((await log.markNotificationSent(deadline.id, 24, at(2), deadline.dueDate!)).value).toBe(true);
    });

    it("записи удаляются вместе с дедлайном", async () => {
      const [deadline] = await seed(makeDeadline(userId));
      await log.markNotificationSent(deadline.id, 24, at(2), deadline.dueDate!);

      await db.pool.query("DELETE FROM deadlines WHERE id = $1", [deadline.id]);

      expect((await log.hasNotificationBeenSent(deadline.id, 24)).value).toBe(false);
    });
  });
});
