import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeTeachers, ratingsCountLabel } from '../src/features/ratings/summary.ts';
import type { TeacherRating } from '../src/types.ts';

const rating = (teacherId: string, value: number, status?: TeacherRating['status']): TeacherRating =>
  ({ id: teacherId + value + status, teacherId, userId: 'u', value, comment: '', status, createdAt: '2026-03-01' });

test('teacher average and count use published ratings only', () => {
  const ratings = [rating('a', 5, 'APPROVED'), rating('a', 4), rating('a', 1, 'HIDDEN'), rating('a', 1, 'PENDING')];
  assert.deepEqual(summarizeTeachers(ratings), [{ teacherId: 'a', average: 4.5, count: 2 }]);
});
test('a teacher without published ratings has no summary', () => {
  assert.deepEqual(summarizeTeachers([rating('a', 5, 'HIDDEN')]), []);
});
test('teachers with more answers come first', () => {
  const ratings = [rating('a', 5), rating('b', 3), rating('b', 4)];
  assert.deepEqual(summarizeTeachers(ratings).map(s => s.teacherId), ['b', 'a']);
});
test('the answer count is worded in both languages', () => {
  assert.deepEqual([1, 2, 11, 21].map(n => ratingsCountLabel(n, 'ru')),
    ['по 1 оценке', 'по 2 оценкам', 'по 11 оценкам', 'по 21 оценке']);
  assert.deepEqual([1, 2].map(n => ratingsCountLabel(n, 'en')), ['from 1 rating', 'from 2 ratings']);
});
