import type { Campus, CampusObject, Part, RoofItemKind, Tree } from '../data/campus.ts';
import {
  add, boundsOf, centerOf, centroid, contains, containsPoint, convexHull, dot, length, normalized, overlaps, point, polygonCenter, rect, signedArea, sub,
  type Point, type Rect,
} from '../geometry/geometry.ts';
import { Projection } from '../projection/projection.ts';

/** Видимая зрителю стена: нижние углы на земле слева направо. */
export class Wall {
  readonly left: Point;
  readonly right: Point;
  /** Сдвиг от подножия к карнизу. */
  readonly rise: Point;
  readonly length: number;
  /** От -1 (стена смотрит влево) до 1 (вправо). */
  readonly facing: number;

  constructor(left: Point, right: Point, rise: Point, wallLength: number, facing: number) {
    this.left = left;
    this.right = right;
    this.rise = rise;
    this.length = wallLength;
    this.facing = facing;
  }

  /** Точка стены: u вдоль, v снизу вверх, оба 0..1. */
  at(u: number, v: number): Point {
    return point(this.left.x + (this.right.x - this.left.x) * u + this.rise.x * v, this.left.y + (this.right.y - this.left.y) * u + this.rise.y * v);
  }

  get outline(): Point[] { return [this.left, this.right, add(this.right, this.rise), add(this.left, this.rise)]; }
}

export interface SceneItem { readonly kind: RoofItemKind; readonly base: readonly Point[]; readonly lid: readonly Point[] }

interface Solid {
  /** Выпуклый контур в повёрнутых метрах: по нему решается, кто кого загораживает. */
  readonly footprint: readonly Point[];
  readonly bounds: Rect;
}
export interface ScenePart extends Solid {
  readonly type: 'part';
  /** null — соседняя постройка: её видно, но выбрать нельзя. */
  readonly objectId: string | null;
  readonly source: Part;
  readonly roof: readonly Point[];
  readonly walls: readonly Wall[];
  readonly items: readonly SceneItem[];
}
export interface SceneTree extends Solid { readonly type: 'tree'; readonly base: Point; readonly radius: number; readonly kind: number; readonly seed: number }
export type SceneSolid = ScenePart | SceneTree;

/** Разных крон у каждого вида. */
export const treeShapes = 12;

export type Spot = 'above' | 'onRoof' | 'below' | 'right' | 'left' | 'onVisibleRoof';
export interface SceneLabel {
  readonly id: string;
  /** Середина главной крыши. */
  readonly anchor: Point;
  readonly area: Rect;
  readonly tips: Partial<Record<Spot, Point>>;
  readonly priority: number;
  readonly isBlock: boolean;
  readonly hasBlocks: boolean;
}

/** Кто рисуется раньше: true — a, false — b, null — всё равно. Ищется прямая, которая разделяет контуры; дальний идёт первым. */
export function drawnBefore(a: readonly Point[], b: readonly Point[]): boolean | null {
  let best = -Infinity, depth = 0;
  const scan = (from: readonly Point[], to: readonly Point[], sign: number): void => {
    from.forEach((p, i) => {
      const edge = sub(from[(i + 1) % from.length]!, p), size = length(edge);
      if (size * size < 1e-9) return;
      const normal = point(edge.y / size, -edge.x / size);
      let gap = Infinity;
      for (const q of to) gap = Math.min(gap, dot(normal, sub(q, p)));
      if (gap > best + 1e-6) { best = gap; depth = normal.y * sign; }
    });
  };
  scan(a, b, 1);
  scan(b, a, -1);
  return Math.abs(depth) < 1e-3 ? null : depth > 0;
}

/** Спроецированная и отсортированная геометрия. Строится один раз на поворот и не зависит от темы и масштаба. */
export class Scene {
  readonly campus: Campus;
  readonly projection: Projection;
  /** Здания и деревья от дальних к ближним. */
  readonly solids: readonly SceneSolid[];
  readonly labels: readonly SceneLabel[];
  readonly bounds: Rect;
  /** Область общего вида: все объекты кампуса и размеченные парковки. */
  readonly home: Rect;
  readonly #nearestParts: readonly ScenePart[];

