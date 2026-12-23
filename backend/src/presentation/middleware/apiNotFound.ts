import { NextFunction, Request, Response } from "express";
import { AppError } from "../../shared/errors/AppError";

/** Неизвестный `/api/*` → 404 в формате ошибок API вместо HTML Express. Монтируется после всех роутов `/api` (BE-168). */
export function apiNotFound(_req: Request, _res: Response, next: NextFunction): void {
  next(new AppError("API route not found", 404, "NOT_FOUND"));
}
