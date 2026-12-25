/** Чистые функции над многоугольниками. Координаты любые: метры территории или сцена. */
export interface Point { readonly x: number; readonly y: number }
export interface Rect { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

export const point = (x: number, y: number): Point => ({ x, y });
export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k });
export const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const length = (a: Point): number => Math.hypot(a.x, a.y);
export const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;
export const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
export const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);

export const rect = (left: number, top: number, right: number, bottom: number): Rect => ({ left, top, right, bottom });
export const widthOf = (r: Rect): number => r.right - r.left;
export const heightOf = (r: Rect): number => r.bottom - r.top;
export const centerOf = (r: Rect): Point => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
export const inflate = (r: Rect, by: number): Rect => rect(r.left - by, r.top - by, r.right + by, r.bottom + by);
export const shift = (r: Rect, by: Point): Rect => rect(r.left + by.x, r.top + by.y, r.right + by.x, r.bottom + by.y);
export const overlaps = (a: Rect, b: Rect): boolean => a.right > b.left && b.right > a.left && a.bottom > b.top && b.bottom > a.top;
export const contains = (r: Rect, p: Point): boolean => p.x >= r.left && p.x < r.right && p.y >= r.top && p.y < r.bottom;
export const intersect = (a: Rect, b: Rect): Rect =>
  rect(Math.max(a.left, b.left), Math.max(a.top, b.top), Math.min(a.right, b.right), Math.min(a.bottom, b.bottom));

export function boundsOf(points: Iterable<Point>): Rect {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const p of points) {
    l = Math.min(l, p.x); t = Math.min(t, p.y); r = Math.max(r, p.x); b = Math.max(b, p.y);
  }
  return rect(l, t, r, b);
}

/** Соседняя вершина замкнутого контура. */
const next = (polygon: readonly Point[], i: number): Point => polygon[(i + 1) % polygon.length]!;

export const signedArea = (polygon: readonly Point[]): number => polygon.reduce((sum, p, i) => sum + cross(p, next(polygon, i)), 0) / 2;

/** Тот же контур с положительной площадью: тогда внешняя нормаль ребра (dx, dy) — это (dy, -dx). */
export const normalized = (polygon: readonly Point[]): readonly Point[] => (signedArea(polygon) < 0 ? [...polygon].reverse() : polygon);

export function centroid(polygon: readonly Point[]): Point {
  const area = signedArea(polygon);
  if (Math.abs(area) < 1e-9) return polygon[0]!;
  let sum = point(0, 0);
  polygon.forEach((a, i) => { const b = next(polygon, i); sum = add(sum, scale(add(a, b), cross(a, b))); });
  return scale(sum, 1 / (6 * area));
}

export function containsPoint(polygon: readonly Point[], p: Point): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!, b = polygon[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Точка внутри контура, удобная для метки: центр масс, а у вогнутого — середина самого широкого среза. */
export function polygonCenter(polygon: readonly Point[]): Point {
  const c = centroid(polygon);
  if (containsPoint(polygon, c)) return c;
  const xs: number[] = [];
  polygon.forEach((a, i) => { const b = next(polygon, i); if (a.y > c.y !== b.y > c.y) xs.push(a.x + ((c.y - a.y) / (b.y - a.y)) * (b.x - a.x)); });
  xs.sort((a, b) => a - b);
  let best = c, width = 0;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const from = xs[i]!, to = xs[i + 1]!;
    if (to - from > width) { width = to - from; best = point((from + to) / 2, c.y); }
  }
  return best;
}

export function convexHull(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (source: readonly Point[]): Point[] => {
    const hull: Point[] = [];
    for (const p of source) {
      while (hull.length >= 2 && cross(sub(hull.at(-1)!, hull.at(-2)!), sub(p, hull.at(-1)!)) <= 0) hull.pop();
      hull.push(p);
    }
    hull.pop();
    return hull;
  };
  return [...half(sorted), ...half(sorted.toReversed())];
}

/** Сглаживание Катмулла — Рома: по нескольким точкам получается плавная дорожка или край газона. */
export function smooth(points: readonly Point[], { closed = false, steps = 6 } = {}): readonly Point[] {
  if (points.length < 3) return points;
  const n = points.length;
  const at = (i: number): Point => points[closed ? (i + n) % n : clamp(i, 0, n - 1)]!;
  const result: Point[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const curve = (p: number, q: number, r: number, u: number): number => (q * 2 + (r - p) * t + (p * 2 - q * 5 + r * 4 - u) * t2 + (q * 3 - p - r * 3 + u) * t3) * 0.5;
      result.push(point(curve(a.x, b.x, c.x, d.x), curve(a.y, b.y, c.y, d.y)));
    }
  }
  if (!closed) result.push(points[n - 1]!);
  return result;
}

export function polylineLength(line: readonly Point[]): number {
  let sum = 0;
  for (let i = 0; i + 1 < line.length; i++) sum += length(sub(line[i + 1]!, line[i]!));
  return sum;
}

/** Точки, делящие линию на `parts` равных отрезков, и направление линии в каждой. */
export function alongPolyline(line: readonly Point[], parts: number): [Point, Point][] {
  const step = polylineLength(line) / parts;
  const result: [Point, Point][] = [];
  const lengthAt = (i: number): number => length(sub(line[i + 1]!, line[i]!));
  for (let k = 0, i = 0, passed = 0; k <= parts; k++) {
    while (i + 2 < line.length && passed + lengthAt(i) < k * step) passed += lengthAt(i++);
    const direction = scale(sub(line[i + 1]!, line[i]!), 1 / lengthAt(i));
    result.push([add(line[i]!, scale(direction, k * step - passed)), direction]);
  }
  return result;
}

/** Лента постоянной ширины вдоль линии. */
export function ribbon(line: readonly Point[], width: number): Point[] {
  const left: Point[] = [], right: Point[] = [];
  line.forEach((p, i) => {
    const d = sub(line[Math.min(i + 1, line.length - 1)]!, line[Math.max(i - 1, 0)]!);
    const n = scale(point(-d.y, d.x), width / 2 / length(d));
    left.push(add(p, n)); right.push(sub(p, n));
  });
  return [...left, ...right.reverse()];
}

/** Повторяемое «случайное» число 0..1: одинаковый рисунок на всех платформах. */
export function hash01(a: number, b: number): number {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Часть многоугольника внутри области. У невыпуклого контура по краю области могут остаться соединяющие линии. */
export function clippedTo(area: Rect, polygon: readonly Point[]): readonly Point[] {
  const cut = (points: readonly Point[], depth: (p: Point) => number): readonly Point[] => {
    const result: Point[] = [];
    points.forEach((a, i) => {
      const b = next(points, i), from = depth(a), to = depth(b);
      if (from >= 0) result.push(a);
      if (from >= 0 !== to >= 0) result.push(mix(a, b, from / (from - to)));
    });
    return result;
  };
  return [(p: Point) => p.x - area.left, (p: Point) => area.right - p.x, (p: Point) => p.y - area.top, (p: Point) => area.bottom - p.y].reduce(cut, polygon);
}
