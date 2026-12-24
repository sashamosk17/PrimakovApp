import { createHash } from "crypto";
import { z } from "zod";
import {
  Door, hasErrors, importError, ImportIssue, IndoorBuilding, IndoorFloor, IndoorGraph, IndoorPackage, IndoorSpace, Point,
} from "../../entities/IndoorMap";
import { indoorPackageSchema, RawIndoorPackage } from "../../validation/indoorPackageSchema";
import { checkIndoorGraph } from "./checkIndoorGraph";
import { ringArea, ringWithin, selfIntersects } from "./geometry";

export const DEMO_BUILDING_PREFIX = "DEMO-";
const OUTLINE_TOLERANCE = 0.3;
const MIN_AREA = 0.01;
const MAX_ISSUES = 200;

type RawBuilding = RawIndoorPackage["buildings"][number];
type RawFloor = RawBuilding["floors"][number];

export interface IndoorPackageCheck {
  issues: ImportIssue[];
  /** Есть, только если ошибок нет. */
  package?: IndoorPackage;
  /** SHA-256 нормализованного содержимого. */
  checksum?: string;
}

/** Путь Zod в виде `buildings[0].floors[1].level`. */
export function issuePath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((text, key) => (typeof key === "number" ? `${text}[${key}]` : text ? `${text}.${String(key)}` : String(key)), "");
}

const russian = z.locales.ru().localeError;

/** Проверка Zod с русскими сообщениями для отчёта импорта. */
export function parseWithIssues<T>(schema: z.ZodType<T>, raw: unknown): { data?: T; issues: ImportIssue[] } {
  const parsed = schema.safeParse(raw, { error: russian });
  if (parsed.success) return { data: parsed.data, issues: [] };
  return { issues: parsed.error.issues.map((issue) => importError("schema", issuePath(issue.path), issue.message)) };
}

export const checksumOf = (content: unknown): string => createHash("sha256").update(JSON.stringify(content)).digest("hex");

export function limitIssues(issues: ImportIssue[]): ImportIssue[] {
  if (issues.length <= MAX_ISSUES) return issues;
  // Ошибки важнее предупреждений: они не должны потеряться при обрезке
  const sorted = [...issues.filter((i) => i.severity === "error"), ...issues.filter((i) => i.severity === "warning")];
  const rest = issues.length - MAX_ISSUES;
  return [...sorted.slice(0, MAX_ISSUES), { severity: sorted[0].severity, code: "too_many_issues", path: "", message: `Ещё замечаний: ${rest}` }];
}

/** Миллиметры; `+ 0` убирает отрицательный ноль. */
const round = (value: number): number => Math.round(value * 1000) / 1000 + 0;

type Transform = (point: Point) => Point;

/** p' = origin + R(angle)·p·scale */
function placementOf(placement: RawBuilding["placement"]): Transform {
  if (!placement) return ([x, y]) => [round(x), round(y)];
  const { origin, scale } = placement;
  const angle = (placement.angle * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle) * scale, Math.sin(angle) * scale];
  return ([x, y]) => [round(origin[0] + x * cos - y * sin), round(origin[1] + x * sin + y * cos)];
}

/** Без повторов соседних точек; последняя точка, равная первой, тоже повтор. */
function placeRing(ring: Point[], place: Transform): Point[] {
  const points = ring.map(place);
  return points.filter((point, i) => {
    const previous = points[(i + points.length - 1) % points.length];
    return i === 0 || ((point[0] !== previous[0] || point[1] !== previous[1]) &&
      !(i === points.length - 1 && point[0] === points[0][0] && point[1] === points[0][1]));
  });
}

function placeDoor([x1, y1, x2, y2]: Door, place: Transform): Door {
  return [...place([x1, y1]), ...place([x2, y2])] as Door;
}

