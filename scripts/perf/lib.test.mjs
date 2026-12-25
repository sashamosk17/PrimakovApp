import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compare, deviceMetrics, missingMetrics, parseMeminfo, webReport } from './lib.mjs';

test('видеопамять и буферы экрана не путаются', () => {
  const m = parseMeminfo('  Native Heap   102400   1\n   EGL mtrack   204800  2\n    GL mtrack   512000   3\n      Unknown    10240\n           TOTAL PSS:   1024000   TOTAL RSS:   2048000');
  assert.deepEqual(m, { pss: 1000, rss: 2000, gl: 500, egl: 200, native: 100, unknown: 10 });
});

test('рост сверх допуска — провал, старое превышение цели — нет', () => {
  const budget = { a: { baseline: 100, target: 50, tolerance: .1 }, b: { baseline: 100, target: 120, tolerance: .1 }, zero: { baseline: 0, target: 0, tolerance: 0 } };
  const status = values => compare(values, budget).map(c => c.status);
  assert.deepEqual(status({ a: 109, b: 109, zero: 0 }), ['over target', 'ok', 'ok']);
  assert.deepEqual(status({ a: 111, b: 111, zero: 1 }), ['FAIL', 'FAIL', 'FAIL']);
  assert.equal(compare({ b: 80 }, budget)[0].canTighten, true);
});

test('из прогонов берётся худший', () => {
  const run = (mode, rasterMax, pss) => ({ mode, coldStartMs: 400, steps: [{ step: 'open', actionMs: 600, rasterMax, memory: { pss }, peak: { pss: pss + 5 } }] });
  const m = deviceMetrics([run('frames', 12, 0), run('frames', 20, 0), run('memory', 90, 500)]);
  assert.equal(m.mapRasterMaxMs, 20);
  assert.equal(m.mapMemoryMb, 500);
  assert.equal(m.mapPeakMemoryMb, 505);
});

test('неполные данные — ошибка, а не «ok»', () => {
  const dir = mkdtempSync(join(tmpdir(), 'perf-'));
  writeFileSync(join(dir, 'main.dart.js'), 'x');
  assert.throws(() => webReport(dir), /canvaskit/);
  assert.throws(() => deviceMetrics([{ mode: 'memory', problem: 'crash', steps: [] }]), /crash/);
  assert.throws(() => deviceMetrics([{ mode: 'memory', problem: null, steps: [] }]), /нет шагов/);
});

test('показатель, которого в прогоне не оказалось, не считается успехом', () => {
  const budget = JSON.parse(readFileSync(new URL('./budget.json', import.meta.url), 'utf8'));
  const open = { step: 'open', uiP50: 1, uiP95: 1, uiP99: 1, uiMax: 1, rasterP50: 1, rasterP95: 1, rasterP99: 1, rasterMax: 1, firstImageMs: 1, interactiveMs: 1, sharpMs: 1 };
  const lost = step => { const runs = [{ mode: 'frames', coldStartMs: 400, steps: [step] }]; return missingMetrics(deviceMetrics(runs), budget, runs); };
  assert.deepEqual(lost(open), []);
  assert.deepEqual(lost({ ...open, sharpMs: undefined }), ['mapSharpMs']);
  assert.ok(lost({ ...open, rasterP99: 0 }).includes('mapRasterP99Ms'), 'ноль — это пропавшие кадры');
  const memory = [{ mode: 'memory', coldStartMs: 400, steps: [{ step: 'open', memory: { pss: 1 }, peak: { pss: 1 } }] }];
  assert.deepEqual(missingMetrics(deviceMetrics(memory), budget, memory), ['indoorMemoryMb']);
});

test('после карты памяти стало меньше — это ноль, а не пропуск', () => {
  const steps = [['blank', 100], ['canteenClosed', 200], ['mapClosed', 190]].map(([step, pss]) => ({ step, memory: { pss }, peak: { pss } }));
  assert.equal(deviceMetrics([{ scenario: 'app', mode: 'memory', steps }]).retainedAfterMapMb, 0);
});

test('память считается и от пустой страницы, и от «Главной»', () => {
  const at = { blank: 260, home: 320, services: 400, homeAgain: 390, canteenClosed: 400, map: 600, mapClosed: 430, blankAgain: 440 };
  const steps = Object.entries(at).map(([step, pss]) => ({ step, memory: { pss }, peak: { pss: pss + 20 } }));
  const m = deviceMetrics([{ scenario: 'app', mode: 'memory', steps }]);
  assert.equal(m.homeOverBlankMb, 60);
  assert.equal(m.servicesOverBlankMb, 140);
  assert.equal(m.mapOverBlankMb, 340);
  assert.equal(m.mapOverHomeMb, 210, 'от «Главной» перед открытием карты, а не от первой');
  assert.equal(m.retainedAfterMapMb, 30);
  assert.equal(m.appPeakOverBlankMb, 360);
  assert.equal(m.mapMemoryMb, undefined, 'сценарии не смешиваются');
});

test('относительная память без пустой страницы — ошибка', () => {
  assert.throws(() => deviceMetrics([{ scenario: 'app', mode: 'memory', steps: [{ step: 'home', memory: { pss: 300 } }] }]), /blank/);
});

test('три момента открытия карты и перцентили не смешиваются', () => {
  const steps = [{ step: 'open', actionMs: 900, firstImageMs: 380, interactiveMs: 390, sharpMs: 410, uiP50: 1, uiP95: 5, uiP99: 9, rasterP50: 4, rasterP95: 8, rasterP99: 12, rasterMax: 20 }];
  const m = deviceMetrics([{ scenario: 'map', mode: 'frames', steps }]);
  assert.deepEqual([m.mapFirstImageMs, m.mapInteractiveMs, m.mapSharpMs], [380, 390, 410]);
  assert.deepEqual([m.mapRasterP50Ms, m.mapRasterP95Ms, m.mapRasterP99Ms, m.mapUiP99Ms], [4, 8, 12, 9]);
  assert.equal(m.mapOpenMs, undefined);
});
