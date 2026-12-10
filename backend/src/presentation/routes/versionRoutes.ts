import { Router } from 'express';

export interface VersionInfo {
  version: string;
  minAppVersion: string;
}

// Публичный маршрут: клиент проверяет совместимость до входа, поэтому монтируется до sessionGuard и без авторизации.
export const versionRoutes = (info: Readonly<VersionInfo>): Router => {
  const router = Router();
  const body: VersionInfo = { version: info.version, minAppVersion: info.minAppVersion };

  router.get('/', (_req, res) => {
    res.status(200).json(body);
  });

  return router;
};
