import type { Category, Language } from '../data/campus.ts';

const ru = {
  title: 'Карта кампуса', map: 'Карта кампуса. Двигать — стрелками, масштаб — плюс и минус. Объект можно выбрать через поиск.',
  search: 'Поиск по кампусу', clear: 'Очистить поиск', nothing: 'Ничего не нашлось', results: 'Результаты поиска', close: 'Закрыть',
  zoomIn: 'Приблизить', zoomOut: 'Отдалить', overview: 'Показать весь кампус', labels: 'Подписи', dark: 'Тёмная тема', light: 'Светлая тема',
  inside: 'Внутри', complex: 'В том же комплексе', demo: 'Демо: перечень объектов не согласован', credit: 'Схема.', loading: 'Карта загружается…', failed: 'Не удалось открыть карту', holes: 'Карта нарисовалась не полностью', retry: 'Повторить',
  categories: { study: 'Учёба', common: 'Общие пространства', food: 'Питание', sport: 'Спорт', living: '', campus: 'Кампус' } satisfies Record<Category, string>,
};
const en: typeof ru = {
  title: 'Campus map', map: 'Campus map. Arrow keys move it, plus and minus zoom. Use search to pick a place.',
  search: 'Search the campus', clear: 'Clear search', nothing: 'Nothing found', results: 'Search results', close: 'Close',
  zoomIn: 'Zoom in', zoomOut: 'Zoom out', overview: 'Show the whole campus', labels: 'Labels', dark: 'Dark theme', light: 'Light theme',
  inside: 'Inside', complex: 'In the same complex', demo: 'Demo: the list of places is not approved', credit: 'Schematic.', loading: 'Loading the map…', failed: 'The map did not open', holes: 'Part of the map was not drawn', retry: 'Try again',
  categories: { study: 'Study', common: 'Shared spaces', food: 'Food', sport: 'Sport', living: '', campus: 'Campus' },
};
export type Strings = typeof ru;
export const strings: Record<Language, Strings> = { ru, en };
