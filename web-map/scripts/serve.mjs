// node scripts/serve.mjs [порт] — отдаёт готовую сборку так, как это сделал бы обычный хостинг: Brotli или gzip, вечный кэш для файлов с хешем.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const root = process.argv[3] ?? fileURLToPath(new URL('../dist', import.meta.url)), port = Number(process.argv[2] ?? 5181);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png' };
const packed = new Map();

function pack(path, encoding) {
  const key = `${encoding}:${statSync(path).mtimeMs}:${path}`;
  if (!packed.has(key)) {
    const data = readFileSync(path);
    packed.set(key, encoding === 'br' ? brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }) : gzipSync(data, { level: 9 }));
  }
  return packed.get(key);
}

createServer((request, response) => {
  const name = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)), path = `${root}${name.endsWith(sep) ? `${name}index.html` : name}`;
  if (name.includes('..') || !existsSync(path) || !statSync(path).isFile()) { response.writeHead(404).end(); return; }
  const type = types[extname(path)] ?? 'application/octet-stream', accepts = String(request.headers['accept-encoding'] ?? '');
  const headers = { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': /-[\w-]{8}\.\w+$/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache' };
  const encoding = /woff2|png/.test(type) ? null : accepts.includes('br') ? 'br' : accepts.includes('gzip') ? 'gzip' : null;
  if (!encoding) { response.writeHead(200, { ...headers, 'content-length': statSync(path).size }); createReadStream(path).pipe(response); return; }
  const body = pack(path, encoding);
  response.writeHead(200, { ...headers, 'content-encoding': encoding, 'content-length': body.length, vary: 'accept-encoding' }).end(body);
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
