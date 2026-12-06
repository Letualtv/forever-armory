# Contrato de la API

Implementada en `api/` (Laravel 12). Despliegue: ver `DEPLOY.md`.

Sin cuentas: la identidad es la clave de subida que genera el uploader.

## POST /api/snapshots

Cabeceras: `Authorization: Bearer fa_<43+ caracteres base64url>`, `Content-Type: application/json`

```json
{ "uploader": "0.1.0", "characters": [ { ...instantánea del addon... } ] }
```

Comportamiento:
1. `owner = owners.where(key_hash = sha256(clave))`. Si no existe, se crea con un `public_id` aleatorio (8 caracteres base64url).
2. Por cada personaje: upsert en `characters` por `(owner_id, realm, name)`, actualizar `guid`, `level`, `class`, `race`. Insertar fila en `character_snapshots` solo si `capturedAt` es más nuevo que el último.
3. Respuesta 200:

```json
{ "url": "https://.../a/k7Hx2pQm", "characters": ["Forever-Letual"] }
```

Errores: 401 clave ausente o con formato incorrecto, 422 payload no válido, 413 más de 2 MB. Límite de 30 peticiones por minuto y clave; las rutas públicas, 120 por minuto e IP.

Cuerpo completo: `{ "uploader", "characters": [...], "trees": [...] }`. `trees` lleva los árboles de talentos nuevos o cambiados (por hash e idioma).

## GET /api/a/{publicId}

Lista de personajes del dueño (nombre, reino, nivel, clase, raza, fecha de la última captura).

## GET /api/a/{publicId}/{realm}/{name}

Última instantánea completa (equipo, estadísticas, habilidades, talentos). Los objetos sin tooltip se rellenan con la caché (`tooltipFromCache: true`).

## GET /api/a/{publicId}/{realm}/{name}/history

Evolución: `capturedAt`, `level` y `money` de cada captura (se guardan las 200 últimas).

## GET /api/trees/{treeId}?locale=esES

Árbol de talentos completo: nodos con posición, conexiones, rangos, iconos y descripciones.

## POST /api/owner/rotate-link

Con la clave de subida. Genera un `public_id` nuevo e invalida el anterior.

## Datos de cada objeto (gear[slot])

El addon envía lo que sabe el propio cliente, así que no hace falta una base de datos de objetos (en Forever un 40% de los objetos no tiene estadísticas en los archivos hasta que alguien los descubre):

- `itemId`, `enchantId`, `suffixId`, `itemString`, `link`, `name`, `quality`, `itemLevel`, `durability`
- `info`: `reqLevel`, `type`, `subType`, `classId`, `subClassId`, `equipLoc`, `icon` (fileDataID numérico), `sellPrice`, `stats` (claves `ITEM_MOD_*_SHORT`), `cached` (false si el cliente aún no tenía el objeto en caché)
- `tooltip`: lista de líneas `{ l, lc, r, rc }` (texto y color hex de la izquierda y la derecha), igual que el tooltip del juego

Si `cached` es false o falta el tooltip, el servidor conserva el último tooltip conocido de ese `itemString`.

## GET /api/icons/{fileDataId}.png

El servidor resuelve el fileDataID con el listfile de la comunidad (tabla `icons`) y sirve el PNG desde su almacenamiento. Si no lo encuentra, devuelve el icono genérico del hueco.

## Tablas

- `owners`: id, key_hash (unique), public_id (unique), timestamps
- `characters`: id, owner_id, realm, name, guid, level, class_file, race_file, faction, last_captured_at — unique(owner_id, realm, name)
- `character_snapshots`: id, character_id, captured_at, level, money, payload (json) — unique(character_id, captured_at)

- `icons`: file_data_id (pk), name, path
- `item_tooltips`: item_string (pk), item_id, name, quality, icon, tooltip (json)
- `talent_trees`: tree_id + locale (únicos), hash, class_file, payload (json)

Nunca se guarda la clave en claro, solo su sha256.
