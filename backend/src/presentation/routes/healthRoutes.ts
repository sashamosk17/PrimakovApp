import { Request, Response, Router } from "express";
import { describeError } from "../../shared/describeError";

export interface HealthRoutesDeps {
  /** Проверка доступности БД: отклонённый промис — БД недоступна. */
  checkDatabase: () => Promise<unknown>;
  version: string;
}

/** Публичные `GET /health` и `GET /api/health`: монтируются в корень до sessionGuard. */
export const healthRoutes = ({ checkDatabase, version }: HealthRoutesDeps): Router => {
  const router = Router();

  router.get(["/health", "/api/health"], async (_req: Request, res: Response) => {
    try {
      await checkDatabase();
      res.status(200).json({
        status: "ok",
        uptime: process.uptime(),
        database: "connected",
        timestamp: new Date().toISOString(),
        version,
      });
    } catch (error) {
      // Текст pg содержит адрес и пользователя БД — только в серверный лог (BE-168)
      console.error("Health check failed:", describeError(error));
      res.status(503).json({
        status: "degraded",
        database: "disconnected",
        timestamp: new Date().toISOString(),
      });
    }
  });

  return router;
};
