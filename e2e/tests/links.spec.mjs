import { expect, test } from '@playwright/test';
import { App } from '../lib/app.mjs';
import { route } from '../lib/journal.mjs';
import { Panel } from '../lib/panel.mjs';

const RUN = process.env.E2E_RUN;
const PASSWORD = process.env.E2E_USER_PASSWORD;
const MARK = `UI-TEST ${RUN}`;
const GROUP = '10-А';
const student = { firstName: 'Тест', lastName: `Ученик${RUN}`, email: `ui-test-${RUN}@primakov.school`, role: 'STUDENT' };

let panel;
let app;

/** Плитка на «Сервисах», а не одноимённая вкладка снизу. */
const tile = (name) => new RegExp(`^${name}(?!\\s+Вкладка)`);
const enter = () => app.enter(student.email, PASSWORD);
const service = async (name) => {
  await app.tab('Сервисы');
  await app.scrollTo(tile(name));
  await app.tap(tile(name));
};

test.beforeAll(async ({ browser }) => {
  panel = await Panel.open(browser);
  app = await App.open(browser);
});
test.afterEach(async ({}, info) => {
  const name = `${info.title.split(':')[0]}-${info.status}`;
  await Promise.all([panel?.shot(name), app?.shot(name)]);
});

test('Пользователь: создан в панели, входит в приложение и меняет временный пароль', async () => {
  const temporary = await panel.createUser(student);
  await app.login(student.email, temporary);
  await expect(app.button('Сохранить и продолжить')).toBeAttached();
  await app.type(0, PASSWORD);
  await app.type(1, PASSWORD);
  await app.tap('Сохранить и продолжить');
  await expect(app.button(/^Главная/)).toBeAttached();
  route('STUDENT', 'Первый вход', 'Вход → Смена пароля → Главная', app.taps);
});

test('Перезапуск: вход сохраняется', async () => {
  await enter();
  await app.start();
  await app.page.waitForTimeout(1500);
  await expect(app.button(/^Главная/)).toBeAttached();
});

test('Класс: правка в панели видна в приложении', async () => {
  const row = await panel.userRow(student.email);
  await row.getByTitle('Редактировать').click();
  const form = panel.page.locator('div.fixed form');
  await form.locator('select').nth(1).selectOption(GROUP);
  await panel.saved('PATCH', '/admin/users/', () => form.locator('button[type=submit]').click());
  await enter();
  await expect(app.text(GROUP).first()).toBeAttached();
});

test('Объявление: публикация, правка и удаление доходят до приложения', async () => {
  const title = `${MARK} объявление`;
  await enter();
  await panel.section('Объявления');
  await panel.page.locator('form input[type=text]').first().fill(title);
  await panel.page.locator('form textarea').first().fill('Проверка связи панели и приложения');
  await panel.saved('POST', '/admin/announcements', () => panel.page.locator('form button[type=submit]').first().click());

  await service('Объявления');
  await expect(app.text(title).first()).toBeAttached();
  route('STUDENT', 'Прочитать объявление', 'Сервисы → Объявления', app.taps);
  await app.back();

  await panel.card(title).getByTitle('Редактировать объявление').click();
  const dialog = panel.page.locator('div.fixed form');
  await dialog.locator('input[type=text]').fill(`${title} изменено`);
  await panel.saved('PUT', '/admin/announcements/', () => dialog.locator('button[type=submit]').click());
  await service('Объявления');
  await expect(app.text(`${title} изменено`).first()).toBeAttached();
  await app.back();

  await panel.saved('DELETE', '/admin/announcements/', () => panel.card(title).getByTitle(/Удалить/).click());
  await service('Объявления');
  await expect(app.text(title)).toHaveCount(0);
});

test('Сторис: видно на главной, просмотр доходит до панели', async () => {
  const title = `${MARK} история`;
  await panel.section(/Истории/);
  await panel.page.getByRole('button', { name: /Добавить|Создать|Новая/ }).first().click();
  const form = panel.page.locator('div.fixed form');
  await form.locator('input').first().fill(title);
  await form.locator('textarea').first().fill('Проверка просмотра');
  await panel.saved('POST', '/stories', () => form.locator('button[type=submit]').click());

  await enter();
  await expect(app.button(title)).toBeAttached();
  const viewed = app.page.waitForResponse((r) => r.url().endsWith('/view'));
  await app.tap(title);
  expect((await viewed).status()).toBeLessThan(300);
  route('STUDENT', 'Посмотреть историю', 'Главная → История', app.taps);

  await panel.reload();
  await panel.section(/Истории/);
  await panel.shot('Сторис-просмотры');
  await panel.saved('DELETE', '/stories/', () => panel.card(title).getByTitle(/Удалить/).click());
  await enter();
  await expect(app.button(title)).toHaveCount(0);
});

