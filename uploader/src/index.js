#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import chokidar from 'chokidar';
import qrcode from 'qrcode-terminal';
import { loadConfig, saveConfig, loadState, saveState, CONFIG_DIR } from './config.js';
import { findSavedVariables, savedVariablesDirs, SAVED_VARIABLES_FILE } from './wow-paths.js';
import { readDb, pendingCharacters, pendingTrees, pendingGuilds, uploadSnapshots, UPLOADER_VERSION } from './upload.js';

const { values: args } = parseArgs({
  options: {
    path: { type: 'string' },
    api: { type: 'string' },
    file: { type: 'string' },
    once: { type: 'boolean', default: false },
    link: { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

const log = (msg) => console.log(`[${new Date().toLocaleTimeString('es-ES')}] ${msg}`);

if (args.help) {
  console.log(`Forever Armory Uploader ${UPLOADER_VERSION}

Uso: forever-armory [opciones]

  --path <carpeta>   Carpeta de World of Warcraft (se guarda para la próxima vez)
  --api <url>        URL de la API (se guarda)
  --file <archivo>   Usar este ForeverArmory.lua concreto (pruebas)
  --once             Subir una vez y salir (sin vigilar)
  --link             Mostrar el enlace de tu armería y el QR
  --dry-run          No subir: guardar el JSON en la carpeta de configuración
  -h, --help         Esta ayuda

Configuración: ${CONFIG_DIR}`);
  process.exit(0);
}

const { cfg, created } = loadConfig();
if (args.path) { cfg.wowPath = args.path; saveConfig(cfg); }
if (args.api) { cfg.apiUrl = args.api.replace(/\/$/, ''); saveConfig(cfg); }
if (created) log('Primera ejecución: clave de subida creada. No la compartas.');

function showLink() {
  if (!cfg.publicUrl) {
    log('Aún no hay enlace: se crea con la primera subida.');
    return;
  }
  console.log(`\nTu armería: ${cfg.publicUrl}\nEscanéalo con el móvil:\n`);
  qrcode.generate(cfg.publicUrl, { small: true });
}

if (args.link) {
  showLink();
  process.exit(0);
}

const state = loadState();

async function processFile(file) {
  let characters, trees, guilds;
  try {
    ({ characters, trees, guilds } = readDb(file));
  } catch (err) {
    log(`No se pudo leer ${file}: ${err.message}`);
    return;
  }
  const pending = pendingCharacters(characters, state);
  const newTrees = pendingTrees(trees, state);
  const newGuilds = pendingGuilds(guilds, state);
  if (pending.length === 0 && newTrees.length === 0 && newGuilds.length === 0) {
    log(`Sin cambios (${characters.length} personaje(s) en ${basename(join(file, '..', '..'))}).`);
    return;
  }
  const names = pending.map((c) => `${c.name} (${c.realm}, nivel ${c.level})`).join(', ')
    + (newTrees.length ? ` + ${newTrees.length} árbol(es) de talentos` : '')
    + (newGuilds.length ? ` + hermandad (${newGuilds.map((g) => g.name).join(', ')})` : '');

  if (args['dry-run']) {
    const outDir = join(CONFIG_DIR, 'dry-run');
    mkdirSync(outDir, { recursive: true });
    const out = join(outDir, `snapshot-${Date.now()}.json`);
    writeFileSync(out, JSON.stringify({ uploader: UPLOADER_VERSION, characters: pending, trees: newTrees, guilds: newGuilds }, null, 2));
    log(`[dry-run] ${names} -> ${out}`);
    return;
  }

  try {
    log(`Subiendo ${names}...`);
    const res = await uploadSnapshots(cfg, pending, newTrees, newGuilds);
    for (const c of pending) state.uploaded[c.key] = c.capturedAt;
    state.trees = state.trees || {};
    for (const t of newTrees) state.trees[t.treeId] = `${t.hash}|${t.locale}`;
    state.guilds = state.guilds || {};
    for (const g of newGuilds) state.guilds[g.key] = g.capturedAt;
    saveState(state);
    const firstLink = !cfg.publicUrl && res.url;
    if (res.url && res.url !== cfg.publicUrl) { cfg.publicUrl = res.url; saveConfig(cfg); }
    log(`Subido. ${res.characters?.length ?? pending.length} personaje(s) en tu armería.`);
    if (firstLink) showLink();
  } catch (err) {
    log(`Error al subir: ${err.message}`);
  }
}

async function main() {
  log(`Forever Armory Uploader ${UPLOADER_VERSION} -> ${cfg.apiUrl}`);
  const files = args.file ? [args.file] : findSavedVariables(cfg.wowPath);

  for (const f of files) await processFile(f);
  if (args.once) return;

  const watchTargets = args.file ? [args.file] : [...files, ...savedVariablesDirs(cfg.wowPath)];
  if (watchTargets.length === 0) {
    log('No encuentro la carpeta de WoW. Ejecuta con --path "C:\\ruta\\a\\World of Warcraft".');
    process.exitCode = 1;
    return;
  }
  if (files.length === 0) {
    log(`Aún no existe ${SAVED_VARIABLES_FILE}. Entra al juego con el addon activo y haz /reload.`);
  }

  // WoW reescribe el archivo entero al hacer /reload o salir: esperamos a que termine.
  const timers = new Map();
  chokidar
    .watch(watchTargets, {
      ignoreInitial: true,
      depth: 0,
      awaitWriteFinish: { stabilityThreshold: 1500, pollInterval: 250 },
    })
    .on('all', (event, path) => {
      if (basename(path) !== SAVED_VARIABLES_FILE || !['add', 'change'].includes(event)) return;
      clearTimeout(timers.get(path));
      timers.set(path, setTimeout(() => processFile(path), 500));
    });
  log('Vigilando cambios. Haz /reload o sal del juego para enviar tus datos. Ctrl+C para salir.');
}

main();
