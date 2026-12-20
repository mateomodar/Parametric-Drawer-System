// STL, 3MF and ZIP writers. Everything runs in the browser.
const enc = new TextEncoder();
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = ~0; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
async function deflate(b) {
  if (typeof CompressionStream === 'undefined') return null;
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
}
// files: [[name, string | Uint8Array]]
export async function zip(files) {
  const body = [], dir = []; let pos = 0;
  for (const [name, data] of files) {
    const raw = typeof data === 'string' ? enc.encode(data) : data, n = enc.encode(name);
    const packed = await deflate(raw), use = packed && packed.length < raw.length ? packed : raw;
    const head = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x800], [4, use === raw ? 0 : 8], [6, 0], [8, 0x21]].forEach(([o, v]) => head.setUint16(o, v, true));
    head.setUint32(10, crc(raw), true); head.setUint32(14, use.length, true); head.setUint32(18, raw.length, true);
    head.setUint16(22, n.length, true);
    const h = new Uint8Array(head.buffer);
    body.push(Uint8Array.of(0x50, 0x4b, 3, 4), h, n, use);
    const tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, pos, true);
    dir.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), h, new Uint8Array(tail.buffer), n);
    pos += 30 + n.length + use.length;
  }
  const size = dir.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, pos, true);
  return new Uint8Array(await new Blob([...body, ...dir, end.buffer]).arrayBuffer());
}
export function stl(g) {
  const { v, t } = g.mesh, out = new DataView(new ArrayBuffer(84 + t.length * 50));
  out.setUint32(80, t.length, true);
  t.forEach((tri, i) => {
    const [a, b, c] = tri.map((k) => v[k]), o = 84 + i * 50;
    const u = [0, 1, 2].map((k) => b[k] - a[k]), w = [0, 1, 2].map((k) => c[k] - a[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
    n.forEach((x, k) => out.setFloat32(o + k * 4, x / l, true));
    [a, b, c].forEach((p, k) => { out.setFloat32(o + 12 + k * 12, p[0] - g.x, true); out.setFloat32(o + 16 + k * 12, p[1] - g.y, true); out.setFloat32(o + 20 + k * 12, p[2], true); });
  });
  return new Uint8Array(out.buffer);
}
const f = (n) => String(Math.round(n * 1e4) / 1e4);
// One plate: every box is its own named object
export async function threeMF(plate, s) {
  const groups = [...new Set(plate.map((i) => i.group))];
  const w = Math.max(...plate.map((i) => i.x + i.w)), d = Math.max(...plate.map((i) => i.y + i.d));
  const ox = (s.bedW - w) / 2, oy = (s.bedD - d) / 2;
  const objects = groups.map((g, i) => `<object id="${i + 2}" type="model" name="${g.name}" pid="1" pindex="${g.link ? 1 : 0}"><mesh><vertices>${
    g.mesh.v.map((p) => `<vertex x="${f(p[0] - g.x)}" y="${f(p[1] - g.y)}" z="${f(p[2])}"/>`).join('')}</vertices><triangles>${
    g.mesh.t.map((t) => `<triangle v1="${t[0]}" v2="${t[1]}" v3="${t[2]}"/>`).join('')}</triangles></mesh></object>`).join('\n');
  const items = plate.map((i) => `<item objectid="${groups.indexOf(i.group) + 2}" transform="${
    i.turn ? `0 1 0 -1 0 0 0 0 1 ${f(ox + i.x + i.w)} ${f(oy + i.y)} 0` : `1 0 0 0 1 0 0 0 1 ${f(ox + i.x)} ${f(oy + i.y)} 0`}"/>`).join('');
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ['3D/3dmodel.model', `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">Drawer organizer</metadata><resources><basematerials id="1"><base name="Filament" displaycolor="${s.color}FF"/><base name="Connectors" displaycolor="${s.color2}FF"/></basematerials>\n${objects}</resources><build>${items}</build></model>`],
  ]);
}
