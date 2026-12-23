/**
 * Миграция 051 (BE-184): внешние ссылки и прочие недопустимые фото профиля стираются.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import { isAllowedAvatarUrl, MAX_AVATAR_URL_LENGTH } from "../../../src/domain/validation/userSchemas";
import { avatarOfLength, avatarUrl } from "../../helpers/avatars";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const MIGRATION = join(__dirname, "../../../src/infrastructure/database/migrations/051_RemoveExternalAvatars.sql");
const JPEG = "data:image/jpeg;base64,";

const KEPT = [
  avatarUrl("png"),
  avatarUrl("webp"),
  avatarUrl("gif"),
  avatarOfLength(MAX_AVATAR_URL_LENGTH - 1),
];
const REMOVED = [
  "https://images.unsplash.com/photo-1?w=400",
  "http://example.com/a.png",
  "/uploads/a.png",
  "data:image/svg+xml;base64,PHN2Zy8+",
  "data:image/png,AAAA",
  "data:image/png;base64,",
  "data:image/png;base64,AAAAA",
  "data:image/png;base64,AAAA\n",
  "data:image/png;base64,AAAA\nhttps://example.com",
  JPEG.padEnd(MAX_AVATAR_URL_LENGTH + 3, "A"),
];

describeWithDb("Миграция 051: внешние фото профиля (Postgres)", () => {
  let db: PgTestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase("avatar_cleanup");
  }, 180_000);
  beforeEach(() => db.truncateAll());
  afterAll(() => db?.drop(), 180_000);

  const insertUser = async (photo: string | null) => {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, avatar_url, created_at, updated_at)
       VALUES ($1, $2, 'x', 'Иван', 'Петров', 'STUDENT', $3, '2026-09-01', '2026-09-01')`,
      [id, `${id}@primakov.school`, photo]
    );
    return id;
  };

  it("оставляет ровно то, что принимает API; повторный запуск и картинки сторис не затронуты", async () => {
    const expected = new Map<string, string | null>();
    for (const url of KEPT) expected.set(await insertUser(url), url);
    for (const url of [...REMOVED, null]) expected.set(await insertUser(url), null);
    const [authorId] = expected.keys();
    await db.pool.query(
      `INSERT INTO stories (id, title, description, image_url, author_id, created_at, expires_at)
       VALUES ($1, 'Т', 'О', 'https://example.com/story.png', $2, '2026-09-01', '2026-12-31')`,
      [randomUUID(), authorId]
    );
    const sql = readFileSync(MIGRATION, "utf8");

    await db.pool.query(sql);
    await db.pool.query(sql);

    const { rows } = await db.pool.query("SELECT id, avatar_url FROM users");
    expect(new Map(rows.map((r) => [r.id, r.avatar_url]))).toEqual(expected);
    const stories = await db.pool.query("SELECT image_url FROM stories");
    expect(stories.rows).toEqual([{ image_url: "https://example.com/story.png" }]);
  });

  // Содержимое картинки миграция не проверяет, это делает только API (BE-255)
  it("миграция оставляет принятое API и стирает отклонённое", () => {
    expect(KEPT.every(isAllowedAvatarUrl)).toBe(true);
    expect(REMOVED.filter((url) => url.length <= MAX_AVATAR_URL_LENGTH).some(isAllowedAvatarUrl)).toBe(false);
  });
});
