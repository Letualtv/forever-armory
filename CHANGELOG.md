# Changelog

## v0.4.1
- Botón "Avisar a la hermandad" en el panel de bloqueos.
- El panel de bloqueos tiene la misma altura que la ventana y solo muestra la barra de desplazamiento cuando hace falta.

## v0.4.0
- Textos en español, inglés, alemán, francés, portugués, italiano y ruso; comandos también en inglés (/farm profile, guild, lockouts, share…).
- Especialización real en WoW Forever a partir de los puntos de talento.
- Ventana nueva: retrato, nivel de objeto, accesos con icono y grupo en iconos de clase.
- Bloqueos de banda de la hermandad: cada miembro con el addon comparte sus bloqueos de la semana y su nivel de objeto (botón en la ventana o /farm bloqueos).
- Quién está libre en cada banda (en el panel de bloqueos y con /farm libres [banda]).
- Aviso en el chat cuando un compañero sube de nivel de objeto o entra en una banda nueva.
- Botón y /farm grupo para pegar en el chat del grupo el enlace de cada miembro.
- Especialización en el tooltip junto al nivel de objeto.
- Nivel de objeto en tu ficha de personaje, en la de inspeccionar y en la ventana del addon.

## v0.3.0
- El addon ya no sube datos: la web lee los personajes de la armería oficial de Blizzard.
- Botón en el minimapa con el emblema (clic: tu ficha, clic derecho: tu hermandad; se puede mover y ocultar).
- Clic derecho en cualquier jugador: «Copiar enlace de la ficha».
- Nivel de objeto en el tooltip de otros jugadores (por inspección, fuera de combate).
- Comandos /farm, /farm hermandad, /farm objetivo, /farm ocultar | mostrar.
- El uploader pasa a legacy/ y deja de publicarse.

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
