// The layout model: column widths, row depths and a grid that says which box owns each square.
// Row 0 is at the back of the drawer. 0 in the grid means "no box here".
// Every edit returns a new state, so undo is a list of old states.
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export const MIN = 8; // smallest column or row in mm
const SNAP = 3; // grid lines closer than this become one
const r2 = (n) => Math.round(n * 100) / 100;
const copy = (s) => ({ ...s, cols: [...s.cols], rows: [...s.rows], map: s.map.map((r) => [...r]) });
export const total = (v, n = v.length) => v.slice(0, n).reduce((a, b) => a + b, 0);

export const DEFAULTS = {
  width: 376, depth: 301, height: 50, clearance: 1,
  style: 'boxes', wall: 2, floor: 1.6, radius: 15, angle: 4, fillet: 3, gap: 0,
  connectors: 'flush', grip: 8, play: 0.15, snap: 0.3,
  bedW: 256, bedD: 256, color: '#D9DADC', color2: '#3A3D42',
};

// Space shared out between columns / rows
export function area(s) {
  const border = s.style === 'tray' ? s.wall : 0;
  return [s.width - s.clearance - border, s.depth - s.clearance - border];
}
export function fit(s0) {
  const s = copy(s0), [w, d] = area(s);
  const scale = (v, t) => { const k = t / total(v); return v.map((x) => x * k); };
  s.cols = scale(s.cols, w); s.rows = scale(s.rows, d);
  return s;
}
// Give each connected group of squares its own number, in reading order
export function normalize(s0) {
  const s = copy(s0), old = s0.map, out = old.map((r) => r.map(() => 0));
  let n = 0;
  for (let r = 0; r < old.length; r++) for (let c = 0; c < old[0].length; c++) {
    if (!old[r][c] || out[r][c]) continue;
    const id = old[r][c], todo = [[r, c]]; out[r][c] = ++n;
    while (todo.length) {
      const [y, x] = todo.pop();
      for (const [a, b] of [[y + 1, x], [y - 1, x], [y, x + 1], [y, x - 1]])
        if (old[a]?.[b] === id && !out[a][b]) { out[a][b] = n; todo.push([a, b]); }
    }
  }
  s.map = out;
  return s;
}
export const count = (s) => Math.max(0, ...s.map.flat());
const fresh = (s) => count(s) + 1;

