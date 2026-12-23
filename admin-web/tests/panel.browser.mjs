// Run after npm run build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPanel, STUDENTS } from './support/panel.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('AW-30 dashboard shows measured numbers and says where there is no data', async t => {
  const { text, visible } = await openPanel(t);
  await visible('Активных сегодня');
  const shown = await text();
  assert.match(shown, /310/);
  assert.match(shown, /23,2 %/);
  assert.match(shown, /94,1 %/);
  assert.match(shown, /нет данных/);
  assert.doesNotMatch(shown, /88%|74%|Заказы столовой|Расчётные/);
});
