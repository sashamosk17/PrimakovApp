import { heightOf, inflate, overlaps, widthOf, type Rect } from '../geometry/geometry.ts';
import { gutter, nameOf, TileGrid, type TileKey } from './tile-grid.ts';
import type { Look } from './tile-renderer.ts';
import type { TileImage, TileSource } from './tile-source.ts';

/** Предел памяти: полный экран планшета в двойной чёткости и запас вокруг. */
const maxBytes = 72 << 20;
/** Больше точек на экран не нужно: выигрыш в чёткости незаметен, а память растёт квадратично. */
const maxViewPixels = 7e6;
/** Полоса вокруг экрана, которая готовится заранее, в долях короткой стороны. */
const margin = 0.15;
/** Сколько тайлов заказано одновременно: очередь короткая, чтобы новое место не ждало старого. */
const maxPending = 2;
/** В движении — меньше: рисование тайлов отнимает видеокарту у кадров. Совсем без них картинка приезжала бы мутной. */
const maxPendingMoving = 1;

/** Готовые тайлы для одной темы, одного поворота и одной плотности экрана. */
export class TileCache {
  readonly grid: TileGrid;
  readonly look: Look;
  readonly #source: TileSource;
  readonly #onReady: () => void;
  readonly #tiles = new Map<string, { readonly key: TileKey; readonly image: TileImage }>();
  readonly #pending = new Set<string>();
  readonly #failed = new Set<string>();
  #view: Rect;
  #level: number;
  #shown: number;
  #budget = maxBytes;
  /** Память занята видимым: полосу вокруг экрана в этом положении не готовим. */
  #isFull = false;
  /** Во время движения полоса не готовится: видеокарта нужна кадрам. */
  #isSettled = true;
  #isClosed = false;

  constructor(bounds: Rect, look: Look, source: TileSource, onReady: () => void) {
    this.grid = new TileGrid(bounds, look.pixelRatio);
    this.look = look;
    this.#source = source;
    this.#onReady = onReady;
    this.#view = bounds;
    this.#level = this.#shown = this.grid.base;
  }

