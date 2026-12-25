import { add, clippedTo, contains, convexHull, heightOf, inflate, normalized, overlaps, scale, widthOf, type Point, type Rect } from '../geometry/geometry.ts';
import { css, fade, type Palette } from '../styles/palette.ts';
import { BuildingArtist, type Detail } from './buildings.ts';
import { fillBlurred, polygon, trace, type Context, type Drawing } from './drawing.ts';
import { GroundArtist } from './ground.ts';
import type { Scene, ScenePart, SceneSolid } from './scene.ts';
import { TreeArtist, treeShadow } from './trees.ts';

/** Куда падает тень от метра высоты, в метрах повёрнутой территории. */
const sun = { x: 0.66, y: -0.26 };
/** Запас вокруг тайла: самое широкое размытие (7) за ним уже не видно. */
const blurReach = 22;

/** Рисует часть сцены. Записи зданий и земли хранит у себя: собирать их дорого, а нужны они многим тайлам. */
export class SceneArtist {
  readonly #scene: Scene;
  readonly #palette: Palette;
  readonly #ground: GroundArtist;
  readonly #buildings: BuildingArtist;
  readonly #trees: TreeArtist;
  readonly #parts = new Map<Detail, Map<ScenePart, Drawing>>();

  constructor(scene: Scene, palette: Palette) {
    this.#scene = scene;
    this.#palette = palette;
    this.#ground = new GroundArtist(scene, palette);
    this.#buildings = new BuildingArtist(scene, palette);
    this.#trees = new TreeArtist(palette);
  }

  /** `scaling` — точек холста в метре: размытие задаётся в точках, а не в метрах. */
  paintArea(context: Context, detail: Detail, area: Rect, scaling: number): void {
    // Запас на тени от построек за краем области
    const near = inflate(area, 20), solids = this.#scene.solids.filter(s => overlaps(near, s.bounds)), isClose = detail === 'close';
    context.fillStyle = css(this.#palette.surfaces.wild);
    context.fillRect(area.left - 1, area.top - 1, area.right - area.left + 2, area.bottom - area.top + 2);
    this.#ground.paint(context, area);
    this.#shadows(context, solids, isClose, inflate(area, blurReach), scaling);
    for (const solid of solids) {
      if (solid.type === 'part') this.#part(solid, detail).draw(context);
      // Вблизи спрайт размылся бы, поэтому там крона рисуется контурами
      else if (isClose) this.#trees.drawing(solid).draw(context);
      else this.#trees.paintSprite(context, solid);
    }
    this.#ground.paintEdges(context);
  }

  #part(part: ScenePart, detail: Detail): Drawing {
    let drawings = this.#parts.get(detail);
    if (!drawings) this.#parts.set(detail, (drawings = new Map()));
    let drawing = drawings.get(part);
    if (!drawing) drawings.set(part, (drawing = this.#buildings.drawing(part, detail)));
    return drawing;
  }

  /** Тени собраны в общие контуры: перекрытия не темнеют дважды, размытие считается один раз. */
  #shadows(context: Context, solids: readonly SceneSolid[], isClose: boolean, near: Rect, scaling: number): void {
    const { projection } = this.#scene, { shadow, windowLit, isDark } = this.#palette;
    const cast = new Path2D(), contact = new Path2D(), crowns = new Path2D(), glow = new Path2D();
    const put = (path: Path2D, points: readonly Point[]): void => {
      const shape = clippedTo(near, points.map(p => projection.projectRotated(p)));
      if (shape.length > 2) trace(path, shape);
    };
    for (const solid of solids) {
      if (solid.type === 'tree') {
        if (!isClose) this.#trees.paintShadow(context, solid);
        else if (contains(near, solid.base)) treeShadow(crowns, solid);
        continue;
      }
      const { footprint, source } = solid, offset = scale(sun, source.height * projection.heightScale);
      put(cast, normalized(convexHull([...footprint, ...footprint.map(p => add(p, offset))])));
      put(contact, footprint);
      if (source.material === 'glass' || source.material === 'colonnade') put(glow, footprint);
    }
    const soft = (path: Path2D, strength: number, sigma: number): void => fillBlurred(context, path, fade(shadow, shadow[3] * strength), sigma, scaling);
    if (isClose) soft(crowns, 0.6, 0.7);
    soft(contact, 0.85, 2.4);
    soft(cast, 0.8, 0.8);
    // Вечером свет атриума ложится на землю вокруг
    if (isDark) fillBlurred(context, glow, fade(windowLit, 0.34), 7, scaling);
  }
}

/** Один объект поверх приглушённой сцены. */
export class ObjectArtist {
  /** Все контуры одним путём: тень считается один раз, а не для каждой стены. */
  readonly outline = new Path2D();
  readonly #drawings: readonly Drawing[];

  constructor(scene: Scene, palette: Palette, id: string) {
    const parts = scene.partsOf(id), stadium = scene.campus.object(id)?.stadium, buildings = new BuildingArtist(scene, palette);
    if (stadium) this.outline.addPath(polygon(stadium.outline().map(p => scene.projection.project(p))));
    for (const p of parts) for (const part of [p.roof, ...p.walls.map(w => w.outline)]) this.outline.addPath(polygon(part));
    this.#drawings = [...(stadium ? [new GroundArtist(scene, palette).stadium(stadium)] : []), ...parts.map(p => buildings.drawing(p, 'close'))];
  }

  draw(context: Context): void { for (const d of this.#drawings) d.draw(context); }

  /**
   * Свечение вокруг контура отдельной картинкой. Размывать контур на каждом кадре полёта дорого для видеокарты,
   * а размытому четверти разрешения достаточно. `zoom` — точек холста на метр.
   */
  glow(bounds: Rect, zoom: number, line: number, blur: number, color: string): Glow {
    const k = zoom / 4, area = inflate(bounds, (line + 2 * blur) / zoom), image = document.createElement('canvas'), away = 1e4;
    image.width = Math.ceil(widthOf(area) * k);
    image.height = Math.ceil(heightOf(area) * k);
    const context = image.getContext('2d');
    if (context) {
      // Сам контур уходит за край картинки, на ней остаётся только его тень
      context.setTransform(k, 0, 0, k, -area.left * k - away, -area.top * k);
      context.lineJoin = 'round';
      context.lineWidth = line / zoom;
      context.shadowColor = color;
      context.shadowBlur = blur / 4;
      context.shadowOffsetX = away;
      context.stroke(this.outline);
    }
    return { zoom, area, image };
  }
}

export interface Glow { readonly zoom: number; readonly area: Rect; readonly image: HTMLCanvasElement }
