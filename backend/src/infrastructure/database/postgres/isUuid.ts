const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Все id в базе — UUID, на другое значение Postgres отвечает ошибкой 22P02. Записи с таким id нет,
 * поэтому чтение по нему — «не найдено», а не сбой хранилища (иначе опечатка в адресе давала бы 500).
 */
export function isUuid(value: string): boolean {
  return UUID.test(value);
}
