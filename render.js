'use strict';
// Tuk Tuk Rush — drawing. Flat vector style, everything drawn in code (no image files).
// Draw functions take z relative to the player's tuk (its rear is at 0); the camera sits behind it.

const FONT = '"Nirmala UI", "Iskoola Pota", system-ui, sans-serif';   // Nirmala/Iskoola cover Sinhala on Windows
const PLAYER_PAINT = { body: '#b3122e', trim: '#f6c445', stripe: '#1aa39a', skirt: '#7d0c20', legs: '#2c3e50' };
const RIVAL_PAINTS = [
  { body: '#1f6fb5', trim: '#f6c445', stripe: '#ffffff', skirt: '#154d7e', legs: '#e8e2d0' },
  { body: '#178a4c', trim: '#f2f2f2', stripe: '#f6c445', skirt: '#0f5e33', legs: '#5d4037' },
  { body: '#e1a91a', trim: '#1b1b1b', stripe: '#b3122e', skirt: '#a87c0f', legs: '#1d3557' },
  { body: '#6b2d8f', trim: '#f6c445', stripe: '#1aa39a', skirt: '#4a1f63', legs: '#3e2723' },
  { body: '#e0567a', trim: '#ffffff', stripe: '#2c3e50', skirt: '#a83a59', legs: '#263238' },
  { body: '#2a9d8f', trim: '#e9c46a', stripe: '#e76f51', skirt: '#1d6d63', legs: '#4e342e' },
  { body: '#33363b', trim: '#e8433a', stripe: '#f6c445', skirt: '#1f2124', legs: '#8d6e63' },
];
const TRAFFIC_TUKS = [
  { body: '#2c6fbb', trim: '#f2f2f2', stripe: '#f6c445', skirt: '#1f4f86' },
  { body: '#1e8449', trim: '#f6c445', stripe: '#ffffff', skirt: '#145a32' },
  { body: '#7b241c', trim: '#f6c445', stripe: '#f2f2f2', skirt: '#511812' },
];
const BUS_PAINTS = [
  { body: '#c8102e', accent: '#f6c445', route: '138', dest: 'FORT' },
  { body: '#1f5fa8', accent: '#f2f2f2', route: '100', dest: 'PANADURA' },
  { body: '#f2efe6', accent: '#1aa39a', route: '187', dest: 'AIRPORT' },
  { body: '#e07a1f', accent: '#1d3557', route: '154', dest: 'KIRIBATHGODA' },
];
const CAR_PAINTS = ['#f2f2f2', '#c3c7cc', '#1d1f24', '#b3122e', '#2c6fbb', '#e8e2d0'];
const VAN_PAINTS = ['#f4f4f2', '#f4f4f2', '#c3c7cc', '#6d1a2a'];
const BANNERS = [
  { bg: '#f7c31c', fg: '#b3122e', band: '#b3122e', text: 'ආයුබෝවන්' },   // "welcome"
  { bg: '#1aa39a', fg: '#ffffff', band: '#f6c445', text: 'BIG SALE' },
  { bg: '#b3122e', fg: '#ffe08a', band: '#ffe08a', text: 'WELCOME TO COLOMBO' },
  { bg: '#ffffff', fg: '#1d3557', band: '#e07a1f', text: 'VESAK' },
];
const DOG_COATS = ['#b9824d', '#3a2e28', '#d8c3a0', '#8a5a36'];
const byV = (arr, v) => arr[Math.floor(v * arr.length) % arr.length];
const paintOf = r => (r.isPlayer ? PLAYER_PAINT : RIVAL_PAINTS[r.paint % RIVAL_PAINTS.length]);

// ===== Projection =====
const cam = { x: 0, y: T.camHeight, z: -T.camBack };
function proj(x, y, z) {
  const s = T.focal / Math.max(z - cam.z, T.near);
  return { x: W / 2 + (x - cam.x) * s, y: T.horizon + (cam.y - y) * s, s };
}
const rel = z => z - player.z;
const fade = z => clamp((T.viewZ - z) / T.fadeZ, 0, 1);
const zClip = z => Math.max(z, cam.z + T.near);
const visible = z => z - cam.z > T.near + 0.3;

const shadeCache = new Map();
function shade(hex, f) {
  const key = hex + f;
  if (!shadeCache.has(key)) {
    const n = parseInt(hex.slice(1), 16);
    const m = c => Math.round(clamp(f < 1 ? c * f : c + (255 - c) * (f - 1), 0, 255));
    shadeCache.set(key, `rgb(${m(n >> 16)},${m((n >> 8) & 255)},${m(n & 255)})`);
  }
  return shadeCache.get(key);
}

// ===== World-space primitives =====
function poly(color, pts) {
  ctx.fillStyle = color; ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath(); ctx.fill();
}
// A cuboid seen from the camera: the visible side, the top, then the face towards us.
function drawBox(cx, y0, z0, w, h, d, front, side = shade(front, 0.72), top = shade(front, 1.18)) {
  const z1 = z0 + d;
  if (z1 <= cam.z + T.near) return;
  const zn = zClip(z0), x0 = cx - w / 2, x1 = cx + w / 2, y1 = y0 + h;
  const f = [proj(x0, y0, zn), proj(x1, y0, zn), proj(x1, y1, zn), proj(x0, y1, zn)];
  const b = [proj(x0, y0, z1), proj(x1, y0, z1), proj(x1, y1, z1), proj(x0, y1, z1)];
  if (x1 < cam.x) poly(side, [f[1], b[1], b[2], f[2]]);
  else if (x0 > cam.x) poly(side, [f[0], b[0], b[3], f[3]]);
  if (y1 < cam.y) poly(top, [f[3], f[2], b[2], b[3]]);
  poly(front, f);
}
function groundQuad(x0, x1, z0, z1, color, y = 0) {
  if (z1 <= cam.z + T.near) return;
  z0 = zClip(z0);
  poly(color, [proj(x0, y, z0), proj(x1, y, z0), proj(x1, y, z1), proj(x0, y, z1)]);
}
// A rectangle on a wall that runs along the road (the plane x = const).
function wallQuad(x, z0, z1, y0, y1, color) {
  if (z1 <= cam.z + T.near) return;
  z0 = zClip(z0);
  poly(color, [proj(x, y0, z0), proj(x, y0, z1), proj(x, y1, z1), proj(x, y1, z0)]);
}
function groundShadow(x, z, rx, rz, alpha = 0.22) {
  if (!visible(z - rz)) return;
  const a = proj(x, 0, z), r = proj(x + rx, 0, z), f = proj(x, 0, z + rz);
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  ctx.beginPath(); ctx.ellipse(a.x, a.y, Math.abs(r.x - a.x), Math.max(1, Math.abs(a.y - f.y)), 0, 0, Math.PI * 2); ctx.fill();
}
// The side of a vehicle that faces the camera, if any (plane x for wallQuad).
function visibleSide(x, w) { return x + w / 2 < cam.x ? x + w / 2 : x - w / 2 > cam.x ? x - w / 2 : null; }

