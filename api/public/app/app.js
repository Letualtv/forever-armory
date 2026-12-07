/* Forever Armory — PWA sin dependencias.
   Lee /api/a/{publicId} y pinta equipo, estadísticas, talentos y profesiones. */
(() => {
  'use strict';

  const publicId = (location.pathname.match(/^\/a\/([A-Za-z0-9]+)/) || [])[1];
  const publicCharId = (location.pathname.match(/^\/p\/(\d+)/) || [])[1];
  // Ficha automática de Battle.net: /c/eu/letual-earthshock
  const bnetPath = location.pathname.match(/^\/c\/([a-z]{2})\/([^/]+)/i);
  const bnetUrl = (region, slug) => `/c/${region}/${slug}`;
  // Comparar: /vs/eu/letual-earthshock/otro-apellido
  const vsPath = location.pathname.match(/^\/vs\/([a-z]{2})\/([^/]+)\/([^/]+)/i);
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

  // Enlaces a Wowhead Forever en el idioma del cliente
  const WH_LANG = { esES: 'es', esMX: 'es', deDE: 'de', frFR: 'fr', itIT: 'it', ptBR: 'pt', ruRU: 'ru', koKR: 'ko', zhCN: 'cn', zhTW: 'cn' };
  const wowhead = (type, id) => {
    const lang = WH_LANG[state.data?.client?.locale] || 'es';
    return `https://www.wowhead.com/forever/${lang ? `${lang}/` : ''}${type}=${encodeURIComponent(id)}`;
  };

  const state = { list: [], current: null, data: null, trees: {}, tab: 'gear', guild: null, guildFilter: 'all', viewing: null, me: null };

  // ---------- Datos ----------
  async function getJson(url) {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
    return res.json();
  }

  // ?v=3: evita redirecciones a la CDN que el navegador pudiera tener en caché
  const icon = (id) => (!id ? '' : /^\d+$/.test(String(id)) ? `/api/icons/${encodeURIComponent(id)}.png?v=3` : `/api/icons/name/${encodeURIComponent(String(id).toLowerCase())}.jpg`);
  const media = (u) => (u ? `/api/media?u=${encodeURIComponent(u)}` : '');
  // Iconos originales de WoW por nombre (misma CDN que usa el servidor para los objetos)
  // Servidos por el propio servidor (los descarga y guarda la primera vez)
  const wowIcon = (name) => `/api/icons/name/${name}.jpg`;
  const CLASSES = ['warrior', 'paladin', 'hunter', 'rogue', 'priest', 'shaman', 'mage', 'warlock', 'druid', 'deathknight'];
  // Retratos: icono de clase del cliente reescalado a 256 px (el original es de 64 y se pixela)
  const classIcon = (file) => {
    const c = String(file || 'warrior').toLowerCase();
    return CLASSES.includes(c) ? `/app/classes/${c}.jpg` : wowIcon(`classicon_${c}`);
  };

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
  // Marco de retrato redondo con el nivel, como el marco de unidad del juego
  const portrait = (cls, level, avatar) => `<span class="pframe"><span class="face"><img src="${avatar ? media(avatar) : classIcon(cls)}" alt="" onerror="this.src='${classIcon(cls)}';this.onerror=null"></span>${level ? `<span class="lvl num" aria-hidden="true">${esc(level)}</span>` : ''}</span>`;

  function header(d, c) {
    const color = CLASS_COLORS[c.class?.file] || 'var(--parchment)';
    const many = state.list.length > 1 && !state.viewing;
    const avg = avgItemLevel(d.gear);
    return `<div class="appbar">
      <a class="brand" href="/" aria-label="Forever Armory, inicio"><img src="/app/icons/mark.svg" alt="" width="28" height="28"><span>Forever Armory</span></a>
      <button class="iconbtn" data-open="search" aria-label="Buscar personajes"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></button>
      ${c.source === 'bnet' ? `<button class="iconbtn fav-btn ${isFav(c) ? 'on' : ''}" data-fav aria-pressed="${isFav(c)}" aria-label="${isFav(c) ? 'Quitar de mis personajes' : 'Guardar en mis personajes'}"><svg viewBox="0 0 24 24" fill="${isFav(c) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg></button>` : ''}
      ${c.source === 'bnet' ? '<button class="iconbtn" data-compare aria-label="Comparar con otro personaje"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 3v18M16 3v18M3 8h5M16 16h5"/></svg></button>' : ''}
      <button class="iconbtn" data-share-char aria-label="Compartir el personaje como imagen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 002 2h10a2 2 0 002-2v-5"/></svg></button>
    </div>
    <header class="hero ${c.media?.['main-raw'] ? 'has-render' : ''}" style="--class:${color}">
      ${c.media?.['main-raw'] ? `<div class="render"><img src="${media(c.media['main-raw'])}" alt="" onerror="this.closest('.hero').classList.remove('has-render');this.parentNode.remove()"></div>` : ''}
      <button class="who" data-open="chars" ${many ? 'aria-haspopup="dialog" aria-label="Cambiar de personaje"' : 'disabled'}>
        ${portrait(c.class?.file, c.level, c.media?.avatar)}
        <span class="id">
          <span class="name" role="heading" aria-level="1">${esc(c.name)}${many ? ' <span class="caret" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg></span>' : ''}</span>
          <span class="sub"><span class="lvl-inline">Nivel ${esc(c.level ?? '?')} · </span>${esc(c.race?.name || '')} <span class="cls">${esc(c.class?.name || '')}</span></span>
        </span>
      </button>
      <div class="chips">
        ${avg ? `<span class="chip">Nivel de objeto <b class="num">${fmt(avg, 1)}</b></span>` : ''}
        ${c.guild?.name ? `<span class="chip">&lt;${esc(c.guild.name)}&gt;</span>` : ''}
      </div>
      <span class="updated">${c.source === 'bnet'
        ? `${d.lastLogin ? `Última conexión ${esc(ago(d.lastLogin))} · ` : ''}${esc(String(c.region || '').toUpperCase())}${d.ruleset ? ` · ${esc(d.ruleset)}` : ''}`
        : `${c.realm && c.realm !== 'Forever' ? `${esc(c.realm)} · ` : ''}Actualizado ${esc(ago(c.capturedAt))}`}</span>
    </header>
    ${state.viewing && state.viewing.type !== 'bnet' ? `<div class="viewing"><span>${state.viewing.type === 'public' ? 'Perfil público' : 'Ficha de un miembro de tu hermandad'}</span>${state.me ? `<button data-back>Volver a ${esc(state.me.name)}</button>` : '<button data-open="search">Buscar otro</button>'}</div>` : ''}
`;
  }

  function charsSheet() {
    openSheet(`<h2 class="sheet-title">Personajes</h2><ul class="chars">${state.list.map((p) => {
      const cur = p.realm === state.current.realm && p.name === state.current.name;
      return `<li><button class="char" data-char="${esc(p.realm)}/${esc(p.name)}" aria-current="${cur}" style="--class:${CLASS_COLORS[p.class?.file] || 'var(--parchment)'}">
        ${portrait(p.class?.file)}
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

  const GROUPS = [
    ['Armadura', [1, 3, 15, 5, 9, 10, 6, 7, 8]],
    ['Joyas y abalorios', [2, 11, 12, 13, 14]],
    ['Armas', [16, 17, 18]],
    ['Apariencia', [4, 19]],
  ];

  function gearRow(i, slot) {
    const kind = arr(i.tooltip).find((l) => l.r && l.l && SLOT_LABELS.has(l.l));
    return `<button class="row" data-slot="${slot}" style="--q:var(--q${i.quality ?? 1})" aria-label="${esc(i.name)}, ${esc(SLOT[slot])}">
      ${slotHtml(i, slot, { small: true }).replace('<button', '<span').replace('</button>', '</span>')}
      <span class="txt"><span class="nm">${esc(i.name)}</span><span class="kd">${esc(SLOT[slot])}${kind ? ` · ${esc(kind.r)}` : ''}</span></span>
      ${i.itemLevel > 0 ? `<span class="il num">${esc(i.itemLevel)}</span>` : '<span></span>'}
    </button>`;
  }

  function gearPanel(d) {
    const gear = d.gear || {};
    const groups = GROUPS.map(([title, slots]) => {
      const rows = slots.filter((s2) => gear[s2]).map((s2) => gearRow(gear[s2], s2)).join('');
      return rows ? `<div class="frame"><h2 class="title">${title}</h2><div class="gear">${rows}</div></div>` : '';
    }).join('');
    return `<section class="panel ${state.tab === 'gear' ? 'on' : ''}" data-panel="gear" role="tabpanel">
      <dl class="vitals">
        <div style="--v:#4ade80"><dt>Vida</dt><dd class="num">${fmt(d.stats?.health)}</dd></div>
        <div style="--v:${POWER_COLOR[d.stats?.powerType] || 'var(--parchment)'}"><dt>${esc(POWER[d.stats?.powerType] || 'Poder')}</dt><dd class="num">${fmt(d.stats?.power)}</dd></div>
      </dl>
      ${historyHtml()}
      ${groups || '<p class="state">Sin equipo.</p>'}
    </section>`;
  }

  // Evolución del nivel de objeto (un punto por día que se ha actualizado la ficha)
  function historyHtml() {
    if (state.current?.source !== 'bnet') return '';
    const pts = arr(state.history).filter((h) => h.il > 0);
    if (pts.length < 2) return '';
    const W = 320, H = 110, P = 6;
    const vals = pts.map((h) => h.il);
    let min = Math.min(...vals), max = Math.max(...vals);
    if (max - min < 4) { const m = (max + min) / 2; min = m - 2; max = m + 2; }
    const t0 = Date.parse(pts[0].d), t1 = Date.parse(pts[pts.length - 1].d) || t0 + 1;
    const x = (h) => P + ((Date.parse(h.d) - t0) / Math.max(1, t1 - t0)) * (W - 2 * P);
    const y = (v) => H - P - ((v - min) / (max - min)) * (H - 2 * P);
    const line = pts.map((h, i) => `${i ? 'L' : 'M'}${x(h).toFixed(1)},${y(h.il).toFixed(1)}`).join(' ');
    const area = `${line} L${x(pts[pts.length - 1]).toFixed(1)},${H} L${x(pts[0]).toFixed(1)},${H} Z`;
    const first = pts[0], last = pts[pts.length - 1];
    const diff = last.il - first.il;
    const dt = (d) => new Date(d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
    return `<div class="frame hist">
      <h2 class="title">Evolución<span class="right num ${diff > 0 ? 'up' : ''}">${diff > 0 ? '+' : ''}${fmt(diff, 1)}</span></h2>
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Nivel de objeto de ${fmt(first.il, 1)} el ${dt(first.d)} a ${fmt(last.il, 1)} el ${dt(last.d)}">
        <path d="${area}" fill="var(--sand)" opacity=".12"/>
        <path d="${line}" fill="none" stroke="var(--sand)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
        <circle cx="${x(last).toFixed(1)}" cy="${y(last.il).toFixed(1)}" r="3.5" fill="var(--sand)"/>
      </svg>
      <div class="hist-axis"><span>${dt(first.d)} · <b class="num">${fmt(first.il, 1)}</b></span><span>${dt(last.d)} · <b class="num">${fmt(last.il, 1)}</b></span></div>
    </div>`;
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

  // Niveles de reputación con los colores del juego
  const STANDING = ['', 'Odiado', 'Hostil', 'Antipático', 'Neutral', 'Amistoso', 'Honorable', 'Reverenciado', 'Exaltado'];
  const STANDING_COLOR = ['', '#cc2222', '#ff2020', '#ee6622', '#e8d44d', '#3ee03e', '#00d68f', '#00c8c8', '#3fc7eb'];

  function repPanel(d) {
    const open = state.tab === 'rep' ? 'on' : '';
    const reps = arr(d.reputation).filter((r) => r.name && r.standing);
    if (!reps.length) {
      return `<section class="panel ${open}" data-panel="rep" role="tabpanel"><p class="state">Sin datos de reputación. Actualiza el addon y haz /farm sync.</p></section>`;
    }
    const groups = [];
    for (const r of reps) {
      const key = r.group || 'Otras';
      let g = groups.find((x) => x.name === key);
      if (!g) { g = { name: key, list: [] }; groups.push(g); }
      g.list.push(r);
    }
    const row = (r) => {
      const span = (r.max ?? 0) - (r.min ?? 0);
      const cur = (r.value ?? 0) - (r.min ?? 0);
      const pct = span > 0 ? Math.max(0, Math.min(100, (cur / span) * 100)) : 100;
      const col = STANDING_COLOR[r.standing] || 'var(--sand)';
      return `<div class="prof rep">
        <div>
          <div class="prof-top"><span>${esc(r.name)}</span><span class="num" style="color:${col}">${esc(r.label || STANDING[r.standing] || '')}</span></div>
          <div class="bar" role="progressbar" aria-valuenow="${cur}" aria-valuemin="0" aria-valuemax="${span}" aria-label="${esc(r.name)}"><i style="width:${pct}%;background:${col}"></i></div>
          ${span > 0 && r.standing < 8 ? `<div class="faint num" style="font-size:0.75rem;margin-top:0.25rem">${fmt(cur)} / ${fmt(span)}</div>` : ''}
        </div>
      </div>`;
    };
    return `<section class="panel ${open}" data-panel="rep" role="tabpanel">
      ${groups.map((g) => `<div class="frame"><h2 class="title">${esc(g.name)}</h2>${g.list.map(row).join('')}</div>`).join('')}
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

  // Árbol clásico (filas y columnas de la API de Blizzard)
  function gridTree(sp, si) {
    const step = 60; const pad = 30;
    const nodes = sp.nodes || [];
    // Cada rama trae columnas de la rejilla de toda la clase: se normalizan a 4 columnas
    const minCol = Math.min(...nodes.map((n) => n.col));
    const minRow = Math.min(...nodes.map((n) => n.row));
    const rows = Math.max(...nodes.map((n) => n.row - minRow + 1), 1);
    const cols = Math.max(4, ...nodes.map((n) => n.col - minCol + 1));
    const pos = (n) => ({ x: (n.col - minCol) * step + pad, y: (n.row - minRow) * step + pad });
    const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
    const w = (cols - 1) * step + pad * 2; const h = (rows - 1) * step + pad * 2;
    const lines = nodes.flatMap((n) => arr(n.unlocks).filter((id) => byId[id]).map((id) => {
      const a = pos(n); const b = pos(byId[id]);
      return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="${n.rank && byId[id].rank ? 'on' : ''}"/>`;
    })).join('');
    const html = nodes.map((n, ni) => {
      const p = pos(n);
      return `<button class="node ${n.rank ? 'on' : ''} ${n.rank && n.rank >= n.max ? 'max' : ''}" style="left:${p.x}px;top:${p.y}px"
        data-atal="${si}:${ni}" aria-label="${esc(n.name || 'Talento')}, ${n.rank} de ${n.max}">
        ${n.icon ? `<img src="${icon(n.icon)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
        <span class="rk num">${n.rank}/${n.max}</span>
      </button>`;
    }).join('');
    return `<div class="tree" style="width:${w}px;height:${h}px;margin:0 auto"><svg width="${w}" height="${h}" aria-hidden="true">${lines}</svg>${html}</div>`;
  }

  function talentsPanel(d) {
    const t = d.talents;
    const open = state.tab === 'talents' ? 'on' : '';
    if (!arr(t?.trees).length) {
      const api = d.talentsApi;
      if (api?.specs?.some((sp) => sp.nodes?.length)) {
        state.apiTalents = api.specs;
        const total = api.specs.reduce((a2, b2) => a2 + (b2.points || 0), 0);
        const sum = `<div class="frame"><h2 class="title">${esc(api.spec || 'Talentos')}<span class="right num">${total}</span></h2>
          <div class="split num">${api.specs.map((sp) => `<span><b>${sp.points || 0}</b> ${esc(sp.name)}</span>`).join('')}</div></div>`;
        const order = api.specs.map((sp, i) => [sp, i]).sort((x, y) => (y[0].points || 0) - (x[0].points || 0));
        return `<section class="panel ${open}" data-panel="talents" role="tabpanel">${sum}${order.map(([sp, si]) => `<div class="frame">
          <h2 class="title">${esc(sp.name)}<span class="right num">${sp.points || 0}</span></h2>
          <div class="tree-scroll">${gridTree(sp, si)}</div>
        </div>`).join('')}
        <p class="hint" style="text-align:center">Toca un talento para ver qué hace.</p></section>`;
      }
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

  // Progreso de la hermandad: jefes de mazmorra y banda (estadísticas de Blizzard)
  const cap = (t) => String(t || '').charAt(0).toUpperCase() + String(t || '').slice(1);
  function progressHtml(g) {
    const p = state.progress;
    if (!p) return '<div class="frame"><div class="skel" style="height:6rem"></div><p class="hint" style="text-align:center">Reuniendo las estadísticas de los miembros…</p></div>';
    if (p.error) return '<p class="state">No se ha podido cargar el progreso. Inténtalo en un momento.</p>';
    if (!p.instances.length) return '<p class="state">Nadie de la hermandad ha matado todavía un jefe final.</p>';
    const total = p.members.length;
    return p.instances.map((inst, ii) => `<div class="frame">
      <h2 class="title">${esc(inst.name)}<span class="right">${inst.raid ? '<span class="tag">Banda</span>' : inst.level ? `<span class="faint num">Nv. ${inst.level}</span>` : ''}</span></h2>
      ${inst.bosses.map((b, bi) => {
        const n = b.members.length;
        return `<button class="row boss" data-boss="${ii}:${bi}">
          <span class="txt"><span class="nm" style="color:var(--parchment)">${esc(cap(b.boss))}</span>
          <span class="kd">${n} de ${total} miembros · ${fmt(b.kills)} ${b.kills === 1 ? 'muerte' : 'muertes'}</span>
          <span class="bar" aria-hidden="true"><i style="width:${Math.round((n / Math.max(1, total)) * 100)}%"></i></span></span>
          <span class="il num">${n}</span>
        </button>`;
      }).join('')}
    </div>`).join('') + `<p class="hint" style="text-align:center">Datos de Blizzard: jefes finales derrotados por los ${total} miembros de nivel 10 o más.</p>`;
  }

  function bossSheet(ii, bi) {
    const p = state.progress; const b = p?.instances?.[ii]?.bosses?.[bi];
    if (!b) return;
    const by = Object.fromEntries(p.members.map((m) => [m.slug, m]));
    const done = new Set(b.members.map((m) => m.slug));
    const pending = p.members.filter((m) => !done.has(m.slug));
    const line = (m, count) => {
      const cc = CLASS_COLORS[m.class] || 'var(--parchment)';
      return `<a class="mem" href="${bnetUrl(p.guild.region, m.slug)}" style="--cc:${cc}">
        <span class="slot" style="--q:${cc}"><img src="${classIcon(m.class)}" alt="" loading="lazy" onerror="this.remove()"></span>
        <span class="who2"><b>${esc(m.name)}</b><span>Nivel ${esc(m.level ?? '?')}</span></span>
        <span class="side2">${count ? `<b class="num">${count}</b>${count === 1 ? 'vez' : 'veces'}` : 'Pendiente'}</span>
      </a>`;
    };
    openSheet(`<h2 class="sheet-title">${esc(cap(b.boss))}</h2>
      <p class="hint">${esc(p.instances[ii].name)}</p>
      ${b.members.map((m) => (by[m.slug] ? line(by[m.slug], m.count) : '')).join('')}
      ${pending.length ? `<h3 class="rank">Le falta a</h3>${pending.map((m) => line(m, 0)).join('')}` : ''}`);
  }

  function rankingHtml(g, row) {
    const list = g.members.filter((m) => (m.level ?? 0) >= 10)
      .sort((a, b) => (b.avgItemLevel ?? -1) - (a.avgItemLevel ?? -1) || (b.level ?? 0) - (a.level ?? 0) || a.name.localeCompare(b.name, 'es'));
    const pending = list.filter((m) => m.avgItemLevel == null).length;
    return `<div class="frame">
      <h2 class="title">Nivel de objeto<span class="right num">${fmt(list.length)}</span></h2>
      ${list.map((m, i) => `<div class="rk"><span class="pos num">${m.avgItemLevel != null ? i + 1 : ''}</span>${row(m)}</div>`).join('')}
      ${pending ? `<p class="hint">${fmt(pending)} sin datos todavía: se van cargando solos cada vez que alguien abre la hermandad.</p>` : ''}
    </div>`;
  }

  function guildPanel() {
    const open = state.tab === 'guild' ? 'on' : '';
    const g = state.guild;
    if (!g) return `<section class="panel ${open}" data-panel="guild" role="tabpanel"><div class="frame"><div class="skel" style="height:6rem"></div></div></section>`;
    if (g.none) return `<section class="panel ${open}" data-panel="guild" role="tabpanel"><p class="state">Este personaje no está en ninguna hermandad.</p></section>`;
    if (g.source === 'bnet') {
      const ranks = [];
      for (const m of g.members) {
        let r = ranks.find((x) => x.name === m.rank);
        if (!r) { r = { name: m.rank, members: [] }; ranks.push(r); }
        r.members.push(m);
      }
      const row = (m) => {
        const cc = CLASS_COLORS[m.class?.file] || 'var(--parchment)';
        // Blizzard no publica personajes de nivel inferior a 10
        if ((m.level ?? 0) < 10) {
          return `<div class="mem off" style="--cc:${cc}">
            <span class="slot" style="--q:${cc}"><img src="${classIcon(m.class?.file)}" alt="" loading="lazy" onerror="this.remove()"></span>
            <span class="who2"><b>${esc(m.name)}</b><span>Nivel ${esc(m.level ?? '?')}</span></span>
            <span class="side2">Desde nivel 10</span>
          </div>`;
        }
        return `<a class="mem" href="${bnetUrl(g.guild.region, m.slug)}" style="--cc:${cc}">
          <span class="slot" style="--q:${cc}"><img src="${classIcon(m.class?.file)}" alt="" loading="lazy" onerror="this.remove()"></span>
          <span class="who2"><b>${esc(m.name)}</b><span>Nivel ${esc(m.level ?? '?')}</span></span>
          <span class="side2">${m.avgItemLevel ? `<b class="num">${fmt(m.avgItemLevel, 1)}</b>Nivel obj.` : 'Ver ficha'}</span>
        </a>`;
      };
      const view = state.guildView || 'members';
      const seg = `<div class="filters seg" role="group" aria-label="Vista de la hermandad">
        ${[['members', 'Miembros'], ['ranking', 'Ranking'], ['progress', 'Progreso']].map(([k, l]) => `<button class="filter" data-gview="${k}" aria-pressed="${view === k}">${l}</button>`).join('')}
      </div>`;
      return `<section class="panel ${open}" data-panel="guild" role="tabpanel">${seg}
        ${view === 'progress' ? progressHtml(g) : view === 'ranking' ? rankingHtml(g, row) : `<div class="frame">
        <h2 class="title">${esc(g.guild.name)}<span class="right num">${fmt(g.guild.members)}</span></h2>
        ${ranks.map((r) => `<h3 class="rank">${esc(r.name)}</h3>${r.members.map(row).join('')}`).join('')}
      </div>`}</section>`;
    }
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

  // ---------- Buscador de perfiles públicos ----------
  const norm = (t) => String(t || '').toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function ownMatches(q) {
    const words = norm(q).split(/\s+/).filter(Boolean);
    return state.list.filter((p) => {
      const hay = norm(`${p.name} ${p.realm} ${p.guild?.name || ''}`);
      return words.every((w) => hay.includes(w));
    });
  }

  function searchHtml(results, q) {
    if (!q || q.length < 2) return '';
    const own = ownMatches(q);
    const ownKeys = new Set(own.map((p) => `${p.name}|${p.realm}`));
    const others = results.filter((r) => !ownKeys.has(`${r.name}|${r.realm}`));
    if (!own.length && !others.length) return `<p class="hint" style="text-align:center">${q.trim().split(/\s+/).length === 2 ? 'No existe en Battle.net (Europa) o aún no tiene nivel 10.' : 'Escribe nombre y apellido para buscarlo en Battle.net.'}</p>`;
    const mine = own.map((p) => `<button class="mem" data-char="${esc(p.realm)}/${esc(p.name)}" style="--cc:${CLASS_COLORS[p.class?.file] || 'var(--parchment)'}">
      <span class="slot" style="--q:${CLASS_COLORS[p.class?.file] || '#4a3c25'}"><img src="${classIcon(p.class?.file)}" alt="" loading="lazy" onerror="this.remove()"></span>
      <span class="who2"><b>${esc(p.name)}${p.realm && p.realm !== 'Forever' ? ` ${esc(p.realm)}` : ''}</b><span>Nivel ${esc(p.level ?? '?')} · ${esc(p.class?.name || '')}</span></span>
      <span class="side2">Tuyo</span>
    </button>`).join('');
    return mine + others.map((r) => `<button class="mem" ${r.source === 'bnet' ? `data-bnet="${esc(r.region)}/${esc(r.slug)}"` : `data-public="${r.id}"`} style="--cc:${CLASS_COLORS[r.class?.file] || 'var(--parchment)'}">
      <span class="slot" style="--q:${CLASS_COLORS[r.class?.file] || '#4a3c25'}"><img src="${r.media?.avatar ? media(r.media.avatar) : classIcon(r.class?.file)}" alt="" loading="lazy" onerror="this.remove()"></span>
      <span class="who2"><b>${esc(r.name)}</b><span>Nivel ${esc(r.level ?? '?')} · ${esc(r.class?.name || '')}${r.guild?.name ? ` · &lt;${esc(r.guild.name)}&gt;` : ''}</span></span>
      <span class="side2">${r.avgItemLevel ? `<b class="num">${fmt(r.avgItemLevel, 1)}</b>Nivel obj.` : ''}</span>
    </button>`).join('');
  }

  let searchTimer = null;
  function bindSearch(root, focus = true) {
    const input = $('.search-input', root);
    const out = $('.search-results', root);
    if (!input) return;
    out.innerHTML = searchHtml([], '');
    input.addEventListener('input', () => {
      clearTimeout(searchTimer);
      const q = input.value.trim();
      searchTimer = setTimeout(async () => {
        if (q.length < 2) { out.innerHTML = searchHtml([], q); return; }
        try {
          const res = await getJson(`/api/search?q=${encodeURIComponent(q)}`);
          out.innerHTML = searchHtml(res.results || [], q);
        } catch { out.innerHTML = '<p class="hint" style="text-align:center">No se ha podido buscar. Inténtalo de nuevo.</p>'; }
      }, 300);
    });
    if (focus) setTimeout(() => input.focus(), 250);
  }

  function compareSheet() {
    const c = state.current;
    state.compareFrom = `${c.region}/${c.slug}`;
    openSheet(`<h2 class="sheet-title">Comparar a ${esc(c.name)} con…</h2>
      <input class="search-input" type="search" placeholder="Nombre y apellido" autocomplete="off" aria-label="Personaje para comparar">
      <div class="search-results"></div>`);
    bindSearch(sheet);
  }

  async function loadCompare(region, a, b) {
    const [A, B] = await Promise.all([a, b].map((sl) => getJson(`/api/c/${encodeURIComponent(region)}/${encodeURIComponent(sl)}`)));
    document.body.classList.remove('has-char');
    $('#tabs').hidden = true;
    document.title = `${A.character.name} vs ${B.character.name} · Forever Armory`;
    const col = (r) => {
      const c = r.character;
      const cc = CLASS_COLORS[c.class?.file] || 'var(--parchment)';
      return `<a class="vs-who" href="${bnetUrl(region, c.slug)}" style="--class:${cc}">
        ${portrait(c.class?.file, c.level, c.media?.avatar)}
        <b>${esc(c.name)}</b><span>Nivel ${esc(c.level)} · <span style="color:${cc}">${esc(c.class?.name || '')}</span></span>
        ${c.spec ? `<span>${esc(c.spec)}</span>` : ''}
      </a>`;
    };
    const ga = A.snapshot.gear || {}, gb = B.snapshot.gear || {};
    const ilA = avgItemLevel(ga), ilB = avgItemLevel(gb);
    const cmp = (x, y) => (x == null || y == null || x === y ? ['', ''] : x > y ? ['win', 'lose'] : ['lose', 'win']);
    const num = (label, x, y, d = 0, suf = '') => {
      if (x == null && y == null) return '';
      const [ca, cb] = cmp(x, y);
      return `<div class="vs-row"><span class="num ${ca}">${fmt(x, d)}${x != null ? suf : ''}</span><span class="lbl">${esc(label)}</span><span class="num ${cb}">${fmt(y, d)}${y != null ? suf : ''}</span></div>`;
    };
    const item = (i, slot, side, cls) => (i
      ? `<span class="vs-it ${side}" style="--q:var(--q${i.quality ?? 1})">${slotHtml(i, slot, { small: true }).replace('<button', '<span').replace('</button>', '</span>')}<span class="nm">${esc(i.name)}</span><b class="num il ${cls}">${i.itemLevel || '—'}</b></span>`
      : `<span class="vs-it ${side} none">—</span>`);
    const slots = [1, 2, 3, 15, 5, 9, 10, 6, 7, 8, 11, 12, 13, 14, 16, 17, 18];
    const gear = slots.filter((sl) => ga[sl] || gb[sl]).map((sl) => {
      const x = ga[sl]?.itemLevel || null, y = gb[sl]?.itemLevel || null;
      const [ca, cb] = cmp(x, y);
      return `<div class="vs-gear">${item(ga[sl], sl, 'l', ca)}<span class="vs-mid"><small>${esc(SLOT[sl])}</small></span>${item(gb[sl], sl, 'r', cb)}</div>`;
    }).join('');
    const sa = A.snapshot.stats || {}, sb = B.snapshot.stats || {};
    const mx = (o) => (o && typeof o === 'object' ? Math.max(0, ...Object.values(o).filter((v) => typeof v === 'number')) : o ?? null);
    const prim = [['STR', 'Fuerza'], ['AGI', 'Agilidad'], ['STA', 'Aguante'], ['INT', 'Intelecto'], ['SPI', 'Espíritu']];
    app.innerHTML = `<div class="appbar">
        <a class="brand" href="/" aria-label="Forever Armory, inicio"><img src="/app/icons/mark.svg" alt="" width="28" height="28"><span>Forever Armory</span></a>
      </div>
      <section class="vs">
        <div class="vs-head">${col(A)}<span class="vs-x">VS</span>${col(B)}</div>
        <div class="frame"><h2 class="title">Resumen</h2>
          ${num('Nivel de objeto', ilA, ilB, 1)}
          ${num('Vida', sa.health, sb.health)}
          ${num('Armadura', sa.armor?.total, sb.armor?.total)}
        </div>
        <div class="frame"><h2 class="title">Equipo</h2>${gear || '<p class="hint">Sin equipo.</p>'}</div>
        <div class="frame"><h2 class="title">Atributos</h2>${prim.map(([k, l]) => num(l, sa.primary?.[k]?.total, sb.primary?.[k]?.total)).join('')}</div>
        <div class="frame"><h2 class="title">Combate</h2>
          ${num('Poder de ataque', sa.attackPower, sb.attackPower)}
          ${num('Crítico', sa.crit, sb.crit, 2, ' %')}
          ${num('Golpe', sa.hit, sb.hit, 2, ' %')}
          ${num('Poder con hechizos', mx(sa.spellPower), mx(sb.spellPower))}
          ${num('Crítico con hechizos', mx(sa.spellCrit), mx(sb.spellCrit), 2, ' %')}
          ${num('Esquivar', sa.dodge, sb.dodge, 2, ' %')}
        </div>
        <div class="actions" style="max-width:20rem;margin:1rem auto"><a class="btn ghost" href="/vs/${region}/${b}/${a}">Intercambiar</a><a class="btn" href="${bnetUrl(region, a)}">Volver a la ficha</a></div>
      </section>${footer()}`;
  }

  function searchSheet() {
    state.compareFrom = null;
    openSheet(`<h2 class="sheet-title">Buscar personajes</h2>
      <input class="search-input" type="search" placeholder="Nombre o hermandad" autocomplete="off" aria-label="Nombre o hermandad">
      <div class="search-results"></div>`);
    bindSearch(sheet);
  }

  const REPO = 'https://github.com/Letualtv/forever-armory';
  const footer = () => `<footer class="foot">
      Forever Armory es un proyecto de fans, gratuito y de código abierto.<br>
      No está afiliado ni respaldado por Blizzard Entertainment. World of Warcraft y sus iconos son marcas y propiedad de Blizzard.<br>
      <a href="${REPO}" target="_blank" rel="noopener">Código en GitHub</a>
    </footer>`;

  function home() {
    document.body.classList.remove('has-char');
    $('#tabs').hidden = true;
    const hasFavs = favs().length > 0;
    app.innerHTML = `<header class="home${hasFavs ? ' compact' : ''}">
        <img class="mark" src="/app/icons/mark.svg" alt="" width="88" height="108">
        <h1 class="name wordmark">Forever Armory</h1>
        <p class="sub">Equipo, talentos, reputación y hermandad de cualquier personaje de WoW Forever.</p>
      </header>
      <div class="frame search-card">
        <input class="search-input" type="search" placeholder="Nombre Apellido o hermandad" autocomplete="off" autocapitalize="words" aria-label="Buscar personaje o hermandad">
        <div class="search-results"></div>
      </div>
      ${favsHtml()}
      <div data-install-slot>${installCard('home')}</div>
      ${hasFavs ? '' : `<div class="frame">
        <h2 class="title">Cómo funciona</h2>
        <ol class="steps">
          <li><div><b>Sin instalar nada</b><span>Los datos salen de la armería oficial de Blizzard. Basta con el nombre y el apellido.</span></div></li>
          <li><div><b>Siempre al día</b><span>La ficha se actualiza sola cada vez que alguien la abre.</span></div></li>
          <li><div><b>Guárdalo</b><span>Pulsa la estrella de una ficha y la tendrás aquí, en «Mis personajes».</span></div></li>
        </ol>
      </div>`}
      ${footer()}`;
    bindSearch(app, false);
  }

  async function loadBnet(region, slug) {
    const res = await getJson(`/api/c/${encodeURIComponent(region)}/${encodeURIComponent(slug)}`);
    state.viewing = { type: 'bnet', region, slug };
    state.data = res.snapshot;
    state.current = res.character;
    state.history = res.history || [];
    state.tab = location.hash === '#hermandad' && res.character.guild ? 'guild' : 'gear';
    refreshFav(res.character);
    state.guild = res.character.guild?.slug ? null : { none: true };
    state.progress = null; state.guildView = 'members';
    document.title = `${res.character.name} · Forever Armory`;
    render();
    if (res.character.guild?.slug) {
      getJson(`/api/g/${encodeURIComponent(region)}/${encodeURIComponent(res.character.guild.slug)}`)
        .then((g) => { state.guild = { source: 'bnet', ...g }; })
        .catch(() => { state.guild = { none: true }; })
        .finally(render);
    }
  }

  async function loadPublic(id) {
    const res = await getJson(`/api/public/${encodeURIComponent(id)}`);
    state.viewing = { type: 'public', id };
    state.data = res.snapshot;
    state.current = res.character;
    state.tab = 'gear';
    closeSheet();
    render();
    setTab('gear');
    loadTrees();
  }

  // ---------- Compartir como imagen ----------
  const loadImg = (src) => new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

  function frameRect(ctx, x, y, w, h) {
    ctx.fillStyle = '#120d0a'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 20); ctx.fill();
    ctx.strokeStyle = 'rgba(197,173,127,0.28)'; ctx.lineWidth = 2; ctx.stroke();
  }

  function iconAt(ctx, img, x, y, size, color) {
    ctx.fillStyle = '#0a0705'; ctx.fillRect(x, y, size, size);
    if (img) ctx.drawImage(img, x, y, size, size);
    ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.strokeRect(x - 1, y - 1, size + 2, size + 2);
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
  }

  // Marco de retrato redondo dorado con el nivel (como en la app)
  function portraitAt(ctx, img, cx, cy, r, level, glow) {
    ctx.save();
    ctx.shadowColor = glow; ctx.shadowBlur = 40;
    const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    g.addColorStop(0, '#c5ad7f'); g.addColorStop(1, '#c5ad7f');
    ctx.beginPath(); ctx.arc(cx, cy, r + 4, 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, r - 7, 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, r - 10, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#0a0705'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    if (img) { const s2 = (r - 10) * 2 * 1.18; ctx.drawImage(img, cx - s2 / 2, cy - s2 / 2, s2, s2); }
    ctx.restore();
    if (level) {
      const bx = cx - r * 0.72; const by = cy + r * 0.72; const br = r * 0.3;
      ctx.beginPath(); ctx.arc(bx, by, br + 3, 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill();
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fillStyle = '#c5ad7f'; ctx.fill();
      ctx.beginPath(); ctx.arc(bx, by, br - 4, 0, Math.PI * 2); ctx.fillStyle = '#0b0807'; ctx.fill();
      ctx.fillStyle = '#e3cfa4'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `700 ${Math.round(br * 0.95)}px "Open Sans"`; ctx.fillText(String(level), bx, by + 1);
      ctx.textBaseline = 'alphabetic';
    }
  }

  // Pie con la marca: escudo + nombre + web
  async function brandAt(ctx, x, y, h, align = 'left') {
    try { await document.fonts.load('400 30px Metamorphous'); } catch { /* sigue con la fuente de reserva */ }
    const mark = await loadImg('/app/icons/mark.svg');
    const mw = h;
    ctx.font = `400 ${Math.round(h * 0.44)}px Metamorphous`;
    const t1 = 'Forever Armory';
    const tw = ctx.measureText(t1).width;
    const x0 = align === 'right' ? x - mw - 14 - tw : x;
    if (mark) ctx.drawImage(mark, x0, y, mw, h);
    ctx.textAlign = 'left'; ctx.fillStyle = '#c5ad7f'; ctx.strokeStyle = '#c5ad7f'; ctx.lineWidth = h * 0.016;
    ctx.fillText(t1, x0 + mw + 14, y + h * 0.54); ctx.strokeText(t1, x0 + mw + 14, y + h * 0.54);
    ctx.font = `400 ${Math.round(h * 0.3)}px "Open Sans"`; ctx.fillStyle = '#8a7a5f';
    ctx.fillText('armory.bahiga.es', x0 + mw + 14, y + h * 0.9);
  }

  const COIN_COL = { g: ['#fff3b0', '#f2c230', '#a77c0a'], s: ['#ffffff', '#c9ced6', '#7d848f'], c: ['#ffd2a6', '#c8712f', '#7a3d10'] };
  function richWidth(ctx, text) {
    const size = parseInt(ctx.font.match(/(\d+)px/)[1], 10);
    return String(text).split(/\u0001[gsc]/).reduce((w, part) => w + ctx.measureText(part).width, 0)
      + (String(text).match(/\u0001[gsc]/g) || []).length * size * 0.85;
  }
  function drawRich(ctx, text, x, y) {
    const size = parseInt(ctx.font.match(/(\d+)px/)[1], 10);
    const align = ctx.textAlign; const color = ctx.fillStyle;
    let cx = align === 'right' ? x - richWidth(ctx, text) : x;
    ctx.textAlign = 'left';
    for (const tok of String(text).split(/(\u0001[gsc])/)) {
      if (!tok) continue;
      if (tok[0] === '\u0001') {
        const r = size * 0.32; const px = cx + size * 0.08 + r; const py = y - size * 0.32;
        const [a, b, c] = COIN_COL[tok[1]];
        const g = ctx.createRadialGradient(px - r * 0.3, py - r * 0.4, 0, px, py, r);
        g.addColorStop(0, a); g.addColorStop(0.5, b); g.addColorStop(1, c);
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = color; cx += size * 0.85;
      } else { ctx.fillText(tok, cx, y); cx += ctx.measureText(tok).width; }
    }
    ctx.textAlign = align;
  }

  function fitText(ctx, text, max) {
    if (ctx.measureText(text).width <= max) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
    return `${t}…`;
  }

  function wrap(ctx, text, max) {
    const words = String(text).split(/\s+/); const lines = []; let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (richWidth(ctx, test) > max && line) { lines.push(line); line = w; } else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }

  // Las monedas se marcan como \u0001g / \u0001s / \u0001c y se dibujan como círculos
  const plain = (s) => String(s || '').replace(/\|A:coin-gold[^|]*\|a/g, '\u0001g').replace(/\|A:coin-silver[^|]*\|a/g, '\u0001s').replace(/\|A:coin-copper[^|]*\|a/g, '\u0001c')
    .replace(/\|A:[^|]*\|a|\|T[^|]*\|t/g, '').replace(/\|c[0-9a-f]{8}|\|r/gi, '').replace(/\|n/g, ' ');
  const QCOL = ['#9d9d9d', '#ffffff', '#1eff00', '#0070dd', '#a335ee', '#ff8000', '#e6cc80', '#00ccff'];

  async function shareCanvas(canvas, filename, title) {
    let blob = null;
    try {
      blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    } catch {
      openSheet('<h2 class="sheet-title">No se ha podido crear la imagen</h2><p class="muted">Recarga la página e inténtalo de nuevo.</p>');
      return;
    }
    if (!blob) return;
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  async function shareItem(slot) {
    const i = state.data?.gear?.[slot];
    if (!i) return;
    await document.fonts.ready;
    const W = 1080; const pad = 44; const iconS = 112; const textX = pad + iconS + 28; const maxW = W - textX - pad;
    const probe = document.createElement('canvas').getContext('2d');
    const lines = arr(i.tooltip).length ? arr(i.tooltip) : [{ l: i.name }];
    const rows = [];
    lines.forEach((l, idx) => {
      probe.font = idx === 0 ? '700 38px "Open Sans"' : '400 30px "Open Sans"';
      const right = l.r ? plain(l.r) : '';
      const avail = right ? maxW - richWidth(probe, right) - 24 : maxW;
      wrap(probe, plain(l.l), avail).forEach((t, k) => rows.push({ t, r: k === 0 ? right : '', c: idx === 0 ? QCOL[i.quality ?? 1] : hex(l.lc, '#ffffff'), rc: hex(l.rc, '#ffffff'), big: idx === 0 }));
    });
    const H = Math.max(pad * 2 + iconS, pad + rows.reduce((h, r) => h + (r.big ? 50 : 40), 0) + pad) + 110;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#0b0807'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(8,10,32,0.97)'; ctx.fillRect(16, 16, W - 32, H - 126);
    ctx.strokeStyle = '#000'; ctx.lineWidth = 6; ctx.strokeRect(13, 13, W - 26, H - 120);
    ctx.strokeStyle = '#8f8f8f'; ctx.lineWidth = 3; ctx.strokeRect(17, 17, W - 34, H - 128);
    iconAt(ctx, await loadImg(icon(i.info?.icon)), pad, pad, iconS, QCOL[i.quality ?? 1]);
    let y = pad + 42;
    for (const r of rows) {
      ctx.font = r.big ? '700 38px "Open Sans"' : '400 30px "Open Sans"';
      ctx.fillStyle = r.c; ctx.textAlign = 'left'; drawRich(ctx, r.t, textX, y);
      if (r.r) { ctx.fillStyle = r.rc; ctx.textAlign = 'right'; drawRich(ctx, r.r, W - pad, y); }
      y += r.big ? 50 : 40;
    }
    ctx.textAlign = 'left'; ctx.font = '700 32px Cinzel'; ctx.fillStyle = '#e3cfa4';
    ctx.fillText(state.current?.name || '', 24, H - 42);
    await brandAt(ctx, W - 24, H - 90, 72, 'right');
    await shareCanvas(cv, `${(i.name || 'objeto').replace(/[^\p{L}\p{N}]+/gu, '-')}.png`, i.name);
  }

  async function shareCharacter() {
    const d = state.data; const c = state.current;
    if (!d || !c) return;
    await document.fonts.ready;
    const W = 1080; const H = 1350; const pad = 48;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(W / 2, -100, 50, W / 2, -100, 900);
    g.addColorStop(0, 'rgba(197,173,127,0.16)'); g.addColorStop(1, 'rgba(11,8,7,0)');
    ctx.fillStyle = '#0b0807'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // Cabecera
    const cls = CLASS_COLORS[c.class?.file] || '#ebdec2';
    portraitAt(ctx, (c.media?.avatar && await loadImg(media(c.media.avatar))) || await loadImg(classIcon(c.class?.file)), pad + 62, pad + 70, 66, c.level, cls);
    ctx.textAlign = 'left'; ctx.fillStyle = '#e3cfa4'; ctx.font = '700 64px Cinzel';
    ctx.fillText(fitText(ctx, c.name, W - pad * 2 - 150 - 220), pad + 150, pad + 62);
    ctx.font = '400 32px "Open Sans"'; ctx.fillStyle = '#b8a888';
    const sub = `Nivel ${c.level ?? '?'} · ${c.race?.name || ''} `;
    ctx.fillText(sub, pad + 150, pad + 108);
    ctx.fillStyle = cls; ctx.font = '700 32px "Open Sans"'; ctx.fillText(c.class?.name || '', pad + 150 + ctx.measureText(sub).width, pad + 108);
    if (c.guild?.name) { ctx.font = '400 26px "Open Sans"'; ctx.fillStyle = '#8a7a5f'; ctx.fillText(`<${c.guild.name}>`, pad + 150, pad + 146); }
    const avg = avgItemLevel(d.gear);
    ctx.textAlign = 'right'; ctx.fillStyle = '#e3cfa4'; ctx.font = '700 84px Cinzel';
    ctx.fillText(avg ? fmt(avg, 1) : '—', W - pad, pad + 84);
    ctx.font = '600 22px "Open Sans"'; ctx.fillStyle = '#8a7a5f'; ctx.fillText('NIVEL DE OBJETO', W - pad, pad + 120);

    const render = c.media?.['main-raw'] ? await loadImg(media(c.media['main-raw'])) : null;
    if (render) {
      // Paperdoll: el personaje en el centro y el equipo alrededor
      const top = 230; const iconS = 84; const gap = 14;
      frameRect(ctx, pad - 12, top - 12, W - pad * 2 + 24, 950);
      const box = { x: pad + iconS + 40, y: top + 10, w: W - pad * 2 - (iconS + 40) * 2, h: 8 * (iconS + gap) - gap };
      const sc = Math.min(box.w / render.width, box.h / render.height) * 1.35;
      const rw = render.width * sc; const rh = render.height * sc;
      ctx.save(); ctx.beginPath(); ctx.rect(pad, top, W - pad * 2, box.h + 20); ctx.clip();
      ctx.drawImage(render, box.x + (box.w - rw) / 2, box.y + box.h - rh + 30, rw, rh);
      ctx.restore();
      const gear = d.gear || {};
      const cell = async (slot, x, y) => {
        const it = gear[slot];
        iconAt(ctx, it ? await loadImg(icon(it.info?.icon)) : null, x, y, iconS, it ? QCOL[it.quality ?? 1] : '#3a2e1c');
        if (it?.itemLevel > 0) {
          ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(x + iconS - 40, y + iconS - 26, 38, 24);
          ctx.textAlign = 'right'; ctx.font = '700 20px "Open Sans"'; ctx.fillStyle = '#ffffff'; ctx.fillText(String(it.itemLevel), x + iconS - 6, y + iconS - 8);
        }
      };
      for (let k = 0; k < 8; k++) {
        await cell(LEFT[k], pad + 12, top + 10 + k * (iconS + gap));
        await cell(RIGHT[k], W - pad - 12 - iconS, top + 10 + k * (iconS + gap));
      }
      const wy = top + 10 + 8 * (iconS + gap) + 24;
      for (let k = 0; k < 3; k++) {
        const it = gear[BOTTOM[k]]; const cx = pad + (W - pad * 2) * (k + 0.5) / 3;
        await cell(BOTTOM[k], cx - iconS / 2, wy);
        ctx.textAlign = 'center'; ctx.font = '600 22px "Open Sans"'; ctx.fillStyle = it ? QCOL[it.quality ?? 1] : '#5a4a32';
        ctx.fillText(fitText(ctx, it ? it.name : SLOT[BOTTOM[k]], (W - pad * 2) / 3 - 20), cx, wy + iconS + 30);
      }
    } else {
    // Equipo
    const top = 250; frameRect(ctx, pad - 12, top - 12, W - pad * 2 + 24, 900);
    const gear = d.gear || {};
    const rowH = 92; const iconS = 72; const colW = (W - pad * 2) / 2;
    const drawItem = async (slot, x, y, right) => {
      const it = gear[slot];
      const q = it ? QCOL[it.quality ?? 1] : '#3a2e1c';
      const ix = right ? x + colW - iconS - 12 : x + 12;
      iconAt(ctx, it ? await loadImg(icon(it.info?.icon)) : null, ix, y, iconS, q);
      ctx.textAlign = right ? 'right' : 'left';
      const tx = right ? ix - 18 : ix + iconS + 18;
      ctx.font = '600 28px "Open Sans"'; ctx.fillStyle = it ? q : '#5a4a32';
      ctx.fillText(fitText(ctx, it ? it.name : SLOT[slot], colW - iconS - 48), tx, y + 32);
      ctx.font = '400 22px "Open Sans"'; ctx.fillStyle = '#8a7a5f';
      ctx.fillText(it ? `${SLOT[slot]}${it.itemLevel > 0 ? ` · ${it.itemLevel}` : ''}` : '', tx, y + 62);
    };
    for (let k = 0; k < 8; k++) {
      await drawItem(LEFT[k], pad, top + 8 + k * rowH, false);
      await drawItem(RIGHT[k], pad + colW, top + 8 + k * rowH, true);
    }
    const wy = top + 8 + 8 * rowH + 20;
    ctx.strokeStyle = 'rgba(168,139,74,0.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(pad + 20, wy - 10); ctx.lineTo(W - pad - 20, wy - 10); ctx.stroke();
    for (let k = 0; k < 3; k++) {
      const it = gear[BOTTOM[k]]; const cx = pad + (W - pad * 2) * (k + 0.5) / 3;
      iconAt(ctx, it ? await loadImg(icon(it.info?.icon)) : null, cx - iconS / 2, wy, iconS, it ? QCOL[it.quality ?? 1] : '#3a2e1c');
      ctx.textAlign = 'center'; ctx.font = '600 24px "Open Sans"'; ctx.fillStyle = it ? QCOL[it.quality ?? 1] : '#5a4a32';
      ctx.fillText(fitText(ctx, it ? it.name : SLOT[BOTTOM[k]], (W - pad * 2) / 3 - 20), cx, wy + iconS + 34);
    }

    }

    // Pie: talentos y web
    const tr = arr(d.talents?.trees)[0]; const def = tr && state.trees[tr.treeId];
    let talents = '';
    if (tr && def && !def.error) {
      const branches = splitBranches(arr(def.nodes).filter((n) => n.x != null));
      const names = BRANCHES[c.class?.file] || [];
      talents = branches.map((b, k) => `${b.reduce((s2, n) => s2 + ((tr.nodes || {})[n.id]?.rank || 0), 0)} ${branches.length === names.length ? names[k] : ''}`.trim()).join('  ·  ');
    } else if (d.talentsApi?.specs?.length) {
      talents = d.talentsApi.specs.map((sp) => `${sp.points || 0} ${sp.name}`).join('  ·  ');
    }
    ctx.textAlign = 'left'; ctx.font = '600 28px "Open Sans"'; ctx.fillStyle = '#c5ad7f';
    if (talents) ctx.fillText(fitText(ctx, `Talentos: ${talents}`, W - pad * 2), pad, 1212);
    await brandAt(ctx, W - pad, H - 110, 76, 'right');
    await shareCanvas(cv, `${c.name.replace(/[^\p{L}\p{N}]+/gu, '-')}.png`, c.name);
  }

  // ---------- Hoja de detalle ----------
  const sheet = $('#sheet');
  const sheetBg = $('#sheet-bg');
  let lastFocus = null;

  function openSheet(html, tip = false) {
    $('#sheet-body').innerHTML = html;
    sheet.classList.toggle('tip', tip);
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
      ${i.tooltipFromCache ? '<p class="hint">Texto guardado de una captura anterior.</p>' : ''}
      <div class="actions">
        ${i.itemId ? `<a class="btn" href="${wowhead('item', i.itemId)}" target="_blank" rel="noopener">Ver en Wowhead</a>` : ''}
        <button class="btn" data-share-item="${slot}">Compartir imagen</button>
      </div>`, true);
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
      ${e.desc ? `<p class="tt-desc">${wowText(e.desc)}</p>` : ''}
      ${e.spellId ? `<div class="actions"><a class="btn" href="${wowhead('spell', e.spellId)}" target="_blank" rel="noopener">Ver en Wowhead</a></div>` : ''}`).join('<hr style="border:0;border-top:1px solid #555;margin:1rem 0">'));
  }

  // ---------- Favoritos (en este dispositivo, sin cuentas) ----------
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
  };
  const favs = () => store.get('fa-favs', []);
  const mainFav = () => store.get('fa-main', null);
  const favKey = (c) => `${c.region}/${c.slug}`;
  const isFav = (c) => favs().some((f) => favKey(f) === favKey(c));
  const favFrom = (c) => ({
    region: c.region, slug: c.slug, name: c.name, level: c.level, class: c.class?.file, className: c.class?.name,
    avatar: c.media?.avatar || null, guild: c.guild ? { name: c.guild.name, slug: c.guild.slug } : null,
  });
  function toggleFav() {
    const c = state.current; if (!c?.slug) return;
    let list = favs();
    if (isFav(c)) {
      list = list.filter((f) => favKey(f) !== favKey(c));
      if (mainFav() === favKey(c)) store.set('fa-main', list[0] ? favKey(list[0]) : null);
    } else {
      list.push(favFrom(c));
      if (!mainFav()) store.set('fa-main', favKey(c));
    }
    store.set('fa-favs', list);
    render();
  }
  // Al visitar un favorito se actualizan su nivel, retrato y hermandad
  function refreshFav(c) {
    const list = favs(); const i = list.findIndex((f) => favKey(f) === favKey(c));
    if (i >= 0) { list[i] = favFrom(c); store.set('fa-favs', list); }
  }

  function favsHtml() {
    const list = favs(); if (!list.length) return '';
    const main = mainFav();
    list.sort((a, b) => (favKey(b) === main) - (favKey(a) === main) || (b.level || 0) - (a.level || 0));
    const mainChar = list.find((f) => favKey(f) === main) || list[0];
    return `<div class="frame">
      <h2 class="title">Mis personajes</h2>
      ${list.map((f) => {
        const cc = CLASS_COLORS[f.class] || 'var(--parchment)';
        const isMain = favKey(f) === main;
        return `<div class="fav">
          <a class="mem" href="${bnetUrl(f.region, f.slug)}" style="--cc:${cc}">
            <span class="slot" style="--q:${cc}"><img src="${f.avatar ? media(f.avatar) : classIcon(f.class)}" alt="" loading="lazy" onerror="this.remove()"></span>
            <span class="who2"><b>${esc(f.name)}</b><span>Nivel ${esc(f.level ?? '?')} · ${esc(f.className || '')}${f.guild ? ` · &lt;${esc(f.guild.name)}&gt;` : ''}</span></span>
          </a>
          <button class="star ${isMain ? 'on' : ''}" data-main="${esc(favKey(f))}" aria-pressed="${isMain}" aria-label="${isMain ? 'Personaje principal' : 'Marcar como principal'}">${isMain ? 'Principal' : 'Hacer principal'}</button>
        </div>`;
      }).join('')}
      ${mainChar?.guild ? `<a class="btn ghost" style="margin-top:0.75rem" href="${bnetUrl(mainChar.region, mainChar.slug)}#hermandad">Ver mi hermandad: ${esc(mainChar.guild.name)}</a>` : ''}
    </div>`;
  }

  // ---------- Instalar en el móvil ----------
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let installEvent = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; rerender(); });
  // Vuelve a pintar la pantalla actual (inicio o ficha) sin perder la búsqueda escrita
  function rerender() {
    if (state.data && document.body.classList.contains('has-char')) return render();
    const slot = document.querySelector('[data-install-slot]');
    if (slot) slot.innerHTML = installCard('home');
  }
  const installDismissed = () => { try { return localStorage.getItem('fa-install') === 'no'; } catch { return false; } };

  const isMobile = () => matchMedia('(pointer: coarse)').matches;
  // QR (qrcode-generator, MIT) en SVG para pasar la web del ordenador al móvil
  function qrSvg(text) {
    if (typeof qrcode !== 'function') return '';
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 3, margin: 2, scalable: true });
  }
  function installCard(where = 'home') {
    if (standalone() || installDismissed()) return '';
    // En una ficha solo si es uno de tus personajes guardados
    if (where === 'char' && !(state.current && isFav(state.current))) return '';
    const close = '<button class="x" data-install-no aria-label="No mostrar más">✕</button>';
    // Ordenador: casi nadie la instala ahí; se ofrece llevarla al móvil con un QR
    if (!isMobile()) {
      const qr = qrSvg(location.origin + location.pathname);
      if (!qr) return '';
      return `<div class="install frame qr">
        <div class="qr-code" aria-hidden="true">${qr}</div>
        <div class="txt"><b>Llévala en tu móvil</b><span>Escanea el código con la cámara y añádela a la pantalla de inicio: tu personaje y tu hermandad siempre a mano.</span></div>
        ${close}
      </div>`;
    }
    if (!installEvent && !isIOS) return '';
    const text = isIOS
      ? 'Toca <b class="ios-share" aria-label="Compartir"></b> y luego «Añadir a pantalla de inicio». Tu personaje y tu hermandad, a un toque.'
      : 'Se abre como una app, sin navegador: tu personaje y tu hermandad siempre a mano.';
    return `<div class="install frame">
      <img src="/app/icons/icon-192.png" alt="" width="44" height="44">
      <div class="txt"><b>Guárdala en tu móvil</b><span>${text}</span></div>
      ${isIOS ? '' : '<button class="btn" data-install>Instalar</button>'}
      ${close}
    </div>`;
  }

  // ---------- Render ----------
  function render() {
    document.body.classList.add('has-char');
    const d = state.data;
    const c = state.current;
    const showGuild = (!!state.me && state.viewing?.type !== 'public') || (state.viewing?.type === 'bnet' && !!state.current?.guild);
    if (!showGuild && state.tab === 'guild') state.tab = 'gear';
    app.innerHTML = header(d, c) + installCard('char') + gearPanel(d) + statsPanel(d) + talentsPanel(d) + profsPanel(d) + repPanel(d) + (showGuild ? guildPanel() : '') + footer();
    $('#tabs').hidden = false;
    document.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === state.tab)));
    $('[data-tab="guild"]').hidden = !showGuild;
    $('#tabs').style.gridTemplateColumns = `repeat(${showGuild ? 6 : 5}, 1fr)`;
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
    if (e.target.closest('[data-open="search"]')) return searchSheet();
    if (e.target.closest('[data-share-char]')) return shareCharacter();
    if (e.target.closest('[data-compare]')) return compareSheet();
    if (e.target.closest('[data-fav]')) return toggleFav();
    const mk = e.target.closest('[data-main]');
    if (mk) { store.set('fa-main', mk.dataset.main); return home(); }
    if (e.target.closest('[data-install]') && installEvent) { installEvent.prompt(); installEvent.userChoice.finally(() => { installEvent = null; rerender(); }); return; }
    if (e.target.closest('[data-install-no]')) { try { localStorage.setItem('fa-install', 'no'); } catch { /* sin almacenamiento */ } return rerender(); }
    const si = e.target.closest('[data-share-item]');
    if (si) return shareItem(si.dataset.shareItem);
    const bn = e.target.closest('[data-bnet]');
    if (bn) {
      if (state.compareFrom) {
        const [rg, other] = bn.dataset.bnet.split('/');
        location.href = `/vs/${rg}/${state.compareFrom.split('/')[1]}/${other}`;
        return;
      }
      location.href = `/c/${bn.dataset.bnet}`; return;
    }
    const at = e.target.closest('[data-atal]');
    if (at) {
      const [si, ti] = at.dataset.atal.split(':').map(Number);
      const sp = state.apiTalents?.[si];
      const tl = sp?.nodes?.[ti] || sp?.talents?.[ti];
      if (tl) {
        openSheet(`<div class="tt">
          <div class="tt-head">${tl.icon ? `<span class="slot" style="--q:#ffd100"><img src="${icon(tl.icon)}" alt=""></span>` : ''}<div><div class="tt-name">${esc(tl.name)}</div><div class="faint">Rango ${tl.rank}${tl.max ? ` / ${tl.max}` : ''}</div></div></div>
          <p class="tt-desc">${esc(tl.desc || '')}</p>
          ${tl.spellId ? `<div class="actions"><a class="btn ghost" href="https://www.wowhead.com/forever/es/spell=${tl.spellId}" target="_blank" rel="noopener">Ver en Wowhead</a></div>` : ''}
        </div>`, true);
      }
      return;
    }
    const pub = e.target.closest('[data-public]');
    if (pub) {
      if (!publicId && !publicCharId) { location.href = `/p/${pub.dataset.public}`; return; }
      return loadPublic(pub.dataset.public);
    }
    if (e.target.closest('[data-back]')) return loadCharacter();
    if (e.target.closest('a.btn')) return;
    const gv = e.target.closest('[data-gview]');
    if (gv) {
      state.guildView = gv.dataset.gview;
      if (state.guildView === 'progress' && !state.progress && state.guild?.guild) {
        const gg = state.guild.guild;
        getJson(`/api/g/${encodeURIComponent(gg.region)}/${encodeURIComponent(gg.slug)}/progress`)
          .then((p) => { state.progress = p; })
          .catch(() => { state.progress = { error: true }; })
          .finally(render);
      }
      return render();
    }
    const bs = e.target.closest('[data-boss]');
    if (bs) { const [ii, bi] = bs.dataset.boss.split(':').map(Number); return bossSheet(ii, bi); }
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
    state.progress = null; state.guildView = 'members';
    render();
    loadTrees();
    // Hermandad completa desde Battle.net; si no está, la lista del addon
    const slug = `${c.name}-${c.realm}`.toLowerCase().replace(/\s+/g, '-');
    getJson(`/api/c/eu/${encodeURIComponent(slug)}`)
      .then((b) => (b.character.guild?.slug ? getJson(`/api/g/eu/${encodeURIComponent(b.character.guild.slug)}`) : Promise.reject(new Error('sin hermandad'))))
      .then((g) => { state.guild = { source: 'bnet', ...g }; })
      .catch(() => getJson(`${base}/guild`).then((g) => { state.guild = g; }).catch(() => { state.guild = { none: true }; }))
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
    document.body.classList.remove('has-char');
    $('#tabs').hidden = true;
    app.innerHTML = `<div class="state"><h1>${esc(title)}</h1><p>${esc(text)}</p>
      <div class="actions" style="max-width:16rem;margin:1.25rem auto 0">${history.length > 1 ? '<button class="btn ghost" onclick="history.back()">Volver</button>' : ''}<a class="btn" href="/">Buscar otro</a></div></div>`;
  }

  async function start() {
    if (vsPath) {
      try { await loadCompare(vsPath[1].toLowerCase(), decodeURIComponent(vsPath[2]).toLowerCase(), decodeURIComponent(vsPath[3]).toLowerCase()); } catch {
        showState('No se pueden comparar', 'Uno de los dos personajes no existe o no tiene nivel 10.');
      }
      return;
    }
    if (bnetPath) {
      try { await loadBnet(bnetPath[1].toLowerCase(), decodeURIComponent(bnetPath[2]).toLowerCase()); } catch (err) {
        showState(err.status === 404 ? 'Personaje no encontrado' : 'Sin conexión', err.status === 404
          ? 'Comprueba el nombre y el apellido. Blizzard solo muestra personajes de nivel 10 o más.'
          : 'No se han podido cargar los datos. Inténtalo de nuevo en un momento.');
      }
      return;
    }
    if (publicCharId) {
      try { await loadPublic(publicCharId); } catch { showState('Perfil no disponible', 'Este personaje no existe o su dueño lo ha hecho privado.'); }
      return;
    }
    if (!publicId) {
      const main = mainFav();
      if (main && standalone() && !sessionStorage.getItem('fa-home')) {
        sessionStorage.setItem('fa-home', '1');
        location.replace(`/c/${main}`);
        return;
      }
      return home();
    }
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
  if ('serviceWorker' in navigator) {
    // Si hay versión nueva de la app, se recarga una vez sola
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  }
  start();
})();