test('Столовая: блюдо из панели видно в меню', async () => {
  const dish = `${MARK} суп`;
  await panel.section(/Столовая/);
  await panel.page.getByRole('button', { name: 'Блюда', exact: true }).click();
  await panel.page.getByRole('button', { name: /Добавить блюдо/ }).click();
  const form = panel.page.locator('dialog form');
  await form.getByLabel('Название', { exact: true }).fill(dish);
  await panel.saved('POST', '/admin/canteen/dishes', () => form.locator('button[type=submit]').click());
  await panel.page.getByRole('button', { name: 'Календарь', exact: true }).click();
  await panel.page.getByRole('button', { name: 'Редактировать', exact: true }).click();
  const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', timeZone: 'Europe/Moscow' }).format(new Date());
  await panel.page.getByRole('button', { name: `Выбрать блюда: ${weekday}, Обед` }).click();
  await panel.page.locator('dialog').getByRole('checkbox', { name: dish }).check();
  await panel.page.getByRole('button', { name: 'Готово', exact: true }).click();
  await panel.saved('PUT', '/admin/canteen/weeks/', () => panel.page.getByRole('button', { name: 'Сохранить', exact: true }).click());
  await enter();
  await service('Столовая');
  await app.scrollTo(dish);
  route('STUDENT', 'Узнать меню на сегодня', 'Сервисы → Столовая', app.taps);
  // Убираем за собой: и из меню недели, и из списка
  await panel.page.getByRole('button', { name: 'Редактировать', exact: true }).click();
  await panel.page.getByRole('button', { name: `Убрать из меню: ${dish}` }).click();
  await panel.saved('PUT', '/admin/canteen/weeks/', () => panel.page.getByRole('button', { name: 'Сохранить', exact: true }).click());
  await panel.page.getByRole('button', { name: 'Блюда', exact: true }).click();
  await panel.saved('DELETE', '/admin/canteen/dishes/', () =>
    panel.page.getByRole('button', { name: `Удалить блюдо: ${dish}` }).click());
  await expect(panel.page.getByText(dish)).toHaveCount(0);
});

test('Расписание: урок из панели виден классу', async () => {
  const room = `Т${RUN.slice(-4)}`;
  await panel.section(/Расписание/);
  await panel.page.getByRole('button', { name: new RegExp(`^${GROUP}`) }).first().click();
  await panel.page.getByRole('button', { name: /Добавить урок в этот день|Добавить первый урок/ }).first().click();
  const form = panel.page.locator('div.fixed form');
  // Предмет и учитель выбираются явно (AW-27)
  for (const empty of ['Выберите предмет', 'Выберите учителя'])
    await form.locator('select').filter({ hasText: empty }).selectOption({ index: 1 });
  await form.locator('input[type=time]').nth(0).fill('20:00');
  await form.locator('input[type=time]').nth(1).fill('20:40');
  await panel.field('Кабинет', form).fill(room);
  await panel.saved('POST', '/admin/schedules/lessons', () => form.locator('button[type=submit]').click());
  await enter();
  await app.tab('Расписание');
  await app.scrollTo(room);
  route('STUDENT', 'Посмотреть уроки на сегодня', 'Расписание', app.taps);
  await panel.saved('DELETE', '/lessons/', () =>
    panel.page.locator('div').filter({ hasText: room }).filter({ has: panel.page.getByTitle(/Отменить/) }).last().getByTitle(/Отменить/).click());
});

test('Оценки: импорт МЭШ виден ученику, повтор заменяет', async () => {
  const send = async (grades) => {
    await panel.section(/Расписание/);
    await panel.page.getByRole('button', { name: /Импорт МЭШ/ }).click();
    const form = panel.page.locator('div.fixed form');
    await form.locator('textarea').fill(
      `Класс, ФИО Ученика, Предмет, Оценки, Период\n${GROUP}, ${student.lastName} ${student.firstName}, Алгебра, "${grades}", 1 триместр`);
    await panel.saved('POST', '/admin/grades/import', () => form.locator('button[type=submit]').click());
    await panel.shot('Оценки-ответ');
    await panel.reload();
  };
  await send('3(1)');
  await enter();
  await service('Успеваемость');
  await expect(app.text(/3[.,]00/).first()).toBeAttached();
  await send('5(1)');
  await enter();
  await service('Успеваемость');
  await expect(app.text(/5[.,]00/).first()).toBeAttached();
  route('STUDENT', 'Посмотреть оценки', 'Сервисы → Успеваемость', app.taps);
});

