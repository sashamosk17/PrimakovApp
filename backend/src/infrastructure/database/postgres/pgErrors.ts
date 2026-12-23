/** Код ошибки Postgres (SQLSTATE) у пойманного исключения `pg`. */
function sqlState(error: unknown): unknown {
  return typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
}

/** Нарушен UNIQUE: такая запись уже есть. */
export const isUniqueViolation = (error: unknown): boolean => sqlState(error) === "23505";

/** Нарушен внешний ключ: записи, на которую ссылаются, нет. */
export const isForeignKeyViolation = (error: unknown): boolean => sqlState(error) === "23503";
