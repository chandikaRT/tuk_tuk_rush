// Turns the downloaded prop pack in third_party/ into models the Defold game can use.
// The pack's licence allows using it in a game but not sharing its files, so game/assets/packs is not in Git.
// Without the download this makes plain boxes of the same size instead, so a fresh clone still builds.
// tools/bob.sh runs it before every build. To run it by hand: node tools/packs.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'third_party/indian-street-sampler/IndianStreet_FreeSampler_v1.0');
const OUT = path.join(ROOT, 'game/assets/packs'), TEXT = path.join(ROOT, 'game/render/packs');
const have = fs.existsSync(path.join(SRC, 'glb'));
// Only touch files that changed, so Defold doesn't rebuild everything
const write = (f, body) => { body = Buffer.from(body); if (fs.existsSync(f) && fs.readFileSync(f).equals(body)) return; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };

// name, file, part (which of the separate things in the file), size for the stand-in box, turn (which way the front faces)
const MODELS = [
  { name: 'chai_l', file: 'ChaiStall', size: [1.8, 2.1, 1.06], turn: 1 }, { name: 'chai_r', file: 'ChaiStall', size: [1.8, 2.1, 1.06], turn: -1 },
  { name: 'stool_0', file: 'PlasticStools', part: 0, size: [0.36, 0.46, 0.36] }, { name: 'stool_1', file: 'PlasticStools', part: 1, size: [0.36, 0.46, 0.36] }, { name: 'stool_2', file: 'PlasticStools', part: 2, size: [0.36, 0.46, 0.36] },
  { name: 'gas', file: 'LPGCylinder', size: [0.31, 0.66, 0.29] }, { name: 'pot', file: 'Matka_WaterPot', size: [0.54, 0.98, 0.54] },
  { name: 'cone', file: 'TrafficCones', part: 0, size: [0.36, 0.69, 0.36] },
];

