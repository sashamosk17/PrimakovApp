import { expect, test } from '@playwright/test';
import { ADMIN_PASSWORD } from '../env.mjs';
import { App } from '../lib/app.mjs';

// Нужен стенд с DEMO_MODE и демо-планами (npm run seed:demo): пароль у демо-учёток общий, данные не меняются
const STUDENT = process.env.E2E_STUDENT_EMAIL ?? 'ivan.petrov@primakov.school';
const ROOM = '205, Лаборатория робототехники';

let app;
const sees = (value) => expect(app.text(value).first()).toBeAttached();
const find = async (query, place) => {
  await app.type(0, query);
  await app.tap(app.text(place).last());
};

// Чистый браузер на каждый сценарий: планы остаются в офлайн-кэше приложения
test.beforeEach(async ({ browser }) => {
  app = await App.open(browser);
  await app.enter(STUDENT, ADMIN_PASSWORD);
  await app.tab('Сервисы');
  await app.scrollTo(/^Карта/);
  await app.tap(/^Карта/);
  await sees('Показать весь кампус');
});
test.afterEach(async ({}, info) => {
  await app.shot(`map-${info.title.slice(7, 25)}-${info.status}`);
  await app.page.context().close();
});

test('Карта: поиск открывает кабинет на плане, этажи переключаются', async () => {
  await find('205', ROOM);
  await sees('Демо-корпус 1 · Блок А · 2 этаж');
  await sees('Вымышленное помещение на демонстрационном плане');
  await app.tap(/3 этаж/);
  await sees('303, Мастерская');
  await app.back();
  await sees('Внутри здания');
});

test('Карта: маршрут от входа до кабинета', async () => {
  await find('205', ROOM);
  await app.tap('Маршрут');
  await find('Главный вход', 'Главный вход');
  await sees('Начать маршрут');
  await sees('Вымышленный маршрут');
});

test('Карта: расписание кабинета открывается без имён чужих учеников', async () => {
  await find('205', ROOM);
  const [answer] = await Promise.all([app.page.waitForResponse((r) => /\/rooms\/.+\/schedule/.test(r.url())), app.tap('Расписание')]);
  expect(answer.status()).toBe(200);
  expect(await answer.text()).not.toMatch(/studentId|"email"/);
});

test('Карта: план не загрузился, повтор открывает его', async () => {
  await app.page.route(/\/campus\/indoor\/buildings\/.+\/floors\//, (r) => r.abort());
  await find('205', ROOM);
  await sees('План этажа не загрузился');
  await app.page.unrouteAll();
  await app.tap('Повторить');
  await sees('204, Кабинет литературы');
});
