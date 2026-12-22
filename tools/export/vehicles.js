// Turns the downloaded vehicles in assets/vehicles into traffic for the Defold version: one size, one direction,
// several colours, local number plates instead of brand names, and riders for the bikes.
// Open http://127.0.0.1:5174/tools/export/vehicles.html with the export server running, then run gen-defold.mjs.
// Files are recognised by the title stored inside them, so their names don't matter.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import packer from './pack.js';
const { canvas, png, Atlas, collect, glb } = packer(THREE);
const save = async (name, body) => { const r = await fetch('/save?name=' + name, { method: 'POST', body }); if (!r.ok) throw new Error('save ' + name + ' ' + r.status); };
const PI = Math.PI, rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

// ----- Paint -----
// Which pixels are bodywork: `red` or `white` paint in the original; they take the new colour and keep their shading
const isPaint = {
  red: (r, g, b) => r > 70 && r > g * 2.2 && r > b * 1.9 && Math.abs(g - b) < 45,
  maroon: (r, g, b) => r > 28 && r > g * 1.3 && r > b * 1.3 && Math.abs(g - b) < 30,
  white: (r, g, b) => Math.min(r, g, b) > 95 && Math.max(r, g, b) - Math.min(r, g, b) < 45,
  all: () => true,                 // tints everything, dark windows stay dark
};
const BRIGHT = { red: 235, maroon: 150, white: 235, all: 235 };
function repaint(from, to) {
  const [R, G, B] = rgb(to), seen = new Map();
  const shade = (r, g, b) => { const k = (from === 'red' || from === 'maroon' ? Math.max(r, g, b) : (r + g + b) / 3) / BRIGHT[from]; return [R, G, B].map(c => Math.min(255, c * k)); };
  return m => {
    if (seen.has(m)) return seen.get(m);
    const n = new THREE.MeshLambertMaterial({ color: m.color.clone(), map: m.map, alphaTest: m.alphaTest });
    if (m.map) {
      const im = m.map.image, c = canvas(im.width, im.height), g = c.getContext('2d'); g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) if (isPaint[from](p[i], p[i + 1], p[i + 2])) { const q = shade(p[i], p[i + 1], p[i + 2]); p[i] = q[0]; p[i + 1] = q[1]; p[i + 2] = q[2]; }
      g.putImageData(d, 0, 0);
      n.map = new THREE.CanvasTexture(c); for (const k of ['flipY', 'wrapS', 'wrapT', 'colorSpace']) n.map[k] = m.map[k]; n.map.repeat.copy(m.map.repeat); n.map.offset.copy(m.map.offset);
    } else { const q = rgb('#' + m.color.getHexString()); if (isPaint[from](...q)) n.color.set(`rgb(${shade(...q).map(Math.round)})`); }
    seen.set(m, n); return n;
  };
}
const plain = (color, map) => new THREE.MeshLambertMaterial({ color, map });
const sign = (w, h, draw) => { const c = canvas(w, h), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; draw(c.getContext('2d'), w, h); return plain('#ffffff', t); };
let plates = 4120;
const PLATES = ['WP CAB', 'WP KX', 'WP PH', 'CP LE', 'SP GA', 'WP ND', 'NW JR', 'WP BHX'];
function plate(rear) {
  const n = PLATES[plates % PLATES.length] + '-' + (plates = plates * 7 % 8999 + 1000);
  return sign(128, 32, (g, w, h) => { g.fillStyle = rear ? '#f2c21b' : '#f4f3ee'; g.fillRect(0, 0, w, h); g.strokeStyle = '#111'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, w - 3, h - 3); g.fillStyle = '#111'; g.font = 'bold 21px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, w / 2, h / 2 + 1, w - 10); });
}
// A flat panel laid on the front or back of a vehicle, just clear of whatever is there
function stick(v, end, y, w, h, material, x = 0) {
  v.updateMatrixWorld(true);
  const dir = end === 'front' ? 1 : -1, ray = new THREE.Raycaster();
  let z = null;
  for (const px of [-0.45, 0, 0.45]) for (const py of [-0.45, 0, 0.45]) {
    ray.set(new THREE.Vector3(x + px * w, y + py * h, -dir * 20), new THREE.Vector3(0, 0, dir));
    const hit = ray.intersectObject(v, true).filter(i => i.object.visible)[0];
    if (hit) z = z === null ? hit.point.z : dir > 0 ? Math.min(z, hit.point.z) : Math.max(z, hit.point.z);
  }
  if (z === null) throw new Error('nothing to stick to');
  const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  q.position.set(x, y, z - dir * 0.015); if (dir > 0) q.rotation.y = PI;
  v.add(q);
}

// ----- Riders, made here: helmet, shirt, and trousers or a sarong -----
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function limb(g, a, b, r0, r1, color) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 7), plain(color));
  m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); g.add(m);
}
const ball = (g, p, r, color, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 9, 7), plain(color)); m.position.copy(p); m.scale.set(sx, sy, sz); g.add(m); };
// seat: height and place of the seat; bars: height, place and half width of the handlebar; feet: height of the footrests
function rider(o, look, pillion) {
  const g = new THREE.Group(), z = o.seat[1] + (pillion ? 0.38 : 0), y = o.seat[0] + (pillion ? 0.04 : 0), skin = look.skin || '#8a5a3c';
  const hip = V(0, y + 0.1, z), neck = V(0, y + 0.6, z - (pillion ? 0.06 : 0.12));
  limb(g, hip, neck, 0.17, 0.15, look.shirt); ball(g, neck, 0.17, look.shirt, 1.25, 0.6, 0.85); ball(g, hip, 0.18, look.legs, 1, 0.8, 1.1);
  limb(g, neck, V(0, y + 0.72, neck.z), 0.06, 0.06, skin);
  const head = V(0, y + 0.83, neck.z - 0.02);
  ball(g, head, 0.125, skin, 0.9, 1.05, 1); ball(g, head.clone().add(V(0, 0.035, 0.02)), 0.155, look.helmet, 1, 1, 1.08);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.05), plain('#1b2026')); visor.position.copy(head).add(V(0, 0.01, -0.13)); g.add(visor);
  for (const s of [-1, 1]) {
    const shoulder = neck.clone().add(V(s * 0.19, -0.02, 0)), hand = pillion ? V(s * 0.15, y + 0.28, z - 0.3) : V(s * o.bars[2], o.bars[0], o.bars[1]);
    const elbow = shoulder.clone().lerp(hand, 0.5).add(V(s * 0.07, -0.08, 0.02));
    limb(g, shoulder, elbow, 0.055, 0.05, look.shirt); limb(g, elbow, hand, 0.042, 0.035, skin); ball(g, hand, 0.045, skin);
    const knee = V(s * (pillion ? 0.22 : 0.16), y + 0.06, z - 0.42), foot = V(s * (pillion ? 0.24 : 0.17), o.feet + (pillion ? 0.05 : 0), z - (pillion ? 0.25 : 0.32));
    limb(g, hip.clone().add(V(s * 0.08, -0.02, 0)), knee, 0.1, 0.075, look.legs); limb(g, knee, foot, look.sarong ? 0.1 : 0.065, look.sarong ? 0.1 : 0.05, look.legs);
    ball(g, foot.clone().add(V(0, 0, -0.05)), 0.06, look.sarong ? skin : '#26211d', 0.8, 0.6, 1.7);
  }
  return g;
}
const RIDERS = [{ shirt: '#e8e4da', legs: '#2c3550', helmet: '#b3122e' }, { shirt: '#2f7fb8', legs: '#7a2f45', helmet: '#e9e9e4', sarong: true }, { shirt: '#e2a02c', legs: '#33363b', helmet: '#22262b' }, { shirt: '#3d8a4e', legs: '#4a4038', helmet: '#e0b21c' }];

