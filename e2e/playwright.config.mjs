import { randomBytes } from 'node:crypto';
import { defineConfig } from '@playwright/test';
import { APP_URL } from './env.mjs';

// Общие на весь прогон: после падения Playwright перезапускает процесс, а учётка и метка должны остаться теми же
process.env.E2E_RUN ??= new Date().toISOString().slice(5, 19).replace(/[-T:]/g, '');
process.env.E2E_USER_PASSWORD ??= `Ui9-${randomBytes(9).toString('base64url')}`;

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  // Один поток: сервер общий, а на вход и запись действуют лимиты
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['json', { outputFile: 'results/report.json' }]],
  use: { channel: 'chrome', headless: process.env.E2E_HEADED !== '1', locale: 'ru-RU', timezoneId: 'Europe/Moscow', actionTimeout: 10_000 },
  webServer: { command: 'node app-server.mjs', url: APP_URL, reuseExistingServer: true },
});
