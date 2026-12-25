import { z } from "zod";
import { hasErrors, importError, ImportIssue, SPACE_TYPES } from "../../entities/IndoorMap";
import { blockCode, buildingCode, floorLevel, roomCapacity, roomName, roomNumber } from "../../validation/indoorPackageSchema";
import { DEMO_BUILDING_PREFIX, limitIssues, parseWithIssues } from "./checkIndoorPackage";
import { IncomingRoom, roomKey } from "./mergeRooms";

/** Список кабинетов без геометрии: CSV или JSON-массив с теми же полями. */
const roomSchema = z.strictObject({
  building: buildingCode,
  number: roomNumber,
  floor: floorLevel,
  name_ru: roomName.nullish(),
  name_en: roomName.nullish(),
  block: blockCode.nullish(),
  type: z.enum(SPACE_TYPES).nullish(),
  capacity: roomCapacity.nullish(),
  access: z.enum(["all", "staff"]).nullish(),
  verified: z.boolean().nullish(),
});
const MAX_ROOMS = 20_000;
const listSchema = z.array(z.unknown()).max(MAX_ROOMS);

type RoomRecord = z.infer<typeof roomSchema>;
const COLUMNS = Object.keys(roomSchema.shape);
const REQUIRED = ["building", "number", "floor"];
const NUMERIC = new Set(["floor", "capacity"]);
const YES = new Set(["true", "1", "yes", "да"]);
const NO = new Set(["false", "0", "no", "нет"]);

interface CsvRow { line: number; cells: string[] }

/** RFC 4180: кавычки, удвоенные кавычки, переносы строк внутри кавычек. */
function splitCsv(text: string, delimiter: string): { rows: CsvRow[]; openQuoteLine?: number } {
  const rows: CsvRow[] = [];
  let [cells, cell]: [string[], string] = [[], ""];
  let [line, rowLine, quoteLine] = [1, 1, 0];
  let quoted = false;
  const endRow = () => {
    cells.push(cell.trim());
    if (cells.some((value) => value !== "")) rows.push({ line: rowLine, cells });
    [cells, cell] = [[], ""];
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "\n") line++;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (char === '"' && cell.trim() === "") {
      [quoted, cell, quoteLine] = [true, "", line];
    } else if (char === delimiter) {
      cells.push(cell.trim());
      cell = "";
    } else if (char === "\n") {
      endRow();
      rowLine = line;
    } else {
      cell += char;
    }
  }
  endRow();
  return quoted ? { rows, openQuoteLine: quoteLine } : { rows };
}

/** Значение ячейки; неподходящее остаётся строкой, и схема укажет на него. */
function cellValue(column: string, cell: string): unknown {
  if (cell === "") return undefined;
  if (NUMERIC.has(column)) return /^-?\d+$/.test(cell) ? Number(cell) : cell;
  if (column === "verified") {
    const flag = cell.toLowerCase();
    return YES.has(flag) ? true : NO.has(flag) ? false : cell;
  }
  return cell;
}

interface RawRecord { path: string; value: unknown }

function readCsv(text: string): { records: RawRecord[]; issues: ImportIssue[] } {
  const fail = (code: string, path: string, message: string) => ({ records: [], issues: [importError(code, path, message)] });
  const firstLine = text.split("\n", 1)[0];
  const { rows, openQuoteLine } = splitCsv(text, firstLine.includes(";") ? ";" : ",");
  if (openQuoteLine !== undefined) return fail("quotes", `строка ${openQuoteLine}`, "Кавычка не закрыта");
  const [header, ...body] = rows;
  if (!header) return fail("header", "", "Файл пуст");

  const columns = header.cells.map((name) => name.toLowerCase());
  const wrong = columns.filter((name, i) => !COLUMNS.includes(name) || columns.indexOf(name) !== i);
  const missing = REQUIRED.filter((name) => !columns.includes(name));
  if (wrong.length > 0) return fail("header", `строка ${header.line}`, `Неизвестные или повторные колонки: ${wrong.join(", ")}`);
  if (missing.length > 0) return fail("header", `строка ${header.line}`, `Нет колонок: ${missing.join(", ")}`);

  const issues = body.filter(({ cells }) => cells.length > columns.length)
    .map(({ line }) => importError("columns", `строка ${line}`, `Значений больше, чем колонок (${columns.length})`));
  const records = body.map(({ line, cells }) => ({
    path: `строка ${line}`,
    value: Object.fromEntries(columns.map((column, i) => [column, cellValue(column, cells[i] ?? "")])),
  }));
  return { records, issues };
}

function readJson(text: string): { records: RawRecord[]; issues: ImportIssue[] } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { records: [], issues: [importError("json", "", "Файл — не корректный JSON")] };
  }
  const { data, issues } = parseWithIssues(listSchema, raw);
  return { records: (data ?? []).map((value, i) => ({ path: `[${i}]`, value })), issues };
}

function toRoom(path: string, record: RoomRecord): IncomingRoom {
  const optional = {
    name: record.name_ru, nameEn: record.name_en, block: record.block, type: record.type,
    capacity: record.capacity, access: record.access, verified: record.verified,
  };
  return {
    path, building: record.building, number: record.number, floor: record.floor,
    ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined && value !== null)),
    isDemo: record.building.startsWith(DEMO_BUILDING_PREFIX),
  };
}

export interface RoomsFileCheck {
  issues: ImportIssue[];
  /** Есть, только если ошибок нет. */
  rooms?: IncomingRoom[];
}

export const NOT_UTF8_MESSAGE = "Файл не в кодировке UTF-8: сохраните его как UTF-8 (в Excel — «CSV UTF-8»)";
/** Символ замены появляется, когда байты другой кодировки читают как UTF-8. */
export const isNotUtf8 = (text: string): boolean => text.includes("\uFFFD");

export function parseRoomsFile(content: string): RoomsFileCheck {
  const text = content.replace(/^\uFEFF/, "");
  if (isNotUtf8(text)) return { issues: [importError("encoding", "", NOT_UTF8_MESSAGE)] };
  const { records, issues } = /^\s*[[{]/.test(text) ? readJson(text) : readCsv(text);
  if (hasErrors(issues)) return { issues: limitIssues(issues) };
  if (records.length === 0) return { issues: [importError("empty", "", "В файле нет кабинетов")] };
  if (records.length > MAX_ROOMS) return { issues: [importError("too_many_rooms", "", `Кабинетов больше ${MAX_ROOMS}`)] };

  const rooms: IncomingRoom[] = [];
  const seen = new Set<string>();
  for (const { path, value } of records) {
    const { data, issues: wrong } = parseWithIssues(roomSchema, value);
    issues.push(...wrong.map((issue) => ({ ...issue, path: issue.path ? `${path}: ${issue.path}` : path })));
    if (!data) continue;
    const room = toRoom(path, data);
    if (seen.has(roomKey(room))) issues.push(importError("duplicate_number", path, `Кабинет ${room.building} / ${room.number} повторяется`));
    seen.add(roomKey(room));
    rooms.push(room);
  }
  return hasErrors(issues) ? { issues: limitIssues(issues) } : { issues, rooms };
}
