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

test('AW-28 boarding flag is offered for a student only and is sent', async t => {
  const { page, click, calls, visible } = await openPanel(t, { section: 'users',
    api: (method, path) => method === 'POST' && path === '/api/admin/users'
      ? { status: 201, data: { user: { email: 'n@example.org' }, temporaryPassword: 'Temp-1' } } : undefined });
  await visible('Фамилияs1');
  await click('Добавить пользователя');
  const box = 'dialog input[type=checkbox]';
  await page.waitForSelector(box);
  await page.select('dialog select', 'TEACHER');
  assert.equal(await page.$(box), null);
  await page.select('dialog select', 'STUDENT');
  await page.click(box);
  const [first, last] = await page.$$('dialog input[type=text]');
  await first.type('Анна');
  await last.type('Петрова');
  await page.type('dialog input[type=email]', 'n@example.org');
  await page.click('dialog button[type=submit]');
  await visible('Temp-1');
  assert.equal(calls.find(c => c.method === 'POST').body.isBoarding, true);
});

test('AW-28 edit form reads the boarding flag and drops it for another role', async t => {
  const { page, calls, visible } = await openPanel(t, { section: 'users' });
  await visible('Фамилияs1');
  const edit = '.glass-modal input[name=isBoarding]';
  const open = async index => {
    await page.waitForFunction(i => document.querySelectorAll('button[title="Редактировать"]')[i], {}, index);
    await page.evaluate(i => document.querySelectorAll('button[title="Редактировать"]')[i].click(), index);
    await page.waitForSelector('.glass-modal form');
  };
  const save = async () => {
    await page.click('.glass-modal button[type=submit]');
    await page.waitForSelector('.glass-modal form', { hidden: true });
    return calls.filter(c => c.method === 'PATCH').at(-1).body;
  };
  await open(0);
  assert.equal(await page.$eval(edit, el => el.checked), true);
  await page.click(edit);
  assert.equal((await save()).isBoarding, false);
  await open(2);
  assert.equal(await page.$(edit), null);
  assert.ok(!('isBoarding' in (await save())));
});
