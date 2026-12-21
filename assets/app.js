/* The Morally Chic Map
   Adapted from the Impact First Ecosystem Atlas (same author). Vanilla JS, no dependencies.
   Data: data/opportunities.json (entries) and data/site.json (colours, definitions, credits). */
(() => {
  'use strict';

  // ---------- Constants ----------
  const REGIONS = [
    { key: 'London', label: 'London' },
    { key: 'UK', label: 'Wider UK' },
    { key: 'Europe', label: 'Europe' },
    { key: 'International', label: 'International' },
    { key: 'Unverified location', label: 'Unverified' },
  ];
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const PALETTE = ['#C2552E', '#7B4D8C', '#A87B1F', '#4F5D8A', '#2A7A68', '#B0466A', '#58773A', '#36688A'];
  const NODE_R = 16;
  const KMIN = 0.03;
  const CW_LABEL = 168;
  const MOBILE = () => window.matchMedia('(max-width: 760px)').matches;

  // ---------- State ----------
  const state = {
    regions: new Set(REGIONS.map((r) => r.key)),
    types: new Set(),
    flaggedOnly: false,
    q: '',
    view: 'map',
    selected: null,
  };
  let DATA, SITE, ORGS = [], BY_ID = new Map(), TYPES = [], COLOR = {}, DEFS = {};
  let layout = null, layoutAspect = 0;
  const T = { x: 0, y: 0, k: 1 };

  // ---------- Helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Brand-font words are pictures in assets/words.svg (made by tools/make_words.swift), so the font files stay off the site.
  // Numbers are the width of each picture in thousandths of the text size. Any other word falls back to plain text.
  const WORDS = {
    FELLOWSHIPS: 7967, RESIDENCIES: 7368, HUBS: 3050, ACCELERATORS: 9098, INCUBATORS: 7225, FUNDING: 5089,
    CAREER: 4575, PROGRAMMES: 8088, COMMUNITIES: 7871, AND: 854,
    n0: 744, n1: 447, n2: 667, n3: 671, n4: 727, n5: 681, n6: 669, n7: 600, n8: 672, n9: 669,
  };
  const wordKey = (w) => (w === '&' ? 'AND' : w.toUpperCase());
  const wordUse = (k, x, y, s) => `<use href="assets/words.svg?v=1#${k}" x="${x}" y="${y}" width="${WORDS[k] * s}" height="${900 * s}"/>`;
  const wordPic = (k) => `<svg class="word" viewBox="0 -750 ${WORDS[k]} 900" style="width:${WORDS[k] / 1000}em" aria-hidden="true">${wordUse(k, 0, -750, 1)}</svg>`;
  const picText = (text, keys, gap) => (keys.every((k) => WORDS[k]) ? `<span class="visually-hidden">${esc(text)}</span>${keys.map(wordPic).join(gap)}` : esc(text));
  const headPic = (t) => picText(t, t.split(' ').map(wordKey), ' ');
  const numPic = (n) => picText(n, [...String(n)].map((d) => 'n' + d), '');
  // The same pictures inside the map: returns the drawing (starting at x = 0) and its width.
  const mapWords = (t, size) => {
    const keys = t.split(' ').map(wordKey); const s = size / 1000; let x = 0;
    if (!keys.every((k) => WORDS[k])) return null;
    const art = keys.map((k) => { const u = wordUse(k, x, -750 * s, s); x += (WORDS[k] + 285) * s; return u; }).join('');
    return { art, w: x - 285 * s };
  };
  const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmtDate = (iso) => {
    const d = new Date(iso + 'T12:00:00');
    return isNaN(d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  };
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
  const regionLabel = (k) => (REGIONS.find((r) => r.key === k) || { label: k }).label;

  function initialsOf(name) {
    const w = name.replace(/\(.*?\)/g, '').split(/[\s/]+/).filter((x) => x && !/^(&|and|the|of|for|a|an)$/i.test(x));
    if (!w.length) return '?';
    if (/^\d/.test(w[0])) return w[0].replace(/[^\dxk%]/gi, '').slice(0, 3);
    return (w[0][0] + (w[1] ? w[1][0] : (w[0][1] || ''))).toUpperCase();
  }

  // ---------- Logos (stored locally in assets/logos/) ----------
  const LOGO_LISTENERS = new Set();
  const localLogo = (u) => (/^assets\/logos\/[\w.-]+$/.test(u || '') ? u : null);
  function loadLogo(o) {
    if (o._logo !== undefined) return;
    o._logo = null;
    const u = localLogo(o.logo);
    if (!u) { o._logo = false; return; }
    const im = new Image();
    im.onload = () => { o._logo = u; o._logoWide = im.naturalWidth > im.naturalHeight * 1.3; LOGO_LISTENERS.forEach((fn) => fn(o)); };
    im.onerror = () => { o._logo = false; };
    im.src = u;
  }
  function logoHtml(o, cls = '') {
    return o._logo ? `<img class="logo-img ${o._logoWide ? 'wide' : ''} ${cls}" src="${esc(o._logo)}" alt="" loading="lazy">`
      : `<span class="logo-mono ${cls}" aria-hidden="true">${esc(o.initials)}</span>`;
  }
  LOGO_LISTENERS.add((o) => {
    const el = document.querySelector(`#world .node[data-id="${o.id}"]`);
    if (el) { const img = el.querySelector('.logo'); if (img) { img.setAttribute('href', o._logo); el.classList.add('has-logo'); } }
    $$(`[data-logo-for="${o.id}"]`).forEach((slot) => { slot.innerHTML = logoHtml(o); });
  });

  function flagsOf(o) {
    const f = [];
    if (o.evidence_status && o.evidence_status !== 'Public source reviewed') f.push(o.evidence_status);
    if (!f.length && /unverified|to check|not established|planned|not yet/i.test(o.geography_evidence || '')) f.push('Location partly unverified');
    return f;
  }

  // ---------- Load ----------
  async function load() {
    try {
      const [d, s] = await Promise.all([
        fetch('data/opportunities.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
        fetch('data/site.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      ]);
      DATA = d; SITE = s || {};
    } catch (err) {
      $('#map-view').innerHTML = `<div class="empty"><p>The data could not be loaded.</p><p class="small">If you opened this file directly from disk, serve the folder over HTTP instead (for example <code>python3 -m http.server</code>).</p></div>`;
      console.error(err);
      return;
    }
    TYPES = DATA.types || [...new Set(DATA.organisations.map((o) => o.type))];
    const tc = SITE.type_colors || {};
    COLOR = Object.fromEntries(TYPES.map((t, i) => [t, tc[t] || PALETTE[i % PALETTE.length]]));
    DEFS = SITE.type_defs || {};
    ORGS = DATA.organisations.map((o) => ({ ...o, also: o.also || [], flags: flagsOf(o) }));
    ORGS.forEach((o) => {
      BY_ID.set(o.id, o);
      o.color = COLOR[o.type]; o.initials = initialsOf(o.name);
      o.search = [o.name, o.type, ...o.also, o.offering, o.about, o.who, o.region, o.geography_evidence].join(' ').toLowerCase();
    });

    ORGS.forEach(loadLogo);
    renderStatic();
    buildKey();
    buildChips();
    bindUI();
    fromHash();
    update({ refit: true });
  }

  // ---------- Static text ----------
  function renderStatic() {
    $('#edition').textContent = `A crowd-sourced map · Last checked ${fmtDate(DATA.date)}`;
    $('#disclaimer').textContent = DATA.disclaimer || '';
    const reused = ORGS.filter((o) => o.from_atlas).length;
    const atlas = safeUrl(SITE.atlas_url);
    $('#method').innerHTML = `${ORGS.length} entries in ${TYPES.length} types. They come from recommendations under my LinkedIn post, my own list, and the organisations in my ${atlas ? `<a href="${esc(atlas)}" target="_blank" rel="noopener">Ecosystem Atlas</a>` : 'Ecosystem Atlas'} (${reused} reused), plus extra research. Only impact-focused opportunities are included: nothing in defence and no general B2B software. Every entry links to the public source it was checked against. Entries marked <span class="tag tag--flag">Check details</span> have something still to confirm. Dates are as stated by the source on the day it was checked. Data: <a href="data/opportunities.json">data/opportunities.json</a>.`;
    const post = safeUrl(SITE.post_url);
    if (post) { $('#post-link').href = post; $('#suggest-link').href = post; $('#suggest').hidden = false; } else $('#post-link').removeAttribute('href');
    const insp = SITE.inspiration || {};
    const author = SITE.author || {};
    const authorHtml = safeUrl(author.url) ? `<a href="${esc(author.url)}" target="_blank" rel="noopener">${esc(author.name)}</a>` : esc(author.name || 'the author');
    $('#credits').innerHTML = `Research, curation and design by ${authorHtml}, with thanks to everyone who commented on the post. ${insp.url ? `The map-and-index format is inspired by ${esc(insp.author)}’s <a href="${esc(insp.url)}" target="_blank" rel="noopener">${esc(insp.title)}</a>; this is an independent implementation with its own data and design.` : ''}<br><br>Missing something impact-focused? Tell me in the comments.`;
  }

  // ---------- Key ----------
  function buildKey() {
    $('#key-items').innerHTML = TYPES.map((t) => `<li><button type="button" class="k-item" data-type="${esc(t)}" aria-pressed="false"><span class="sw" style="background:${COLOR[t]}"></span><span>${esc(t)}</span></button><p class="k-def">${esc(DEFS[t] || '')}</p></li>`).join('')
      + `<li><button type="button" class="k-item" data-flagged aria-pressed="false"><svg width="20" height="20" aria-hidden="true"><circle cx="9" cy="11" r="7" class="k-node"/><circle cx="15.5" cy="5" r="4" class="k-flag"/></svg><span>Check details</span></button><p class="k-def">Something, such as the current round or location, is not confirmed yet.</p></li>`;
  }

  // ---------- Chips ----------
  function chip(label, pressed, attrs = '', extra = '', n = null) {
    return `<button type="button" class="chip" aria-pressed="${pressed}" ${attrs}>${extra}${esc(label)}${n === null ? '' : ` <span class="n">${n}</span>`}</button>`;
  }
  const offers = (o, t) => o.type === t || o.also.includes(t);
  function buildChips() {
    const allOn = REGIONS.every((r) => state.regions.has(r.key));
    $('#geo-chips').innerHTML = chip('Everywhere', allOn, 'data-region="*"') + REGIONS.map((r) => {
      const n = ORGS.filter((o) => o.region === r.key).length;
      return n ? chip(r.label, !allOn && state.regions.has(r.key), `data-region="${esc(r.key)}"`, '', n) : '';
    }).join('');

    const inGeo = ORGS.filter(inScope);
    $('#type-chips').innerHTML = chip('All types', !state.types.size, 'data-type="*"') + TYPES.map((t) => {
      const n = inGeo.filter((o) => offers(o, t)).length;
      return chip(t, state.types.has(t), `data-type="${esc(t)}"${n ? '' : ' data-empty'}`, `<span class="sw" style="background:${COLOR[t]}"></span>`, n);
    }).join('');

    $$('.k-item').forEach((b) => {
      const on = b.dataset.type ? state.types.has(b.dataset.type) : b.hasAttribute('data-flagged') ? state.flaggedOnly : false;
      b.setAttribute('aria-pressed', String(on));
    });
    $('#legend').classList.toggle('is-filtering', $$('.k-item[aria-pressed="true"]').length > 0);
  }

  // ---------- Filtering ----------
  const inScope = (o) => state.regions.has(o.region);
  function matches(o) {
    if (state.types.size && ![...state.types].some((t) => offers(o, t))) return false;
    if (state.flaggedOnly && !o.flags.length) return false;
    if (state.q && !o.search.includes(state.q)) return false;
    return true;
  }

  // ---------- Layout ----------


  // ---------- The Morally Chic worlds (zoomable) ----------
  // Each type of opportunity is a soft, irregular bubble: a "world" you can fly into.
  const circ = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const WORLDS = [
    { re: /fellow/i, style: 'castle', sub: 'learn and be backed', icon: 'M12 3l2.4 5.6 6.1.6-4.6 4 1.4 6-5.3-3.2-5.3 3.2 1.4-6-4.6-4 6.1-.6z' },
    { re: /residenc|hub/i, style: 'house', sub: 'a place to land', icon: 'M3.5 11.5L12 4l8.5 7.5M6 10v10h12V10M10 20v-5h4v5' },
    { re: /accelerat|incubat/i, style: 'tower', sub: 'grow your venture', icon: 'M12 3c3 2 4.5 5.5 4.5 9.5L14 17h-4l-2.5-4.5C7.5 8.5 9 5 12 3z' + circ(12, 10, 1.5) + 'M10.5 17l-1 3.5M13.5 17l1 3.5' },
    { re: /fund/i, style: 'bank', sub: 'money for impact', icon: circ(12, 12, 9) + 'M14.6 8.6c-.5-1-1.5-1.6-2.6-1.6-1.5 0-2.5 1-2.5 2.6V16M8 12.4h5M8 16h7.6' },
    { re: /career/i, style: 'lighthouse', sub: 'find your way in', icon: 'M3.5 8h17v11h-17zM9 8V5.5h6V8M3.5 13h17' },
    { re: /communit/i, style: 'cafe', sub: 'meet your people', icon: circ(6.5, 10, 2.4) + circ(12, 8, 2.9) + circ(17.5, 10, 2.4) + 'M2.5 19c0-2.6 1.8-4.2 4-4.2M21.5 19c0-2.6-1.8-4.2-4-4.2M7.5 19.5c0-3 2-5 4.5-5s4.5 2 4.5 5' },
  ];
  const worldOf = (name, i) => WORLDS.find((w) => w.re.test(name)) || WORLDS[i % WORLDS.length];
  const F = (v) => v.toFixed(1);
  const RX = 740, RY = 425, ROCK = 560; // island top (half width, half height) and rock depth
  // Small deterministic random numbers, so shapes and sparkles stay put between visits.
  const rand = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  function computeLayout() {
    const C = 100; const GOLD = Math.PI * (3 - Math.sqrt(5));
    const groups = TYPES.map((name, i) => {
      const orgs = ORGS.filter((o) => o.type === name && inScope(o)).sort((a, b) => a.name.localeCompare(b.name));
      const w = worldOf(name, i);
      return { name, i, orgs, n: orgs.length, sub: w.sub, icon: w.icon, style: w.style };
    });
    const box = $('#map')?.getBoundingClientRect();
    const aspect = box && box.width ? box.height / box.width : 0.6;
    layoutAspect = aspect;
    // Where each island floats: [x, y]. Scattered on different levels, never in a straight row.
    const SPOTS = {
      1: { at: [[-70, 0], [70, 0]], step: 1640 },
      2: { at: [[0, 0], [1760, 420]], step: 1800 },
      3: { at: [[0, 260], [1800, -60], [3580, 340], [420, 1740], [2200, 1500], [3960, 1900]], step: 3200 },
    };
    const perRow = aspect > 1.3 ? 1 : aspect > 1.05 ? 2 : 3;
    const { at, step } = SPOTS[perRow];
    // Use the height there is: a taller window spreads the islands further apart.
    const fy = perRow === 3 ? clamp((5650 * aspect - 2050) / 1960, 1, 1.45) : 1;
    groups.forEach((g, i) => {
      const [x, y] = at[i % at.length];
      g.cx = x; g.cy = y * fy + Math.floor(i / at.length) * step;
      if (perRow === 1) g.cy = i * step;
      g.tagY = g.cy + RY + 14;
      // The castle stands at the back of the island.
      g.bx = g.cx; g.by = g.cy - RY * 0.6;
      const lh = LM_HEIGHT[g.style] * LM_SCALE;
      g.lmTop = g.by - lh;
      g._lm = { x: g.bx - 225, y: g.lmTop, w: 450, h: lh + 10 };
    });

    const nodes = [];
    groups.forEach((g) => {
      const rot = g.i * 0.9; const spread = Math.min(1, Math.sqrt(g.n / 10));
      g.orgs.forEach((o, k) => {
        const rr = g.n === 1 ? 0 : Math.sqrt((k + 0.5) / (g.n - 0.5)) * spread;
        const th = k * GOLD + rot;
        nodes.push({ o, x: g.cx + Math.cos(th) * rr * RX * 0.8, y: g.cy + RY * 0.2 + Math.sin(th) * rr * RY * 0.64, r: NODE_R, g, lines: wrap(o.name) });
      });
    });
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    groups.forEach((g) => { minX = Math.min(minX, g.cx - RX - 190); maxX = Math.max(maxX, g.cx + RX + 250); minY = Math.min(minY, g.lmTop - 110); maxY = Math.max(maxY, g.cy + RY + ROCK * 0.85); });
    return { C, groups, nodes, byId: new Map(nodes.map((n) => [n.o.id, n])), bounds: { minX, maxX, minY, maxY } };
  }

  // ---------- Floating islands ----------
  // Crystal rock under an island: facets from the front rim down to a soft point.
  function rock(cx, cy, rx, ry, depth, seed, hue) {
    const r = rand(seed * 733 + 17); const N = 12; const top = [], bot = [], mid = [];
    for (let i = 0; i <= N; i++) {
      const t = -Math.cos((i / N) * Math.PI); // -1 … 1
      const rim = cy + ry * Math.sqrt(Math.max(0, 1 - t * t));
      const d = depth * Math.pow(1 - t * t, 0.75) * (i % 2 ? 0.74 : 1) * (0.9 + r() * 0.2);
      top.push([cx + t * rx, rim]);
      bot.push([cx + t * rx * 0.56, rim + d]);
      mid.push([cx + t * rx * 0.84, rim + d * (0.34 + r() * 0.14)]);
    }
    const p = (pts, l) => `<path fill="hsl(${hue} 58% ${l.toFixed(0)}%)" stroke="hsl(${hue} 58% ${l.toFixed(0)}%)" d="M${pts.map(([x, y]) => `${F(x)} ${F(y)}`).join('L')}z"/>`;
    const o = [];
    for (let i = 0; i < N; i++) {
      const base = 87 - (i / N) * 17; // light from the left
      o.push(p([top[i], top[i + 1], mid[i + 1], mid[i]], base + (i % 2 ? 1 : -2)));
      o.push(p([mid[i], mid[i + 1], bot[i]], base - 5 + (i % 2 ? 2 : 0)), p([mid[i + 1], bot[i + 1], bot[i]], base - 9));
    }
    return `<g class="rock">${o.join('')}</g>`;
  }
  // Pink icing that drips over the front edge.
  function icing(cx, cy, rx, ry, seed, drip) {
    const r = rand(seed * 389 + 5); const N = 18;
    const pt = (a) => [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
    let d = `M${F(cx + rx)} ${F(cy)}`;
    for (let i = 0; i < N; i++) {
      const [x0, y0] = pt((i / N) * Math.PI), [x1, y1] = pt(((i + 1) / N) * Math.PI);
      const edge = Math.sin(((i + 0.5) / N) * Math.PI); const h = drip * (0.45 + 0.55 * edge) * (i % 2 ? 1.25 : 0.8) * (0.85 + r() * 0.3);
      d += `C${F(x0)} ${F(y0 + h)} ${F(x1)} ${F(y1 + h)} ${F(x1)} ${F(y1)}`;
    }
    return `<path class="icing" d="${d}A${F(rx)} ${F(ry)} 0 0 1 ${F(cx + rx)} ${F(cy)}z"/>`;
  }
  function waterfall(g) {
    const side = g.i % 2 ? -1 : 1; const t = 0.62 * side; const x = g.cx + t * RX, y = g.cy + RY * Math.sqrt(1 - t * t) - 8;
    const w = 40, h = 400;
    return `<g class="fall"><path class="fall-w" d="M${F(x - w)} ${F(y)}Q${F(x)} ${F(y - 16)} ${F(x + w)} ${F(y)}L${F(x + w * 0.8)} ${F(y + h)}H${F(x - w * 0.8)}z"/>` +
      `<path class="fall-l" d="M${F(x - 20)} ${F(y + 12)}v${h * 0.62}M${F(x)} ${F(y + 6)}v${h * 0.75}M${F(x + 20)} ${F(y + 14)}v${h * 0.55}"/></g>`;
  }
  const PUFFS = [[-118, 4, 42], [-66, -26, 58], [4, -50, 74], [78, -22, 56], [126, 6, 38], [0, 8, 62]];
  function cloud(x, y, s, i, op = 1) {
    const c = (dy, cls) => `<g class="${cls}">${PUFFS.map(([a, b, r]) => `<circle cx="${a}" cy="${b + dy}" r="${r}"/>`).join('')}</g>`;
    return `<g transform="translate(${F(x)} ${F(y)}) scale(${s})" opacity="${op}"><g class="drift" style="animation-delay:${-i * 3.7}s">${c(12, 'cl-lo')}${c(0, 'cl-hi')}</g></g>`;
  }
  function island(g) {
    const hue = [305, 284, 318, 296, 326, 274][g.i % 6];
    return rock(g.cx, g.cy + 6, RX * 0.985, RY, ROCK, g.i + 1, hue) + waterfall(g) + icing(g.cx, g.cy, RX, RY, g.i + 1, 78) +
      `<ellipse class="blob" cx="${F(g.cx)}" cy="${F(g.cy)}" rx="${RX}" ry="${RY}"/>`;
  }
  function islet(x, y, s, i) {
    return `<g class="bob" style="animation-delay:${-i * 1.9}s">${rock(x, y, 120 * s, 42 * s, 130 * s, i + 20, 300)}${icing(x, y, 122 * s, 42 * s, i + 20, 26 * s)}<ellipse class="blob" cx="${F(x)}" cy="${F(y)}" rx="${F(122 * s)}" ry="${F(42 * s)}"/><g class="building">${tree(x - 28 * s, y + 6 * s, 1.5 * s)}${tree(x + 44 * s, y + 10 * s, 1.05 * s, false)}</g></g>`;
  }

  function balloon(x, y, s, i) {
    return `<g transform="translate(${F(x)} ${F(y)}) scale(${s})"><g class="balloon building" style="animation-delay:${-i * 9}s">
      <path class="c-dome" d="M0 84C-30 60 -78 30 -78 -22A78 78 0 0 1 78 -22C78 30 30 60 0 84z"/>
      <path class="bl-stripe" d="M0 84C-14 56 -32 24 -32 -24C-32 -62 -18 -90 0 -100C18 -90 32 -62 32 -24C32 24 14 56 0 84z"/>
      <path class="c-line" d="M-13 72L-15 112M13 72L15 112"/><rect class="bl-basket" x="-19" y="112" width="38" height="28" rx="7"/></g></g>`;
  }
  function rainbow(x, y, r) {
    return `<g class="rainbow">${['#FFC6F1', '#FFDCCB', '#FFF2C2', '#D6F3E4', '#D5E0FF', '#E6D2FF'].map((c, i) => `<path stroke="${c}" d="M${F(x - r + i * 26)} ${F(y)}A${r - i * 26} ${r - i * 26} 0 0 1 ${F(x + r - i * 26)} ${F(y)}"/>`).join('')}</g>`;
  }

  // The sky: rainbow, balloons, clouds, dotted trails, little islets and sparkles between the islands.
  function worldSvg() {
    const { groups, bounds: b } = layout; const o = []; const rnd = rand(5);
    if (groups.length > 1) o.push(rainbow(groups[1].cx + (layoutAspect > 1.05 ? 0 : RX * 0.82), groups[1].cy + RY * 0.4, layoutAspect > 1.05 ? 880 : 820));
    const used = []; const near = (x, y) => used.some(([a, c]) => Math.hypot(a - x, c - y) < 700);
    groups.forEach((g, i) => {
      const side = i % 2 ? 1 : -1;
      o.push(cloud(g.cx + side * RX * 0.95, g.cy - RY * 0.75, 1.7, i, 0.9), cloud(g.cx - side * RX * 0.8, g.cy + RY + 330, 1.9, i + 3, 0.95));
    });
    for (let i = 0; i < groups.length - 1; i++) {
      const A = groups[i], B = groups[i + 1];
      const mx = (A.cx + B.cx) / 2, my = (A.cy + B.cy) / 2 + (i % 2 ? -200 : 200);
      o.push(`<path class="path-dots" d="M${F(A.cx)} ${F(A.cy)}Q${F(mx)} ${F(my)} ${F(B.cx)} ${F(B.cy)}"/>`);
    }
    const clear = (x, y, m) => !groups.some((g) => Math.abs(x - g.cx) < RX + m && y > g.lmTop - m && y < g.cy + RY + ROCK * 0.7 + m);
    for (let t = 0, n = 0; t < 900 && n < 2; t++) {
      const x = b.minX + 220 + rnd() * (b.maxX - b.minX - 440), y = b.minY + 260 + rnd() * (b.maxY - b.minY - 900);
      if (!clear(x, y, 130) || used.some(([a, d]) => Math.hypot(a - x, d - y) < 1500)) continue;
      o.push(balloon(x, y, 1.7 - n * 0.35, n)); used.push([x, y]); n++;
    }
    for (let t = 0, n = 0; t < 900 && n < 4; t++) {
      const x = b.minX + 150 + rnd() * (b.maxX - b.minX - 300), y = b.minY + 200 + rnd() * (b.maxY - b.minY - 500);
      if (!clear(x, y, 130) || near(x, y)) continue;
      o.push(islet(x, y, 0.8 + rnd() * 0.5, n)); used.push([x, y]); n++;
    }
    for (let t = 0, n = 0; t < 600 && n < 26; t++) {
      const x = b.minX + rnd() * (b.maxX - b.minX), y = b.minY + rnd() * (b.maxY - b.minY);
      if (!clear(x, y, 20)) continue;
      o.push(`<path class="sparkle" style="animation-delay:${F(-rnd() * 4)}s" transform="translate(${F(x)} ${F(y)}) scale(${F(1.4 + rnd() * 1.6)})" d="M0 -10C1.2 -2.5 2.5 -1.2 10 0C2.5 1.2 1.2 2.5 0 10C-1.2 2.5 -2.5 1.2 -10 0C-2.5 -1.2 -1.2 -2.5 0 -10z"/>`); n++;
    }
    return o.join('');
  }

  // ---------- Landmarks: a small fairytale building and garden beside each world ----------
  const LM_SCALE = 1.12;
  const LM_HEIGHT = { castle: 420, house: 330, tower: 480, bank: 330, lighthouse: 400, cafe: 320 };
  // Drawing helpers (base point is the bottom centre)
  const cyl = (cx, y, w, h) => `<path class="c-body" d="M${F(cx - w / 2)} ${F(y - h)}V${F(y)}A${F(w / 2)} ${F(w * 0.17)} 0 0 0 ${F(cx + w / 2)} ${F(y)}V${F(y - h)}z"/><ellipse class="c-top" cx="${F(cx)}" cy="${F(y - h)}" rx="${F(w / 2)}" ry="${F(w * 0.17)}"/>`;
  const cone = (cx, yb, w, h) => { const r = w / 2 + 8; return `<path class="c-roof" d="M${F(cx - r)} ${F(yb)}Q${F(cx - r * 0.25)} ${F(yb - h * 0.45)} ${F(cx)} ${F(yb - h)}Q${F(cx + r * 0.25)} ${F(yb - h * 0.45)} ${F(cx + r)} ${F(yb)}A${F(r)} ${F(r * 0.3)} 0 0 1 ${F(cx - r)} ${F(yb)}z"/>`; };
  const dome = (cx, yb, w, h) => `<path class="c-dome" d="M${F(cx - w / 2)} ${F(yb)}A${F(w / 2)} ${F(h)} 0 0 1 ${F(cx + w / 2)} ${F(yb)}z"/>`;
  const flag = (x, y, h = 44) => `<path class="c-line" d="M${F(x)} ${F(y)}v${-h}"/><path class="c-flag" d="M${F(x)} ${F(y - h)}q14 5 30 -2q-7 9 0 16q-15 -6 -30 1z"/>`;
  const archWin = (cx, y, w, h) => `<path class="c-win" d="M${F(cx - w / 2)} ${F(y)}v${F(-(h - w / 2))}a${F(w / 2)} ${F(w / 2)} 0 0 1 ${F(w)} 0v${F(h - w / 2)}z"/>`;
  const archDoor = (cx, y, w, h) => `<path class="c-door" d="M${F(cx - w / 2)} ${F(y)}v${F(-(h - w / 2))}a${F(w / 2)} ${F(w / 2)} 0 0 1 ${F(w)} 0v${F(h - w / 2)}z"/><circle class="c-knob" cx="${F(cx + w * 0.22)}" cy="${F(y - h * 0.42)}" r="2.6"/>`;
  const heart = (hx, hy, r, cls = 'c-heart') => `<path class="${cls}" d="M${F(hx)} ${F(hy + r * 0.9)}C${F(hx - r * 1.6)} ${F(hy - r * 0.2)} ${F(hx - r * 0.7)} ${F(hy - r * 1.3)} ${F(hx)} ${F(hy - r * 0.45)}C${F(hx + r * 0.7)} ${F(hy - r * 1.3)} ${F(hx + r * 1.6)} ${F(hy - r * 0.2)} ${F(hx)} ${F(hy + r * 0.9)}z"/>`;
  const bumps = (x0, x1, y, r) => { let d = `M${F(x0)} ${F(y)}`; const n = Math.max(3, Math.round((x1 - x0) / (2 * r))); const w = (x1 - x0) / n; for (let i = 0; i < n; i++) d += `a${F(w / 2)} ${F(w / 2)} 0 0 1 ${F(w)} 0`; return `<path class="c-wall" d="${d}z"/>`; };
  const scallop = (x0, x1, y, r, cls = 'c-scallop') => { let d = `M${F(x0)} ${F(y)}`; const n = Math.max(4, Math.round((x1 - x0) / (2 * r))); const w = (x1 - x0) / n; for (let i = 0; i < n; i++) d += `a${F(w / 2)} ${F(w / 2)} 0 0 0 ${F(w)} 0`; return `<path class="${cls}" d="${d}z"/>`; };
  const tree = (x, y, s, pink = true) => `<g class="c-tree"><path class="c-line" d="M${F(x)} ${F(y)}v${F(-34 * s)}"/><circle class="${pink ? 'c-crown' : 'c-crown2'}" cx="${F(x)}" cy="${F(y - 34 * s - 24 * s)}" r="${F(26 * s)}"/><circle class="c-shine" cx="${F(x - 8 * s)}" cy="${F(y - 34 * s - 32 * s)}" r="${F(6 * s)}"/></g>`;
  const bush = (x, y, s) => `<path class="c-bush" d="M${F(x - 30 * s)} ${F(y)}a${F(14 * s)} ${F(14 * s)} 0 0 1 ${F(14 * s)} ${F(-20 * s)}a${F(17 * s)} ${F(17 * s)} 0 0 1 ${F(30 * s)} ${F(-6 * s)}a${F(14 * s)} ${F(14 * s)} 0 0 1 ${F(16 * s)} ${F(26 * s)}z"/>`;

  function landmark(g) {
    const x = g.bx, y = g.by; const o = [];
    // Garden: soft ground, trees behind, bushes in front
    o.push(`<ellipse class="c-ground" cx="${F(x)}" cy="${F(y + 6)}" rx="250" ry="38"/>`, tree(x - 205, y - 4, 1.05), tree(x + 200, y - 8, 0.85, false));
    switch (g.style) {
      case 'castle': {
        o.push(cyl(x, y - 140, 96, 150), cone(x, y - 290, 96, 140), flag(x, y - 430), heart(x, y - 222, 14));
        o.push(`<rect class="c-wall" x="${F(x - 118)}" y="${F(y - 150)}" width="236" height="150"/>`, bumps(x - 118, x + 118, y - 150, 13));
        o.push(scallop(x - 118, x + 118, y - 136, 10, 'c-scallop'), archDoor(x, y, 56, 86), archWin(x - 66, y - 62, 24, 40), archWin(x + 66, y - 62, 24, 40));
        [-150, 150].forEach((dx) => o.push(cyl(x + dx, y, 84, 250), cone(x + dx, y - 250, 84, 130), flag(x + dx, y - 380, 36), archWin(x + dx, y - 150, 22, 40), archWin(x + dx, y - 70, 22, 36)));
        break;
      }
      case 'house': {
        o.push(`<rect class="c-chim" x="${F(x - 70)}" y="${F(y - 270)}" width="30" height="80"/>`, heart(x - 50, y - 296, 9, 'c-heart soft puff'), heart(x - 38, y - 318, 12, 'c-heart soft puff puff2'));
        o.push(`<rect class="c-wall" x="${F(x - 110)}" y="${F(y - 150)}" width="200" height="150"/>`);
        o.push(`<path class="c-roof" d="M${F(x - 132)} ${F(y - 146)}Q${F(x - 120)} ${F(y - 250)} ${F(x - 10)} ${F(y - 268)}Q${F(x + 100)} ${F(y - 250)} ${F(x + 112)} ${F(y - 146)}z"/>`);
        o.push(`<circle class="c-win" cx="${F(x - 10)}" cy="${F(y - 196)}" r="20"/>`, heart(x - 10, y - 196, 9));
        o.push(archWin(x - 64, y - 54, 34, 52), archWin(x + 44, y - 54, 34, 52), scallop(x - 84, x - 44, y - 50, 5, 'c-flowers'), scallop(x + 24, x + 64, y - 50, 5, 'c-flowers'));
        o.push(archDoor(x - 10, y, 44, 76), cyl(x + 128, y, 74, 230), cone(x + 128, y - 230, 74, 120), flag(x + 128, y - 350, 34), archWin(x + 128, y - 130, 22, 40));
        break;
      }
      case 'tower': {
        o.push(cyl(x - 92, y, 60, 170), cone(x - 92, y - 170, 60, 90), flag(x - 92, y - 260, 30));
        o.push(cyl(x, y, 116, 320), `<ellipse class="c-balcony" cx="${F(x)}" cy="${F(y - 240)}" rx="76" ry="20"/>`, scallop(x - 76, x + 76, y - 240, 9, 'c-scallop'));
        o.push(cone(x, y - 320, 116, 170), `<path class="c-star" transform="translate(${F(x)} ${F(y - 512)}) scale(2.2)" d="M0 -10C1.2 -2.5 2.5 -1.2 10 0C2.5 1.2 1.2 2.5 0 10C-1.2 2.5 -2.5 1.2 -10 0C-2.5 -1.2 -1.2 -2.5 0 -10z"/>`);
        o.push(archWin(x - 22, y - 270, 22, 34), archWin(x + 22, y - 270, 22, 34), archWin(x, y - 170, 26, 44), archWin(x - 24, y - 100, 22, 36), archWin(x + 26, y - 100, 22, 36), archDoor(x, y, 46, 70));
        break;
      }
      case 'bank': {
        o.push(`<rect class="c-step" x="${F(x - 170)}" y="${F(y - 12)}" width="340" height="14" rx="7"/>`);
        o.push(`<rect class="c-wall" x="${F(x - 140)}" y="${F(y - 150)}" width="280" height="140"/>`, dome(x, y - 150, 190, 120), `<path class="c-line" d="M${F(x - 50)} ${F(y - 150)}a50 112 0 0 1 100 0"/>`);
        o.push(cyl(x, y - 270, 30, 26), dome(x, y - 296, 30, 22), flag(x, y - 318, 34));
        o.push(`<rect class="c-band" x="${F(x - 152)}" y="${F(y - 166)}" width="304" height="18" rx="9"/>`);
        for (let i = 0; i < 6; i++) o.push(`<rect class="c-col" x="${F(x - 118 + i * 44)}" y="${F(y - 140)}" width="16" height="118" rx="8"/>`);
        o.push(`<circle class="c-coin" cx="${F(x)}" cy="${F(y - 196)}" r="22"/><text class="c-cointext" x="${F(x)}" y="${F(y - 188)}">£</text>`);
        [-170, 170].forEach((dx) => o.push(cyl(x + dx, y, 62, 190), cone(x + dx, y - 190, 62, 96), flag(x + dx, y - 286, 30)));
        o.push(archDoor(x, y - 10, 40, 70));
        break;
      }
      case 'lighthouse': {
        const H = 300, wb = 120, wt = 78; const bands = 5;
        for (let i = 0; i < bands; i++) {
          const y0 = y - (H * i) / bands, y1 = y - (H * (i + 1)) / bands;
          const w0 = wb + ((wt - wb) * i) / bands, w1 = wb + ((wt - wb) * (i + 1)) / bands;
          o.push(`<path class="${i % 2 ? 'c-body' : 'c-roof'}" d="M${F(x - w0 / 2)} ${F(y0)}L${F(x - w1 / 2)} ${F(y1)}A${F(w1 / 2)} ${F(w1 * 0.17)} 0 0 0 ${F(x + w1 / 2)} ${F(y1)}L${F(x + w0 / 2)} ${F(y0)}A${F(w0 / 2)} ${F(w0 * 0.17)} 0 0 1 ${F(x - w0 / 2)} ${F(y0)}z"/>`);
        }
        o.push(`<path class="c-beam" d="M${F(x + 34)} ${F(y - H - 50)}L${F(x + 230)} ${F(y - H - 110)}V${F(y - H)}z M${F(x - 34)} ${F(y - H - 50)}L${F(x - 230)} ${F(y - H - 110)}V${F(y - H)}z"/>`);
        o.push(`<ellipse class="c-balcony" cx="${F(x)}" cy="${F(y - H)}" rx="64" ry="16"/>`, cyl(x, y - H, 60, 54), `<rect class="c-glow" x="${F(x - 22)}" y="${F(y - H - 48)}" width="44" height="40" rx="6"/>`, dome(x, y - H - 54, 72, 46), flag(x, y - H - 100, 30));
        o.push(archDoor(x, y + 4, 40, 64), archWin(x, y - 150, 22, 36));
        break;
      }
      case 'cafe': {
        o.push(`<ellipse class="c-step" cx="${F(x)}" cy="${F(y)}" rx="150" ry="26"/>`);
        for (let i = 0; i < 5; i++) o.push(`<rect class="c-col" x="${F(x - 120 + i * 60 - 7)}" y="${F(y - 150)}" width="14" height="150" rx="7"/>`);
        o.push(`<path class="c-wall" d="M${F(x - 104)} ${F(y)}v-70h208v70z" opacity=".0"/>`);
        o.push(`<path class="c-roof" d="M${F(x - 160)} ${F(y - 150)}Q${F(x - 60)} ${F(y - 200)} ${F(x)} ${F(y - 290)}Q${F(x + 60)} ${F(y - 200)} ${F(x + 160)} ${F(y - 150)}z"/>`);
        let stripes = ''; for (let i = 1; i < 6; i++) { const t = -1 + i / 3; stripes += `M${F(x)} ${F(y - 290)}Q${F(x + t * 70)} ${F(y - 200)} ${F(x + t * 160)} ${F(y - 150)}`; }
        o.push(`<path class="c-line thin" d="${stripes}"/>`, scallop(x - 160, x + 160, y - 150, 14, 'c-scallop'), flag(x, y - 290, 40));
        o.push(`<path class="c-bunting" d="M${F(x - 120)} ${F(y - 128)}Q${F(x)} ${F(y - 96)} ${F(x + 120)} ${F(y - 128)}"/>`);
        [-90, -45, 0, 45, 90].forEach((dx) => { const by = y - 128 + 32 * (1 - (dx / 120) ** 2); o.push(`<path class="c-pennant" d="M${F(x + dx - 9)} ${F(by - 2)}l9 16 9 -16z"/>`); });
        o.push(`<circle class="c-table" cx="${F(x - 50)}" cy="${F(y - 30)}" r="18"/><circle class="c-table" cx="${F(x + 50)}" cy="${F(y - 30)}" r="18"/>`, heart(x, y - 60, 14));
        break;
      }
    }
    o.push(bush(x - 150, y + 22, 1.1), bush(x + 130, y + 26, 0.9));
    return `<g transform="translate(${F(x)} ${F(y)}) scale(${LM_SCALE}) translate(${F(-x)} ${F(-y)})">${o.join('')}</g>`;
  }

  // ---------- Map labels ----------
  function wrap(name, max = 18, maxLines = 2) {
    const words = name.split(/\s+/); const lines = []; let cur = '';
    words.forEach((w) => { if ((cur + ' ' + w).trim().length > max && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); });
    if (cur) lines.push(cur);
    if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
    return lines;
  }

  // ---------- Screen-constant labels ----------
  let relabelRaf = 0;
  function scheduleRelabel() { cancelAnimationFrame(relabelRaf); relabelRaf = requestAnimationFrame(relabel); }
  function relabel() {
    if (!layout || state.view !== 'map') return;
    const s = 1 / T.k; const { nodes, groups } = layout;
    const boxes = [];
    const hit = (b) => boxes.some((c) => b.x < c.x + c.w && b.x + b.w > c.x && b.y < c.y + c.h && b.y + b.h > c.y);

    groups.forEach((g) => {
      const el = document.getElementById('cl-' + g.i); if (!el) return;
      const ts = Math.min(5, s * clamp(0.76 + (T.k - 0.3) * 0.5, 0.76, 1));
      el.querySelector('.tag').setAttribute('transform', `translate(${F(g.cx)} ${F(g.tagY + 66 * ts)}) scale(${ts.toFixed(3)})`);
      const tw = g._tagW || 220;
      const w = (tw + 20) * ts, h = 66 * ts;
      g._box = { x: g.cx - w / 2, y: g.tagY - 4 * ts, w, h };
    });

    nodes.forEach((n) => {
      const f = clamp(17 / (n.r * T.k), 1, Math.min(2.8, (layout.C * 0.5) / n.r));
      n.f = f; n.rr = n.r * f;
      document.querySelector(`.node[data-id="${n.o.id}"] .nv`)?.setAttribute('transform', `translate(${n.x} ${n.y}) scale(${f.toFixed(3)})`);
    });
    nodes.filter((n) => matches(n.o)).forEach((n) => boxes.push({ x: n.x - n.rr - 2, y: n.y - n.rr - 2, w: 2 * n.rr + 4, h: 2 * n.rr + 4 }));
    groups.forEach((g) => { if (g._box) boxes.push(g._box); if (g._lm) boxes.push(g._lm); });

    const FS = 12.5, CH = 7.3, LH = 15;
    const vw = svg().getBoundingClientRect().width;
    const inView = (x, w) => x * T.k + T.x >= 4 && (x + w) * T.k + T.x <= vw - 4;
    nodes.slice().sort((a, b) => (state.selected === b.o.id) - (state.selected === a.o.id) || (matches(b.o) - matches(a.o)) || a.o.name.length - b.o.name.length).forEach((n) => {
      const el = document.getElementById('lbl-' + n.o.id); if (!el) return;
      const w = (Math.max(...n.lines.map((l) => l.length)) * CH + 4) * s, h = (n.lines.length * LH + 2) * s;
      const g = 4 * s, base = 11 * s;
      const cand = [
        { x: n.x - w / 2, y: n.y + n.rr + g, anchor: 'middle', tx: n.x },
        { x: n.x + n.rr + g + 2 * s, y: n.y - h / 2, anchor: 'start', tx: n.x + n.rr + g + 2 * s },
        { x: n.x - n.rr - g - 2 * s - w, y: n.y - h / 2, anchor: 'end', tx: n.x - n.rr - g - 2 * s },
        { x: n.x - w / 2, y: n.y - n.rr - g - h, anchor: 'middle', tx: n.x },
      ];
      // Names appear once you zoom in far enough for them to fit inside the building.
      const pick = matches(n.o) ? cand.find((c) => inView(c.x, w) && !hit({ x: c.x, y: c.y, w, h })) : null;
      const L = pick || cand[0];
      if (pick) boxes.push({ x: L.x, y: L.y, w, h });
      el.setAttribute('text-anchor', L.anchor);
      el.setAttribute('y', (L.y + base).toFixed(1));
      el.style.fontSize = FS * s + 'px';
      el.style.strokeWidth = 4 * s + 'px';
      [...el.children].forEach((t, i) => { t.setAttribute('x', L.tx.toFixed(1)); t.setAttribute('dy', i ? (LH * s).toFixed(1) : 0); });
      el.classList.toggle('hidden-lbl', !pick);
    });
  }

  // ---------- Map render ----------
  function renderMap() {
    layout = computeLayout();
    const { groups, nodes } = layout;
    const out = [];

    out.push(`<g class="deco" aria-hidden="true">${worldSvg()}</g><g class="clusters">`);
    groups.forEach((g) => {
      out.push(`<g class="rise" style="animation-delay:${0.1 + g.i * 0.16}s"><g class="bob" style="animation-delay:${-g.i * 1.7}s"><g class="cluster${g.n ? '' : ' is-empty'}" id="cl-${g.i}" style="--c:${COLOR[g.name]}" data-type="${esc(g.name)}" role="button" tabindex="0" aria-label="Go to ${esc(g.name)}">
        ${island(g)}
        <g class="building castle" aria-hidden="true">${landmark(g)}</g>
        <g class="tag"><rect class="tag-bg" y="-66" height="60" rx="18"/>
          <circle class="tag-num" cy="-36" r="18"/><path class="tag-icon" d="${g.icon}"/>
          <g class="tag-name">${(g._words = mapWords(g.name, 16)) ? g._words.art : `<text>${esc(g.name.toUpperCase())}</text>`}<text class="tag-count">${g.n}</text></g>
          <text class="tag-sub" y="-19">${esc(g.sub.toUpperCase())}</text></g>
      </g></g></g>`);
    });
    out.push(`</g>
      <g class="nodes">`);

    nodes.forEach((n, k) => {
      if (!k || nodes[k - 1].g !== n.g) out.push(`${k ? '</g></g>' : ''}<g class="rise" style="animation-delay:${0.1 + n.g.i * 0.16}s"><g class="bob" style="animation-delay:${-n.g.i * 1.7}s">`);
      const o = n.o; const has = o._logo ? ' has-logo' : ''; const r = n.r;
      const tspans = n.lines.map((l) => `<tspan>${esc(l)}</tspan>`).join('');
      const flag = o.flags.length ? `<circle class="flag" cx="${r * 0.78}" cy="${-r * 0.78}" r="${Math.max(4.5, r * 0.36)}"/><text class="flag-q" x="${r * 0.78}" y="${-r * 0.78 + 2.4}" style="font-size:${Math.max(6.5, r * 0.5)}px">?</text>` : '';
      const ls = r * 1.62;
      out.push(`<g class="node${has}" data-id="${o.id}" style="--c:${o.color}" tabindex="0" role="button" aria-label="${esc(o.name)}: ${esc(o.type)}, ${esc(regionLabel(o.region))}">
        <g class="nv" transform="translate(${n.x} ${n.y})">
          <circle class="hit" r="${r + 10}"/>
          <circle class="dot" r="${r}"/>
          <circle class="mono-bg" r="${r * 0.82}"/><text class="mono" style="font-size:${(o.initials.length > 2 ? 0.62 : 0.78) * r}px">${esc(o.initials)}</text>
          <image class="logo" x="${-ls / 2}" y="${-ls / 2}" width="${ls}" height="${ls}" clip-path="url(#clip-circle)" preserveAspectRatio="xMidYMid slice" ${o._logo ? `href="${esc(o._logo)}"` : ''}/>
          ${flag}
          <circle class="sel-ring" r="${r + 9}"/>
        </g>
        <text class="lbl" id="lbl-${o.id}">${tspans}</text>
      </g>`);
    });
    out.push(nodes.length ? '</g></g></g>' : '</g>');

    const world = $('#world');
    world.innerHTML = out.join('');
    world.classList.remove('world-fade'); void world.getBoundingClientRect(); world.classList.add('world-fade');
    layout.groups.forEach((g) => {
      const el = document.getElementById('cl-' + g.i); if (!el) return;
      let w = 220, nameW = 130;
      const count = el.querySelector('.tag-count');
      try {
        const wordsW = g._words ? g._words.w : el.querySelector('.tag-name text').getComputedTextLength();
        count.setAttribute('x', wordsW + 8); nameW = wordsW + 8 + count.getComputedTextLength();
        w = Math.max(nameW, el.querySelector('.tag-sub').getComputedTextLength()) + 84;
      } catch {}
      g._tagW = w;
      const x0 = -w / 2;
      const bg = el.querySelector('.tag-bg'); bg.setAttribute('x', x0); bg.setAttribute('width', w);
      el.querySelector('.tag-num').setAttribute('cx', x0 + 26); el.querySelector('.tag-icon').setAttribute('transform', `translate(${x0 + 26 - 10.2} ${-36 - 10.2}) scale(.85)`);
      // Both lines are centred in the space beside the icon.
      const mid = (x0 + 50 + (w / 2 - 18)) / 2;
      el.querySelector('.tag-name').setAttribute('transform', `translate(${mid - nameW / 2} -41)`); el.querySelector('.tag-sub').setAttribute('x', mid);
    });
    applyDim();
    relabel();
  }

  // Fly the camera to one district.
  function flyTo(type) {
    const g = layout?.groups.find((x) => x.name === type); if (!g) return;
    const r = svg().getBoundingClientRect(); if (!r.width) return;
    const x0 = g.cx - RX - 60, x1 = g.cx + RX + 60, y0 = g.lmTop - 40, y1 = g.cy + RY + 130;
    const k = clamp(Math.min(r.width / (x1 - x0), r.height / (y1 - y0)), KMIN, 1.6);
    tween({ k, x: r.width / 2 - ((x0 + x1) / 2) * k, y: r.height / 2 - ((y0 + y1) / 2) * k }, 650);
  }

  function applyDim() {
    if (!layout) return;
    let any = false;
    layout.nodes.forEach((n) => {
      const el = $(`.node[data-id="${n.o.id}"]`);
      const m = matches(n.o); if (m) any = true;
      el?.classList.toggle('dim', !m);
      el?.classList.toggle('is-selected', state.selected === n.o.id);
    });
    $$('#world .cluster').forEach((c) => c.classList.toggle('is-off', state.types.size > 0 && !state.types.has(c.dataset.type) && !layout.nodes.some((n) => n.o.type === c.dataset.type && matches(n.o))));
    $('#map-empty').hidden = any;
    scheduleRelabel();
  }

  // ---------- Little delights ----------
  function hearts(x, y, n = 9) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (let i = 0; i < n; i++) {
      const el = document.createElement('span'); el.className = 'heart-pop'; el.setAttribute('aria-hidden', 'true');
      const a = (i / n) * Math.PI * 2 + Math.random(), d = 38 + Math.random() * 46;
      el.style.cssText = `left:${x}px;top:${y}px;--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d - 34).toFixed(0)}px;--s:${(0.6 + Math.random() * 0.8).toFixed(2)};--r:${(Math.random() * 60 - 30).toFixed(0)}deg`;
      el.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 21C3 14 2 9 4 6c2-3 6-3 8 1 2-4 6-4 8-1 2 3 1 8-8 15z"/></svg>';
      $('#map-view').appendChild(el); setTimeout(() => el.remove(), 1100);
    }
  }
  let lastSurprise = null;
  function surprise() {
    const pool = layout.nodes.filter((n) => matches(n.o) && n.o.id !== lastSurprise);
    if (!pool.length) return;
    const n = pool[Math.floor(Math.random() * pool.length)]; lastSurprise = n.o.id;
    const b = $('#surprise').getBoundingClientRect(), m = $('#map-view').getBoundingClientRect();
    hearts(b.left - m.left + b.width / 2, b.top - m.top + b.height / 2, 14);
    select(n.o.id, { pan: true });
  }
  // The islands float up the first time the map is actually on screen.
  function playIntro() {
    const st = $('#map-view'); const go = () => { st.classList.add('is-seen'); setTimeout(() => st.classList.remove('is-intro', 'is-seen'), 2600); };
    if (!('IntersectionObserver' in window)) { go(); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); go(); } }, { threshold: 0.2 });
    io.observe(st);
  }

  // ---------- Pan & zoom ----------
  const svg = () => $('#map');
  function applyT() { $('#map-view').classList.toggle('is-zoomed', T.k > 0.4); $('#world').setAttribute('transform', `translate(${T.x.toFixed(2)},${T.y.toFixed(2)}) scale(${T.k.toFixed(4)})`); scheduleRelabel(); }
  function tween(to, ms = 420) {
    const from = { ...T }; const t0 = performance.now();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 0;
    const step = (t) => {
      const p = ms ? clamp((t - t0) / ms, 0, 1) : 1; const e = 1 - Math.pow(1 - p, 3);
      T.x = from.x + (to.x - from.x) * e; T.y = from.y + (to.y - from.y) * e; T.k = from.k + (to.k - from.k) * e;
      applyT(); if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function fit(animate = true) {
    if (!layout) return;
    const r = svg().getBoundingClientRect(); if (!r.width) return;
    const b = layout.bounds; const pad = MOBILE() ? 10 : 28;
    const k = clamp(Math.min((r.width - pad * 2 - (MOBILE() ? 70 : 90)) / (b.maxX - b.minX), (r.height - pad * 2 - 20) / (b.maxY - b.minY)), KMIN, 2);
    let to = { k, x: r.width / 2 - ((b.minX + b.maxX) / 2) * k, y: (r.height - (b.maxY - b.minY) * k) * 0.22 - b.minY * k };
    // On a phone the worlds are stacked: fit the width and start at the top, then drag down.
    if (layoutAspect > 1.3) { const kw = clamp((r.width - 10) / (b.maxX - b.minX), KMIN, 2); to = { k: kw, x: r.width / 2 - ((b.minX + b.maxX) / 2) * kw, y: 6 - b.minY * kw }; }
    animate ? tween(to) : (Object.assign(T, to), applyT());
  }
  function zoomAt(px, py, f, animate = false) {
    const k2 = clamp(T.k * f, KMIN, 4);
    const to = { k: k2, x: px - (px - T.x) * (k2 / T.k), y: py - (py - T.y) * (k2 / T.k) };
    animate ? tween(to, 220) : (Object.assign(T, to), applyT());
  }
  function centreOn(id, zoomIn = true) {
    const n = layout?.byId.get(id); if (!n) return;
    const r = svg().getBoundingClientRect();
    const drawerW = !MOBILE() ? Math.max(0, Math.min(460, window.innerWidth) - (window.innerWidth - r.right)) : 0;
    const visW = r.width - drawerW, visH = MOBILE() ? r.height * 0.45 : r.height;
    const sx = T.x + n.x * T.k, sy = T.y + n.y * T.k;
    if (!zoomIn && sx > 40 && sx < visW - 60 && sy > 40 && sy < visH - 40) return;
    const k = zoomIn ? Math.max(T.k, 0.8) : T.k;
    tween({ k, x: visW / 2 - n.x * k, y: visH / 2 - n.y * k });
  }

  // Floating is a nicety: switch it off by itself on devices that can't keep up.
  // (Below 5 frames a second the browser is throttling a background page, which says nothing about the device.)
  function watchMotion() {
    let n = 0, t0 = performance.now(), slow = 0, rounds = 0;
    const tick = (t) => {
      n++;
      if (t - t0 > 1500) {
        const fps = (n * 1000) / (t - t0); n = 0; t0 = t; rounds++;
        slow = fps > 5 && fps < 24 ? slow + 1 : 0;
        if (slow >= 2) { $('#map-view').classList.add('is-calm'); return; }
        if (rounds > 8) return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function bindPanZoom() {
    watchMotion();
    const el = svg(); const pts = new Map(); let drag = null, pinch = null;
    const local = (e) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

    let engaged = false, hintTimer = 0;
    const hint = $('#wheel-hint');
    el.addEventListener('pointerdown', () => { engaged = true; if (hint) hint.hidden = true; });
    el.addEventListener('pointerleave', () => { engaged = false; });
    el.addEventListener('wheel', (e) => {
      if (!(engaged || e.ctrlKey || e.metaKey)) {
        if (hint) { hint.hidden = false; clearTimeout(hintTimer); hintTimer = setTimeout(() => { hint.hidden = true; }, 1400); }
        return;
      }
      e.preventDefault();
      const p = local(e); const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      zoomAt(p.x, p.y, Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0022)));
    }, { passive: false });

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      pts.set(e.pointerId, local(e));
      if (pts.size === 1) {
        const p = local(e);
        drag = { sx: p.x, sy: p.y, tx: T.x, ty: T.y, moved: false, target: e.target.closest('.node')?.dataset.id || null, cluster: e.target.closest('.cluster')?.dataset.type || null, id: e.pointerId };
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, k: T.k, x: T.x, y: T.y };
        if (drag) drag.moved = true;
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      const p = local(e); pts.set(e.pointerId, p);
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1; const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const k2 = clamp(pinch.k * (d / pinch.d), KMIN, 4);
        const wx = (pinch.mx - pinch.x) / pinch.k, wy = (pinch.my - pinch.y) / pinch.k;
        T.k = k2; T.x = mx - wx * k2; T.y = my - wy * k2; applyT();
      } else if (drag && e.pointerId === drag.id) {
        const dx = p.x - drag.sx, dy = p.y - drag.sy;
        if (!drag.moved && Math.hypot(dx, dy) > 5) { drag.moved = true; el.classList.add('dragging'); try { el.setPointerCapture(e.pointerId); } catch {} hideTip(); }
        if (drag.moved) { T.x = drag.tx + dx; T.y = drag.ty + dy; applyT(); }
      }
    });
    const end = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (drag && e.pointerId === drag.id && !drag.moved && e.type === 'pointerup') {
        if (drag.target) { const p = local(e); hearts(p.x, p.y); select(drag.target, { pan: false }); } else if (drag.cluster) flyTo(drag.cluster); else if (state.selected) closeDrawer();
      }
      if (pts.size === 1) {
        const [id, p] = [...pts.entries()][0];
        drag = { sx: p.x, sy: p.y, tx: T.x, ty: T.y, moved: true, target: null, id };
      } else if (pts.size === 0) { drag = null; el.classList.remove('dragging'); }
      pinch = null;
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);

    el.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse' || drag?.moved) return;
      const n = e.target.closest('.node'); if (!n) return;
      showTip(n.dataset.id, e);
    });
    el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !$('#tooltip').hidden) placeTip(e); });
    el.addEventListener('pointerout', (e) => {
      const n = e.target.closest('.node'); if (!n || n.contains(e.relatedTarget)) return;
      hideTip();
    });
    el.addEventListener('keydown', (e) => {
      const n = e.target.closest?.('.node');
      if (n && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(n.dataset.id, { pan: true }); }
      const c = e.target.closest?.('.cluster');
      if (!n && c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); flyTo(c.dataset.type); }
    });

    $('#zoom-in').addEventListener('click', () => { const r = el.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1.35, true); });
    $('#zoom-out').addEventListener('click', () => { const r = el.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1 / 1.35, true); });
    $('#zoom-fit').addEventListener('click', () => fit(true));
    let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => {
      const b = el.getBoundingClientRect(); if (!b.width || state.view !== 'map') return;
      const a = b.height / b.width;
      if ((a > 1.05) !== (layoutAspect > 1.05) || Math.abs(a - layoutAspect) > 0.12) renderMap();
      fit(false);
    }, 150); });
  }

  // ---------- Tooltip ----------
  function showTip(id, e) {
    const o = BY_ID.get(id); if (!o) return;
    const t = $('#tooltip');
    t.innerHTML = `<p class="eyebrow">${esc(o.type)} · ${esc(regionLabel(o.region))}</p><div class="tt-head">${o._logo ? `<img src="${esc(o._logo)}" alt="">` : ''}<strong>${esc(o.name)}</strong></div><p>${esc(o.offering)}</p>
      ${o.also.length ? `<p class="tt-status">Also: ${esc(o.also.join(' · '))}</p>` : ''}
      ${o.flags.length ? `<p class="tt-status tt-flag">? ${esc(o.flags.join(' · '))}</p>` : ''}`;
    t.hidden = false; placeTip(e);
  }
  function placeTip(e) {
    const t = $('#tooltip'); const s = $('#map-view').getBoundingClientRect();
    let x = e.clientX - s.left + 18, y = e.clientY - s.top + 18;
    if (x + t.offsetWidth > s.width - 10) x = e.clientX - s.left - t.offsetWidth - 18;
    if (y + t.offsetHeight > s.height - 10) y = e.clientY - s.top - t.offsetHeight - 18;
    t.style.left = Math.max(8, x) + 'px'; t.style.top = Math.max(8, y) + 'px';
  }
  function hideTip() { $('#tooltip').hidden = true; }

  // ---------- Index (grid) ----------
  function tagsFor(o) {
    const t = o.also.map((a) => `<span class="tag tag--also" style="--c:${COLOR[a]}">+ ${esc(a)}</span>`);
    if (o.flags.length) t.push('<span class="tag tag--flag">Check details</span>');
    return t.join('');
  }
  function renderIndex() {
    const sections = TYPES.map((c, i) => {
      const list = ORGS.filter((o) => o.type === c && inScope(o) && matches(o)).sort((a, b) => a.name.localeCompare(b.name));
      if (!list.length) return '';
      return `<section class="index__cluster" style="--c:${COLOR[c]}"><div class="index__head"><span class="num">${ROMAN[i] || i + 1}.</span><h2>${headPic(c)}</h2><span class="meta">${list.length} shown</span></div>
        ${DEFS[c] ? `<p class="index__def">${esc(DEFS[c])}</p>` : ''}
        <div class="cards">${list.map((o) => `<button type="button" class="card${state.selected === o.id ? ' is-selected' : ''}" data-id="${o.id}">
          <p class="eyebrow">${esc(regionLabel(o.region))}</p><span class="card__head"><span data-logo-for="${o.id}">${logoHtml(o)}</span><strong>${esc(o.name)}</strong></span><span class="offer">${esc(o.offering)}</span>
          <span class="tags">${tagsFor(o)}</span></button>`).join('')}</div></section>`;
    }).join('');
    $('#index-view').innerHTML = sections || `<p class="empty" style="position:static;padding:60px 0">Nothing matches these filters. <button class="btn btn--link" data-reset>Reset filters</button></p>`;
  }

  // ---------- Drawer ----------
  function select(id, { pan = true } = {}) {
    const o = BY_ID.get(id); if (!o) return;
    if (!inScope(o)) { state.regions.add(o.region); buildChips(); update({ refit: false }); }
    state.selected = id; hideTip();
    renderDrawer(o);
    if (state.view === 'map') { applyDim(); centreOn(id, pan); } else renderIndex();
    try { history.replaceState(null, '', '#' + id); } catch {}
  }
  function renderDrawer(o) {
    const website = safeUrl(o.website), source = safeUrl(o.source);
    const flag = o.flags.length ? `<p class="notice"><strong>Check details:</strong> ${esc(o.flags.join(' · '))}.</p>` : '';
    const peers = ORGS.filter((x) => x.type === o.type && x.id !== o.id && inScope(x)).sort((a, b) => a.name.localeCompare(b.name));
    const rows = [
      ['What it offers', esc(o.offering)],
      o.who && ['Who it’s for', esc(o.who)],
      o.timing && ['Dates', `${esc(o.timing)} <span class="hyp">(as of ${esc(fmtDate(o.checked_on))})</span>`],
      ['Where', `${esc(o.geography_evidence || '')} <span class="hyp">(${esc(regionLabel(o.region))})</span>`],
      o.also.length && ['Also offers', o.also.map((a) => `<span class="tag tag--also" style="--c:${COLOR[a]}">${esc(a)}</span>`).join(' ')],
      ['Checked', `${esc(o.evidence_status)} · ${esc(fmtDate(o.checked_on))}`],
    ].filter(Boolean);
    $('#drawer-body').innerHTML = `
      <p class="eyebrow cl">${esc(o.type)}</p>
      <div class="d-head"><span data-logo-for="${o.id}">${logoHtml(o)}</span><h2 id="drawer-title">${esc(o.name)}</h2></div>
      ${o.about ? `<p class="d-about">${esc(o.about)}</p>` : ''}
      ${flag}
      <dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <div class="links">
        ${website ? `<a class="primary" href="${esc(website)}" target="_blank" rel="noopener">Website ↗</a>` : ''}
        ${source ? `<a ${website ? '' : 'class="primary"'} href="${esc(source)}" target="_blank" rel="noopener">Source ↗</a>` : ''}
      </div>
      ${source ? `<p class="src">Source: ${esc(hostOf(source))}${website ? '' : ' · no official website recorded yet'}</p>` : ''}${o.source_note ? `<p class="src">Source note: ${esc(o.source_note)}</p>` : ''}
      ${peers.length ? `<div class="related"><p class="eyebrow">More ${esc(o.type.toLowerCase())}</p><div class="chips">${peers.map((p) => `<button type="button" class="chip" data-goto="${p.id}">${esc(p.name)}</button>`).join('')}</div></div>` : ''}
      <p class="small">Always check the official page before applying: rounds, eligibility and amounts change.</p>`;
    const d = $('#drawer'); d.style.setProperty('--c', o.color);
    d.setAttribute('aria-labelledby', 'drawer-title');
    d.classList.add('is-open'); d.setAttribute('aria-hidden', 'false'); d.scrollTop = 0;
    $('#scrim').hidden = !MOBILE();
  }
  function closeDrawer() {
    const d = $('#drawer'); d.classList.remove('is-open'); d.setAttribute('aria-hidden', 'true'); $('#scrim').hidden = true;
    const prev = state.selected; state.selected = null;
    if (state.view === 'map') applyDim(); else renderIndex();
    try { history.replaceState(null, '', location.pathname + location.search); } catch {}
    const back = prev && document.querySelector(`[data-id="${prev}"]`); if (back && !MOBILE()) back.focus({ preventScroll: true });
  }

  // ---------- Search ----------
  let qIdx = -1;
  function renderResults() {
    const ul = $('#q-results'); const q = state.q;
    if (!q) { ul.hidden = true; $('#q').setAttribute('aria-expanded', 'false'); return; }
    const score = (o) => (o.name.toLowerCase().startsWith(q) ? 0 : o.name.toLowerCase().includes(q) ? 1 : 2);
    const list = ORGS.filter((o) => o.search.includes(q)).sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name)).slice(0, 8);
    qIdx = list.length ? 0 : -1;
    ul.innerHTML = list.length ? list.map((o, i) => `<li role="option" id="qr-${i}" data-id="${o.id}" aria-selected="${i === 0}"><strong>${esc(o.name)}</strong><span>${esc(o.type)} · <span class="${inScope(o) ? '' : 'out'}">${esc(regionLabel(o.region))}${inScope(o) ? '' : ' — outside current location'}</span></span></li>`).join('')
      : `<li class="none">Nothing matches “${esc(q)}”.</li>`;
    ul.hidden = false; $('#q').setAttribute('aria-expanded', 'true');
  }
  function moveQ(d) {
    const items = $$('#q-results li[data-id]'); if (!items.length) return;
    qIdx = (qIdx + d + items.length) % items.length;
    items.forEach((li, i) => li.setAttribute('aria-selected', i === qIdx));
    $('#q').setAttribute('aria-activedescendant', `qr-${qIdx}`);
  }
  function pickResult(id) {
    $('#q').value = ''; state.q = ''; $('#q-results').hidden = true; $('#q').setAttribute('aria-expanded', 'false');
    update({ refit: false });
    const target = state.view === 'map' ? $('#map-view') : $(`.card[data-id="${id}"]`);
    if (target) {
      const top = target.getBoundingClientRect().top + window.scrollY - $('.controls').offsetHeight - 12;
      if (Math.abs(window.scrollY - top) > 40) window.scrollTo({ top, behavior: 'smooth' });
    }
    select(id, { pan: true });
  }

  // ---------- Update cycle ----------
  let lastScopeKey = '';
  function update({ refit = false } = {}) {
    const scopeKey = [...state.regions].sort().join('|');
    const scopeChanged = scopeKey !== lastScopeKey; lastScopeKey = scopeKey;

    if (state.view === 'map') {
      if (scopeChanged || !layout || !$('#world').childElementCount) { renderMap(); if (refit || scopeChanged) fit(!refit); }
      else applyDim();
    } else renderIndex();

    const scope = ORGS.filter(inScope);
    const shown = scope.filter(matches);
    const c = (t) => scope.filter((o) => offers(o, t)).length;
    $('#stats').innerHTML = [
      ['Opportunities', scope.length],
      ['Fellowships', c('Fellowships')],
      ['Accelerators & incubators', c('Accelerators & incubators')],
      ['Funding', c('Funding')],
      ['In London', scope.filter((o) => o.region === 'London').length],
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${numPic(v)}</dd></div>`).join('');
    const allRegions = REGIONS.every((r) => state.regions.has(r.key));
    const regionText = allRegions ? 'every location' : REGIONS.filter((r) => state.regions.has(r.key)).map((r) => r.label).join(' + ');
    $('#count').textContent = `Showing ${shown.length} of ${allRegions ? ORGS.length : scope.length} in ${regionText}${allRegions ? '' : ` · ${ORGS.length} in total`}`;
  }

  // ---------- UI bindings ----------
  function setView(v) {
    state.view = v;
    $('#view-map').setAttribute('aria-pressed', v === 'map'); $('#view-grid').setAttribute('aria-pressed', v === 'grid');
    $('#map-view').hidden = v !== 'map'; $('#map-key').hidden = v !== 'map'; $('#index-view').hidden = v !== 'grid';
    if (v === 'map') { layout = null; lastScopeKey = ''; update({ refit: true }); } else update();
  }
  function resetFilters() {
    state.types.clear(); state.flaggedOnly = false; state.q = ''; state.regions = new Set(REGIONS.map((r) => r.key));
    $('#q').value = ''; $('#q-results').hidden = true;
    buildChips(); update();
  }

  function bindUI() {
    bindPanZoom();
    document.addEventListener('click', (e) => {
      const r = e.target.closest('[data-region]');
      if (r) {
        const k = r.dataset.region; const allOn = REGIONS.every((x) => state.regions.has(x.key));
        if (k === '*') state.regions = new Set(REGIONS.map((x) => x.key));
        else if (allOn) state.regions = new Set([k]);
        else { state.regions.has(k) ? state.regions.delete(k) : state.regions.add(k); if (!state.regions.size) state.regions = new Set(REGIONS.map((x) => x.key)); }
        buildChips(); update(); return;
      }
      const t = e.target.closest('[data-type]:not(.cluster)');
      if (t) {
        const k = t.dataset.type;
        if (k === '*') state.types.clear();
        else if (t.hasAttribute('data-empty')) { state.regions = new Set(REGIONS.map((x) => x.key)); state.types = new Set([k]); }
        else if (t.classList.contains('k-item') && !(state.types.size === 1 && state.types.has(k))) state.types = new Set([k]);
        else state.types.has(k) ? state.types.delete(k) : state.types.add(k);
        if (state.types.size === TYPES.length) state.types.clear();
        buildChips(); update();
        if (state.view === 'map') { if (state.types.size === 1) flyTo([...state.types][0]); else if (!state.types.size) fit(true); }
        return;
      }
      if (e.target.closest('[data-flagged]')) { state.flaggedOnly = !state.flaggedOnly; buildChips(); update(); return; }
      const g = e.target.closest('[data-goto]'); if (g) { select(g.dataset.goto, { pan: true }); return; }
      const card = e.target.closest('.card[data-id]'); if (card) { select(card.dataset.id, { pan: false }); return; }
      const res = e.target.closest('#q-results li[data-id]'); if (res) { pickResult(res.dataset.id); return; }
      if (e.target.closest('[data-reset]')) { resetFilters(); return; }
      if (!e.target.closest('.search')) $('#q-results').hidden = true;
    });

    $('#surprise').addEventListener('click', surprise);
    playIntro();
    $('#view-map').addEventListener('click', () => setView('map'));
    $('#view-grid').addEventListener('click', () => setView('grid'));

    const q = $('#q');
    q.addEventListener('input', () => { state.q = q.value.trim().toLowerCase(); renderResults(); update(); });
    q.addEventListener('focus', () => { if (state.q) renderResults(); });
    q.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); moveQ(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); moveQ(-1); }
      else if (e.key === 'Enter') { const li = $$('#q-results li[data-id]')[qIdx]; if (li) { e.preventDefault(); pickResult(li.dataset.id); } }
      else if (e.key === 'Escape') { $('#q-results').hidden = true; }
    });

    $('#drawer-close').addEventListener('click', closeDrawer);
    $('#scrim').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.selected && document.activeElement !== q) closeDrawer(); });
    window.addEventListener('hashchange', fromHash);
  }
  function fromHash() {
    const id = decodeURIComponent(location.hash.slice(1));
    if (id && BY_ID.has(id) && id !== state.selected) setTimeout(() => select(id, { pan: true }), 480);
  }

  load();
})();
