// Независимая проверка: не доверяет сборщику и смотрит только на то, что уйдёт посетителю.

const number = v => typeof v === 'number' && Number.isFinite(v);
const list = item => v => Array.isArray(v) && v.every(item);
const tuple = n => v => Array.isArray(v) && v.length === n && v.every(number);
const oneOf = (...values) => v => values.includes(v);
const line = list(tuple(2));
const text = v => record({ ru: is.text, en: is.text })(v);
const is = { text: v => typeof v === 'string' && v.length > 0 && v.length < 200, id: v => /^[a-z0-9-]{1,40}$/.test(v), flag: v => typeof v === 'boolean' };

/** Ровно эти поля; с вопросительным знаком — необязательные. Лишнее поле — ошибка. */
function record(shape) {
  const fields = Object.entries(shape).map(([key, check]) => ({ key: key.replace('?', ''), isOptional: key.endsWith('?'), check }));
  return v => v !== null && typeof v === 'object' && !Array.isArray(v)
    && Object.keys(v).every(k => fields.some(f => f.key === k))
    && fields.every(f => (v[f.key] === undefined ? f.isOptional : f.check(v[f.key])));
}

const part = record({
  points: line, height: number, floors: Number.isInteger,
  material: oneOf('brick', 'clinker', 'arched', 'colonnade', 'round', 'glass', 'seats', 'frame', 'pavilion', 'house'),
  roof: oneOf('flat', 'panels', 'lattice', 'folded', 'seats', 'canopy'),
  'crown?': number, 'accent?': oneOf('yellow', 'red', 'blue', 'green'),
  'items?': list(record({ kind: oneOf('unit', 'hall', 'glass', 'disc', 'lantern', 'dome'), points: line, height: number })),
});
const surfaces = ['wild', 'grove', 'soil', 'dirt', 'track', 'lane', 'kerb', 'road', 'asphalt', 'patch', 'concrete', 'sidewalk', 'site', 'lawn', 'bed', 'plaza', 'run', 'rubber', 'play', 'sand', 'blue', 'court'];
const shape = {
  version: Number.isInteger, attribution: is.text, bounds: tuple(4), campus: tuple(4),
  surfaces: list(record({ kind: oneOf(...surfaces), points: line, smooth: is.flag, 'width?': number })),
  markings: list(record({ kind: oneOf('dash', 'line', 'zebra', 'joint'), points: line, width: number })),
  parking: list(record({ marked: is.flag, rows: list(record({ line, count: Number.isInteger, depth: number, angle: number })) })),
  trees: list(tuple(4)),
  context: list(part),
  objects: list(record({
    // «living» — жилые корпуса: такого назначения у публичного объекта быть не может
    id: is.id, category: oneOf('study', 'common', 'food', 'sport', 'campus'), priority: Number.isInteger, name: text, short: text, parts: list(part),
    'about?': text, 'features?': list(text), 'keywords?': list(is.text), 'parent?': is.id, 'complex?': is.id,
    'stadium?': record({ center: tuple(2), angle: number, straight: number, radius: number, lanes: number, field: tuple(2), fieldOffset: number, court: line, pad: line }),
  })),
};

/** Слова, которым в публичном тексте нечего делать, кем бы объект ни был одобрен. */
const forbiddenText = [
  [/пансион|общежит|общаг|интернат|boarding|dormitor|\bdorm\b|residen|прожива/i, 'место проживания'],
  [/кабинет|\bкаб\.?\s*\d|\broom\s*\d|аудитори[яи]\s*\d/i, 'помещение'],
  [/служебн|серверн|охран|щитов|котельн|склад|staff only|security/i, 'служебное помещение'],
  [/расписани|timetable|schedule/i, 'расписание'],
  [/[\w.+-]+@[\w-]+\.\w+|(?:\+7|\b8)[\s(-]*\d{3}[\s)-]*\d{3}/, 'контакт'],
  [/https?:\/\/|\/api\//i, 'адрес'],
];

const textsOf = value => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(textsOf) : []);

