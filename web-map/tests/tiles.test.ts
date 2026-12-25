import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rect } from '../src/geometry/geometry.ts';
import { TileCache } from '../src/rendering/tile-cache.ts';
import { nameOf, scaleOf, TileGrid } from '../src/rendering/tile-grid.ts';
import type { TileRequest } from '../src/rendering/tile-renderer.ts';
import type { TileImage } from '../src/rendering/tile-source.ts';

const world = rect(-400, -300, 400, 300), look = { yaw: 0, theme: 'light', pixelRatio: 2 } as const;
const settle = async (): Promise<void> => { for (let i = 0; i < 400; i++) await Promise.resolve(); };

/** Рисовальщик, который отвечает сразу и помнит заказы и закрытые картинки. */
function fakeSource(fail = (_: TileRequest): boolean => false) {
  const asked: string[] = [], alive = new Set<string>();
  return {
    asked, alive, close() {},
    async render(request: TileRequest): Promise<TileImage> {
      const name = nameOf(request.key);
      asked.push(name);
      if (fail(request)) throw Error('не нарисовалось');
      alive.add(name);
      return { close: () => alive.delete(name) } as unknown as ImageBitmap;
    },
  };
}

test('тайлы одного уровня покрывают область без щелей и начинаются с середины', () => {
  const grid = new TileGrid(world, 2), view = rect(-50, -40, 70, 60), keys = grid.keys(6, view), areas = keys.map(k => grid.areaOf(k));
  const side = grid.side / scaleOf(6);
  assert.ok(areas.every(a => Math.abs(a.right - a.left - side) < 1e-9));
  assert.equal(new Set(keys.map(nameOf)).size, keys.length);
  assert.ok(Math.min(...areas.map(a => a.left)) <= view.left && Math.max(...areas.map(a => a.right)) >= view.right);
  const first = areas[0]!;
  assert.ok(first.left <= 10 + side && first.right >= 10 - side);
});

test('за краем территории тайлов нет', () => {
  assert.deepEqual(new TileGrid(world, 2).keys(4, rect(1000, 1000, 1100, 1100)), []);
});

test('чёткость растёт с приближением, но ограничена размером картинки', () => {
  const grid = new TileGrid(world, 2), view = rect(0, 0, 200, 125);
  assert.ok(grid.levelFor(6, view, 7e6) > grid.levelFor(3, view, 7e6));
  assert.ok(scaleOf(grid.levelFor(100, view, 7e6)) ** 2 * 200 * 125 <= 7e6);
});

test('сначала готовится вся территория, потом экран в полной чёткости', async () => {
  const source = fakeSource(), cache = new TileCache(world, look, source, () => {});
  cache.aim(rect(-60, -40, 60, 40), 8);
  assert.equal(cache.isSharp, false);
  await settle();
  assert.ok(cache.hasBase && cache.isSharp);
  assert.ok(source.asked[0]!.startsWith(`${cache.grid.base}/`));
});

test('память ограничена, вытесненные картинки закрываются', async () => {
  const source = fakeSource(), cache = new TileCache(world, look, source, () => {});
  for (let x = -350; x <= 350; x += 25) { cache.aim(rect(x, -40, x + 100, 40), 12); await settle(); }
  assert.ok(cache.isSharp);
  assert.ok(cache.bytes <= 72 << 20, `${cache.bytes >> 20} МБ`);
  assert.ok(source.asked.length > source.alive.size);
  cache.close();
  assert.equal(source.alive.size, 0);
});

/** Холст, который помнит, сколько тайлов на нём нарисовали. */
const fakeCanvas = () => { const drawn: unknown[] = []; return { drawn, drawImage: (...a: unknown[]) => { drawn.push(a[0]); } }; };

test('рисуются только уровни, без которых видны дыры', async () => {
  const cache = new TileCache(world, look, fakeSource(), () => {}), near = rect(-60, -40, 60, 40);
  cache.aim(near, 8);
  await settle();
  const canvas = fakeCanvas(), context = canvas as unknown as CanvasRenderingContext2D;
  cache.paint(context, near, 16, 0, 0);
  assert.equal(canvas.drawn.length, cache.grid.keys(cache.grid.levelFor(8, near, 7e6), near).length);
  canvas.drawn.length = 0;
  // Отъехали: чёткий уровень закрывает только середину, под ним нужен грубый
  cache.paint(context, world, 2, 0, 0);
  assert.ok(canvas.drawn.length > cache.grid.keys(cache.grid.base, world).length);
});

test('в движении тайлы заказываются по одному, в покое — по два', () => {
  for (const [isSettled, orders] of [[false, 1], [true, 2]] as const) {
    let asked = 0;
    new TileCache(world, look, { render: () => { asked++; return new Promise(() => {}); }, close() {} }, () => {}).aim(world, 1, isSettled);
    assert.equal(asked, orders);
  }
});

test('в движении запас по краям не готовится, в покое — один раз', async () => {
  const source = fakeSource(), cache = new TileCache(world, look, source, () => {}), view = rect(-60, -40, 60, 40);
  cache.aim(view, 8, false);
  await settle();
  const visible = source.asked.length;
  assert.ok(cache.isSharp);
  cache.aim(view, 8, true);
  await settle();
  const withMargin = source.asked.length;
  assert.ok(withMargin > visible);
  for (let i = 0; i < 3; i++) { cache.aim(view, 8, true); await settle(); }
  assert.equal(source.asked.length, withMargin);
});

test('дыра в общей картинке не выдаётся за готовую карту', async () => {
  let updates = 0;
  const cache = new TileCache(world, look, fakeSource(() => true), () => { updates++; });
  cache.aim(world, 1);
  await settle();
  assert.equal(cache.hasHoles, true);
  assert.ok(updates > 0, 'страница узнала о сбое');
});

test('несостоявшийся тайл не запрашивается бесконечно и не мешает остальным', async () => {
  let first = true;
  const source = fakeSource(() => { const isFirst = first; first = false; return isFirst; }), cache = new TileCache(world, look, source, () => {});
  cache.aim(world, 1);
  await settle();
  assert.equal(new Set(source.asked).size, source.asked.length);
  assert.ok(cache.isSharp);
});
