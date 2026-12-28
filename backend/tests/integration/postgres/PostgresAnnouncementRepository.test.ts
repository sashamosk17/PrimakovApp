/**
 * SQL PostgresAnnouncementRepository на настоящем Postgres (BE-43i).
 * Каждый публичный метод вызывается на реальной БД. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { PostgresAnnouncementRepository } from "../../../src/infrastructure/database/postgres/PostgresAnnouncementRepository";
import { Announcement } from "../../../src/domain/entities/Announcement";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const day = (n: number): Date => new Date(Date.UTC(2026, 9, n, 9));

describeWithDb("PostgresAnnouncementRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresAnnouncementRepository;
  let authorId: string;

  function makeAnnouncement(fields: Partial<Announcement> = {}): Announcement {
    return {
      id: randomUUID(),
      title: "Олимпиада",
      description: "Коротко",
      content: "Полный текст",
      imageUrl: "https://example.org/a.png",
      date: day(1),
      category: "NEWS",
      createdAt: day(1),
      authorId,
      ...fields,
    };
  }

  beforeAll(async () => {
    db = await createTestDatabase("announcement_repo");
    repo = new PostgresAnnouncementRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    authorId = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES ($1, 'admin@example.org', 'hash', 'Иван', 'Петров', 'ADMIN', NOW(), NOW())`,
      [authorId],
    );
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  it("сохраняет, обновляет и стирает английские заголовок и текст", async () => {
    const saved = await save(makeAnnouncement({ titleEn: "Olympiad", contentEn: "Full text" }));
    expect((await repo.getById(saved.id)).value).toMatchObject({ titleEn: "Olympiad", contentEn: "Full text" });

    await save({ ...saved, titleEn: undefined, contentEn: undefined });
    const cleared = (await repo.getById(saved.id)).value!;
    expect(cleared.titleEn).toBeUndefined();
    expect(cleared.contentEn).toBeUndefined();
  });

  const save = async (announcement: Announcement): Promise<Announcement> => {
    expect((await repo.save(announcement)).isSuccess).toBe(true);
    return announcement;
  };

  it("save и getById сохраняют все поля", async () => {
    const announcement = await save(makeAnnouncement());

    expect((await repo.getById(announcement.id)).value).toEqual(announcement);
  });

  it("аудитория и срок сохраняются, правятся и снимаются (BE-275)", async () => {
    const targeted = await save(makeAnnouncement({
      audienceRoles: ["TEACHER"], audienceClasses: ["10-А"], expiresOn: "2026-12-30",
    }));
    expect((await repo.getById(targeted.id)).value).toEqual(targeted);

    await save({ ...targeted, audienceRoles: [], audienceClasses: [], expiresOn: undefined });

    const cleared = (await repo.getById(targeted.id)).value!;
    expect([cleared.audienceRoles, cleared.audienceClasses, cleared.expiresOn]).toEqual([undefined, undefined, undefined]);
  });

  it("без content отдаёт description, без картинки — пустое значение", async () => {
    const { id } = await save(makeAnnouncement({ content: undefined, imageUrl: undefined }));

    expect((await repo.getById(id)).value).toMatchObject({ content: "Коротко", imageUrl: null });
  });

  it("save существующего объявления обновляет поля, но не дату создания", async () => {
    const announcement = await save(makeAnnouncement());
    const changed: Announcement = {
      ...announcement,
      title: "Итоги",
      description: "Новое описание",
      content: "Новый текст",
      imageUrl: "https://example.org/b.png",
      date: day(5),
      category: "EVENT",
    };

    await save({ ...changed, createdAt: day(9) });

    expect((await repo.getById(announcement.id)).value).toEqual(changed);
    expect((await repo.getAll()).value).toHaveLength(1);
  });

  it("getById несуществующего объявления возвращает null", async () => {
    const result = await repo.getById(randomUUID());

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBeNull();
  });

  it("getAll и getByCategory: по дате, затем по времени создания, новые первыми", async () => {
    const old = await save(makeAnnouncement({ date: day(1) }));
    const early = await save(makeAnnouncement({ date: day(3), createdAt: day(1) }));
    const late = await save(makeAnnouncement({ date: day(3), createdAt: day(2) }));
    const event = await save(makeAnnouncement({ date: day(2), category: "EVENT" }));
    const idsOf = (list: Announcement[] | undefined) => list!.map((a) => a.id);

    expect(idsOf((await repo.getAll()).value)).toEqual([late.id, early.id, event.id, old.id]);
    expect(idsOf((await repo.getByCategory("NEWS")).value)).toEqual([late.id, early.id, old.id]);
    expect((await repo.getByCategory("MAINTENANCE")).value).toEqual([]);
  });

  it("delete скрывает объявление из всех чтений, строка остаётся с deleted_at (BE-110)", async () => {
    const kept = await save(makeAnnouncement());
    const removed = await save(makeAnnouncement({ date: day(2) }));

    expect((await repo.delete(removed.id)).isSuccess).toBe(true);

    expect((await repo.getById(removed.id)).value).toBeNull();
    expect((await repo.getAll()).value!.map((a) => a.id)).toEqual([kept.id]);
    expect((await repo.getByCategory("NEWS")).value!.map((a) => a.id)).toEqual([kept.id]);
    const { rows } = await db.pool.query("SELECT deleted_at FROM announcements WHERE id = $1", [removed.id]);
    expect(rows[0].deleted_at).toBeInstanceOf(Date);
  });

  it("повторный delete и delete несуществующего — успех, дата удаления не меняется", async () => {
    const removed = await save(makeAnnouncement());
    await repo.delete(removed.id);
    const before = await db.pool.query("SELECT deleted_at FROM announcements WHERE id = $1", [removed.id]);

    expect((await repo.delete(removed.id)).isSuccess).toBe(true);
    expect((await repo.delete(randomUUID())).isSuccess).toBe(true);

    const after = await db.pool.query("SELECT deleted_at FROM announcements WHERE id = $1", [removed.id]);
    expect(after.rows[0].deleted_at).toEqual(before.rows[0].deleted_at);
  });

  it("ошибки БД возвращаются как fail", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    expect((await repo.getById("abc")).isFailure).toBe(true);
    expect((await repo.save(makeAnnouncement({ authorId: randomUUID() }))).isFailure).toBe(true);

    const fail = async (): Promise<never> => {
      throw new Error("db down");
    };
    jest.spyOn(db.pool, "query").mockImplementation(fail);
    jest.spyOn(db.pool, "connect").mockImplementation(fail);
    expect((await repo.getAll()).isFailure).toBe(true);
    expect((await repo.getByCategory("NEWS")).isFailure).toBe(true);
    expect((await repo.delete(randomUUID())).isFailure).toBe(true);
  });
});
