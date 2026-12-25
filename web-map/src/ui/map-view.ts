import { Camera, lerpPose, type Padding, type Pose } from '../camera/camera.ts';
import type { Campus, Language, RawCampus } from '../data/campus.ts';
import { heightOf, length, point, rect, scale, sub, widthOf, type Point, type Rect } from '../geometry/geometry.ts';
import { listenGestures } from '../interaction/gestures.ts';
import { Projection, yawFor } from '../projection/projection.ts';
import { Labels } from '../rendering/labels.ts';
import { ObjectArtist, type Glow } from '../rendering/scene-artist.ts';
import { Scene } from '../rendering/scene.ts';
import { TileCache } from '../rendering/tile-cache.ts';
import { createTileSource, type TileSource } from '../rendering/tile-source.ts';
import { css, fade, palettes, type Theme } from '../styles/palette.ts';

export interface ViewOptions {
  readonly theme: Theme;
  readonly language: Language;
  readonly selectedId: string | null;
  readonly showLabels: boolean;
  /** Поля вокруг общего вида и вокруг выбранного объекта. */
  readonly homePadding: Padding;
  readonly focusPadding: Padding;
  /** Места, занятые интерфейсом, в точках экрана. */
  readonly obstacles: readonly Rect[];
}

const focusZoom = 7, entranceMs = 600, highlightInMs = 380, highlightOutMs = 220, settleMs = 120;
/** Инерция: доля скорости, остающаяся через секунду, и скорость, ниже которой движения не видно. */
const friction = 0.02, slowest = 12;
const easeInOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const easeOut = (t: number): number => 1 - (1 - t) ** 3;
const isSame = (a: Padding, b: Padding): boolean => a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;
const pad = (p: Padding, by: number): Padding => ({ left: p.left + by, top: p.top + by, right: p.right + by, bottom: p.bottom + by });

/** Интерактивная карта: камера, полёты, кадры. О карточках и поиске не знает. Кадр рисуется, только когда что-то изменилось. */
export class MapView {
  readonly camera = new Camera();
  readonly #canvas: HTMLCanvasElement;
  readonly #context: CanvasRenderingContext2D;
  readonly #campus: Campus;
  readonly #raw: RawCampus;
  #source: TileSource;
  readonly #onSelect: (id: string | null) => void;
  readonly #onHoles: () => void;
  readonly #calm = matchMedia('(prefers-reduced-motion: reduce)');
  #options: ViewOptions;
  #scene!: Scene;
  #cache: TileCache | undefined;
  #labels!: Labels;
  #object: { readonly id: string; readonly artist: ObjectArtist; glow?: Glow } | undefined;
  #pixelRatio = 1;

  #frame = 0;
  #lastTime = 0;
  #entrance = 0;
  #highlight = 0;
  #highlightedId: string | null = null;
  #flight: { from: Pose; to: Pose; duration: number; passed: number } | undefined;
  #fling: { velocity: Point } | undefined;
  #settleTimer: ReturnType<typeof setTimeout> | undefined;
  #isSettled = true;
  /** Масштаб, под который готовится картинка: во время щипка он не гонится за пальцами. */
  #aimedZoom = 0;
  /** Куда вернуться, когда выбор снимут. */
  #returnPose: Pose | undefined;
  /** Камера держит выбранный объект в кадре; false — карту с тех пор двигали рукой. */
  #isFollowing = false;
  #areLabelsMoving = false;
  /** Камера или настройки изменились: тайлы и подписи пересчитает ближайший кадр. Событий от мыши бывает десять на кадр. */
  #hasMoved = false;

