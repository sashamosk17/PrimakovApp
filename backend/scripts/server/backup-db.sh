#!/bin/bash
set -eo pipefail
# Дамп содержит персональные данные: доступ только владельцу
umask 077

# ==============================================================================
# Скрипт автоматического бэкапа базы данных PostgreSQL в Docker
# ==============================================================================

BACKUP_DIR="${HOME}/backups/primakov_db"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="${BACKUP_DIR}/primakovapp_backup_${TIMESTAMP}.sql.gz"
PARTIAL_FILE="${BACKUP_FILE}.partial"
CONTAINER_NAME="primakov-postgres"

mkdir -p "$BACKUP_DIR"
# Оборванный дамп не должен выглядеть как готовый бэкап
trap 'rm -f "$PARTIAL_FILE"' EXIT

echo "=== Создание резервной копии базы данных ==="

# Имя базы и пользователя берём из окружения контейнера: их можно переопределить в .env
docker exec "$CONTAINER_NAME" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' | gzip > "$PARTIAL_FILE"
mv "$PARTIAL_FILE" "$BACKUP_FILE"

echo "Бэкап успешно сохранен: $BACKUP_FILE (размер: $(du -h "$BACKUP_FILE" | cut -f1))"

# Удаление бэкапов старше 14 дней для экономии места
echo "Удаление бэкапов старше 14 дней..."
find "$BACKUP_DIR" -type f -name "*.sql.gz" -mtime +14 -delete

echo "=== Резервное копирование завершено ==="
