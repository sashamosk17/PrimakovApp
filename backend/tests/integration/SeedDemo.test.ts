/**
 * Демо-скрипт (BE-07a) на чистой БД. Нужен живой Postgres: MIGRATION_TEST_DATABASE_URL,
 * как в MigrationsCleanDatabase.test.ts. Без переменной тесты пропускаются.
 * Каждый тест получает свою копию эталонной БД, поэтому порядок тестов не важен (BE-178).
 */
import fs from "fs";
import path from "path";
import { Pool } from "pg";
import {
  DEMO_ACCOUNTS,
  DEMO_EMAIL_TAKEN,
  DEMO_MODE_REQUIRED,
  DEMO_PASSWORD,
  DISABLED_DEMO_PASSWORD_HASH,
  seedDemo,
} from "../../src/infrastructure/database/demo/seedDemo";
import { PostgresUserRepository } from "../../src/infrastructure/database/postgres/PostgresUserRepository";
import { PostgresSessionRepository } from "../../src/infrastructure/database/postgres/PostgresSessionRepository";
import { AuthService } from "../../src/domain/services/AuthService";
import { ResolveLessonRoomsUseCase } from "../../src/application/schedule/ResolveLessonRoomsUseCase";
import { PostgresRoomRepository } from "../../src/infrastructure/database/postgres/PostgresRoomRepository";

const migrationsDir = path.join(__dirname, "../../src/infrastructure/database/migrations");
const adminUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const describeWithDb = adminUrl ? describe : describe.skip;
// При параллельном прогоне DROP DATABASE ждёт до ~10 с, поэтому базы создаются и удаляются
// только в хуках со своим таймаутом, а не в теле теста (BE-235)
const DB_HOOK_TIMEOUT_MS = 180_000;

async function createDatabase(admin: Pool, dbName: string, template?: string): Promise<Pool> {
  await admin.query(`CREATE DATABASE ${dbName}${template ? ` TEMPLATE ${template}` : ""}`);
  const url = new URL(adminUrl!);
  url.pathname = `/${dbName}`;
  return new Pool({ connectionString: url.toString() });
}

