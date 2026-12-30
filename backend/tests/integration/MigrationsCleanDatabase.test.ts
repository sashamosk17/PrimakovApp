/**
 * Прогон всех миграций на пустой базе (без init.sql) и поверх старого init.sql,
 * затем чтение через Postgres-репозитории.
 * Нужен живой Postgres: задайте MIGRATION_TEST_DATABASE_URL на сервер, где у пользователя
 * есть право CREATE DATABASE, например postgres://primakov:primakov@localhost:5433/postgres.
 * Без переменной тесты пропускаются (обычный `npm test` БД не требует).
 */
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { Pool, PoolClient, QueryConfig, QueryResult } from "pg";
import {
  MIGRATION_LOCK_ID,
  MigrationLockOptions,
  runMigrations,
} from "../../src/infrastructure/database/migrations/migrationRunner";
import { PostgresRoomRepository } from "../../src/infrastructure/database/postgres/PostgresRoomRepository";
import { PostgresScheduleRepository } from "../../src/infrastructure/database/postgres/PostgresScheduleRepository";
import { PostgresDeadlineRepository } from "../../src/infrastructure/database/postgres/PostgresDeadlineRepository";
import { AutoHomeworkSyncUseCase } from "../../src/application/schedule/AutoHomeworkSyncUseCase";
import { AddLessonToScheduleUseCase } from "../../src/application/admin/AddLessonToScheduleUseCase";
import { Schedule } from "../../src/domain/entities/Schedule";
import { PostgresUserRepository } from "../../src/infrastructure/database/postgres/PostgresUserRepository";
import { PostgresSessionRepository } from "../../src/infrastructure/database/postgres/PostgresSessionRepository";
import { PostgresAuditRepository } from "../../src/infrastructure/database/postgres/PostgresAuditRepository";
import { PostgresCanteenPlanRepository } from "../../src/infrastructure/database/postgres/PostgresCanteenPlanRepository";
import { AuthService, INVALID_CREDENTIALS } from "../../src/domain/services/AuthService";
import { Password } from "../../src/domain/value-objects/Password";
import { listUserForeignKeys } from "./helpers/userForeignKeys";

const migrationsDir = path.join(__dirname, "../../src/infrastructure/database/migrations");
/** bcrypt-хеш `password123` из сидов 007 и 023. */
const DEMO_PASSWORD_HASH = "$2b$10$mK8KNqzJVfCg9K.or.NXOuxFfn4eB5PRMjs.6pamXXYqbtJv4VMsa";

const adminUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const describeWithDb = adminUrl ? describe : describe.skip;

async function createDatabase(admin: Pool, dbName: string): Promise<Pool> {
  await admin.query(`CREATE DATABASE ${dbName}`);
  const url = new URL(adminUrl!);
  url.pathname = `/${dbName}`;
  return new Pool({ connectionString: url.toString() });
}

/** BE-23: вставка STAFF проходит, чтение через репозиторий возвращает роль; чужая роль отклоняется. */
async function expectStaffRoleAccepted(pool: Pool): Promise<void> {
  const insert = (email: string, role: string) =>
    pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, 'x', 'Имя', 'Фамилия', $2, NOW(), NOW())`,
      [email, role]
    );

  await insert("staff.be23@primakov.school", "STAFF");
  const staff = await new PostgresUserRepository(pool).findByEmail("staff.be23@primakov.school");

  expect(staff.value?.role).toBe("STAFF");
  await expect(insert("parent.be23@primakov.school", "PARENT")).rejects.toThrow();
}

/** BE-301: предмет, кабинет и корпус предельной для API длины сохраняются, ДЗ доходит до ученика. */
async function expectLongLessonCreated(pool: Pool): Promise<void> {
  const [scheduleId, teacherId, studentId] = [randomUUID(), randomUUID(), randomUUID()];
  for (const [id, role] of [[teacherId, "TEACHER"], [studentId, "STUDENT"]]) {
    await pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, group_name, is_active, created_at, updated_at)
       VALUES ($1, $2, 'x', 'Имя', 'Фамилия', $3, '7-Щ', true, NOW(), NOW())`,
      [id, `${id}@primakov.school`, role]
    );
  }
  await pool.query("INSERT INTO schedules (id, group_id, date) VALUES ($1, '7-Щ', '2099-03-02')", [scheduleId]);
  const deadlines = new PostgresDeadlineRepository(pool);
  const [subject, roomNumber, building] = ["Я".repeat(255), "К".repeat(50), "Б".repeat(100)];

  const added = await new AddLessonToScheduleUseCase(
    new PostgresScheduleRepository(pool), new PostgresUserRepository(pool), undefined, new AutoHomeworkSyncUseCase(deadlines)
  ).execute({
    scheduleId, subject, teacherId, startTime: "10:00", endTime: "10:45", roomNumber, building, homeworkDescription: "Параграф 3",
  });

  expect(added.error).toBeFalsy();
  const { rows } = await pool.query("SELECT subject, room_number, room_building FROM lessons WHERE id = $1", [added.value.id]);
  expect(rows).toEqual([{ subject, room_number: roomNumber, room_building: building }]);
  expect((await deadlines.getByUser(studentId)).value).toEqual([expect.objectContaining({ description: "Параграф 3" })]);
}

