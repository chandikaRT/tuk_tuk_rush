// Makes the menu's shapes and icons (ui_*.png), the tuk's visible upgrades (mod_*.glb) and the drivers (driver_*.glb) and the rear stickers (sticker_*.glb) for the Defold version.
// Open http://127.0.0.1:5174/?export=garage with the export server running, then run gen-defold.mjs.
import packer from './pack.js';
const { THREE, models, buildTuk } = window.tukExport;
const { canvas, png, Atlas, collect, glb } = packer(THREE);
const save = async (name, body) => { const r = await fetch('/save?name=' + name, { method: 'POST', body }); if (!r.ok) throw new Error('save ' + name + ' ' + r.status); };
let ctx;                                      // the web game's icon code draws into this
function upgradeIcon(id, x, y, s, col) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 40, s / 40);
  ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const line = (...p) => { ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.stroke(); };
  if (id === 'engine') {                                   // piston
    ctx.fillRect(-11, -16, 22, 16); line(-11, -10, 11, -10); line(-11, -5, 11, -5);
    line(0, 0, 0, 14); ctx.beginPath(); ctx.arc(0, 16, 4, 0, Math.PI * 2); ctx.stroke();
  } else if (id === 'exhaust') {                           // pipe with puffs
    ctx.fillRect(-16, -4, 22, 8); ctx.fillRect(4, -6, 6, 12);
    for (const [cx, r] of [[15, 4], [20, -8], [12, -14]]) { ctx.beginPath(); ctx.arc(cx, r, 4, 0, Math.PI * 2); ctx.stroke(); }
  } else if (id === 'tyres') {                             // tyre with tread
    ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI * 2); ctx.fill();
    for (let a = 0; a < 8; a++) line(Math.cos(a * 0.785) * 12, Math.sin(a * 0.785) * 12, Math.cos(a * 0.785) * 19, Math.sin(a * 0.785) * 19);
  } else if (id === 'body') {                              // shield
    ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(15, -11); ctx.lineTo(13, 6); ctx.quadraticCurveTo(8, 14, 0, 18);
    ctx.quadraticCurveTo(-8, 14, -13, 6); ctx.lineTo(-15, -11); ctx.closePath(); ctx.stroke(); line(-6, 1, -1, 6, 8, -5);
  } else if (id === 'suspension') {                        // coil spring
    line(-12, -17, 12, -17); line(-12, 17, 12, 17);
    line(0, -17, -10, -11, 10, -5, -10, 1, 10, 7, -10, 13, 0, 17);
  } else if (id === 'kick') {                              // slipper
    ctx.beginPath(); ctx.ellipse(0, 2, 10, 17, 0.5, 0, Math.PI * 2); ctx.stroke();
    line(-7, -4, 3, -9, 9, 1); ctx.beginPath(); ctx.arc(-14, 14, 3, 0, Math.PI * 2); ctx.fill(); line(-19, 6, -25, 2); line(-20, 13, -27, 13);
  }
  ctx.restore();
}

