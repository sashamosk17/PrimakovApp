import { randomUUID } from "crypto";
import { Pool, PoolClient, QueryResultRow } from "pg";
import { Result } from "../../../shared/Result";
import { storageFailure } from "../../../shared/storageFailure";
import {
  hasErrors, importError, importWarning, ImportIssue, IndoorApproval, IndoorFloor, IndoorGraph,
} from "../../../domain/entities/IndoorMap";
import { markStaffNodes, StaffSpace } from "../../../domain/services/indoor/checkIndoorGraph";
import { limitIssues } from "../../../domain/services/indoor/checkIndoorPackage";
import { IncomingRoom, mergeRooms, revertRooms, RoomChange, roomKey, RoomPlan, RoomRow, RoomValues } from "../../../domain/services/indoor/mergeRooms";
import {
  IIndoorMapRepository, MAP_VERSION_NO_SNAPSHOT, MAP_VERSION_NOT_FOUND, MAP_VERSION_NOT_PUBLISHED, MapDraft, MapImportOptions,
  MapPublishOptions, MapReport, MapRollbackOptions, MapVersionStatus, MapVersionSummary, PublishedBuilding, PublishedFloor, PublishedGraph, PublishedMap, PlaceNode,
} from "../../../domain/repositories/IIndoorMapRepository";
import { inTransaction } from "./inTransaction";

/** Ключ advisory lock импорта; отличается от ключей миграций и демо-сида. */
const INDOOR_IMPORT_LOCK_KEY = 7_201_002;
/** Имя «пакета» списков кабинетов: символ @ в именах пакетов планов запрещён. */
const ROOMS_PACKAGE = "@rooms";

interface VersionFloor extends Pick<IndoorFloor, "level" | "outline" | "holes" | "spaces"> {
  building: string;
}

/** Версия в том виде, в котором она хранится: одинаково из файла и из БД. */
interface MapVersion {
  id: string;
  package: string;
  kind: "plan" | "rooms";
  title: string;
  isDemo: boolean;
  checksum: string;
  source: string;
  approval: IndoorApproval | null;
  buildings: PublishedBuilding[];
  graph: IndoorGraph;
  floors: VersionFloor[];
  rooms: IncomingRoom[];
}

const ROOM_COLUMNS = `
  id, building, number, name, name_en AS "nameEn", block, type, capacity, floor, access, is_active AS "isActive",
  map_key AS "mapKey", map_version_id AS "mapVersionId", verification, source, is_demo AS "isDemo"`;

/** Строки кабинетов передаются одним JSON-параметром: один запрос на любое их число. */
const ROOM_RECORDSET = `
  jsonb_to_recordset($1::jsonb) AS x(
    id uuid, building text, number text, name text, "nameEn" text, block text, type text, capacity int, floor int, access text,
    "isActive" boolean, "mapKey" text, "mapVersionId" uuid, verification text, source text, "isDemo" boolean)`;

const INSERT_ROOMS = `
  INSERT INTO rooms (id, building, number, name, name_en, block, type, capacity, floor, access, is_active,
                     map_key, map_version_id, verification, source, is_demo)
  SELECT id, building, number, name, "nameEn", block, type, capacity, floor, access, "isActive",
         "mapKey", "mapVersionId", verification, source, "isDemo"
    FROM ${ROOM_RECORDSET}`;

const UPDATE_ROOMS = `
  UPDATE rooms r
     SET name = x.name, name_en = x."nameEn", block = x.block, type = x.type, capacity = x.capacity, floor = x.floor,
         access = x.access, is_active = x."isActive", map_key = x."mapKey", map_version_id = x."mapVersionId",
         verification = x.verification, source = x.source, is_demo = x."isDemo", updated_at = NOW()
    FROM ${ROOM_RECORDSET}
   WHERE r.id = x.id`;

/** Помещения этажа `p` вместе с записями справочника. */
const SPACES_WITH_ROOMS = `
  CROSS JOIN LATERAL jsonb_array_elements(p.spaces) WITH ORDINALITY AS s(space, position)
   LEFT JOIN rooms r ON r.map_version_id = p.version_id AND r.building = p.building AND r.map_key = s.space->>'key'`;
