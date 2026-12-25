import { alongPolyline, point, rect, ribbon, smooth, type Point, type Rect } from '../geometry/geometry.ts';

/** Формат данных тот же, что у приложения: flutter/lib/features/campus_map/domain/campus_map.dart. */
export type Language = 'ru' | 'en';
export type Text = Readonly<Record<Language, string>>;
export type Category = 'study' | 'common' | 'food' | 'sport' | 'living' | 'campus';
export type Facade = 'brick' | 'clinker' | 'arched' | 'colonnade' | 'round' | 'glass' | 'seats' | 'frame' | 'pavilion' | 'house';
export type Roof = 'flat' | 'panels' | 'lattice' | 'folded' | 'seats' | 'canopy';
export type RoofItemKind = 'unit' | 'hall' | 'glass' | 'disc' | 'lantern' | 'dome';
export type Accent = 'yellow' | 'red' | 'blue' | 'green';
export type SurfaceKind =
  | 'wild' | 'grove' | 'soil' | 'dirt' | 'track' | 'lane' | 'kerb' | 'road' | 'asphalt' | 'patch' | 'concrete' | 'sidewalk'
  | 'site' | 'lawn' | 'bed' | 'plaza' | 'run' | 'rubber' | 'play' | 'sand' | 'blue' | 'court';

type Pair = readonly [number, number];
type Line = readonly Pair[];

export interface RawPart {
  points: Line; height: number; floors: number; material: Facade; roof: Roof; crown?: number; accent?: Accent;
  items?: { kind: RoofItemKind; points: Line; height: number }[];
}
interface RawStadium { center: Pair; angle: number; straight: number; radius: number; lanes: number; field: Pair; fieldOffset: number; court: Line; pad: Line }
export interface RawCampus {
  attribution: string;
  bounds: readonly [number, number, number, number];
  surfaces: { kind: SurfaceKind; points: Line; smooth: boolean; width?: number | null }[];
  markings: { kind: 'dash' | 'line' | 'zebra' | 'joint'; points: Line; width: number }[];
  parking: { marked: boolean; rows: { line: Line; count: number; depth: number; angle: number }[] }[];
  trees: (readonly [number, number, number, number])[];
  context: RawPart[];
  objects: {
    id: string; category: Category; priority: number; name: Text; short: Text; parts: RawPart[];
    about?: Text; features?: Text[]; keywords?: string[]; parent?: string; complex?: string; stadium?: RawStadium;
  }[];
}

export interface Part {
  readonly points: readonly Point[];
  readonly height: number;
  readonly floors: number;
  readonly material: Facade;
  readonly roof: Roof;
  /** Доля высоты сверху, занятая сплошным остеклением. */
  readonly crown: number;
  readonly accent: Accent | undefined;
  readonly items: readonly { readonly kind: RoofItemKind; readonly points: readonly Point[]; readonly height: number }[];
}

export interface Surface { readonly kind: SurfaceKind; readonly points: readonly Point[]; readonly outline: readonly Point[]; readonly width: number | undefined }
export interface Marking { readonly kind: 'dash' | 'line' | 'zebra' | 'joint'; readonly points: readonly Point[]; readonly width: number }
export interface ParkingRow { readonly line: readonly Point[]; readonly stalls: readonly (readonly [Point, Point])[] }

export class Stadium {
  readonly center: Point;
  readonly straight: number;
  readonly radius: number;
  readonly lanes: number;
  readonly field: { readonly width: number; readonly height: number };
  readonly fieldOffset: number;
  readonly court: readonly Point[];
  readonly pad: readonly Point[];
  readonly #cos: number;
  readonly #sin: number;

  constructor(raw: RawStadium) {
    this.center = point(...raw.center);
    this.straight = raw.straight;
    this.radius = raw.radius;
    this.lanes = raw.lanes;
    this.field = { width: raw.field[0], height: raw.field[1] };
    this.fieldOffset = raw.fieldOffset;
    this.court = points(raw.court);
    this.pad = points(raw.pad);
    this.#cos = Math.cos((raw.angle * Math.PI) / 180);
    this.#sin = Math.sin((raw.angle * Math.PI) / 180);
  }