describeWithDb("seedDemo на чистой БД", () => {
  // Понедельник далеко за пределами дат, которые создают сиды миграций
  const today = "2031-03-03";
  const templateName = `primakov_seed_demo_${Date.now()}`;
  const demoEmails = DEMO_ACCOUNTS.map((a) => a.email);
  let admin: Pool;
  let pool: Pool;
  let dbName: string;
  let copies = 0;

  const dropDatabase = (name: string) => admin.query(`DROP DATABASE IF EXISTS ${name}`);

  // Эталон: первый запуск на пустой БД вместе с миграциями
  beforeAll(async () => {
    admin = new Pool({ connectionString: adminUrl });
    const template = await createDatabase(admin, templateName);
    try {
      await seedDemo(template, true, today);
    } finally {
      await template.end();
    }
  }, DB_HOOK_TIMEOUT_MS);

  beforeEach(async () => {
    dbName = `${templateName}_${++copies}`;
    pool = await createDatabase(admin, dbName, templateName);
  }, DB_HOOK_TIMEOUT_MS);

  afterEach(async () => {
    await pool?.end();
    await dropDatabase(dbName);
  }, DB_HOOK_TIMEOUT_MS);

  afterAll(async () => {
    await dropDatabase(templateName);
    await admin.end();
  }, DB_HOOK_TIMEOUT_MS);

  describe("на пустой БД", () => {
    const emptyName = `${templateName}_empty`;
    let empty: Pool;

    beforeAll(async () => {
      empty = await createDatabase(admin, emptyName);
    }, DB_HOOK_TIMEOUT_MS);

    afterAll(async () => {
      await empty?.end();
      await dropDatabase(emptyName);
    }, DB_HOOK_TIMEOUT_MS);

    it("без DEMO_MODE падает, а БД остаётся пустой", async () => {
      await expect(seedDemo(empty, false)).rejects.toThrow(DEMO_MODE_REQUIRED);

      const { rows } = await empty.query("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'");
      expect(rows[0].n).toBe(0);
    });
  });

  it("два запуска подряд не дают дублей, демо-вход работает", async () => {
    await seedDemo(pool, true, today);

    const { rows } = await pool.query("SELECT email, count(*)::int AS n FROM users WHERE email = ANY($1) GROUP BY email", [demoEmails]);
    expect(rows).toHaveLength(DEMO_ACCOUNTS.length);
    expect(rows.every((r) => r.n === 1)).toBe(true);

    const login = await new AuthService(new PostgresUserRepository(pool), new PostgresSessionRepository(pool)).login("admin@primakov.school", DEMO_PASSWORD);
    expect(login.isSuccess).toBe(true);
    expect(login.value!.user.role).toBe("ADMIN");
  });

  it("у всех демо-учителей есть отчество, введённое в панели не перезаписывается (BE-304)", async () => {
    const { rows } = await pool.query("SELECT email FROM users WHERE role = 'TEACHER' AND middle_name IS NULL");
    expect(rows).toEqual([]);

    await pool.query("UPDATE users SET middle_name = 'Своё' WHERE email = 'elena.sokolova@primakov.school'");
    await seedDemo(pool, true, today);

    const elena = await pool.query("SELECT middle_name FROM users WHERE email = 'elena.sokolova@primakov.school'");
    expect(elena.rows[0].middle_name).toBe("Своё");
  });

  it("восстанавливает учётки, отключённые миграцией 033, и не трогает сменивших пароль", async () => {
    await pool.query("UPDATE users SET password_hash = $1 WHERE email = 'elena.sokolova@primakov.school'", [DISABLED_DEMO_PASSWORD_HASH]);
    await pool.query("UPDATE users SET password_hash = 'own-hash' WHERE email = 'anna.kovaleva@primakov.school'");

    const summary = await seedDemo(pool, true);

    const auth = new AuthService(new PostgresUserRepository(pool), new PostgresSessionRepository(pool));
    expect((await auth.login("elena.sokolova@primakov.school", DEMO_PASSWORD)).isSuccess).toBe(true);
    const { rows } = await pool.query("SELECT password_hash FROM users WHERE email = 'anna.kovaleva@primakov.school'");
    expect(rows[0].password_hash).toBe("own-hash");
    expect(summary.restored).toBe(1);
  });

  it("не захватывает чужую учётку с демо-email: ошибка и ничего не меняется", async () => {
    const realId = "b0000000-0000-4000-8000-000000000001";
    await pool.query("UPDATE users SET email = 'moved.petrov@primakov.school' WHERE email = 'ivan.petrov@primakov.school'");
    await pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES ($1, 'ivan.petrov@primakov.school', 'real-hash', 'Иван', 'Настоящий', 'STUDENT', NOW(), NOW())`,
      [realId]
    );
    try {
      await expect(seedDemo(pool, true)).rejects.toThrow(DEMO_EMAIL_TAKEN);

      const { rows } = await pool.query("SELECT id, password_hash FROM users WHERE email = 'ivan.petrov@primakov.school'");
      expect(rows).toEqual([{ id: realId, password_hash: "real-hash" }]);
    } finally {
      await pool.query("DELETE FROM users WHERE id = $1", [realId]);
      await pool.query("UPDATE users SET email = 'ivan.petrov@primakov.school' WHERE email = 'moved.petrov@primakov.school'");
    }
  });

  describe("база, где демо-учётки заведены до сидов, с другими id", () => {
    const oldId = (index: number) => `c0000000-0000-4000-8000-00000000000${index}`;

    beforeEach(async () => {
      await pool.query("DELETE FROM users WHERE email = ANY($1)", [demoEmails]);
      for (const [index, a] of DEMO_ACCOUNTS.entries()) {
        await pool.query(
          `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
           VALUES ($1, $2, 'old-hash', 'Старое', 'Имя', $3, NOW(), NOW())`,
          [oldId(index), a.email, a.role]
        );
      }
    });

    it("с useExistingAccounts берёт их: id прежние, вход работает, уроки и сторис ссылаются на них", async () => {
      const day = "2032-03-01";

      const summary = await seedDemo(pool, true, day, { useExistingAccounts: true });
      await seedDemo(pool, true, day, { useExistingAccounts: true });

      expect(summary.accounts).toBe(DEMO_ACCOUNTS.length);
      const { rows } = await pool.query("SELECT id FROM users WHERE email = ANY($1) ORDER BY id", [demoEmails]);
      expect(rows.map((r) => r.id)).toEqual(DEMO_ACCOUNTS.map((_, index) => oldId(index)));
      const auth = new AuthService(new PostgresUserRepository(pool), new PostgresSessionRepository(pool));
      expect((await auth.login("admin@primakov.school", DEMO_PASSWORD)).isSuccess).toBe(true);
      const teachers = await pool.query(
        "SELECT DISTINCT u.email FROM schedules s JOIN lessons l ON l.schedule_id = s.id JOIN users u ON u.id = l.teacher_id WHERE s.date >= $1 ORDER BY 1",
        [day]
      );
      expect(teachers.rows.map((r) => r.email)).toEqual(["teacher.ivanov@primakov.school", "teacher.sidorov@primakov.school"]);
    });

    it("сторис на базе без них получают автором существующего администратора", async () => {
      await pool.query("DELETE FROM stories");

      await seedDemo(pool, true, today, { useExistingAccounts: true });

      const { rows } = await pool.query("SELECT DISTINCT u.email FROM stories s JOIN users u ON u.id = s.author_id");
      expect(rows).toEqual([{ email: "admin@primakov.school" }]);
    });

    it("учётку с другой ролью не берёт даже с useExistingAccounts: всё откатывается", async () => {
      await pool.query("UPDATE users SET role = 'STUDENT' WHERE email = 'admin@primakov.school'");

      await expect(seedDemo(pool, true, today, { useExistingAccounts: true })).rejects.toThrow(DEMO_EMAIL_TAKEN);

      const { rows } = await pool.query("SELECT DISTINCT password_hash FROM users WHERE email = ANY($1)", [demoEmails]);
      expect(rows).toEqual([{ password_hash: "old-hash" }]);
    });

    it("без useExistingAccounts отказывает и подсказывает ключ", async () => {
      await expect(seedDemo(pool, true, today)).rejects.toThrow("--use-existing-accounts");
    });
  });

  describe("меню, расписание и сторис (BE-07b)", () => {
    const groups = ["10-А", "11-А"];
    const count = async (sql: string, params: unknown[] = []): Promise<number> =>
      (await pool.query(`SELECT count(*)::int AS n FROM (${sql}) q`, params)).rows[0].n;

    // Второй запуск поверх эталона
    beforeEach(async () => {
      await seedDemo(pool, true, today);
    });

    interface MenuItemRow { menu_id: string; date: string; meal_type: string; name: string; display_order: number }
    const menuItems = async (): Promise<MenuItemRow[]> =>
      (await pool.query<MenuItemRow>(
        `SELECT i.*, m.date::text AS date, m.meal_type FROM canteen_menu m JOIN menu_items i ON i.menu_id = m.id
         ORDER BY m.date, m.meal_type, i.display_order, i.id`
      )).rows;

    it("расписание на две недели без воскресений, по одному на класс и день", async () => {
      const inWindow = "SELECT group_id, date FROM schedules WHERE group_id = ANY($1) AND date BETWEEN $2::date AND $2::date + 13";

      expect(await count(inWindow, [groups, today])).toBe(groups.length * 12);
      expect(await count(`${inWindow} GROUP BY group_id, date HAVING count(*) > 1`, [groups, today])).toBe(0);
      expect(await count(
        "SELECT s.id FROM schedules s LEFT JOIN lessons l ON l.schedule_id = s.id WHERE s.date >= $1 AND l.id IS NULL",
        [today]
      )).toBe(0);
    });

    it("в каждом расписании по три занятия с планом без дублей, и их кабинеты находятся", async () => {
      const { rows } = await pool.query(
        `SELECT l.subject, l.start_time::text AS start, l.room_building AS building, l.room_number AS number, l.floor, count(*)::int AS n
           FROM schedules s JOIN lessons l ON l.schedule_id = s.id
          WHERE s.group_id = ANY($1) AND s.date BETWEEN $2::date AND $2::date + 13 AND l.room_building <> 'A'
          GROUP BY 1, 2, 3, 4, 5 ORDER BY 2, 1`,
        [groups, today]
      );
      expect(rows.slice(0, 2)).toEqual([
        { subject: "Демо: робототехника", start: expect.stringMatching(/^14:45/), building: "DEMO-1", number: "205", floor: 2, n: 24 },
        { subject: "Демо: хореография", start: expect.stringMatching(/^15:45/), building: "DEMO-3", number: "150", floor: 1, n: 24 },
      ]);
      // Шесть кружков: у каждого свой день недели, две недели, два класса
      expect(rows.slice(2).map((r) => r.n)).toEqual([4, 4, 4, 4, 4, 4]);

      const resolved = await new ResolveLessonRoomsUseCase(new PostgresRoomRepository(pool)).execute(rows, { role: "STUDENT", demoMode: true });
      for (const { building, number, floor } of rows) {
        const id = resolved.value({ building, number });
        const { rows: found } = await pool.query("SELECT floor, is_demo FROM rooms WHERE id = $1", [id]);
        expect(found).toEqual([{ floor, is_demo: true }]);
      }
    });

    it("на стенде со старыми занятиями с планом они обновляются на месте, а не дублируются", async () => {
      const slots = `SELECT s.group_id, s.date::text AS date, l.start_time::text AS start, l.subject, l.teacher_id, l.room_building, l.room_number, l.floor
                       FROM schedules s JOIN lessons l ON l.schedule_id = s.id
                      WHERE s.group_id = ANY($1) AND s.date BETWEEN $2::date AND $2::date + 13 AND l.subject LIKE 'Демо: %' ORDER BY 1, 2, 3`;
      const expected = (await pool.query(slots, [groups, today])).rows;
      await pool.query(`UPDATE lessons SET subject = 'Демо: студия движения', room_building = 'DEMO-2', room_number = '101' WHERE subject = 'Демо: хореография'`);
      await pool.query(`UPDATE lessons SET room_building = 'DEMO-1', room_number = '103' WHERE subject = 'Демо: физический практикум'`);

      await seedDemo(pool, true, today);

      expect((await pool.query(slots, [groups, today])).rows).toEqual(expected);
    });

    it("демо-планы опубликованы одной версией, повторный запуск новую не создаёт", async () => {
      const { rows } = await pool.query("SELECT package, status, is_demo FROM map_versions");
      expect(rows).toEqual([{ package: "demo", status: "published", is_demo: true }]);
      expect(await count("SELECT id FROM rooms WHERE is_demo")).toBeGreaterThan(100);
    });

    it("демо-ученики состоят в классах, у которых есть расписание", async () => {
      const students = DEMO_ACCOUNTS.filter((a) => a.role === "STUDENT").map((a) => a.email);
      const { rows } = await pool.query("SELECT DISTINCT group_name FROM users WHERE email = ANY($1) ORDER BY 1", [students]);

      expect(rows.map((r) => r.group_name)).toEqual(groups);
    });

    it("меню на неделю: четыре приёма пищи в день без дублей и пустых меню", async () => {
      const inWindow = "SELECT date, meal_type FROM canteen_menu WHERE date BETWEEN $1::date AND $1::date + 6";

      expect(await count(inWindow, [today])).toBe(7 * 4);
      expect(await count(`${inWindow} GROUP BY date, meal_type HAVING count(*) > 1`, [today])).toBe(0);
      expect(await count(
        "SELECT m.id FROM canteen_menu m LEFT JOIN menu_items i ON i.menu_id = m.id WHERE m.date >= $1 AND i.id IS NULL",
        [today]
      )).toBe(0);
    });

    it("у каждого демо-блюда указан состав", async () => {
      expect(await count(
        `SELECT i.id FROM menu_items i JOIN canteen_menu m ON m.id = i.menu_id
          WHERE m.date BETWEEN $1::date + 1 AND $1::date + 6 AND coalesce(i.description, '') = ''`,
        [today]
      )).toBe(0);
    });

    // День миграций берём из самих данных, а не из часов: сиды пишут CURRENT_DATE базы,
    // и около полуночи по Москве он расходится с moscowDate.
    it("меню и расписание из сидов миграций остаются прежними", async () => {
      // сид 029 создаёт меню со второго дня до текущего
      const { rows: [seed] } = await pool.query<{ day: string }>("SELECT (min(date) + 2)::text AS day FROM canteen_menu");
      const lessons = async () => (await pool.query(
        `SELECT l.*, s.group_id, s.date::text AS date FROM schedules s JOIN lessons l ON l.schedule_id = s.id
         ORDER BY s.date, s.group_id, l.start_time, l.id`
      )).rows;
      const [itemsBefore, lessonsBefore] = [await menuItems(), await lessons()];
      const menuIds = new Set(itemsBefore.map((i) => i.menu_id));
      const scheduleIds = new Set(lessonsBefore.map((l) => l.schedule_id));
      expect(itemsBefore.some((i) => i.date === seed.day)).toBe(true);
      expect(lessonsBefore.some((l) => l.date > seed.day && l.date < today)).toBe(true);

      await seedDemo(pool, true, seed.day);

      expect((await menuItems()).filter((i) => menuIds.has(i.menu_id))).toEqual(itemsBefore);
      // В существующее расписание добавляются только занятия с кабинетами на демо-плане
      const lessonsAfter = (await lessons()).filter((l) => scheduleIds.has(l.schedule_id));
      const ids = new Set(lessonsBefore.map((l) => l.id));
      expect(lessonsAfter.filter((l) => ids.has(l.id))).toEqual(lessonsBefore);
      const added = lessonsAfter.filter((l) => !ids.has(l.id));
      expect(added.length).toBeGreaterThan(0);
      expect(added.every((l) => l.subject.startsWith("Демо: ") && l.room_building.startsWith("DEMO-"))).toBe(true);
      expect(await count("SELECT date, meal_type FROM canteen_menu GROUP BY date, meal_type HAVING count(*) > 1")).toBe(0);
      expect(await count("SELECT group_id, date FROM schedules GROUP BY group_id, date HAVING count(*) > 1")).toBe(0);
    });

    // Миграция 029 заменяет меню сида 010 своим, поэтому здесь сид 010 выполняется заново
    it("меню сида 010 за сегодня остаётся одно и с теми же позициями", async () => {
      const seedMenuId = "550e8400-e29b-41d4-a716-446655440001";
      await pool.query("DELETE FROM canteen_menu");
      await pool.query(fs.readFileSync(path.join(migrationsDir, "010_SeedCanteenMenu.sql"), "utf-8"));
      const before = await menuItems();
      const day = before[0].date;

      const summary = await seedDemo(pool, true, day);

      const { rows } = await pool.query("SELECT id FROM canteen_menu WHERE date = $1 AND meal_type = 'BREAKFAST'", [day]);
      expect(rows).toEqual([{ id: seedMenuId }]);
      const after = (await menuItems()).filter((i) => i.date === day);
      expect(after.filter((i) => i.menu_id === seedMenuId).map((i) => i.name)).toEqual([
        "Овсяная каша", "Омлет с сыром", "Блины с вареньем", "Йогурт с гранолой",
      ]);
      expect(after).toEqual(before);
      expect(summary.menus).toBe(6 * 4); // остальные дни недели
    });

    it("сторис активны, не повторяют заголовки миграций и продлеваются повторным запуском", async () => {
      await pool.query("UPDATE stories SET expires_at = NOW() - INTERVAL '1 day'");

      const summary = await seedDemo(pool, true, today);

      expect(await count("SELECT id FROM stories WHERE expires_at > NOW() AND deleted_at IS NULL")).toBe(summary.stories);
      expect(summary.stories).toBeGreaterThan(0);
      // заголовки демо-сторис не встречаются среди сторис из миграций
      expect(await count("SELECT title FROM stories WHERE title LIKE 'Демо:%' GROUP BY title HAVING count(*) > 1")).toBe(0);
      expect(await count("SELECT id FROM stories WHERE title LIKE 'Демо:%'")).toBe(summary.stories);
    });

    it("цитаты «Мысли дня» добавлены, правку администратора повторный запуск не затирает (BE-270)", async () => {
      await pool.query("UPDATE quotes SET text = 'Правка' WHERE text = 'Век живи — век учись.'");
      const before = await count("SELECT id FROM quotes");

      const summary = await seedDemo(pool, true, today);

      expect(summary.quotes).toBe(0);
      expect(before).toBeGreaterThan(5);
      expect(await count("SELECT id FROM quotes")).toBe(before);
      expect(await count("SELECT id FROM quotes WHERE text = 'Правка'")).toBe(1);
    });
  });

  it("разблокирует и возвращает удалённую демо-учётку", async () => {
    await pool.query(
      "UPDATE users SET is_active = false, deleted_at = NOW(), must_change_password = true, password_hash = 'x' WHERE email = 'teacher.ivanov@primakov.school'"
    );

    await seedDemo(pool, true);

    const login = await new AuthService(new PostgresUserRepository(pool), new PostgresSessionRepository(pool)).login("teacher.ivanov@primakov.school", DEMO_PASSWORD);
    expect(login.isSuccess).toBe(true);
    expect(login.value!.user.mustChangePassword).toBe(false);
  });
});
