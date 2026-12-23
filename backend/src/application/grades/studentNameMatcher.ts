import { User } from "../../domain/entities/User";

/** Латинские буквы, похожие на кириллицу: «10A» и «10А» — один класс. */
const LATIN_TO_CYRILLIC: Record<string, string> = {
  A: "А", B: "В", C: "С", E: "Е", H: "Н", K: "К", M: "М", O: "О", P: "Р", T: "Т", X: "Х",
};

/** «Петрович», «Ильич», «Петровна», «Никитична», «Гасан оглы», «Гасан кызы» (ФИО уже нормализовано). */
const PATRONYMIC = /^(?:[а-я-]+(?:ич|вна|чна)|[а-я-]+ (?:оглы|кызы))$/;

/** Длиннее — не ФИО; без предела строка из тысяч слов перебирается за O(n²). */
const MAX_NAME_WORDS = 10;

export type StudentMatch =
  | { kind: "found"; studentId: string }
  | { kind: "ambiguous"; studentIds: string[] }
  | { kind: "not_found" };

/** Пробелы (и неразрывные), дефисы, тире и знак минус — разделители в записи класса. */
const ONLY_SEPARATORS = /^[\s\p{Pd}\u2212]*$/u;
/** Только между номером и литерой: «10-А» — это «10А», а «1-1А» не должно стать «11А». */
const NUMBER_LETTER_SEPARATOR = /(\d)[\s\p{Pd}\u2212]+(?=\p{L})/gu;

export function normalizeGroup(group?: string | null): string {
  const raw = (group || "").trim();
  if (ONLY_SEPARATORS.test(raw)) return "";
  return raw
    .toUpperCase()
    .replace(/[A-Z]/g, (ch) => LATIN_TO_CYRILLIC[ch] || ch)
    .replace(NUMBER_LETTER_SEPARATOR, "$1");
}

export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ");
}

type NameOrder = "lastFirst" | "firstLast";
type NameVariant = { order: NameOrder; name: string };

/**
 * Само имя в обоих порядках и оно же без отчества. Отчество в конце бывает только
 * у «Фамилия Имя Отчество», в середине — у «Имя Отчество Фамилия»: иначе «Иван
 * Петрович Кравич» подошёл бы ученику Петрович Иван.
 */
function nameVariants(normalizedName: string): NameVariant[] {
  const words = normalizedName.split(" ");
  const variants: NameVariant[] = [
    { order: "lastFirst", name: normalizedName },
    { order: "firstLast", name: normalizedName },
  ];
  if (words.length > MAX_NAME_WORDS) return variants;
  // Отчество — одно слово или два («Гасан оглы»); фамилия и имя остаются целиком.
  for (const size of [1, 2]) {
    for (let start = 1; start + size <= words.length; start++) {
      const end = start + size;
      const rest = [...words.slice(0, start), ...words.slice(end)];
      if (rest.length >= 2 && PATRONYMIC.test(words.slice(start, end).join(" "))) {
        variants.push({ order: end === words.length ? "lastFirst" : "firstLast", name: rest.join(" ") });
      }
    }
  }
  return variants;
}

/**
 * Ищет ученика по классу и полному имени. Частичное имя не подходит: оценки
 * ушли бы чужому ученику. Ученик без класса не находится никогда — проверить,
 * что строка про него, нечем. ФИО учеников нормализуются один раз.
 */
export class StudentNameMatcher {
  private readonly idsByKey = new Map<string, Set<string>>();

  constructor(students: User[]) {
    for (const student of students) {
      const group = normalizeGroup(student.groupName);
      if (!group) continue;
      this.add(group, "lastFirst", `${student.lastName} ${student.firstName}`, student.id);
      this.add(group, "firstLast", `${student.firstName} ${student.lastName}`, student.id);
    }
  }

  public match(rawGroup: string, rawName: string): StudentMatch {
    const group = normalizeGroup(rawGroup);
    const ids = new Set<string>();
    for (const { order, name } of nameVariants(normalizeName(rawName))) {
      this.idsByKey.get(this.key(group, order, name))?.forEach((id) => ids.add(id));
    }
    if (ids.size > 1) return { kind: "ambiguous", studentIds: [...ids] };
    const [studentId] = ids;
    return studentId ? { kind: "found", studentId } : { kind: "not_found" };
  }

  private add(group: string, order: NameOrder, name: string, id: string): void {
    const key = this.key(group, order, normalizeName(name));
    const ids = this.idsByKey.get(key) ?? new Set<string>();
    this.idsByKey.set(key, ids.add(id));
  }

  private key(group: string, order: NameOrder, name: string): string {
    return `${group}|${order}|${name}`;
  }
}
