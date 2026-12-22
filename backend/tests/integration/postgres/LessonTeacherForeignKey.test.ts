/**
 * Миграция 038 (BE-69): внешний ключ lessons.teacher_id → users с ON DELETE SET NULL.
 * Урок без учителя в домене и API — teacherId "". Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import { PostgresScheduleRepository } from "../../../src/infrastructure/database/postgres/PostgresScheduleRepository";
import { Schedule } from "../../../src/domain/entities/Schedule";
import { Lesson } from "../../../src/domain/entities/Lesson";
import { TimeSlot } from "../../../src/domain/value-objects/TimeSlot";
import { Room } from "../../../src/domain/value-objects/Room";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const MIGRATION = join(__dirname, "../../../src/infrastructure/database/migrations/038_AddLessonTeacherForeignKey.sql");

const makeLesson = (teacherId: string) =>
  new Lesson(
    randomUUID(),
    "Алгебра",
    teacherId,
    TimeSlot.create("09:00", "09:45").value,
    Room.create("305", "A", 3).value,
    3,
    false,
  );

const makeSchedule = (lessons: Lesson[]) =>
  new Schedule(randomUUID(), "10А", new Date("2026-10-01"), lessons, new Date(), new Date());

describeWithDb("lessons.teacher_id: внешний ключ (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresScheduleRepository;

  beforeAll(async () => {
    db = await createTestDatabase("lesson_teacher_fk");
    repo = new PostgresScheduleRepository(db.pool);
  }, 180_000);
  beforeEach(() => db.truncateAll());
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  async function insertTeacher(): Promise<string> {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES ($1, $2, 'hash', 'Мария', 'Иванова', 'TEACHER', NOW(), NOW())`,
      [id, `${id}@primakov.school`],
    );
    return id;
  }

  async function storedTeacherIds(): Promise<(string | null)[]> {
    const { rows } = await db.pool.query("SELECT teacher_id FROM lessons");
    return rows.map((row) => row.teacher_id);
  }

  it("миграция обнуляет сирот, сохраняет остальные ссылки и безопасна при повторе", async () => {
    const teacherId = await insertTeacher();
    const schedule = makeSchedule([makeLesson(teacherId), makeLesson(teacherId)]);
    expect((await repo.save(schedule)).isSuccess).toBe(true);
    await db.pool.query("ALTER TABLE lessons DROP CONSTRAINT lessons_teacher_id_fkey");
    await db.pool.query("ALTER TABLE lessons ALTER COLUMN teacher_id SET NOT NULL");
    await db.pool.query("UPDATE lessons SET teacher_id = $2 WHERE id = $1", [schedule.lessons[0].id, randomUUID()]);
    const sql = readFileSync(MIGRATION, "utf8");

    await db.pool.query(sql);
    await db.pool.query(sql);

    expect(await storedTeacherIds()).toEqual(expect.arrayContaining([null, teacherId]));
    const { rows } = await db.pool.query(
      `SELECT conname, convalidated, confdeltype FROM pg_constraint
        WHERE conrelid = 'lessons'::regclass AND confrelid = 'users'::regclass AND contype = 'f'`,
    );
    expect(rows).toEqual([{ conname: "lessons_teacher_id_fkey", convalidated: true, confdeltype: "n" }]);
  });

  it("после удаления учителя урок читается без учителя и расписание сохраняется снова", async () => {
    const teacherId = await insertTeacher();
    const schedule = makeSchedule([makeLesson(teacherId)]);
    await repo.save(schedule);

    await db.pool.query("DELETE FROM users WHERE id = $1", [teacherId]);
    const found = await repo.findById(schedule.id);

    expect(found!.lessons[0].teacherId).toBe("");
    expect(found!.lessons[0].teacherName).toBeUndefined();
    expect((await repo.save(found!)).isSuccess).toBe(true);
    expect(await storedTeacherIds()).toEqual([null]);
  });

  it("урок с несуществующим учителем не сохраняется", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await repo.save(makeSchedule([makeLesson(randomUUID())]));

    expect(result.isFailure).toBe(true);
    expect(await storedTeacherIds()).toEqual([]);
  });
});
