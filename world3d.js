// Tuk Tuk Rush — the 3D world, drawn with three.js.
// game.js runs the race; this file turns its state (racers, traffic, hazards, scenery…) into a 3D scene each frame.
// Everything has a built-in low-poly model made here, textured with the painted art from render.js.
// Models listed in assets/models.json replace the built-in ones when their files are present (see assets/README.md).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// World (x, y, z-forward) → three.js (x, y, -z): the camera looks down -Z.
const V = (x, y, z) => new THREE.Vector3(x, y, -z);

// ===== Renderer, camera, lights =====
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('gl'), antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
window.onStageResize = (w, h, dpr) => { renderer.setPixelRatio(Math.min(dpr, 2)); renderer.setSize(w, h); };
resize();

const scene = new THREE.Scene();
const FOG = new THREE.Color('#f6dcb4');
scene.fog = new THREE.Fog(FOG, 70, T.viewZ + 5);
const camera = new THREE.PerspectiveCamera(53, W / H, 0.3, 600);

const hemi = new THREE.HemisphereLight('#fff0d6', '#8a7a66', 1.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffd9a0', 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 30, bottom: -30, near: 1, far: 120 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

// ===== Materials and textures =====
const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...opts }));
  return matCache.get(key);
}
function texFromCanvas(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
// Paint with render.js's art functions (they draw in metres, y up, around a bottom-centre origin).
function paintTex(wM, hM, ppm, fn, originX = 0.5) {
  const c = document.createElement('canvas');
  c.width = Math.min(2048, Math.ceil(wM * ppm)); c.height = Math.min(2048, Math.ceil(hM * ppm));
  const g = c.getContext('2d');
  const saved = ctx; ctx = g;                    // render.js helpers draw into the global ctx
  try { g.translate(c.width * originX, c.height); g.scale(c.width / wM, -c.height / hM); fn(); }
  finally { ctx = saved; }
  return texFromCanvas(c);
}
function canvas2d(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  fn(c.getContext('2d'), w, h); return c;
}
const texCache = new Map();
const cachedTex = (key, make) => { if (!texCache.has(key)) texCache.set(key, make()); return texCache.get(key); };

function planeWith(tex, w, h, { double = false, alpha = true } = {}) {
  const m = new THREE.MeshLambertMaterial({ map: tex, transparent: false, alphaTest: alpha ? 0.5 : 0,
    side: double ? THREE.DoubleSide : THREE.FrontSide });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  return p;
}
// Box helper using world-style local coordinates (centre x, y, forward z).
function box(parent, w, h, d, x, y, z, material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.copy(V(x, y, z)); m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
function wheel(parent, x, z, r = 0.26, w = 0.18) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), mat('#151515'));
  m.rotation.z = Math.PI / 2; m.position.copy(V(x, r, z)); m.castShadow = true;
  parent.add(m); return m;
}
function shadowsOn(obj) { obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); }

// ===== Sky, skyline, ground =====
function paintSky() {
  return texFromCanvas(canvas2d(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#f08f50'); gr.addColorStop(0.5, '#fbcf8a'); gr.addColorStop(1, '#fde8c3');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const sx = w * 0.27, sy = h * 0.28;
    const glow = g.createRadialGradient(sx, sy, 20, sx, sy, 170);
    glow.addColorStop(0, 'rgba(255,246,220,0.95)'); glow.addColorStop(1, 'rgba(255,246,220,0)');
    g.fillStyle = glow; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff6dc'; g.beginPath(); g.arc(sx, sy, 46, 0, Math.PI * 2); g.fill();
  }));
}
scene.background = paintSky();

// Distant skyline with a lotus-topped tower: a flat backdrop that rides along with the camera.
const skyline = (() => {
  const tex = texFromCanvas(canvas2d(2048, 512, (g, w, h) => {
    g.fillStyle = '#e8b083';
    let x = 0;
    while (x < w) { const bw = 40 + Math.random() * 110, bh = 50 + Math.random() * 190; g.fillRect(x, h - bh, bw, bh); x += bw + Math.random() * 8 - 4; }
    g.fillStyle = '#dc9a6c';
    const tx = w * 0.6, top = h - 470;
    g.beginPath(); g.moveTo(tx - 16, h); g.lineTo(tx - 7, top + 60); g.lineTo(tx + 7, top + 60); g.lineTo(tx + 16, h); g.fill();
    g.beginPath(); g.moveTo(tx - 7, top + 66);
    g.bezierCurveTo(tx - 44, top + 40, tx - 34, top + 4, tx, top - 14);
    g.bezierCurveTo(tx + 34, top + 4, tx + 44, top + 40, tx + 7, top + 66); g.fill();
    g.fillRect(tx - 3, top - 80, 6, 70);
  }));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(900, 225),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, depthWrite: false }));
  m.renderOrder = -1;
  scene.add(m);
  return m;
})();

const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), mat('#a39a88'));
ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true;
scene.add(ground);

// ===== Road, pavements, kerbs (long strips that ride with the player; textures stay fixed to the world) =====
const STRIP = 320, STRIP_BACK = 40;
function roadTex() {
  return texFromCanvas(canvas2d(512, 820, (g, w, h) => {
    const ppm = w / 10;                             // 10 m wide, 16 m long
    g.fillStyle = '#3b3d44'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {                // grain
      g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    g.fillStyle = '#f2d35b';
    for (const cx of [-0.14, 0.14]) g.fillRect(w / 2 + (cx - 0.05) * ppm, 0, 0.1 * ppm, h);
    g.fillStyle = '#ece6d6';
    for (const lx of [-2.5, 2.5]) for (const z0 of [0, 8]) g.fillRect(w / 2 + (lx - 0.07) * ppm, h - (z0 + 3.2) * ppm, 0.14 * ppm, 3.2 * ppm);
    g.fillStyle = '#e9e3d3';
    g.fillRect(0, 0, 0.12 * ppm, h); g.fillRect(w - 0.12 * ppm, 0, 0.12 * ppm, h);
  }), true);
}
function paveTex() {
  return texFromCanvas(canvas2d(256, 256, (g, w, h) => {
    g.fillStyle = '#d8cdb8'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c3b79f'; g.fillRect(0, 0, w, 4); g.fillRect(0, 0, 4, h);
    for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(0,0,0,0.04)'; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
  }), true);
}
function kerbTex(alongU) {
  return texFromCanvas(canvas2d(alongU ? 128 : 8, alongU ? 8 : 128, (g, w, h) => {
    g.fillStyle = '#f1ede3'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1f1f22';
    if (alongU) g.fillRect(0, 0, w / 2, h); else g.fillRect(0, 0, w, h / 2);
  }), true);
}
const strips = [];
function strip(geomW, x, y, tex, tileW, tileL, rotY = 0, vertical = false) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(vertical ? STRIP : geomW, vertical ? geomW : STRIP),
    new THREE.MeshLambertMaterial({ map: tex }));
  if (vertical) { m.rotation.y = rotY; tex.repeat.set(STRIP / tileL, 1); }
  else { m.rotation.x = -Math.PI / 2; tex.repeat.set(geomW / tileW, STRIP / tileL); }
  m.receiveShadow = true;
  m.userData = { x, y, tileL, vertical, rotY };
  scene.add(m); strips.push(m);
  return m;
}
strip(10, 0, 0, roadTex(), 10, 16);
for (const s of [-1, 1]) {
  strip(T.kerb + 0.3 - T.roadHalf - 0.3, s * (T.roadHalf + 0.3 + (T.kerb - T.roadHalf) / 2), 0.15, paveTex(), 2, 2);
  strip(0.3, s * (T.roadHalf + 0.15), 0.15, kerbTex(false), 0.3, 4);
  strip(0.15, s * T.roadHalf, 0.075, kerbTex(true), 0.15, 4, s < 0 ? Math.PI / 2 : -Math.PI / 2, true);
}
// Marine Drive only (as in reference photos): a grass verge instead of pavement on the sea side,
// the double-track coast railway on concrete sleepers, a bank of brown boulders, then the sea.
function grassTex() {
  return texFromCanvas(canvas2d(128, 128, (c) => {
    c.fillStyle = '#7f9a4a'; c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 500; i++) { c.fillStyle = pick(['#6d8a3c', '#93ad5a', '#a39a7c', '#5f7a35']); c.fillRect(Math.random() * 128, Math.random() * 128, 2, 4); }
  }), true);
}
function doubleTrackTex() {
  return texFromCanvas(canvas2d(256, 64, (c) => {
    c.fillStyle = '#8c7f6c'; c.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 500; i++) { c.fillStyle = Math.random() < 0.5 ? '#7a6f5e' : '#a39684'; c.fillRect(Math.random() * 256, Math.random() * 64, 3, 3); }
    for (const x0 of [14, 142]) {
      c.fillStyle = '#c9c4ba'; c.fillRect(x0, 4, 100, 12); c.fillRect(x0, 36, 100, 12);     // concrete sleepers
      c.fillStyle = '#6e7378'; c.fillRect(x0 + 22, 0, 5, 64); c.fillRect(x0 + 73, 0, 5, 64);   // rails
    }
  }), true);
}
function boulderTex() {
  return texFromCanvas(canvas2d(128, 128, (c) => {
    c.fillStyle = '#6b5a4a'; c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 40; i++) {
      c.fillStyle = pick(['#a0683e', '#8a5a36', '#b97a48', '#7a6555', '#5e4a3c']);
      c.beginPath(); c.ellipse(Math.random() * 128, Math.random() * 128, 8 + Math.random() * 14, 6 + Math.random() * 10, Math.random() * 3, 0, Math.PI * 2); c.fill();
    }
  }), true);
}
const sea = [
  strip(2.0, T.roadHalf + 0.3 + 1.0, 0.16, grassTex(), 2, 2),
  strip(5.2, T.kerb + 2.9, 0.06, doubleTrackTex(), 5.2, 1.3),
  strip(3.6, T.kerb + 7.3, 0.12, boulderTex(), 3.6, 3.6),
  strip(400, T.kerb + 209.1, 0.02, seaTex(), 25, 25),
];
for (const m of sea) m.userData.theme = 'marine';
const seaWater = sea[3];
function updateStrips() {
  const centre = player.z - STRIP_BACK + STRIP / 2;
  const start = centre - STRIP / 2;
  for (const m of strips) {
    const u = m.userData, tex = m.material.map;
    m.visible = !u.theme || u.theme === route.theme;
    if (!m.visible) continue;
    m.position.copy(V(u.x, u.y, centre));
    if (m === seaWater) tex.offset.x = (clock * 0.02) % 1;               // waves drifting in
    const off = ((start / u.tileL) % 1 + 1) % 1;
    if (u.vertical) tex.offset.x = u.rotY > 0 ? -off : off; else tex.offset.y = off;
  }
}

// ===== Tuk-tuks =====
const SKIN = '#a0704a';
const tukFaceTex = (key, fn) => cachedTex('tuk:' + key, () => paintTex(1.7, 1.9, 220, fn));

