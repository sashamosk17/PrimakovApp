/**
 * SQL PostgresGradeRepository и PostgresSubjectRepository на настоящем Postgres (BE-43b).
 * Каждый публичный метод вызывается на реальной БД. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { Pool } from "pg";
import { PostgresGradeRepository } from "../../../src/infrastructure/database/postgres/PostgresGradeRepository";
import { PostgresSubjectRepository } from "../../../src/infrastructure/database/postgres/PostgresSubjectRepository";
import { PostgresUserRepository } from "../../../src/infrastructure/database/postgres/PostgresUserRepository";
import { AdminImportMeshGradesUseCase } from "../../../src/application/grades/AdminImportMeshGradesUseCase";
import { Grade } from "../../../src/domain/entities/Grade";
import {
  ASSIGNMENT_TARGET_NOT_FOUND,
  SUBJECT_EXISTS,
  SUBJECT_NOT_FOUND,
  TEACHER_ASSIGNMENT_NOT_FOUND,
} from "../../../src/domain/repositories/ISubjectRepository";
import { Subject } from "../../../src/domain/entities/Subject";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const PASSWORD_HASH = "$2b$10$abcdefghijklmnopqrstuuJ3J0k4mY9k1oWvQ6c0b3Qv8bS4vY5Zq";

async function insertUser(pool: Pool, role: string, firstName = "Иван", lastName = "Петров"): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())`,
    [id, `${id}@primakov.school`, PASSWORD_HASH, firstName, lastName, role],
  );
  return id;
}

interface GradeOptions {
  subjectName?: string;
  value?: number;
  weight?: number;
  date?: string;
  period?: string;
  topic?: string;
  id?: string;
}

function makeGrade(studentId: string, options: GradeOptions = {}): Grade {
  const subjectName = options.subjectName ?? "Алгебра";
  return new Grade(
    options.id ?? randomUUID(),
    studentId,
    `subj-${subjectName}`,
    subjectName,
    options.value ?? 5,
    options.weight ?? 1,
    options.date ?? "2026-10-01T09:00:00.000Z",
    options.period ?? "1 триместр",
    options.topic,
  );
}

describeWithDb("PostgresGradeRepository и PostgresSubjectRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let grades: PostgresGradeRepository;
  let subjects: PostgresSubjectRepository;

  beforeAll(async () => {
    db = await createTestDatabase("grades_repo");
    grades = new PostgresGradeRepository(db.pool);
    subjects = new PostgresSubjectRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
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

  describe("PostgresGradeRepository", () => {
    let studentId: string;

    beforeEach(async () => {
      studentId = await insertUser(db.pool, "STUDENT");
    });

    describe("saveBatch / findByStudentAndPeriod", () => {
      it("сохраняет оценки и читает все поля, дробные значения и вес — числа", async () => {
        const grade = makeGrade(studentId, {
          value: 4.5,
          weight: 1.5,
          date: "2026-10-02T07:30:00.000Z",
          topic: "Квадратные уравнения",
        });

        await grades.saveBatch([grade]);
        const found = await grades.findByStudentAndPeriod(studentId);

        expect(found).toHaveLength(1);
        expect(found[0]).toEqual(grade);
        expect(typeof found[0].value).toBe("number");
        expect(typeof found[0].weight).toBe("number");
      });

      it("оценка без темы читается с topic undefined", async () => {
        await grades.saveBatch([makeGrade(studentId)]);

        const [found] = await grades.findByStudentAndPeriod(studentId);

        expect(found.topic).toBeUndefined();
      });

      it("пустой список ничего не пишет", async () => {
        await grades.saveBatch([]);

        const { rows } = await db.pool.query("SELECT count(*)::int AS n FROM grades");
        expect(rows[0].n).toBe(0);
      });

      it("сортирует по дате по убыванию и возвращает только оценки ученика", async () => {
        const otherStudent = await insertUser(db.pool, "STUDENT", "Пётр", "Сидоров");
        await grades.saveBatch([
          makeGrade(studentId, { date: "2026-09-10T09:00:00.000Z", topic: "старая" }),
          makeGrade(studentId, { date: "2026-10-10T09:00:00.000Z", topic: "новая" }),
          makeGrade(studentId, { date: "2026-09-20T09:00:00.000Z", topic: "средняя" }),
          makeGrade(otherStudent, { topic: "чужая" }),
        ]);

        const found = await grades.findByStudentAndPeriod(studentId);

        expect(found.map((g) => g.topic)).toEqual(["новая", "средняя", "старая"]);
      });

      it("для неизвестного ученика возвращает пустой список", async () => {
        await grades.saveBatch([makeGrade(studentId)]);

        await expect(grades.findByStudentAndPeriod(randomUUID())).resolves.toEqual([]);
      });

      it("оценка с существующим id пропускается, возвращается число добавленных (BE-148)", async () => {
        const id = randomUUID();
        await expect(grades.saveBatch([makeGrade(studentId, { id, value: 3 })])).resolves.toBe(1);

        await expect(
          grades.saveBatch([makeGrade(studentId, { id, value: 5 }), makeGrade(studentId, { value: 4 })]),
        ).resolves.toBe(1);

        const found = await grades.findByStudentAndPeriod(studentId);
        expect(found.map((g) => g.value).sort()).toEqual([3, 4]);
      });

      it("повторный и параллельный импорт одного CSV не меняют число оценок (BE-148)", async () => {
        const users = new PostgresUserRepository(db.pool);
        await db.pool.query("UPDATE users SET group_name = '10А' WHERE id = $1", [studentId]);
        const rows = ["Алгебра", "Физика", "Химия", "Биология"].map((s) => `10А;Петров Иван;${s};5 5 4(1.5) 3;1 триместр`);
        const run = (lines: string[]) =>
          new AdminImportMeshGradesUseCase(grades, users).execute({ csvData: lines.join("\n") });

        const parallel = await Promise.all([run(rows), run([...rows].reverse()), run(rows)]);
        const repeated = await run(rows);

        expect(parallel.reduce((sum, r) => sum + r.value.importedGradesCount, 0)).toBe(16);
        expect(repeated.value).toMatchObject({ importedGradesCount: 0, skippedGradesCount: 16 });
        await expect(grades.findByStudentAndPeriod(studentId)).resolves.toHaveLength(16);
      });

      it("сбой одной оценки откатывает весь пакет", async () => {
        const unknownStudent = randomUUID();

        await expect(
          grades.saveBatch([makeGrade(studentId), makeGrade(unknownStudent)]),
        ).rejects.toThrow(/foreign key/);

        const { rows } = await db.pool.query("SELECT count(*)::int AS n FROM grades");
        expect(rows[0].n).toBe(0);
      });

      it("после отката соединение возвращается в пул и следующий пакет сохраняется", async () => {
        await expect(grades.saveBatch([makeGrade(randomUUID())])).rejects.toThrow();

        await grades.saveBatch([makeGrade(studentId)]);

        await expect(grades.findByStudentAndPeriod(studentId)).resolves.toHaveLength(1);
      });
    });

    describe("replaceImported (BE-204)", () => {
      const NOW = new Date("2026-10-08T09:00:00.000Z");
      const YEAR = { from: new Date("2026-08-31T21:00:00.000Z"), to: new Date("2027-08-31T21:00:00.000Z") };

      const importRows = async (...rows: string[]) => {
        const useCase = new AdminImportMeshGradesUseCase(grades, new PostgresUserRepository(db.pool), () => NOW);
        return (await useCase.execute({ csvData: rows.join("\n") })).value;
      };
      const row = (subject: string, marks: string, name = "Петров Иван") => `10А;${name};${subject};${marks};1 триместр`;
      const saved = async (id = studentId) =>
        (await grades.findByStudentAndPeriod(id)).map((g) => `${g.subjectName} ${g.value}(${g.weight})`).sort();

      beforeEach(async () => {
        await db.pool.query("UPDATE users SET group_name = '10А'");
      });

      it("3 → 5 и удалённая оценка: остаются оценки файла, неизменённая не переписана, другой предмет цел", async () => {
        await importRows(row("Алгебра", "3 4(1.5) 2"), row("Физика", "3"));
        const kept = (await grades.findByStudentAndPeriod(studentId)).find((g) => g.value === 4);

        const result = await importRows(row(" алгебра ", "5 4(1.5)"));

        expect(result).toMatchObject({ importedGradesCount: 1, skippedGradesCount: 1, removedGradesCount: 2 });
        expect(await saved()).toEqual(["Алгебра 4(1.5)", "Физика 3(1)", "алгебра 5(1)"]);
        expect(await grades.findByStudentAndPeriod(studentId)).toContainEqual(kept);
      });

      it("повтор файла с весом, который колонка округляет, ничего не меняет", async () => {
        await importRows(row("Алгебра", "5(1.25) 5 5"));

        await expect(importRows(row("Алгебра", "5(1.25) 5 5"))).resolves.toMatchObject({
          importedGradesCount: 0, skippedGradesCount: 3, removedGradesCount: 0,
        });
      });

      it("ошибочная строка и пустая ячейка не удаляют оценки", async () => {
        await importRows(row("Алгебра", "3"), row("Физика", "4"));

        const result = await importRows(row("Алгебра", "5(0)"), row("Алгебра", "5"), row("Физика", ""));

        expect(result).toMatchObject({ importedGradesCount: 0, removedGradesCount: 0 });
        expect(result.errors).toHaveLength(3);
        expect(await saved()).toEqual(["Алгебра 3(1)", "Физика 4(1)"]);
      });

      it("оценка с датой вне учебного года не удаляется, на границе — удаляется", async () => {
        await grades.saveBatch([
          makeGrade(studentId, { value: 2, date: "2026-08-31T20:59:59.000Z" }),
          makeGrade(studentId, { value: 3, date: "2026-08-31T21:00:00.000Z" }),
        ]);

        await expect(importRows(row("Алгебра", "5"))).resolves.toMatchObject({ removedGradesCount: 1 });
        expect(await saved()).toEqual(["Алгебра 2(1)", "Алгебра 5(1)"]);
      });

      it("сбой вставки откатывает и удаление", async () => {
        await grades.saveBatch([makeGrade(studentId, { value: 3 })]);

        await expect(
          grades.replaceImported([makeGrade(studentId, { value: 5 }), makeGrade(randomUUID())], YEAR),
        ).rejects.toThrow(/foreign key/);

        expect(await saved()).toEqual(["Алгебра 3(1)"]);
      });

      it("параллельные импорты разных ведомостей: итог — одна из них целиком, без deadlock", async () => {
        const other = await insertUser(db.pool, "STUDENT", "Пётр", "Сидоров");
        await db.pool.query("UPDATE users SET group_name = '10А'");
        const names = ["Петров Иван", "Сидоров Пётр"];
        const first = names.map((name) => row("Алгебра", "5 5 4", name));
        const second = [...names].reverse().map((name) => row("Алгебра", "3 2", name));
        const sheets = [["Алгебра 4(1)", "Алгебра 5(1)", "Алгебра 5(1)"], ["Алгебра 2(1)", "Алгебра 3(1)"]];

        for (let i = 0; i < 15; i++) {
          await db.pool.query("DELETE FROM grades");
          await Promise.all([importRows(...first), importRows(...second), importRows(...first), importRows(...second)]);

          const result = await saved();
          expect(sheets).toContainEqual(result);
          expect(await saved(other)).toEqual(result);
        }
      });
    });

    describe("фильтр по периоду", () => {
      beforeEach(async () => {
        await grades.saveBatch([
          makeGrade(studentId, { period: "1 триместр", topic: "t1" }),
          makeGrade(studentId, { period: "2 триместр", topic: "t2" }),
          makeGrade(studentId, { period: "3 триместр", topic: "t3" }),
          makeGrade(studentId, { period: "Итог", topic: "итог" }),
          makeGrade(studentId, { period: "Годовая аттестация", topic: "год" }),
        ]);
      });

      async function topicsFor(period?: string): Promise<string[]> {
        const found = await grades.findByStudentAndPeriod(studentId, period);
        return found.map((g) => g.topic!).sort();
      }

      it.each([
        ["1 триместр", ["t1"]],
        ["2 триместр", ["t2"]],
        ["3 триместр", ["t3"]],
      ])("«%s» возвращает только свой триместр", async (period, expected) => {
        await expect(topicsFor(period)).resolves.toEqual(expected);
      });

      it("короткая форма «2» находит 2 триместр", async () => {
        await expect(topicsFor("2")).resolves.toEqual(["t2"]);
      });

      it("«Итог» находит итоговые и годовые оценки", async () => {
        await expect(topicsFor("Итог")).resolves.toEqual(["год", "итог"]);
      });

      // ILIKE по кириллице без учёта регистра требует UTF-8 локали кластера (не C/POSIX).
      it("регистр периода не важен", async () => {
        await expect(topicsFor("ИТОГ")).resolves.toEqual(["год", "итог"]);
      });

      it("без периода и с пустой строкой возвращает все оценки", async () => {
        await expect(topicsFor()).resolves.toHaveLength(5);
        await expect(topicsFor("")).resolves.toHaveLength(5);
      });

      it("неизвестный период возвращает пустой список", async () => {
        await expect(topicsFor("Четверть")).resolves.toEqual([]);
      });

      describe("период с годом (импорт МЭШ)", () => {
        beforeEach(async () => {
          await grades.saveBatch([makeGrade(studentId, { period: "1 триместр 2026", topic: "t1-2026" })]);
        });

        it("цифра года не совпадает с номером триместра", async () => {
          await expect(topicsFor("2 триместр")).resolves.toEqual(["t2"]);
          await expect(topicsFor("2")).resolves.toEqual(["t2"]);
        });

        it("свой триместр находится и с годом", async () => {
          await expect(topicsFor("1 триместр")).resolves.toEqual(["t1", "t1-2026"]);
        });
      });

      it.each(["%", "_", "%%", "\\"])("спецсимвол LIKE «%s» не работает как шаблон", async (period) => {
        await expect(topicsFor(period)).resolves.toEqual([]);
      });

      it("спецсимволы в периоде ищутся буквально", async () => {
        await grades.saveBatch([makeGrade(studentId, { period: "Модуль_А%", topic: "мод" })]);
        await expect(topicsFor("Модуль_А%")).resolves.toEqual(["мод"]);
        await expect(topicsFor("Модуль_")).resolves.toEqual(["мод"]);
      });
    });

    describe("getStudentSummary", () => {
      it("группирует по предмету и считает взвешенное среднее", async () => {
        await grades.saveBatch([
          makeGrade(studentId, { subjectName: "Алгебра", value: 5, weight: 2 }),
          makeGrade(studentId, { subjectName: "Алгебра", value: 2, weight: 1 }),
          makeGrade(studentId, { subjectName: "Физика", value: 4.5, weight: 1 }),
        ]);

        const summary = await grades.getStudentSummary(studentId);
        const bySubject = new Map(summary.map((s) => [s.subjectName, s]));

        expect(summary).toHaveLength(2);
        expect(bySubject.get("Алгебра")).toMatchObject({ averageScore: 4, periodMark: 4 });
        expect(bySubject.get("Алгебра")!.grades).toHaveLength(2);
        expect(bySubject.get("Физика")).toMatchObject({ averageScore: 4.5, periodMark: 5 });
      });

      it("учитывает фильтр периода", async () => {
        await grades.saveBatch([
          makeGrade(studentId, { subjectName: "Алгебра", value: 5, period: "1 триместр" }),
          makeGrade(studentId, { subjectName: "Алгебра", value: 2, period: "2 триместр" }),
        ]);

        const summary = await grades.getStudentSummary(studentId, "1 триместр");

        expect(summary).toHaveLength(1);
        expect(summary[0]).toMatchObject({ subjectName: "Алгебра", averageScore: 5 });
      });

      it("без оценок возвращает пустой список", async () => {
        await expect(grades.getStudentSummary(studentId)).resolves.toEqual([]);
      });
    });
  });

  describe("PostgresSubjectRepository", () => {
    const CREATED_AT = new Date("2026-01-15T10:00:00.000Z");
    const UPDATED_AT = new Date("2026-02-01T12:00:00.000Z");

    function makeSubject(name: string, description?: string): Subject {
      return new Subject(randomUUID(), name, description, CREATED_AT, UPDATED_AT);
    }

    async function createSubject(name: string, description?: string): Promise<Subject> {
      const result = await subjects.create(makeSubject(name, description));
      expect(result.isSuccess).toBe(true);
      return result.value!;
    }

    describe("create / findById / findByName / findAll", () => {
      it("create сохраняет все поля и возвращает созданный предмет", async () => {
        const subject = makeSubject("  Алгебра  ", "Профильный уровень");

        const result = await subjects.create(subject);

        expect(result.isSuccess).toBe(true);
        expect(result.value).toEqual(
          new Subject(subject.id, "Алгебра", "Профильный уровень", CREATED_AT, UPDATED_AT),
        );
        await expect(subjects.findById(subject.id)).resolves.toEqual(result.value);
      });

      it("предмет без описания читается с description null", async () => {
        const created = await createSubject("Физика");

        const found = await subjects.findById(created.id);

        expect(found!.description).toBeNull();
      });

      it("findByName не зависит от регистра и пробелов по краям", async () => {
        const created = await createSubject("Английский язык");

        await expect(subjects.findByName("  английский ЯЗЫК ")).resolves.toEqual(created);
        await expect(subjects.findByName("Английский")).resolves.toBeUndefined();
      });

      it("create отклоняет дубликат имени в другом регистре", async () => {
        await createSubject("Химия");

        const result = await subjects.create(makeSubject("ХИМИЯ"));

        expect(result.isFailure).toBe(true);
        expect(result.error).toMatch(/already exists/);
        const all = await subjects.findAll();
        expect(all.value).toHaveLength(1);
      });

      it("create с занятым id возвращает ошибку, а не бросает", async () => {
        const created = await createSubject("История");
        silenceErrors();

        const result = await subjects.create(
          new Subject(created.id, "География", undefined, CREATED_AT, UPDATED_AT),
        );

        expect(result.isFailure).toBe(true);
        expect(result.error).not.toMatch(/pkey/);
      });

      it("параллельное создание с одним именем: второй — SUBJECT_EXISTS (BE-144)", async () => {
        const make = () => new Subject(randomUUID(), "Гонка", undefined, CREATED_AT, UPDATED_AT);

        const results = await Promise.all([subjects.create(make()), subjects.create(make())]);

        expect(results.filter((r) => r.isSuccess)).toHaveLength(1);
        expect(results.find((r) => r.isFailure)!.error).toBe(SUBJECT_EXISTS);
      });

      it("findById и findByName: сбой БД — исключение, а не «не найдено» (BE-144)", async () => {
        const query = jest.spyOn(db.pool, "query").mockRejectedValue(new Error("connection lost") as never);

        await expect(subjects.findById(randomUUID())).rejects.toThrow("connection lost");
        await expect(subjects.findByName("История")).rejects.toThrow("connection lost");
        query.mockRestore();
      });

      it("findAll сортирует по имени", async () => {
        await createSubject("Физика");
        await createSubject("Алгебра");
        await createSubject("Биология");

        const result = await subjects.findAll();

        expect(result.isSuccess).toBe(true);
        expect(result.value!.map((s) => s.name)).toEqual(["Алгебра", "Биология", "Физика"]);
      });

      it("findById для неизвестного и не-UUID id возвращает undefined", async () => {
        silenceErrors();

        await expect(subjects.findById(randomUUID())).resolves.toBeUndefined();
        await expect(subjects.findById("subj-math")).resolves.toBeUndefined();
      });
    });

    describe("delete", () => {
      it("удаляет предмет и его назначения учителям", async () => {
        const teacherId = await insertUser(db.pool, "TEACHER");
        const subject = await createSubject("Литература");
        await subjects.assignTeacherSubject(teacherId, subject.id);

        const result = await subjects.delete(subject.id);

        expect(result.isSuccess).toBe(true);
        await expect(subjects.findById(subject.id)).resolves.toBeUndefined();
        const assignments = await subjects.getAllAssignments();
        expect(assignments.value).toEqual([]);
      });

      it("удаление несуществующего предмета, повторное и по не-UUID id — SUBJECT_NOT_FOUND (BE-173)", async () => {
        const subject = await createSubject("Алгебра");
        await subjects.delete(subject.id);

        for (const id of [randomUUID(), subject.id, "subj-math"]) {
          expect((await subjects.delete(id)).error).toBe(SUBJECT_NOT_FOUND);
        }
      });

      it("параллельное удаление предмета: успех только у одного запроса (BE-173)", async () => {
        const subject = await createSubject("Алгебра");

        const results = await Promise.all([subjects.delete(subject.id), subjects.delete(subject.id)]);

        expect(results.filter((r) => r.isSuccess)).toHaveLength(1);
        expect(results.find((r) => r.isFailure)?.error).toBe(SUBJECT_NOT_FOUND);
      });

      it("сбой БД при удалении — не «не найдено» (BE-173)", async () => {
        silenceErrors();
        const query = jest.spyOn(db.pool, "query").mockRejectedValue(new Error("connection lost") as never);

        const deleted = await subjects.delete(randomUUID());
        const removed = await subjects.removeTeacherSubject(randomUUID(), randomUUID());
        query.mockRestore();

        expect(deleted.error).toBe("Failed to delete subject");
        expect(removed.error).toBe("Failed to remove teacher subject");
      });
    });

    describe("назначения учителей", () => {
      let teacherId: string;
      let algebra: Subject;
      let physics: Subject;

      beforeEach(async () => {
        teacherId = await insertUser(db.pool, "TEACHER", "Мария", "Иванова");
        physics = await createSubject("Физика");
        algebra = await createSubject("Алгебра");
      });

      it("assign и getTeacherSubjects: предметы учителя по имени", async () => {
        await subjects.assignTeacherSubject(teacherId, physics.id);
        await subjects.assignTeacherSubject(teacherId, algebra.id);

        const result = await subjects.getTeacherSubjects(teacherId);

        expect(result.isSuccess).toBe(true);
        expect(result.value).toEqual([algebra, physics]);
      });

      it("повторное назначение не создаёт дубликат", async () => {
        await subjects.assignTeacherSubject(teacherId, algebra.id);

        const again = await subjects.assignTeacherSubject(teacherId, algebra.id);

        expect(again.isSuccess).toBe(true);
        const { rows } = await db.pool.query("SELECT count(*)::int AS n FROM teacher_subjects");
        expect(rows[0].n).toBe(1);
      });

      it("назначение несуществующего предмета возвращает ошибку", async () => {
        silenceErrors();

        const result = await subjects.assignTeacherSubject(teacherId, randomUUID());

        expect(result.error).toBe(ASSIGNMENT_TARGET_NOT_FOUND);
      });

      it("assign с не-UUID id отклоняется без запроса к БД", async () => {
        const query = jest.spyOn(db.pool, "query");

        const result = await subjects.assignTeacherSubject("teacher-1", algebra.id);

        expect(result.isFailure).toBe(true);
        expect(result.error).toBe(ASSIGNMENT_TARGET_NOT_FOUND);
        expect(query).not.toHaveBeenCalled();
      });

      it("getTeacherSubjects для не-UUID и для учителя без предметов — пустой список", async () => {
        await expect(subjects.getTeacherSubjects("teacher-1")).resolves.toMatchObject({
          isSuccess: true,
          value: [],
        });
        await expect(subjects.getTeacherSubjects(teacherId)).resolves.toMatchObject({
          isSuccess: true,
          value: [],
        });
      });

      it("removeTeacherSubject снимает только указанное назначение", async () => {
        await subjects.assignTeacherSubject(teacherId, algebra.id);
        await subjects.assignTeacherSubject(teacherId, physics.id);

        const result = await subjects.removeTeacherSubject(teacherId, algebra.id);

        expect(result.isSuccess).toBe(true);
        const remaining = await subjects.getTeacherSubjects(teacherId);
        expect(remaining.value).toEqual([physics]);
      });

      it("removeTeacherSubject без такого назначения — TEACHER_ASSIGNMENT_NOT_FOUND, остальные целы (BE-173)", async () => {
        await subjects.assignTeacherSubject(teacherId, algebra.id);
        await subjects.assignTeacherSubject(teacherId, physics.id);
        await subjects.removeTeacherSubject(teacherId, physics.id);

        for (const [teacher, subject] of [
          ["teacher-1", algebra.id],
          [randomUUID(), algebra.id],
          [teacherId, randomUUID()],
          [teacherId, physics.id],
        ]) {
          expect((await subjects.removeTeacherSubject(teacher, subject)).error).toBe(TEACHER_ASSIGNMENT_NOT_FOUND);
        }
        await expect(subjects.getTeacherSubjects(teacherId)).resolves.toMatchObject({
          value: [algebra],
        });
      });

      it("getAllAssignments: имя учителя и предмета, сортировка по предмету", async () => {
        const otherTeacher = await insertUser(db.pool, "TEACHER", "Олег", "Смирнов");
        await subjects.assignTeacherSubject(teacherId, physics.id);
        await subjects.assignTeacherSubject(otherTeacher, algebra.id);

        const result = await subjects.getAllAssignments();

        expect(result.isSuccess).toBe(true);
        expect(result.value).toEqual([
          {
            teacherId: otherTeacher,
            subjectId: algebra.id,
            createdAt: expect.any(Date),
            teacherName: "Олег Смирнов",
            subjectName: "Алгебра",
          },
          {
            teacherId,
            subjectId: physics.id,
            createdAt: expect.any(Date),
            teacherName: "Мария Иванова",
            subjectName: "Физика",
          },
        ]);
      });

      it("удаление учителя снимает его назначения", async () => {
        await subjects.assignTeacherSubject(teacherId, algebra.id);

        await db.pool.query("DELETE FROM users WHERE id = $1", [teacherId]);

        await expect(subjects.getAllAssignments()).resolves.toMatchObject({ value: [] });
      });
    });
  });
});
