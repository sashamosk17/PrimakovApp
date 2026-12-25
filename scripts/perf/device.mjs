// Замеры на подключённом Android-устройстве. Описание — docs/engineering/performance.md.
// node scripts/perf/device.mjs [app|map] memory|frames|cycles|full|stress [--out файл.json] [--label имя] [-- доп. аргументы am start]
// app — весь путь по приложению (memory и frames), map — подробный сценарий карты (по умолчанию), stress — 20 полных проходов по карте.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMeminfo } from './lib.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const scenario = ['app', 'map'].includes(args[0]) ? args.shift() : 'map';
const mode = args[0];
if (!(scenario === 'app' ? ['memory', 'frames'] : ['memory', 'frames', 'cycles', 'full', 'stress']).includes(mode)) throw Error('Usage: node scripts/perf/device.mjs [app|map] memory|frames|cycles|full|stress [--out file] [--label name] [-- am start args]');
const option = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const extra = args.includes('--') ? args.slice(args.indexOf('--') + 1) : [];
const pkg = process.env.BENCH_PACKAGE ?? 'com.example.primakov_app.bench';
const sdk = join(process.env.ANDROID_HOME ?? join(process.env.LOCALAPPDATA ?? '', 'Android/Sdk'), 'platform-tools/adb.exe');
const adb = existsSync(sdk) ? sdk : 'adb';
const dir = '/data/local/tmp/primakov_bench';

function run(...a) {
  const r = spawnSync(adb, a, { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw Error(`adb ${a.slice(0, 3).join(' ')}: ${r.stderr || r.error}`);
  return r.stdout;
}
const shell = c => run('shell', c);

shell(`mkdir -p ${dir}`);
// Мост в Git Bash портит пути /data/...: из него запускать с MSYS_NO_PATHCONV=1
run('push', join(root, 'backend/src/infrastructure/database/demo/demoIndoor.json'), `${dir}/indoor.json`);
shell(`echo '${JSON.stringify({ scenario, mode, warm: args.includes('--warm') })}' > ${dir}/config.json; chmod 755 ${dir}; chmod 644 ${dir}/*`);
shell(`am force-stop ${pkg}; logcat -c; input keyevent KEYCODE_WAKEUP`);
const started = /TotalTime: (\d+)/.exec(shell(`am start -W -n ${pkg}/com.example.primakov_app.MainActivity ${extra.join(' ')}`))?.[1];

const steps = [];
let current = null, isDone = false, problem = null;
const log = spawn(adb, ['logcat', '-v', 'raw', '-s', 'flutter']);
let tail = '';
log.stdout.on('data', chunk => {
  const lines = (tail + chunk).split(/\r?\n/);
  tail = lines.pop();
  for (const line of lines) {
    if (!line.startsWith('BENCH ')) continue;
    const { event, ...data } = JSON.parse(line.slice(6));
    if (event === 'begin') steps.push(current = { ...data, samples: [] });
    if (event === 'end') { Object.assign(current, data); current = null; }
    if (event === 'error') problem = data.message;
    if (event === 'done') isDone = true;
  }
});
const meminfo = () => new Promise((resolve, reject) => {
  const p = spawn(adb, ['shell', 'dumpsys', 'meminfo', pkg]);
  let out = '';
  p.stdout.on('data', d => { out += d; });
  p.on('close', () => resolve(parseMeminfo(out))).on('error', reject);
});
const limit = mode === 'stress' ? 900 : 240, until = Date.now() + limit * 1000;
while (!isDone && Date.now() < until) {
  // dumpsys останавливает приложение на десятки мс: при замере кадров память не снимаем
  if (mode === 'frames') { await new Promise(r => setTimeout(r, 200)); continue; }
  const step = current, sample = await meminfo();
  if (step && step === current && sample.pss) {
    step.samples.push(sample);
    if (!sample.egl) problem ??= 'Экран был выключен: буферов экрана нет, прогон недействителен';
  }
}
log.kill();
if (!isDone) problem ??= 'Сценарий не завершился за ' + limit + ' с';

const memory = [];
for (const s of steps) {
  const { samples } = s;
  delete s.samples;
  if (!samples.length) continue;
  s.memory = samples.at(-1);
  s.peak = Object.fromEntries(Object.keys(s.memory).map(k => [k, Math.max(...samples.map(x => x[k]))]));
  memory.push({ step: s.step, overBlank: Math.round(s.memory.pss - (memory[0]?.pss ?? s.memory.pss)), ...s.memory, peakPss: s.peak.pss, peakGl: s.peak.gl, images: s.imageCacheMb, tileMb: s.tileMb });
}
const device = shell('getprop ro.product.model; getprop ro.build.version.release; wm size').trim().split(/\r?\n/).join(', ');
const result = { label: option('--label'), scenario, mode, date: new Date().toISOString(), device, package: pkg, coldStartMs: Number(started), problem, steps };
const out = option('--out') ?? join(root, '.local-check/perf', `${option('--label') ?? 'device'}-${scenario}-${mode}.json`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(result, null, 1) + '\n');
if (memory.length) console.table(memory);
if (mode === 'frames') console.table(steps.map(({ step, actionMs, firstImageMs, interactiveMs, sharpMs, frames, idleFrames, uiP50, uiP95, uiP99, uiMax, rasterP50, rasterP95, rasterP99, rasterMax, over16 }) => ({ step, actionMs, firstImageMs, interactiveMs, sharpMs, frames, idleFrames, uiP50, uiP95, uiP99, uiMax, rasterP50, rasterP95, rasterP99, rasterMax, over16 })));
console.log(`cold start ${started} ms; ${out}`);
if (problem) { console.error(problem); process.exitCode = 1; }