function buildTuk(paint, plate, sticker, opts = {}) {
  const root = new THREE.Group();      // positioned on the road
  const pivot = new THREE.Group();     // tips over around a wheel edge
  const body = new THREE.Group();      // the tuk itself
  root.add(pivot); pivot.add(body);
  const wheels = [];
  const glb = models.tuk && models.tuk.length ? models.tuk[0] : null;

  if (glb) {
    const m = glb.clone(true);
    if (models.tukConfig.paint && models.tukConfig.paint.length) recolour(m, models.tukConfig, paint.body);
    body.add(m);
    if (sticker) {                                       // the player's rear-canopy sticker
      const tex = cachedTex('sticker:' + sticker + paint.trim, () => texFromCanvas(canvas2d(256, 80, (g, w, h) => {
        g.font = `bold 52px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 8; g.strokeStyle = '#1b1b1b'; g.strokeText(sticker, w / 2, h / 2 + 4);
        g.fillStyle = paint.trim; g.fillText(sticker, w / 2, h / 2 + 4);
      })));
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.19),
        new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      const st = models.tukConfig.sticker || {};
      decal.position.copy(V(0, st.y ?? 1.3, st.z ?? -0.04));
      body.add(decal);
    }
  } else {
    const bodyM = mat(paint.body), dark = mat('#20262b'), trim = mat(paint.trim);
    box(body, 1.42, 0.72, 1.75, 0, 0.61, 0.875, bodyM);                 // rear tub
    box(body, 0.95, 0.6, 0.75, 0, 0.55, 2.0, bodyM);                    // nose
    box(body, 1.44, 0.07, 1.75, 0, 0.6, 0.875, trim);                    // painted stripe
    box(body, 1.4, 0.08, 1.95, 0, 1.66, 1.1, dark);                      // roof
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.95, 12, 1, false, 0, Math.PI), dark);
    arch.rotation.set(Math.PI / 2, 0, Math.PI / 2); arch.scale.set(1, 1, 0.22);
    arch.position.copy(V(0, 1.68, 1.1)); body.add(arch);
    for (const [px, pz] of [[-0.66, 0.1], [0.66, 0.1], [-0.6, 2.0], [0.6, 2.0]]) box(body, 0.06, 0.66, 0.06, px, 1.3, pz, dark);
    box(body, 1.38, 0.6, 0.06, 0, 1.3, 0.05, dark);                      // back curtain
    const glass = new THREE.MeshLambertMaterial({ color: '#9cc8d6', transparent: true, opacity: 0.55 });
    box(body, 1.1, 0.5, 0.03, 0, 1.28, 2.02, glass);                     // windscreen
    // Driver, visible through the open sides
    box(body, 0.5, 0.42, 0.32, 0, 1.12, 1.5, mat(opts.shirt || '#e9e2cf'));
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat(SKIN));
    head.position.copy(V(0, 1.46, 1.5)); body.add(head);
    wheels.push(wheel(body, -0.62, 0.45), wheel(body, 0.62, 0.45), wheel(body, 0, 2.15, 0.24, 0.15));
    // Painted rear and front panels from the 2D art
    const rear = planeWith(tukFaceTex(`r:${paint.body}:${plate}:${sticker}`, () => drawTukRear(paint, plate, sticker)), 1.7, 1.9);
    rear.position.copy(V(0, 0.95, -0.02)); body.add(rear);
    const front = planeWith(tukFaceTex(`f:${paint.body}`, () => drawTukFront(paint)), 1.7, 1.9);
    front.rotation.y = Math.PI; front.position.copy(V(0, 0.95, 2.41)); body.add(front);
  }
  // Garage upgrades you can see: chrome exhaust pipes, a bull bar and side rails, a lifted ride
  const mods = opts.mods || {};
  const chrome = mat('#dfe3e8');
  if (mods.pipes) {
    const r = 0.05 + 0.012 * (mods.exhaust || 0);
    for (const px of mods.pipes > 1 ? [0.45, -0.45] : [0.5]) {
      const pipe = new THREE.Mesh(UNIT_CYL, chrome);
      pipe.scale.set(r, 0.55, r); pipe.rotation.x = Math.PI / 2; pipe.position.copy(V(px, 0.3, 0.12)); body.add(pipe);
      const tip = new THREE.Mesh(UNIT_CYL, mat('#2a2a2a'));
      tip.scale.set(r * 0.7, 0.02, r * 0.7); tip.rotation.x = Math.PI / 2; tip.position.copy(V(px, 0.3, -0.155)); body.add(tip);
    }
  }
  if (mods.bullbar) {
    for (const px of [-0.38, 0.38]) box(body, 0.06, 0.62, 0.06, px, 0.6, 2.52, chrome);
    box(body, 0.9, 0.06, 0.06, 0, 0.88, 2.52, chrome);
    box(body, 0.9, 0.06, 0.06, 0, 0.5, 2.55, chrome);
    if (mods.bullbar > 1) for (const px of [-0.78, 0.78]) box(body, 0.05, 0.05, 1.8, px, 0.38, 1.1, chrome);
  }
  // Kicking legs that swing out of the open sides
  const legs = {};
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.copy(V(side * 0.7, 1.0, 1.45));
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 1.2, 8), mat(opts.legs || '#2c3e50'));
    limb.rotation.z = Math.PI / 2; limb.position.x = side * 0.6;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.28), mat('#4e342e'));
    foot.position.x = side * 1.22;
    leg.add(limb, foot); leg.visible = false;
    body.add(leg); legs[side] = leg;
  }
  shadowsOn(body);
  root.userData = { pivot, body, legs, wheels, lift: mods.lift || 0 };
  return root;
}

function updateTuk(m, r, dt) {
  const { pivot, body, legs, wheels } = m.userData;
  const side = r.x >= 0 ? 1 : -1;
  // Body rolls to the outside of a lane change; the whole tuk turns to face where it's heading.
  let lean = -r.steerVis * 0.09 + Math.sin(clock * 30) * r.wobble * 0.2;
  if (r.crashT > 0) {
    const k = 1 - r.crashT / T.crashTime;
    lean = (k < 0.75 ? Math.min(1, k * 5) : (1 - k) / 0.25) * 1.4 * side;
  }
  if (r.wrecked) lean = 1.5 * side;
  m.position.copy(V(r.x, r.hop, r.z));
  // Tip around the outside wheel edge
  pivot.position.x = side * 0.75; body.position.x = -side * 0.75;
  pivot.rotation.z = -lean;
  const live = r.crashT <= 0 && !r.wrecked;
  m.rotation.y = live ? -Math.atan2(r.vx + r.shove * 0.5, Math.max(r.v, 6)) : 0;   // pivots on the rear axle
  body.position.y = m.userData.lift + (r.v > 0.5 && !r.wrecked ? Math.sin(clock * 45 + r.z) * 0.012 : 0);
  for (const w of wheels) w.rotation.x -= (r.v * dt) / 0.26;
  for (const s of [-1, 1]) {
    const on = r.kickT > 0 && r.kickSide === s;
    legs[s].visible = on;
    if (on) legs[s].scale.x = Math.max(0.05, Math.sin(Math.PI * clamp(r.kickT / T.kickTime, 0, 1)));
  }
  m.visible = !(r.invulnT > 0 && Math.floor(clock * 12) % 2);
}

// ===== Traffic =====
function busFace(paint, front) {
  return () => {
    rr(-0.95, 0, 0.38, 0.4, '#151515', 0.05); rr(0.57, 0, 0.38, 0.4, '#151515', 0.05);
    rr(-1.15, 0.25, 2.3, 2.95, paint.body, 0.12);
    rr(-1.12, 0.2, 2.24, 0.25, '#232323', 0.05);
    rr(-1.1, 1.05, 2.2, 0.28, paint.accent);
    if (front) {
      rr(-1.05, 1.45, 2.1, 1.35, '#26333c', 0.1);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath(); ctx.moveTo(-0.7, 1.45); ctx.lineTo(-0.3, 1.45); ctx.lineTo(0.1, 2.8); ctx.lineTo(-0.3, 2.8); ctx.fill();
      rr(-0.95, 2.86, 1.9, 0.27, '#111', 0.03);
      stext(paint.dest, 0, 2.995, 0.19, '#ffb020', 1.8);
      rr(-1.0, 0.5, 0.36, 0.2, '#fff6d6', 0.06); rr(0.64, 0.5, 0.36, 0.2, '#fff6d6', 0.06);
    } else {
      rr(-0.95, 1.75, 1.9, 1.05, '#26333c', 0.1);
      rr(-1.02, 0.55, 0.2, 0.42, '#e23b2e', 0.04); rr(0.82, 0.55, 0.2, 0.42, '#e23b2e', 0.04);
      rr(-0.32, 2.86, 0.64, 0.26, '#111', 0.03);
      stext(paint.route, 0, 2.99, 0.2, '#ffb020');
    }
    rr(-0.3, 0.5, 0.6, 0.2, '#f4f1e8', 0.03);
  };
}
// Both ends get painted faces, so the same model works coming and going.
function faces(group, key, w, h, d, painter) {
  const rearT = cachedTex(key + ':r', () => paintTex(w, h, 160, painter(false)));
  const frontT = cachedTex(key + ':f', () => paintTex(w, h, 160, painter(true)));
  const rear = planeWith(rearT, w, h); rear.position.copy(V(0, h / 2, -0.02)); group.add(rear);
  const front = planeWith(frontT, w, h); front.rotation.y = Math.PI; front.position.copy(V(0, h / 2, d + 0.02)); group.add(front);
}

function buildVehicle(c) {
  const vt = VEHICLES[c.type];
  const root = new THREE.Group(), inner = new THREE.Group();
  root.add(inner);
  inner.position.z = vt.d / 2;                       // model runs from 0 to d (world z); centre it on the root
  const wheels = [];
  const glbList = models[c.type];
  if (c.type === 'tuk') {
    const paint = byV(TRAFFIC_TUKS, c.paint);
    const t = buildTuk(paint, 'WP · 1984', null);
    inner.add(t); root.userData = { inner, wheels: t.userData.wheels, d: vt.d };
    return root;
  }
  if (glbList && glbList.length) {
    inner.add(glbList[Math.floor(c.paint * glbList.length) % glbList.length].clone(true));
  } else if (c.type === 'bus') {
    const paint = byV(BUS_PAINTS, c.paint);
    box(inner, vt.w, 2.95, vt.d, 0, 1.725, vt.d / 2, mat(paint.body));
    for (const s of [-1, 1]) {
      box(inner, 0.04, 1.05, vt.d - 1.2, s * (vt.w / 2 + 0.01), 2.22, vt.d / 2, mat('#26333c'));
      box(inner, 0.04, 0.3, vt.d, s * (vt.w / 2 + 0.01), 1.15, vt.d / 2, mat(paint.accent));
    }
    faces(inner, 'bus:' + paint.route, 2.4, 3.25, vt.d, f => busFace(paint, f));
    for (const z of [1.9, vt.d - 2.2]) for (const s of [-1, 1]) wheels.push(wheel(inner, s * 0.95, z, 0.5, 0.3));
  } else if (c.type === 'van') {
    const body = byV(VAN_PAINTS, c.paint);
    box(inner, vt.w, 1.9, vt.d, 0, 1.25, vt.d / 2, mat(body));
    for (const s of [-1, 1]) box(inner, 0.04, 0.55, vt.d - 2, s * (vt.w / 2 + 0.01), 1.6, vt.d / 2 - 0.3, mat('#2b3640'));
    faces(inner, 'van:' + body, 2.0, 2.3, vt.d, f => () => drawVanFace(body, f));
    for (const z of [0.9, vt.d - 0.9]) for (const s of [-1, 1]) wheels.push(wheel(inner, s * 0.82, z, 0.33, 0.22));
  } else {
    const body = byV(CAR_PAINTS, c.paint);
    box(inner, vt.w, 0.72, vt.d, 0, 0.61, vt.d / 2, mat(body));
    const glass = mat('#2b3640');
    box(inner, vt.w - 0.2, 0.5, 2.1, 0, 1.22, vt.d / 2 - 0.1, [glass, glass, mat(body), glass, glass, glass]);
    faces(inner, 'car:' + body, 1.9, 1.1, vt.d, f => () => drawCarFace(body, f));
    for (const z of [0.8, vt.d - 0.8]) for (const s of [-1, 1]) wheels.push(wheel(inner, s * 0.78, z, 0.32, 0.2));
  }
  shadowsOn(inner);
  root.userData = { inner, wheels, d: vt.d };
  return root;
}
function updateVehicle(m, c, dt) {
  const vt = VEHICLES[c.type];
  m.position.copy(V(c.x, 0, c.z + vt.d / 2));
  m.rotation.y = c.oncoming ? Math.PI : 0;
  m.userData.inner.position.z = vt.d / 2;           // V() flips z: inner spans 0..d forward
  for (const w of m.userData.wheels) w.rotation.x -= (Math.abs(c.v) * dt) / 0.4;
}

// ===== Colombo streetscape =====
// Buildings and kerbside props are built from boxes and a few shapes, with painted canvas textures.
// Inside a building or prop group, x is across the road (as in the world), y is up, and z runs forward
// from the object's start (so it maps to three.js -z).
const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 14);
const UNIT_SPHERE = new THREE.SphereGeometry(1, 12, 8);
// Triangular prism for pitched roofs: ridge along z, base from y = 0 to the ridge at y = 1, width 1, length 1.
const PRISM = (() => {
  const g = new THREE.CylinderGeometry(1, 1, 1, 3, 1);
  g.rotateX(Math.PI / 2); g.rotateZ(Math.PI);
  g.scale(1 / (2 * Math.sin(Math.PI / 3)), 1 / 1.5, 1);
  g.translate(0, 1 / 3, 0);
  return g;
})();
function ub(parent, w, h, d, x, y, z, material, shadow = true) {      // box: y is its bottom, z its centre
  const m = new THREE.Mesh(UNIT_BOX, material);
  m.scale.set(w, h, d); m.position.set(x, y + h / 2, -z);
  m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
}
function ucyl(parent, r, h, x, y, z, material, shadow = true) {
  const m = new THREE.Mesh(UNIT_CYL, material);
  m.scale.set(r, h, r); m.position.set(x, y + h / 2, -z);
  m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
}
function usphere(parent, r, x, y, z, material, sy = 1) {
  const m = new THREE.Mesh(UNIT_SPHERE, material);
  m.scale.set(r, r * sy, r); m.position.set(x, y, -z); m.castShadow = true; parent.add(m); return m;
}
function roof(parent, w, h, d, x, y, z, material) {
  const m = new THREE.Mesh(PRISM, material);
  m.scale.set(w, h, d); m.position.set(x, y, -z); m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}
const flat = c => mat(c, { flatShading: true });
const TILE = '#b5532e';
const roadFace = b => b.side * (T.kerb + 0.3);          // x of the wall that faces the road
function textMat(key, w, h, bg, fg, text, font = 'bold', pad = 0.12) {
  return cachedTex('txt:' + key, () => new THREE.MeshLambertMaterial({ map: texFromCanvas(canvas2d(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.font = `${font} ${h * 0.55}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + h * 0.04, w * (1 - pad * 2));
  })) }));
}
const contrast = c => (['#ffffff', '#f6c445', '#f4a261', '#efe7d6', '#e6d3a3', '#f0e2c0'].includes(c) ? '#2a1420' : '#ffffff');