// The bus came without wheels or a back
function finishBus(v, body) {
  const tyre = new THREE.CylinderGeometry(0.5, 0.5, 0.3, 14).rotateZ(PI / 2), hub = new THREE.CylinderGeometry(0.24, 0.24, 0.32, 10).rotateZ(PI / 2);
  for (const z of BUS.axles) for (const x of [-0.95, 0.95]) for (const [geo, c] of [[tyre, '#191a1c'], [hub, '#a9a59b']]) { const m = new THREE.Mesh(geo, plain(c)); m.position.set(x, 0.5, z); v.add(m); }
  const b = new THREE.Box3().setFromObject(body), w = BUS.back[0], h = BUS.back[1], y = BUS.back[2];
  const back = sign(256, 288, (g, W, H) => {
    g.fillStyle = v.userData.paint; g.fillRect(0, 0, W, H);
    g.fillStyle = '#15181c'; g.fillRect(34, 34, W - 68, 84); g.fillStyle = '#30363d'; g.fillRect(W / 2 - 3, 34, 6, 84);
    g.fillStyle = '#e8c53a'; g.fillRect(0, 134, W, 12); g.fillStyle = '#24335f'; g.fillRect(0, 150, W, 8);
    g.fillStyle = 'rgba(0,0,0,.45)'; for (let i = 0; i < 6; i++) g.fillRect(74, 178 + i * 9, W - 148, 4);
    for (const x of [16, W - 44]) { g.fillStyle = '#e03325'; g.fillRect(x, 186, 28, 20); g.fillStyle = '#f29a25'; g.fillRect(x, 210, 28, 14); }
    g.fillStyle = '#1b1b1d'; g.fillRect(0, H - 26, W, 26);
  });
  // Rounded at the top to follow the roof
  const sh = new THREE.Shape(), R = 0.3; sh.moveTo(-w / 2, -h / 2); sh.lineTo(w / 2, -h / 2); sh.lineTo(w / 2, h / 2 - R); sh.quadraticCurveTo(w / 2, h / 2, w / 2 - R, h / 2); sh.lineTo(-w / 2 + R, h / 2); sh.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - R);
  const geo = new THREE.ShapeGeometry(sh, 4), p = geo.attributes.position; for (let i = 0; i < p.count; i++) geo.attributes.uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  const q = new THREE.Mesh(geo, back); q.position.set(0, y, b.max.z - 0.05); v.add(q);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.1, (b.max.z - b.min.z) * 0.96), plain('#141414')); floor.position.set(0, b.min.y + 0.08, (b.min.z + b.max.z) / 2); v.add(floor);
}
const BUS = { axles: [-3.27, 2.28], back: [2.16, 2.62, 1.69] };