// ===== Sprites =====
// A flat drawing facing the camera at (x, y, z). Inside fn, units are metres and y points up.
function sprite(x, y, z, fn, rot = 0) {
  if (!visible(z)) return;
  const p = proj(x, y, z);
  ctx.save(); ctx.translate(p.x, p.y); if (rot) ctx.rotate(rot); ctx.scale(p.s, -p.s);
  fn(p.s);
  ctx.restore();
}
function rr(x, y, w, h, col, r = 0) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
}
function circle(x, y, r, col) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}
function stext(str, x, y, size, col, maxW = 20, weight = 'bold') {
  ctx.save(); ctx.scale(0.01, -0.01);
  ctx.fillStyle = col; ctx.font = `${weight} ${size * 100}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(str, x * 100, -y * 100, maxW * 100);
  ctx.restore();
}
function stripes(x, y, w, h, a, b, step, slant = 0) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  rr(x, y, w, h, a);
  ctx.fillStyle = b;
  for (let sx = x - h; sx < x + w + h; sx += step * 2) {
    ctx.beginPath();
    ctx.moveTo(sx, y); ctx.lineTo(sx + step, y); ctx.lineTo(sx + step + slant, y + h); ctx.lineTo(sx + slant, y + h);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
function checker(x, y, w, h, n) {
  const cw = w / n, rows = Math.max(1, Math.round(h / cw));
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) rr(x + i * cw, y + j * (h / rows), cw, h / rows, (i + j) % 2 ? '#111' : '#fff');
}

// ===== Frame =====
function render() {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (shake > 0) ctx.translate((Math.random() - 0.5) * 22 * shake, (Math.random() - 0.5) * 22 * shake);
  cam.x = clamp(player.x * 0.75, -4, 4);
  cam.y = T.camHeight + player.hop * 0.3;

  drawSky();
  drawRoad();

  const items = [];
  const add = (z, fn) => { const r = rel(z); if (r < T.viewZ + 10 && r > cam.z - 15) items.push([r, fn]); };
  for (const b of buildings) add(b.z, r => drawBuilding(b, r));
  for (const p of props) add(p.z, r => drawProp(p, r));
  for (const d of decor) add(d.z, r => drawDecor(d, r));
  for (const h of hazards) add(h.z, r => drawHazard(h, r));
  for (const c of traffic) add(c.z, r => drawVehicle(c, r));
  for (const q of particles) add(q.z, r => drawParticle(q, r));
  for (const r of racers) if (!r.isPlayer) add(r.z, z => drawRacer(r, z));
  items.push([0, () => drawRacer(player, 0)]);
  items.sort((a, b) => b[0] - a[0]);
  for (const [z, draw] of items) { ctx.globalAlpha = fade(z); draw(z); }
  ctx.globalAlpha = 1;

  for (const r of racers) if (!r.isPlayer) drawNameTag(r);
  drawPopups();
  drawSpeedLines();
  if (debug) drawHitboxes();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawHud();
}

// ===== Sky =====
const SKYLINE = (() => {
  const out = []; let x = -200;
  while (x < W + 200) { const w = rand(30, 90); out.push({ x, w, h: rand(25, 110) }); x += w + rand(-10, 6); }
  return out;
})();
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, T.horizon);
  g.addColorStop(0, '#f39a5b'); g.addColorStop(0.55, '#fbcf8a'); g.addColorStop(1, '#fde8c3');
  ctx.fillStyle = g; ctx.fillRect(-20, -20, W + 40, T.horizon + 21);

  const sx = W * 0.27 - cam.x * 3, sy = 95;
  const glow = ctx.createRadialGradient(sx, sy, 20, sx, sy, 150);
  glow.addColorStop(0, 'rgba(255,246,220,0.9)'); glow.addColorStop(1, 'rgba(255,246,220,0)');
  ctx.fillStyle = glow; ctx.fillRect(sx - 150, sy - 150, 300, 300);
  ctx.fillStyle = '#fff6dc'; ctx.beginPath(); ctx.arc(sx, sy, 42, 0, Math.PI * 2); ctx.fill();

  // Distant skyline with a lotus-topped tower
  const off = -cam.x * 6;
  ctx.fillStyle = '#eab385';
  for (const b of SKYLINE) ctx.fillRect(b.x + off, T.horizon - b.h, b.w, b.h + 2);
  const tx = W * 0.64 + off, top = T.horizon - 190;
  ctx.fillStyle = '#e1a274';
  ctx.beginPath();
  ctx.moveTo(tx - 9, T.horizon); ctx.lineTo(tx - 4, top + 30); ctx.lineTo(tx + 4, top + 30); ctx.lineTo(tx + 9, T.horizon);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(tx - 4, top + 34);
  ctx.bezierCurveTo(tx - 24, top + 20, tx - 18, top + 2, tx, top - 8);
  ctx.bezierCurveTo(tx + 18, top + 2, tx + 24, top + 20, tx + 4, top + 34);
  ctx.fill();
  ctx.fillRect(tx - 1.5, top - 40, 3, 34);

  ctx.fillStyle = '#a39a88';
  ctx.fillRect(-20, T.horizon, W + 40, H - T.horizon + 20);
}

// ===== Road =====
function drawRoad() {
  const zFar = T.viewZ + 20, zNear = cam.z + T.near, pz = player.z;
  for (const s of [-1, 1]) {
    const inner = s * (T.roadHalf + 0.3), outer = s * (T.kerb + 0.3);
    groundQuad(Math.min(inner, outer), Math.max(inner, outer), zNear, zFar, '#d8cdb8');
  }
  groundQuad(-T.roadHalf, T.roadHalf, zNear, zFar, '#3b3d44');

  // Kerb stones painted black and white, and pavement tile joints
  for (let z = -(pz % 4) - 8; z < zFar; z += 4) {
    ctx.globalAlpha = fade(z);
    for (const s of [-1, 1]) {
      const a = s * T.roadHalf, b = s * (T.roadHalf + 0.3);
      groundQuad(Math.min(a, b), Math.max(a, b), z, z + 2, '#1f1f22', 0.02);
      groundQuad(Math.min(a, b), Math.max(a, b), z + 2, z + 4, '#f1ede3', 0.02);
      const t0 = s * (T.roadHalf + 0.3), t1 = s * (T.kerb + 0.3);
      groundQuad(Math.min(t0, t1), Math.max(t0, t1), z + 1.95, z + 2.05, '#c3b79f', 0.01);
    }
  }

  // Zebra crossings every 400 m
  const zz = rel(Math.ceil((pz - 20) / 400) * 400 + 200);
  if (zz > zNear - 4 && zz < zFar) {
    ctx.globalAlpha = fade(zz);
    for (let x = -T.roadHalf + 0.25; x < T.roadHalf - 0.3; x += 0.8) groundQuad(x, x + 0.45, zz, zz + 3.5, '#ece6d6', 0.01);
  }

  // Centre line (double, solid) and dashed lane lines
  ctx.globalAlpha = 1;
  for (const cx of [-0.14, 0.14]) groundQuad(cx - 0.05, cx + 0.05, zNear, zFar, '#f2d35b', 0.01);
  for (let z = -(pz % 8) - 8; z < zFar; z += 8) {
    if (z + 3.2 > zz && z < zz + 3.5) continue;
    ctx.globalAlpha = fade(z);
    for (const lx of [-2.5, 2.5]) groundQuad(lx - 0.07, lx + 0.07, z, z + 3.2, '#ece6d6', 0.01);
  }

  // Start and finish lines on the tarmac
  ctx.globalAlpha = 1;
  if (racers.length) {
    const sz = rel(3), fz = rel(route.length);
    if (sz > zNear - 1 && sz < zFar) groundQuad(-T.roadHalf, 0, sz, sz + 0.4, '#f4f1e8', 0.015);
    if (fz > zNear - 2 && fz < zFar) {
      ctx.globalAlpha = fade(fz);
      for (let i = 0; i < 20; i++) for (let j = 0; j < 3; j++) {
        if ((i + j) % 2) continue;
        groundQuad(-T.roadHalf + i * 0.5, -T.roadHalf + (i + 1) * 0.5, fz + j * 0.5, fz + (j + 1) * 0.5, '#f4f1e8', 0.015);
      }
    }
  }
  ctx.globalAlpha = 1;

  const haze = ctx.createLinearGradient(0, T.horizon - 40, 0, T.horizon + 25);
  haze.addColorStop(0, 'rgba(253,232,195,0)'); haze.addColorStop(0.6, 'rgba(253,232,195,0.9)');
  haze.addColorStop(1, 'rgba(253,232,195,0)');
  ctx.fillStyle = haze; ctx.fillRect(-20, T.horizon - 40, W + 40, 65);
}

// ===== Buildings and street furniture =====
function drawBuilding(b, z0) {
  const cx = b.side * (T.kerb + 0.3 + b.w / 2);
  const fx = cx - b.side * b.w / 2;                   // the wall facing the road
  const z1 = z0 + b.d;
  drawBox(cx, 0, z0, b.w, b.h, b.d, shade(b.color, 0.78), b.color, shade(b.color, 1.12));
  wallQuad(fx, z0, z1, b.h - 0.35, b.h, shade(b.color, 1.22));          // parapet

  for (let f = 1; f < b.floors; f++) {                                     // upper windows
    const y = f * 3;
    wallQuad(fx, z0, z1, y - 0.12, y, shade(b.color, 0.85));
    for (let wz = z0 + 0.9; wz + 1.3 < z1 - 0.5; wz += 2.3) {
      wallQuad(fx, wz - 0.12, wz + 1.42, y + 0.62, y + 2.3, shade(b.color, 1.25));
      wallQuad(fx, wz, wz + 1.3, y + 0.7, y + 2.2, b.win);
    }
  }
  wallQuad(fx, z0 + 0.4, z1 - 0.4, 0, 2.5, b.shutter ? '#8b9096' : '#3a2f2a');
  if (b.shutter) for (let y = 0.25; y < 2.5; y += 0.3) wallQuad(fx, z0 + 0.4, z1 - 0.4, y, y + 0.06, '#70757b');
  else for (let wz = z0 + 0.8, i = 0; wz < z1 - 1; wz += 1.2, i++) wallQuad(fx, wz, wz + 0.8, 0.9, 1.5, GOODS[(i + Math.floor(b.d * 13)) % GOODS.length]);
  wallQuad(fx, z0 + 0.5, z1 - 0.5, 2.75, 3.45, b.board);
  wallQuad(fx, z0 + 0.5, z1 - 0.5, 3.0, 3.15, shade(b.board, b.board === '#ffffff' ? 0.75 : 1.4));

  const ax = fx - b.side * 0.9;                       // striped awning over the pavement
  for (let az = z0 + 0.4, i = 0; az < z1 - 0.4; az += 0.7, i++) {
    const bz = Math.min(az + 0.7, z1 - 0.4);
    if (bz <= cam.z + T.near) continue;
    const a0 = zClip(az);
    poly(i % 2 ? '#f5efe2' : b.awning, [proj(fx, 2.65, a0), proj(fx, 2.65, bz), proj(ax, 2.25, bz), proj(ax, 2.25, a0)]);
  }
}
const GOODS = ['#e74c3c', '#f1c40f', '#2ecc71', '#e67e22', '#ecf0f1'];

function drawProp(p, z) {
  const x = p.side * T.propX;
  if (p.type === 'palm') {
    groundShadow(x, z, 0.5, 0.3);
    sprite(x, 0, z, () => drawPalm(-p.side, p.v));
  } else {
    sprite(x, 0, z, () => drawLamp(-p.side));
  }
}
function drawPalm(dir, v) {
  const lean = dir * (0.6 + v * 0.8), h = 6.5 + v * 2;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#8a6a45'; ctx.lineWidth = 0.32;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-lean * 0.3, h * 0.6, lean, h); ctx.stroke();
  ctx.strokeStyle = '#6f5436'; ctx.lineWidth = 0.05;
  for (let t = 0.1; t < 0.95; t += 0.09) {
    const px = 2 * (1 - t) * t * (-lean * 0.3) + t * t * lean, py = 2 * (1 - t) * t * h * 0.6 + t * t * h;
    ctx.beginPath(); ctx.moveTo(px - 0.16, py); ctx.lineTo(px + 0.16, py); ctx.stroke();
  }
  const leaves = [[-2.4, -1.4], [-1.8, 0.2], [-0.6, 0.9], [0.7, 0.9], [1.9, 0.1], [2.5, -1.3], [0.2, -1.8]];
  leaves.forEach(([lx, ly], i) => {
    ctx.strokeStyle = i % 2 ? '#2f8f4e' : '#3fae5f'; ctx.lineWidth = 0.28;
    ctx.beginPath(); ctx.moveTo(lean, h);
    ctx.quadraticCurveTo(lean + lx * 0.6, h + Math.abs(lx) * 0.35 + 0.6, lean + lx, h + ly); ctx.stroke();
  });
  circle(lean - 0.15, h - 0.25, 0.17, '#d98e1c'); circle(lean + 0.17, h - 0.3, 0.17, '#c47e12');
}
function drawLamp(dir) {
  rr(-0.09, 0, 0.18, 7, '#8d949b'); rr(-0.16, 0, 0.32, 0.6, '#6e757c');
  ctx.strokeStyle = '#8d949b'; ctx.lineWidth = 0.12; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 6.9); ctx.quadraticCurveTo(dir * 0.3, 7.6, dir * 1.6, 7.4); ctx.stroke();
  rr(dir * 1.6 - 0.35, 7.1, 0.7, 0.22, '#5a6066', 0.08);
  rr(dir * 1.6 - 0.28, 7.05, 0.56, 0.08, '#fff3c4', 0.04);
}

// Overhead gantries (start, finish) and festival banners strung across the road.
function bamboo(x, h) {
  rr(x - 0.08, 0, 0.16, h, '#c9a24a', 0.04);
  for (let y = 0.6; y < h; y += 0.7) rr(x - 0.09, y, 0.18, 0.05, '#9c7a2e');
}
function drawDecor(d, z) {
  sprite(0, 0, z, () => {
    if (d.type === 'banner') {
      const th = byV(BANNERS, d.v), y = 4.4, h = 1.2;
      bamboo(-5.5, y + h + 0.4); bamboo(5.5, y + h + 0.4);
      rr(-5.2, y, 10.4, h, th.bg);
      rr(-5.2, y, 10.4, 0.14, th.band); rr(-5.2, y + h - 0.14, 10.4, 0.14, th.band);
      for (let x = -5.1; x < 5.1; x += 0.3) {
        ctx.fillStyle = byV(['#e74c3c', '#f1c40f', '#2ecc71', '#3498db'], (x + 6) / 12.01 * 4 % 1);
        ctx.beginPath(); ctx.moveTo(x, y + h + 0.3); ctx.lineTo(x + 0.22, y + h + 0.3); ctx.lineTo(x + 0.11, y + h + 0.08); ctx.fill();
      }
      stext(th.text, 0, y + h / 2, 0.65, th.fg, 9.5);
    } else {
      const finish = d.type === 'finish', y = 4.8;
      rr(-5.75, 0, 0.35, y + 1.4, '#e8e2d0'); rr(5.4, 0, 0.35, y + 1.4, '#e8e2d0');
      rr(-5.8, y, 11.6, 1.3, finish ? '#1d1f24' : '#b3122e', 0.08);
      checker(-5.8, y + 1.3, 11.6, 0.3, 40);
      checker(-5.8, y - 0.3, 11.6, 0.3, 40);
      stext(finish ? 'FINISH' : 'START', 0, y + 0.65, 0.85, finish ? '#f6c445' : '#ffffff');
      stext(route.name.toUpperCase(), finish ? -3.7 : 3.7, y + 0.65, 0.35, '#ffffff', 3);
    }
  });
}

// ===== Hazards =====
function drawHazard(h, z) {
  const t = HAZARDS[h.type];
  if (h.type === 'pothole') return drawPothole(h, z);
  if (h.type === 'bump') {
    drawBox(0, 0, z, T.roadHalf * 2, 0.22, t.d, '#2b2b2b', '#1f1f1f', '#3a3a3a');
    sprite(0, 0, zClip(z) - 0.01, () => stripes(-T.roadHalf, 0.02, T.roadHalf * 2, 0.18, '#1f1f1f', '#f6c445', 0.3, 0.15));
    return;
  }
  if (h.type === 'dog') {
    if (h.gone) {                                    // woken up and running for the kerb
      const x = h.x + h.fleeDir * h.goneT * 5;
      if (h.goneT < 1.5) sprite(x, Math.abs(Math.sin(h.goneT * 18)) * 0.15, z + 0.4, () => drawDog(h.v, true));
      return;
    }
    groundShadow(h.x, z + t.d / 2, 0.6, 0.4);
    sprite(h.x, 0, z + t.d / 2, () => drawDog(h.v, false));
    return;
  }
  if (h.type === 'barrier') {
    if (h.gone) { sprite(h.x + h.fleeDir * Math.min(h.goneT, 0.3) * 4, 0, z + 0.6, drawBarrier, h.fleeDir * 1.35); return; }
    groundShadow(h.x, z + 0.2, 1.0, 0.35);
    sprite(h.x, 0, z, drawBarrier);
  }
}

function drawPothole(h, z0) {
  const t = HAZARDS.pothole, cz = z0 + t.d / 2;
  const ring = (k, col) => {
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, n = 0.9 + 0.1 * Math.sin(i * 1.9 + h.v * 20);
      const pz = cz + Math.sin(a) * t.d / 2 * n * k;
      if (pz <= cam.z + T.near) return;
      pts.push(proj(h.x + Math.cos(a) * t.w / 2 * n * k, 0.015, pz));
    }
    poly(col, pts);
  };
  ring(1.08, '#55575c');
  ring(0.92, '#1b1a19');
  ring(0.55, '#4f6f86');                                // monsoon puddle
  ring(0.3, '#7fa3bb');
}

function drawDog(v, running) {
  const coat = byV(DOG_COATS, v), dark = shade(coat, 0.7), dir = v > 0.5 ? 1 : -1;
  ctx.save(); ctx.scale(dir, 1);
  ctx.lineCap = 'round';
  if (running) {
    ctx.strokeStyle = dark; ctx.lineWidth = 0.08;
    const k = Math.sin(clock * 30) * 0.15;
    for (const [lx, ph] of [[-0.3, 1], [-0.15, -1], [0.25, 1], [0.38, -1]]) {
      ctx.beginPath(); ctx.moveTo(lx, 0.35); ctx.lineTo(lx + k * ph, 0.02); ctx.stroke();
    }
    ctx.fillStyle = coat; ctx.beginPath(); ctx.ellipse(0, 0.45, 0.48, 0.16, 0, 0, Math.PI * 2); ctx.fill();
    circle(0.5, 0.62, 0.15, coat);
    ctx.strokeStyle = coat; ctx.lineWidth = 0.08;
    ctx.beginPath(); ctx.moveTo(-0.45, 0.5); ctx.quadraticCurveTo(-0.7, 0.6, -0.65, 0.8); ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.strokeStyle = coat; ctx.lineWidth = 0.09;
  ctx.beginPath(); ctx.moveTo(-0.45, 0.25); ctx.quadraticCurveTo(-0.7, 0.2, -0.62, 0.45); ctx.stroke();
  ctx.fillStyle = coat;
  ctx.beginPath(); ctx.ellipse(0, 0.22, 0.5, 0.2, 0, 0, Math.PI * 2); ctx.fill();
  rr(-0.35, 0.02, 0.22, 0.08, dark, 0.04); rr(0.15, 0.02, 0.3, 0.08, dark, 0.04);
  circle(0.45, 0.36, 0.17, coat);
  ctx.fillStyle = coat; ctx.beginPath(); ctx.ellipse(0.6, 0.3, 0.12, 0.08, 0, 0, Math.PI * 2); ctx.fill();
  circle(0.71, 0.31, 0.035, '#1b1b1b');
  ctx.fillStyle = dark; ctx.beginPath();
  ctx.moveTo(0.36, 0.48); ctx.lineTo(0.3, 0.6); ctx.lineTo(0.47, 0.52); ctx.fill();
  ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 0.025;
  ctx.beginPath(); ctx.moveTo(0.48, 0.39); ctx.quadraticCurveTo(0.53, 0.36, 0.58, 0.39); ctx.stroke();
  ctx.restore();
  const bob = Math.sin(clock * 2 + v * 10) * 0.05;
  stext('z', 0.55 * dir, 0.8 + bob, 0.18, 'rgba(255,255,255,0.9)');
  stext('z', 0.7 * dir, 0.98 + bob, 0.13, 'rgba(255,255,255,0.8)');
}

function drawBarrier() {
  rr(-0.92, 0, 0.09, 0.95, '#4a4a4a'); rr(0.83, 0, 0.09, 0.95, '#4a4a4a');
  rr(-1.0, 0, 0.3, 0.06, '#333'); rr(0.7, 0, 0.3, 0.06, '#333');
  stripes(-0.95, 0.42, 1.9, 0.22, '#ffffff', '#e0402e', 0.16, 0.12);
  stripes(-0.95, 0.72, 1.9, 0.22, '#ffffff', '#e0402e', 0.16, 0.12);
  const on = Math.floor(clock * 3) % 2 === 0;
  rr(0.68, 0.94, 0.14, 0.08, '#333');
  circle(0.75, 1.07, 0.08, on ? '#ffb020' : '#a0661a');
  if (on) circle(0.75, 1.07, 0.18, 'rgba(255,176,32,0.25)');
}

// ===== Traffic =====
function drawVehicle(c, z) {
  const vt = VEHICLES[c.type], front = c.oncoming;
  groundShadow(c.x, z + vt.d / 2, vt.w * 0.55, vt.d / 2, 0.25);
  if (c.type === 'bus') return drawBus(c, z, vt, front);
  if (c.type === 'tuk') {
    const paint = byV(TRAFFIC_TUKS, c.paint);
    drawTukVolume(c.x, 0, z, paint.body, vt.d);
    sprite(c.x, 0, z, () => (front ? drawTukFront(paint) : drawTukRear(paint, 'WP · 1984')));
    return;
  }
  const body = byV(c.type === 'van' ? VAN_PAINTS : CAR_PAINTS, c.paint);
  if (c.type === 'van') {
    drawBox(c.x, 0.3, z, vt.w, vt.h - 0.3, vt.d, body);
    const sx = visibleSide(c.x, vt.w);
    if (sx !== null) {
      for (let wz = z + 1.4; wz + 0.9 < z + vt.d - 0.5; wz += 1.1) wallQuad(sx, wz, wz + 0.9, 1.25, 1.85, '#2b3640');
      wallQuad(sx, z + 0.5, z + 1.3, 0, 0.62, '#151515'); wallQuad(sx, z + vt.d - 1.3, z + vt.d - 0.5, 0, 0.62, '#151515');
    }
    sprite(c.x, 0, zClip(z) - 0.01, () => drawVanFace(body, front));
  } else {
    drawBox(c.x, 0.25, z, vt.w, 0.72, vt.d, body);
    const cabZ = z + (front ? 1.25 : 1.0);
    drawBox(c.x, 0.97, cabZ, vt.w - 0.2, 0.48, 2.1, shade(body, 0.95), shade(body, 0.7), shade(body, 1.1));
    const sx = visibleSide(c.x, vt.w - 0.2);
    if (sx !== null) wallQuad(sx, cabZ + 0.15, cabZ + 1.95, 1.02, 1.4, '#2b3640');
    sprite(c.x, 0, zClip(cabZ) - 0.01, () => rr(-0.72, 1.0, 1.44, 0.42, '#2b3640', 0.08));
    sprite(c.x, 0, zClip(z) - 0.01, () => drawCarFace(body, front));
  }
}

function drawCarFace(body, front) {
  rr(-0.85, 0, 0.32, 0.32, '#151515', 0.05); rr(0.53, 0, 0.32, 0.32, '#151515', 0.05);
  rr(-0.9, 0.25, 1.8, 0.72, body, 0.12);
  rr(-0.92, 0.22, 1.84, 0.16, '#26282c', 0.05);                    // bumper
  if (front) {
    rr(-0.8, 0.62, 0.38, 0.16, '#fff6d6', 0.06); rr(0.42, 0.62, 0.38, 0.16, '#fff6d6', 0.06);
    rr(-0.32, 0.45, 0.64, 0.2, '#2a2c30', 0.05);                   // grille
  } else {
    rr(-0.86, 0.6, 0.36, 0.18, '#e23b2e', 0.05); rr(0.5, 0.6, 0.36, 0.18, '#e23b2e', 0.05);
  }
  rr(-0.25, 0.4, 0.5, 0.14, '#f4f1e8', 0.02);                       // plate
}
function drawVanFace(body, front) {
  rr(-0.85, 0, 0.32, 0.34, '#151515', 0.05); rr(0.53, 0, 0.32, 0.34, '#151515', 0.05);
  rr(-0.95, 0.3, 1.9, 1.9, body, 0.15);
  rr(-0.97, 0.28, 1.94, 0.18, '#26282c', 0.05);
  if (front) {
    rr(-0.85, 1.25, 1.7, 0.75, '#2b3640', 0.1);                    // windscreen
    rr(-0.85, 0.65, 0.4, 0.16, '#fff6d6', 0.06); rr(0.45, 0.65, 0.4, 0.16, '#fff6d6', 0.06);
    rr(-0.35, 0.55, 0.7, 0.22, '#2a2c30', 0.05);
  } else {
    rr(-0.8, 1.3, 1.6, 0.6, '#2b3640', 0.08);
    rr(-0.9, 0.7, 0.16, 0.42, '#e23b2e', 0.04); rr(0.74, 0.7, 0.16, 0.42, '#e23b2e', 0.04);
    rr(-0.02, 0.55, 0.04, 0.7, shade(body, 0.8));                  // door split
  }
  rr(-0.25, 0.48, 0.5, 0.14, '#f4f1e8', 0.02);
}

function drawBus(c, z, vt, front) {
  const paint = byV(BUS_PAINTS, c.paint), z1 = z + vt.d;
  drawBox(c.x, 0.25, z, vt.w, vt.h - 0.25, vt.d, paint.body, shade(paint.body, 0.8), shade(paint.body, 1.15));
  const sx = visibleSide(c.x, vt.w);
  if (sx !== null) {
    wallQuad(sx, z, z1, 1.0, 1.3, shade(paint.accent, 0.9));
    for (let wz = z + 0.6; wz + 1.2 < z1 - 0.4; wz += 1.55) wallQuad(sx, wz, wz + 1.25, 1.7, 2.75, '#26333c');
    for (const wz of [z + 1.4, z1 - 2.2]) wallQuad(sx, wz, wz + 1.0, 0, 0.55, '#151515');
  }
  sprite(c.x, 0, zClip(z) - 0.01, () => {
    rr(-0.95, 0, 0.38, 0.4, '#151515', 0.05); rr(0.57, 0, 0.38, 0.4, '#151515', 0.05);
    rr(-1.12, 0.2, 2.24, 0.25, '#232323', 0.05);
    rr(-1.1, 1.05, 2.2, 0.28, paint.accent);
    if (front) {
      rr(-1.05, 1.45, 2.1, 1.35, '#26333c', 0.1);                  // windscreen
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath(); ctx.moveTo(-0.7, 1.45); ctx.lineTo(-0.3, 1.45); ctx.lineTo(0.1, 2.8); ctx.lineTo(-0.3, 2.8); ctx.fill();
      rr(-0.95, 2.86, 1.9, 0.27, '#111', 0.03);                    // destination board
      stext(paint.dest, 0, 2.995, 0.19, '#ffb020', 1.8);
      rr(-1.0, 0.5, 0.36, 0.2, '#fff6d6', 0.06); rr(0.64, 0.5, 0.36, 0.2, '#fff6d6', 0.06);
      rr(-0.3, 0.5, 0.6, 0.2, '#f4f1e8', 0.03);
    } else {
      rr(-0.95, 1.75, 1.9, 1.05, '#26333c', 0.1);
      rr(-1.02, 0.55, 0.2, 0.42, '#e23b2e', 0.04); rr(0.82, 0.55, 0.2, 0.42, '#e23b2e', 0.04);
      rr(-0.3, 0.5, 0.6, 0.2, '#f4f1e8', 0.03);
      rr(-0.32, 2.86, 0.64, 0.26, '#111', 0.03);
      stext(paint.route, 0, 2.99, 0.2, '#ffb020');
    }
  });
}

// ===== Tuk-tuks =====
// The body and canopy as boxes, so the side and roof show from the camera.
function drawTukVolume(x, y, z, body, d = 2.6) {
  drawBox(x, y + 0.25, z + 0.25, 1.42, 0.75, d - 0.5, body);
  drawBox(x, y + 1.0, z + 0.35, 1.38, 0.65, d - 0.9, '#20262b', '#171b1f', '#2c343a');
  if (y + 1.65 < cam.y) {
    for (let i = 1; i < 4; i++) {
      const rz = z + 0.35 + ((d - 0.9) * i) / 4;
      groundQuad(x - 0.66, x + 0.66, rz - 0.05, rz + 0.05, '#4a565e', y + 1.655);
    }
  }
}

// Rear view, in metres around the rear-bottom centre.
function drawTukRear(paint, plate, sticker) {
  for (const wx of [-0.62, 0.62]) {
    circle(wx, 0.26, 0.26, '#151515');
    circle(wx, 0.26, 0.1, '#9a9a9a');
    rr(wx - 0.16, 0.02, 0.32, 0.22, '#1d1d1d', 0.03);
    circle(wx, 0.14, 0.035, '#e23b2e');
  }
  rr(-0.76, 0.2, 1.52, 0.8, paint.body, 0.1);
  rr(-0.76, 0.2, 1.52, 0.13, paint.skirt, 0.05);
  rr(-0.76, 0.94, 1.52, 0.06, '#d9d9d9');
  rr(-0.76, 0.58, 1.52, 0.07, paint.trim);
  ctx.fillStyle = paint.stripe;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 0.32, 0.7); ctx.lineTo(s * 0.44, 0.7); ctx.lineTo(s * 0.52, 0.8); ctx.lineTo(s * 0.44, 0.9);
    ctx.lineTo(s * 0.32, 0.9); ctx.lineTo(s * 0.4, 0.8); ctx.closePath(); ctx.fill();
  }
  rr(-0.7, 0.7, 0.17, 0.17, '#e23b2e', 0.08);
  rr(0.53, 0.7, 0.17, 0.17, '#e23b2e', 0.08);
  circle(-0.615, 0.785, 0.05, '#ff8a7a'); circle(0.615, 0.785, 0.05, '#ff8a7a');
  rr(-0.29, 0.33, 0.58, 0.2, '#f4f1e8', 0.03);
  stext(plate, 0, 0.43, 0.1, '#222', 0.55);
  rr(-0.06, 0.8, 0.12, 0.08, '#d9d9d9', 0.02);

  ctx.fillStyle = '#20262b';
  ctx.beginPath();
  ctx.moveTo(-0.76, 0.98); ctx.lineTo(-0.72, 1.52);
  ctx.quadraticCurveTo(0, 1.82, 0.72, 1.52); ctx.lineTo(0.76, 0.98); ctx.closePath(); ctx.fill();
  rr(-0.47, 1.07, 0.94, 0.36, '#86b9ca', 0.07);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath(); ctx.moveTo(-0.35, 1.07); ctx.lineTo(-0.15, 1.07); ctx.lineTo(0.0, 1.43); ctx.lineTo(-0.2, 1.43); ctx.fill();
  const tassels = ['#e74c3c', '#f1c40f', '#2ecc71', '#3498db', '#e67e22'];
  for (let i = 0; i < 9; i++) {
    const tx = -0.44 + i * 0.11;
    ctx.fillStyle = tassels[i % tassels.length];
    ctx.beginPath(); ctx.moveTo(tx, 1.43); ctx.lineTo(tx + 0.1, 1.43); ctx.lineTo(tx + 0.05, 1.33); ctx.fill();
  }
  if (sticker) stext(sticker, 0, 1.6, 0.13, paint.trim, 1.2);
}

// Front view, for oncoming tuk-tuks.
function drawTukFront(paint) {
  circle(0, 0.24, 0.24, '#151515'); circle(0, 0.24, 0.09, '#9a9a9a');
  ctx.fillStyle = paint.body;
  ctx.beginPath();
  ctx.moveTo(-0.76, 1.0); ctx.lineTo(-0.7, 0.35); ctx.lineTo(-0.22, 0.25); ctx.lineTo(0.22, 0.25);
  ctx.lineTo(0.7, 0.35); ctx.lineTo(0.76, 1.0); ctx.closePath(); ctx.fill();
  rr(-0.76, 0.9, 1.52, 0.1, paint.trim);
  circle(0, 0.62, 0.12, '#fff6d6'); circle(0, 0.62, 0.16, 'rgba(255,246,214,0.25)');
  ctx.fillStyle = '#20262b';
  ctx.beginPath();
  ctx.moveTo(-0.76, 0.98); ctx.lineTo(-0.72, 1.52);
  ctx.quadraticCurveTo(0, 1.82, 0.72, 1.52); ctx.lineTo(0.76, 0.98); ctx.closePath(); ctx.fill();
  rr(-0.6, 1.02, 1.2, 0.48, '#9cc8d6', 0.08);                       // windscreen
  ctx.strokeStyle = '#2b2b2b'; ctx.lineWidth = 0.03;
  ctx.beginPath(); ctx.moveTo(-0.15, 1.02); ctx.lineTo(0.25, 1.32); ctx.stroke();   // wiper
}

// A driver's leg kicking out of the open side of the tuk.
function drawKickLeg(side, ext, trousers) {
  const sx = side * 0.72, ex = side * (0.72 + 1.3 * ext), ey = 0.98 - 0.12 * ext;
  ctx.lineCap = 'round';
  ctx.strokeStyle = trousers; ctx.lineWidth = 0.2;
  ctx.beginPath(); ctx.moveTo(sx, 1.05); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.strokeStyle = '#a0704a'; ctx.lineWidth = 0.1;                    // ankle
  ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + side * 0.08, ey); ctx.stroke();
  ctx.fillStyle = '#4e342e';                                            // rubber slipper
  ctx.beginPath(); ctx.ellipse(ex + side * 0.13, ey, 0.07, 0.13, 0, 0, Math.PI * 2); ctx.fill();
}

function drawRacer(r, z) {
  const paint = paintOf(r);
  const side = r.x >= 0 ? 1 : -1;
  let lean = -r.steerVis * 0.06 + Math.sin(clock * 30) * r.wobble * 0.25;
  if (r.crashT > 0) {
    const k = 1 - r.crashT / T.crashTime;                   // tip over, lie there, get set back up
    lean = (k < 0.75 ? Math.min(1, k * 5) : (1 - k) / 0.25) * 1.35 * side;
  }
  if (r.wrecked) lean = 1.45 * side;
  if (r.invulnT > 0 && Math.floor(clock * 12) % 2) ctx.globalAlpha *= 0.45;

  groundShadow(r.x, z + 1.2, 0.85 * (1 - clamp(r.hop, 0, 1) * 0.3), 1.2, 0.28);
  if (Math.abs(lean) < 0.25) drawTukVolume(r.x, r.hop, z, paint.body, T.tukD);

  if (!visible(z)) return;
  const rumble = r.v > 0.5 && !r.wrecked ? Math.sin(clock * 45 + r.z) * 0.012 : 0;
  const p = proj(r.x, r.hop + rumble, z);
  ctx.save();
  ctx.translate(p.x, p.y); ctx.rotate(lean);
  ctx.scale(p.s, -p.s);
  drawTukRear(paint, r.isPlayer ? 'WP · 2026' : `WP · ${1000 + r.paint * 1111}`, r.isPlayer ? 'අම්මා' : null);
  if (r.kickT > 0) drawKickLeg(r.kickSide, Math.sin(Math.PI * clamp(r.kickT / T.kickTime, 0, 1)), paint.legs);
  ctx.restore();
}

function drawNameTag(r) {
  const z = rel(r.z);
  if (z < 2 || z > 45 || r.wrecked) return;
  const p = proj(r.x, 2.35 + r.hop, z);
  const a = fade(z) * clamp((45 - z) / 8, 0, 1);
  ctx.globalAlpha = a;
  ctx.font = `bold 15px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = Math.max(64, ctx.measureText(r.name).width + 18);
  ctx.fillStyle = 'rgba(24,20,30,0.65)';
  ctx.beginPath(); ctx.roundRect(p.x - w / 2, p.y - 24, w, 30, 8); ctx.fill();
  ctx.fillStyle = RIVAL_PAINTS[r.paint].body; ctx.fillRect(p.x - w / 2 + 6, p.y - 19, 4, 12);
  ctx.fillStyle = '#fff'; ctx.fillText(r.name, p.x + 2, p.y - 13);
  const hp = clamp(1 - r.damage / 100, 0, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(p.x - w / 2 + 6, p.y - 2, w - 12, 4);
  ctx.fillStyle = hp > 0.5 ? '#5cd65c' : hp > 0.25 ? '#f6c445' : '#ff5b4b';
  ctx.fillRect(p.x - w / 2 + 6, p.y - 2, (w - 12) * hp, 4);
  ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
}

// ===== Particles, pop-ups, speed lines =====
function drawParticle(q, z) {
  if (!visible(z)) return;
  const p = proj(q.x, q.y, z), a = clamp(q.life / q.max, 0, 1);
  const r = q.size * p.s;
  if (q.kind === 'smoke') ctx.fillStyle = `rgba(120,120,125,${0.35 * a})`;
  else if (q.kind === 'wreck') ctx.fillStyle = `rgba(40,40,44,${0.5 * a})`;
  else if (q.kind === 'dust') ctx.fillStyle = `rgba(205,190,160,${0.5 * a})`;
  else if (q.kind === 'spark') ctx.fillStyle = `rgba(255,220,90,${a})`;
  else ctx.fillStyle = q.color;
  ctx.beginPath();
  if (q.kind === 'debris') ctx.rect(p.x - r, p.y - r, r * 2, r * 2);
  else ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawPopups() {
  for (const t of popups) {
    const z = rel(t.z);
    if (!visible(z)) continue;
    const p = proj(t.x, t.y, z);
    const size = clamp(0.5 * p.s, 16, 46) * t.size;
    ctx.globalAlpha = clamp(t.life / 0.3, 0, 1);
    ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = 'center';
    ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.18; ctx.strokeStyle = '#2a1420';
    ctx.strokeText(t.text, p.x, p.y);
    ctx.fillStyle = t.color; ctx.fillText(t.text, p.x, p.y);
  }
  ctx.globalAlpha = 1;
}

function drawSpeedLines() {
  if (state !== 'race' || player.v < 18) return;
  const n = Math.floor((player.v - 18) * 1.2);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r0 = rand(440, 580), len = rand(40, 110);
    const cx = W / 2, cy = T.horizon + 60;
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.75);
    ctx.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len) * 0.75);
  }
  ctx.stroke();
}