// ----- Weathering -----
// Colombo concrete weathers in the monsoon: black mould runs down from every ledge, plaster gets
// patched, upper floors fade, and the ground floor is often repainted brighter than the rest.
function mixHex(a, b, t) { return '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString(); }
function streaks(g, x0, x1, yTop, lenPx, alpha) {
  for (let x = x0; x < x1; x += 3 + Math.random() * 9) {
    const w = 2 + Math.random() * 6, l = lenPx * (0.3 + Math.random());
    const gr = g.createLinearGradient(0, yTop, 0, yTop + l);
    gr.addColorStop(0, `rgba(28,30,26,${alpha * (0.4 + Math.random() * 0.6)})`); gr.addColorStop(1, 'rgba(28,30,26,0)');
    g.fillStyle = gr; g.fillRect(x, yTop, w, l);
  }
}
function patches(g, w, h, color, n) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = shade(color, 0.88 + Math.random() * 0.22); g.globalAlpha = 0.45;
    g.fillRect(Math.random() * w, Math.random() * h, 10 + Math.random() * 60, 8 + Math.random() * 40);
  }
  g.globalAlpha = 1;
}
// White grime texture, tinted per building through the material colour (side and end walls).
const grimeCache = new Map();
function grimeMat(color) {
  if (!grimeCache.has(color)) {
    const tex = cachedTex('grime', () => texFromCanvas(canvas2d(128, 256, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      patches(g, w, h, '#ffffff', 14);
      streaks(g, 0, w, 0, 90, 0.35); streaks(g, 0, w, h * 0.45, 60, 0.2);
      const dirt = g.createLinearGradient(0, h - 30, 0, h); dirt.addColorStop(0, 'rgba(40,36,30,0)'); dirt.addColorStop(1, 'rgba(40,36,30,0.4)');
      g.fillStyle = dirt; g.fillRect(0, h - 30, w, 30);
    })));
    grimeCache.set(color, new THREE.MeshLambertMaterial({ map: tex, color }));
  }
  return grimeCache.get(color);
}
function tinMat() {
  return cachedTex('tinMat', () => {
    const t = texFromCanvas(canvas2d(128, 64, (g, w, h) => {
      for (let x = 0; x < w; x += 8) { g.fillStyle = x % 16 ? '#9aa0a6' : '#7d8389'; g.fillRect(x, 0, 8, h); }
      for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(140,70,30,${0.2 + Math.random() * 0.3})`; g.fillRect(Math.random() * w, Math.random() * h, 6 + Math.random() * 20, 4 + Math.random() * 14); }
    }), true);
    t.repeat.set(3, 1);
    return new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide });
  });
}
function breezeTex() {
  // Decorative ventilation blocks: a square with four quarter-circle holes, tiled
  return cachedTex('breeze', () => texFromCanvas(canvas2d(64, 64, (g) => {
    g.fillStyle = '#e8e1d2'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#3a3a36';
    for (const [x, y] of [[0, 0], [64, 0], [0, 64], [64, 64]]) { g.beginPath(); g.arc(x, y, 26, 0, Math.PI * 2); g.fill(); }
    g.beginPath(); g.arc(32, 32, 8, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#c9c1b0'; g.lineWidth = 3; g.strokeRect(1, 1, 62, 62);
  }), true));
}

// ----- Painted facades -----
// A road-facing wall: windows, ground-floor shop and (unless there's a big board) a small signboard.
// The texture runs along the road; the mesh decides which way it faces.
function shopFacade(b, opts = {}) {
  const ppm = 16, cw = Math.ceil(b.d * ppm), ch = Math.ceil(b.h * ppm);
  const age = b.age ?? 0.5;
  const wall = mixHex(b.color, '#9a958c', age * 0.35);
  return texFromCanvas(canvas2d(cw, ch, (g) => {
    const Y = y => ch - y * ppm, Z = z => z * ppm;
    g.fillStyle = wall; g.fillRect(0, 0, cw, ch);
    patches(g, cw, ch, wall, 10 + Math.floor(age * 20));
    if (b.repaint && b.floors > 1) {                    // freshly painted shop floor under faded floors
      g.fillStyle = b.repaint; g.fillRect(0, Y(3.0), cw, 3.0 * ppm);
      g.fillStyle = shade(b.repaint, 0.8); g.fillRect(0, Y(3.0), cw, 0.1 * ppm);
    }
    g.fillStyle = shade(wall, 1.15); g.fillRect(0, Y(b.h), cw, 0.35 * ppm);
    streaks(g, 0, cw, Y(b.h - 0.35), 1.8 * ppm, 0.25 + age * 0.4);              // from the parapet
    const winEnd = b.breeze ? b.d - 1.9 : b.d - 0.5;
    for (let f = 1; f < b.floors; f++) {
      const y = f * 3;
      g.fillStyle = shade(wall, 0.82); g.fillRect(0, Y(y), cw, 0.14 * ppm);
      streaks(g, 0, cw, Y(y), 0.9 * ppm, 0.15 + age * 0.3);                    // from each floor ledge
      for (let wz = 0.9; wz + 1.3 < winEnd; wz += 2.3) {
        g.fillStyle = shade(wall, 1.22); g.fillRect(Z(wz - 0.12), Y(y + 2.3), 1.54 * ppm, 1.68 * ppm);
        g.fillStyle = b.win; g.fillRect(Z(wz), Y(y + 2.2), 1.3 * ppm, 1.5 * ppm);
        g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(Z(wz), Y(y + 2.2), 0.3 * ppm, 1.5 * ppm);
        g.fillStyle = shade(wall, 0.7);
        for (let k = 1; k < 4; k++) g.fillRect(Z(wz) + k * 0.33 * ppm, Y(y + 2.2), 2, 1.5 * ppm);   // grilles
        streaks(g, Z(wz), Z(wz + 1.3), Y(y + 0.7), 0.6 * ppm, 0.2 + age * 0.35);  // under the sill
      }
    }
    if (!opts.noShop) {
      g.fillStyle = b.shutter ? '#8b9096' : '#3a2f2a'; g.fillRect(Z(0.4), Y(2.5), (b.d - 0.8) * ppm, 2.5 * ppm);
      if (b.shutter) {
        g.fillStyle = '#70757b'; for (let y = 0.25; y < 2.5; y += 0.3) g.fillRect(Z(0.4), Y(y + 0.06), (b.d - 0.8) * ppm, 0.06 * ppm);
        g.fillStyle = b.board === '#ffffff' ? '#b3122e' : b.board;            // shop name painted on the shutter
        g.font = `900 ${0.7 * ppm}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(b.sign ? b.sign.en : b.shop, Z(b.d / 2), Y(1.4), (b.d - 1.4) * ppm);
      } else for (let wz = 0.8, i = 0; wz < b.d - 1; wz += 1.1, i++) {
        g.fillStyle = GOODS[(i + Math.floor(b.v * 13)) % GOODS.length]; g.fillRect(Z(wz), Y(1.6), 0.8 * ppm, 0.7 * ppm);
        g.fillStyle = GOODS[(i + 2 + Math.floor(b.v * 7)) % GOODS.length]; g.fillRect(Z(wz), Y(0.8), 0.8 * ppm, 0.6 * ppm);
      }
      if (!b.bigBoard) {
        g.fillStyle = b.board; g.fillRect(Z(0.5), Y(3.45), (b.d - 1) * ppm, 0.7 * ppm);
        g.fillStyle = contrast(b.board);
        g.font = `bold ${0.48 * ppm}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(b.shop, Z(b.d / 2), Y(3.1), (b.d - 1.4) * ppm);
      }
    }
    const dirt = g.createLinearGradient(0, ch - 0.6 * ppm, 0, ch);
    dirt.addColorStop(0, 'rgba(40,36,30,0)'); dirt.addColorStop(1, 'rgba(40,36,30,0.45)');
    g.fillStyle = dirt; g.fillRect(0, ch - 0.6 * ppm, cw, 0.6 * ppm);
  }));
}

// First-floor name board in three scripts
function nameBoardTex(b, wM, hM) {
  const ppm = 80, cw = Math.ceil(wM * ppm), ch = Math.ceil(hM * ppm);
  const fg = contrast(b.board), accent = b.board === '#b3122e' ? '#f6c445' : '#b3122e';
  return texFromCanvas(canvas2d(cw, ch, (g) => {
    g.fillStyle = b.board; g.fillRect(0, 0, cw, ch);
    g.strokeStyle = accent; g.lineWidth = 10; g.strokeRect(8, 8, cw - 16, ch - 16);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg;
    g.font = `900 ${ch * 0.36}px ${FONT}`; g.fillText(b.sign.en, cw / 2, ch * 0.3, cw - 60);
    g.fillStyle = accent === '#f6c445' ? '#f6c445' : fg;
    g.font = `bold ${ch * 0.24}px ${FONT}`; g.fillText(b.sign.si, cw / 2, ch * 0.62, cw - 80);
    g.fillStyle = fg; g.font = `bold ${ch * 0.15}px ${FONT}`; g.fillText(b.sign.ta, cw / 2, ch * 0.85, cw - 80);
    streaks(g, 0, cw, ch - 12, 18, 0.25);
  }));
}

// Vinyl banners strung on the facade
const BANNER_ADS = [
  { t: 'MEGA SALE', s: 'UP TO 50% OFF', bg: '#f6c445', fg: '#c0392b' },
  { t: 'A/L CLASSES', s: 'Physics · Chemistry · Maths', bg: '#ffffff', fg: '#1d3557' },
  { t: 'TO LET', s: 'Call 077 123 4567', bg: '#ffffff', fg: '#c0392b' },
  { t: 'අඩු මිලට', s: 'LOW PRICES', bg: '#e94b3c', fg: '#ffffff' },
  { t: 'NEW ARRIVALS', s: 'Wedding sarees', bg: '#8e44ad', fg: '#ffffff' },
  { t: 'GRAND OPENING', s: 'Free gift with every bill', bg: '#178a4c', fg: '#f6c445' },
];
function vinylTex(ad) {
  return cachedTex('vinyl:' + ad.t, () => texFromCanvas(canvas2d(512, 208, (g, w, h) => {
    g.fillStyle = ad.bg; g.fillRect(0, 0, w, h);
    g.fillStyle = ad.fg; g.fillRect(0, h - 26, w, 26);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 78px ${FONT}`; g.fillText(ad.t, w / 2, 78, w - 30);
    g.font = `bold 34px ${FONT}`; g.fillText(ad.s, w / 2, 148, w - 30);
    for (const [x, y] of [[10, 10], [w - 10, 10], [10, h - 10], [w - 10, h - 10]]) { g.fillStyle = '#bbb'; g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); }
  })));
}

