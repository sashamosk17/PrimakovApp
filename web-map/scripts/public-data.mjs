// Публичный набор карты собирается только из того, что разрешено поимённо. Описание — web-map/README.md.
import { createHash } from 'node:crypto';

/** Поля, которые вообще могут попасть в набор. Всего остального в нём не бывает, даже если оно появится в исходных данных. */
const pick = (source, fields) => Object.fromEntries(fields.filter(f => source[f] !== undefined && source[f] !== null).map(f => [f, source[f]]));
const partFields = ['points', 'height', 'floors', 'material', 'roof', 'crown', 'accent'];
const cleanPart = part => ({ ...pick(part, partFields), ...(part.items?.length && { items: part.items.map(i => pick(i, ['kind', 'points', 'height'])) }) });

export const objectFields = ['name', 'short', 'about', 'features', 'keywords', 'parent', 'complex', 'stadium'];
const layerBuilders = {
  surfaces: map => map.surfaces.map(s => pick(s, ['kind', 'points', 'smooth', 'width'])),
  markings: map => map.markings.map(m => pick(m, ['kind', 'points', 'width'])),
  // Без названий, вместимости и оценок уверенности: гостю они не нужны
  parking: map => map.parking.map(lot => ({ marked: lot.marked, rows: lot.rows.map(r => pick(r, ['line', 'count', 'depth', 'angle'])) })),
  trees: map => map.trees,
  context: map => map.context.map(cleanPart),
};

/** Общие сведения набора: подпись об авторстве и границы. */
const frameOf = map => pick(map, ['version', 'attribution', 'bounds', 'campus']);

export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

const buildObject = (object, fields) => ({
  ...pick(object, ['id', 'category', 'priority']),
  ...pick(object, objectFields.filter(f => fields.includes(f))),
  parts: object.parts.map(cleanPart),
});

/** Отпечатки того, что получилось бы сейчас: их сверяет и записывает в список человек. */
export function review(map, allowlist) {
  return {
    frame: digest(frameOf(map)),
    layers: Object.fromEntries(Object.keys(allowlist.layers).map(name => [name, digest(layerBuilders[name](map))])),
    objects: Object.fromEntries(Object.entries(allowlist.objects).map(([id, { fields }]) => {
      const object = map.objects.find(o => o.id === id);
      return [id, object ? digest(buildObject(object, fields)) : null];
    })),
  };
}

/**
 * Нового слоя или объекта в наборе нет, пока его не внесли в список.
 * Изменилось уже разрешённое — тоже ошибка: одобряли другое содержание.
 */
export function buildPublicMap(map, allowlist) {
  const now = review(map, allowlist), changed = now.frame === allowlist.frame ? [] : ['общие сведения (frame)'];
  // Отпечаток сверяется по имени: второй объект с тем же именем прошёл бы непросмотренным
  const ids = map.objects.map(o => o.id), repeated = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (repeated.length) throw Error(`Имена объектов повторяются: ${repeated.join(', ')}`);
  for (const [name, hash] of Object.entries(allowlist.layers)) if (now.layers[name] !== hash) changed.push(`слой ${name}`);
  for (const [id, { approved }] of Object.entries(allowlist.objects)) if (now.objects[id] !== approved) changed.push(`объект ${id}`);
  if (changed.length) throw Error(`Содержание изменилось после одобрения: ${changed.join(', ')}. Проверьте его и обновите allowlist.json (npm run data:review).`);
  const objects = map.objects.filter(o => Object.hasOwn(allowlist.objects, o.id)).map(o => buildObject(o, allowlist.objects[o.id].fields));
  return {
    data: {
      ...frameOf(map),
      ...Object.fromEntries(Object.keys(layerBuilders).map(name => [name, Object.hasOwn(allowlist.layers, name) ? layerBuilders[name](map) : []])),
      objects,
    },
    withheld: map.objects.filter(o => !Object.hasOwn(allowlist.objects, o.id)).map(o => o.id),
  };
}
