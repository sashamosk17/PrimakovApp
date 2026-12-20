import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import demo from '../backend/dist/infrastructure/database/demo/demoPassword.js';

const base = 'http://127.0.0.1:13000';
assert.ok((await fetch(base + '/api/health')).ok);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
});
try {
  for (const width of [1440, 390]) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport({ width, height: 900 });
    page.setDefaultTimeout(7500);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.setRequestInterception(true);
    let fail = true;
    page.on('request', async req => {
      const url = new URL(req.url());
      if (url.protocol.startsWith('http') && url.origin !== base) {
        if (req.resourceType() === 'stylesheet') {
          return req.respond({status: 200, contentType: "text/css", body: ""});
        }
        errors.push('External request: ' + url.origin);
        return req.abort();
      }
      if (url.pathname === '/api/auth/login') {
        await delay(400);
        if (fail) return req.respond({status: 503, contentType: 'application/json',
          body: JSON.stringify({error:{message:'Local UI probe'}})});
      }
      return req.continue();
    });
    await page.goto(base);
    await page.waitForSelector('input[type=password]');
    await page.type('input[type=password]', demo.DEMO_PASSWORD);
    await page.click('button[type=submit]');
    await page.waitForSelector('button[type=submit]:disabled');
    await page.waitForFunction(() => document.body.innerText.includes('Local UI probe'));
    fail = false;
    const login = page.waitForResponse(r => r.url() === base + '/api/auth/login');
    await page.click('button[type=submit]');
    assert.ok((await login).ok());
    await page.waitForSelector('input[type=password]', {hidden:true});
    const icon = label => page.locator("::-p-xpath(//button/span[normalize-space(.)='" + label + "'])").click();
    if (width < 600) await icon('menu');
    await icon('school');
    const search = 'form input[placeholder]';
    await page.waitForSelector(search);
    await page.waitForFunction(() => document.querySelectorAll('tbody tr').length > 1);
    await page.type(search, 'zzNoSuchLocalUser9988');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.body.innerText.includes('Пользователи не найдены'));
    await page.screenshot({path: '.local-check/users-' + width + '.png'});
    const unexpected = errors.filter(e => !e.includes('503'));
    console.log(width, 'login, loading, failure, users, empty search', unexpected);
    assert.deepEqual(unexpected, []);
    await context.close();
  }
} finally {
  await browser.close();
}
