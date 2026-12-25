// Готовая сборка в настоящем Chrome: npm run build && npm run test:browser
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import puppeteer from 'puppeteer-core';

const port = 5194, base = `http://127.0.0.1:${port}/`, pause = ms => new Promise(resolve => setTimeout(resolve, ms));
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
/** Масштаб через время после действия: по нему видно, летит камера или перескочила. */
const zoomDuring = (page, action, ms) => page.evaluate(async (code, wait) => {
  const { camera } = document.querySelector('#map').view;
  new Function(code)();
  await new Promise(resolve => setTimeout(resolve, wait));
  return camera.zoom;
}, action, ms);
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

test('«Показать весь кампус» и переход к соседнему зданию летят, а не перескакивают', async () => {
  const { page } = await open();
  await sharp(page);
  const home = await zoom(page), between = (value, a, b) => value > Math.min(a, b) * 1.03 && value < Math.max(a, b) * 0.97;
  await page.evaluate(() => { const { view } = document.querySelector('#map'); view.zoomBy(3); });
  await pause(900);
  const near = await zoom(page), back = await zoomDuring(page, `document.querySelector('.controls button:last-child').click()`, 180);
  assert.ok(between(back, home, near), `общий вид: ${near} → ${back} → ${home}`);
  await page.evaluate(() => { location.hash = 'school-8-11'; });
  await pause(1300);
  const centerX = () => page.$eval('#map', c => c.view.camera.pose.center.x), from = await centerX();
  await page.click('.card .pill');
  await pause(100);
  const onWay = await centerX();
  await pause(1300);
  const to = await centerX(), passed = (onWay - from) / (to - from);
  assert.ok(Math.abs(to - from) > 5 && passed < 0.9, `блок: ${from} → ${onWay} → ${to}`);
});

test('сочетания браузера с Ctrl карта не перехватывает', async () => {
  const { page } = await open();
  await sharp(page);
  const taken = await page.$eval('#map', c => ['0', '+', '-'].map(key => {
    const e = new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true });
    c.dispatchEvent(e);
    return e.defaultPrevented;
  }));
  assert.deepEqual(taken, [false, false, false]);
});

test('фокус клавиатуры не теряется при смене темы, переходе по карточке и её закрытии', async () => {
  const { page } = await open('#school-8-11');
  await sharp(page);
  const press = async selector => { await page.focus(selector); await page.keyboard.press('Enter'); await pause(100); };
  await press('.controls button');
  assert.ok(await page.evaluate(() => document.activeElement === document.querySelector('.controls button')));
  await press('.card .pill');
  assert.ok(await page.evaluate(() => document.querySelector('.card').contains(document.activeElement)));
  await press('.card .head button');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'map');
});

test('начатое движение отменяет нажатие, сделанное перед ним', async () => {
  const { page } = await open();
  await sharp(page);
  const p = await pointOf(page, 'sports');
  await page.mouse.click(p.x, p.y);
  await page.mouse.move(300, 400);
  await page.mouse.down();
  await page.mouse.move(380, 460, { steps: 4 });
  await pause(500);
  assert.equal(await isCardOpen(page), false);
  await page.mouse.up();
});

for (const [name, breakWorker] of [
  ['не создаётся', () => { window.Worker = class { constructor() { throw new DOMException('запрещено', 'SecurityError'); } }; }],
  ['падает, уже получив заказы', () => {
    window.Worker = class {
      postMessage(message) { if (message.request) setTimeout(() => this.onerror?.(new Event('error')), 0); }
      terminate() {}
    };
  }],
]) test(`рабочий поток ${name}: карта рисуется без дыр`, async () => {
  const bytes = page => page.$eval('#map', c => c.view.bytes), usual = await open(), broken = await open('', { before: page => page.evaluateOnNewDocument(breakWorker) });
  for (const { page } of [usual, broken]) { await sharp(page); await pause(1500); }
  assert.equal(await bytes(broken.page), await bytes(usual.page));
});

