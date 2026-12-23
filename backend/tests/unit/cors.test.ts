import { assertCorsConfig, corsConfig } from '../../src/infrastructure/config/cors';

type OriginCallback = (err: Error | null, allow?: boolean) => void;
type OriginFn = (origin: string | undefined, callback: OriginCallback) => void;

const checkOrigin = (origin: string | undefined): { err: Error | null; allow?: boolean } => {
  let outcome: { err: Error | null; allow?: boolean } = { err: null };
  (corsConfig.origin as OriginFn)(origin, (err, allow) => {
    outcome = { err, allow };
  });
  return outcome;
};

describe('CORS config in production', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.NODE_ENV = 'production';
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it('allows an explicitly listed origin', () => {
    process.env.ALLOWED_ORIGINS = 'https://admin.example.com, https://other.example.com';

    const result = checkOrigin('https://other.example.com');

    expect(result).toEqual({ err: null, allow: true });
  });

  it('rejects an origin that is not listed', () => {
    process.env.ALLOWED_ORIGINS = 'https://admin.example.com';

    const result = checkOrigin('https://evil.example.com');

    expect(result.err).toBeInstanceOf(Error);
    expect(result.allow).toBeUndefined();
  });

  it('allows requests without Origin header (mobile apps)', () => {
    process.env.ALLOWED_ORIGINS = 'https://admin.example.com';

    expect(checkOrigin(undefined)).toEqual({ err: null, allow: true });
  });

  it.each(['*', 'https://admin.example.com, *'])(
    'refuses to start with wildcard in ALLOWED_ORIGINS=%s',
    (value) => {
      process.env.ALLOWED_ORIGINS = value;

      expect(() => assertCorsConfig()).toThrow('ALLOWED_ORIGINS must not contain "*"');
    },
  );

  it('does not allow any origin via wildcard even if startup check was skipped', () => {
    process.env.ALLOWED_ORIGINS = '*';

    const result = checkOrigin('https://evil.example.com');

    expect(result.err).toBeInstanceOf(Error);
    expect(result.allow).toBeUndefined();
  });

  it('accepts a valid production configuration at startup', () => {
    process.env.ALLOWED_ORIGINS = 'https://admin.example.com';

    expect(() => assertCorsConfig()).not.toThrow();
  });

  it('requires ALLOWED_ORIGINS in production', () => {
    delete process.env.ALLOWED_ORIGINS;

    expect(() => assertCorsConfig()).toThrow('ALLOWED_ORIGINS must be set in production');
  });
});

describe('CORS blocked origin logging', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it('logs only the blocked origin, not the allow list', () => {
    process.env.NODE_ENV = 'production';
    process.env.ALLOWED_ORIGINS = 'https://admin.example.com';
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);

    checkOrigin('https://evil.example.com');

    expect(log.mock.calls).toEqual([['CORS blocked origin:', 'https://evil.example.com']]);
  });
});

describe.each([
  ['not set', undefined],
  ['empty', ''],
  ['staging', 'staging'],
  ['Production', 'Production'],
])('CORS config when NODE_ENV is %s', (_label, nodeEnv) => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    if (nodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = nodeEnv;
    }
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it('does not allow an arbitrary localhost port', () => {
    process.env.ALLOWED_ORIGINS = 'https://admin.example.com';

    const result = checkOrigin('http://localhost:5173');

    expect(result.err).toBeInstanceOf(Error);
    expect(result.allow).toBeUndefined();
  });

  it('requires ALLOWED_ORIGINS', () => {
    delete process.env.ALLOWED_ORIGINS;

    expect(() => assertCorsConfig()).toThrow('ALLOWED_ORIGINS must be set in production');
  });
});

describe('CORS config when NODE_ENV is test', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    delete process.env.ALLOWED_ORIGINS;
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it('starts without ALLOWED_ORIGINS, as validateEnvironment does', () => {
    expect(() => assertCorsConfig()).not.toThrow();
  });

  it('still rejects browser origins that are not listed', () => {
    const result = checkOrigin('http://localhost:5173');

    expect(result.err?.message).toBe('Not allowed by CORS');
    expect(result.allow).toBeUndefined();
  });
});
