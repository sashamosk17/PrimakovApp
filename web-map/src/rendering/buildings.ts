import type { Facade, Part } from '../data/campus.ts';
import { add, boundsOf, centroid, clamp, convexHull, hash01, length, mix, point, scale, sub, widthOf, type Point } from '../geometry/geometry.ts';
import { fade, lerp, type Color, type Palette } from '../styles/palette.ts';
import { Drawing, polygon, trace } from './drawing.ts';
import { lift, type Scene, type SceneItem, type ScenePart, type Wall } from './scene.ts';

/** Насколько подробно рисовать: общий вид, корпуса, крупный план. */
export type Detail = 'overview' | 'standard' | 'close';
export const detailFor = (zoom: number): Detail => (zoom < 0.8 ? 'overview' : zoom < 3.6 ? 'standard' : 'close');

interface Windows { readonly frames: Path2D; readonly dark: Path2D; readonly lit: Path2D }

const quad = (path: Path2D, wall: Wall, u0: number, v0: number, u1: number, v1: number): Path2D =>
  trace(path, [wall.at(u0, v0), wall.at(u1, v0), wall.at(u1, v1), wall.at(u0, v1)]);
const segment = (path: Path2D, a: Point, b: Point): Path2D => trace(path, [a, b], false);
/** От округления зависит число окон: для положительных чисел оно такое же, как в Dart. */
const round = Math.round;

/** Объёмы зданий: фасады по материалам, крыши и всё, что на них стоит. */
export class BuildingArtist {
  readonly #scene: Scene;
  readonly #palette: Palette;

  constructor(scene: Scene, palette: Palette) {
    this.#scene = scene;
    this.#palette = palette;
  }

  drawing(part: ScenePart, detail: Detail): Drawing {
    const out = new Drawing();
    if (part.source.material === 'frame') this.#canopy(out, part);
    else {
      for (const wall of part.walls) this.#wall(out, part.source, wall, detail);
      this.#roof(out, part, detail);
      for (const item of part.items) this.#item(out, item, detail);
    }
    return out;
  }

  /** Свет падает слева и чуть спереди. */
  #lit(base: Color, facing: number): Color {
    return facing < 0 ? lerp(base, this.#palette.wallLight, 0.05 - facing * 0.13) : lerp(base, this.#palette.wallShade, facing * 0.3);
  }

  // ——— Фасады ———

  #wall(out: Drawing, part: Part, wall: Wall, detail: Detail): void {
    const p = this.#palette, { material } = part, color = this.#lit(p.facades[material], wall.facing), foot = wall.at(0.5, 0);
    out.fill(polygon(wall.outline), { from: add(foot, wall.rise), to: foot, stops: [color, lerp(color, p.wallShade, 0.16)] });
    if (material === 'house' || material === 'seats' || wall.length < 2.5) return;

