// Замеры карты на подключённом Android-устройстве. Описание — docs/engineering/performance.md.
// node scripts/perf/device.mjs memory|frames|cycles|full [--out файл.json] [--label имя] [-- доп. аргументы am start]
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const mode = args[0];
if (!['memory', 'frames', 'cycles', 'full'].includes(mode)) throw Error('Usage: node scripts/perf/device.mjs memory|frames|cycles|full [--out file] [--label name] [-- am start args]');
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

export function parseMeminfo(text) {
  const kb = re => Number(re.exec(text)?.[1] ?? 0);
  const mb = v => Math.round(v / 102.4) / 10;
  return {
    pss: mb(kb(/TOTAL PSS:\s+(\d+)/)), gl: mb(kb(/^\s+GL mtrack\s+(\d+)/m)), egl: mb(kb(/EGL mtrack\s+(\d+)/)),
    native: mb(kb(/Native Heap\s+(\d+)/)), dart: mb(kb(/^\s+Unknown\s+(\d+)/m)),
  };
}

shell(`mkdir -p ${dir}`);
run('push', join(root, 'backend/src/infrastructure/database/demo/demoIndoor.json'), `${dir}/indoor.json`);
shell(`echo '{"mode":"${mode}","flags":"${process.env.BENCH_FLAGS ?? ''}"}' > ${dir}/config.json; chmod 755 ${dir}; chmod 644 ${dir}/*`);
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
const until = Date.now() + 240_000;
while (!isDone && Date.now() < until) {
  // dumpsys останавливает приложение на десятки мс: при замере кадров память не снимаем
  if (mode === 'frames') { await new Promise(r => setTimeout(r, 200)); continue; }
  const step = current, sample = await meminfo();
  if (step && step === current && sample.pss) step.samples.push(sample);
}
log.kill();
if (!isDone) problem ??= 'Сценарий не завершился за 240 с';

const memory = [];
for (const s of steps) {
  const { samples } = s;
  delete s.samples;
  if (!samples.length) continue;
  s.memory = samples.at(-1);
  s.peak = Object.fromEntries(Object.keys(s.memory).map(k => [k, Math.max(...samples.map(x => x[k]))]));
  memory.push({ step: s.step, ...s.memory, peakPss: s.peak.pss, peakGl: s.peak.gl, tiles: s.tiles, tileMb: s.tileMb });
}
const device = shell('getprop ro.product.model; getprop ro.build.version.release; wm size').trim().split(/\r?\n/).join(', ');
const result = { label: option('--label'), mode, date: new Date().toISOString(), device, package: pkg, coldStartMs: Number(started), problem, steps };
const out = option('--out') ?? join(root, '.local-check/perf', `${option('--label') ?? 'device'}-${mode}.json`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(result, null, 1) + '\n');
if (memory.length) console.table(memory);
if (mode === 'frames') console.table(steps.map(({ step, actionMs, frames, uiP50, uiP95, uiMax, rasterP50, rasterP95, rasterP99, rasterMax, over16 }) => ({ step, actionMs, frames, uiP50, uiP95, uiMax, rasterP50, rasterP95, rasterP99, rasterMax, over16 })));
console.log(`cold start ${started} ms; ${out}`);
if (problem) { console.error(problem); process.exitCode = 1; }
