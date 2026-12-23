// Run after npm run build with Chrome and the workspace puppeteer-core.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

async function open(t, { missing = false, demo = false, temporary = false, csv = false, unauthorized = false, fail = false } = {}) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.setViewport({ width: 1440, height: 900 });
  const reads = [], errors = [], writes = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument(({demo,temporary}) => {
    if (temporary) return;
    localStorage.setItem('primakov_admin_user', JSON.stringify({role:'ADMIN', firstName:'Test', lastName:'QA'}));
    localStorage.setItem('primakov_admin_token', demo ? 'demo-admin-token' : 'fixture');
    localStorage.setItem('primakov_demo_mode', String(demo));
    localStorage.setItem('primakov_api_url', '/api');
  }, {demo,temporary});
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
    if (req.method() === 'GET') reads.push(new URL(req.url()));
    if (pathname === '/api/announcements') {
      if (unauthorized) status=401;
      data=Array.from({length:7},(_,i)=>({id:String(i),title:'Item '+i,content:'Text',category:'NEWS',publishedAt:'2026-01-02'}));
    }
    if (pathname === '/api/admin/dashboard') {
      if (missing) status = 404;
      data = {metrics:{dauCount:0,activeRequests:0,canteenOrdersToday:0,totalStudents:0,totalTeachers:0,attendanceRate:0,csiIndex:0}, weeklyActivity:[]};
    }
    if (pathname.startsWith('/api/canteen/menu/')) {
      if (pathname.endsWith('2026-03-02')) status=500;
      if (pathname.endsWith('2026-03-03')) await delay(700);
      data=[{id:'m',mealType:'LUNCH',date:pathname.slice(-10),items:[{id:'d',name:'Dish'+pathname.slice(-10),allergens:[],price:1,calories:1}]}];
    }
    if (pathname === '/api/admin/users') data = {users:[],total:0,page:1,totalPages:1};
    if (csv && pathname === '/api/admin/users') {
      const current=Number(new URL(req.url()).searchParams.get('page'));
      const users=Array.from({length:current===1?15:1},(_,i)=>({
        id:String(i), firstName:'Student', lastName:current===1?'First'+i:'Second"Name',
        groupName:current===1?'10А':'11А', email:'user'+i+'@example.org',
        role:'STUDENT', isActive:true, createdAt:'2026-03-01',
      }));
      data={users,page:current,totalPages:2,total:16};
    }
    if (pathname === '/api/admin/requests') data = [{id:'req1',title:'Repair',type:'IT',status:'PENDING'}];
    if (req.method() !== 'GET') {
      writes.push(req.method()+' '+pathname);
      status = fail && writes.length === 1 ? 500 : req.method() === 'POST' ? 201 : 200;
      data = {id:'saved', ...JSON.parse(req.postData() || '{}')};
      if (temporary && pathname === '/api/auth/login') {
        data={user:{firstName:'Test',lastName:'QA',role:'ADMIN',mustChangePassword:true},token:'temporary'};
      }
      if (temporary && pathname === '/api/users/me/password') {
        status=req.headers().authorization==='Bearer temporary'?200:401;
        data={token:'renewed'};
      }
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
  return {reads, page, click, publish, visible, writes, errors};
}

