// Parser del formato SavedVariables de WoW (un subconjunto de Lua):
//   NombreVariable = { ["clave"] = "valor", [1] = 2, "posicional", -- [1] }
// Escrito a mano para no depender de un parser de Lua completo y
// para leer bien los textos en UTF-8 (nombres de objetos con tildes).

export function parseSavedVariables(source) {
  const p = new Parser(source);
  const vars = {};
  p.skip();
  while (!p.eof()) {
    const name = p.identifier();
    p.skip();
    p.expect('=');
    vars[name] = p.value();
    p.skip();
    if (p.peek() === ';') { p.pos++; p.skip(); }
  }
  return vars;
}

class Parser {
  constructor(src) {
    this.src = src.replace(/^﻿/, '');
    this.pos = 0;
  }

  eof() { return this.pos >= this.src.length; }
  peek() { return this.src[this.pos]; }

  error(msg) {
    const line = this.src.slice(0, this.pos).split('\n').length;
    throw new Error(`SavedVariables: ${msg} (línea ${line})`);
  }

  expect(ch) {
    if (this.src[this.pos] !== ch) this.error(`se esperaba "${ch}" y hay "${this.src[this.pos] ?? 'fin'}"`);
    this.pos++;
  }

  // Espacios y comentarios (-- línea y --[[ bloque ]])
  skip() {
    for (;;) {
      const m = /^\s+/.exec(this.src.slice(this.pos, this.pos + 256));
      if (m) { this.pos += m[0].length; continue; }
      if (this.src.startsWith('--', this.pos)) {
        const block = /^--\[(=*)\[/.exec(this.src.slice(this.pos, this.pos + 64));
        if (block) {
          const end = this.src.indexOf(`]${block[1]}]`, this.pos);
          this.pos = end === -1 ? this.src.length : end + block[1].length + 2;
        } else {
          const nl = this.src.indexOf('\n', this.pos);
          this.pos = nl === -1 ? this.src.length : nl + 1;
        }
        continue;
      }
      return;
    }
  }

  identifier() {
    const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(this.src.slice(this.pos, this.pos + 256));
    if (!m) this.error('se esperaba un nombre');
    this.pos += m[0].length;
    return m[0];
  }

  value() {
    this.skip();
    const ch = this.peek();
    if (ch === '{') return this.table();
    if (ch === '"' || ch === "'") return this.string();
    if (ch === '[' && /^\[=*\[/.test(this.src.slice(this.pos, this.pos + 16))) return this.longString();
    const word = /^(true|false|nil)\b/.exec(this.src.slice(this.pos, this.pos + 6));
    if (word) {
      this.pos += word[1].length;
      return word[1] === 'true' ? true : word[1] === 'false' ? false : null;
    }
    return this.number();
  }

  number() {
    const rest = this.src.slice(this.pos, this.pos + 64);
    const m = /^-?(0[xX][0-9a-fA-F]+|(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?|inf|nan)/.exec(rest);
    if (!m) this.error('valor no reconocido');
    this.pos += m[0].length;
    const raw = m[0];
    if (/inf/.test(raw)) return raw.startsWith('-') ? -Infinity : Infinity;
    if (/nan/.test(raw)) return null;
    return Number(raw);
  }

  string() {
    const quote = this.peek();
    this.pos++;
    let out = '';
    for (;;) {
      if (this.eof()) this.error('texto sin cerrar');
      const ch = this.src[this.pos++];
      if (ch === quote) return out;
      if (ch !== '\\') { out += ch; continue; }
      const e = this.src[this.pos++];
      const simple = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', '\\': '\\', '"': '"', "'": "'", '\n': '\n' };
      if (e in simple) { out += simple[e]; continue; }
      if (/\d/.test(e)) {
        // \ddd: byte decimal. Se acumulan bytes y se decodifican como UTF-8.
        const bytes = [];
        let digits = e;
        while (digits.length < 3 && /\d/.test(this.peek())) digits += this.src[this.pos++];
        bytes.push(Number(digits));
        while (this.src[this.pos] === '\\' && /\d/.test(this.src[this.pos + 1])) {
          this.pos++;
          let d = '';
          while (d.length < 3 && /\d/.test(this.peek())) d += this.src[this.pos++];
          bytes.push(Number(d));
        }
        out += Buffer.from(bytes).toString('utf8');
        continue;
      }
      out += e;
    }
  }

  longString() {
    const m = /^\[(=*)\[/.exec(this.src.slice(this.pos, this.pos + 16));
    const close = `]${m[1]}]`;
    const start = this.pos + m[0].length;
    const end = this.src.indexOf(close, start);
    if (end === -1) this.error('texto largo sin cerrar');
    this.pos = end + close.length;
    return this.src.slice(start, end).replace(/^\r?\n/, '');
  }

  table() {
    this.expect('{');
    const entries = [];
    let nextIndex = 1;
    for (;;) {
      this.skip();
      if (this.peek() === '}') { this.pos++; break; }
      let key;
      if (this.peek() === '[' && !/^\[=*\[/.test(this.src.slice(this.pos, this.pos + 16))) {
        this.pos++;
        key = this.value();
        this.skip();
        this.expect(']');
        this.skip();
        this.expect('=');
      } else {
        const save = this.pos;
        const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)/.exec(this.src.slice(this.pos, this.pos + 256));
        if (m) {
          key = m[1];
          this.pos += m[0].length;
        } else {
          this.pos = save;
          key = nextIndex++;
        }
      }
      entries.push([key, this.value()]);
      this.skip();
      if (this.peek() === ',' || this.peek() === ';') this.pos++;
    }
    return toJs(entries);
  }
}

// Tabla de Lua -> array si las claves son 1..n, objeto en otro caso.
function toJs(entries) {
  const isArray = entries.length > 0 && entries.every(([k], i) => k === i + 1);
  if (isArray) return entries.map(([, v]) => v);
  const obj = {};
  for (const [k, v] of entries) if (v !== null) obj[String(k)] = v;
  return obj;
}
