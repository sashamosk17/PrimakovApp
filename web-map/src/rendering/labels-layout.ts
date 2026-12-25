import { add, centerOf, contains, heightOf, inflate, intersect, overlaps, point, rect, scale, shift, sub, widthOf, type Point, type Rect } from '../geometry/geometry.ts';
import type { Scene, SceneLabel, Spot } from './scene.ts';

/** С какого масштаба (точек на метр) корпус распадается на подписанные блоки. */
export const blocksZoom = 3;
const stem = 7;

/** Места от предпочтительного к запасным и штраф за каждое. */
const spots: readonly (readonly [Spot, number])[] = [['above', 0], ['onRoof', 0.16], ['below', 0.14], ['right', 0.34], ['left', 0.36], ['onVisibleRoof', 0.6]];
const penaltyOf = new Map(spots);

export interface Size { readonly width: number; readonly height: number }
export interface PlacedLabel {
  readonly id: string;
  readonly spot: Spot;
  /** Точка объекта, на которую указывает подпись, в сцене. */
  readonly tip: Point;
  /** Прямоугольник относительно этой точки на экране. */
  readonly local: Rect;
  /** Для названия нет места: показан только значок. */
  readonly isCompact: boolean;
}

export interface LayoutInput {
  readonly zoom: number;
  readonly translation: Point;
  /** Где подписи могут стоять и какие места заняты интерфейсом, в точках экрана. */
  readonly free: Rect;
  readonly obstacles: readonly Rect[];
  readonly selectedId: string | null;
  readonly isSettled: boolean;
}

/** Новой подписи нужен больший просвет, чем уже стоящей: на границе она не мигает. */
const gapToStay = 1, gapToAppear = 5, gapWhileMoving = 10;
/** Насколько лучше должно быть новое место, чтобы ради него переехать. */
const worthMoving = 0.3;
/** До значка сжимаются только отдельные корпуса: у главных он у всех одинаковый, у блоков ничего не говорит. */
const compactPriority = 3;

/** Раскладка подписей. Помнит прошлую: подпись остаётся на месте, пока оно годится. */
export class LabelLayout {
  readonly #scene: Scene;
  readonly #sizeOf: (id: string, isCompact: boolean) => Size;
  readonly #buildings: readonly (readonly [string, Rect])[];
  readonly #order: ReadonlyMap<string, number>;
  #zoom = 1;
  #translation = point(0, 0);
  /** Корпуса распались на подписанные блоки. */
  isNear = false;
  /** От важных к второстепенным; выбранная — первая. */
  placed: readonly PlacedLabel[] = [];