test('Дома: начисленный балл виден в приложении', async () => {
  await panel.section('Лига Домов');
  await panel.page.getByRole('button', { name: /Начислить/ }).first().click();
  const form = panel.page.locator('div.fixed form');
  await form.locator('input[type=number]').fill('1');
  await form.locator('textarea').fill(`${MARK} балл`);
  await panel.saved('POST', '/houses/award', () => form.locator('button[type=submit]').click());
  await enter();
  await service('Кубок Домов');
  await app.scrollTo(`${MARK} балл`);
  route('STUDENT', 'Посмотреть баллы Домов', 'Сервисы → Кубок Домов', app.taps);
});

test('Заявка: из приложения в панель и обратно', async () => {
  const text = `${MARK} заявка`;
  await enter();
  await service('Заявки');
  await app.type(0, text);
  await app.type(1, 'Проверка связи приложения и панели');
  await app.scrollTo(/Отправить заявку/, { bottom: 840 });
  const created = app.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/requests'));
  await app.tap(/Отправить/);
  expect((await created).status()).toBe(201);
  route('STUDENT', 'Подать заявку', 'Сервисы → Заявки → Отправить', app.taps);
  await panel.reload();
  await panel.section('Заявки');
  await expect(panel.card(text)).toBeVisible();
  await panel.card(text).getByRole('button', { name: /Заметка/ }).click();
  await panel.page.locator('div.fixed textarea').fill(`${MARK} ответ`);
  await panel.saved('PATCH', '/admin/requests/', () =>
    panel.page.locator('div.fixed').getByRole('button', { name: /Заверш|Выполн|Решен/ }).first().click());
  await app.page.waitForTimeout(500);
  await app.tap('Обновить');
  await expect(app.text(`${MARK} ответ`).first()).toBeAttached();
  await app.shot('Заявка-ответ');
});

test('Отзыв: из приложения попадает на проверку в панель', async () => {
  const text = `${MARK} отзыв`;
  await enter();
  await service('Рейтинги');
  await app.shot('Отзыв-форма');
  await app.tap(app.button(/Выберите учителя/));
  await app.shot('Отзыв-список');
  // Пункты открытого списка слой доступности не отдаёт: выбираем второго учителя с клавиатуры
  await app.page.keyboard.press('ArrowDown');
  await app.page.keyboard.press('Enter');
  await app.page.waitForTimeout(1200);
  await app.type(0, text);
  await app.scrollTo(/Отправить оценку/, { bottom: 840 });
  const sent = app.page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/ratings'));
  await app.tap(/Отправить оценку/);
  expect((await sent).status()).toBeLessThan(300);
  await panel.reload();
  await panel.section(/Рейтинги/);
  await expect(panel.card(text)).toBeVisible();
  await panel.saved('DELETE', '/admin/ratings/', () => panel.card(text).getByTitle(/Удалить/).click());
});

test('Пансион: отметка и выезд доходят до панели', async () => {
  await enter();
  await service('Пансион');
  await app.shot('Пансион-экран');
  const check = app.page.waitForResponse((r) => r.url().endsWith('/boarding/check-in'));
  await app.tap(/Самоотметка/);
  expect((await check).status()).toBeLessThan(300);
  route('STUDENT', 'Отметиться в пансионе', 'Сервисы → Пансион → Самоотметка', app.taps);
  await app.tap(app.button(/^Оформить$/));
  await app.shot('Пансион-выезд');
  const leave = app.page.waitForResponse((r) => r.url().endsWith('/boarding/leave-request'));
  await app.tap(/Отправить|Подать|Оформить/);
  expect((await leave).status()).toBeLessThan(300);
  await panel.reload();
  await panel.section('Пансион');
  await panel.page.getByRole('button', { name: /Заяв|выезд/i }).last().click();
  const card = panel.page.locator('tr', { hasText: student.lastName });
  await expect(card).toBeVisible();
  await panel.saved('PATCH', '/boarding/admin/leave-requests/', () => card.getByRole('button', { name: /Одобрить/ }).click());
  await enter();
  await service('Пансион');
  await app.shot('Пансион-решение');
});

test('Удаление: удалённый ученик теряет доступ', async () => {
  await enter();
  const row = await panel.userRow(student.email);
  await panel.saved('DELETE', '/admin/users/', () => row.getByTitle('Удалить').click());
  await app.tab('Расписание');
  await service('Объявления').catch(() => {});
  await app.shot('Удаление-экран');
  expect(await app.read()).not.toMatch(/Exception|status code/);
  await expect(app.button('Войти в систему')).toBeAttached();
});