function drawHitboxes() {
  ctx.strokeStyle = '#ff00aa'; ctx.lineWidth = 2;
  const rect = (x0, x1, z0, h) => {
    const z = rel(z0);
    if (!visible(z)) return;
    const a = proj(x0, 0, z), c = proj(x1, h, z);
    ctx.strokeRect(a.x, c.y, c.x - a.x, a.y - c.y);
  };
  for (const r of racers) rect(r.x - T.tukHalf, r.x + T.tukHalf, r.z, 1.7);
  for (const c of traffic) { const vt = VEHICLES[c.type]; rect(c.x - vt.w / 2, c.x + vt.w / 2, c.z, vt.h); }
  for (const h of hazards) if (!h.gone) { const t = HAZARDS[h.type]; rect(h.x - t.w / 2, h.x + t.w / 2, h.z, 0.5); }
}

// ===== HUD =====
function pill(x, y, w, h) {
  ctx.fillStyle = 'rgba(24,20,30,0.6)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(h / 2, 18)); ctx.fill();
}
function fmtTime(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

function drawHud() {
  ctx.textBaseline = 'middle';
  if (state === 'title') { drawTitle(); ctx.textBaseline = 'alphabetic'; return; }
  if (state === 'garage') { drawGarage(); ctx.textBaseline = 'alphabetic'; return; }
  if (state === 'results') { drawResults(); ctx.textBaseline = 'alphabetic'; return; }

  // Position
  const pos = positionOf(player);
  pill(24, 20, 150, 72);
  ctx.textAlign = 'left'; ctx.fillStyle = '#f6c445'; ctx.font = `900 46px ${FONT}`;
  const ptxt = player.wrecked ? 'OUT' : ordinal(pos);
  ctx.fillText(ptxt, 40, 58);
  const pw = ctx.measureText(ptxt).width;
  ctx.fillStyle = '#fff'; ctx.font = `bold 20px ${FONT}`;
  if (!player.wrecked) ctx.fillText(`/ ${racers.length}`, 46 + pw, 66);

  // Route progress with every racer on it
  const bx = 360, bw = 560, by = 44;
  pill(bx - 20, 20, bw + 40, 48);
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(bx, by - 2, bw, 4);
  checker(bx + bw - 10, by - 10, 14, 20, 2);
  ctx.font = `bold 13px ${FONT}`; ctx.textAlign = 'left'; ctx.fillStyle = '#fbd38d';
  ctx.fillText(route.name.toUpperCase(), bx, 30);
  for (const r of racers) {
    if (r.isPlayer) continue;
    const x = bx + clamp(r.z / route.length, 0, 1) * bw;
    ctx.globalAlpha = r.wrecked ? 0.35 : 1;
    circle2(x, by, 6, RIVAL_PAINTS[r.paint].body, '#fff');
  }
  ctx.globalAlpha = 1;
  circle2(bx + clamp(player.z / route.length, 0, 1) * bw, by, 9, PLAYER_PAINT.body, '#f6c445');

  // Time
  pill(W - 184, 20, 160, 48);
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = `bold 26px ${FONT}`;
  ctx.fillText(fmtTime(raceTime), W - 104, 45);

  // Damage
  pill(24, H - 70, 270, 48);
  ctx.textAlign = 'left'; ctx.fillStyle = '#fbd38d'; ctx.font = `bold 15px ${FONT}`; ctx.fillText('TUK', 40, H - 46);
  const hp = clamp(1 - player.damage / 100, 0, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.beginPath(); ctx.roundRect(84, H - 54, 190, 16, 8); ctx.fill();
  ctx.fillStyle = hp > 0.5 ? '#5cd65c' : hp > 0.25 ? '#f6c445' : '#ff5b4b';
  if (hp > 0) { ctx.beginPath(); ctx.roundRect(84, H - 54, 190 * hp, 16, 8); ctx.fill(); }

  drawSpeedo(W - 110, H - 40);
  drawKickHint();

  if (state === 'countdown') {
    const n = Math.ceil(countdown - 0.4);
    if (n >= 1 && n <= 3) bigText(String(n), W / 2, H / 2 - 40, 140, '#f6c445');
  } else if (state === 'race' && raceTime < 0.9) {
    bigText('GO!', W / 2, H / 2 - 40, 140, '#5cd65c');
  }
  if (paused) {
    ctx.fillStyle = 'rgba(30,16,26,0.45)'; ctx.fillRect(0, 0, W, H);
    bigText('PAUSED', W / 2, H / 2 - 30, 90, '#fbd38d');
    ctx.fillStyle = '#fff'; ctx.font = `600 24px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('Press P to resume', W / 2, H / 2 + 40);
  }
  if (debug) {
    ctx.textAlign = 'left'; ctx.fillStyle = '#ff00aa'; ctx.font = '14px monospace';
    ctx.fillText(`z ${player.z.toFixed(0)}  v ${player.v.toFixed(1)}  traffic ${traffic.length}`, 24, 112);
  }
  ctx.textBaseline = 'alphabetic';
}

function circle2(x, y, r, fill, stroke) {
  ctx.fillStyle = fill; ctx.strokeStyle = stroke; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

function drawSpeedo(cx, cy) {
  const r = 78;
  ctx.fillStyle = 'rgba(24,20,30,0.6)';
  ctx.beginPath(); ctx.arc(cx, cy, r + 12, Math.PI, 0); ctx.lineTo(cx + r + 12, cy + 14); ctx.lineTo(cx - r - 12, cy + 14); ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  for (let k = 0; k <= 10; k++) {
    const a = Math.PI + (k / 10) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - (k % 2 ? 6 : 12)), cy + Math.sin(a) * (r - (k % 2 ? 6 : 12)));
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.stroke();
  }
  const kmh = player.v * 3.6;
  const a = Math.PI + clamp(kmh / 120, 0, 1) * Math.PI;       // dial reads 0–120 (upgraded engines top out ~108)
  ctx.strokeStyle = '#ff5b4b'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8)); ctx.stroke();
  circle(cx, cy, 6, '#fff');
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = `bold 26px ${FONT}`;
  ctx.fillText(Math.round(kmh), cx, cy - 26);
  ctx.font = `bold 12px ${FONT}`; ctx.fillStyle = '#fbd38d'; ctx.fillText('km/h', cx, cy - 6);
}

// Show which kick key will land when a rival is alongside.
function drawKickHint() {
  if (state !== 'race' || player.crashT > 0 || player.wrecked) return;
  for (const side of [-1, 1]) {
    const inRange = racers.some(t => t !== player && !t.wrecked && t.crashT <= 0 &&
      Math.abs(t.z - player.z) < 1.8 && (t.x - player.x) * side > 0.6 && (t.x - player.x) * side < (player.reach ?? T.kickReach));
    if (!inRange) continue;
    const x = W / 2 + side * 200, y = H - 120;
    const pulse = 1 + Math.sin(clock * 12) * 0.06;
    ctx.save(); ctx.translate(x, y); ctx.scale(pulse, pulse);
    ctx.fillStyle = '#f6c445'; ctx.beginPath(); ctx.roundRect(-46, -24, 92, 48, 12); ctx.fill();
    ctx.fillStyle = '#2a1420'; ctx.font = `900 22px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(side < 0 ? '◀ Z' : 'X ▶', 0, -2);
    ctx.font = `bold 11px ${FONT}`; ctx.fillText('KICK', 0, 15);
    ctx.restore();
  }
}

function bigText(text, x, y, size, fill) {
  ctx.font = `900 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.16; ctx.strokeStyle = '#2a1420';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill; ctx.fillText(text, x, y);
}
function key(label, x, y) {
  ctx.font = `bold 18px ${FONT}`;
  const w = Math.max(40, ctx.measureText(label).width + 22);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(x - w / 2, y - 18, w, 36, 8); ctx.fill();
  ctx.fillStyle = '#c9c0b0'; ctx.fillRect(x - w / 2 + 4, y + 14, w - 8, 4);
  ctx.fillStyle = '#2a1420'; ctx.textAlign = 'center'; ctx.fillText(label, x, y);
  return w;
}
function keyHint(keys, label, x, y) {
  let total = keys.length * 46;
  let kx = x - total / 2 + 23;
  for (const k of keys) { key(k, kx, y); kx += 46; }
  ctx.fillStyle = '#fff'; ctx.font = `600 16px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(label, x, y + 36);
}

function drawTitle() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(40,16,30,0.6)'); g.addColorStop(0.6, 'rgba(40,16,30,0.25)'); g.addColorStop(1, 'rgba(40,16,30,0.6)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  bigText('TUK TUK', W / 2, 100, 96, '#f6c445');
  bigText('RUSH', W / 2, 190, 96, '#e8433a');
  ctx.fillStyle = '#fff'; ctx.font = `italic 600 22px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText('Race. Kick. Survive Colombo traffic.', W / 2, 252);

  // Route cards
  const cw = 250, gap = 24, x0 = W / 2 - (ROUTES.length * cw + (ROUTES.length - 1) * gap) / 2, y0 = 290;
  ROUTES.forEach((rt, i) => {
    const x = x0 + i * (cw + gap), locked = i > unlocked, sel = i === selIdx;
    ctx.fillStyle = sel ? 'rgba(255,248,235,0.97)' : 'rgba(255,248,235,0.75)';
    ctx.beginPath(); ctx.roundRect(x, y0, cw, 150, 18); ctx.fill();
    if (sel) { ctx.strokeStyle = '#f6c445'; ctx.lineWidth = 5; ctx.stroke(); }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8a7a70'; ctx.font = `bold 14px ${FONT}`; ctx.fillText(`RACE ${i + 1}`, x + 20, y0 + 28);
    ctx.fillStyle = locked ? '#9a8e84' : '#2a1420'; ctx.font = `900 26px ${FONT}`; ctx.fillText(rt.name, x + 20, y0 + 60);
    ctx.font = `600 16px ${FONT}`; ctx.fillStyle = '#6b5d55';
    ctx.fillText(`${(rt.length / 1000).toFixed(1)} km  ·  traffic ${'●'.repeat(Math.round(rt.traffic * 3))}`, x + 20, y0 + 92);
    const bt = +localStorage.getItem(`tuk.bestTime.${i}`) || 0;
    ctx.fillStyle = locked ? '#b3122e' : '#1aa39a'; ctx.font = `bold 16px ${FONT}`;
    ctx.fillText(locked ? '🔒 Finish top 3 in the race before' : bt ? `Best ${fmtTime(bt)}` : 'Not raced yet', x + 20, y0 + 124, cw - 36);
  });

  keyHint(['↑'], 'gas', 330, 520);
  keyHint(['↓'], 'brake', 430, 520);
  keyHint(['←', '→'], 'steer', 555, 520);
  keyHint(['Z', 'X'], 'kick left / right', 720, 520);
  keyHint(['P'], 'pause', 860, 520);
  keyHint(['G'], 'garage', 960, 520);
  ctx.fillStyle = '#fbd38d'; ctx.font = `600 16px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText('Finish top 3 to unlock the next race · kick rivals out for bonus cash', W / 2, 600);
  if (Math.floor(clock * 2) % 2 === 0) {
    ctx.font = `bold 28px ${FONT}`; ctx.fillStyle = '#fff'; ctx.fillText('← →  choose race    ·    SPACE  start', W / 2, 650);
  }
  pill(24, 22, 210, 40);
  circle2(48, 42, 11, '#f6c445', '#d9a21b');
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.font = `bold 20px ${FONT}`;
  ctx.fillText(`Wallet  Rs ${wallet}`, 70, 43);

  const muted = window.Sound && Sound.muted;
  pill(W - 290, 22, 266, 40);
  ctx.fillStyle = '#fbd38d'; ctx.textAlign = 'center'; ctx.font = `bold 16px ${FONT}`;
  ctx.fillText(`C  credits    ·    M  sound ${muted ? 'off' : 'on'}`, W - 157, 43);
  if (showCredits) drawCredits();
}

function drawCredits() {
  const list = window.CREDITS || [];
  const w = 760, h = 120 + list.length * 34, x = W / 2 - w / 2, y = H / 2 - h / 2;
  ctx.fillStyle = 'rgba(20,12,18,0.7)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,248,235,0.97)'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 20); ctx.fill();
  ctx.fillStyle = '#2a1420'; ctx.textAlign = 'center'; ctx.font = `900 30px ${FONT}`;
  ctx.fillText('Credits', W / 2, y + 44);
  ctx.font = `600 18px ${FONT}`; ctx.fillStyle = '#4a3a34';
  list.forEach((c, i) => ctx.fillText(c, W / 2, y + 92 + i * 34, w - 60));
  ctx.fillStyle = '#8a7a70'; ctx.font = `600 15px ${FONT}`;
  ctx.fillText('Press C to close', W / 2, y + h - 18);
}