  constructor(canvas: HTMLCanvasElement, raw: RawCampus, campus: Campus, options: ViewOptions, onSelect: (id: string | null) => void, onHoles: () => void) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw Error('Canvas 2D недоступен');
    this.#canvas = canvas;
    this.#context = context;
    this.#campus = campus;
    this.#options = options;
    this.#onSelect = onSelect;
    this.#onHoles = onHoles;
    this.#raw = raw;
    this.#source = createTileSource(raw);
    listenGestures(canvas, {
      onTouch: () => { this.#fling = undefined; this.#flight = undefined; },
      onPan: by => this.#byHand({ center: sub(this.camera.pose.center, scale(by, 1 / this.camera.zoom)), zoom: this.camera.zoom }),
      onZoom: (at, factor) => { this.#flight = this.#fling = undefined; this.#byHand(this.camera.zoomed(at, factor)); },
      onFling: velocity => {
        const speed = length(velocity);
        if (speed < 80 || this.#calm.matches) return;
        this.#fling = { velocity: scale(velocity, Math.min(speed, 4000) / speed) };
        this.#wake();
      },
      onTap: at => this.#onSelect((this.#options.showLabels ? this.#labels.hitTest(at) : null) ?? this.#objectAt(at)),
      onDoubleTap: at => this.#zoomTo(this.camera.zoomed(at, 2), 320),
    });
    canvas.addEventListener('keydown', e => this.#onKey(e));
    canvas.addEventListener('contextrestored', () => this.#recover());
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  get scene(): Scene { return this.#scene; }
  get labels(): Labels { return this.#labels; }
  get isSharp(): boolean { return !this.#hasMoved && this.#cache?.isSharp === true && this.#entrance === 1; }
  get bytes(): number { return this.#cache?.bytes ?? 0; }

  /** Размер, плотность экрана или поворот изменились. Место на карте сохраняется, общий вид остаётся общим. */
  resize(): void {
    const { clientWidth: width, clientHeight: height } = this.#canvas, ratio = Math.min(devicePixelRatio || 1, 3);
    if (!width || !height || (width === this.camera.width && height === this.camera.height && ratio === this.#pixelRatio && this.#cache)) return;
    this.#canvas.width = Math.round(width * ratio);
    this.#canvas.height = Math.round(height * ratio);
    const isNewDensity = ratio !== this.#pixelRatio, before = this.#scene as Scene | undefined, yaw = yawFor(width, height);
    this.#pixelRatio = ratio;
    if (before?.projection.yaw !== yaw) this.#scene = new Scene(this.#campus, new Projection(yaw));
    this.#configure(before, width, height);
    if (before !== this.#scene || isNewDensity || !this.#cache) this.#restyle();
    this.#moved();
  }

  /** Новые настройки. Камера идёт за выбором. */
  set(next: Partial<ViewOptions>): void {
    const old = this.#options, now = (this.#options = { ...old, ...next });
    if (now.theme !== old.theme || now.language !== old.language) this.#restyle();
    // Сравниваются значения: лишняя перенастройка оборвала бы полёт
    if (!isSame(now.homePadding, old.homePadding)) this.#configure(this.#scene, this.camera.width, this.camera.height);
    if (now.selectedId !== old.selectedId) this.#onSelected(old.selectedId, now.selectedId);
    else if (this.#isFollowing && !isSame(now.focusPadding, old.focusPadding)) this.#follow();
    this.#moved();
  }

  showAll(): void { this.#takeOver(); this.#flyTo(this.camera.homePose); }
  zoomBy(factor: number): void { this.#zoomTo(this.camera.zoomed(this.camera.middle, factor), 260); }
  /** Вернуться к выбранному, если карту увели в сторону. */
  refocus(): void { this.#follow(); }

  #restyle(): void {
    const { theme, language } = this.#options, look = { yaw: this.#scene.projection.yaw, theme, pixelRatio: this.#pixelRatio };
    const isNewLook = this.#cache?.look.theme !== theme || this.#cache.look.yaw !== look.yaw || this.#cache.look.pixelRatio !== look.pixelRatio;
    if (isNewLook) {
      this.#cache?.close();
      let hasTold = false;
      const cache = (this.#cache = new TileCache(this.#scene.bounds, look, this.#source, () => {
        this.#wake();
        if (!cache.hasHoles || hasTold) return;
        hasTold = true;
        this.#onHoles();
      }));
      this.#object = undefined;
      this.#entrance = 0;
    }
    const size = Math.min(this.camera.width, this.camera.height) < 600 ? 11 : 12;
    this.#labels = new Labels(this.#context, this.#scene, palettes[theme], language, size);
  }

  /** Видеопамять отобрали (свёрнутая вкладка, сбой драйвера). Вместе с холстом пропали тайлы и заготовки рабочего потока, поэтому он запускается заново. */
  #recover(): void {
    this.#cache?.close();
    this.#cache = undefined;
    this.#source.close();
    this.#source = createTileSource(this.#raw);
    this.#restyle();
    this.#moved();
  }

  /** Нарисовать карту заново после сбоя. */
  retry(): void { this.#recover(); }

  /** Шрифт загрузился: ширины подписей измерены запасным, их нужно пересчитать. */
  refreshText(): void { this.#restyle(); this.#moved(); }

  #configure(before: Scene | undefined, width: number, height: number): void {
    const camera = this.camera, isFirst = !camera.width, oldHome = isFirst ? undefined : camera.homePose, pose = this.#flight?.to ?? camera.pose;
    camera.configure(width, height, this.#scene.bounds, this.#scene.home, this.#options.homePadding);
    if (!before || !oldHome) return;
    const moved = (p: Pose): Pose => {
      if (Math.abs(p.zoom / oldHome.zoom - 1) < 0.01 && length(sub(p.center, oldHome.center)) * p.zoom < 4) return camera.homePose;
      return { center: before === this.#scene ? p.center : this.#scene.projection.project(before.projection.unprojectGround(p.center)), zoom: p.zoom };
    };
    if (this.#returnPose) this.#returnPose = moved(this.#returnPose);
    this.#flight = undefined;
    const id = this.#options.selectedId;
    camera.pose = this.#isFollowing && id ? this.#poseOf(id) : moved(pose);
  }

  // ——— Выбор и полёты ———

  #onSelected(old: string | null, id: string | null): void {
    if (id) {
      this.#highlightedId = id;
      this.#highlight = this.#calm.matches ? 1 : 0;
      this.#returnPose ??= this.#flight?.to ?? this.camera.pose;
      this.#follow();
    } else if (old) {
      if (this.#returnPose) this.#flyTo(this.#returnPose);
      this.#returnPose = undefined;
      this.#isFollowing = false;
    }
  }

  #poseOf(id: string): Pose { return this.camera.poseFor(this.#scene.boundsOfObject(id), pad(this.#options.focusPadding, 28), focusZoom); }

  #follow(): void {
    const id = this.#options.selectedId;
    if (!id) return;
    this.#isFollowing = true;
    this.#flyTo(this.#poseOf(id));
  }

  /** Картой управляет человек. Следующий выбор запомнит новое положение. */
  #takeOver(): void { this.#returnPose = undefined; this.#isFollowing = false; }

  #byHand(pose: Pose): void {
    this.#takeOver();
    this.camera.pose = pose;
    this.#moved();
  }

  #zoomTo(pose: Pose, duration: number): void { this.#takeOver(); this.#flyTo(pose, duration); }

  #flyTo(to: Pose, duration?: number): void {
    const from = this.camera.pose;
    this.#fling = undefined;
    if (this.#calm.matches) { this.camera.pose = to; this.#moved(); return; }
    const steps = Math.abs(Math.log(to.zoom / from.zoom)) + (length(sub(to.center, from.center)) * from.zoom) / 900;
    this.#flight = { from, to, passed: 0, duration: duration ?? Math.min(Math.max(420 + 260 * steps, 420), 950) };
    this.#moved();
  }

  #onKey(e: KeyboardEvent): void {
    // Ctrl с плюсом, минусом и нулём меняет масштаб страницы, Alt со стрелками листает историю
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = 90, pan: Record<string, Point> = { ArrowLeft: point(step, 0), ArrowRight: point(-step, 0), ArrowUp: point(0, step), ArrowDown: point(0, -step) };
    const by = pan[e.key];
    if (by) this.#zoomTo({ center: sub(this.camera.pose.center, scale(by, 1 / this.camera.zoom)), zoom: this.camera.zoom }, 200);
    else if (e.key === '+' || e.key === '=') this.zoomBy(1.7);
    else if (e.key === '-') this.zoomBy(1 / 1.7);
    else if (e.key === '0') this.showAll();
    else return;
    e.preventDefault();
  }

  /** Издалека блоки ещё не подписаны, поэтому нажатие выбирает корпус целиком; если он уже открыт — уточняет блок. */
  #objectAt(at: Point): string | null {
    const id = this.#scene.hitTest(this.camera.toScene(at)), parent = this.#campus.object(id)?.parent;
    return !parent || this.#labels.layout.isNear || this.#campus.isWithin(this.#options.selectedId, parent) ? id : parent;
  }

  // ——— Кадр ———

  #moved(): void {
    this.#isSettled = false;
    clearTimeout(this.#settleTimer);
    this.#settleTimer = setTimeout(() => { this.#isSettled = this.#hasMoved = true; this.#wake(); }, settleMs);
    this.#hasMoved = true;
    this.#wake();
  }

  /** Во время полёта готовится точка назначения. */
  #aim(): void {
    const pose = this.#flight?.to ?? this.camera.pose, ratio = pose.zoom / this.#aimedZoom;
    if (this.#isSettled || this.#flight || ratio > 2 || ratio < 0.7) this.#aimedZoom = pose.zoom;
    this.#cache?.aim(this.camera.viewOf(pose), this.#aimedZoom, this.#isSettled);
  }

  #arrange(): void {
    const { camera } = this, { obstacles, selectedId } = this.#options;
    const free = rect(4, 4, camera.width - 4, camera.height - 4);
    this.#areLabelsMoving = this.#labels.update({ zoom: camera.zoom, translation: camera.translation, free, obstacles, selectedId, isSettled: this.#isSettled }, !this.#calm.matches);
  }

  #wake(): void {
    if (this.#frame) return;
    this.#frame = requestAnimationFrame(time => {
      this.#frame = 0;
      // После простоя первый кадр не должен перескочить всю анимацию
      const seconds = this.#lastTime ? Math.min((time - this.#lastTime) / 1000, 0.05) : 1 / 60;
      const isMoving = this.#advance(seconds);
      this.#lastTime = isMoving ? time : 0;
      this.#paint();
      if (isMoving) this.#wake();
    });
  }

  /** Шаг всех движений. Возвращает true, пока что-то движется. */
  #advance(seconds: number): boolean {
    const isCalm = this.#calm.matches, ms = seconds * 1000, flight = this.#flight;
    if (flight) {
      flight.passed += ms;
      const t = Math.min(flight.passed / flight.duration, 1);
      this.camera.pose = lerpPose(flight.from, flight.to, easeInOut(t));
      if (t === 1) this.#flight = undefined;
      this.#moved();
    } else if (this.#fling) {
      const { velocity } = this.#fling, before = this.camera.pose.center;
      this.camera.pose = { center: sub(before, scale(velocity, seconds / this.camera.zoom)), zoom: this.camera.zoom };
      const next = scale(velocity, friction ** seconds);
      // Уткнулись в край территории или движения уже не видно
      this.#fling = length(next) > slowest && length(sub(this.camera.pose.center, before)) > 0 ? { velocity: next } : undefined;
      this.#moved();
    }
    if (this.#hasMoved) {
      this.#hasMoved = false;
      this.#aim();
      this.#arrange();
    }
    if (this.#cache?.hasBase && this.#entrance < 1) this.#entrance = isCalm ? 1 : Math.min(this.#entrance + ms / entranceMs, 1);
    const goal = this.#options.selectedId ? 1 : 0;
    if (this.#highlight !== goal) {
      const step = isCalm ? 1 : ms / (goal ? highlightInMs : highlightOutMs);
      this.#highlight = goal ? Math.min(this.#highlight + step, 1) : Math.max(this.#highlight - step, 0);
      if (!this.#highlight) this.#highlightedId = null;
    }
    if (this.#areLabelsMoving) this.#areLabelsMoving = this.#labels.advance(seconds);
    return !!this.#flight || !!this.#fling || this.#areLabelsMoving || this.#highlight !== goal || (this.#entrance < 1 && this.#cache?.hasBase === true);
  }

  #paint(): void {
    const { camera } = this, context = this.#context, ratio = this.#pixelRatio, palette = palettes[this.#options.theme], { width, height } = this.#canvas;
    const { x, y } = camera.translation, zoom = camera.zoom * ratio, { wild } = palette.surfaces;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = css(wild);
    context.fillRect(0, 0, width, height);
    this.#cache?.paint(context, camera.view, zoom, x * ratio, y * ratio);
    if (this.#highlight > 0) {
      const t = easeOut(this.#highlight);
      context.fillStyle = css(fade(palette.veil, palette.veil[3] * t));
      context.fillRect(0, 0, width, height);
      if (this.#highlightedId) this.#paintObject(this.#highlightedId, t, zoom, x * ratio, y * ratio);
    }
    const shown = easeOut(Math.min(this.#entrance / 0.55, 1));
    if (shown < 1) {
      context.fillStyle = css(fade(wild, 1 - shown));
      context.fillRect(0, 0, width, height);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const labels = easeOut(Math.max(this.#entrance - 0.55, 0) / 0.45);
    if (this.#options.showLabels && labels > 0) this.#labels.paint(camera, this.#options.selectedId, labels);
    this.#mark(shown);
  }

  #paintObject(id: string, t: number, zoom: number, dx: number, dy: number): void {
    const context = this.#context, palette = palettes[this.#options.theme], ratio = this.#pixelRatio;
    if (this.#object?.id !== id) this.#object = { id, artist: new ObjectArtist(this.#scene, palette, id) };
    const object = this.#object!, { artist } = object, line = 4 * ratio;
    // В полёте свечение готовится сразу под точку назначения, во время щипка — когда пальцы остановились
    const goal = (this.#flight?.to.zoom ?? this.camera.zoom) * ratio, isStale = !object.glow || Math.abs(Math.log(goal / object.glow.zoom)) > 0.05;
    if (isStale && (!object.glow || this.#flight || this.#isSettled)) object.glow = artist.glow(this.#scene.boundsOfObject(id), goal, line, 18 * ratio, css(fade(palette.accent, 0.55)));
    context.save();
    context.setTransform(zoom, 0, 0, zoom, dx, dy);
    // Обводка рисуется под объектом: внутренние линии контуров он закрывает сам, снаружи остаётся общий силуэт
    context.lineJoin = 'round';
    context.lineWidth = line / zoom;
    context.strokeStyle = css(fade(palette.accent, t));
    const { image, area } = object.glow!;
    context.globalAlpha = t * t;
    context.drawImage(image, area.left, area.top, widthOf(area), heightOf(area));
    context.globalAlpha = 1;
    context.stroke(artist.outline);
    artist.draw(context);
    context.restore();
  }

  // ——— Моменты открытия: три разных показателя, см. docs/engineering/performance.md ———

  readonly #marks = new Set<string>();
  #mark(shown: number): void {
    const mark = (name: string, isReached: boolean): void => {
      if (!isReached || this.#marks.has(name)) return;
      this.#marks.add(name);
      performance.mark(name);
    };
    mark('map:first-image', shown >= 0.5);
    mark('map:interactive', shown >= 0.5);
    mark('map:sharp', this.#cache?.isSharp === true && shown === 1);
  }
}
