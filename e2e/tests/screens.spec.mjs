import { appendFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { App } from '../lib/app.mjs';
import { Panel } from '../lib/panel.mjs';

const RUN = process.env.E2E_RUN;
const PASSWORD = process.env.E2E_USER_PASSWORD;
const SERVICES = ['Заявки', 'Столовая', 'Расписание', 'Карта', 'Объявления', 'Рейтинги', 'Успеваемость', 'Кубок Домов', 'Пансион'];
const SECTIONS = ['Дашборд', 'Пользователи', /Расписание/, /Столовая/, 'Заявки', /Рейтинги/, 'Объявления', /Истории/, 'Лига Домов', 'Пансион', 'Журнал аудита'];

const save = (row) => appendFileSync('results/screens.jsonl', JSON.stringify(row) + '\n');

/** Что на экране приложения: текст для диктора, кнопки без подписи и мельче 48 px. */
async function inspect(app, role, screen) {
  await app.page.waitForTimeout(1200);
  await app.shot(`${role}-${app.page.viewportSize().width}-${screen}`);
  const facts = await app.page.evaluate(() => {
    const buttons = [...document.querySelectorAll('flt-semantics[role=button]')];
    const name = (e) => (e.getAttribute('aria-label') || e.textContent || '').trim();
    return {
      buttons: buttons.length,
      unnamed: buttons.filter((e) => !name(e)).length,
      small: buttons.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.width < 44 || r.height < 44); }).map((e) => name(e).slice(0, 40) || '(без подписи)'),
    };
  });
  const text = await app.read();
  save({ client: 'app', role, screen, width: app.page.viewportSize().width, ...facts, rawError: /Exception|DioError|status code/i.test(text), text: text.slice(0, 1500) });
}

for (const role of ['STUDENT', 'TEACHER', 'STAFF']) {
  test(`Экраны приложения: ${role}`, async ({ browser }) => {
    const user = { firstName: 'Тест', lastName: `${role}${RUN}`, email: `ui-test-${role.toLowerCase()}-${RUN}@primakov.school`, role };
    const panel = await Panel.open(browser);
    const temporary = await panel.createUser(user);
    const app = await App.open(browser);
    await app.login(user.email, temporary);
    await app.type(0, PASSWORD);
    await app.type(1, PASSWORD);
    await app.tap('Сохранить и продолжить');
    await expect(app.button(/^Главная/)).toBeAttached();
    for (const width of [390, 320]) {
      await app.page.setViewportSize({ width, height: 844 });
      for (const tab of ['Главная', 'Расписание', 'Сервисы', 'Профиль']) {
        await app.tab(tab);
        await inspect(app, role, tab);
      }
      if (width === 320) continue;
      await app.tab('Сервисы');
      for (const name of SERVICES) {
        // scrollTo идёт только вниз, поэтому каждую плитку ищем с начала списка
        await app.page.mouse.move(195, 500);
        await app.page.mouse.wheel(0, -3000);
        await app.page.waitForTimeout(250);
        const opened = await app.scrollTo(new RegExp(`^${name}(?!\\s+Вкладка)`), { steps: 4 }).then(() => app.tap(new RegExp(`^${name}(?!\\s+Вкладка)`))).then(() => true, () => false);
        if (!opened) {
          save({ client: 'app', role, screen: name, hidden: true });
          continue;
        }
        await inspect(app, role, name);
        await app.back();
      }
    }
    const row = await panel.userRow(user.email);
    await panel.saved('DELETE', '/admin/users/', () => row.getByTitle('Удалить').click());
  });
}

test('Разделы панели: ADMIN', async ({ browser }) => {
  const panel = await Panel.open(browser);
  for (const width of [1440, 390]) {
    await panel.page.setViewportSize({ width, height: 900 });
    for (const section of SECTIONS) {
      if (width === 390) await panel.page.locator('header button').first().click();
      await panel.section(section);
      await panel.page.waitForTimeout(500);
      const name = String(section).replace(/\//g, '');
      await panel.shot(`ADMIN-${width}-${name}`);
      save({ client: 'panel', role: 'ADMIN', screen: name, width, ...(await panel.page.evaluate(() => {
        const visible = (e) => e.getClientRects().length > 0;
        const buttons = [...document.querySelectorAll('button')].filter(visible);
        const icon = (e) => [...e.querySelectorAll('.material-symbols-outlined')].map((i) => i.textContent).join('');
        const named = (e) => e.getAttribute('aria-label') || e.title || e.textContent.replace(icon(e), '').trim();
        const fields = [...document.querySelectorAll('input, select, textarea')].filter(visible);
        return {
          buttons: buttons.length,
          unnamed: buttons.filter((e) => !named(e)).map((e) => icon(e) || e.outerHTML.slice(0, 80)),
          unlabelled: fields.filter((e) => !e.labels?.length && !e.getAttribute('aria-label')).length,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      })) });
    }
  }
});