/** Служебным помещение делает и план, и справочник: закрыть кабинет можно без новой версии плана. */
const SPACE_ACCESS = "CASE WHEN r.access = 'staff' THEN 'staff' ELSE s.space->>'access' END";

const NO_CHANGES = { created: 0, updated: 0, deactivated: 0, unlinked: 0 };

/** Помещения, которые план показывает всем, а справочник объявил служебными. */
const CLOSED_BY_REGISTRY = `COALESCE((
                  SELECT jsonb_agg(s.space || jsonb_build_object('building', p.building, 'level', p.level))
                    FROM floor_plans p ${SPACES_WITH_ROOMS}
                   WHERE p.version_id = v.id AND r.access = 'staff' AND s.space->>'access' <> 'staff'
                ), '[]'::jsonb) AS closed`;

export class PostgresIndoorMapRepository implements IIndoorMapRepository {
  constructor(private readonly pool: Pool) {}

  async importVersion(draft: MapDraft, options: MapImportOptions): Promise<Result<MapReport>> {
    return this.exclusively("Failed to import map version", async (client) => {
      const version = versionOf(draft);
      const { rows } = await client.query<{ id: string; status: MapVersionStatus }>(
        "SELECT id, status FROM map_versions WHERE package = $1 AND checksum = $2", [version.package, version.checksum]
      );
      const known = rows[0];
      if (known) version.id = known.id;
      const saved = { versionId: known?.id ?? null, status: known?.status ?? null, created: false, dryRun: options.dryRun };
      if (known?.status === "published") return Result.ok(reportOf(version, saved));

      const plan = await prepare(client, version, options.publish, options.demoMode);
      if (options.dryRun || hasErrors(plan.issues)) return Result.ok(reportOf(version, saved, plan));

      if (!known) await insertVersion(client, version);
      if (options.publish) await applyPublication(client, version, plan);
      const status = options.publish ? "published" : known?.status ?? "draft";
      return Result.ok(reportOf(version, { ...saved, versionId: version.id, status, created: !known }, plan));
    });
  }

  async publish(id: string, options: MapPublishOptions): Promise<Result<MapReport>> {
    return this.exclusively("Failed to publish map version", async (client) => {
      const loaded = await loadVersion(client, id);
      if (!loaded) return Result.fail(MAP_VERSION_NOT_FOUND);
      const { version, status } = loaded;
      const saved = { versionId: id, status, created: false, dryRun: false };
      if (status === "published") return Result.ok(reportOf(version, saved));

      const plan = await prepare(client, version, true, options.demoMode);
      if (hasErrors(plan.issues)) return Result.ok(reportOf(version, saved, plan));
      await applyPublication(client, version, plan);
      return Result.ok(reportOf(version, { ...saved, status: "published" }, plan));
    });
  }

  async rollback(id: string, options: MapRollbackOptions = {}): Promise<Result<MapReport>> {
    return this.exclusively("Failed to roll back map version", async (client) => {
      const loaded = await loadVersion(client, id);
      if (!loaded) return Result.fail(MAP_VERSION_NOT_FOUND);
      const { version, status } = loaded;
      if (status !== "published") return Result.fail(MAP_VERSION_NOT_PUBLISHED);
      const [publication, earlier] = await findPublications(client, version.package);
      if (publication?.versionId !== id) return Result.fail(MAP_VERSION_NO_SNAPSHOT);
      const { snapshot } = publication;
      const previousId = earlier?.versionId ?? null;

      const { rows } = await client.query<RoomRow>(
        `SELECT ${ROOM_COLUMNS} FROM rooms WHERE id = ANY($1) ORDER BY id FOR UPDATE`, [snapshot.map((change) => change.id)]
      );
      // Откат самого списка его же строками не удерживается
      const listed = version.kind === "plan" ? await findListed(client, rows) : undefined;
      const plan = revertRooms(id, snapshot, rows, { listed, allowReopen: options.allowReopen });
      const previous = previousId ? await loadVersion(client, previousId) : undefined;
      if (previous) plan.issues.push(...(await findTaken(client, previous.version)));
      const saved = { versionId: id, status, created: false, dryRun: false };
      if (hasErrors(plan.issues)) return Result.ok(reportOf(version, saved, plan));

      await client.query("UPDATE map_publications SET reverted_at = NOW() WHERE id = $1", [publication.id]);
      await client.query("UPDATE map_versions SET status = 'archived' WHERE id = $1", [id]);
      if (previousId) await client.query("UPDATE map_versions SET status = 'published' WHERE id = $1", [previousId]);
      await writeRooms(client, plan.changes);
      return Result.ok({ ...reportOf(version, { ...saved, status: "archived" }, plan), restoredVersionId: previousId });
    });
  }

