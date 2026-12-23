# Admin Web • AW-*
Из admin-web/ под Node 22: npm ci, npm run lint, npm test, npm run build. npm test автоматически находит tests/**/*.test.{ts,js,mjs}. Браузерные проверки после сборки — npm run test:browser с puppeteer-core и Chrome. Для UI используй локальный стенд из $ui-check в новом профиле (сборка с /api на том же источнике).

Начни с src/App.tsx (сессия, навигация), pages и components. Права и маршруты смотри в access.ts, Axios и обработку токена в api/client.ts. Сохраняй локализацию и уведомления через context. Проверь доступность действий по ролям и повтор после сбоя.

Из корня: .claude/rules/react-coding-style.md и react-patterns.md для компонентов, react-hooks.md для эффектов, react-security.md и web-security.md для ввода и авторизации, web-design-quality.md для вёрстки, web-performance.md для производительности. Экраны — docs/mobile_admin_architecture_and_design.md, маршруты — docs/api_and_interfaces.md.
