// node scripts/data.mjs [review|check-dist|check-release] — собрать и проверить публичный набор; показать отпечатки; проверить dist; разрешена ли публикация.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { buildPublicMap, review } from './public-data.mjs';
import { checkBuild, checkPublicMap, forbiddenInBuild } from './public-check.mjs';

const at = path => new URL(`../${path}`, import.meta.url);
const json = path => JSON.parse(readFileSync(at(path), 'utf8'));
const source = json('../flutter/assets/campus/campus_map.json'), allowlist = json('data/allowlist.json');

function stop(problems) {
  if (!problems.length) return;
  console.error(`Публичный набор не прошёл проверку:\n${problems.map(p => `  - ${p}`).join('\n')}`);
  process.exit(1);
}

const command = process.argv[2] ?? 'build';
if (command === 'review') {
  console.log(JSON.stringify(review(source, allowlist), null, 1));
} else if (command === 'check-release') {
  const { by, date, document } = allowlist.approval ?? {};
  stop(by && date && document ? [] : ['перечень не утверждён гимназией: заполните approval (by, date, document) в data/allowlist.json']);
} else if (command === 'check-dist') {
  const files = readdirSync(at('dist'), { recursive: true, withFileTypes: true }).filter(e => e.isFile())
    .map(e => `${e.parentPath}/${e.name}`.replaceAll('\\', '/'))
    .map(path => ({ path: path.slice(path.lastIndexOf('/dist/') + 6), content: readFileSync(path, 'utf8') }));
  if (!files.some(f => f.path === 'index.html')) stop(['сборки нет']);
  // Негодную сборку нельзя выложить по ошибке
  const reject = problems => { if (problems.length) rmSync(at('dist'), { recursive: true }); stop(problems); };
  if (!files.some(f => f.path === 'licenses.txt')) reject(['нет licenses.txt: без текста лицензии шрифты распространять нельзя']);
  const maps = files.filter(f => f.path.endsWith('.json'));
  if (maps.length !== 1) reject([`в сборке ${maps.length} файлов JSON, ожидался один`]);
  reject([...checkBuild(files, forbiddenInBuild(source, allowlist)), ...checkPublicMap(JSON.parse(maps[0].content), allowlist)]);
  console.log(`Сборка проверена: ${files.length} файлов`);
} else {
  const { data, withheld } = buildPublicMap(source, allowlist);
  stop(checkPublicMap(data, allowlist));
  mkdirSync(at('src/generated'), { recursive: true });
  writeFileSync(at('src/generated/campus.json'), JSON.stringify(data));
  console.log(`Публичный набор: ${data.objects.length} объектов. Не публикуются: ${withheld.join(', ') || 'нет'}`);
}
