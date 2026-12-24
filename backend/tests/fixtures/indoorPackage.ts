/**
 * Маленькие вымышленные пакеты планов. Этаж 10×10: коридор 10×4 сверху, под ним кабинеты 101 и 102 (служебный).
 *   y=0..4 коридор, y=4..10 слева 101, справа 102; двери — в стене y=4. Второй этаж такой же, с 201.
 */
export interface RawSpace { key: string; type: string; polygon: number[][]; [field: string]: unknown }
export interface RawNode { id: string; at: number[]; building?: string; level?: number; space?: string; place?: { kind: string; name: { ru: string; en: string }; access?: string } }
export interface RawEdge { a: string; b: string; kind: string; closed?: boolean }
export interface RawFloor { level: number; name: { ru: string; en: string }; outline: number[][][]; holes: number[][][]; spaces: RawSpace[] }
export interface RawBuilding { code: string; floors: RawFloor[]; [field: string]: unknown }
export interface RawPackage {
  format: string; package: string; title: string; isDemo: boolean; source: string;
  approval: { by: string; date: string; document: string } | null;
  buildings: RawBuilding[];
  graph: { nodes: RawNode[]; edges: RawEdge[] };
  [field: string]: unknown;
}

const label = (text: string) => ({ ru: text, en: text });

const rect = (x1: number, y1: number, x2: number, y2: number) => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];

function floor(level: number): RawFloor {
  return {
    level,
    name: label(String(level)),
    outline: [rect(0, 0, 10, 10)],
    holes: [],
    spaces: [
      { key: `hall-${level}`, type: "corridor", polygon: rect(0, 0, 10, 4), block: "N" },
      {
        key: `n-${level}01`, type: "classroom", polygon: rect(0, 4, 5, 10), number: `${level}01`,
        name: { ru: `Кабинет ${level}01`, en: `Room ${level}01` }, block: "N", keywords: ["математика"], capacity: 24,
        doors: [[2, 4, 3, 4]],
      },
      {
        key: `n-${level}02`, type: "office", polygon: rect(5, 4, 10, 10), number: `${level}02`,
        name: { ru: `Служебная ${level}02`, en: `Staff ${level}02` }, doors: [[7, 4, 8, 4]], access: "staff",
      },
    ],
  };
}

function floorNodes(code: string, level: number): RawNode[] {
  const at = (id: string, x: number, y: number, space?: string): RawNode =>
    ({ id: `${code}-${level}-${id}`, building: code, level, at: [x, y], ...(space && { space }) });
  return [
    at("hall", 5, 2, `hall-${level}`),
    at("01", 2.5, 7, `n-${level}01`), at("01-door", 2.5, 4),
    at("02", 7.5, 7, `n-${level}02`), at("02-door", 7.5, 4),
  ];
}

function floorEdges(code: string, level: number): RawEdge[] {
  const walk = (a: string, b: string): RawEdge => ({ a: `${code}-${level}-${a}`, b: `${code}-${level}-${b}`, kind: "walk" });
  return [walk("hall", "01-door"), walk("01-door", "01"), walk("hall", "02-door"), walk("02-door", "02")];
}

/** Корректный пакет из одного корпуса в два этажа и уличного узла. */
export function indoorPackage(options: { code?: string; name?: string; isDemo?: boolean; approved?: boolean } = {}): RawPackage {
  const { code = "DEMO-9", name = "test-demo", isDemo = true, approved = !isDemo } = options;
  return {
    format: "primakov-indoor/1",
    package: name,
    title: "Тестовый план",
    isDemo,
    source: "tests/fixtures",
    approval: approved ? { by: "Администрация", date: "2027-01-15", document: "Приказ 1" } : null,
    buildings: [{
      code,
      objectId: "school-1",
      name: { ru: "Корпус", en: "Building" },
      blocks: [{ code: "N", name: { ru: "Северный", en: "North" }, color: "yellow" }],
      floors: [floor(1), floor(2)],
    }],
    graph: {
      nodes: [{ id: `${code}-street`, at: [5, -5] }, ...floorNodes(code, 1), ...floorNodes(code, 2)],
      edges: [
        { a: `${code}-street`, b: `${code}-1-hall`, kind: "outdoor" },
        { a: `${code}-1-hall`, b: `${code}-2-hall`, kind: "stairs" },
        ...floorEdges(code, 1), ...floorEdges(code, 2),
      ],
    },
  };
}

/** Реальный пакет с утверждением. */
export const approvedPackage = (code = "B", name = "main") => indoorPackage({ code, name, isDemo: false });

export function spaceOf(pkg: RawPackage, key: string): RawSpace {
  const found = pkg.buildings.flatMap((b) => b.floors).flatMap((f) => f.spaces).find((s) => s.key === key);
  if (!found) throw new Error(`Нет помещения ${key}`);
  return found;
}
