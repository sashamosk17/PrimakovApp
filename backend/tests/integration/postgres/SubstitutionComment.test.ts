/**
 * BE-213: комментарий к замене хранится в lessons.substitution_comment, а не в описании ДЗ.
 * Миграция 046 переносит уже записанные `[Замена: ...]`. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";
import { Lesson } from "../../../src/domain/entities/Lesson";
import { Schedule } from "../../../src/domain/entities/Schedule";
import { Room } from "../../../src/domain/value-objects/Room";
import { TimeSlot } from "../../../src/domain/value-objects/TimeSlot";
import { PostgresScheduleRepository } from "../../../src/infrastructure/database/postgres/PostgresScheduleRepository";
import { Result } from "../../../src/shared/Result";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const MIGRATION = join(__dirname, "../../../src/infrastructure/database/migrations/046_AddLessonSubstitutionComment.sql");
const DAY = new Date("2026-10-01T00:00:00.000Z");

describeWithDb("Комментарий к замене учителя (Postgres, BE-213)", () => {
  let db: PgTestDatabase;
  let repo: PostgresScheduleRepository;
  let teacherId: string;

  beforeAll(async () => {
    db = await createTestDatabase("substitution_comment");
    repo = new PostgresScheduleRepository(db.pool);
  }, 180_000);
  beforeEach(async () => {
    await db.truncateAll();
    teacherId = await insertTeacher();
  });
  afterAll(() => db?.drop(), 180_000);

  async function insertTeacher(): Promise<string> {
    const id = randomUUID();
    await db.pool.query(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
       VALUES ($1, $2, 'unused-hash', 'Мария', 'Иванова', 'TEACHER', NOW(), NOW())`,
      [id, `${id}@primakov.school`],
    );
    return id;
  }

  const lessonOf = (comment?: string, start = "09:00", end = "09:45") =>
    new Lesson(
      randomUUID(), "Алгебра", teacherId, TimeSlot.create(start, end).value, Room.create("305", "A", 3).value, 3, true, "§5", undefined, comment,
    );

  async function saveDay(lessons: Lesson[]): Promise<Schedule> {
    const schedule = new Schedule(randomUUID(), "10-А", DAY, lessons, DAY);
    expect((await repo.save(schedule)).isSuccess).toBe(true);
    return schedule;
  }

  describe("репозиторий", () => {
    const expected = { homeworkDescription: "§5", substitutionComment: "болеет" };

    it("все способы чтения отдают комментарий", async () => {
      const { id } = await saveDay([lessonOf("болеет")]);
      const student = randomUUID();
      await db.pool.query(
        `INSERT INTO users (id, email, password_hash, first_name, last_name, role, group_name, created_at, updated_at)
         VALUES ($1, 'student@primakov.school', 'unused-hash', 'Иван', 'Петров', 'STUDENT', '10-А', NOW(), NOW())`,
        [student],
      );

      expect((await repo.findById(id))!.lessons[0]).toMatchObject(expected);
      expect((await repo.getScheduleByGroup("10-А")).value!.lessons[0]).toMatchObject(expected);
      expect((await repo.getScheduleByDate("10-А", DAY)).value!.lessons[0]).toMatchObject(expected);
      expect((await repo.getScheduleByUserId(student, DAY)).value!.lessons[0]).toMatchObject(expected);
      expect((await repo.getAll()).value[0].lessons[0]).toMatchObject(expected);
      expect((await repo.getLessonsByTeacher(teacherId, DAY)).value[0]).toMatchObject(expected);
    });

    it("комментарий переживает пересохранение расписания, добавление и удаление других уроков", async () => {
      const substituted = lessonOf("болеет");
      const extra = lessonOf(undefined, "10:00", "10:45");
      const { id } = await saveDay([substituted]);

      expect((await repo.save((await repo.findById(id))!)).isSuccess).toBe(true);
      expect((await repo.addLesson(id, extra, () => Result.ok())).isSuccess).toBe(true);
      expect((await repo.deleteLesson(id, extra.id)).isSuccess).toBe(true);

      expect((await repo.findById(id))!.lessons).toEqual([expect.objectContaining({ id: substituted.id, ...expected })]);
    });

    it("замена пишет комментарий, видит прежний под блокировкой и убирает его, если нового нет; ДЗ не меняет", async () => {
      const lesson = lessonOf();
      const { id } = await saveDay([lesson]);
      const seen: Array<string | undefined> = [];
      const substitute = (comment?: string) =>
        repo.substituteTeacher(lesson.id, id, (current) => {
          seen.push(current.substitutionComment);
          return Result.ok(
            new Lesson(
              current.id, current.subject, teacherId, current.timeSlot, current.room, current.floor, current.hasHomework, undefined, undefined, comment,
            ),
          );
        });

      expect((await substitute("болеет")).isSuccess).toBe(true);
      expect((await repo.findById(id))!.lessons[0]).toMatchObject(expected);
      expect((await substitute()).isSuccess).toBe(true);

      const saved = (await repo.findById(id))!.lessons[0];
      expect(saved.substitutionComment).toBeUndefined();
      expect(saved.homeworkDescription).toBe("§5");
      expect(seen).toEqual([undefined, "болеет"]);
    });
  });

  describe("миграция 046", () => {
    /** Состояние до 046: колонки нет, комментарий — в описании ДЗ. */
    async function migrateHomework(homework: string | null) {
      const lesson = lessonOf();
      await saveDay([lesson]);
      await db.pool.query("ALTER TABLE lessons DROP COLUMN IF EXISTS substitution_comment");
      await db.pool.query("UPDATE lessons SET homework_description = $1", [homework]);
      const sql = readFileSync(MIGRATION, "utf8");
      await db.pool.query(sql);
      await db.pool.query(sql); // повторный запуск ничего не меняет
      const { rows } = await db.pool.query("SELECT homework_description AS homework, substitution_comment AS comment FROM lessons");
      return rows[0];
    }

    it.each<[string, string | null, string | null, string | null]>([
      ["только замена", "[Замена: болеет]", null, "болеет"],
      ["ДЗ и замена", "§5, № 1 | 2 | [Замена: болеет]", "§5, № 1 | 2", "болеет"],
      ["несколько замен — остаётся последняя", "§5 | [Замена: болеет] | [Замена: отпуск]", "§5", "отпуск"],
      ["несколько замен без ДЗ", "[Замена: болеет] | [Замена: отпуск]", null, "отпуск"],
      ["скобки и перенос строки внутри", "§5\n№ 3 | [Замена: болеет [грипп]\nдо пятницы]", "§5\n№ 3", "болеет [грипп]\nдо пятницы"],
      ["пустое ДЗ и пустой комментарий", "  | [Замена:  ]", null, null],
      ["без замены", "§5 | № 3", "§5 | № 3", null],
      ["пометка внутри текста ДЗ", "Тема [Замена: переменной] и № 3", "Тема [Замена: переменной] и № 3", null],
      ["ДЗ, похожее на замену", "Тема [Замена: переменной]", "Тема [Замена: переменной]", null],
      ["нет ДЗ", null, null, null],
    ])("%s", async (_name, before, homework, comment) => {
      await expect(migrateHomework(before)).resolves.toEqual({ homework, comment });
    });

    it("слишком длинный старый комментарий обрезается, а не останавливает миграцию", async () => {
      const { homework, comment } = await migrateHomework(`§5 | [Замена: ${"я".repeat(1200)}]`);

      expect(homework).toBe("§5");
      expect(comment).toBe("я".repeat(1000));
    });
  });
});
