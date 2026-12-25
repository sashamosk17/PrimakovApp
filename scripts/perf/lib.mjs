import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

/** Память процесса из `dumpsys meminfo`, МБ. GL и EGL — разное: текстуры и буферы экрана. */
export function parseMeminfo(text) {
  const mb = re => Math.round(Number(re.exec(text)?.[1] ?? 0) / 102.4) / 10;
  return {
    pss: mb(/TOTAL PSS:\s+(\d+)/), rss: mb(/TOTAL RSS:\s+(\d+)/), gl: mb(/^\s+GL mtrack\s+(\d+)/m), egl: mb(/^\s+EGL mtrack\s+(\d+)/m),
    native: mb(/^\s+Native Heap\s+(\d+)/m), unknown: mb(/^\s+Unknown\s+(\d+)/m),
  };
}

export function filesIn(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? filesIn(join(dir, e.name)) : [join(dir, e.name)]);
}

const sum = values => values.reduce((a, b) => a + b, 0);
const slash = path => path.replaceAll('\\', '/');

/** Git на Windows меняет переводы строк в тексте: без этого размер зависел бы от машины. */
function contentOf(path) {
  const data = readFileSync(path);
  return /\.(json|svg)$/.test(path) ? Buffer.from(data.toString('utf8').replaceAll('\r\n', '\n')) : data;
}

/** Ассеты из репозитория: размеры, одинаковые файлы и те, что нигде в коде не названы. */
export function assetReport(flutterDir) {
  const files = filesIn(join(flutterDir, 'assets')).map(path => {
    const data = contentOf(path);
    return { path: slash(relative(flutterDir, path)), bytes: data.length, hash: createHash('sha256').update(data).digest('hex') };
  });
  const code = [join(flutterDir, 'pubspec.yaml'), ...filesIn(join(flutterDir, 'lib'))].filter(f => /\.(dart|yaml)$/.test(f)).map(f => readFileSync(f, 'utf8')).join('\n');
  const byHash = [...new Set(files.map(f => f.hash))].map(hash => files.filter(f => f.hash === hash)).filter(group => group.length > 1);
  return {
    metrics: {
      assetsBytes: sum(files.map(f => f.bytes)),
      fontsBytes: sum(files.filter(f => /\.(ttf|otf)$/.test(f.path)).map(f => f.bytes)),
      campusGeometryGzipBytes: gzipSync(contentOf(join(flutterDir, 'assets/campus/campus_map.json')), { level: 9 }).length,
      duplicateAssets: sum(byHash.map(group => group.length - 1)),
      unusedAssetsBytes: sum(files.filter(f => !code.includes(f.path)).map(f => f.bytes)),
    },
    duplicates: byHash.map(group => group.map(f => f.path)),
    unused: files.filter(f => !code.includes(f.path)).map(f => f.path),
    largest: files.toSorted((a, b) => b.bytes - a.bytes).slice(0, 10).map(({ path, bytes }) => ({ path, bytes })),
  };
}

/** Состав APK/AAB по каталогу zip: сжатые размеры, без распаковки. */
export function archiveReport(file) {
  const data = readFileSync(file), end = data.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0) throw Error(`${file}: не zip-архив`);
  const groups = {};
  let at = data.readUInt32LE(end + 16);
  for (let i = data.readUInt16LE(end + 10); i > 0; i--) {
    const nameLength = data.readUInt16LE(at + 28), name = data.toString('utf8', at + 46, at + 46 + nameLength);
    const group = /lib\/[^/]+\/(libapp|libflutter)\.so$/.exec(name)?.[1] ?? /(^|\/)(flutter_assets|lib|res|classes\d*\.dex|META-INF)/.exec(name)?.[2].replace(/\d*\.dex/, '.dex') ?? 'other';
    groups[group] = (groups[group] ?? 0) + data.readUInt32LE(at + 20);
    at += 46 + nameLength + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
  }
  return { metrics: { apkBytes: data.length }, groups };
}

