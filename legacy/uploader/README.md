# Forever Armory Uploader

Vigila `WTF/Account/<CUENTA>/SavedVariables/ForeverArmory.lua` y envía tus personajes a la armería web cada vez que haces `/reload` o sales del juego.

## Uso

```
ForeverArmoryUploader.exe                      # busca WoW en las rutas habituales y vigila
ForeverArmoryUploader.exe --path "D:\World of Warcraft"
ForeverArmoryUploader.exe --link               # enlace de tu armería + QR para el móvil
ForeverArmoryUploader.exe --once --dry-run     # guarda el JSON sin subir nada
```

Con Node: `npm install` y `npm start -- --path "..."`.

## Claves

- La primera vez se genera una **clave de subida** secreta (`fa_...`) en `%APPDATA%\ForeverArmory\config.json`. Es lo que demuestra que los personajes son tuyos. No la compartas; si cambias de PC, copia ese archivo.
- El servidor devuelve un **enlace público** (`/a/<id>`) con tus personajes, que se guarda en la misma configuración. Se puede regenerar desde la web sin cambiar la clave.

## Probar sin servidor

```
npm run mock                               # API de pruebas en http://localhost:8787
npm start -- --api http://localhost:8787 --file test/fixtures-ForeverArmory.lua --once
```

## Desarrollo

- `npm test` — tests del parser de SavedVariables
- `npm run build:exe` — genera `dist/ForeverArmoryUploader.exe`
