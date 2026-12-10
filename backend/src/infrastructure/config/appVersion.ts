import * as fs from 'fs';
import * as path from 'path';

// Без MIN_APP_VERSION клиенты любой версии считаются совместимыми
const DEFAULT_MIN_APP_VERSION = '0.0.0';

const SEMVER_CORE = /^\d+\.\d+\.\d+$/;

export const isValidAppVersion = (value: string): boolean => SEMVER_CORE.test(value);

let cachedAppVersion: string | undefined;

// Версия сервера из backend/package.json. Путь одинаков из src/ (ts-node, Jest) и из dist/ (образ Docker).
export const getAppVersion = (): string => {
  if (cachedAppVersion === undefined) {
    const packageJsonPath = path.join(__dirname, '../../../package.json');
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as { version?: unknown };
    if (typeof pkg.version !== 'string' || pkg.version === '') {
      throw new Error(`package.json has no version: ${packageJsonPath}`);
    }
    cachedAppVersion = pkg.version;
  }
  return cachedAppVersion;
};

// Минимальная версия мобильного приложения, с которой сервер совместим. Формат проверяет validateEnvironment.
export const getMinAppVersion = (): string => {
  const raw = process.env.MIN_APP_VERSION;
  return raw === undefined || raw === '' ? DEFAULT_MIN_APP_VERSION : raw;
};
