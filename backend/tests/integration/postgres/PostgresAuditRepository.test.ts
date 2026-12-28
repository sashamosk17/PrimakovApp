/**
 * SQL PostgresAuditRepository на настоящем Postgres (BE-43i).
 * Каждый публичный метод вызывается на реальной БД. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { PostgresAuditRepository } from "../../../src/infrastructure/database/postgres/PostgresAuditRepository";
import { AuditLogEntry } from "../../../src/domain/repositories/IAuditRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

type NewEntry = Omit<AuditLogEntry, "id" | "createdAt">;

const day = (n: number): Date => new Date(Date.UTC(2026, 9, n, 12));

describeWithDb("PostgresAuditRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresAuditRepository;
  let userId: string;

  beforeAll(async () => {
    db = await createTestDatabase("audit_repo");
    repo = new PostgresAuditRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    userId = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES ($1, 'admin@example.org', 'hash', 'Иван', 'Петров', 'ADMIN', NOW(), NOW())`,
      [userId],
    );
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  /** Пишет запись и при необходимости переносит её на заданное время. */
  const record = async (fields: Partial<NewEntry> = {}, createdAt?: Date): Promise<AuditLogEntry> => {
    const result = await repo.record({ userId, action: "UPDATE", entity: "USER", ...fields });
    expect(result.isSuccess).toBe(true);
    const entry = result.value!;
    if (createdAt) {
      await db.pool.query("UPDATE audit_logs SET created_at = $2 WHERE id = $1", [entry.id, createdAt]);
    }
    return entry;
  };

  const ids = async (options: Parameters<PostgresAuditRepository["getRecent"]>[0] = {}) =>
    (await repo.getRecent(options)).value!.map((e) => e.id);

  it("record сохраняет все поля, getRecent добавляет email и имя автора", async () => {
    const saved = await record({
      entityId: "user-7",
      details: { field: "role", nested: [1, 2] },
      ipAddress: "10.0.0.1",
      userEmail: "admin@example.org",
    });

    expect(saved).toMatchObject({ userId, userEmail: "admin@example.org", entityId: "user-7" });
    expect(saved.createdAt).toBeInstanceOf(Date);
    expect((await repo.getRecent()).value).toEqual([
      { ...saved, userEmail: "admin@example.org", userName: "Иван Петров" },
    ]);
  });

  it("record без автора и необязательных полей пишет NULL", async () => {
    await record({ userId: null });

    const [entry] = (await repo.getRecent()).value!;

    expect(entry).toMatchObject({ userId: null, entityId: null, details: null, ipAddress: null });
    expect(entry.userEmail).toBeUndefined();
  });

  it("getRecent: новые первыми, фильтры по entity, action и userId", async () => {
    const first = await record({ entity: "GRADE" }, day(1));
    const second = await record({ action: "DELETE" }, day(2));
    const third = await record({ userId: null }, day(3));

    expect(await ids()).toEqual([third.id, second.id, first.id]);
    expect(await ids({ entity: "GRADE" })).toEqual([first.id]);
    expect(await ids({ action: "DELETE" })).toEqual([second.id]);
    expect(await ids({ userId })).toEqual([second.id, first.id]);
    expect(await ids({ userId, entity: "USER", action: "DELETE" })).toEqual([second.id]);
  });

  it("getRecent и count одинаково фильтруют по датам, границы включены", async () => {
    await record({}, day(1));
    const second = await record({}, day(2));
    const third = await record({}, day(3));
    await record({}, day(4));
    const range = { fromDate: day(2), toDate: day(3) };

    expect(await ids(range)).toEqual([third.id, second.id]);
    expect((await repo.count(range)).value).toBe(2);
  });

  it("getRecent: limit и offset, по умолчанию 50, не больше 200", async () => {
    await db.pool.query(
      `INSERT INTO audit_logs (action, entity, entity_id, created_at)
       SELECT 'UPDATE', 'USER', n::text, TIMESTAMPTZ '2026-10-01' + n * INTERVAL '1 second'
       FROM generate_series(1, 201) AS n`,
    );
    const entityIds = async (options: { limit?: number; offset?: number }) =>
      (await repo.getRecent(options)).value!.map((e) => e.entityId);

    expect(await entityIds({ limit: 2, offset: 1 })).toEqual(["200", "199"]);
    expect(await entityIds({})).toHaveLength(50);
    expect(await entityIds({ limit: 1000 })).toHaveLength(200);
    expect(await entityIds({ limit: -5, offset: -5 })).toEqual(["201"]);
  });

  it("getRecent: при равном времени порядок по id убыванию, страницы не пересекаются (BE-111)", async () => {
    const sameTime = day(5);
    const saved = await Promise.all([1, 2, 3, 4, 5].map(() => record({}, sameTime)));
    const expected = saved.map((e) => e.id).sort().reverse();

    const pages = [
      await ids({ limit: 2, offset: 0 }),
      await ids({ limit: 2, offset: 2 }),
      await ids({ limit: 2, offset: 4 }),
    ];

    expect(pages.flat()).toEqual(expected);
  });

  it("count считает все подходящие записи независимо от limit и offset", async () => {
    await record({ entity: "GRADE" });
    await record({ action: "DELETE" });
    await record({ userId: null });

    expect((await repo.count()).value).toBe(3);
    expect((await repo.count({ limit: 1, offset: 2 })).value).toBe(3);
    expect((await repo.count({ entity: "GRADE" })).value).toBe(1);
    expect((await repo.count({ action: "DELETE" })).value).toBe(1);
    expect((await repo.count({ userId })).value).toBe(2);
  });

  it("deleteOlderThan удаляет только строго более старые и возвращает их число", async () => {
    await record({}, day(1));
    const boundary = await record({}, day(2));
    const newer = await record({}, day(3));

    expect((await repo.deleteOlderThan(day(2))).value).toBe(1);

    expect(await ids()).toEqual([newer.id, boundary.id]);
  });

  it("getEntityIdsSince: id без повторов по действию, начиная с границы включительно", async () => {
    await record({ action: "VIOLATION", entityId: "old" }, day(1));
    await record({ action: "VIOLATION", entityId: "s-1" }, day(2));
    await record({ action: "VIOLATION", entityId: "s-1" }, day(3));
    await record({ action: "VIOLATION", entityId: "s-2" }, day(3));
    await record({ action: "VIOLATION" }, day(3));
    await record({ action: "OTHER", entityId: "s-3" }, day(3));

    const result = await repo.getEntityIdsSince("VIOLATION", day(2));

    expect([...result.value!].sort()).toEqual(["s-1", "s-2"]);
  });

  it("ошибки БД возвращаются как fail", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    const unknownAuthor = await repo.record({ userId: randomUUID(), action: "X", entity: "Y" });
    expect(unknownAuthor.isFailure).toBe(true);
    expect((await repo.getRecent({ userId: "abc" })).isFailure).toBe(true);
    expect((await repo.count({ userId: "abc" })).isFailure).toBe(true);

    jest.spyOn(db.pool, "query").mockImplementation(() => {
      throw new Error("db down");
    });
    expect((await repo.deleteOlderThan(day(1))).isFailure).toBe(true);
    expect((await repo.getEntityIdsSince("X", day(1))).isFailure).toBe(true);
  });
});

