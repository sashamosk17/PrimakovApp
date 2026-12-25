import { length, point, scale, sub, type Point } from '../geometry/geometry.ts';

export interface GestureHandlers {
  /** Палец или кнопка коснулись карты: движение по инерции прекращается. */
  onTouch(): void;
  onPan(by: Point): void;
  onZoom(at: Point, factor: number): void;
  onFling(velocity: Point): void;
  onTap(at: Point): void;
  onDoubleTap(at: Point): void;
}

const slop = 8, doubleTapMs = 280, doubleTapReach = 40, flingWindowMs = 90;

/** Касания, мышь, перо, колесо и тачпад — всё через Pointer Events. */
export function listenGestures(element: HTMLElement, handlers: GestureHandlers): () => void {
  const pointers = new Map<number, Point>();
  let start = point(0, 0), hasMoved = false, trail: { at: Point; time: number }[] = [];
  let lastTap: { at: Point; time: number; timer: ReturnType<typeof setTimeout> } | undefined;
  const stop = new AbortController(), options = { signal: stop.signal };

  const at = (e: MouseEvent): Point => { const box = element.getBoundingClientRect(); return point(e.clientX - box.left, e.clientY - box.top); };
  const middle = (): Point => scale([...pointers.values()].reduce((a, b) => point(a.x + b.x, a.y + b.y)), 1 / pointers.size);
  const spread = (): number => { const [a, b] = [...pointers.values()]; return a && b ? length(sub(a, b)) : 0; };

  element.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    element.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, at(e));
    if (pointers.size === 1) { start = at(e); hasMoved = false; } else hasMoved = true;
    trail = [];
    handlers.onTouch();
  }, options);

  element.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const before = middle(), wide = spread();
    pointers.set(e.pointerId, at(e));
    if (!hasMoved && length(sub(at(e), start)) < slop) { pointers.set(e.pointerId, at(e)); return; }
    hasMoved = true;
    dropTap();
    const now = middle();
    if (wide > 0 && spread() > 0) handlers.onZoom(now, spread() / wide);
    handlers.onPan(sub(now, before));
    trail.push({ at: now, time: e.timeStamp });
    trail = trail.filter(t => e.timeStamp - t.time < flingWindowMs);
  }, options);

  const release = (e: PointerEvent): void => {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size) { trail = []; return; }
    if (e.type === 'pointercancel') return;
    if (!hasMoved) return tap(at(e), e.timeStamp);
    const first = trail[0], last = trail.at(-1);
    if (first && last && last.time - first.time > 10 && e.timeStamp - last.time < flingWindowMs) handlers.onFling(scale(sub(last.at, first.at), 1000 / (last.time - first.time)));
  };
  element.addEventListener('pointerup', release, options);
  element.addEventListener('pointercancel', release, options);

  /** Карту повели дальше: выбор объекта посреди движения увёл бы её из-под пальца. */
  const dropTap = (): void => { clearTimeout(lastTap?.timer); lastTap = undefined; };

  /** Одиночное нажатие ждёт, не окажется ли оно двойным: иначе карта улетала бы к объекту посреди двойного. */
  const tap = (p: Point, time: number): void => {
    if (lastTap && time - lastTap.time < doubleTapMs && length(sub(p, lastTap.at)) < doubleTapReach) {
      clearTimeout(lastTap.timer);
      lastTap = undefined;
      handlers.onDoubleTap(p);
      return;
    }
    lastTap = { at: p, time, timer: setTimeout(() => { lastTap = undefined; handlers.onTap(p); }, doubleTapMs) };
  };

  element.addEventListener('wheel', e => {
    e.preventDefault();
    const lines = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    // Щипок на тачпаде приходит колесом с ctrl и мелким шагом
    handlers.onZoom(at(e), Math.exp((-e.deltaY * lines) / (e.ctrlKey ? 100 : 500)));
  }, { ...options, passive: false });

  return () => { dropTap(); stop.abort(); };
}
