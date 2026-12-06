#!/usr/bin/env bash
# Preparación única del servidor para Forever Armory (nginx + PHP-FPM 8.2).
# Solo crea archivos nuevos; valida antes de recargar nginx y PHP-FPM.
set -euo pipefail

DOMAIN=armory.bahiga.es
APP=/var/www/forever-armory

id -u forever >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin forever

cat > /etc/php/8.2/fpm/pool.d/forever.conf <<'CONF'
[forever]
user = forever
group = forever
listen = /run/php/forever.sock
listen.owner = www-data
listen.group = www-data
listen.mode = 0660
pm = ondemand
pm.max_children = 10
pm.process_idle_timeout = 30s
pm.max_requests = 500
CONF

cat > /etc/nginx/sites-available/$DOMAIN <<CONF
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    root $APP/public;
    index index.php;
    client_max_body_size 4m;

    location / {
        try_files \$uri \$uri/ /index.php?\$query_string;
    }

    location ~ \.php\$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/run/php/forever.sock;
        fastcgi_param SCRIPT_FILENAME \$realpath_root\$fastcgi_script_name;
    }

    location ~ /\.(?!well-known) {
        deny all;
    }
}
CONF
ln -sf /etc/nginx/sites-available/$DOMAIN /etc/nginx/sites-enabled/$DOMAIN

chown -R forever:forever $APP/storage $APP/bootstrap/cache $APP/database

php-fpm8.2 -t
nginx -t
systemctl reload php8.2-fpm
systemctl reload nginx
echo "Listo. Ahora: certbot --nginx -d $DOMAIN"
