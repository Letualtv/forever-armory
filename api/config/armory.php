<?php

return [
    // Tamaño máximo de una subida del uploader (bytes)
    'max_payload' => (int) env('ARMORY_MAX_PAYLOAD', 2 * 1024 * 1024),

    // Subidas por minuto y clave
    'uploads_per_minute' => (int) env('ARMORY_UPLOADS_PER_MINUTE', 30),

    // Historial por personaje: capturas completas (solo cuando algo cambia) y
    // entradas ligeras (nivel y oro). Las más antiguas se recortan.
    'full_snapshots_per_character' => (int) env('ARMORY_FULL_SNAPSHOTS', 30),
    'history_per_character' => (int) env('ARMORY_HISTORY', 500),

    // Tamaño máximo descomprimido de una subida en gzip
    'max_uncompressed' => (int) env('ARMORY_MAX_UNCOMPRESSED', 4 * 1024 * 1024),

    // Carpeta con los PNG de iconos (nombre del icono en minúsculas + .png)
    'icons_path' => env('ARMORY_ICONS_PATH', storage_path('app/icons')),

    // Si el PNG no está en local, se redirige a esta CDN por nombre de icono (vacío = 404)
    'icons_cdn' => env('ARMORY_ICONS_CDN', 'https://wow.zamimg.com/images/wow/icons/large'),

    // API de Battle.net (Forever): credenciales de cliente
    'bnet' => [
        'id' => env('BNET_CLIENT_ID'),
        'secret' => env('BNET_CLIENT_SECRET'),
        'region' => env('BNET_REGION', 'eu'),
    ],
];
