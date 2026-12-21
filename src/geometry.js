// Turns a layout into closed triangle meshes. No dependency except three's triangulation.
import { ShapeUtils, Vector2 } from 'three';
import { area, count, total } from './layout.js';

const SEG = 12; // points per quarter circle
const FSEG = 8; // steps in the floor rounding

// Corner loops around a set of squares, interior on the left. `touch`: squares that only
// meet at a corner count as connected.
function trace(inside, nr, nc, touch) {
  const at = (x, y) => y >= 0 && y < nr && x >= 0 && x < nc && inside(nr - 1 - y, x); // y up
  const out = new Map(), add = (x, y, d) => { const k = x + ',' + y; out.has(k) || out.set(k, []); out.get(k).push({ x, y, d, used: false }); };
  const D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  for (let y = 0; y < nr; y++) for (let x = 0; x < nc; x++) if (at(x, y)) {
    if (!at(x, y - 1)) add(x, y, 0);
    if (!at(x + 1, y)) add(x + 1, y, 1);
    if (!at(x, y + 1)) add(x + 1, y + 1, 2);
    if (!at(x - 1, y)) add(x, y + 1, 3);
  }
  const loops = [];
  for (const start of [...out.values()].flat()) {
    if (start.used) continue;
    const pts = []; let e = start;
    do {
      e.used = true;
      const nx = e.x + D[e.d][0], ny = e.y + D[e.d][1];
      const next = out.get(nx + ',' + ny).filter((o) => !o.used || o === start);
      const turn = (o) => (o.d - e.d + 4) % 4; // 1 = left, 3 = right
      const n = next.length > 1 ? next.find((o) => turn(o) === (touch ? 3 : 1)) ?? next[0] : next[0];
      if (turn(n) !== 0) pts.push({ x: nx, y: ny, a: D[e.d], b: D[n.d], convex: turn(n) === 1 });
      e = n;
    } while (e !== start);
    loops.push(pts);
  }
  return loops;
}
// Move a loop inwards by d and round its corners
function offset(loop, X, Y, d, convexR, concaveR) {
  const out = [];
  for (const p of loop) {
    const na = [-p.a[1], p.a[0]], nb = [-p.b[1], p.b[0]];
    const r = Math.max(0.05, p.convex ? convexR : concaveR), k = p.convex ? 1 : -1;
    const cx = X[p.x] + (d + k * r) * (na[0] + nb[0]), cy = Y[p.y] + (d + k * r) * (na[1] + nb[1]);
    for (let i = 0; i <= SEG; i++) {
      const t = (Math.PI / 2) * (i / SEG), c = Math.cos(t), s = Math.sin(t);
      out.push([cx - k * r * (na[0] * c + nb[0] * s), cy - k * r * (na[1] * c + nb[1] * s)]);
    }
  }
  return out;
}
const signed = (l) => l.reduce((a, p, i) => { const q = l[(i + 1) % l.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const within = (p, l) => { let r = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > p[1]) !== (l[j][1] > p[1]) && p[0] < ((l[j][0] - l[i][0]) * (p[1] - l[i][1])) / (l[j][1] - l[i][1]) + l[i][0]) r = !r; return r; };

let backup = null; // triangulation from the solid library, once it is loaded
class Mesh {
  constructor() { this.v = []; this.t = []; }
  ring(loop, z) { const n = this.v.length; for (const p of loop) this.v.push([p[0], p[1], z]); return Array.from(loop, (_, i) => n + i); }
  strip(a, b) { for (let i = 0; i < a.length; i++) { const j = (i + 1) % a.length; this.t.push([a[i], a[j], b[j]], [a[i], b[j], b[i]]); } }
  // rings: index lists, interior on the left. Nesting is worked out from the shapes.
  cap(rings, up) {
    const all = rings.map((ring) => { const pts = ring.map((i) => this.v[i]); return { ring, pts, a: signed(pts) }; });
    const outer = all.filter((l) => l.a > 0).map((l) => ({ ...l, holes: [] }));
    for (const h of all.filter((l) => l.a < 0)) {
      const owner = outer.filter((o) => o.a > -h.a && within(h.pts[0], o.pts)).sort((p, q) => p.a - q.a)[0];
      if (owner) owner.holes.push(h);
    }
    for (const o of outer) {
      const loops = [o, ...o.holes], ids = loops.flatMap((l) => l.ring);
      // Earcut can drop points on a straight line or fail with many aligned holes, which would leave
      // cracks. So: nudge points far below print precision, check the result, else turn and retry.
      const want = ids.length + 2 * o.holes.length - 2, size = loops.reduce((a, l) => a + l.a, 0);
      let best = null;
      for (let turn = 0; turn < 12 && !best; turn++) {
        const c = Math.cos(turn * 0.61), s = Math.sin(turn * 0.61);
        const [first, ...holes] = loops.map((l) => l.pts.map((p, i) => {
          const x = p[0] + 2e-4 * Math.sin(l.ring[i] * 12.9898), y = p[1] + 2e-4 * Math.sin(l.ring[i] * 78.233);
          return new Vector2(x * c - y * s, x * s + y * c);
        }));
        const tris = ShapeUtils.triangulateShape(first, holes).map((t) => t.map((i) => ids[i]));
        let sum = 0;
        for (const [a, b, c2] of tris) {
          const [p, q, r] = [a, b, c2].map((i) => this.v[i]);
          const n = ((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])) / 2;
          sum += Math.abs(n);
        }
        if (tris.length === want && Math.abs(sum - size) < 0.05) best = tris;
      }
      // last resort, slower but very robust
      if (!best && backup) { const tris = backup(loops.map((l) => l.pts.map((p) => [p[0], p[1]]))).map((t) => [...t].map((i) => ids[i])); if (tris.length === want) best = tris; }
      if (!best) throw Error('This shape could not be closed. Try a slightly different size.');
      // earcut keeps one winding for all triangles; the largest one shows which
      const area = ([a, b, c]) => { const [p, q, r] = [a, b, c].map((i) => this.v[i]); return (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]); };
      const ccw = area(best.reduce((m, t) => (Math.abs(area(t)) > Math.abs(area(m)) ? t : m))) > 0;
      for (const [a, b, c] of best) this.t.push(ccw === up ? [a, b, c] : [a, c, b]);
    }
  }
}
export function volume(m) {
  let s = 0;
  for (const [a, b, c] of m.t) { const p = m.v[a], q = m.v[b], r = m.v[c]; s += p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0]); }
  return s / 6;
}
// ---------- Profile of the walls ----------
// The rim keeps the size of the plan. With a wall angle the boxes get narrower towards the floor.
// Everything (boxes, openings, connectors) asks this one profile, so the parts always fit.
// Narrowest part of any box, and shortest straight side between two corners. Measured on the boxes
// themselves: two grid lines may be close together without any box being that small.
function measure(s) {
  const nr = s.rows.length, nc = s.cols.length; let width = 1e9, side = 1e9; const points = new Map();
  const runs = (n, get, size) => { for (let i = 0; i < n;) { const v = get(i); let w = 0; do w += size[i++]; while (i < n && get(i) === v); if (v) width = Math.min(width, w); } };
  for (let r = 0; r < nr; r++) runs(nc, (c) => s.map[r][c], s.cols);
  for (let c = 0; c < nc; c++) runs(nr, (r) => s.map[r][c], s.rows);
  const X = Array.from({ length: nc + 1 }, (_, i) => total(s.cols, i)), Y = Array.from({ length: nr + 1 }, (_, i) => total(s.rows) - total(s.rows, nr - i));
  const look = (loops) => { for (const l of loops) l.forEach((p, i) => { const q = l[(i + 1) % l.length];
    side = Math.min(side, Math.abs(X[p.x] - X[q.x]) + Math.abs(Y[p.y] - Y[q.y])); points.set(p.x + ',' + p.y, [X[p.x], Y[p.y]]); }); };
  for (let id = 1; id <= count(s); id++) look(trace((r, c) => s.map[r][c] === id, nr, nc, false));
  if (s.style === 'tray') look(trace((r, c) => s.map[r][c] > 0, nr, nc, true));
  return { width, side: Math.min(width, side), points, X, Y };
}
export function limits(s) {
  const { width: least, side } = measure(s), tray = s.style === 'tray', H = s.height;
  const a = (s.angle * Math.PI) / 180, thick = tray ? 0 : s.wall / Math.cos(a), half = least / 2 - (tray ? s.wall : s.gap) / 2;
  const spare = half - thick - 2, slope = Math.max(0, Math.min(Math.tan(a), spare / H)), lean = slope * H;
  const R = Math.max(0.05, Math.min(s.radius, side / 2 - (tray ? s.wall : s.gap) / 2 - 0.5));
  return {
    R, slope, thick, least, H, edge: (tray ? s.wall : s.gap) / 2,
    Rb: Math.max(0.05, Math.min(Math.max(R - lean, R / 2), half - lean - 0.25)), // corner radius at the floor
    F: Math.max(0, Math.min(s.fillet, half - thick - lean - 0.5, H - s.floor - 0.5)),
    open: spare > 0 && H > s.floor + 1, angle: (Math.atan(slope) * 180) / Math.PI,
  };
}
// Outline at height z, `extra` mm inside the outer face (+ floor rounding f)
function level(loop, X, Y, L, z, extra, f = 0) {
  const u = Math.min(1, Math.max(0, (L.H - z) / L.H));
  const convex = Math.max(0.05, (1 - u) * Math.max(0.05, L.R - extra) + u * Math.max(0.05, L.Rb - extra) - f);
  return offset(loop, X, Y, L.edge + L.slope * L.H * u + extra + f, convex, 2 * L.R - convex);
}
// The opening of a box from the rim to the floor. Joins `first` (rim rings) or returns its own.
function hollow(m, loops, X, Y, L, floor, first) {
  let prev = first, top = null;
  const step = (z, f) => {
    const rings = loops.map((l) => m.ring(level(l, X, Y, L, z, L.thick, f), z));
    if (prev) rings.forEach((r, i) => m.strip(prev[i], r)); else top = rings;
    prev = rings;
  };
  step(L.H, 0);
  const n = L.F > 0 ? FSEG : 0;
  for (let i = n; i >= 0; i--) { const a = n ? (Math.PI / 2) * (i / n) : 0; step(floor + (n ? L.F * (1 - Math.cos(a)) : 0), n ? L.F * (1 - Math.sin(a)) : 0); }
  m.cap(prev, true);
  return top;
}
// A closed body through rows of [z, extra, shape height]: at height z it has the outline the
// walls have at `shape height` (default z), `extra` mm inside the outer face
function stack(loops, X, Y, L, rows) {
  const m = new Mesh(); let prev = null;
  for (const [z, extra, at = z] of rows) { const rings = loops.map((l) => m.ring(level(l, X, Y, L, at, extra), z)); prev ? rings.forEach((r, i) => m.strip(prev[i], r)) : m.cap(rings, false); prev = rings; }
  m.cap(prev, true);
  return m;
}
// A closed block between two heights; above the rim it goes straight up
function block(loops, X, Y, L, extra, z0, z1) {
  const m = new Mesh(), zs = [z0, ...(z1 > L.H && z0 < L.H ? [L.H] : []), z1];
  let prev = null;
  for (const z of zs) { const rings = loops.map((l) => m.ring(level(l, X, Y, L, z, extra), z)); prev ? rings.forEach((r, i) => m.strip(prev[i], r)) : m.cap(rings, false); prev = rings; }
  m.cap(prev, true);
  return m;
}

