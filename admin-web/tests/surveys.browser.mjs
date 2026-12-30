// Run after npm run build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPanel } from './support/panel.mjs';

const questions = [
  { id: 'q1', kind: 'RATING', text: 'Ясность требований', textEn: 'Clear requirements' },
  { id: 'q2', kind: 'TEXT', text: 'Что было полезно?', textEn: null },
];
const survey = (id, status, fields = {}) => ({
  id, title: 'Опрос ' + id, titleEn: null, startsOn: '2026-10-12', endsOn: '2026-10-25', publishedAt: null, forms: 0,
  teacherId: null, teacherName: null, subject: null, groups: [], status, questions, ...fields,
});
const bank = [...questions.map(question => ({ ...question, isDefault: true })), { id: 'q3', kind: 'RATING', text: 'Темп урока', textEn: null, isDefault: false }];
const options = {
  teachers: [
    { id: 't1', name: 'Соколова Анна', subjects: [{ name: 'Алгебра', groups: ['10-А', '10-Б'] }, { name: 'Геометрия', groups: ['10-А'] }] },
    { id: 't2', name: 'Смирнов Олег', subjects: [{ name: 'Физика', groups: ['11-А'] }] },
  ],
  groups: [{ name: '10-А', students: 24 }, { name: '10-Б', students: 22 }, { name: '11-А', students: 3 }],
};
const choices = url => (url.endsWith('/options') ? { data: options } : url.endsWith('/questions') ? { data: bank } : undefined);
const setValue = (page, label, value) => page.evaluate((label, value) => {
  const field = [...document.querySelectorAll('dialog label')].find(l => l.textContent === label).control;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}, label, value);

test('BE-295 a survey about all teachers is sent with the preset questions, both languages and dates', async t => {
  let surveys = [];
  const panel = await openPanel(t, { section: 'surveys', api: (method, url, body) => {
    if (url !== '/api/admin/surveys') return choices(url);
    if (method === 'POST') surveys = [survey('1', 'SCHEDULED', { title: body.title })];
    return { status: method === 'POST' ? 201 : 200, data: surveys };
  } });
  await panel.visible('Опросов пока нет');
  await panel.click('Новый опрос');
  await panel.page.waitForSelector('dialog');
  await panel.visible('Настроить вопросы и даты');
  await panel.click('Все преподаватели класса', 'dialog');
  await panel.click('Настроить вопросы и даты', 'dialog');
  await setValue(panel.page, 'Название', 'Зимний семестр');
  await setValue(panel.page, 'Название на английском', 'Winter term');
  await setValue(panel.page, 'Первый день', '2027-01-11');
  await setValue(panel.page, 'Последний день', '2027-01-24');
  await panel.click('Убрать 2', 'dialog');
  await panel.click('Сохранить', 'dialog');
  await panel.visible('Запланирован');
  const { body } = panel.calls.find(({ method }) => method === 'POST');
  assert.deepEqual([body.title, body.titleEn, body.startsOn, body.endsOn], ['Зимний семестр', 'Winter term', '2027-01-11', '2027-01-24']);
  assert.deepEqual(body.questions.map(({ kind }) => kind), ['RATING']);
  assert.deepEqual([body.teacherId, body.subject, body.groups], [null, null, []]);
  assert.deepEqual(panel.errors, []);
});

test('BE-305 teacher by first letters, subject, send: dates, classes and questions are filled in', async t => {
  let surveys = [];
  const panel = await openPanel(t, { section: 'surveys', api: (method, url, body) => {
    if (url !== '/api/admin/surveys') return choices(url);
    if (method === 'POST') surveys = [survey('1', 'OPEN', { ...body, teacherName: 'Соколова Анна' })];
    return { status: method === 'POST' ? 201 : 200, data: surveys };
  } });
  await panel.click('Новый опрос');
  await panel.page.waitForSelector('dialog [role=combobox]');
  assert.ok(await panel.page.$eval('dialog [type=submit]', button => button.disabled));
  await panel.page.type('dialog [role=combobox]', 'сок');
  assert.deepEqual(await panel.page.$$eval('dialog [role=option]', items => items.map(i => i.innerText.split('\n')[0])), ['Соколова Анна']);
  await panel.page.keyboard.press('Enter');
  await panel.page.select('dialog select', 'Алгебра');
  await panel.visible('Учеников: 46');
  await panel.click('Отправить', 'dialog');
  await panel.visible('Кому виден: 10-А, 10-Б');
  assert.match(await panel.page.$eval('main li', row => row.innerText), /Соколова Анна[^]*Алгебра/);
  const { body } = panel.calls.find(({ method }) => method === 'POST');
  assert.deepEqual([body.teacherId, body.subject, body.groups, body.title], ['t1', 'Алгебра', ['10-А', '10-Б'], 'Оценка преподавания']);
  assert.equal((new Date(body.endsOn) - new Date(body.startsOn)) / 86400000, 14);
  assert.deepEqual(body.questions.map(({ text }) => text), ['Ясность требований', 'Что было полезно?']);
  assert.deepEqual(panel.errors, []);
});

