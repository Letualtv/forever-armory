# Changelog

## v0.2.0
- Perfiles públicos por defecto (sin el oro); /farm privado los oculta y /farm publico los vuelve a mostrar. Aviso único en el chat.
- Reputaciones: se capturan todas las facciones y se ven en la nueva pestaña Reputación.
- Web: identidad nueva (emblema y tipografía), equipo en lista, buscador por nombre, apellido o hermandad.

## v0.1.0
- Primera versión: captura equipo, estadísticas, habilidades y talentos en SavedVariables.
- Comandos /farm api, dump, stats, save, status y reset.
- Uploader para Windows: vigila SavedVariables, clave de subida sin cuentas y enlace público con QR.
- Cada objeto guarda sus datos (icono, tipo, estadísticas) y el texto completo de su tooltip.
- Nuevo /farm sync: guarda y recarga para subir al momento.
- Talentos con el sistema moderno (C_Traits) y árbol completo de la clase.
- No captura en combate y descarta los valores secretos del cliente.
- Reino corregido cuando el cliente lo devuelve vacío.
- Uploader: subidas comprimidas con gzip y envío de árboles de talentos.
- API: historial ligero (captura completa solo si cambia equipo, nivel o talentos) y caché de tooltips sin reescrituras.
- Web (PWA) en /a/{id}: equipo con tooltips, estadísticas, árbol de talentos y profesiones; instalable y con caché sin conexión.
- Iconos: importación del listfile desde URL y redirección a CDN si no hay PNG local.
- Hermandad: lista de miembros del juego cruzada con quienes usan el addon; ficha de compañeros visible solo dentro de la hermandad.
- Web con el lenguaje visual de WoW (paleta de Blizzard, marcos, paperdoll como la armería).
- Nombre y apellido de Forever; personaje identificado por GUID.
- Enlaces a Wowhead Forever en objetos y talentos.
- Compartir como imagen: un objeto con su tooltip o el personaje completo.
- Perfil público opcional (/farm publico), buscador por nombre o hermandad y página /p/{id} con vista previa al compartir.
- Iconos guardados en el servidor la primera vez que se piden.
