// Run after npm run build. Столовая: блюда, готовые меню, календарь недель, импорт (BE-290…BE-293).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { dish, monday, openPanel, weeksFrom } from './support/panel.mjs';

const BASE = '/api/admin/canteen';

/** Сервер столовой в памяти теста. */
function canteen(custom) {
  const state = {
    dishes: [dish('d1', 'Борщ', { category: 'Супы' }), dish('d2', 'Каша')],
    presets: [{ id: 'p1', name: 'Меню 1', items: [] }, { id: 'p2', name: 'Меню 2', items: [] }],
    weeks: {},
  };
  const api = async (method, url, body, full) => {
    const answer = await custom?.(method, url, body, full, state);
    if (answer) return answer;
    if (url === `${BASE}/dishes` && method === 'POST') state.dishes.push({ ...body, id: 'new' });
    if (url === `${BASE}/dishes`) return { data: state.dishes };
    if (url === `${BASE}/presets` && method === 'GET') return { data: state.presets };
    if (url.startsWith(`${BASE}/presets/`)) return { data: { id: 'p1', ...body } };
    if (url === `${BASE}/weeks`) return { data: weeksFrom(full, start => state.weeks[start]) };
    if (url === `${BASE}/weeks/assign`) return { data: { filled: 3, skipped: 1 } };
    if (url.startsWith(`${BASE}/weeks/`)) {
      state.weeks[url.slice(-10)] = { isCustomized: true, items: body.items.map(item => ({ ...item, nameEn: null, name: state.dishes.find(d => d.id === item.dishId).name })) };
      return { data: {} };
    }
    return undefined;
  };
  return { api, state };
}
const sent = (panel, method, url) => panel.calls.filter(call => call.method === method && call.path === url).map(call => call.body);
const field = async (panel, label) => (await panel.page.waitForFunction(
  label => [...document.querySelectorAll('dialog label')].find(el => el.textContent === label)?.control, {}, label)).asElement();
const type = async (panel, label, text) => (await field(panel, label)).type(text);
const nextWeek = async panel => (await panel.page.$$('nav[aria-label="Недели"] li button'))[1].click();

test('BE-290 a new dish appears in the list and in the picker at once', async t => {
  const panel = await openPanel(t, { section: 'canteen', api: canteen().api });
  await panel.visible('Нет меню');
  await panel.click('Блюда');
  await panel.click('Добавить блюдо');
  await type(panel, 'Название', 'Сырники');
  await type(panel, 'Название на английском', 'Curd fritters');
  await type(panel, 'Белки, г', '12.5');
  await panel.click('Сохранить', 'dialog');
  await panel.page.waitForSelector('dialog', { hidden: true });
  await panel.visible('Сырники');

  const [body] = sent(panel, 'POST', `${BASE}/dishes`);
  assert.deepEqual([body.name, body.nameEn, body.protein, body.price], ['Сырники', 'Curd fritters', 12.5, null]);
  await panel.click('Готовые меню');
  await panel.click('Выбрать блюда: понедельник, Обед');
  assert.match(await panel.page.$eval('dialog', el => el.innerText), /Сырники/);
  assert.deepEqual(panel.errors, []);
});