  async listVersions(): Promise<Result<MapVersionSummary[]>> {
    return this.read("Failed to list map versions", async () => {
      const { rows } = await this.pool.query<MapVersionSummary>(
        `SELECT id, package, kind, title, is_demo AS "isDemo", status, approval,
                ARRAY(SELECT b->>'code' FROM jsonb_array_elements(buildings) b) AS buildings,
                created_at AS "createdAt", published_at AS "publishedAt"
           FROM map_versions
          ORDER BY created_at DESC, id`
      );
      return rows;
    });
  }

  async getPublishedMaps(): Promise<Result<PublishedMap[]>> {
    return this.read("Failed to get published maps", async () => {
      // Один запрос: публикация между двумя дала бы корпуса одной версии и кабинеты другой
      const { rows } = await this.pool.query<Omit<PublishedMap, "places"> & StoredGraph>(
        `SELECT v.id AS "versionId", v.is_demo AS "isDemo", v.buildings,
                COALESCE((
                  SELECT jsonb_agg(
                           (s.space - 'polygon' - 'holes' - 'doors')
                           || jsonb_build_object('building', p.building, 'level', p.level, 'access', ${SPACE_ACCESS})
                           || CASE WHEN r.is_active THEN jsonb_build_object('roomId', r.id) ELSE '{}'::jsonb END
                           ORDER BY p.building, p.level, s.position)
                    FROM floor_plans p ${SPACES_WITH_ROOMS}
                   WHERE p.version_id = v.id
                ), '[]'::jsonb) AS spaces,
                v.graph, ${CLOSED_BY_REGISTRY}
           FROM map_versions v
          WHERE v.status = 'published' AND v.kind = 'plan'
          ORDER BY v.package`
      );
      return rows.map(({ graph, closed, ...map }) => ({
        ...map,
        places: visibleGraph({ graph, closed }).nodes.filter((node): node is PlaceNode => node.place !== undefined),
      }));
    });
  }

  async getPublishedGraphs(): Promise<Result<PublishedGraph[]>> {
    return this.read("Failed to get indoor graph", async () => {
      const { rows } = await this.pool.query<Pick<PublishedGraph, "isDemo"> & StoredGraph>(
        `SELECT v.is_demo AS "isDemo", v.graph,
                ${CLOSED_BY_REGISTRY}
           FROM map_versions v
          WHERE v.status = 'published' AND v.kind = 'plan'
          ORDER BY v.package`
      );
      return rows.map(({ isDemo, ...stored }) => ({ isDemo, graph: visibleGraph(stored) }));
    });
  }

  async getPublishedFloor(building: string, level: number): Promise<Result<PublishedFloor | null>> {
    return this.read("Failed to get floor plan", async () => {
      const { rows } = await this.pool.query<PublishedFloor>(
        `SELECT v.id AS "versionId", v.is_demo AS "isDemo", p.building, p.level, p.outline, p.holes,
                (SELECT jsonb_agg(s.space || jsonb_build_object('access', ${SPACE_ACCESS}) ORDER BY s.position)
                   FROM (SELECT 1) one ${SPACES_WITH_ROOMS}) AS spaces
           FROM floor_plans p JOIN map_versions v ON v.id = p.version_id
          WHERE v.status = 'published' AND p.building = $1 AND p.level = $2`,
        [building, level]
      );
      return rows[0] ?? null;
    });
  }

