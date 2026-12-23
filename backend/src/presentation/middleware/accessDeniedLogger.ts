import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../types";
import { onResponseEnded } from "./onResponseEnded";

const PATH_MAX = 200;

/**
 * Пишет в серверный лог каждый ответ 403 (BE-95): и отказ `requireRoles`, и отказ «чужой объект» из контроллера.
 * Только id, роль, метод и путь: тело и query могут содержать ПДн. В таблицу аудита не пишем —
 * иначе любой ученик мог бы раздувать её запросами.
 */
export const accessDeniedLogger = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  let logged = false;
  const logIfDenied = () => {
    if (logged || res.statusCode !== 403) return;
    logged = true;
    const entry = {
      userId: req.user?.userId ?? null,
      role: req.user?.role ?? null,
      method: req.method,
      path: req.originalUrl.split("?")[0].slice(0, PATH_MAX),
    };
    console.warn(`[ACCESS_DENIED] ${JSON.stringify(entry)}`);
  };

  // Обрыв раньше ответа: на close статуса 403 ещё нет, его видно только при завершении ответа (BE-227)
  onResponseEnded(res, logIfDenied);
  // Обработчик выставил 403, но ответ не завершил (BE-191)
  res.on("close", logIfDenied);
  return next();
};
