<?php

return [
    // Tamaño máximo de una subida del uploader (bytes)
    'max_payload' => (int) env('ARMORY_MAX_PAYLOAD', 2 * 1024 * 1024),

    // Subidas por minuto y clave
    'uploads_per_minute' => (int) env('ARMORY_UPLOADS_PER_MINUTE', 30),

    // Capturas que se guardan por personaje (las más antiguas se borran)
    'snapshots_per_character' => (int) env('ARMORY_SNAPSHOTS_PER_CHARACTER', 200),

    // Carpeta con los PNG de iconos (nombre del icono en minúsculas + .png)
    'icons_path' => env('ARMORY_ICONS_PATH', storage_path('app/icons')),
];