  get bytes(): number { return this.#tiles.size * (this.grid.side + 2 * gutter) ** 2 * 4; }
  /** Есть хотя бы грубая картинка всей территории. */
  get hasBase(): boolean { return this.#has(this.grid.keys(this.grid.base, this.grid.bounds)); }
  /** Часть общей картинки не нарисовалась: на карте дыра, и сама она не закроется. */
  get hasHoles(): boolean { return this.grid.keys(this.grid.base, this.grid.bounds).some(k => this.#failed.has(nameOf(k))); }
  /** Всё на экране готово в нужной чёткости. */
  get isSharp(): boolean { return this.#has(this.grid.keys(this.#level, this.#view)); }
  #has = (keys: TileKey[]): boolean => keys.every(k => this.#tiles.has(nameOf(k)) || this.#failed.has(nameOf(k)));

  /** Что нужно показать: область сцены и масштаб. */
  aim(view: Rect, zoom: number, isSettled = true): void {
    const { pixelRatio } = this.look, pixels = widthOf(view) * heightOf(view) * (zoom * pixelRatio) ** 2, before = this.#view, level = this.grid.levelFor(zoom, view, maxViewPixels);
    this.#isSettled = isSettled;
    // На том же месте память не освободилась: иначе полоса готовилась бы и тут же вытеснялась
    if (level !== this.#level || view.left !== before.left || view.top !== before.top || view.right !== before.right || view.bottom !== before.bottom) this.#isFull = false;
    this.#budget = Math.min(maxBytes, (10 << 20) + Math.min(pixels, maxViewPixels) * 16);
    this.#level = level;
    this.#view = view;
    // Показанное становится самым свежим и вытесняется последним
    for (const key of this.grid.keys(this.#level, view)) {
      const name = nameOf(key), tile = this.#tiles.get(name);
      if (tile) { this.#tiles.delete(name); this.#tiles.set(name, tile); }
    }
    this.#promote();
    this.#order();
  }

  /** Рисует готовое. `toScreen` переводит сцену в точки холста; стыки попадают на целые точки, поэтому швов нет. */
  paint(context: CanvasRenderingContext2D, view: Rect, zoom: number, dx: number, dy: number): void {
    const { side } = this.grid, lowest = this.#lowestNeeded(view);
    const visible = [...this.#tiles.values()].filter(t => t.key.level <= this.#shown && t.key.level >= lowest).map(t => ({ ...t, area: this.grid.areaOf(t.key) }))
      .filter(t => overlaps(t.area, view)).sort((a, b) => a.key.level - b.key.level);
    for (const { image, area } of visible) {
      const x = Math.round(area.left * zoom + dx), y = Math.round(area.top * zoom + dy);
      context.drawImage(image, gutter, gutter, side, side, x, y, Math.round(area.right * zoom + dx) - x, Math.round(area.bottom * zoom + dy) - y);
    }
  }

  /** Самый подробный уровень, который закрывает экран целиком: всё, что грубее, под ним не видно и только занимает видеокарту. */
  #lowestNeeded(view: Rect): number {
    for (let level = this.#shown; level > this.grid.base; level--) if (this.grid.keys(level, view).every(k => this.#tiles.has(nameOf(k)))) return level;
    return this.grid.base;
  }

  close(): void {
    this.#isClosed = true;
    for (const name of [...this.#tiles.keys()]) this.#drop(name);
  }

  *#wanted(): Generator<TileKey> {
    yield* this.grid.keys(this.grid.base, this.grid.bounds);
    yield* this.grid.keys(this.#level, this.#view);
    if (this.#isSettled && !this.#isFull) yield* this.grid.keys(this.#level, inflate(this.#view, Math.min(widthOf(this.#view), heightOf(this.#view)) * margin));
  }

  #order(): void {
    if (this.#isClosed) return;
    for (const key of this.#wanted()) {
      if (this.#pending.size >= (this.#isSettled ? maxPending : maxPendingMoving)) return;
      const name = nameOf(key);
      if (this.#tiles.has(name) || this.#pending.has(name) || this.#failed.has(name)) continue;
      this.#pending.add(name);
      this.#source.render({ look: this.look, key }).then(image => this.#add(name, key, image), () => { this.#failed.add(name); if (!this.#isClosed) this.#onReady(); }).finally(() => {
        this.#pending.delete(name);
        this.#order();
      });
    }
  }

  #add(name: string, key: TileKey, image: TileImage): void {
    if (this.#isClosed) { if ('close' in image) image.close(); return; }
    this.#tiles.set(name, { key, image });
    this.#evict();
    this.#promote();
    this.#onReady();
  }

  /** Новый уровень показывается целиком, когда закрыл экран: иначе на нём видны лоскуты разной подробности. */
  #promote(): void { if (this.isSharp) this.#shown = this.#level; }

  /** Вытесняются давно не показанные тайлы; нужные сейчас и грубый слой остаются. */
  #evict(): void {
    const names = (...keys: TileKey[][]): Set<string> => new Set(keys.flat().map(nameOf));
    const clean = (keep: Set<string>): void => {
      for (const name of [...this.#tiles.keys()]) { if (this.bytes <= this.#budget) return; if (!keep.has(name)) this.#drop(name); }
    };
    if (this.bytes <= this.#budget) return;
    clean(names([...this.#wanted()], this.grid.keys(this.#shown, this.#view)));
    if (this.bytes <= this.#budget) return;
    // Запас по краям и прежний уровень уступают видимому
    this.#isFull = true;
    clean(names(this.grid.keys(this.grid.base, this.grid.bounds), this.grid.keys(this.#level, this.#view)));
  }

  #drop(name: string): void {
    const image = this.#tiles.get(name)?.image;
    this.#tiles.delete(name);
    if (image && 'close' in image) image.close();
  }
}
