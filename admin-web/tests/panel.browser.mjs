// Run after npm run build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

test('AW-31 homework can be changed, cleared and retried when deadlines lag', async t => {
  let attempt = 0;
  const { page, click, calls, visible, text } = await openPanel(t, { section: 'schedule', api: (method, path, body) => {
    if (method !== 'PATCH') return undefined;
    attempt += 1;
    return { data: { id: 'l1', hasHomework: Boolean(body.homeworkDescription), homeworkDescription: body.homeworkDescription,
      deadlines: attempt === 1 ? null : { created: 0, updated: 2, removed: 0 } } };
  } });
  const field = '.glass-modal textarea[name=homework]';
  const patches = () => calls.filter(c => c.method === 'PATCH');
  await visible('Параграф 14');
  await click('Изменить ДЗ');
  await page.waitForSelector(field);
  assert.equal(await page.$eval(field, el => el.value), 'Параграф 14');
  assert.equal(await page.$eval(field, el => el.maxLength), 5000);
  await page.focus(field);
  await page.keyboard.press('End');
  await page.keyboard.type(', № 5');
  await click('Сохранить', '.glass-modal');
  await visible('Дедлайны учеников не обновились');
  await click('Повторить', '.glass-modal');
  await page.waitForSelector(field, { hidden: true });
  assert.deepEqual(patches().map(c => c.body), Array(2).fill({ homeworkDescription: 'Параграф 14, № 5' }));
  assert.ok(patches().every(c => c.path === '/api/admin/schedules/lessons/l1/homework'));
  await click('Изменить ДЗ');
  await page.waitForSelector(field);
  await click('Убрать ДЗ', '.glass-modal');
  await page.waitForSelector(field, { hidden: true });
  assert.deepEqual(patches().at(-1).body, { homeworkDescription: null });
  assert.match(await text(), /Добавить ДЗ/);
});

test('BE-265 story likes: count on the card, names in a dialog, retry after a failure', async t => {
  let attempt = 0;
  const story = { description: 'Описание', viewed: false, viewCount: 5, createdAt: '2026-03-01', expiresAt: '2100-01-01' };
  const { page, click, calls, visible, text } = await openPanel(t, { section: 'stories', api: (method, path) => {
    if (path === '/api/stories') return { data: [{ ...story, id: 'st1', title: 'Концерт', likeCount: 2 }, { ...story, id: 'st2', title: 'Турнир', likeCount: 0 }] };
    if (path === '/api/stories/st2/likes') return { data: [] };
    if (path !== '/api/stories/st1/likes') return undefined;
    attempt += 1;
    return attempt === 1 ? { status: 500 } : { data: [
      { userId: 's1', firstName: 'Анна', lastName: 'Орлова', role: 'STUDENT', groupName: '10-А', likedAt: '2026-03-02T09:00:00Z' },
      { userId: 't1', firstName: 'Пётр', lastName: 'Ильин', role: 'TEACHER', likedAt: '2026-03-01T09:00:00Z' },
    ] };
  } });
  await visible('Лайки: 2');
  assert.equal(calls.filter(c => c.path.endsWith('/likes')).length, 0, 'имена не запрашиваются без нажатия');
  await click('Лайки: 2');
  await page.waitForSelector('dialog [role=alert]');
  await click('Повторить', 'dialog');
  await visible('Орлова Анна');
  assert.match(await text(), /10-А[\s\S]*2 мар\.[\s\S]*12:00[\s\S]*Ильин Пётр[\s\S]*Учитель/);
  await page.keyboard.press('Escape');
  await page.waitForSelector('dialog', { hidden: true });
  await click('Лайки: 0');
  await visible('Лайков пока нет');
});

