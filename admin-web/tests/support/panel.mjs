// Собранная панель (npm run build) в Chrome с подменённым API: один браузер на файл, контекст на тест.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after } from 'node:test';
import puppeteer from 'puppeteer-core';

let launched;
after(async () => (await launched)?.close());

const TODAY = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format();
const user = (id, role, fields = {}) => ({
  id, role, firstName: 'Имя' + id, lastName: 'Фамилия' + id, email: id + '@example.org',
  isActive: true, createdAt: '2026-03-01', updatedAt: '2026-03-01', ...fields,
});
export const TEACHERS = [user('t1', 'TEACHER'), user('t2', 'TEACHER')];
export const STUDENTS = [
  user('s1', 'STUDENT', { groupName: '10-А', isBoarding: true, hasAvatar: true }),
  user('s2', 'STUDENT', { groupName: '10-А', isBoarding: false, hasAvatar: false }),
];
const lesson = (id, startTime, endTime, fields = {}) => ({
  id, subject: 'Алгебра и начала математического анализа', teacherId: 't1', teacherName: 'Фамилияt1 Имяt1',
  startTime, endTime, room: '301', floor: 3, hasHomework: false, ...fields,
});
/** Блюдо в ответе API; незаданные поля пустые. */
export const dish = (id, name, fields = {}) => ({
  id, name, nameEn: null, description: null, descriptionEn: null, category: null, calories: null, protein: null, carbs: null,
  fat: null, weight: null, price: null, imageUrl: null, isVegetarian: false, isVegan: false, allergens: [], ...fields,
});
const DISHES = [
  dish('d1', 'Суп-пюре из шампиньонов', { nameEn: 'Mushroom cream soup', category: 'Супы', calories: 180, weight: 250, price: 120, allergens: ['молоко'] }),
  dish('d2', 'Омлет'),
];
const LUNCHES = [1, 2, 3, 4, 5, 6, 7].map(day => ({ day, mealType: 'LUNCH', dishId: 'd1' }));
/** Понедельник недели со сдвигом от текущей. */
export const monday = (shift = 0) => {
  const date = new Date(TODAY);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7 + shift * 7);
  return date.toISOString().slice(0, 10);
};
/** Недели подряд по запросу from и count; `fill(понедельник)` — содержимое недели. */
export const weeksFrom = (url, fill) => Array.from({ length: Number(url.searchParams.get('count')) }, (_, i) => {
  const date = new Date(url.searchParams.get('from'));
  date.setUTCDate(date.getUTCDate() + i * 7);
  const weekStart = date.toISOString().slice(0, 10);
  return { weekStart, presetId: null, isCustomized: false, items: [], ...fill(weekStart) };
});
const usersPage = users => ({ users, total: users.length, page: 1, totalPages: 1 });

/** 60 дней: столбцов больше, чем помещается подписей. */
export const STATISTICS = {
  options: { groups: ['9-Б', '10-А'], subjects: ['Алгебра', 'Физика'] },
  requests: { open: 12, overdue: 3, created: 51, completed: 40, averageHours: 18.42,
    byType: [{ type: 'MAINTENANCE', count: 22 }, { type: 'IT', count: 15 }],
    byWeek: [{ weekStart: '2026-11-30', created: 9, completed: 7 }, { weekStart: '2026-12-07', created: 42, completed: 33 }] },
  students: { total: 640, active: 412, collectedSince: '2026-11-01',
    byDay: Array.from({ length: 60 }, (_, i) => ({ day: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10), count: i * 3 })) },
  teachers: [{ teacherId: 't1', teacherName: 'Константинопольская Александра', activeDays: 14, lessons: 46, withHomework: 41 }],
};

