// Run after npm run build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPanel } from './support/panel.mjs';

const EMPTY = {
  options: { groups: ['10-А'], subjects: ['Физика'] },
  requests: { open: 0, overdue: 0, created: 0, completed: 0, averageHours: null, byType: [], byWeek: [{ weekStart: '2026-12-21', created: 0, completed: 0 }] },
  students: { total: 5, active: 0, byDay: [], collectedSince: null }, teachers: [],
};
const stats = page => page.$$eval('[data-stat]', els => els.map(el => el.textContent));

test('BE-297 key numbers, charts with a table twin and keyboard values', async t => {
  const { page, visible, errors } = await openPanel(t);
  await visible('Заявки по неделям');
  assert.deepEqual(await stats(page), ['12', '3', '18,4 ч', '412 из 640']);
  assert.equal(await page.$$eval('[data-point]', els => els.length), 62);
  await page.focus('[role=group][aria-label^="Заявки по неделям"]');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await visible('Неделя с 07.12.2026: создано 42, выполнено 33');
  await page.evaluate(() => document.querySelector('article details summary').click());
  await visible('30.11.2026');
  const text = await page.evaluate(() => document.body.innerText);
  for (const part of ['Константинопольская Александра', 'Ремонт', 'Посещаемость уроков в системе не отмечается']) assert.ok(text.includes(part), part);
  if (process.env.SHOTS) for (const [width, height] of [[1440, 1000], [390, 844]]) {
    await page.setViewport({ width, height });
    await new Promise(resolve => setTimeout(resolve, 500));
    await page.screenshot({ path: `${process.env.SHOTS}/dashboard-${width}.png`, fullPage: true });
  }
  assert.deepEqual(errors, []);
});

test('BE-297 absent data is named, not drawn as zero', async t => {
  const { page, visible } = await openPanel(t, { api: (_m, path) => path === '/api/admin/statistics' ? { data: EMPTY } : undefined });
  await visible('Заходы ещё не записывались');
  assert.deepEqual(await stats(page), ['0', '0', 'нет данных', 'нет данных']);
  await visible('За период заявок не было');
});

test('BE-298 filters go to the server and into both files; a bad period is not sent', async t => {
  const queries = [];
  const { page, visible, click } = await openPanel(t, { api: (_m, path, _b, url) => {
    if (!path.startsWith('/api/admin/statistics')) return undefined;
    queries.push([path, Object.fromEntries(url.searchParams)]);
    return path.endsWith('/export') ? { raw: { status: 200, contentType: 'application/pdf', body: '%PDF-' } } : undefined;
  } });
  await visible('Заявки по неделям');
  const [group, subject] = await page.$$('main select');
  await group.select('10-А');
  await subject.select('Физика');
  await visible('у заявок и заходов предмета нет');
  await page.waitForFunction(() => !document.querySelector('[aria-busy=true]'));
  const last = queries.at(-1)[1];
  assert.equal(last.groupId, '10-А');
  assert.equal(last.subject, 'Физика');
  for (const [label, format] of [['Скачать Excel', 'xlsx'], ['Скачать PDF', 'pdf']]) {
    await click(label);
    await visible(label);
    await page.waitForFunction(() => ![...document.querySelectorAll('button')].some(b => b.innerText.includes('Готовим')));
    assert.deepEqual(queries.at(-1), ['/api/admin/statistics/export', { ...last, format, lang: 'ru' }]);
  }
  const sent = queries.length;
  await page.$eval('input[type=date]', el => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '2999-01-01');
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await visible('Первый день должен быть не позже последнего');
  assert.equal(queries.length, sent);
});

test('BE-297 a failed request shows an error and a retry instead of old numbers', async t => {
  let fails = true;
  const { page, visible, click } = await openPanel(t, { api: (_m, path) => path === '/api/admin/statistics' && fails ? { status: 500 } : undefined });
  await page.waitForSelector('main [role=alert]');
  assert.deepEqual(await stats(page), []);
  fails = false;
  await click('Повторить');
  await visible('Заявки по неделям');
});