// Hand-painted adverts on bare end walls (made-up brands)
const WALL_ADS = [
  { brand: 'SUNRAY CEMENT', tag: 'Builds Lanka strong', bg: '#1d3557', fg: '#f6c445' },
  { brand: 'KING COCONUT CRUSH', tag: 'Thambili fresh!', bg: '#f29a1f', fg: '#ffffff' },
  { brand: 'SAMAN PAINTS', tag: 'Colour your home', bg: '#e94b3c', fg: '#ffffff' },
  { brand: 'MONSOON MOBILE', tag: '4G on every road', bg: '#6b2d8f', fg: '#ffffff' },
  { brand: 'TUK TYRES', tag: 'Grip the road', bg: '#1b1b1b', fg: '#f6c445' },
  { brand: 'LUCKY LOTTERY', tag: 'රු. මිලියන 50', bg: '#178a4c', fg: '#ffffff' },
  { brand: 'ISLAND TEA', tag: 'Pure Ceylon', bg: '#0f5e33', fg: '#f2e3b3' },
];
function endWallTex(b, wall) {
  const ad = WALL_ADS[Math.floor(b.v * WALL_ADS.length) % WALL_ADS.length];
  const ppm = 14, cw = Math.ceil(b.w * ppm), ch = Math.ceil(b.h * ppm);
  return texFromCanvas(canvas2d(cw, ch, (g) => {
    g.fillStyle = wall; g.fillRect(0, 0, cw, ch);
    patches(g, cw, ch, wall, 12);
    const top = 0.7 * ppm, bot = ch - 3.4 * ppm, x0 = 0.4 * ppm, x1 = cw - 0.4 * ppm;
    g.globalAlpha = 0.88;                               // faded paint
    g.fillStyle = ad.bg; g.fillRect(x0, top, x1 - x0, bot - top);
    g.fillStyle = ad.fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${Math.min(1.1 * ppm, (x1 - x0) / 7)}px ${FONT}`;
    g.fillText(ad.brand, cw / 2, top + (bot - top) * 0.35, x1 - x0 - 20);
    g.font = `bold ${Math.min(0.6 * ppm, (x1 - x0) / 12)}px ${FONT}`;
    g.fillText(ad.tag, cw / 2, top + (bot - top) * 0.62, x1 - x0 - 20);
    g.beginPath(); g.arc(cw / 2, top + (bot - top) * 0.84, 0.35 * ppm, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
    streaks(g, 0, cw, top - 4, 2.5 * ppm, 0.35);
    streaks(g, 0, cw, 0, 1.2 * ppm, 0.3);
  }));
}

// The road-facing side of a box is +x for buildings on the left, -x on the right.
function faceMats(b, roadMat, other, top) {
  const m = [other, other, top || other, other, other, other];
  m[b.side < 0 ? 0 : 1] = roadMat;
  return m;
}
function awning(g, b, z0, len, y = 2.45, fx = roadFace(b)) {
  const tex = awningTex(b.awning).clone(); tex.needsUpdate = true; tex.repeat.set(1, len / 0.7);
  const a = new THREE.Mesh(UNIT_BOX, [mat(b.awning), mat(b.awning), new THREE.MeshLambertMaterial({ map: tex }),
    mat(shade(b.awning, 0.7)), mat(b.awning), mat(b.awning)]);
  a.scale.set(1.0, 0.05, len);
  a.position.set(fx - b.side * 0.48, y, -(z0 + len / 2));
  a.rotation.z = b.side * 0.42; a.castShadow = true;
  g.add(a);
  return tex;
}

function buildShop(g, b) {
  const sb = b.setback || 0, out = -b.side;           // "out" points from the wall towards the road
  const fx = roadFace(b) + b.side * sb, cx = b.side * (T.kerb + 0.3 + sb + b.w / 2);
  const wall = mixHex(b.color, '#9a958c', (b.age ?? 0.5) * 0.35);
  const facade = shopFacade(b), fm = new THREE.MeshLambertMaterial({ map: facade });
  const mats = faceMats(b, fm, grimeMat(shade(wall, 0.85)), mat('#8c8a86'));
  const dispose = [facade, fm];
  if (b.sideAd) {                                     // painted advert on the end wall facing oncoming traffic
    const at = endWallTex(b, shade(wall, 0.92)), am = new THREE.MeshLambertMaterial({ map: at });
    mats[4] = am; dispose.push(at, am);
  }
  ub(g, b.w, b.h, b.d, cx, 0, b.d / 2, mats);
  if (sb > 0) ub(g, sb, 0.15, b.d, roadFace(b) + b.side * sb / 2, 0, b.d / 2, mat('#bdb3a0'), false);   // forecourt
  dispose.push(awning(g, b, 0.4, b.d - 0.8, 2.45, fx));

  // Concrete sunshades: a continuous "eyebrow" ledge over each floor's windows, or vertical fins
  const conc = grimeMat(shade(wall, 1.05));
  if (b.sunshade === 'eyebrow') {
    for (let f = 1; f < b.floors; f++) {
      if (f === 1 && b.bigBoard) continue;
      ub(g, 0.55, 0.08, b.d - 0.3, fx + out * 0.27, f * 3 + 2.4, b.d / 2, conc);
    }
  } else if (b.sunshade === 'fins' && b.floors > 1) {
    for (let z = 0.65; z < b.d - 0.4; z += 2.3) ub(g, 0.45, b.h - 3.4, 0.08, fx + out * 0.22, 3, z, conc);
    ub(g, 0.5, 0.1, b.d - 0.3, fx + out * 0.25, b.h - 0.5, b.d / 2, conc);
  }
  if (b.breeze && b.floors > 1) {                     // stairwell of decorative ventilation blocks
    const t = breezeTex().clone(); t.needsUpdate = true; t.repeat.set(1.3 / 0.4, (b.h - 3.6) / 0.4);
    const bm = new THREE.MeshLambertMaterial({ map: t });
    ub(g, 0.12, b.h - 3.6, 1.3, fx + out * 0.06, 3.0, b.d - 1.05, bm);
    dispose.push(t, bm);
  }
  if (b.bigBoard && b.sign) {                         // first-floor name board in three scripts
    const t = nameBoardTex(b, b.d - 0.6, 1.7), bm = new THREE.MeshLambertMaterial({ map: t });
    ub(g, 0.14, 1.7, b.d - 0.6, fx + out * 0.08, 3.2, b.d / 2, faceMats(b, bm, mat('#2a2a2a')));
    dispose.push(t, bm);
  }
  if (b.banner) {                                     // vinyl banner tied to the facade
    const ad = BANNER_ADS[Math.floor(b.v * 97) % BANNER_ADS.length];
    const floor = b.floors >= 3 ? b.floors - 1 : 1;
    if (!(floor === 1 && b.bigBoard)) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(3.4, b.d - 1), 1.35), new THREE.MeshLambertMaterial({ map: vinylTex(ad) }));
      p.rotation.y = b.side < 0 ? Math.PI / 2 : -Math.PI / 2;
      p.position.set(fx + out * 0.1, floor * 3 + 1.3, -(b.d * (0.3 + b.v * 0.4)));
      g.add(p); dispose.push(p.geometry);
    }
  }
  if (b.balcony) {
    for (let f = 1; f < b.floors; f++) {
      if (f === 1 && b.bigBoard) continue;
      const y = f * 3;
      ub(g, 0.9, 0.12, b.d - 1, fx + out * 0.45, y, b.d / 2, conc);
      ub(g, 0.05, 0.9, b.d - 1, fx + out * 0.88, y + 0.12, b.d / 2, mat('#3c3f44'));          // railing
      for (let z = 0.6; z < b.d - 0.5; z += 0.5) ub(g, 0.04, 0.9, 0.04, fx + out * 0.88, y + 0.12, z, mat('#3c3f44'), false);
      if (Math.random() < 0.5) {                                                            // washing on the line
        for (let z = 1; z < b.d - 1.2; z += 0.7) ub(g, 0.02, 0.5, 0.45, fx + out * 0.86, y + 0.7, z, mat(pick(GOODS)), false);
      }
    }
  }
  if (b.blade && !b.bigBoard) {                       // sign sticking out over the pavement
    const sm = textMat(`blade:${b.shop}:${b.board}`, 300, 80, b.board, contrast(b.board), b.shop);
    ub(g, 1.6, 0.6, 0.12, fx + out * 0.95, 3.8, b.d * 0.3, [mat('#333'), mat('#333'), mat('#333'), mat('#333'), sm, sm]);
    ub(g, 1.0, 0.04, 0.04, fx + out * 0.5, 4.45, b.d * 0.3, mat('#333'), false);
  }
  if (b.tank) {                                       // black plastic water tank on the roof
    const tz = b.d * (0.3 + b.v * 0.4), tx = fx + b.side * (1.2 + b.v * 2);
    ub(g, 1.4, 0.3, 1.4, tx, b.h, tz, mat('#77736c'));
    ucyl(g, 0.6, 1.2, tx, b.h + 0.3, tz, mat('#1d1f22'));
  }
  if (b.leanTo) {                                     // tin lean-to on the roof terrace
    const lx = fx + b.side * (b.w * 0.65), lz = b.d * 0.62, lw = b.w * 0.55, ld = b.d * 0.5;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ub(g, 0.07, dx * b.side > 0 ? 2.2 : 1.8, 0.07, lx + dx * lw / 2 * 0.9, b.h, lz + dz * ld / 2 * 0.9, mat('#555'), false);
    const sheet = ub(g, lw, 0.03, ld, lx, b.h + 2.0, lz, tinMat());
    sheet.rotation.z = -b.side * 0.12;
  }
  addSignage(g, b, fx, out);
  if (b.rebar) {                                      // the next floor, never built
    for (let z = 0.3; z < b.d; z += b.d / 3) for (const dx of [0.3, b.w - 0.3]) {
      const x = fx + b.side * dx;
      ub(g, 0.35, 0.6, 0.35, x, b.h, z, mat('#9a968e'));
      for (const o of [-0.1, 0.1]) ub(g, 0.03, 1.4, 0.03, x + o, b.h + 0.6, z, mat('#5a3e2b'), false);
    }
  }
  return dispose;
}

function buildColonial(g, b) {
  // Upper floor over a shaded arcade (Pettah / Fort style), with a clay-tiled roof
  const ppm = 16, cw = Math.ceil(b.d * ppm), ch = Math.ceil(4.2 * ppm);
  const upper = texFromCanvas(canvas2d(cw, ch, (c) => {
    c.fillStyle = b.color; c.fillRect(0, 0, cw, ch);
    c.fillStyle = shade(b.color, 0.85); c.fillRect(0, 0, cw, 0.3 * ppm); c.fillRect(0, ch - 0.25 * ppm, cw, 0.25 * ppm);
    for (let z = 0.8; z + 1.1 < b.d - 0.4; z += 2.5) {
      c.fillStyle = shade(b.color, 1.15); c.fillRect(z * ppm - 4, 0.7 * ppm - 4, 1.1 * ppm + 8, 2.6 * ppm + 8);
      c.fillStyle = '#2f6b4f'; c.fillRect(z * ppm, 0.7 * ppm, 1.1 * ppm, 2.6 * ppm);        // louvred shutters
      c.fillStyle = '#245640';
      for (let y = 0.8; y < 3.2; y += 0.16) c.fillRect(z * ppm, y * ppm, 1.1 * ppm, 2);
      c.fillStyle = '#1b3d2e'; c.fillRect(z * ppm + 0.55 * ppm - 1, 0.7 * ppm, 2, 2.6 * ppm);
    }
  }));
  const um = new THREE.MeshLambertMaterial({ map: upper });
  const fx = roadFace(b), cx = b.side * (T.kerb + 0.3 + b.w / 2), out = -b.side;
  const plain = grimeMat(shade(b.color, 0.85));
  ub(g, b.w, 4.2, b.d, cx, 3.2, b.d / 2, faceMats(b, um, plain, plain));
  // Recessed ground floor behind the columns
  const inner = shopFacade({ ...b, h: 3.2, floors: 1, color: shade(b.color, 0.9) });
  const im = new THREE.MeshLambertMaterial({ map: inner });
  ub(g, b.w - 1.8, 3.2, b.d, cx - out * 0.9, 0, b.d / 2, faceMats(b, im, plain, plain));
  ub(g, 1.8, 0.05, b.d, fx + out * -0.9, 0.12, b.d / 2, mat('#b9ad98'));                  // arcade floor
  for (let z = 0.2; z <= b.d - 0.2; z += 2.5) ub(g, 0.45, 3.2, 0.45, fx - out * 0.25, 0, z, mat(shade(b.color, 1.05)));
  ub(g, 0.5, 0.35, b.d, fx - out * 0.25, 2.85, b.d / 2, mat(shade(b.color, 1.1)));        // arcade lintel
  ub(g, b.w + 0.6, 0.25, b.d + 0.4, cx + out * 0.3, 7.4, b.d / 2, mat(shade(b.color, 0.75))); // cornice
  roof(g, b.w + 0.8, 2.0, b.d + 0.6, cx + out * 0.2, 7.6, b.d / 2, flat(TILE));
  return [upper, um, inner, im];
}

function buildKade(g, b) {
  // Single-storey boutique under a deep clay-tile or rusty tin roof, open to the street
  const facade = shopFacade({ ...b, h: 3.0, floors: 1 }), fm = new THREE.MeshLambertMaterial({ map: facade });
  const cx = b.side * (T.kerb + 0.3 + b.w / 2), fx = roadFace(b), out = -b.side;
  const wall = grimeMat(shade(mixHex(b.color, '#9a958c', (b.age ?? 0.5) * 0.35), 0.85));
  ub(g, b.w, 3.0, b.d, cx, 0, b.d / 2, faceMats(b, fm, wall, wall));
  if (b.tin) {
    const sheet = ub(g, b.w + 1.6, 0.04, b.d + 0.4, cx + out * 0.8, 3.35, b.d / 2, tinMat());
    sheet.rotation.z = b.side * 0.16;                 // single slope, high at the back
  } else {
    roof(g, b.w + 1.6, 1.4, b.d + 0.4, cx + out * 0.8, 3.0, b.d / 2, flat(TILE));
  }
  for (const z of [0.3, b.d - 0.3]) ub(g, 0.12, 3.0, 0.12, fx + out * 1.4, 0, z, mat('#6b4f3a'));  // posts
  for (let z = 0.8; z < b.d - 0.6; z += 0.9) {        // hanging bunches of bananas
    ub(g, 0.25, 0.5, 0.25, fx + out * 0.9, 2.2, z, mat(Math.random() < 0.7 ? '#e8c13a' : '#7fae3a'), false);
  }
  return [facade, fm];
}

function buildModern(g, b) {
  const ppm = 10, cw = Math.ceil(b.d * ppm), ch = Math.ceil(b.h * ppm);
  const glass = texFromCanvas(canvas2d(cw, ch, (c) => {
    c.fillStyle = '#5f7f96'; c.fillRect(0, 0, cw, ch);
    for (let y = 4; y < b.h - 0.5; y += 3.2) for (let z = 0.4; z < b.d - 0.4; z += 1.6) {
      c.fillStyle = Math.random() < 0.15 ? '#c9dde6' : '#4a6a80';
      c.fillRect(z * ppm, ch - (y + 2.6) * ppm, 1.4 * ppm, 2.4 * ppm);
    }
    c.fillStyle = b.color;
    for (let y = 4; y < b.h; y += 3.2) c.fillRect(0, ch - y * ppm, cw, 0.4 * ppm);
    c.fillStyle = '#2b3640'; c.fillRect(0.6 * ppm, ch - 3.4 * ppm, (b.d - 1.2) * ppm, 3.2 * ppm);   // lobby
  }));
  const gm = new THREE.MeshLambertMaterial({ map: glass });
  const sb = b.setback || 0, cx = b.side * (T.kerb + 0.3 + sb + b.w / 2);
  ub(g, b.w, b.h, b.d, cx, 0, b.d / 2, faceMats(b, gm, mat(b.color), mat('#8c8a86')));
  if (sb > 1.5) compoundWall(g, b, roadFace(b) + b.side * sb, b.d * 0.5, '#d6d9dc');
  ub(g, b.w * 0.4, 2.2, b.d * 0.3, cx, b.h, b.d / 2, mat(shade(b.color, 0.85)));          // lift housing
  return [glass, gm];
}

function stripeTex(key, a, bcol, n, vertical) {
  return cachedTex('stripe:' + key, () => texFromCanvas(canvas2d(64, 64, (c) => {
    c.fillStyle = a; c.fillRect(0, 0, 64, 64); c.fillStyle = bcol;
    for (let i = 0; i < n; i++) vertical ? c.fillRect(i * 64 / n, 0, 32 / n, 64) : c.fillRect(0, i * 64 / n, 64, 32 / n);
  }), true));
}
function buildMosque(g, b) {
  // Red-and-white banded mosque with domed minarets, in the spirit of Pettah's landmark
  const t = stripeTex('mosque', '#c62a2a', '#f6efe4', 1, false).clone(); t.needsUpdate = true; t.repeat.set(b.d / 3, b.h / 1.4);
  const tm = new THREE.MeshLambertMaterial({ map: t });
  const cx = b.side * (T.kerb + 0.3 + b.w / 2), fx = roadFace(b), out = -b.side;
  ub(g, b.w, b.h, b.d, cx, 0, b.d / 2, tm);
  for (let z = 1.5; z < b.d - 1; z += 2.6) ub(g, 0.05, 2.2, 1.0, fx + out * 0.02, 1.2, z, mat('#f6efe4'), false);   // arched openings
  const mt = stripeTex('minaret', '#c62a2a', '#f6efe4', 4, false).clone(); mt.needsUpdate = true; mt.repeat.set(2, 4);
  const mm = new THREE.MeshLambertMaterial({ map: mt });
  for (const z of [0.6, b.d - 0.6]) {
    ucyl(g, 0.55, b.h + 5, fx + b.side * 0.6, 0, z, mm);
    usphere(g, 0.65, fx + b.side * 0.6, b.h + 5.4, z, mat('#f6efe4'), 1.3);
    ucyl(g, 0.05, 1.2, fx + b.side * 0.6, b.h + 6.1, z, mat('#d9b44a'), false);
  }
  usphere(g, 2.0, cx, b.h, b.d / 2, mat('#f6efe4'), 1.0);
  ucyl(g, 0.06, 1.6, cx, b.h + 1.8, b.d / 2, mat('#d9b44a'), false);
  return [t, tm, mt, mm];
}

function gopuramTex(i) {
  return cachedTex('gopuram:' + i, () => texFromCanvas(canvas2d(128, 64, (c) => {
    const pal = ['#e94b3c', '#f2c12e', '#2e86de', '#27ae60', '#f39c12', '#9b59b6', '#ecf0f1', '#e84393'];
    c.fillStyle = pal[i % pal.length]; c.fillRect(0, 0, 128, 64);
    for (let k = 0; k < 9; k++) {                       // rows of little painted figures
      const x = 6 + k * 14;
      c.fillStyle = pal[(i + k + 2) % pal.length]; c.fillRect(x, 18, 9, 34);
      c.fillStyle = pal[(i + k + 4) % pal.length]; c.beginPath(); c.arc(x + 4.5, 14, 5, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, 58, 128, 6);
  })));
}
function buildKovil(g, b) {
  // Temple wall in red and white stripes, with a tiered, painted gopuram tower over the gate
  const wt = stripeTex('kovil', '#c62a2a', '#f6efe4', 2, true).clone(); wt.needsUpdate = true; wt.repeat.set(b.d / 1.2, 1);
  const wm = new THREE.MeshLambertMaterial({ map: wt });
  const fx = roadFace(b), cx = b.side * (T.kerb + 0.3 + b.w / 2);
  ub(g, 0.5, 2.4, b.d, fx + b.side * 0.25, 0, b.d / 2, wm);
  ub(g, b.w - 1, 4.5, b.d - 2, cx + b.side * 0.5, 0, b.d / 2, mat('#e9d7b4'));
  const gz = b.d / 2, gx = fx + b.side * 2.4;
  let w = 4.4, d = 6.0, y = 0;
  ub(g, w, 4, d, gx, 0, gz, mat('#e9d7b4')); y = 4;
  for (let i = 0; i < 6; i++) {
    const tm = new THREE.MeshLambertMaterial({ map: gopuramTex(i) });
    ub(g, w, 1.6, d, gx, y, gz, tm);
    ub(g, w + 0.3, 0.18, d + 0.3, gx, y + 1.6, gz, mat('#f2c12e'), false);
    y += 1.78; w *= 0.84; d *= 0.8;
  }
  const top = new THREE.Mesh(UNIT_CYL, mat('#e94b3c'));
  top.scale.set(w * 0.5, d, w * 0.5); top.rotation.x = Math.PI / 2; top.position.set(gx, y + w * 0.4, -gz); g.add(top);
  for (const dz of [-d * 0.3, 0, d * 0.3]) ucyl(g, 0.12, 0.7, gx, y + w * 0.8, gz + dz, mat('#d9b44a'), false);
  return [wt, wm];
}

// ----- Pettah-style signage on shop-houses: stacked vertical signs, hanging banners, rooftop billboards, AC units -----
const VSIGN_WORDS = ['TEXTILES', 'FASHION', 'SAREES', 'MOBILE', 'JEWELLERS', 'SHOES', 'ELECTRICALS', 'BAGS', 'TOYS',
  'HARDWARE', 'GENTS WEAR', 'PHARMACY', 'රෙදි', 'ජංගම', 'சாரி', 'ஜவுளி'];
const VSIGN_COLS = [['#c0392b', '#ffffff'], ['#f6c445', '#1d3557'], ['#1d3557', '#f6c445'], ['#ffffff', '#c0392b'],
  ['#178a4c', '#ffffff'], ['#6b2d8f', '#ffffff'], ['#e67e22', '#ffffff'], ['#1b1b1b', '#f6c445']];
function vsignMat(word, cols) {
  const key = 'vsign:' + word + cols[0];
  return cachedTex(key + ':m', () => {
    const t = texFromCanvas(canvas2d(96, 384, (g, w, h) => {
      g.fillStyle = cols[0]; g.fillRect(0, 0, w, h);
      g.strokeStyle = cols[1]; g.lineWidth = 6; g.strokeRect(5, 5, w - 10, h - 10);
      g.save(); g.translate(w / 2, h / 2); g.rotate(-Math.PI / 2);         // reads bottom to top
      g.fillStyle = cols[1]; g.font = `900 52px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(word, 0, 2, h - 40); g.restore();
      streaks(g, 0, w, 8, 60, 0.25);
    }));
    return new THREE.MeshLambertMaterial({ map: t });
  });
}
const HANG_BANNERS = [['GRAND', 'SALE', '50%'], ['NEW', 'STOCK', 'IN'], ['අඩු', 'මිලට'], ['WHOLE', 'SALE'], ['BRIDAL', 'SAREES'], ['FREE', 'GIFT']];
function hangBannerMat(i) {
  return cachedTex('hang:' + i, () => {
    const words = HANG_BANNERS[i % HANG_BANNERS.length], cols = VSIGN_COLS[(i * 3) % VSIGN_COLS.length];
    const t = texFromCanvas(canvas2d(160, 512, (g, w, h) => {
      g.fillStyle = cols[0]; g.fillRect(0, 0, w, h);
      g.fillStyle = cols[1]; g.textAlign = 'center'; g.textBaseline = 'middle';
      words.forEach((wd, k) => { g.font = `900 ${k === 0 ? 50 : 44}px ${FONT}`; g.fillText(wd, w / 2, 80 + k * (h - 140) / Math.max(1, words.length - 1), w - 16); });
    }));
    return new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide });
  });
}
function billboardMat(i) {
  return cachedTex('bb:' + i, () => {
    const ad = WALL_ADS[i % WALL_ADS.length];
    const t = texFromCanvas(canvas2d(512, 256, (g, w, h) => {
      g.fillStyle = ad.bg; g.fillRect(0, 0, w, h);
      g.fillStyle = ad.fg; g.beginPath(); g.arc(w * 0.82, h * 0.5, 70, 0, Math.PI * 2); g.fill();
      g.fillStyle = ad.bg; g.beginPath(); g.arc(w * 0.82, h * 0.5, 50, 0, Math.PI * 2); g.fill();
      g.fillStyle = ad.fg; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = `900 54px ${FONT}`; g.fillText(ad.brand, 24, h * 0.38, w * 0.66);
      g.font = `bold 32px ${FONT}`; g.fillText(ad.tag, 24, h * 0.68, w * 0.66);
      g.strokeStyle = '#f4f1e8'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
    }));
    return new THREE.MeshLambertMaterial({ map: t });
  });
}
function addSignage(g, b, fx, out) {
  // Split AC units hung on the wall next to the windows
  if (b.ac) for (let f = 1; f < b.floors; f++) {
    if (Math.random() < 0.35) continue;
    const z = 0.6 + Math.random() * (b.d - 1.6);
    ub(g, 0.32, 0.55, 0.8, fx + out * 0.16, f * 3 + 0.3, z, mat('#e9eaea'), false);
    ub(g, 0.02, 0.36, 0.36, fx + out * 0.33, f * 3 + 0.4, z, mat('#5b5f63'), false);
  }
  // Vertical signs sticking out from the facade, one above another
  for (let i = 0; i < (b.vsigns || 0); i++) {
    const word = VSIGN_WORDS[Math.floor((b.v * 31 + i * 7) % VSIGN_WORDS.length)], cols = VSIGN_COLS[(i + Math.floor(b.v * 8)) % VSIGN_COLS.length];
    const hgt = 2.2 + ((i + b.v * 10) % 3) * 0.5, y = 3.3 + i * 2.6, z = 0.5 + ((i * 0.37 + b.v) % 1) * (b.d - 1);
    if (y + hgt > b.h + 1) break;
    const sm = vsignMat(word, cols), edge = mat(shade(cols[0], 0.7));
    ub(g, 0.95, hgt, 0.12, fx + out * 0.55, y, z, [edge, edge, edge, edge, sm, sm]);
    ub(g, 0.12, 0.06, 0.06, fx + out * 0.06, y + hgt - 0.2, z, mat('#333'), false);
  }
  // Long vertical cloth banner hanging flat on the facade
  if (b.vbanner && b.floors >= 3) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.2, Math.min(5, b.h - 4)), hangBannerMat(Math.floor(b.v * 50)));
    p.rotation.y = b.side < 0 ? Math.PI / 2 : -Math.PI / 2;
    p.position.set(fx + out * 0.08, 3.6 + Math.min(5, b.h - 4) / 2, -(b.d * (0.15 + b.v * 0.7)));
    g.add(p);
  }
  // Rooftop billboard on a steel frame, turned towards oncoming traffic
  if (b.billboard) {
    const bb = new THREE.Group();
    bb.position.set(fx + b.side * 2.2, b.h, -b.d * 0.5);
    bb.rotation.y = b.side < 0 ? -0.45 : 0.45;
    for (const x of [-2.2, 2.2]) ub(bb, 0.15, 2.0, 0.15, x, 0, 0, mat('#4a4d52'));
    const panel = ub(bb, 6.4, 3.2, 0.15, 0, 2.0, 0, [mat('#333'), mat('#333'), mat('#333'), mat('#333'), billboardMat(Math.floor(b.v * 70)), mat('#3a3d42')]);
    panel.castShadow = true;
    g.add(bb);
  }
}