  /** Точка в осях стадиона: вдоль и поперёк от центра. */
  at(along: number, across: number): Point {
    return point(this.center.x + this.#cos * along - this.#sin * across, this.center.y + this.#sin * along + this.#cos * across);
  }

  /** Прямоугольник со скруглёнными торцами: дорожка. */
  outline(margin = 0): Point[] {
    const r = this.radius + margin, steps = 18, half = this.straight / 2;
    const end = (side: 1 | -1): Point[] => Array.from({ length: steps + 1 }, (_, i) => {
      const a = (Math.PI * i) / steps;
      return this.at(side * (half + r * Math.sin(a)), -side * r * Math.cos(a));
    });
    return [...end(1), ...end(-1)];
  }
}

export interface CampusObject {
  readonly id: string;
  readonly category: Category;
  readonly priority: number;
  readonly name: Text;
  readonly short: Text;
  readonly about: Text | undefined;
  readonly features: readonly Text[];
  readonly keywords: readonly string[];
  /** Корпус, внутри которого находится блок. */
  readonly parent: string | undefined;
  readonly complex: string | undefined;
  readonly parts: readonly Part[];
  readonly stadium: Stadium | undefined;
}

export interface Tree { readonly position: Point; readonly radius: number; readonly kind: number }

const points = (line: Line): Point[] => line.map(([x, y]) => point(x, y));

const parsePart = (p: RawPart): Part => ({
  points: points(p.points), height: p.height, floors: p.floors, material: p.material, roof: p.roof, crown: p.crown ?? 0, accent: p.accent,
  items: (p.items ?? []).map(i => ({ kind: i.kind, points: points(i.points), height: i.height })),
});

function outlineOf(line: Point[], isSmooth: boolean, width: number | undefined): readonly Point[] {
  if (width !== undefined) return ribbon(isSmooth ? smooth(line) : line, width);
  return isSmooth ? smooth(line, { closed: true }) : line;
}

/** Линии разметки стоят под углом к бордюру. */
function stallsOf(line: Point[], count: number, depth: number, angle: number): [Point, Point][] {
  const a = (angle * Math.PI) / 180, reach = depth / Math.max(0.5, Math.abs(Math.sin(a))), c = Math.cos(a) * reach, s = Math.sin(a) * reach;
  return alongPolyline(line, count).map(([p, d]) => [p, point(p.x + d.x * c - d.y * s, p.y + d.x * s + d.y * c)]);
}

export class Campus {
  readonly attribution: string;
  readonly bounds: Rect;
  readonly surfaces: readonly Surface[];
  readonly markings: readonly Marking[];
  readonly parking: readonly { readonly isMarked: boolean; readonly rows: readonly ParkingRow[] }[];
  readonly trees: readonly Tree[];
  /** Соседние постройки: видны, но не выбираются. */
  readonly context: readonly Part[];
  readonly objects: readonly CampusObject[];
  readonly #byId: ReadonlyMap<string, CampusObject>;

  constructor(raw: RawCampus) {
    this.attribution = raw.attribution;
    this.bounds = rect(...raw.bounds);
    this.surfaces = raw.surfaces.map(s => {
      const line = points(s.points), width = s.width ?? undefined;
      return { kind: s.kind, points: line, width, outline: outlineOf(line, s.smooth, width) };
    });
    this.markings = raw.markings.map(m => ({ kind: m.kind, points: points(m.points), width: m.width }));
    this.parking = raw.parking.map(lot => ({
      isMarked: lot.marked,
      rows: lot.rows.map(r => { const line = points(r.line); return { line, stalls: stallsOf(line, r.count, r.depth, r.angle) }; }),
    }));
    this.trees = raw.trees.map(([x, y, radius, kind]) => ({ position: point(x, y), radius, kind }));
    this.context = raw.context.map(parsePart);
    this.objects = raw.objects.map(o => ({
      id: o.id, category: o.category, priority: o.priority, name: o.name, short: o.short, about: o.about, features: o.features ?? [], keywords: o.keywords ?? [],
      parent: o.parent ?? undefined, complex: o.complex ?? undefined, parts: o.parts.map(parsePart), stadium: o.stadium ? new Stadium(o.stadium) : undefined,
    }));
    this.#byId = new Map(this.objects.map(o => [o.id, o]));
  }

  object(id: string | null | undefined): CampusObject | undefined {
    return id ? this.#byId.get(id) : undefined;
  }

  /** Сам объект или его блок. */
  isWithin(id: string | null | undefined, whole: string | null | undefined): boolean {
    return !!id && !!whole && (id === whole || this.#byId.get(id)?.parent === whole);
  }

  childrenOf = (id: string): CampusObject[] => this.objects.filter(o => o.parent === id);
  /** Остальные корпуса того же комплекса. */
  neighboursOf = (o: CampusObject): CampusObject[] => this.objects.filter(n => o.complex !== undefined && n.complex === o.complex && n.id !== o.id);
  partsOf = (id: string): Part[] => [...(this.#byId.get(id)?.parts ?? []), ...this.childrenOf(id).flatMap(o => o.parts)];
}
