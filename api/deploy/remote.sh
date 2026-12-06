#!/usr/bin/env bash
# Se ejecuta en el servidor después de cada despliegue.
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p storage/app/icons storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs bootstrap/cache database

if [ ! -f .env ]; then
  cp .env.example .env
  php artisan key:generate --force
fi
[ -f database/database.sqlite ] || touch database/database.sqlite

php artisan migrate --force
php artisan config:cache
php artisan route:cache

# Usuario del pool PHP propio (forever) si existe; si no, www-data
APP_USER=$(id -u forever >/dev/null 2>&1 && echo forever || echo www-data)
chown -R "$APP_USER:$APP_USER" storage bootstrap/cache database
echo "Despliegue terminado: $(date)"