function read(file) {
  const b = fs.readFileSync(path.join(SRC, 'glb', `IndianStreet_${file}.glb`)), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
  const get = i => { const a = j.accessors[i], o = (j.bufferViews[a.bufferView].byteOffset || 0) + (a.byteOffset || 0), k = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type]; return Array.from({ length: a.count * k }, (_, q) => a.componentType === 5126 ? bin.readFloatLE(o + q * 4) : bin.readUInt16LE(o + q * 2)); };
  const p = j.meshes[0].primitives[0];
  return { P: get(p.attributes.POSITION), N: get(p.attributes.NORMAL), T: get(p.attributes.TEXCOORD_0), I: get(p.indices) };
}
// The separate things standing in one file: triangles that touch, plus whatever overlaps them seen from above
function parts({ P, I }) {
  const at = v => [0, 1, 2].map(k => P[v * 3 + k].toFixed(4)).join(), up = new Map();
  const root = k => { while (up.get(k) !== k) k = up.get(k); return k; };
  for (const v of I) if (!up.has(at(v))) up.set(at(v), at(v));
  for (let i = 0; i < I.length; i += 3) { const a = root(at(I[i])); for (const q of [1, 2]) up.set(root(at(I[i + q])), a); }
  const by = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const r = root(at(I[i])); if (!by.has(r)) by.set(r, { tris: [], b: [1e9, 1e9, -1e9, -1e9] });
    const g = by.get(r); g.tris.push(I[i], I[i + 1], I[i + 2]);
    for (let q = 0; q < 3; q++) { const x = P[I[i + q] * 3], z = P[I[i + q] * 3 + 2]; g.b = [Math.min(g.b[0], x), Math.min(g.b[1], z), Math.max(g.b[2], x), Math.max(g.b[3], z)]; }
  }
  const list = [...by.values()];
  // The widest pieces with different middles are the separate things; every other piece goes to the nearest one
  const mid = g => [(g.b[0] + g.b[2]) / 2, (g.b[1] + g.b[3]) / 2], gap = (a, b) => Math.hypot(mid(a)[0] - mid(b)[0], mid(a)[1] - mid(b)[1]), size = g => Math.hypot(g.b[2] - g.b[0], g.b[3] - g.b[1]);
  list.sort((a, b) => size(b) - size(a));
  const out = [];
  for (const g of list) if (out.every(o => gap(o, g) > 0.3)) out.push({ ...g, tris: [] });
  for (const g of list) out.reduce((a, b) => gap(b, g) < gap(a, g) ? b : a).tris.push(...g.tris);
  return out.map(g => g.tris);
}
function box([w, h, d]) {
  const P = [], N = [], T = [], I = [];
  for (const [n, u, v] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]]) {
    const o = P.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = n.map((c, k) => (c + u[k] * a + v[k] * b) / 2); P.push(p[0] * w, (p[1] + 0.5) * h, p[2] * d); N.push(...n); T.push(0.5, 0.5); }
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  return { P, N, T, I };
}
function glb({ P, N, T, I }) {
  const nv = P.length / 3, A = [new Float32Array(P), new Float32Array(N), new Float32Array(T), new Uint16Array(I)].map(a => Buffer.from(a.buffer));
  if (A[3].length % 4) A[3] = Buffer.concat([A[3], Buffer.alloc(2)]);
  const F = new Float32Array(P), lo = [0, 1, 2].map(k => F.filter((_, i) => i % 3 === k).reduce((a, b) => Math.min(a, b))), hi = [0, 1, 2].map(k => F.filter((_, i) => i % 3 === k).reduce((a, b) => Math.max(a, b)));
  let off = 0; const views = A.map(a => { const v = { buffer: 0, byteOffset: off, byteLength: a.length }; off += a.length; return v; });
  const j = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'model' }], materials: [{ name: 'paint' }],
    meshes: [{ name: 'model', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }], buffers: [{ byteLength: off }], bufferViews: views,
    accessors: [{ bufferView: 0, componentType: 5126, count: nv, type: 'VEC3', min: lo, max: hi }, { bufferView: 1, componentType: 5126, count: nv, type: 'VEC3' }, { bufferView: 2, componentType: 5126, count: nv, type: 'VEC2' }, { bufferView: 3, componentType: 5123, count: I.length, type: 'SCALAR' }] };
  let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]);
  const h = Buffer.alloc(20); h.writeUInt32LE(0x46546C67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + off, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4E4F534A, 16);
  const b = Buffer.alloc(8); b.writeUInt32LE(off, 0); b.writeUInt32LE(0x004E4942, 4);
  return Buffer.concat([h, js, b, ...A]);
}
function plainPng(r, g, b) {
  const chunk = (t, d) => { const c = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + c.length); o.writeUInt32BE(d.length, 0); c.copy(o, 4); o.writeUInt32BE(zlib.crc32(c), 4 + c.length); return o; };
  const h = Buffer.alloc(13); h.writeUInt32BE(8, 0); h.writeUInt32BE(8, 4); h[8] = 8; h[9] = 2;
  const row = Buffer.from([0, ...Array(8).fill([r, g, b]).flat()]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(8).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

for (const m of MODELS) {
  let s = have ? read(m.file) : box(m.size), I = s.I;
  if (have && m.part !== undefined) I = parts(s)[m.part];
  // Keep only the corners used, stand it on its own middle and turn its front (+z) towards the road
  const map = new Map(), o = { P: [], N: [], T: [], I: [] };
  const xs = I.map(v => s.P[v * 3]), zs = I.map(v => s.P[v * 3 + 2]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const turn = (x, y, z) => m.turn === 1 ? [z, y, -x] : m.turn === -1 ? [-z, y, x] : [x, y, z];
  for (const v of I) {
    if (!map.has(v)) { map.set(v, map.size); o.P.push(...turn(s.P[v * 3] - cx, Math.max(0, s.P[v * 3 + 1]), s.P[v * 3 + 2] - cz)); o.N.push(...turn(s.N[v * 3], s.N[v * 3 + 1], s.N[v * 3 + 2])); o.T.push(s.T[v * 2], s.T[v * 2 + 1]); }
    o.I.push(map.get(v));
  }
  write(path.join(OUT, m.name + '.glb'), glb(o));
  write(path.join(TEXT, m.name + '.model'), `mesh: "/assets/packs/${m.name}.glb"\nname: "{{NAME}}"\nmaterials {\n  name: "paint"\n  material: "/render/materials/palette.material"\n  textures {\n    sampler: "tex0"\n    texture: "/assets/packs/palette.png"\n  }\n}\n`);
  write(path.join(TEXT, m.name + '.go'), `components {\n  id: "model"\n  component: "/render/packs/${m.name}.model"\n}\n`);
}
write(path.join(OUT, 'palette.png'), have ? fs.readFileSync(path.join(SRC, 'textures/IndianStreet_Palette.png')) : plainPng(214, 120, 60));
write(path.join(TEXT, 'packs.go'), MODELS.map(({ name }) => `embedded_components {\n  id: "${name}"\n  type: "factory"\n  data: "prototype: \\"/render/packs/${name}.go\\"\\n"\n}\n`).join(''));
console.log(`${MODELS.length} pack models ${have ? 'from third_party' : 'as plain stand-ins (pack not downloaded, see CREDITS.md)'}`);