    const windows: Windows = { frames: new Path2D(), dark: new Path2D(), lit: new Path2D() }, body = 1 - part.crown;
    if (material === 'clinker' || material === 'arched') out.fill(quad(new Path2D(), wall, 0, 0, 1, 0.06), this.#lit(p.stone, wall.facing));
    if (material === 'brick' || material === 'round') this.#rhythm(windows, part, wall, detail);
    if (material === 'clinker') this.#scattered(windows, part, wall, body, detail);
    if (material === 'arched') this.#arches(windows, wall, body);
    if (material === 'colonnade' || material === 'glass') quad(windows.lit, wall, 0.01, 0.02, 0.99, 0.86);
    if (material === 'pavilion') quad(windows.dark, wall, 0.06, 0.18, 0.94, 0.72);

    if (part.accent && detail !== 'overview') out.fill(windows.frames, this.#lit(p.frames[part.accent], wall.facing));
    out.fill(windows.dark, this.#lit(p.glass, wall.facing * 0.5)).fill(windows.lit, p.isDark ? p.windowLit : this.#lit(p.windowLit, wall.facing * 0.5));

    if (part.crown > 0) this.#crown(out, wall, body, detail);
    if (material === 'colonnade' || material === 'glass') this.#mullions(out, material, wall);
    else if (detail === 'close' && material !== 'pavilion') this.#courses(out, part, wall, body);
  }

  /** Ровный ритм окон. У корпусов с цветными рамами окна крупнее. */
  #rhythm(windows: Windows, part: Part, wall: Wall, detail: Detail): void {
    const rows = part.floors, isFramed = part.accent !== undefined;
    const columns = Math.max(1, round(wall.length / (isFramed ? 3.9 : 3.3)));
    for (let row = 0; row < rows; row++) {
      if (detail === 'overview') { quad(windows.dark, wall, 0.04, ((row + 0.34) / rows) * 0.94, 0.96, ((row + 0.7) / rows) * 0.94); continue; }
      for (let column = 0; column < columns; column++) {
        const h = hash01(column * 7 + row, round(wall.length * 10) + row * 31), half = (isFramed ? 0.33 : 0.24 + 0.08 * hash01(column, 5)) / columns;
        // Рамы соседних этажей сдвинуты
        const u = (column + 0.5 + (isFramed && row % 2 ? 0.1 : 0)) / columns, bottom = ((row + 0.22) / rows) * 0.94, top = ((row + 0.8) / rows) * 0.94;
        if (isFramed) quad(windows.frames, wall, u - half * 1.24, bottom - 0.018, u + half * 1.24, top + 0.018);
        quad(h > 0.62 ? windows.lit : windows.dark, wall, u - half, bottom, u + half, top);
      }
    }
  }

  /** Старшая школа: окна разной ширины со сбитым ритмом и круглые окна. */
  #scattered(windows: Windows, part: Part, wall: Wall, body: number, detail: Detail): void {
    const rows = Math.max(1, part.floors - 1), columns = Math.max(1, round(wall.length / 3.8)), height = (body - 0.12) / rows;
    for (let row = 0; row < rows; row++) {
      const bottom = 0.1 + height * row;
      for (let column = 0; column < columns; column++) {
        const h = hash01(column * 11 + row * 3, round(wall.length * 10));
        if (h < 0.14) continue;
        const u = (column + 0.5 + 0.22 * (h - 0.5)) / columns, target = hash01(column, row + 23) > 0.62 ? windows.lit : windows.dark;
        if (h > 0.84 && detail !== 'overview') {
          const ru = 1.15 / wall.length, rv = height * 0.3;
          trace(target, Array.from({ length: 16 }, (_, i) => wall.at(u + ru * Math.cos((i * Math.PI) / 8), bottom + height * 0.5 + rv * Math.sin((i * Math.PI) / 8))));
          continue;
        }
        const half = (0.13 + 0.2 * hash01(row + 2, column)) / columns;
        quad(target, wall, u - half, bottom + height * 0.14, u + half, bottom + height * 0.86);
      }
    }
  }

