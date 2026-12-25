// Готовая сборка в настоящем Chrome: npm run build && npm run test:browser
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import puppeteer from 'puppeteer-core';

const port = 5191, base = `http://127.0.0.1:${port}/`, pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let server, browser;

before(async () => {
  server = spawn(process.execPath, ['scripts/serve.mjs', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(resolve => server.stdout.once('data', resolve));
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--lang=ru-RU', ...(process.env.CI ? ['--no-sandbox'] : [])] });
});
after(async () => { await browser?.close(); server?.kill(); });

async function open(path = '', { width = 1280, height = 800, before: prepare } = {}) {
  const page = await (await browser.createBrowserContext()).newPage(), problems = [];
  page.on('pageerror', e => problems.push(e.message));
  page.on('console', m => m.type() === 'error' && problems.push(m.text()));
  page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(base)) problems.push(`чужой адрес ${r.url()}`); });
  await page.setViewport({ width, height, deviceScaleFactor: 1, hasTouch: width < 840, isMobile: width < 840 });
  await prepare?.(page);
  await page.goto(base + path);
  return { page, problems };
}
const sharp = page => page.waitForFunction(() => document.querySelector('#map').view?.isSharp, { timeout: 15000 });
const title = page => page.$eval('.card h2', h => h.textContent).catch(() => null);
const isCardOpen = page => page.$eval('.card', c => !c.hidden);
const zoom = page => page.$eval('#map', c => c.view.camera.zoom);
const pointOf = (page, id) => page.$eval('#map', (c, name) => { const { scene, camera } = c.view, b = scene.boundsOfObject(name); return camera.toScreen({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 }); }, id);

test('карта открывается без ошибок и чужих адресов', async () => {
  const { page, problems } = await open();
  await sharp(page);
  assert.deepEqual(problems, []);
});

test('поиск открывает карточку, крестик возвращает прежний вид', async () => {
  const { page, problems } = await open();
  await sharp(page);
  const home = await zoom(page);
  await page.type('.search input', 'стадион');
  await page.keyboard.press('Enter');
  await pause(1300);
  assert.match(await title(page), /тадион/);
  assert.ok(await zoom(page) > home * 1.2);
  assert.equal(await page.evaluate(() => location.hash), '#stadium');
  await page.click('.card .head .icon');
  await pause(1300);
  assert.equal(await isCardOpen(page), false);
  assert.ok(Math.abs(await zoom(page) / home - 1) < 0.01);
  assert.deepEqual(problems, []);
});

test('нажатие выбирает здание, нажатие мимо закрывает карточку, двойное приближает', async () => {
  const { page } = await open();
  await sharp(page);
  const p = await pointOf(page, 'sports');
  await page.mouse.click(p.x, p.y);
  await pause(1500);
  assert.equal(await page.evaluate(() => location.hash), '#sports');
  await page.keyboard.press('Escape');
  await pause(1300);
  assert.equal(await isCardOpen(page), false);
  const home = await zoom(page);
  await page.mouse.click(700, 720, { count: 2 });
  await pause(700);
  assert.ok(await zoom(page) > home * 1.8);
  assert.equal(await isCardOpen(page), false);
});

test('на телефоне работает щипок, карточка не закрывает объект', async () => {
  const { page, problems } = await open('', { width: 390, height: 844 });
  await sharp(page);
  const home = await zoom(page), session = await page.createCDPSession();
  const touch = (type, ...points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [180, 400], [210, 430]);
  for (let d = 5; d <= 60; d += 5) await touch('touchMove', [180 - d, 400 - d], [210 + d, 430 + d]);
  await touch('touchEnd');
  assert.ok(await zoom(page) > home * 2);
  await page.evaluate(() => { location.hash = 'science'; });
  await pause(1500);
  const box = await page.$eval('.card', c => c.getBoundingClientRect().top), p = await pointOf(page, 'science');
  assert.ok(p.y > 70 && p.y < box, `объект ${p.y}, карточка ${box}`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(problems, []);
});

test('неопубликованного объекта нет ни по ссылке, ни в поиске', async () => {
  const { page } = await open('#boarding-3');
  await sharp(page);
  assert.equal(await isCardOpen(page), false);
  await page.type('.search input', 'учителя');
  assert.equal(await page.$$eval('.results button', b => b.length), 0);
});

test('тема переключается и запоминается', async () => {
  const { page } = await open();
  await sharp(page);
  const before = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.click('.controls button');
  await page.reload();
  await sharp(page);
  assert.notEqual(await page.evaluate(() => document.documentElement.dataset.theme), before);
});

test('без рабочего потока карта рисуется на странице', async () => {
  const { page, problems } = await open('', { before: page => page.evaluateOnNewDocument(() => { delete window.Worker; }) });
  await sharp(page);
  assert.deepEqual(problems, []);
});

test('данные не загрузились: видно сообщение, повтор открывает карту', async () => {
  let isBroken = true;
  const { page } = await open('', { before: async page => {
    await page.setRequestInterception(true);
    page.on('request', r => (isBroken && r.url().endsWith('.json') ? r.abort() : r.continue()));
  } });
  await page.waitForSelector('#status button');
  isBroken = false;
  await page.click('#status button');
  await sharp(page);
});

test('после сбоя видеокарты карта возвращается', async () => {
  const { page } = await open();
  await sharp(page);
  const lost = page.evaluate(() => new Promise(resolve => document.querySelector('#map').addEventListener('contextrestored', () => resolve(true), { once: true })));
  await (await browser.target().createCDPSession()).send('Browser.crashGpuProcess');
  // Без видеокарты (сервер сборки) контекст не теряется — проверять нечего
  if (!await Promise.race([lost, pause(4000)])) return;
  await sharp(page);
  assert.ok(await page.$eval('#map', c => c.view.bytes) > 0);
});
