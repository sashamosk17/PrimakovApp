/**
 * Импорт, публикация и откат планов на настоящем Postgres (docs/campus_indoor.md).
 * Без MIGRATION_TEST_DATABASE_URL тесты пропускаются.
 */
import { randomUUID } from "crypto";
import { GetFloorPlanUseCase } from "../../../src/application/campus/GetFloorPlanUseCase";
import { GetIndoorGraphUseCase } from "../../../src/application/campus/GetIndoorGraphUseCase";
import { GetIndoorIndexUseCase } from "../../../src/application/campus/GetIndoorIndexUseCase";
import { ImportIndoorPackageUseCase } from "../../../src/application/campus/ImportIndoorPackageUseCase";
import { ImportRoomsUseCase } from "../../../src/application/campus/ImportRoomsUseCase";
import { parseRoomsFile } from "../../../src/domain/services/indoor/roomsFile";
import {
  MAP_VERSION_NO_SNAPSHOT, MAP_VERSION_NOT_FOUND, MAP_VERSION_NOT_PUBLISHED, MapReport,
} from "../../../src/domain/repositories/IIndoorMapRepository";
import { PostgresIndoorMapRepository } from "../../../src/infrastructure/database/postgres/PostgresIndoorMapRepository";
import { STORAGE_FAILURE } from "../../../src/shared/storageFailure";
import { approvedPackage, indoorPackage, RawPackage, spaceOf } from "../../fixtures/indoorPackage";
import { createTestDatabase, describeWithDb, PgTestDatabase } from "../helpers/pg";

