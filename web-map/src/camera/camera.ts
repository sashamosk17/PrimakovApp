import { add, centerOf, clamp, heightOf, mix, point, rect, scale, sub, widthOf, type Point, type Rect } from '../geometry/geometry.ts';

/** Какая точка сцены в центре экрана и сколько точек экрана в метре. */
export interface Pose { readonly center: Point; readonly zoom: number }
export interface Padding { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
export const noPadding: Padding = { left: 0, top: 0, right: 0, bottom: 0 };

/** Масштаб меняется в логарифме, а центр — так, чтобы цель не «убегала» с экрана при большом приближении. */
export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const zoom = a.zoom * (b.zoom / a.zoom) ** t;
  const k = Math.abs(b.zoom - a.zoom) < 1e-6 ? t : (1 / a.zoom - 1 / zoom) / (1 / a.zoom - 1 / b.zoom);
  return { center: mix(a.center, b.center, k), zoom };
}

/** Камера карты. Не знает, что нарисовано: только пределы, преобразования и текущее положение. */
export class Camera {
  static readonly maxZoom = 12;
  width = 0;
  height = 0;
  #world: Rect = rect(0, 0, 0, 0);
  #home: Rect = rect(0, 0, 0, 0);
  #padding = noPadding;
  #pose: Pose = { center: point(0, 0), zoom: 1 };

  get pose(): Pose { return this.#pose; }
  set pose(value: Pose) { this.#pose = this.#clamped(value); }
  get zoom(): number { return this.#pose.zoom; }
  get minZoom(): number { return this.#homeFit().zoom * 0.85; }
  get homePose(): Pose { return this.#clamped(this.#homeFit()); }
  get middle(): Point { return point(this.width / 2, this.height / 2); }
  /** Сдвиг экрана, к которому прибавляется точка сцены, умноженная на масштаб. */
  get translation(): Point { return sub(this.middle, scale(this.#pose.center, this.zoom)); }
  get view(): Rect { return this.viewOf(this.#pose); }

  viewOf({ center, zoom }: Pose): Rect {
    const w = this.width / 2 / zoom, h = this.height / 2 / zoom;
    return rect(center.x - w, center.y - h, center.x + w, center.y + h);
  }

  /** Новый размер, область или отступы сбрасывают вид к общему. */
  configure(width: number, height: number, world: Rect, home: Rect, padding = noPadding): void {
    this.width = width;
    this.height = height;
    this.#world = world;
    this.#home = home;
    this.#padding = padding;
    this.#pose = this.homePose;
  }

  toScreen = (p: Point): Point => add(scale(p, this.zoom), this.translation);
  toScene = (p: Point): Point => add(scale(sub(p, this.middle), 1 / this.zoom), this.#pose.center);

  /** Точка под пальцем или курсором остаётся на месте. */
  zoomed(focal: Point, factor: number): Pose {
    const zoom = clamp(this.zoom * factor, this.minZoom, Camera.maxZoom);
    return { center: sub(this.toScene(focal), scale(sub(focal, this.middle), 1 / zoom)), zoom };
  }

  /** Область сцены вписана в экран за вычетом занятых интерфейсом краёв. */
  poseFor(area: Rect, padding: Padding, maxZoom: number): Pose {
    const fit = this.#fit(area, padding, maxZoom);
    if (!fit) return this.#pose;
    const zoom = Math.max(fit, this.minZoom);
    return this.#centered(area, padding, zoom);
  }

  #homeFit(): Pose {
    const zoom = this.#fit(this.#home, this.#padding, Camera.maxZoom);
    return zoom ? this.#centered(this.#home, this.#padding, zoom) : this.#pose;
  }

  #fit(area: Rect, p: Padding, maxZoom: number): number {
    const w = this.width - p.left - p.right, h = this.height - p.top - p.bottom;
    return w > 0 && h > 0 && widthOf(area) > 0 && heightOf(area) > 0 ? Math.min(w / widthOf(area), h / heightOf(area), maxZoom) : 0;
  }

  #centered(area: Rect, p: Padding, zoom: number): Pose {
    return { center: sub(centerOf(area), point((p.left - p.right) / 2 / zoom, (p.top - p.bottom) / 2 / zoom)), zoom };
  }

  #clamped({ center, zoom: wanted }: Pose): Pose {
    const zoom = clamp(wanted, this.minZoom, Camera.maxZoom), world = this.#world;
    const axis = (v: number, lo: number, hi: number, half: number): number => (lo + half > hi - half ? (lo + hi) / 2 : clamp(v, lo + half, hi - half));
    return { center: point(axis(center.x, world.left, world.right, this.width / 2 / zoom), axis(center.y, world.top, world.bottom, this.height / 2 / zoom)), zoom };
  }
}