// White shapes take their colour in the game
const SHAPES = {
  panel: [64, 64, g => { g.beginPath(); g.roundRect(0, 0, 64, 64, 18); g.fill(); }],
  ring: [64, 64, g => { g.lineWidth = 5; g.beginPath(); g.roundRect(2.5, 2.5, 59, 59, 16); g.stroke(); }],
  small: [32, 32, g => { g.beginPath(); g.roundRect(0, 0, 32, 32, 9); g.fill(); }],
  key: [40, 40, g => { g.fillStyle = '#c9c0b0'; g.beginPath(); g.roundRect(0, 0, 40, 40, 9); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, 0, 40, 35, 9); g.fill(); }],
  dot: [48, 48, g => { g.beginPath(); g.arc(24, 24, 23, 0, 7); g.fill(); }],
  coin: [48, 48, g => { g.fillStyle = '#d9a21b'; g.beginPath(); g.arc(24, 24, 23, 0, 7); g.fill(); g.fillStyle = '#f6c445'; g.beginPath(); g.arc(24, 24, 18, 0, 7); g.fill(); }],
  lock: [48, 48, g => { g.lineWidth = 6; g.beginPath(); g.arc(24, 19, 10, Math.PI, 0); g.lineTo(34, 24); g.moveTo(14, 19); g.lineTo(14, 24); g.stroke(); g.beginPath(); g.roundRect(8, 22, 32, 23, 5); g.fill(); }],
  right: [48, 48, g => { g.beginPath(); g.moveTo(15, 8); g.lineTo(37, 24); g.lineTo(15, 40); g.closePath(); g.fill(); }],
  left: [48, 48, g => { g.beginPath(); g.moveTo(33, 8); g.lineTo(11, 24); g.lineTo(33, 40); g.closePath(); g.fill(); }],
  // Shades: darkness over the street behind the words
  shade_title: [8, 256, g => { const l = g.createLinearGradient(0, 0, 0, 256); l.addColorStop(0, 'rgba(255,255,255,.75)'); l.addColorStop(0.6, 'rgba(255,255,255,.35)'); l.addColorStop(1, 'rgba(255,255,255,.75)'); g.fillStyle = l; g.fillRect(0, 0, 8, 256); }],
  shade_side: [256, 8, g => { const l = g.createLinearGradient(0, 0, 256, 0); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.35, 'rgba(255,255,255,0)'); l.addColorStop(0.55, 'rgba(255,255,255,.75)'); l.addColorStop(1, 'rgba(255,255,255,.75)'); g.fillStyle = l; g.fillRect(0, 0, 256, 8); }],
};
// ----- Drivers, sitting in the tuk's own space (rear at z = 0, nose at -2.4). Their yellow shirts are painted per racer. -----
const V = (x, y, z) => new THREE.Vector3(x, y, z), paint = c => new THREE.MeshLambertMaterial({ color: c });
function limb(g, a, b, r0, r1, c) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 7), paint(c)); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); g.add(m); }
function ball(g, p, r, c, s = [1, 1, 1], n = 10) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, n, Math.round(n * 0.75)), paint(c)); m.position.copy(p); m.scale.set(...s); g.add(m); }
function box(g, p, w, h, d, c, tilt = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), paint(c)); m.position.copy(p); m.rotation.z = tilt; g.add(m); }
const SHIRT = '#f0b81e', TROUSERS = '#39405a';
const LOOKS = [
  { skin: '#8a5a3c', hair: '#1d1512' },
  { skin: '#7a4d33', hair: '#1a1210', cap: '#e8e4da' },
  { skin: '#9a6645', hair: '#1d1512', long: true },
  { skin: '#6f452e', hair: '#8d8a86', moustache: true },
];
function driver({ skin, hair, cap, long, moustache }) {
  const g = new THREE.Group(), hip = V(0, 0.63, -1.18), neck = V(0, 1.11, -1.26), head = V(0, 1.31, -1.29), at = (x, y, z) => head.clone().add(V(x, y, z));
  limb(g, hip, neck, 0.17, 0.16, SHIRT); ball(g, neck, 0.17, SHIRT, [1.3, 0.6, 0.9]); ball(g, hip, 0.18, TROUSERS, [1.1, 0.8, 1.1]);
  for (const s of [-1, 1]) { limb(g, V(s * 0.09, 0.62, -1.2), V(s * 0.16, 0.66, -1.6), 0.095, 0.075, TROUSERS); limb(g, V(s * 0.16, 0.66, -1.6), V(s * 0.17, 0.3, -1.72), 0.07, 0.05, TROUSERS); }
  ball(g, head, 0.135, skin, [0.92, 1.08, 1]); ball(g, at(0, 0.066, 0.036), 0.148, hair, [1, 0.9, 1.02]);
  if (long) { ball(g, at(0, -0.06, 0.09), 0.12, hair, [1, 1.3, 0.7]); ball(g, at(0, 0.03, 0.17), 0.075, hair); }
  if (cap) { ball(g, at(0, 0.09, 0.01), 0.15, cap, [1.02, 0.72, 1.04]); box(g, at(0, 0.075, -0.17), 0.18, 0.02, 0.12, cap); }
  for (const s of [-1, 1]) { ball(g, at(s * 0.05, 0.015, -0.122), 0.024, '#ffffff', [1, 1, 0.6], 6); ball(g, at(s * 0.05, 0.012, -0.135), 0.012, '#111111', [1, 1, 0.6], 6); box(g, at(s * 0.05, 0.055, -0.128), 0.05, 0.012, 0.02, hair, s * 0.3); }
  if (moustache) box(g, at(0, -0.035, -0.132), 0.09, 0.022, 0.02, hair);
  box(g, at(0, -0.062, -0.124), 0.06, 0.014, 0.02, '#4a201a');
  for (const s of [-1, 1]) { const a = neck.clone().add(V(s * 0.2, -0.03, 0)), h = V(s * 0.22, 0.9, -1.68), e = a.clone().lerp(h, 0.5).add(V(s * 0.07, -0.1, 0)); limb(g, a, e, 0.058, 0.05, SHIRT); limb(g, e, h, 0.044, 0.036, skin); }
  return g;
}

