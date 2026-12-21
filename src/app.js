import * as L from './layout.js';
import { build, group, pack, fitsBed, junctions, KINDS } from './geometry.js';
import { load as loadSolid } from './solid.js';
import { stl, threeMF, zip } from './export.js';

const $ = (id) => document.getElementById(id);
const NUM = ['width', 'depth', 'height', 'clearance', 'wall', 'floor', 'radius', 'angle', 'fillet', 'gap', 'grip', 'play', 'snap', 'bedW', 'bedD'];
const SLIDE = ['height', 'wall', 'radius', 'angle'];
const CONNECT = ['flush', 'top', 'off'];
const KEY = 'drawer-organizer-v2';

const mm = (n) => String(Math.round(n * 10) / 10);

let state, model = { parts: [], links: [] }, groups = [], plates = [], view = null;
let wasm = null, noSolid = false, lift = false;
let cut = null;   // the last split, so its number can still be changed: {before, id, axis, n, ids}
let sel = null;   // {box: id} | {square: [r, c]} | {axis, i}
let joining = false, past = [], future = [];

// ---------- State ----------
const preset = (p) => L.fromText({ ...L.DEFAULTS, ...(state && { ...state }), ...p[4], cols: [], rows: [], map: [] }, { map: p[1], columns: p[2], rows: p[3] });
function load() {
  for (const read of [() => decodeURIComponent(location.hash.slice(1)), () => localStorage.getItem(KEY)]) {
    try { const j = JSON.parse(read()); return unpack(j); } catch { /* nothing saved */ }
  }
  return preset(L.PRESETS[0]);
}
function unpack(j) {
  const s = { ...L.DEFAULTS, cols: [], rows: [], map: [] };
  for (const k of NUM) if (Number.isFinite(j[k])) s[k] = clamp(k, j[k]);
  if (j.style === 'tray') s.style = 'tray';
  if (CONNECT.includes(j.connectors)) s.connectors = j.connectors;
  for (const k of ['color', 'color2']) if (/^#[0-9a-f]{6}$/i.test(j[k])) s[k] = j[k];
  return L.heal(L.tidy(L.fromText(s, j)));
}
const packState = (s) => { const t = L.toText(s); if (!t) return null; const o = { ...s, ...t }; delete o.cols; return JSON.stringify(o); };
const clamp = (k, v) => Math.min(+$(k).max, Math.max(+$(k).min, v));

function commit(next, keep) {
  next = L.heal(L.tidy(next)); // grid lines that no box uses disappear
  if (next === state) return;
  cut = null;
  past.push(state); if (past.length > 200) past.shift(); future = [];
  state = next; if (!keep) sel = null; joining = false;
  update();
}
function travel(from, to) { if (!from.length) return; to.push(state); state = from.pop(); sel = null; cut = null; joining = false; update(); }
function update() {
  try { model = build(state, wasm); } catch (e) { model = { parts: [], links: [], error: e.message }; }
  groups = group([...model.parts, ...model.links]);
  let n = 0; const seen = {}, twins = {};
  groups.forEach((g) => {
    const no = g.parts[0].number;
    g.title = g.link ? `Connector, ${KINDS[g.kind] ?? 'other corner'}` : `${no ? `Box ${no}: ` : ''}${mm(g.w)} × ${mm(g.d)} × ${mm(state.height)} mm${g.rect ? '' : ', L or other shape'}`;
    g.name = g.link ? g.title.replace(',', '') : state.style === 'tray' ? `Tray ${mm(g.w)}x${mm(g.d)}` : `Box ${no ?? ++n} ${mm(g.w)}x${mm(g.d)}${g.rect ? '' : ' shaped'}`;
    const size = [g.w, g.d].map(mm).sort().join(); g.twin = size; if (!g.link) seen[size] = (seen[size] || 0) + 1;
  });
  for (const g of groups) if (!g.link && seen[g.twin] > 1) g.title += `, rim variant ${(twins[g.twin] = (twins[g.twin] || 0) + 1)}`;
  plates = pack(groups, state);
  try { const j = packState(state); if (j) localStorage.setItem(KEY, j); } catch { /* private mode */ }
  plan(); bar(); fields(); results(); view?.show();
}

// ---------- Plan ----------
let geo; // px mapping of the last drawing
function plan(live) {
  const s = live || state, svg = $('plan'), W = Math.max(280, svg.clientWidth || 600);
  const [aw, ad] = [L.total(s.cols), L.total(s.rows)], left = 48, top = 40, pad = 40, foot = 34;
  const k = Math.min((W - left - pad - 6) / aw, 620 / ad), x0 = left + Math.max(0, (W - left - pad - aw * k) / 2), y0 = top;
  const H = y0 + ad * k + foot + 44;
  const X = [0], Y = [0]; s.cols.forEach((c) => X.push(X.at(-1) + c)); s.rows.forEach((r) => Y.push(Y.at(-1) + r));
  const px = X.map((v) => x0 + v * k), py = Y.map((v) => y0 + v * k);
  geo = { px, py, k };
  const n = L.count(s), id = (r, c) => s.map[r]?.[c] ?? -1, g = [];
  const big = new Set(live ? [] : model.parts.filter((p) => !fitsBed(p, s)).map((p) => p.id));
  g.push(`<rect class="drawer" x="${px[0] - 5}" y="${py[0] - 5}" width="${aw * k + 10}" height="${ad * k + 10}" rx="4"/>`);
  g.push(`<rect class="front" x="${px[0] - 7}" y="${py.at(-1) + 7}" width="${aw * k + 14}" height="26" rx="4"/><text x="${px[0] + (aw * k) / 2}" y="${py.at(-1) + 20}">Front of the drawer</text>`);
  for (let b = 1; b <= n; b++) {
    // outline path from the edges of the squares, pulled in a little
    const loops = outline(s, b, px, py, Math.max(0, model.limits?.R ?? s.radius) * k), e = L.extent(s, b);
    let best = null; // widest square run for the label
    for (let r = e.y0; r <= e.y1; r++) for (let c = e.x0; c <= e.x1; c++) if (id(r, c) === b) {
      let c1 = c; while (id(r, c1 + 1) === b) c1++;
      let r1 = r; const full = (q) => { for (let i = c; i <= c1; i++) if (id(q, i) !== b) return false; return true; };
      while (full(r1 + 1)) r1++;
      const w = px[c1 + 1] - px[c], h = py[r1 + 1] - py[r], a = w * h;
      if (!best || a > best.a) best = { a, w, h, x: px[c] + w / 2, y: py[r] + h / 2 };
    }
    const w = mm(X[e.x1 + 1] - X[e.x0]), d = mm(Y[e.y1 + 1] - Y[e.y0]), on = cut ? cut.ids.includes(b) : sel?.box === b;
    const no = live ? null : model.parts.find((p) => p.id === b)?.number;
    const t = `${w} × ${d}`, one = best.w > t.length * 7.2 + 8 && best.h > 18, two = !one && best.w > (d.length + 2) * 7.2 + 4 && best.h > 36, turn = !one && !two && best.h > t.length * 7.2 + 8 && best.w > 18;
    const sizeLabel = one ? `<text x="${best.x}" y="${best.y}">${t}</text>` : two ? `<text x="${best.x}" y="${best.y - 9}">${w}</text><text x="${best.x}" y="${best.y + 9}">× ${d}</text>`
      : turn ? `<text transform="translate(${best.x} ${best.y}) rotate(-90)">${t}</text>` : '';
    // the box number, above the size where there is room
    const label = !no ? sizeLabel : best.h > 62 && one ? `<text class="no" x="${best.x}" y="${best.y - 13}">${no}</text><text x="${best.x}" y="${best.y + 13}">${t}</text>`
      : best.h > 76 && two ? `<text class="no" x="${best.x}" y="${best.y - 22}">${no}</text><text x="${best.x}" y="${best.y + 2}">${w}</text><text x="${best.x}" y="${best.y + 20}">× ${d}</text>`
      : `<text class="no" x="${best.x}" y="${best.y}">${no}</text>`;
    g.push(`<g class="${on ? 'on' : ''} ${big.has(b) || big.has(0) ? 'big' : ''}" data-box="${b}" tabindex="0" role="button" aria-pressed="${on}" aria-label="Box ${t} mm"><path class="face" fill-rule="evenodd" d="${loops}"/>${label}</g>`);
  }
  s.map.forEach((row, r) => row.forEach((v, c) => {
    if (!v) { const on = sel?.square?.[0] === r && sel.square[1] === c; g.push(`<rect class="none ${on ? 'on' : ''}" x="${px[c] + 3}" y="${py[r] + 3}" width="${px[c + 1] - px[c] - 6}" height="${py[r + 1] - py[r] - 6}"/>`); }
    if (drag?.band && v && id(r, c + 1) === v) g.push(`<line class="sub" x1="${px[c + 1]}" x2="${px[c + 1]}" y1="${py[r] + 4}" y2="${py[r + 1] - 4}"/>`);
    if (drag?.band && v && id(r + 1, c) === v) g.push(`<line class="sub" y1="${py[r + 1]}" y2="${py[r + 1]}" x1="${px[c] + 4}" x2="${px[c + 1] - 4}"/>`);
  }));
  s.cols.forEach((v, i) => { const w = px[i + 1] - px[i], on = sel?.axis === 'x' && sel.i === i;
    g.push(`<g class="size ${on ? 'on' : ''}" data-axis="x" data-i="${i}" tabindex="0" role="button" aria-label="Column ${i + 1}, ${mm(v)} mm"><rect x="${px[i] + 7}" y="2" width="${Math.max(4, w - 14)}" height="28" rx="4"/>${w > 30 ? `<text x="${px[i] + w / 2}" y="16">${w > 46 ? mm(v) : Math.round(v)}</text>` : ''}</g>`); });
  s.rows.forEach((v, i) => { const h = py[i + 1] - py[i], on = sel?.axis === 'y' && sel.i === i;
    g.push(`<g class="size ${on ? 'on' : ''}" data-axis="y" data-i="${i}" tabindex="0" role="button" aria-label="Row ${i + 1}, ${mm(v)} mm"><rect x="${px[0] - 48}" y="${py[i] + 5}" width="38" height="${Math.max(4, h - 10)}" rx="4"/>${h > 16 ? `<text x="${px[0] - 29}" y="${py[i] + h / 2}">${mm(v).length > 4 ? Math.round(v) : mm(v)}</text>` : ''}</g>`); });
  for (let i = 1; i < s.cols.length; i++) g.push(`<g class="gx" data-grip="x" data-i="${i - 1}"><rect x="${px[i] - 10}" y="0" width="20" height="${top - 5}" fill="transparent"/><circle class="grip" cx="${px[i]}" cy="${py[0] - 9}" r="6"/></g>`);
  for (let i = 1; i < s.rows.length; i++) g.push(`<g class="gy" data-grip="y" data-i="${i - 1}"><rect x="${px[0] - 22}" y="${py[i] - 9}" width="20" height="18" fill="transparent"/><circle class="grip" cx="${px[0] - 9}" cy="${py[i]}" r="6"/></g>`);
  if (!live) for (const j of junctions(s)) g.push(`<circle class="joint" cx="${px[j.x]}" cy="${py[s.rows.length - j.y]}" r="5"/>`);
  const plus = (x, y, what, i, text) => g.push(`<g class="plus" data-plus="${what}" data-i="${i}" tabindex="0" role="button" aria-label="${text}"><title>${text}</title><rect x="${x - 15}" y="${y - 13}" width="30" height="26" fill="transparent"/><circle cx="${x}" cy="${y}" r="11"/><path d="M${x - 5} ${y}h10M${x} ${y - 5}v10"/></g>`);
  if (!live) {
    s.rows.forEach((v, i) => { if (v * k > 20) plus(px.at(-1) + 24, py[i] + (v * k) / 2, 'row', i, `Add a box to row ${i + 1}`); });
    s.cols.forEach((v, i) => { if (v * k > 24) plus(px[i] + (v * k) / 2, py.at(-1) + 52, 'col', i, `Add a box to column ${i + 1}`); });
  }
  if (drag?.band) { const [r0, c0, r1, c1] = drag.band; g.push(`<rect class="band" x="${px[Math.min(c0, c1)]}" y="${py[Math.min(r0, r1)]}" width="${px[Math.max(c0, c1) + 1] - px[Math.min(c0, c1)]}" height="${py[Math.max(r0, r1) + 1] - py[Math.min(r0, r1)]}" rx="4"/>`); }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.style.height = H + 'px';
  svg.innerHTML = g.join('');
}
function outline(s, b, px, py, R) {
  const m = s.map, is = (r, c) => m[r]?.[c] === b, G = 2, seg = [];
  // each square adds its own rect, stretched over shared edges; drawn as one path via edge walking
  const edges = new Map(), put = (a, z) => { const k = a.join(); edges.has(k) || edges.set(k, []); edges.get(k).push({ a, z }); };
  m.forEach((row, r) => row.forEach((_, c) => { if (!is(r, c)) return;
    if (!is(r - 1, c)) put([c, r], [c + 1, r]); if (!is(r, c + 1)) put([c + 1, r], [c + 1, r + 1]);
    if (!is(r + 1, c)) put([c + 1, r + 1], [c, r + 1]); if (!is(r, c - 1)) put([c, r + 1], [c, r]); }));
  for (const list of edges.values()) while (list.length) {
    const first = list.pop(), chain = [first]; let e = first;
    for (;;) {
      const next = edges.get(e.z.join()); if (!next?.length) break;
      const d = [e.z[0] - e.a[0], e.z[1] - e.a[1]];
      let i = next.findIndex((o) => o.z[0] - o.a[0] === -d[1] && o.z[1] - o.a[1] === d[0]); if (i < 0) i = 0;
      e = next.splice(i, 1)[0]; chain.push(e);
    }
    const dir = (e) => [Math.sign(e.z[0] - e.a[0]), Math.sign(e.z[1] - e.a[1])];
    const p = [];
    chain.forEach((c, i) => {
      const d1 = dir(chain[(i + chain.length - 1) % chain.length]), d2 = dir(c); if (d1[0] === d2[0] && d1[1] === d2[1]) return;
      p.push({ x: px[c.a[0]] + G * (-d1[1] - d2[1]), y: py[c.a[1]] + G * (d1[0] + d2[0]), d1, d2 });
    });
    const q = Math.max(0, R - G), f = (n) => n.toFixed(1);
    seg.push(p.map((v, i) => `${i ? 'L' : 'M'}${f(v.x - v.d1[0] * q)} ${f(v.y - v.d1[1] * q)}A${f(q)} ${f(q)} 0 0 ${v.d1[0] * v.d2[1] - v.d1[1] * v.d2[0] > 0 ? 1 : 0} ${f(v.x + v.d2[0] * q)} ${f(v.y + v.d2[1] * q)}`).join('') + 'Z');
  }
  return seg.join('');
}

// ---------- Pointer ----------
let drag = null;
const svg = $('plan');
const point = (e) => { const b = svg.getBoundingClientRect(), v = svg.viewBox.baseVal, f = v.width / b.width; return [(e.clientX - b.left) * f, (e.clientY - b.top) * f]; };
const square = ([x, y], hold) => {
  const f = (v, list) => { const i = list.findIndex((l, j) => j && v < l) - 1; return i === -2 ? list.length - 2 : i; };
  const c = f(x, geo.px), r = f(y, geo.py), inside = x >= geo.px[0] && x <= geo.px.at(-1) && y >= geo.py[0] && y <= geo.py.at(-1);
  return inside || hold ? [Math.max(0, r), Math.max(0, c)] : null;
};
svg.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  const add = e.target.closest('[data-plus]');
  if (add) { e.preventDefault(); addTo(add.dataset.plus, +add.dataset.i); return; }
  const p = point(e), grip = e.target.closest('[data-grip]'), size = e.target.closest('[data-axis]');
  if (grip) drag = { grip: grip.dataset.grip, i: +grip.dataset.i, p, from: state };
  else if (size) { cut = null; sel = { axis: size.dataset.axis, i: +size.dataset.i }; joining = false; plan(); bar(); $('lineSize')?.select(); e.preventDefault(); return; }
  else { const q = square(p); if (!q) { sel = null; cut = null; joining = false; plan(); bar(); view?.show(); return; } drag = { start: q, p, shift: e.shiftKey }; }
  svg.setPointerCapture(e.pointerId); e.preventDefault();
});
svg.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const p = point(e);
  if (drag.grip) {
    const { i, grip } = drag, v = drag.from[grip === 'x' ? 'cols' : 'rows'], raw = (grip === 'x' ? p[0] - drag.p[0] : p[1] - drag.p[1]) / geo.k;
    const step = Math.round(v[i] + raw) - v[i];
    drag.next = L.moveLine(drag.from, grip, i, step); plan(drag.next);
  } else if (Math.hypot(p[0] - drag.p[0], p[1] - drag.p[1]) > 12) {
    const q = square(p, true); drag.band = [...drag.start, ...q]; plan();
  }
});
svg.addEventListener('pointerup', (e) => {
  const d = drag; drag = null; if (!d) return;
  if (d.grip) { if (d.next) commit(d.next, true); return; }
  if (d.band) { const next = L.draw(state, ...d.band); commit(next); pick(d.band[0], d.band[1]); return; }
  click(d.start, d.shift);
});
svg.addEventListener('pointercancel', () => { drag = null; plan(); });
function addTo(what, i) {
  const next = L.addInLine(state, what, i);
  if (next === state) say(`There is no room for another box in this ${what === 'row' ? 'row' : 'column'}.`); else commit(next);
}
function splitBox(axis, n) {
  const from = cut ? cut.before : state, id = cut ? cut.id : sel.box;
  if (cut && cut.axis === axis && cut.n === n) return;
  if (n === 1) { const e = L.extent(from, id); commit(from); const c = from.map[e.y0].indexOf(id); pick(e.y0, c); return; }
  const raw = L.split(from, id, axis, n);
  if (raw === from) return say('The pieces would be too small.');
  // where the old box was, in mm, to find its pieces again after the grid is tidied
  const inside = []; let y = 0;
  from.rows.forEach((h, r) => { let x = 0; from.cols.forEach((w, c) => { if (from.map[r][c] === id) inside.push([x, y, x + w, y + h]); x += w; }); y += h; });
  commit(raw);
  const ids = new Set(); y = 0;
  state.rows.forEach((h, r) => { let x = 0; state.cols.forEach((w, c) => { const mx = x + w / 2, my = y + h / 2; if (inside.some((q) => mx > q[0] && mx < q[2] && my > q[1] && my < q[3])) ids.add(state.map[r][c]); x += w; }); y += h; });
  cut = { before: from, id, axis, n, ids: [...ids] }; sel = { box: cut.ids[0] };
  plan(); bar(); view?.show();
}
function pick(r, c) {
  cut = null; const v = state.map[r][c]; sel = v ? { box: v } : { square: [r, c] }; plan(); bar(); view?.show(); }
