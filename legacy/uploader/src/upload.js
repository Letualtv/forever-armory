import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { parseSavedVariables } from './savedvariables.js';

export const UPLOADER_VERSION = '0.3.0';
const MAX_ATTEMPTS = 4;

export function readDb(file) {
  const vars = parseSavedVariables(readFileSync(file, 'utf8'));
  const db = vars.ForeverArmoryDB;
  if (!db || typeof db !== 'object') return { characters: [], trees: [], guilds: [] };
  const characters = Object.entries(db.characters || {}).map(([key, snap]) => ({ key, ...snap }));
  const trees = Object.values(db.trees || {}).filter((t) => t && t.treeId);
  const guilds = Object.entries(db.guilds || {}).map(([key, g]) => ({ key, ...g })).filter((g) => g.name);
  return { characters, trees, guilds };
}

export function readCharacters(file) {
  return readDb(file).characters;
}

// Listas de hermandad más nuevas que la última enviada.
export function pendingGuilds(guilds, state) {
  const sent = state.guilds || {};
  return guilds.filter((g) => (g.capturedAt || 0) > (sent[g.key] || 0));
}

// Árboles de talentos nuevos o cambiados (por hash e idioma).
export function pendingTrees(trees, state) {
  const sent = state.trees || {};
  return trees.filter((t) => sent[t.treeId] !== `${t.hash}|${t.locale}`);
}

// Solo los personajes con una captura más nueva que la última subida.
export function pendingCharacters(characters, state) {
  return characters.filter((c) => (c.capturedAt || 0) > (state.uploaded[c.key] || 0));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function uploadSnapshots(cfg, characters, trees = [], guilds = []) {
  // Comprimido: ~50 KB de JSON se quedan en ~8 KB.
  const body = gzipSync(JSON.stringify({ uploader: UPLOADER_VERSION, characters, trees, guilds }));
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(new URL('/api/snapshots', cfg.apiUrl), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Encoding': 'gzip',
          Accept: 'application/json',
          Authorization: `Bearer ${cfg.uploadKey}`,
          'User-Agent': `ForeverArmoryUploader/${UPLOADER_VERSION}`,
        },
        body,
      });
      if (res.status >= 400 && res.status < 500) {
        const text = await res.text();
        throw Object.assign(new Error(`La API rechazó la subida (${res.status}): ${text.slice(0, 200)}`), { fatal: true });
      }
      if (!res.ok) throw new Error(`Error del servidor (${res.status})`);
      return await res.json();
    } catch (err) {
      lastError = err;
      if (err.fatal) throw err;
      if (attempt < MAX_ATTEMPTS) await sleep(1000 * 2 ** attempt);
    }
  }
  throw lastError;
}
