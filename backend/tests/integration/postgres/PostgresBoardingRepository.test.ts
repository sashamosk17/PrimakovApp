/**
 * SQL PostgresBoardingRepository на настоящем Postgres (BE-43d).
 * Каждый публичный метод вызывается на реальной БД. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import path from "path";
import { Pool } from "pg";
import { PostgresBoardingRepository } from "../../../src/infrastructure/database/postgres/PostgresBoardingRepository";
import { BoardingCheckIn, CheckInStatus } from "../../../src/domain/entities/BoardingCheckIn";
import {
  LeaveStatus,
  LeaveTransportType,
  WeekendLeaveRequest,
} from "../../../src/domain/entities/WeekendLeaveRequest";
import { LeaveRequestFilter } from "../../../src/domain/repositories/IBoardingRepository";
import { CampusPresence } from "../../../src/domain/value-objects/CampusZone";
import { createTestDatabase, describeWithDb, PgTestDatabase, pgTestUrl } from "../helpers/pg";

const MIGRATION_078 = path.join(__dirname, "../../../src/infrastructure/database/migrations/078_AddLeaveExpired.sql");
const PASSWORD_HASH = "$2b$10$abcdefghijklmnopqrstuuJ3J0k4mY9k1oWvQ6c0b3Qv8bS4vY5Zq";

const SINCE = new Date("2026-10-01T04:00:00.000Z");
/** Внутри выезда, который makeLeave задаёт по умолчанию. */
const NOW = new Date("2026-10-03T12:00:00.000Z");
/** После возвращения из него. */
const AFTER_RETURN = new Date("2026-10-04T18:00:00.000Z");

interface UserOptions {
  role?: string;
  firstName?: string;
  lastName?: string;
  groupName?: string | null;
  boarding?: boolean;
  deleted?: boolean;
}

async function insertUser(pool: Pool, options: UserOptions = {}): Promise<string> {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO users (id, email, password_hash, first_name, last_name, role, group_name, is_boarding, deleted_at, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())`,
    [
      id,
      `${id}@primakov.school`,
      PASSWORD_HASH,
      options.firstName ?? "Иван",
      options.lastName ?? "Петров",
      options.role ?? "STUDENT",
      options.groupName === undefined ? "10-А" : options.groupName,
      options.boarding ?? true,
      options.deleted ? new Date() : null,
    ],
  );
  return id;
}

function makeCheckIn(studentId: string, iso: string, status: CheckInStatus = "PRESENT", notes?: string): BoardingCheckIn {
  return new BoardingCheckIn(randomUUID(), studentId, new Date(iso), status, notes);
}

interface LeaveOptions {
  status?: LeaveStatus;
  createdAt?: string;
  departureDate?: string;
  returnDate?: string;
  transportType?: LeaveTransportType;
  guardianConfirmed?: boolean;
}

function makeLeave(studentId: string, options: LeaveOptions = {}): WeekendLeaveRequest {
  return new WeekendLeaveRequest(
    randomUUID(),
    studentId,
    options.departureDate ?? "2026-10-02T16:00",
    options.returnDate ?? "2026-10-04T19:00",
    options.transportType ?? "PARENTS",
    options.status ?? "PENDING",
    options.guardianConfirmed ?? false,
    new Date(options.createdAt ?? "2026-10-01T10:00:00.000Z"),
  );
}

/** Прямая вставка: createLeaveRequest не сохранит пересекающиеся заявки (BE-154), а чтению они нужны. */
async function insertLeave(pool: Pool, leave: WeekendLeaveRequest): Promise<void> {
  await pool.query(
    `INSERT INTO weekend_leave_requests
       (id, student_id, departure_date, return_date, transport_type, status, guardian_confirmed, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      leave.id, leave.studentId, leave.departureDate, leave.returnDate,
      leave.transportType, leave.status, leave.guardianConfirmed, leave.createdAt,
    ],
  );
}