function click([r, c], shift) {
  const v = state.map[r][c];
  if ((joining || shift) && sel?.box && v && v !== sel.box) {
    if (L.touching(state, sel.box, v)) { commit(L.join(state, sel.box, v)); pick(r, c); } else say('Only boxes that touch can be joined.');
    return;
  }
  joining = false; pick(r, c);
}
svg.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const b = e.target.dataset.box, a = e.target.dataset.axis; e.preventDefault();
  if (e.target.dataset.plus) return addTo(e.target.dataset.plus, +e.target.dataset.i);
  if (b) { const x = L.extent(state, +b); for (let c = x.x0; c <= x.x1; c++) if (state.map[x.y0][c] === +b) return click([x.y0, c], e.shiftKey); }
  if (a) { cut = null; sel = { axis: a, i: +e.target.dataset.i }; plan(); bar(); $('lineSize')?.focus(); }
});
addEventListener('keydown', (e) => {
  if (e.target.matches('input,select')) return;
  const z = e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey);
  if (z) { e.preventDefault(); e.shiftKey ? travel(future, past) : travel(past, future); }
  else if (e.key.toLowerCase() === 'y' && e.ctrlKey) { e.preventDefault(); travel(future, past); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && sel?.box) { e.preventDefault(); commit(L.remove(state, sel.box)); }
  else if (e.key === 'Escape') { sel = null; cut = null; joining = false; plan(); bar(); view?.show(); }
});

