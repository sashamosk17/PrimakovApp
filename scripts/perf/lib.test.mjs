import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compare, deviceMetrics, parseMeminfo, webReport } from './lib.mjs';

test('видеопамять и буферы экрана не путаются', () => {
  const m = parseMeminfo('  Native Heap   102400   1\n   EGL mtrack   204800  2\n    GL mtrack   512000   3\n      Unknown    10240\n           TOTAL PSS:   1024000   TOTAL RSS: 5');
  assert.deepEqual(m, { pss: 1000, gl: 500, egl: 200, native: 100, unknown: 10 });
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