// Boundary wall with a gate along the road, for buildings set back behind a compound
function compoundWall(g, b, fx, gateZ, color = '#e9e3d6') {
  const wm = grimeMat(color), cap = mat(shade(color, 0.85));
  const x = roadFace(b) + b.side * 0.15;
  for (const [z0, z1] of [[0.2, gateZ - 1.8], [gateZ + 1.8, b.d - 0.2]]) {
    if (z1 - z0 < 0.5) continue;
    ub(g, 0.25, 1.9, z1 - z0, x, 0, (z0 + z1) / 2, wm);
    ub(g, 0.35, 0.12, z1 - z0, x, 1.9, (z0 + z1) / 2, cap, false);
  }
  for (const z of [gateZ - 1.8, gateZ + 1.8]) ub(g, 0.45, 2.3, 0.45, x, 0, z, cap);
  ub(g, 0.06, 1.7, 3.2, x, 0.1, gateZ, mat('#2f3a33'));                       // steel gate
  ub(g, Math.abs(fx - x), 0.04, b.d, (fx + x) / 2, 0.15, b.d / 2, mat('#b5ab98'), false);   // forecourt
}

function buildTower(g, b) {
  // Apartment block: rows of balconies, set back behind a wall, water tanks on the roof
  const sb = b.setback || 4, fx = roadFace(b) + b.side * sb, cx = fx + b.side * b.w / 2, out = -b.side;
  const ppm = 8, cw = Math.ceil(b.d * ppm), ch = Math.ceil(b.h * ppm);
  const tex = texFromCanvas(canvas2d(cw, ch, (c) => {
    c.fillStyle = b.color; c.fillRect(0, 0, cw, ch);
    patches(c, cw, ch, b.color, 30);
    for (let y = 3; y < b.h - 1; y += 3) {
      const py = ch - y * ppm;
      c.fillStyle = shade(b.color, 0.75); c.fillRect(0, py - 2.2 * ppm, cw, 2.0 * ppm);              // recessed balcony band
      for (let z = 0.6; z < b.d - 1; z += 3) { c.fillStyle = Math.random() < 0.2 ? '#c9dde6' : '#3d4f5c'; c.fillRect(z * ppm, py - 2.0 * ppm, 1.6 * ppm, 1.7 * ppm); }
      c.fillStyle = shade(b.color, 1.1); c.fillRect(0, py - 0.25 * ppm, cw, 0.25 * ppm);            // balcony slab edge
      streaks(c, 0, cw, py, 1.2 * ppm, 0.12 + (b.age || 0) * 0.25);
    }
  }));
  const tm = new THREE.MeshLambertMaterial({ map: tex });
  ub(g, b.w, b.h, b.d, cx, 0, b.d / 2, faceMats(b, tm, grimeMat(shade(b.color, 0.9)), mat('#9a968e')));
  for (let k = 0; k < 3; k++) ucyl(g, 0.7, 1.3, cx + (k - 1) * 2, b.h, b.d * (0.3 + k * 0.2), mat('#1d1f22'));
  compoundWall(g, b, fx, b.d * 0.5);
  return [tex, tm];
}

