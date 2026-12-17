import { isIP } from 'net';

// Кому Express верит в X-Forwarded-For (BE-133). Только точные адреса прокси (nginx):
// число прокси (`1`) и подсеть docker вместе со шлюзом пропускают прямой заход на порт 3000,
// и тогда подменённый XFF даёт новый req.ip в каждом запросе — rate limit обходится.
// Возвращает null, если значение некорректно (ошибку показывает validateEnvironment).
export const parseTrustProxyIps = (raw: string | undefined): string[] | null => {
  if (raw === undefined || raw.trim() === '') return [];
  const entries = raw.split(',').map((entry) => entry.trim());
  return entries.every((entry) => isIP(entry) !== 0) ? entries : null;
};

// Значение для app.set('trust proxy', ...): список адресов или false (не доверять никому).
export const getTrustProxySetting = (): string[] | false => {
  const ips = parseTrustProxyIps(process.env.TRUST_PROXY_IPS) ?? [];
  return ips.length > 0 ? ips : false;
};
