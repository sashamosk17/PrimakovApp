import type { Camera } from '../camera/camera.ts';
import type { Language } from '../data/campus.ts';
import { add, centerOf, contains, heightOf, length, point, rect, scale, shift, sub, widthOf, type Point, type Rect } from '../geometry/geometry.ts';
import { icons } from '../styles/icons.ts';
import { css, type Palette } from '../styles/palette.ts';
import { contextOf, createSurface, type Context, type Surface2D } from './drawing.ts';
import { LabelLayout, type LayoutInput, type PlacedLabel, type Size } from './labels-layout.ts';
import type { Scene } from './scene.ts';

/** Подпись на экране: появление, уход и переезд на новое место плавные. */
interface Shown { label: PlacedLabel; opacity: number; isLeaving: boolean; /** Остаток пути от прежнего места. */ slide: Point }

const fadeSeconds = 0.16, iconSize = 13, lineHeight = 1.25;
/** Наименьшая сторона цели нажатия. */
const target = 48;
/** Поле вокруг плашки, в которое помещается её тень. */
const spriteEdge = 12;
const zero = point(0, 0);
const iconPaths = new Map(Object.entries(icons).map(([name, path]) => [name, path as string]));

/** Подписи постоянного экранного размера: тексты, раскладка, переходы и рисование. */
export class Labels {
  readonly layout: LabelLayout;
  readonly #scene: Scene;
  readonly #palette: Palette;
  readonly #language: Language;
  readonly #fontSize: number;
  readonly #context: CanvasRenderingContext2D;
  readonly #widths = new Map<string, number>();
  readonly #icons = new Map<string, Path2D>();
  readonly #sprites = new Map<string, Surface2D>();
  readonly #shown = new Map<string, Shown>();

