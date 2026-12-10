import * as fs from 'fs';
import * as path from 'path';
import { getAppVersion, getMinAppVersion } from '../../src/infrastructure/config/appVersion';
import { ConfigurationError, validateEnvironment } from '../../src/infrastructure/config/validateEnv';

describe('appVersion', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.MIN_APP_VERSION;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('версия приложения берётся из package.json', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf8'));

    expect(getAppVersion()).toBe(pkg.version);
  });

  it('без MIN_APP_VERSION минимальная версия клиента — 0.0.0 (ограничения нет)', () => {
    expect(getMinAppVersion()).toBe('0.0.0');
  });

  it('MIN_APP_VERSION задаёт минимальную версию клиента', () => {
    process.env.MIN_APP_VERSION = '1.4.2';

    expect(getMinAppVersion()).toBe('1.4.2');
  });

  it('пустой MIN_APP_VERSION равен «не задан»', () => {
    process.env.MIN_APP_VERSION = '';

    expect(getMinAppVersion()).toBe('0.0.0');
  });
});

describe('validateEnvironment: MIN_APP_VERSION', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      JWT_SECRET: 'x'.repeat(32),
      DB_HOST: 'localhost',
      DB_NAME: 'db',
      DB_USER: 'user',
      DB_PASSWORD: 'password',
    };
    delete process.env.DEMO_MODE;
    delete process.env.MIN_APP_VERSION;
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('корректная версия X.Y.Z проходит', () => {
    process.env.MIN_APP_VERSION = '2.10.0';

    expect(() => validateEnvironment()).not.toThrow();
  });

  it.each(['1.0', 'v1.0.0', '1.0.0-beta', 'latest', ' 1.0.0'])('версия «%s» — ошибка', (value) => {
    process.env.MIN_APP_VERSION = value;

    expect(() => validateEnvironment()).toThrow(ConfigurationError);
    expect(() => validateEnvironment()).toThrow('MIN_APP_VERSION');
  });
});
