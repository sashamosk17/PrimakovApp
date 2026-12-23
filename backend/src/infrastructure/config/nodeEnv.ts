const DEFAULT_NODE_ENV = 'production';
const ENVS_WITHOUT_REQUIRED_ORIGINS: ReadonlySet<string> = new Set(['development', 'test']);

// Незаданный или пустой NODE_ENV — production: послабления включаются только явно.
export const getNodeEnv = (): string => process.env.NODE_ENV || DEFAULT_NODE_ENV;

// ALLOWED_ORIGINS обязателен везде, кроме development и test: staging, опечатки и другой регистр считаются production.
export const isAllowedOriginsRequired = (): boolean => !ENVS_WITHOUT_REQUIRED_ORIGINS.has(getNodeEnv());
