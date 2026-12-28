import test from 'node:test';
import assert from 'node:assert/strict';
import { axisMax, defaultFilter, filterError } from '../src/features/dashboard/statistics.ts';

test('ось делится на четыре целых деления и не ниже наибольшего значения', () => {
  assert.deepEqual([[], [0], [4], [5], [17], [41], [160], [1001]].map(axisMax), [4, 4, 4, 8, 20, 80, 200, 2000]);
});
test('период по умолчанию — 28 дней, проверка совпадает с сервером', () => {
  const filter = defaultFilter('2026-12-28');
  assert.deepEqual([filter.from, filter.to], ['2026-12-01', '2026-12-28']);
  assert.equal(filterError(filter), undefined);
  assert.equal(filterError({ ...filter, from: '2026-12-29' }), 'stats.badPeriod');
  assert.equal(filterError({ ...filter, from: '' }), 'stats.badPeriod');
  assert.equal(filterError({ ...filter, from: '2025-12-28' }), undefined);
  assert.equal(filterError({ ...filter, from: '2025-12-27' }), 'stats.longPeriod');
});
