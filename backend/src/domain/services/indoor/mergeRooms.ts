import { importError, importWarning, ImportIssue, SpaceAccess, SpaceType } from "../../entities/IndoorMap";

/** Кто ведёт запись: вручную, список кабинетов или публикация плана. */
export type RoomSource = "manual" | "registry" | "plan";

/** Изменяемые импортом поля кабинета. */
export interface RoomValues {
  name: string | null;
  nameEn: string | null;
  block: string | null;
  type: SpaceType | null;
  capacity: number | null;
  floor: number;
  access: SpaceAccess;
  isActive: boolean;
  mapKey: string | null;
  mapVersionId: string | null;
  verification: "unverified" | "verified";
  source: RoomSource;
  isDemo: boolean;
}

export interface RoomRow extends RoomValues {
  id: string;
  building: string;
  number: string;
}

export interface IncomingRoom {
  /** Место в файле — для отчёта. */
  path: string;
  building: string;
  number: string;
  floor: number;
  name?: string;
  nameEn?: string;
  block?: string;
  type?: SpaceType;
  capacity?: number;
  access?: SpaceAccess;
  verified?: boolean;
  /** Есть только у кабинета с плана. */
  mapKey?: string;
  isDemo: boolean;
}

/** Строка снимка версии: `before` = null — кабинет создан этой версией. */
export interface RoomChange {
  id: string;
  building: string;
  number: string;
  before: RoomValues | null;
  after: RoomValues;
}

export interface RoomCounts {
  created: number;
  updated: number;
  deactivated: number;
  unlinked: number;
}

export interface RoomPlan {
  changes: RoomChange[];
  issues: ImportIssue[];
  counts: RoomCounts;
}

export interface MergeRoomsInput {
  versionId: string;
  source: "registry" | "plan";
  incoming: readonly IncomingRoom[];
  /** Кабинеты справочника с теми же корпусом и номером. */
  existing: readonly RoomRow[];
  /** id кабинета → что записала в него последняя публикация этого же пакета. */
  lastWritten: ReadonlyMap<string, RoomValues>;
  /** Кабинеты на плане прежней версии пакета. */
  previouslyLinked: readonly RoomRow[];
  newId: () => string;
}

const CONTENT = ["name", "nameEn", "block", "type", "capacity", "floor"] as const;
const VALUE_KEYS: readonly (keyof RoomValues)[] = [
  ...CONTENT, "access", "isActive", "mapKey", "mapVersionId", "verification", "source", "isDemo",
];

export const roomKey = (room: { building: string; number: string }): string => JSON.stringify([room.building, room.number]);
const label = (room: { building: string; number: string }) => `${room.building} / ${room.number}`;

export function valuesOf(row: RoomValues): RoomValues {
  return Object.fromEntries(VALUE_KEYS.map((key) => [key, row[key]])) as unknown as RoomValues;
}

/** После публикации содержимое поправили: заполненное поле больше не равно записанному. */
const isEdited = (row: RoomValues, written: RoomValues | undefined): boolean =>
  written !== undefined && CONTENT.some((key) => written[key] !== null && row[key] !== written[key]);

function contentOf(room: IncomingRoom): Pick<RoomValues, (typeof CONTENT)[number]> {
  return {
    name: room.name ?? null, nameEn: room.nameEn ?? null, block: room.block ?? null,
    type: room.type ?? null, capacity: room.capacity ?? null, floor: room.floor,
  };
}

const linkOf = (room: IncomingRoom, versionId: string, row?: RoomRow) =>
  room.mapKey === undefined
    ? { mapKey: row?.mapKey ?? null, mapVersionId: row?.mapVersionId ?? null }
    : { mapKey: room.mapKey, mapVersionId: versionId };

function createdValues(room: IncomingRoom, input: MergeRoomsInput): RoomValues {
  return {
    ...contentOf(room),
    access: room.access ?? "all",
    isActive: true,
    ...linkOf(room, input.versionId),
    verification: room.verified ? "verified" : "unverified",
    source: input.source,
    isDemo: room.isDemo,
  };
}

/** Запись ведёт сам источник импорта, её не правили, и список не спорит с опубликованным планом. */
function isOwned(row: RoomRow, input: MergeRoomsInput, edited: boolean): boolean {
  return row.source === input.source && !edited && !(input.source === "registry" && row.mapVersionId !== null);
}

function mergeRow(room: IncomingRoom, row: RoomRow, input: MergeRoomsInput, issues: ImportIssue[]): RoomValues {
  const written = input.lastWritten.get(row.id);
  const edited = isEdited(row, written);
  const owned = isOwned(row, input, edited);
  const next = contentOf(room);
  const merged = valuesOf(row);

  for (const key of CONTENT) {
    const theirs = next[key];
    // Своё поле перезаписывается; в чужой записи заполняется только пустое
    const kept = owned ? theirs ?? (written && written[key] === row[key] ? null : row[key]) : row[key] ?? theirs;
    Object.assign(merged, { [key]: kept });
  }
  if (!owned) {
    if (row.floor !== room.floor) {
      issues.push(importError("room_floor_differs", room.path, `Кабинет ${label(row)}: в справочнике этаж ${row.floor}, в файле ${room.floor}`));
    }
    if (row.name !== null && room.name !== undefined && row.name.trim() !== room.name) {
      issues.push(importWarning("room_name_differs", room.path, `Кабинет ${label(row)}: оставлено название «${row.name}», в файле «${room.name}»`));
    }
  }
  // Служебный кабинет не должен открыться ученикам из-за расхождения файла со справочником — даже если запись вёл этот же пакет
  if (row.access === "staff" && room.access === "all" && written?.access !== "staff") {
    issues.push(importError("room_access_differs", room.path, `Кабинет ${label(row)}: в справочнике служебный, в файле открытый`));
  }
  if (!row.isActive && row.source === "manual") {
    issues.push(importWarning("room_reactivated", room.path, `Кабинет ${label(row)} был отключён и снова включён`));
  }
  const verified = room.verified ?? row.verification === "verified";
  return {
    ...merged,
    access: room.access ?? row.access,
    isActive: true,
    ...linkOf(room, input.versionId, row),
    verification: verified || (!owned && row.verification === "verified") ? "verified" : "unverified",
    source: edited && row.source === input.source ? "manual" : row.source,
    isDemo: room.isDemo,
  };
}