  constructor(campus: Campus, projection: Projection) {
    this.campus = campus;
    this.projection = projection;
    this.solids = sorted([
      ...campus.objects.flatMap(o => o.parts.map(p => partOf(o.id, p, projection))),
      ...campus.context.map(p => partOf(null, p, projection)),
      ...campus.trees.map((t, i) => treeOf(t, i, projection)),
    ]);
    this.#nearestParts = this.solids.filter(s => s.type === 'part').reverse();
    this.labels = campus.objects.map(o => labelOf(campus, o, projection));
    const { left, top, right, bottom } = campus.bounds;
    this.bounds = boundsOf([point(left, top), point(right, top), point(left, bottom), point(right, bottom)].map(p => projection.project(p)));
    this.home = boundsOf([
      ...campus.objects.flatMap(o => outlineOf(o.parts, o, projection)),
      ...campus.parking.flatMap(lot => lot.rows.flatMap(r => r.line.map(p => projection.project(p)))),
    ]);
  }

  /** Ближайшая к зрителю постройка под точкой сцены. */
  partAt(p: Point): ScenePart | undefined {
    return this.#nearestParts.find(s => contains(s.bounds, p) && (containsPoint(s.roof, p) || s.walls.some(w => containsPoint(w.outline, p))));
  }

  /** Объект под точкой сцены с учётом высоты и загораживания. */
  hitTest(p: Point): string | null {
    const part = this.partAt(p);
    if (part) return part.objectId;
    const ground = this.projection.unprojectGround(p);
    return this.campus.objects.find(o => o.stadium && containsPoint(o.stadium.outline(), ground))?.id ?? null;
  }

  partsOf(id: string): ScenePart[] {
    return this.solids.filter(s => s.type === 'part' && this.campus.isWithin(s.objectId, id)) as ScenePart[];
  }

  boundsOfObject(id: string): Rect {
    const stadium = this.campus.object(id)?.stadium;
    return boundsOf([
      ...this.partsOf(id).flatMap(({ bounds: b }) => [point(b.left, b.top), point(b.right, b.bottom)]),
      ...(stadium?.outline().map(p => this.projection.project(p)) ?? []),
    ]);
  }
}

function partOf(objectId: string | null, source: Part, projection: Projection): ScenePart {
  const base = normalized(source.points.map(projection.rotate));
  const roof = base.map(p => projection.projectRotated(p, source.height));
  const depth = (points: readonly Point[]): number => projection.rotate(centroid(points)).y;
  return {
    type: 'part', objectId, source, roof,
    walls: wallsOf(base, source.height, projection),
    items: [...source.items].sort((a, b) => depth(a.points) - depth(b.points)).map(i => ({
      kind: i.kind,
      base: i.points.map(p => projection.project(p, source.height)),
      lid: i.points.map(p => projection.project(p, source.height + i.height)),
    })),
    footprint: normalized(convexHull(base)),
    bounds: boundsOf([...roof, ...base.map(p => projection.projectRotated(p))]),
  };
}

function wallsOf(base: readonly Point[], height: number, projection: Projection): Wall[] {
  const rise = projection.projectRotated(point(0, 0), height), walls: Wall[] = [];
  base.forEach((a, i) => {
    const b = base[(i + 1) % base.length]!, edge = sub(b, a), size = length(edge), normal = point(edge.y / size, -edge.x / size);
    if (normal.y <= 1e-3) return;
    const pa = projection.projectRotated(a), pb = projection.projectRotated(b);
    walls.push(pa.x > pb.x ? new Wall(pb, pa, rise, size, normal.x) : new Wall(pa, pb, rise, size, normal.x));
  });
  return walls.sort((x, y) => x.left.y + x.right.y - (y.left.y + y.right.y));
}

