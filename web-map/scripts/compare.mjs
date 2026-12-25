// node scripts/compare.mjs <canvas url> <flutter url> <папка> [имя…] — две карты с одинаковыми данными, экраном и камерой.
// Снимки кладутся рядом: <имя>-canvas.png, <имя>-flutter.png. Сборка Flutter — README.md.
import puppeteer from 'puppeteer-core';

const [canvasUrl, flutterUrl, out, ...only] = process.argv.slice(2);
const wide = { width: 1280, height: 800, deviceScaleFactor: 1 }, phone = { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const shots = [
  { name: 'wide-light', view: wide, theme: 'light' },
  { name: 'wide-dark', view: wide, theme: 'dark' },
  { name: 'phone-light', view: phone, theme: 'light' },
  { name: 'close-light', view: { ...wide, deviceScaleFactor: 2 }, theme: 'light', at: '#school-8-11' },
  { name: 'close-dark', view: { ...wide, deviceScaleFactor: 2 }, theme: 'dark', at: '#school-8-11' },
].filter(s => !only.length || only.includes(s.name));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--lang=ru-RU'] });
try {
  for (const { name, view, theme, at = '' } of shots) {
    const open = async url => {
      const page = await (await browser.createBrowserContext()).newPage();
      page.on('pageerror', e => console.error(name, e.message));
      await page.setViewport(view);
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
      await page.goto(url);
      return page;
    };
    const canvas = await open(canvasUrl + at), isSharp = () => document.querySelector('#map').view?.isSharp;
    await canvas.waitForFunction(isSharp, { timeout: 15000 });
    await pause(1300);
    const pose = await canvas.evaluate(() => { const { center, zoom } = document.querySelector('#map').view.camera.pose; return [center.x, center.y, zoom]; });
    // Сравнивается сама карта, поэтому выбор снят, а камера остаётся
    await canvas.evaluate((x, y, zoom) => { const { view } = document.querySelector('#map'); history.replaceState(null, '', location.pathname); view.set({ selectedId: null }); view.camera.pose = { center: { x, y }, zoom }; }, ...pose);
    const flutter = await open(flutterUrl), ready = () => window.mapSharp?.() === true;
    await flutter.waitForFunction(ready, { timeout: 15000 });
    await pause(700);
    await flutter.evaluate((x, y, zoom) => window.setMapPose(x, y, zoom), ...pose);
    await canvas.evaluate((x, y, zoom) => { const { view } = document.querySelector('#map'); view.showAll(); view.camera.pose = { center: { x, y }, zoom }; view.zoomBy(1); }, ...pose);
    await pause(1200);
    await flutter.waitForFunction(ready, { timeout: 15000 });
    await canvas.waitForFunction(isSharp, { timeout: 15000 });
    await flutter.bringToFront();
    await flutter.screenshot({ path: `${out}/${name}-flutter.png` });
    await canvas.bringToFront();
    await canvas.screenshot({ path: `${out}/${name}-canvas.png` });
    console.log(name, pose.map(v => v.toFixed(2)).join(' '), '| flutter', await flutter.evaluate(() => window.mapPose()));
    await canvas.browserContext().close();
    await flutter.browserContext().close();
  }
} finally {
  await browser.close();
}