/** Что изменится в справочнике при публикации. Ничего не пишет: тот же расчёт идёт в отчёт `--dry-run`. */
export function mergeRooms(input: MergeRoomsInput): RoomPlan {
  const issues: ImportIssue[] = [];
  const counts: RoomCounts = { created: 0, updated: 0, deactivated: 0, unlinked: 0 };
  const existing = new Map(input.existing.map((row) => [roomKey(row), row]));

  const changes = input.incoming.map((room): RoomChange => {
    const row = existing.get(roomKey(room));
    const { building, number } = room;
    if (!row) {
      counts.created++;
      return { id: input.newId(), building, number, before: null, after: createdValues(room, input) };
    }
    counts.updated++;
    return { id: row.id, building, number, before: valuesOf(row), after: mergeRow(room, row, input, issues) };
  });

  const kept = new Set(changes.map((change) => change.id));
  for (const row of input.previouslyLinked) {
    if (kept.has(row.id)) continue;
    const edited = isEdited(row, input.lastWritten.get(row.id));
    const deactivate = row.source === "plan" && !edited;
    counts[deactivate ? "deactivated" : "unlinked"]++;
    issues.push(importWarning("room_removed", "", `Кабинета ${label(row)} больше нет на плане: ${deactivate ? "отключён" : "отвязан от плана"}`));
    changes.push({
      id: row.id, building: row.building, number: row.number, before: valuesOf(row),
      after: {
        ...valuesOf(row), mapKey: null, mapVersionId: null,
        isActive: deactivate ? false : row.isActive, source: edited && row.source === "plan" ? "manual" : row.source,
      },
    });
  }
  return { changes, issues, counts };
}

const listedWarning = (name: string): ImportIssue =>
  importWarning("room_listed", "", `Кабинет ${name} есть в опубликованном списке кабинетов и не отключён`);

/** Без подтверждения — ошибка, и откат не выполняется. */
export function reopened(allowReopen: boolean, name: string): ImportIssue {
  const issue = allowReopen ? importWarning : importError;
  return issue("room_access_reopened", "", `Кабинет ${name}: после отката служебный кабинет станет открытым всем`);
}

export interface RevertOptions {
  /** id кабинетов из опубликованного сейчас списка: откат плана их не отключает. */
  listed?: ReadonlySet<string>;
  /** Откат подтверждён, хотя служебный кабинет станет открытым. */
  allowReopen?: boolean;
}

/** Возврат к состоянию до версии. Поля, которые после публикации изменил кто-то ещё, остаются и попадают в отчёт. */
export function revertRooms(
  versionId: string,
  snapshot: readonly RoomChange[],
  current: readonly RoomRow[],
  { listed = new Set<string>(), allowReopen = false }: RevertOptions = {}
): RoomPlan {
  const issues: ImportIssue[] = [];
  const counts: RoomCounts = { created: 0, updated: 0, deactivated: 0, unlinked: 0 };
  const rows = new Map(current.map((row) => [row.id, row]));
  const changes: RoomChange[] = [];

  for (const { id, building, number, before, after } of snapshot) {
    const row = rows.get(id);
    if (!row) continue;
    const now = valuesOf(row);
    const name = label(row);
    if (before === null) {
      if (row.mapVersionId !== null && row.mapVersionId !== versionId) {
        issues.push(importWarning("room_in_use", "", `Кабинет ${name} есть на опубликованном плане и не отключён`));
        continue;
      }
      if (listed.has(id)) {
        issues.push(listedWarning(name));
        counts.unlinked++;
        changes.push({ id, building, number, before: now, after: { ...now, mapKey: null, mapVersionId: null } });
        continue;
      }
      if (isEdited(row, after)) issues.push(importWarning("room_edited", "", `Кабинет ${name} отключён; ручные правки в записи сохранены`));
      counts.deactivated++;
      changes.push({ id, building, number, before: now, after: { ...now, isActive: false, mapKey: null, mapVersionId: null } });
      continue;
    }
    const changed = VALUE_KEYS.filter((key) => before[key] !== after[key]);
    const kept = changed.filter((key) => now[key] !== after[key]);
    if (kept.length > 0) issues.push(importWarning("room_edited", "", `Кабинет ${name}: исправленные вручную поля не изменены (${kept.join(", ")})`));
    const restored = Object.fromEntries(changed.filter((key) => !kept.includes(key)).map((key) => [key, before[key]]));
    const reverted: RoomValues = { ...now, ...restored };
    if (listed.has(id) && now.isActive && !reverted.isActive) {
      issues.push(listedWarning(name));
      reverted.isActive = true;
    }
    // Как и публикация (room_access_differs): служебный кабинет не открывается ученикам молча
    if (now.access === "staff" && reverted.access === "all" && reverted.isActive) issues.push(reopened(allowReopen, name));
    counts.updated++;
    changes.push({ id, building, number, before: now, after: reverted });
  }
  return { changes, issues, counts };
}
