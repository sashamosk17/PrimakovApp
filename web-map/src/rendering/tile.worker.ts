import type { RawCampus } from '../data/campus.ts';
import { TileRenderer, type TileRequest } from './tile-renderer.ts';

/** Рисует тайлы вне основного потока: страница отвечает на касания, пока карта готовится. */
export type ToWorker = { readonly raw: RawCampus } | { readonly id: number; readonly request: TileRequest };
export interface FromWorker { readonly id: number; readonly image?: ImageBitmap; readonly error?: string }

let renderer: TileRenderer | undefined;

self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
  if ('raw' in data) {
    renderer = new TileRenderer(data.raw);
    return;
  }
  const reply = (message: FromWorker, transfer: Transferable[] = []): void => self.postMessage(message, { transfer });
  try {
    const image = (renderer!.render(data.request) as OffscreenCanvas).transferToImageBitmap();
    reply({ id: data.id, image }, [image]);
  } catch (error) {
    reply({ id: data.id, error: String(error) });
  }
};