/** BE-105: допустимые значения заявки проходят, неизвестные `type`/`status`/`priority` БД отклоняет. */
async function expectRequestEnumsChecked(pool: Pool): Promise<void> {
  const { rows } = await pool.query("SELECT id FROM users ORDER BY created_at LIMIT 1");
  const insert = (type: string, status: string, priority: string) =>
    pool.query(
      `INSERT INTO requests (type, title, description, status, priority, creator_id)
       VALUES ($1, 'BE-105', 'проверка', $2, $3, $4)`,
      [type, status, priority, rows[0].id]
    );

  await expect(insert("IT", "PENDING", "URGENT")).resolves.toBeDefined();
  await expect(insert("OTHER", "PENDING", "LOW")).resolves.toBeDefined();
  await expect(insert("PLUMBING", "PENDING", "LOW")).rejects.toThrow(/requests_type_check/);
  await expect(insert("IT", "DONE", "LOW")).rejects.toThrow(/requests_status_check/);
  await expect(insert("IT", "PENDING", "CRITICAL")).rejects.toThrow(/requests_priority_check/);
}

/** BE-106: неиспользуемые view заявок удалены (`active_requests` сортировал приоритет по алфавиту). */
async function expectRequestViewsDropped(pool: Pool): Promise<void> {
  const { rows } = await pool.query(
    "SELECT viewname FROM pg_views WHERE schemaname = 'public' AND viewname IN ('active_requests', 'service_requests')"
  );
  expect(rows).toEqual([]);
}

/** BE-171: одно расписание на класс и день, одно меню на день и приём пищи. */
async function expectScheduleAndMenuUnique(pool: Pool): Promise<void> {
  const { rows } = await pool.query(
    `SELECT indexname FROM pg_indexes
      WHERE indexname IN ('uq_schedules_group_date', 'uq_canteen_menu_date_meal') AND indexdef LIKE 'CREATE UNIQUE%'
      ORDER BY indexname`
  );
  expect(rows.map((r) => r.indexname)).toEqual(["uq_canteen_menu_date_meal", "uq_schedules_group_date"]);
}

/** BE-153: один дедлайн на ученика и урок; удаление урока оставляет дедлайн без ссылки; ручные не ограничены. */
async function expectDeadlineSourceLesson(pool: Pool): Promise<void> {
  const { rows: users } = await pool.query("SELECT id FROM users WHERE role = 'STUDENT' LIMIT 1");
  const { rows: schedules } = await pool.query(
    "INSERT INTO schedules (id, group_id, date, created_at, updated_at) VALUES (gen_random_uuid(), 'BE-153', '2031-01-09', NOW(), NOW()) RETURNING id"
  );
  const { rows: lessons } = await pool.query(
    `INSERT INTO lessons (id, schedule_id, subject, start_time, end_time, room_number, room_building, floor)
     VALUES (gen_random_uuid(), $1, 'Алгебра', '09:00', '09:45', '301', 'A', 3) RETURNING id`,
    [schedules[0].id]
  );
  const insert = (lessonId: string | null) =>
    pool.query(
      `INSERT INTO deadlines (id, user_id, title, description, due_date, status, source_lesson_id)
       VALUES (gen_random_uuid(), $1, 'BE-153', '', NOW(), 'PENDING', $2)`,
      [users[0].id, lessonId]
    );

  await insert(null);
  await insert(null);
  await insert(lessons[0].id);
  await expect(insert(lessons[0].id)).rejects.toThrow(/uq_deadlines_source_lesson_user/);
  // Запрос синхронизации должен работать и на типах старой схемы (enum, TIME)
  await pool.query("UPDATE lessons SET homework_description = 'Параграф 1' WHERE id = $1", [lessons[0].id]);
  await pool.query("UPDATE schedules SET group_id = COALESCE((SELECT group_name FROM users WHERE id = $2), group_id) WHERE id = $1", [schedules[0].id, users[0].id]);
  const synced = await new AutoHomeworkSyncUseCase(new PostgresDeadlineRepository(pool)).execute(lessons[0].id);
  expect(synced.isSuccess).toBe(true);

  await pool.query("DELETE FROM schedules WHERE id = $1", [schedules[0].id]);
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM deadlines WHERE title = 'BE-153' AND source_lesson_id IS NOT NULL");
  expect(rows[0].n).toBe(0);
}