const success = 'Объявление успешно опубликовано';
test('W5 preserves rejected input and clears the whole cancelled form', async t => {
  const {page, click, writes} = await open(t, {fail:true});
  await click('Пользователи');
  const add = async () => {
    await click('Добавить пользователя');
    await page.waitForSelector('.glass-modal form select');
  };
  const values = () => page.$$eval('.glass-modal form input:not([type=checkbox]), .glass-modal form select', fields => fields.map(f => f.value));
  await add();
  const draft = ['Test', 'User', 'test@example.org', 'ADMIN'];
  const fields = await page.$$('.glass-modal form input:not([type=checkbox])');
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

test('W7 session ends on unauthorized list',async t=>{
 const {page,click}=await open(t,{unauthorized:true});
 await click('Объявления');
 await page.waitForSelector('input[type=password]');
 assert.equal(await page.evaluate(()=>localStorage.getItem('primakov_admin_token')),null);
});
test('P1A only users reload and keep search',async t=>{
 const {page,click,reads}=await open(t);
 await click('Пользователи');
 await page.type('form input[placeholder]','Alice');
 await page.keyboard.press('Enter');
 await delay(450);
 reads.length=0;
 await click('Учителя');
 await delay(450);
 assert.deepEqual(reads.map(u=>[u.pathname,u.searchParams.get('role'),u.searchParams.get('search')]),[['/api/admin/users','TEACHER','Alice']]);
});
test('W6 full announcements available independently',async t=>{
 const {click,visible}=await open(t);
 await click('Объявления');
 await visible('Item 6');
});

test('W9 preserves a draft across cancellation, history and reload, clears at logout', async t => {
  const { page, click, errors } = await open(t);
  await click('Объявления');
  await page.waitForSelector('form textarea');
  await page.type('form textarea', 'Draft');
  const draft = () => page.$eval('form textarea', el => el.value);
  page.once('dialog', dialog => dialog.dismiss());
  await click('Пользователи');
  await page.waitForFunction(() => location.hash === '#announcements');
  assert.equal(await draft(), 'Draft');
  page.once('dialog', dialog => dialog.accept());
  await click('Пользователи');
  await page.waitForSelector('header input');
  await page.goBack();
  await page.waitForSelector('form textarea');
  assert.equal(await draft(), 'Draft');
  page.once('dialog', dialog => dialog.accept());
  await page.goForward();
  await page.waitForSelector('header input');
  await page.reload();
  await page.waitForSelector('header input');
  assert.equal(new URL(page.url()).hash, '#users');
  await click('Выйти');
  await page.waitForSelector('input[type=password]');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('primakov_announcement_draft')), null);
  assert.deepEqual(errors, []);
});

test('U3 keyboard can close AddUser and return to the opener', async t => {
  const { page, click } = await open(t);
  await click('Пользователи');
  await page.waitForSelector('header input');
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.innerText.includes('Добавить пользователя')));
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.innerText.includes('Добавить пользователя')).focus());
  await page.keyboard.press('Enter');
  await page.waitForSelector('dialog[open]');
  assert.ok(await page.$$eval('dialog input,dialog select', els => els.length === 5 && els.every(el => el.labels.length === 1)));
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => !!document.activeElement.closest('dialog')));
  await page.keyboard.press('Escape');
  await page.waitForSelector('dialog', {hidden: true});
  assert.ok(await page.evaluate(() => document.activeElement.innerText.includes('Добавить пользователя')));
});

test('W3 live dashboard distinguishes real zero and estimates',async t=>{
 const {page,visible}=await open(t);
 await visible('Активных сегодня');
 assert.equal(await page.$eval('[data-metric="activeRequests"]',el=>el.textContent),'0');
});
test('W4 no stale menu on failure or late response',async t=>{
 const {page,click,visible}=await open(t);
 await click('Столовая');
 const date='input[type=date]';
 await page.waitForSelector(date);
 const change = day=>page.$eval(date,(el,day)=>{
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'2026-03-0'+day);
   el.dispatchEvent(new Event('input',{bubbles:true}));
 },day);
 await change(1);
 await visible('Dish2026-03-01');
 await change(2);
 await visible('Меню недоступно');
 assert.equal(await page.evaluate(()=>document.body.innerText.includes('Dish')),false);
 await change(3);
 await delay(120);
 await change(4);
 await visible('Dish2026-03-04');
 await delay(800);
 await visible('Dish2026-03-04');
});

test('P3A cold navigation to menu',async t=>{
 const {page}=await open(t);
 const samples=[];
 for(let i=0;i<5;i++){
   await page.setCacheEnabled(false);
   await page.goto('http://127.0.0.1/',{waitUntil:'networkidle0'});
   samples.push(await page.evaluate(async()=>{
     const start=performance.now();
     [...document.querySelectorAll('button')].find(b=>b.innerText.includes('Столовая')).click();
     while(!document.querySelector('input[type=date]')){
       if(performance.now()-start>4000)throw new Error('No menu');
       await new Promise(requestAnimationFrame);
     }
     return performance.now()-start;
   }));
 }
 console.log('Cold median ms',samples.sort((a,b)=>a-b)[2]);
});

