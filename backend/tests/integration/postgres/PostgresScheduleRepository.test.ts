/**
 * SQL PostgresScheduleRepository на настоящем Postgres (BE-43c).
 * Каждый публичный метод вызывается на реальной БД. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 * Даты расписания в домене — UTC-полночь календарного дня (`new Date("YYYY-MM-DD")`, как в контроллере);
 * набор нужно гонять и при TZ=UTC, и при TZ=Europe/Moscow.
 */
import { randomUUID } from "crypto";
import { Pool } from "pg";
import { PostgresScheduleRepository } from "../../../src/infrastructure/database/postgres/PostgresScheduleRepository";
import { Schedule } from "../../../src/domain/entities/Schedule";
import { Lesson } from "../../../src/domain/entities/Lesson";
import { TimeSlot } from "../../../src/domain/value-objects/TimeSlot";
import { Room } from "../../../src/domain/value-objects/Room";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const PASSWORD_HASH = "$2b$10$abcdefghijklmnopqrstuuJ3J0k4mY9k1oWvQ6c0b3Qv8bS4vY5Zq";

interface UserOptions {
  role?: string;
  firstName?: string;
  lastName?: string;
  groupName?: string | null;
  deleted?: boolean;
}

async function insertUser(pool: Pool, options: UserOptions = {}): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name, role, group_name, deleted_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())`,
    [
      id,
      `${id}@primakov.school`,
      PASSWORD_HASH,
      options.firstName ?? "Иван",
      options.lastName ?? "Петров",
      options.role ?? "STUDENT",
      options.groupName === undefined ? "10А" : options.groupName,
      options.deleted ? new Date() : null,
    ],
  );
  return id;
}

interface LessonOptions {
  id?: string;
  subject?: string;
  start?: string;
  end?: string;
  room?: string;
  building?: string;
  floor?: number;
  hasHomework?: boolean;
  homework?: string;
}

function makeLesson(teacherId: string, options: LessonOptions = {}): Lesson {
  const floor = options.floor ?? 3;
  return new Lesson(
    options.id ?? randomUUID(),
    options.subject ?? "Алгебра",
    teacherId,
    TimeSlot.create(options.start ?? "09:00", options.end ?? "09:45").value,
    Room.create(options.room ?? "305", options.building ?? "A", floor).value,
    floor,
    options.hasHomework ?? false,
    options.homework,
  );
}

function makeSchedule(groupId: string, date: string, lessons: Lesson[] = [], id = randomUUID()): Schedule {
  const createdAt = new Date("2026-09-01T06:00:00.000Z");
  return new Schedule(id, groupId, new Date(date), lessons, createdAt, createdAt);
}

describeWithDb("PostgresScheduleRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresScheduleRepository;
  let teacherId: string;

  beforeAll(async () => {
    db = await createTestDatabase("schedule_repo");
    repo = new PostgresScheduleRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    teacherId = await insertUser(db.pool, { role: "TEACHER", firstName: "Мария", lastName: "Иванова", groupName: null });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  /** Ошибки репозитория пишутся в console.error — в тестах на сбой глушим шум. */
  function silenceErrors(): jest.SpyInstance {
    return jest.spyOn(console, "error").mockImplementation(() => undefined);
  }

  async function saveOk(schedule: Schedule): Promise<void> {
    const result = await repo.save(schedule);
    expect(result.isSuccess).toBe(true);
  }

  async function setUpdatedAt(id: string, iso: string): Promise<void> {
    await db.pool.query("UPDATE schedules SET updated_at = $2 WHERE id = $1", [id, iso]);
  }

  describe("save и findById", () => {
    it("сохраняет расписание со всеми полями уроков и читает его обратно", async () => {
      const schedule = makeSchedule("10А", "2026-10-01", [
        makeLesson(teacherId, { subject: "Физика", start: "10:00", end: "10:45", room: "404", floor: 4, hasHomework: true, homework: "§12, задачи 1–3" }),
        makeLesson(teacherId, { subject: "Алгебра", start: "09:00", end: "09:45" }),
      ]);

      await saveOk(schedule);
      const found = await repo.findById(schedule.id);

      expect(found).toBeDefined();
      expect(found!.groupId).toBe("10А");
      expect(found!.date.toISOString()).toBe("2026-10-01T00:00:00.000Z");
      expect(found!.createdAt.toISOString()).toBe("2026-09-01T06:00:00.000Z");
      expect(found!.lessons.map((l) => l.subject)).toEqual(["Алгебра", "Физика"]);
      const physics = found!.lessons[1];
      expect(physics).toMatchObject({
        id: schedule.lessons[0].id,
        teacherId,
        floor: 4,
        hasHomework: true,
        homeworkDescription: "§12, задачи 1–3",
        teacherName: "Мария Иванова",
      });
      expect(physics.timeSlot.startTime).toBe("10:00");
      expect(physics.timeSlot.endTime).toBe("10:45");
      expect(physics.room.number).toBe("404");
      expect(physics.room.building).toBe("A");
      expect(physics.room.floor).toBe(4);
      expect(found!.lessons[0].homeworkDescription).toBeUndefined();
      expect(found!.lessons[0].hasHomework).toBe(false);
    });

    it("урок без учителя читается с пустым teacherId и без имени учителя", async () => {
      const schedule = makeSchedule("10А", "2026-10-01", [makeLesson("")]);

      await saveOk(schedule);
      const found = await repo.findById(schedule.id);

      expect(found!.lessons[0].teacherId).toBe("");
      expect(found!.lessons[0].teacherName).toBeUndefined();
    });

    it("пустой этаж и корпус в строке урока заменяются значениями по умолчанию", async () => {
      const schedule = makeSchedule("10А", "2026-10-01", [makeLesson(teacherId)]);
      await saveOk(schedule);
      await db.pool.query("UPDATE lessons SET floor = NULL, room_building = '' WHERE schedule_id = $1", [schedule.id]);

      const found = await repo.findById(schedule.id);

      expect(found!.lessons[0].floor).toBe(1);
      expect(found!.lessons[0].room.building).toBe("A");
      expect(found!.lessons[0].room.floor).toBe(1);
    });

    it("расписание без уроков сохраняется с пустым списком", async () => {
      const schedule = makeSchedule("10А", "2026-10-01");

      await saveOk(schedule);

      expect((await repo.findById(schedule.id))!.lessons).toEqual([]);
    });

    it("findById: неизвестный id — undefined, не-UUID — undefined без исключения", async () => {
      silenceErrors();

      await expect(repo.findById(randomUUID())).resolves.toBeUndefined();
      await expect(repo.findById("not-a-uuid")).resolves.toBeUndefined();
    });

    it("findById: сбой БД — исключение, а не «не найдено» (BE-144)", async () => {
      const query = jest.spyOn(db.pool, "query").mockRejectedValueOnce(new Error("connection lost") as never);

      await expect(repo.findById(randomUUID())).rejects.toThrow("connection lost");
      query.mockRestore();
    });

    it("повторный save обновляет класс и дату и заменяет уроки целиком", async () => {
      const id = randomUUID();
      await saveOk(makeSchedule("10А", "2026-10-01", [makeLesson(teacherId), makeLesson(teacherId, { start: "10:00", end: "10:45" })], id));
      await setUpdatedAt(id, "2026-09-01T06:00:00.000Z");
      const replacement = makeLesson(teacherId, { subject: "История", start: "11:00", end: "11:45" });

      await saveOk(makeSchedule("10Б", "2026-10-02", [replacement], id));

      const found = await repo.findById(id);
      expect(found!.groupId).toBe("10Б");
      expect(found!.date.toISOString()).toBe("2026-10-02T00:00:00.000Z");
      expect(found!.lessons.map((l) => l.id)).toEqual([replacement.id]);
      expect(found!.updatedAt.getTime()).toBeGreaterThan(new Date("2026-09-01T06:00:00.000Z").getTime());
      const { rows } = await db.pool.query("SELECT count(*)::int AS n FROM lessons");
      expect(rows[0].n).toBe(1);
    });

    it("прочитанное и снова сохранённое расписание не сдвигается по дате", async () => {
      const schedule = makeSchedule("10А", "2026-10-01", [makeLesson(teacherId)]);
      await saveOk(schedule);

      for (let i = 0; i < 3; i++) {
        const found = await repo.findById(schedule.id);
        await saveOk(found!);
      }

      const { rows } = await db.pool.query("SELECT to_char(date, 'YYYY-MM-DD') AS d FROM schedules WHERE id = $1", [schedule.id]);
      expect(rows[0].d).toBe("2026-10-01");
      expect((await repo.findById(schedule.id))!.date.toISOString()).toBe("2026-10-01T00:00:00.000Z");
    });

    it("повторный save сохраняет изменённые поля урока", async () => {
      const schedule = makeSchedule("10А", "2026-10-01", [makeLesson(teacherId)]);
      await saveOk(schedule);
      schedule.lessons[0].hasHomework = true;
      schedule.lessons[0].homeworkDescription = "Упр. 5";

      const result = await repo.save(schedule);

      expect(result.isSuccess).toBe(true);
      expect((await repo.findById(schedule.id))!.lessons[0]).toMatchObject({ hasHomework: true, homeworkDescription: "Упр. 5" });
    });

    it("сбой на уроке откатывает новое расписание целиком и возвращает соединение в пул", async () => {
      silenceErrors();
      const lessonId = randomUUID();
      const broken = makeSchedule("10А", "2026-10-01", [makeLesson(teacherId, { id: lessonId }), makeLesson(teacherId, { id: lessonId })]);

      const result = await repo.save(broken);

      expect(result.isFailure).toBe(true);
      expect(result.error).toBe("Failed to save schedule");
      await expect(repo.findById(broken.id)).resolves.toBeUndefined();
      expect(db.pool.totalCount).toBe(db.pool.idleCount);
      await saveOk(makeSchedule("10А", "2026-10-01", [makeLesson(teacherId)]));
    });

    it("сбой при обновлении оставляет прежние уроки и дату", async () => {
      silenceErrors();
      const id = randomUUID();
      const original = makeLesson(teacherId);
      await saveOk(makeSchedule("10А", "2026-10-01", [original], id));
      const lessonId = randomUUID();

      const result = await repo.save(
        makeSchedule("10А", "2026-10-05", [makeLesson(teacherId, { id: lessonId }), makeLesson(teacherId, { id: lessonId })], id),
      );

      expect(result.isFailure).toBe(true);
      const found = await repo.findById(id);
      expect(found!.date.toISOString()).toBe("2026-10-01T00:00:00.000Z");
      expect(found!.lessons.map((l) => l.id)).toEqual([original.id]);
    });
  });

  describe("createIfAbsent (BE-171)", () => {
    it("создаёт расписание с уроками, на занятый день возвращает существующее с его уроками", async () => {
      const first = makeSchedule("10А", "2026-10-01", [makeLesson(teacherId)]);
      const second = makeSchedule("10А", "2026-10-01", [makeLesson(teacherId, { subject: "Химия" })]);

      expect((await repo.createIfAbsent(first)).value).toBe(first);
      const existing = await repo.createIfAbsent(second);

      expect(existing.value.id).toBe(first.id);
      expect(existing.value.lessons.map((l) => l.subject)).toEqual(["Алгебра"]);
      await expect(repo.findById(second.id)).resolves.toBeUndefined();
    });

    it("сбой на уроке — fail, расписание не создано, соединение возвращено", async () => {
      silenceErrors();
      const id = randomUUID();
      const broken = makeSchedule("10А", "2026-10-01", [makeLesson(teacherId, { id }), makeLesson(teacherId, { id })]);

      expect((await repo.createIfAbsent(broken)).isFailure).toBe(true);

      await expect(repo.findById(broken.id)).resolves.toBeUndefined();
      expect(db.pool.totalCount).toBe(db.pool.idleCount);
    });

    it("save нового расписания на занятый день — fail, прежнее не меняется", async () => {
      silenceErrors();
      const first = makeSchedule("10А", "2026-10-01");
      await saveOk(first);

      expect((await repo.save(makeSchedule("10А", "2026-10-01"))).isFailure).toBe(true);

      expect((await repo.getScheduleByDate("10А", first.date)).value!.id).toBe(first.id);
    });
  });

  describe("getScheduleByGroup", () => {
    it("возвращает расписание класса на самую позднюю дату с уроками", async () => {
      await saveOk(makeSchedule("10А", "2026-10-01", [makeLesson(teacherId)]));
      const latest = makeSchedule("10А", "2026-10-03", [makeLesson(teacherId, { subject: "Химия" })]);
      await saveOk(latest);
      await saveOk(makeSchedule("10Б", "2026-10-09"));

      const result = await repo.getScheduleByGroup("10А");

      expect(result.isSuccess).toBe(true);
      expect(result.value!.id).toBe(latest.id);
      expect(result.value!.date.toISOString()).toBe("2026-10-03T00:00:00.000Z");
      expect(result.value!.lessons.map((l) => l.subject)).toEqual(["Химия"]);
    });

    it("класс без расписания — ok(null); имя класса сравнивается точно", async () => {
      await saveOk(makeSchedule("10А", "2026-10-01"));

      await expect(repo.getScheduleByGroup("10Б")).resolves.toMatchObject({ isSuccess: true, value: null });
      await expect(repo.getScheduleByGroup("10а")).resolves.toMatchObject({ isSuccess: true, value: null });
      await expect(repo.getScheduleByGroup("%")).resolves.toMatchObject({ isSuccess: true, value: null });
    });

    it("испорченный урок в БД — fail, а не исключение", async () => {
      silenceErrors();
      const schedule = makeSchedule("10А", "2026-10-01", [makeLesson(teacherId)]);
      await saveOk(schedule);
      await db.pool.query("UPDATE lessons SET start_time = '' WHERE schedule_id = $1", [schedule.id]);

      await expect(repo.getScheduleByGroup("10А")).resolves.toMatchObject({ isFailure: true, error: "Failed to get schedule" });
    });

    it("сбой запроса — fail", async () => {
      silenceErrors();
      jest.spyOn(db.pool, "query").mockRejectedValueOnce(new Error("connection lost") as never);

      await expect(repo.getScheduleByGroup("10А")).resolves.toMatchObject({ isFailure: true, error: "Failed to get schedule" });
    });
  });

  describe("getScheduleByDate", () => {
    it("находит расписание класса ровно на указанный день", async () => {
      const target = makeSchedule("10А", "2026-10-02", [makeLesson(teacherId)]);
      await saveOk(makeSchedule("10А", "2026-10-01"));
      await saveOk(target);
      await saveOk(makeSchedule("10А", "2026-10-03"));
      await saveOk(makeSchedule("10Б", "2026-10-02"));

      const result = await repo.getScheduleByDate("10А", new Date("2026-10-02"));

      expect(result.value!.id).toBe(target.id);
      expect(result.value!.date.toISOString()).toBe("2026-10-02T00:00:00.000Z");
      expect(result.value!.lessons).toHaveLength(1);
    });

    it("нет расписания на день — ok(null)", async () => {
      await saveOk(makeSchedule("10А", "2026-10-01"));

      await expect(repo.getScheduleByDate("10А", new Date("2026-10-02"))).resolves.toMatchObject({ isSuccess: true, value: null });
    });

    it("сбой запроса — fail", async () => {
      silenceErrors();
      jest.spyOn(db.pool, "query").mockRejectedValueOnce(new Error("connection lost") as never);

      await expect(repo.getScheduleByDate("10А", new Date("2026-10-02"))).resolves.toMatchObject({
        isFailure: true,
        error: "Failed to get schedule",
      });
    });
  });

  describe("getScheduleByUserId", () => {
    it("находит расписание класса пользователя на день", async () => {
      const studentId = await insertUser(db.pool, { groupName: "10А" });
      const target = makeSchedule("10А", "2026-10-02", [makeLesson(teacherId)]);
      await saveOk(target);
      await saveOk(makeSchedule("10Б", "2026-10-02"));

      const result = await repo.getScheduleByUserId(studentId, new Date("2026-10-02"));

      expect(result.value!.id).toBe(target.id);
    });

    it("удалённый пользователь, пользователь без класса, неизвестный и не-UUID id — ok(null)", async () => {
      await saveOk(makeSchedule("10А", "2026-10-02"));
      const deletedId = await insertUser(db.pool, { groupName: "10А", deleted: true });
      const noGroupId = await insertUser(db.pool, { groupName: null });
      const day = new Date("2026-10-02");

      for (const id of [deletedId, noGroupId, randomUUID(), "not-a-uuid"]) {
        await expect(repo.getScheduleByUserId(id, day)).resolves.toMatchObject({ isSuccess: true, value: null });
      }
    });

    it("сбой запроса класса пользователя — fail", async () => {
      silenceErrors();
      jest.spyOn(db.pool, "query").mockRejectedValueOnce(new Error("connection lost") as never);

      await expect(repo.getScheduleByUserId(randomUUID(), new Date("2026-10-02"))).resolves.toMatchObject({
        isFailure: true,
        error: "Failed to get schedule",
      });
    });
  });

  describe("getLessonsByTeacher (BE-167)", () => {
    const day = new Date("2026-10-02");

    it("уроки учителя за день из всех классов одним запросом, по времени начала", async () => {
      const namesakeId = await insertUser(db.pool, { role: "TEACHER", firstName: "Мария", lastName: "Иванова", groupName: null });
      await saveOk(makeSchedule("10А", "2026-10-02", [
        makeLesson(teacherId, { subject: "Физика", start: "11:00", end: "11:45", hasHomework: true, homework: "§12" }),
        makeLesson(namesakeId, { subject: "Химия", start: "10:00", end: "10:45" }),
      ]));
      await saveOk(makeSchedule("10Б", "2026-10-02", [makeLesson(teacherId, { start: "09:00", end: "09:45" })]));
      await saveOk(makeSchedule("10А", "2026-10-01", [makeLesson(teacherId, { subject: "Вчера" })]));
      await saveOk(makeSchedule("10А", "2026-10-03", [makeLesson(teacherId, { subject: "Завтра" })]));
      const query = jest.spyOn(db.pool, "query");

      const result = await repo.getLessonsByTeacher(teacherId, day);

      expect(query).toHaveBeenCalledTimes(1);
      expect(result.value.map((l) => l.subject)).toEqual(["Алгебра", "Физика"]);
      expect(result.value[1]).toMatchObject({ teacherId, teacherName: "Мария Иванова", hasHomework: true, homeworkDescription: "§12" });
    });

    it("учитель без уроков и не-UUID id — пустой список", async () => {
      await saveOk(makeSchedule("10А", "2026-10-02", [makeLesson(teacherId)]));

      for (const id of [randomUUID(), "not-a-uuid"]) {
        await expect(repo.getLessonsByTeacher(id, day)).resolves.toMatchObject({ isSuccess: true, value: [] });
      }
    });

    it("сбой БД — fail", async () => {
      silenceErrors();
      jest.spyOn(db.pool, "query").mockRejectedValueOnce(new Error("connection lost") as never);

      await expect(repo.getLessonsByTeacher(teacherId, day)).resolves.toMatchObject({
        isFailure: true,
        error: "Failed to get lessons",
      });
    });
  });

  describe("getRoomLessons", () => {
    it("занятия кабинета за период: корпус различается, границы включены, класс сужает и занятия, и дни", async () => {
      const inRoom = (start: string, end: string, subject: string) => makeLesson(teacherId, { start, end, subject, room: "777", building: "ZR" });
      await saveOk(makeSchedule("10А", "2026-11-02", [inRoom("10:00", "10:45", "Физика"), makeLesson(teacherId, { room: "777", building: "ZX" })]));
      await saveOk(makeSchedule("11Б", "2026-11-02", [inRoom("09:00", "09:45", "Право")]));
      await saveOk(makeSchedule("11Б", "2026-11-03"));
      await saveOk(makeSchedule("10А", "2026-11-04", [inRoom("09:00", "09:45", "Химия")]));
      await saveOk(makeSchedule("10А", "2026-11-05", [inRoom("09:00", "09:45", "Вне периода")]));
      const room = { building: "ZR", number: "777" };
      const brief = (r: Awaited<ReturnType<typeof repo.getRoomLessons>>) => r.value.lessons.map((l) => [l.date, l.groupId, l.lesson.subject]);

      const all = await repo.getRoomLessons(room, "2026-11-02", "2026-11-04");
      expect(all.value.scheduledDates).toEqual(["2026-11-02", "2026-11-03", "2026-11-04"]);
      expect(brief(all)).toEqual([["2026-11-02", "11Б", "Право"], ["2026-11-02", "10А", "Физика"], ["2026-11-04", "10А", "Химия"]]);
      expect(all.value.lessons[0].lesson.teacherName).toBeTruthy();

      const own = await repo.getRoomLessons(room, "2026-11-02", "2026-11-04", "10А");
      expect(own.value.scheduledDates).toEqual(["2026-11-02", "2026-11-04"]);
      expect(brief(own)).toEqual([["2026-11-02", "10А", "Физика"], ["2026-11-04", "10А", "Химия"]]);
    });

    it("сбой БД — fail", async () => {
      silenceErrors();
      jest.spyOn(db.pool, "query").mockRejectedValueOnce(new Error("connection lost") as never);
      await expect(repo.getRoomLessons({ building: "ZR", number: "777" }, "2026-11-02", "2026-11-04")).resolves.toMatchObject({ isFailure: true });
    });
  });

  describe("getGroupSubjects (FL-75)", () => {
    const subjects = async (groupId: string) => (await repo.getGroupSubjects(groupId, "2026-09-01", "2027-08-31")).value;

    it("предметы класса без повторов; границы дат включены, запись класса не важна", async () => {
      await saveOk(makeSchedule("10-А", "2026-09-01", [makeLesson(teacherId, { subject: "Физика" })]));
      await saveOk(makeSchedule("10а", "2027-08-31", [
        makeLesson(teacherId, { subject: "Физика" }), makeLesson(teacherId, { subject: "Химия", start: "10:00", end: "10:45" }),
      ]));
      await saveOk(makeSchedule("10-А", "2026-08-31", [makeLesson(teacherId, { subject: "Прошлый год" })]));
      await saveOk(makeSchedule("11-А", "2026-10-01", [makeLesson(teacherId, { subject: "Чужой класс" })]));

      expect((await subjects("10А")).sort()).toEqual(["Физика", "Химия"]);
    });

    it("класс без букв и цифр ни с чем не совпадает", async () => {
      await saveOk(makeSchedule("—", "2026-10-01", [makeLesson(teacherId)]));
      expect(await subjects("-")).toEqual([]);
    });

    it("сбой БД — отказ, а не пустой список", async () => {
      silenceErrors();
      jest.spyOn(db.pool, "query").mockImplementation(() => Promise.reject(new Error("db down")));
      expect((await repo.getGroupSubjects("10А", "2026-09-01", "2027-08-31")).isFailure).toBe(true);
    });
  });

  describe("getAll", () => {
    it("возвращает все расписания от поздних к ранним с уроками", async () => {
      const first = makeSchedule("10А", "2026-10-01", [makeLesson(teacherId)]);
      const last = makeSchedule("10Б", "2026-10-05", [makeLesson(teacherId), makeLesson(teacherId, { start: "10:00", end: "10:45" })]);
      const middle = makeSchedule("10А", "2026-10-03");
      for (const s of [first, last, middle]) await saveOk(s);

      const result = await repo.getAll();

      expect(result.isSuccess).toBe(true);
      expect(result.value!.map((s) => s.id)).toEqual([last.id, middle.id, first.id]);
      expect(result.value!.map((s) => s.date.toISOString().slice(0, 10))).toEqual(["2026-10-05", "2026-10-03", "2026-10-01"]);
      expect(result.value!.map((s) => s.lessons.length)).toEqual([2, 0, 1]);
    });

    it("пустая таблица — пустой список", async () => {
      await expect(repo.getAll()).resolves.toMatchObject({ isSuccess: true, value: [] });
    });

    it("сбой запроса — fail", async () => {
      silenceErrors();
      jest.spyOn(db.pool, "query").mockRejectedValueOnce(new Error("connection lost") as never);

      await expect(repo.getAll()).resolves.toMatchObject({ isFailure: true, error: "Failed to get schedules" });
    });
  });
});
