# Forever Armory

Addon para World of Warcraft: Forever que guarda tu equipo, estadísticas, habilidades y talentos para consultarlos fuera del juego (web/PWA en el móvil).

El addon no se conecta a internet: escribe en SavedVariables y un pequeño programa (uploader) envía esos datos. El código es abierto y el addon es gratuito.

## Instalación manual

1. Copia la carpeta `ForeverArmory` (con `ForeverArmory.toc` y `ForeverArmory.lua`) en `World of Warcraft/_<version>_/Interface/AddOns/`.
2. En la pantalla de personajes > AddOns, actívalo. Si sale como "desactualizado", marca "Cargar addons desactualizados".
3. Entra en el juego y escribe `/farm api`.

## Comandos

| Comando | Qué hace |
|---|---|
| `/farm sync` | Guarda y recarga la interfaz para que el uploader suba los datos al momento |
| `/farm api` | Comprueba qué funciones de la API tiene el cliente y muestra el número de Interface |
| `/farm dump` | Lista el equipo con id, nivel de objeto y encantamiento |
| `/farm stats` | Muestra las estadísticas |
| `/farm save` | Fuerza una captura (después `/reload` para escribirla en disco) |
| `/farm status` | Personajes guardados y fecha de la última captura |
| `/farm reset` | Borra los datos guardados |

Los datos quedan en `WTF/Account/<CUENTA>/SavedVariables/ForeverArmory.lua`.

## Publicar una versión

1. Crea los proyectos en CurseForge y Wago y pon sus IDs en el `.toc` (`X-Curse-Project-ID`, `X-Wago-ID`).
2. Añade los secrets `CF_API_KEY` y `WAGO_API_TOKEN` en GitHub > Settings > Secrets and variables > Actions.
3. `git tag v0.1.0 && git push --tags`. La Action empaqueta el addon y lo publica.

Sin IDs ni secrets, la Action solo crea la GitHub Release con el zip.

## Estructura

```
ForeverArmory.toc / .lua   addon
uploader/                  programa de escritorio que sube los datos (ver uploader/README.md)
api/                       backend Laravel 12 (SQLite)
docs/API.md                contrato de la API
docs/DEPLOY.md             despliegue con GitHub Actions
.pkgmeta                   configuración del BigWigs Packager
.github/workflows/         publicación automática al crear un tag
```