// ---------- Toolbar ----------
const icon = (extra) => `<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2" y="2" width="18" height="18" rx="2"/>${extra}</svg>`;
const CORNER = { bl: ['back left', '<path fill="currentColor" d="M2 2h9v9H2z"/>'], br: ['back right', '<path fill="currentColor" d="M11 2h9v9h-9z"/>'], fl: ['front left', '<path fill="currentColor" d="M2 11h9v9H2z"/>'], fr: ['front right', '<path fill="currentColor" d="M11 11h9v9h-9z"/>'] };
function bar(note) {
  const el = $('bar');
  if (sel?.box) {
    const e = L.extent(state, sel.box), w = mm(L.total(state.cols, e.x1 + 1) - L.total(state.cols, e.x0)), d = mm(L.total(state.rows, e.y1 + 1) - L.total(state.rows, e.y0));
    el.innerHTML = `<strong>Box ${w} × ${d}</strong>
      ${[['x', 'Side by side', '<path d="M11 2v18"/>'], ['y', 'Front to back', '<path d="M2 11h18"/>']].map(([a, text, p]) => `<div class="set">${icon(p)}<span>${text}</span><div class="nums">${[...(cut ? [1] : []), 2, 3, 4, 5, 6].map((n) =>
        `<button data-do="split ${a} ${n}" aria-pressed="${!!cut && cut.axis === a && cut.n === n}" aria-label="${n === 1 ? 'Back to one box' : `Split into ${n} equal boxes, ${text.toLowerCase()}`}" title="${n === 1 ? 'Back to one box' : `${n} equal boxes`}">${n}</button>`).join('')}</div></div>`).join('')}
      <div class="set"><span>L-shape: add corner box</span>${Object.entries(CORNER).map(([k, [n, p]]) => `<button class="icon" data-do="corner ${k}" title="Small box ${n}" aria-label="Small box ${n}, the rest becomes an L">${icon(p)}</button>`).join('')}</div>
      <button data-do="join" aria-pressed="${joining}">Join with…</button><button data-do="remove">Remove</button>`;
    if (cut) { el.querySelector('strong').textContent = `Split into ${cut.n}`; [...el.children].slice(3).forEach((x) => x.remove()); el.insertAdjacentHTML('beforeend', '<p>Pick another number to change it. Click a box to go on.</p>'); }
    if (joining) el.insertAdjacentHTML('beforeend', '<p>Click a box next to it.</p>');
  } else if (sel?.square) {
    el.innerHTML = '<strong>Empty space</strong><button data-do="fill">Put a box here</button>';
  } else if (sel?.axis) {
    const v = sel.axis === 'x' ? state.cols : state.rows, name = sel.axis === 'x' ? 'Column' : 'Row';
    el.innerHTML = `<strong>${name} ${sel.i + 1}</strong><label class="inline" for="lineSize"><input id="lineSize" type="number" min="8" step="0.5" value="${mm(v[sel.i])}"> mm</label>
      <button data-do="drop" ${v.length < 2 ? 'disabled' : ''}>Remove ${name.toLowerCase()}</button><p>The others share the difference.</p>`;
  } else {
    el.innerHTML = '<button data-do="add x">Add column</button><button data-do="add y">Add row</button><p>The + buttons add one box to that row or column. Click a box to split it or add a corner box. Drag over the plan to draw a new box.</p>';
  }
  if (note) { const p = document.createElement('p'); p.textContent = note; el.querySelector('p')?.remove(); el.append(p); }
  $('undo').disabled = !past.length; $('redo').disabled = !future.length;
}
const say = (t) => bar(t);
$('bar').addEventListener('click', (e) => {
  const [op, arg, n] = (e.target.closest('[data-do]')?.dataset.do || '').split(' '); if (!op) return;
  const b = sel?.box;
  if (op === 'split') splitBox(arg, +n);
  if (op === 'corner') { const next = L.corner(state, b, arg); next === state ? say('This box is too small to divide further.') : commit(next); }
  if (op === 'join') { joining = !joining; bar(); }
  if (op === 'remove') commit(L.remove(state, b));
  if (op === 'fill') { const [r, c] = sel.square; commit(L.draw(state, r, c, r, c)); pick(r, c); }
  if (op === 'drop') commit(L.dropLine(state, sel.axis, sel.i));
  if (op === 'add') commit(L.addLine(state, arg));
});
$('bar').addEventListener('change', (e) => { if (e.target.id === 'lineSize' && +e.target.value > 0) commit(L.setSize(state, sel.axis, sel.i, +e.target.value), true); });
$('undo').onclick = () => travel(past, future); $('redo').onclick = () => travel(future, past);