function buildHouse(g, b) {
  // Two-storey house with a clay-tiled roof, behind a wall and gate
  const sb = b.setback || 3, fx = roadFace(b) + b.side * sb, cx = fx + b.side * b.w / 2, out = -b.side;
  const ppm = 16, cw = Math.ceil(b.d * ppm), ch = Math.ceil(b.h * ppm);
  const tex = texFromCanvas(canvas2d(cw, ch, (c) => {
    c.fillStyle = b.color; c.fillRect(0, 0, cw, ch);
    patches(c, cw, ch, b.color, 10);
    for (let f = 0; f < b.floors; f++) for (let z = 1; z < b.d - 1.5; z += 2.6) {
      const py = ch - (f * 3 + 2.3) * ppm;
      c.fillStyle = '#f4f1e8'; c.fillRect(z * ppm - 3, py - 3, 1.4 * ppm + 6, 1.4 * ppm + 6);
      c.fillStyle = '#4a3b35'; c.fillRect(z * ppm, py, 1.4 * ppm, 1.4 * ppm);
      c.fillStyle = '#7a5634'; c.fillRect(z * ppm + 0.7 * ppm - 1, py, 2, 1.4 * ppm);
    }
    streaks(c, 0, cw, 0, 1.4 * ppm, 0.2 + (b.age || 0) * 0.3);
  }));
  const tm = new THREE.MeshLambertMaterial({ map: tex });
  ub(g, b.w, b.h, b.d, cx, 0, b.d / 2, faceMats(b, tm, grimeMat(shade(b.color, 0.88))));
  roof(g, b.w + 1.2, 2.0, b.d + 1.0, cx, b.h, b.d / 2, flat(TILE));
  ub(g, 1.2, 0.12, 2.8, fx + out * 0.6, 2.7, b.d * 0.35, mat(shade(b.color, 0.9)));   // porch roof
  compoundWall(g, b, fx, b.d * 0.35, pick(['#e9e3d6', '#f2d7b6', '#d9e6dd']));
  return [tex, tm];
}

function buildConstruction(g, b) {
  // A concrete frame going up: columns and slabs, green safety netting, blue sheet hoarding at the street
  const fx = roadFace(b) + b.side * 2, cx = fx + b.side * b.w / 2, out = -b.side;
  const concrete = grimeMat('#b9b4aa');
  for (let f = 0; f <= b.floors; f++) ub(g, b.w, 0.25, b.d, cx, f * 3, b.d / 2, concrete);
  for (let z = 0.3; z < b.d; z += (b.d - 0.6) / 3) for (const dx of [0.3, b.w / 2, b.w - 0.3]) {
    ub(g, 0.4, b.floors * 3, 0.4, fx + b.side * dx, 0, z, concrete);
  }
  const net = new THREE.MeshLambertMaterial({ color: '#2f8f4e', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
  const n1 = new THREE.Mesh(new THREE.PlaneGeometry(b.d, b.floors * 3 - 3), net);
  n1.rotation.y = Math.PI / 2; n1.position.set(fx + out * 0.4, 3 + (b.floors * 3 - 3) / 2, -b.d / 2); g.add(n1);
  for (let f = 1; f < b.floors; f++) ub(g, 0.06, 0.06, b.d, fx + out * 0.45, f * 3 + 1, b.d / 2, mat('#7a7f85'), false);   // scaffold tubes
  const sign = textMat('hoarding', 512, 96, '#1f5fa8', '#ffffff', 'ආරක්ෂාව පළමුව  ·  SAFETY FIRST', 'bold', 0.05);
  const hx = roadFace(b) + b.side * 0.1, blue = mat('#2c6fbb');
  ub(g, 0.08, 2.4, b.d - 0.4, hx, 0, b.d / 2, faceMats(b, sign, blue));
  ub(g, 0.15, 0.15, 0.15, hx, 2.4, 0.3, mat('#7a7f85'), false);
  return [n1.geometry];
}

function buildTemple(g, b) {
  // Buddhist temple: white wall with a gateway, a big white dagoba and a bo tree hung with flags
  const fx = roadFace(b), out = -b.side, white = grimeMat('#f4f1e8');
  ub(g, 0.4, 1.8, b.d - 0.4, fx + b.side * 0.2, 0, b.d / 2, white);
  for (let z = 1; z < b.d - 0.5; z += 1.6) ub(g, 0.55, 2.1, 0.35, fx + b.side * 0.2, 0, z, mat('#f4f1e8'));
  ub(g, 0.6, 3.4, 0.5, fx + b.side * 0.2, 0, b.d * 0.3 - 1.5, mat('#f4f1e8'));             // gateway posts
  ub(g, 0.6, 3.4, 0.5, fx + b.side * 0.2, 0, b.d * 0.3 + 1.5, mat('#f4f1e8'));
  ub(g, 0.8, 0.5, 3.6, fx + b.side * 0.2, 3.4, b.d * 0.3, mat('#d9b44a'));
  const dx = fx + b.side * 6.5, dz = b.d * 0.62;
  ucyl(g, 3.2, 1.0, dx, 0, dz, mat('#ffffff'));
  usphere(g, 2.8, dx, 1.0, dz, mat('#ffffff'), 0.95);
  ub(g, 1.0, 0.7, 1.0, dx, 3.6, dz, mat('#f4f1e8'));
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.4, 2.6, 10), mat('#d9b44a'));
  spire.position.set(dx, 5.6, -dz); g.add(spire);
  buildRainTree(g, { side: b.side, v: 0.6 }, fx + b.side * 3, b.d * 0.15, '#2e7d32');
  return [];
}

// Big shady rain tree (Galle Road): thick trunk, umbrella canopy of overlapping blobs
function buildRainTree(g, p, x = 0, z = 0, leaf = '#3f7d3a') {
  const lean = -p.side * 0.8;
  const trunk = ucyl(g, 0.32, 4.5, x, 0, z, flat('#6b5234'));
  trunk.rotation.z = -lean * 0.12;
  for (const [bx, bz] of [[1.2, 0.6], [-1, -0.8], [0.4, -1.2]]) {
    const br = ub(g, 0.18, 2.4, 0.18, x + bx * 0.6 + lean * 0.4, 3.6, z + bz * 0.5, flat('#6b5234'));
    br.rotation.z = -bx * 0.4; br.rotation.x = bz * 0.35;
  }
  const blobs = [[0, 0, 3.4], [2.2, 0.8, 2.6], [-2.0, -0.6, 2.4], [0.8, -2.0, 2.4], [-0.6, 2.1, 2.5], [lean * 1.6, 0, 2.8]];
  for (const [bx, bz, r] of blobs) usphere(g, r, x + bx + lean, 6.2 + Math.random() * 0.6, z + bz, flat(shade(leaf, 0.85 + Math.random() * 0.3)), 0.42);
}

function buildBuilding(b) {
  const g = new THREE.Group();
  const build = { shop: buildShop, colonial: buildColonial, kade: buildKade, modern: buildModern,
    mosque: buildMosque, kovil: buildKovil, tower: buildTower, house: buildHouse,
    construction: buildConstruction, temple: buildTemple }[b.kind] || buildShop;
  g.userData.dispose = build(g, b) || [];
  return g;
}

// ----- Kerbside props -----
const PROP_COL = { pole: '#a8a59e', wood: '#7a5634', thambili: '#f29a1f' };
function palmFrondTex() {
  return cachedTex('frond', () => texFromCanvas(canvas2d(256, 64, (c) => {
    c.strokeStyle = '#6b8f3a'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(0, 32); c.quadraticCurveTo(128, 26, 256, 32); c.stroke();
    for (let x = 8; x < 250; x += 7) {
      const len = 26 * Math.sin((x / 256) * Math.PI) + 4;
      c.strokeStyle = x % 14 ? '#3fae5f' : '#2f8f4e'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(x, 31); c.lineTo(x + 10, 31 - len); c.stroke();
      c.beginPath(); c.moveTo(x, 33); c.lineTo(x + 10, 33 + len); c.stroke();
    }
  })));
}
function buildPalm(g, p) {
  const lean = -p.side * (0.6 + p.v * 1.2), h = 7 + p.v * 2.5;
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(-lean * 0.3, h * 0.6, 0), new THREE.Vector3(lean, h, 0));
  const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.17, 7), flat('#8a6a45'));
  trunk.castShadow = true; g.add(trunk);
  const fm = new THREE.MeshLambertMaterial({ map: palmFrondTex(), alphaTest: 0.5, side: THREE.DoubleSide });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + p.v;
    const frond = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85), fm);
    frond.geometry.translate(1.7, 0, 0);
    const holder = new THREE.Group();
    holder.position.set(lean, h, 0);
    holder.rotation.y = a;
    frond.rotation.order = 'ZYX';                          // lay it flat first, then let it droop
    frond.rotation.x = -Math.PI / 2;
    frond.rotation.z = 0.15 - (i % 3) * 0.3;
    frond.castShadow = true;
    holder.add(frond); g.add(holder);
  }
  for (let k = 0; k < 4; k++) usphere(g, 0.16, lean + Math.cos(k * 1.6) * 0.25, h - 0.25, Math.sin(k * 1.6) * 0.25, mat('#d98e1c'));
}
function buildLamp(g, p) {
  const out = -p.side;
  ucyl(g, 0.08, 7.2, 0, 0, 0, mat('#8d949b'));
  const arm = ub(g, 1.8, 0.08, 0.08, out * 0.9, 7.1, 0, mat('#8d949b'), false);
  arm.rotation.z = out * 0.08;
  ub(g, 0.7, 0.16, 0.34, out * 1.75, 6.95, 0, mat('#5a6066'));
  ub(g, 0.56, 0.04, 0.26, out * 1.75, 6.92, 0, new THREE.MeshBasicMaterial({ color: '#fff3c4' }), false);
}
const WIRE = new THREE.LineBasicMaterial({ color: '#1f2124' });
function sagLine(a, b, sag, n = 10) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t));
  }
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), WIRE);
}
function buildPole(g, p) {
  const m = mat(PROP_COL.pole);
  ub(g, 0.24, 8.6, 0.24, 0, 0, 0, m);
  ub(g, 1.8, 0.12, 0.12, 0, 7.9, 0, m);
  if (p.v < 0.25) { ub(g, 0.6, 0.9, 0.5, -p.side * 0.35, 5.6, 0, mat('#6e757c')); }       // transformer
  const disposables = [];
  // Wires: three along the street to the next pole, sometimes one across the road
  if (p.next) {
    const dz = p.next - p.z;
    for (const dx of [-0.8, 0, 0.8]) {
      const l = sagLine(new THREE.Vector3(dx, 7.95, 0), new THREE.Vector3(dx, 7.95, -dz), 0.55 + Math.abs(dx) * 0.1);
      g.add(l); disposables.push(l.geometry);
    }
  }
  if (p.cross) {
    const l = sagLine(new THREE.Vector3(0, 7.9, 0), new THREE.Vector3(-p.side * 2 * PROP_FOOT.pole.x, 7.9, -3), 1.2, 16);
    g.add(l); disposables.push(l.geometry);
  }
  // Paper notices and posters stuck to the pole
  if (p.v > 0.5) ub(g, 0.04, 0.6, 0.26, -p.side * 0.13, 1.4, 0, mat(pick(['#f4f1e8', '#f6c445', '#e8b9a8'])), false);
  return disposables;
}
function buildHalt(g, p) {
  // Bus halt: concrete shelter with a bench and a painted back wall
  const out = -p.side, col = pick(['#2c6fbb', '#c0392b', '#178a4c']);
  ub(g, 1.4, 0.12, 3.6, 0, 2.6, 0, mat(col));
  for (const z of [-1.6, 1.6]) ub(g, 0.12, 2.6, 0.12, out * 0.6, 0, z, mat('#9aa0a6'));
  const sign = textMat('halt', 512, 96, '#f4f1e8', '#1d3557', 'බස් නැවතුම  ·  BUS HALT', 'bold', 0.05);
  ub(g, 0.1, 2.0, 3.6, -out * 0.62, 0.6, 0, [sign, sign, mat(col), mat(col), mat(col), mat(col)]);
  ub(g, 0.5, 0.08, 3.0, -out * 0.3, 0.55, 0, mat('#8a6a45'));
  ub(g, 1.4, 0.3, 0.5, out * 0.2, 2.72, 1.7, mat(shade(col, 1.2)), false);
}
function buildCart(g, p) {
  // King coconut (thambili) cart under a beach umbrella
  ub(g, 1.0, 0.5, 1.6, 0, 0.55, 0, mat(PROP_COL.wood));
  for (const z of [-0.5, 0.5]) { const w = ucyl(g, 0.28, 0.06, 0.53, 0.0, z, mat('#2b2b2b'), false); w.rotation.z = Math.PI / 2; w.position.y = 0.28; }
  for (let i = 0; i < 14; i++) usphere(g, 0.17, (i % 3 - 1) * 0.28 + Math.random() * 0.05, 1.15 + Math.floor(i / 9) * 0.22, (Math.floor(i / 3) % 3 - 1) * 0.35, mat(PROP_COL.thambili));
  ucyl(g, 0.03, 2.3, 0.3, 0, -0.5, mat('#666'), false);
  const um = new THREE.Mesh(new THREE.ConeGeometry(1.1, 0.45, 8), flat(pick(['#e74c3c', '#2c6fbb', '#f1c40f'])));
  um.position.set(0.3, 2.45, 0.5); um.castShadow = true; g.add(um);
}
function buildStall(g, p) {
  // Fruit and veg stall with a blue tarp
  ub(g, 1.2, 0.8, 2.0, 0, 0, 0, mat(PROP_COL.wood));
  for (let i = 0; i < 6; i++) ub(g, 0.5, 0.25, 0.55, (i % 2 - 0.5) * 0.55, 0.8, (Math.floor(i / 2) - 1) * 0.6, mat(pick(['#e74c3c', '#f1c40f', '#7fae3a', '#e67e22', '#8e44ad'])), false);
  for (const [x, z] of [[-0.6, -1], [0.6, -1], [-0.6, 1], [0.6, 1]]) ub(g, 0.05, 2.3, 0.05, x, 0, z, mat('#555'), false);
  const tarp = ub(g, 1.6, 0.03, 2.4, 0, 2.3, 0, mat('#2c6fbb'));
  tarp.rotation.z = p.side * 0.18;
}
function buildPostbox(g) {
  ucyl(g, 0.25, 1.2, 0, 0, 0, mat('#c0392b'));
  usphere(g, 0.27, 0, 1.2, 0, mat('#a5281c'), 0.4);
  ub(g, 0.02, 0.05, 0.22, -0.25, 0.95, 0, mat('#1b1b1b'), false);
}
function buildShrine(g, p) {
  // Roadside shrine: a small white dagoba on a plinth, with Buddhist-flag bunting
  ub(g, 1.3, 0.9, 1.3, 0, 0, 0, mat('#f4f1e8'));
  ucyl(g, 0.45, 0.25, 0, 0.9, 0, mat('#f4f1e8'));
  usphere(g, 0.45, 0, 1.15, 0, mat('#ffffff'), 0.9);
  ub(g, 0.25, 0.2, 0.25, 0, 1.55, 0, mat('#f4f1e8'));
  const sp = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.6, 8), mat('#d9b44a')); sp.position.set(0, 2.05, 0); g.add(sp);
  const flagCols = ['#2c5aa0', '#f2c12e', '#c0392b', '#ffffff', '#e67e22'];
  for (let i = 0; i < 10; i++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.3), mat(flagCols[i % 5], { side: THREE.DoubleSide }));
    f.position.set(-0.9 + i * 0.2, 2.4 - Math.sin((i / 9) * Math.PI) * 0.25, 0); g.add(f);
  }
}
function buildProp(p) {
  const g = new THREE.Group();
  const fn = { palm: buildPalm, lamp: buildLamp, pole: buildPole, halt: buildHalt, cart: buildCart,
    stall: buildStall, postbox: buildPostbox, shrine: buildShrine, raintree: (g, p) => buildRainTree(g, p) }[p.type];
  const d = fn ? fn(g, p) : null;
  g.userData.dispose = d || [];
  shadowsOn(g);
  return g;
}
const propX = p => p.side * PROP_FOOT[p.type].x;

