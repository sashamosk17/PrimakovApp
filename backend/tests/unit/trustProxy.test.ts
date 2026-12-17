import express from 'express';
import rateLimit from 'express-rate-limit';
import request from 'supertest';
import { getTrustProxySetting, parseTrustProxyIps } from '../../src/infrastructure/config/trustProxy';

describe('parseTrustProxyIps', () => {
  it('не задан или пустой — не доверяем никому', () => {
    expect(parseTrustProxyIps(undefined)).toEqual([]);
    expect(parseTrustProxyIps('')).toEqual([]);
    expect(parseTrustProxyIps('  ')).toEqual([]);
  });

  it('принимает точные IPv4 и IPv6 через запятую', () => {
    expect(parseTrustProxyIps('172.30.0.10')).toEqual(['172.30.0.10']);
    expect(parseTrustProxyIps(' 172.30.0.10 , ::1 ')).toEqual(['172.30.0.10', '::1']);
  });

  it.each([
    ['число прокси', '1'],
    ['true', 'true'],
    ['подсеть', '172.30.0.0/24'],
    ['имя хоста', 'nginx'],
    ['именованная подсеть proxy-addr', 'loopback'],
    ['пустой элемент', '172.30.0.10,'],
  ])('%s — null (ошибка конфигурации)', (_name, raw) => {
    expect(parseTrustProxyIps(raw)).toBeNull();
  });
});

describe('trust proxy в Express', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
  });

  const buildApp = (trustProxyIps: string | undefined) => {
    process.env = { ...originalEnv, TRUST_PROXY_IPS: trustProxyIps };
    const app = express();
    app.set('trust proxy', getTrustProxySetting());
    app.use(rateLimit({ windowMs: 60_000, max: 2, standardHeaders: true, legacyHeaders: false }));
    app.get('/ip', (req, res) => res.json({ ip: req.ip }));
    return app;
  };

  it('запрос не от доверенного адреса: XFF игнорируется, req.ip — адрес сокета', async () => {
    const app = buildApp('172.30.0.10');

    const res = await request(app).get('/ip').set('X-Forwarded-For', '203.0.113.7');

    expect(res.status).toBe(200);
    expect(res.body.ip).not.toBe('203.0.113.7');
    expect(res.body.ip).toMatch(/127\.0\.0\.1|::1/);
  });

  it('новый XFF в каждом запросе не обходит лимит: 429 после лимита', async () => {
    const app = buildApp('172.30.0.10');

    const statuses: number[] = [];
    for (let i = 1; i <= 3; i += 1) {
      const res = await request(app).get('/ip').set('X-Forwarded-For', `203.0.113.${i}`);
      statuses.push(res.status);
    }

    expect(statuses).toEqual([200, 200, 429]);
  });

  it('TRUST_PROXY_IPS не задан — XFF игнорируется', async () => {
    const app = buildApp(undefined);

    const res = await request(app).get('/ip').set('X-Forwarded-For', '203.0.113.7');

    expect(res.body.ip).not.toBe('203.0.113.7');
  });

  it('адрес nginx доверяется и в IPv4-mapped форме сокета, шлюз сети и соседи — нет', () => {
    process.env = { ...originalEnv, TRUST_PROXY_IPS: '172.30.0.10' };
    const app = express();
    app.set('trust proxy', getTrustProxySetting());
    const trust = app.get('trust proxy fn') as (addr: string, hop: number) => boolean;

    expect(trust('172.30.0.10', 0)).toBe(true);
    expect(trust('::ffff:172.30.0.10', 0)).toBe(true);
    expect(trust('172.30.0.1', 0)).toBe(false);
    expect(trust('172.30.0.11', 0)).toBe(false);
  });

  it('запрос от доверенного прокси: req.ip — клиент, добавленный прокси справа', async () => {
    const app = buildApp('127.0.0.1,::1');

    // клиент подставил свой XFF, nginx дописал реальный адрес через $proxy_add_x_forwarded_for
    const res = await request(app).get('/ip').set('X-Forwarded-For', '198.51.100.1, 203.0.113.7');

    expect(res.body.ip).toBe('203.0.113.7');
  });
});
