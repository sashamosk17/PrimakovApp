// node scripts/measure.mjs <файл.json> <имя=url>… — открытие карты в воспроизводимых условиях: 9 Мбит/с, 170 мс, процессор ×4, телефон 390×844×3, пустой кэш.
// Имя с окончанием «Page» — без рабочего потока: Chrome не замедляет его вместе со страницей, поэтому это верхняя граница времени на слабом телефоне.
// Для каждой карты: сколько передано на самом деле, три момента открытия, плавность движения, память процессов.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const [out, ...targets] = process.argv.slice(2), runs = 3;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const median = values => values.toSorted((a, b) => a - b)[values.length >> 1];
const quantile = (values, q) => values.toSorted((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * q))];

/** Моменты открытия снаружи одинаковы для обеих карт: спрашиваем саму карту в каждом кадре. */
const watch = () => {
  const seen = (window.__seen = {}), view = () => document.querySelector('#map')?.view;
  const tick = () => {
    const now = performance.now(), marks = name => performance.getEntriesByName(name)[0]?.startTime;
    if (marks('map:first-image') ?? (window.mapVisible?.() && now)) seen.firstImage ??= marks('map:first-image') ?? now;
    if (marks('map:sharp') ?? ((view()?.isSharp || window.mapSharp?.()) && now)) seen.sharp ??= marks('map:sharp') ?? now;
    if (!seen.sharp) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

function processMemory(info) {
  const kinds = new Map(info.map(p => [p.id, p.type])), list = [...kinds.keys()].join(',');
  if (process.platform !== 'win32') return {};
  const rows = [JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', `Get-Process -Id ${list} -ErrorAction SilentlyContinue | Select-Object Id,PrivateMemorySize64 | ConvertTo-Json`]).toString())].flat();
  const total = {};
  for (const { Id, PrivateMemorySize64 } of rows) if (['renderer', 'GPU'].includes(kinds.get(Id))) total[kinds.get(Id)] = (total[kinds.get(Id)] ?? 0) + Math.round(PrivateMemorySize64 / 1048576);
  return total;
}

async function measure(url, isPageOnly) {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--lang=ru-RU'] });
  try {
    const page = await browser.newPage(), session = await page.createCDPSession();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions', { offline: false, latency: 170, downloadThroughput: 9e6 / 8, uploadThroughput: 9e6 / 8 });
    await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    let bytes = 0;
    const foreign = new Set();
    session.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; });
    page.on('request', r => { if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) foreign.add(new URL(r.url()).host); });
    if (isPageOnly) await page.evaluateOnNewDocument(() => { delete window.Worker; });
    await page.evaluateOnNewDocument(watch);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__seen.sharp, { timeout: 60000 });
    const seen = await page.evaluate(() => window.__seen);
    // Код рабочего потока грузит он сам, поэтому события страницы его не видят
    bytes += await page.evaluate(() => performance.getEntriesByType('resource').filter(r => /worker-[\w-]+\.js$/.test(r.name)).reduce((sum, r) => sum + r.transferSize, 0));
    const initial = bytes;
    await pause(1500);
    const memory = processMemory((await (await browser.target().createCDPSession()).send('SystemInfo.getProcessInfo')).processInfo);

    // Плавность — без замедления процессора: оно искажает работу видеокарты
    await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.evaluate(() => { const times = (window.__frames = []); const tick = t => { times.push(t); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
    const touch = (type, points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const from = await page.evaluate(() => window.__frames.length);
    await touch('touchStart', [[195, 500]]);
    for (let i = 0; i < 40; i++) { await touch('touchMove', [[195 + 90 * Math.sin(i / 6), 500 + 110 * Math.sin(i / 9)]]); await pause(14); }
    await touch('touchEnd', []);
    await pause(400);
    await touch('touchStart', [[175, 480], [215, 520]]);
    for (let i = 0; i < 40; i++) { const d = 20 + 3 * i; await touch('touchMove', [[195 - d, 500 - d], [195 + d, 500 + d]]); await pause(14); }
    await touch('touchEnd', []);
    await pause(900);
    const gaps = (await page.evaluate(n => window.__frames.slice(n), from)).map((t, i, all) => (i ? t - all[i - 1] : 0)).slice(1);
    return {
      transferredKb: Math.round(initial / 102.4) / 10, totalKb: Math.round(bytes / 102.4) / 10, foreign: [...foreign],
      firstImageMs: Math.round(seen.firstImage), sharpMs: Math.round(seen.sharp), rendererMb: memory.renderer, gpuMb: memory.GPU,
      frameP50: +quantile(gaps, 0.5).toFixed(1), frameP95: +quantile(gaps, 0.95).toFixed(1), frameP99: +quantile(gaps, 0.99).toFixed(1), frameMax: +Math.max(...gaps).toFixed(1),
    };
  } finally {
    await browser.close();
  }
}

const results = {};
for (const target of targets) {
  const [, name, url] = /^(\w+)=(.+)$/.exec(target), all = [];
  for (let i = 0; i < runs; i++) all.push(await measure(url, name.endsWith('Page')));
  results[name] = Object.fromEntries(Object.keys(all[0]).map(k => [k, typeof all[0][k] === 'number' ? median(all.map(r => r[k])) : all[0][k]]));
  results[name].runs = all;
}
writeFileSync(out, JSON.stringify(results, null, 2));
console.table(Object.fromEntries(Object.entries(results).map(([k, { runs: _, foreign, ...r }]) => [k, { ...r, foreign: foreign.join() }])));
