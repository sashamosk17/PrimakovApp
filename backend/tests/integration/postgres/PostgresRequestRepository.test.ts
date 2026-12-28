/**
 * SQL PostgresRequestRepository на настоящем Postgres (BE-43e).
 * Каждый публичный метод вызывается на реальной БД. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { Pool } from "pg";
import { PostgresRequestRepository } from "../../../src/infrastructure/database/postgres/PostgresRequestRepository";
import { REQUEST_CONFLICT, Request, RequestPriority } from "../../../src/domain/repositories/IRequestRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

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

function makeRequest(creatorId: string, overrides: Partial<Request> = {}): Request {
  return {
    id: randomUUID(),
    type: "IT",
    title: "Не работает проектор",
    description: "Не включается с пульта",
    status: "PENDING",
    priority: "MEDIUM",
    creatorId,
    createdAt: new Date("2026-10-01T10:00:00.000Z"),
    updatedAt: new Date("2026-10-01T10:00:00.000Z"),
    ...overrides,
  };
}

const ALL = { limit: 100, offset: 0 };
const at = (day: number): Date => new Date(Date.UTC(2026, 9, day, 10, 0, 0));
const PRIORITIES_HIGHEST_FIRST: RequestPriority[] = ["URGENT", "HIGH", "MEDIUM", "LOW"];

describeWithDb("PostgresRequestRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresRequestRepository;
  let creatorId: string;

  beforeAll(async () => {
    db = await createTestDatabase("request_repo");
    repo = new PostgresRequestRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    creatorId = await insertUser(db.pool);
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  async function seed(...requests: Request[]): Promise<Request[]> {
    for (const request of requests) {
      const result = await repo.save(request);
      expect(result.isSuccess).toBe(true);
    }
    return requests;
  }

  const ids = (requests: Request[]): string[] => requests.map((r) => r.id);

  describe("save / getById", () => {
    it("сохраняет и читает все поля", async () => {
      const assigneeId = await insertUser(db.pool);
      const request = makeRequest(creatorId, {
        type: "MAINTENANCE",
        status: "COMPLETED",
        priority: "URGENT",
        assigneeId,
        roomId: "305-A",
        completedAt: at(3),
        notes: "Заменили лампу",
        slaDeadlineAt: at(2),
        slaBreached: true,
      });
      await seed(request);

      const found = await repo.getById(request.id);

      expect(found.value).toEqual({ ...request, creatorName: "Иван Петров", assigneeName: "Иван Петров" });
    });

    it("отдаёт заявку без необязательных полей", async () => {
      const [request] = await seed(makeRequest(creatorId));

      const found = (await repo.getById(request.id)).value;

      expect(found).toMatchObject({ assigneeId: null, roomId: null, notes: null, slaBreached: false });
      expect(found?.completedAt).toBeUndefined();
      expect(found?.slaDeadlineAt).toBeUndefined();
    });

    it("возвращает null для неизвестного id", async () => {
      const found = await repo.getById(randomUUID());
      expect((await repo.getById("not-a-uuid")).value).toBeNull(); // не-UUID — тоже «не найдено», а не сбой (BE-141)

      expect(found.isSuccess).toBe(true);
      expect(found.value).toBeNull();
    });

    it("не принимает повторный id и заявку от несуществующего автора", async () => {
      jest.spyOn(console, "error").mockImplementation(() => undefined);
      const [request] = await seed(makeRequest(creatorId));

      const duplicate = await repo.save(request);
      const orphan = await repo.save(makeRequest(randomUUID()));

      expect(duplicate.isFailure).toBe(true);
      expect(orphan.isFailure).toBe(true);
    });
  });

  describe("update", () => {
    it("пишет переданные поля, ставит updated_at, не трогает остальные и чужие заявки", async () => {
      const [request] = await seed(makeRequest(creatorId, { roomId: "305-A" }));
      const [other] = await seed(makeRequest(creatorId));
      const assigneeId = await insertUser(db.pool);
      const changes = {
        status: "COMPLETED" as const,
        priority: "LOW" as const,
        assigneeId,
        completedAt: at(4),
        notes: "Готово",
      };

      const result = await repo.update(request.id, changes, { status: "PENDING" }, creatorId);

      expect(result.isSuccess).toBe(true);
      const found = (await repo.getById(request.id)).value!;
      expect(result.value).toEqual(found);
      expect(found).toMatchObject({ ...changes, title: request.title, roomId: "305-A", creatorId });
      expect(found.updatedAt.getTime()).toBeGreaterThan(request.updatedAt.getTime());
      expect((await repo.getById(other.id)).value).toMatchObject({ status: "PENDING", notes: null });
    });

    it("не переданные поля сохраняют значения из БД, а не из старой копии (BE-200)", async () => {
      const assigneeId = await insertUser(db.pool);
      const [request] = await seed(makeRequest(creatorId));
      await repo.update(request.id, { assigneeId, notes: "назначено" }, { status: "PENDING" }, creatorId);

      const result = await repo.update(request.id, { priority: "URGENT" }, { status: "PENDING" }, creatorId);

      expect(result.value).toMatchObject({ priority: "URGENT", assigneeId, notes: "назначено" });
    });

    it.each([null, ""])("значение %p очищает исполнителя и заметку", async (empty) => {
      const assigneeId = await insertUser(db.pool);
      const [request] = await seed(makeRequest(creatorId, { assigneeId, notes: "x" }));

      const result = await repo.update(request.id, { assigneeId: empty, notes: empty }, { status: "PENDING" }, creatorId);

      expect(result.value).toMatchObject({ assigneeId: null, notes: null });
    });

    it("прежнему исполнителю после переназначения отвечает конфликтом (BE-200)", async () => {
      const [former, next] = [await insertUser(db.pool), await insertUser(db.pool)];
      const [request] = await seed(makeRequest(creatorId, { assigneeId: next }));

      const stale = await repo.update(request.id, { notes: "x" }, { status: "PENDING", assigneeId: former }, creatorId);
      const actual = await repo.update(request.id, { notes: "y" }, { status: "PENDING", assigneeId: next }, creatorId);

      expect(stale.error).toBe(REQUEST_CONFLICT);
      expect(actual.value).toMatchObject({ assigneeId: next, notes: "y" });
    });

    it("не пишет поверх изменённого статуса и сообщает о конфликте (BE-130)", async () => {
      const [request] = await seed(makeRequest(creatorId, { status: "COMPLETED", completedAt: at(2) }));

      const stale = await repo.update(request.id, { status: "IN_PROGRESS", notes: "x" }, { status: "PENDING" }, creatorId);
      const missing = await repo.update(randomUUID(), { notes: "x" }, { status: "PENDING" }, creatorId);

      expect(stale.error).toBe(REQUEST_CONFLICT);
      expect(missing.error).toBe(REQUEST_CONFLICT);
      expect((await repo.getById(request.id)).value).toMatchObject({ status: "COMPLETED", notes: null });
    });

    it("из двух одновременных смен статуса проходит одна (BE-130)", async () => {
      const [request] = await seed(makeRequest(creatorId));

      const results = await Promise.all([
        repo.update(request.id, { status: "COMPLETED", completedAt: at(2) }, { status: "PENDING" }, creatorId),
        repo.update(request.id, { status: "CANCELLED" }, { status: "PENDING" }, creatorId),
      ]);

      expect(results.filter((r) => r.isSuccess)).toHaveLength(1);
      expect(results.find((r) => r.isFailure)?.error).toBe(REQUEST_CONFLICT);
    });

    it("не трогает поля SLA, записанные воркером (BE-130)", async () => {
      const [request] = await seed(makeRequest(creatorId));
      await repo.updateSla(request.id, at(3), true, request.priority);

      const result = await repo.update(request.id, { status: "IN_PROGRESS" }, { status: "PENDING" }, creatorId);

      expect(result.value).toMatchObject({ status: "IN_PROGRESS", slaDeadlineAt: at(3), slaBreached: true });
    });

    it("возвращает ошибку, если исполнителя нет в users", async () => {
      jest.spyOn(console, "error").mockImplementation(() => undefined);
      const [request] = await seed(makeRequest(creatorId));

      const result = await repo.update(request.id, { assigneeId: randomUUID() }, { status: "PENDING" }, creatorId);

      expect(result.isFailure).toBe(true);
      expect(result.error).not.toBe(REQUEST_CONFLICT);
    });
  });

  describe("updateSla (BE-130)", () => {
    it("пишет только поля SLA активной заявки", async () => {
      const [request] = await seed(makeRequest(creatorId, { status: "IN_PROGRESS", notes: "в работе" }));

      const result = await repo.updateSla(request.id, at(3), true, request.priority);

      expect(result.value).toBe(true);
      const found = (await repo.getById(request.id)).value!;
      expect(found).toMatchObject({ status: "IN_PROGRESS", notes: "в работе", slaDeadlineAt: at(3), slaBreached: true });
      expect(found.updatedAt.getTime()).toBeGreaterThan(request.updatedAt.getTime());
    });

    it("закрытую и неизвестную заявку не меняет и возвращает false", async () => {
      const [completed, cancelled] = await seed(
        makeRequest(creatorId, { status: "COMPLETED" }),
        makeRequest(creatorId, { status: "CANCELLED" }),
      );

      for (const id of [completed.id, cancelled.id, randomUUID()]) {
        expect((await repo.updateSla(id, at(3), true, completed.priority)).value).toBe(false);
      }
      expect((await repo.getById(completed.id)).value?.slaBreached).toBe(false);
    });

    it("не пишет срок, посчитанный по прежнему приоритету (BE-230)", async () => {
      const [request] = await seed(makeRequest(creatorId, { priority: "URGENT", slaDeadlineAt: at(2) }));
      const moved = await repo.update(request.id, { priority: "LOW", slaDeadlineAt: at(5) }, { status: "PENDING" }, creatorId);

      const result = await repo.updateSla(request.id, at(2), true, "URGENT");

      expect(moved.value).toMatchObject({ priority: "LOW", slaDeadlineAt: at(5) });
      expect(result.value).toBe(false);
      expect((await repo.getById(request.id)).value).toMatchObject({ slaDeadlineAt: at(5), slaBreached: false });
    });
  });

  describe("списки", () => {
    it("getByCreator — только свои, новые первыми", async () => {
      const otherId = await insertUser(db.pool);
      const [older, newer] = await seed(
        makeRequest(creatorId, { createdAt: at(1), priority: "URGENT" }),
        makeRequest(creatorId, { createdAt: at(2), priority: "LOW" }),
        makeRequest(otherId),
      );

      const result = await repo.getByCreator(creatorId, ALL);

      expect(ids(result.value)).toEqual([newer.id, older.id]);
    });

    it("getByCreator — открытые раньше закрытых, даже если старше (BE-271)", async () => {
      const [open, closed] = await seed(
        makeRequest(creatorId, { createdAt: at(1) }),
        makeRequest(creatorId, { createdAt: at(2), status: "COMPLETED" }),
      );

      const result = await repo.getByCreator(creatorId, { limit: 1, offset: 0 });
      const rest = await repo.getByCreator(creatorId, { limit: 1, offset: 1 });

      expect(ids(result.value)).toEqual([open.id]);
      expect(ids(rest.value)).toEqual([closed.id]);
    });

    it("getByCreator и getByType листаются без повторов даже при равном времени создания (BE-157)", async () => {
      const all = await seed(...Array.from({ length: 5 }, () => makeRequest(creatorId)));
      const read = (list: (page: { limit: number; offset: number }) => ReturnType<typeof repo.getByType>) =>
        Promise.all([0, 2, 4].map(async (offset) => ids((await list({ limit: 2, offset })).value)));

      const byCreator = await read((page) => repo.getByCreator(creatorId, page));
      const byType = await read((page) => repo.getByType("IT", page));

      for (const pages of [byCreator, byType]) {
        expect(pages.map((page) => page.length)).toEqual([2, 2, 1]);
        expect(pages.flat().sort()).toEqual(ids(all).sort());
      }
    });

    it("getByRoom — только эта аудитория, новые первыми", async () => {
      const [older, newer] = await seed(
        makeRequest(creatorId, { roomId: "305-A", createdAt: at(1) }),
        makeRequest(creatorId, { roomId: "305-A", createdAt: at(2) }),
        makeRequest(creatorId, { roomId: "201-A" }),
      );

      const result = await repo.getByRoom("305-A");

      expect(ids(result.value)).toEqual([newer.id, older.id]);
    });

    const prioritized = (overrides: Partial<Request>): Request[] =>
      (["LOW", "HIGH", "URGENT", "MEDIUM"] as RequestPriority[]).map((priority) =>
        makeRequest(creatorId, { priority, ...overrides }),
      );
    const priorities = (requests: Request[]): RequestPriority[] => requests.map((r) => r.priority);

    it("getAll — все заявки от срочных к низким", async () => {
      await seed(...prioritized({}));

      const result = await repo.getAll();

      expect(priorities(result.value)).toEqual(PRIORITIES_HIGHEST_FIRST);
    });

    it("getActive — без закрытых и отменённых, от срочных к низким", async () => {
      await seed(
        ...prioritized({ status: "IN_PROGRESS" }),
        makeRequest(creatorId, { status: "COMPLETED", priority: "URGENT" }),
        makeRequest(creatorId, { status: "CANCELLED", priority: "URGENT" }),
      );

      const result = await repo.getActive();

      expect(priorities(result.value)).toEqual(PRIORITIES_HIGHEST_FIRST);
    });

    it("getByStatus — только этот статус, от срочных к низким", async () => {
      await seed(...prioritized({}), makeRequest(creatorId, { status: "COMPLETED" }));

      const result = await repo.getByStatus("PENDING");

      expect(priorities(result.value)).toEqual(PRIORITIES_HIGHEST_FIRST);
    });

    it("getByType — только этот тип, от срочных к низким", async () => {
      await seed(...prioritized({ type: "CLEANING" }), makeRequest(creatorId, { type: "IT" }));

      const result = await repo.getByType("CLEANING", ALL);

      expect(priorities(result.value)).toEqual(PRIORITIES_HIGHEST_FIRST);
    });

    it("getByAssignee — только назначенные ему, от срочных к низким", async () => {
      const assigneeId = await insertUser(db.pool);
      await seed(...prioritized({ assigneeId }), makeRequest(creatorId));

      const result = await repo.getByAssignee(assigneeId, ALL);

      expect(priorities(result.value)).toEqual(PRIORITIES_HIGHEST_FIRST);
    });

    it("при равном приоритете очереди отдают старые первыми, а getAll и getByType — новые", async () => {
      const assigneeId = await insertUser(db.pool);
      const [older, newer] = await seed(
        makeRequest(creatorId, { assigneeId, createdAt: at(1) }),
        makeRequest(creatorId, { assigneeId, createdAt: at(2) }),
      );
      const oldestFirst = [older.id, newer.id];
      const newestFirst = [newer.id, older.id];

      expect(ids((await repo.getActive()).value)).toEqual(oldestFirst);
      expect(ids((await repo.getByStatus("PENDING")).value)).toEqual(oldestFirst);
      expect(ids((await repo.getByAssignee(assigneeId, ALL)).value)).toEqual(oldestFirst);
      expect(ids((await repo.getAll()).value)).toEqual(newestFirst);
      expect(ids((await repo.getByType("IT", ALL)).value)).toEqual(newestFirst);
    });

    it("getPage и getByAssignee — открытые раньше закрытых, закрытые от новых к старым, страницами (BE-209)", async () => {
      const assigneeId = await insertUser(db.pool);
      const [closedUrgent, closedLow, openOld, openNew, openHigh] = await seed(
        makeRequest(creatorId, { assigneeId, status: "COMPLETED", priority: "URGENT", createdAt: at(5) }),
        makeRequest(creatorId, { assigneeId, status: "CANCELLED", priority: "LOW", createdAt: at(6) }),
        makeRequest(creatorId, { assigneeId, priority: "LOW", createdAt: at(1) }),
        makeRequest(creatorId, { assigneeId, priority: "LOW", status: "IN_PROGRESS", createdAt: at(2) }),
        makeRequest(creatorId, { assigneeId, priority: "HIGH", createdAt: at(3) }),
      );
      const registry = [openHigh.id, openNew.id, openOld.id, closedLow.id, closedUrgent.id];
      const queue = [openHigh.id, openOld.id, openNew.id, closedLow.id, closedUrgent.id];

      expect(ids((await repo.getPage(ALL)).value)).toEqual(registry);
      expect(ids((await repo.getPage({ limit: 2, offset: 2 })).value)).toEqual(registry.slice(2, 4));
      expect(ids((await repo.getByAssignee(assigneeId, ALL)).value)).toEqual(queue);
      expect(ids((await repo.getByAssignee(assigneeId, { limit: 2, offset: 2 })).value)).toEqual(queue.slice(2, 4));
    });
  });

  it("каждый метод возвращает ошибку Result, а не бросает, при сбое БД", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(db.pool, "query").mockImplementation(async () => {
      throw new Error("connection lost");
    });
    const request = makeRequest(creatorId);

    const results = await Promise.all([
      repo.getAll(),
      repo.getPage(ALL),
      repo.getById(request.id),
      repo.getByCreator(creatorId, ALL),
      repo.getByAssignee(creatorId, ALL),
      repo.getByStatus("PENDING"),
      repo.getByType("IT", ALL),
      repo.getByRoom("1"),
      repo.getActive(),
      repo.save(request),
      repo.update(request.id, { notes: "x" }, { status: "PENDING" }, creatorId),
      repo.updateSla(request.id, at(1), true, request.priority),
      repo.getComments(request.id, 100),
    ]);

    expect(results.map((r) => r.isFailure)).toEqual(Array(13).fill(true));
  });

  describe("имена автора и исполнителя (BE-272)", () => {
    it("все списки отдают имя и фамилию", async () => {
      const assigneeId = await insertUser(db.pool);
      await repo.save(makeRequest(creatorId, { assigneeId }));

      const lists = [
        await repo.getPage(ALL),
        await repo.getActive(),
        await repo.getByType("IT", ALL),
        await repo.getByCreator(creatorId, ALL),
        await repo.getByAssignee(assigneeId, ALL),
      ];

      for (const list of lists) {
        expect(list.value![0]).toMatchObject({ creatorName: "Иван Петров", assigneeName: "Иван Петров" });
      }
    });

    it("без исполнителя и без учётки автора имён нет", async () => {
      await repo.save(makeRequest(creatorId));
      await db.pool.query("UPDATE requests SET creator_id = NULL");

      const [own] = (await repo.getPage(ALL)).value!;

      expect(own.creatorName).toBeUndefined();
      expect(own.assigneeName).toBeUndefined();
    });
  });
});
