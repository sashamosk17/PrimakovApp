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

test('AW-29 avatars are requested with the token, a failure leaves initials', async t => {
  const { page, calls, errors, visible, text } = await openPanel(t, { section: 'users', api: (method, path) => {
    if (path === '/api/admin/users') return { data: { users: [...STUDENTS, { ...STUDENTS[0], id: 's3', lastName: 'Третий' }], total: 3, page: 1, totalPages: 1 } };
    if (path === '/api/users/s1/avatar') return { raw: { status: 200, contentType: 'image/png', body: PNG } };
    if (path === '/api/users/s3/avatar') return { status: 500 };
    return undefined;
  } });
  await visible('Третий');
  await page.waitForSelector('tbody tr:first-child img[src^="blob:"]');
  assert.equal((await page.$$('tbody img')).length, 1);
  const avatars = calls.filter(c => c.path.endsWith('/avatar'));
  assert.deepEqual(avatars.map(c => c.path).sort(), ['/api/users/s1/avatar', '/api/users/s3/avatar']);
  assert.ok(avatars.every(c => c.auth === 'Bearer fixture'));
  assert.doesNotMatch(await text(), /Ошибка сервера/);
  assert.deepEqual(errors, []);
});

test('MES import is offered in the schedule only', async t => {
  const { page, visible, click, text } = await openPanel(t, { section: 'users' });
  await visible('Фамилияs1');
  assert.doesNotMatch(await text(), /Импорт МЭШ/);
  await page.evaluate(() => { location.hash = '#schedule'; });
  await visible('Импорт МЭШ');
  await click('Импорт МЭШ');
  await page.waitForSelector('.glass-modal textarea');
});

test('AW-27 lesson form asks for a teacher instead of sending an empty one', async t => {
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const { page, click, calls, visible } = await openPanel(t, { section: 'dashboard', api: async (method, path, body, url) => {
    if (path === '/api/admin/users' && url.searchParams.get('role') === 'TEACHER') await held;
    return undefined;
  } }).catch(e => { release(); throw e; });
  t.after(() => release());
  await click('Расписание');
  await visible('Добавить урок в этот день');
  await click('Добавить урок в этот день');
  await page.waitForSelector('.glass-modal form');
  const teacher = '.glass-modal select[name=teacherId]';
  assert.equal(await page.$eval(teacher, el => el.value), '');
  await page.click('.glass-modal button[type=submit]');
  assert.equal(calls.filter(c => c.method === 'POST').length, 0);
  release();
  await page.waitForFunction(s => document.querySelector(s).options.length === 3, {}, teacher);
  await page.select(teacher, 't2');
  await page.select('.glass-modal select[name=subject]', 'Физика');
  await page.click('.glass-modal button[type=submit]');
  await page.waitForSelector('.glass-modal form', { hidden: true });
  assert.equal(calls.find(c => c.method === 'POST').body.teacherId, 't2');
});

test('AW-32 a matrix cell adds the lesson to its own class and bell', async t => {
  const { page, click, calls, visible } = await openPanel(t, { section: 'schedule' });
  await visible('Добавить урок в этот день');
  await click('Шахматка дня');
  await page.waitForSelector('[title="Назначить урок в 3 урок для 11-А"]');
  await page.click('[title="Назначить урок в 3 урок для 11-А"]');
  await page.waitForSelector('.glass-modal form');
  await page.select('.glass-modal select[name=teacherId]', 't2');
  await page.select('.glass-modal select[name=subject]', 'Физика');
  const start = await page.$eval('.glass-modal input[type=time]', el => el.value);
  await page.click('.glass-modal button[type=submit]');
  await page.waitForSelector('.glass-modal form', { hidden: true });
  const { body } = calls.find(c => c.method === 'POST');
  assert.equal(body.scheduleId, 'sch-11a');
  assert.equal(body.startTime, start);
  assert.notEqual(start, '08:30');
});