/** BE-68: удаление автора обнуляет ссылку, а не стирает объявления, заявки и комментарии; ключ ровно один. */
async function expectAuthorsSetNull(pool: Pool): Promise<void> {
  const { rows } = await pool.query(
    `SELECT c.conrelid::regclass::text AS table_name, c.confdeltype, c.convalidated, a.attnotnull
       FROM pg_constraint c
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass
        AND (c.conrelid::regclass::text, a.attname) IN
            (('announcements', 'author_id'), ('requests', 'creator_id'), ('request_comments', 'author_id'))
      ORDER BY 1`
  );
  expect(rows).toEqual(
    ["announcements", "request_comments", "requests"].map((table_name) => ({
      table_name, confdeltype: "n", convalidated: true, attnotnull: false,
    }))
  );
}

/** BE-164: таблица сессий без IP; миграция повторяется без ошибок. */
async function expectUserSessions(pool: Pool): Promise<void> {
  await pool.query(fs.readFileSync(path.join(migrationsDir, "053_CreateUserSessions.sql"), "utf-8"));
  const { rows } = await pool.query(
    "SELECT column_name FROM information_schema.columns WHERE table_name = 'user_sessions' ORDER BY ordinal_position"
  );
  expect(rows.map((r) => r.column_name)).toEqual([
    "id", "user_id", "device", "platform", "created_at", "last_active", "expires_at", "revoked_at",
  ]);
}

