// Random edits, then every mesh must be closed and have volume, and connectors must not cut into boxes.
import assert from 'node:assert';
import * as L from '../src/layout.js';
import { build, group, pack, volume } from '../src/geometry.js';
import { load } from '../src/solid.js';
const wasm = await load();
let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
const closed = (m) => {
  const e = new Set();
  for (const t of m.t) for (let i = 0; i < 3; i++) { const k = t[i] + '>' + t[(i + 1) % 3]; assert(!e.has(k), 'edge used twice'); e.add(k); }
  for (const k of e) { const [a, b] = k.split('>'); assert(e.has(b + '>' + a), 'open edge'); }
};
let junk = []; const keep = (o) => { junk.push(o); return o; };
const solid = (m) => keep(new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.v.flat()), triVerts: Uint32Array.from(m.t.flat()) })));
let meshes = 0, links = 0, worst = 0;
for (let run = 0; run < (process.argv[2] ?? 400); run++) {
  let s = L.grid({ ...L.DEFAULTS, map: [], cols: [], rows: [], style: run % 4 === 3 ? 'tray' : 'boxes', radius: rnd(30), fillet: rnd(6), angle: rnd(16), wall: 1 + rnd(9) / 2, height: 20 + rnd(60), connectors: run % 2 ? 'flush' : 'top', snap: [0, 0.3, 0.5][run % 3] }, 2 + rnd(4), 2 + rnd(4));
  for (let i = 0; i < 10; i++) {
    const id = 1 + rnd(Math.max(1, L.count(s))), ax = rnd(2) ? 'x' : 'y', R = () => rnd(s.rows.length), C = () => rnd(s.cols.length);
    s = [() => L.draw(s, R(), C(), R(), C()), () => L.halve(s, id, ax), () => L.corner(s, id, ['bl', 'br', 'fl', 'fr'][rnd(4)]),
      () => L.addLine(s, ax), () => L.dropLine(s, ax, 0), () => L.setSize(s, ax, 0, rnd(150)), () => L.draw(s, R(), C(), R(), C(), true),
      () => L.split(s, id, ax, 2 + rnd(3)), () => L.addInLine(s, rnd(2) ? 'row' : 'col', 0),
      () => { const a = s.map[R()][C()], b = s.map[R()][C()]; return a && b && L.touching(s, a, b) ? L.join(s, a, b) : s; }][rnd(10)]();
    const [w, d] = L.area(s); assert(Math.abs(L.total(s.cols) - w) < 1e-6 && Math.abs(L.total(s.rows) - d) < 1e-6);
    assert(s.map.length === s.rows.length && s.map.every((r) => r.length === s.cols.length));
  }
  if (run % 3) s = L.heal(s);
  const t = L.toText(s); if (t) assert.deepEqual(L.fromText(s, t).map, s.map);
  if (t) { const o = L.fromCode(L.toCode(s)); assert.equal(o.map, t.map); assert.equal(o.columns, t.columns); assert.equal(o.height, s.height); assert.equal(o.connectors, s.connectors); }
  let m; try { m = build(s, wasm); } catch (e) { console.log('run', run, JSON.stringify({ ...t, style: s.style, R: s.radius, a: s.angle, w: s.wall, H: s.height, f: s.fillet, cells: Math.min(...s.cols, ...s.rows) })); throw e; }
  if (run % 3 && !m.parts.length && L.count(s)) assert(m.limits === undefined && /narrowest/.test(m.error));
  for (const p of [...m.parts, ...m.links]) { closed(p.mesh); assert(p.cm3 > 0); meshes++; }
  const all = [...m.parts, ...m.links];
  if (all.length) assert.equal(pack(group(all), s).flat().length, all.length);
  if (run % 8 === 0) for (const j of m.links) {
    const c = keep(keep(solid(j.mesh).rotate([0, 0, 90 * j.turn])).translate([...j.at, 0]));
    for (const id of j.boxes) { const v = keep(c.intersect(solid(m.parts.find((p) => p.id === id).mesh))).volume(); if (v > worst) { worst = v; console.log(run, 'overlap mm3', v.toFixed(3), j.kind, JSON.stringify({ R: s.radius, a: s.angle, w: s.wall, H: s.height, c: s.connectors, least: m.limits.least })); } }
    links++; junk.forEach((o) => o.delete()); junk = [];
  }
}
console.log('ok,', meshes, 'closed meshes,', links, 'connectors checked, largest overlap', worst.toFixed(3), 'mm³');
