/**
 * Параллельные правки уроков на настоящем Postgres (BE-169): уроки не теряются, пересечения не проходят.
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { Pool } from "pg";
import { AddLessonToScheduleUseCase } from "../../../src/application/admin/AddLessonToScheduleUseCase";
import { DeleteLessonFromScheduleUseCase } from "../../../src/application/admin/DeleteLessonFromScheduleUseCase";
import { SubstituteTeacherUseCase } from "../../../src/application/admin/SubstituteTeacherUseCase";
import { Lesson } from "../../../src/domain/entities/Lesson";
import { Schedule } from "../../../src/domain/entities/Schedule";
import { Room } from "../../../src/domain/value-objects/Room";
import { TimeSlot } from "../../../src/domain/value-objects/TimeSlot";
import { PostgresScheduleRepository } from "../../../src/infrastructure/database/postgres/PostgresScheduleRepository";
import { PostgresUserRepository } from "../../../src/infrastructure/database/postgres/PostgresUserRepository";
import { Result } from "../../../src/shared/Result";
import { STORAGE_FAILURE } from "../../../src/shared/storageFailure";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const DAY = "2026-10-01";
const OLD = new Date("2026-09-01T06:00:00.000Z");

describeWithDb("Параллельные правки уроков (Postgres, BE-169)", () => {
  let db: PgTestDatabase;
  let repo: PostgresScheduleRepository;
  let teachers: string[];

  beforeAll(async () => {
    db = await createTestDatabase("schedule_lessons");
    repo = new PostgresScheduleRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    teachers = [];
    for (let i = 0; i < 6; i++) teachers.push(await insertTeacher());
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  async function insertTeacher(): Promise<string> {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES ($1, $2, 'unused-hash', 'Мария', 'Иванова', 'TEACHER', NOW(), NOW())`,
      [id, `${id}@primakov.school`],
    );
    return id;
  }

  const lessonOf = (teacherId: string, hour: number, homework?: string): Lesson =>
    new Lesson(
      randomUUID(),
      `Урок ${hour}`,
      teacherId,
      TimeSlot.create(`${hour}:00`, `${hour}:45`).value,
      Room.create(`3${hour}`, "A", 3).value,
      3,
      homework !== undefined,
      homework,
    );

  async function saveSchedule(groupId: string, lessons: Lesson[] = [], day = DAY): Promise<string> {
    const id = randomUUID();
    expect((await repo.save(new Schedule(id, groupId, new Date(day), lessons, OLD, OLD))).isSuccess).toBe(true);
    return id;
  }

  const useCases = (pool: Pool = db.pool) => {
    const schedules = new PostgresScheduleRepository(pool);
    const users = new PostgresUserRepository(pool);
    return {
      add: new AddLessonToScheduleUseCase(schedules, users),
      substitute: new SubstituteTeacherUseCase(schedules, users),
      remove: new DeleteLessonFromScheduleUseCase(schedules),
    };
  };

  const lessonInput = (scheduleId: string, teacherId: string, hour: number, roomNumber = `2${hour}`) => ({
    scheduleId,
    subject: `Новый ${hour}`,
    teacherId,
    startTime: `${hour}:00`,
    endTime: `${hour}:45`,
    roomNumber,
  });

  const lessonsOf = async (scheduleId: string) => (await repo.findById(scheduleId))!.lessons;
  const silenceErrors = () => jest.spyOn(console, "error").mockImplementation(() => undefined);

  /** Ждёт, пока другое соединение этой БД упрётся в блокировку. */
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

  it("параллельные добавления в одно расписание сохраняются все", async () => {
    const scheduleId = await saveSchedule("10-А");
    const { add } = useCases();

    const results = await Promise.all(teachers.map((id, i) => add.execute(lessonInput(scheduleId, id, 10 + i))));

    expect(results.map((r) => r.error)).toEqual(teachers.map(() => undefined));
    expect((await lessonsOf(scheduleId)).map((l) => l.id).sort()).toEqual(results.map((r) => r.value.id).sort());
    expect((await repo.findById(scheduleId))!.updatedAt.getTime()).toBeGreaterThan(OLD.getTime());
  });

  it("из параллельных уроков одного учителя в разных классах проходит один", async () => {
    const ids = await Promise.all(["10-А", "10-Б", "11-А", "11-Б"].map((group) => saveSchedule(group)));
    const { add } = useCases();

    const results = await Promise.all(ids.map((id, i) => add.execute(lessonInput(id, teachers[0], 10, `30${i}`))));

    expect(results.filter((r) => r.isSuccess)).toHaveLength(1);
    for (const failed of results.filter((r) => r.isFailure)) expect(failed.error).toContain("[TEACHER_COLLISION]");
    expect((await Promise.all(ids.map(lessonsOf))).flat()).toHaveLength(1);
  });

  it("из параллельных уроков в одном кабинете проходит один, в другой день кабинет свободен", async () => {
    const ids = await Promise.all(["10-А", "10-Б", "11-А"].map((group) => saveSchedule(group)));
    const otherDay = await saveSchedule("10-А", [], "2026-10-02");
    const { add } = useCases();

    const results = await Promise.all(ids.map((id, i) => add.execute(lessonInput(id, teachers[i], 10, "305"))));

    expect(results.filter((r) => r.isSuccess)).toHaveLength(1);
    for (const failed of results.filter((r) => r.isFailure)) expect(failed.error).toContain("[ROOM_COLLISION]");
    expect((await add.execute(lessonInput(otherDay, teachers[0], 10, "305"))).isSuccess).toBe(true);
  });

  it("добавление, удаление и замена одновременно: применяются все три", async () => {
    const [removed, substituted] = [lessonOf(teachers[0], 9), lessonOf(teachers[1], 10, "§5")];
    const scheduleId = await saveSchedule("10-А", [removed, substituted]);
    const { add, remove, substitute } = useCases();

    const results = await Promise.all([
      add.execute(lessonInput(scheduleId, teachers[2], 12)),
      remove.execute({ scheduleId, lessonId: removed.id }),
      substitute.execute({ lessonId: substituted.id, newTeacherId: teachers[3], comment: "болезнь" }),
      add.execute(lessonInput(scheduleId, teachers[4], 13)),
    ]);

    expect(results.map((r) => r.error)).toEqual([undefined, undefined, undefined, undefined]);
    const lessons = await lessonsOf(scheduleId);
    expect(lessons.map((l) => l.timeSlot.startTime)).toEqual(["10:00", "12:00", "13:00"]);
    expect(lessons[0]).toMatchObject({
      id: substituted.id,
      subject: "Урок 10",
      teacherId: teachers[3],
      hasHomework: true,
      homeworkDescription: "§5", substitutionComment: "болезнь",
    });
  });

  it("параллельные замены на одного учителя в разных классах: проходит одна", async () => {
    const [first, second] = [lessonOf(teachers[0], 10), lessonOf(teachers[1], 10)];
    const firstId = await saveSchedule("10-А", [first]);
    const secondId = await saveSchedule("10-Б", [second]);
    const { substitute } = useCases();

    const results = await Promise.all(
      [first, second].map((l) => substitute.execute({ lessonId: l.id, newTeacherId: teachers[2] })),
    );

    expect(results.filter((r) => r.isSuccess)).toHaveLength(1);
    expect(results.find((r) => r.isFailure)!.error).toContain("[TEACHER_COLLISION]");
    const saved = [...(await lessonsOf(firstId)), ...(await lessonsOf(secondId))];
    expect(saved.filter((l) => l.teacherId === teachers[2])).toHaveLength(1);
  });

  it("замена не затирает ДЗ, изменённое параллельно", async () => {
    const lesson = lessonOf(teachers[0], 10, "старое");
    const scheduleId = await saveSchedule("10-А", [lesson]);
    const editor = await db.pool.connect();
    try {
      await editor.query("BEGIN");
      await editor.query("UPDATE schedules SET updated_at = NOW() WHERE id = $1", [scheduleId]);
      await editor.query("UPDATE lessons SET homework_description = 'новое' WHERE id = $1", [lesson.id]);
      const substitution = useCases().substitute.execute({
        scheduleId, lessonId: lesson.id, newTeacherId: teachers[1], comment: "болезнь",
      });
      await waitUntilBlocked();
      await editor.query("COMMIT");

      expect((await substitution).isSuccess).toBe(true);
    } finally {
      // после COMMIT — пустая операция; при упавшей проверке снимает блокировки
      await editor.query("ROLLBACK");
      editor.release();
    }

    expect((await lessonsOf(scheduleId))[0]).toMatchObject({
      teacherId: teachers[1],
      homeworkDescription: "новое",
      substitutionComment: "болезнь",
    });
  });

  it("расписание удалено, пока добавление ждало блокировку, — Schedule not found", async () => {
    const scheduleId = await saveSchedule("10-А");
    const editor = await db.pool.connect();
    try {
      await editor.query("BEGIN");
      await editor.query("DELETE FROM schedules WHERE id = $1", [scheduleId]);
      const adding = useCases().add.execute(lessonInput(scheduleId, teachers[0], 10));
      await waitUntilBlocked();
      await editor.query("COMMIT");

      expect((await adding).error).toBe("Schedule not found");
    } finally {
      // после COMMIT — пустая операция; при упавшей проверке снимает блокировки
      await editor.query("ROLLBACK");
      editor.release();
    }
  });

  it("неизвестные и не-UUID id — прежние тексты ошибок", async () => {
    const scheduleId = await saveSchedule("10-А", [lessonOf(teachers[0], 10)]);
    const { add, remove, substitute } = useCases();
    const newTeacherId = teachers[1];

    for (const unknown of [randomUUID(), "not-a-uuid"]) {
      expect((await add.execute(lessonInput(unknown, teachers[1], 12))).error).toBe("Schedule not found");
      expect((await remove.execute({ scheduleId: unknown, lessonId: randomUUID() })).error).toBe("Schedule not found");
      expect((await remove.execute({ scheduleId, lessonId: unknown })).error).toBe("Lesson not found in schedule");
      expect((await substitute.execute({ lessonId: unknown, newTeacherId })).error).toBe("Schedule or lesson not found");
      expect((await substitute.execute({ scheduleId, lessonId: unknown, newTeacherId })).error).toBe("Lesson not found in schedule");
    }
    expect(await lessonsOf(scheduleId)).toHaveLength(1);
  });

  it("отказ не меняет updated_at", async () => {
    const lesson = lessonOf(teachers[0], 10);
    const scheduleId = await saveSchedule("10-А", [lesson]);
    const { add, remove } = useCases();

    expect((await add.execute(lessonInput(scheduleId, teachers[1], 10))).error).toContain("[GROUP_COLLISION]");
    expect((await remove.execute({ scheduleId, lessonId: randomUUID() })).isFailure).toBe(true);

    expect((await repo.findById(scheduleId))!.updatedAt.toISOString()).toBe(OLD.toISOString());
  });

  it("операциям хватает одного соединения: внутри транзакции нет запросов через пул", async () => {
    const lesson = lessonOf(teachers[0], 10);
    const scheduleId = await saveSchedule("10-А", [lesson]);
    const { rows } = await db.pool.query("SELECT current_database() AS name");
    const url = new URL(process.env.MIGRATION_TEST_DATABASE_URL as string);
    url.pathname = `/${rows[0].name}`;
    const single = new Pool({ connectionString: url.toString(), max: 1, connectionTimeoutMillis: 3000 });
    try {
      const { add, remove, substitute } = useCases(single);

      expect((await add.execute(lessonInput(scheduleId, teachers[1], 12))).isSuccess).toBe(true);
      expect((await substitute.execute({ lessonId: lesson.id, newTeacherId: teachers[2] })).isSuccess).toBe(true);
      expect((await remove.execute({ scheduleId, lessonId: lesson.id })).isSuccess).toBe(true);
    } finally {
      await single.end();
    }
    expect(await lessonsOf(scheduleId)).toHaveLength(1);
  });

  it.each(["FROM lessons", "INSERT INTO lessons"])(
    "сбой запроса «%s» — отказ хранилища; сбой ROLLBACK не скрывает исходную ошибку, соединение закрыто",
    async (failing) => {
      const scheduleId = await saveSchedule("10-А");
      const logged = silenceErrors();
      const client = await db.pool.connect();
      const original = client.query.bind(client) as (text: string, values?: unknown[]) => Promise<unknown>;
      jest.spyOn(client, "query").mockImplementation(((text: string, values?: unknown[]) => {
        if (text.includes(failing)) return Promise.reject(new Error("исходная ошибка"));
        if (text === "ROLLBACK") return Promise.reject(new Error("ошибка отката"));
        return original(text, values);
      }) as never);
      const release = jest.spyOn(client, "release");
      jest.spyOn(db.pool, "connect").mockImplementationOnce((async () => client) as never);

      const lesson = lessonOf(teachers[0], 10);
      const result = await repo.addLesson(scheduleId, lesson, () => Result.ok());

      expect(result.error).toBe(STORAGE_FAILURE);
      expect(JSON.stringify(logged.mock.calls.map((call) => call.map(String)))).toContain("исходная ошибка");
      expect(release).toHaveBeenCalledWith(expect.objectContaining({ message: "ошибка отката" }));
      jest.restoreAllMocks();
      expect(await lessonsOf(scheduleId)).toHaveLength(0);
    },
  );

  it("сбой подключения — отказ хранилища", async () => {
    const scheduleId = await saveSchedule("10-А");
    silenceErrors();
    jest.spyOn(db.pool, "connect").mockImplementationOnce((async () => {
      throw new Error("connection lost");
    }) as never);

    expect((await repo.deleteLesson(scheduleId, randomUUID())).error).toBe(STORAGE_FAILURE);
  });
});