// ---------- Connectors ----------
// Every grid point where the rounded corners of at least two boxes meet gets one.
export const KINDS = { 1234: '4 corners', 1123: '2 corners and a wall', '0012': '2 corners at the drawer edge' };
// `missed` counts places where the next corner is too close for a connector.
export function junctions(s, L = limits(s)) {
  const nr = s.rows.length, nc = s.cols.length, out = [];
  out.missed = 0;
  if (s.style === 'tray' || s.connectors === 'off') return out;
  const { points, X, Y } = measure(s), room = 2 * (connectorSize(s, L).radius + s.play) - 1e-6;
  const at = (x, y) => (x < 0 || y < 0 || x >= nc || y >= nr ? 0 : s.map[nr - 1 - y][x]);
  for (let y = 0; y <= nr; y++) for (let x = 0; x <= nc; x++) {
    const q = [at(x - 1, y - 1), at(x, y - 1), at(x, y), at(x - 1, y)]; // counter-clockwise from front left
    const corners = q.filter((v, k) => v && v !== q[(k + 1) % 4] && v !== q[(k + 3) % 4]).length;
    if (corners < 2 || new Set(q.filter(Boolean)).size < 2) continue;
    if ([...points.values()].some(([a, b]) => { const d = Math.hypot(a - X[x], b - Y[y]); return d > 1e-6 && d < room; })) { out.missed++; continue; }
    let best = null;
    for (let k = 0; k < 4; k++) {
      const seen = []; const key = [0, 1, 2, 3].map((i) => { const v = q[(i + k) % 4]; if (!v) return 0; if (!seen.includes(v)) seen.push(v); return seen.indexOf(v) + 1; }).join('');
      if (!best || key < best.kind) best = { kind: key, turn: k };
    }
    out.push({ x, y, boxes: [...new Set(q.filter(Boolean))], ...best });
  }
  return out;
}
export function connectorSize(s, L = limits(s)) {
  const lip = 1.6, cap = 1.6, reach = L.edge + L.thick + s.play / 2 + lip + 4;
  const grip = Math.max(1, Math.min(s.grip, L.H - s.floor - L.F - cap - 1));
  // heights: top of the cap, its underside, the tips of the clipsand the snap bead
  const top = s.connectors === 'top' ? L.H + cap : L.H, under = top - cap, low = under - grip;
  const snap = Math.max(0, Math.min(s.snap ?? 0, lip - 0.6, grip / 4)), b0 = low + 0.5, b1 = b0 + 0.6 + 2 * snap;
  return { lip, cap, grip, top, under, low, snap, b0, b1, radius: Math.min(L.least / 2 - Math.max(0.5, s.play / 2), Math.max(L.R + L.edge + 1, reach)) };
}
// The library's objects live outside the browser's memory management: keep() notes each one, build() frees them
let kept = [];
const keep = (o) => { kept.push(o); return o; };
const release = () => { kept.forEach((o) => o.delete()); kept = []; };
const toSolid = (wasm, m) => {
  const v = new Float32Array(m.v.length * 3), t = new Uint32Array(m.t.length * 3);
  m.v.forEach((p, i) => v.set(p, i * 3)); m.t.forEach((p, i) => t.set(p, i * 3));
  return keep(new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: v, triVerts: t })));
};
const toMesh = (solid) => {
  const g = solid.getMesh(), m = new Mesh(), n = g.numProp;
  for (let i = 0; i < g.vertProperties.length; i += n) m.v.push([g.vertProperties[i], g.vertProperties[i + 1], g.vertProperties[i + 2]]);
  for (let i = 0; i < g.triVerts.length; i += 3) m.t.push([g.triVerts[i], g.triVerts[i + 1], g.triVerts[i + 2]]);
  return m;
};
// Built in place, around x = y = 0, on four big squares with the same corner profile as the real boxes
function connector(wasm, s, L, kind) {
  const { Manifold, CrossSection } = wasm, C = connectorSize(s, L), big = 4 * (C.radius + L.R) + 2 * L.slope * L.H, P = [-big, 0, big];
  const q = [...kind].map(Number), at = (r, c) => q[r === 1 ? c : 3 - c]; // row 1 is the front
  const ids = [...new Set(q.filter(Boolean))], of = (id) => trace((r, c) => at(r, c) === id, 2, 2, false);
  const { top, under, low, snap: S, b0, b1 } = C, up = L.H + 5;
  const all = (rows) => keep(Manifold.union(ids.map((id) => toSolid(wasm, stack(of(id), P, P, L, rows)))));
  let disc = keep(CrossSection.circle(C.radius, 96));
  q.forEach((v, k) => { if (!v) { const [x, y] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][k], e = L.edge; // stay off the drawer wall
    disc = keep(disc.subtract(keep(keep(CrossSection.square([big, big])).translate([x < 0 ? -big + e : -e, y < 0 ? -big + e : -e])))); } });
  const column = (a, b) => keep(keep(disc.extrude(b - a)).translate([0, 0, a]));
  const half = s.play / 2, outer = L.thick + half, inner = outer + C.lip, deep = low - 1; // play is the total of both sides
  const inside = all([[deep, inner], [L.H, inner], [up, inner]]);
  // clips: they follow the slanted inside of the wall; the snap bead bulges towards the wall near the tip
  const bead = S > 0 ? [[b0, outer], [b0 + S, outer - S], [b1 - S, outer - S], [b1, outer]] : [];
  let clips = keep(keep(column(low, under + 0.2).intersect(all([[deep, outer], ...bead, [L.H, outer], [up, outer]]))).subtract(inside));
  // the filling between the rounded corners. It follows the slant of the outside of the walls,
  // so both sides of the slot are parallel to the wall
  const solids = keep(CrossSection.union(ids.flatMap((id) => of(id).map((l) => keep(new CrossSection([level(l, P, P, L, L.H, -half)]))))));
  const pocket = keep(keep(keep(keep(disc.subtract(solids)).offset(-0.4, 'Round')).offset(0.4, 'Round', 2, 24)).offset(L.slope * (L.H - low) + 0.01, 'Round', 2, 24));
  const filler = keep(keep(column(low, under + 0.2).subtract(all([[deep, -half], [L.H, -half], [up, -half]]))).intersect(keep(keep(pocket.extrude(under - low + 2)).translate([0, 0, low - 1]))));
  const bits = [keep(column(under, top).subtract(inside)), clips];
  if (!filler.isEmpty()) bits.push(filler);
  return toMesh(keep(Manifold.union(bits)));
}
// Where a box gets connector features: every outside corner, so that boxes of the same size are the same
// part wherever they stand, and every connector that touches its straight sides
function features(s, loops, joints, id) {
  if (s.style === 'tray' || s.connectors === 'off') return [];
  const out = new Map();
  for (const l of loops) for (const p of l) if (p.convex) out.set(p.x + ',' + p.y, [p.x, p.y]);
  for (const j of joints) if (j.boxes.includes(id)) out.set(j.x + ',' + j.y, [j.x, j.y]);
  return [...out.values()];
}
// Snap groove and rim seat at each feature point
function fit(wasm, s, L, C, box, loops, X, Y, points) {
  const { Manifold } = wasm, near = (r, z0, z1) => keep(Manifold.union(points.map(([x, y]) => keep(keep(Manifold.cylinder(z1 - z0, r, r, 96)).translate([X[x], Y[y], z0])))));
  const reach = C.radius + 1, S = C.snap, solid = (rows) => toSolid(wasm, stack(loops, X, Y, L, rows));
  let b = toSolid(wasm, box);
  if (S > 0) {
    const g0 = C.b0 - s.play / 2, g1 = C.b1 + s.play / 2, t = L.thick;
    b = keep(b.subtract(keep(solid([[g0, t], [g0 + S, t - S], [g1 - S, t - S], [g1, t]]).intersect(near(reach, g0 - 1, g1 + 1)))));
  }
  if (s.connectors === 'flush') b = keep(b.subtract(near(C.radius + s.play / 2, L.H - C.cap, L.H + 5)));
  return toMesh(b);
}