export function extent(s, id) {
  let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
  s.map.forEach((row, r) => row.forEach((v, c) => {
    if (v === id) { x0 = Math.min(x0, c); x1 = Math.max(x1, c); y0 = Math.min(y0, r); y1 = Math.max(y1, r); }
  }));
  return { x0, x1, y0, y1 };
}
// One new box over a rectangle of squares. What it covers is taken from the old boxes.
export function draw(s0, r0, c0, r1, c1, empty = false) {
  const s = copy(s0), id = empty ? 0 : fresh(s);
  for (let r = Math.min(r0, r1); r <= Math.max(r0, r1); r++)
    for (let c = Math.min(c0, c1); c <= Math.max(c0, c1); c++) s.map[r][c] = id;
  return normalize(s);
}
export function join(s0, a, b) {
  const s = copy(s0);
  s.map = s.map.map((r) => r.map((v) => (v === b ? a : v)));
  return normalize(s);
}
export function touching(s, a, b) {
  return s.map.some((row, r) => row.some((v, c) => v === a && (s.map[r + 1]?.[c] === b || s.map[r - 1]?.[c] === b || row[c + 1] === b || row[c - 1] === b)));
}
export function remove(s0, id) {
  const s = copy(s0); s.map = s.map.map((r) => r.map((v) => (v === id ? 0 : v)));
  return normalize(s);
}
// Cut a column (axis 'x') or row ('y') in two at `at` mm inside it
function cut(s, axis, i, at) {
  const v = axis === 'x' ? s.cols : s.rows;
  v.splice(i, 1, at, v[i] - at);
  if (axis === 'x') s.map.forEach((r) => r.splice(i, 0, r[i]));
  else s.map.splice(i, 0, [...s.map[i]]);
}
// Make sure a grid line runs through the middle of a box; returns the index after that line
function middle(s, id, axis) {
  const e = extent(s, id), v = axis === 'x' ? s.cols : s.rows;
  const a = total(v, axis === 'x' ? e.x0 : e.y0), b = total(v, (axis === 'x' ? e.x1 : e.y1) + 1);
  return b - a < 2 * MIN ? -1 : lineAt(s, axis, (a + b) / 2);
}
// A grid line exactly at `at` mm; returns its index. Old lines closer than SNAP move onto it,
// so the new boxes get exactly equal sizes and the neighbours stay lined up with them.
function lineAt(s, axis, at) {
  const v = axis === 'x' ? s.cols : s.rows, drop = axis === 'x' ? (i) => s.map.forEach((r) => r.splice(i, 1)) : (i) => s.map.splice(i, 1);
  let p = 0, i = v.length;
  for (let k = 0; k < v.length; k++) {
    if (Math.abs(p - at) < 0.05) { i = k; break; }
    if (at < p + v[k] - 0.05) { cut(s, axis, k, at - p); i = k + 1; break; }
    p += v[k];
  }
  if (i - 1 > 0 && v[i - 1] < SNAP) { v[i - 2] += v[i - 1]; v.splice(i - 1, 1); drop(i - 1); i--; } // old line just before
  if (i > 0 && i < v.length - 1 && v[i] < SNAP) { v[i + 1] += v[i]; v.splice(i, 1); drop(i); } // old line just after
  return i;
}
// Merge slivers: a column or row under 3 mm goes to its neighbour
export function heal(s0) {
  const s = copy(s0);
  for (const [v, drop] of [[s.cols, (i) => s.map.forEach((r) => r.splice(i, 1))], [s.rows, (i) => s.map.splice(i, 1)]])
    for (let i = v.length - 1; i >= 0 && v.length > 1; i--) if (v[i] < SNAP) { v[i ? i - 1 : 1] += v[i]; v.splice(i, 1); drop(i); }
  return s.cols.length === s0.cols.length && s.rows.length === s0.rows.length ? s0 : normalize(s);
}
// Drop grid lines that no box edge uses
export function tidy(s0) {
  const s = copy(s0);
  for (let c = s.cols.length - 1; c > 0; c--) if (s.map.every((r) => r[c] === r[c - 1])) { s.cols[c - 1] += s.cols[c]; s.cols.splice(c, 1); s.map.forEach((r) => r.splice(c, 1)); }
  for (let r = s.rows.length - 1; r > 0; r--) if (s.map[r].every((v, c) => v === s.map[r - 1][c])) { s.rows[r - 1] += s.rows[r]; s.rows.splice(r, 1); s.map.splice(r, 1); }
  return s.cols.length === s0.cols.length && s.rows.length === s0.rows.length ? s0 : s;
}
// Divide a set of boxes, seen as one block, into n equal boxes along an axis
function divide(s, ids, axis, n) {
  const ext = ids.map((i) => extent(s, i)), v = axis === 'x' ? s.cols : s.rows, lo = axis === 'x' ? 'x0' : 'y0', hi = axis === 'x' ? 'x1' : 'y1';
  const a = total(v, Math.min(...ext.map((e) => e[lo]))), b = total(v, Math.max(...ext.map((e) => e[hi])) + 1);
  if ((b - a) / n < 2 * MIN) return null;
  for (let k = 1; k < n; k++) lineAt(s, axis, a + ((b - a) * k) / n);
  const mids = []; v.reduce((p, w) => { mids.push(p + w / 2); return p + w; }, 0);
  const base = fresh(s), set = new Set(ids);
  s.map = s.map.map((row, r) => row.map((id, c) => (set.has(id) ? base + Math.min(n - 1, Math.floor(((mids[axis === 'x' ? c : r] - a) / (b - a)) * n)) : id)));
  return normalize(s);
}
export function split(s0, id, axis, n) { return divide(copy(s0), [id], axis, n) ?? s0; }
// One more box in row or column i. Neighbouring boxes of the same depth share their stretch again.
// Boxes that lie only in that row come first, then the ones that reach into other rows.
export function addInLine(s0, axis, i) {
  const s = copy(s0), along = axis === 'row' ? 'x' : 'y';
  const line = axis === 'row' ? s.map[i] : s.map.map((r) => r[i]), v = axis === 'row' ? s.cols : s.rows;
  const span = (id) => { const e = extent(s, id); return axis === 'row' ? [e.y0, e.y1] : [e.x0, e.x1]; };
  const full = (id) => { const e = extent(s, id); return s.map.slice(e.y0, e.y1 + 1).every((r) => r.slice(e.x0, e.x1 + 1).every((x) => x === id)); };
  const wide = (r) => { const [a, b] = r.key.split(',').map(Number); return b - a; };
  const runs = []; let run = null;
  line.forEach((id, k) => {
    const key = id && full(id) ? span(id).join() : null;
    if (key && run?.key === key) { run.len += v[k]; if (!run.ids.includes(id)) run.ids.push(id); }
    else { run = key ? { key, ids: [id], len: v[k] } : null; if (run) runs.push(run); }
  });
  for (const r of runs.sort((a, b) => wide(a) - wide(b) || b.len - a.len)) { const next = divide(copy(s0), r.ids, along, r.ids.length + 1); if (next) return tidy(next); }
  return s0;
}
export function halve(s0, id, axis) {
  const s = copy(s0), i = middle(s, id, axis), n = fresh(s);
  if (i < 0) return s0;
  s.map = s.map.map((row, r) => row.map((v, c) => (v === id && (axis === 'x' ? c : r) >= i ? n : v)));
  return normalize(s);
}
// Give one corner quarter its own box, which leaves an L. where: 'bl','br','fl','fr' (back/front, left/right)
export function corner(s0, id, where) {
  const s = copy(s0), x = middle(s, id, 'x'), y = middle(s, id, 'y'), n = fresh(s);
  if (x < 0 || y < 0) return s0;
  s.map = s.map.map((row, r) => row.map((v, c) =>
    (v === id && (where[0] === 'b') === (r < y) && (where[1] === 'l') === (c < x) ? n : v)));
  return normalize(s);
}
export function addLine(s0, axis) {
  const s = copy(s0), v = axis === 'x' ? s.cols : s.rows; let n = fresh(s);
  v.push(total(v) / v.length);
  if (axis === 'x') s.map.forEach((r) => r.push(n++));
  else s.map.push(s.cols.map(() => n++));
  return normalize(fit(s));
}
export function dropLine(s0, axis, i) {
  const s = copy(s0), v = axis === 'x' ? s.cols : s.rows;
  if (v.length < 2) return s0;
  v.splice(i, 1);
  if (axis === 'x') s.map.forEach((r) => r.splice(i, 1)); else s.map.splice(i, 1);
  return normalize(fit(s));
}
// Set one size; the others share the difference
export function setSize(s0, axis, i, mm) {
  const s = copy(s0), v = axis === 'x' ? s.cols : s.rows, all = total(v), rest = all - v[i];
  if (v.length < 2) return s0;
  const least = Math.min(...v.filter((_, k) => k !== i));
  const max = all - rest * Math.min(1, MIN / least);
  const to = Math.max(MIN, Math.min(max, mm)), k = (all - to) / rest;
  v.forEach((x, j) => { v[j] = j === i ? to : x * k; });
  return s;
}
// Move the line after column / row i by d mm
export function moveLine(s0, axis, i, d) {
  const s = copy(s0), v = axis === 'x' ? s.cols : s.rows;
  d = Math.max(MIN - v[i], Math.min(v[i + 1] - MIN, d));
  v[i] += d; v[i + 1] -= d;
  return s;
}
export function grid(s0, nc, nr) {
  const s = copy(s0); s.cols = Array(nc).fill(1); s.rows = Array(nr).fill(1);
  s.map = s.rows.map((_, r) => s.cols.map((_, c) => r * nc + c + 1));
  return fit(s);
}
// Text form, the same one the OpenSCAD file reads
export function toText(s) {
  if (count(s) > LETTERS.length) return null;
  return {
    map: s.map.map((r) => r.map((v) => (v ? LETTERS[v - 1] : '.')).join('')).join('/'),
    columns: s.cols.map(r2).join(','), rows: s.rows.map(r2).join(','),
  };
}
export function fromText(s0, t) {
  const lines = String(t.map || '').replace(/ /g, '').split('/').filter(Boolean);
  if (!lines.length || lines.length > 60) throw Error('The map is empty or too long.');
  const nc = Math.max(...lines.map((l) => l.length));
  if (nc > 60) throw Error('The map is too wide.');
  const ids = {}; let n = 0;
  const s = copy(s0);
  s.map = lines.map((l) => Array.from({ length: nc }, (_, c) => {
    const ch = l[c] ?? '.'; return ch === '.' ? 0 : (ids[ch] ??= ++n);
  }));
  const [w, d] = area(s);
  const read = (txt, k, all) => {
    const p = String(txt || '').replace(/ /g, '').split(',').filter(Boolean);
    const e = Array.from({ length: k }, (_, i) => p[i] ?? p[p.length - 1] ?? '1');
    const v = e.map((x) => (x === '*' ? 0 : Number(x)));
    if (v.some((x, i) => !(x > 0) && e[i] !== '*')) throw Error('Sizes must be numbers or *.');
    const stars = e.filter((x) => x === '*').length, sum = total(v);
    return stars ? e.map((x, i) => (x === '*' ? Math.max(5, (all - sum) / stars) : v[i])) : v;
  };
  s.cols = read(t.columns, nc, w); s.rows = read(t.rows, lines.length, d);
  return normalize(fit(s));
}
export const PRESETS = [
  ['Desk drawer', 'AAEGJ/BBEGJ/CCFHK/DDFIL', '', ''],
  // a fifth entry sets the drawer and box values as well
  ['Luna', 'AAABCD/AAABCC/EFGHIJ/EFGHKL', '79.6,79.6,79.6,*,*,*', '1,1,1,1', {
    width: 600, depth: 470, height: 75, clearance: 1, style: 'boxes', wall: 2, floor: 1.6, radius: 15, angle: 4, fillet: 3, gap: 0,
    connectors: 'flush', grip: 8, play: 0.15, snap: 0.3, bedW: 256, bedD: 256, color: '#000000', color2: '#3A3D42' }],
  ['Mixed sizes with an L', 'ABDDE/ACDDE/FFGGH/FIGGH/JJKLH/JJKLH', '100,100,50,50,100', '50,50,50,50,50,50'],
  ['Even grid', 'ABCD/EFGH/IJKL', '', ''],
  ['Cutlery', 'ABCDE/ABCDE/FFFFE', '1,1,1,1,1.2', '1,1.6,1'],
  ['Small parts', 'ABCDEF/GHIJKL/MMNNOO/PPPQQQ', '', '1,1,1,1.4'],
  ['Pens and papers', 'AAAB/CDDB/CDDE/FFGE', '1,1,1,1.2', '0.7,1,1,0.8'],
];

