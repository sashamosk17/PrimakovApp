// Раздаёт веб-сборку приложения и пересылает /api на проверяемый сервер.
// Один origin для страницы и API: ALLOWED_ORIGINS на сервере менять не нужно, Origin не пересылается —
// как у установленного приложения, где этого заголовка нет.
import http from 'node:http';
import https from 'node:https';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { APP_DIR, APP_PORT, TARGET } from './env.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json',
  '.wasm': 'application/wasm', '.png': 'image/png', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf', '.otf': 'font/otf',
};
const target = new URL(TARGET);
const transport = target.protocol === 'https:' ? https : http;

function proxy(req, res) {
  const { origin, referer, ...headers } = req.headers;
  const upstream = transport.request(
    { hostname: target.hostname, port: target.port, path: req.url, method: req.method, headers: { ...headers, host: target.host } },
    (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    }
  );
  upstream.on('error', (error) => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'error', error: { code: 'E2E_PROXY', message: error.message } }));
  });
  req.pipe(upstream);
}

function serveFile(req, res) {
  const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const root = resolve(APP_DIR);
  const file = resolve(join(root, normalize(path === '/' ? '/index.html' : path)));
  if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  createReadStream(file).pipe(res);
}

http
  .createServer((req, res) => (req.url.startsWith('/api/') ? proxy(req, res) : serveFile(req, res)))
  .listen(APP_PORT, '127.0.0.1', () => console.log(`app http://localhost:${APP_PORT} -> ${TARGET}`));
