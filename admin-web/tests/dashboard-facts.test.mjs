import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('dashboard has no fixed counts for boarding, stories or substitutions', () => {
  const view = readFileSync(new URL('../src/features/dashboard/DashboardView.tsx', import.meta.url), 'utf8');
  assert.equal(view.match(/142\/142|2 подтвержденные замены|4 активных сторис/), null);
});
