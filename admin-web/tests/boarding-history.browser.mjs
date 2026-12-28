// Run after npm run build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPanel } from './support/panel.mjs';

test('BE-285 staff marks a departure in the roster and reads the history with a class filter', async t => {
  const sent = [];
  const queries = [];
  let departure;
  const panel = await openPanel(t, { section: 'boarding', api: (method, url, body, full) => {
    if (url === '/api/boarding/admin/roster') {
      return { data: [{ studentId: 's1', studentName: 'Волков Артем', groupName: '10-А', status: 'PRESENT',
        hasActiveLeave: false, departure }] };
    }
    if (url === '/api/boarding/admin/leave-requests') return { data: [] };
    if (url === '/api/boarding/admin/departures' && method === 'POST') {
      sent.push(typeof body === 'string' ? JSON.parse(body) : body);
      departure = { departed: true, markedAt: '2026-10-23T14:05:00Z', markedByName: 'Петрова Ольга' };
      return { status: 201, data: {} };
    }
    if (url === '/api/boarding/admin/departures') {
      queries.push(Object.fromEntries(full.searchParams));
      return { data: { truncated: false, items: [{ id: 'd1', studentId: 's1', studentName: 'Волков Артем',
        groupName: '10-А', departed: true, markedByName: 'Петрова Ольга', markedAt: '2026-10-23T14:05:00Z' }] } };
    }
    return undefined;
  } });

  await panel.visible('Не отмечен');
  await panel.click('Уехал');
  await panel.visible('17:05 · Петрова Ольга');
  assert.deepEqual(sent, [{ studentId: 's1', departed: true }]);

  await panel.click('История отъездов');
  await panel.visible('23.10.2026, 17:05');
  await panel.page.select('select', '10-А');
  await panel.visible('23.10.2026, 17:05');
  await panel.page.waitForFunction(() => !document.body.innerText.includes('Загрузка…'));
  assert.equal(queries.at(-1).group, '10-А');
  assert.match(queries.at(-1).from, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(panel.errors, []);
});