/** Все нарушения сразу: чинить по одному долго. */
export function checkPublicMap(data, allowlist) {
  const problems = [];
  for (const key of Object.keys(data)) if (!Object.hasOwn(shape, key)) problems.push(`неизвестный раздел «${key}»`);
  for (const [key, check] of Object.entries(shape)) {
    if (check(data[key])) continue;
    const bad = Array.isArray(data[key]) ? data[key].findIndex(v => !check([v])) : -1;
    problems.push(`раздел «${key}» не соответствует схеме${bad >= 0 ? `: элемент ${bad}${data[key][bad]?.id ? ` (${data[key][bad].id})` : ''}` : ''}`);
  }
  const objects = Array.isArray(data.objects) ? data.objects : [], ids = new Set(objects.map(o => o.id));
  for (const o of objects) {
    if (!Object.hasOwn(allowlist.objects, o.id)) problems.push(`объекта «${o.id}» нет в белом списке`);
    if (objects.filter(x => x.id === o.id).length > 1) problems.push(`объект «${o.id}» повторяется`);
    if (o.complex && !Object.hasOwn(allowlist.complexes, o.complex)) problems.push(`комплекса «${o.complex}» нет в белом списке`);
    if (o.parent && !ids.has(o.parent)) problems.push(`«${o.id}» ссылается на непубличный объект`);
  }
  for (const value of textsOf([data.attribution, objects])) for (const [pattern, what] of forbiddenText) if (pattern.test(value)) problems.push(`${what} в тексте: «${value}»`);
  return problems;
}

/** Что не должно встретиться ни в одном файле сборки. */
export function forbiddenInBuild(source, allowlist) {
  const withheld = source.objects.filter(o => !Object.hasOwn(allowlist.objects, o.id));
  return [
    ...withheld.flatMap(o => [o.id.includes('-') && o.id, ...Object.values(o.name), ...Object.values(o.short).filter(t => /\s/.test(t))]).filter(Boolean).map(t => [t, 'неопубликованный объект']),
    ['/api/', 'адрес закрытого API'], ['campus/indoor', 'планы этажей'], ['demoIndoor', 'планы этажей'], ['localhost', 'адрес разработчика'], ['127.0.0.1', 'адрес разработчика'],
    ['sourceMappingURL', 'карта исходников'], ['Authorization', 'авторизация'], ['Bearer ', 'авторизация'],
  ];
}

export function checkBuild(files, forbidden) {
  const problems = [];
  for (const { path, content } of files) {
    if (/\.(map|env|pem|key)$|(^|\/)\.env/.test(path)) problems.push(`${path}: такого файла в сборке быть не должно`);
    // Незнакомый файл не проверен, значит, и не публикуется
    if (!/\.(js|css|html|json|svg|txt|webmanifest|woff2)$/.test(path)) problems.push(`${path}: неизвестный тип файла`);
    if (/\.woff2$/.test(path)) continue;
    for (const [needle, what] of forbidden) if (content.includes(needle)) problems.push(`${path}: ${what} («${needle}»)`);
    if (/eyJ[\w-]{10,}\.[\w-]{10,}\./.test(content) || /-----BEGIN [A-Z ]*PRIVATE KEY/.test(content) || /\b(AKIA|ghp_|sk-)[A-Za-z0-9]{16,}/.test(content)) problems.push(`${path}: похоже на секрет`);
    // В текстах лицензий адреса авторов обязательны
    if (path === 'licenses.txt') continue;
    for (const [url] of content.matchAll(/https?:\/\/[^\s"'`)<>\\]+/g)) if (!/^https?:\/\/(www\.w3\.org|www\.openstreetmap\.org)\b/.test(url)) problems.push(`${path}: внешний адрес ${url}`);
  }
  return problems;
}