test('BE-266 story music: add, listen, reject http, remove', async t => {
  const story = { id: 'st1', title: 'Концерт', description: 'Описание', viewed: false, createdAt: '2026-03-01', expiresAt: '2100-01-01' };
  const track = 'https://music.invalid/track.mp3';
  const { page, click, calls, visible, text } = await openPanel(t, { section: 'stories', api: (method, path, body) => {
    if (!path.startsWith('/api/stories')) return undefined;
    if (method === 'PUT') Object.assign(story, body);
    return { data: method === 'GET' ? [{ ...story }] : { ...story } };
  } });
  const field = 'input[placeholder$="track.mp3"]';
  const puts = () => calls.filter(c => c.method === 'PUT');
  const type = async value => {
    await page.$eval(field, el => { el.focus(); el.select(); });
    await page.keyboard.press('Backspace');
    if (value) await page.type(field, value);
  };
  await visible('Концерт');
  assert.doesNotMatch(await text(), /С музыкой/);
  await page.click('[title="Редактировать"]');
  await page.waitForSelector(field);
  assert.equal(await page.$('audio'), null);
  await type('http://music.invalid/track.mp3');
  assert.equal(await page.$('audio'), null);
  await click('Сохранить изменения');
  assert.equal(await page.$eval(field, el => el.validity.patternMismatch), true);
  assert.equal(puts().length, 0);
  await type(track);
  assert.equal(await page.$eval('audio', el => el.src), track);
  await page.$eval('audio', el => { el.play().catch(() => {}); });
  await page.waitForSelector('form [role=alert]');
  await click('Сохранить изменения');
  await visible('С музыкой');
  assert.equal(puts()[0].body.musicUrl, track);
  await page.click('[title="Редактировать"]');
  await page.waitForSelector(field);
  assert.equal(await page.$eval(field, el => el.value), track);
  await type('');
  await click('Сохранить изменения');
  await page.waitForSelector(field, { hidden: true });
  assert.equal(puts()[1].body.musicUrl, '');
  await page.waitForFunction(() => !document.body.innerText.includes('С музыкой'));
});

