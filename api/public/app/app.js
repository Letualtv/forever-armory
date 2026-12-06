/* Forever Armory — PWA sin dependencias.
   Lee /api/a/{publicId} y pinta equipo, estadísticas, talentos y profesiones. */
(() => {
  'use strict';

  const publicId = (location.pathname.match(/^\/a\/([A-Za-z0-9]+)/) || [])[1];
  const $ = (sel, el = document) => el.querySelector(sel);
  const app = $('#app');

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Quita los códigos de formato de WoW (|cff..|r, |T..|t, |A..|a) y pinta las monedas.
  const COIN = { 'coin-gold': 'g', 'coin-silver': 's', 'coin-copper': 'c' };
  const COIN_NAME = { g: 'oro', s: 'plata', c: 'cobre' };
  const wowText = (s) => esc(s)
    .replace(/\|A:(coin-(?:gold|silver|copper))[^|]*\|a/g, (_, k) => `<i class="coin ${COIN[k]}" role="img" aria-label="${COIN_NAME[COIN[k]]}"></i>`)
    .replace(/\|A:[^|]*\|a|\|T[^|]*\|t/g, '')
    .replace(/\|c[0-9a-f]{8}|\|r/gi, '')
    .replace(/\|n/g, '<br>');
  const hex = (c, fallback) => (/^[0-9a-f]{6}$/i.test(c || '') ? `#${c}` : fallback);
  // Lua serializa las listas vacías como {}: todo lo que sea lista pasa por aquí.
  const arr = (x) => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : []);
  const fmt = (n, d = 0) => (n == null || Number.isNaN(n) ? '—' : Number(n).toLocaleString('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d }));

  const CLASS_COLORS = {
    WARRIOR: '#c69b6d', PALADIN: '#f48cba', HUNTER: '#aad372', ROGUE: '#fff468', PRIEST: '#ffffff',
    SHAMAN: '#0070dd', MAGE: '#3fc7eb', WARLOCK: '#8788ee', DRUID: '#ff7c0a', DEATHKNIGHT: '#c41e3a',
  };
  const SLOT = {
    1: 'Cabeza', 2: 'Cuello', 3: 'Hombros', 4: 'Camisa', 5: 'Pecho', 6: 'Cintura', 7: 'Piernas', 8: 'Pies',
    9: 'Muñecas', 10: 'Manos', 11: 'Dedo', 12: 'Dedo', 13: 'Abalorio', 14: 'Abalorio', 15: 'Espalda',
    16: 'Mano principal', 17: 'Mano secundaria', 18: 'A distancia', 19: 'Tabardo',
  };
  const SLOT_SHORT = { 1: 'CAB', 2: 'CUE', 3: 'HOM', 4: 'CAM', 5: 'PEC', 6: 'CIN', 7: 'PIER', 8: 'PIES', 9: 'MUÑ', 10: 'MAN', 11: 'ANI', 12: 'ANI', 13: 'ABA', 14: 'ABA', 15: 'ESP', 16: 'ARMA', 17: 'SEC', 18: 'DIST', 19: 'TAB' };
  const POWER = { MANA: 'Maná', RAGE: 'Ira', ENERGY: 'Energía', FOCUS: 'Enfoque', RUNIC_POWER: 'Poder rúnico' };
  const POWER_COLOR = { MANA: '#60a5fa', RAGE: '#f87171', ENERGY: '#fde047', FOCUS: '#fb923c', RUNIC_POWER: '#22d3ee' };
  const LEFT = [1, 2, 3, 15, 5, 4, 19, 9];
  const RIGHT = [10, 6, 7, 8, 11, 12, 13, 14];
  const BOTTOM = [16, 17, 18];

  const state = { list: [], current: null, data: null, trees: {}, tab: 'gear', guild: null, guildFilter: 'all', viewing: null, me: null };

  // ---------- Datos ----------
  async function getJson(url) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
    return res.json();
  }

  const icon = (id) => (id ? `/api/icons/${encodeURIComponent(id)}.png` : '');
  // Iconos originales de WoW por nombre (misma CDN que usa el servidor para los objetos)
  const WOW_CDN = 'https://wow.zamimg.com/images/wow/icons/large/';
  const wowIcon = (name) => `${WOW_CDN}${name}.jpg`;
  const classIcon = (file) => wowIcon(`classicon_${String(file || 'warrior').toLowerCase()}`);

  function slotHtml(item, slot, { small = false } = {}) {
    const q = item ? `var(--q${item.quality ?? 1})` : '';
    const label = item ? `${item.name}, ${SLOT[slot]}` : `${SLOT[slot]}: vacío`;
    const ic = item?.info?.icon;
    return `<button class="slot ${item ? '' : 'empty'}" style="${q ? `--q:${q}` : ''}" data-slot="${slot}" aria-label="${esc(label)}" ${item ? '' : 'disabled'}>
      <span class="fallback" aria-hidden="true">${esc(SLOT_SHORT[slot])}</span>
      ${ic ? `<img src="${icon(ic)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
      ${item && !small && item.itemLevel > 0 ? `<span class="lv num">${esc(item.itemLevel)}</span>` : ''}
    </button>`;
  }

  // ---------- Cálculos ----------
  function avgItemLevel(gear) {
    const lv = Object.values(gear || {})
      .filter((i) => ![4, 19].includes(Number(i.slot)) && i.itemLevel > 0)
      .map((i) => i.itemLevel);
    return lv.length ? lv.reduce((a, b) => a + b, 0) / lv.length : null;
  }

  function money(copper) {
    if (copper == null) return '—';
    const g = Math.floor(copper / 10000);
    const s = Math.floor((copper % 10000) / 100);
    const c = copper % 100;
    const coin = (n, k) => `${fmt(n)}<i class="coin ${k}" role="img" aria-label="${COIN_NAME[k]}"></i>`;
    return `<span class="money num">${g ? coin(g, 'g') : ''}${g || s ? coin(s, 's') : ''}${coin(c, 'c')}</span>`;
  }

  function ago(ts) {
    if (!ts) return '';
    const diff = ts - Date.now() / 1000;
    const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
    const units = [['day', 86400], ['hour', 3600], ['minute', 60]];
    for (const [u, s] of units) if (Math.abs(diff) >= s) return rtf.format(Math.round(diff / s), u);
    return 'hace un momento';
  }

  // ---------- Vistas ----------
  function header(d, c) {
    const color = CLASS_COLORS[c.class?.file] || 'var(--parchment)';
    const many = state.list.length > 1 && !state.viewing;
    return `<header class="head" style="--class:${color}">
      <button class="who" data-open="chars" ${many ? 'aria-haspopup="dialog" aria-label="Cambiar de personaje"' : 'disabled'}>
        <span class="portrait"><img src="${classIcon(c.class?.file)}" alt="" onerror="this.remove()"></span>
        <span>
          <span class="name" role="heading" aria-level="1" style="display:block">${esc(c.name)}</span>
          <span class="sub" style="display:block">Nivel ${esc(c.level ?? '?')} · ${esc(c.race?.name || '')} <span class="cls">${esc(c.class?.name || '')}</span></span>
        </span>
        ${many ? '<span class="caret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg></span>' : ''}
      </button>
      <div class="meta">${c.realm && c.realm !== 'Forever' ? `<span>${esc(c.realm)}</span>` : ''}<span>Actualizado ${esc(ago(c.capturedAt))}</span></div>
      ${state.viewing ? `<div class="viewing"><span>Ficha de un miembro de tu hermandad</span><button data-back>Volver a ${esc(state.me?.name || 'mi personaje')}</button></div>` : ''}
    </header>`;
  }

  function charsSheet() {
    openSheet(`<h2 class="sheet-title">Personajes</h2><ul class="chars">${state.list.map((p) => {
      const cur = p.realm === state.current.realm && p.name === state.current.name;
      return `<li><button class="char" data-char="${esc(p.realm)}/${esc(p.name)}" aria-current="${cur}" style="--class:${CLASS_COLORS[p.class?.file] || 'var(--parchment)'}">
        <span class="portrait"><img src="${classIcon(p.class?.file)}" alt="" onerror="this.remove()"></span>
        <span><b>${esc(p.name)}</b><span>Nivel ${esc(p.level ?? '?')} · ${esc(p.class?.name || '')}</span></span>
      </button></li>`;
    }).join('')}</ul>`);
  }

  function gearItem(gear, slot) {
    const i = gear[slot];
    const kindOf = (it) => {
      const t = arr(it.tooltip).find((l) => l.r && l.l && SLOT_LABELS.has(l.l));
      return t ? t.r : SLOT[slot];
    };
    if (!i) {
      return `<div class="gi empty">${slotHtml(null, slot)}<span class="txt"><span class="nm">${esc(SLOT[slot])}</span></span></div>`;
    }
    return `<button class="gi" data-slot="${slot}" style="--q:var(--q${i.quality ?? 1})" aria-label="${esc(i.name)}, ${esc(SLOT[slot])}">
      ${slotHtml(i, slot).replace('<button', '<span').replace('</button>', '</span>')}
      <span class="txt"><span class="nm">${esc(i.name)}</span><span class="kd">${esc(kindOf(i))}</span></span>
    </button>`;
  }

  function gearPanel(d, c) {
    const gear = d.gear || {};
    const avg = avgItemLevel(gear);
    const side = (slots, cls) => `<div class="side ${cls}">${slots.map((s) => gearItem(gear, s)).join('')}</div>`;
    return `<section class="panel ${state.tab === 'gear' ? 'on' : ''}" data-panel="gear" role="tabpanel">
      <div class="frame">
        <dl class="summary">
          <div class="ilvl"><b class="num">${fmt(avg, 1)}</b><span>Nivel obj.</span></div>
          <div class="row2"><dt>Vida</dt><dd class="num">${fmt(d.stats?.health)}</dd></div>
          <div class="row2"><dt>${esc(POWER[d.stats?.powerType] || 'Poder')}</dt><dd class="num">${fmt(d.stats?.power)}</dd></div>
          <div class="row2"><dt>Oro</dt><dd>${money(d.money)}</dd></div>
        </dl>
      </div>
      <div class="frame">
        <h2 class="title">Equipo</h2>
        <div class="doll">${side(LEFT, 'l')}${side(RIGHT, 'r')}</div>
        <div class="weapons">${BOTTOM.map((s) => gearItem(gear, s)).join('')}</div>
      </div>
    </section>`;
  }

  const SLOT_LABELS = new Set(['Cabeza', 'Cuello', 'Hombro', 'Hombros', 'Espalda', 'Pecho', 'Camisa', 'Tabardo', 'Muñeca', 'Muñecas', 'Manos', 'Cintura', 'Piernas', 'Pies', 'Dedo', 'Abalorio', 'Una mano', 'Dos manos', 'Mano principal', 'Mano secundaria', 'Sostener con la mano izquierda', 'A distancia', 'Reliquia']);

  function statsPanel(d) {
    const s = d.stats || {};
    const p = s.primary || {};
    const row = (label, value, { bonus, zero } = {}) => (value === undefined
      ? ''
      : `<dt>${esc(label)}</dt><dd class="num ${zero ? 'zero' : ''}">${value}${bonus ? `<small>+${fmt(bonus)}</small>` : ''}</dd>`);
    const val = (n, d2 = 0, suffix = '') => (n == null ? undefined : `${fmt(n, d2)}${suffix}`);
    const pct = (n) => val(n, 2, ' %');
    const maxOf = (o) => (o && Object.values(o).length ? Math.max(...Object.values(o).filter((x) => typeof x === 'number')) : null);
    const prim = [['STR', 'Fuerza'], ['AGI', 'Agilidad'], ['STA', 'Aguante'], ['INT', 'Intelecto'], ['SPI', 'Espíritu']];
    const resist = [['FIRE', 'Fuego'], ['NATURE', 'Naturaleza'], ['FROST', 'Escarcha'], ['SHADOW', 'Sombras'], ['ARCANE', 'Arcano']];
    const dmg = s.damage && s.damage.max ? `${fmt(s.damage.min)}–${fmt(s.damage.max)}` : undefined;

    const section = (title, body) => (body.trim() ? `<div class="frame"><h2 class="title">${title}</h2><dl class="stats">${body}</dl></div>` : '');
    return `<section class="panel ${state.tab === 'stats' ? 'on' : ''}" data-panel="stats" role="tabpanel">
      ${section('Atributos', prim.map(([k, l]) => row(l, val(p[k]?.total), { bonus: p[k]?.pos > 0 ? p[k].pos : 0 })).join(''))}
      ${section('Defensa', [
        row('Vida', val(s.health)),
        row('Armadura', val(s.armor?.total)),
        row('Esquivar', pct(s.dodge)),
        row('Parar', pct(s.parry), { zero: !s.parry }),
        row('Bloquear', pct(s.block), { zero: !s.block }),
      ].join(''))}
      ${section('Cuerpo a cuerpo', [
        row('Poder de ataque', val(s.attackPower)),
        row('Daño', dmg),
        row('Velocidad', val(s.attackSpeed?.main, 2)),
        row('Crítico', pct(s.crit)),
        row('Golpe', pct(s.hit)),
      ].join(''))}
      ${s.rangedAttackPower > 0 ? section('A distancia', [row('Poder de ataque', val(s.rangedAttackPower)), row('Crítico', pct(s.rangedCrit))].join('')) : ''}
      ${section('Hechizos', [
        row('Poder con hechizos', val(maxOf(s.spellPower))),
        row('Sanación', val(s.healing)),
        row('Crítico', pct(maxOf(s.spellCrit))),
        row('Golpe', pct(s.spellHit)),
        row('Regeneración de maná', val(s.manaRegen, 1)),
      ].join(''))}
      ${section('Resistencias', resist.map(([k, l]) => row(l, val(s.resist?.[k]), { zero: !s.resist?.[k] })).join(''))}
    </section>`;
  }

  function profsPanel(d) {
    const skills = arr(d.skills).filter((x) => x.profession !== false);
    const block = (list, title) => (list.length ? `<div class="frame"><h2 class="title">${title}</h2>${list.map((x) => {
      const pctW = x.maxRank ? Math.min(100, (x.rank / x.maxRank) * 100) : 0;
      return `<div class="prof">
        <span class="slot">${x.icon ? `<img src="${icon(x.icon)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>
        <div>
          <div class="prof-top"><span>${esc(x.name)}</span><span class="num muted">${fmt(x.rank)} / ${fmt(x.maxRank)}</span></div>
          <div class="bar" role="progressbar" aria-valuenow="${x.rank}" aria-valuemin="0" aria-valuemax="${x.maxRank}" aria-label="${esc(x.name)}"><i style="width:${pctW}%"></i></div>
        </div>
      </div>`;
    }).join('')}</div>` : '');
    const primary = skills.filter((x) => x.group === 'primary');
    const secondary = skills.filter((x) => x.group !== 'primary');
    return `<section class="panel ${state.tab === 'profs' ? 'on' : ''}" data-panel="profs" role="tabpanel">
      ${block(primary, 'Principales')}${block(secondary, 'Secundarias')}
      ${skills.length ? '' : '<p class="state">Sin profesiones.</p>'}
    </section>`;
  }

  // Nombres de las tres ramas clásicas por clase, en el orden de izquierda a derecha.
  const BRANCHES = {
    WARRIOR: ['Armas', 'Furia', 'Protección'], PALADIN: ['Sagrado', 'Protección', 'Reprensión'],
    HUNTER: ['Dominio de bestias', 'Puntería', 'Supervivencia'], ROGUE: ['Asesinato', 'Combate', 'Sutileza'],
    PRIEST: ['Disciplina', 'Sagrado', 'Sombra'], SHAMAN: ['Elemental', 'Mejora', 'Restauración'],
    MAGE: ['Arcano', 'Fuego', 'Escarcha'], WARLOCK: ['Aflicción', 'Demonología', 'Destrucción'],
    DRUID: ['Equilibrio', 'Combate feral', 'Restauración'],
  };

  // Separa el árbol en ramas por los huecos grandes entre columnas.
  function splitBranches(nodes) {
    const xs = [...new Set(nodes.map((n) => n.x))].sort((a, b) => a - b);
    const diffs = xs.slice(1).map((v, i) => v - xs[i]);
    const step = Math.min(...diffs.filter((v) => v > 0));
    const groups = [[xs[0]]];
    diffs.forEach((dv, i) => { if (dv > step * 2) groups.push([]); groups[groups.length - 1].push(xs[i + 1]); });
    return groups.map((g) => nodes.filter((n) => n.x >= g[0] && n.x <= g[g.length - 1]));
  }

  function treeHtml(tr, nodes, scaleStep) {
    const xs = [...new Set(nodes.map((n) => n.x))].sort((a, b) => a - b);
    const ys = [...new Set(nodes.map((n) => n.y))].sort((a, b) => a - b);
    const scale = 56 / scaleStep;
    const pad = 28;
    const minX = xs[0]; const minY = state.treeMinY;
    const pos = (n) => ({ x: (n.x - minX) * scale + pad, y: (n.y - minY) * scale + pad });
    const w = (xs[xs.length - 1] - minX) * scale + pad * 2;
    const h = (state.treeMaxY - minY) * scale + pad * 2;
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    const picked = tr.nodes || {};
    const lines = nodes.flatMap((n) => arr(n.edges).filter((e) => byId[e.to]).map((e) => {
      const a = pos(n); const b = pos(byId[e.to]);
      return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="${picked[n.id] && picked[e.to] ? 'on' : ''}"/>`;
    })).join('');
    const html = nodes.map((n) => {
      const p = pos(n);
      const pick = picked[n.id];
      const entries = arr(n.entries);
      const entry = (pick && entries.find((e) => e.id === pick.entry)) || entries[0] || {};
      const rank = pick ? pick.rank : 0;
      const max = entry.maxRanks || n.maxRanks || 1;
      return `<button class="node ${pick ? 'on' : ''} ${pick && rank >= max ? 'max' : ''} ${entries.length > 1 ? 'round' : ''}" style="left:${p.x}px;top:${p.y}px"
        data-tree="${tr.treeId}" data-node="${n.id}" aria-label="${esc(entry.name || 'Talento')}, ${rank} de ${max}">
        ${entry.icon ? `<img src="${icon(entry.icon)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
        <span class="rk num">${rank}/${max}</span>
      </button>`;
    }).join('');
    return `<div class="tree" style="width:${w}px;height:${h}px"><svg width="${w}" height="${h}" aria-hidden="true">${lines}</svg>${html}</div>`;
  }

  function talentsPanel(d) {
    const t = d.talents;
    const open = state.tab === 'talents' ? 'on' : '';
    if (!arr(t?.trees).length) {
      return `<section class="panel ${open}" data-panel="talents" role="tabpanel"><p class="state">Sin datos de talentos.</p></section>`;
    }
    const names = BRANCHES[state.current?.class?.file] || [];
    const blocks = arr(t.trees).map((tr) => {
      const def = state.trees[tr.treeId];
      const cur = arr(tr.currency)[0];
      const total = cur ? `${fmt(cur.spent)}<span class="faint"> / ${fmt(cur.max ?? cur.spent + cur.available)}</span>` : '';
      if (!def) return `<div class="frame"><div class="skel" style="height:8rem"></div></div>`;
      if (def.error) return `<div class="frame"><p class="hint">El árbol aún no está en el servidor. Haz /farm sync en el juego.</p></div>`;

      const nodes = arr(def.nodes).filter((n) => n.visible !== false && n.x != null);
      const xs = [...new Set(nodes.map((n) => n.x))].sort((a, b) => a - b);
      const ys = [...new Set(nodes.map((n) => n.y))].sort((a, b) => a - b);
      const minStep = (a) => a.slice(1).reduce((m, v, i) => Math.min(m, v - a[i] || m), Infinity);
      const step = Math.min(minStep(xs), minStep(ys)) || 600;
      state.treeMinY = ys[0]; state.treeMaxY = ys[ys.length - 1];
      const picked = tr.nodes || {};
      const branches = splitBranches(nodes);
      const spent = branches.map((b) => b.reduce((sum, n) => sum + (picked[n.id]?.rank || 0), 0));
      const label = (i) => (branches.length === names.length ? names[i] : `Rama ${i + 1}`);

      const summary = `<div class="frame"><h2 class="title">${esc(t.spec?.name || 'Talentos')}${total ? `<span class="right num">${total}</span>` : ''}</h2>
        <div class="split num">${spent.map((v, i) => `<span><b>${v}</b> ${esc(label(i))}</span>`).join('')}</div>
        ${t.importString ? `<p class="code" aria-label="Código de importación">${esc(t.importString)}</p>` : ''}</div>`;
      return summary + branches.map((b, i) => `<div class="frame">
        <h2 class="title">${esc(label(i))}<span class="right num">${spent[i]}</span></h2>
        <div class="tree-scroll">${treeHtml(tr, b, step)}</div>
      </div>`).join('');
    }).join('');
    return `<section class="panel ${open}" data-panel="talents" role="tabpanel">${blocks}
      <p class="hint" style="text-align:center">Toca un talento para ver qué hace.</p></section>`;
  }

  function guildPanel() {
    const open = state.tab === 'guild' ? 'on' : '';
    const g = state.guild;
    if (!g) return `<section class="panel ${open}" data-panel="guild" role="tabpanel"><div class="frame"><div class="skel" style="height:6rem"></div></div></section>`;
    if (g.none) return `<section class="panel ${open}" data-panel="guild" role="tabpanel"><p class="state">Este personaje no está en ninguna hermandad.</p></section>`;
    const f = state.guildFilter;
    const list = g.members.filter((m) => (f === 'addon' ? m.addon : f === 'online' ? m.online : true));
    const ranks = [];
    for (const m of list) {
      const key = m.rank || 'Sin rango';
      let r = ranks.find((x) => x.name === key);
      if (!r) { r = { name: key, members: [] }; ranks.push(r); }
      r.members.push(m);
    }
    const row = (m) => {
      const cc = CLASS_COLORS[m.class] || 'var(--parchment)';
      const tag = m.addon ? 'button' : 'div';
      return `<${tag} class="mem ${m.online ? '' : 'off'}" ${m.addon ? `data-member="${m.id}" aria-label="Ver la ficha de ${esc(m.name)}"` : ''} style="--cc:${cc}">
        <span class="slot" style="--q:${cc}"><img src="${classIcon(m.class)}" alt="" loading="lazy" onerror="this.remove()"></span>
        <span class="who2"><b>${esc(m.name)}</b><span>${m.online ? '<i class="dot" aria-label="Conectado"></i>' : ''}Nivel ${esc(m.level ?? '?')}${m.spec ? ` · ${esc(m.spec)}` : ''}</span></span>
        <span class="side2">${m.addon ? `<b class="num">${m.avgItemLevel ? fmt(m.avgItemLevel, 1) : '—'}</b>Ver ficha` : 'Sin addon'}</span>
      </${tag}>`;
    };
    return `<section class="panel ${open}" data-panel="guild" role="tabpanel">
      <div class="frame">
        <h2 class="title">${esc(g.guild.name)}</h2>
        <p class="gmeta">${fmt(g.guild.members)} miembros · ${fmt(g.guild.withAddon)} con el addon${g.guild.rosterAt ? ` · lista ${esc(ago(g.guild.rosterAt))}` : ''}</p>
        <div class="filters" role="group" aria-label="Filtrar miembros">
          ${[['all', 'Todos'], ['addon', 'Con addon'], ['online', 'Conectados']].map(([k, l]) => `<button class="filter" data-gfilter="${k}" aria-pressed="${f === k}">${l}</button>`).join('')}
        </div>
        ${ranks.map((r) => `<h3 class="rank">${esc(r.name)}</h3>${r.members.map(row).join('')}`).join('') || '<p class="hint" style="text-align:center">Nadie con este filtro.</p>'}
        ${g.guild.rosterAt ? '' : '<p class="hint">La lista completa aparece cuando alguien de la hermandad hace /farm sync con el addon nuevo.</p>'}
      </div>
    </section>`;
  }

  // ---------- Hoja de detalle ----------
  const sheet = $('#sheet');
  const sheetBg = $('#sheet-bg');
  let lastFocus = null;

  function openSheet(html) {
    $('#sheet-body').innerHTML = html;
    lastFocus = document.activeElement;
    sheet.classList.add('on');
    sheetBg.classList.add('on');
    sheet.focus();
  }
  function closeSheet() {
    sheet.classList.remove('on');
    sheetBg.classList.remove('on');
    lastFocus?.focus?.();
  }
  sheetBg.addEventListener('click', closeSheet);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
  let touchY = null;
  sheet.addEventListener('touchstart', (e) => { touchY = sheet.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  sheet.addEventListener('touchend', (e) => { if (touchY != null && e.changedTouches[0].clientY - touchY > 60) closeSheet(); touchY = null; });

  function itemSheet(slot) {
    const i = state.data?.gear?.[slot];
    if (!i) return;
    const tip = arr(i.tooltip);
    const lines = (tip.length ? tip : [{ l: i.name, lc: null }]).map((l, idx) => `
      <div class="ln"><span style="color:${idx === 0 ? `var(--q${i.quality ?? 1})` : hex(l.lc, '#ffffff')}">${wowText(l.l || '')}</span>
      ${l.r ? `<span class="r" style="color:${hex(l.rc, '#ffffff')}">${wowText(l.r)}</span>` : ''}</div>`).join('');
    openSheet(`<div class="tt-head">${slotHtml(i, slot).replace('<button', '<span').replace('</button>', '</span>')}
      <div class="tt">${lines}</div></div>
      ${i.tooltipFromCache ? '<p class="hint">Texto guardado de una captura anterior.</p>' : ''}`);
  }

  function talentSheet(treeId, nodeId) {
    const def = state.trees[treeId];
    const n = arr(def?.nodes).find((x) => String(x.id) === String(nodeId));
    if (!n) return;
    const tr = arr(state.data.talents?.trees).find((x) => String(x.treeId) === String(treeId));
    const pick = tr?.nodes?.[nodeId];
    const all = arr(n.entries);
    const entries = pick ? all.filter((e) => e.id === pick.entry) : all;
    openSheet(entries.map((e) => `
      <div class="tt-head">
        <span class="slot" style="--q:${pick ? 'var(--wow-gold)' : '#4a4a4a'}">${e.icon ? `<img src="${icon(e.icon)}" alt="" onerror="this.remove()">` : ''}</span>
        <div class="tt"><div class="ln"><span style="color:var(--q1)">${esc(e.name || 'Talento')}</span></div>
        <div class="ln"><span class="muted">Rango ${pick ? pick.rank : 0}/${e.maxRanks || n.maxRanks || 1}</span></div></div>
      </div>
      ${e.desc ? `<p class="tt-desc">${wowText(e.desc)}</p>` : ''}`).join('<hr style="border:0;border-top:1px solid #555;margin:1rem 0">'));
  }

  // ---------- Render ----------
  function render() {
    const d = state.data;
    const c = state.current;
    app.innerHTML = header(d, c) + gearPanel(d, c) + statsPanel(d) + talentsPanel(d) + profsPanel(d) + guildPanel();
    $('#tabs').hidden = false;
    document.querySelectorAll('[data-wow]').forEach((img) => { if (!img.src) img.src = wowIcon(img.dataset.wow); });

    document.title = `${c.name} · Forever Armory`;
  }

  function setTab(tab) {
    state.tab = tab;
    document.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('on', p.dataset.panel === tab));
    window.scrollTo({ top: 0 });
  }

  document.addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (tab) return setTab(tab.dataset.tab);
    if (e.target.closest('[data-open="chars"]')) return charsSheet();
    if (e.target.closest('[data-back]')) return loadCharacter();
    const gf = e.target.closest('[data-gfilter]');
    if (gf) { state.guildFilter = gf.dataset.gfilter; return render(); }
    const mem = e.target.closest('[data-member]');
    if (mem) return loadMember(mem.dataset.member);
    const chip = e.target.closest('[data-char]');
    if (chip) { closeSheet(); location.hash = chip.dataset.char; return; }
    const node = e.target.closest('.node');
    if (node) return talentSheet(node.dataset.tree, node.dataset.node);
    const slot = e.target.closest('[data-slot]');
    if (slot && !slot.disabled) itemSheet(slot.dataset.slot);
  });

  async function loadCharacter() {
    const want = decodeURIComponent(location.hash.slice(1));
    const c = state.list.find((p) => `${p.realm}/${p.name}` === want) || state.list[0];
    state.current = c;
    state.viewing = null;
    const base = `/api/a/${publicId}/${encodeURIComponent(c.realm)}/${encodeURIComponent(c.name)}`;
    const res = await getJson(base);
    state.data = res.snapshot;
    state.current = { ...c, ...res.character };
    state.me = state.current;
    state.guild = null;
    render();
    loadTrees();
    getJson(`${base}/guild`)
      .then((g) => { state.guild = g; })
      .catch(() => { state.guild = { none: true }; })
      .finally(() => { if (!state.viewing) render(); });
  }

  // Ficha de un compañero de hermandad (solo lectura)
  async function loadMember(id) {
    const me = state.me;
    const base = `/api/a/${publicId}/${encodeURIComponent(me.realm)}/${encodeURIComponent(me.name)}`;
    const res = await getJson(`${base}/guild/${encodeURIComponent(id)}`);
    state.viewing = id;
    state.data = res.snapshot;
    state.current = res.character;
    state.tab = 'gear';
    render();
    setTab('gear');
    loadTrees();
  }

  function loadTrees() {
    const c = state.current;
    for (const tr of arr(state.data.talents?.trees)) {
      if (state.trees[tr.treeId]) continue;
      getJson(`/api/trees/${tr.treeId}?locale=${encodeURIComponent(state.data.client?.locale || 'esES')}`)
        .then((def) => { state.trees[tr.treeId] = def; })
        .catch(() => { state.trees[tr.treeId] = { error: true }; })
        .finally(() => { if (state.current === c) render(); });
    }
  }

  function showState(title, text) {
    app.innerHTML = `<div class="state"><h1>${esc(title)}</h1><p>${esc(text)}</p></div>`;
  }

  async function start() {
    if (!publicId) return showState('Forever Armory', 'Abre el enlace de tu armería que te da el uploader.');
    $('#manifest').href = `/a/${publicId}/manifest.webmanifest`;
    try {
      const res = await getJson(`/api/a/${publicId}`);
      state.list = res.characters || [];
      if (!state.list.length) return showState('Sin personajes', 'Entra al juego con el addon y haz /farm sync.');
      await loadCharacter();
    } catch (err) {
      if (err.status === 404) showState('Armería no encontrada', 'El enlace no existe o se ha regenerado.');
      else showState('Sin conexión', 'No se han podido cargar los datos. Inténtalo de nuevo en un momento.');
    }
  }

  window.addEventListener('hashchange', () => loadCharacter().catch(() => {}));
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  start();
})();