test('тайлы не нарисовались: видно сообщение, повтор возвращает карту', async () => {
  const { page } = await open('', { before: page => page.evaluateOnNewDocument(() => {
    delete window.Worker;
    const { getContext } = OffscreenCanvas.prototype;
    window.repair = () => { OffscreenCanvas.prototype.getContext = getContext; };
    OffscreenCanvas.prototype.getContext = () => null;
  }) });
  await page.waitForSelector('#status button', { timeout: 8000 });
  // Сообщение не мешает двигать то, что нарисовалось
  assert.equal(await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight * 0.8).id), 'map');
  await page.evaluate(() => window.repair());
  await page.click('#status button');
  await sharp(page);
  assert.equal(await page.$('#status button'), null);
  assert.ok(await page.$eval('#map', c => c.view.bytes) > 0);
});

test('свечение выбранного не размывается заново на каждом кадре', async () => {
  const { page } = await open('', { before: page => page.evaluateOnNewDocument(() => {
    window.blurred = 0;
    const { stroke } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.stroke = function (...a) { if (this.shadowBlur > 0 && this.canvas.id === 'map') window.blurred++; return stroke.apply(this, a); };
  }) });
  await sharp(page);
  await page.evaluate(() => { location.hash = 'stadium'; });
  await pause(1300);
  assert.equal(await page.evaluate(() => window.blurred), 0);
});

test('подписи раскладываются не чаще одного раза за кадр', async () => {
  const { page } = await open();
  await sharp(page);
  const [updates, frames] = await page.$eval('#map', async c => {
    const { view } = c, labels = Object.getPrototypeOf(view.labels), { update } = labels;
    let updates = 0, frames = 0, isOver = false;
    labels.update = function (...a) { updates++; return update.apply(this, a); };
    const count = () => { frames++; if (!isOver) requestAnimationFrame(count); };
    requestAnimationFrame(count);
    for (let i = 0; i < 200; i++) { c.dispatchEvent(new WheelEvent('wheel', { deltaY: -2, clientX: 500, clientY: 400, bubbles: true, cancelable: true })); if (i % 20 === 0) await new Promise(r => setTimeout(r, 5)); }
    isOver = true;
    labels.update = update;
    return [updates, frames];
  });
  assert.ok(updates <= frames + 2, `${updates} раскладок за ${frames} кадров`);
});

test('в покое карта не рисует', async () => {
  const { page } = await open('', { before: page => page.evaluateOnNewDocument(() => {
    window.frames_ = 0;
    const next = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = f => next(t => { window.frames_++; f(t); });
  }) });
  await sharp(page);
  await pause(2000);
  const before = await page.evaluate(() => window.frames_);
  await pause(1000);
  assert.equal(await page.evaluate(() => window.frames_), before);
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

test('после возврата холста тайлы и рабочий поток создаются заново', async () => {
  const { page, problems } = await open();
  await sharp(page);
  await page.$eval('#map', c => { c.dispatchEvent(new Event('contextrestored')); });
  assert.equal(await page.$eval('#map', c => c.view.bytes), 0);
  await sharp(page);
  assert.ok(await page.$eval('#map', c => c.view.bytes) > 0);
  assert.deepEqual(problems, []);
});

test('после сбоя видеокарты карта возвращается', async t => {
  const { page } = await open();
  await sharp(page);
  const lost = page.evaluate(() => new Promise(resolve => document.querySelector('#map').addEventListener('contextrestored', () => resolve(true), { once: true })));
  await (await browser.target().createCDPSession()).send('Browser.crashGpuProcess');
  // Без видеокарты (сервер сборки) контекст не теряется — проверять нечего
  if (!await Promise.race([lost, pause(4000)])) return t.skip('контекст не потерян');
  await sharp(page);
  assert.ok(await page.$eval('#map', c => c.view.bytes) > 0);
});
