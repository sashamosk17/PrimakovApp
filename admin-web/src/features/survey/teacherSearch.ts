const words = (text: string) => text.toLowerCase().replaceAll("ё", "е").split(/[ -]+/).filter(Boolean);

/** Каждое слово запроса — начало фамилии, имени или отчества: «со ан» находит «Соколова Анна». */
export function matchesName(name: string, query: string): boolean {
  const parts = words(name);
  return words(query).every(word => parts.some(part => part.startsWith(word)));
}