/** BE-176: список уведомлений — допустимые типы, защита от дублей, удаление вместе с пользователем, повтор миграции. */
async function expectNotificationsTable(pool: Pool): Promise<void> {
  const { rows } = await pool.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
     VALUES (gen_random_uuid(), 'be176@primakov.school', 'x', 'Имя', 'Фамилия', 'STUDENT', NOW(), NOW()) RETURNING id`
  );
  const insert = (type: string, key: string | null) =>
    pool.query("INSERT INTO notifications (user_id, type, title, body, dedupe_key) VALUES ($1, $2, 't', 'b', $3)", [rows[0].id, type, key]);

  await insert("DEADLINE_ALERT", null);
  await insert("SCHEDULE_CHANGE", null);
  await insert("LEAVE_DECISION", "k");
  await expect(insert("LEAVE_DECISION", "k")).rejects.toThrow(/uq_notifications_user_dedupe/);
  await expect(insert("SPAM", null)).rejects.toThrow(/notifications_type_check/);
  await pool.query(fs.readFileSync(path.join(migrationsDir, "055_CreateNotifications.sql"), "utf-8"));
  const count = async () => (await pool.query("SELECT count(*)::int AS n FROM notifications")).rows[0].n;
  expect(await count()).toBe(3);

  await pool.query("DELETE FROM users WHERE id = $1", [rows[0].id]);
  expect(await count()).toBe(0);
}

/** Планы этажей: номер кабинета уникален в корпусе, прежние кабинеты — ручные и непроверенные, повтор миграции безопасен. */
async function expectIndoorMaps(pool: Pool): Promise<void> {
  const { rows: before } = await pool.query("SELECT count(*)::int AS n FROM rooms");
  expect(before[0].n).toBeGreaterThan(0);
  const { rows } = await pool.query("SELECT DISTINCT verification, is_demo, source, access, map_version_id FROM rooms");
  expect(rows).toEqual([{ verification: "unverified", is_demo: false, source: "manual", access: "all", map_version_id: null }]);

  const insert = (building: string, access = "all") =>
    pool.query("INSERT INTO rooms (number, building, floor, access) VALUES ('I-059', $1, 1, $2)", [building, access]);
  await insert("X");
  await insert("Y");
  await expect(insert("X")).rejects.toThrow(/uq_rooms_building_number/);
  await expect(insert("Z", "secret")).rejects.toThrow(/rooms_access_check/);

  await pool.query(fs.readFileSync(path.join(migrationsDir, "059_AddIndoorMaps.sql"), "utf-8"));
  await pool.query("DELETE FROM rooms WHERE number = 'I-059'");
  expect((await pool.query("SELECT count(*)::int AS n FROM rooms")).rows).toEqual(before);
}

let clockShift = 0;

async function migrate(pool: Pool, lock?: MigrationLockOptions): Promise<void> {
  // раннер пропускает повторный запуск в течение 5 с в том же процессе
  const now = jest.spyOn(Date, "now").mockReturnValue(Date.now() + (clockShift += 3_600_000));
  try {
    await runMigrations(pool, lock);
  } finally {
    now.mockRestore();
  }
}

describeWithDb("Миграции на чистой БД", () => {
  const dbName = `primakov_migrations_${Date.now()}`;
  let admin: Pool;
  let pool: Pool;

  beforeAll(async () => {
    admin = new Pool({ connectionString: adminUrl });
    pool = await createDatabase(admin, dbName);
    await migrate(pool);
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await admin?.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin?.end();
  }, 180_000);

  it("применяет все файлы миграций", async () => {
    const { rows } = await pool.query("SELECT name FROM migrations ORDER BY name");
    const names = rows.map((r) => r.name);
    expect(names).toContain("029_SeedComprehensiveSyntheticData.sql");
    expect(names).toContain("031_AlignRoomsAndSchedules.sql");
    expect(names).toContain("032_FixMalformedSeedEmail.sql");
    expect(names).toContain("033_DisableDemoPasswords.sql");
    expect(names).toContain("035_AddStaffRole.sql");
  });

  it("BE-119: ждёт блокировку другого процесса, по таймауту — ошибка", async () => {
    const other = await pool.connect();
    try {
      await other.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
      await expect(migrate(pool, { timeoutMs: 100, retryMs: 20 })).rejects.toThrow(/migration lock/i);

      let finished = false;
      const waiting = migrate(pool, { timeoutMs: 30_000, retryMs: 20 }).then(() => {
        finished = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(finished).toBe(false);

      await other.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]);
      await waiting;
      expect(finished).toBe(true);
    } finally {
      other.release(true);
    }
  });

  describe("BE-225: соединение миграции", () => {
    // 046 написана идемпотентно, её можно выполнить повторно
    const file = "046_AddLessonSubstitutionComment.sql";
    const countApplied = async () =>
      (await pool.query("SELECT count(*)::int AS count FROM migrations WHERE name = $1", [file])).rows[0].count;
    let runnerPool: Pool;

    beforeEach(async () => {
      const url = new URL(adminUrl!);
      url.pathname = `/${dbName}`;
      runnerPool = new Pool({ connectionString: url.toString(), max: 2 });
      runnerPool.on("error", () => undefined);
      await pool.query("DELETE FROM migrations WHERE name = $1", [file]);
    });

    afterEach(async () => {
      await runnerPool.end();
      await pool.query("INSERT INTO migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING", [file]);
    });

    it("обрыв соединения не роняет процесс, миграция повторяется, таймаут не остаётся в пуле", async () => {
      const connect = runnerPool.connect.bind(runnerPool) as () => Promise<PoolClient>;
      let connections = 0;
      jest.spyOn(runnerPool, "connect").mockImplementation(async () => {
        const client = await connect();
        // первое соединение держит блокировку, второе выполняет миграцию
        if (++connections === 2) {
          const query = client.query.bind(client) as (
            sql: string | QueryConfig,
            params?: unknown[]
          ) => Promise<QueryResult>;
          const { rows } = await query("SELECT pg_backend_pid() AS pid");
          const queryWithDrop = async (sql: string | QueryConfig, params?: unknown[]) => {
            if (typeof sql === "string" && sql.startsWith("INSERT INTO migrations")) {
              const ended = new Promise((resolve) => client.once("end", resolve));
              await pool.query("SELECT pg_terminate_backend($1)", [rows[0].pid]);
              await ended;
            }
            return query(sql, params);
          };
          client.query = queryWithDrop as unknown as PoolClient["query"];
        }
        return client;
      });

      await migrate(runnerPool);
      jest.restoreAllMocks();

      expect(connections).toBe(3);
      expect(await countApplied()).toBe(1);
      const clients = [await runnerPool.connect(), await runnerPool.connect()];
      try {
        for (const client of clients) {
          expect((await client.query("SHOW statement_timeout")).rows[0].statement_timeout).toBe("0");
        }
      } finally {
        clients.forEach((client) => client.release());
      }
    }, 30_000);

    it("ждёт незавершённый COMMIT другого процесса и не выполняет миграцию второй раз", async () => {
      // другой процесс потерял блокировку, но его транзакция ещё открыта
      const other = await pool.connect();
      try {
        await other.query("BEGIN");
        await other.query("INSERT INTO migrations (name) VALUES ($1)", [file]);

        let finished = false;
        const waiting = migrate(runnerPool).then(() => {
          finished = true;
        });
        // раннер дошёл до LOCK TABLE и ждёт чужую транзакцию
        const isRunnerWaiting = async () =>
          (await pool.query("SELECT 1 FROM pg_locks WHERE relation = 'migrations'::regclass AND NOT granted")).rows
            .length > 0;
        for (let attempt = 0; attempt < 200 && !(await isRunnerWaiting()); attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        expect(await isRunnerWaiting()).toBe(true);
        expect(finished).toBe(false);

        await other.query("COMMIT");
        await waiting;
        expect(await countApplied()).toBe(1);
      } finally {
        other.release(true);
      }
    }, 30_000);

    it("BE-236: оператор миграции может идти дольше таймаутов пула", async () => {
      const url = new URL(adminUrl!);
      url.pathname = `/${dbName}`;
      const shortPool = new Pool({
        connectionString: url.toString(),
        max: 2,
        statement_timeout: 2_000,
        query_timeout: 2_000,
      });
      const readFile = fs.readFileSync.bind(fs) as (...args: unknown[]) => string;
      const readFileSpy = jest
        .spyOn(fs, "readFileSync")
        .mockImplementation((...args: unknown[]) =>
          String(args[0]).endsWith(file) ? "SELECT pg_sleep(3);" : readFile(...args)
        );

      try {
        await migrate(shortPool);
        expect(readFileSpy.mock.calls.some(([name]) => String(name).endsWith(file))).toBe(true);
        expect(await countApplied()).toBe(1);
        // остальным запросам пула предел не поднят
        await expect(shortPool.query("SELECT pg_sleep(3)")).rejects.toThrow(/timeout/);
      } finally {
        readFileSpy.mockRestore();
        await shortPool.end();
      }
    }, 30_000);
  });

  it("BE-23: роль STAFF принимается БД и читается репозиторием, неизвестная роль — нет", async () => {
    await expectStaffRoleAccepted(pool);
  });

  it("BE-105: БД отклоняет неизвестные type, status и priority заявки", async () => {
    await expectRequestEnumsChecked(pool);
  });

  it("BE-171: уникальные индексы расписаний и меню созданы", async () => {
    await expectScheduleAndMenuUnique(pool);
  });

  it("BE-153: deadlines.source_lesson_id — ссылка на урок и уникальность «урок + ученик»", async () => {
    await expectDeadlineSourceLesson(pool);
  });

  it("BE-176: таблица notifications", async () => {
    await expectNotificationsTable(pool);
  });

  it("059: планы этажей и номер кабинета в пределах корпуса", async () => {
    await expectIndoorMaps(pool);
  });

  it("BE-106: view active_requests и service_requests удалены", async () => {
    await expectRequestViewsDropped(pool);
  });

  it("BE-164: таблица user_sessions создана", async () => {
    await expectUserSessions(pool);
  });

  it("BE-105: миграция 041 приводит старые значения заявок к допустимым и повторно не падает", async () => {
    await pool.query(
      `ALTER TABLE requests DROP CONSTRAINT requests_type_check,
         DROP CONSTRAINT requests_status_check, DROP CONSTRAINT requests_priority_check`
    );
    const { rows: users } = await pool.query("SELECT id FROM users ORDER BY created_at LIMIT 1");
    const { rows: inserted } = await pool.query(
      `INSERT INTO requests (type, title, description, status, priority, creator_id, completed_at)
       VALUES (' it ', 'be105-a', 'a', 'in_progress', 'high', $1, NULL),
              ('PLUMBING', 'be105-b', 'b', 'WAITING', 'CRITICAL', $1, NULL),
              ('IT', 'be105-c', 'c', 'DONE', 'LOW', $1, NOW())
       RETURNING id`,
      [users[0].id]
    );
    const sql = fs.readFileSync(path.join(migrationsDir, "041_AddRequestEnumChecks.sql"), "utf-8");

    await pool.query(sql);
    await pool.query(sql);

    const { rows } = await pool.query(
      "SELECT type, status, priority FROM requests WHERE id = ANY ($1) ORDER BY title",
      [inserted.map((r) => r.id)]
    );
    expect(rows).toEqual([
      { type: "IT", status: "IN_PROGRESS", priority: "HIGH" },
      { type: "MAINTENANCE", status: "PENDING", priority: "MEDIUM" },
      { type: "IT", status: "COMPLETED", priority: "LOW" },
    ]);
    // 041 вернула прежний список типов: 063 (BE-271) идёт после неё
    await pool.query(fs.readFileSync(path.join(migrationsDir, "063_AddOtherRequestType.sql"), "utf-8"));
    await expectRequestEnumsChecked(pool);
  });

  it("сиды не оставляют некорректных email (иначе падает список пользователей в админке)", async () => {
    const { rows } = await pool.query(String.raw`SELECT email FROM users WHERE email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'`);
    expect(rows).toEqual([]);
  });

  it("вход admin@primakov.school / password123 после всех миграций невозможен", async () => {
    const auth = new AuthService(new PostgresUserRepository(pool), new PostgresSessionRepository(pool));

    const result = await auth.login("admin@primakov.school", "password123");

    expect(result.isFailure).toBe(true);
    expect(result.error).toBe(INVALID_CREDENTIALS);
  });

  it("ни у одной учётки не осталось демо-хеша, а выданные ранее токены отозваны", async () => {
    const withDemoHash = await pool.query("SELECT email FROM users WHERE password_hash = $1", [DEMO_PASSWORD_HASH]);
    const admin033 = await new PostgresUserRepository(pool).findByEmail("admin@primakov.school");

    expect(withDemoHash.rows).toEqual([]);
    // BE-08: startup-guard видит то же через репозиторий
    expect((await new PostgresUserRepository(pool).findPasswordHashes()).value).not.toContain(DEMO_PASSWORD_HASH);
    expect(admin033.value!.passwordVersion).toBeGreaterThan(0);
  });

  it("033 не трогает учётки, у которых пароль уже сменён, и повторный запуск ничего не меняет", async () => {
    const sql = fs.readFileSync(path.join(migrationsDir, "033_DisableDemoPasswords.sql"), "utf-8");
    const ownHash = (await Password.create("own-strong-password")).hash;
    const changed = await pool.query(
      "UPDATE users SET password_hash = $1, password_changed_at = NULL WHERE email = $2",
      [ownHash, "ivan.petrov@primakov.school"]
    );
    expect(changed.rowCount).toBe(1);
    const before = await pool.query("SELECT email, password_hash, password_changed_at FROM users ORDER BY email");

    await pool.query(sql);

    const after = await pool.query("SELECT email, password_hash, password_changed_at FROM users ORDER BY email");
    expect(after.rows).toEqual(before.rows);
  });

  it("BE-68: удаление автора обнуляет ссылку в объявлениях, заявках и комментариях", async () => {
    await expectAuthorsSetNull(pool);
  });

  it("BE-137: прежние отметки в пансионе получают помету UNKNOWN", async () => {
    const { rows } = await pool.query("SELECT DISTINCT campus_presence FROM boarding_checkins");
    expect(rows).toEqual([{ campus_presence: "UNKNOWN" }]);
  });

  it("таблица rooms существует и заполнена базовыми аудиториями", async () => {
    const result = await new PostgresRoomRepository(pool).getAll();
    expect(result.isSuccess).toBe(true);
    expect(result.value!.length).toBeGreaterThan(0);
  });

  it("расписание класса из сида 029 читается репозиторием", async () => {
    const { rows } = await pool.query(
      "SELECT to_char(date, 'YYYY-MM-DD') AS day FROM schedules WHERE group_id = '10-А' ORDER BY date LIMIT 1"
    );

    const result = await new PostgresScheduleRepository(pool).getScheduleByDate("10-А", new Date(`${rows[0].day}T00:00:00Z`));

    expect(result.isSuccess).toBe(true);
    expect(result.value?.groupId).toBe("10-А");
    expect(result.value!.lessons.length).toBeGreaterThan(0);
  });

  it("расписание ученика читается по его id через класс (users.group_name)", async () => {
    const { rows } = await pool.query(
      `SELECT u.id, to_char(s.date, 'YYYY-MM-DD') AS day
       FROM users u JOIN schedules s ON s.group_id = u.group_name
       WHERE u.role = 'STUDENT' AND u.group_name = '10-А' ORDER BY s.date LIMIT 1`
    );
    const repo = new PostgresScheduleRepository(pool);

    const result = await repo.getScheduleByUserId(rows[0].id, new Date(`${rows[0].day}T00:00:00Z`));

    expect(result.isSuccess).toBe(true);
    expect(result.value?.groupId).toBe("10-А");
    expect(result.value!.lessons.length).toBeGreaterThan(0);
  });

  it("у пользователя без класса расписания нет", async () => {
    const repo = new PostgresScheduleRepository(pool);

    const result = await repo.getScheduleByUserId("00000000-0000-4000-8000-000000000000", new Date("2030-01-15T00:00:00Z"));

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBeNull();
  });

  it("save() и повторное чтение расписания по классу", async () => {
    const repo = new PostgresScheduleRepository(pool);
    const date = new Date("2030-01-15T00:00:00Z");
    const schedule = new Schedule("8f0f7c7e-4a57-4b5e-9a0e-0c1d2e3f4a5b", "9-В", date, [], new Date());

    const saved = await repo.save(schedule);
    const read = await repo.getScheduleByDate("9-В", date);

    expect(saved.isSuccess).toBe(true);
    expect(read.value?.id).toBe(schedule.id);
  });

  it("BE-301: урок с длинным предметом и ДЗ создаётся на чистой базе", async () => {
    await expectLongLessonCreated(pool);
  });
});

