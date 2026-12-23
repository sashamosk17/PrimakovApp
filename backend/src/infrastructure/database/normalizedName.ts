/** Имя класса или предмета без регистра и знаков: `10-А` и `10а` — один класс. Варианты для SQL и моков. */
export const normalizedNameSql = (expression: string): string =>
  `LOWER(REGEXP_REPLACE(${expression}, '[^0-9a-zA-Zа-яА-ЯёЁ]', '', 'g'))`;

export const normalizeName = (value = ""): string => value.replace(/[^0-9a-zA-Zа-яА-ЯёЁ]/g, "").toLowerCase();