function drawResults() {
  ctx.fillStyle = 'rgba(30,16,26,0.6)'; ctx.fillRect(0, 0, W, H);
  const r = results;
  bigText(r.dnf ? 'WRECKED!' : r.pos === 1 ? 'YOU WIN!' : `${ordinal(r.pos)} PLACE`, W / 2, 80, 80,
    r.dnf ? '#e8433a' : r.pos <= 3 ? '#f6c445' : '#ffffff');

  // Standings
  const tx = 150, ty = 140, tw = 470;
  ctx.fillStyle = 'rgba(255,248,235,0.96)'; ctx.beginPath(); ctx.roundRect(tx, ty, tw, 420, 20); ctx.fill();
  r.rows.forEach((row, i) => {
    const y = ty + 38 + i * 48;
    if (row.isPlayer) { ctx.fillStyle = '#fde3a7'; ctx.beginPath(); ctx.roundRect(tx + 12, y - 22, tw - 24, 44, 10); ctx.fill(); }
    ctx.textAlign = 'left'; ctx.fillStyle = '#8a7a70'; ctx.font = `900 22px ${FONT}`;
    ctx.fillText(row.out && !row.time ? '—' : ordinal(row.pos), tx + 28, y);
    circle2(tx + 100, y, 9, row.isPlayer ? PLAYER_PAINT.body : RIVAL_PAINTS[row.paint].body, '#fff');
    ctx.fillStyle = '#2a1420'; ctx.font = `bold 22px ${FONT}`; ctx.fillText(row.name, tx + 122, y);
    ctx.textAlign = 'right'; ctx.font = `600 20px ${FONT}`;
    ctx.fillStyle = row.out ? '#b3122e' : '#6b5d55';
    ctx.fillText(row.time ? fmtTime(row.time) : row.out ? 'WRECKED' : 'racing…', tx + tw - 28, y);
  });

  // Money
  const mx = 660, my = 140, mw = 470;
  ctx.fillStyle = 'rgba(255,248,235,0.96)'; ctx.beginPath(); ctx.roundRect(mx, my, mw, 420, 20); ctx.fill();
  const line = (label, value, y, col = '#2a1420') => {
    ctx.textAlign = 'left'; ctx.fillStyle = '#8a7a70'; ctx.font = `600 22px ${FONT}`; ctx.fillText(label, mx + 36, y);
    ctx.textAlign = 'right'; ctx.fillStyle = col; ctx.font = `bold 26px ${FONT}`; ctx.fillText(value, mx + mw - 36, y);
  };
  line('Prize money', `Rs ${r.prize}`, my + 50);
  line(`Knockouts × ${player.kos}`, `Rs ${r.ko}`, my + 100);
  line(`Repairs (${Math.round(player.damage)}% damage)`, `− Rs ${r.repair}`, my + 150, '#b3122e');
  ctx.fillStyle = '#e6dccb'; ctx.fillRect(mx + 30, my + 182, mw - 60, 2);
  line('Earned', `${r.net >= 0 ? '' : '− '}Rs ${Math.abs(r.net)}`, my + 216, r.net >= 0 ? '#1a8a5a' : '#b3122e');
  line('Wallet', `Rs ${wallet}`, my + 266, '#1aa39a');
  ctx.textAlign = 'center'; ctx.font = `bold 20px ${FONT}`;
  let msg, col;
  if (r.champion) { msg = 'Champion of Colombo!'; col = '#b3122e'; }
  else if (r.qualified && routeIdx + 1 < ROUTES.length) { msg = `Qualified! ${ROUTES[routeIdx + 1].name} unlocked`; col = '#1a8a5a'; }
  else if (r.qualified) { msg = 'Qualified!'; col = '#1a8a5a'; }
  else { msg = 'Finish in the top 3 to qualify'; col = '#8a7a70'; }
  ctx.fillStyle = col; ctx.fillText(msg, mx + mw / 2, my + 330);
  if (r.newBest) { ctx.fillStyle = '#e07a1f'; ctx.fillText(`New best time on ${route.name}!`, mx + mw / 2, my + 370); }

  if (Math.floor(clock * 2) % 2 === 0) {
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = `bold 26px ${FONT}`;
    ctx.fillText('SPACE  continue    ·    G  spend it in the garage', W / 2, 640);
  }
}