// ---------- Settings ----------
function fields() {
  for (const k of [...NUM, 'style', 'connectors', 'color', 'color2']) if (document.activeElement !== $(k)) $(k).value = state[k];
  for (const k of SLIDE) $(k + 'Slide').value = state[k];
  const t = L.toText(state);
  for (const k of ['map', 'columns', 'rows']) $(k).value = t ? t[k] : '';
  $('code').value = L.toCode(state) ?? '';
  $('codenote').textContent = t ? '' : 'The design code has room for 62 boxes. This layout has more.';
}
for (const k of NUM) $(k).addEventListener('change', () => {
  const v = $(k).value === '' ? state[k] : clamp(k, +$(k).value); $(k).value = v;
  if (v !== state[k]) commit(L.fit({ ...state, [k]: v }), true);
});
$('style').addEventListener('change', () => commit(L.fit({ ...state, style: $('style').value }), true));
for (const k of ['color', 'color2', 'connectors']) $(k).addEventListener('change', () => commit({ ...state, [k]: $(k).value }, true));
// Sliders show the result while you drag and count as one step for undo
for (const k of SLIDE) {
  const el = $(k + 'Slide'); let before = null, waiting = false;
  el.addEventListener('input', () => {
    before ??= state; $(k).value = el.value; if (waiting) return; waiting = true;
    requestAnimationFrame(() => { waiting = false; if (!before) return; state = L.fit({ ...state, [k]: +el.value }); update(); });
  });
  el.addEventListener('change', () => { const from = before ?? state; before = null; state = from; commit(L.fit({ ...from, [k]: +el.value }), true); });
}
$('lift').onclick = () => { lift = !lift; $('lift').setAttribute('aria-pressed', lift); view?.show(); };
for (const k of ['map', 'columns', 'rows']) $(k).addEventListener('change', () => {
  try { commit(L.fromText(state, { map: $('map').value, columns: $('columns').value, rows: $('rows').value })); }
  catch (e) { $('codenote').textContent = e.message; }
});
$('code').addEventListener('change', () => {
  try { const o = L.fromCode($('code').value); if (!o) throw Error('This is not a design code. It starts with DO1.'); commit(unpack({ ...state, ...o })); }
  catch (e) { $('codenote').textContent = e.message; }
});
document.addEventListener('click', async (e) => {
  const k = e.target.dataset?.copy; if (!k) return;
  try { await navigator.clipboard.writeText($(k).value); e.target.textContent = 'Copied'; } catch { $(k).select(); e.target.textContent = 'Selected'; }
  setTimeout(() => { e.target.textContent = 'Copy'; }, 1500);
});
$('preset').innerHTML = '<option value="">a layout…</option>' + L.PRESETS.map((p, i) => `<option value="${i}">${p[0]}</option>`).join('');
$('preset').addEventListener('change', () => { if ($('preset').value !== '') commit(preset(L.PRESETS[$('preset').value])); $('preset').value = ''; });

