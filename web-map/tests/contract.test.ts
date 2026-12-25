import assert from 'node:assert/strict';
import test from 'node:test';
import samples from '../contract/samples.json' with { type: 'json' };
import source from '../../flutter/assets/campus/campus_map.json' with { type: 'json' };
import { Camera } from '../src/camera/camera.ts';
import { Campus, type RawCampus } from '../src/data/campus.ts';
import { searchCampus } from '../src/data/search.ts';
import { centerOf, hash01, point, type Point, type Rect } from '../src/geometry/geometry.ts';
import { Projection } from '../src/projection/projection.ts';
import { Scene } from '../src/rendering/scene.ts';

/** Контрольные примеры посчитаны кодом приложения: flutter/test/campus_map/web_contract_test.dart. */
const campus = new Campus(source as unknown as RawCampus);
const close = (actual: readonly number[], expected: readonly number[], what: string): void =>
  expected.forEach((v, i) => assert.ok(Math.abs(actual[i]! - v) < 1e-4, `${what}: ${actual.join()} вместо ${expected.join()}`));
const p = (v: Point): number[] => [v.x, v.y];
const r = (v: Rect): number[] => [v.left, v.top, v.right, v.bottom];

test('«случайные» числа одинаковы: рисунок окон и крон тот же', () => {
  for (const [a, b, v] of samples.hash01) close([hash01(a!, b!)], [v!], 'hash01');
});

test('поиск отвечает так же, как в приложении', () => {
  for (const [query, ids] of Object.entries(samples.search)) assert.deepEqual(searchCampus(campus, query).map(h => h.object.id), ids, query);
});

for (const view of samples.views) {
  const scene = new Scene(campus, new Projection(view.yaw));

  test(`проекция и границы, поворот ${view.yaw}`, () => {
    for (const [x, y, h, sx, sy] of view.project) close(p(scene.projection.project(point(x!, y!), h)), [sx!, sy!], 'проекция');
    const back = scene.projection.unprojectGround(scene.projection.project(point(7, -9)));
    close(p(back), [7, -9], 'обратная проекция');
    close(r(scene.bounds), view.bounds, 'границы');
    close(r(scene.home), view.home, 'общий вид');
  });

  test(`порядок отрисовки, поворот ${view.yaw}`, () => {
    assert.equal(scene.solids.length, view.solids);
    const parts = scene.solids.flatMap((s, i) => (s.type === 'part' ? [[i, s.bounds.left, s.bounds.top, s.walls.length]] : []));
    assert.equal(parts.length, view.parts.length);
    parts.forEach(([at, ...part], i) => {
      const [expectedAt, ...expected] = view.parts[i]!;
      close(part, expected, `здание ${i}`);
      // Сортировка в Dart нестабильна: деревья на одной глубине вправе поменяться местами
      assert.ok(Math.abs(at! - expectedAt!) <= 2, `здание ${i}: место ${at} вместо ${expectedAt}`);
    });
  });

  test(`подписи и выбор объекта, поворот ${view.yaw}`, () => {
    for (const label of scene.labels) {
      const expected = (view.labels as unknown as Record<string, { anchor: number[]; area: number[]; tips: Record<string, number[]> }>)[label.id]!;
      close(p(label.anchor), expected.anchor, label.id);
      close(r(label.area), expected.area, label.id);
      for (const [spot, tip] of Object.entries(expected.tips)) close(p(label.tips[spot as 'above']!), tip, `${label.id} ${spot}`);
    }
    for (const [x, y, id] of view.hits) assert.equal(scene.hitTest(point(x as number, y as number)), id);
    assert.ok(centerOf(scene.bounds));
  });

  test(`камера, поворот ${view.yaw}`, () => {
    const camera = new Camera();
    const [width, height] = view.yaw === 0 ? [390, 844] : [1280, 800];
    camera.configure(width!, height!, scene.bounds, scene.home);
    close([...p(camera.homePose.center), camera.homePose.zoom], view.camera.home, 'общий вид');
    camera.pose = camera.zoomed(point(100, 200), 3);
    close([...p(camera.pose.center), camera.zoom], view.camera.zoomed, 'приближение');
    close(p(camera.toScreen(camera.toScene(point(33, 44)))), [33, 44], 'туда и обратно');
  });
}
