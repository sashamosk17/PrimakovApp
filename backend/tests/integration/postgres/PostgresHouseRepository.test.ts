/**
 * SQL PostgresHouseRepository на настоящем Postgres (BE-43g).
 * Каждый публичный метод вызывается на реальной БД. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { Pool } from "pg";
import { PostgresHouseRepository } from "../../../src/infrastructure/database/postgres/PostgresHouseRepository";
import {
  HouseName,
  HousePointTransaction,
} from "../../../src/domain/entities/HousePointTransaction";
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

interface TransactionFields {
  house?: HouseName;
  points?: number;
  studentId?: string;
  createdAt?: Date;
}

describeWithDb("PostgresHouseRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresHouseRepository;
  let teacherId: string;

  function makeTransaction(fields: TransactionFields = {}): HousePointTransaction {
    return new HousePointTransaction(
      randomUUID(),
      fields.house ?? "NORTH",
      fields.points ?? 10,
      "OLYMPIAD",
      "Победа в олимпиаде",
      teacherId,
      fields.studentId,
      fields.createdAt ?? at(1),
    );
  }

  beforeAll(async () => {
    db = await createTestDatabase("house_repo");
    repo = new PostgresHouseRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    teacherId = await insertUser(db.pool, "TEACHER");
  });

  afterAll(async () => {
    await db?.drop();
  });

  describe("addPoints", () => {
    it("сохраняет все поля начисления", async () => {
      const studentId = await insertUser(db.pool);
      const transaction = makeTransaction({ house: "WEST", points: 500, studentId });

      await repo.addPoints(transaction);

      expect(await repo.getRecentTransactions()).toEqual([transaction]);
    });

    it("сохраняет начисление Дому без ученика", async () => {
      await repo.addPoints(makeTransaction());

      const [saved] = await repo.getRecentTransactions();
      expect(saved.studentId).toBeUndefined();
    });

    it("отклоняет повторный id и несуществующего автора", async () => {
      const transaction = makeTransaction();
      await repo.addPoints(transaction);

      await expect(repo.addPoints(transaction)).rejects.toThrow();

      teacherId = randomUUID();
      await expect(repo.addPoints(makeTransaction())).rejects.toThrow();
    });
  });

  describe("getRecentTransactions", () => {
    it("отдаёт свежие первыми и не больше limit", async () => {
      const oldest = makeTransaction({ createdAt: at(1) });
      const newest = makeTransaction({ createdAt: at(3) });
      const middle = makeTransaction({ createdAt: at(2) });
      for (const transaction of [oldest, newest, middle]) await repo.addPoints(transaction);

      const recent = await repo.getRecentTransactions(2);

      expect(recent.map((t) => t.id)).toEqual([newest.id, middle.id]);
    });

    it("по умолчанию отдаёт 20 записей", async () => {
      for (let day = 1; day <= 21; day++) await repo.addPoints(makeTransaction({ createdAt: at(day) }));

      expect(await repo.getRecentTransactions()).toHaveLength(20);
    });

    it("читает начисление, у которого автор стёрт окончательно", async () => {
      await repo.addPoints(makeTransaction());

      await db.pool.query("DELETE FROM users WHERE id = $1", [teacherId]);

      const [saved] = await repo.getRecentTransactions();
      expect(saved.awardedBy).toBeNull();
    });
  });

  describe("getHouseStandings", () => {
    it("суммирует баллы и расставляет места по убыванию", async () => {
      await repo.addPoints(makeTransaction({ house: "SOUTH", points: 30 }));
      await repo.addPoints(makeTransaction({ house: "SOUTH", points: 25 }));
      await repo.addPoints(makeTransaction({ house: "WEST", points: 40 }));
      await repo.addPoints(makeTransaction({ house: "NORTH", points: 5 }));

      expect(await repo.getHouseStandings()).toEqual([
        { house: "SOUTH", totalPoints: 55, rank: 1 },
        { house: "WEST", totalPoints: 40, rank: 2 },
        { house: "NORTH", totalPoints: 5, rank: 3 },
        { house: "EAST", totalPoints: 0, rank: 4 },
      ]);
    });

    it("при равенстве баллов порядок Домов постоянный — по названию", async () => {
      const standings = await repo.getHouseStandings();

      expect(standings.map((s) => s.house)).toEqual(["EAST", "NORTH", "SOUTH", "WEST"]);
      expect(standings.map((s) => s.totalPoints)).toEqual([0, 0, 0, 0]);
    });
  });
});
