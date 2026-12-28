// Run after npm run build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPanel } from './support/panel.mjs';

const log = (id, over) => ({ id, userId: 'u1', userName: 'Анна Смирнова', userEmail: 'anna@primakov.school',
  action: 'UPDATE_REQUEST', entity: 'REQUEST', createdAt: '2026-10-23T14:05:00Z', actionText: 'Изменение заявки',
  objectText: 'Заявка «Проектор»: Не включается', changesText: 'статус: выполнена', ...over });

test('BE-288 the activity log reads in words, is filtered on the server and pages on', async t => {
  const queries = [];
  const panel = await openPanel(t, { section: 'audit', api: (method, url, body, full) => {
    if (url === '/api/admin/audit-logs/filters') {
      return { data: { actors: [{ id: 'u1', name: 'Анна Смирнова' }],
        actions: [{ code: 'UPDATE_REQUEST', label: 'Изменение заявки' }] } };
    }
    if (url === '/api/admin/audit-logs') {
      const params = Object.fromEntries(full.searchParams);
      queries.push(params);
      return { data: { total: 2, logs: params.offset === '0'
        ? [log('1')] : [log('2', { objectText: 'Заявка «Wi-Fi»' })] } };
    }
    return undefined;
  } });

  await panel.visible('Заявка «Проектор»: Не включается');
  await panel.visible('23.10.2026, 17:05');
  await panel.visible('Показано: 1 / 2');
  await panel.click('Показать ещё');
  await panel.visible('Заявка «Wi-Fi»');
  assert.equal(queries.at(-1).offset, '1');

  const [userSelect, actionSelect] = await panel.page.$$('select');
  await userSelect.select('u1');
  await actionSelect.select('UPDATE_REQUEST');
  await panel.visible('Показано: 1 / 2');
  assert.equal(queries.at(-1).userId, 'u1');
  assert.equal(queries.at(-1).action, 'UPDATE_REQUEST');
  assert.equal(queries.at(-1).offset, '0');

  const text = await panel.page.evaluate(() => document.querySelector('main').innerText);
  assert.doesNotMatch(text, /UPDATE_REQUEST|statusCode/);
  if (process.env.SHOT) await panel.page.screenshot({ path: process.env.SHOT });
  assert.deepEqual(panel.errors, []);
});
