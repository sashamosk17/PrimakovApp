import { add, hash01, point, smooth, type Point } from '../geometry/geometry.ts';
import { fade, lerp, type Color, type Palette } from '../styles/palette.ts';
import { contextOf, createSurface, Drawing, fillBlurred, polygon, trace, type Context, type Surface2D } from './drawing.ts';
import { treeShapes, type SceneTree } from './scene.ts';

const variants = 9;
const conifer = 1, shrub = 2, birch = 3, kinds = 4;

/** Неровный замкнутый контур радиусом около единицы. Чередование выступов и впадин читается как листва, а не как камень. */
const blobs = Array.from({ length: variants }, (_, seed) => {
  const count = 12 + (seed % 3) * 2;
  return smooth(Array.from({ length: count }, (_, i) => {
    const angle = (2 * Math.PI * (i + 0.5 * hash01(seed, i))) / count;
    const r = (i % 2 ? 0.84 : 0.98) + 0.16 * (hash01(i + 17, seed * 5 + 3) - 0.5) + 0.1 * Math.sin(((i * 2 * Math.PI) / count) * 2 + seed);
    return point(Math.cos(angle) * r, Math.sin(angle) * r);
  }), { closed: true, steps: 3 });
});

const blob = (path: Path2D, variant: number, center: Point, width: number, height: number): Path2D =>
  trace(path, blobs[variant % variants]!.map(p => point(center.x + p.x * width, center.y + p.y * height)));

/** Тень на земле повторяет неровность кроны, а не круг. */
export const treeShadow = (path: Path2D, t: Shape): Path2D =>
  blob(path, t.seed, add(t.base, point(t.radius * 0.55, -t.radius * 0.12)), t.radius * 1.15, t.radius * 0.62);

type Shape = Pick<SceneTree, 'base' | 'radius' | 'kind' | 'seed'>;

/** Спрайт: крона радиусом `unit`, рядом место для тени, уходящей вправо. */
const unit = 36, cellWidth = 141, cellHeight = 135, root = point(54, 106.5);

/** Кроны собраны из неровных пятен: силуэт, освещённая масса, отдельные ветви. */
export class TreeArtist {
  readonly #palette: Palette;
  /** Строка на каждый вид и последняя — тени. */
  readonly #atlas: Surface2D;

  constructor(palette: Palette) {
    this.#palette = palette;
    this.#atlas = this.#bake();
  }

  drawing(tree: Shape): Drawing {
    const p = this.#palette, { kind, seed: s, radius: r, base } = tree;
    const colors = p.crowns[kind]!, h = hash01(s, 31);
    const tone = lerp(colors[(s * 7) % colors.length]!, h > 0.5 ? p.crownLight : p.crownShade, Math.abs(h - 0.5) * 0.22);
    const shade = lerp(tone, p.crownShade, 0.26), light = lerp(tone, p.crownLight, p.isDark ? 0.1 : 0.2);
    if (kind === conifer) return this.#conifer(tree, shade, tone, light);
    const out = new Drawing();
    // Березы выше и уже, кусты прижаты к земле
    const width = r * (kind === birch ? 0.82 : 1), height = r * (kind === shrub ? 0.72 : kind === birch ? 1.12 : 0.94);
    const center = add(base, point(0, kind === shrub ? -height * 0.7 : -height * 1.12));
    if (kind !== shrub) out.stroke(trace(new Path2D(), [base, center], false), lerp(p.stone, p.crownShade, kind === birch ? 0.1 : 0.6), r * 0.12, 'butt');
    out.fill(blob(new Path2D(), s, center, width, height), shade);
    out.fill(blob(new Path2D(), s + 3, add(center, point(-width * 0.12, -height * 0.15)), width * 0.8, height * 0.76), tone);
    const leaves = new Path2D(), gaps = new Path2D(), clumps = 8;
    for (let i = 0; i < clumps; i++) {
      const a = Math.PI * (0.75 + (1.05 * (i + hash01(s, i))) / clumps), d = 0.28 + 0.34 * hash01(i, s + 5), size = 0.19 + 0.1 * hash01(s + 2, i);
      blob(leaves, s + i, add(center, point(Math.cos(a) * width * d, Math.sin(a) * height * d)), width * size, height * size * 0.8);
    }
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * (-0.15 + (0.8 * (i + hash01(s, i + 9))) / 4);
      blob(gaps, s + i + 2, add(center, point(Math.cos(a) * width * 0.5, Math.sin(a) * height * 0.45)), width * 0.14, height * 0.09);
    }
    return out.fill(leaves, fade(light, 0.62)).fill(gaps, fade(p.crownShade, 0.22));
  }

  /** Хвойное: один узкий силуэт с неровным краем ветвей, а не ярусы и не треугольник. */
  #conifer({ base, radius: r, seed: s }: Shape, shade: Color, tone: Color, light: Color): Drawing {
    const tall = r * (2 + 0.7 * hash01(s, 3)), lean = r * 0.16 * (hash01(s, 9) - 0.5), steps = 11;
    // Полуширина на высоте t: сужается и к земле, и к скруглённой вершине, ветви торчат по-разному
    const half = (t: number, i: number, side: number): number =>
      r * 0.62 * (t < 0.24 ? 0.66 + 1.4 * t : ((1 - t) / 0.76) ** 0.74) * (0.7 + 0.46 * hash01(s + i * 3, side + i)) + r * 0.06;
    const at = (x: number, t: number): Point => add(base, point(x + lean * t, -r * 0.12 - tall * t));
    const outline = (left: number, right: number): Path2D => {
      const side = (k: number, n: number): Point[] => Array.from({ length: steps }, (_, i) => at(half(i / steps, i, n) * k, i / steps));
      return polygon(smooth([...side(-left, 1), at(0, 1), ...side(right, 2).reverse(), at(0, -0.09)], { closed: true, steps: 2 }));
    };
    const boughs = new Path2D();
    for (let i = 1; i < 7; i++) {
      const t = i / 8 + 0.05 * hash01(s, i), w = half(t, i, 1);
      blob(boughs, s + i, at(-w * (0.75 * hash01(i, s + 1) - 0.1), t), w * 0.3, r * 0.09);
    }
    return new Drawing().fill(outline(1, 1), shade).fill(outline(0.86, 0.22), lerp(shade, tone, 0.75)).fill(boughs, fade(light, 0.4));
  }

  #bake(): Surface2D {
    const atlas = createSurface(cellWidth * treeShapes, cellHeight * (kinds + 1)), context = contextOf(atlas);
    for (let seed = 0; seed < treeShapes; seed++) {
      const at = (row: number): Point => add(point(seed * cellWidth, row * cellHeight), root);
      for (let kind = 0; kind < kinds; kind++) this.drawing({ base: at(kind), radius: unit, kind, seed }).draw(context);
      const { shadow } = this.#palette;
      fillBlurred(context, treeShadow(new Path2D(), { base: at(kinds), radius: unit, kind: 0, seed }), fade(shadow, shadow[3] * 0.6), 5.25, 1);
    }
    return atlas;
  }

  #sprite(context: Context, tree: SceneTree, row: number): void {
    const k = tree.radius / unit;
    context.drawImage(this.#atlas, tree.seed * cellWidth, row * cellHeight, cellWidth, cellHeight, tree.base.x - root.x * k, tree.base.y - root.y * k, cellWidth * k, cellHeight * k);
  }

  paintSprite = (context: Context, tree: SceneTree): void => this.#sprite(context, tree, tree.kind);
  paintShadow = (context: Context, tree: SceneTree): void => this.#sprite(context, tree, kinds);
}