function treeOf({ position, radius, kind }: Tree, index: number, projection: Projection): SceneTree {
  const r = projection.rotate(position), base = projection.projectRotated(r);
  return {
    type: 'tree', base, radius, kind, seed: index % treeShapes,
    footprint: [point(r.x - 0.5, r.y - 0.5), point(r.x + 0.5, r.y - 0.5), point(r.x + 0.5, r.y + 0.5), point(r.x - 0.5, r.y + 0.5)],
    bounds: rect(base.x - radius * 1.2, base.y - radius * 3, base.x + radius * 1.2, base.y + radius * 0.5),
  };
}

const outlineOf = (parts: readonly Part[], o: CampusObject, projection: Projection): Point[] => [
  ...parts.flatMap(p => p.points.flatMap(v => [projection.project(v), projection.project(v, p.height)])),
  ...(o.stadium?.outline().map(p => projection.project(p)) ?? []),
];

function labelOf(campus: Campus, o: CampusObject, projection: Projection): SceneLabel {
  const parts = campus.partsOf(o.id);
  const outline = outlineOf(parts, o, projection), area = boundsOf(outline), middle = centerOf(area);
  // Крайняя точка, но не дальний угол: отход от середины стороны штрафуется
  const extreme = (dx: number, dy: number): Point => {
    const score = (p: Point): number => dot(sub(p, middle), point(dx, dy)) - 0.5 * Math.abs(dot(sub(p, middle), point(-dy, dx)));
    return outline.reduce((a, b) => (score(a) >= score(b) ? a : b));
  };
  return {
    id: o.id, anchor: anchorOf(o, parts, projection), area, priority: o.priority,
    tips: { above: extreme(0, -1), below: extreme(0, 1), right: extreme(1, 0), left: extreme(-1, 0) },
    isBlock: o.parent !== undefined,
    hasBlocks: campus.childrenOf(o.id).length > 0,
  };
}

function anchorOf(o: CampusObject, parts: readonly Part[], projection: Projection): Point {
  if (o.stadium) return projection.project(o.stadium.center);
  const size = (p: Part): number => Math.abs(signedArea(p.points));
  const biggest = parts.reduce((a, b) => (size(a) >= size(b) ? a : b));
  if (parts.length === 1) return projection.project(polygonCenter(biggest.points), biggest.height);
  // Метка корпуса — на части, ближайшей к его середине
  const middle = centerOf(boundsOf(parts.flatMap(p => p.points)));
  const far = (p: Part): number => length(sub(centroid(p.points), middle));
  return projection.project(polygonCenter(parts.reduce((a, b) => (far(a) <= far(b) ? a : b)).points), biggest.height);
}

/** Топологическая сортировка: ограничения только между теми, кто перекрывается на экране. */
function sorted(solids: readonly SceneSolid[]): SceneSolid[] {
  const items = solids.map(solid => ({ solid, y: centroid(solid.footprint).y })).sort((a, b) => a.y - b.y).map(i => i.solid);
  const behind: number[][] = items.map(() => []);
  // Деревья между собой не сравниваются, поэтому достаточно пар, где есть здание
  const buildings = items.flatMap((s, i) => (s.type === 'part' ? [i] : []));
  for (const i of buildings) {
    const a = items[i]!;
    items.forEach((b, j) => {
      if (j === i || (b.type === 'part' && j < i) || !overlaps(a.bounds, b.bounds)) return;
      const first = Math.min(i, j), second = Math.max(i, j);
      const before = drawnBefore(items[first]!.footprint, items[second]!.footprint);
      if (before === null) return;
      if (before) behind[second]!.push(first); else behind[first]!.push(second);
    });
  }
  const isDone = new Uint8Array(items.length), result: SceneSolid[] = [];
  const visit = (i: number): void => {
    if (isDone[i]) return;
    isDone[i] = 1;
    // Тот же порядок обхода, что в приложении: по номеру пары
    behind[i]!.sort((a, b) => Math.min(a, i) - Math.min(b, i) || a - b).forEach(visit);
    result.push(items[i]!);
  };
  items.forEach((_, i) => visit(i));
  return result;
}

export const lift = (projection: Projection, height: number): Point => projection.projectRotated(point(0, 0), height);
