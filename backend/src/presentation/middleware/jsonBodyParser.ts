import express, { RequestHandler } from "express";

/**
 * Предел тела JSON. Должен совпадать с `client_max_body_size 1m` в nginx
 * (`nginx/conf.d/app.conf`, `nginx/ssl/app-ssl.conf`) и вмещать фото профиля
 * (`MAX_AVATAR_URL_LENGTH`) и CSV импорта оценок (`MAX_IMPORT_CSV_LENGTH`).
 */
export const JSON_BODY_LIMIT = "1mb";

/** Парсер JSON с явным лимитом; ошибки (413, битый JSON) разбирает `errorHandlerMiddleware`. */
export function jsonBodyParser(): RequestHandler {
  return express.json({ limit: JSON_BODY_LIMIT });
}
