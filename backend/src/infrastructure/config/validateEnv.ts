import { isValidAppVersion } from './appVersion';
import { errorMessage } from '../../shared/errorMessage';
import { getBoardingHours, getCampusZone } from './boardingConfig';
import { isAllowedOriginsRequired } from './nodeEnv';
import { parseTrustProxyIps } from './trustProxy';
import { parsePublicBaseUrl } from './uploads';

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigurationError';
  }
}

// Демо-режим включается только явным "true"; пустое значение равно «не задан».
export const isDemoMode = (): boolean => process.env.DEMO_MODE === 'true';

const DEFAULT_AUDIT_RETENTION_DAYS = 365;

const parseRetentionDays = (raw: string | undefined, fallback: number): number | null => {
  if (raw === undefined || raw === '') return fallback;
  if (!/^\d+$/.test(raw)) return null;
  const days = Number(raw);
  return days >= 1 ? days : null;
};

// Срок хранения журнала аудита в днях (по умолчанию 1 год). Корректность проверяет validateEnvironment.
export const getAuditRetentionDays = (): number =>
  parseRetentionDays(process.env.AUDIT_RETENTION_DAYS, DEFAULT_AUDIT_RETENTION_DAYS) ?? DEFAULT_AUDIT_RETENTION_DAYS;

const DEFAULT_REVIEW_RETENTION_DAYS = 730;

// Срок хранения отзывов об учителях в днях (по умолчанию 2 года). Корректность проверяет validateEnvironment.
export const getReviewRetentionDays = (): number =>
  parseRetentionDays(process.env.REVIEW_RETENTION_DAYS, DEFAULT_REVIEW_RETENTION_DAYS) ?? DEFAULT_REVIEW_RETENTION_DAYS;

const DEFAULT_DELETED_USER_RETENTION_DAYS = 30;

// Через сколько дней после мягкого удаления учётка стирается окончательно. Корректность проверяет validateEnvironment.
export const getDeletedUserRetentionDays = (): number =>
  parseRetentionDays(process.env.DELETED_USER_RETENTION_DAYS, DEFAULT_DELETED_USER_RETENTION_DAYS) ??
  DEFAULT_DELETED_USER_RETENTION_DAYS;

const DEFAULT_NOTIFICATION_RETENTION_DAYS = 90;

// Срок хранения списка уведомлений в днях (BE-176). Корректность проверяет validateEnvironment.
export const getNotificationRetentionDays = (): number =>
  parseRetentionDays(process.env.NOTIFICATION_RETENTION_DAYS, DEFAULT_NOTIFICATION_RETENTION_DAYS) ??
  DEFAULT_NOTIFICATION_RETENTION_DAYS;

// Значения из репозитория (.env*.example, docs) известны всем: подписывать ими токены нельзя.
const PUBLIC_JWT_SECRETS: ReadonlySet<string> = new Set([
  'your_jwt_secret_key_change_in_production',
  'your_very_long_and_secure_jwt_secret_key_at_least_32_characters_long',
  'super_secret_jwt_key_change_me_in_production_min_32_chars',
  'super_secret_jwt_key_at_least_32_chars_long',
]);

export const validateEnvironment = (): void => {
  const errors: string[] = [];

  // Validate JWT_SECRET
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    errors.push('JWT_SECRET is required but not set');
  } else if (PUBLIC_JWT_SECRETS.has(jwtSecret.trim())) {
    errors.push('JWT_SECRET is a public placeholder from the repository: generate your own (openssl rand -hex 32)');
  } else if (jwtSecret.length < 32) {
    errors.push('JWT_SECRET must be at least 32 characters long');
  }

  // Validate database configuration
  if (!process.env.DB_HOST) {
    errors.push('DB_HOST is required');
  }
  if (!process.env.DB_NAME) {
    errors.push('DB_NAME is required');
  }
  if (!process.env.DB_USER) {
    errors.push('DB_USER is required');
  }
  if (!process.env.DB_PASSWORD) {
    errors.push('DB_PASSWORD is required');
  }

  // Same rule as in cors.ts
  if (isAllowedOriginsRequired() && !process.env.ALLOWED_ORIGINS) {
    errors.push('ALLOWED_ORIGINS is required in production (any NODE_ENV except development and test)');
  }

  const demoMode = process.env.DEMO_MODE;
  if (demoMode && demoMode !== 'true' && demoMode !== 'false') {
    errors.push('DEMO_MODE must be "true" or "false" (or not set)');
  }

  if (parseTrustProxyIps(process.env.TRUST_PROXY_IPS) === null) {
    errors.push('TRUST_PROXY_IPS must be a comma-separated list of exact proxy IPs (no subnets or hop counts), or not set');
  }

  if (parseRetentionDays(process.env.AUDIT_RETENTION_DAYS, DEFAULT_AUDIT_RETENTION_DAYS) === null) {
    errors.push('AUDIT_RETENTION_DAYS must be a positive integer (days)');
  }

  if (parseRetentionDays(process.env.REVIEW_RETENTION_DAYS, DEFAULT_REVIEW_RETENTION_DAYS) === null) {
    errors.push('REVIEW_RETENTION_DAYS must be a positive integer (days)');
  }

  if (parseRetentionDays(process.env.DELETED_USER_RETENTION_DAYS, DEFAULT_DELETED_USER_RETENTION_DAYS) === null) {
    errors.push('DELETED_USER_RETENTION_DAYS must be a positive integer (days)');
  }

  if (parseRetentionDays(process.env.NOTIFICATION_RETENTION_DAYS, DEFAULT_NOTIFICATION_RETENTION_DAYS) === null) {
    errors.push('NOTIFICATION_RETENTION_DAYS must be a positive integer (days)');
  }

  if (parsePublicBaseUrl(process.env.PUBLIC_BASE_URL) === null) {
    errors.push('PUBLIC_BASE_URL must be an https URL without credentials, query or fragment (or not set)');
  }

  const minAppVersion = process.env.MIN_APP_VERSION;
  if (minAppVersion && !isValidAppVersion(minAppVersion)) {
    errors.push('MIN_APP_VERSION must be a version like 1.2.3 (or not set)');
  }

  try {
    getBoardingHours();
  } catch (error) {
    errors.push(`BOARDING_EVENING_CHECK_IN_FROM: ${errorMessage(error)}`);
  }

  try {
    getCampusZone();
  } catch (error) {
    errors.push(errorMessage(error) ?? 'CAMPUS_* is invalid');
  }

  if (errors.length > 0) {
    throw new ConfigurationError(
      `Environment validation failed:\n${errors.map(e => `  - ${e}`).join('\n')}`
    );
  }

  console.log('✓ Environment configuration validated');
};