describeWithDb("PostgresAuditRepository: имена объектов и фильтры (BE-288)", () => {
  let db: PgTestDatabase;
  let repo: PostgresAuditRepository;
  const admin = randomUUID();
  const student = randomUUID();
  const requestId = randomUUID();
  const departure = randomUUID();

  beforeAll(async () => {
    db = await createTestDatabase("audit_subjects");
    repo = new PostgresAuditRepository(db.pool);
    for (const [id, email, first, last, role] of [
      [admin, "admin@example.org", "Анна", "Смирнова", "ADMIN"],
      [student, "s@example.org", "Пётр", "Иванов", "STUDENT"],
    ]) {
      await db.pool.query(
        `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
         VALUES ($1, $2, 'hash', $3, $4, $5, NOW(), NOW())`,
        [id, email, first, last, role],
      );
    }
    await db.pool.query(
      `INSERT INTO requests (id, type, title, description, creator_id) VALUES ($1, 'IT', 'Проектор', 'Не включается', $2)`,
      [requestId, admin],
    );
    await db.pool.query(
      `INSERT INTO boarding_departure_marks (id, student_id, group_name, departed, marked_by, marked_at)
       VALUES ($1, $2, '10-А', true, $3, NOW())`,
      [departure, student, admin],
    );
    await repo.record({ userId: admin, action: "UPDATE_REQUEST", entity: "REQUEST", entityId: requestId });
    await repo.record({ userId: null, action: "SLA_BREACH_DETECTED", entity: "REQUEST", entityId: requestId });
  }, 180_000);
  afterAll(() => db?.drop(), 180_000);

  it("находит объекты по id из разных таблиц; не-UUID и пропавшие пропускает", async () => {
    const result = await repo.getSubjects([requestId, departure, student, "[invalid]", randomUUID()]);

    expect(result.value).toEqual({
      [requestId]: { kind: "REQUEST", title: "Проектор", detail: "Не включается" },
      [departure]: { kind: "DEPARTURE", title: "Пётр Иванов" },
      [student]: { kind: "USER", title: "Пётр Иванов" },
    });
  });

  it("перечисляет авторов и действия журнала", async () => {
    expect((await repo.getFilterOptions()).value).toEqual({
      actors: [{ id: admin, name: "Анна Смирнова" }],
      actions: ["SLA_BREACH_DETECTED", "UPDATE_REQUEST"],
    });
  });

  it("beforeDate не включает саму границу", async () => {
    const [latest] = (await repo.getRecent({ limit: 1 })).value!;

    expect((await repo.count({ beforeDate: latest.createdAt })).value).toBeLessThan(2);
  });
});
