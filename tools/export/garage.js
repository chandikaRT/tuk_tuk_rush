// Makes the menu's shapes and icons (ui_*.png) and the tuk's visible upgrades (mod_*.glb) for the Defold version.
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
  await save('garage.json', JSON.stringify(report, null, 1));
  report.done = true;
}
(async () => { try { while (!models.tuk) await new Promise(r => setTimeout(r, 200)); paused = true; await run(); } catch (e) { report.error = String(e.stack || e); } })();