test('U1 U2 no remote fonts, scrollable login and accessible mobile navigation', async t => {
  const { page, click, errors } = await open(t);
  const sizes = [[320,568], [667,375], [390,844], [1440,900]];
  for (const [width, height] of sizes) {
    await page.setViewport({ width, height });
    await page.emulateMediaFeatures([{name:'prefers-color-scheme',value: width === 390 ? 'dark' : 'light'}]);
    await delay(350); // Wait for the desktop margin transition after resizing.
    const overflow = await page.evaluate(() => [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).map(el => el.tagName + '.' + el.className).slice(0,6));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'dashboard ' + width + ' ' + overflow);
    const lightSurface = await page.$eval('header', el => {
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.fillStyle = getComputedStyle(el).backgroundColor;
      ctx.fillRect(0,0,1,1);
      return ctx.getImageData(0,0,1,1).data.slice(0,3).every(c => c >= 250);
    });
    assert.ok(lightSurface);
    if (width < 1024) {
      assert.equal(await page.$eval('aside', el => getComputedStyle(el).display), 'none');
      await page.click('header button[aria-label="Открыть меню"]');
      await page.waitForSelector('aside', {visible: true});
      assert.ok(await page.evaluate(() => !!document.activeElement.closest('aside')));
      await page.keyboard.press('Escape');
      await page.waitForSelector('aside', {hidden: true});
    }
  }
  await click('Выйти');
  await page.waitForSelector('input[type=password]');
  assert.ok(await page.$$eval('input', fields => fields.every(field => field.labels.length === 1)));
  for (const [width, height] of sizes) {
    await page.setViewport({ width, height });
    await page.emulateMediaFeatures([{name:'prefers-color-scheme',value: width === 390 ? 'dark' : 'light'}]);
    const contrast = await page.$eval('label', el => {
      const ctx = document.createElement('canvas').getContext('2d');
      function luminance(color) {
        ctx.fillStyle = color;
        ctx.fillRect(0,0,1,1);
        const channels = [...ctx.getImageData(0,0,1,1).data].slice(0,3).map(n => n/255)
          .map(c => c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4);
        return channels[0]*0.2126 + channels[1]*0.7152 + channels[2]*0.0722;
      }
      return (luminance(getComputedStyle(el.closest('form').parentElement).backgroundColor)+0.05)
        / (luminance(getComputedStyle(el).color)+0.05);
    });
    assert.ok(contrast >= 4.5, 'label contrast ' + contrast);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'login ' + width);
    await page.evaluate(() => document.querySelector('h2').scrollIntoView({block:'center'}));
    assert.ok(await page.$eval('h2', h => h.getBoundingClientRect().top >= 0));
    await page.evaluate(() => document.querySelector('form button[type=submit]').scrollIntoView({block:'center'}));
    assert.ok(await page.$eval('form button[type=submit]', b => b.getBoundingClientRect().bottom <= innerHeight));
  }
  assert.deepEqual(errors, []);
});

test('W8 export only page two, escaping a quote',async t=>{
  const {page,click,visible}=await open(t,{csv:true});
  await click('Пользователи');
  await visible('First14');
  await click('Вперед');
  await visible('Second"Name');
  await page.evaluate(()=>{
    URL.createObjectURL=blob=>{window.contents=blob.text();return 'blob:test'};
    HTMLAnchorElement.prototype.click=function(){window.file=this.download};
  });
  await click('CSV текущей страницы');
  const contents=await page.evaluate(()=>window.contents);
  assert.match(contents,/"Second""Name"/);
  assert.doesNotMatch(contents,/First/);
  assert.match(await page.evaluate(()=>window.file),/page_2/);
});

test('W7 forced change keeps temporary credentials out of storage',async t=>{
  const {page,reads,visible}=await open(t,{temporary:true});
  await page.type('input[type=password]','Temporary-1');
  await page.click('button[type=submit]');
  await page.waitForSelector('#new-password');
  const stored=()=>page.evaluate(()=>localStorage.getItem('primakov_admin_token'));
  assert.equal(await stored(),null);
  assert.equal(reads.length,0);
  for(const field of ['#new-password','#confirm-password']) await page.type(field,'Fresh-0000-example');
  await page.click('button[type=submit]');
  await visible('Активных сегодня');
  assert.equal(await stored(),'renewed');
});

test('AW-26 publication clearly reaches everyone', async t => {
  const {page, click} = await open(t);
  await click('Объявления');
  await page.waitForSelector('form textarea');
  assert.match(await page.$eval('form', form => form.innerText), /Увидят все/);
  assert.equal(await page.$$eval('form select', fields => fields.length), 1);
});