function normalizeSpace(raw: RawFloor["spaces"][number], place: Transform): IndoorSpace {
  return {
    key: raw.key,
    type: raw.type,
    polygon: placeRing(raw.polygon, place),
    ...(raw.holes?.length && { holes: raw.holes.map((ring) => placeRing(ring, place)) }),
    ...(raw.number !== undefined && { number: raw.number }),
    ...(raw.name && { name: { ru: raw.name.ru, en: raw.name.en } }),
    ...(raw.block !== undefined && { block: raw.block }),
    ...(raw.keywords?.length && { keywords: raw.keywords }),
    ...(raw.capacity !== undefined && { capacity: raw.capacity }),
    doors: raw.doors.map((door) => placeDoor(door, place)),
    access: raw.access,
    ...(raw.closed && { closed: true }),
  };
}

function normalizeFloor(raw: RawFloor, place: Transform): IndoorFloor {
  return {
    level: raw.level,
    name: { ru: raw.name.ru, en: raw.name.en },
    outline: raw.outline.map((ring) => placeRing(ring, place)),
    holes: raw.holes.map((ring) => placeRing(ring, place)),
    spaces: raw.spaces.map((space) => normalizeSpace(space, place)),
  };
}

function normalizeGraph(raw: RawIndoorPackage): IndoorGraph {
  const places = new Map(raw.buildings.map((building) => [building.code, placementOf(building.placement)]));
  const outdoor = placementOf(undefined);
  return {
    nodes: raw.graph.nodes.map((node) => ({
      id: node.id,
      at: (places.get(node.building ?? "") ?? outdoor)(node.at),
      ...(node.building !== undefined && { building: node.building }),
      ...(node.level !== undefined && { level: node.level }),
      ...(node.space !== undefined && { space: node.space }),
      ...(node.place && { place: { kind: node.place.kind, name: { ru: node.place.name.ru, en: node.place.name.en } } }),
      ...(node.place?.access === "staff" && { staff: true as const }),
    })),
    edges: raw.graph.edges.map(({ a, b, kind, closed }) => ({ a, b, kind, ...(closed && { closed }) })),
  };
}

/** Порядок полей фиксирован: от него зависит контрольная сумма. */
function normalize(raw: RawIndoorPackage): IndoorPackage {
  return {
    package: raw.package,
    title: raw.title,
    isDemo: raw.isDemo,
    source: raw.source,
    approval: raw.approval && { by: raw.approval.by, date: raw.approval.date, document: raw.approval.document },
    buildings: raw.buildings.map((building) => {
      const place = placementOf(building.placement);
      return {
        code: building.code,
        objectId: building.objectId,
        name: { ru: building.name.ru, en: building.name.en },
        blocks: building.blocks.map(({ code, name, color }) => ({ code, name: { ru: name.ru, en: name.en }, color })),
        floors: building.floors.map((floor) => normalizeFloor(floor, place)),
      };
    }),
    graph: normalizeGraph(raw),
  };
}

function ringIssue(ring: Point[]): [code: string, message: string] | undefined {
  if (ring.length < 3 || ringArea(ring) < MIN_AREA) return ["zero_area", "Контур нулевой площади"];
  if (selfIntersects(ring)) return ["self_intersection", "Контур пересекает сам себя"];
  return undefined;
}

