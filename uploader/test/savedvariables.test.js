import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSavedVariables } from '../src/savedvariables.js';
import { pendingCharacters, pendingGuilds, pendingTrees, readCharacters } from '../src/upload.js';

const fixture = new URL('./fixtures-ForeverArmory.lua', import.meta.url);

test('lee el archivo de SavedVariables del addon', () => {
  const { ForeverArmoryDB: db } = parseSavedVariables(readFileSync(fixture, 'utf8'));
  const c = db.characters['Forever-Letual'];
  assert.equal(c.level, 42);
  assert.equal(c.class.file, 'WARRIOR');
  assert.equal(c.gear['5'].name, 'Coraza de escamas "Ébano"');
  assert.equal(c.gear['16'].name, 'Espada ágil');
  assert.equal(c.gear['16'].itemLevel, -15);
  assert.deepEqual(c.skills.map((s) => s.name), ['Herrería', 'Minería']);
  assert.deepEqual(c.stats.resist, {});
});

test('solo marca como pendientes las capturas nuevas', () => {
  const chars = readCharacters(fixture);
  assert.equal(pendingCharacters(chars, { uploaded: {} }).length, 1);
  assert.equal(pendingCharacters(chars, { uploaded: { 'Forever-Letual': 1765037000 } }).length, 0);
});

test('tablas mixtas, comentarios y varias variables', () => {
  const v = parseSavedVariables('-- comentario\nA = { 1, 2, x = true, [10] = "z" }\nB = nil\nC = "a\\nb"\n--[[ bloque ]]\nD = 0x10');
  assert.deepEqual(v.A, { 1: 1, 2: 2, x: true, 10: 'z' });
  assert.equal(v.B, null);
  assert.equal(v.C, 'a\nb');
  assert.equal(v.D, 16);
});

test('árboles de talentos: solo se envían si cambia el hash', () => {
  const trees = [{ treeId: 10, hash: '1,2', locale: 'esES' }];
  assert.equal(pendingTrees(trees, {}).length, 1);
  assert.equal(pendingTrees(trees, { trees: { 10: '1,2|esES' } }).length, 0);
  assert.equal(pendingTrees(trees, { trees: { 10: '9|esES' } }).length, 1);
});

test('hermandad: solo se envía si la lista es más nueva', () => {
  const guilds = [{ key: 'Forever-Golosos', name: 'Golosos', capturedAt: 10 }];
  assert.equal(pendingGuilds(guilds, {}).length, 1);
  assert.equal(pendingGuilds(guilds, { guilds: { 'Forever-Golosos': 10 } }).length, 0);
});