describeWithDb("PostgresIndoorMapRepository (Postgres)", () => {
  let db: PgTestDatabase;
  let repo: PostgresIndoorMapRepository;

  beforeAll(async () => {
    db = await createTestDatabase("indoor_maps");
    repo = new PostgresIndoorMapRepository(db.pool);
  }, 180_000);
  beforeEach(() => db.truncateAll());
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => db?.drop(), 180_000);

  const load = async (raw: RawPackage, options: { publish?: boolean; dryRun?: boolean; demoMode?: boolean } = {}): Promise<MapReport> => {
    const result = await new ImportIndoorPackageUseCase(repo).execute(raw, { publish: true, dryRun: false, demoMode: true, ...options });
    expect(result.error).toBeUndefined();
    return result.value;
  };
  const loadRooms = async (csv: string, dryRun = false, demoMode = true): Promise<MapReport> => {
    const result = await new ImportRoomsUseCase(repo).execute(csv, "rooms.csv", { dryRun, demoMode });
    expect(result.error).toBeUndefined();
    return result.value;
  };
  const changed = (change: (pkg: RawPackage) => void): RawPackage => {
    const pkg = approvedPackage();
    change(pkg);
    return pkg;
  };
  const insertRoom = async (building: string, number: string, floor: number, name: string | null = null): Promise<string> =>
    (await db.pool.query("INSERT INTO rooms (building, number, floor, name) VALUES ($1, $2, $3, $4) RETURNING id", [building, number, floor, name])).rows[0].id;
  const rooms = async () => (await db.pool.query("SELECT * FROM rooms ORDER BY building, number")).rows;
  const room = async (number: string, building = "B") => (await rooms()).find((r) => r.building === building && r.number === number);
  const versions = async () => (await db.pool.query("SELECT id, status FROM map_versions ORDER BY created_at")).rows;
  const dump = async () => {
    const tables = ["rooms", "map_versions", "floor_plans"];
    return Promise.all(tables.map(async (t) => (await db.pool.query(`SELECT * FROM ${t} ORDER BY id`)).rows));
  };
  const codes = (report: MapReport) => report.issues.map((i) => `${i.severity} ${i.code}`);

  describe("импорт", () => {
    it("черновик сохраняет версию и этажи, справочник и чтение не меняются", async () => {
      const report = await load(approvedPackage(), { publish: false });

      expect(report).toMatchObject({ ok: true, created: true, status: "draft", content: { buildings: 1, floors: 2, spaces: 6, rooms: 4 }, rooms: { created: 4 } });
      expect(await versions()).toEqual([{ id: report.versionId, status: "draft" }]);
      expect(await rooms()).toEqual([]);
      expect((await repo.getPublishedMaps()).value).toEqual([]);
      expect((await repo.getPublishedFloor("B", 1)).value).toBeNull();
    });

    it("dry-run показывает изменения и ничего не пишет", async () => {
      await insertRoom("B", "101", 1, "Прежнее");
      const before = await dump();

      const report = await load(approvedPackage(), { dryRun: true });

      expect(report).toMatchObject({ ok: true, dryRun: true, versionId: null, status: null, rooms: { created: 3, updated: 1 } });
      expect(codes(report)).toEqual(["warning room_name_differs"]);
      expect(await dump()).toEqual(before);
    });

    it("dry-run находит конфликт со справочником", async () => {
      await insertRoom("B", "101", 3);
      const report = await load(approvedPackage(), { dryRun: true });
      expect(report.ok).toBe(false);
      expect(report.issues[0]).toMatchObject({ code: "room_floor_differs", path: "buildings[0].floors[0].spaces[1]" });
    });

    it("повтор того же содержимого новую версию не создаёт, а с publish публикует черновик", async () => {
      const draft = await load(approvedPackage(), { publish: false });
      expect(await load(approvedPackage(), { publish: false })).toMatchObject({ created: false, versionId: draft.versionId, status: "draft" });

      expect(await load(approvedPackage())).toMatchObject({ created: false, versionId: draft.versionId, status: "published" });
      const before = await dump();
      expect(await load(approvedPackage())).toMatchObject({ ok: true, created: false, status: "published", rooms: { created: 0, updated: 0 } });
      expect(await dump()).toEqual(before);
    });

    it("ошибка в одном кабинете отменяет импорт целиком", async () => {
      await insertRoom("B", "202", 7);
      const before = await dump();
      expect((await load(approvedPackage())).ok).toBe(false);
      expect(await dump()).toEqual(before);
    });

    it("сбой БД посреди записи откатывает всё", async () => {
      jest.spyOn(console, "error").mockImplementation(() => undefined);
      await db.pool.query("ALTER TABLE rooms ADD CONSTRAINT test_fail CHECK (number <> '202')");
      try {
        const result = await new ImportIndoorPackageUseCase(repo).execute(approvedPackage(), { publish: true, dryRun: false, demoMode: false });
        expect(result.error).toBe(STORAGE_FAILURE);
        expect(await dump()).toEqual([[], [], []]);
      } finally {
        await db.pool.query("ALTER TABLE rooms DROP CONSTRAINT test_fail");
      }
    });

    it("одновременные запуски одного файла дают одну версию и один набор кабинетов", async () => {
      const reports = await Promise.all([1, 2, 3, 4].map(() => load(approvedPackage())));
      expect(reports.filter((r) => r.created)).toHaveLength(1);
      expect(new Set(reports.map((r) => r.versionId)).size).toBe(1);
      expect(await rooms()).toHaveLength(4);
    });

    it("одновременная публикация разных версий: опубликована одна", async () => {
      const reports = await Promise.all([approvedPackage(), changed((p) => { p.title = "Другой"; })].map((p) => load(p)));
      expect(reports.every((r) => r.ok)).toBe(true);
      expect((await versions()).map((v) => v.status).sort()).toEqual(["archived", "published"]);
    });
  });

  describe("условия публикации", () => {
    it("реальный пакет без утверждения можно загрузить черновиком, но не опубликовать", async () => {
      const raw = changed((p) => { p.approval = null; });
      const draft = await load(raw, { publish: false });
      expect(codes(draft)).toEqual(["warning approval_missing"]);

      expect(codes(await load(raw))).toEqual(["error approval_missing"]);
      const published = (await repo.publish(draft.versionId!, { demoMode: true })).value;
      expect(published).toMatchObject({ ok: false, status: "draft" });
      expect(await rooms()).toEqual([]);
    });

    it("демо-пакет публикуется только при DEMO_MODE", async () => {
      expect(codes(await load(indoorPackage(), { demoMode: false }))).toEqual(["error demo_mode"]);
      expect((await load(indoorPackage())).ok).toBe(true);
      expect(await room("101", "DEMO-9")).toMatchObject({ is_demo: true, verification: "unverified", source: "plan" });
    });

    it("корпус и узлы, опубликованные другим пакетом, заняты", async () => {
      await load(approvedPackage("B", "main"));
      expect(codes(await load(approvedPackage("B", "other")))).toContain("error building_taken");

      const sameNode = approvedPackage("C", "other");
      sameNode.graph.nodes[0].id = "B-street";
      sameNode.graph.edges[0].a = "B-street";
      expect(codes(await load(sameNode))).toEqual(["error node_taken"]);
      expect((await load(approvedPackage("C", "other"))).ok).toBe(true);
    });

    it("конфликт, появившийся после черновика, останавливает публикацию", async () => {
      const draft = await load(approvedPackage(), { publish: false });
      await insertRoom("B", "101", 5);
      const result = (await repo.publish(draft.versionId!, { demoMode: false })).value;
      expect(result.ok).toBe(false);
      expect(result.issues[0]).toMatchObject({ code: "room_floor_differs", path: "B / 101" });
    });

    it("неизвестная версия", async () => {
      expect((await repo.publish(randomUUID(), { demoMode: true })).error).toBe(MAP_VERSION_NOT_FOUND);
      expect((await repo.rollback(randomUUID())).error).toBe(MAP_VERSION_NOT_FOUND);
    });
  });

  it("публикация создаёт кабинеты, ручной не перезаписывает, чтение отдаёт план", async () => {
    const manualId = await insertRoom("B", "101", 1, "Кабинет Иванова");
    await insertRoom("A", "101", 1, "В другом корпусе");

    const raw = approvedPackage();
    raw.graph.nodes.push({ id: "gate", at: [-5, -5], place: { kind: "main_entrance", name: { ru: "Главный вход", en: "Main entrance" } } });
    const report = await load(raw);

    expect(await room("101")).toMatchObject({
      id: manualId, name: "Кабинет Иванова", name_en: "Room 101", capacity: 24, block: "N", type: "classroom",
      source: "manual", verification: "verified", map_key: "n-101", map_version_id: report.versionId, is_demo: false,
    });
    expect(await room("102")).toMatchObject({ access: "staff", source: "plan", name: "Служебная 102" });
    expect(await room("101", "A")).toMatchObject({ map_version_id: null, verification: "unverified" });

    const [map] = (await repo.getPublishedMaps()).value;
    expect(map).toMatchObject({ versionId: report.versionId, isDemo: false, places: [{ id: "gate", at: [-5, -5], place: { kind: "main_entrance" } }] });
    expect(map.buildings[0]).toEqual({
      code: "B", objectId: "school-1", name: { ru: "Корпус", en: "Building" },
      blocks: [{ code: "N", name: { ru: "Северный", en: "North" }, color: "yellow" }],
      floors: [{ level: 1, name: { ru: "1", en: "1" } }, { level: 2, name: { ru: "2", en: "2" } }],
    });
    expect(map.spaces.map((s) => s.key)).toEqual(["hall-1", "n-101", "n-102", "hall-2", "n-201", "n-202"]);
    expect(map.spaces[1]).toEqual({
      building: "B", level: 1, key: "n-101", type: "classroom", number: "101", name: { ru: "Кабинет 101", en: "Room 101" },
      block: "N", keywords: ["математика"], capacity: 24, access: "all", roomId: manualId,
    });
    expect((await repo.getPublishedFloor("B", 2)).value).toMatchObject({ versionId: report.versionId, building: "B", level: 2, holes: [], spaces: [{ key: "hall-2" }, { doors: [[2, 4, 3, 4]] }, {}] });
    expect((await repo.getPublishedFloor("B", 3)).value).toBeNull();
    expect((await repo.getPublishedGraphs()).value[0].graph.nodes).toHaveLength(12);
    expect((await repo.listVersions()).value).toEqual([expect.objectContaining({ id: report.versionId, package: "main", kind: "plan", status: "published", buildings: ["B"] })]);
  });

  describe("новая версия и откат", () => {
    const second = () => changed((p) => {
      const [first, upper] = p.buildings[0].floors;
      first.spaces[1].name = { ru: "Химия", en: "Chemistry" };
      upper.spaces = [upper.spaces[0], upper.spaces[2]];
      p.graph.nodes = p.graph.nodes.filter((n) => n.id !== "B-2-01");
      p.graph.edges = p.graph.edges.filter((e) => e.b !== "B-2-01");
    });

    it("прежняя версия — в архив, исчезнувший кабинет отключён, откат возвращает всё как было", async () => {
      const first = await load(approvedPackage());
      const before = await rooms();

      const next = await load(second());

      expect(next.rooms).toEqual({ created: 0, updated: 3, deactivated: 1, unlinked: 0 });
      expect(await versions()).toEqual([{ id: first.versionId, status: "archived" }, { id: next.versionId, status: "published" }]);
      expect(await room("101")).toMatchObject({ name: "Химия", map_version_id: next.versionId });
      expect(await room("201")).toMatchObject({ is_active: false, map_version_id: null });

      const rolledBack = (await repo.rollback(next.versionId!)).value;

      expect(rolledBack).toMatchObject({ ok: true, status: "archived", restoredVersionId: first.versionId, issues: [] });
      const withoutTime = (rows: Record<string, unknown>[]) => rows.map(({ updated_at: _u, ...r }) => r);
      expect(withoutTime(await rooms())).toEqual(withoutTime(before));
      expect(await versions()).toEqual([{ id: first.versionId, status: "published" }, { id: next.versionId, status: "archived" }]);
      expect((await repo.rollback(next.versionId!)).error).toBe(MAP_VERSION_NOT_PUBLISHED);
    });

    it("откат первой версии снимает план с публикации; кабинеты отключены, но не удалены", async () => {
      const manualId = await insertRoom("B", "101", 1);
      const first = await load(approvedPackage());

      const report = (await repo.rollback(first.versionId!)).value;

      expect(report).toMatchObject({ restoredVersionId: null, rooms: { deactivated: 3, updated: 1 } });
      expect((await rooms()).filter((r) => r.is_active).map((r) => r.id)).toEqual([manualId]);
      expect(await rooms()).toHaveLength(4);
      expect(await room("101")).toMatchObject({ name: null, capacity: null, verification: "unverified", map_key: null });
      expect((await repo.getPublishedMaps()).value).toEqual([]);

      expect(await load(approvedPackage())).toMatchObject({ ok: true, created: false, status: "published" });
      expect((await rooms()).every((r) => r.is_active)).toBe(true);
    });

    it("ручная правка после публикации переживает откат и новую версию", async () => {
      await insertRoom("B", "101", 1);
      const first = await load(approvedPackage());
      await db.pool.query("UPDATE rooms SET name = 'Исправлено' WHERE number IN ('101', '102')");

      const next = await load(second());
      expect(codes(next)).toEqual(["warning room_name_differs", "warning room_name_differs", "warning room_removed"]);
      expect(await room("102")).toMatchObject({ name: "Исправлено", source: "manual" });

      await repo.rollback(next.versionId!);
      const report = (await repo.rollback(first.versionId!)).value;
      expect(codes(report)).toEqual(["warning room_edited", "warning room_edited"]);
      expect(await room("101")).toMatchObject({ name: "Исправлено", is_active: true });
      expect(await room("102")).toMatchObject({ name: "Исправлено", is_active: false });
    });

    it("возврат архивной версии повторной загрузкой; откаты проходят всю историю до снятия с публикации", async () => {
      const first = await load(approvedPackage());
      const next = await load(second());
      expect(await load(approvedPackage())).toMatchObject({ versionId: first.versionId, created: false, status: "published" });
      expect(await room("201")).toMatchObject({ is_active: true, map_version_id: first.versionId });

      expect((await repo.rollback(first.versionId!)).value.restoredVersionId).toBe(next.versionId);
      expect((await repo.rollback(next.versionId!)).value.restoredVersionId).toBe(first.versionId);
      expect((await repo.rollback(first.versionId!)).value.restoredVersionId).toBeNull();
      expect((await repo.getPublishedMaps()).value).toEqual([]);
      expect((await rooms()).some((r) => r.is_active)).toBe(false);
    });

    it("откат не возвращает корпус, который уже занял другой пакет", async () => {
      await load(approvedPackage("B", "main"));
      const moved = await load(approvedPackage("C", "main"));
      await load(approvedPackage("B", "other"));

      const report = (await repo.rollback(moved.versionId!)).value;

      expect(report.ok).toBe(false);
      expect(codes(report)).toContain("error building_taken");
      expect((await repo.getPublishedFloor("C", 1)).value).not.toBeNull();
    });
  });

  describe("список кабинетов", () => {
    const CSV = "building,number,floor,name_ru,access,verified\nB,101,1,Физика,,да\nB,150,1,Архив,staff,";

    it("dry-run ничего не пишет, загрузка создаёт, повтор не меняет", async () => {
      expect(await loadRooms(CSV, true)).toMatchObject({ ok: true, versionId: null, rooms: { created: 2 } });
      expect(await dump()).toEqual([[], [], []]);

      const report = await loadRooms(CSV);
      expect(report).toMatchObject({ created: true, status: "published", content: { rooms: 2 } });
      expect(await room("101")).toMatchObject({ name: "Физика", access: "all", verification: "verified", source: "registry", map_version_id: null });
      expect(await room("150")).toMatchObject({ access: "staff", verification: "unverified" });
      expect(await loadRooms(CSV)).toMatchObject({ created: false, rooms: { created: 0, updated: 0 } });
      expect((await repo.getPublishedMaps()).value).toEqual([]);
    });

    it("новый файл исправляет свои записи, отсутствующие строки не трогает, откат возвращает прежнее", async () => {
      await loadRooms(CSV);
      const next = await loadRooms("building,number,floor,name_ru\nB,101,2,Химия");
      expect(next).toMatchObject({ ok: true, issues: [] });
      expect(await room("101")).toMatchObject({ name: "Химия", floor: 2 });
      expect(await room("150")).toMatchObject({ is_active: true });

      await repo.rollback(next.versionId!);
      expect(await room("101")).toMatchObject({ name: "Физика", floor: 1 });
    });

    it("одна неверная строка отменяет всё, в отчёте — номер строки файла", async () => {
      await insertRoom("B", "150", 4);
      const report = await loadRooms(CSV);
      expect(report.ok).toBe(false);
      expect(report.issues).toEqual([expect.objectContaining({ code: "room_floor_differs", path: "строка 3" })]);
      expect(await rooms()).toHaveLength(1);
    });

    it("демо-корпус без DEMO_MODE не загружается", async () => {
      expect(codes(await loadRooms("building,number,floor\nDEMO-1,1,1", false, false))).toEqual(["error demo_mode"]);
    });

    it("откат списка не отключает кабинет, который уже есть на плане", async () => {
      const list = await loadRooms(CSV);
      await load(approvedPackage());

      const report = (await repo.rollback(list.versionId!)).value;

      expect(codes(report)).toEqual(["warning room_in_use"]);
      expect(await room("101")).toMatchObject({ is_active: true });
      expect(await room("150")).toMatchObject({ is_active: false });
    });
  });

  describe("кабинет закрыли списком после публикации плана", () => {
    const student = { role: "STUDENT" as const, demoMode: false };
    const teacher = { role: "TEACHER" as const, demoMode: false };

    it("вход, который ведёт в такой кабинет, ученику тоже не показывается", async () => {
      await load(changed((pkg) => {
        pkg.graph.nodes.find((node) => node.id === "B-1-01-door")!.place = { kind: "entrance", name: { ru: "Боковой вход", en: "Side entrance" } };
      }));
      const seen = async (viewer: typeof student | typeof teacher) =>
        (await new GetIndoorIndexUseCase(repo).execute(viewer)).value.places.map((place) => place.id);
      expect(await seen(student)).toEqual(["B-1-01-door"]);

      await loadRooms("building,number,floor,access\nB,101,1,staff");
      expect(await seen(student)).toEqual([]);
      expect(await seen(teacher)).toEqual(["B-1-01-door"]);
    });

    it("ученик не видит его ни в указателе, ни на плане, ни в графе; учитель видит", async () => {
      await load(approvedPackage());
      expect(await loadRooms("building,number,floor,access\nB,101,1,staff")).toMatchObject({ ok: true });

      const read = async (viewer: typeof student | typeof teacher) => JSON.stringify([
        (await new GetIndoorIndexUseCase(repo).execute(viewer)).value.spaces,
        (await new GetFloorPlanUseCase(repo).execute("B", 1, viewer)).value,
        (await new GetIndoorGraphUseCase(repo).execute(viewer)).value,
      ]);
      const key = (await room("101")).map_key as string;
      expect(await read(teacher)).toContain(key);
      const seen = await read(student);
      expect(seen).not.toContain(key);
      expect(seen).not.toContain("101");
      expect(seen).toContain("201");
    });

    it("новая версия плана его не открывает", async () => {
      await load(approvedPackage());
      await loadRooms("building,number,floor,access\nB,101,1,staff");
      const next = await load(changed((p) => { p.title = "Вторая"; }));
      expect(next.ok).toBe(false);
      expect(codes(next)).toEqual(["error room_access_differs"]);
      expect(await room("101")).toMatchObject({ access: "staff" });
    });
  });

  describe("откат плана и опубликованный список кабинетов", () => {
    const LIST = "building,number,floor\nB,101,1";

    it("кабинет из списка остаётся включённым, повторная загрузка списка ничего не ломает", async () => {
      const plan = await load(approvedPackage());
      await loadRooms(LIST);

      const report = (await repo.rollback(plan.versionId!)).value;

      expect(report).toMatchObject({ ok: true, rooms: { deactivated: 3, unlinked: 1 } });
      expect(codes(report)).toEqual(["warning room_listed"]);
      expect(await room("101")).toMatchObject({ is_active: true, map_key: null, map_version_id: null });
      expect(await room("201")).toMatchObject({ is_active: false });
      expect(await loadRooms(LIST)).toMatchObject({ ok: true, created: false });
      expect(await room("101")).toMatchObject({ is_active: true });
    });

    it("отменённый откатом список кабинет не удерживает", async () => {
      const plan = await load(approvedPackage());
      const list = await loadRooms(LIST);
      await repo.rollback(list.versionId!);

      await repo.rollback(plan.versionId!);

      expect(await room("101")).toMatchObject({ is_active: false });
    });
  });

  describe("откат, открывающий служебный кабинет", () => {
    const student = { role: "STUDENT" as const, demoMode: false };
    const floorFor = async () => JSON.stringify((await new GetFloorPlanUseCase(repo).execute("B", 1, student)).value);
    const closing = () => changed((p) => { spaceOf(p, "n-101").access = "staff"; });
    const state = async () => [await dump(), (await db.pool.query("SELECT * FROM map_publications ORDER BY id")).rows];

    it("без подтверждения отклоняется целиком: для ученика этаж остаётся закрытым", async () => {
      await load(approvedPackage());
      const next = await load(closing());
      const before = await state();

      const report = (await repo.rollback(next.versionId!)).value;

      expect(report).toMatchObject({ ok: false, status: "published" });
      expect(codes(report)).toContain("error room_access_reopened");
      expect(await state()).toEqual(before);
      expect(await floorFor()).not.toContain("n-101");
    });

    it("с подтверждением выполняется с предупреждением", async () => {
      await load(approvedPackage());
      const next = await load(closing());

      const report = (await repo.rollback(next.versionId!, { allowReopen: true })).value;

      expect(report).toMatchObject({ ok: true, status: "archived" });
      expect(codes(report)).toContain("warning room_access_reopened");
      expect(await room("101")).toMatchObject({ access: "all" });
      expect(await floorFor()).toContain("n-101");
    });
  });

  describe("публикация сохранённой версии по id", () => {
    const result = async () => {
      const ids = new Map((await rooms()).map((r) => [r.id, `${r.building}/${r.number}`]));
      const versionIds = (await versions()).map((v) => v.id);
      const read = JSON.stringify([
        (await repo.getPublishedMaps()).value,
        (await repo.getPublishedGraphs()).value,
        (await repo.getPublishedFloor("B", 1)).value,
        (await rooms()).map(({ id: _id, created_at: _c, updated_at: _u, ...r }) => r),
      ]);
      return [...ids.keys(), ...versionIds].reduce((text, id) => text.split(id).join(ids.get(id) ?? "version"), read);
    };

    it("план: тот же результат, что у импорта с публикацией", async () => {
      await load(approvedPackage());
      const direct = await result();
      await db.truncateAll();
      const draft = await load(approvedPackage(), { publish: false });

      const report = (await repo.publish(draft.versionId!, { demoMode: false })).value;

      expect(report).toMatchObject({ ok: true, status: "published", rooms: { created: 4 } });
      expect(await result()).toEqual(direct);
    });

    it("список кабинетов: тот же результат, что у загрузки", async () => {
      const csv = "building,number,floor,name_ru,capacity,access,verified\nB,101,1,Физика,20,,да\nB,150,1,Архив,,staff,";
      await loadRooms(csv);
      const direct = await result();
      await db.truncateAll();
      const parsed = parseRoomsFile(csv).rooms!;
      const draft = (await repo.importVersion(
        { kind: "rooms", title: "Список кабинетов", source: "rooms.csv", rooms: parsed, checksum: "draft" },
        { publish: false, dryRun: false, demoMode: false }
      )).value;
      expect(draft).toMatchObject({ ok: true, status: "draft" });
      expect(await rooms()).toEqual([]);

      const report = (await repo.publish(draft.versionId!, { demoMode: false })).value;

      expect(report).toMatchObject({ ok: true, status: "published", rooms: { created: 2 } });
      expect(await result()).toEqual(direct);
    });
  });

  describe("отказ отката", () => {
    const state = async () => [await dump(), (await db.pool.query("SELECT * FROM map_publications ORDER BY id")).rows];

    it("у опубликованной версии нет снимка публикации", async () => {
      const first = await load(approvedPackage());
      await db.pool.query("DELETE FROM map_publications");
      const before = await state();

      expect((await repo.rollback(first.versionId!)).error).toBe(MAP_VERSION_NO_SNAPSHOT);
      expect(await state()).toEqual(before);
    });

    it("сбой БД посреди записи оставляет всё как было", async () => {
      jest.spyOn(console, "error").mockImplementation(() => undefined);
      const first = await load(approvedPackage());
      const before = await state();
      await db.pool.query("ALTER TABLE rooms ADD CONSTRAINT test_fail CHECK (number <> '202' OR is_active)");
      try {
        expect((await repo.rollback(first.versionId!)).error).toBe(STORAGE_FAILURE);
        expect(await state()).toEqual(before);
      } finally {
        await db.pool.query("ALTER TABLE rooms DROP CONSTRAINT test_fail");
      }
    });
  });

  it("сбой БД при чтении — отказ, а не исключение", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(db.pool, "query").mockImplementation(() => { throw new Error("db down"); });
    for (const result of [await repo.listVersions(), await repo.getPublishedMaps(), await repo.getPublishedGraphs(), await repo.getPublishedFloor("B", 1)]) {
      expect(result.error).toBe(STORAGE_FAILURE);
    }
  });

  it("ключи помещений разных корпусов не смешиваются", async () => {
    const pkg = approvedPackage("B");
    const other = approvedPackage("C");
    pkg.buildings.push(other.buildings[0]);
    pkg.graph.nodes.push(...other.graph.nodes);
    pkg.graph.edges.push(...other.graph.edges);
    spaceOf(pkg, "n-101").capacity = 1;
    await load(pkg);

    const spaces = (await repo.getPublishedMaps()).value[0].spaces.filter((s) => s.number === "101");
    expect(spaces.map((s) => s.roomId)).toEqual([(await room("101", "B"))!.id, (await room("101", "C"))!.id]);
  });
});