  /** Одновременные импорты, публикации и откаты выполняются по очереди. */
  private exclusively<T>(operation: string, work: (client: PoolClient) => Promise<Result<T>>): Promise<Result<T>> {
    return inTransaction(this.pool, operation, async (client) => {
      await client.query("SELECT pg_advisory_xact_lock($1)", [INDOOR_IMPORT_LOCK_KEY]);
      return work(client);
    });
  }

  private async read<T>(operation: string, query: () => Promise<T>): Promise<Result<T>> {
    try {
      return Result.ok(await query());
    } catch (error) {
      return storageFailure(operation, error);
    }
  }
}

interface StoredGraph { graph: IndoorGraph; closed: StaffSpace[] }

/** Помещения, служебные на самом плане, помечены в графе ещё при импорте; здесь — закрытые справочником позже. */
const visibleGraph = ({ graph, closed }: StoredGraph): IndoorGraph => (closed.length > 0 ? markStaffNodes(graph, closed) : graph);

function versionOf(draft: MapDraft): MapVersion {
  if (draft.kind === "rooms") {
    const { title, checksum, rooms } = draft;
    return {
      id: randomUUID(), package: ROOMS_PACKAGE, kind: "rooms", title, checksum, source: draft.source.slice(0, 500),
      isDemo: rooms.some((room) => room.isDemo), approval: null, buildings: [], graph: { nodes: [], edges: [] }, floors: [], rooms,
    };
  }
  const { package: pkg, checksum } = draft;
  return {
    id: randomUUID(), package: pkg.package, kind: "plan", title: pkg.title, checksum, source: pkg.source, isDemo: pkg.isDemo, approval: pkg.approval,
    buildings: pkg.buildings.map(({ floors, ...building }) => ({ ...building, floors: floors.map(({ level, name }) => ({ level, name })) })),
    graph: pkg.graph,
    floors: pkg.buildings.flatMap(({ code, floors }) => floors.map(({ level, outline, holes, spaces }) => ({ building: code, level, outline, holes, spaces }))),
    rooms: pkg.buildings.flatMap(({ code, floors }, b) => floors.flatMap((floor, f) =>
      roomsOf(code, floor, pkg.isDemo, (s) => `buildings[${b}].floors[${f}].spaces[${s}]`))),
  };
}

/** Кабинеты этажа для справочника: помещения с номером. Проверенными их делает публикация утверждённого пакета. */
function roomsOf(building: string, floor: Pick<IndoorFloor, "level" | "spaces">, isDemo: boolean, path?: (index: number) => string): IncomingRoom[] {
  return floor.spaces.flatMap((space, index) => (space.number === undefined ? [] : [{
    path: path?.(index) ?? `${building} / ${space.number}`,
    building, number: space.number, floor: floor.level, name: space.name?.ru, nameEn: space.name?.en, block: space.block,
    type: space.type, capacity: space.capacity, access: space.access, verified: !isDemo, mapKey: space.key, isDemo,
  }]));
}

interface LoadedVersion {
  version: MapVersion;
  status: MapVersionStatus;
}

interface Publication {
  id: string;
  versionId: string;
  snapshot: RoomChange[];
}

/** Две последние неотменённые публикации пакета: нынешняя и та, к которой вернёт откат. */
async function findPublications(client: PoolClient, packageName: string): Promise<Publication[]> {
  const { rows } = await client.query<Publication>(
    `SELECT p.id, p.version_id AS "versionId", p.rooms_snapshot AS snapshot
       FROM map_publications p JOIN map_versions v ON v.id = p.version_id
      WHERE v.package = $1 AND p.reverted_at IS NULL
      ORDER BY p.position DESC LIMIT 2`,
    [packageName]
  );
  return rows;
}

