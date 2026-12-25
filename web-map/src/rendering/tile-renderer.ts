import { Campus, type RawCampus } from '../data/campus.ts';
import { Projection } from '../projection/projection.ts';
import { palettes, type Theme } from '../styles/palette.ts';
import { contextOf, createSurface, type Context, type Surface2D } from './drawing.ts';
import { SceneArtist } from './scene-artist.ts';
import { Scene } from './scene.ts';
import { gutter, scaleOf, TileGrid, type TileKey } from './tile-grid.ts';

export interface Look { readonly yaw: number; readonly theme: Theme; readonly pixelRatio: number }
export interface TileRequest { readonly look: Look; readonly key: TileKey }

/** Рисует тайлы. Работает и в отдельном потоке, и, если браузер старый, на самой странице. */
export class TileRenderer {
  readonly #campus: Campus;
  readonly #artists = new Map<string, SceneArtist>();
  #scene: Scene | undefined;

  constructor(raw: RawCampus) { this.#campus = new Campus(raw); }

  render({ look, key }: TileRequest): Surface2D {
    const scene = this.#sceneFor(look.yaw), grid = new TileGrid(scene.bounds, look.pixelRatio), full = grid.side + 2 * gutter, scale = scaleOf(key.level);
    const surface = createSurface(full, full), context: Context = contextOf(surface), area = grid.areaOf(key), edge = gutter / scale;
    context.scale(scale, scale);
    context.translate(edge - area.left, edge - area.top);
    const seen = { left: area.left - edge, top: area.top - edge, right: area.right + edge, bottom: area.bottom + edge };
    this.#artistFor(scene, look).paintArea(context, grid.detailOf(key.level), seen, scale);
    return surface;
  }

  /** Записи прошлого поворота больше не нужны: их место в памяти занимает новый. */
  #sceneFor(yaw: number): Scene {
    if (this.#scene?.projection.yaw !== yaw) {
      this.#scene = new Scene(this.#campus, new Projection(yaw));
      this.#artists.clear();
    }
    return this.#scene!;
  }

  #artistFor(scene: Scene, { theme }: Look): SceneArtist {
    let artist = this.#artists.get(theme);
    if (!artist) {
      this.#artists.clear();
      this.#artists.set(theme, (artist = new SceneArtist(scene, palettes[theme])));
    }
    return artist;
  }
}