// The same text for the same box, whichever way round it stands in the drawer
function shapeKey(corners, seats) {
  const keys = []; let c = corners, t = seats;
  for (let k = 0; k < 4; k++) {
    const x0 = Math.min(...c.map((p) => p[0])), y0 = Math.min(...c.map((p) => p[1]));
    const text = (v) => v.map((p) => Math.round((p[0] - x0) * 10) + ':' + Math.round((p[1] - y0) * 10)).sort().join(' ');
    keys.push(text(c) + '|' + text(t));
    const turn = (p) => [-p[1], p[0]]; c = c.map(turn); t = t.map(turn);
  }
  return keys.sort()[0];
}
export function build(s, wasm) {
  try { return make(s, wasm); } finally { release(); }
}
function make(s, wasm) {
  const nr = s.rows.length, nc = s.cols.length, L = limits(s);
  backup = wasm?.triangulate ?? null;
  if (!L.open) return { parts: [], links: [], error: `The narrowest box is only ${Math.round(L.least * 10) / 10} mm wide, too small for these walls. Make it wider or the walls thinner.` };
  const depth = area(s)[1];
  const X = Array.from({ length: nc + 1 }, (_, i) => total(s.cols, i));
  const Y = Array.from({ length: nr + 1 }, (_, i) => depth - total(s.rows, nr - i));
  const parts = [], links = [], joints = wasm ? junctions(s, L) : [], C = connectorSize(s, L);
  if (s.style === 'tray') {
    const m = new Mesh();
    const loops = trace((r, c) => s.map[r][c] > 0, nr, nc, true);
    const edge = loops.map((l) => offset(l, X, Y, -s.wall / 2, L.R, L.R));
    const low = edge.map((l) => m.ring(l, 0)), high = edge.map((l) => m.ring(l, s.height));
    m.cap(low, false); low.forEach((r, i) => m.strip(r, high[i]));
    const rim = [...high];
    for (let id = 1; id <= count(s); id++)
      for (const ring of hollow(m, trace((r, c) => s.map[r][c] === id, nr, nc, false), X, Y, L, s.floor, null)) rim.push([...ring].reverse());
    if (loops.length) { m.cap(rim, true); parts.push({ id: 0, mesh: m, rect: true }); }
  } else {
    for (let id = 1; id <= count(s); id++) {
      const loops = trace((r, c) => s.map[r][c] === id, nr, nc, false);
      let m = new Mesh();
      const low = loops.map((l) => m.ring(level(l, X, Y, L, 0, 0), 0)), high = loops.map((l) => m.ring(level(l, X, Y, L, s.height, 0), s.height));
      m.cap(low, false); low.forEach((r, i) => m.strip(r, high[i]));
      hollow(m, loops, X, Y, L, s.floor, high);
      const seats = wasm ? features(s, loops, joints, id) : [];
      if (seats.length) m = fit(wasm, s, L, C, m, loops, X, Y, seats);
      parts.push({ id, mesh: m, rect: loops.length === 1 && loops[0].length === 4,
        key: shapeKey(loops.flat().map((p) => [X[p.x], Y[p.y]]), seats.map(([x, y]) => [X[x], Y[y]])) });
    }
    // Numbers: the same box shape has the same number, counted from the back left
    const numbers = new Map();
    for (const p of parts) {
      p.number = numbers.get(p.key) ?? numbers.size + 1; numbers.set(p.key, p.number);
      if (wasm) p.mesh = engrave(wasm, p.mesh, p.number, labelSpot(s, p.id, X, Y), L);
    }
  }
  const made = {};
  for (const j of joints) {
    const mesh = (made[j.kind] ??= connector(wasm, s, L, j.kind));
    links.push({ ...j, mesh, key: j.kind, link: true, rect: true, at: [X[j.x], Y[j.y]] });
  }
  for (const p of [...parts, ...links]) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const v of p.mesh.v) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); }
    p.x = x0; p.y = y0; p.w = x1 - x0; p.d = y1 - y0; p.cm3 = volume(p.mesh) / 1000;
  }
  return { parts, links, limits: L, missed: joints.missed ?? 0 };
}
// Middle of the largest rectangle of squares of a box, and its size: where the number goes
export function labelSpot(s, id, X, Y) {
  const nr = s.rows.length, nc = s.cols.length, of = (r, c) => s.map[r]?.[c] === id, yAt = (r) => Y[nr - r];
  let best = null;
  for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) if (of(r, c)) {
    let c1 = c; while (of(r, c1 + 1)) c1++;
    let r1 = r; const full = (q) => { for (let i = c; i <= c1; i++) if (!of(q, i)) return false; return true; };
    while (full(r1 + 1)) r1++;
    const w = X[c1 + 1] - X[c], d = yAt(r) - yAt(r1 + 1);
    if (!best || w * d > best.w * best.d) best = { x: X[c] + w / 2, y: yAt(r1 + 1) + d / 2, w, d };
  }
  return best;
}
// Seven-segment digits: simple shapes that print cleanly as an engraving
const SEGMENTS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
export function digits(n, h) {
  const w = h * 0.55, t = h * 0.15, gap = h * 0.22, out = [], text = String(n);
  const bar = { a: [0, h - t, w, t], b: [w - t, h / 2, t, h / 2], c: [w - t, 0, t, h / 2], d: [0, 0, w, t], e: [0, 0, t, h / 2], f: [0, h / 2, t, h / 2], g: [0, (h - t) / 2, w, t] };
  [...text].forEach((ch, i) => { for (const k of SEGMENTS[+ch]) { const [x, y, a, b] = bar[k]; out.push([x + i * (w + gap), y, a, b]); } });
  return { rects: out, width: text.length * (w + gap) - gap, height: h };
}
// The number, cut 0.2 mm into the underside. Mirrored, so it reads right when the box is turned over.
const ENGRAVE = 0.2;
function engrave(wasm, mesh, n, spot, L) {
  const { Manifold } = wasm, room = Math.min(spot.w, spot.d) - 2 * L.slope * L.H - 2 * L.Rb;
  const h = Math.min(16, room * 0.5); if (!spot || h < 4) return mesh;
  const g = digits(n, h);
  const cut = keep(Manifold.union(g.rects.map(([x, y, a, b]) => keep(keep(Manifold.cube([a + 0.01, b + 0.01, ENGRAVE + 1])).translate([spot.x + g.width / 2 - x - a, spot.y - h / 2 + y, -1])))));
  return toMesh(keep(toSolid(wasm, mesh).subtract(cut)));
}
// Connectors print upside down, flat side on the bed
function flip(m) {
  const top = m.v.reduce((a, v) => Math.max(a, v[2]), -1e9), f = new Mesh();
  f.v = m.v.map(([x, y, z]) => [x, -y, top - z]); f.t = m.t;
  return f;
}
// Same shape = same part: [{parts, mesh, w, d, ...}], ready to print
export function group(parts) {
  const g = new Map();
  for (const p of parts) {
    const key = (p.link ? 'link' : 'box') + (p.key ?? '');
    if (g.has(key)) { g.get(key).parts.push(p); continue; }
    const mesh = p.link ? flip(p.mesh) : p.mesh;
    g.set(key, { parts: [p], w: p.w, d: p.d, rect: p.rect, link: p.link, kind: p.kind, cm3: p.cm3, mesh, x: p.x, y: p.link ? -(p.y + p.d) : p.y });
  }
  return [...g.values()];
}
const SPACE = 4;
export function fitsBed(p, s) { return (p.w <= s.bedW && p.d <= s.bedD) || (p.d <= s.bedW && p.w <= s.bedD); }
// Boxes first, connectors on plates of their own, so each plate needs one color only
export const pack = (groups, s) => [...shelves(groups.filter((g) => !g.link), s), ...shelves(groups.filter((g) => g.link), s)];
// Put parts on plates, deepest first, in shelves. Returns [[{group, x, y, turn}]]
function shelves(groups, s) {
  const items = groups.flatMap((g) => g.parts.map(() => {
    const turn = !(g.w <= s.bedW && g.d <= s.bedD) && g.d <= s.bedW && g.w <= s.bedD;
    return { group: g, turn, w: turn ? g.d : g.w, d: turn ? g.w : g.d };
  })).sort((a, b) => b.d - a.d || b.w - a.w);
  const plates = [];
  for (const it of items) {
    let done = false;
    for (const p of plates) {
      const shelf = p.find((h) => h.x + it.w <= s.bedW && it.d <= h.h);
      if (shelf) { it.x = shelf.x; it.y = shelf.y; shelf.x += it.w + SPACE; shelf.items.push(it); done = true; break; }
      const last = p[p.length - 1], y = last.y + last.h + SPACE;
      if (y + it.d <= s.bedD) { it.x = 0; it.y = y; p.push({ x: it.w + SPACE, y, h: it.d, items: [it] }); done = true; break; }
    }
    if (!done) { it.x = 0; it.y = 0; plates.push([{ x: it.w + SPACE, y: 0, h: it.d, items: [it] }]); }
  }
  return plates.map((p) => p.flatMap((h) => h.items));
}
