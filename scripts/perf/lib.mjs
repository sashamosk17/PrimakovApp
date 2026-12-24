import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

/** Память процесса из `dumpsys meminfo`, МБ. GL и EGL — разное: текстуры и буферы экрана. */
export function parseMeminfo(text) {
  const mb = re => Math.round(Number(re.exec(text)?.[1] ?? 0) / 102.4) / 10;
  return {
    pss: mb(/TOTAL PSS:\s+(\d+)/), gl: mb(/^\s+GL mtrack\s+(\d+)/m), egl: mb(/^\s+EGL mtrack\s+(\d+)/m),
    native: mb(/^\s+Native Heap\s+(\d+)/m), unknown: mb(/^\s+Unknown\s+(\d+)/m),
  };
}

export function filesIn(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? filesIn(join(dir, e.name)) : [join(dir, e.name)]);
}

const sum = values => values.reduce((a, b) => a + b, 0);
const slash = path => path.replaceAll('\\', '/');

/** Ассеты из репозитория: размеры, одинаковые файлы и те, что нигде в коде не названы. */
export function assetReport(flutterDir) {
  const files = filesIn(join(flutterDir, 'assets')).map(path => ({ path: slash(relative(flutterDir, path)), bytes: statSync(path).size, hash: createHash('sha256').update(readFileSync(path)).digest('hex') }));
  const code = [join(flutterDir, 'pubspec.yaml'), ...filesIn(join(flutterDir, 'lib'))].filter(f => /\.(dart|yaml)$/.test(f)).map(f => readFileSync(f, 'utf8')).join('\n');
  const byHash = [...new Set(files.map(f => f.hash))].map(hash => files.filter(f => f.hash === hash)).filter(group => group.length > 1);
  return {
    metrics: {
      assetsBytes: sum(files.map(f => f.bytes)),
      fontsBytes: sum(files.filter(f => /\.(ttf|otf)$/.test(f.path)).map(f => f.bytes)),
      campusGeometryGzipBytes: gzipSync(readFileSync(join(flutterDir, 'assets/campus/campus_map.json')), { level: 9 }).length,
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
  const gzip = name => { try { return gzipSync(readFileSync(join(dir, name)), { level: 9 }).length; } catch { return 0; } };
  const parts = { js: gzip('main.dart.js') || sum(readdirSync(dir).filter(f => f.endsWith('.js')).map(gzip)), engine: gzip('canvaskit/chromium/canvaskit.wasm') };
  return { metrics: { webJsGzipBytes: parts.js, webInitialGzipBytes: parts.js + parts.engine }, parts };
}

/** Показатели карты из результатов device.mjs. Берётся худший прогон: хороший бывает случайно. */
export function deviceMetrics(results) {
  const metrics = {};
  const worst = (name, value) => { if (value > 0) metrics[name] = Math.max(metrics[name] ?? 0, value); };
  for (const { mode, coldStartMs, steps } of results) {
    worst('coldStartMs', coldStartMs);
    for (const s of steps) {
      if (s.step === 'open') { worst('mapMemoryMb', s.memory?.pss); worst('mapOpenMs', mode === 'frames' ? s.actionMs : 0); }
      if (s.step === 'floors') worst('indoorMemoryMb', s.memory?.pss);
      if (s.step === 'cycle20') worst('mapAfter20CyclesMb', s.memory?.pss);
      worst('mapPeakMemoryMb', s.peak?.pss);
      if (mode === 'frames') worst('mapRasterMaxMs', s.rasterMax);
    }
  }
  return metrics;
}

/** Провал — рост относительно baseline сверх допуска. Недостигнутая цель при этом только предупреждение. */
export function compare(metrics, budget) {
  return Object.entries(metrics).filter(([name]) => budget[name]).map(([name, value]) => {
    const { baseline, target, tolerance } = budget[name], limit = baseline * (1 + tolerance);
    const status = value > limit ? 'FAIL' : target != null && value > target ? 'over target' : 'ok';
    return { name, value, baseline, limit: Math.round(limit), target, status, canTighten: baseline > 0 && value < baseline * (1 - Math.max(tolerance, .05)) };
  });
}