  constructor(scene: Scene, sizeOf: (id: string, isCompact: boolean) => Size) {
    this.#scene = scene;
    this.#sizeOf = sizeOf;
    this.#buildings = [
      ...scene.solids.flatMap(s => (s.type === 'part' && s.objectId ? [[s.objectId, s.bounds] as const] : [])),
      // Стадион — не постройка, но подпись соседа на нём тоже сбивает с толку
      ...scene.labels.flatMap(l => (scene.partsOf(l.id).length ? [] : [[l.id, l.area] as const])),
    ];
    this.#order = new Map(scene.labels.map((l, i) => [l.id, i / 1000]));
  }

  rectOf = (label: PlacedLabel): Rect => shift(label.local, this.#toScreen(label.tip));
  #toScreen = (p: Point): Point => add(scale(p, this.#zoom), this.#translation);
  #areaOf = (r: Rect): Rect => {
    const { x, y } = this.#translation, z = this.#zoom;
    return rect(r.left * z + x, r.top * z + y, r.right * z + x, r.bottom * z + y);
  };

  update({ zoom, translation, free, obstacles, selectedId, isSettled }: LayoutInput): void {
    const { campus, labels } = this.#scene;
    this.#zoom = zoom;
    this.#translation = translation;
    this.isNear = zoom >= (this.isNear ? blocksZoom * 0.93 : blocksZoom);
    const previous = new Map(this.placed.map(p => [p.id, p]));
    // В движении стоящие подписи важнее новых; порядок равных фиксирован, иначе раскладка дрожит
    const rank = (l: SceneLabel): number => (l.id === selectedId ? -1 : l.priority + (isSettled || previous.has(l.id) ? 0 : 10) + this.#order.get(l.id)!);
    const candidates = labels.filter(l => l.id === selectedId || (l.isBlock ? this.isNear : !(this.isNear && l.hasBlocks))).sort((a, b) => rank(a) - rank(b));
    const visible = this.#buildings.map(([id, area]) => [id, this.#areaOf(area)] as const).filter(([, r]) => overlaps(r, free));
    const result: PlacedLabel[] = [], taken = [...obstacles];
    const selectedParts = selectedId ? visible.filter(([id]) => campus.isWithin(id, selectedId)).map(([, area]) => area) : [];
    for (const label of candidates) {
      // Выбранный объект чужие подписи не закрывают
      const blocked = campus.isWithin(label.id, selectedId) ? [] : selectedParts;
      const fits = (p: PlacedLabel, gap: number): boolean => {
        const r = this.rectOf(p);
        return free.left <= r.left && free.top <= r.top && free.right >= r.right && free.bottom >= r.bottom
          && !taken.some(t => overlaps(inflate(t, gap), r)) && !blocked.some(b => overlaps(b, r));
      };
      // Подпись не «прилипает» к краю, когда сам объект ушёл с экрана
      if (!contains(inflate(free, 40), this.#toScreen(label.anchor)) && !overlaps(free, inflate(this.#areaOf(label.area), -8))) continue;
      const old = previous.get(label.id), stays = old && fits(old, gapToStay) && !this.#isMisplaced(old) ? old : undefined;
      let choice = stays;
      if (!stays || isSettled) {
        const best = this.#best(label, visible, p => fits(p, isSettled ? gapToAppear : gapWhileMoving), free, label.id !== selectedId && label.priority === compactPriority);
        if (best && (!stays || this.#cost(best, label, visible) + worthMoving < this.#cost(stays, label, visible))) choice = best;
      }
      if (!choice) continue;
      result.push(choice);
      taken.push(this.rectOf(choice));
    }
    this.placed = result;
  }

  #best(label: SceneLabel, buildings: readonly (readonly [string, Rect])[], fits: (p: PlacedLabel) => boolean, free: Rect, canShrink: boolean): PlacedLabel | undefined {
    for (const isCompact of canShrink ? [false, true] : [false]) {
      let best: PlacedLabel | undefined, bestCost = Infinity;
      for (const [spot] of spots) {
        const option = this.#option(label, spot, isCompact, free);
        if (!option || !fits(option) || this.#isMisplaced(option)) continue;
        const cost = this.#cost(option, label, buildings);
        if (cost < bestCost) { bestCost = cost; best = option; }
      }
      if (best) return best;
    }
    return undefined;
  }

  /** Подпись на чужой крыше назвала бы не то здание. */
  #isMisplaced(p: PlacedLabel): boolean {
    const r = this.rectOf(p), w = widthOf(r), middle = centerOf(r);
    return [r.left, r.left + w / 4, middle.x, r.right - w / 4, r.right].some(x => [r.top, middle.y, r.bottom].some(y => {
      const under = this.#scene.partAt(scale(sub(point(x, y), this.#translation), 1 / this.#zoom))?.objectId;
      return !!under && !this.#scene.campus.isWithin(under, p.id);
    }));
  }

  #option(label: SceneLabel, spot: Spot, isCompact: boolean, free: Rect): PlacedLabel | undefined {
    const { width: w, height: h } = this.#sizeOf(label.id, isCompact);
    const [x, y] = { above: [-w / 2, -h - stem], onRoof: [-w / 2, -h / 2], onVisibleRoof: [-w / 2, -h / 2], below: [-w / 2, stem], right: [stem, -h / 2], left: [-w - stem, -h / 2] }[spot] as [number, number];
    let tip = label.tips[spot] ?? label.anchor;
    if (spot === 'onVisibleRoof') {
      const visible = intersect(this.#areaOf(label.area), free);
      if (!this.isNear || widthOf(visible) < w || heightOf(visible) < h) return undefined;
      tip = scale(sub(centerOf(visible), this.#translation), 1 / this.#zoom);
      if (this.#scene.hitTest(tip) !== label.id) return undefined;
    }
    return { id: label.id, spot, tip, local: rect(x, y, x + w, y + h), isCompact };
  }

  /** Чужое здание под подписью хуже своего, а большое своё почти не страдает. */
  #cost(p: PlacedLabel, label: SceneLabel, buildings: readonly (readonly [string, Rect])[]): number {
    // Рядом с чужим зданием подпись тоже двусмысленна, поэтому считается с полями
    const r = inflate(this.rectOf(p), 6);
    let own = 0, other = 0, ownArea = 1;
    for (const [id, area] of buildings) {
      const isOwn = this.#scene.campus.isWithin(id, label.id), shared = intersect(r, area), w = widthOf(shared), h = heightOf(shared);
      if (isOwn) ownArea += widthOf(area) * heightOf(area);
      if (w <= 0 || h <= 0) continue;
      if (isOwn) own += w * h; else other += w * h;
    }
    // Вблизи крыша велика, и подпись на ней ничего важного не закрывает
    const penalty = this.isNear && p.spot === 'onRoof' ? -0.3 : penaltyOf.get(p.spot)!;
    return penalty + (1.4 * own) / ownArea + (1.5 * other) / (widthOf(r) * heightOf(r)) + (p.isCompact ? 1 : 0);
  }
}
