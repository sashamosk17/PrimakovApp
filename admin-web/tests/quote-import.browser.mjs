// Run after npm run build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openPanel } from './support/panel.mjs';

test('BE-283 quotes are imported after a preview and the list reloads', async t => {
  let quotes = [];
  const panel = await openPanel(t, { section: 'quotes', api: (method, url) => {
    if (url === '/api/quotes') return { data: quotes };
    if (url === '/api/quotes/import/preview') {
      return { data: { rows: [{ row: 2, title: 'Век живи', status: 'new', errors: [] }],
        summary: { new: 1, duplicate: 0, error: 0 } } };
    }
    if (url === '/api/quotes/import') {
      quotes = [{ id: 'q1', text: 'Век живи', textEn: 'Live and learn', author: null, authorEn: null, createdAt: '2026-03-01' }];
      return { status: 201, data: { created: 1, skipped: 0 } };
    }
    return undefined;
  } });
  const dir = mkdtempSync(path.join(tmpdir(), 'quote-import-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'quotes.xlsx');
  writeFileSync(file, 'xlsx');

  await panel.visible('Список пуст');
  await panel.click('Импорт из Excel');
  const input = await panel.page.waitForSelector('dialog input[type=file]');
  await input.uploadFile(file);
  await panel.visible('Добавится: 1');
  await panel.click('Добавить 1', 'dialog');
  await panel.visible('Добавлено цитат: 1. Пропущено как уже существующие: 0.');
  await panel.visible('EN · Live and learn');
  assert.deepEqual(panel.errors, []);
});
