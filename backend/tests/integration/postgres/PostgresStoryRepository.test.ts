/**
 * SQL PostgresStoryRepository на настоящем Postgres (BE-43h).
 * Каждый публичный метод вызывается на реальной БД. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { Pool } from "pg";
import { PostgresStoryRepository } from "../../../src/infrastructure/database/postgres/PostgresStoryRepository";
import { Story } from "../../../src/domain/entities/Story";
import { STORY_NOT_FOUND } from "../../../src/domain/repositories/IStoryRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

async function insertUser(pool: Pool): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
     VALUES ($1, $2, 'hash', 'Иван', 'Петров', 'STUDENT', NOW(), NOW())`,
    [id, `${id}@primakov.school`],
  );
  return id;
}

// Даты заведомо в прошлом и будущем: запросы сравнивают expires_at с NOW() базы.
const PAST = new Date("2000-01-01T00:00:00.000Z");
const FUTURE = new Date("2100-01-01T00:00:00.000Z");

describeWithDb("PostgresStoryRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresStoryRepository;
  let authorId: string;

  function makeStory(fields: Partial<Story> = {}): Story {
    return {
      id: randomUUID(),
      title: "Олимпиада",
      description: "Поздравляем",
      createdAt: new Date("2026-10-01T09:00:00.000Z"),
      expiresAt: FUTURE,
      viewedBy: [],
      likedBy: [],
      author: authorId,
      ...fields,
    };
  }

  beforeAll(async () => {
    db = await createTestDatabase("story_repo");
    repo = new PostgresStoryRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    authorId = await insertUser(db.pool);
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  const save = async (story: Story): Promise<Story> => {
    expect((await repo.save(story)).isSuccess).toBe(true);
    return story;
  };

  it("сохраняет и читает все поля вместе с просмотрами", async () => {
    const viewer = await insertUser(db.pool);
    const story = await save(
      makeStory({
        imageUrl: "https://example.org/a.png",
        videoUrl: "https://example.org/a.mp4",
        musicUrl: "https://example.org/a.mp3",
        linkUrl: "https://example.org",
        linkText: "Подробнее",
        viewedBy: [viewer],
      }),
    );

    expect((await repo.getById(story.id)).value).toEqual(story);
  });

  it("getAll: только действующие, новые первыми", async () => {
    const older = await save(makeStory());
    const newer = await save(makeStory({ createdAt: new Date("2026-10-02T09:00:00.000Z") }));
    const expired = await save(makeStory({ expiresAt: PAST }));

    const stories = (await repo.getAll()).value;

    expect(stories.map((s) => s.id)).toEqual([newer.id, older.id]);
    expect(stories[0].viewedBy).toEqual([]);
    expect((await repo.getById(expired.id)).value?.id).toBe(expired.id);
  });

  it("save существующей сторис обновляет поля и не трогает просмотры, даже сделанные после чтения (BE-160)", async () => {
    const [first, second] = [await insertUser(db.pool), await insertUser(db.pool)];
    const story = await save(makeStory({ viewedBy: [first] }));
    const views = () => db.pool.query("SELECT user_id, viewed_at FROM story_views ORDER BY user_id");

    const snapshot = (await repo.getById(story.id)).value!;
    await repo.markAsViewed(story.id, second);
    const before = (await views()).rows;
    await save({ ...snapshot, title: "Итоги" });

    const updated = (await repo.getById(story.id)).value;
    expect(updated?.title).toBe("Итоги");
    expect([...updated!.viewedBy].sort()).toEqual([first, second].sort());
    expect((await views()).rows).toEqual(before);
  });

  it("музыка добавляется к существующей сторис и убирается (BE-266)", async () => {
    const story = await save(makeStory());

    for (const musicUrl of ["https://example.org/a.mp3", undefined]) {
      await save({ ...story, musicUrl });
      expect((await repo.getAll()).value[0].musicUrl ?? undefined).toBe(musicUrl);
    }
  });

  it("markAsViewed добавляет просмотр один раз", async () => {
    const story = await save(makeStory());

    expect((await repo.markAsViewed(story.id, authorId)).isSuccess).toBe(true);
    expect((await repo.markAsViewed(story.id, authorId)).isSuccess).toBe(true);

    expect((await repo.getById(story.id)).value?.viewedBy).toEqual([authorId]);
  });

  it("markAsViewed удалённой и неизвестной → STORY_NOT_FOUND, просмотр не пишется (BE-216)", async () => {
    const story = await save(makeStory());
    await repo.delete(story.id);

    expect((await repo.markAsViewed(story.id, authorId)).error).toBe(STORY_NOT_FOUND);
    expect((await repo.markAsViewed(randomUUID(), authorId)).error).toBe(STORY_NOT_FOUND);

    expect((await rawState(story.id)).views).toEqual([]);
  });

  it("лайк ставится один раз и снимается, просмотры не множит (BE-265)", async () => {
    const [first, second] = [await insertUser(db.pool), await insertUser(db.pool)];
    const story = await save(makeStory({ viewedBy: [first, second] }));

    for (const userId of [first, first, second]) {
      expect((await repo.setLike(story.id, userId, true)).isSuccess).toBe(true);
    }
    const liked = (await repo.getAll()).value[0];
    expect([...liked.likedBy].sort()).toEqual([first, second].sort());
    expect([...liked.viewedBy].sort()).toEqual([first, second].sort());

    for (let i = 0; i < 2; i++) expect((await repo.setLike(story.id, first, false)).isSuccess).toBe(true);
    await save({ ...story, title: "Правка" });
    expect((await repo.getById(story.id)).value).toMatchObject({ title: "Правка", likedBy: [second] });
  });

  it("getLikes: имя, роль и класс, новые первыми; удалённая учётка не видна и не считается (BE-265)", async () => {
    const [first, second, gone] = [await insertUser(db.pool), await insertUser(db.pool), await insertUser(db.pool)];
    await db.pool.query("UPDATE users SET group_name = '10-А' WHERE id = $1", [first]);
    const story = await save(makeStory());
    const other = await save(makeStory());
    for (const userId of [first, second, gone]) await repo.setLike(story.id, userId, true);
    await repo.setLike(other.id, gone, true);
    await db.pool.query("UPDATE story_likes SET liked_at = '2026-10-01T09:00:00Z' WHERE user_id = $1", [first]);
    await db.pool.query("UPDATE story_likes SET liked_at = '2026-10-02T09:00:00Z' WHERE user_id = $1", [second]);
    await db.pool.query("UPDATE users SET deleted_at = NOW() WHERE id = $1", [gone]);

    const person = { firstName: "Иван", lastName: "Петров", role: "STUDENT" };
    expect((await repo.getLikes(story.id)).value).toEqual([
      { ...person, userId: second, likedAt: new Date("2026-10-02T09:00:00Z") },
      { ...person, userId: first, groupName: "10-А", likedAt: new Date("2026-10-01T09:00:00Z") },
    ]);
    expect((await repo.getById(story.id)).value?.likedBy).toHaveLength(2);

    await db.pool.query("DELETE FROM users WHERE id = $1", [gone]);
    const { rows } = await db.pool.query("SELECT count(*)::int AS n FROM story_likes");
    expect(rows[0].n).toBe(2);
  });

  it("setLike удалённой и неизвестной → STORY_NOT_FOUND, лайк не пишется (BE-265)", async () => {
    const story = await save(makeStory());
    await repo.delete(story.id);

    expect((await repo.setLike(story.id, authorId, true)).error).toBe(STORY_NOT_FOUND);
    expect((await repo.setLike(randomUUID(), authorId, true)).error).toBe(STORY_NOT_FOUND);

    expect((await db.pool.query("SELECT 1 FROM story_likes")).rows).toEqual([]);
  });

  it("delete скрывает сторис, не стирая строку", async () => {
    const story = await save(makeStory());

    expect((await repo.delete(story.id)).isSuccess).toBe(true);

    expect((await repo.getById(story.id)).value).toBeNull();
    expect((await repo.getAll()).value).toEqual([]);
    const { rows } = await db.pool.query("SELECT deleted_at FROM stories");
    expect(rows[0].deleted_at).toBeInstanceOf(Date);
  });

  it("delete повторно и неизвестной → false, deleted_at не меняется (BE-161)", async () => {
    const story = await save(makeStory());
    const deletedAt = async () => (await db.pool.query("SELECT deleted_at FROM stories")).rows[0].deleted_at;

    expect((await repo.delete(story.id)).value).toBe(true);
    const first = await deletedAt();

    expect((await repo.delete(story.id)).value).toBe(false);
    expect((await repo.delete(randomUUID())).value).toBe(false);
    expect(await deletedAt()).toEqual(first);
  });

  /** Строка сторис целиком и её просмотры. */
  const rawState = async (id: string) => ({
    story: (await db.pool.query("SELECT * FROM stories WHERE id = $1", [id])).rows,
    views: (await db.pool.query("SELECT * FROM story_views WHERE story_id = $1 ORDER BY user_id", [id])).rows,
  });

  it("save удалённой сторис → STORY_NOT_FOUND, строка и просмотры не меняются (BE-179)", async () => {
    const [viewer, late] = [await insertUser(db.pool), await insertUser(db.pool)];
    const story = await save(makeStory({ viewedBy: [viewer] }));
    await repo.delete(story.id);
    const before = await rawState(story.id);

    const result = await repo.save({ ...story, title: "Правка", expiresAt: PAST, viewedBy: [viewer, late] });

    expect(result.error).toBe(STORY_NOT_FOUND);
    expect(await rawState(story.id)).toEqual(before);
    expect(db.pool.idleCount).toBe(db.pool.totalCount);
  });

  it.each([
    ["save", async (story: Story) => (await repo.save({ ...story, title: "Правка" })).error, STORY_NOT_FOUND],
    ["delete", async (story: Story) => (await repo.delete(story.id)).value, false],
    ["markAsViewed", async (story: Story) => (await repo.markAsViewed(story.id, authorId)).error, STORY_NOT_FOUND],
    ["setLike", async (story: Story) => (await repo.setLike(story.id, authorId, true)).error, STORY_NOT_FOUND],
  ] as const)("%s ждёт параллельное удаление и не меняет удалённую сторис (BE-179, BE-216)", async (_name, act, expected) => {
    const story = await save(makeStory());
    const rival = await db.pool.connect();
    try {
      await rival.query("BEGIN");
      await rival.query("UPDATE stories SET deleted_at = '2026-10-02T09:00:00Z' WHERE id = $1", [story.id]);
      const pending = act(story);
      await waitForLock();
      await rival.query("COMMIT");

      expect(await pending).toBe(expected);
    } finally {
      rival.release();
    }
    const state = await rawState(story.id);
    expect(state.views).toEqual([]);
    const [row] = state.story;
    expect(row.title).toBe(story.title);
    expect(row.deleted_at).toEqual(new Date("2026-10-02T09:00:00Z"));
  });

  /** Ждёт, пока другой запрос этой БД упрётся в блокировку строки. */
  async function waitForLock(): Promise<void> {
    for (let attempt = 0; attempt < 200; attempt++) {
      const { rows } = await db.pool.query(
        "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
      );
      if (rows.length > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error("Запрос не дождался блокировки");
  }

  it("save откатывается целиком при неизвестном зрителе и возвращает соединение", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const story = makeStory({ viewedBy: [randomUUID()] });

    expect((await repo.save(story)).isFailure).toBe(true);

    expect((await repo.getById(story.id)).value).toBeNull();
    expect(db.pool.idleCount).toBe(db.pool.totalCount);
  });

  it("ошибки БД возвращаются как fail", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    expect((await repo.getById("abc")).value).toBeNull(); // не-UUID — «не найдено», а не сбой (BE-143)
    expect((await repo.delete("abc")).isFailure).toBe(true);
    expect((await repo.markAsViewed("abc", authorId)).isFailure).toBe(true);
    expect((await repo.setLike("abc", authorId, true)).isFailure).toBe(true);
    expect((await repo.setLike("abc", authorId, false)).isFailure).toBe(true);
    expect((await repo.getLikes("abc")).isFailure).toBe(true);

    jest.spyOn(db.pool, "query").mockImplementation(() => {
      throw new Error("db down");
    });
    expect((await repo.getAll()).isFailure).toBe(true);
    expect((await repo.getById(randomUUID())).isFailure).toBe(true);
  });
});
