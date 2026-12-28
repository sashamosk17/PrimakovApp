// Run after npm run build. Ширина экранов, подписи полей, имена кнопок и размер целей.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPanel, settled } from './support/panel.mjs';

const NARROW = [320, 360, 390, 1024];

/** Что не помещается: прокрутка страницы вбок и элементы за правым краем вне своей прокрутки. */
const overflow = page => page.evaluate(() => {
  const scrolls = el => {
    for (let node = el.parentElement; node; node = node.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(node).overflowX)) return true;
    }
    return false;
  };
  return [...document.querySelectorAll('body *')]
    .filter(el => el.getClientRects().length && el.getBoundingClientRect().right > innerWidth + 1 && !scrolls(el))
    .map(el => el.tagName + ' ' + (el.innerText || '').slice(0, 30));
});

async function fits(page, where, widths = NARROW) {
  for (const width of widths) {
    await page.setViewport({ width, height: 800 });
    await settled(page);
    assert.deepEqual(await overflow(page), [], where + ' ' + width);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), where + ' ' + width + ' шире экрана');
  }
}

for (const [lang, modes, tabs] of [
  ['ru', ['По классам', 'Индивидуальные планы', 'По учителям', 'Шахматка'], ['Справочник предметов', 'Назначения учителей']],
  ['en', ['By Class', 'Individual Plans', 'By Faculty', 'Day Matrix'], ['Subject Directory', 'Faculty Assignments']],
]) {
  test('AW-22 schedule fits the screen in every mode, ' + lang, async t => {
    const { page, click } = await openPanel(t, { lang, section: 'schedule' });
    for (const mode of modes) {
      await click(mode);
      await fits(page, mode);
    }
    await page.setViewport({ width: 320, height: 800 });
    assert.ok(await page.$eval('table', table => {
      const box = table.parentElement;
      return box.scrollWidth > box.clientWidth && box.clientWidth < innerWidth;
    }), 'шахматка прокручивается внутри себя');
    for (const tab of tabs) {
      await click(tab);
      await fits(page, tab);
    }
  });

  test('AW-23 header, queue and MES import fit the screen, ' + lang, async t => {
    const { page, click } = await openPanel(t, { lang, section: 'users' });
    await fits(page, 'users');
    await page.evaluate(() => { location.hash = '#requests'; });
    await page.waitForFunction(() => document.body.innerText.includes('Не работает проектор 0'));
    await fits(page, 'requests');
    await page.evaluate(() => { location.hash = '#schedule'; });
    await page.waitForFunction(() => document.querySelector('input[type=date]'));
    await click(lang === 'en' ? 'Import MES' : 'Импорт МЭШ');
    await page.waitForSelector('.glass-modal textarea');
    await fits(page, 'mesh', [320, 360, 390]);
  });
}

test('AW-23 staff queue fits the screen', async t => {
  const { page, visible } = await openPanel(t, { role: 'STAFF' });
  await visible('Не работает проектор 0');
  await fits(page, 'staff');
});

test('AW-24 reviews and profiles are reachable without hover or side scroll', async t => {
  const { page, visible } = await openPanel(t, { section: 'ratings' });
  await visible('Подробно объясняет');
  const inside = selector => page.$$eval(selector, els => els.length > 0 && els.every(el => {
    const box = el.getBoundingClientRect();
    return box.left >= 0 && box.right <= innerWidth && getComputedStyle(el).opacity === '1';
  }));
  for (const width of NARROW) {
    await page.setViewport({ width, height: 800 });
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 400)));
    assert.ok(await inside('tbody button'), 'действия ' + width);
    assert.ok(await inside('tbody td'), 'отзыв ' + width);
  }
  await page.evaluate(() => { location.hash = '#users'; });
  await visible('Фамилияs1');
  for (const width of [320, 390, 1024]) {
    await page.setViewport({ width, height: 800 });
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 400)));
    assert.ok(await inside('tbody td:first-child button, tbody td:first-child button svg'), 'профиль ' + width);
  }
  await page.focus('tbody td:first-child button');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.body.innerText.includes('s1@example.org') && document.querySelector('.glass-modal'));
});

/** Поля без подписи и кнопки без имени; крестик сам по себе именем не считается. */
const nameless = page => page.evaluate(() => {
  const shown = el => el.getClientRects().length;
  const fields = [...document.querySelectorAll('input, select, textarea')]
    .filter(el => shown(el) && !el.labels.length && !el.getAttribute('aria-label'));
  const buttons = [...document.querySelectorAll('button')]
    .filter(el => shown(el) && !(el.getAttribute('aria-label') || el.title || el.innerText).replace(/[✕×\s]/g, ''));
  return [...fields, ...buttons].map(el => el.outerHTML.slice(0, 120));
});

