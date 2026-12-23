import { readFileSync } from 'fs';
import { join } from 'path';
import {
  ConfigurationError,
  getAuditRetentionDays,
  getDeletedUserRetentionDays,
  getNotificationRetentionDays,
  getReviewRetentionDays,
  isDemoMode,
  validateEnvironment,
} from '../../src/infrastructure/config/validateEnv';
import { getBoardingHours, getCampusZone } from '../../src/infrastructure/config/boardingConfig';

describe('validateEnvironment', () => {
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
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  it('проходит с корректным окружением', () => {
    expect(() => validateEnvironment()).not.toThrow();
  });

  it('без JWT_SECRET — ошибка', () => {
    delete process.env.JWT_SECRET;

    expect(() => validateEnvironment()).toThrow(ConfigurationError);
    expect(() => validateEnvironment()).toThrow('JWT_SECRET is required');
  });

  it('с JWT_SECRET короче 32 символов — ошибка', () => {
    process.env.JWT_SECRET = 'x'.repeat(31);

    expect(() => validateEnvironment()).toThrow('at least 32 characters');
  });

  // Значение читается из самого example-файла: новая заглушка там не пройдёт незамеченной.
  it.each(['.env.example', '.env.server.example'])('с JWT_SECRET из %s — ошибка', (file) => {
    const content = readFileSync(join(__dirname, '../..', file), 'utf8');
    const placeholder = /^JWT_SECRET=(.+)$/m.exec(content)?.[1].trim();
    expect(placeholder).toBeDefined();
    process.env.JWT_SECRET = placeholder;

    expect(() => validateEnvironment()).toThrow('JWT_SECRET is a public placeholder');
  });

  it.each(['your_jwt_secret_key_change_in_production', 'super_secret_jwt_key_at_least_32_chars_long'])(
    'с опубликованной заглушкой "%s" — ошибка',
    (placeholder) => {
      process.env.JWT_SECRET = placeholder;

      expect(() => validateEnvironment()).toThrow('JWT_SECRET is a public placeholder');
    },
  );

  describe('ALLOWED_ORIGINS и NODE_ENV (BE-113)', () => {
    beforeEach(() => {
      delete process.env.ALLOWED_ORIGINS;
    });

    it.each([
      ['production', 'production'],
      ['не задан', undefined],
      ['пустой', ''],
      ['staging', 'staging'],
      ['Production', 'Production'],
    ])('NODE_ENV %s без ALLOWED_ORIGINS — ошибка', (_label, value) => {
      if (value === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = value;

      expect(() => validateEnvironment()).toThrow('ALLOWED_ORIGINS is required in production');
    });

    it.each(['development', 'test'])('NODE_ENV=%s без ALLOWED_ORIGINS — проходит', (value) => {
      process.env.NODE_ENV = value;

      expect(() => validateEnvironment()).not.toThrow();
    });

    it('незаданный NODE_ENV с ALLOWED_ORIGINS — проходит', () => {
      delete process.env.NODE_ENV;
      process.env.ALLOWED_ORIGINS = 'https://app.example.ru';

      expect(() => validateEnvironment()).not.toThrow();
    });
  });

  it.each(['yes', '1', 'TRUE', ' true'])('с DEMO_MODE="%s" — ошибка', (value) => {
    process.env.DEMO_MODE = value;

    expect(() => validateEnvironment()).toThrow('DEMO_MODE must be "true" or "false"');
  });

  it.each(['true', 'false', ''])('принимает DEMO_MODE="%s"', (value) => {
    process.env.DEMO_MODE = value;

    expect(() => validateEnvironment()).not.toThrow();
  });

  it.each(['1', 'true', '172.30.0.0/24', 'nginx', 'loopback'])('отклоняет TRUST_PROXY_IPS="%s"', (value) => {
    process.env.TRUST_PROXY_IPS = value;

    expect(() => validateEnvironment()).toThrow('TRUST_PROXY_IPS');
  });

  it.each(['172.30.0.10', '172.30.0.10,::1', ''])('принимает TRUST_PROXY_IPS="%s"', (value) => {
    process.env.TRUST_PROXY_IPS = value;

    expect(() => validateEnvironment()).not.toThrow();
  });

  it.each(['0', '-5', '1.5', 'abc', '365days'])('отклоняет AUDIT_RETENTION_DAYS="%s"', (value) => {
    process.env.AUDIT_RETENTION_DAYS = value;

    expect(() => validateEnvironment()).toThrow('AUDIT_RETENTION_DAYS');
  });

  describe('getAuditRetentionDays', () => {
    afterEach(() => {
      delete process.env.AUDIT_RETENTION_DAYS;
    });

    it.each([undefined, ''])('по умолчанию 365 (значение %p)', (value) => {
      if (value === undefined) delete process.env.AUDIT_RETENTION_DAYS;
      else process.env.AUDIT_RETENTION_DAYS = value;

      expect(getAuditRetentionDays()).toBe(365);
    });

    it('берёт значение из AUDIT_RETENTION_DAYS', () => {
      process.env.AUDIT_RETENTION_DAYS = '90';

      expect(getAuditRetentionDays()).toBe(90);
      expect(() => validateEnvironment()).not.toThrow();
    });
  });

  it.each(['0', '-5', '1.5', 'abc', '730days'])('отклоняет REVIEW_RETENTION_DAYS="%s"', (value) => {
    process.env.REVIEW_RETENTION_DAYS = value;

    expect(() => validateEnvironment()).toThrow('REVIEW_RETENTION_DAYS');
  });

  describe('getReviewRetentionDays', () => {
    afterEach(() => {
      delete process.env.REVIEW_RETENTION_DAYS;
    });

    it.each([undefined, ''])('по умолчанию 730 (значение %p)', (value) => {
      if (value === undefined) delete process.env.REVIEW_RETENTION_DAYS;
      else process.env.REVIEW_RETENTION_DAYS = value;

      expect(getReviewRetentionDays()).toBe(730);
    });

    it('берёт значение из REVIEW_RETENTION_DAYS', () => {
      process.env.REVIEW_RETENTION_DAYS = '365';

      expect(getReviewRetentionDays()).toBe(365);
      expect(() => validateEnvironment()).not.toThrow();
    });
  });

  it.each(['0', '-5', '1.5', 'abc', '30days'])('отклоняет DELETED_USER_RETENTION_DAYS="%s"', (value) => {
    process.env.DELETED_USER_RETENTION_DAYS = value;

    expect(() => validateEnvironment()).toThrow('DELETED_USER_RETENTION_DAYS');
  });

  describe('getDeletedUserRetentionDays', () => {
    afterEach(() => {
      delete process.env.DELETED_USER_RETENTION_DAYS;
    });

    it.each([undefined, ''])('по умолчанию 30 (значение %p)', (value) => {
      if (value === undefined) delete process.env.DELETED_USER_RETENTION_DAYS;
      else process.env.DELETED_USER_RETENTION_DAYS = value;

      expect(getDeletedUserRetentionDays()).toBe(30);
    });

    it('берёт значение из DELETED_USER_RETENTION_DAYS', () => {
      process.env.DELETED_USER_RETENTION_DAYS = '90';

      expect(getDeletedUserRetentionDays()).toBe(90);
      expect(() => validateEnvironment()).not.toThrow();
    });
  });

  it.each(['0', '-5', '1.5', 'abc', '90days'])('отклоняет NOTIFICATION_RETENTION_DAYS="%s"', (value) => {
    process.env.NOTIFICATION_RETENTION_DAYS = value;

    expect(() => validateEnvironment()).toThrow('NOTIFICATION_RETENTION_DAYS');
  });

  describe('getNotificationRetentionDays', () => {
    afterEach(() => {
      delete process.env.NOTIFICATION_RETENTION_DAYS;
    });

    it.each([undefined, ''])('по умолчанию 90 (значение %p)', (value) => {
      if (value === undefined) delete process.env.NOTIFICATION_RETENTION_DAYS;
      else process.env.NOTIFICATION_RETENTION_DAYS = value;

      expect(getNotificationRetentionDays()).toBe(90);
    });

    it('берёт значение из NOTIFICATION_RETENTION_DAYS', () => {
      process.env.NOTIFICATION_RETENTION_DAYS = '30';

      expect(getNotificationRetentionDays()).toBe(30);
      expect(() => validateEnvironment()).not.toThrow();
    });
  });

  describe('BOARDING_EVENING_CHECK_IN_FROM (BE-137)', () => {
    it.each(['8pm', '20', '24:00', ' 20:00', '21:31', '06:59', '00:00'])('отклоняет "%s"', (value) => {
      process.env.BOARDING_EVENING_CHECK_IN_FROM = value;

      expect(() => validateEnvironment()).toThrow('BOARDING_EVENING_CHECK_IN_FROM');
    });

    it.each([undefined, ''])('по умолчанию 20:00 (значение %p)', (value) => {
      if (value === undefined) delete process.env.BOARDING_EVENING_CHECK_IN_FROM;
      else process.env.BOARDING_EVENING_CHECK_IN_FROM = value;

      expect(getBoardingHours().eveningCheckInFrom).toBe('20:00');
      expect(() => validateEnvironment()).not.toThrow();
    });

    it.each(['07:00', '19:30', '21:30'])('берёт значение %s', (value) => {
      process.env.BOARDING_EVENING_CHECK_IN_FROM = value;

      expect(getBoardingHours().eveningCheckInFrom).toBe(value);
      expect(() => validateEnvironment()).not.toThrow();
    });
  });

  describe('зона кампуса CAMPUS_* (BE-137)', () => {
    const setCampus = (latitude?: string, longitude?: string, radius?: string) => {
      const values = { CAMPUS_LATITUDE: latitude, CAMPUS_LONGITUDE: longitude, CAMPUS_RADIUS_METERS: radius };
      for (const [name, value] of Object.entries(values)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    };

    it.each([
      ['не заданы', [undefined, undefined, undefined]],
      ['пустые', ['', '', '']],
    ])('%s — зоны нет, сервер стартует', (_name, values) => {
      setCampus(...values);

      expect(getCampusZone()).toBeUndefined();
      expect(() => validateEnvironment()).not.toThrow();
    });

    it('читает все три', () => {
      setCampus('55.75', '-37.25', '500');

      expect(getCampusZone()).toEqual({ latitude: 55.75, longitude: -37.25, radiusMeters: 500 });
      expect(() => validateEnvironment()).not.toThrow();
    });

    it.each([
      ['55.75', undefined, undefined],
      ['55.75', '37.25', undefined],
      ['55.75', '37.25', ''],
      [undefined, undefined, '500'],
    ])('заданы не все (%p, %p, %p) — ошибка', (...values) => {
      setCampus(...values);

      expect(() => validateEnvironment()).toThrow('all three');
    });

    it.each([
      ['CAMPUS_LATITUDE', '90.1', '37.25', '500'],
      ['CAMPUS_LATITUDE', '55,75', '37.25', '500'],
      ['CAMPUS_LATITUDE', '0x10', '37.25', '500'],
      ['CAMPUS_LONGITUDE', '55.75', '-180.5', '500'],
      ['CAMPUS_LONGITUDE', '55.75', 'east', '500'],
      ['CAMPUS_RADIUS_METERS', '55.75', '37.25', '0'],
      ['CAMPUS_RADIUS_METERS', '55.75', '37.25', '-500'],
      ['CAMPUS_RADIUS_METERS', '55.75', '37.25', '10001'],
      ['CAMPUS_RADIUS_METERS', '55.75', '37.25', '500m'],
    ])('неверный %s (%s, %s, %s) — ошибка', (name, ...values) => {
      setCampus(...values);

      expect(() => validateEnvironment()).toThrow(`${name} must be`);
    });
  });

  describe('isDemoMode', () => {
    it('выключен, если DEMO_MODE не задан', () => {
      expect(isDemoMode()).toBe(false);
    });

    it.each(['false', '', 'yes'])('выключен при DEMO_MODE="%s"', (value) => {
      process.env.DEMO_MODE = value;

      expect(isDemoMode()).toBe(false);
    });

    it('включён только при DEMO_MODE="true"', () => {
      process.env.DEMO_MODE = 'true';

      expect(isDemoMode()).toBe(true);
    });
  });
});