function checkFloor(floor: IndoorFloor, path: string, report: (code: string, path: string, message: string) => void) {
  const checkRing = (ring: Point[], ringPath: string) => {
    const issue = ringIssue(ring);
    if (issue) report(issue[0], ringPath, issue[1]);
    return !issue;
  };
  const outlineOk = floor.outline.map((ring, i) => checkRing(ring, `${path}.outline[${i}]`)).every(Boolean);
  floor.holes.forEach((ring, i) => {
    const ringPath = `${path}.holes[${i}]`;
    if (checkRing(ring, ringPath) && outlineOk && !ringWithin(ring, floor.outline, [], OUTLINE_TOLERANCE)) {
      report("outside_outline", ringPath, "Двор выходит за контур этажа");
    }
  });
  floor.spaces.forEach((space, i) => {
    const ringPath = `${path}.spaces[${i}].polygon`;
    const polygonOk = checkRing(space.polygon, ringPath);
    space.holes?.forEach((ring, h) => {
      const holePath = `${path}.spaces[${i}].holes[${h}]`;
      if (checkRing(ring, holePath) && polygonOk && !ringWithin(ring, [space.polygon], [], OUTLINE_TOLERANCE)) {
        report("outside_outline", holePath, `Вырез выходит за помещение «${space.key}»`);
      }
    });
    if (polygonOk && outlineOk && !ringWithin(space.polygon, floor.outline, floor.holes, OUTLINE_TOLERANCE)) {
      report("outside_outline", ringPath, `Помещение «${space.key}» выходит за контур этажа или заходит во двор`);
    }
  });
}

function checkBuilding(building: IndoorBuilding, path: string, report: (code: string, path: string, message: string) => void) {
  const unique = (code: string, what: string) => {
    const seen = new Set<string | number>();
    return (value: string | number, valuePath: string) => {
      if (seen.has(value)) report(code, valuePath, `${what} «${value}» в корпусе ${building.code} повторяется`);
      seen.add(value);
    };
  };
  const [block, level, key, number] = [
    unique("duplicate_block", "Блок"), unique("duplicate_floor", "Этаж"), unique("duplicate_key", "Ключ"), unique("duplicate_number", "Номер"),
  ];
  building.blocks.forEach(({ code }, i) => block(code, `${path}.blocks[${i}].code`));
  const blocks = new Set(building.blocks.map(({ code }) => code));
  building.floors.forEach((floor, f) => {
    const floorPath = `${path}.floors[${f}]`;
    level(floor.level, `${floorPath}.level`);
    floor.spaces.forEach((space, s) => {
      const spacePath = `${floorPath}.spaces[${s}]`;
      key(space.key, `${spacePath}.key`);
      if (space.number !== undefined) number(space.number, `${spacePath}.number`);
      if (space.block !== undefined && !blocks.has(space.block)) report("unknown_block", `${spacePath}.block`, `Блока «${space.block}» нет в корпусе ${building.code}`);
    });
    checkFloor(floor, floorPath, report);
  });
}

function checkBuildings(pkg: IndoorPackage): ImportIssue[] {
  const issues: ImportIssue[] = [];
  const report = (code: string, path: string, message: string) => void issues.push(importError(code, path, message));
  const codes = new Set<string>();
  pkg.buildings.forEach((building, i) => {
    const path = `buildings[${i}]`;
    if (codes.has(building.code)) report("duplicate_building", `${path}.code`, `Корпус «${building.code}» повторяется`);
    codes.add(building.code);
    if (building.code.startsWith(DEMO_BUILDING_PREFIX) !== pkg.isDemo) {
      report("building_code", `${path}.code`, `Коды корпусов демо-пакета, и только его, начинаются с ${DEMO_BUILDING_PREFIX}`);
    }
    checkBuilding(building, path, report);
  });
  return issues;
}

/** Полная проверка файла без БД: схема, повторы и ссылки, контуры, граф. Координаты приводятся к территории. */
export function checkIndoorPackage(raw: unknown): IndoorPackageCheck {
  const { data, issues: schemaIssues } = parseWithIssues(indoorPackageSchema, raw);
  if (!data) return { issues: limitIssues(schemaIssues) };

  const normalized = normalize(data);
  const { graph, issues: graphIssues } = checkIndoorGraph(normalized.buildings, normalized.graph);
  const pkg = { ...normalized, graph };
  const issues = [...checkBuildings(pkg), ...graphIssues];
  return hasErrors(issues) ? { issues: limitIssues(issues) } : { issues: limitIssues(issues), package: pkg, checksum: checksumOf(pkg) };
}
