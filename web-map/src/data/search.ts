import type { Campus, CampusObject, Text } from './campus.ts';

export interface SearchHit { readonly object: CampusObject; /** Что внутри объекта совпало, если дело не в названии. */ readonly reason?: Text | undefined }

/** Все слова запроса должны найтись. Название весомее синонима, синоним — наполнения; начало слова весомее середины. */
export function searchCampus(campus: Campus, query: string): SearchHit[] {
  const words = wordsOf(plainNumbers(query));
  // «?» — не пустой запрос: показывать в ответ весь список нечестно
  if (!words.length) return query.trim() ? [] : campus.objects.map(object => ({ object }));
  const hits: { total: number; hit: SearchHit }[] = [];
  for (const object of campus.objects) {
    const names = [object.name, object.short].flatMap(allWords), keywords = object.keywords.flatMap(wordsOf);
    let total = 0, reason: Text | undefined;
    for (const word of words) {
      let closest = distance(word, names), best = Math.min(closest, distance(word, keywords) + 1);
      for (const feature of object.features) {
        const d = distance(word, allWords(feature)) + 1.5;
        if (d >= closest) continue;
        closest = d;
        reason = feature;
        best = Math.min(best, d);
      }
      total += best;
    }
    if (Number.isFinite(total)) hits.push({ total: total + object.priority / 100, hit: { object, reason } });
  }
  return hits.sort((a, b) => a.total - b.total).map(h => h.hit);
}

const allWords = (text: Text): string[] => Object.values(text).flatMap(wordsOf);
const wordsOf = (text: string): string[] => text.toLowerCase().replaceAll('ё', 'е').split(/[^a-zа-я0-9]+/).filter(Boolean);

/** 0 — слово целиком, бесконечность — не похоже. */
function distance(word: string, candidates: readonly string[]): number {
  const isNumber = /^\d+$/.test(word);
  return Math.min(Infinity, ...candidates.map(c => {
    if (c === word) return 0;
    if (isNumber) return Infinity;
    if (c.startsWith(word)) return 0.5;
    if (word.length >= 3 && c.includes(word)) return 2;
    return word.length >= 5 && isOneEditAway(word, c) ? 3 : Infinity;
  }));
}

/** Одна замена, вставка или пропуск; недописанное слово сравнивается с началом. */
function isOneEditAway(typed: string, full: string): boolean {
  let i = 0;
  while (i < typed.length && i < full.length && typed[i] === full[i]) i++;
  if (!i) return false;
  const rest = (a: number, b: number): boolean => a <= typed.length && b <= full.length && full.slice(b).startsWith(typed.slice(a));
  return rest(i + 1, i + 1) || rest(i + 1, i) || rest(i, i + 1);
}

/** «5а», «9-й», «11th» — просто номер класса. */
const plainNumbers = (query: string): string =>
  query.toLowerCase().replace(/(\d+)[\s\-«"]*(?:ый|ой|ий|й|го|st|nd|rd|th|[а-д]|[a-d])(?![a-zа-яё0-9])/g, '$1 ');
