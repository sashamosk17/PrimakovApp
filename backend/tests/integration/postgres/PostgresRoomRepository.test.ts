/**
 * SQL PostgresRoomRepository на настоящем Postgres (BE-43h).
 * Каждый публичный метод вызывается на реальной БД. Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { PostgresRoomRepository } from "../../../src/infrastructure/database/postgres/PostgresRoomRepository";
import { Room } from "../../../src/domain/repositories/IRoomRepository";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

const CREATED = new Date("2026-10-01T09:00:00.000Z");

function makeRoom(fields: Partial<Room> = {}): Room {
  return {
    id: randomUUID(),
    number: "101",
    building: "A",
    floor: 1,
    isActive: true,
    access: "all",
    isDemo: false,
    createdAt: CREATED,
    updatedAt: CREATED,
    ...fields,
  };
}

describeWithDb("PostgresRoomRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresRoomRepository;

  beforeAll(async () => {
    db = await createTestDatabase("room_repo");
    repo = new PostgresRoomRepository(db.pool);
  }, 180_000);

  beforeEach(() => db.truncateAll());
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  const save = async (room: Room): Promise<Room> => {
    expect((await repo.save(room)).isSuccess).toBe(true);
    return room;
  };

  it("сохраняет и читает все поля", async () => {
    const room = await save(
      makeRoom({
        name: "Актовый зал",
        capacity: 200,
        latitude: 55.75222,
        longitude: 37.61556,
        description: "Сцена",
        nameEn: "Assembly hall",
        block: "N",
        type: "hall",
        access: "staff",
        isDemo: true,
      }),
    );

    expect((await repo.getById(room.id)).value).toEqual(room);
  });

  it("незаданные числовые поля читаются как пустые", async () => {
    const room = await save(makeRoom());

    const saved = (await repo.getById(room.id)).value!;

    expect(saved.latitude).toBeUndefined();
    expect(saved.longitude).toBeUndefined();
  });

  it("не превращает нулевые координаты и вместимость в пустые", async () => {
    const zeros = { capacity: 0, latitude: 0, longitude: 0 };
    const room = await save(makeRoom(zeros));

    expect((await repo.getById(room.id)).value).toMatchObject(zeros);

    expect((await repo.update(room)).isSuccess).toBe(true);
    expect((await repo.getById(room.id)).value).toMatchObject(zeros);
  });

  it("списки отдают только активные аудитории в порядке корпус, этаж, номер", async () => {
    await save(makeRoom({ number: "B1", building: "B" }));
    await save(makeRoom({ number: "202", floor: 2 }));
    await save(makeRoom({ number: "102" }));
    await save(makeRoom({ number: "101" }));
    await save(makeRoom({ number: "999", isActive: false }));
    const numbers = (rooms: Room[]): string[] => rooms.map((r) => r.number);

    expect(numbers((await repo.getAll()).value)).toEqual(["101", "102", "202", "B1"]);
    expect(numbers((await repo.getByBuilding("A")).value)).toEqual(["101", "102", "202"]);
    expect(numbers((await repo.getByFloor("A", 1)).value)).toEqual(["101", "102"]);
  });

  it("getByNumber не находит неактивную, getById находит", async () => {
    const active = await save(makeRoom());
    const closed = await save(makeRoom({ number: "102", isActive: false }));

    expect((await repo.getByNumber("101")).value.map((r) => r.id)).toEqual([active.id]);
    expect((await repo.getByNumber("102")).value).toEqual([]);
    expect((await repo.getById(closed.id)).value?.isActive).toBe(false);
    expect((await repo.getById(randomUUID())).value).toBeNull();
  });

  it("номер повторяется в разных корпусах: недемонстрационные первыми, затем по корпусу; в одном корпусе — ошибка", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    await save(makeRoom({ building: "0", isDemo: true }));
    await save(makeRoom({ building: "C" }));
    await save(makeRoom({ building: "B" }));

    expect((await repo.getByNumber("101")).value.map((r) => r.building)).toEqual(["B", "C", "0"]);
    expect((await repo.save(makeRoom({ building: "B" }))).isFailure).toBe(true);
  });

  it("на опубликованных планах — только активные, проверенные или демонстрационные, с точным корпусом", async () => {
    const version = async (status: string) => (await db.pool.query(
      "INSERT INTO map_versions (package, title, status, checksum, source) VALUES ($1, 't', $1, repeat('0', 64), 's') RETURNING id", [status]
    )).rows[0].id as string;
    const [published, archived] = [await version("published"), await version("archived")];
    const place = async (building: string, mapVersion: string | null, verification: string, fields: Partial<Room> = {}) => {
      const room = await save(makeRoom({ building, ...fields }));
      await db.pool.query("UPDATE rooms SET map_version_id = $2, verification = $3 WHERE id = $1", [room.id, mapVersion, verification]);
    };
    await place("OK", published, "verified");
    await place("DEMO", published, "unverified", { isDemo: true });
    await place("UNVERIFIED", published, "unverified");
    await place("ARCHIVED", archived, "verified");
    await place("NOPLAN", null, "verified");
    await place("OFF", published, "verified", { isActive: false });

    const refs = ["OK", "DEMO", "UNVERIFIED", "ARCHIVED", "NOPLAN", "OFF"].map((building) => ({ building, number: "101" }));
    expect((await repo.findOnPublishedPlans(refs)).value.map((r) => r.building).sort()).toEqual(["DEMO", "OK"]);
    expect((await repo.findOnPublishedPlans([{ building: "OK", number: "102" }])).value).toEqual([]);
  });

  it("update меняет поля и updatedAt", async () => {
    const room = await save(makeRoom());

    expect((await repo.update({ ...room, name: "Физика", floor: 4 })).isSuccess).toBe(true);

    const saved = (await repo.getById(room.id)).value!;
    expect(saved).toMatchObject({ name: "Физика", floor: 4, createdAt: CREATED });
    expect(saved.updatedAt.getTime()).toBeGreaterThan(CREATED.getTime());
  });

  it("ошибки БД возвращаются как fail", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    await save(makeRoom());
    const other = await save(makeRoom({ number: "102" }));

    expect((await repo.save(makeRoom())).isFailure).toBe(true);
    expect((await repo.update({ ...other, number: "101" })).isFailure).toBe(true);
    expect((await repo.getById("abc")).isFailure).toBe(true);

    jest.spyOn(db.pool, "query").mockImplementation(() => {
      throw new Error("db down");
    });
    expect((await repo.getAll()).isFailure).toBe(true);
    expect((await repo.getByNumber("101")).isFailure).toBe(true);
    expect((await repo.findOnPublishedPlans([{ building: "A", number: "101" }])).isFailure).toBe(true);
    expect((await repo.getByBuilding("A")).isFailure).toBe(true);
    expect((await repo.getByFloor("A", 1)).isFailure).toBe(true);
  });
});
