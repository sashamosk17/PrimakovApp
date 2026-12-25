import type { Marking, Stadium, Surface } from '../data/campus.ts';
import {
  add, alongPolyline, boundsOf, dot, hash01, heightOf, inflate, length, mix, overlaps, point, polylineLength, scale, smooth, sub, widthOf, type Point, type Rect,
} from '../geometry/geometry.ts';
import { fade, lerp, type Color, type Palette } from '../styles/palette.ts';
import { contextOf, createSurface, Drawing, fillBlurred, polygon, trace, type Context } from './drawing.ts';
import type { Scene } from './scene.ts';

/** Рисунок, который не нужен тайлу за пределами своей области. */
interface Piece { readonly area: Rect; readonly drawing: Drawing }

const kerbs: Partial<Record<Surface['kind'], readonly [number, number]>> = {
  asphalt: [1, 1], concrete: [1, 1], site: [1, 1], bed: [1, 1], lawn: [0.65, 0.6], rubber: [0.65, 0.6], run: [0.65, 0.6],
};

/** Точек на метр для размытых пятен: мелочей в них нет, поэтому хватает половины. */
const softDensity = 0.5;

/** Всё плоское: покрытия, разметка, парковки, стадион. Собирается один раз, тайл берёт свою часть. */
export class GroundArtist {
  readonly #scene: Scene;
  readonly #palette: Palette;
  readonly #pieces: Piece[] = [];
  readonly #edges = new Drawing();

  constructor(scene: Scene, palette: Palette) {
    this.#scene = scene;
    this.#palette = palette;
    this.#surfaces();
    for (const mark of scene.campus.markings) this.#add(boundsOf(mark.points.map(this.#project)), this.#marking(mark));
    this.#parking();
    for (const { stadium } of scene.campus.objects) if (stadium) this.#add(boundsOf(stadium.outline(0.5).map(this.#project)), this.stadium(stadium));
    if (palette.isDark) this.#lamps();
    this.#fadeEdges();
  }

  #project = (p: Point): Point => this.#scene.projection.project(p);
  #add(area: Rect, drawing: Drawing): void { this.#pieces.push({ area: inflate(area, 3), drawing }); }

