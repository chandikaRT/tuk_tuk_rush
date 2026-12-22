// The itch.io cover (630 x 500, drawn at twice that), staged with the game's own exported models.
// Open http://127.0.0.1:5174/tools/export/cover.html with the export server running: it saves zz_cover.png in game/assets/gen.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const W = 1260, H = 1000, GEN = '/game/assets/gen/';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const loader = new GLTFLoader(), textures = {}, images = {};
const image = async n => images[n] ??= await new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = GEN + n + '.png'; });
function asTexture(src, repeat) { const t = src instanceof HTMLCanvasElement ? new THREE.CanvasTexture(src) : new THREE.Texture(src); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t; }
const atlas = async n => textures[n] ??= asTexture(await image(n));
// The same repaint as render/materials/tuk.fp: yellow panels take the racer's colour
async function painted(colour) {
  const im = await image('tuk'), c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height), p = d.data, P = [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16) / 255);
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i] / 255, gr = p[i + 1] / 255, b = p[i + 2] / 255, hi = Math.max(r, gr, b), lo = Math.min(r, gr, b), k = hi - lo;
    if (k < 0.08 || k / hi < 0.3 || b > gr || b > r) continue;
    const y = Math.max(0, Math.min(1, ((gr - lo) / k - 0.42) / 0.1)), s = Math.min(1.2, hi * 1.15);
    for (let q = 0; q < 3; q++) p[i + q] = Math.min(255, ((1 - y) * [r, gr, b][q] + y * P[q] * s) * 255);
  }
  g.putImageData(d, 0, 0); return asTexture(c);
}
const scene = new THREE.Scene();
async function model(name, tex, x = 0, z = 0, turn = 0, y = 0) {
  const g = (await loader.loadAsync(GEN + name + '.glb')).scene, map = typeof tex === 'string' ? await atlas(tex) : tex;
  g.traverse(o => { if (o.isMesh) { o.material = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide }); o.castShadow = o.receiveShadow = true; } });
  const h = new THREE.Group(); h.add(g); h.position.set(x, y, z); h.rotation.y = turn; scene.add(h); return h;
}
// The tuk's windscreen is solid in the game; here it becomes glass, so you can see who's driving
async function tuk(colour, x, z, turn) {
  const im = await image('tuk'), c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0); const px = g.getImageData(0, 0, c.width, c.height).data;
  const colourAt = (u, v) => { const i = (Math.min(c.height - 1, Math.floor(v * c.height)) * c.width + Math.min(c.width - 1, Math.floor(u * c.width))) * 4; return [px[i], px[i + 1], px[i + 2]]; };
  const t = await model('tuk', await painted(colour), 0, 0, 0), meshes = []; t.traverse(o => { if (o.isMesh) meshes.push(o); }); t.updateMatrixWorld(true);
  // What a look straight at the middle of the front hits is the glass; everything there of that colour goes with it
  const hit = new THREE.Raycaster(V(0.12, 1.3, -6), V(0, 0, 1)).intersectObject(t, true)[0], tint = colourAt(hit.uv.x, hit.uv.y); (window.glassInfo ??= []).push([tint, hit.point.z]);
  for (const o of meshes) {
    const p = o.geometry.attributes.position, uv = o.geometry.attributes.uv, ix = o.geometry.index, solid = [], glass = [], mean = (v, f) => (f(v[0]) + f(v[1]) + f(v[2])) / 3;
    for (let i = 0; i < ix.count; i += 3) {
      const v = [0, 1, 2].map(k => ix.getX(i + k)), y = mean(v, k => p.getY(k)), z = mean(v, k => p.getZ(k)), q = colourAt(mean(v, k => uv.getX(k)), mean(v, k => uv.getY(k)));
      (y > 0.9 && Math.abs(z - hit.point.z) < 0.4 && q.every((a, k) => Math.abs(a - tint[k]) < 14) ? glass : solid).push(...v);
    }
    if (!glass.length) continue;
    const pane = o.geometry.clone(); pane.setIndex(glass); o.geometry.setIndex(solid);
    const m = new THREE.Mesh(pane, new THREE.MeshLambertMaterial({ color: '#cfe8f2', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })); m.renderOrder = 5; o.add(m); window.glassInfo.push(glass.length / 3);
  }
  t.position.set(x, 0, z); t.rotation.y = turn; return t;
}
function plateOn(t, words) {
  const c = document.createElement('canvas'); c.width = 240; c.height = 168; const g = c.getContext('2d'); g.fillStyle = '#f7f5ee'; g.fillRect(0, 0, 240, 168); g.lineWidth = 9; g.strokeStyle = '#141414'; g.strokeRect(4, 4, 232, 160); g.fillStyle = '#141414'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const [top, low] = words.split('-'); g.font = '64px RB'; g.fillText(top, 120, 50); g.font = '80px RB'; g.fillText(low, 120, 118);
  const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 16;
  const keep = [t.position.clone(), t.rotation.clone()]; t.position.set(0, 0, 0); t.rotation.set(0, 0, 0); t.updateMatrixWorld(true);
  const front = (x, y) => new THREE.Raycaster(V(x, y, -6), V(0, 0, 1)).intersectObject(t, true)[0]?.point.z ?? -2.2;
  const lay = (w, h, x, y, material) => { const z = Math.min(front(x - w * 0.4, y), front(x + w * 0.4, y), front(x, y)); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); m.position.set(x, y, z - 0.012); m.rotation.y = Math.PI; t.add(m); };
  lay(0.27, 0.19, 0.245, 0.69, new THREE.MeshLambertMaterial({ map: x }));
  lay(0.12, 0.1, 0.005, 0.755, new THREE.MeshLambertMaterial({ color: '#15120f' }));
  t.position.copy(keep[0]); t.rotation.copy(keep[1]);
}
const paint = c => new THREE.MeshLambertMaterial({ color: c });
function limb(g, a, b, r0, r1, c) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 12), paint(c)); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); m.castShadow = true; g.add(m); }
function ball(g, p, r, c, s = [1, 1, 1]) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), paint(c)); m.position.copy(p); m.scale.set(...s); m.castShadow = true; g.add(m); return m; }
// A driver at the handlebar, in the tuk's own space (its rear axle end is z = 0, its nose z = -2.4)
function driver(tuk, { shirt, skin = '#8a5a3c', hair = '#1d1512', kick = 0, mood = 1 }) {
  const g = new THREE.Group(), hip = V(0, 0.72, -1.18), neck = V(kick * -0.08, 1.2, -1.26), head = neck.clone().add(V(0, 0.2, -0.03));
  limb(g, hip, neck, 0.17, 0.16, shirt); ball(g, neck, 0.17, shirt, [1.3, 0.6, 0.9]);
  ball(g, head, 0.135, skin, [0.92, 1.08, 1]); ball(g, head.clone().add(V(0, 0.066, 0.036)), 0.148, hair, [1, 0.9, 1.02]); ball(g, head.clone().add(V(0.03, 0.125, -0.07)), 0.07, hair, [1.5, 0.6, 1]);
  for (const s of [-1, 1]) { ball(g, head.clone().add(V(s * 0.05, 0.015, -0.122)), 0.024, '#ffffff'); ball(g, head.clone().add(V(s * 0.05, 0.012, -0.142)), 0.012, '#111111'); const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.02), paint(hair)); b.position.copy(head).add(V(s * 0.05, 0.055, -0.128)); b.rotation.z = s * mood * 0.35; g.add(b); }
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(mood > 0 ? 0.07 : 0.045, mood > 0 ? 0.022 : 0.045, 0.02), paint(mood > 0 ? '#ffffff' : '#3a1512')); mouth.position.copy(head).add(V(0, -0.055, -0.126)); g.add(mouth);
  for (const s of [-1, 1]) { const a = neck.clone().add(V(s * 0.2, -0.03, 0)), h = V(s * 0.22, 0.98, -1.68), e = a.clone().lerp(h, 0.5).add(V(s * 0.07, -0.1, 0)); limb(g, a, e, 0.055, 0.05, shirt); limb(g, e, h, 0.044, 0.036, skin); }
  g.position.y = -0.09; tuk.add(g);
}
async function run() {
  await document.fonts.load('100px RB');
  // ----- Street: both sides run away behind the racers -----
  const { models } = await (await fetch(GEN + 'manifest.json')).json(), by = n => models.find(m => m.name === n);
  const left = ['shop_l5', 'colonial_l11', 'shop_l3', 'shop_l8', 'shop_l1', 'colonial_l10', 'shop_l7', 'shop_l9', 'shop_l5', 'shop_l3'], right = ['shop_r3', 'shop_r8', 'shop_r1', 'colonial_r10', 'shop_r7', 'shop_r5', 'shop_r2', 'shop_r9', 'shop_r3', 'shop_r8'];
  for (const list of [left, right]) { let z = -9; for (const n of list) { const len = by(n).len; await model(n, 'pettah', 0, z + len / 2); z += len + 0.05; } }
  const road = asTexture(await image('street'), true); road.flipY = true;
  const strip = (x0, x1, u0, u1, y) => { const g = new THREE.PlaneGeometry(x1 - x0, 160); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, (uv.getX(i) ? u1 : u0) / 1024, uv.getY(i) * 10); const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: road })); m.position.set((x0 + x1) / 2, y, 60); m.receiveShadow = true; scene.add(m); };
  strip(-5, 5, 241, 1023, 0); strip(-7.3, -5.3, 64, 191, 0.15); strip(5.3, 7.3, 191, 64, 0.15); strip(-5.3, -5, 194, 222, 0.151); strip(5, 5.3, 222, 194, 0.151);
  for (const [n, x, z] of [['stall_l0', -6.3, 3], ['cart_l0', -6.1, 9], ['stall_r1', 6.3, 5], ['palm_r0', 6.5, 14], ['stall_l1', -6.3, 17], ['lamp_l0', -6.4, 12], ['cart_r1', 6.1, 20], ['stall_r0', 6.3, 28]]) await model(n, 'props', x, z, 0, 0.15);

  // ----- The racers, coming towards us -----
  const you = await tuk('#d4152f', 0.95, 0.35, 0.2), them = await tuk('#1f77c9', -1.5, 0.75, -0.04);
  plateOn(you, 'WP KX-4120'); plateOn(them, 'WP GA-7731');
  you.rotation.z = -0.07; them.rotation.z = 0.22; them.position.y = 0.06; them.position.x -= 0.15;
  driver(you, { shirt: '#f2efe6', kick: -1, mood: 1 }); driver(them, { shirt: '#e2a02c', skin: '#7a4d33', mood: -1 });
  // The kick: hip to a flying slipper
  { const g = new THREE.Group(), hip = V(-0.15, 0.78, -1.3), knee = V(-0.78, 0.98, -1.42), foot = V(-1.42, 0.92, -1.5); limb(g, hip, knee, 0.12, 0.095, '#3b4a78'); limb(g, knee, foot, 0.085, 0.06, '#8a5a3c'); ball(g, foot.clone().add(V(-0.05, 0.04, -0.02)), 0.085, '#8a5a3c', [0.6, 1.5, 0.8]); const s = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.32, 0.14), paint('#f6c445')); s.position.copy(foot).add(V(-0.12, 0.05, -0.02)); s.castShadow = true; g.add(s); you.add(g); }
  await model('t_bus_0', 'traffic', -1.0, 13, 0.03); await model('t_bike_1', 'traffic', 3.5, 8.5, 0.1); await tuk('#1c9a55', 2.2, 11.5, -0.05);

  // ----- Evening light -----
  const sky = await image('sky'), FOG = new THREE.Color('#f7c987');
  scene.fog = new THREE.Fog(FOG, 26, 92);
  scene.add(new THREE.HemisphereLight('#fff0dc', '#a88a6c', 1.9));
  const sun = new THREE.DirectionalLight('#ffd08a', 3.1); sun.position.set(9, 13, -14); sun.target.position.set(0, 0, 6); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; scene.add(sun, sun.target); const fill = new THREE.DirectionalLight('#ffe6c8', 0.9); fill.position.set(-3, 3, -12); scene.add(fill);
  const cam = new THREE.PerspectiveCamera(44, W / H, 0.1, 300); cam.position.set(0.4, 0.74, -5.6); cam.lookAt(-0.34, 2.18, 3); cam.rotateZ(-0.05);
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(W * 2, H * 2); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.NoToneMapping;
  r.render(scene, cam);
  const at = (o, v) => { const p = o.localToWorld(v.clone()).project(cam); return [(p.x / 2 + 0.5) * W, (0.5 - p.y / 2) * H]; };

  // ----- Put together: sky, scene, speed, impact, title -----
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  let l = g.createLinearGradient(0, 0, 0, H * 0.62); l.addColorStop(0, '#d8502f'); l.addColorStop(0.45, '#f39a4a'); l.addColorStop(1, '#fbd796'); g.fillStyle = l; g.fillRect(0, 0, W, H);
  const [sx, sy] = [W * 0.52, H * 0.5]; l = g.createRadialGradient(sx, sy, 10, sx, sy, 420); l.addColorStop(0, 'rgba(255,248,215,1)'); l.addColorStop(0.2, 'rgba(255,232,170,.75)'); l.addColorStop(1, 'rgba(255,220,150,0)'); g.fillStyle = l; g.fillRect(0, 0, W, H);
  g.drawImage(r.domElement, 0, 0, W, H);
  l = g.createRadialGradient(sx, sy, 0, sx, sy, 330); l.addColorStop(0, 'rgba(255,226,160,.2)'); l.addColorStop(1, 'rgba(255,210,140,0)'); g.globalCompositeOperation = 'screen'; g.fillStyle = l; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
  // Speed lines from the edges
  g.save(); let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) { const a = rnd() * 6.283, d0 = 560 + rnd() * 130, d1 = 1000, w = 0.004 + rnd() * 0.008; if (Math.sin(a) < -0.25) continue; g.fillStyle = `rgba(255,244,220,${0.1 + rnd() * 0.2})`; g.beginPath(); g.moveTo(sx + Math.cos(a) * d0, sy + Math.sin(a) * d0); g.lineTo(sx + Math.cos(a - w) * d1, sy + Math.sin(a - w) * d1); g.lineTo(sx + Math.cos(a + w) * d1, sy + Math.sin(a + w) * d1); g.fill(); } g.restore();
  const [fx, fy] = at(you, V(-1.5, 0.97, -1.52));
  const star = (R, q, n, fill, line) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n + 0.2, d = i % 2 ? q : R * (0.82 + 0.36 * ((i * 7 % 5) / 5)); g.lineTo(fx + Math.cos(a) * d, fy + Math.sin(a) * d); } g.closePath(); g.lineJoin = 'round'; if (line) { g.lineWidth = line; g.strokeStyle = '#2a1420'; g.stroke(); } g.fillStyle = fill; g.fill(); };
  window.impact = [fx, fy];
  g.save(); g.globalAlpha = 0.96; star(92, 44, 11, '#f6c445', 12); star(58, 28, 11, '#fff8eb'); g.restore();
  // Sparks and stones flying from the kick
  for (let i = 0; i < 34; i++) { const a = rnd() * 6.283, d = 95 + rnd() * 120, L = 14 + rnd() * 34; g.strokeStyle = ['#ffd65a', '#fff3c4', '#ff9a3c'][i % 3]; g.lineWidth = 3 + rnd() * 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(fx + Math.cos(a) * d, fy + Math.sin(a) * d); g.lineTo(fx + Math.cos(a) * (d + L), fy + Math.sin(a) * (d + L)); g.stroke(); }
  // Dark top and bottom so the words stand out
  l = g.createLinearGradient(0, 0, 0, H * 0.42); l.addColorStop(0, 'rgba(60,12,28,.72)'); l.addColorStop(1, 'rgba(60,12,28,0)'); g.fillStyle = l; g.fillRect(0, 0, W, H);
  const word = (t, x, y, size, fill, shade, tilt) => { g.save(); g.translate(x, y); g.rotate(tilt); g.font = `${size}px RB`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; g.strokeStyle = '#2a1420'; g.fillStyle = '#2a1420'; g.lineWidth = size * 0.2; for (const d of [12, 6, 0]) { g.strokeText(t, 0, d); } g.fillStyle = shade; g.fillText(t, 0, 0); g.save(); g.beginPath(); g.rect(-W, -size, W * 2, size * 0.62); g.clip(); g.fillStyle = fill; g.fillText(t, 0, 0); g.restore(); g.restore(); };
  word('TUK TUK', W / 2, 205, 236, '#ffd65a', '#f2b431', -0.035); word('RUSH', W / 2 + 6, 398, 222, '#f4513f', '#d9352c', -0.035);
  document.body.append(c);
  await fetch('/save?name=zz_cover.png', { method: 'POST', body: await new Promise(q => c.toBlob(q, 'image/png')) });
  window.coverDone = true;
}
run().catch(e => { window.coverError = String(e.stack || e); });
