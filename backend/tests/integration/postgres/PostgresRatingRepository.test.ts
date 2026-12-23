/**
 * SQL PostgresRatingRepository на настоящем Postgres (BE-43g).
 * Каждый публичный метод вызывается на реальной БД. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { Pool } from "pg";
import { PostgresRatingRepository } from "../../../src/infrastructure/database/postgres/PostgresRatingRepository";
import { Rating } from "../../../src/domain/entities/Rating";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

async function insertUser(pool: Pool, role = "STUDENT"): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
     VALUES ($1, $2, 'hash', 'Иван', 'Петров', $3, NOW(), NOW())`,
    [id, `${id}@primakov.school`, role],
  );
  return id;
}

const at = (day: number): Date => new Date(Date.UTC(2026, 9, day, 22, 30, 0));

interface RatingFields {
  teacherId?: string;
  userId?: string;
  value?: number;
  comment?: string;
  createdAt?: Date;
  updatedAt?: Date;
  version?: number;
  ipHash?: string;
}

describeWithDb("PostgresRatingRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresRatingRepository;
  let teacherId: string;
  let studentId: string;

  function makeRating(fields: RatingFields = {}): Rating {
    return new Rating(
      randomUUID(),
      fields.teacherId ?? teacherId,
      fields.userId ?? studentId,
      fields.value ?? 4,
      fields.createdAt ?? at(1),
      fields.comment ?? "Понятно объясняет",
      fields.updatedAt,
      fields.version ?? 0,
      fields.ipHash ?? "ip-hash",
    );
  }

  async function stored(): Promise<Rating[]> {
    const result = await repo.getAll();
    expect(result.isSuccess).toBe(true);
    return result.value;
  }

  beforeAll(async () => {
    db = await createTestDatabase("rating_repo");
    repo = new PostgresRatingRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    teacherId = await insertUser(db.pool, "TEACHER");
    studentId = await insertUser(db.pool);
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  describe("save", () => {
    it("сохраняет все поля отзыва", async () => {
      const rating = makeRating({ updatedAt: at(2) });

      expect((await repo.save(rating)).isSuccess).toBe(true);

      expect(await stored()).toEqual([rating]);
    });

    it("повторная оценка того же учителя обновляет отзыв, не меняя id и дату создания", async () => {
      const first = makeRating({ value: 2 });
      await repo.save(first);

      const result = await repo.save(makeRating({ value: 5, comment: "Передумал", createdAt: at(3) }));

      const [saved, ...others] = await stored();
      expect(others).toEqual([]);
      expect(result.value).toEqual(saved); // ответ — сохранённая строка, а не переданный отзыв (BE-163)
      expect(saved).toMatchObject({
        id: first.id,
        value: 5,
        comment: "Передумал",
        version: 1,
        createdAt: at(1),
        updatedAt: at(3),
      });
    });

    it.each([0, 6])("отклоняет оценку %i вне диапазона 1–5", async (value) => {
      jest.spyOn(console, "error").mockImplementation(() => undefined);

      const result = await repo.save(makeRating({ value }));

      expect(result.isFailure).toBe(true);
      expect(await stored()).toEqual([]);
    });

    it("отклоняет отзыв о несуществующем пользователе", async () => {
      jest.spyOn(console, "error").mockImplementation(() => undefined);

      const result = await repo.save(makeRating({ teacherId: randomUUID() }));

      expect(result.isFailure).toBe(true);
    });
  });

  describe("getByTeacher / getAll", () => {
    it("отдают свежие первыми, getByTeacher — только по своему учителю", async () => {
      const otherTeacherId = await insertUser(db.pool, "TEACHER");
      const old = makeRating({ createdAt: at(1) });
      const fresh = makeRating({ userId: await insertUser(db.pool), createdAt: at(3) });
      const foreign = makeRating({ teacherId: otherTeacherId, createdAt: at(2) });
      for (const rating of [old, fresh, foreign]) await repo.save(rating);

      const byTeacher = await repo.getByTeacher(teacherId);

      expect(byTeacher.value.map((r) => r.id)).toEqual([fresh.id, old.id]);
      expect((await stored()).map((r) => r.id)).toEqual([fresh.id, foreign.id, old.id]);
    });

    it("исчезают вместе со стёртым автором", async () => {
      await repo.save(makeRating());

      await db.pool.query("DELETE FROM users WHERE id = $1", [studentId]);

      expect(await stored()).toEqual([]);
    });

    it("getByTeacher с не-UUID — пустой список, а не сбой хранилища (BE-143)", async () => {
      const result = await repo.getByTeacher("not-a-uuid");

      expect(result.isSuccess).toBe(true);
      expect(result.value).toEqual([]);
    });
  });

  describe("update", () => {
    it("меняет оценку, комментарий и версию, когда версия совпадает", async () => {
      const rating = makeRating();
      await repo.save(rating);
      rating.value = 1;
      rating.comment = "Стало хуже";
      rating.ipHash = "new-ip-hash";

      expect((await repo.update(rating)).isSuccess).toBe(true);

      const [saved] = await stored();
      expect(saved).toMatchObject({ value: 1, comment: "Стало хуже", ipHash: "new-ip-hash", version: 1 });
      expect(saved.createdAt).toEqual(at(1));
      expect(saved.updatedAt).not.toEqual(at(1)); // updated_at ставит БД (NOW())
    });

    it("не перезаписывает отзыв с устаревшей версией", async () => {
      const rating = makeRating();
      await repo.save(rating);
      await repo.update(rating);
      rating.value = 1;

      const result = await repo.update(rating);

      expect(result.isFailure).toBe(true);
      expect((await stored())[0].value).toBe(4);
    });

    it("возвращает ошибку, когда БД отклоняет значение", async () => {
      jest.spyOn(console, "error").mockImplementation(() => undefined);
      const rating = makeRating();
      await repo.save(rating);
      rating.value = 6;

      expect((await repo.update(rating)).error).toBe("Failed to update rating");
    });
  });

  describe("модерация (BE-55)", () => {
    it("update сохраняет статус, и он читается из БД", async () => {
      const rating = makeRating();
      await repo.save(rating);
      rating.moderate("HIDDEN");

      expect((await repo.update(rating)).isSuccess).toBe(true);

      expect((await stored())[0].status).toBe("HIDDEN");
      expect((await repo.getByTeacher(teacherId)).value[0].status).toBe("HIDDEN");
      expect((await repo.getById(rating.id)).value?.status).toBe("HIDDEN");
    });

    it("повторная оценка не снимает скрытие", async () => {
      const rating = makeRating();
      await repo.save(rating);
      rating.moderate("HIDDEN");
      await repo.update(rating);

      await repo.save(makeRating({ comment: "Ещё раз" }));

      expect((await stored())[0]).toMatchObject({ status: "HIDDEN", comment: "Ещё раз" });
    });

    it("БД отклоняет неизвестный статус", async () => {
      await repo.save(makeRating());

      await expect(db.pool.query("UPDATE ratings SET status = 'DELETED'")).rejects.toThrow();
    });

    it("getById возвращает null для несуществующего отзыва", async () => {
      const result = await repo.getById(randomUUID());

      expect(result.isSuccess).toBe(true);
      expect(result.value).toBeNull();
    });

    it("delete удаляет только указанный отзыв", async () => {
      const removed = makeRating();
      const kept = makeRating({ userId: await insertUser(db.pool) });
      await repo.save(removed);
      await repo.save(kept);

      expect((await repo.delete(removed.id)).isSuccess).toBe(true);

      expect((await stored()).map((r) => r.id)).toEqual([kept.id]);
    });

    it("delete несуществующего отзыва — ошибка", async () => {
      expect((await repo.delete(randomUUID())).error).toBe("Rating not found");
    });
  });

  describe("deleteOlderThan", () => {
    it("удаляет только отзывы, созданные строго раньше границы", async () => {
      const expired = makeRating({ createdAt: at(1), updatedAt: at(5) });
      const boundary = makeRating({ userId: await insertUser(db.pool), createdAt: at(2) });
      await repo.save(expired);
      await repo.save(boundary);

      const result = await repo.deleteOlderThan(at(2));

      expect(result.value).toBe(1);
      expect((await stored()).map((r) => r.id)).toEqual([boundary.id]);
    });
  });

  describe("сбой БД", () => {
    it("каждый метод возвращает ошибку, а не бросает исключение", async () => {
      jest.spyOn(console, "error").mockImplementation(() => undefined);
      jest.spyOn(db.pool, "query").mockImplementation(() => {
        throw new Error("connection lost");
      });

      const results = [
        await repo.getByTeacher(teacherId),
        await repo.getAll(),
        await repo.save(makeRating()),
        await repo.update(makeRating()),
        await repo.deleteOlderThan(at(1)),
        await repo.getById(randomUUID()),
        await repo.delete(randomUUID()),
      ];

      expect(results.every((r) => r.isFailure)).toBe(true);
      expect(results.map((r) => r.error).join(" ")).not.toContain("connection lost");
    });
  });
});
