import { NextFunction, Request, Response } from "express";
import { AppError } from "../../shared/errors/AppError";

/**
 * Отклоняет адрес, который дошёл бы до БД или роутера ошибкой 500: NUL-байт (`%00`) Postgres не принимает
 * в тексте, а битую кодировку пути (`%ZZ`) не разбирает Express. Тело от NUL чистит `sanitizeInput`.
 */
export function rejectMalformedUrl(req: Request, _res: Response, next: NextFunction): void {
  next(isMalformed(req) ? new AppError("Malformed URL", 400, "INVALID_URL") : undefined);
}

function isMalformed(req: Request): boolean {
  if (req.url.includes("%00")) return true;
  try {
    decodeURIComponent(req.path);
    return false;
  } catch {
    return true;
  }
}
