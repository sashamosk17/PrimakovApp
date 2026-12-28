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
import { houseImport } from "../../../src/application/house/houseImport";
import { HOUSE_IMPORT_COLUMNS } from "../../../src/application/house/houseImportSheet";
import { SheetImport } from "../../../src/application/import/SheetImport";
import { XlsxSpreadsheet } from "../../../src/infrastructure/spreadsheet/XlsxSpreadsheet";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

async function insertUser(
  pool: Pool,
  role = "STUDENT",
  { house = null, isActive = true, deletedAt = null }: { house?: HouseName | null; isActive?: boolean; deletedAt?: Date | null } = {},
): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at, house, is_active, deleted_at)
     VALUES ($1, $2, 'hash', 'Иван', 'Петров', $3, NOW(), NOW(), $4, $5, $6)`,
    [id, `${id}@primakov.school`, role, house, isActive, deletedAt],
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
  }, 180_000);

  describe("импорт из Excel (BE-284)", () => {
    const spreadsheet = new XlsxSpreadsheet();

    it("принимает ученика своего Дома по почте, а повторная загрузка ничего не добавляет", async () => {
      const studentId = await insertUser(db.pool, "STUDENT", { house: "WEST" });
      const file = await spreadsheet.write([
        {
          name: "Баллы",
          rows: [
            Object.values(HOUSE_IMPORT_COLUMNS),
            ["Запад", "5", "Спорт", "Кросс", `${studentId}@PRIMAKOV.school`, "01.09.2026"],
          ],
        },
      ]);
      const importer = new SheetImport(spreadsheet, houseImport(repo));

      const first = await importer.execute(file, teacherId, async () => undefined);
      const second = await importer.execute(file, teacherId, async () => undefined);

      expect(first.value).toEqual({ created: 1, skipped: 0 });
      expect(second.value).toEqual({ created: 0, skipped: 1 });
      expect((await repo.getRecentTransactions(10))[0].studentId).toBe(studentId);
    });
  });

  describe("addPoints", () => {
    it("сохраняет все поля начисления", async () => {
      const studentId = await insertUser(db.pool, "STUDENT", { house: "WEST" });
      const transaction = makeTransaction({ house: "WEST", points: 500, studentId });

      expect(await repo.addPoints(transaction)).toBe("CREATED");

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

      const sameId = new HousePointTransaction(
        transaction.id, "EAST", 1, "SPORTS", "Другое начисление", teacherId, undefined, at(2),
      );
      await expect(repo.addPoints(sameId)).rejects.toThrow();

      teacherId = randomUUID();
      await expect(repo.addPoints(makeTransaction())).rejects.toThrow();
    });
  });

  describe("addPoints: ученик и повтор (BE-156)", () => {
    it("отклоняет учителя, чужой Дом, ученика без Дома, заблокированного, удалённого и неизвестного", async () => {
      const rejected = [
        await insertUser(db.pool, "TEACHER", { house: "NORTH" }),
        await insertUser(db.pool, "STUDENT", { house: "SOUTH" }),
        await insertUser(db.pool, "STUDENT"),
        await insertUser(db.pool, "STUDENT", { house: "NORTH", isActive: false }),
        await insertUser(db.pool, "STUDENT", { house: "NORTH", deletedAt: at(1) }),
        randomUUID(),
      ];

      for (const studentId of rejected) {
        expect(await repo.addPoints(makeTransaction({ studentId }))).toBe("INVALID_STUDENT");
      }

      expect(await repo.getRecentTransactions()).toEqual([]);
      expect(db.pool.idleCount).toBe(db.pool.totalCount);
    });

    it("из параллельных одинаковых начислений записывается одно", async () => {
      const outcomes = await Promise.all([1, 2, 3, 4].map(() => repo.addPoints(makeTransaction())));

      expect(outcomes.sort()).toEqual(["CREATED", "DUPLICATE", "DUPLICATE", "DUPLICATE"]);
      expect(await repo.getRecentTransactions()).toHaveLength(1);
    });

    it("повтор с тем же учеником — дубль, без ученика или через минуту — новое начисление", async () => {
      const studentId = await insertUser(db.pool, "STUDENT", { house: "NORTH" });
      await repo.addPoints(makeTransaction({ studentId }));

      expect(await repo.addPoints(makeTransaction({ studentId }))).toBe("DUPLICATE");
      expect(await repo.addPoints(makeTransaction())).toBe("CREATED");
      const minuteLater = new Date(at(1).getTime() + 60_000);
      expect(await repo.addPoints(makeTransaction({ studentId, createdAt: minuteLater }))).toBe("CREATED");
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
