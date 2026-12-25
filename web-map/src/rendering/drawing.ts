import type { Point, Rect } from '../geometry/geometry.ts';
import { css, type Color } from '../styles/palette.ts';

export type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Surface2D = HTMLCanvasElement | OffscreenCanvas;

export function createSurface(width: number, height: number): Surface2D {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  return Object.assign(document.createElement('canvas'), { width, height });
}

export function contextOf(surface: Surface2D): Context {
  const context = surface.getContext('2d') as Context | null;
  if (!context) throw Error('Canvas 2D недоступен');
  return context;
}

export function trace(path: Path2D, points: readonly Point[], isClosed = true): Path2D {
  points.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
  if (isClosed) path.closePath();
  return path;
}
export const polygon = (points: readonly Point[]): Path2D => trace(new Path2D(), points);
export const polyline = (points: readonly Point[]): Path2D => trace(new Path2D(), points, false);

export type Fill = Color | { readonly from: Point; readonly to: Point; readonly stops: readonly [Color, Color]; readonly radius?: number };

function styleOf(context: Context, fill: Fill): string | CanvasGradient {
  if (!('from' in fill)) return css(fill);
  const { from, to, stops, radius } = fill;
  const gradient = radius ? context.createRadialGradient(from.x, from.y, 0, from.x, from.y, radius) : context.createLinearGradient(from.x, from.y, to.x, to.y);
  gradient.addColorStop(0, css(stops[0]));
  gradient.addColorStop(1, css(stops[1]));
  return gradient;
}

type Command = (context: Context) => void;

/** Запись рисунка: контуры собираются один раз, а повторяются сколько угодно. */
export class Drawing {
  readonly #commands: Command[] = [];

  draw(context: Context): void {
    for (const command of this.#commands) command(context);
  }

  fill(path: Path2D, fill: Fill): this {
    let style: string | CanvasGradient | undefined;
    this.#commands.push(context => { context.fillStyle = style ??= styleOf(context, fill); context.fill(path); });
    return this;
  }

  stroke(path: Path2D, color: Color, width: number, cap: CanvasLineCap = 'round'): this {
    const style = css(color);
    this.#commands.push(context => {
      context.strokeStyle = style;
      context.lineWidth = width;
      context.lineCap = cap;
      context.lineJoin = 'round';
      context.stroke(path);
    });
    return this;
  }

  /** Всё внутри обрезано по контуру. */
  clipped(path: Path2D, draw: () => void): this {
    this.#commands.push(context => { context.save(); context.clip(path); });
    draw();
    this.#commands.push(context => context.restore());
    return this;
  }

  image(surface: Surface2D, area: Rect): this {
    this.#commands.push(context => context.drawImage(surface, area.left, area.top, area.right - area.left, area.bottom - area.top));
    return this;
  }
}

/** Насколько далеко за холст уходит сама фигура: на нём остаётся только тень. */
const away = 1e4;

/**
 * Размытая заливка. `filter: blur` не работает в Safari, а тень фигуры есть везде: фигура рисуется за краем холста.
 * `sigma` — в единицах текущего масштаба `scale`.
 */
export function fillBlurred(context: Context, path: Path2D, color: Color, sigma: number, scale: number): void {
  context.save();
  context.shadowColor = css(color);
  context.shadowBlur = 2 * sigma * scale;
  context.shadowOffsetX = away;
  context.translate(-away / scale, 0);
  context.fillStyle = '#000';
  context.fill(path);
  context.restore();
}