// ===== Garage =====
// Upgrade cards on the right; the 3D camera circles the player's tuk on the left (see world3d.js).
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

function drawGarage() {
  const L = garageLayout();
  // Shade the right side for the cards, leave the tuk clear on the left
  const g = ctx.createLinearGradient(W * 0.35, 0, W * 0.55, 0);
  g.addColorStop(0, 'rgba(30,16,26,0)'); g.addColorStop(1, 'rgba(30,16,26,0.62)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(30,16,26,0.35)'; ctx.fillRect(0, 0, W, 96);

  ctx.textBaseline = 'middle';
  bigText('GARAGE', 150, 52, 58, '#f6c445');
  pill(W - 250, 26, 226, 44);
  circle2(W - 224, 48, 12, '#f6c445', '#d9a21b');
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.font = `bold 22px ${FONT}`;
  ctx.fillText(`Rs ${wallet}`, W - 202, 49);

  UPGRADES.forEach((u, i) => {
    const c = L.cards[i], lvl = levelOf(u.id), maxed = lvl >= MAX_LEVEL, cost = maxed ? 0 : u.costs[lvl];
    const sel = i === garageSel, afford = !maxed && wallet >= cost;
    const nope = garageFx.idx === i && garageFx.nope > 0, flash = garageFx.idx === i && garageFx.flash > 0;
    ctx.save();
    if (nope) ctx.translate(Math.sin(garageFx.nope * 60) * 6, 0);
    ctx.fillStyle = flash ? `rgba(255,236,170,${0.9 + 0.1 * Math.sin(garageFx.flash * 30)})` : 'rgba(255,248,235,0.96)';
    ctx.beginPath(); ctx.roundRect(c.x, c.y, c.w, c.h, 16); ctx.fill();
    if (sel) { ctx.strokeStyle = '#f6c445'; ctx.lineWidth = 5; ctx.stroke(); }
    // Icon badge
    ctx.fillStyle = maxed ? '#1a8a5a' : '#2a1420';
    ctx.beginPath(); ctx.roundRect(c.x + 14, c.y + 14, 54, 54, 12); ctx.fill();
    upgradeIcon(u.id, c.x + 41, c.y + 41, 32, '#f6c445');
    // Name, what it does, level pips
    ctx.textAlign = 'left'; ctx.fillStyle = '#2a1420'; ctx.font = `900 19px ${FONT}`;
    ctx.fillText(u.name, c.x + 80, c.y + 26, c.w - 94);
    ctx.fillStyle = '#8a7a70'; ctx.font = `600 13px ${FONT}`;
    ctx.fillText(u.desc, c.x + 80, c.y + 47, c.w - 94);
    for (let k = 0; k < MAX_LEVEL; k++) {
      ctx.fillStyle = k < lvl ? '#e8433a' : '#e6dccb';
      ctx.beginPath(); ctx.roundRect(c.x + 80 + k * 30, c.y + 62, 24, 9, 4); ctx.fill();
    }
    // Effect now → next
    const now = u.stat(tukStats);
    const next = maxed ? null : u.stat(statsFor({ ...upgradeLevels, [u.id]: lvl + 1 }));
    ctx.font = `600 14px ${FONT}`; ctx.fillStyle = '#4a3a34';
    ctx.fillText(now, c.x + 16, c.y + 92, c.w - 32);
    if (next) { ctx.fillStyle = '#1a8a5a'; ctx.fillText(`→ ${next}`, c.x + 16, c.y + 112, c.w - 140); }
    // Price / buy button
    const bw = 104, bx = c.x + c.w - bw - 14, by = c.y + c.h - 44;
    ctx.fillStyle = maxed ? '#cfe8d8' : afford ? '#1a8a5a' : '#cfc6b8';
    ctx.beginPath(); ctx.roundRect(bx, by, bw, 32, 10); ctx.fill();
    ctx.fillStyle = maxed ? '#1a8a5a' : afford ? '#fff' : '#8a7a70';
    ctx.textAlign = 'center'; ctx.font = `900 16px ${FONT}`;
    ctx.fillText(maxed ? 'MAXED' : `Rs ${cost}`, bx + bw / 2, by + 17);
    ctx.restore();
  });

  // Status line, back button and keys
  if (garageFx.msg) {
    ctx.textAlign = 'center'; ctx.font = `bold 20px ${FONT}`;
    ctx.fillStyle = garageFx.good ? '#b8f0c8' : '#ffb4a8';
    ctx.fillText(garageFx.msg, L.cards[0].x + 309, L.cards[UPGRADES.length - 1].y + 168);
  }
  const b = L.back;
  ctx.fillStyle = 'rgba(255,248,235,0.95)'; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 12); ctx.fill();
  ctx.fillStyle = '#2a1420'; ctx.textAlign = 'center'; ctx.font = `900 18px ${FONT}`;
  ctx.fillText('◀  BACK  (G)', b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.fillStyle = '#fbd38d'; ctx.font = `600 15px ${FONT}`; ctx.textAlign = 'left';
  ctx.fillText('Arrows choose · SPACE buys · or click a card', b.x + b.w + 20, b.y + b.h / 2 + 1);
}