describeWithDb("Миграции поверх БД из старого init.sql (прод-том docker-compose)", () => {
  const dbName = `primakov_legacy_${Date.now()}`;
  let admin: Pool;
  let pool: Pool;

  beforeAll(async () => {
    admin = new Pool({ connectionString: adminUrl });
    pool = await createDatabase(admin, dbName);
    await pool.query(fs.readFileSync(path.join(__dirname, "fixtures/legacy-init.sql"), "utf-8"));
    await migrate(pool);
  }, 180_000);

  afterAll(async () => {
    await pool?.end();
    await admin?.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin?.end();
  }, 180_000);

  it("применяет все миграции, включая 031 и 032", async () => {
    const { rows } = await pool.query(
      "SELECT name FROM migrations WHERE name IN ('031_AlignRoomsAndSchedules.sql', '032_FixMalformedSeedEmail.sql')"
    );
    expect(rows).toHaveLength(2);
  });

  it("BE-23: роль STAFF принимается и на прод-томе из init.sql (enum user_role)", async () => {
    await expectStaffRoleAccepted(pool);
  });

  it("BE-105: CHECK на type, status и priority заявки есть и на прод-томе из init.sql", async () => {
    await expectRequestEnumsChecked(pool);
  });

  it("BE-171: уникальные индексы расписаний и меню созданы и на прод-томе из init.sql", async () => {
    await expectScheduleAndMenuUnique(pool);
  });

  it("BE-153: deadlines.source_lesson_id работает и на прод-томе из init.sql", async () => {
    await expectDeadlineSourceLesson(pool);
  });

  it("BE-176: таблица notifications работает и на прод-томе из init.sql", async () => {
    await expectNotificationsTable(pool);
  });

  it("059: планы этажей и номер кабинета в пределах корпуса — и на прод-томе из init.sql", async () => {
    await pool.query("INSERT INTO rooms (number, building, floor) SELECT '101', 'A', 1 WHERE NOT EXISTS (SELECT 1 FROM rooms)");
    await expectIndoorMaps(pool);
  });

  it("BE-300: объекты журнала действий читаются и на прод-томе из init.sql (enum meal_type)", async () => {
    const id = randomUUID();
    await pool.query("INSERT INTO canteen_menu (id, date, meal_type) VALUES ($1, '2099-01-15', 'LUNCH')", [id]);

    const result = await new PostgresAuditRepository(pool).getSubjects([id]);

    expect(result.error).toBeFalsy();
    expect(result.value).toEqual({ [id]: { kind: "MENU", title: "15.01.2099", detail: "LUNCH" } });
  });

  it("BE-300: неделя меню заполняется и на прод-томе из init.sql (enum meal_type)", async () => {
    const dishId = randomUUID();
    await pool.query("INSERT INTO dishes (id, name) VALUES ($1, 'Суп BE-300')", [dishId]);
    const repo = new PostgresCanteenPlanRepository(pool);
    const items = [{ day: 1, mealType: "LUNCH" as const, dishId }];

    const filled = await repo.fillWeeks([{ weekStart: "2099-02-02", presetId: null, isCustomized: true, items }], "2099-02-02");

    expect(filled.error).toBeFalsy();
    expect((await repo.getWeeks("2099-02-02", 1)).value[0].items).toMatchObject(items);
  });

  it("BE-301: урок с длинным предметом и ДЗ создаётся и на прод-томе из init.sql", async () => {
    await expectLongLessonCreated(pool);
  });

  it("BE-106: view active_requests и service_requests удалены и на прод-томе из init.sql", async () => {
    await expectRequestViewsDropped(pool);
  });

  it("BE-164: таблица user_sessions создана и на прод-томе из init.sql", async () => {
    await expectUserSessions(pool);
  });

  it("BE-70: частичные индексы из init.sql не мешают проиндексировать ключи на users", async () => {
    const unindexed = (await listUserForeignKeys(pool)).filter((key) => !key.indexed).map((key) => key.fk);
    expect(unindexed).toEqual([]);
  });

  it("BE-128: частичные индексы автора из init.sql удалены, полные из 039 остались", async () => {
    const { rows } = await pool.query(
      `SELECT indexname FROM pg_indexes
        WHERE schemaname = 'public' AND indexname LIKE ANY (ARRAY['idx_stories_author%', 'idx_announcements_author%'])
        ORDER BY indexname`,
    );
    expect(rows.map((r) => r.indexname)).toEqual(["idx_announcements_author_fk", "idx_stories_author_fk"]);
  });

  it("BE-71: ключи из 034 проверены и на прод-томе из init.sql", async () => {
    const { rows } = await pool.query(
      `SELECT conname FROM pg_constraint
        WHERE contype = 'f' AND convalidated AND conname = ANY ($1) ORDER BY conname`,
      [
        [
          "house_point_transactions_awarded_by_fkey",
          "house_point_transactions_student_id_fkey",
          "stories_author_id_fkey",
        ],
      ],
    );
    expect(rows).toHaveLength(3);
  });

  it("BE-68: удаление автора обнуляет ссылку и на прод-томе из init.sql", async () => {
    await expectAuthorsSetNull(pool);
  });

  it("033 отключает демо-пароль и на прод-томе из init.sql", async () => {
    const { rows } = await pool.query("SELECT email FROM users WHERE password_hash = $1", [DEMO_PASSWORD_HASH]);
    expect(rows).toEqual([]);
  });

  it("расписание класса из сида 029 читается репозиторием", async () => {
    const { rows } = await pool.query(
      "SELECT to_char(date, 'YYYY-MM-DD') AS day FROM schedules WHERE group_id = '10-А' ORDER BY date LIMIT 1"
    );
    const result = await new PostgresScheduleRepository(pool).getScheduleByDate("10-А", new Date(`${rows[0].day}T00:00:00Z`));
    expect(result.value?.lessons.length).toBeGreaterThan(0);
  });
});