// ----- The rivals' stickers for the back of the canopy. Order as in game/data/looks.lua. Players' own words are drawn by game/main/page.html in the same way. -----
const STICKERS = ['අම්මා', 'තාත්තා', 'බුදු සරණයි', 'දෙවි පිහිටයි', 'යමු යමු!', 'මචං පොඩ්ඩක් ඉන්න', 'அம்மா', 'NO TENSION', 'KING OF PETTAH', 'HORN OK PLEASE', 'SLOW? NEVER'];
function stickerArt(words) {
  const c = canvas(512, 148), g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  let size = 104; do { g.font = `bold ${size}px "Nirmala UI", "Iskoola Pota", system-ui, sans-serif`; size -= 2; } while (g.measureText(words).width > 470);
  g.lineWidth = 15; g.strokeStyle = '#1b1b1b'; g.strokeText(words, 256, 78); g.fillStyle = '#ffe9b8'; g.fillText(words, 256, 78);
  return c;
}

const report = window.garageReport = { done: false, models: [] };
async function run() {
  for (const [name, [w, h, draw]] of Object.entries(SHAPES)) { const c = canvas(w, h), g = c.getContext('2d'); g.fillStyle = g.strokeStyle = '#fff'; draw(g); await save(`ui_${name}.png`, await png(c)); }
  for (const id of ['engine', 'exhaust', 'tyres', 'body', 'springs', 'kick']) { const c = canvas(72, 72); ctx = c.getContext('2d'); upgradeIcon(id === 'springs' ? 'suspension' : id, 36, 36, 56, '#ffffff'); await save(`ui_${id}.png`, await png(c)); }
  // The parts are what buildTuk adds to a plain tuk, just before the two legs
  const atlas = new Atlas('mods', 64), jobs = [], plain = buildTuk(PLAYER_PAINT, '', null, {}).userData.body.children.length;
  for (const [name, mods] of Object.entries({ mod_pipe1: { pipes: 1, exhaust: 2 }, mod_pipe2: { pipes: 2, exhaust: 4 }, mod_bar1: { bullbar: 1 }, mod_bar2: { bullbar: 2 } })) {
    const body = buildTuk(PLAYER_PAINT, '', null, { mods }).userData.body, g = new THREE.Group();
    for (const part of body.children.slice(plain - 2, -2)) g.add(part.clone(true));
    jobs.push({ name, ...collect(g, atlas) });
  }
  await save('mods.png', await png(atlas.pack()));
  for (const j of jobs) { const g = glb(j.corners, atlas); await save(j.name + '.glb', g.bytes); report.models.push({ name: j.name, atlas: 'mods', cutout: false, type: 'part', kind: 'mod', tris: g.tris, lo: g.lo, hi: g.hi }); }
  const people = new Atlas('drivers', 128), crew = LOOKS.map((l, i) => ({ name: `driver_${i + 1}`, ...collect(driver(l), people) }));
  await save('drivers.png', await png(people.pack()));
  for (const j of crew) { const g = glb(j.corners, people); await save(j.name + '.glb', g.bytes); report.models.push({ name: j.name, atlas: 'drivers', cutout: false, type: 'tuk', tris: g.tris, lo: g.lo, hi: g.hi }); }
  const art = new Atlas('stickers', 1024), labels = [], where = models.tukConfig.sticker || {};
  for (const [i, words] of STICKERS.entries()) {
    const c = stickerArt(words);
    const map = new THREE.CanvasTexture(c), g = new THREE.Group(), m = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.208), new THREE.MeshLambertMaterial({ map, alphaTest: 0.5 }));
    m.position.set(0, where.y ?? 1.3, -(where.z ?? -0.04) + 0.004); g.add(m); labels.push({ name: `sticker_${i + 1}`, ...collect(g, art) });
  }
  await save('stickers.png', await png(art.pack()));
  for (const j of labels) { const g = glb(j.corners, art); await save(j.name + '.glb', g.bytes); report.models.push({ name: j.name, atlas: 'stickers', cutout: true, type: 'part', kind: 'sticker', tris: g.tris, lo: g.lo, hi: g.hi }); }
  await save('garage.json', JSON.stringify(report, null, 1));
  report.done = true;
}
(async () => { try { while (!models.tuk) await new Promise(r => setTimeout(r, 200)); paused = true; await run(); } catch (e) { report.error = String(e.stack || e); } })();
