import {
  ConfigurationError,
  isDemoMode,
  validateEnvironment,
} from '../../src/infrastructure/config/validateEnv';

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

  it.each(['yes', '1', 'TRUE', ' true'])('с DEMO_MODE="%s" — ошибка', (value) => {
    process.env.DEMO_MODE = value;

    expect(() => validateEnvironment()).toThrow('DEMO_MODE must be "true" or "false"');
  });

  it.each(['true', 'false', ''])('принимает DEMO_MODE="%s"', (value) => {
    process.env.DEMO_MODE = value;

    expect(() => validateEnvironment()).not.toThrow();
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
