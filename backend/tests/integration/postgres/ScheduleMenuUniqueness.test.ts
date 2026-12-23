/**
 * BE-171: одно расписание на класс и день, одно меню на день и приём пищи.
 * Миграция 045 объединяет накопленные дубли; параллельное создание даёт одну строку.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import { PostgresCanteenMenuRepository } from "../../../src/infrastructure/database/postgres/PostgresCanteenMenuRepository";
import { PostgresScheduleRepository } from "../../../src/infrastructure/database/postgres/PostgresScheduleRepository";
import { CreateScheduleUseCase } from "../../../src/application/admin/CreateScheduleUseCase";
import { AdminCreateOrUpdateMenuUseCase } from "../../../src/application/admin/canteen/AdminCreateOrUpdateMenuUseCase";
import { AdminCopyWeekMenuUseCase } from "../../../src/application/admin/canteen/AdminCopyWeekMenuUseCase";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const MIGRATION = join(__dirname, "../../../src/infrastructure/database/migrations/045_AddScheduleAndMenuUniqueness.sql");
const DAY = "2026-10-05";
const date = new Date(`${DAY}T00:00:00.000Z`);
const OLD = "2026-10-01T08:00:00Z";
const NEW = "2026-10-02T08:00:00Z";

describeWithDb("Уникальность расписаний и меню (Postgres, BE-171)", () => {
  let db: PgTestDatabase;
  let menus: PostgresCanteenMenuRepository;
  let schedules: PostgresScheduleRepository;

  beforeAll(async () => {
    db = await createTestDatabase("schedule_menu_unique");
    menus = new PostgresCanteenMenuRepository(db.pool);
    schedules = new PostgresScheduleRepository(db.pool);
  }, 180_000);
  beforeEach(() => db.truncateAll());
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  const count = async (table: "schedules" | "canteen_menu" | "menu_items" | "lessons" | "lessons_archive"): Promise<number> =>
    (await db.pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

  async function insertMenu(isActive: boolean | null, updatedAt = OLD, day = DAY, mealType = "LUNCH"): Promise<string> {
    const id = randomUUID();
    await db.pool.query(
      "INSERT INTO canteen_menu (id, date, meal_type, is_active, updated_at) VALUES ($1, $2, $3, $4, $5)",
      [id, day, mealType, isActive, updatedAt],
    );
    return id;
  }

  async function insertItem(menuId: string, name: string, order = 1, price = 100): Promise<string> {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO menu_items (id, menu_id, name, price, allergens, display_order, created_at)
       VALUES ($1, $2, $3, $4, ARRAY['молоко'], $5, '2026-01-01')`,
      [id, menuId, name, price, order],
    );
    return id;
  }

  describe("миграция 045", () => {
    /** Возвращает схему к состоянию до 045, чтобы завести дубли. */
    beforeEach(() =>
      db.pool.query("DROP INDEX IF EXISTS uq_schedules_group_date; DROP INDEX IF EXISTS uq_canteen_menu_date_meal"),
    );
    const migrate = () => db.pool.query(readFileSync(MIGRATION, "utf8"));

    async function insertSchedule(group: string, updatedAt: string, day = DAY): Promise<string> {
      const id = randomUUID();
      await db.pool.query("INSERT INTO schedules (id, group_id, date, updated_at) VALUES ($1, $2, $3, $4)", [id, group, day, updatedAt]);
      return id;
    }
    async function insertLesson(
      scheduleId: string,
      subject: string,
      start = "09:00",
      end = "09:45",
      homework: string | null = null,
    ): Promise<string> {
      const id = randomUUID();
      await db.pool.query(
        `INSERT INTO lessons (id, schedule_id, subject, start_time, end_time, room_number, room_building, floor, homework_description)
         VALUES ($1, $2, $3, $4, $5, '305', 'A', 3, $6)`,
        [id, scheduleId, subject, start, end, homework],
      );
      return id;
    }
    const lessonIds = async (scheduleId: string): Promise<string[]> =>
      (await db.pool.query("SELECT id FROM lessons WHERE schedule_id = $1 ORDER BY start_time", [scheduleId])).rows.map((r) => r.id);

    it("оставляет показываемое расписание, переносит уроки на свободное время и не задваивает одинаковые", async () => {
      const older = await insertSchedule("10А", OLD);
      const shown = await insertSchedule("10А", NEW);
      const other = await insertSchedule("10Б", OLD);
      const algebra = await insertLesson(shown, "Алгебра");
      const elsewhere = await insertLesson(other, "Алгебра");
      await insertLesson(older, "Алгебра");
      const adjacent = await insertLesson(older, "Физика", "09:45", "10:30");

      await migrate();

      const { rows } = await db.pool.query("SELECT id FROM schedules ORDER BY group_id");
      expect(rows.map((r) => r.id)).toEqual([shown, other]);
      expect(await lessonIds(shown)).toEqual([algebra, adjacent]);
      expect(await lessonIds(other)).toEqual([elsewhere]);
      expect(await count("lessons_archive")).toBe(0);
    });

    it("пересекающиеся уроки дублей уходят в архив, приоритет — у более свежего дубля", async () => {
      const oldest = await insertSchedule("10А", OLD);
      const shown = await insertSchedule("10А", NEW);
      const middle = await insertSchedule("10А", "2026-10-01T20:00:00Z");
      const algebra = await insertLesson(shown, "Алгебра");
      const substituted = await insertLesson(middle, "Алгебра", "09:00", "09:45", "§5");
      const partial = await insertLesson(oldest, "Химия", "09:30", "10:15");
      const late = await insertLesson(oldest, "История", "11:00", "11:45");
      const fresh = await insertLesson(middle, "Физика", "11:00", "11:45");
      const broken = await insertLesson(oldest, "Труд", "потом", "позже");

      await migrate();

      expect(await lessonIds(shown)).toEqual([algebra, fresh]);
      const { rows } = await db.pool.query(
        "SELECT id, kept_schedule_id, group_id, to_char(date, 'YYYY-MM-DD') AS day, lesson FROM lessons_archive",
      );
      expect(rows.map((r) => r.id).sort()).toEqual([substituted, partial, late, broken].sort());
      expect(rows.find((r) => r.id === substituted)).toMatchObject({
        kept_schedule_id: shown,
        group_id: "10А",
        day: DAY,
        lesson: { subject: "Алгебра", start_time: "09:00", homework_description: "§5" },
      });
    });

    it("старая схема: одинаковые уроки с разным room_floor не задваиваются", async () => {
      await db.pool.query("ALTER TABLE lessons ADD COLUMN room_floor INTEGER");
      try {
        const older = await insertSchedule("10А", OLD);
        const shown = await insertSchedule("10А", NEW);
        const kept = await insertLesson(shown, "Алгебра");
        const same = await insertLesson(older, "Алгебра");
        await db.pool.query("UPDATE lessons SET room_floor = 3 WHERE id = $1", [same]);

        await migrate();

        expect(await lessonIds(shown)).toEqual([kept]);
        expect(await count("lessons_archive")).toBe(0);
      } finally {
        await db.pool.query("ALTER TABLE lessons DROP COLUMN room_floor");
      }
    });

    it("старая схема с типом TIME: пересечения определяются так же", async () => {
      const alter = (type: string) =>
        db.pool.query(`ALTER TABLE lessons ALTER start_time TYPE ${type} USING start_time::${type}, ALTER end_time TYPE ${type} USING end_time::${type}`);
      await alter("TIME");
      try {
        const older = await insertSchedule("10А", OLD);
        const shown = await insertSchedule("10А", NEW);
        const kept = await insertLesson(shown, "Алгебра");
        const clash = await insertLesson(older, "Физика", "09:30", "10:15");
        const free = await insertLesson(older, "Химия", "10:15", "11:00");

        await migrate();

        expect(await lessonIds(shown)).toEqual([kept, free]);
        expect((await db.pool.query("SELECT id FROM lessons_archive")).rows).toEqual([{ id: clash }]);
      } finally {
        await db.truncateAll();
        await alter("VARCHAR(10)");
      }
    });

    it("объединяет видимые меню: блюда сохранены по порядку, одинаковые не задвоены", async () => {
      const shown = await insertMenu(true, NEW);
      const older = await insertMenu(true, OLD);
      await insertItem(shown, "Борщ", 1);
      await insertItem(shown, "Плов", 2);
      await insertItem(older, "Борщ", 2);
      await insertItem(older, "Борщ", 3, 150);
      await insertItem(older, "Кисель", 1);

      await migrate();

      const day = (await menus.getByDate(date)).value;
      expect(day.map((m) => m.id)).toEqual([shown]);
      expect(day[0].items.map((i) => [i.name, i.price])).toEqual([["Борщ", 100], ["Плов", 100], ["Кисель", 100], ["Борщ", 150]]);
    });

    it("скрытое меню рядом с видимым уходит в архив: его блюда не видны и не потеряны", async () => {
      const hidden = await insertMenu(false, NEW);
      const shown = await insertMenu(true, OLD);
      const unset = await insertMenu(null, NEW);
      await insertItem(hidden, "Черновик");
      await insertItem(shown, "Борщ");

      await migrate();

      const day = (await menus.getByDate(date)).value;
      expect(day.map((m) => m.id)).toEqual([shown]);
      expect(day[0].items.map((i) => i.name)).toEqual(["Борщ"]);
      expect(await count("canteen_menu")).toBe(1);
      const { rows } = await db.pool.query("SELECT id, kept_menu_id, items FROM canteen_menu_archive");
      expect(rows.map((r) => r.id).sort()).toEqual([hidden, unset].sort());
      const archived = rows.find((r) => r.id === hidden)!;
      expect(archived.kept_menu_id).toBe(shown);
      expect(archived.items).toEqual([expect.objectContaining({ name: "Черновик", price: 100, allergens: ["молоко"] })]);
    });

    it("только скрытые меню объединяются и остаются скрытыми", async () => {
      const first = await insertMenu(false, OLD);
      const last = await insertMenu(false, NEW);
      await insertItem(first, "Суп");
      await insertItem(last, "Чай");

      await migrate();

      const menu = (await menus.findById(last)).value!;
      expect(menu.isActive).toBe(false);
      expect(menu.items.map((i) => i.name)).toEqual(["Чай", "Суп"]);
      expect(await count("canteen_menu")).toBe(1);
    });

    it("ставит уникальные индексы вместо прежних и безопасна при повторе", async () => {
      await insertItem(await insertMenu(true), "Борщ");
      await insertLesson(await insertSchedule("10А", OLD), "Алгебра");

      await migrate();
      await migrate();

      expect([await count("menu_items"), await count("lessons")]).toEqual([1, 1]);
      const { rows } = await db.pool.query(
        `SELECT indexname, indexdef LIKE 'CREATE UNIQUE%' AS is_unique FROM pg_indexes
          WHERE indexname IN ('uq_schedules_group_date', 'uq_canteen_menu_date_meal', 'idx_schedules_group_date', 'idx_canteen_menu_date')
          ORDER BY indexname`,
      );
      expect(rows).toEqual([
        { indexname: "uq_canteen_menu_date_meal", is_unique: true },
        { indexname: "uq_schedules_group_date", is_unique: true },
      ]);
      await expect(insertMenu(false)).rejects.toThrow(/uq_canteen_menu_date_meal/);
      await expect(insertSchedule("10А", OLD)).rejects.toThrow(/uq_schedules_group_date/);
    });
  });

  it("параллельное создание расписания: все вызовы успешны, строка одна", async () => {
    const useCase = new CreateScheduleUseCase(schedules);

    const results = await Promise.all(Array.from({ length: 5 }, () => useCase.execute({ groupId: "10А", date: DAY })));

    expect(results.map((r) => r.isSuccess)).toEqual(Array(5).fill(true));
    expect(new Set(results.map((r) => r.value.id)).size).toBe(1);
    expect(await count("schedules")).toBe(1);
  });

  it("параллельное создание меню: все вызовы успешны, строка одна", async () => {
    const useCase = new AdminCreateOrUpdateMenuUseCase(menus);

    const results = await Promise.all(Array.from({ length: 5 }, () => useCase.execute({ date, mealType: "LUNCH" })));

    expect(results.map((r) => r.isSuccess)).toEqual(Array(5).fill(true));
    expect(new Set(results.map((r) => r.value.id)).size).toBe(1);
    expect(await count("canteen_menu")).toBe(1);
  });

  it("параллельные запросы меню с одним новым id: все вызовы успешны", async () => {
    const useCase = new AdminCreateOrUpdateMenuUseCase(menus);
    const id = randomUUID();

    const results = await Promise.all([1, 2, 3].map(() => useCase.execute({ id, date, mealType: "LUNCH" })));

    expect(results.map((r) => r.isSuccess && r.value.id)).toEqual([id, id, id]);
  });

  it("создание поверх скрытого меню включает ту же строку с её блюдами", async () => {
    const id = await insertMenu(false);
    await insertItem(id, "Борщ");

    const result = await new AdminCreateOrUpdateMenuUseCase(menus).execute({ date, mealType: "LUNCH" });

    expect(result.value).toMatchObject({ id, isActive: true, items: [{ name: "Борщ" }] });
    expect((await menus.getByDate(date)).value.map((m) => m.id)).toEqual([id]);
  });

  it("повторное создание и смена полей меню не переписывают блюда", async () => {
    const id = await insertMenu(true);
    const itemId = await insertItem(id, "Борщ");
    const useCase = new AdminCreateOrUpdateMenuUseCase(menus);

    expect((await useCase.execute({ date, mealType: "LUNCH", isActive: false })).value.isActive).toBe(false);
    expect((await useCase.execute({ id, date, mealType: "DINNER", isActive: true })).value.mealType).toBe("DINNER");

    // Удаление со вставкой заново поставило бы created_at = NOW() и стёрло бы добавленное параллельно
    const { rows } = await db.pool.query("SELECT id, to_char(created_at, 'YYYY-MM-DD') AS created FROM menu_items");
    expect(rows).toEqual([{ id: itemId, created: "2026-01-01" }]);
  });

  it("перенос меню на занятые дату и приём пищи — отказ с понятным текстом, данные прежние", async () => {
    const id = await insertMenu(true);
    await insertMenu(false, OLD, DAY, "DINNER");

    const result = await new AdminCreateOrUpdateMenuUseCase(menus).execute({ id, date, mealType: "DINNER" });

    expect(result.error).toBe("Menu for this date and meal type already exists");
    expect((await menus.findById(id)).value!.mealType).toBe("LUNCH");
  });

  it("копирование недели пропускает приём пищи, занятый скрытым меню", async () => {
    await insertItem(await insertMenu(true), "Борщ");
    await insertMenu(false, OLD, "2026-10-12");

    const result = await new AdminCopyWeekMenuUseCase(menus).execute({
      fromWeekStart: date,
      toWeekStart: new Date("2026-10-12T00:00:00.000Z"),
    });

    expect(result.value).toEqual({ copiedMenusCount: 0, copiedItemsCount: 0, skippedMenusCount: 1 });
  });
});
