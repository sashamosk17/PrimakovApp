// Run after npm run build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openPanel } from './support/panel.mjs';

test('BE-284 House points are imported after a preview and the standings reload', async t => {
  let points = 0;
  const panel = await openPanel(t, { section: 'houses', api: (method, url) => {
    if (url === '/api/houses/standings') {
      return { data: { standings: [{ house: 'NORTH', totalPoints: points, rank: 1 }], recentTransactions: [] } };
    }
    if (url === '/api/houses/import/preview') {
      return { data: { rows: [{ row: 2, title: 'Север +25 · Олимпиада', status: 'new', errors: [] }],
        summary: { new: 1, duplicate: 0, error: 0 } } };
    }
    if (url === '/api/houses/import') {
      points = 4125;
      return { status: 201, data: { created: 1, skipped: 0 } };
    }
    return undefined;
  } });
  const dir = mkdtempSync(path.join(tmpdir(), 'league-import-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'league.xlsx');
  writeFileSync(file, 'xlsx');

  await panel.click('Импорт из Excel');
  const input = await panel.page.waitForSelector('dialog input[type=file]');
  await input.uploadFile(file);
  await panel.visible('Добавится: 1');
  await panel.click('Добавить 1', 'dialog');
  await panel.visible('Добавлено начислений: 1. Пропущено как уже существующие: 0.');
  await panel.visible('4125');
  assert.deepEqual(panel.errors, []);
});