// A load under a tarpaulin, tied down, so an empty flatbed isn't hard to see from behind
function load(v) {
  v.updateMatrixWorld(true);
  const bed = new THREE.Raycaster(V(0, 10, 1), V(0, -1, 0)).intersectObject(v, true)[0].point.y, h = 1.25;
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.95, h, 5.1), plain('#3f6b4a')); m.position.set(0, bed + h / 2, 1.25);
  const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setX(i, p.getX(i) * 0.84);
  m.geometry.computeVertexNormals(); v.add(m);
  for (const z of [-0.6, 0.6, 1.9, 3.1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.04, 0.05), plain('#d8c79a')); r.position.set(0, bed + h + 0.01, z); v.add(r); }
}

// ----- The vehicles: title in the file, how to turn it (nose to -z), its length in metres, colours, finishing -----
const FLEET = [
  { title: 'CTB bus', kind: 'bus', turn: PI / 2, len: 10.5, wide: 1.13, tall: 1.2, lift: 0.36, from: 'red', paints: [null, '#2f6fae', '#e9e6da'], finish: v => { finishBus(v, v.children[0]); stick(v, 'back', 0.72, 0.6, 0.15, plate(true)); } },
  { title: 'Hiace', kind: 'van', turn: PI, len: 4.9, from: 'all', paints: [null, '#9fb9c9', '#d8c79a'], finish: v => { stick(v, 'front', 0.81, 0.56, 0.1, plain('#20262b')); stick(v, 'front', 0.4, 0.58, 0.15, plate()); stick(v, 'back', 0.7, 0.62, 0.3, plate(true)); } },
  { title: 'Nissan', kind: 'car', turn: 0, len: 4.2, hide: /showroom/, shadow: true, from: 'red', paints: [null, '#e8e6df', '#3b5f8f', '#8d9296'], finish: v => { stick(v, 'back', 0.32, 0.64, 0.15, plate(true)); stick(v, 'front', 0.3, 0.6, 0.15, plate()); } },
  { title: 'Maruti', kind: 'car', turn: -PI / 2, len: 3.45, hide: /seat|steering|decor$/, from: 'white', paints: [null, '#b8322f', '#3f7d6b', '#d9c25a'], finish: v => { stick(v, 'back', 0.45, 0.7, 0.18, plate(true)); stick(v, 'front', 0.36, 0.64, 0.17, plate()); } },
  { title: 'TATA ACE', kind: 'batta', turn: -PI / 2, len: 4, from: 'maroon', paints: [null, '#e4e2da', '#2d66a8'], finish: (v, paint) => {
    stick(v, 'back', 0.79, 0.86, 0.24, sign(256, 72, (g, w, h) => { g.fillStyle = paint || '#8e1512'; g.fillRect(0, 0, w, h); g.fillStyle = paint === '#e4e2da' ? '#a3201c' : '#f3d34a'; g.font = 'bold 40px "Iskoola Pota", "Nirmala UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('බුදු සරණයි', w / 2, h / 2, w - 16); }));
    stick(v, 'back', 0.5, 0.5, 0.13, plate(true)); stick(v, 'front', 0.42, 0.52, 0.13, plate()); } },
  { title: 'Ashok Leyland Truck', kind: 'lorry', turn: PI, len: 8.4, wide: 1.05, paints: [null], finish: v => { stick(v, 'back', 0.72, 0.6, 0.16, plate(true)); load(v); } },
  { title: 'Vario', kind: 'bike', turn: PI, len: 1.95, paints: [null, null], seat: [0.76, 0.28], bars: [1.02, -0.38, 0.3], feet: 0.34 },
  { title: 'Red Boxer', kind: 'bike', turn: -PI / 2, len: 2.05, from: 'red', paints: [null, '#2a4f9a'], seat: [0.76, 0.18], bars: [1.0, -0.42, 0.3], feet: 0.32 },
];

const report = window.vehicleReport = { done: false, models: [], missing: [] };
async function run() {
  const loader = new GLTFLoader(), files = await (await fetch('/vehicles.json')).json(), found = [];
  for (const f of files) { const g = await loader.loadAsync('/assets/vehicles/' + encodeURIComponent(f)); found.push({ g, title: g.asset.extras?.title || f, author: g.asset.extras?.author }); }
  const atlas = new Atlas('traffic', 2048, 512), jobs = [], show = [];
  let bikes = 0;
  for (const F of FLEET) {
    const src = found.find(f => f.title.includes(F.title));
    if (!src) { report.missing.push(F.title); continue; }
    F.paints.forEach((paint, n) => {
      const paintIt = paint ? repaint(F.from, paint) : m => new THREE.MeshLambertMaterial({ color: m.color, map: m.map, alphaTest: m.alphaTest });
      const body = src.g.scene.clone(true), kept = new Map();
      body.traverse(o => {
        if (!o.isMesh) return;
        if (F.hide && F.hide.test(o.material.name)) { o.visible = false; return; }
        if (!kept.has(o.material)) kept.set(o.material, paintIt(o.material));
        o.material = kept.get(o.material);
      });
      const turned = new THREE.Group(), v = new THREE.Group(); turned.add(body); v.add(turned); turned.rotation.y = F.turn; v.updateMatrixWorld(true);
      const box = () => { v.updateMatrixWorld(true); const b = new THREE.Box3(); turned.traverseVisible(o => { if (o.isMesh) b.expandByObject(o, true); }); return b; };
      let b = box();
      if (F.shadow) turned.traverseVisible(o => {                    // drop the painted-on ground shadow
        if (!o.isMesh) return;
        o.geometry = o.geometry.clone(); const ix = o.geometry.index, pos = o.geometry.attributes.position, keep = [], p = new THREE.Vector3();
        for (let i = 0; i < ix.count; i += 3) { let low = true; for (let q = 0; q < 3; q++) { p.fromBufferAttribute(pos, ix.getX(i + q)).applyMatrix4(o.matrixWorld); if (p.y > b.min.y + 0.035) low = false; } if (!low) for (let q = 0; q < 3; q++) keep.push(ix.getX(i + q)); }
        o.geometry.setIndex(keep);
      });
      b = box();
      const s = F.len / (b.max.z - b.min.z), hold = new THREE.Group(); hold.add(turned); v.add(hold);
      hold.scale.set(s * (F.wide || 1), s * (F.tall || 1), s);
      hold.position.set(-(b.min.x + b.max.x) / 2 * hold.scale.x, -b.min.y * hold.scale.y + (F.lift || 0), -(b.min.z + b.max.z) / 2 * s);
      v.userData.paint = paint || '#b0121b';
      if (F.finish) F.finish(v, paint);
      if (F.seat) { v.add(rider(F, RIDERS[bikes % RIDERS.length])); if (n === 1 && F.title === 'Vario') v.add(rider(F, { shirt: '#c0447a', legs: '#d9a93b', helmet: '#e8e4da', sarong: true }, true)); bikes++; }
      const name = `t_${F.kind}_${jobs.filter(j => j.kind === F.kind).length}`;
      jobs.push({ name, kind: F.kind, author: src.author, ...collect(v, atlas) }); show.push(v);
    });
  }
  await save('traffic.png', await png(atlas.pack())); report.scale = atlas.scale;
  for (const j of jobs) {
    const g = glb(j.corners, atlas); await save(j.name + '.glb', g.bytes);
    report.models.push({ name: j.name, atlas: 'traffic', cutout: j.cutout, type: 'vehicle', kind: j.kind, tris: g.tris, lo: g.lo.map(a => +a.toFixed(2)), hi: g.hi.map(a => +a.toFixed(2)) });
  }
  await save('traffic.json', JSON.stringify(report, null, 1));
  // A sheet to check them by eye: behind, in front, from the side
  const w = 270, h = 190, cols = 6, rows = Math.ceil(show.length / 2), r = new THREE.WebGLRenderer({ canvas: document.getElementById('sheet'), antialias: true, preserveDrawingBuffer: true });
  r.setSize(w * cols, h * rows); r.setScissorTest(true); r.setClearColor('#cbb');
  show.forEach((v, i) => {
    const sc = new THREE.Scene(), d = new THREE.DirectionalLight('#fff', 1.5); d.position.set(1, 2, 1.5); sc.add(v, new THREE.HemisphereLight('#fff', '#998', 2.5), d);
    const m = new THREE.Box3().setFromObject(v).getCenter(new THREE.Vector3()), R = F => Math.max(2.6, F);
    const size = R(new THREE.Box3().setFromObject(v).getSize(new THREE.Vector3()).length());
    [[0.5, 0.45, 1], [-0.7, 0.35, -1], [1, 0.05, 0]].forEach((q, k) => {
      const cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 100); cam.position.copy(m).addScaledVector(new THREE.Vector3(...q).normalize(), size * 1.75); cam.lookAt(m);
      const x = (i % 2 * 3 + k) * w, y = (rows - 1 - (i >> 1)) * h; r.setViewport(x, y, w, h); r.setScissor(x, y, w, h); r.render(sc, cam);
    });
  });
  if (location.search.includes('sheet')) await save('zz_sheet.png', await new Promise(q => r.domElement.toBlob(q)));
  report.done = true;
}
run().catch(e => { report.error = String(e.stack || e); });
