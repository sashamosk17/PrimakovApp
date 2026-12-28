# Контекст сборки — корень репозитория (см. docker-compose*.yml: context: ..),
# чтобы в образ попала админка admin-web/dist.

# ---- Admin Web build stage ----
FROM node:22-alpine AS admin-builder

WORKDIR /admin-web

COPY admin-web/package*.json ./
RUN npm ci

COPY admin-web/ ./
RUN npm run build

# ---- Backend build stage ----
FROM node:20-alpine AS builder

WORKDIR /app

COPY backend/package*.json ./
RUN npm ci

COPY backend/tsconfig.json ./
COPY backend/scripts ./scripts
COPY backend/src ./src

RUN npm run build

# ---- Production stage ----
FROM node:20-alpine AS production

WORKDIR /app

COPY backend/package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
COPY backend/src/infrastructure/database/migrations/*.sql ./dist/infrastructure/database/migrations/
# main.ts раздаёт админку из <dist>/../../admin-web/dist, то есть /admin-web/dist
COPY --from=admin-builder /admin-web/dist /admin-web/dist

ENV NODE_ENV=production

# Процесс работает от непривилегированного пользователя node (uid 1000) из базового образа.
# Файлы приложения остаются за root и доступны node только на чтение. Пишет backend только в
# /app/uploads (музыка историй, BE-268): пустой том при первом запуске получает владельца отсюда.
RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node

EXPOSE 3000

CMD ["node", "dist/main.js"]
