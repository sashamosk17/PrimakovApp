---
paths:
  - "backend/tests/**/*.ts"
---
> Проект: приоритет у `AGENTS.md` и `CLAUDE.md`. Backend использует Result Pattern вместо исключений в use case; `console.log` в серверном коде допустим только для операционных логов (запуск, воркеры, миграции).

# TypeScript/JavaScript Testing

> This file extends [common/testing.md](common.md) with TypeScript/JavaScript specific content.

## E2E Testing

Use **Playwright** as the E2E testing framework for critical user flows.

## Agent Support

- **e2e-runner** - Playwright E2E testing specialist