async function loadVersion(client: PoolClient, id: string): Promise<LoadedVersion | undefined> {
  const { rows } = await client.query<QueryResultRow>("SELECT * FROM map_versions WHERE id = $1", [id]);
  const row = rows[0];
  if (!row) return undefined;
  const { rows: floors } = await client.query<VersionFloor>(
    "SELECT building, level, outline, holes, spaces FROM floor_plans WHERE version_id = $1 ORDER BY building, level", [id]
  );
  return {
    version: {
      id, package: row.package, kind: row.kind, title: row.title, isDemo: row.is_demo, checksum: row.checksum, source: row.source,
      approval: row.approval, buildings: row.buildings, graph: row.graph, floors,
      rooms: row.kind === "rooms" ? row.rooms : floors.flatMap((floor) => roomsOf(floor.building, floor, row.is_demo)),
    },
    status: row.status,
  };
}

/** Проверки по БД и расчёт изменений справочника. Ничего не пишет. */
async function prepare(client: PoolClient, version: MapVersion, publish: boolean, demoMode: boolean): Promise<RoomPlan> {
  const issues: ImportIssue[] = [];
  // Черновик загрузить можно, публикации это помешает
  const blocker = publish ? importError : importWarning;
  if (version.isDemo && !demoMode) issues.push(blocker("demo_mode", "isDemo", "Демо-данные публикуются только при DEMO_MODE=true"));
  if (version.kind === "plan" && !version.isDemo && !version.approval) {
    issues.push(blocker("approval_missing", "approval", "Реальный план публикуется только с утверждением администрации (approval)"));
  }
  issues.push(...(await findTaken(client, version)));

  const { rows: existing } = await client.query<RoomRow>(
    `SELECT ${ROOM_COLUMNS} FROM rooms
      WHERE (building, number) IN (SELECT * FROM unnest($1::text[], $2::text[]))
      ORDER BY id FOR UPDATE`,
    [version.rooms.map((room) => room.building), version.rooms.map((room) => room.number)]
  );
  const plan = mergeRooms({
    versionId: version.id,
    source: version.kind === "rooms" ? "registry" : "plan",
    incoming: version.rooms,
    existing,
    lastWritten: await findLastWritten(client, version.package),
    // Список кабинетов бывает неполным: отсутствие строки ничего не означает
    previouslyLinked: version.kind === "rooms" ? [] : await findLinked(client, version.package),
    newId: randomUUID,
  });
  return { ...plan, issues: [...issues, ...plan.issues] };
}

/** Кабинеты на опубликованной сейчас версии пакета. */
async function findLinked(client: PoolClient, packageName: string): Promise<RoomRow[]> {
  const { rows } = await client.query<RoomRow>(
    `SELECT ${ROOM_COLUMNS} FROM rooms
      WHERE map_version_id = (SELECT v.id FROM map_versions v WHERE v.package = $1 AND v.status = 'published')
      ORDER BY building, number FOR UPDATE`,
    [packageName]
  );
  return rows;
}

/** id тех кабинетов, что есть в опубликованном сейчас списке. */
async function findListed(client: PoolClient, rooms: readonly RoomRow[]): Promise<Set<string>> {
  const { rows } = await client.query<{ rooms: IncomingRoom[] }>(
    "SELECT rooms FROM map_versions WHERE package = $1 AND status = 'published'", [ROOMS_PACKAGE]
  );
  const keys = new Set(rows.flatMap((list) => list.rooms.map(roomKey)));
  return new Set(rooms.filter((room) => keys.has(roomKey(room))).map((room) => room.id));
}

/** Что пакет записал в каждый кабинет в последний раз: отличие от текущей записи — ручная правка. */
async function findLastWritten(client: PoolClient, packageName: string): Promise<Map<string, RoomValues>> {
  const { rows } = await client.query<{ id: string; after: RoomValues }>(
    `SELECT DISTINCT ON (e->>'id') e->>'id' AS id, e->'after' AS after
       FROM map_publications p
       JOIN map_versions v ON v.id = p.version_id
      CROSS JOIN LATERAL jsonb_array_elements(p.rooms_snapshot) e
      WHERE v.package = $1 AND p.reverted_at IS NULL
      ORDER BY e->>'id', p.position DESC`,
    [packageName]
  );
  return new Map(rows.map(({ id, after }) => [id, after]));
}

