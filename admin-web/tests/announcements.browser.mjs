// Run after npm run build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPanel } from './support/panel.mjs';

const item = { id: 'a1', title: 'Собрание', content: 'Актовый зал', category: 'Кампус', publishedAt: '2026-01-02',
  audienceRoles: ['TEACHER'], audienceClasses: ['10-А'], expiresOn: '2026-01-05', expired: true,
  titleEn: 'Meeting', contentEn: 'Hall' };

const open = t => openPanel(t, { section: 'announcements', api: (method, path) => {
  if (path === '/api/admin/announcements' && method === 'GET') {
    return { raw: { contentType: 'application/json',
      body: JSON.stringify({ status: 'success', data: [item], classes: ['9Б', '10-А'] }) } };
  }
  if (path === '/api/admin/announcements') return { status: 201, data: {} };
  return undefined;
} });

const tick = (page, root, label) => page.evaluate((root, label) =>
  [...document.querySelectorAll(root + ' label')].find(l => l.innerText.trim() === label).click(), root, label);

test('BE-275 expired announcement stays in the panel, marked, and can be deleted', async t => {
  const { page, text, visible } = await open(t);
  await visible('Собрание');
  const shown = await text();
  assert.match(shown, /Истекло/i);
  assert.match(shown, /Кто видит: Учителя, 10-А · до 05\.01\.2026/);
  assert.ok(await page.$('button[title="Удалить новость"]'));
});

test('BE-275 chosen roles, classes and last day are sent', async t => {
  const { page, calls, visible } = await open(t);
  await visible('Собрание');
  await page.type('form input[type=text]', 'Олимпиада');
  await page.type('form textarea', 'Текст');
  await tick(page, 'form', 'Ученики');
  await tick(page, 'form', '9Б');
  await page.$eval('form input[type=date]', input => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '2999-12-30');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await visible('Увидят: Ученики, 9Б');
  await page.click('form button[type=submit]');
  await visible('успешно опубликовано');
  const sent = calls.find(c => c.method === 'POST').body;
  assert.deepEqual([sent.audienceRoles, sent.audienceClasses, sent.expiresOn], [['STUDENT'], ['9Б'], '2999-12-30']);
});

test('BE-275 editing keeps the audience and can drop the last day', async t => {
  const { page, calls, visible } = await open(t);
  await visible('Собрание');
  await page.click('button[title="Редактировать объявление"]');
  await page.waitForSelector('.fixed form input[type=date]');
  await page.$eval('.fixed form input[type=date]', input => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.click('.fixed form button[type=submit]');
  await visible('успешно обновлено');
  const sent = calls.find(c => c.method === 'PUT').body;
  assert.deepEqual([sent.audienceRoles, sent.audienceClasses, sent.expiresOn], [['TEACHER'], ['10-А'], null]);
});

test('BE-276 English title and text are sent with a new announcement', async t => {
  const { page, calls, visible } = await open(t);
  await visible('Собрание');
  await page.type('form input[name=title]', 'Олимпиада');
  await page.type('form textarea[name=content]', 'Текст');
  await page.type('form input[name=titleEn]', 'Olympiad');
  await page.type('form textarea[name=contentEn]', 'Details');
  await page.click('form button[type=submit]');
  await visible('успешно опубликовано');
  const sent = calls.find(c => c.method === 'POST').body;
  assert.deepEqual([sent.title, sent.content, sent.titleEn, sent.contentEn], ['Олимпиада', 'Текст', 'Olympiad', 'Details']);
});

test('BE-276 editing shows the translation and can erase it', async t => {
  const { page, calls, visible } = await open(t);
  await visible('Собрание');
  await page.click('button[title="Редактировать объявление"]');
  await page.waitForSelector('.fixed input[name=titleEn]');
  assert.equal(await page.$eval('.fixed input[name=titleEn]', input => input.value), 'Meeting');
  await page.$eval('.fixed input[name=titleEn]', input => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.click('.fixed form button[type=submit]');
  await visible('успешно обновлено');
  const sent = calls.find(c => c.method === 'PUT').body;
  assert.deepEqual([sent.titleEn, sent.contentEn], ['', 'Hall']);
});