// One text with the whole design, for the single field in the MakerWorld model (see makerworld/parts/logic.scad.part)
const FIELDS = ['width', 'depth', 'clearance', 'height', 'wall', 'radius', 'angle', 'floor', 'fillet', 'gap'];
const TYPES = ['off', 'flush', 'top'];
export function toCode(s) {
  const t = toText(s); if (!t) return null;
  return ['DO2', ...FIELDS.map((k) => r2(s[k])), TYPES.indexOf(s.connectors), r2(s.grip), r2(s.play), s.style === 'tray' ? 'T' : 'L',
    t.map.replaceAll('/', '-'), t.columns.replaceAll(',', '-'), t.rows.replaceAll(',', '-'), r2(s.snap)].join('_');
}
export function fromCode(code) {
  const k = String(code).trim().split('_');
  if (!(k.length === 18 && k[0] === 'DO1') && !(k.length === 19 && k[0] === 'DO2')) return null;
  const o = { map: k[15].replaceAll('-', '/'), columns: k[16].replaceAll('-', ','), rows: k[17].replaceAll('-', ',') };
  FIELDS.forEach((f, i) => { o[f] = Number(k[i + 1]); });
  return { ...o, connectors: TYPES[k[11]] ?? 'flush', grip: Number(k[12]), play: Number(k[13]), style: k[14] === 'T' ? 'tray' : 'boxes', ...(k[18] !== undefined && { snap: Number(k[18]) }) };
}
