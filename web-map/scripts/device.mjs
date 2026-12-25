// node scripts/device.mjs <файл.json> [порт карты] — плавность и память карты в Chrome на подключённом планшете, касания настоящие (adb).
// Третий аргумент — код, который выполнится на странице перед замером движения: им отключают части рисования, чтобы найти дорогую.
// Подключается только к вкладке карты, остальные вкладки не трогает.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';

const [out, port = '5181', patch = ''] = process.argv.slice(2), adbPath = process.env.ADB ?? `${homedir()}/AppData/Local/Android/Sdk/platform-tools/adb.exe`;
const adb = (...args) => execFileSync(adbPath, args, { encoding: 'utf8' }), pause = ms => new Promise(resolve => setTimeout(resolve, ms));
adb('reverse', `tcp:${port}`, `tcp:${port}`);
adb('forward', 'tcp:9333', 'localabstract:chrome_devtools_remote');
adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `http://localhost:${port}/`, 'com.android.chrome');
await pause(5000);
const target = (await (await fetch('http://127.0.0.1:9333/json/list')).json()).find(t => t.type === 'page' && t.url.startsWith(`http://localhost:${port}/`));
const socket = new WebSocket(target.webSocketDebuggerUrl.replace(/\/\/[^/]+/, '//127.0.0.1:9333'));
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let id = 0;
const waiting = new Map();
socket.onmessage = ({ data }) => { const m = JSON.parse(data); waiting.get(m.id)?.(m.result); };
const send = (method, params = {}) => new Promise(resolve => { waiting.set(++id, resolve); socket.send(JSON.stringify({ id, method, params })); });
const run = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;

await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.enable');
const opened = [];
for (let i = 0; i < (patch ? 1 : 5); i++) {
  await send('Page.reload');
  await pause(2500);
  opened.push(await run(`Object.fromEntries(['first-image','interactive','sharp'].map(n => [n, Math.round(performance.getEntriesByName('map:' + n)[0]?.startTime)]))`));
}
const box = await run(`({ w: innerWidth, h: innerHeight, d: devicePixelRatio, top: (screen.height - innerHeight) * devicePixelRatio, screenH: screen.height * devicePixelRatio })`);
if (patch) await run(`${patch};0`);
// Рывок — это задержка кадра, который карта попросила, рисуя предыдущий. Кадр после паузы (жест, таймер) рывком не считается: до него карта стояла
await run(`window.__f = []; { const next = window.requestAnimationFrame.bind(window); let isDrawing = false; window.requestAnimationFrame = f => { const isNext = isDrawing; return next(t => { __f.push([t, isNext]); isDrawing = true; try { f(t); } finally { isDrawing = false; } }); }; } 0`);
const cx = Math.round(box.w * box.d / 2), cy = 900, steps = {};
const swipe = (dx, dy, ms) => adb('shell', 'input', 'swipe', cx, cy, cx + dx, cy + dy, ms);
const step = async (name, action) => {
  const from = await run('__f.length');
  await action();
  await pause(1300);
  const all = await run(`__f.slice(${from})`);
  const gaps = all.slice(1).flatMap(([t, isNext], i) => (isNext ? [t - all[i][0]] : [])).sort((a, b) => a - b), at = q => +gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))].toFixed(1);
  steps[name] = { frames: gaps.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1), over17: gaps.filter(g => g > 17.5).length };
};
const view = `document.querySelector('#map').view`;
await step('pan', async () => { swipe(-700, -200, 500); swipe(700, 200, 500); });
await step('zoomIn', async () => { for (let i = 0; i < 3; i++) { await run(`${view}.zoomBy(1.7)`); await pause(500); } });
await step('panNear', async () => { swipe(-700, -200, 300); swipe(700, 300, 300); swipe(500, -200, 200); });
await step('home', () => run(`${view}.showAll()`));
await step('select', () => run(`location.hash = 'school-8-11'`));
const heap = await run('performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null'), tilesMb = await run(`Math.round(${view}.bytes / 1048576)`);
await step('theme', () => run(`document.querySelector('.controls button').click()`));
await run(`document.querySelector('.controls button').click()`);
const result = { opened, viewport: box, steps, heapMb: heap, tilesMb };
writeFileSync(out, JSON.stringify(result, null, 2));
console.log(JSON.stringify(opened), JSON.stringify(box), 'куча', heap, 'тайлы', tilesMb);
console.table(steps);
socket.close();
adb('forward', '--remove', 'tcp:9333');
