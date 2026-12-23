import { join } from 'node:path';
import { homedir } from 'node:os';

/** Проверяемый сервер: панель открывается с него же. */
export const TARGET = process.env.E2E_TARGET ?? 'https://primakov.ddns.net:9443';
export const APP_PORT = 4174;
export const APP_URL = `http://localhost:${APP_PORT}`;
/** Вне проекта: компилятор шейдеров Flutter не работает, если в пути есть кириллица. */
export const APP_DIR = process.env.E2E_APP_DIR
  ?? join(process.env.LOCALAPPDATA ?? join(homedir(), '.cache'), 'primakov-e2e', 'app');
export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'admin@primakov.school';
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? '';
