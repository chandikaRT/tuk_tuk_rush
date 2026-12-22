// Turns the web game's code-built models into GLB files plus shared texture atlases for Defold.
// Every model becomes one mesh with one material; all its paint (flat colours included) is packed into an atlas.
import packer from './pack.js';
const { THREE, models, buildBuilding, buildProp, buildDecor, buildHazard, buildTuk, roadTex, paveTex, kerbTex, grassTex, doubleTrackTex, boulderTex, seaTex, paintSky, skyline } = window.tukExport;

// The builders use Math.random; seed it so every export gives the same street.
let seed = 20261222;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const save = async (name, body) => { const r = await fetch('/save?name=' + name, { method: 'POST', body }); if (!r.ok) throw new Error('save ' + name + ' ' + r.status); };
const { canvas, png, Atlas, collect, glb } = packer(THREE);

// ----- What to export -----
const report = window.tukExportReport = { done: false, models: [], atlases: [] };
async function run() {
  const atlases = [], jobs = [];
  const atlas = (...a) => { const t = new Atlas(...a); atlases.push(t); return t; };
  const add = (name, a, obj, info = {}, shift, whole) => jobs.push({ name, a, info, ...collect(obj, a, shift, whole) });

  // Pettah street library. Origin: road centre line, halfway along the frontage.
  route = ROUTES[2];
  const pettah = atlas('pettah', 2048);
  const wanted = [];
  for (const [i, len] of [4.5, 5.5, 6, 6.5, 7, 7.5, 8, 9, 10, 12].entries()) wanted.push(['shop', len, [3, 4, 5, 6, 2, 5, 4, 6, 3, 5][i]]);
  for (const len of [10, 13, 16]) wanted.push(['colonial', len, 2]);
  for (const len of [5, 7]) wanted.push(['kade', len, 1]);
  wanted.push(['kovil', 14, 1], ['mosque', 16, 2], ['buddhist', 18, 1]);
  for (const side of [-1, 1]) wanted.forEach(([kind, len, floors], i) => {
    const b = makeBuilding(side, 0, { kind, floors, len, setback: 0 });
    add(`${b.kind}_${side < 0 ? 'l' : 'r'}${i}`, pettah, buildBuilding(b), { type: 'building', route: 'pettah', kind: b.kind, side, len: b.d, floors: b.floors }, [0, 0, b.d / 2]);
  });
  const props = atlas('props', 1024);
  for (const side of [-1, 1]) for (const type of ['pole', 'stall', 'cart', 'palm', 'lamp', 'postbox', 'halt', 'shrine']) for (let k = 0; k < (['stall', 'cart', 'palm'].includes(type) ? 2 : 1); k++) {
    add(`${type}_${side < 0 ? 'l' : 'r'}${k}`, props, buildProp({ side, type, v: 0.3 + k * 0.4, next: null, cross: false }), { type: 'prop', kind: type, side, x: PROP_FOOT[type].x });
  }
  route = ROUTES[2];
  add('gantry_start', props, buildDecor({ type: 'start', z: 0 }), { type: 'decor', kind: 'start' });
  add('gantry_finish', props, buildDecor({ type: 'finish', z: 0 }), { type: 'decor', kind: 'finish' });
  BANNERS.forEach((_, i) => add(`banner_${i}`, props, buildDecor({ type: 'banner', v: (i + 0.5) / BANNERS.length }), { type: 'decor', kind: 'banner' }));

  // Road hazards. Origin: centre, on the road, facing the way we come from.
  for (const type of ['pothole', 'bump', 'barrier']) {
    const h = buildHazard({ type, x: 0, z: 0, v: 0.4 });
    if (type === 'pothole') h.children.forEach((c, i) => { c.position.y = 0.025 + i * 0.012; });   // lift the layers apart so they don't flicker
    add(type, props, h, { type: 'hazard', kind: type });
  }
  for (let i = 0; i < 4; i++) for (const pose of [0, 1]) {
    // Dogs are painted cut-outs; stand the sleeping (0) and running (1) pictures up as flat models
    const h = buildHazard({ type: 'dog', x: 0, z: 0, v: (i + 0.5) / 4 }), s = h.children[pose], g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.2), new THREE.MeshLambertMaterial({ map: s.material.map, alphaTest: 0.5, side: THREE.DoubleSide }));
    m.position.y = 0.6; g.add(m);
    add(`dog_${i}_${pose ? 'run' : 'sleep'}`, props, g, { type: 'hazard', kind: 'dog' });
  }
  // The driver's kicking legs. Origin: the hip; stretched sideways as the kick goes out.
  const kicker = buildTuk(PLAYER_PAINT, '', null, { legs: '#e8e2d0' });
  for (const side of [-1, 1]) {
    const leg = kicker.userData.legs[side]; leg.visible = true; leg.removeFromParent(); leg.position.set(0, 0, 0);
    add(side < 0 ? 'leg_l' : 'leg_r', props, leg, { type: 'part', kind: 'leg', side });
  }

  // Traffic comes from the downloaded vehicles: see vehicles.js
  // The Sketchfab tuk, unpainted (yellow): Defold repaints it per racer in the shader
  const tuk = atlas('tuk', 1024, 1000), plain = models.tuk[0].clone(true);
  add('tuk', tuk, plain, { type: 'tuk' }, [0, 0, 0], true);
  const own = new THREE.Group(); own.add(models.tuk[0].clone(true));
  // Pale yellow lettering, so the paint shader leaves it alone
  const withSticker = buildTuk({ ...PLAYER_PAINT, trim: '#ffe9b8' }, '', 'අම්මා', {}); withSticker.updateMatrixWorld(true);
  withSticker.traverseVisible(o => { if (o.isMesh && o.geometry.type === 'PlaneGeometry') { const d = o.clone(); d.matrixAutoUpdate = false; d.matrix.copy(o.matrixWorld); own.add(d); } });
  add('tuk_player', tuk, own, { type: 'tuk' }, [0, 0, 0], true);

  // The other two routes. (A new export also redraws Pettah with slightly different details.)
  // Marine Drive has the sea on its right, so only its left side is built up.
  const LIBRARY = [
    ['galle', 0, [-1, 1], [...[5, 6, 7, 8, 9, 10, 12, 14].map((l, i) => ['shop', l, [2, 3, 4, 5, 3, 4, 2, 6][i]]), ['tower', 18, 12], ['tower', 24, 16], ['modern', 14, 6], ['modern', 18, 10],
      ['house', 11, 2], ['house', 13, 2], ['construction', 18, 6], ['colonial', 12, 2], ['colonial', 16, 2], ['kade', 6, 1], ['kovil', 14, 1]]],
    ['marine', 1, [-1], [...[4.5, 5.5, 6, 6.5, 7, 7.5, 8, 9, 10, 12].map((l, i) => ['shop', l, [2, 3, 4, 2, 3, 4, 2, 3, 4, 3][i]]), ['tower', 20, 11], ['modern', 14, 7], ['modern', 17, 5], ['house', 12, 2],
      ['colonial', 12, 2], ['kade', 5, 1], ['kade', 7, 1], ['mosque', 16, 2]]],
  ];
  for (const [name, index, sides, list] of LIBRARY) {
    seed = 777 + index; route = ROUTES[index];
    const at = atlas(name, 2048);
    for (const side of sides) list.forEach(([kind, len, floors], i) => {
      const b = makeBuilding(side, 0, { kind, floors, len, setback: 0 });
      add(`${name}_${b.kind}_${side < 0 ? 'l' : 'r'}${i}`, at, buildBuilding(b), { type: 'building', route: name, kind: b.kind, side, len: b.d, floors: b.floors }, [0, 0, b.d / 2]);
    });
    for (const type of ['start', 'finish']) add(`gantry_${type}_${name}`, at, buildDecor({ type, z: 0 }), { type: 'decor', route: name, kind: type });
  }
  for (const side of [-1, 1]) for (let k = 0; k < 2; k++) add(`raintree_${side < 0 ? 'l' : 'r'}${k}`, props, buildProp({ side, type: 'raintree', v: 0.3 + k * 0.4, next: null, cross: false }), { type: 'prop', kind: 'raintree', side, x: PROP_FOOT.raintree.x });

  for (const a of atlases) { await save(`${a.name}.png`, await png(a.pack())); report.atlases.push({ name: a.name, size: a.size, cells: a.cells.size, scale: +a.scale.toFixed(2) }); }
  for (const j of jobs) {
    const g = glb(j.corners, j.a); await save(`${j.name}.glb`, g.bytes);
    report.models.push({ name: j.name, atlas: j.a.name, cutout: j.cutout, ...j.info, tris: g.tris, verts: g.verts, lo: g.lo.map(v => +v.toFixed(2)), hi: g.hi.map(v => +v.toFixed(2)) });
  }

  // The street's cross-section as one texture that repeats every 16 m along the road.
  // Columns in pixels (see game/render/street.lua): ground 0-64, pavement 64-192, kerb top 192-224, kerb face 224-240, road 240-1024
  const st = canvas(1024, 1024), g = st.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.fillStyle = '#a39a88'; g.fillRect(0, 0, 64, 1024);
  const pave = paveTex().image; for (let y = 0; y < 8; y++) g.drawImage(pave, 64, y * 128, 128, 128);
  for (let y = 0; y < 4; y++) { g.fillStyle = '#f1ede3'; g.fillRect(192, y * 256, 48, 256); g.fillStyle = '#1f1f22'; g.fillRect(192, y * 256, 48, 128); }
  g.drawImage(roadTex().image, 240, 0, 784, 1024);
  await save('street.png', await png(st));
  // Marine Drive's sea side, repeating every 16 m: grass 0-256, coast railway 256-768, boulders 768-1024 (columns in pixels)
  const co = canvas(1024, 1024), k = co.getContext('2d'); k.imageSmoothingQuality = 'high';
  const grass = grassTex().image, rails = doubleTrackTex().image, rocks = boulderTex().image;
  for (let y = 0; y < 8; y++) k.drawImage(grass, 0, y * 128, 256, 128);
  for (let y = 0; y < 12; y++) k.drawImage(rails, 256, y * 1024 / 12, 512, 1024 / 12);
  for (let y = 0; y < 4; y++) k.drawImage(rocks, 768, y * 256, 256, 256);
  await save('coast.png', await png(co));
  await save('sea.png', await png(seaTex().image));
  await save('sky.png', await png(paintSky().image));
  await save('skyline.png', await png(skyline.material.map.image));
  await save('manifest.json', JSON.stringify(report, null, 1));
  report.done = true;
}
(async () => {
  try { while (!models.tuk) await new Promise(r => setTimeout(r, 200)); paused = true; await document.fonts.ready; await run(); }
  catch (e) { report.error = String(e.stack || e); }
})();
