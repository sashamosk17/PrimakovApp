// node scripts/look.mjs <адрес> <файл.png> [ширина высота плотность light|dark] [x y zoom | #объект] — снимок карты с заданной камерой.
import puppeteer from 'puppeteer-core';

const [url, out, width = '1280', height = '800', ratio = '1', theme = 'light', ...camera] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--lang=ru-RU'] });
try {
  const page = await browser.newPage();
  page.on('console', m => m.type() === 'error' && console.error('console:', m.text()));
  page.on('pageerror', e => console.error('page:', e.message));
  await page.setViewport({ width: +width, height: +height, deviceScaleFactor: +ratio, hasTouch: +width < 840, isMobile: +width < 840 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
  await page.goto(url + (camera.length === 1 ? camera[0] : ''));
  const isReady = () => document.querySelector('#map').view?.isSharp;
  await page.waitForFunction(isReady, { timeout: 30000 });
  if (camera.length === 3) await page.evaluate((x, y, zoom) => { const { view } = document.querySelector('#map'); view.camera.pose = { center: { x, y }, zoom }; view.set({}); }, ...camera.map(Number));
  await new Promise(resolve => setTimeout(resolve, 1400));
  await page.waitForFunction(isReady, { timeout: 30000 });
  await page.screenshot({ path: out });
} finally {
  await browser.close();
}
