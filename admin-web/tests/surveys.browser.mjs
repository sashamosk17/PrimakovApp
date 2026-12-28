// Run after npm run build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPanel } from './support/panel.mjs';

const questions = [
  { id: 'q1', kind: 'RATING', text: 'Ясность требований', textEn: 'Clear requirements' },
  { id: 'q2', kind: 'TEXT', text: 'Что было полезно?', textEn: null },
];
const survey = (id, status, fields = {}) => ({
  id, title: 'Опрос ' + id, titleEn: null, startsOn: '2026-10-12', endsOn: '2026-10-25', publishedAt: null, forms: 0, status, questions, ...fields,
});
const setValue = (page, label, value) => page.evaluate((label, value) => {
  const field = [...document.querySelectorAll('dialog label')].find(l => l.textContent === label).control;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}, label, value);

test('BE-295 a new survey is sent with the default questions, both languages and dates', async t => {
  let surveys = [];
  const panel = await openPanel(t, { section: 'surveys', api: (method, url, body) => {
    if (url !== '/api/admin/surveys') return undefined;
    if (method === 'POST') surveys = [survey('1', 'SCHEDULED', { title: body.title })];
    return { status: method === 'POST' ? 201 : 200, data: surveys };
  } });
  await panel.visible('Опросов пока нет');
  await panel.click('Новый опрос');
  await panel.page.waitForSelector('dialog');
  await setValue(panel.page, 'Название', 'Зимний семестр');
  await setValue(panel.page, 'Название на английском', 'Winter term');
  await setValue(panel.page, 'Первый день', '2027-01-11');
  await setValue(panel.page, 'Последний день', '2027-01-24');
  await panel.click('Убрать 6', 'dialog');
  await panel.click('Сохранить', 'dialog');
  await panel.visible('Запланирован');
  const { body } = panel.calls.find(({ method }) => method === 'POST');
  assert.deepEqual([body.title, body.titleEn, body.startsOn, body.endsOn], ['Зимний семестр', 'Winter term', '2027-01-11', '2027-01-24']);
  assert.deepEqual(body.questions.map(({ kind }) => kind), ['RATING', 'RATING', 'RATING', 'RATING', 'TEXT']);
  assert.ok(body.questions.every(({ text, textEn }) => text && textEn));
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
