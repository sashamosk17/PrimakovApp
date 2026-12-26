/**
 * BE-260: на сервере таблицы созданы старой схемой и отличаются от чистой базы.
 * Повторяем найденные отличия, применяем 056 и проверяем запросы, которые там падали.
 */
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { seedDemo } from "../../../src/infrastructure/database/demo/seedDemo";
import { PostgresAnnouncementRepository } from "../../../src/infrastructure/database/postgres/PostgresAnnouncementRepository";
import { PostgresCanteenMenuRepository } from "../../../src/infrastructure/database/postgres/PostgresCanteenMenuRepository";
import { PostgresStoryRepository } from "../../../src/infrastructure/database/postgres/PostgresStoryRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const MIGRATION = path.join(
  __dirname, "../../../src/infrastructure/database/migrations/056_AlignServerSchema.sql",
);
const applyMigration = async (db: PgTestDatabase): Promise<void> => {
  // Без файла тест проверяет саму поломку, а не ошибку чтения
  if (fs.existsSync(MIGRATION)) await db.pool.query(fs.readFileSync(MIGRATION, "utf-8"));
};

const SERVER_SCHEMA = `
  UPDATE announcements SET content = '' WHERE content IS NULL;
  ALTER TABLE announcements ALTER COLUMN content SET NOT NULL;
  UPDATE stories SET image_url = '' WHERE image_url IS NULL;
  DELETE FROM stories WHERE author_id IS NULL;
  ALTER TABLE stories ALTER COLUMN image_url SET NOT NULL, ALTER COLUMN author_id SET NOT NULL;

  CREATE TYPE meal_type AS ENUM ('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK');
  ALTER TABLE canteen_menu DROP CONSTRAINT IF EXISTS canteen_menu_meal_type_check;
  ALTER TABLE canteen_menu ALTER COLUMN meal_type TYPE meal_type USING meal_type::meal_type;
  ALTER TABLE menu_items ALTER COLUMN name TYPE varchar(200);
  CREATE VIEW todays_menu AS
    SELECT cm.id AS menu_id, cm.meal_type, mi.name FROM canteen_menu cm JOIN menu_items mi ON mi.menu_id = cm.id;

  ALTER TABLE story_views DROP CONSTRAINT story_views_pkey;
  ALTER TABLE story_views ADD COLUMN id uuid;
  UPDATE story_views SET id = gen_random_uuid();
  ALTER TABLE story_views ADD PRIMARY KEY (id);
`;

describeWithDb("Схема сервера после 056 (BE-260)", () => {
  let db: PgTestDatabase;
  let userId: string;
  let storyId: string;

  beforeAll(async () => {
    db = await createTestDatabase("server_drift");
    await db.pool.query(SERVER_SCHEMA);

    userId = randomUUID();
    storyId = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES ($1, 'be260@primakov.school', 'hash', 'Иван', 'Петров', 'STUDENT', NOW(), NOW())`,
      [userId],
    );
    await db.pool.query(
      `INSERT INTO stories (id, title, description, image_url, author_id, expires_at)
       VALUES ($1, 'BE-260', 'd', 'https://example.org/a.png', $2, '2100-01-01')`,
      [storyId, userId],
    );
    // Без уникального ключа повторные просмотры могли накопиться
    await db.pool.query(
      `INSERT INTO story_views (id, story_id, user_id, viewed_at)
       VALUES (gen_random_uuid(), $1, $2, '2026-10-02'), (gen_random_uuid(), $1, $2, '2026-10-01')`,
      [storyId, userId],
    );
    await applyMigration(db);
  }, 180_000);
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  it("оставляет один, самый ранний просмотр сторис на пользователя", async () => {
    const { rows } = await db.pool.query(
      "SELECT viewed_at = '2026-10-01'::timestamptz AS earliest FROM story_views WHERE story_id = $1", [storyId],
    );
    expect(rows).toEqual([{ earliest: true }]);
  });

  it("записывает просмотр сторис один раз", async () => {
    await db.pool.query("DELETE FROM story_views");
    const repo = new PostgresStoryRepository(db.pool);

    expect((await repo.markAsViewed(storyId, userId)).isSuccess).toBe(true);
    expect((await repo.markAsViewed(storyId, userId)).isSuccess).toBe(true);

    const { rows } = await db.pool.query("SELECT count(*)::int AS n FROM story_views");
    expect(rows[0].n).toBe(1);
  });

  it("сохраняет сторис без картинки и обезличивает автора", async () => {
    const id = randomUUID();
    const saved = await new PostgresStoryRepository(db.pool).save({
      id, title: "Без картинки", description: "d", author: userId, viewedBy: [], likedBy: [],
      createdAt: new Date("2026-10-01T09:00:00Z"), expiresAt: new Date("2100-01-01T00:00:00Z"),
    });

    expect(saved.isSuccess).toBe(true);
    await expect(db.pool.query("UPDATE stories SET author_id = NULL WHERE id = $1", [id])).resolves.toBeDefined();
  });

  it("сохраняет объявление без полного текста", async () => {
    const day = new Date("2026-10-01T09:00:00Z");
    const saved = await new PostgresAnnouncementRepository(db.pool).save({
      id: randomUUID(), title: "BE-260", description: "d", date: day, category: "NEWS", createdAt: day, authorId: userId,
    });
    expect(saved.isSuccess).toBe(true);
  });

  it("отдаёт меню на день по порядку и принимает название блюда до 255 знаков", async () => {
    const repo = new PostgresCanteenMenuRepository(db.pool);
    const date = new Date("2031-10-06T00:00:00Z");
    for (const mealType of ["LUNCH", "BREAKFAST"] as const) {
      const menuId = randomUUID();
      await db.pool.query("INSERT INTO canteen_menu (id, date, meal_type) VALUES ($1, '2031-10-06', $2)", [menuId, mealType]);
      await db.pool.query("INSERT INTO menu_items (id, menu_id, name) VALUES ($1, $2, $3)", [randomUUID(), menuId, "ж".repeat(255)]);
    }

    const menus = await repo.getByDate(date);

    expect(menus.isSuccess).toBe(true);
    expect(menus.value?.map((m) => m.mealType)).toEqual(["BREAKFAST", "LUNCH"]);
  });

  it("загружает демо-данные", async () => {
    await expect(seedDemo(db.pool, true, "2031-03-03")).resolves.toBeDefined();
  }, 60_000);

  it("применяется повторно без ошибок", async () => {
    await expect(applyMigration(db)).resolves.toBeUndefined();
  });
});
