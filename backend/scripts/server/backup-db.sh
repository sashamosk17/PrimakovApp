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
UPLOADS_FILE="${BACKUP_DIR}/primakovapp_uploads_${TIMESTAMP}.tar.gz"
trap 'rm -f "$PARTIAL_FILE" "${UPLOADS_FILE}.partial"' EXIT

echo "=== Создание резервной копии базы данных ==="

# Имя базы и пользователя берём из окружения контейнера: их можно переопределить в .env
docker exec "$CONTAINER_NAME" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' | gzip > "$PARTIAL_FILE"
mv "$PARTIAL_FILE" "$BACKUP_FILE"

echo "Бэкап успешно сохранен: $BACKUP_FILE (размер: $(du -h "$BACKUP_FILE" | cut -f1))"

# Загруженные файлы (музыка историй) лежат вне базы. Сбой здесь не отменяет готовый дамп, но виден
if docker exec primakov-backend test -d /app/uploads 2>/dev/null; then
  if docker exec primakov-backend tar -C /app/uploads -czf - . > "${UPLOADS_FILE}.partial"; then
    mv "${UPLOADS_FILE}.partial" "$UPLOADS_FILE"
    echo "Файлы сохранены: $UPLOADS_FILE"
  else
    rm -f "${UPLOADS_FILE}.partial"
    echo "⚠ Не удалось сохранить загруженные файлы" >&2
  fi
else
  echo "⚠ Загруженные файлы не сохранены: контейнер primakov-backend не отвечает или в нём нет /app/uploads" >&2
fi

# Удаление бэкапов старше 14 дней для экономии места
echo "Удаление бэкапов старше 14 дней..."
find "$BACKUP_DIR" -type f -name "*.sql.gz" -mtime +14 -delete
# Аудио почти не сжимается: архивов файлов храним только два, иначе они займут диск, на котором лежит база
find "$BACKUP_DIR" -type f -name "primakovapp_uploads_*.tar.gz" | sort -r | tail -n +3 | xargs -r rm -f

echo "=== Резервное копирование завершено ==="
