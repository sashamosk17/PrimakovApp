// Run from the repository root with scripts/demo.ps1 running.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import demo from '../../backend/dist/infrastructure/database/demo/demoPassword.js';

const base = process.env.LOCAL_DEMO_PORT === '13001' ? 'http://127.0.0.1:13001' : 'http://127.0.0.1:13000';
assert.ok((await fetch(base + '/api/health', { signal: AbortSignal.timeout(10000) })).ok);
console.log('health OK');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.setDefaultTimeout(7500);
  await page.setRequestInterception(true);
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== base) {
      return request.respond({ status: 200, contentType: 'text/css', body: '' });
    }
    return request.continue();
  });
  const matrix = [[320,568], [667,375], [390,844], [1440,900]];
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.goto(base);
  console.log('login loaded');
  await page.waitForSelector('input[type=password]');
  assert.ok(await page.$$eval('input', fields => fields.every(field => field.labels.length === 1)));
  for (const [width, height] of matrix) {
    await page.setViewport({ width, height });
    await page.emulateMediaFeatures([{name:'prefers-color-scheme',value: width === 390 ? 'dark' : 'light'}]);
    console.log('login',width);
    assert.ok(await fits(), 'login width ' + width);
    await page.evaluate(() => document.querySelector('h2').scrollIntoView({block:'center'}));
    assert.ok(await page.$eval('h2', h => h.getBoundingClientRect().top >= 0));
    await page.evaluate(() => document.querySelector('form button[type=submit]').scrollIntoView({block:'center'}));
    assert.ok(await page.$eval('form button[type=submit]', b => b.getBoundingClientRect().bottom <= innerHeight));
  }
  await page.type('input[type=password]', demo.DEMO_PASSWORD);
  await page.click('button[type=submit]');
  await page.waitForSelector('header');
  await page.evaluate(() => {
    const user = JSON.parse(localStorage.getItem('primakov_admin_user'));
    user.firstName = 'Name'.repeat(60);
    localStorage.setItem('primakov_admin_user', JSON.stringify(user));
  });
  console.log('authenticated');
  await page.reload({waitUntil:'networkidle0'});
  for (const [width, height] of matrix) {
    await page.setViewport({ width, height });
    await page.emulateMediaFeatures([{name:'prefers-color-scheme',value: width === 390 ? 'dark' : 'light'}]);
    await page.waitForSelector('header');
    console.log('dashboard', width);
    await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth);
    assert.ok(await fits(), 'dashboard width ' + width);
    assert.ok(!await page.$('.material-symbols-outlined'));
    if (width < 1024) {
      assert.equal(await page.$eval('aside', el => getComputedStyle(el).display), 'none');
      await page.click('header button[aria-label="Открыть меню"]');
      await page.waitForSelector('aside', {visible: true});
      assert.ok(await page.evaluate(() => !!document.activeElement.closest('aside')));
      await page.keyboard.press('Escape');
      await page.waitForSelector('aside', {hidden: true});
    }
    await page.screenshot({path: '.local-check/navigation-' + width + '.png'});
    console.log(width, 'navigation OK');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
