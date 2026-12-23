import { appendFileSync, mkdirSync } from 'node:fs';

mkdirSync('results/shots', { recursive: true });

/** Лимит сервера — 100 запросов в минуту на пользователя: держимся ниже, как обычный человек. */
const BUDGET = 60;
const sent = { app: [], panel: [] };
export async function pace(client) {
  for (;;) {
    const recent = sent[client].filter((t) => Date.now() - t < 60_000);
    sent[client] = recent;
    if (recent.length < BUDGET) return;
    await new Promise((resolve) => setTimeout(resolve, 60_500 - (Date.now() - recent[recent.length - BUDGET])));
  }
}

/** Ошибки страницы и ответы 4xx/5xx складываются в results/problems.jsonl; тела запросов не пишем: там пароли. */
export function watch(page, client) {
  const write = (kind, text) =>
    appendFileSync('results/problems.jsonl', JSON.stringify({ at: new Date().toISOString(), client, kind, text }) + '\n');
  page.on('pageerror', (e) => write('pageerror', e.message.slice(0, 300)));
  page.on('request', (r) => {
    if (r.url().includes('/api/')) sent[client].push(Date.now());
  });
  page.on('response', (r) => {
    if (r.status() >= 400) write('http', `${r.status()} ${r.request().method()} ${new URL(r.url()).pathname.slice(0, 160)}`);
  });
}

/** Маршрут: что хотел человек, какими экранами шёл, сколько нажал. */
export function route(role, goal, path, taps, note = '') {
  appendFileSync('results/routes.jsonl', JSON.stringify({ role, goal, path, taps, note }) + '\n');
}
