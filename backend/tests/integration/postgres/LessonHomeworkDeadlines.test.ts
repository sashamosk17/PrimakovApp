/**
 * Синхронизация ДЗ урока в дедлайны учеников на настоящем Postgres (BE-153).
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { AddLessonToScheduleUseCase } from "../../../src/application/admin/AddLessonToScheduleUseCase";
import { DeleteLessonFromScheduleUseCase } from "../../../src/application/admin/DeleteLessonFromScheduleUseCase";
import { AutoHomeworkSyncUseCase } from "../../../src/application/schedule/AutoHomeworkSyncUseCase";
import { PostgresDeadlineRepository } from "../../../src/infrastructure/database/postgres/PostgresDeadlineRepository";
import { PostgresScheduleRepository } from "../../../src/infrastructure/database/postgres/PostgresScheduleRepository";
import { PostgresUserRepository } from "../../../src/infrastructure/database/postgres/PostgresUserRepository";
import { LESSON_NOT_FOUND } from "../../../src/domain/repositories/IScheduleRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const CLASS = "10-А";

describeWithDb("ДЗ урока → дедлайны (Postgres, BE-153)", () => {
  let db: PgTestDatabase;
  let sync: AutoHomeworkSyncUseCase;

  beforeAll(async () => {
    db = await createTestDatabase("homework_deadlines");
    sync = new AutoHomeworkSyncUseCase(new PostgresDeadlineRepository(db.pool));
  }, 180_000);
  beforeEach(() => db.truncateAll());
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  async function insertUser(groupName: string | null, fields: { role?: string; active?: boolean; deleted?: boolean } = {}) {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, group_name, is_active, deleted_at, created_at, updated_at)
       VALUES ($1, $2, 'unused-hash', 'Имя', 'Фамилия', $3, $4, $5, $6, NOW(), NOW())`,
      [id, `${id}@primakov.school`, fields.role ?? "STUDENT", groupName, fields.active ?? true, fields.deleted ? new Date() : null],
    );
    return id;
  }

  async function insertSchedule(day: string, groupName = CLASS) {
    const id = randomUUID();
    await db.pool.query(
      "INSERT INTO schedules (id, group_id, date, created_at, updated_at) VALUES ($1, $2, $3, NOW(), NOW())",
      [id, groupName, day],
    );
    return id;
  }

  async function insertLesson(scheduleId: string, homework: string | null, subject = "Алгебра", start = "09:00") {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO lessons (id, schedule_id, subject, start_time, end_time, room_number, room_building, floor, homework_description)
       VALUES ($1, $2, $3, $4, '14:45', '301', 'A', 3, $5)`,
      [id, scheduleId, subject, start, homework],
    );
    return id;
  }

  const setHomework = (lessonId: string, homework: string | null) =>
    db.pool.query("UPDATE lessons SET homework_description = $2 WHERE id = $1", [lessonId, homework]);

  async function insertManual(userId: string) {
    await db.pool.query(
      `INSERT INTO deadlines (id, user_id, title, description, subject, due_date, status)
       VALUES (gen_random_uuid(), $1, 'Своё', 'Параграф 1', 'Алгебра', '2026-10-05T06:00:00Z', 'PENDING')`,
      [userId],
    );
  }

  const deadlinesOf = async (userId: string) =>
    (await db.pool.query("SELECT * FROM deadlines WHERE user_id = $1 ORDER BY title", [userId])).rows;
  const complete = (userId: string) =>
    db.pool.query("UPDATE deadlines SET status = 'COMPLETED', completed_at = NOW() WHERE user_id = $1", [userId]);

  it("перенос срока ждёт отметку о напоминании и снимает её: о новом сроке напомнят (BE-257)", async () => {
    const student = await insertUser(CLASS);
    const lesson = await insertLesson(await insertSchedule("2026-10-01"), "Упр. 5");
    await sync.execute(lesson);
    const [deadline] = await deadlinesOf(student);
    const claim = await db.pool.connect();
    try {
      await claim.query("BEGIN");
      await claim.query("SELECT 1 FROM deadlines WHERE id = $1 FOR SHARE", [deadline.id]);
      await claim.query("INSERT INTO deadline_notifications (deadline_id, notification_type) VALUES ($1, '24h')", [deadline.id]);
      await insertLesson(await insertSchedule("2026-10-20"), null);
      const moved = sync.execute(lesson);
      await waitUntilBlocked();
      await claim.query("COMMIT");
      expect((await moved).isSuccess).toBe(true);
    } finally {
      claim.release(true);
    }

    expect((await deadlinesOf(student))[0].due_date).not.toEqual(deadline.due_date);
    expect((await db.pool.query("SELECT 1 FROM deadline_notifications")).rows).toEqual([]);
  });

  async function waitUntilBlocked(): Promise<void> {
    for (let i = 0; i < 200; i++) {
      const { rows } = await db.pool.query(
        "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
      );
      if (rows[0].n > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error("Запрос не дошёл до блокировки");
  }

  it("дедлайн получают действующие ученики класса (10А = 10-А), остальные — нет", async () => {
    const inClass = [await insertUser(CLASS), await insertUser("10а")];
    const outside = [
      await insertUser("11-А"),
      await insertUser(null),
      await insertUser(CLASS, { role: "TEACHER" }),
      await insertUser(CLASS, { active: false }),
      await insertUser(CLASS, { deleted: true }),
    ];
    const lessonId = await insertLesson(await insertSchedule("2026-10-01"), " Параграф 1 ");

    expect((await sync.execute(lessonId)).value).toEqual({ created: 2, updated: 0, removed: 0 });

    for (const id of inClass) {
      expect(await deadlinesOf(id)).toEqual([
        expect.objectContaining({
          title: "Алгебра: Домашнее задание", description: "Параграф 1", subject: "Алгебра",
          status: "PENDING", source_lesson_id: lessonId, due_date: new Date("2026-10-08T15:00:00.000Z"),
        }),
      ]);
    }
    for (const id of outside) expect(await deadlinesOf(id)).toEqual([]);
  });

  it("срок — ближайший следующий урок предмета этого класса", async () => {
    const student = await insertUser(CLASS);
    const lessonId = await insertLesson(await insertSchedule("2026-10-01"), "Параграф 1");
    await insertLesson(await insertSchedule("2026-10-02", "11-А"), null);
    const next = await insertSchedule("2026-10-05");
    await insertLesson(next, null, "Физика", "08:30");
    await insertLesson(next, null, "алгебра", "12:00");
    await insertLesson(next, null, "Алгебра", "9:30");
    await insertLesson(await insertSchedule("2026-10-07"), null);

    await sync.execute(lessonId);

    expect((await deadlinesOf(student))[0].due_date).toEqual(new Date("2026-10-05T06:30:00.000Z"));
  });

  it("расписание без букв и цифр в названии класса не задевает учеников без класса", async () => {
    const student = await insertUser(null);
    const lessonId = await insertLesson(await insertSchedule("2026-10-01", "—"), "Параграф 1");

    expect((await sync.execute(lessonId)).value).toEqual({ created: 0, updated: 0, removed: 0 });
    expect(await deadlinesOf(student)).toEqual([]);
  });

  it("правка обновляет текст и срок, не трогая выполненный и созданный вручную", async () => {
    const [pending, done] = [await insertUser(CLASS), await insertUser(CLASS)];
    const lessonId = await insertLesson(await insertSchedule("2026-10-01"), "Параграф 1");
    await sync.execute(lessonId);
    await complete(done);
    await insertManual(pending);
    const [doneBefore, id] = [await deadlinesOf(done), (await deadlinesOf(pending))[0].id];
    await db.pool.query("INSERT INTO deadline_notifications (deadline_id, notification_type) VALUES ($1, '24h')", [id]);

    await setHomework(lessonId, "Параграф 2");
    expect((await sync.execute(lessonId)).value).toEqual({ created: 0, updated: 1, removed: 0 });

    const reminders = async () => (await db.pool.query("SELECT 1 FROM deadline_notifications")).rowCount;
    expect(await reminders()).toBe(1);

    await insertLesson(await insertSchedule("2026-10-05"), null);
    await sync.execute(lessonId);

    const [auto, manual] = await deadlinesOf(pending);
    expect(auto).toMatchObject({ id, description: "Параграф 2", due_date: new Date("2026-10-05T06:00:00.000Z") });
    expect(manual).toMatchObject({ title: "Своё", description: "Параграф 1", source_lesson_id: null });
    expect(await deadlinesOf(done)).toEqual(doneBefore);
    // Срок сдвинулся — напоминание о нём должно уйти заново
    expect(await reminders()).toBe(0);
  });

  it("повтор без изменений ничего не пишет", async () => {
    const student = await insertUser(CLASS);
    const lessonId = await insertLesson(await insertSchedule("2026-10-01"), "Параграф 1");
    await sync.execute(lessonId);
    const before = await deadlinesOf(student);

    expect((await sync.execute(lessonId)).value).toEqual({ created: 0, updated: 0, removed: 0 });
    expect(await deadlinesOf(student)).toEqual(before);
  });

  it("очистка ДЗ удаляет незавершённые, выполненный и ручной остаются", async () => {
    const [pending, done] = [await insertUser(CLASS), await insertUser(CLASS)];
    const lessonId = await insertLesson(await insertSchedule("2026-10-01"), "Параграф 1");
    await sync.execute(lessonId);
    await complete(done);
    await insertManual(pending);

    await setHomework(lessonId, null);
    expect((await sync.execute(lessonId)).value).toEqual({ created: 0, updated: 0, removed: 1 });

    expect((await deadlinesOf(pending)).map((d) => d.title)).toEqual(["Своё"]);
    expect(await deadlinesOf(done)).toHaveLength(1);
  });

  it("удаление урока убирает незавершённые; выполненный остаётся без ссылки на урок", async () => {
    const [pending, done] = [await insertUser(CLASS), await insertUser(CLASS)];
    const scheduleId = await insertSchedule("2026-10-01");
    const lessonId = await insertLesson(scheduleId, "Параграф 1");
    await sync.execute(lessonId);
    await complete(done);
    await insertManual(pending);

    const remove = new DeleteLessonFromScheduleUseCase(new PostgresScheduleRepository(db.pool));
    expect((await remove.execute({ scheduleId: randomUUID(), lessonId })).isFailure).toBe(true);
    expect((await remove.execute({ scheduleId: await insertSchedule("2026-10-02"), lessonId })).isFailure).toBe(true);
    expect(await deadlinesOf(pending)).toHaveLength(2);

    expect((await remove.execute({ scheduleId, lessonId })).isSuccess).toBe(true);

    expect((await deadlinesOf(pending)).map((d) => d.title)).toEqual(["Своё"]);
    expect(await deadlinesOf(done)).toEqual([expect.objectContaining({ status: "COMPLETED", source_lesson_id: null })]);
    expect((await sync.execute(lessonId)).value).toEqual({ created: 0, updated: 0, removed: 0 });
  });

  it("удаление во время синхронизации не оставляет висящих дедлайнов", async () => {
    const student = await insertUser(CLASS);
    const scheduleId = await insertSchedule("2026-10-01");
    const lessonId = await insertLesson(scheduleId, "Параграф 1");
    const repo = new PostgresDeadlineRepository(db.pool);
    const holder = await db.pool.connect();
    try {
      // Строка ученика занята: синхронизация встаёт на вставке, уже держа урок
      await holder.query("BEGIN");
      await holder.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [student]);
      const syncing = new AutoHomeworkSyncUseCase(repo).execute(lessonId);
      await waitUntilBlocked();
      const removing = new PostgresScheduleRepository(db.pool).deleteLesson(scheduleId, lessonId);
      await new Promise((resolve) => setTimeout(resolve, 200));
      await holder.query("COMMIT");

      expect((await syncing).value.created).toBe(1);
      expect((await removing).isSuccess).toBe(true);
    } finally {
      holder.release();
    }
    expect(await deadlinesOf(student)).toEqual([]);
  });

  it("updateHomework пишет текст и признак, неизвестный урок — LESSON_NOT_FOUND (BE-256)", async () => {
    const schedules = new PostgresScheduleRepository(db.pool);
    const id = await insertLesson(await insertSchedule("2026-10-01"), null);
    const stored = async () =>
      (await db.pool.query("SELECT has_homework, homework_description FROM lessons WHERE id = $1", [id])).rows[0];

    expect((await schedules.updateHomework(id, "§ 3")).isSuccess).toBe(true);
    expect(await stored()).toEqual({ has_homework: true, homework_description: "§ 3" });
    expect((await schedules.updateHomework(id, null)).isSuccess).toBe(true);
    expect(await stored()).toEqual({ has_homework: false, homework_description: null });
    for (const unknown of [randomUUID(), "abc"]) {
      expect((await schedules.updateHomework(unknown, "x")).error).toBe(LESSON_NOT_FOUND);
    }
  });

  it("пересчёт берёт только ДЗ последнего прошлого дня предмета с невыполненными дедлайнами (BE-256)", async () => {
    const deadlines = new PostgresDeadlineRepository(db.pool);
    await insertUser(CLASS);
    const [old, last, today] = [await insertSchedule("2026-10-01"), await insertSchedule("2026-10-03"), await insertSchedule("2026-10-06")];
    const lessons = {
      old: await insertLesson(old, "Старое"),
      last: await insertLesson(last, "Последнее", "алгебра"),
      notSynced: await insertLesson(last, "Без дедлайнов", "Алгебра", "12:00"),
      physics: await insertLesson(last, "Физика", "Физика", "13:00"),
      foreign: await insertLesson(await insertSchedule("2026-10-05", "11-А"), "Чужое"),
    };
    for (const id of [lessons.old, lessons.last, lessons.physics, lessons.foreign]) await sync.execute(id);

    expect((await deadlines.findPreviousHomeworkLessonIds(today, "Алгебра")).value).toEqual([lessons.last]);

    await db.pool.query("UPDATE deadlines SET status = 'COMPLETED' WHERE source_lesson_id = $1", [lessons.last]);
    expect((await deadlines.findPreviousHomeworkLessonIds(today, "Алгебра")).value).toEqual([]);
    expect((await deadlines.findPreviousHomeworkLessonIds(old, "Алгебра")).value).toEqual([]);
    expect((await deadlines.findPreviousHomeworkLessonIds("abc", "Алгебра")).value).toEqual([]);
  });

  it("параллельные правки одного урока: без дублей и с последним текстом", async () => {
    const students = await Promise.all(Array.from({ length: 5 }, () => insertUser(CLASS)));
    const lessonId = await insertLesson(await insertSchedule("2026-10-01"), "Параграф 0");

    const results = await Promise.all(
      Array.from({ length: 10 }, async (_, i) => {
        await setHomework(lessonId, `Параграф ${i}`);
        return sync.execute(lessonId);
      }),
    );

    expect(results.every((r) => r.isSuccess)).toBe(true);
    const { rows } = await db.pool.query("SELECT homework_description AS text FROM lessons WHERE id = $1", [lessonId]);
    for (const id of students) {
      expect((await deadlinesOf(id)).map((d) => d.description)).toEqual([rows[0].text]);
    }
  });

  it("синхронизация ждёт незакоммиченную правку урока и берёт её текст", async () => {
    const student = await insertUser(CLASS);
    const lessonId = await insertLesson(await insertSchedule("2026-10-01"), "Старый");
    const editor = await db.pool.connect();
    try {
      await editor.query("BEGIN");
      await editor.query("UPDATE lessons SET homework_description = 'Новый' WHERE id = $1", [lessonId]);
      const syncing = sync.execute(lessonId);
      await waitUntilBlocked();
      await editor.query("COMMIT");
      expect((await syncing).isSuccess).toBe(true);
    } finally {
      editor.release();
    }
    expect((await deadlinesOf(student)).map((d) => d.description)).toEqual(["Новый"]);
  });

  it("БД не допускает второй дедлайн ученика по уроку, ручные не ограничены", async () => {
    const student = await insertUser(CLASS);
    const lessonId = await insertLesson(await insertSchedule("2026-10-01"), "Параграф 1");
    await sync.execute(lessonId);
    await insertManual(student);
    await insertManual(student);

    await expect(
      db.pool.query(
        `INSERT INTO deadlines (id, user_id, title, description, due_date, status, source_lesson_id)
         VALUES (gen_random_uuid(), $1, 'Дубль', '', NOW(), 'PENDING', $2)`,
        [student, lessonId],
      ),
    ).rejects.toThrow(/uq_deadlines_source_lesson_user/);
  });

  it("создание урока с ДЗ через use case создаёт дедлайны; длинный предмет помещается", async () => {
    const [student, teacher] = [await insertUser(CLASS), await insertUser(null, { role: "TEACHER" })];
    const scheduleId = await insertSchedule("2026-10-01");
    const add = new AddLessonToScheduleUseCase(
      new PostgresScheduleRepository(db.pool), new PostgresUserRepository(db.pool), undefined, sync,
    );

    const added = await add.execute({
      scheduleId, subject: "Я".repeat(255), teacherId: teacher, startTime: "10:00", endTime: "10:45",
      roomNumber: "302", homeworkDescription: "Параграф 3",
    });

    expect(added.isSuccess).toBe(true);
    const [deadline] = await deadlinesOf(student);
    expect(deadline).toMatchObject({ description: "Параграф 3", source_lesson_id: added.value.id });
    expect(deadline.subject).toHaveLength(100);
  });

  it("сбой чтения — отказ и запись в лог, дедлайны не создаются", async () => {
    const student = await insertUser(CLASS);
    const lessonId = await insertLesson(await insertSchedule("2026-10-01"), "Параграф 1");
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined);
    await db.pool.query("ALTER TABLE schedules RENAME TO schedules_off");
    try {
      expect((await sync.execute(lessonId)).isFailure).toBe(true);
    } finally {
      await db.pool.query("ALTER TABLE schedules_off RENAME TO schedules");
    }
    expect(log).toHaveBeenCalled();
    expect(await deadlinesOf(student)).toEqual([]);
  });
});
