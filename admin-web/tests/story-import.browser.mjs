// Run after npm run build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openPanel } from './support/panel.mjs';

const rows = [
  { row: 2, title: 'Каникулы', status: 'new', errors: [] },
  { row: 3, title: 'Кубок домов', status: 'duplicate', errors: [] },
];
const broken = { row: 4, title: '', status: 'error',
  errors: [{ column: 'Заголовок', code: 'required' }, { column: 'Картинка (https)', code: 'url' }] };

function open(t, previewRows) {
  return openPanel(t, { section: 'stories', api: (method, url) => {
    if (url === '/api/stories/import/preview') {
      const count = status => previewRows.filter(row => row.status === status).length;
      return { data: { rows: previewRows,
        summary: { new: count('new'), duplicate: count('duplicate'), error: count('error') } } };
    }
    if (url === '/api/stories/import') return { status: 201, data: { created: 1, skipped: 1 } };
    return undefined;
  } });
}

async function choose(t, panel) {
  const dir = mkdtempSync(path.join(tmpdir(), 'story-import-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'stories.xlsx');
  writeFileSync(file, 'xlsx');
  await panel.visible('Создать историю');
  await panel.page.evaluate(() =>
    [...document.querySelectorAll('button')].find(b => b.innerText.includes('Импорт из Excel')).click());
  const input = await panel.page.waitForSelector('dialog input[type=file]');
  await input.uploadFile(file);
}

const press = (page, label) => page.evaluate(label =>
  [...document.querySelectorAll('dialog button')].find(b => b.innerText.trim() === label).click(), label);

test('BE-279 the file is previewed first and added only after confirmation', async t => {
  const panel = await open(t, rows);
  await choose(t, panel);
  await panel.visible('Добавится: 1');
  await panel.visible('Уже есть — пропустим');
  assert.equal(panel.calls.filter(c => c.method === 'POST').length, 1);

  await press(panel.page, 'Добавить 1');
  await panel.visible('Добавлено историй: 1. Пропущено как уже существующие: 1.');
  assert.equal(panel.calls.filter(c => c.method === 'POST').length, 2);
});

test('BE-279 row errors are explained and nothing can be confirmed', async t => {
  const panel = await open(t, [...rows, broken]);
  await choose(t, panel);
  await panel.visible('Заголовок: обязательное поле');
  await panel.visible('Картинка (https): нужна ссылка https://');
  const disabled = await panel.page.evaluate(() =>
    [...document.querySelectorAll('dialog button')].find(b => b.innerText.startsWith('Добавить')).disabled);
  assert.equal(disabled, true);
});