  paint(context: Context, area: Rect): void {
    for (const piece of this.#pieces) if (overlaps(piece.area, area)) piece.drawing.draw(context);
  }

  /** Край макета растворяется в луговом фоне: дороги и дома вокруг не обрываются по линейке. */
  paintEdges(context: Context): void { this.#edges.draw(context); }

  /** Соседние покрытия одного вида рисуются вместе: сначала бортики, потом заливка — без швов на стыках. */
  #surfaces(): void {
    const { surfaces } = this.#scene.campus, p = this.#palette;
    for (let i = 0; i < surfaces.length;) {
      const kind = surfaces[i]!.kind, group: { surface: Surface; path: Path2D; area: Rect }[] = [];
      for (; surfaces[i]?.kind === kind; i++) {
        const outline = surfaces[i]!.outline.map(this.#project);
        group.push({ surface: surfaces[i]!, path: polygon(outline), area: boundsOf(outline) });
      }
      const kerb = kerbs[kind];
      if (kerb) for (const { path, area } of group) this.#add(area, new Drawing().stroke(path, fade(p.kerbLine, kerb[0]), kerb[1]));
      for (const { surface, path, area } of group) {
        this.#add(area, new Drawing().fill(path, p.surfaces[kind]));
        if (kind === 'wild' || kind === 'grove') this.#mottle(surface, path);
      }
    }
  }

  /** Луг неоднороден: редкие пятна чуть другого тона вместо ровной заливки. */
  #mottle(surface: Surface, clip: Path2D): void {
    const area = boundsOf(surface.points), p = this.#palette, color = p.surfaces[surface.kind];
    const light: Point[][] = [], dark: Point[][] = [];
    const count = Math.min(Math.max(Math.round((widthOf(area) * heightOf(area)) / 900), 8), 160);
    for (let i = 0; i < count; i++) {
      const center = point(area.left + widthOf(area) * hash01(i, 3), area.top + heightOf(area) * hash01(i, 71)), r = 5 + 12 * hash01(i, 19);
      const spot = Array.from({ length: 7 }, (_, k) => {
        const a = (k * Math.PI * 2) / 7, d = r * (0.55 + 0.7 * hash01(i + k, k * 13 + 5));
        return point(center.x + Math.cos(a) * d, center.y + Math.sin(a) * d);
      });
      (i % 2 ? dark : light).push(smooth(spot, { closed: true, steps: 3 }).map(this.#project));
    }
    const reach = inflate(boundsOf([...light, ...dark].flat()), 15), out = new Drawing();
    const spots = this.#soft(reach, [[light, lerp(color, p.surfaces.dirt, 0.3)], [dark, lerp(color, p.crownShade, 0.07)]], 5);
    // Луг совпадает с фоном, поэтому его край не обрезаем: иначе видна прямая граница пятен
    if (surface.kind === 'wild') out.image(spots, reach); else out.clipped(clip, () => out.image(spots, reach));
    this.#add(reach, out);
  }

  /** Размытое готовится один раз в низком разрешении: увеличенная картинка неотличима от настоящего размытия. */
  #soft(area: Rect, layers: readonly (readonly [readonly (readonly Point[])[], Color])[], sigma: number) {
    const surface = createSurface(Math.ceil(widthOf(area) * softDensity), Math.ceil(heightOf(area) * softDensity)), context = contextOf(surface);
    context.scale(surface.width / widthOf(area), surface.height / heightOf(area));
    context.translate(-area.left, -area.top);
    for (const [shapes, color] of layers) {
      const path = new Path2D();
      for (const shape of shapes) trace(path, shape);
      fillBlurred(context, path, color, sigma, softDensity);
    }
    return surface;
  }

  #marking({ kind, points, width }: Marking): Drawing {
    const { marking, surfaces } = this.#palette, line = (path: Path2D, points: readonly Point[]): Path2D => trace(path, points.map(this.#project), false);
    if (kind === 'line' || kind === 'joint') return new Drawing().stroke(line(new Path2D(), points), kind === 'line' ? marking : surfaces.patch, width);
    if (kind === 'dash') {
      const curve = smooth(points), parts = Math.max(1, Math.round(polylineLength(curve) / 3)), dashes = new Path2D();
      alongPolyline(curve, parts).forEach(([p, d], i) => { if (i % 2 === 0 && i !== parts) line(dashes, [p, add(p, scale(d, 2.4))]); });
      return new Drawing().stroke(dashes, marking, width, 'butt');
    }
    const parts = Math.max(2, Math.round(polylineLength(points))), stripes = new Path2D();
    alongPolyline(points, parts).forEach(([p, d], i) => {
      if (i === parts) return;
      const n = scale(point(-d.y, d.x), width / 2), a = add(p, scale(d, 0.25)), b = add(p, scale(d, 0.75));
      trace(stripes, [sub(a, n), sub(b, n), add(b, n), add(a, n)].map(this.#project));
    });
    return new Drawing().fill(stripes, fade(marking, 0.9));
  }

  #parking(): void {
    for (const lot of this.#scene.campus.parking) {
      const path = new Path2D(), all: Point[] = [];
      const line = (points: readonly Point[]): void => { const shown = points.map(this.#project); all.push(...shown); trace(path, shown, false); };
      for (const row of lot.rows) { row.stalls.forEach(line); line(row.line); }
      // Разметку, которой не видно на снимках, показываем едва заметно
      if (all.length) this.#add(boundsOf(all), new Drawing().stroke(path, lot.isMarked ? this.#palette.marking : fade(this.#palette.marking, 0.35), lot.isMarked ? 0.16 : 0.14, 'butt'));
    }
  }

  stadium(s: Stadium): Drawing {
    const p = this.#palette, out = new Drawing(), at = (along: number, across: number): Point => this.#project(s.at(along, across));
    const box = (path: Path2D, l: number, t: number, r: number, b: number): Path2D => trace(path, [at(l, t), at(r, t), at(r, b), at(l, b)]);
    const ring = (path: Path2D, margin: number): Path2D => trace(path, s.outline(margin).map(this.#project));
    out.fill(ring(new Path2D(), 0.5), p.kerbLine).fill(ring(new Path2D(), 0), p.surfaces.court);
    const lanes = new Path2D();
    for (let i = 1; i < 6; i++) ring(lanes, (-s.lanes * i) / 6);
    out.stroke(lanes, p.trackLine, 0.14).fill(ring(new Path2D(), -s.lanes), p.hardCourt).fill(polygon(s.pad.map(this.#project)), p.surfaces.sand);

    const x = s.fieldOffset, w = s.field.width / 2, h = s.field.height / 2, stripes = 14, light = new Path2D();
    for (let i = 0; i < stripes; i += 2) box(light, x - w + (2 * w * i) / stripes, -h, x - w + (2 * w * (i + 1)) / stripes, h);
    out.fill(box(new Path2D(), x - w, -h, x + w, h), p.field).fill(light, p.fieldStripe);

    const m = 1.6, lines = box(new Path2D(), x - w + m, -h + m, x + w - m, h - m);
    trace(lines, [at(x, -h + m), at(x, h - m)], false);
    trace(lines, Array.from({ length: 32 }, (_, i) => at(x + 6 * Math.cos((i * Math.PI) / 16), 6 * Math.sin((i * Math.PI) / 16))));
    for (const side of [-1, 1]) { const goal = x + side * (w - m); box(lines, goal, -h * 0.5, goal - side * 9, h * 0.5); }
    out.stroke(lines, fade(p.fieldLine, 0.85), 0.22);

    // Баскетбольная площадка на северном торце
    const c = s.court.map(this.#project), on = (u: number, v: number): Point => mix(mix(c[0]!, c[1]!, u), mix(c[3]!, c[2]!, u), v);
    const court = trace(new Path2D(), [on(0.04, 0.06), on(0.96, 0.06), on(0.96, 0.94), on(0.04, 0.94)]);
    trace(court, [on(0.5, 0.06), on(0.5, 0.94)], false);
    trace(court, [on(0.04, 0.34), on(0.22, 0.34), on(0.22, 0.66), on(0.04, 0.66)], false);
    trace(court, [on(0.96, 0.34), on(0.78, 0.34), on(0.78, 0.66), on(0.96, 0.66)], false);
    return out.stroke(court, fade(p.fieldLine, 0.7), 0.18);
  }

  /** Фонари вдоль пешеходных дорожек: мягкие тёплые пятна. */
  #lamps(): void {
    const pools: Point[][] = [];
    for (const way of this.#scene.campus.surfaces) {
      if (way.width === undefined || (way.kind !== 'plaza' && way.kind !== 'run')) continue;
      const line = smooth(way.points);
      for (const [p] of alongPolyline(line, Math.max(1, Math.round(polylineLength(line) / 17)))) {
        const c = this.#project(p);
        pools.push(Array.from({ length: 16 }, (_, i) => point(c.x + 4.5 * Math.cos((i * Math.PI) / 8), c.y + 3.5 * Math.sin((i * Math.PI) / 8))));
      }
    }
    if (!pools.length) return;
    const area = inflate(boundsOf(pools.flat()), 10);
    this.#add(area, new Drawing().image(this.#soft(area, [[pools, fade(this.#palette.windowLit, 0.22)]], 3.2), area));
  }

  #fadeEdges(): void {
    const { left, top, right, bottom } = this.#scene.campus.bounds, { wild } = this.#palette.surfaces;
    const corners = [point(left, top), point(right, top), point(right, bottom), point(left, bottom)];
    corners.forEach((a, i) => {
      const c = corners[(i + 1) % 4]!, along = scale(sub(c, a), 1 / length(sub(c, a)));
      const edge = this.#project(a), other = this.#project(c), inner = this.#project(add(a, scale(point(-along.y, along.x), 70)));
      const d = scale(sub(other, edge), 1 / length(sub(other, edge))), n = point(-d.y, d.x);
      const reach = scale(n, dot(sub(inner, edge), n)), far = scale(d, 4000), out = scale(reach, -40);
      this.#edges.fill(
        polygon([add(sub(edge, far), reach), add(add(other, far), reach), add(add(other, far), out), add(sub(edge, far), out)]),
        { from: add(edge, reach), to: edge, stops: [fade(wild, 0), wild] },
      );
    });
  }
}

