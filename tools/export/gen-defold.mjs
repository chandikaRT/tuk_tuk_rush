// After an export: writes the Defold files for every model in game/assets/gen (model, game object, factory),
// a Lua catalogue of them, and the OpenStreetMap street profiles as Lua.
// Run: node tools/export/gen-defold.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const GEN = path.join(ROOT, 'game/assets/gen'), DATA = path.join(ROOT, 'game/data');
const write = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };

function lua(v) {
  if (Array.isArray(v)) return '{ ' + v.map(lua).join(', ') + ' }';
  if (v && typeof v === 'object') return '{ ' + Object.entries(v).map(([k, x]) => `${k} = ${lua(x)}`).join(', ') + ' }';
  return typeof v === 'string' ? JSON.stringify(v) : String(v);
}
// Flat squares: a ground shadow (1 x 1 m) and a full-screen sky
function quad(name, corners, n) {
  const P = new Float32Array(corners.flat()), N = new Float32Array([n, n, n, n].flat()), T = new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), I = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const bin = Buffer.concat([P, N, T, I].map(a => Buffer.from(a.buffer)));
  const min = [0, 1, 2].map(k => Math.min(...corners.map(c => c[k]))), max = [0, 1, 2].map(k => Math.max(...corners.map(c => c[k])));
  const j = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'model' }], materials: [{ name: 'paint' }],
    meshes: [{ name: 'model', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }], buffers: [{ byteLength: bin.length }],
    bufferViews: [[0, 48], [48, 48], [96, 32], [128, 12]].map(([o, l]) => ({ buffer: 0, byteOffset: o, byteLength: l })),
    accessors: [{ bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min, max }, { bufferView: 1, componentType: 5126, count: 4, type: 'VEC3' }, { bufferView: 2, componentType: 5126, count: 4, type: 'VEC2' }, { bufferView: 3, componentType: 5123, count: 6, type: 'SCALAR' }] };
  let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 32)]);
  const h = Buffer.alloc(20); h.writeUInt32LE(0x46546C67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + bin.length, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4E4F534A, 16);
  const b = Buffer.alloc(8); b.writeUInt32LE(bin.length, 0); b.writeUInt32LE(0x004E4942, 4);
  fs.writeFileSync(path.join(GEN, name + '.glb'), Buffer.concat([h, js, b, bin]));
}
quad('quad_ground', [[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5]], [0, 1, 0]);
quad('sticker_words', [[-0.36, 1.196, 0.044], [0.36, 1.196, 0.044], [0.36, 1.404, 0.044], [-0.36, 1.404, 0.044]], [0, 0, 1]);      // as the ready-made stickers; its picture comes while playing
quad('quad_screen', [[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]], [0, 0, 1]);

const model = (name, material, textures) => `mesh: "/assets/gen/${name}.glb"\nname: "{{NAME}}"\nmaterials {\n  name: "paint"\n  material: "/render/materials/${material}.material"\n${textures.map(([s, t]) => `  textures {\n    sampler: "${s}"\n    texture: "/assets/gen/${t}.png"\n  }\n`).join('')}}\n`;
const read = f => JSON.parse(fs.readFileSync(path.join(GEN, f), 'utf8')).models;
// The street and the tuk come from exporter.js, the traffic from vehicles.js
const models = [...read('manifest.json').filter(m => m.type !== 'vehicle'), ...read('traffic.json'), ...read('garage.json')];
const cat = { building: [], prop: [], decor: [], vehicle: [], hazard: [] };
// What belongs to one route is only loaded when that route is (render/street.lua)
const byRoute = new Set(models.filter(m => m.route).map(m => m.name));
const objs = [...models.map(m => m.name), 'shadow', 'sea', 'sticker_words'];
for (const m of models) {
  const mat = m.type === 'tuk' ? 'tuk' : m.cutout ? 'cutout' : 'world';
  write(path.join(GEN, m.name + '.model'), model(m.name, mat, [['tex0', m.atlas]]));
  write(path.join(GEN, m.name + '.go'), `components {\n  id: "model"\n  component: "/assets/gen/${m.name}.model"\n}\n`);
  if (cat[m.type]) cat[m.type].push({ name: m.name, kind: m.kind, ...(m.route ? { route: m.route } : {}), ...(m.side ? { side: m.side } : {}), ...(m.len ? { len: +m.len.toFixed(2), floors: m.floors } : {}), ...(m.x ? { x: m.x } : {}) });
}
write(path.join(GEN, 'shadow.model'), model('quad_ground', 'shadow', []));
write(path.join(GEN, 'shadow.go'), 'components {\n  id: "model"\n  component: "/assets/gen/shadow.model"\n}\n');
write(path.join(GEN, 'sea.model'), model('quad_ground', 'sea', [['tex0', 'sea']]));
write(path.join(GEN, 'sea.go'), 'components {\n  id: "model"\n  component: "/assets/gen/sea.model"\n}\n');
write(path.join(GEN, 'sticker_words.model'), model('sticker_words', 'cutout', [['tex0', 'stickers']]));
write(path.join(GEN, 'sticker_words.go'), 'components {\n  id: "model"\n  component: "/assets/gen/sticker_words.model"\n}\n');
write(path.join(GEN, 'sky.model'), model('quad_screen', 'sky', [['tex_sky', 'sky'], ['tex_line', 'skyline']]));
write(path.join(GEN, 'factories.go'), objs.map(n => `embedded_components {\n  id: "${n}"\n  type: "factory"\n  data: "prototype: \\"/assets/gen/${n}.go\\"\\n${byRoute.has(n) ? 'load_dynamically: true\\n' : ''}"\n}\n`).join(''));
const head = '-- Generated by tools/export/gen-defold.mjs: do not edit by hand.\n';
write(path.join(DATA, 'catalog.lua'), head + 'return {\n' + Object.entries(cat).map(([k, l]) => `\t${k} = {\n${l.map(e => '\t\t' + lua(e)).join(',\n')}\n\t},\n`).join('') + '}\n');
for (const t of ['galle', 'marine', 'pettah']) {
  const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/routes', t + '.json'), 'utf8'));
  write(path.join(DATA, `street_${t}.lua`), head + `-- ${p._source}\n-- ${p._road}. left/right: { start m, frontage m, floors (0 = unknown), kind, setback m }\nreturn ${lua({ length: p.length, left: p.left, right: p.right, landmarks: p.landmarks, rail: p.rail })}\n`);
}
const shapes = fs.readdirSync(GEN).filter(f => /^ui_.*\.png$/.test(f));
write(path.join(GEN, 'ui.atlas'), shapes.map(f => `images {\n  image: "/assets/gen/${f}"\n}\n`).join('') + 'margin: 2\nextrude_borders: 2\n');
console.log(`${models.length} models, ${objs.length} factories`);
