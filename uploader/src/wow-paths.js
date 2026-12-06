import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const FILE = 'ForeverArmory.lua';

const CANDIDATE_ROOTS = [
  'C:\\Program Files (x86)\\World of Warcraft',
  'C:\\Program Files\\World of Warcraft',
  'D:\\World of Warcraft',
  'D:\\Games\\World of Warcraft',
  'E:\\World of Warcraft',
  '/Applications/World of Warcraft',
];

function dirs(path) {
  try {
    return readdirSync(path).filter((d) => {
      try { return statSync(join(path, d)).isDirectory(); } catch { return false; }
    });
  } catch { return []; }
}

// Acepta la raíz de WoW (con carpetas _retail_, _classic_era_, _forever_...)
// o directamente una carpeta de versión (la que contiene WTF).
function versionFolders(path) {
  if (existsSync(join(path, 'WTF'))) return [path];
  return dirs(path).filter((d) => d.startsWith('_') && d.endsWith('_')).map((d) => join(path, d));
}

export function findSavedVariables(wowPath) {
  const roots = wowPath ? [wowPath] : CANDIDATE_ROOTS;
  const found = [];
  for (const root of roots) {
    for (const version of versionFolders(root)) {
      const accounts = join(version, 'WTF', 'Account');
      for (const account of dirs(accounts)) {
        if (account === 'SavedVariables') continue;
        const file = join(accounts, account, 'SavedVariables', FILE);
        if (existsSync(file)) found.push(file);
      }
    }
  }
  return found;
}

// Carpetas a vigilar aunque el archivo aún no exista (primer uso).
export function savedVariablesDirs(wowPath) {
  const roots = wowPath ? [wowPath] : CANDIDATE_ROOTS;
  const out = [];
  for (const root of roots) {
    for (const version of versionFolders(root)) {
      const accounts = join(version, 'WTF', 'Account');
      for (const account of dirs(accounts)) {
        const sv = join(accounts, account, 'SavedVariables');
        if (existsSync(sv)) out.push(sv);
      }
    }
  }
  return out;
}

export { FILE as SAVED_VARIABLES_FILE };