// ----- Marine Drive: sea wall, coast railway and the Indian Ocean on the right -----
function sleeperTex() {
  return texFromCanvas(canvas2d(128, 64, (c) => {
    c.fillStyle = '#8c7f6c'; c.fillRect(0, 0, 128, 64);
    for (let i = 0; i < 300; i++) { c.fillStyle = Math.random() < 0.5 ? '#7a6f5e' : '#a39684'; c.fillRect(Math.random() * 128, Math.random() * 64, 3, 3); }
    c.fillStyle = '#5a4a3a'; c.fillRect(20, 0, 88, 14); c.fillRect(20, 32, 88, 14);
    c.fillStyle = '#9aa0a6'; c.fillRect(38, 0, 5, 64); c.fillRect(85, 0, 5, 64);
  }), true);
}
function seaTex() {
  return texFromCanvas(canvas2d(256, 256, (c) => {
    c.fillStyle = '#3d8fb0'; c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 160; i++) {
      c.strokeStyle = `rgba(255,255,255,${0.08 + Math.random() * 0.18})`; c.lineWidth = 2;
      const x = Math.random() * 256, y = Math.random() * 256;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 10, y - 4, x + 22, y); c.stroke();
    }
  }), true);
}
function rockTex() {
  return texFromCanvas(canvas2d(128, 128, (c) => {
    c.fillStyle = '#6b6b6b'; c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 60; i++) { c.fillStyle = pick(['#555', '#7d7d7d', '#4a4a4a', '#8a857e']); c.beginPath(); c.arc(Math.random() * 128, Math.random() * 128, 6 + Math.random() * 10, 0, Math.PI * 2); c.fill(); }
  }), true);
}

function awningTex(color) {
  return cachedTex('awn:' + color, () => texFromCanvas(canvas2d(64, 16, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h); g.fillStyle = '#f5efe2'; g.fillRect(w / 2, 0, w / 2, h);
  }), true));
}
// Flat painted cut-outs that always face the camera (used for dogs).
function billboard(tex, w, h) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, alphaTest: 0.5 }));
  s.center.set(0.5, 0); s.scale.set(w, h, 1);
  return s;
}

// ===== Hazards and decorations =====
function buildHazard(h) {
  const g = new THREE.Group();
  if (h.type === 'pothole') {
    const disc = (r, color, y) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(r, 18), mat(color));
      m.rotation.x = -Math.PI / 2; m.position.y = y; m.scale.set(0.95, 0.75, 1); m.receiveShadow = true; g.add(m);
    };
    disc(1.0, '#55575c', 0.012); disc(0.86, '#1b1a19', 0.014); disc(0.5, '#4f6f86', 0.016); disc(0.26, '#7fa3bb', 0.018);
    g.userData.offZ = HAZARDS.pothole.d / 2;
  } else if (h.type === 'bump') {
    const stripesT = cachedTex('bump', () => paintTex(10, 0.2, 60, () => stripes(-5, 0, 10, 0.2, '#1f1f1f', '#f6c445', 0.3, 0.15)));
    const side = new THREE.MeshLambertMaterial({ map: stripesT });
    const m = new THREE.Mesh(new THREE.BoxGeometry(10, 0.2, 0.8), [mat('#222'), mat('#222'), mat('#2e2e2e'), mat('#222'), side, side]);
    m.position.y = 0.1; m.receiveShadow = true; g.add(m);
    g.userData.offZ = 0.4;
  } else if (h.type === 'dog') {
    const coat = Math.floor(h.v * 4);
    g.add(billboard(cachedTex(`dog:${h.v > 0.5}:${coat}:sleep`, () => paintTex(1.8, 1.2, 120, () => drawDog(h.v, false))), 1.8, 1.2));
    const run = billboard(cachedTex(`dog:${h.v > 0.5}:${coat}:run`, () => paintTex(1.8, 1.2, 120, () => drawDog(h.v, true))), 1.8, 1.2);
    run.visible = false; g.add(run);
    g.userData.run = run; g.userData.offZ = 0.4;
  } else if (h.type === 'barrier') {
    const p = planeWith(cachedTex('barrier', () => paintTex(2.2, 1.3, 120, drawBarrier)), 2.2, 1.3, { double: true });
    p.position.y = 0.65; p.castShadow = true;
    const holder = new THREE.Group(); holder.add(p); g.add(holder);
    g.userData.holder = holder; g.userData.offZ = 0.2;
  } else if (h.type === 'parked') {                    // a car parked at the kerb, same model as traffic
    const car = buildVehicle({ type: 'car', paint: h.v, oncoming: false });
    car.position.z = -VEHICLES.car.d / 2;
    g.add(car); g.userData.offZ = 0;
  }
  return g;
}
function updateHazard(m, h) {
  m.position.copy(V(h.x, 0, h.z + (m.userData.offZ || 0)));
  if (h.type === 'dog') {
    const [sleep, run] = [m.children[0], m.userData.run];
    sleep.visible = !h.gone;
    run.visible = h.gone && h.goneT < 1.5;
    if (h.gone) run.position.set(h.fleeDir * h.goneT * 5, Math.abs(Math.sin(h.goneT * 18)) * 0.15, 0);
  }
  if (h.type === 'barrier' && h.gone) {
    const k = Math.min(h.goneT, 0.3) / 0.3;
    m.userData.holder.rotation.z = -h.fleeDir * 1.4 * k;
    m.userData.holder.position.x = h.fleeDir * k * 1.2;
  }
}

function bannerTex(th) {
  return cachedTex('banner:' + th.text, () => texFromCanvas(canvas2d(1040, 140, (g, w, h) => {
    g.fillStyle = th.bg; g.fillRect(0, 0, w, h);
    g.fillStyle = th.band; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 14, w, 14);
    g.fillStyle = th.fg; g.font = `bold 72px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(th.text, w / 2, h / 2 + 4, w - 60);
  })));
}
function gantryTex(finish) {
  return cachedTex('gantry:' + finish + route.name, () => texFromCanvas(canvas2d(1160, 160, (g, w, h) => {
    g.fillStyle = finish ? '#1d1f24' : '#b3122e'; g.fillRect(0, 0, w, h);
    const sq = 20;
    for (let i = 0; i < w / sq; i++) for (const y of [0, h - sq]) { g.fillStyle = (i + y / sq) % 2 ? '#111' : '#fff'; g.fillRect(i * sq, y, sq, sq); }
    g.fillStyle = finish ? '#f6c445' : '#ffffff'; g.font = `900 84px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(finish ? 'FINISH' : 'START', w / 2, h / 2 + 4);
    g.font = `bold 30px ${FONT}`; g.fillStyle = '#ffffff';
    g.fillText(route.name.toUpperCase(), finish ? 170 : w - 170, h / 2 + 2, 260);
  })));
}
function bambooPole(g, x, h) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, h, 8), mat('#c9a24a'));
  m.position.set(x, h / 2, 0); m.castShadow = true; g.add(m);
}
function buildDecor(d) {
  const g = new THREE.Group();
  if (d.type === 'banner') {
    const th = byV(BANNERS, d.v);
    bambooPole(g, -5.5, 6); bambooPole(g, 5.5, 6);
    const p = planeWith(bannerTex(th), 10.4, 1.4, { double: true, alpha: false });
    p.position.y = 5.0; p.castShadow = true; g.add(p);
  } else {
    const finish = d.type === 'finish';
    for (const x of [-5.6, 5.6]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 6.4, 0.35), mat('#e8e2d0')); post.position.set(x, 3.2, 0); post.castShadow = true; g.add(post); }
    const face = new THREE.MeshLambertMaterial({ map: gantryTex(finish) });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(11.6, 1.6, 0.3), [mat('#333'), mat('#333'), mat('#333'), mat('#333'), face, face]);
    beam.position.y = 5.6; beam.castShadow = true; g.add(beam);
    // Painted line across our side of the road (start) or a chequered strip across the road (finish)
    const lineTex = finish
      ? cachedTex('chequer', () => texFromCanvas(canvas2d(400, 60, (c, w, h) => { for (let i = 0; i < 20; i++) for (let j = 0; j < 3; j++) { c.fillStyle = (i + j) % 2 ? '#1b1b1b' : '#f4f1e8'; c.fillRect(i * 20, j * 20, 20, 20); } })))
      : null;
    const line = new THREE.Mesh(new THREE.PlaneGeometry(finish ? 10 : 5, finish ? 1.5 : 0.4),
      finish ? new THREE.MeshLambertMaterial({ map: lineTex }) : mat('#f4f1e8'));
    line.rotation.x = -Math.PI / 2; line.position.set(finish ? 0 : -2.5, 0.02, finish ? -0.75 : 0); line.receiveShadow = true;
    g.add(line);
  }
  return g;
}

// Zebra crossings every 400 m
function buildZebra() {
  const g = new THREE.Group();
  for (let x = -T.roadHalf + 0.25; x < T.roadHalf - 0.3; x += 0.8) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 3.5), mat('#f2c230'));     // Colombo crossings are yellow
    m.rotation.x = -Math.PI / 2; m.position.set(x + 0.225, 0.015, -1.75); m.receiveShadow = true; g.add(m);
  }
  return g;
}

