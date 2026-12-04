---
paths:
  - "backend/src/**/*.ts"
  - "backend/tests/**/*.ts"
  - "backend/scripts/**/*.ts"
  - "admin-web/src/**/*.ts"
  - "admin-web/src/**/*.tsx"
---
> Проект: приоритет у `AGENTS.md` и `CLAUDE.md`. Backend использует Result Pattern вместо исключений в use case; `console.log` в серверном коде допустим только для операционных логов (запуск, воркеры, миграции).

# TypeScript/JavaScript Security

> This file extends [common/security.md](common.md) with TypeScript/JavaScript specific content.

## Secret Management

```typescript
// NEVER: Hardcoded secrets
const apiKey = "sk-proj-xxxxx"

// ALWAYS: Environment variables
const apiKey = process.env.API_KEY

if (!apiKey) {
  throw new Error('API_KEY not configured')
}
```

## Agent Support

- Use **security-reviewer** skill for comprehensive security audits
