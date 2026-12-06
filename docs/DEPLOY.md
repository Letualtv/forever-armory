# Despliegue de la API

GitHub Actions pasa los tests en cada push y, en `main`, sube `api/` al servidor por SSH y ejecuta `api/deploy/remote.sh` (migraciones y caché). La base de datos es SQLite en `/var/www/forever-armory/database/database.sqlite`.

## Una sola vez en el servidor (nginx + PHP 8.2)

El servidor usa nginx y PHP-FPM 8.2 con un pool por web. Forever Armory tiene su propio usuario (`forever`), su pool (`/run/php/forever.sock`) y su sitio (`/etc/nginx/sites-available/armory.bahiga.es`). Ver los comandos en el historial del proyecto o en `api/deploy/server-setup.sh`.

## Secrets del repo (Settings > Secrets and variables > Actions)

- `SSH_HOST`: IP del servidor
- `SSH_USER`: usuario (root)
- `SSH_KEY`: clave privada solo para despliegues. Su pública va en `~/.ssh/authorized_keys` del servidor.

Generarla: `ssh-keygen -t ed25519 -f forever-deploy -N ""`. Sin estos secrets, la Action solo pasa los tests.

## Iconos

1. Descarga el listfile de la comunidad (CSV `fileDataID;ruta`).
2. `php artisan armory:import-icons /ruta/listfile.csv`
3. Copia los PNG de iconos en `storage/app/icons/` con el nombre en minúsculas (`inv_helmet_04.png`).

Si falta un icono, `/api/icons/{id}.png` devuelve 404 y la web pone uno genérico.
