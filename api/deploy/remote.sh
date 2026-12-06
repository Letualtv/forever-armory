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

chown -R www-data:www-data storage bootstrap/cache database
echo "Despliegue terminado: $(date)"