/** Сколько скачает браузер на базе Chromium при первом входе: gzip, один вариант движка. */
export function webReport(dir) {
  // Нет файла — исключение: иначе переезд движка выглядел бы как экономия
  const gzip = name => gzipSync(readFileSync(join(dir, name)), { level: 9 }).length;
  const parts = { js: gzip('main.dart.js'), engine: gzip('canvaskit/chromium/canvaskit.wasm') };
  return { metrics: { webJsGzipBytes: parts.js, webInitialGzipBytes: parts.js + parts.engine }, parts };
}

const screens = ['home', 'schedule', 'services', 'profile', 'canteen', 'map'];

/** Показатели из результатов device.mjs. Берётся худший прогон: хороший бывает случайно. */
export function deviceMetrics(results) {
  const metrics = {};
  const worst = (name, value) => { if (Number.isFinite(value)) metrics[name] = Math.max(metrics[name] ?? 0, value); };
  // Ноль у кадров и моментов открытия значит, что их не записали
  const worstTime = (name, value) => worst(name, value || undefined);
  for (const { scenario = 'map', mode, coldStartMs, steps, problem } of results) {
    if (problem || !steps.length) throw Error(`Прогон ${mode} недействителен: ${problem ?? 'нет шагов'}`);
    worst('coldStartMs', coldStartMs);
    if (mode === 'frames') {
      for (const s of steps) {
        for (const p of ['P50', 'P95', 'P99', 'Max']) { worstTime(`${scenario}Ui${p}Ms`, s[`ui${p}`]); worstTime(`${scenario}Raster${p}Ms`, s[`raster${p}`]); }
        // Видно, отвечает и чётко — три разных момента: ни один не заменяет другой
        if (s.step === 'open') { worstTime('mapFirstImageMs', s.firstImageMs); worstTime('mapInteractiveMs', s.interactiveMs); worstTime('mapSharpMs', s.sharpMs); }
      }
    } else if (scenario === 'app') {
      const pss = name => steps.find(s => s.step === name)?.memory?.pss;
      const blank = pss('blank');
      if (!blank) throw Error('В прогоне нет памяти пустой страницы (шаг blank): относительные показатели не посчитать');
      const over = (name, value, base) => { if (value && base) worst(name, Math.round(value - base)); };
      for (const s of screens) over(`${s}OverBlankMb`, pss(s), blank);
      over('mapOverHomeMb', pss('map'), pss('homeAgain'));
      over('retainedAfterMapMb', pss('mapClosed'), pss('canteenClosed'));
      for (const s of steps) over('appPeakOverBlankMb', s.peak?.pss, blank);
    } else {
      for (const s of steps) {
        if (s.step === 'open') worst('mapMemoryMb', s.memory?.pss);
        if (s.step === 'floors') worst('indoorMemoryMb', s.memory?.pss);
        if (s.step === 'cycle20') worst('mapAfter20CyclesMb', s.memory?.pss);
        worst('mapPeakMemoryMb', s.peak?.pss);
      }
    }
  }
  return metrics;
}

/** Показатели бюджета, которые эти прогоны обязаны были дать, но не дали: переименованный шаг не должен выглядеть как «ok». */
export function missingMetrics(metrics, budget, results) {
  const runs = new Set(results.map(({ scenario = 'map', mode }) => `${scenario} ${mode === 'full' ? 'memory' : mode}`));
  return Object.entries(budget).filter(([name, { method }]) => {
    const [, scenario = 'map', mode] = /^device\.mjs (?:(app|map) )?(\w+)/.exec(method) ?? [];
    return (runs.has(`${scenario} ${mode}`) || method.startsWith('check.mjs --device')) && metrics[name] === undefined;
  }).map(([name]) => name);
}

/** Провал — рост относительно baseline сверх допуска. Недостигнутая цель при этом только предупреждение. */
export function compare(metrics, budget) {
  return Object.entries(metrics).filter(([name]) => budget[name]).map(([name, value]) => {
    const { baseline, target, tolerance } = budget[name], limit = baseline * (1 + tolerance);
    const status = value > limit ? 'FAIL' : target != null && value > target ? 'over target' : 'ok';
    return { name, value, baseline, limit: Math.round(limit), target, status, canTighten: baseline > 0 && value < baseline * (1 - Math.max(tolerance, .05)) };
  });
}
