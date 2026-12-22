import { CorsOptions } from 'cors';
import { AuthorizationError } from '../../shared/errors/AuthorizationError';
import { getNodeEnv, isAllowedOriginsRequired } from './nodeEnv';

const getAllowedOrigins = (): { strings: string[], patterns: RegExp[] } => {
  // The lax localhost rules must be asked for explicitly
  if (getNodeEnv() === 'development') {
    return {
      strings: [
        'http://localhost:3000',
        'http://localhost:8080',
        'http://localhost:59099',
        'http://127.0.0.1:3000',
        'http://127.0.0.1:8080',
        'http://127.0.0.1:59099',
      ],
      patterns: [
        // Allow any localhost port for flexibility in development
        /^http:\/\/localhost:\d+$/,
        /^http:\/\/127\.0\.0\.1:\d+$/,
      ]
    };
  }

  // Everything else: read from environment variable
  const origins = process.env.ALLOWED_ORIGINS;
  if (!origins) {
    if (isAllowedOriginsRequired()) {
      throw new Error('ALLOWED_ORIGINS must be set in production');
    }
    return { strings: [], patterns: [] };
  }

  const strings = origins.split(',').map(o => o.trim());
  // credentials: true + wildcard would let any site send authenticated requests
  if (strings.includes('*')) {
    throw new Error('ALLOWED_ORIGINS must not contain "*" when credentials are enabled');
  }

  return { strings, patterns: [] };
};

/** Validates CORS env at startup so a bad config stops the server instead of failing per request. */
export const assertCorsConfig = (): void => {
  getAllowedOrigins();
};

export const corsConfig: CorsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, Postman)
    if (!origin) {
      return callback(null, true);
    }

    let allowedStrings: string[];
    let allowedPatterns: RegExp[];
    try {
      ({ strings: allowedStrings, patterns: allowedPatterns } = getAllowedOrigins());
    } catch (error: unknown) {
      return callback(error instanceof Error ? error : new Error('Invalid CORS configuration'));
    }

    if (allowedStrings.includes(origin)) {
      return callback(null, true);
    }

    // Check if origin matches any regex pattern (for localhost ports)
    const isAllowed = allowedPatterns.some(pattern => pattern.test(origin));

    if (isAllowed) {
      callback(null, true);
    } else {
      console.log('CORS blocked origin:', origin);
      callback(new AuthorizationError('Not allowed by CORS', 'CORS_FORBIDDEN'));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
  maxAge: 86400, // 24 hours
};