  constructor(context: CanvasRenderingContext2D, scene: Scene, palette: Palette, language: Language, fontSize: number) {
    this.#context = context;
    this.#scene = scene;
    this.#palette = palette;
    this.#language = language;
    this.#fontSize = fontSize;
    this.layout = new LabelLayout(scene, this.#sizeOf);
  }

  /** Пересчитывает раскладку. Возвращает true, если нужны кадры на переход. */
  update(input: LayoutInput, isAnimated: boolean): boolean {
    const before = new Map([...this.#shown.values()].filter(s => !s.isLeaving).map(s => [s.label.id, s.label]));
    const centers = new Map(this.layout.placed.map(p => [p.id, centerOf(this.layout.rectOf(p))]));
    this.layout.update(input);
    const placed = new Set(this.layout.placed.map(p => p.id));
    for (const s of this.#shown.values()) s.isLeaving = !placed.has(s.label.id);
    for (const p of this.layout.placed) {
      let s = this.#shown.get(p.id);
      if (!s) this.#shown.set(p.id, (s = { label: p, opacity: isAnimated ? 0 : 1, isLeaving: false, slide: zero }));
      const old = before.get(p.id);
      if (isAnimated && old && centers.has(p.id) && (old.spot !== p.spot || old.isCompact !== p.isCompact)) {
        const at = (l: PlacedLabel): Point => add(centerOf(l.local), scale(l.tip, input.zoom));
        s.slide = add(s.slide, sub(at(old), at(p)));
      }
      s.label = p;
    }
    if (!isAnimated) {
      for (const [id, s] of this.#shown) if (s.isLeaving) this.#shown.delete(id); else Object.assign(s, { opacity: 1, slide: zero });
    }
    return this.#isMoving;
  }

  get #isMoving(): boolean { return [...this.#shown.values()].some(s => s.isLeaving || s.opacity < 1 || s.slide !== zero); }

  /** Шаг переходов. Возвращает true, пока они не закончились. */
  advance(seconds: number): boolean {
    for (const [id, s] of this.#shown) {
      s.opacity = Math.min(Math.max(s.opacity + ((s.isLeaving ? -1 : 1) * seconds) / fadeSeconds, 0), 1);
      s.slide = scale(s.slide, Math.exp(-seconds / 0.055));
      if (length(s.slide) < 0.5) s.slide = zero;
      if (s.isLeaving && !s.opacity) this.#shown.delete(id);
    }
    return this.#isMoving;
  }

  /** Подпись под пальцем; цель расширена до удобного размера, спор решает расстояние до самой подписи. */
  hitTest(p: Point): string | null {
    let best: string | null = null, distance = Infinity;
    for (const label of this.layout.placed) {
      const r = this.layout.rectOf(label), c = centerOf(r), w = Math.max(target, widthOf(r)) / 2, h = Math.max(target, heightOf(r)) / 2;
      if (!contains(rect(c.x - w, c.y - h, c.x + w, c.y + h), p)) continue;
      const d = Math.max(0, r.left - p.x, p.x - r.right) + Math.max(0, r.top - p.y, p.y - r.bottom);
      if (d < distance) { distance = d; best = label.id; }
    }
    return best;
  }

  paint(camera: Camera, selectedId: string | null, opacity: number): void {
    const { campus } = this.#scene, context = this.#context, shown = [...this.#shown.values()].reverse();
    // Важные — поверх второстепенных, выбранная последней; чужие рядом с выбранной приглушены
    const rank = (s: Shown): number => (s.label.id === selectedId ? 2 : campus.isWithin(s.label.id, selectedId) ? 1 : 0);
    context.save();
    for (const s of selectedId ? shown.sort((a, b) => rank(a) - rank(b)) : shown) {
      context.globalAlpha = s.opacity * opacity * (selectedId && !rank(s) ? 0.7 : 1);
      const tip = add(scale(s.label.tip, camera.zoom), camera.translation);
      if (context.globalAlpha > 0) this.#paintLabel(s.label, shift(s.label.local, add(tip, s.slide)), tip, s.label.id === selectedId);
    }
    context.restore();
  }

  get #font(): string { return `600 ${this.#fontSize}px Inter, system-ui, sans-serif`; }

  #widthOf(text: string): number {
    let width = this.#widths.get(text);
    if (width === undefined) {
      this.#context.save();
      this.#context.font = this.#font;
      this.#widths.set(text, (width = this.#context.measureText(text).width));
      this.#context.restore();
    }
    return width;
  }

  /** Номер корпуса для сжатой подписи: одинаковые значки без него не различить. */
  #numberOf(id: string): string | undefined { return /\d+$/.exec(this.#textOf(id))?.[0]; }
  #textOf(id: string): string { return this.#scene.campus.object(id)!.short[this.#language]; }

  #sizeOf = (id: string, isCompact: boolean): Size => {
    const height = this.#fontSize * lineHeight + 10;
    if (!isCompact) return { width: iconSize + this.#widthOf(this.#textOf(id)) + 27, height };
    const number = this.#numberOf(id), side = Math.max(height, iconSize + 12);
    return { width: number ? side + this.#widthOf(number) + 5 : side, height: side };
  };

  /** Плашка с тенью, значком и текстом. Рисуется один раз: тень на холсте дорогая, а подписи движутся в каждом кадре. */
  #spriteOf(label: PlacedLabel, { width, height }: Size, isSelected: boolean): Surface2D {
    const key = `${label.id}/${label.isCompact}/${isSelected}`, ratio = this.#context.getTransform().a;
    let sprite = this.#sprites.get(key);
    if (sprite) return sprite;
    this.#sprites.set(key, (sprite = createSurface(Math.ceil((width + 2 * spriteEdge) * ratio), Math.ceil((height + 2 * spriteEdge) * ratio))));
    const context = contextOf(sprite), p = this.#palette, body = new Path2D(), surface = css(isSelected ? p.accent : p.labelSurface);
    context.scale(ratio, ratio);
    context.translate(spriteEdge, spriteEdge);
    body.roundRect(0, 0, width, height, height / 2);
    context.save();
    context.shadowColor = css(p.shadow);
    context.shadowBlur = 6 * ratio;
    context.shadowOffsetY = 1.5 * ratio;
    context.fillStyle = surface;
    context.fill(body);
    context.restore();
    if (p.labelEdge && !isSelected) {
      // Линия вдвое шире видимой: внутреннюю половину закроет заливка
      context.strokeStyle = css(p.labelEdge);
      context.lineWidth = 2;
      context.stroke(body);
    }
    context.fillStyle = surface;
    context.fill(body);

    const { category } = this.#scene.campus.object(label.id)!, number = label.isCompact ? this.#numberOf(label.id) : undefined;
    const text = label.isCompact ? number : this.#textOf(label.id), gap = label.isCompact ? 5 : 6;
    const left = label.isCompact ? (width - iconSize - (number ? this.#widthOf(number) + gap : 0)) / 2 : 10;
    this.#paintIcon(context, category, left, (height - iconSize) / 2, css(isSelected ? p.onAccent : p.categories[category]));
    context.font = this.#font;
    context.fillStyle = css(isSelected ? p.onAccent : p.labelText);
    // Высота строки делится вокруг текста так же, как во Flutter
    if (text) context.fillText(text, left + iconSize + gap, height / 2 + this.#fontSize * 0.375);
    return sprite;
  }

  #paintLabel(label: PlacedLabel, r: Rect, tip: Point, isSelected: boolean): void {
    const context = this.#context, p = this.#palette, { x: cx, y: cy } = centerOf(r), ratio = context.getTransform().a;
    const foot = {
      above: [cx - 5, r.bottom - 0.5, cx + 5, r.bottom - 0.5], below: [cx - 5, r.top + 0.5, cx + 5, r.top + 0.5],
      right: [r.left + 1, cy - 4, r.left + 1, cy + 4], left: [r.right - 1, cy - 4, r.right - 1, cy + 4], onRoof: null, onVisibleRoof: null,
    }[label.spot];
    const stem = new Path2D();
    if (foot) { stem.moveTo(foot[0]!, foot[1]!); stem.lineTo(foot[2]!, foot[3]!); stem.lineTo(tip.x, tip.y); stem.closePath(); }
    if (foot && p.labelEdge && !isSelected) {
      context.strokeStyle = css(p.labelEdge);
      context.lineWidth = 2;
      context.lineJoin = 'round';
      context.stroke(stem);
    }
    const sprite = this.#spriteOf(label, { width: widthOf(r), height: heightOf(r) }, isSelected);
    // Целые точки экрана: иначе текст размывается
    const snap = (v: number): number => Math.round((v - spriteEdge) * ratio) / ratio;
    context.drawImage(sprite, snap(r.left), snap(r.top), sprite.width / ratio, sprite.height / ratio);
    if (!foot) return;
    context.fillStyle = css(isSelected ? p.accent : p.labelSurface);
    context.fill(stem);
  }

  #paintIcon(context: Context, name: string, x: number, y: number, color: string): void {
    let icon = this.#icons.get(name);
    if (!icon) this.#icons.set(name, (icon = new Path2D(iconPaths.get(name))));
    context.save();
    context.translate(x, y);
    context.scale(iconSize / 24, iconSize / 24);
    context.fillStyle = color;
    context.fill(icon);
    context.restore();
  }
}