  /** Спортивное ядро: параболические арки в кирпиче. */
  #arches(windows: Windows, wall: Wall, body: number): void {
    const columns = Math.max(1, round(wall.length / 6.4)), steps = 12, half = 0.34 / columns, top = body * 0.84;
    for (let column = 0; column < columns; column++) {
      const u = (column + 0.5) / columns;
      trace(column % 3 === 1 ? windows.lit : windows.dark, Array.from({ length: steps + 1 }, (_, i) => {
        const x = (2 * i) / steps - 1;
        return wall.at(u + half * x, 0.07 + (top - 0.07) * (1 - x * x));
      }));
    }
  }

  /** Верхний этаж целиком из стекла. */
  #crown(out: Drawing, wall: Wall, body: number, detail: Detail): void {
    const p = this.#palette, base = p.isDark ? lerp(p.glassLight, p.windowLit, 0.45) : p.glassLight;
    out.fill(quad(new Path2D(), wall, 0.012, body, 0.988, 0.96), {
      from: wall.at(0.5, 0.97), to: wall.at(0.5, body), stops: [this.#lit(base, wall.facing), this.#lit(lerp(base, p.glass, 0.35), wall.facing)],
    });
    if (detail === 'overview') return;
    const lines = new Path2D(), count = Math.max(1, round(wall.length / 2.2));
    for (let i = 0; i <= count; i++) { const u = 0.012 + (0.976 * i) / count; segment(lines, wall.at(u, body), wall.at(u, 0.96)); }
    out.stroke(lines, fade(this.#lit(p.stone, wall.facing), 0.75), 0.18);
  }

  #mullions(out: Drawing, material: Facade, wall: Wall): void {
    const isPorch = material === 'colonnade', count = Math.max(2, round(wall.length / (isPorch ? 2.4 : 3))), posts = new Path2D(), { roof } = this.#palette;
    for (let i = 0; i <= count; i++) segment(posts, wall.at(i / count, 0), wall.at(i / count, 0.88));
    out.stroke(posts, this.#lit(roof, wall.facing), isPorch ? 0.38 : 0.2);
    if (isPorch) out.fill(quad(new Path2D(), wall, 0, 0.86, 1, 1), this.#lit(roof, wall.facing * 0.5));
  }

  /** Вблизи: межэтажные линии. */
  #courses(out: Drawing, part: Part, wall: Wall, body: number): void {
    const floors = new Path2D();
    for (let row = 1; row < part.floors; row++) { const v = (row / part.floors) * 0.94; if (v < body - 0.03) segment(floors, wall.at(0, v), wall.at(1, v)); }
    out.stroke(floors, fade(this.#palette.wallShade, 0.16), 0.16);
  }

  // ——— Крыши ———

  #roofTone(material: Facade, color: Color): Color {
    const p = this.#palette;
    if (material === 'brick') return lerp(color, p.wallLight, 0.1);
    if (material === 'clinker' || material === 'arched') return lerp(color, p.glassLight, 0.1);
    return material === 'pavilion' ? lerp(color, p.roofDetail, 0.7) : color;
  }

  #roof(out: Drawing, part: ScenePart, detail: Detail): void {
    const { material, roof: kind } = part.source, p = this.#palette, roof = polygon(part.roof), b = part.bounds;
    if (material === 'house') return this.#house(out, part);
    if (kind === 'lattice') return this.#lattice(out, part, roof);
    if (kind === 'folded') return this.#folded(out, part, roof);
    if (kind === 'seats') return this.#seats(out, part, roof);
    out.fill(roof, { from: point(b.left, b.top), to: point(b.right, b.bottom), stops: [this.#roofTone(material, p.roof), this.#roofTone(material, p.roofShade)] });
    out.clipped(roof, () => {
      // Парапет: тень с внутренней стороны и светлая кромка
      out.stroke(roof, fade(p.roofDetail, 0.55), 2.1);
      if (detail !== 'overview') this.#seams(out, part);
    });
    out.stroke(roof, p.roofEdge, 0.6);
  }

  /** Швы кровли; у залов — частые рёбра панелей. */
  #seams(out: Drawing, part: ScenePart): void {
    const [a, b, c, d] = part.roof, isPanels = part.source.roof === 'panels', lines = new Path2D();
    if (!a || !b || !c || !d || part.roof.length !== 4) return;
    const across = (a: Point, b: Point, c: Point, d: Point, step: number): void => {
      const count = round(length(sub(b, a)) / step);
      for (let i = 1; i < count; i++) segment(lines, mix(a, b, i / count), mix(d, c, i / count));
    };
    across(a, b, c, d, isPanels ? 3 : 11);
    if (!isPanels) across(b, c, d, a, 11);
    out.stroke(lines, fade(this.#palette.roofDetail, isPanels ? 0.45 : 0.28), 0.2);
  }

  /** Складчатая белая кровля вестибюля. */
  #folded(out: Drawing, part: ScenePart, roof: Path2D): void {
    const [a, b, c, d] = part.roof as [Point, Point, Point, Point], p = this.#palette, up = lift(this.#scene.projection, 2);
    const e = add(mix(a, d, 0.42), up), f = add(mix(b, c, 0.62), up);
    const faces: [Point[], number][] = [[[a, b, f], 0.04], [[a, f, e], 0.16], [[e, f, c], 0.34], [[e, c, d], 0.24], [[b, c, f], 0.52], [[d, a, e], 0.1]];
    for (const [face, shade] of faces) out.fill(polygon(face), lerp(p.roofEdge, p.roofDetail, shade));
    out.stroke(roof, p.roofEdge, 0.45);
  }

  /** Атриум: белая треугольная решётка, в ячейках стекло. */
  #lattice(out: Drawing, part: ScenePart, roof: Path2D): void {
    const p = this.#palette, { projection } = this.#scene, step = 4.2, row = (step * Math.sqrt(3)) / 2, area = boundsOf(part.source.points);
    const cool = new Path2D(), warm = new Path2D();
    const cell = (path: Path2D, ...corners: [Point, Point, Point]): void => {
      const m = scale(corners.reduce(add), 1 / 3);
      trace(path, corners.map(q => projection.project(mix(m, q, 0.74), part.source.height)));
    };
    for (let y = area.top, i = 0; y < area.bottom; y += row, i++) {
      for (let x = area.left - step + (i % 2 ? step / 2 : 0); x < area.right; x += step) {
        cell(cool, point(x, y + row), point(x + step, y + row), point(x + step / 2, y));
        cell(warm, point(x + step / 2, y), point(x + step * 1.5, y), point(x + step, y + row));
      }
    }
    const glow = p.isDark ? p.windowLit : p.glass;
    out.clipped(roof, () => out.fill(roof, p.roofEdge).fill(cool, fade(lerp(p.glass, glow, p.isDark ? 0.55 : 0), 0.8)).fill(warm, lerp(p.glassLight, glow, p.isDark ? 0.75 : 0.3)));
    out.stroke(roof, p.roofEdge, 0.6);
  }

  #seats(out: Drawing, part: ScenePart, roof: Path2D): void {
    const [a, b, c, d] = part.roof as [Point, Point, Point, Point], p = this.#palette, rows = new Path2D(), aisles = new Path2D();
    for (let i = 1; i < 7; i++) segment(rows, mix(a, d, i / 7), mix(b, c, i / 7));
    for (let i = 1; i < 5; i++) segment(aisles, mix(a, b, i / 5), mix(d, c, i / 5));
    out.fill(roof, p.roof).stroke(rows, p.roofDetail, 0.28).stroke(aisles, p.stone, 0.6, 'butt');
  }

  /** Навес трибуны: лёгкая плоскость на стойках. */
  #canopy(out: Drawing, part: ScenePart): void {
    const p = this.#palette, posts = new Path2D(), ribs = new Path2D(), roof = polygon(part.roof);
    for (const wall of part.walls) {
      const count = Math.max(1, round(wall.length / 6.5));
      for (let i = 0; i <= count; i++) segment(posts, wall.at(i / count, 0), wall.at(i / count, 1));
    }
    const [a, b, c, d] = part.roof as [Point, Point, Point, Point];
    for (let i = 1; i < 16; i++) segment(ribs, mix(a, b, i / 16), mix(d, c, i / 16));
    out.stroke(posts, p.stone, 0.35).fill(roof, fade(p.glassLight, 0.82)).stroke(ribs, fade(p.roofEdge, 0.8), 0.22).stroke(roof, p.roofEdge, 0.4);
  }

  /** Соседние дома: спокойные двускатные крыши без деталей, чтобы не спорить с кампусом. */
  #house(out: Drawing, part: ScenePart): void {
    const p = this.#palette, first = part.roof[0]!, tone = lerp(p.roofDetail, p.facades.brick, 0.1 + 0.22 * hash01(round(first.x), round(first.y)));
    out.fill(polygon(part.roof), tone);
    if (part.roof.length !== 4) return;
    const [a, b, c, d] = part.roof as [Point, Point, Point, Point];
    const [e, f, g, h] = length(sub(b, a)) > length(sub(c, b)) ? [a, b, c, d] : [b, c, d, a];
    const up = lift(this.#scene.projection, 1.8), from = add(mix(e, h, 0.5), up), to = add(mix(f, g, 0.5), up);
    out.fill(polygon([e, f, to, from]), lerp(tone, p.roof, 0.22)).fill(polygon([from, to, g, h]), lerp(tone, p.wallShade, 0.08));
  }

  #item(out: Drawing, item: SceneItem, detail: Detail): void {
    const p = this.#palette, { kind, base } = item;
    if ((kind === 'unit' || kind === 'disc') && detail === 'overview') return;
    const lid = polygon(item.lid), rise = sub(item.lid[0]!, base[0]!), cast = point(-rise.y * 0.75, rise.y * 0.22);
    out.fill(polygon(convexHull([...base, ...base.map(q => add(q, cast))])), fade(p.shadow, p.isDark ? 0.3 : 0.2));
    out.fill(polygon(convexHull([...base, ...item.lid])), lerp(p.roofDetail, p.wallShade, 0.1));
    const glass = lerp(p.glassLight, p.windowLit, p.isDark ? 0.6 : 0);
    switch (kind) {
      case 'unit': case 'disc': out.fill(lid, p.equipment); break;
      case 'hall': out.fill(lid, lerp(p.roof, p.roofEdge, 0.5)).stroke(lid, p.roofEdge, 0.4); break;
      case 'glass': out.fill(lid, glass).stroke(lid, p.roofEdge, 0.3); break;
      case 'lantern': this.#pyramid(out, item, glass); break;
      case 'dome': this.#dome(out, item, glass, rise); break;
    }
  }

  /** Стеклянная пирамида над атриумом. */
  #pyramid(out: Drawing, { base, lid }: SceneItem, glass: Color): void {
    const tip = centroid(lid), edges = polygon(base);
    out.fill(polygon(convexHull([...base, tip])), glass);
    base.forEach((a, i) => {
      const c = base[(i + 1) % base.length]!;
      out.fill(polygon([a, c, tip]), this.#lit(glass, clamp(((a.x + c.x) / 2 - tip.x) / 6, -1, 1)));
      segment(edges, a, tip);
    });
    out.stroke(edges, this.#palette.roofEdge, 0.3);
  }

  #dome(out: Drawing, { base }: SceneItem, glass: Color, rise: Point): void {
    const p = this.#palette, b = boundsOf(base), center = mix(point(b.left, b.top), point(b.right, b.bottom), 0.5), top = add(center, rise);
    const outline = new Path2D(), ribs = new Path2D(), high = b.top + rise.y;
    outline.ellipse(center.x, (high + b.bottom) / 2, widthOf(b) / 2, (b.bottom - high) / 2, 0, 0, Math.PI * 2);
    const from = point(center.x - widthOf(b) * 0.2, center.y + rise.y);
    out.fill(outline, { from, to: from, radius: widthOf(b) * 0.75, stops: [lerp(glass, p.roofEdge, 0.45), lerp(glass, p.glass, 0.35)] });
    for (let i = 0; i < base.length; i += 2) {
      const q = base[i]!, bend = add(mix(q, top, 0.5), scale(rise, 0.3));
      ribs.moveTo(q.x, q.y);
      ribs.quadraticCurveTo(bend.x, bend.y, top.x, top.y);
    }
    out.stroke(ribs, fade(p.roofEdge, 0.7), 0.2).stroke(outline, p.roofEdge, 0.35);
  }
}
