import type { RawCampus } from '../data/campus.ts';
import type { FromWorker, ToWorker } from './tile.worker.ts';
import { TileRenderer, type TileRequest } from './tile-renderer.ts';

export type TileImage = ImageBitmap | HTMLCanvasElement | OffscreenCanvas;
export interface TileSource { render(request: TileRequest): Promise<TileImage>; close(): void }

const canUseWorker = (): boolean => {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return false;
  // Safari 16 знает OffscreenCanvas, но без 2D
  try { return new OffscreenCanvas(1, 1).getContext('2d') !== null; } catch { return false; }
};

export function createTileSource(raw: RawCampus): TileSource {
  return canUseWorker() ? new WorkerSource(raw) : new PageSource(raw);
}

class WorkerSource implements TileSource {
  readonly #worker = new Worker(new URL('./tile.worker.ts', import.meta.url), { type: 'module' });
  readonly #waiting = new Map<number, { resolve: (image: TileImage) => void; reject: (error: Error) => void }>();
  readonly #raw: RawCampus;
  #fallback: PageSource | undefined;
  #next = 0;

  constructor(raw: RawCampus) {
    this.#raw = raw;
    this.#worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      const waiting = this.#waiting.get(data.id);
      this.#waiting.delete(data.id);
      if (data.image) waiting?.resolve(data.image); else waiting?.reject(Error(data.error));
    };
    // Поток не запустился: карта всё равно должна открыться
    this.#worker.onerror = () => {
      this.#fallback ??= new PageSource(this.#raw);
      for (const { reject } of this.#waiting.values()) reject(Error('Рабочий поток недоступен'));
      this.#waiting.clear();
    };
    this.#post({ raw });
  }

  /** Невыполненные заказы остаются без ответа: их заказчик уже закрыт. */
  close(): void { this.#worker.terminate(); this.#waiting.clear(); }

  #post(message: ToWorker): void { this.#worker.postMessage(message); }

  render(request: TileRequest): Promise<TileImage> {
    if (this.#fallback) return this.#fallback.render(request);
    return new Promise((resolve, reject) => {
      const id = this.#next++;
      this.#waiting.set(id, { resolve, reject });
      this.#post({ id, request });
    });
  }
}

class PageSource implements TileSource {
  readonly #renderer: TileRenderer;
  constructor(raw: RawCampus) { this.#renderer = new TileRenderer(raw); }

  close(): void { /* держать нечего */ }

  /** По одному тайлу за кадр: рисование занимает основной поток. */
  render(request: TileRequest): Promise<TileImage> {
    return new Promise((resolve, reject) => requestAnimationFrame(() => {
      try { resolve(this.#renderer.render(request)); } catch (error) { reject(error); }
    }));
  }
}