test('BE-305 a single subject is chosen at once, a class can be removed, Escape closes only the list', async t => {
  const panel = await openPanel(t, { section: 'surveys', width: 390, height: 800, api: (_method, url) => choices(url) });
  await panel.click('Новый опрос');
  await panel.page.waitForSelector('dialog [role=combobox]');
  await panel.page.keyboard.press('Escape');
  assert.equal(await panel.page.$eval('dialog [role=combobox]', input => input.getAttribute('aria-expanded')), 'false');
  await panel.page.type('dialog [role=combobox]', 'ол');
  await panel.page.click('dialog [role=option]');
  await panel.visible('Учеников: 3. Меньше пяти');
  assert.equal(await panel.page.$eval('dialog [type=submit]', button => button.disabled), false);
  await panel.click('11-А', 'dialog');
  assert.ok(await panel.page.$eval('dialog [type=submit]', button => button.disabled));
  assert.ok(await panel.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(panel.errors, []);
});

test('BE-305 the pool: a question is added, changed and removed', async t => {
  let pool = [bank[0]];
  const panel = await openPanel(t, { section: 'surveys', api: (method, url, body) => {
    if (!url.includes('/questions')) return undefined;
    if (method === 'POST') pool = [...pool, { ...body, id: 'new' }];
    if (method === 'PUT') pool = pool.map(question => (url.endsWith(question.id) ? { ...body, id: question.id } : question));
    if (method === 'DELETE') pool = pool.filter(({ id }) => !url.endsWith(id));
    return { data: pool };
  } });
  panel.page.on('dialog', dialog => void dialog.accept());
  await panel.click('Вопросы', 'main');
  await panel.visible('Ясность требований');
  await panel.click('Новый вопрос', 'dialog');
  await setValue(panel.page, 'Вопрос', 'Темп урока');
  await panel.click('Сохранить', 'dialog');
  await panel.visible('Темп урока');
  await panel.click('Изменить', 'dialog');
  await panel.page.click('dialog [type=checkbox]');
  await panel.click('Сохранить', 'dialog');
  await panel.page.waitForFunction(() => document.querySelector('dialog li')?.innerText.includes('в заготовке') === false);
  await panel.click('Убрать', 'dialog');
  await panel.page.waitForFunction(() => document.querySelectorAll('dialog li').length === 1);
  assert.deepEqual(pool, [{ kind: 'RATING', text: 'Темп урока', textEn: null, isDefault: true, id: 'new' }]);
  assert.deepEqual(panel.errors, []);
});

test('BE-295 only a scheduled survey can be edited and only a closed one has results', async t => {
  const panel = await openPanel(t, { section: 'surveys', api: (_method, url) => url === '/api/admin/surveys'
    ? { data: [survey('1', 'SCHEDULED'), survey('2', 'OPEN', { forms: 7 }), survey('3', 'CLOSED')] } : undefined });
  await panel.visible('анкет: 7');
  const buttons = await panel.page.$$eval('main li', rows => rows.map(row => [...row.querySelectorAll('button')].map(b => b.innerText)));
  assert.deepEqual(buttons, [['Изменить', 'Удалить'], ['Удалить'], ['Результаты', 'Удалить']]);
});

test('BE-296 results: withheld teacher, hidden comment, release to teachers', async t => {
  let hidden = false, publishedAt = null;
  const panel = await openPanel(t, { section: 'surveys', api: (method, url, body) => {
    if (url === '/api/admin/surveys') return { data: [survey('3', 'CLOSED', { forms: 27, publishedAt })] };
    if (method === 'PATCH') { hidden = body.isHidden; return { data: {} }; }
    if (url.endsWith('/publish')) { publishedAt = '2026-10-26T09:00:00Z'; return { data: {} }; }
    if (!url.endsWith('/results')) return undefined;
    return { data: { ...survey('3', 'CLOSED', { publishedAt }), teachers: [
      { teacherId: 't1', teacherName: 'Соколова Анна', forms: 24, isWithheld: false,
        questions: [{ id: 'q1', text: 'Ясность требований', textEn: null, average: 4.625, rated: 22, unsure: 2 }],
        comments: [{ id: 'c1', questionId: 'q2', text: '<b>Разбор ошибок</b>', isHidden: hidden }] },
      { teacherId: 't2', teacherName: 'Смирнов Олег', forms: 3, isWithheld: true, questions: [], comments: [] },
    ] } };
  } });
  panel.page.on('dialog', dialog => void dialog.accept());
  await panel.visible('учителям ещё не открыт');
  await panel.click('Результаты');
  await panel.visible('4,63');
  const text = await panel.text();
  for (const part of ['оценок: 22, затруднились: 2', 'анкет: 3', 'Анкет меньше пяти', '<b>Разбор ошибок</b>']) assert.ok(text.includes(part), part);
  await panel.click('Скрыть');
  await panel.visible('Показать');
  await panel.click('Открыть учителям');
  await panel.visible('Результаты открыты учителям');
  await panel.click('К опросам');
  await panel.visible('открыт учителям');
  assert.equal(panel.calls.find(({ method }) => method === 'PATCH').path, '/api/admin/surveys/3/comments/c1');
  assert.deepEqual(panel.errors, []);
});