test('BE-290 the photo is uploaded before the dish is saved; a failure is explained', async t => {
  let status = 400;
  const panel = await openPanel(t, { section: 'canteen', api: canteen((_method, url) => {
    if (url !== `${BASE}/dishes/photo`) return undefined;
    return status === 400
      ? { raw: { status, contentType: 'application/json', body: JSON.stringify({ status: 'error', error: { code: 'UNSUPPORTED_IMAGE', message: 'x' } }) } }
      : { status, data: { url: 'https://school.example/media/dishes/a.png' } };
  }).api });
  const dir = mkdtempSync(path.join(tmpdir(), 'dish-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'dish.png');
  writeFileSync(file, 'png');
  await panel.visible('Нет меню');
  await panel.click('Блюда');
  await panel.click('Редактировать блюдо: Борщ');
  await (await panel.page.$('dialog input[type=file]')).uploadFile(file);
  await panel.visible('Это не JPG, PNG или WebP');
  status = 201;
  await (await panel.page.$('dialog input[type=file]')).uploadFile(file);
  await panel.page.waitForSelector('dialog img');
  await panel.click('Сохранить', 'dialog');
  await panel.page.waitForSelector('dialog', { hidden: true });
  assert.equal(sent(panel, 'PUT', `${BASE}/dishes/d1`)[0].imageUrl, 'https://school.example/media/dishes/a.png');
});

test('BE-291 a ready menu is edited with dishes from the list', async t => {
  const panel = await openPanel(t, { section: 'canteen', api: canteen().api });
  await panel.visible('Нет меню');
  await panel.click('Готовые меню');
  await panel.click('Выбрать блюда: вторник, Обед');
  await panel.page.click('dialog li label');
  await panel.click('Готово', 'dialog');
  await panel.click('Сохранить');
  await panel.visible('Готовое меню сохранено');
  assert.deepEqual(sent(panel, 'PUT', `${BASE}/presets/p1`), [{ name: 'Меню 1', items: [{ day: 2, mealType: 'LUNCH', dishId: 'd1' }] }]);
});

test('BE-292 ready menus are assigned in the order they were picked', async t => {
  const panel = await openPanel(t, { section: 'canteen', api: canteen().api });
  await panel.visible('Нет меню');
  await panel.click('Добавить меню');
  await (await field(panel, 'По неделю')).select(monday(3));
  const boxes = await panel.page.$$('dialog fieldset input[type=checkbox]');
  await boxes[1].click();
  await boxes[0].click();
  await panel.click('Расставить', 'dialog');
  await panel.visible('Заполнено недель: 3. Пропущено изменённых вручную: 1.');
  assert.deepEqual(sent(panel, 'POST', `${BASE}/weeks/assign`), [{ from: monday(), to: monday(3), presetIds: ['p2', 'p1'], overwrite: false }]);
});

test('BE-292 one week is edited by hand and shown again after saving', async t => {
  const panel = await openPanel(t, { section: 'canteen', api: canteen().api });
  await panel.visible('Нет меню');
  await nextWeek(panel);
  await panel.click('Редактировать');
  await panel.click('Выбрать блюда: пятница, Ужин');
  await panel.page.click('dialog li:nth-child(2) label');
  await panel.click('Готово', 'dialog');
  await panel.click('Сохранить');
  await panel.visible('Меню недели сохранено');
  await panel.visible('Своё меню');
  assert.deepEqual(sent(panel, 'PUT', `${BASE}/weeks/${monday(1)}`), [{ items: [{ day: 5, mealType: 'DINNER', dishId: 'd2' }] }]);
  assert.match(await panel.page.$eval('section[aria-label="пятница"]', el => el.innerText), /Каша/);
});

test('W4 no stale menu after a failure or a late response', async t => {
  const panel = await openPanel(t, { section: 'canteen', api: canteen(async (method, url, _body, full) => {
    if (method !== 'GET' || url !== `${BASE}/weeks`) return undefined;
    const count = Number(full.searchParams.get('count'));
    if (count === 12) return { status: 500 };
    if (count === 18) await delay(600);
    return { data: weeksFrom(full, () => ({ items: [{ day: 7, mealType: 'LUNCH', dishId: 'd1', name: 'Dish' + count, nameEn: null }] })) };
  }).api });
  await panel.visible('Dish6');
  await panel.click('Показать ещё');
  await panel.visible('Ошибка сервера');
  assert.doesNotMatch(await panel.text(), /Dish/);
  await panel.click('Показать ещё');
  await delay(100);
  await panel.click('Прошлые недели');
  await panel.visible('Dish22');
  await delay(700);
  assert.doesNotMatch(await panel.text(), /Dish18/);
});

test('BE-293 the preview marks unknown dishes; the calendar reloads after import', async t => {
  const panel = await openPanel(t, { section: 'canteen', api: canteen((_method, url, _body, _full, state) => {
    if (url === `${BASE}/import/preview`) {
      return { data: { rows: [{ row: 2, title: `${monday(1)} · Обед · Плов`, status: 'new', note: 'new_dish', errors: [] }], summary: { new: 1, duplicate: 0, error: 0 } } };
    }
    if (url === `${BASE}/import`) {
      state.weeks[monday()] = { isCustomized: true, items: [{ day: 1, mealType: 'LUNCH', dishId: 'd9', name: 'Плов', nameEn: null }] };
      return { status: 201, data: { created: 1, skipped: 0 } };
    }
    return undefined;
  }).api });
  const dir = mkdtempSync(path.join(tmpdir(), 'menu-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'menu.xlsx');
  writeFileSync(file, 'xlsx');
  await panel.visible('Нет меню');
  await panel.click('Импорт из Excel');
  await (await panel.page.waitForSelector('dialog input[type=file]')).uploadFile(file);
  await panel.visible('новое блюдо попадёт в список блюд');
  await panel.click('Добавить 1', 'dialog');
  await panel.visible('Добавлено блюд в меню: 1.');
  await panel.click('Готово', 'dialog');
  await panel.page.waitForFunction(() => document.querySelector('section[aria-label="понедельник"]')?.innerText.includes('Плов'));
  assert.deepEqual(panel.errors, []);
});
