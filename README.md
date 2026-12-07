# Forever Armory

Armería de World of Warcraft: Forever en el móvil y el escritorio: https://armory.bahiga.es

La web lee los personajes de la armería oficial de Blizzard (API de Battle.net) y el nivel de objeto de Wowhead; no hace falta instalar nada. Este repositorio incluye además un addon ligero, opcional, que ayuda a llegar a la web desde el juego.

## Addon

- Botón en el minimapa: clic para abrir la ventana con tu ficha, tu hermandad, tu objetivo y tu grupo; clic derecho para el enlace de tu ficha. Se arrastra para moverlo.
- Clic derecho en cualquier jugador (objetivo, grupo, banda, amigos, hermandad, comunidades, aliados recientes, buscador de grupo): «Copiar enlace de la ficha».
- Nivel de objeto en el tooltip de otros jugadores (por inspección, solo fuera de combate).

Instalación manual: copia la carpeta `ForeverArmory` (con `ForeverArmory.toc`, `ForeverArmory.lua` y `media/`) en `World of Warcraft/_forever_/Interface/AddOns/`.

| Comando | Qué hace |
|---|---|
| `/farm` | Abre la ventana (tu ficha, hermandad, objetivo y grupo) |
| `/farm ficha` | Enlace de tu ficha |
| `/farm Nombre Apellido` | Enlace de cualquier personaje |
| `/farm hermandad` | Enlace de tu hermandad |
| `/farm objetivo` | Enlace de tu objetivo |
| `/farm ocultar` / `/farm mostrar` | Oculta o muestra el botón del minimapa |

La versión anterior, que subía capturas con un programa aparte, está en `legacy/`.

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
