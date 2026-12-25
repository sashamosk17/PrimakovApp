import { heightOf, intersect, rect, widthOf, type Rect } from '../geometry/geometry.ts';
import { detailFor, type Detail } from './buildings.ts';

export interface TileKey { readonly level: number; readonly x: number; readonly y: number }
export const nameOf = (k: TileKey): string => `${k.level}/${k.x}/${k.y}`;

/** Перекрытие соседних тайлов, чтобы сглаживание на стыке брало настоящие точки. */
export const gutter = 1;
/** Точек на метр: уровни идут с шагом √2. */
export const scaleOf = (level: number): number => 2 ** (level / 2);
export const sideFor = (pixelRatio: number): number => (pixelRatio >= 2 ? 384 : 256);

/** Сетка тайлов над сценой. Одна и та же у страницы и у рабочего потока. */
export class TileGrid {
  readonly bounds: Rect;
  readonly side: number;
  readonly #pixelRatio: number;
  /** Самый грубый слой: вся территория примерно в 1000 точек. */
  readonly base: number;

  constructor(bounds: Rect, pixelRatio: number) {
    this.bounds = bounds;
    this.side = sideFor(pixelRatio);
    this.#pixelRatio = pixelRatio;
    this.base = Math.round(2 * Math.log2(1000 / Math.max(widthOf(bounds), heightOf(bounds))));
  }

  /** Уровень, на котором картинка чёткая, но не тяжелее, чем нужно экрану. */
  levelFor(zoom: number, view: Rect, maxPixels: number): number {
    const ratio = this.#pixelRatio;
    // На экране с тройной плотностью двойной чёткости достаточно, на обычном недобор размыл бы картинку
    const slack = ratio < 1.5 ? 1.05 : Math.max(1.15, ratio / 2);
    const wanted = Math.ceil(2 * Math.log2((zoom * ratio) / slack)), allowed = Math.floor(Math.log2(maxPixels / (widthOf(view) * heightOf(view))));
    return Math.max(this.base, Math.min(wanted, allowed));
  }

  detailOf = (level: number): Detail => detailFor(scaleOf(level) / this.#pixelRatio);

  areaOf({ level, x, y }: TileKey): Rect {
    const side = this.side / scaleOf(level), left = this.bounds.left + x * side, top = this.bounds.top + y * side;
    return rect(left, top, left + side, top + side);
  }

  /** Тайлы, покрывающие область, от середины к краям. */
  keys(level: number, area: Rect): TileKey[] {
    const side = this.side / scaleOf(level), seen = intersect(area, this.bounds), { left, top } = this.bounds;
    if (widthOf(seen) <= 0 || heightOf(seen) <= 0) return [];
    const x0 = (seen.left - left) / side, x1 = (seen.right - left) / side, y0 = (seen.top - top) / side, y1 = (seen.bottom - top) / side;
    const keys: TileKey[] = [];
    for (let y = Math.floor(y0); y < y1; y++) for (let x = Math.floor(x0); x < x1; x++) keys.push({ level, x, y });
    const cx = (x0 + x1 - 1) / 2, cy = (y0 + y1 - 1) / 2, far = (k: TileKey): number => (k.x - cx) ** 2 + (k.y - cy) ** 2;
    return keys.sort((a, b) => far(a) - far(b));
  }
}