describeWithDb("PostgresBoardingRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresBoardingRepository;
  let studentId: string;
  let staffId: string;

  beforeAll(async () => {
    db = await createTestDatabase("boarding_repo");
    repo = new PostgresBoardingRepository(db.pool);
  }, 180_000);

  beforeEach(async () => {
    await db.truncateAll();
    studentId = await insertUser(db.pool);
    staffId = randomUUID();
  });

  afterAll(async () => {
    await db?.drop();
  }, 180_000);

  /** Просроченные к NOW заявки, все созданы в один момент: порядок внутри — только по id. */
  async function insertEndedPending(count: number): Promise<void> {
    await db.pool.query(
      `INSERT INTO weekend_leave_requests (student_id, departure_date, return_date, transport_type, status, created_at)
       SELECT $1, '2026-10-01T16:00', '2026-10-02T19:00', 'PARENTS', 'PENDING', '2026-10-01T10:00:00.123456Z'
       FROM generate_series(1, $2::int)`,
      [studentId, count],
    );
  }

  describe("checkIn и getStudentStatus", () => {
    it("сохраняет чекин со всеми полями и читает его обратно", async () => {
      const checkIn = makeCheckIn(studentId, "2026-10-01T18:45:30.123Z", "LATE", "Опоздал с тренировки");

      await repo.checkIn(checkIn);
      const status = await repo.getStudentStatus(studentId, NOW);

      expect(status.recentCheckIns).toHaveLength(1);
      const saved = status.lastCheckIn!;
      expect(saved).toBeInstanceOf(BoardingCheckIn);
      expect(saved.id).toBe(checkIn.id);
      expect(saved.studentId).toBe(studentId);
      expect(saved.checkInTime.toISOString()).toBe("2026-10-01T18:45:30.123Z");
      expect(saved.status).toBe("LATE");
      expect(saved.notes).toBe("Опоздал с тренировки");
    });

    it("пустые заметки сохраняются как NULL и читаются как undefined", async () => {
      await repo.checkIn(makeCheckIn(studentId, "2026-10-01T18:00:00.000Z", "PRESENT", ""));

      const { rows } = await db.pool.query("SELECT notes, created_at FROM boarding_checkins");
      const status = await repo.getStudentStatus(studentId, NOW);

      expect(rows[0].notes).toBeNull();
      expect(rows[0].created_at).toBeInstanceOf(Date);
      expect(status.lastCheckIn!.notes).toBeUndefined();
    });

    it("отклоняет чекин несуществующего ученика (FK)", async () => {
      await expect(repo.checkIn(makeCheckIn(randomUUID(), "2026-10-01T18:00:00.000Z"))).rejects.toThrow();
    });

    it("отклоняет неизвестный статус (CHECK)", async () => {
      const bad = makeCheckIn(studentId, "2026-10-01T18:00:00.000Z", "SLEEPING" as CheckInStatus);

      await expect(repo.checkIn(bad)).rejects.toThrow();
    });

    it("отклоняет повторный id", async () => {
      const checkIn = makeCheckIn(studentId, "2026-10-01T18:00:00.000Z");
      await repo.checkIn(checkIn);

      await expect(repo.checkIn(checkIn)).rejects.toThrow();
    });

    it("отдаёт 10 последних чекинов ученика от новых к старым, без чужих", async () => {
      const other = await insertUser(db.pool, { lastName: "Сидоров" });
      for (let day = 1; day <= 12; day++) {
        const dd = String(day).padStart(2, "0");
        await repo.checkIn(makeCheckIn(studentId, `2026-10-${dd}T18:00:00.000Z`));
      }
      await repo.checkIn(makeCheckIn(other, "2026-10-20T18:00:00.000Z", "ABSENT"));

      const status = await repo.getStudentStatus(studentId, NOW);

      const days = status.recentCheckIns!.map((c) => c.checkInTime.toISOString().slice(0, 10));
      expect(days).toEqual([
        "2026-10-12", "2026-10-11", "2026-10-10", "2026-10-09", "2026-10-08",
        "2026-10-07", "2026-10-06", "2026-10-05", "2026-10-04", "2026-10-03",
      ]);
      expect(status.lastCheckIn!.checkInTime.toISOString()).toBe("2026-10-12T18:00:00.000Z");
      expect(status.recentCheckIns!.every((c) => c.studentId === studentId)).toBe(true);
    });

    it("порядок — по времени чекина, а не по времени вставки", async () => {
      await repo.checkIn(makeCheckIn(studentId, "2026-10-05T18:00:00.000Z", "LATE"));
      await repo.checkIn(makeCheckIn(studentId, "2026-10-03T18:00:00.000Z", "PRESENT"));

      const status = await repo.getStudentStatus(studentId, NOW);

      expect(status.lastCheckIn!.status).toBe("LATE");
    });

    it("ученик без чекинов и заявок — пустой статус", async () => {
      const status = await repo.getStudentStatus(studentId, NOW);

      expect(status).toEqual({ lastCheckIn: undefined, activeLeave: undefined, recentCheckIns: [] });
    });

    it("activeLeave — последняя по созданию одобренная заявка ученика", async () => {
      const other = await insertUser(db.pool, { lastName: "Сидоров" });
      const older = makeLeave(studentId, { status: "APPROVED", createdAt: "2026-09-20T10:00:00.000Z" });
      const newest = makeLeave(studentId, {
        status: "APPROVED",
        createdAt: "2026-10-01T10:00:00.000Z",
        transportType: "SHUTTLE",
        guardianConfirmed: true,
      });
      await insertLeave(db.pool, newest);
      await insertLeave(db.pool, older);
      await insertLeave(db.pool, makeLeave(studentId, { status: "PENDING", createdAt: "2026-10-05T10:00:00.000Z" }));
      await insertLeave(db.pool, makeLeave(studentId, { status: "REJECTED", createdAt: "2026-10-06T10:00:00.000Z" }));
      await insertLeave(db.pool, makeLeave(other, { status: "APPROVED", createdAt: "2026-10-07T10:00:00.000Z" }));

      const status = await repo.getStudentStatus(studentId, NOW);

      expect(status.activeLeave).toBeInstanceOf(WeekendLeaveRequest);
      expect(status.activeLeave!.id).toBe(newest.id);
      expect(status.activeLeave!.transportType).toBe("SHUTTLE");
      expect(status.activeLeave!.guardianConfirmed).toBe(true);
    });

    it("без одобренных заявок activeLeave нет", async () => {
      await insertLeave(db.pool, makeLeave(studentId, { status: "PENDING" }));
      await insertLeave(db.pool, makeLeave(studentId, { status: "REJECTED" }));

      const status = await repo.getStudentStatus(studentId, NOW);

      expect(status.activeLeave).toBeUndefined();
    });

    it("activeLeave — действующая заявка, а не более новая на другие даты (BE-82)", async () => {
      const current = makeLeave(studentId, { status: "APPROVED", createdAt: "2026-09-20T10:00:00.000Z" });
      await insertLeave(db.pool, current);
      await insertLeave(db.pool, 
        makeLeave(studentId, {
          status: "APPROVED",
          createdAt: "2026-10-01T10:00:00.000Z",
          departureDate: "2026-10-09T16:00",
          returnDate: "2026-10-11T19:00",
        }),
      );

      expect((await repo.getStudentStatus(studentId, NOW)).activeLeave!.id).toBe(current.id);
      expect((await repo.getStudentStatus(studentId, AFTER_RETURN)).activeLeave).toBeUndefined();
    });

    it("не-UUID id ученика — ошибка запроса", async () => {
      await expect(repo.getStudentStatus("not-a-uuid", NOW)).rejects.toThrow();
    });
  });

  describe("createLeaveRequest и getLeaveRequests", () => {
    it("сохраняет заявку со всеми полями и читает её обратно", async () => {
      const leave = makeLeave(studentId, {
        departureDate: "2026-10-02T16:00",
        returnDate: "2026-10-04T19:30",
        transportType: "INDEPENDENT",
        guardianConfirmed: true,
        createdAt: "2026-10-01T10:15:45.678Z",
      });

      expect(await repo.createLeaveRequest(leave)).toBe("CREATED");
      const [saved] = await repo.getLeaveRequests({ studentId, limit: 100 });

      expect(saved).toBeInstanceOf(WeekendLeaveRequest);
      expect(saved.toJSON()).toEqual({
        id: leave.id,
        studentId,
        departureDate: "2026-10-02T16:00",
        returnDate: "2026-10-04T19:30",
        transportType: "INDEPENDENT",
        status: "PENDING",
        guardianConfirmed: true,
        createdAt: "2026-10-01T10:15:45.678Z",
      });
    });

    it.each(["PENDING", "APPROVED"] as const)("не сохраняет пересечение с заявкой %s (BE-154)", async (status) => {
      const existing = makeLeave(studentId, { status });
      await insertLeave(db.pool, existing);

      expect(await repo.createLeaveRequest(makeLeave(studentId))).toBe("OVERLAPS");

      expect((await repo.getLeaveRequests({ studentId, limit: 100 })).map((l) => l.id)).toEqual([existing.id]);
    });

    it("отклонённая, чужая и неразбираемая старая заявки не мешают (BE-154)", async () => {
      const other = await insertUser(db.pool, { lastName: "Сидоров" });
      await insertLeave(db.pool, makeLeave(studentId, { status: "REJECTED" }));
      await insertLeave(db.pool, makeLeave(other));
      await insertLeave(db.pool, makeLeave(studentId, { departureDate: "пятница", returnDate: "воскресенье" }));

      expect(await repo.createLeaveRequest(makeLeave(studentId))).toBe("CREATED");
    });

    it("из параллельных одинаковых заявок сохраняется одна (BE-154)", async () => {
      const outcomes = await Promise.all([1, 2, 3, 4].map(() => repo.createLeaveRequest(makeLeave(studentId))));

      expect(outcomes.filter((o) => o === "CREATED")).toHaveLength(1);
      expect(await repo.getLeaveRequests({ studentId, limit: 100 })).toHaveLength(1);
    });

    describe("не больше 5 нерассмотренных на ученика (BE-206)", () => {
      /** Заявка на один день октября; createdAt — 1 октября, 13:00 МСК. */
      const dayLeave = (day: number, status: LeaveStatus = "PENDING", student = studentId) => {
        const date = `2026-10-${String(day).padStart(2, "0")}`;
        return makeLeave(student, { departureDate: date, returnDate: date, status });
      };
      const savedCount = async () => (await repo.getLeaveRequests({ studentId, limit: 100 })).length;

      it("5-я сохраняется, 6-я — TOO_MANY_PENDING; другой ученик не затронут", async () => {
        const other = await insertUser(db.pool, { lastName: "Сидоров" });
        for (const day of [5, 6, 7, 8]) await insertLeave(db.pool, dayLeave(day));

        expect(await repo.createLeaveRequest(dayLeave(9))).toBe("CREATED");
        expect(await repo.createLeaveRequest(dayLeave(10))).toBe("TOO_MANY_PENDING");

        expect(await savedCount()).toBe(5);
        expect(await repo.createLeaveRequest(dayLeave(10, "PENDING", other))).toBe("CREATED");
      });

      it("решённые и просроченные не считаются", async () => {
        for (const day of [5, 6, 7, 8]) await insertLeave(db.pool, dayLeave(day));
        await insertLeave(db.pool, dayLeave(11, "APPROVED"));
        await insertLeave(db.pool, dayLeave(12, "REJECTED"));
        await insertLeave(db.pool, makeLeave(studentId, { departureDate: "2026-09-29", returnDate: "2026-09-30" }));

        expect(await repo.createLeaveRequest(dayLeave(9))).toBe("CREATED");
        expect(await repo.createLeaveRequest(dayLeave(10))).toBe("TOO_MANY_PENDING");
      });

      it("из параллельных непересекающихся заявок сохраняются только 5", async () => {
        const days = Array.from({ length: 12 }, (_, i) => i + 5);

        const outcomes = await Promise.all(days.map((day) => repo.createLeaveRequest(dayLeave(day))));

        expect(outcomes.filter((o) => o === "CREATED")).toHaveLength(5);
        expect(outcomes.filter((o) => o === "TOO_MANY_PENDING")).toHaveLength(7);
        expect(await savedCount()).toBe(5);
      });
    });

    it("отклоняет заявку несуществующего ученика (FK)", async () => {
      await expect(repo.createLeaveRequest(makeLeave(randomUUID()))).rejects.toThrow();
    });

    it("отклоняет неизвестный способ транспорта (CHECK)", async () => {
      const bad = makeLeave(studentId, { transportType: "PLANE" as LeaveTransportType });

      await expect(repo.createLeaveRequest(bad)).rejects.toThrow();
    });

    it("без фильтра отдаёт заявки всех учеников от новых к старым", async () => {
      const other = await insertUser(db.pool, { lastName: "Сидоров" });
      const a = makeLeave(studentId, { createdAt: "2026-10-01T10:00:00.000Z" });
      const b = makeLeave(other, { createdAt: "2026-10-03T10:00:00.000Z" });
      const c = makeLeave(studentId, { createdAt: "2026-10-02T10:00:00.000Z" });
      for (const leave of [a, b, c]) await insertLeave(db.pool, leave);

      const all = await repo.getLeaveRequests({ limit: 100 });

      expect(all.map((l) => l.id)).toEqual([b.id, c.id, a.id]);
    });

    it("с фильтром отдаёт только заявки ученика", async () => {
      const other = await insertUser(db.pool, { lastName: "Сидоров" });
      const mine = makeLeave(studentId);
      await insertLeave(db.pool, mine);
      await insertLeave(db.pool, makeLeave(other));

      const result = await repo.getLeaveRequests({ studentId, limit: 100 });

      expect(result.map((l) => l.id)).toEqual([mine.id]);
    });

    describe("период, статус и лимит (BE-81)", () => {
      const decidedCreatedSince = new Date("2026-09-15T00:00:00.000Z");
      let ids: Record<"pendingOld" | "pendingNew" | "approvedOld" | "approvedEdge" | "rejectedNew", string>;

      beforeEach(async () => {
        const leaves = {
          approvedOld: makeLeave(studentId, { status: "APPROVED", createdAt: "2026-09-14T23:59:59.999Z" }),
          pendingOld: makeLeave(studentId, { createdAt: "2026-07-01T10:00:00.000Z" }),
          approvedEdge: makeLeave(studentId, { status: "APPROVED", createdAt: "2026-09-15T00:00:00.000Z" }),
          rejectedNew: makeLeave(studentId, { status: "REJECTED", createdAt: "2026-10-03T10:00:00.000Z" }),
          pendingNew: makeLeave(studentId, { createdAt: "2026-10-01T10:00:00.000Z" }),
        };
        for (const leave of Object.values(leaves)) await insertLeave(db.pool, leave);
        ids = {
          pendingOld: leaves.pendingOld.id,
          pendingNew: leaves.pendingNew.id,
          approvedOld: leaves.approvedOld.id,
          approvedEdge: leaves.approvedEdge.id,
          rejectedNew: leaves.rejectedNew.id,
        };
      });

      const find = async (filter: LeaveRequestFilter) => (await repo.getLeaveRequests(filter)).map((l) => l.id);

      it("PENDING — без учёта давности и первыми, решённые — только за период", async () => {
        await expect(find({ decidedCreatedSince, limit: 100 })).resolves.toEqual([
          ids.pendingNew,
          ids.pendingOld,
          ids.rejectedNew,
          ids.approvedEdge,
        ]);
      });

      it("фильтр по статусу сочетается с периодом", async () => {
        await expect(find({ status: "APPROVED", decidedCreatedSince, limit: 100 })).resolves.toEqual([ids.approvedEdge]);
        await expect(find({ status: "PENDING", decidedCreatedSince, limit: 100 })).resolves.toEqual([
          ids.pendingNew,
          ids.pendingOld,
        ]);
      });

      it("лимит срезает решённые заявки раньше нерешённых", async () => {
        await expect(find({ limit: 2 })).resolves.toEqual([ids.pendingNew, ids.pendingOld]);
      });
    });

    describe("PENDING с прошедшим возвращением (BE-183)", () => {
      const find = async (filter: LeaveRequestFilter) => (await repo.getLeaveRequests(filter)).map((l) => l.id);

      // NOW — 15:00 по Москве 3 октября
      it.each([
        ["время возвращения прошло", "2026-10-03T14:59", false],
        ["ровно время возвращения", "2026-10-03T15:00", false],
        ["возвращение через минуту", "2026-10-03T15:01", true],
        ["время со смещением прошло", "2026-10-03T11:59:00Z", false],
        ["время со смещением не наступило", "2026-10-03T12:01:00Z", true],
        ["вчерашняя дата без времени", "2026-10-02", false],
        ["сегодняшняя дата без времени — до конца дня", "2026-10-03", true],
        ["дату не разобрать — заявка остаётся видна", "воскресенье", true],
      ])("%s", async (_name, returnDate, visible) => {
        const leave = makeLeave(studentId, { departureDate: "2026-10-01T16:00", returnDate });
        await insertLeave(db.pool, leave);

        await expect(find({ pendingReturnAfter: NOW, limit: 100 })).resolves.toEqual(visible ? [leave.id] : []);
        await expect(find({ limit: 100 })).resolves.toEqual([leave.id]);
      });

      it("не занимают лимит и не скрывают решённые заявки", async () => {
        const approved = makeLeave(studentId, { status: "APPROVED", returnDate: "2026-10-03T14:00" });
        await insertLeave(db.pool, approved);
        for (let i = 0; i < 3; i++) await insertLeave(db.pool, makeLeave(studentId, { returnDate: "2026-10-03T14:00" }));

        await expect(find({ pendingReturnAfter: NOW, limit: 2 })).resolves.toEqual([approved.id]);
      });

      it("актуальные заявки находятся и за сотнями просроченных, каждый запрос с LIMIT (BE-219)", async () => {
        const older = makeLeave(studentId, { createdAt: "2026-09-01T10:00:00.000Z" });
        const oldest = makeLeave(studentId, { createdAt: "2026-08-01T10:00:00.000Z" });
        const approved = makeLeave(studentId, { status: "APPROVED" });
        for (const leave of [older, oldest, approved]) await insertLeave(db.pool, leave);
        await insertEndedPending(450);
        const query = jest.spyOn(db.pool, "query");

        try {
          await expect(find({ pendingReturnAfter: NOW, limit: 100 })).resolves.toEqual([older.id, oldest.id, approved.id]);
          const calls = query.mock.calls as unknown as [string][];
          expect(calls.every(([sql]) => /\bLIMIT\b/.test(sql))).toBe(true);
        } finally {
          query.mockRestore();
        }
      });

      it("лимит общий для PENDING и решённых, фильтры статуса и ученика действуют (BE-219)", async () => {
        const other = await insertUser(db.pool);
        const pending = makeLeave(studentId);
        const approved = makeLeave(studentId, { status: "APPROVED", createdAt: "2026-10-01T12:00:00.000Z" });
        const rejected = makeLeave(studentId, { status: "REJECTED", createdAt: "2026-10-01T11:00:00.000Z" });
        const foreign = makeLeave(other);
        for (const leave of [pending, approved, rejected, foreign]) await insertLeave(db.pool, leave);
        const base = { pendingReturnAfter: NOW, studentId };

        await expect(find({ ...base, limit: 1 })).resolves.toEqual([pending.id]);
        await expect(find({ ...base, limit: 2 })).resolves.toEqual([pending.id, approved.id]);
        await expect(find({ ...base, limit: 100 })).resolves.toEqual([pending.id, approved.id, rejected.id]);
        await expect(find({ ...base, status: "PENDING", limit: 100 })).resolves.toEqual([pending.id]);
        await expect(find({ ...base, status: "REJECTED", limit: 100 })).resolves.toEqual([rejected.id]);
      });
    });

    it("без заявок — пустой список", async () => {
      await expect(repo.getLeaveRequests({ limit: 100 })).resolves.toEqual([]);
      await expect(repo.getLeaveRequests({ studentId, limit: 100 })).resolves.toEqual([]);
    });

    it("заявки удаляются вместе с учеником (CASCADE)", async () => {
      await insertLeave(db.pool, makeLeave(studentId));
      await repo.checkIn(makeCheckIn(studentId, "2026-10-01T18:00:00.000Z"));

      await db.pool.query("DELETE FROM users WHERE id = $1", [studentId]);

      await expect(repo.getLeaveRequests({ limit: 100 })).resolves.toEqual([]);
      const { rows } = await db.pool.query("SELECT count(*)::int AS n FROM boarding_checkins");
      expect(rows[0].n).toBe(0);
    });
  });

  describe("getStudentLeaveRequests (BE-306)", () => {
    it("только заявки ученика, от новых к старым независимо от статуса, с лимитом", async () => {
      const other = await insertUser(db.pool);
      const oldPending = makeLeave(studentId, { createdAt: "2026-10-01T10:00:00Z" });
      const rejected = makeLeave(studentId, { createdAt: "2026-10-01T11:00:00Z", status: "REJECTED" });
      const approved = makeLeave(studentId, { createdAt: "2026-10-01T12:00:00Z", status: "APPROVED" });
      const foreign = makeLeave(other, { createdAt: "2026-10-01T13:00:00Z" });
      for (const leave of [oldPending, approved, rejected, foreign]) await insertLeave(db.pool, leave);

      const all = await repo.getStudentLeaveRequests(studentId, 10);
      expect(all).toEqual([approved, rejected, oldPending].map((leave) => ({ leave, expired: false })));
      const limited = await repo.getStudentLeaveRequests(studentId, 1);
      expect(limited.map(({ leave }) => leave.id)).toEqual([approved.id]);
    });

    it("закрытая системой остаётся expired после уведомления, отклонённая сотрудником — нет", async () => {
      const late = makeLeave(studentId, { returnDate: "2026-10-03T14:00", createdAt: "2026-10-01T12:00:00Z" });
      const refused = makeLeave(studentId, { createdAt: "2026-10-01T11:00:00Z" });
      for (const leave of [late, refused]) await insertLeave(db.pool, leave);

      await repo.updateLeaveRequestStatus(refused.id, "REJECTED", staffId, NOW);
      await repo.closeEndedPendingLeaves(NOW, 100);
      await repo.markDecisionsNotified([late.id, refused.id]);

      const mine = await repo.getStudentLeaveRequests(studentId, 10);
      expect(mine.map(({ leave, expired }) => [leave.id, leave.status, expired])).toEqual([
        [late.id, "REJECTED", true],
        [refused.id, "REJECTED", false],
      ]);
    });

    it("миграция 078 находит прежние автоматические отказы по журналу и pending_notice", async () => {
      const [audited, unnotified, byStaff] = [1, 2, 3].map(() => makeLeave(studentId, { status: "REJECTED" }));
      for (const leave of [audited, unnotified, byStaff]) await insertLeave(db.pool, leave);
      await db.pool.query("UPDATE weekend_leave_requests SET pending_notice = 'EXPIRED' WHERE id = $1", [unnotified.id]);
      const audit = "INSERT INTO audit_logs (action, entity, entity_id, details) VALUES ('LEAVE_REQUEST_STATUS_CHANGED', 'BOARDING', $1, $2)";
      await db.pool.query(audit, [audited.id, JSON.stringify({ to: "REJECTED", reason: "EXPIRED", source: "SYSTEM" })]);
      await db.pool.query(audit, [byStaff.id, JSON.stringify({ to: "REJECTED" })]);

      await db.pool.query(readFileSync(MIGRATION_078, "utf8"));

      const mine = await repo.getStudentLeaveRequests(studentId, 10);
      const expiredIds = mine.filter(({ expired }) => expired).map(({ leave }) => leave.id);
      expect(expiredIds.sort()).toEqual([audited.id, unnotified.id].sort());
    });
  });

  describe("updateLeaveRequestStatus", () => {
    it("меняет статус только указанной заявки", async () => {
      const target = makeLeave(studentId, { createdAt: "2026-10-02T10:00:00.000Z" });
      const untouched = makeLeave(studentId, { createdAt: "2026-10-01T10:00:00.000Z" });
      await insertLeave(db.pool, target);
      await insertLeave(db.pool, untouched);

      await expect(repo.updateLeaveRequestStatus(target.id, "APPROVED", staffId, NOW)).resolves.toBe("UPDATED");

      const saved = await repo.getLeaveRequests({ studentId, limit: 100 });
      expect(saved.map(({ id, status }) => ({ id, status }))).toEqual([
        { id: untouched.id, status: "PENDING" },
        { id: target.id, status: "APPROVED" },
      ]);
    });

    it("отклонение заявки", async () => {
      const leave = makeLeave(studentId);
      await insertLeave(db.pool, leave);

      await repo.updateLeaveRequestStatus(leave.id, "REJECTED", staffId, NOW);

      const [saved] = await repo.getLeaveRequests({ studentId, limit: 100 });
      expect(saved.status).toBe("REJECTED");
    });

    it.each(["APPROVED", "REJECTED"] as const)("решённая заявка %s не меняется (BE-79)", async (status) => {
      const leave = makeLeave(studentId, { status });
      await insertLeave(db.pool, leave);

      const next = status === "APPROVED" ? "REJECTED" : "APPROVED";
      await expect(repo.updateLeaveRequestStatus(leave.id, next, staffId, NOW)).resolves.toBe("ALREADY_DECIDED");

      const [saved] = await repo.getLeaveRequests({ studentId, limit: 100 });
      expect(saved.status).toBe(status);
    });

    it.each(["PENDING", "REJECTED"] as const)("автор не решает собственную заявку %s (BE-182)", async (status) => {
      const leave = makeLeave(studentId, { status });
      await insertLeave(db.pool, leave);

      await expect(repo.updateLeaveRequestStatus(leave.id, "APPROVED", studentId, NOW)).resolves.toBe("OWN_REQUEST");

      const [saved] = await repo.getLeaveRequests({ studentId, limit: 100 });
      expect(saved.status).toBe(status);
    });

    it("несуществующая заявка — NOT_FOUND (BE-79)", async () => {
      await expect(repo.updateLeaveRequestStatus(randomUUID(), "APPROVED", staffId, NOW)).resolves.toBe("NOT_FOUND");
    });

    it("из двух одновременных решений проходит одно (BE-79)", async () => {
      const leave = makeLeave(studentId);
      await insertLeave(db.pool, leave);

      const outcomes = await Promise.all([
        repo.updateLeaveRequestStatus(leave.id, "APPROVED", staffId, NOW),
        repo.updateLeaveRequestStatus(leave.id, "REJECTED", staffId, NOW),
      ]);

      expect([...outcomes].sort()).toEqual(["ALREADY_DECIDED", "UPDATED"]);
    });
  });

  describe("просроченные PENDING (BE-219)", () => {
    const statusOf = async (id: string) =>
      (await db.pool.query<{ status: string }>("SELECT status FROM weekend_leave_requests WHERE id = $1", [id])).rows[0].status;

    it("одобрить нельзя — EXPIRED, отклонить можно", async () => {
      const leave = makeLeave(studentId);
      await insertLeave(db.pool, leave);

      await expect(repo.updateLeaveRequestStatus(leave.id, "APPROVED", staffId, AFTER_RETURN)).resolves.toBe("EXPIRED");
      expect(await statusOf(leave.id)).toBe("PENDING");

      await expect(repo.updateLeaveRequestStatus(leave.id, "REJECTED", staffId, AFTER_RETURN)).resolves.toBe("UPDATED");
      expect(await statusOf(leave.id)).toBe("REJECTED");
    });

    it("своя и решённая просроченные отвечают как раньше", async () => {
      const own = makeLeave(studentId);
      const decided = makeLeave(studentId, { status: "REJECTED" });
      await insertLeave(db.pool, own);
      await insertLeave(db.pool, decided);

      await expect(repo.updateLeaveRequestStatus(own.id, "APPROVED", studentId, AFTER_RETURN)).resolves.toBe("OWN_REQUEST");
      await expect(repo.updateLeaveRequestStatus(decided.id, "APPROVED", staffId, AFTER_RETURN)).resolves.toBe("ALREADY_DECIDED");
    });

    it("закрываются только просроченные PENDING, повторный вызов ничего не находит", async () => {
      const ended = makeLeave(studentId, { returnDate: "2026-10-03T15:00" });
      const active = makeLeave(studentId, { returnDate: "2026-10-03T15:01" });
      const unparseable = makeLeave(studentId, { returnDate: "воскресенье" });
      const approved = makeLeave(studentId, { status: "APPROVED", returnDate: "2026-10-03T14:00" });
      for (const leave of [ended, active, unparseable, approved]) await insertLeave(db.pool, leave);

      await expect(repo.closeEndedPendingLeaves(NOW, 100)).resolves.toEqual({ closedIds: [ended.id], skippedIds: [] });
      await expect(repo.closeEndedPendingLeaves(NOW, 100)).resolves.toEqual({ closedIds: [], skippedIds: [] });

      expect(await statusOf(ended.id)).toBe("REJECTED");
      expect(await statusOf(active.id)).toBe("PENDING");
      expect(await statusOf(unparseable.id)).toBe("PENDING");
      expect(await statusOf(approved.id)).toBe("APPROVED");
    });

    it("закрывает не больше лимита за вызов", async () => {
      await insertEndedPending(5);

      expect((await repo.closeEndedPendingLeaves(NOW, 3)).closedIds).toHaveLength(3);
      expect((await repo.closeEndedPendingLeaves(NOW, 3)).closedIds).toHaveLength(2);
    });

    it("два экземпляра одновременно: каждая заявка закрыта ровно одним", async () => {
      await insertEndedPending(20);

      const batches = await Promise.all([repo.closeEndedPendingLeaves(NOW, 100), repo.closeEndedPendingLeaves(NOW, 100)]);
      const closed = batches.flatMap((batch) => batch.closedIds);

      expect(closed).toHaveLength(20);
      expect(new Set(closed).size).toBe(20);
    });

    it("решение сотрудника, принятое во время закрытия, не затирается", async () => {
      const leave = makeLeave(studentId);
      await insertLeave(db.pool, leave);
      const client = await db.pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("UPDATE weekend_leave_requests SET status = 'APPROVED' WHERE id = $1", [leave.id]);
        // Чтение ещё видит PENDING, но строка заблокирована решением сотрудника
        await expect(repo.closeEndedPendingLeaves(AFTER_RETURN, 100)).resolves.toEqual({ closedIds: [], skippedIds: [leave.id] });
        await client.query("COMMIT");
      } finally {
        client.release();
      }
      expect(await statusOf(leave.id)).toBe("APPROVED");
    });

    it("заблокированная заявка не мешает закрыть остальные просроченные (BE-233)", async () => {
      const locked = makeLeave(studentId, { createdAt: "2026-10-02T10:00:00.000Z" });
      const older = makeLeave(studentId, { createdAt: "2026-10-01T10:00:00.000Z" });
      await insertLeave(db.pool, locked);
      await insertLeave(db.pool, older);
      const client = await db.pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT 1 FROM weekend_leave_requests WHERE id = $1 FOR UPDATE", [locked.id]);

        const first = await repo.closeEndedPendingLeaves(AFTER_RETURN, 1);
        expect(first).toEqual({ closedIds: [], skippedIds: [locked.id] });
        const second = await repo.closeEndedPendingLeaves(AFTER_RETURN, 1, first.skippedIds);
        expect(second).toEqual({ closedIds: [older.id], skippedIds: [] });
      } finally {
        await client.query("ROLLBACK");
        client.release();
      }
      expect(await statusOf(locked.id)).toBe("PENDING");
    });

    it("страницы не зависят от DateStyle и часового пояса сессии и сохраняют микросекунды (BE-241)", async () => {
      // Все заявки — в пределах одной миллисекунды: курсор без микросекунд пропустил бы или повторил строки
      await db.pool.query(
        `INSERT INTO weekend_leave_requests (student_id, departure_date, return_date, transport_type, status, created_at)
         SELECT $1, '2026-10-02T16:00', '2026-10-04T19:00', 'PARENTS', 'PENDING',
                TIMESTAMPTZ '2026-09-05T10:00:00Z' + n * INTERVAL '1 microsecond'
         FROM generate_series(1, 450) AS n`,
        [studentId]
      );
      const { rows } = await db.pool.query<{ id: string }>(
        "SELECT id FROM weekend_leave_requests ORDER BY created_at DESC, id"
      );
      const url = new URL(pgTestUrl!);
      url.pathname = `/${db.name}`;
      const pool = new Pool({ connectionString: url.toString(), options: "-c DateStyle=German -c TimeZone=Asia/Kolkata" });
      try {
        // Со сломанным курсором чтение не закончилось бы: 450 заявок — это три страницы
        const run = pool.query.bind(pool) as (...args: unknown[]) => unknown;
        let calls = 0;
        jest.spyOn(pool, "query").mockImplementation((...args: unknown[]) => {
          if (++calls > 3) throw new Error("Чтение страниц зациклилось");
          return run(...args);
        });

        const found = await new PostgresBoardingRepository(pool).getLeaveRequests({
          status: "PENDING",
          pendingReturnAfter: NOW,
          limit: 1000,
        });

        expect(found.map((leave) => leave.id)).toEqual(rows.map((row) => row.id));
      } finally {
        await pool.end();
      }
    });

    it("страницы PENDING на большой таблице читаются по индексу с границы страницы (BE-233)", async () => {
      await db.pool.query(
        `INSERT INTO weekend_leave_requests (student_id, departure_date, return_date, transport_type, status, created_at)
         SELECT $1, '2026-10-02T16:00', '2026-10-04T19:00', 'PARENTS',
                CASE WHEN n % 40 = 0 THEN 'PENDING' ELSE 'REJECTED' END,
                TIMESTAMPTZ '2026-09-01T00:00:00Z' + n * INTERVAL '1 minute'
         FROM generate_series(1, 20000) AS n`,
        [studentId]
      );
      await db.pool.query("ANALYZE weekend_leave_requests");
      const query = jest.spyOn(db.pool, "query");
      let pages: [string, unknown[]][];
      try {
        await repo.closeEndedPendingLeaves(NOW, 100);
        pages = [...(query.mock.calls as unknown as [string, unknown[]][])].filter(([sql]) => /^\s*SELECT/.test(sql));
      } finally {
        query.mockRestore();
      }

      // Возвращение ещё не наступило: прочитаны все 500 PENDING тремя страницами
      expect(pages).toHaveLength(3);
      for (const [index, [sql, params]] of pages.entries()) {
        const { rows } = await db.pool.query<{ "QUERY PLAN": string }>(`EXPLAIN ${sql}`, params);
        const plan = rows.map((row) => row["QUERY PLAN"]).join("\n");
        expect(plan).toContain("idx_weekend_leave_pending_created");
        expect(plan).not.toContain("Seq Scan");
        if (index > 0) expect(plan).toMatch(/Index Cond: .*created_at <=/);
      }
    });
  });

  describe("getBoardingRoster", () => {
    it("отдаёт только живущих в пансионе учеников, отсортированных по фамилии и имени", async () => {
      await db.pool.query("DELETE FROM users");
      const b = await insertUser(db.pool, { lastName: "Борисов", firstName: "Пётр" });
      const a2 = await insertUser(db.pool, { lastName: "Антонов", firstName: "Яков" });
      const a1 = await insertUser(db.pool, { lastName: "Антонов", firstName: "Андрей" });
      await insertUser(db.pool, { lastName: "Аааев", boarding: false });
      await insertUser(db.pool, { lastName: "Аабаев", role: "TEACHER" });
      await insertUser(db.pool, { lastName: "Аавин", role: "STAFF" });

      const roster = await repo.getBoardingRoster(SINCE, NOW);

      expect(roster.map((r) => r.studentId)).toEqual([a1, a2, b]);
      expect(roster[0]).toMatchObject({ studentName: "Антонов Андрей", groupName: "10-А" });
    });

    it("не включает удалённых учеников", async () => {
      const deleted = await insertUser(db.pool, { lastName: "Удалённый", deleted: true });

      const roster = await repo.getBoardingRoster(SINCE, NOW);

      expect(roster.map((r) => r.studentId)).toEqual([studentId]);
      expect(roster.map((r) => r.studentId)).not.toContain(deleted);
    });

    it("статус и время — из последнего чекина ученика", async () => {
      await repo.checkIn(makeCheckIn(studentId, "2026-10-01T18:00:00.000Z", "PRESENT"));
      await repo.checkIn(makeCheckIn(studentId, "2026-10-02T19:15:00.000Z", "LATE"));

      const [item] = await repo.getBoardingRoster(SINCE, NOW);

      expect(item).toEqual({
        studentId,
        studentName: "Петров Иван",
        groupName: "10-А",
        status: "LATE",
        lastCheckInTime: "2026-10-02T19:15:00.000Z",
        hasActiveLeave: false,
        campusPresence: "UNKNOWN",
      });
    });

    it("помета о кампусе — из последней засчитанной отметки; без отметки её нет (BE-137)", async () => {
      const at = (iso: string, presence: CampusPresence) =>
        repo.checkIn(new BoardingCheckIn(randomUUID(), studentId, new Date(iso), "PRESENT", undefined, presence));
      await at("2026-10-01T18:00:00.000Z", "ON_CAMPUS");
      await at("2026-10-02T18:00:00.000Z", "OFF_CAMPUS");

      const [marked] = await repo.getBoardingRoster(SINCE, NOW);
      const [absent] = await repo.getBoardingRoster(new Date("2026-10-03T04:00:00.000Z"), NOW);

      expect(marked.campusPresence).toBe("OFF_CAMPUS");
      expect(absent).toMatchObject({ status: "ABSENT" });
      expect(absent.campusPresence).toBeUndefined();
    });

    it("БД отклоняет неизвестную помету, а строка без неё получает UNKNOWN", async () => {
      const insert = (columns: string, values: string) =>
        db.pool.query(
          `INSERT INTO boarding_checkins (student_id, status${columns}) VALUES ($1, 'PRESENT'${values}) RETURNING campus_presence`,
          [studentId]
        );

      expect((await insert("", "")).rows[0].campus_presence).toBe("UNKNOWN");
      await expect(insert(", campus_presence", ", 'NEARBY'")).rejects.toThrow("campus_presence");
      await expect(insert(", campus_presence", ", NULL")).rejects.toThrow("campus_presence");
    });

    it("чекины раньше границы не учитываются, на самой границе — учитываются", async () => {
      const onBoundary = await insertUser(db.pool, { lastName: "Яковлев" });
      await repo.checkIn(makeCheckIn(studentId, "2026-10-01T03:59:59.999Z", "PRESENT"));
      await repo.checkIn(makeCheckIn(onBoundary, SINCE.toISOString(), "PRESENT"));

      const roster = await repo.getBoardingRoster(SINCE, NOW);

      expect(roster.map((r) => [r.studentId, r.status, r.lastCheckInTime])).toEqual([
        [studentId, "ABSENT", undefined],
        [onBoundary, "PRESENT", SINCE.toISOString()],
      ]);
    });

    it("ученик без чекинов — ABSENT без времени; без класса — пустая группа", async () => {
      await db.pool.query("UPDATE users SET group_name = NULL WHERE id = $1", [studentId]);

      const [item] = await repo.getBoardingRoster(SINCE, NOW);

      expect(item.status).toBe("ABSENT");
      expect(item.lastCheckInTime).toBeUndefined();
      expect(item.groupName).toBe("");
    });

    it("hasActiveLeave истинно только при одобренной заявке ученика", async () => {
      const other = await insertUser(db.pool, { lastName: "Яковлев" });
      await insertLeave(db.pool, makeLeave(studentId, { status: "APPROVED" }));
      await insertLeave(db.pool, makeLeave(other, { status: "PENDING" }));
      await insertLeave(db.pool, makeLeave(other, { status: "REJECTED" }));

      const roster = await repo.getBoardingRoster(SINCE, NOW);

      expect(roster.map((r) => [r.studentId, r.hasActiveLeave])).toEqual([
        [studentId, true],
        [other, false],
      ]);
    });

    it("hasActiveLeave ложно до выезда и после возвращения (BE-82)", async () => {
      await insertLeave(db.pool, makeLeave(studentId, { status: "APPROVED" }));
      const onLeaveAt = async (now: Date) => (await repo.getBoardingRoster(SINCE, now))[0].hasActiveLeave;

      expect(await onLeaveAt(new Date("2026-10-02T12:59:59.000Z"))).toBe(false);
      expect(await onLeaveAt(new Date("2026-10-02T13:00:00.000Z"))).toBe(true);
      expect(await onLeaveAt(AFTER_RETURN)).toBe(false);
    });

    it("несколько заявок — одна строка; дата, которую не разберёт Postgres, не ломает реестр (BE-82)", async () => {
      await insertLeave(db.pool, makeLeave(studentId, { status: "APPROVED" }));
      await insertLeave(db.pool, makeLeave(studentId, { status: "APPROVED", departureDate: "2026", returnDate: "2026" }));

      const roster = await repo.getBoardingRoster(SINCE, NOW);

      expect(roster.map((r) => [r.studentId, r.hasActiveLeave])).toEqual([[studentId, true]]);
    });

    it("выезд со смещением и дата без времени находятся до последней минуты (BE-253)", async () => {
      const other = await insertUser(db.pool, { lastName: "Яковлев" });
      await insertLeave(db.pool, makeLeave(studentId, { status: "APPROVED", returnDate: "2026-10-04" }));
      // 23:00 4 октября в UTC-12 — 11:00 UTC 5 октября
      await insertLeave(db.pool, makeLeave(other, { status: "APPROVED", returnDate: "2026-10-04T23:00-12:00" }));
      const onLeaveAt = async (iso: string) =>
        (await repo.getBoardingRoster(SINCE, new Date(iso))).map((r) => r.hasActiveLeave);

      expect(await onLeaveAt("2026-10-04T20:59:59.000Z")).toEqual([true, true]);
      expect(await onLeaveAt("2026-10-04T21:00:00.000Z")).toEqual([false, true]);
      expect(await onLeaveAt("2026-10-05T10:59:59.000Z")).toEqual([false, true]);
      expect((await repo.getStudentStatus(other, new Date("2026-10-05T10:59:59.000Z"))).activeLeave).toBeDefined();
    });

    it("на большой истории отметки и выезды читаются по индексам, прошедшие выезды не читаются (BE-253)", async () => {
      // Отметки 200 учеников, из них studentId — одного: иначе хватило бы индекса по времени
      await db.pool.query(
        `INSERT INTO users (id, email, password_hash, first_name, last_name, role, created_at, updated_at)
         SELECT gen_random_uuid(), n || '@primakov.school', 'x', 'И', 'Ф', 'STUDENT', NOW(), NOW() FROM generate_series(1, 199) AS n`
      );
      await db.pool.query(
        `INSERT INTO boarding_checkins (student_id, check_in_time, status)
         SELECT u.id, TIMESTAMPTZ '2026-10-03T00:00:00Z' - n * INTERVAL '1 day', 'PRESENT'
         FROM users u CROSS JOIN generate_series(1, 100) AS n`
      );
      await db.pool.query(
        `INSERT INTO weekend_leave_requests (student_id, departure_date, return_date, transport_type, status)
         SELECT $1, d || 'T16:00', d || 'T19:00', 'PARENTS', 'APPROVED'
         FROM (SELECT to_char(DATE '2026-09-01' - n % 700, 'YYYY-MM-DD') AS d FROM generate_series(1, 20000) AS n) days`,
        [studentId]
      );
      const current = makeLeave(studentId, { status: "APPROVED" });
      await insertLeave(db.pool, current);
      await db.pool.query("ANALYZE boarding_checkins");
      await db.pool.query("ANALYZE weekend_leave_requests");
      const query = jest.spyOn(db.pool, "query");
      let calls: [string, unknown[]][];
      try {
        expect((await repo.getStudentStatus(studentId, NOW)).activeLeave?.id).toBe(current.id);
        expect((await repo.getBoardingRoster(SINCE, NOW))[0].hasActiveLeave).toBe(true);
        calls = [...(query.mock.calls as unknown as [string, unknown[]][])];
      } finally {
        query.mockRestore();
      }

      expect(calls).toHaveLength(4);
      for (const [sql, params] of calls) {
        const { rows } = await db.pool.query<{ "QUERY PLAN": string }>(`EXPLAIN ${sql}`, params);
        const plan = rows.map((row) => row["QUERY PLAN"]).join("\n");
        const isCheckIns = sql.includes("boarding_checkins");
        expect(plan).toContain(isCheckIns ? "idx_boarding_checkins_student_date" : "idx_weekend_leave_approved_return");
        expect(plan).not.toMatch(/Seq Scan on (boarding_checkins|weekend_leave_requests)/);
      }
    });

    it("без учеников пансиона — пустой реестр", async () => {
      await db.pool.query("UPDATE users SET is_boarding = false");

      await expect(repo.getBoardingRoster(SINCE, NOW)).resolves.toEqual([]);
    });
  });

  describe("getStudentNames (BE-258)", () => {
    it("имена по id одним запросом; удалённых и неизвестных нет", async () => {
      const ivan = await insertUser(db.pool, { lastName: "Петров", firstName: "Иван" });
      const other = await insertUser(db.pool, { lastName: "Волков", firstName: "Артем" });
      const deleted = await insertUser(db.pool, { deleted: true });

      const names = await repo.getStudentNames([ivan, deleted, randomUUID()]);

      expect([...names]).toEqual([[ivan, "Петров Иван"]]);
      expect(names.has(other)).toBe(false);
      await expect(repo.getStudentNames([])).resolves.toEqual(new Map());
    });
  });

  describe("отметки «уехал / не уехал» (BE-285)", () => {
    const mark = (departed: boolean, at: string, id = studentId) => ({
      id: randomUUID(),
      studentId: id,
      departed,
      markedBy: staffId,
      markedAt: new Date(at),
    });
    const all = { since: new Date("2026-10-01T00:00:00Z"), before: new Date("2026-10-10T00:00:00Z"), limit: 100 };

    beforeEach(async () => {
      staffId = await insertUser(db.pool, { role: "STAFF", lastName: "Петрова", firstName: "Ольга", boarding: false });
    });

    it("добавляет записи, не меняя прежние, и отдаёт их от новых к старым с именами", async () => {
      await repo.addDepartureMark(mark(true, "2026-10-02T13:00:00Z"));
      const second = await repo.addDepartureMark(mark(false, "2026-10-02T14:00:00Z"));

      expect(second).toMatchObject({ studentName: "Петров Иван", groupName: "10-А", markedByName: "Петрова Ольга" });
      const found = await repo.findDepartures(all);
      expect(found.map((d) => d.departed)).toEqual([false, true]);
    });

    it.each([
      ["не живёт в пансионе", { boarding: false }],
      ["не ученик", { role: "TEACHER" }],
      ["удалён", { deleted: true }],
    ])("не отмечает того, кто %s", async (_name, options) => {
      const other = await insertUser(db.pool, options);
      await expect(repo.addDepartureMark(mark(true, "2026-10-02T13:00:00Z", other))).resolves.toBeNull();
      await expect(repo.findDepartures(all)).resolves.toEqual([]);
    });

    it("фильтрует по периоду [since, before), классу на момент отметки и лимиту", async () => {
      await repo.addDepartureMark(mark(true, "2026-10-02T13:00:00Z"));
      await db.pool.query("UPDATE users SET group_name = '11-А' WHERE id = $1", [studentId]);
      await repo.addDepartureMark(mark(false, "2026-10-03T13:00:00Z"));

      await expect(repo.findDepartures({ ...all, groupName: "10-А" })).resolves.toHaveLength(1);
      await expect(
        repo.findDepartures({ ...all, since: new Date("2026-10-02T13:00:00Z"), before: new Date("2026-10-03T13:00:00Z") })
      ).resolves.toHaveLength(1);
      await expect(repo.findDepartures({ ...all, limit: 1 })).resolves.toHaveLength(1);
    });

    it("реестр берёт последнюю отметку только за сегодняшний московский день", async () => {
      await repo.addDepartureMark(mark(true, "2026-10-02T13:00:00Z"));
      const departure = async (now: string) =>
        (await repo.getBoardingRoster(SINCE, new Date(now))).find((r) => r.studentId === studentId)!.departure;

      await expect(departure("2026-10-02T20:00:00Z")).resolves.toEqual({
        departed: true,
        markedAt: "2026-10-02T13:00:00.000Z",
        markedByName: "Петрова Ольга",
      });
      // 00:30 3 октября по Москве
      await expect(departure("2026-10-02T21:30:00Z")).resolves.toBeUndefined();
    });
  });
});
