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

# Credenciales de Battle.net: llegan por la entrada estándar (KEY=valor por línea) desde el despliegue
if [ ! -t 0 ]; then
  while IFS='=' read -r k v; do
    case "$k" in BNET_CLIENT_ID|BNET_CLIENT_SECRET) ;; *) continue ;; esac
    [ -n "$v" ] || continue
    if grep -q "^$k=" .env; then sed -i "s|^$k=.*|$k=$v|" .env; else echo "$k=$v" >> .env; fi
  done
fi

php artisan migrate --force
php artisan optimize:clear >/dev/null
php artisan config:cache
php artisan route:cache

# Usuario del pool PHP propio (forever) si existe; si no, www-data
APP_USER=$(id -u forever >/dev/null 2>&1 && echo forever || echo www-data)
chown -R "$APP_USER:$APP_USER" storage bootstrap/cache database
# Tareas programadas de Laravel (refresco nocturno): una línea de cron para el usuario de la app
CRON_LINE="* * * * * cd $(pwd) && php artisan schedule:run >> /dev/null 2>&1"
if command -v crontab >/dev/null 2>&1; then
  current=$(crontab -u "$APP_USER" -l 2>/dev/null || true)
  if ! printf '%s\n' "$current" | grep -qF "artisan schedule:run"; then
    printf '%s\n%s\n' "$current" "$CRON_LINE" | sed '/^$/d' | crontab -u "$APP_USER" -
    echo "Cron de Laravel instalado para $APP_USER"
  fi
fi

# OPcache guarda el PHP compilado: recarga suave de PHP-FPM para servir el código nuevo
systemctl reload php8.2-fpm 2>/dev/null || true

echo "Despliegue terminado: $(date)"
