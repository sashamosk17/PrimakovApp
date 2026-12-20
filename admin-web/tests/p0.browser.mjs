// Run after npm run build with Chrome and the workspace puppeteer-core.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

async function open(t, { missing = false, demo = false, fail = false } = {}) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  await page.setViewport({ width: 1440, height: 900 });
  const errors = [], writes = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument(demo => {
    localStorage.setItem('primakov_admin_user', JSON.stringify({role:'ADMIN', firstName:'Test', lastName:'QA'}));
    localStorage.setItem('primakov_admin_token', demo ? 'demo-admin-token' : 'fixture');
    localStorage.setItem('primakov_demo_mode', String(demo));
    localStorage.setItem('primakov_api_url', '/api');
  }, demo);
  await page.setRequestInterception(true);
  page.on('request', async req => {
    const { origin, pathname } = new URL(req.url());
    if (origin !== 'http://127.0.0.1') return req.abort();
    if (!pathname.startsWith('/api/')) {
      const file = pathname === '/' ? '/index.html' : pathname;
      if (!/^\/(assets\/[\w.-]+|index\.html)$/.test(file)) return req.abort();
      const contentType = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html';
      return req.respond({contentType, body: await readFile(new URL('../dist'+file, import.meta.url))});
    }
    let status = 200, data = [];
    if (pathname === '/api/admin/dashboard') {
      if (missing) status = 404;
      data = {metrics:{dauCount:0,activeRequests:0,canteenOrdersToday:0,totalStudents:0,totalTeachers:0,attendanceRate:0,csiIndex:0}, weeklyActivity:[]};
    }
    if (pathname === '/api/admin/users') data = {users:[],total:0};
    if (pathname === '/api/admin/requests') data = [{id:'req1',title:'Repair',type:'IT',status:'PENDING'}];
    if (req.method() !== 'GET') {
      writes.push(req.method()+' '+pathname);
      status = fail && writes.length === 1 ? 500 : req.method() === 'POST' ? 201 : 200;
      data = {id:'saved', ...JSON.parse(req.postData() || '{}')};
      await delay(500);
      if (page.isClosed()) return;
    }
    return req.respond({status, contentType:'application/json',body:JSON.stringify({status: status < 400 ? 'success':'error',data})});
  });
  await page.goto('http://127.0.0.1/', {waitUntil:'networkidle0'});
  async function click(label) {
    const clicked = await page.evaluate(label => {
      const button = [...document.querySelectorAll('button')].find(b => b.innerText.includes(label));
      button?.click();
      return !!button;
    }, label);
    assert.ok(clicked, label + ' '+ await page.evaluate(() => document.body.innerText.slice(0,350)));
  }
  async function publish() {
    await click('Объявления');
    await page.waitForSelector('form textarea');
    await page.type('form input','Audit');
    await page.type('form textarea','Draft');
    await page.click('form button[type=submit]',{clickCount:2});
  }
  const visible = text => page.waitForFunction(text => document.body.innerText.includes(text), {}, text);
  return {page, click, publish, visible, writes, errors};
}

const success = 'Объявление успешно опубликовано';
test('W5 preserves rejected input and clears the whole cancelled form', async t => {
  const {page, click, writes} = await open(t, {fail:true});
  await click('Пользователи');
  const add = async () => {
    await click('Добавить пользователя');
    await page.waitForSelector('.glass-modal form select');
  };
  const values = () => page.$$eval('.glass-modal form input, .glass-modal form select', fields => fields.map(f => f.value));
  await add();
  const draft = ['Test', 'User', 'test@example.org', 'ADMIN'];
  const fields = await page.$$('.glass-modal form input');
  for (const [i, field] of fields.entries()) await field.type(draft[i]);
  await page.select('.glass-modal form select', 'ADMIN');
  await page.click('.glass-modal form button[type=submit]');
  await page.waitForSelector('.glass-modal .text-red-700');
  assert.deepEqual(await values(), draft);
  await page.click('.glass-modal form button[type=button]');
  await add();
  assert.deepEqual(await values(), ['', '', '', 'STUDENT']);
  assert.equal(await page.$('.glass-modal .text-red-700'), null);
  assert.deepEqual(writes, ['POST /api/admin/users']);
});
test('W1 double submit, 500, retry 201', async t => {
  const {page,publish,visible,writes,errors} = await open(t,{fail:true});
  await publish();
  const draft = () => page.$eval('form textarea', el => el.value);
  await delay(150);
  assert.equal(await draft(),'Draft');
  assert.equal(await page.$eval('form button[type=submit]', el => el.disabled),true);
  await page.waitForSelector('form [role=alert]');
  assert.equal(await draft(),'Draft');
  assert.equal(await page.$eval('form input', el => el.value),'Audit');
  assert.equal(await page.evaluate(text => document.body.innerText.includes(text),success),false);
  assert.deepEqual(writes,['POST /api/admin/announcements']);
  await page.click('form button[type=submit]');
  await visible(success);
  assert.equal(await draft(),'');
  assert.deepEqual(writes,Array(2).fill('POST /api/admin/announcements'));
  assert.deepEqual(errors,[]);
});
test('W2 dashboard 404 still sends announcement', async t => {
  const {publish,visible,writes} = await open(t,{missing:true});
  await publish();
  await visible(success);
  assert.deepEqual(writes,['POST /api/admin/announcements']);
});
test('W2 dashboard 404 still saves request', async t => {
  const {click,visible,writes} = await open(t,{missing:true});
  await click('Заявки');
  await visible('Repair');
  await click('Выполнено');
  await visible('Статус и резолюция заявки сохранены');
  assert.deepEqual(writes,['PATCH /api/admin/requests/req1']);
});
test('W2 explicit demo stays local', async t => {
  const {publish,click,visible,writes} = await open(t,{demo:true});
  await publish();
  await visible('Audit');
  await click('Заявки');
  await visible('Выполнено');
  await click('Выполнено');
  await visible('Статус и резолюция заявки сохранены');
  assert.deepEqual(writes,[]);
});
