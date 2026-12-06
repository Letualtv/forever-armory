# Despliegue de la API

GitHub Actions pasa los tests en cada push y, en `main`, sube `api/` al servidor por SSH y ejecuta `api/deploy/remote.sh` (migraciones y caché). La base de datos es SQLite en `/var/www/forever-armory/database/database.sqlite`.

## Una sola vez en el servidor

```bash
apt install -y php8.3-fpm php8.3-sqlite3 php8.3-mbstring php8.3-xml php8.3-curl rsync
```

Caddy (`/etc/caddy/Caddyfile`):

```
armory.bahiga.es {
    root * /var/www/forever-armory/public
    encode gzip
    php_fastcgi unix//run/php/php8.3-fpm.sock
    file_server
}
```

`systemctl reload caddy`. Apunta el DNS de `armory.bahiga.es` (registro A) a la IP del servidor.

Tras el primer despliegue, revisa `/var/www/forever-armory/.env` (sobre todo `APP_URL`).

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