/** Ответы по умолчанию; тест переопределяет их функцией api(method, pathname, body, url). */
function fixture(pathname, url) {
  switch (pathname) {
    case '/api/admin/dashboard':
      return {
        metrics: {
          totalStudents: 2, totalTeachers: 2, totalAdmins: 1, activeRequests: 1, urgentRequestsCount: 0,
          dauCount: 310, dauPercentage: 23.2, slaComplianceRate: 94.1, csiIndex: null, boardingPresentRate: 0,
          attendanceRate: null, canteenOrdersToday: null,
        },
        weeklyActivity: null,
        sources: {
          dauCount: { available: true, source: 'user sessions', period: 'today' },
          csiIndex: { available: false, source: null, period: null },
          attendanceRate: { available: false, source: null, period: null },
        },
        recentRequests: [], recentAnnouncements: [],
      };
    case '/api/admin/statistics': return STATISTICS;
    case '/api/admin/users': {
      const role = url.searchParams.get('role');
      return usersPage([...STUDENTS, ...TEACHERS].filter(u => !role || u.role === role));
    }
    case '/api/admin/subjects': return [{ id: 'sub1', name: 'Алгебра' }, { id: 'sub2', name: 'Физика' }];
    case '/api/admin/teacher-assignments': return [{ teacherId: 't1', subjectId: 'sub1', createdAt: '2026-03-01' }];
    case '/api/admin/schedules':
      return [
        { id: 'sch-10a', groupId: '10-А', date: TODAY, lessons: [
          lesson('l1', '08:30', '09:15', { hasHomework: true, homeworkDescription: 'Параграф 14' }),
          lesson('l2', '09:30', '10:15', { subject: 'Физика' }),
        ] },
        { id: 'sch-11a', groupId: '11-А', date: TODAY, lessons: [] },
      ];
    case '/api/admin/requests': case '/api/requests/active':
      return ['PENDING', 'IN_PROGRESS', 'PENDING'].map((status, i) => ({
        id: 'request-' + i, type: 'MAINTENANCE', status, priority: 'URGENT', title: 'Не работает проектор ' + i,
        description: 'Описание поломки в кабинете', roomId: '30' + i, createdAt: '2026-03-01', updatedAt: '2026-03-01',
      }));
    case '/api/admin/ratings':
      return [{ id: 'r1', teacherId: 't1', userId: 's1', teacherName: 'Фамилияt1 Имяt1', userName: 'Фамилияs1 Имяs1',
        value: 4, comment: 'Подробно объясняет сложные темы и отвечает на вопросы после урока', status: 'APPROVED', createdAt: '2026-03-01' }];
    case '/api/admin/canteen/dishes': return DISHES;
    case '/api/admin/canteen/presets': return [{ id: 'p1', name: 'Меню 1', items: LUNCHES }];
    case '/api/admin/canteen/weeks':
      return weeksFrom(url, () => ({ presetId: 'p1', isCustomized: false,
        items: LUNCHES.map(item => ({ ...item, name: 'Суп-пюре из шампиньонов', nameEn: null })) }));
    case '/api/admin/announcements':
      return [{ id: 'a1', title: 'Собрание', content: 'Актовый зал', category: 'NEWS', publishedAt: '2026-01-02' }];
    default: break;
  }
  return [];
}

export async function openPanel(t, { role = 'ADMIN', lang = 'ru', width = 1440, height = 900, section, loggedIn = true, api } = {}) {
  launched ??= puppeteer.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  const context = await (await launched).createBrowserContext();
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.setViewport({ width, height });
  const calls = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument((role, lang, loggedIn) => {
    localStorage.setItem('primakov_admin_lang', lang);
    localStorage.setItem('primakov_api_url', '/api');
    if (!loggedIn) return;
    localStorage.setItem('primakov_admin_user', JSON.stringify({ role, firstName: 'Александра', lastName: 'Константинопольская', email: 'administrator@primakov.school' }));
    localStorage.setItem('primakov_admin_token', 'fixture');
  }, role, lang, loggedIn);
  await page.setRequestInterception(true);
  page.on('request', async req => {
    const url = new URL(req.url());
    if (url.origin !== 'http://127.0.0.1') return req.url().startsWith('blob:') || req.url().startsWith('data:') ? req.continue() : req.abort();
    if (!url.pathname.startsWith('/api/')) {
      const file = url.pathname === '/' ? '/index.html' : url.pathname;
      if (!/^\/(assets\/[\w.-]+|index\.html)$/.test(file)) return req.abort();
      const contentType = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html';
      return req.respond({ contentType, body: await readFile(new URL('../../dist' + file, import.meta.url)) });
    }
    // Файл уходит не JSON: тело такого запроса не разбираем
    const isJson = req.headers()['content-type']?.includes('json');
    const body = isJson && req.postData() ? JSON.parse(req.postData()) : undefined;
    calls.push({ method: req.method(), path: url.pathname, body, auth: req.headers().authorization, type: req.headers()['content-type'] });
    const custom = await api?.(req.method(), url.pathname, body, url);
    if (page.isClosed()) return;
    if (custom?.raw) return req.respond(custom.raw);
    const status = custom?.status ?? 200;
    const data = custom && 'data' in custom ? custom.data : fixture(url.pathname, url);
    return req.respond({ status, contentType: 'application/json',
      body: JSON.stringify(status < 400 ? { status: 'success', data } : { status: 'error', error: { message: 'Ошибка сервера' } }) });
  });
  await page.goto('http://127.0.0.1/' + (section ? '#' + section : ''), { waitUntil: 'networkidle0' });

  const visible = text => page.waitForFunction(text => document.body.innerText.includes(text), {}, text);
  async function click(label, root = 'body') {
    const done = await page.evaluate((label, root) => {
      const button = [...document.querySelectorAll(root + ' button')].filter(b => b.offsetParent || b.getClientRects().length)
        .find(b => b.innerText.includes(label) || b.getAttribute('aria-label') === label);
      button?.click();
      return Boolean(button);
    }, label, root);
    assert.ok(done, 'нет кнопки «' + label + '»: ' + (await page.evaluate(() => document.body.innerText.slice(0, 300))));
  }
  const text = () => page.evaluate(() => document.body.innerText);
  return { page, calls, errors, visible, click, text };
}

/** Ждёт конца анимаций после смены ширины: отступ меню меняется плавно, а под нагрузкой начинает позже. */
export const settled = page => page.evaluate(async () => {
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const finite = () => document.getAnimations().filter(a =>
    a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime));
  for (let quiet = 0; quiet < 6;) {
    await frame();
    const running = finite();
    quiet = running.length ? 0 : quiet + 1;
    await Promise.allSettled(running.map(a => a.finished));
  }
});