// ===== Particles =====
const dot = texFromCanvas(canvas2d(64, 64, (g) => {
  const gr = g.createRadialGradient(32, 32, 4, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
}));
const square = texFromCanvas(canvas2d(8, 8, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 8, 8); }));
const pool = [];
function particleSprite(i) {
  while (pool.length <= i) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, transparent: true, depthWrite: false }));
    s.visible = false; scene.add(s); pool.push(s);
  }
  return pool[i];
}
const PCOL = { smoke: '#78787d', wreck: '#28282c', dust: '#cdbea0', spark: '#ffdc5a' };
function updateParticles() {
  let i = 0;
  for (const q of particles) {
    if (Math.abs(q.z - player.z) > 80) continue;
    const s = particleSprite(i++), a = clamp(q.life / q.max, 0, 1);
    s.visible = true;
    s.position.copy(V(q.x, q.y, q.z));
    const sz = q.size * 2;
    s.scale.set(sz, sz, 1);
    s.material.map = q.kind === 'debris' ? square : dot;
    s.material.color.set(q.kind === 'debris' ? q.color : PCOL[q.kind]);
    s.material.opacity = q.kind === 'debris' ? 1 : q.kind === 'spark' ? a : (q.kind === 'wreck' ? 0.6 : 0.4) * a;
  }
  for (; i < pool.length; i++) pool[i].visible = false;
}

// ===== Optional models from assets/models.json =====
const models = { tukConfig: {} };
const loader = new GLTFLoader();
// Give a model's paintwork a racer's colour. Materials named in cfg.paint are changed:
// with cfg.repaintHue [min, max] (degrees), only texture pixels in that hue range are repainted, keeping
// their shading and leaving black trim alone; without it, the whole material is tinted.
const paintedMats = new Map();
function recolour(obj, cfg, color) {
  const want = cfg.paint.map(n => n.toLowerCase());
  obj.traverse(o => {
    if (!o.isMesh) return;
    const swap = m => {
      if (!m || !want.some(n => (m.name || '').toLowerCase().includes(n))) return m;
      const key = m.uuid + color;
      if (!paintedMats.has(key)) {
        const c = m.clone();
        if (cfg.repaintHue && m.map && m.map.image) c.map = repaintMap(m.map, color, cfg.repaintHue);
        else c.color = new THREE.Color(color);
        paintedMats.set(key, c);
      }
      return paintedMats.get(key);
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
}
function repaintMap(src, color, [hMin, hMax]) {
  // 1024 px is plenty at the size a tuk appears on screen, and repaints 4× faster than 2048.
  const img = src.image, c = document.createElement('canvas'), k = Math.min(1, 1024 / Math.max(img.width, img.height));
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, c.width, c.height);
  const data = g.getImageData(0, 0, c.width, c.height), p = data.data;
  const target = {}; new THREE.Color(color).getHSL(target, THREE.SRGBColorSpace);   // texture pixels are sRGB
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i] / 255, gr = p[i + 1] / 255, b = p[i + 2] / 255;
    const max = Math.max(r, gr, b), min = Math.min(r, gr, b), l = (max + min) / 2, d = max - min;
    if (d < 0.08) continue;                                   // greys, black, white: leave alone
    const s = d / (1 - Math.abs(2 * l - 1));
    let h = max === r ? ((gr - b) / d) % 6 : max === gr ? (b - r) / d + 2 : (r - gr) / d + 4;
    h = (h * 60 + 360) % 360;
    if (s < 0.3 || h < hMin || h > hMax) continue;
    // Keep the pixel's light/dark relative to a mid-tone, but in the new hue
    const nl = clamp(l * (target.l / 0.5), 0, 0.95), ns = target.s;
    const q = nl < 0.5 ? nl * (1 + ns) : nl + ns - nl * ns, pp = 2 * nl - q;
    const hue = t => { t = (t + 1) % 1; return t < 1 / 6 ? pp + (q - pp) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp; };
    p[i] = hue(target.h + 1 / 3) * 255; p[i + 1] = hue(target.h) * 255; p[i + 2] = hue(target.h - 1 / 3) * 255;
  }
  g.putImageData(data, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.flipY = src.flipY; t.colorSpace = src.colorSpace; t.wrapS = src.wrapS; t.wrapT = src.wrapT;
  t.anisotropy = src.anisotropy;
  return t;
}
// Fit a loaded model to the game's size for that slot: length along the road, sitting on the ground, rear at z = 0.
function normalise(scn, cfg, length) {
  const holder = new THREE.Group();
  scn.rotation.y = THREE.MathUtils.degToRad(cfg.rotateY || 0);
  holder.add(scn);
  holder.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(holder), size = bb.getSize(new THREE.Vector3());
  const s = (cfg.length || length) / size.z * (cfg.scale || 1);
  holder.scale.setScalar(s);
  holder.position.set(-(bb.min.x + size.x / 2) * s, -bb.min.y * s, -bb.max.z * s);
  const wrap = new THREE.Group(); wrap.add(holder);
  shadowsOn(wrap);
  return wrap;
}
const warmPaints = [];
function warmUpOnePaint() {
  if (!warmPaints.length || !models.tuk) return;
  recolour(models.tuk[0].clone(true), models.tukConfig, warmPaints.shift().body);
}
const CREDITS = ['3D engine: three.js (MIT licence)',
  'Street layouts: © OpenStreetMap contributors (ODbL), openstreetmap.org/copyright'];
window.CREDITS = CREDITS;
async function loadModels() {
  let cfg;
  try { const r = await fetch('assets/models.json', { cache: 'no-store' }); if (!r.ok) return; cfg = await r.json(); }
  catch { return; }
  const lengths = { tuk: T.tukD, car: VEHICLES.car.d, van: VEHICLES.van.d, bus: VEHICLES.bus.d };
  for (const [slot, c] of Object.entries(cfg)) {
    if (slot.startsWith('_') || !lengths[slot] || c.enabled === false) continue;
    const files = c.files || (c.file ? [c.file] : []);
    const loaded = [];
    for (const f of files) {
      try {
        const gltf = await loader.loadAsync(`assets/${f}`);
        loaded.push(normalise(gltf.scene, c, lengths[slot]));
      } catch (e) { console.info(`[assets] ${slot}: ${f} not found or failed to load — using the built-in model.`); }
    }
    if (loaded.length) {
      models[slot] = loaded;
      if (slot === 'tuk') {
        models.tukConfig = c;
        // Repaint the model in every racer's colours ahead of time, one per frame, so races start smoothly.
        if (c.paint && c.paint.length) warmPaints.push(PLAYER_PAINT, ...RIVAL_PAINTS, ...TRAFFIC_TUKS);
      }
      if (c.credit && !CREDITS.includes(c.credit)) CREDITS.push(c.credit);
      rebuildAll();
    }
  }
}
function addSoundCredits() {
  const m = Sound.manifest;
  if (m && m._credits) for (const c of m._credits) if (!CREDITS.includes(c)) CREDITS.push(c);
}

// ===== Keeping the scene in step with the game =====
const live = new Map();   // game object (or key) -> three.js object
let frameNo = 0;
function rebuildAll() { for (const [, m] of live) remove(m); live.clear(); }
function remove(m) {
  scene.remove(m);
  for (const d of m.userData.dispose || []) d.dispose();
}
// Building many new objects at once (e.g. when a race starts) stalls a frame, so distant ones
// — hidden in the haze anyway — are built a few per frame. Nearby ones are always built at once.
let buildBudget = 0;
function sync(key, make, update, zAhead = 0) {
  let m = live.get(key);
  if (!m) {
    if (zAhead > 50 && buildBudget <= 0) return;
    buildBudget--;
    m = make(); scene.add(m); live.set(key, m);
  }
  m.userData.seen = frameNo;
  if (update) update(m);
}
const near = z => z > player.z - T.camBack - 15 && z < player.z + T.viewZ + 20;

let lastT = performance.now();
const camFollow = { x: 0, roll: 0 };
function render3d() {
  const now = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now; frameNo++;
  warmUpOnePaint();

  // Camera behind the player, with shake
  // Camera trails a little behind sideways moves, then catches up, and banks slightly into them.
  camFollow.x += (clamp(player.x * 0.75, -4, 4) - camFollow.x) * (1 - Math.exp(-5 * dt));
  camFollow.roll += (-(player.vx || 0) * 0.008 - camFollow.roll) * (1 - Math.exp(-6 * dt));
  const camX = camFollow.x;
  const sx = shake > 0 ? (Math.random() - 0.5) * 0.5 * shake : 0, sy = shake > 0 ? (Math.random() - 0.5) * 0.5 * shake : 0;
  camera.position.copy(V(camX + sx, T.camHeight + player.hop * 0.3 + sy, player.z - T.camBack));
  camera.lookAt(V(camX * 0.6 + player.x * 0.2, 1.0, player.z + 22));
  camera.rotateZ(camFollow.roll);
  if (state === 'garage') {
    // Slow turntable around the player's tuk, framed in the left part of the screen
    const a = clock * 0.35, cz = player.z + 1.2;
    camera.position.copy(V(player.x + Math.sin(a) * 5.4, 2.2, cz - Math.cos(a) * 5.4));
    camera.lookAt(V(player.x, 0.9, cz));
    camera.setViewOffset(W, H, W * 0.24, 0, W, H);
  } else if (camera.view && camera.view.enabled) camera.clearViewOffset();
  sun.position.copy(V(player.x - 25, 40, player.z - 10));
  sun.target.position.copy(V(player.x, 0, player.z + 15));
  skyline.position.copy(V(camX * 0.5, 70, player.z + 420));
  ground.position.copy(V(0, -0.02, player.z + 100));
  updateStrips();

  buildBudget = 3;
  for (const b of buildings) if (near(b.z) || near(b.z + b.d)) sync(b, () => buildBuilding(b), m => m.position.copy(V(0, 0, b.z)), b.z - player.z);
  for (const p of props) if (near(p.z)) sync(p, () => buildProp(p), m => m.position.copy(V(propX(p), 0.15, p.z)), p.z - player.z);
  for (const h of hazards) if (near(h.z)) sync(h, () => buildHazard(h), m => updateHazard(m, h));
  for (const d of decor) if (near(d.z)) sync(d, () => buildDecor(d), m => m.position.copy(V(0, 0, d.z)));
  if (racers.length) {
    for (let z = Math.ceil((player.z - 20) / 400) * 400 + 200; z < player.z + T.viewZ; z += 400) {
      sync('zebra:' + z, buildZebra, m => m.position.copy(V(0, 0, z)));
    }
  }
  for (const c of traffic) if (near(c.z)) sync(c, () => buildVehicle(c), m => updateVehicle(m, c, dt));
  const field = racers.length ? racers : [player];
  for (const r of field) {
    if (!near(r.z)) continue;
    const paint = paintOf(r);
    // The player's tuk shows its garage parts (it's rebuilt whenever an upgrade is bought)
    const mods = r.isPlayer ? {
      pipes: levelOf('engine') >= 3 ? 2 : levelOf('engine') >= 1 || levelOf('exhaust') >= 1 ? 1 : 0,
      exhaust: levelOf('exhaust'),
      bullbar: levelOf('body') >= 3 ? 2 : levelOf('body') >= 1 ? 1 : 0,
      lift: levelOf('suspension') * 0.03,
    } : null;
    sync(r, () => buildTuk(paint, r.isPlayer ? 'WP · 2026' : `WP · ${1000 + r.paint * 1111}`, r.isPlayer ? 'අම්මා' : null,
      { legs: paint.legs, shirt: r.isPlayer ? '#f2f2f2' : paint.trim, mods }), m => updateTuk(m, r, dt));
  }
  for (const [key, m] of live) if (m.userData.seen !== frameNo) { remove(m); live.delete(key); }
  updateParticles();

  renderer.render(scene, camera);

  // 2D overlay: name tags, pop-ups, speed lines and the HUD from render.js
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  for (const r of racers) if (!r.isPlayer) drawNameTag(r);
  drawPopups();
  drawSpeedLines();
  drawHud();

  if (window.Sound) {
    const running = (state === 'race' || state === 'countdown' || state === 'finished' || state === 'title' || state === 'garage') && !player.wrecked && player.crashT <= 0;
    Sound.update(dt, state === 'title' ? 0.35 : state === 'garage' ? 0.05 : player.v / (player.top || 24), running, state === 'race');
  }
}

// render.js's overlay code asks proj() where a world point lands on screen; answer with the 3D camera.
const tmp = new THREE.Vector3(), fwd = new THREE.Vector3();
window.proj = function (x, y, zRel) {
  tmp.copy(V(x, y, zRel + player.z));
  camera.getWorldDirection(fwd);
  const depth = tmp.clone().sub(camera.position).dot(fwd);
  tmp.project(camera);
  const s = (H / 2) / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.max(depth, 0.1));
  return { x: (tmp.x + 1) / 2 * W, y: (1 - tmp.y) / 2 * H, s };
};

window.render3d = render3d;
document.getElementById('loading').remove();
loadModels();
setTimeout(addSoundCredits, 3000);

// Opened with ?export, the page hands its builders to tools/export/exporter.js, which saves them as
// GLB models for the Defold version (see tools/export/README.md).
if (new URLSearchParams(location.search).has('export')) {
  window.tukExport = { THREE, models, buildBuilding, buildProp, buildVehicle, buildDecor, buildHazard, buildTuk,
    roadTex, paveTex, kerbTex, grassTex, doubleTrackTex, boulderTex, seaTex, paintSky, skyline };
  import(new URLSearchParams(location.search).get('export') === 'garage' ? './tools/export/garage.js' : './tools/export/exporter.js');
}