const smallTargets = page => page.evaluate(() =>
  [...document.querySelectorAll('button, select, textarea, input:not([type=checkbox]):not([type=file])')]
    .filter(el => el.getClientRects().length)
    .filter(el => el.offsetHeight < 48 || el.offsetWidth < 48) // без учёта анимации появления окна
    .map(el => el.outerHTML.slice(0, 120)));

/** Кнопки, сжатые уже своей подписи: соседние подписи наезжают друг на друга. */
const squeezed = page => page.$$eval('button', buttons => buttons.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.innerText));

test('AW-25 every field has a label, every button a name, phone targets are 48 px', async t => {
  const { page, click, visible } = await openPanel(t, { section: 'dashboard', width: 390, height: 844 });
  const check = async where => {
    assert.deepEqual(await nameless(page), [], where);
    assert.deepEqual(await smallTargets(page), [], where + ': цели меньше 48');
    assert.deepEqual(await squeezed(page), [], where + ': подпись не помещается');
  };
  const go = async (section, text) => {
    await page.evaluate(s => { location.hash = '#' + s; }, section);
    await visible(text);
  };
  const press = selector => page.evaluate(s => document.querySelector(s).click(), selector);
  await check('dashboard');

  await go('users', 'Фамилияs1');
  await check('users');
  await press('button[title="Редактировать"]');
  await page.waitForSelector('.glass-modal form');
  await check('правка пользователя');
  await click('Отмена', '.glass-modal');

  await go('schedule', 'Параграф 14');
  await check('schedule');
  await click('Импорт МЭШ');
  await page.waitForSelector('.glass-modal textarea');
  await check('импорт МЭШ');
  await click('Отмена', '.glass-modal');
  await click('Добавить урок в этот день');
  await page.waitForSelector('.glass-modal select[name=subject]');
  await check('новый урок');
  await click('Отмена', '.glass-modal');
  await click('Оформить замену');
  await page.waitForSelector('.glass-modal form');
  await check('замена');
  await click('Отмена', '.glass-modal');
  for (const mode of ['Шахматка', 'Индивидуальные планы', 'По учителям', 'Назначения учителей', 'Справочник предметов']) {
    await click(mode);
    await check(mode);
  }
  await click('Новый предмет');
  await page.waitForSelector('.glass-modal form');
  await check('новый предмет');
  await click('Отмена', '.glass-modal');

  await go('canteen', 'Суп');
  await check('canteen');
  await click('Готовые меню');
  await check('готовые меню');
  await click('Выбрать блюда: понедельник, Обед');
  await check('выбор блюд');
  await click('Отмена', 'dialog');
  await click('Блюда');
  await check('список блюд');
  await press('button[aria-label^="Редактировать блюдо"]');
  await page.waitForSelector('dialog form');
  await check('блюдо');
  await click('Отмена', 'dialog');

  await go('requests', 'Не работает проектор 0');
  await check('requests');
  await click('Назначить / Заметка');
  await page.waitForSelector('.glass-modal textarea');
  await check('заявка');
  await click('Закрыть', '.glass-modal');

  await go('ratings', 'Подробно объясняет');
  await check('ratings');

  await go('announcements', 'Актовый зал');
  await check('announcements');
  await press('button[title="Редактировать объявление"]');
  await page.waitForSelector('.fixed form');
  await check('правка объявления');
});

test('AW-25 login can be used on a low screen', async t => {
  const { page } = await openPanel(t, { loggedIn: false, width: 390, height: 320 });
  await page.waitForSelector('input[type=password]');
  assert.deepEqual(await nameless(page), []);
  await page.focus('input[type=password]');
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => {
    const box = document.activeElement.getBoundingClientRect();
    return document.activeElement.type === 'submit' && box.top >= 0 && box.bottom <= innerHeight;
  }), 'кнопка входа видна при переходе с клавиатуры');
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none');
});

test('BE-273 ratings show the 5-point scale and how many answers the average has', async t => {
  const { page, visible } = await openPanel(t, { section: 'ratings' });
  await visible('по 1 оценке');
  const text = await page.evaluate(() => document.body.innerText);
  assert.match(text, /4,0\s*из 5/);
  assert.doesNotMatch(text, /\/ 10|8 и выше/);
});
