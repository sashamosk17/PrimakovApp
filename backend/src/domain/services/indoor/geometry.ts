import { Door, Point } from "../../entities/IndoorMap";

/** Геометрия плана на плоскости, в метрах. */
export type Segment = readonly [Point, Point];

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boxOf(points: readonly Point[]): Box {
  const box: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const [x, y] of points) {
    box.minX = Math.min(box.minX, x);
    box.minY = Math.min(box.minY, y);
    box.maxX = Math.max(box.maxX, x);
    box.maxY = Math.max(box.maxY, y);
  }
  return box;
}

export const boxesTouch = (a: Box, b: Box, margin = 0): boolean =>
  a.minX <= b.maxX + margin && b.minX <= a.maxX + margin && a.minY <= b.maxY + margin && b.minY <= a.maxY + margin;

export const ringSegments = (ring: readonly Point[]): Segment[] =>
  ring.map((point, index) => [point, ring[(index + 1) % ring.length]] as const);

export const doorSegment = ([x1, y1, x2, y2]: Door): Segment => [[x1, y1], [x2, y2]];

export function ringArea(ring: readonly Point[]): number {
  const doubled = ringSegments(ring).reduce((sum, [a, b]) => sum + a[0] * b[1] - b[0] * a[1], 0);
  return Math.abs(doubled) / 2;
}

const cross = (o: Point, a: Point, b: Point): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

export const distance = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function distanceToSegment(point: Point, [a, b]: Segment): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length));
  return distance(point, [a[0] + t * dx, a[1] + t * dy]);
}

export const distanceToRing = (point: Point, ring: readonly Point[]): number =>
  ringSegments(ring).reduce((min, segment) => Math.min(min, distanceToSegment(point, segment)), Infinity);

export function insideRing([x, y]: Point, ring: readonly Point[]): boolean {
  let inside = false;
  for (const [[x1, y1], [x2, y2]] of ringSegments(ring)) {
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside;
  }
  return inside;
}

const ZERO = 1e-9;

/** Отрезки имеют общую точку, включая концы и наложение. */
function segmentsTouch([a, b]: Segment, [c, d]: Segment): boolean {
  if (!boxesTouch(boxOf([a, b]), boxOf([c, d]))) return false;
  const opposite = (first: number, second: number) => (first >= -ZERO && second <= ZERO) || (first <= ZERO && second >= -ZERO);
  return opposite(cross(a, b, c), cross(a, b, d)) && opposite(cross(c, d, a), cross(c, d, b));
}

export function selfIntersects(ring: readonly Point[]): boolean {
  const segments = ringSegments(ring);
  const last = segments.length - 1;
  for (let i = 0; i <= last; i++) {
    const [a, b] = segments[i];
    const next = segments[(i + 1) % segments.length][1];
    // Соседние стороны имеют общую вершину; ошибка — только разворот назад по той же линии
    const back = (b[0] - a[0]) * (next[0] - b[0]) + (b[1] - a[1]) * (next[1] - b[1]) < 0;
    if (back && Math.abs(cross(a, b, next)) <= ZERO) return true;
    for (let j = i + 2; j <= last; j++) {
      if (i === 0 && j === last) continue;
      if (segmentsTouch(segments[i], segments[j])) return true;
    }
  }
  return false;
}

/** Доля пути вдоль `segment`, на которой его пересекает прямая другого отрезка; undefined — параллельны или мимо. */
function intersectionAt([a, b]: Segment, [c, d]: Segment): number | undefined {
  const denominator = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
  if (Math.abs(denominator) < ZERO) return undefined;
  const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / denominator;
  const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / denominator;
  return t >= 0 && t <= 1 && u >= -ZERO && u <= 1 + ZERO ? t : undefined;
}

const along = ([a, b]: Segment, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Контур лежит в объединении контуров `outer` и не заходит в `holes`, с допуском `tolerance`. */
export function ringWithin(ring: readonly Point[], outer: readonly Point[][], holes: readonly Point[][], tolerance: number): boolean {
  const borders = [...outer, ...holes].flatMap(ringSegments);
  const allowed = (point: Point): boolean =>
    outer.some((o) => insideRing(point, o) || distanceToRing(point, o) <= tolerance) &&
    !holes.some((h) => insideRing(point, h) && distanceToRing(point, h) > tolerance);
  return ringSegments(ring).every((side) => {
    const cuts = borders.map((border) => intersectionAt(side, border)).filter((t): t is number => t !== undefined);
    const stops = [0, ...cuts.sort((x, y) => x - y), 1];
    // Между соседними пересечениями сторона целиком внутри или снаружи: достаточно середины
    return allowed(side[0]) && stops.every((t, i) => i === 0 || allowed(along(side, (stops[i - 1] + t) / 2)));
  });
}

/** Отступ от стены, с которого пройденное расстояние считается пересечением, а не касанием. */
const TOUCH = 0.03;
/** Сдвиг проверочных отрезков; меньше TOUCH, чтобы конец ребра на стене не стал пересечением. */
const SHIFT = 0.02;

function crossingPoint(path: Segment, wall: Segment): Point | undefined {
  const length = distance(wall[0], wall[1]);
  if (length < ZERO) return undefined;
  const from = cross(wall[0], wall[1], path[0]) / length;
  const to = cross(wall[0], wall[1], path[1]) / length;
  if (Math.min(from, to) > -TOUCH || Math.max(from, to) < TOUCH) return undefined;
  const t = intersectionAt(path, wall);
  return t === undefined ? undefined : along(path, t);
}

/**
 * Путь проходит сквозь стену вне проёмов. Проверяются две копии пути, сдвинутые в стороны:
 * касание угла задевает стену только с одной стороны, а проход через общую вершину двух стен — с обеих.
 */
export function crossesWall(path: Segment, walls: readonly Segment[], atDoor: (point: Point) => boolean): boolean {
  const length = distance(path[0], path[1]);
  if (length < ZERO) return false;
  const [nx, ny] = [(-(path[1][1] - path[0][1]) / length) * SHIFT, ((path[1][0] - path[0][0]) / length) * SHIFT];
  return [1, -1].every((side) => {
    const move = ([x, y]: Point): Point => [x + nx * side, y + ny * side];
    const shifted: Segment = [move(path[0]), move(path[1])];
    return walls.some((wall) => {
      const point = crossingPoint(shifted, wall);
      return point !== undefined && !atDoor(point);
    });
  });
}

const SAME_ANGLE = 0.02;

/** Стены, на которых стоит `at`, делят окрестность на секторы; true — соседи оказались в разных. */
export function wallSeparates(at: Point, walls: readonly Segment[], neighbours: readonly Point[]): boolean {
  const angleTo = (point: Point) => Math.atan2(point[1] - at[1], point[0] - at[0]);
  const rays = walls
    .filter((wall) => distanceToSegment(at, wall) <= TOUCH)
    .flatMap((wall) => wall.filter((end) => distance(at, end) > TOUCH * 2).map(angleTo))
    .sort((a, b) => a - b)
    .filter((angle, i, all) => i === 0 || angle - all[i - 1] > SAME_ANGLE);
  if (rays.length < 2) return false;
  const sectors = neighbours
    .filter((neighbour) => distance(at, neighbour) > TOUCH)
    .map(angleTo)
    // Сосед вдоль стены граничит с обоими секторами
    .filter((angle) => rays.every((ray) => Math.abs(Math.atan2(Math.sin(angle - ray), Math.cos(angle - ray))) > SAME_ANGLE))
    .map((angle) => rays.filter((ray) => ray < angle).length % rays.length);
  return new Set(sectors).size > 1;
}
