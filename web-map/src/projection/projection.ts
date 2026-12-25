import type { Point } from '../geometry/geometry.ts';

/** Кампус вытянут с севера на юг. На телефоне север сверху, на широком экране — слева. */
export const landscapeYaw = -1.74;
export const portraitYaw = 0;
export const yawFor = (width: number, height: number): number => (width > height * 1.05 ? landscapeYaw : portraitYaw);

/** Ортографическая проекция: метры территории и высота → плоская сцена, ось Y сцены вниз. Масштабом занимается камера. */
export class Projection {
  readonly yaw: number;
  /** Высоты слегка преувеличены, как у макета: иначе трёхэтажный кампус выглядит плоским. */
  readonly heightScale = 1.25;
  readonly #cos: number;
  readonly #sin: number;
  readonly #ground: number;
  readonly #up: number;

  constructor(yaw: number, pitch = 0.86) {
    this.yaw = yaw;
    this.#cos = Math.cos(yaw);
    this.#sin = Math.sin(yaw);
    this.#ground = Math.sin(pitch);
    this.#up = this.heightScale * Math.cos(pitch);
  }

  /** Поворот вокруг центра территории; y результата — близость к зрителю. */
  rotate = (p: Point): Point => ({ x: p.x * this.#cos - p.y * this.#sin, y: p.x * this.#sin + p.y * this.#cos });

  projectRotated = (r: Point, height = 0): Point => ({ x: r.x, y: r.y * this.#ground - height * this.#up });

  project = (p: Point, height = 0): Point => this.projectRotated(this.rotate(p), height);

  /** Точка земли под точкой сцены. */
  unprojectGround(scene: Point): Point {
    const y = scene.y / this.#ground;
    return { x: scene.x * this.#cos + y * this.#sin, y: -scene.x * this.#sin + y * this.#cos };
  }
}