test('BE-268 story music: upload a file, show the failure, save the returned link', async t => {
  const story = { id: 'st1', title: 'Концерт', description: 'Описание', viewed: false, createdAt: '2026-03-01', expiresAt: '2100-01-01' };
  const track = 'https://school.invalid/media/stories/a.mp3';
  const dir = await mkdtemp(join(tmpdir(), 'music-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'ball.mp3'), big = join(dir, 'big.mp3');
  await writeFile(file, 'ID3 audio');
  await writeFile(big, Buffer.alloc(10 * 1024 * 1024 + 1));
  let fail = true;
  const { page, click, calls, visible } = await openPanel(t, { section: 'stories', api: (method, path, body) => {
    if (path === '/api/stories/music') {
      if (fail) { fail = false; return { status: 507 }; }
      return { status: 201, data: { url: track } };
    }
    if (!path.startsWith('/api/stories')) return undefined;
    if (method === 'PUT') Object.assign(story, body);
    return { data: method === 'GET' ? [{ ...story }] : { ...story } };
  } });
  const uploads = () => calls.filter(c => c.path === '/api/stories/music');
  await visible('Концерт');
  await page.click('[title="Редактировать"]');
  const input = await page.waitForSelector('form input[type=file]');
  await input.uploadFile(big);
  await visible('Файл больше 10 МБ');
  assert.equal(uploads().length, 0);
  await input.uploadFile(file);
  await visible('Не удалось загрузить файл');
  await input.uploadFile(file);
  await page.waitForSelector('audio');
  assert.equal(await page.$eval('audio', el => el.src), track);
  assert.equal(uploads()[1].type, 'application/octet-stream');
  await click('Сохранить изменения');
  await page.waitForSelector('form input[type=file]', { hidden: true });
  assert.equal(calls.find(c => c.method === 'PUT').body.musicUrl, track);
});

test('AW-34 after midnight in Moscow the schedule opens the new day', async t => {
  const { page, click } = await openPanel(t, { section: 'schedule' });
  await page.waitForSelector('input[type=date]');
  await page.evaluate(() => {
    const Real = Date, night = Real.UTC(2026, 8, 7, 23, 30); // 8 сентября, 02:30 по Москве
    window.Date = class extends Real {
      constructor(...args) { super(...(args.length ? args : [night])); }
      static now() { return night; }
    };
  });
  await click('Сегодня');
  await page.waitForFunction(() => document.querySelector('input[type=date]').value === '2026-09-08', { timeout: 5000 });
});

test('BE-270 quotes: retry a failed load, add, edit, delete', async t => {
  let quotes = [{ id: 'q1', text: 'Век живи — век учись.', author: 'Пословица', createdAt: '2026-03-01' }];
  let loads = 0, failSave = true;
  const { page, click, calls, visible, text, errors } = await openPanel(t, { section: 'quotes', api: (method, path, body) => {
    if (!path.startsWith('/api/quotes')) return undefined;
    const id = path.split('/')[3];
    if (method === 'GET') return ++loads === 1 ? { status: 500 } : { data: quotes };
    if (method === 'POST') {
      if (failSave) { failSave = false; return { status: 500 }; }
      quotes = [...quotes, { id: 'q2', ...body, createdAt: '2026-03-02' }];
    }
    if (method === 'PUT') quotes = quotes.map(q => q.id === id ? { ...q, ...body } : q);
    if (method === 'DELETE') quotes = quotes.filter(q => q.id !== id);
    return { data: {} };
  } });
  page.on('dialog', dialog => void dialog.accept());
  const sent = method => calls.filter(c => c.method === method && c.path.startsWith('/api/quotes'));
  const fill = async (selector, value) => {
    await page.click(selector, { count: 3 });
    await page.keyboard.press('Backspace');
    if (value) await page.type(selector, value);
  };

  await page.waitForSelector('main [role=alert]');
  await click('Повторить', 'main');
  await visible('Век живи — век учись.');
  assert.match(await text(), /Цитат в списке: 1/);

  await click('Добавить цитату');
  await page.waitForSelector('dialog textarea');
  await page.type('dialog textarea', '  Глаза боятся, а руки делают. ');
  await page.click('dialog button[type=submit]');
  await page.waitForSelector('dialog [role=alert]');
  await page.click('dialog button[type=submit]');
  await page.waitForSelector('dialog', { hidden: true });
  await visible('Глаза боятся, а руки делают.');
  assert.deepEqual(sent('POST').at(-1).body, { text: 'Глаза боятся, а руки делают.', textEn: '', author: '', authorEn: '' });

  await click('Изменить цитату: Век живи — век учись.');
  await page.waitForSelector('dialog textarea');
  assert.equal(await page.$eval('dialog input', el => el.value), 'Пословица');
  await fill('dialog input', '');
  await page.type('dialog textarea[lang=en]', 'Live and learn.');
  await page.click('dialog button[type=submit]');
  await page.waitForSelector('dialog', { hidden: true });
  assert.deepEqual([sent('PUT')[0].path, sent('PUT')[0].body], ['/api/quotes/q1', { text: 'Век живи — век учись.', textEn: 'Live and learn.', author: '', authorEn: '' }]);
  await visible('EN · Live and learn.');
  await visible('Нет перевода на английский');

  await click('Удалить цитату: Век живи — век учись.');
  await page.waitForFunction(() => !document.body.innerText.includes('Век живи'));
  assert.equal(sent('DELETE')[0].path, '/api/quotes/q1');
  assert.deepEqual(errors, []);
});

test('BE-270 quotes: a quote deleted by someone else leaves the list', async t => {
  let quotes = [{ id: 'q1', text: 'Уже удалена', author: null, createdAt: '2026-03-01' }];
  const { page, click, visible } = await openPanel(t, { section: 'quotes', api: (method, path) => {
    if (!path.startsWith('/api/quotes')) return undefined;
    if (method !== 'DELETE') return { data: quotes };
    quotes = [];
    return { status: 404 };
  } });
  page.on('dialog', dialog => void dialog.accept());
  await visible('Уже удалена');
  await click('Удалить цитату: Уже удалена');
  await visible('Список пуст');
});

test('BE-270 quotes: empty list says what the app shows', async t => {
  const { visible } = await openPanel(t, { section: 'quotes', lang: 'en', width: 360 });
  await visible('The list is empty');
});