// ---------- Results ----------
function results() {
  const n = model.parts.length, m = model.links.length, grams = Math.round([...model.parts, ...model.links].reduce((a, p) => a + p.cm3, 0) * 1.24);
  $('sum').textContent = !n ? 'Nothing to print yet' : `${state.style === 'tray' ? 'One tray' : n + (n === 1 ? ' box' : ' boxes') + (m ? ` and ${m} ${m === 1 ? 'connector' : 'connectors'}` : '')} on ${plates.length} ${plates.length === 1 ? 'plate' : 'plates'}, up to ${grams} g of PLA`;
  const big = model.parts.filter((p) => !fitsBed(p, state)).length;
  const notes = []; const l = model.limits;
  if (l && state.angle - l.angle > 0.05) notes.push(`Wall angle reduced to ${mm(l.angle)}° so the smallest box keeps a floor.`);
  if (l && state.radius - l.R > 0.06) notes.push(`Corner radius reduced to ${mm(l.R)} mm to fit the shortest side.`);
  if (model.missed) notes.push(`${model.missed} ${model.missed === 1 ? 'connector was' : 'connectors were'} left out, because the next corner is too close. Line up the box edges or use a smaller corner radius.`);
  if (noSolid && state.connectors !== 'off' && state.style === 'boxes') notes.push('Connectors could not be built in this browser.');
  $('warn').textContent = model.error || (!big ? notes.join(' ') : state.style === 'tray' ? 'The tray is larger than your print bed. Build it as loose boxes instead.' : `${big} ${big === 1 ? 'box is' : 'boxes are'} larger than your print bed (outlined in red). Halve ${big === 1 ? 'it' : 'them'} to print.`);
  $('parts').replaceChildren(...groups.map((g) => { const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b');
    a.textContent = g.title; b.textContent = `print ${g.parts.length}×`; li.append(a, b); return li; }));
  $('get3mf').disabled = $('getstl').disabled = !n || (!wasm && !noSolid);
  $('saveset').disabled = !L.toText(state);
  $('lift').hidden = !m;
}
let host; // file saving inside Claude; a normal browser download everywhere else
const hosted = typeof window.claude?.use === 'function' ? window.claude.use('downloads').then((d) => (host = d), () => null) : null;
async function save(name, bytes) {
  const blob = new Blob([bytes]);
  if (hosted) { const d = host ?? await hosted; if (!d) throw Error('Downloads are not available in this view.'); await d.save({ filename: name, data: blob }); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function offer(make) {
  $('said').textContent = 'Preparing the file';
  try { $('said').textContent = await make(); }
  catch (e) { $('said').textContent = e?.code === 'declined' ? 'Download cancelled.' : e?.message || 'The download did not work.'; }
}
// Picture of the plan with numbers and sizes, added to every download
async function picture() {
  const s = state, W = 1600, pad = 60, list = groups, rows = list.length;
  const aw = L.total(s.cols), ad = L.total(s.rows), k = Math.min((W - 2 * pad) / aw, 1100 / ad);
  const top = 150, H = top + ad * k + 90 + rows * 34 + 40;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
  const font = (w, px) => `${w} ${px}px Barlow, "Segoe UI", Arial, sans-serif`;
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); c.fillStyle = '#1b1c1e'; c.textBaseline = 'middle';
  c.font = font(600, 40); c.fillText('Drawer organizer', pad, 50);
  c.font = font(500, 24); c.fillStyle = '#5b5e63';
  c.fillText(`Drawer ${mm(s.width)} × ${mm(s.depth)} mm · height ${mm(s.height)} mm · wall ${mm(s.wall)} mm · corner radius ${mm(s.radius)} mm · wall angle ${mm(s.angle)}° · clip play ${Math.round(s.play * 100) / 100} mm`, pad, 98);
  const X = [0], Y = [0]; s.cols.forEach((v) => X.push(X.at(-1) + v)); s.rows.forEach((v) => Y.push(Y.at(-1) + v));
  const x0 = (W - aw * k) / 2, px = X.map((v) => x0 + v * k), py = Y.map((v) => top + v * k);
  c.strokeStyle = '#8a8f96'; c.lineWidth = 4; c.strokeRect(px[0] - 6, py[0] - 6, aw * k + 12, ad * k + 12);
  c.fillStyle = '#b92a1d'; c.fillRect(px[0] - 8, py.at(-1) + 10, aw * k + 16, 30);
  c.fillStyle = '#fff'; c.font = font(600, 20); c.textAlign = 'center'; c.fillText('Front of the drawer', px[0] + (aw * k) / 2, py.at(-1) + 26);
  for (const p of model.parts) {
    const b = p.id || 1, path = new Path2D(outline(s, b, px, py, Math.max(0, (model.limits?.R ?? s.radius) * k)));
    c.fillStyle = '#eceef0'; c.fill(path, 'evenodd'); c.strokeStyle = '#1b1c1e'; c.lineWidth = 2; c.stroke(path);
    if (!p.id) continue;
    const e = L.extent(s, b), spot = (() => { let best = null; for (let r = e.y0; r <= e.y1; r++) for (let q = e.x0; q <= e.x1; q++) if (s.map[r][q] === b) {
      let q1 = q; while (s.map[r][q1 + 1] === b) q1++; let r1 = r; const full = (z) => { for (let i = q; i <= q1; i++) if (s.map[z]?.[i] !== b) return false; return true; }; while (full(r1 + 1)) r1++;
      const w = px[q1 + 1] - px[q], h = py[r1 + 1] - py[r]; if (!best || w * h > best.w * best.h) best = { x: px[q] + w / 2, y: py[r] + h / 2, w, h }; } return best; })();
    const size = `${mm(X[e.x1 + 1] - X[e.x0])} × ${mm(Y[e.y1 + 1] - Y[e.y0])}`;
    const big = Math.max(16, Math.min(56, spot.h * 0.4, spot.w * 0.45));
    c.fillStyle = '#1b1c1e'; c.font = font(600, big); c.fillText(String(p.number), spot.x, spot.y - (spot.h > big * 2 ? big * 0.35 : 0));
    if (spot.h > big * 2) { c.font = font(500, Math.max(13, Math.min(22, spot.w / 9))); c.fillText(size, spot.x, spot.y + big * 0.55); }
  }
  for (const j of model.links) { c.fillStyle = '#b92a1d'; c.beginPath(); c.arc(px[j.x], py[s.rows.length - j.y], 6, 0, 7); c.fill(); }
  c.textAlign = 'left'; c.font = font(600, 26); c.fillStyle = '#1b1c1e'; let y = py.at(-1) + 90;
  c.fillText('Parts', pad, y); c.font = font(500, 22); y += 40;
  for (const g of list) { c.fillText(g.title, pad, y); c.textAlign = 'right'; c.fillText(`print ${g.parts.length}×`, W - pad, y); c.textAlign = 'left'; y += 34; }
  const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}
$('get3mf').onclick = () => offer(async () => {
  const files = []; for (const [i, p] of plates.entries()) files.push([`plate-${i + 1}.3mf`, await threeMF(p, state)]);
  files.push(['layout.png', await picture()]);
  await save('drawer-organizer-3mf.zip', await zip(files)); return `Saved. The ZIP holds ${plates.length} 3MF ${plates.length === 1 ? 'file' : 'files'}, one per plate, and layout.png with the numbered plan.`;
});
// Settings file: only the settings, so it can be opened again later or shared
$('saveset').onclick = () => offer(async () => {
  const j = packState(state); if (!j) throw Error('This layout has more than 62 boxes and cannot be saved as a file.');
  await save('drawer-organizer-settings.json', JSON.stringify({ app: 'drawer-organizer', version: 2, ...JSON.parse(j) }, null, 2));
  return 'Saved. Open it later with Open settings.';
});
$('openset').addEventListener('change', async (e) => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'drawer-organizer') throw Error();
    commit(unpack(j)); $('said').textContent = `Loaded ${file.name}.`;
  } catch { $('said').textContent = 'This file is not a drawer organizer settings file.'; }
});
$('getstl').onclick = () => offer(async () => {
  await save('drawer-organizer-stl.zip', await zip([...groups.map((g) => [`${g.name} - print ${g.parts.length}x.stl`, stl(g)]), ['layout.png', await picture()]]));
  return 'Saved. Each file name says the box number and how often to print it. layout.png shows where each box goes.';
});

// ---------- Start ----------
state = load(); update();
const ro = new ResizeObserver(() => plan()); ro.observe($('planbox'));
import('./view.js').then((v) => { view = v.start($('view'), () => ({ state, model, sel: cut ? { boxes: cut.ids } : sel?.box ? { boxes: [sel.box] } : null, lift })); view.show(); $('viewnote').textContent = 'Drag to turn, scroll to zoom'; })
  .catch(() => { $('viewnote').textContent = 'No 3D preview here. The plan and the downloads still work.'; });
loadSolid().then((w) => { wasm = w; }, () => { noSolid = true; }).then(update);
