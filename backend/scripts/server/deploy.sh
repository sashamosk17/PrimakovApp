#!/bin/bash
set -e

# ==============================================================================
# Скрипт развертывания / обновления PrimakovApp на сервере
# ==============================================================================

COMPOSE_FILE="docker-compose.prod.yml"
# Порт HTTPS на хосте (NGINX_HTTPS_PORT в .env, по умолчанию 443)
HTTPS_PORT=$(grep -E "^NGINX_HTTPS_PORT=" .env 2>/dev/null | tail -n1 | cut -d= -f2 | tr -d "\r\"' ")
HTTPS_PORT=${HTTPS_PORT:-443}

echo "=== Запуск развертывания PrimakovApp ==="

# 1. Подтягиваем свежие коммиты из Git и перезапускаем обновленный скрипт
if [ -z "$DEPLOY_RELOADED" ]; then
  echo "--> 1. Получение последних изменений из Git..."
  git pull origin main
  export DEPLOY_RELOADED=1
  exec "$0" "$@"
fi

# Бэкап БД до перезапуска: миграции при старте могут необратимо менять данные.
# Не удался дамп — set -e останавливает выкладку. Пропуск только на первой установке (контейнера БД нет).
DB_CONTAINER=$(docker ps -a --filter "name=^primakov-postgres$" --format "{{.Names}}")
if [ -n "$DB_CONTAINER" ]; then
  echo "--> Резервная копия базы перед обновлением..."
  bash "$(dirname "$0")/backup-db.sh"
else
  echo "    Контейнера БД нет (первая установка): бэкап пропущен"
fi

# 2. Пересобираем и запускаем контейнеры
echo "--> 2. Сборка и запуск контейнеров..."
docker compose -f $COMPOSE_FILE build backend

# HTTPS-блок nginx включаем, только если есть настоящий сертификат (иначе nginx не стартует).
# Первичное получение сертификата — scripts/server/init-ssl.sh
if docker compose -f $COMPOSE_FILE run --rm --entrypoint "sh -c 'test -f /etc/letsencrypt/renewal/primakov.ddns.net.conf'" certbot > /dev/null 2>&1; then
  cp nginx/ssl/app-ssl.conf nginx/conf.d/app-ssl.conf
  echo "    HTTPS включён (сертификат найден)"
else
  rm -f nginx/conf.d/app-ssl.conf
  echo "    ⚠ Сертификата нет: работает только HTTP. Для HTTPS запустите scripts/server/init-ssl.sh"
fi

docker compose -f $COMPOSE_FILE up -d --remove-orphans
# nginx перечитывает conf.d только при reload/рестарте
docker compose -f $COMPOSE_FILE exec -T nginx nginx -s reload > /dev/null 2>&1 || true

# 3. Очищаем старые неиспользуемые Docker-образы
echo "--> 3. Очистка устаревших Docker-образов..."
docker image prune -f

# 4. Проверяем статус контейнеров
echo "--> 4. Статус сервисов:"
docker compose -f $COMPOSE_FILE ps

# 5. Проверяем healthcheck
echo "--> 5. Проверка ответа бэкенда (ожидание инициализации и накатывания миграций)..."
ATTEMPTS=0
MAX_ATTEMPTS=15
HEALTH_OK=0

while [ $ATTEMPTS -lt $MAX_ATTEMPTS ]; do
  sleep 2
  ATTEMPTS=$((ATTEMPTS+1))
  if docker compose -f $COMPOSE_FILE exec -T backend wget -qO- http://127.0.0.1:3000/health > /dev/null 2>&1; then
    HEALTH_OK=1
    break
  fi
  echo "    Попытка $ATTEMPTS/$MAX_ATTEMPTS: сервис запускается..."
done

if [ $HEALTH_OK -eq 1 ]; then
  echo "✓ Бэкенд успешно запущен и отвечает на /health!"
  docker compose -f $COMPOSE_FILE exec -T backend wget -qO- http://127.0.0.1:3000/health
  echo ""
  echo "--> 6. Проверка админки (:3000) и Nginx (:80)..."
  CODE_ADMIN=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3000/ || true)
  CODE_NGINX=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1/ || true)
  echo "    GET :3000/ -> $CODE_ADMIN (ожидается 200), GET :80/ -> $CODE_NGINX (ожидается 200)"
  if [ -f nginx/conf.d/app-ssl.conf ]; then
    CODE_HTTPS=$(curl -sk -o /dev/null -w "%{http_code}" https://127.0.0.1:$HTTPS_PORT/ || true)
    echo "    GET https://127.0.0.1:$HTTPS_PORT/ -> $CODE_HTTPS (ожидается 200)"
  fi
  if [ "$CODE_NGINX" != "200" ]; then
    echo "    ⚠ Nginx не отвечает: docker compose -f $COMPOSE_FILE logs --tail=30 nginx"
  fi
  echo "=== Развертывание успешно завершено! ==="
else
  echo "❌ Ошибка: бэкенд не ответил на /health за 30 секунд. Последние логи:"
  docker compose -f $COMPOSE_FILE logs --tail=50 backend
  exit 1
fi

