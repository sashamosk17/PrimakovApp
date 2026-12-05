#!/bin/bash
set -e

# ==============================================================================
# Скрипт первоначальной инициализации SSL-сертификата Let's Encrypt
# Домен: primakov.ddns.net
# Nginx стартует с HTTP-конфигом (nginx/conf.d/app.conf); HTTPS-блок
# (nginx/ssl/app-ssl.conf) копируется в conf.d только при наличии настоящего сертификата.
# ==============================================================================

DOMAIN="primakov.ddns.net"
EMAIL="admin@primakov.ddns.net"
RSA_KEY_SIZE=4096
COMPOSE_FILE="docker-compose.prod.yml"
SSL_CONF_SRC="nginx/ssl/app-ssl.conf"
SSL_CONF_DST="nginx/conf.d/app-ssl.conf"

certbot_sh() {
  docker compose -f $COMPOSE_FILE run --rm --entrypoint "sh -c '$1'" certbot
}

echo "=== Инициализация домена и SSL для $DOMAIN ==="

if ! command -v docker &> /dev/null; then
    echo "Ошибка: Docker не установлен."
    exit 1
fi

echo "1. Проверяем наличие сертификата Let's Encrypt..."
# Настоящий сертификат certbot всегда сопровождается renewal/<домен>.conf
if certbot_sh "test -f /etc/letsencrypt/renewal/$DOMAIN.conf" 2>/dev/null; then
    echo "Сертификат для $DOMAIN уже есть. Включаем HTTPS..."
    cp "$SSL_CONF_SRC" "$SSL_CONF_DST"
    docker compose -f $COMPOSE_FILE up -d nginx certbot
    docker compose -f $COMPOSE_FILE exec -T nginx nginx -s reload
    echo "=== Nginx обслуживает https://$DOMAIN ==="
    exit 0
fi

echo "Сертификата нет. Убираем остатки временного самоподписанного сертификата, если они есть..."
certbot_sh "rm -rf /etc/letsencrypt/live/$DOMAIN /etc/letsencrypt/archive/$DOMAIN"

echo "2. Запускаем Nginx на порту 80 (HTTP-конфиг, нужен для проверки ACME)..."
rm -f "$SSL_CONF_DST"
docker compose -f $COMPOSE_FILE up -d --no-deps nginx

echo "3. Запрашиваем доверенный сертификат Let's Encrypt..."
docker compose -f $COMPOSE_FILE run --rm --entrypoint "\
  certbot certonly --webroot -w /var/www/certbot \
    --email $EMAIL \
    -d $DOMAIN \
    --rsa-key-size $RSA_KEY_SIZE \
    --agree-tos \
    --non-interactive" certbot

echo "4. Включаем HTTPS и перезагружаем Nginx..."
cp "$SSL_CONF_SRC" "$SSL_CONF_DST"
docker compose -f $COMPOSE_FILE exec -T nginx nginx -s reload

echo "5. Запускаем фоновый демон авто-продления сертификатов (Certbot)..."
docker compose -f $COMPOSE_FILE up -d certbot

echo "=== Домен $DOMAIN успешно подключен! ==="
echo "Доступ по HTTP:  http://$DOMAIN/"
echo "Доступ по HTTPS: https://$DOMAIN/"
echo "Прямой порт:     http://$DOMAIN:3000/"