/** Корпуса и узлы графа, которые уже опубликованы другим пакетом. */
async function findTaken(client: PoolClient, version: MapVersion): Promise<ImportIssue[]> {
  if (version.kind === "rooms") return [];
  const { rows: buildings } = await client.query<{ code: string; package: string }>(
    `SELECT b->>'code' AS code, v.package FROM map_versions v CROSS JOIN LATERAL jsonb_array_elements(v.buildings) b
      WHERE v.status = 'published' AND v.package <> $1 AND b->>'code' = ANY($2)`,
    [version.package, version.buildings.map((building) => building.code)]
  );
  const { rows: nodes } = await client.query<{ id: string; package: string }>(
    `SELECT n->>'id' AS id, v.package FROM map_versions v CROSS JOIN LATERAL jsonb_array_elements(v.graph->'nodes') n
      WHERE v.status = 'published' AND v.package <> $1 AND n->>'id' = ANY($2)`,
    [version.package, version.graph.nodes.map((node) => node.id)]
  );
  const buildingIndex = new Map(version.buildings.map((building, index) => [building.code, index]));
  const nodeIndex = new Map(version.graph.nodes.map((node, index) => [node.id, index]));
  return [
    ...buildings.map((row) =>
      importError("building_taken", `buildings[${buildingIndex.get(row.code)}].code`, `Корпус ${row.code} уже опубликован пакетом «${row.package}»`)),
    ...nodes.map((row) =>
      importError("node_taken", `graph.nodes[${nodeIndex.get(row.id)}].id`, `Узел «${row.id}» уже есть в пакете «${row.package}»`)),
  ];
}

async function insertVersion(client: PoolClient, version: MapVersion): Promise<void> {
  await client.query(
    `INSERT INTO map_versions (id, package, kind, title, is_demo, checksum, source, approval, buildings, graph, rooms)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      version.id, version.package, version.kind, version.title, version.isDemo, version.checksum, version.source,
      version.approval && JSON.stringify(version.approval), JSON.stringify(version.buildings), JSON.stringify(version.graph),
      version.kind === "rooms" ? JSON.stringify(version.rooms) : null,
    ]
  );
  await client.query(
    `INSERT INTO floor_plans (version_id, building, level, outline, holes, spaces)
     SELECT $1, building, level, outline, holes, spaces
       FROM jsonb_to_recordset($2::jsonb) AS x(building text, level int, outline jsonb, holes jsonb, spaces jsonb)`,
    [version.id, JSON.stringify(version.floors)]
  );
}

async function applyPublication(client: PoolClient, version: MapVersion, plan: RoomPlan): Promise<void> {
  await client.query("UPDATE map_versions SET status = 'archived' WHERE package = $1 AND status = 'published'", [version.package]);
  await client.query("UPDATE map_versions SET status = 'published', published_at = NOW() WHERE id = $1", [version.id]);
  await client.query("INSERT INTO map_publications (version_id, rooms_snapshot) VALUES ($1, $2)", [version.id, JSON.stringify(plan.changes)]);
  await writeRooms(client, plan.changes);
}

async function writeRooms(client: PoolClient, changes: readonly RoomChange[]): Promise<void> {
  const toJson = (list: readonly RoomChange[]) => JSON.stringify(list.map(({ id, building, number, after }) => ({ id, building, number, ...after })));
  const created = changes.filter((change) => change.before === null);
  const updated = changes.filter((change) => change.before !== null);
  if (created.length > 0) await client.query(INSERT_ROOMS, [toJson(created)]);
  if (updated.length > 0) await client.query(UPDATE_ROOMS, [toJson(updated)]);
}

function reportOf(version: MapVersion, saved: Pick<MapReport, "versionId" | "status" | "created" | "dryRun">, plan?: RoomPlan): MapReport {
  return {
    ok: !hasErrors(plan?.issues ?? []),
    ...saved,
    package: version.package,
    title: version.title,
    content: {
      buildings: version.buildings.length,
      floors: version.floors.length,
      spaces: version.floors.reduce((sum, floor) => sum + floor.spaces.length, 0),
      rooms: version.rooms.length,
    },
    rooms: plan?.counts ?? NO_CHANGES,
    issues: limitIssues(plan?.issues ?? []),
  };
}
