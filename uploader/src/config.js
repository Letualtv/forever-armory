import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const CONFIG_DIR = process.env.FOREVER_ARMORY_HOME
  || (process.platform === 'win32'
    ? join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'ForeverArmory')
    : join(homedir(), '.config', 'forever-armory'));

const CONFIG_FILE = join(CONFIG_DIR, 'config.json');
const STATE_FILE = join(CONFIG_DIR, 'state.json');

export const DEFAULT_API = 'https://armory.bahiga.es';

const DEFAULTS = {
  apiUrl: DEFAULT_API,
  wowPath: null,
  uploadKey: null,
  publicUrl: null,
};

function readJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJson(file, data) {
  mkdirSync(CONFIG_DIR, { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2));
  try { chmodSync(file, 0o600); } catch { /* Windows */ }
}

// La primera vez se genera la clave secreta de subida (nunca se muestra en el móvil).
export function loadConfig() {
  const cfg = { ...DEFAULTS, ...readJson(CONFIG_FILE, {}) };
  // Configuraciones de la versión de pruebas apuntaban al servidor local
  if (cfg.apiUrl === 'http://localhost:8787' && !process.env.FOREVER_ARMORY_API) cfg.apiUrl = DEFAULT_API;
  if (process.env.FOREVER_ARMORY_API) cfg.apiUrl = process.env.FOREVER_ARMORY_API;
  let created = false;
  if (!cfg.uploadKey) {
    cfg.uploadKey = 'fa_' + randomBytes(32).toString('base64url');
    created = true;
    saveConfig(cfg);
  }
  return { cfg, created, file: CONFIG_FILE };
}

export function saveConfig(cfg) {
  writeJson(CONFIG_FILE, cfg);
}

// Último capturedAt subido por personaje, para no repetir subidas.
export function loadState() {
  return readJson(STATE_FILE, { uploaded: {} });
}

export function saveState(state) {
  writeJson(STATE_FILE, state);
}

export function configExists() {
  return existsSync(CONFIG_FILE);
}
