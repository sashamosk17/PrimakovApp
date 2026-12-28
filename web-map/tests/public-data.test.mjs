import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { buildPublicMap, digest, review } from '../scripts/public-data.mjs';
import { checkBuild, checkPublicMap, forbiddenInBuild } from '../scripts/public-check.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const source = () => read('../../flutter/assets/campus/campus_map.json'), allowlist = read('../data/allowlist.json');

test('набор проходит проверку и не содержит жилых корпусов', () => {
  const { data, withheld } = buildPublicMap(source(), allowlist);
  assert.deepEqual(checkPublicMap(data, allowlist), []);
  assert.deepEqual(withheld, ['passage', 'boarding-3', 'boarding-4', 'teachers']);
  assert.doesNotMatch(JSON.stringify(data), /boarding|Пансион|педагог/i);
});

test('новый объект, слой и поле сами в набор не попадают', () => {
  const map = source();
  map.objects.push({ ...map.objects[0], id: 'new-block' });
  map.secretPlans = [{ room: 101 }];
  map.objects[0].guardPhone = '+7 900 000-00-00';
  map.surfaces[0].note = 'служебный въезд';
  const { data, withheld } = buildPublicMap(map, allowlist), text = JSON.stringify(data);
  assert.ok(withheld.includes('new-block'));
  for (const leak of ['new-block', 'secretPlans', 'guardPhone', 'служебный']) assert.ok(!text.includes(leak), leak);
});

test('изменилось одобренное содержание — сборка останавливается', () => {
  const map = source();
  map.objects.find(o => o.id === 'arts').name.ru = 'Другое название';
  assert.throws(() => buildPublicMap(map, allowlist), /arts/);
  const moved = source();
  moved.surfaces[0].points[0][0] += 1;
  assert.throws(() => buildPublicMap(moved, allowlist), /surfaces/);
  const renamed = source();
  renamed.attribution = 'Другая подпись';
  assert.throws(() => buildPublicMap(renamed, allowlist), /frame/);
  assert.equal(digest(1), digest(1));
  assert.equal(review(source(), allowlist).objects.arts, allowlist.objects.arts.approved);
});

test('второй объект с одобренным именем не проходит', () => {
  const map = source();
  map.objects.push({ ...map.objects.find(o => o.id === 'arts'), about: { ru: 'Другое', en: 'Other' } });
  assert.throws(() => buildPublicMap(map, allowlist), /повторяются: arts/);
});

test('проверка не доверяет сборщику', () => {
  const { data } = buildPublicMap(source(), allowlist);
  const spoiled = change => { const copy = structuredClone(data); change(copy); return checkPublicMap(copy, allowlist).join('\n'); };
  assert.match(spoiled(d => { d.objects[0].id = 'boarding-3'; }), /нет в белом списке/);
  assert.match(spoiled(d => { d.objects[0].category = 'living'; }), /не соответствует схеме/);
  assert.match(spoiled(d => { d.objects[0].rooms = []; }), /не соответствует схеме/);
  assert.match(spoiled(d => { d.objects.push(d.objects[0]); }), /повторяется/);
  assert.match(spoiled(d => { d.objects[0].complex = 'boarding'; }), /комплекса/);
  assert.match(spoiled(d => { d.attribution = 'Звоните +7 900 000-00-00'; }), /контакт/);
  assert.match(spoiled(d => { d.fences = []; }), /неизвестный раздел/);
  assert.match(spoiled(d => { d.objects[0].name.ru = 'Пансион, корпус 5'; }), /место проживания/);
  assert.match(spoiled(d => { d.objects[0].keywords = ['кабинет 205']; }), /помещение/);
  assert.match(spoiled(d => { d.objects[0].keywords = ['a@b.ru']; }), /контакт/);
  assert.match(spoiled(d => { d.trees[0] = [1, 2, null, 0]; }), /trees/);
});

test('в сборке нет секретов, закрытых адресов и карт исходников', () => {
  const forbidden = forbiddenInBuild(source(), allowlist);
  const problems = content => checkBuild([{ path: 'a.js', content }], forbidden).length;
  assert.equal(problems('const a = "https://www.openstreetmap.org/copyright"'), 0);
  for (const bad of ['fetch("/api/users")', 'Пансион, корпус 3', '"boarding-4"', '//# sourceMappingURL=a.js.map', 'https://example.com/x', `"eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOjF9.abc"`]) assert.ok(problems(bad) > 0, bad);
  assert.ok(checkBuild([{ path: 'a.js.map', content: '' }], forbidden).length > 0);
  assert.match(checkBuild([{ path: 'plan.pdf', content: '' }], forbidden).join(), /неизвестный тип/);
  assert.deepEqual(checkBuild([{ path: 'a.woff2', content: '' }], forbidden), []);
});
