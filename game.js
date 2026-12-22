'use strict';
// Tuk Tuk Rush — combat street racing through Colombo. Game logic only; drawing lives in render.js.
// World units are metres. x runs across the road (negative = left side, where we drive — Sri Lanka keeps left),
// y is up, z runs along the route from the start line (z = 0) to the finish.

// ===== Tuning =====
const W = 1280, H = 720;
const T = {
  roadHalf: 5, kerb: 7, propX: 6.3,
  oursLanes: [-3.75, -1.25], oncomingLanes: [1.25, 3.75],
  camBack: 7, camHeight: 4.2, focal: 720, horizon: 190, near: 0.4, viewZ: 170, fadeZ: 30,
  tukW: 1.5, tukD: 2.4, tukH: 1.7, tukHalf: 0.7,
  steer: 5.5, steerAccel: 13, steerRelease: 22, brake: 16, drag: 0.4, kerbDrag: 6,
  kickTime: 0.32, kickHitAt: 0.13, kickCooldown: 0.5, aiKickCooldown: 1.3, kickReach: 2.7,
  crashTime: 1.8, invulnTime: 1.5,
};
// The player's tuk. Garage upgrades will raise these later.
const BASE_TUK = { topSpeed: 24, accel: 9, armour: 1, kick: 1, reach: T.kickReach,
  steer: T.steer, steerAccel: T.steerAccel, kerbDrag: T.kerbDrag, suspension: 1 };
let tukStats = { ...BASE_TUK };

// ===== Garage =====
// Six upgrades, five levels each, bought with race winnings. Levels are saved in localStorage ('tuk.upgrades').
const UPGRADES = [
  { id: 'engine', name: 'Engine bore-up', desc: 'Higher top speed',
    costs: [300, 600, 1000, 1600, 2500], apply: (s, l) => { s.topSpeed += 1.2 * l; },
    stat: s => `Top speed ${Math.round(s.topSpeed * 3.6)} km/h` },
  { id: 'exhaust', name: 'Tuned exhaust', desc: 'Faster off the line',
    costs: [250, 500, 850, 1300, 2000], apply: (s, l) => { s.accel += 1.1 * l; },
    stat: s => `0–60 km/h in ${zeroTo60(s).toFixed(1)} s` },
  { id: 'tyres', name: 'Grippy tyres', desc: 'Sharper lane changes, less kerb drag',
    costs: [200, 400, 700, 1100, 1700], apply: (s, l) => { s.steer *= 1 + 0.08 * l; s.steerAccel *= 1 + 0.15 * l; s.kerbDrag *= 1 - 0.12 * l; },
    stat: s => `Lane change ${laneChangeTime(s).toFixed(2)} s` },
  { id: 'body', name: 'Steel panels', desc: 'Takes less damage from everything',
    costs: [300, 650, 1100, 1700, 2600], apply: (s, l) => { s.armour += 0.18 * l; },
    stat: s => `${Math.round((1 - 1 / s.armour) * 100)}% less damage` },
  { id: 'suspension', name: 'Heavy-duty springs', desc: 'Potholes and bumps hurt less',
    costs: [150, 300, 550, 900, 1400], apply: (s, l) => { s.suspension = 1 - 0.17 * l; },
    stat: s => `Pothole hits ${Math.round(s.suspension * 100)}%` },
  { id: 'kick', name: 'Steel-toe slippers', desc: 'Harder, longer kicks',
    costs: [250, 500, 850, 1300, 2000], apply: (s, l) => { s.kick += 0.15 * l; s.reach += 0.12 * l; },
    stat: s => `Kick ${Math.round(s.kick * 100)}% · reach ${s.reach.toFixed(1)} m` },
];
const MAX_LEVEL = 5;
let upgradeLevels = (() => { try { return JSON.parse(localStorage.getItem('tuk.upgrades')) || {}; } catch { return {}; } })();
const levelOf = id => upgradeLevels[id] || 0;
function statsFor(levels) {
  const s = { ...BASE_TUK };
  for (const u of UPGRADES) u.apply(s, levels[u.id] || 0);
  return s;
}
function applyUpgrades() { tukStats = statsFor(upgradeLevels); }
applyUpgrades();
// Readable numbers for the garage cards
function zeroTo60(s) { const v = 60 / 3.6; return -s.topSpeed / s.accel * Math.log(1 - v / s.topSpeed); }
function laneChangeTime(s) {               // seconds to move one lane (2.5 m) sideways at speed
  let x = 0, vx = 0, t = 0;
  while (x < 2.5 && t < 3) { vx = Math.min(s.steer, vx + s.steerAccel / 120); x += vx / 120; t += 1 / 120; }
  return t;
}

const ROUTES = [
  { name: 'Galle Road',    length: 2400, skill: 0.9,  traffic: 0.8, oncoming: 0.6, theme: 'galle' },
  { name: 'Marine Drive',  length: 3000, skill: 0.96, traffic: 1.0, oncoming: 0.8, theme: 'marine' },
  { name: 'Pettah Market', length: 3200, skill: 1.02, traffic: 1.15, oncoming: 0.9, theme: 'pettah' },
];
// What lines each route. Weights pick building kinds and kerbside props; landmarks are spaced out.
// Marine Drive has the sea and the coast railway on the right instead of buildings.
// Tuned from reference photos of the real streets:
// - Galle Road (Kollupitiya–Bambalapitiya): glass towers and apartment blocks set back behind walls,
//   shop-houses between, building sites in green netting, big rain trees, yellow zebra crossings.
// - Marine Drive: older stained 2–4 storey blocks on the land side with cars parked at the kerb;
//   grass verge, double coast railway, brown boulders and surf on the sea side.
// - Pettah: white/grey concrete shop-houses where the colour comes from signs: stacks of vertical
//   signs, hanging banners, rooftop billboards, wall AC units; colonial arcades in between.
const THEMES = {
  galle: {
    kinds: { shop: 4, modern: 2, tower: 1.6, colonial: 0.6, kade: 1, house: 0.7, construction: 0.6 },
    props: { pole: 3, raintree: 2.2, palm: 0.8, lamp: 1.5, halt: 1, cart: 0.8, postbox: 0.6, shrine: 0.4 },
    colors: 'mixed', signs: 1, parked: 0,
  },
  marine: {
    kinds: { shop: 4, house: 1.2, kade: 1.5, modern: 0.8, tower: 0.6, colonial: 0.6 },
    props: { pole: 3, palm: 1.5, raintree: 0.8, lamp: 1, halt: 1, cart: 1, shrine: 0.3 },
    colors: 'faded', signs: 0.6, parked: 0.35, seaSide: 1,
  },
  pettah: {
    kinds: { shop: 6, colonial: 3, kade: 1.2 },
    props: { pole: 3, stall: 3.5, cart: 2, lamp: 1, postbox: 0.6, shrine: 0.3 },
    colors: 'concrete', signs: 3, parked: 0,
    landmarks: ['mosque', 'kovil'],
  },
};
// Building paint by theme: Pettah's concrete is mostly white, grey and cream; Marine Drive's is faded.
const CONCRETE = ['#e9e6df', '#d9d6cf', '#cfcac0', '#efe8d8', '#e3ddd0', '#c8c9c4', '#f2efe8', '#dcd3c2'];
const FADED = ['#d9c9a3', '#c9c2a8', '#b9b29c', '#d6cdb6', '#a9b8a8', '#cdbfa6', '#e0d2b0'];
// Kerbside props: distance of the centre from the road centre line, and half-size across / along the road.
const PROP_FOOT = {
  palm:    { x: 6.3, hw: 0.25, hd: 0.25 },
  lamp:    { x: 6.3, hw: 0.12, hd: 0.12 },
  pole:    { x: 5.7, hw: 0.15, hd: 0.15 },
  halt:    { x: 6.5, hw: 0.75, hd: 1.8 },
  cart:    { x: 6.1, hw: 0.55, hd: 0.9 },
  stall:   { x: 6.3, hw: 0.8, hd: 1.1 },
  postbox: { x: 5.85, hw: 0.25, hd: 0.25 },
  shrine:  { x: 6.5, hw: 0.7, hd: 0.7 },
  raintree:{ x: 6.3, hw: 0.35, hd: 0.35 },
};
const PRIZES = [1000, 700, 500, 200, 100, 0, 0, 0];
const KO_BONUS = 100;

const RIVALS = [
  { name: 'Kasun',    skill: 0.97, aggro: 0.6 },
  { name: 'Nimal',    skill: 0.93, aggro: 0.3 },
  { name: 'Fathima',  skill: 1.0,  aggro: 0.4 },
  { name: 'Ruwan',    skill: 0.9,  aggro: 0.8 },
  { name: 'Dilani',   skill: 0.95, aggro: 0.5 },
  { name: 'Suresh',   skill: 0.88, aggro: 0.7 },
  { name: 'Chaminda', skill: 0.92, aggro: 0.9 },
];

const VEHICLES = {
  bus: { w: 2.3, h: 3.2, d: 11,  speed: [9, 13] },
  van: { w: 1.9, h: 2.2, d: 4.8, speed: [12, 17] },
  car: { w: 1.8, h: 1.45, d: 4.3, speed: [12, 18] },
  tuk: { w: 1.5, h: 1.8, d: 2.6, speed: [8, 12] },
};
const TRAFFIC_MIX = ['car', 'car', 'car', 'van', 'van', 'tuk', 'tuk', 'bus'];
const HAZARDS = {
  pothole: { w: 1.8, d: 1.4 },
  dog:     { w: 1.2, d: 0.8 },
  barrier: { w: 1.9, d: 0.4 },
  bump:    { w: 10,  d: 0.8 },     // speed bump across the whole road
  parked:  { w: 1.8, d: 4.3 },     // car parked at the kerb (Marine Drive)
};

// ===== Canvas =====
// #game is the 2D overlay (HUD, menus); the 3D world is drawn underneath on #gl by world3d.js.
const canvas = document.getElementById('game');
// `let` because world3d.js points it at offscreen canvases briefly, to paint textures with render.js's art.
let ctx = canvas.getContext('2d');
let scale = 1;
function resize() {
  const s = Math.min(innerWidth / W, innerHeight / H);
  const dpr = window.devicePixelRatio || 1;
  const cssW = `${Math.floor(W * s)}px`, cssH = `${Math.floor(H * s)}px`;
  const stage = document.getElementById('stage');
  if (stage) { stage.style.width = cssW; stage.style.height = cssH; }
  canvas.style.width = cssW;
  canvas.style.height = cssH;
  canvas.width = Math.floor(W * s * dpr);
  canvas.height = Math.floor(H * s * dpr);
  scale = canvas.width / W;
  if (window.onStageResize) window.onStageResize(Math.floor(W * s), Math.floor(H * s), dpr);
}

// Sound events go to audio.js; quieter the further the source is from the player.
function sfx(name, z = player.z) {
  if (!window.Sound) return;
  const d = Math.abs(z - player.z);
  if (d < 60) Sound.play(name, clamp(1 - d / 60, 0.15, 1));
}
addEventListener('resize', resize);
resize();

// ===== Input =====
const KEYMAP = {
  ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  KeyZ: 'kickL', KeyQ: 'kickL', KeyX: 'kickR', KeyE: 'kickR',
  Space: 'ok', Enter: 'ok', KeyG: 'garage', Escape: 'back', Backspace: 'back',
};
const held = {}, pressed = {};
let paused = false, debug = false, showCredits = false;
addEventListener('keydown', e => {
  const a = KEYMAP[e.code];
  if (a) e.preventDefault();
  if (e.code === 'KeyP' && !e.repeat && (state === 'race' || state === 'countdown')) paused = !paused;
  if (e.code === 'KeyH' && !e.repeat) debug = !debug;
  if (e.code === 'KeyC' && !e.repeat && state === 'title') showCredits = !showCredits;
  if (e.code === 'KeyM' && !e.repeat && window.Sound) Sound.toggleMute();
  if (!a) return;
  if (!e.repeat) pressed[a] = true;
  held[a] = true;
});
addEventListener('keyup', e => { const a = KEYMAP[e.code]; if (a) held[a] = false; });
addEventListener('blur', () => {
  for (const k in held) held[k] = false;
  if (state === 'race') paused = true;
});
function clearEdges() { for (const k in pressed) delete pressed[k]; }

// ===== Helpers =====
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th');

// ===== Game state =====
let state = 'title';           // title | countdown | race | finished | results
let route = ROUTES[0], routeIdx = 0, selIdx = 0;
let raceTime = 0, countdown = 0, finishedT = 0, results = null, clock = 0, shake = 0;
let racers = [], traffic = [], hazards = [], decor = [], particles = [], popups = [], finishOrder = [];
let trafficTimer = 0;
let wallet = +localStorage.getItem('tuk.wallet') || 0;
let unlocked = +localStorage.getItem('tuk.progress') || 0;   // highest unlocked route index

function makeRacer(o) {
  return Object.assign({ x: 0, z: 0, v: 0, vx: 0, shove: 0, steerVis: 0, damage: 0,
    crashT: 0, invulnT: 0, wrecked: false, finished: false, finishTime: 0,
    kickT: 0, kickSide: 1, kickCd: 0, wobble: 0, hop: 0, hopV: 0,
    potT: 0, scrapeT: 0, bumpT: 0, exhaustT: 0, kos: 0, wantX: null, targetX: 0 }, o);
}
let player = makeRacer({ name: 'YOU', isPlayer: true, paint: -1, top: BASE_TUK.topSpeed, accel: BASE_TUK.accel, x: -1.25 });

// ===== Race setup =====
function startRace(idx) {
  routeIdx = idx; route = ROUTES[idx];
  state = 'countdown'; countdown = 3.4; raceTime = 0; finishedT = 0; results = null;
  traffic = []; particles = []; popups = []; finishOrder = []; trafficTimer = 2;

  // Starting grid: two columns, the player in sixth place.
  const order = RIVALS.map((r, i) => ({ ...r, paint: i }));
  order.splice(5, 0, null);
  racers = order.map((r, i) => {
    const slot = { x: i % 2 ? -1.25 : -3.75, z: -Math.floor(i / 2) * 5 - 2 };
    if (!r) {
      player = makeRacer({ name: 'YOU', isPlayer: true, paint: -1,
        top: tukStats.topSpeed, accel: tukStats.accel, steer: tukStats.steer, steerAccel: tukStats.steerAccel,
        kerbDrag: tukStats.kerbDrag, reach: tukStats.reach, ...slot });
      return player;
    }
    const top = BASE_TUK.topSpeed * route.skill * r.skill * rand(0.98, 1.03);
    return makeRacer({ ...r, isPlayer: false, baseTop: top, top, accel: BASE_TUK.accel * rand(0.9, 1.05), ...slot, targetX: slot.x });
  });

  generateRoute();
  resetScenery();
}

function generateRoute() {
  hazards = []; decor = [];
  for (let z = 160; z < route.length - 120; z += rand(55, 110) / route.traffic) {
    const type = pick(['pothole', 'pothole', 'dog', 'barrier', 'barrier']);
    const side = Math.random() < 0.7 ? T.oursLanes : T.oncomingLanes;
    hazards.push({ type, x: pick(side) + rand(-0.6, 0.6), z, v: Math.random() });
  }
  for (let z = 350; z < route.length - 150; z += rand(380, 520)) hazards.push({ type: 'bump', x: 0, z, v: 0 });
  // Cars parked nose-to-tail along the land-side kerb, in short runs
  const parked = (THEMES[route.theme] || {}).parked || 0;
  for (let z = 200; parked && z < route.length - 150; z += rand(90, 200) / parked) {
    const n = 1 + Math.floor(Math.random() * 3);
    // Half up on the pavement, as cars park in Colombo, so they only nibble at the outer lane
    for (let i = 0; i < n; i++) hazards.push({ type: 'parked', x: -(T.roadHalf - 0.15), z: z + i * 5.2, v: Math.random() });
  }
  decor.push({ type: 'start', z: 3 }, { type: 'finish', z: route.length });
  for (let z = 260; z < route.length - 100; z += rand(220, 320)) decor.push({ type: 'banner', z, v: Math.random() });
}

// ===== Scenery =====
// Colombo street frontage, generated as the player moves. Positions are absolute z.
// game.js only decides what goes where; world3d.js decides how each kind looks.
const FACADES = ['#e8b04b', '#d9725b', '#6fb3a8', '#e6d3a3', '#8fa8c8', '#c98bb0', '#f0e2c0', '#a3c585', '#efe7d6', '#9fb8a8'];
const COLONIAL = ['#efe3c8', '#f3ead9', '#e9d7b4', '#dfe6e0', '#f0d9c4'];
const AWNINGS = ['#c0392b', '#1aa39a', '#2c6fbb', '#e67e22', '#8e44ad', '#27ae60'];
const BOARDS = ['#f6c445', '#ffffff', '#1d3557', '#b3122e', '#2a9d8f', '#f4a261'];
const WINDOWS = ['#2e3b4a', '#3d4f5c', '#4a3b35', '#33454f'];
const SHOP_NAMES = ['HOTEL', 'TEA ROOM', 'PHARMACY', 'BAKERY', 'TEXTILES', 'HARDWARE', 'JEWELLERS', 'SALOON',
  'COMMUNICATION', 'BOOKSHOP', 'කඩේ', 'බේකරිය', 'ஜவுளி', 'MOBILE REPAIR', 'RICE & CURRY', 'GROCERY', 'TAILOR'];
// Big first-floor name boards: English, Sinhala and Tamil, as on real Colombo shopfronts.
const SHOP_SIGNS = [
  { en: 'TEXTILES',  si: 'රෙදි පිළි',       ta: 'ஜவுளி' },
  { en: 'HARDWARE',  si: 'හාඩ්වෙයාර්',      ta: 'வன்பொருள்' },
  { en: 'PHARMACY',  si: 'ෆාමසිය',         ta: 'மருந்தகம்' },
  { en: 'BAKERY',    si: 'බේකරිය',         ta: 'பேக்கரி' },
  { en: 'JEWELLERS', si: 'ස්වර්ණාභරණ',      ta: 'நகை மாளிகை' },
  { en: 'HOTEL',     si: 'හෝටලය',          ta: 'உணவகம்' },
  { en: 'GROCERY',   si: 'සිල්ලර කඩය',      ta: 'மளிகைக் கடை' },
  { en: 'MOBILE',    si: 'ජංගම දුරකථන',     ta: 'கைபேசி' },
  { en: 'BOOKSHOP',  si: 'පොත් හල',         ta: 'புத்தகசாலை' },
  { en: 'TAILORS',   si: 'ටේලර්ස්',          ta: 'தையல்' },
];
const SIGN_PREFIX = ['NEW', 'SRI', 'ROYAL', 'CITY', 'LANKA', 'GOLDEN', 'NEW STAR', 'PEOPLES', 'UNITED', 'SUPER'];
let buildings = [], props = [];
const sideEnd = {}, propEnd = {}, poleEnd = {}, lastPole = {};
let lastLandmarkZ = -1e9;
const theme = () => THEMES[route.theme] || THEMES.galle;

// Real street layouts from OpenStreetMap (assets/routes/<theme>.json, made by tools/osm-profile.js).
// Each side lists the buildings along the real road: [start m, frontage m, floors (0 = unknown), kind, setback m].
// Where OSM has buildings, the game uses their frontage, kind and floors; unmapped stretches are generated.
const PROFILES = {};
(async () => {
  for (const t of Object.keys(THEMES)) {
    try { const r = await fetch(`assets/routes/${t}.json`, { cache: 'no-store' }); if (r.ok) PROFILES[t] = await r.json(); }
    catch { /* no profile: fully generated street */ }
  }
})();
// Where a game position falls on the real street. Streets shorter than the race loop, swapping sides each lap.
function realAt(z, side) {
  const p = PROFILES[route.theme];
  if (!p || !p.length) return null;
  const lap = Math.floor(z / p.length), s = z - lap * p.length;
  const list = p[((side < 0) !== (Math.abs(lap) % 2 === 1)) ? 'left' : 'right'];
  const sideKey = ((side < 0) !== (Math.abs(lap) % 2 === 1)) ? -1 : 1;
  for (const e of list) {
    if (s >= e[0] && s < e[0] + e[1]) return { entry: e, remaining: e[0] + e[1] - s };
    if (e[0] > s) return gap(e[0] - s);
  }
  return gap(p.length - s);
  // A stretch with no mapped buildings; if a mapped place of worship falls in it, put that there.
  function gap(untilNext) {
    const lm = p.landmarks.find(l => l.side === sideKey && l.s >= s && l.s < s + Math.min(untilNext, 25));
    return { entry: null, untilNext, landmark: lm ? { kind: lm.kind, floors: 0, len: 0, setback: 0 } : null };
  }
}
const REAL_KIND = { buddhist: 'temple', church: 'colonial' };
function wpick(weights) {
  let total = 0; for (const k in weights) total += weights[k];
  let r = Math.random() * total;
  for (const k in weights) { r -= weights[k]; if (r <= 0) return k; }
  return Object.keys(weights)[0];
}

// real: { kind, floors, len, setback } from the OpenStreetMap profile, or undefined for a made-up building.
function makeBuilding(side, z, real) {
  const th = theme();
  let kind = real ? (REAL_KIND[real.kind] || real.kind) : wpick(th.kinds);
  if (real && kind === 'shop' && real.floors >= 7) kind = Math.random() < 0.5 ? 'tower' : 'modern';   // mapped high-rise
  if (!real && th.landmarks && !PROFILES[route.theme] && z - lastLandmarkZ > 350 && Math.random() < 0.15) { kind = pick(th.landmarks); lastLandmarkZ = z; }
  const palette = th.colors === 'concrete' ? CONCRETE : th.colors === 'faded' ? FADED : FACADES;
  const b = { side, z, kind, v: Math.random(), color: pick(palette), awning: pick(AWNINGS), board: pick(BOARDS),
    win: pick(WINDOWS), shutter: Math.random() < 0.3, shop: pick(SHOP_NAMES), real: !!real };
  const floorsOr = (lo, hi) => (real && real.floors ? clamp(real.floors, lo, hi) : lo + Math.floor(Math.random() * (hi - lo + 1)));
  if (kind === 'shop') {
    b.floors = floorsOr(1, 6);
    Object.assign(b, { d: rand(6, 12), w: rand(5, 7), h: b.floors * 3 + 0.6,
      tank: Math.random() < 0.6, rebar: Math.random() < 0.3, balcony: Math.random() < 0.4, blade: Math.random() < 0.35,
      setback: Math.random() < 0.25 ? rand(0.6, 1.6) : 0,                 // not every frontage lines up
      sunshade: pick(['eyebrow', 'eyebrow', 'fins', 'none']),           // concrete ledges / fins over windows
      breeze: Math.random() < 0.35,                                     // panel of decorative ventilation blocks
      leanTo: Math.random() < 0.3,                                      // tin lean-to on the roof
      bigBoard: b.floors >= 3 ? Math.random() < 0.55 : Math.random() < 0.3,
      banner: Math.random() < 0.3,
      sideAd: b.floors >= 3 && Math.random() < 0.45,                    // painted advert on the end wall
      age: th.colors === 'faded' ? rand(0.5, 1) : Math.random(),
      repaint: Math.random() < 0.45 ? pick(FACADES) : null,
      vsigns: Math.min(b.floors - 1, Math.floor(Math.random() * (th.signs + 1))),   // vertical signs sticking out
      vbanner: th.signs >= 2 && Math.random() < 0.4,                    // long vertical vinyl banner
      billboard: b.floors >= 3 && Math.random() < 0.06 * th.signs + 0.04,
      ac: Math.random() < 0.75 });                                      // wall-mounted AC units
    const s = pick(SHOP_SIGNS);
    b.sign = { ...s, en: `${pick(SIGN_PREFIX)} ${s.en}` };
  } else if (kind === 'tower') {                       // apartment block behind a boundary wall
    b.floors = floorsOr(9, 20);
    Object.assign(b, { d: rand(16, 24), w: rand(12, 16), h: b.floors * 3 + 1, setback: rand(3, 6),
      color: pick(['#f2efe8', '#e9e6df', '#d9d6cf', '#efe3c8']), age: Math.random() * 0.6 });
  } else if (kind === 'house') {                       // two-storey house with a tiled roof, behind a wall and gate
    b.floors = floorsOr(1, 3);
    Object.assign(b, { d: rand(10, 14), w: rand(8, 10), h: b.floors * 3 + 0.2, setback: rand(2.5, 5),
      color: pick(FACADES), age: Math.random() });
  } else if (kind === 'construction') {                // concrete frame in green netting, blue hoarding
    b.floors = floorsOr(4, 9);
    Object.assign(b, { d: rand(14, 22), w: 10, h: b.floors * 3, setback: 2 });
  } else if (kind === 'temple') {                      // Buddhist temple: white wall, dagoba, bo tree
    Object.assign(b, { d: 18, w: 12, floors: 1, h: 4 });
  } else if (kind === 'colonial') {
    Object.assign(b, { d: rand(10, 18), w: rand(6, 8), floors: 2, h: 7.4, color: pick(COLONIAL) });
  } else if (kind === 'kade') {
    Object.assign(b, { d: rand(5, 8), w: rand(4, 5), floors: 1, h: 3.3, tin: Math.random() < 0.45, age: Math.random() });
  } else if (kind === 'modern') {
    b.floors = floorsOr(4, 20);
    Object.assign(b, { d: rand(12, 20), w: rand(8, 10), h: b.floors * 3.2 + 1, color: pick(['#b8c4cc', '#d6d9dc', '#9fb0bc', '#c9b8a6']) });
  } else if (kind === 'mosque') {
    Object.assign(b, { d: 16, w: 9, floors: 2, h: 9 });
  } else if (kind === 'kovil') {
    Object.assign(b, { d: 14, w: 9, floors: 1, h: 4.5 });
  } else {                                             // anything unknown becomes a shop-house
    return makeBuilding(side, z, real ? { ...real, kind: 'shop' } : undefined);
  }
  // Real frontage: use OSM's length (long frontages are split into a few buildings) and its setback
  if (real && real.len) b.d = clamp(real.len, 4, kind === 'tower' || kind === 'construction' || kind === 'temple' ? 30 : 18);
  if (real && kind === 'shop') b.setback = clamp((real.setback || 0) * 0.4, 0, 2.4);
  if (real && kind === 'modern') b.setback = clamp(real.setback || 0, 0, 5);
  return b;
}

function resetScenery() {
  buildings = []; props = []; lastLandmarkZ = -1e9;
  for (const s of [-1, 1]) {
    sideEnd[s] = player.z - T.camBack - 6;
    propEnd[s] = player.z - T.camBack + (s > 0 ? 5 : 0);
    poleEnd[s] = player.z - T.camBack + (s > 0 ? 12 : 0);
    lastPole[s] = null;
  }
  fillScenery();
}
function fillScenery() {
  const ahead = player.z + T.viewZ + 30, th = theme();
  for (const side of [-1, 1]) {
    const sea = th.seaSide === side;
    let guard = 0;                                   // belt and braces: never spin forever on odd data
    while (sideEnd[side] < ahead && guard++ < 400) {
      if (sea) { sideEnd[side] = ahead; break; }
      const real = realAt(sideEnd[side], side);
      if (real && real.entry) {
        // A building that's really there, per OpenStreetMap
        // (always step at least a little: near a lap boundary these can be ~1e-13 and would never advance)
        if (real.remaining < 3) { sideEnd[side] += Math.max(real.remaining, 0.05); continue; }
        const [, , floors, kind, setback] = real.entry;
        const b = makeBuilding(side, sideEnd[side], { kind, floors, len: real.remaining, setback });
        buildings.push(b);
        sideEnd[side] += b.d;
        continue;
      }
      // Unmapped stretch: a mapped temple/mosque if one stands here, else make one up,
      // stopping short of the next mapped building
      const b = makeBuilding(side, sideEnd[side], real && real.landmark ? real.landmark : undefined);
      if (real && real.untilNext < 4) { sideEnd[side] += Math.max(real.untilNext, 0.05); continue; }
      if (real) b.d = Math.min(b.d, real.untilNext - 0.2);
      buildings.push(b);
      // Mostly wall-to-wall, with the odd alley or empty plot showing a bare side wall
      const gap = b.kind === 'kade' ? rand(0.5, 3) : Math.random() < 0.15 ? rand(2, 4) : rand(0, 0.6);
      sideEnd[side] += b.d + gap;
    }
    // Concrete poles at regular spacing so their wires join up
    while (poleEnd[side] < ahead) {
      const p = { side, z: poleEnd[side], type: 'pole', v: Math.random(), cross: Math.random() < 0.3, next: null };
      if (lastPole[side]) lastPole[side].next = p.z;
      lastPole[side] = p; props.push(p);
      poleEnd[side] += rand(24, 34);
    }
    while (propEnd[side] < ahead) {
      const z = propEnd[side];
      const weights = sea ? { palm: 3, lamp: 1 } : th.props;
      const type = wpick(Object.fromEntries(Object.entries(weights).filter(([k]) => k !== 'pole')));
      const f = PROP_FOOT[type];
      const clash = props.some(p => p.side === side && Math.abs(p.z - z) < f.hd + PROP_FOOT[p.type].hd + 0.5);
      if (!clash) props.push({ side, z, type, v: Math.random() });
      propEnd[side] += type === 'halt' || type === 'stall' ? rand(10, 18) : rand(8, 16);
    }
  }
  const behind = player.z - T.camBack - 2;
  buildings = buildings.filter(b => b.z + b.d > behind);
  props = props.filter(p => p.z > behind - 40);       // poles stay a little longer so wires don't vanish
}
resetScenery();

// ===== Traffic =====
function updateTraffic(dt) {
  trafficTimer -= dt;
  if (state === 'race' && trafficTimer <= 0) {
    trafficTimer = rand(0.5, 1.3) / route.traffic;
    spawnVehicle();
  }
  for (const c of traffic) {
    const vt = VEHICLES[c.type], dir = c.oncoming ? -1 : 1;
    // Keep a gap to the vehicle in front; move over for a blocked lane if the other lane is free.
    let target = c.v0;
    for (const o of traffic) {
      if (o === c || o.oncoming !== c.oncoming || Math.abs(o.x - c.x) > 1.6) continue;
      const gap = dir > 0 ? o.z - (c.z + vt.d) : c.z - (o.z + VEHICLES[o.type].d);
      if (gap > 0 && gap < 14) target = Math.min(target, Math.abs(o.v) * (gap < 6 ? 0.8 : 1));
    }
    // A barrier or dog ahead: change lanes if the other one is free, otherwise slow and edge round it.
    let dodge = 0;
    for (const h of hazards) {
      if (h.type === 'bump' || h.type === 'pothole' || h.gone) continue;
      const hw = HAZARDS[h.type].w / 2;
      if (Math.abs(h.x - c.lane) > hw + vt.w / 2) continue;
      const gap = dir > 0 ? h.z - (c.z + vt.d) : c.z - (h.z + HAZARDS[h.type].d);
      if (gap < -vt.d || gap > 25) continue;
      const lanes = c.oncoming ? T.oncomingLanes : T.oursLanes;
      const other = lanes.find(l => Math.abs(l - c.lane) > 1);
      if (gap > 4 && laneClear(other, c)) { c.lane = other; break; }
      dodge = Math.sign(c.lane - h.x || 1) * (hw + vt.w / 2 - Math.abs(h.x - c.lane) + 0.2);
      target = Math.min(target, 5);
    }
    const v = Math.abs(c.v);
    c.v = dir * (v + clamp(target - v, -10 * dt, 4 * dt));
    c.x += clamp(c.lane + dodge - c.x, -2 * dt, 2 * dt);
    c.z += c.v * dt;
  }
  traffic = traffic.filter(c => c.z > player.z - 40 && c.z < player.z + 260);
}
function laneClear(lane, self) {
  return !traffic.some(o => o !== self && Math.abs(o.x - lane) < 1.6 && Math.abs(o.z - self.z) < 16);
}
function spawnVehicle() {
  const oncoming = Math.random() < route.oncoming * 0.45;
  const type = pick(TRAFFIC_MIX), vt = VEHICLES[type];
  const lane = pick(oncoming ? T.oncomingLanes : T.oursLanes);
  const z = player.z + rand(150, 190);
  if (z > route.length + 60) return;
  if (traffic.some(o => Math.abs(o.x - lane) < 1.6 && Math.abs(o.z - z) < 18)) return;
  const sp = rand(vt.speed[0], vt.speed[1]);
  traffic.push({ type, lane, x: lane + rand(-0.2, 0.2), z, v: oncoming ? -sp : sp, v0: sp, oncoming, paint: Math.random() });
}

// ===== Racer physics =====
function updateRacer(r, dt, ctl) {
  r.kickCd -= dt; r.invulnT -= dt; r.potT -= dt; r.scrapeT -= dt; r.bumpT -= dt;
  r.wobble = Math.max(0, r.wobble - dt);
  if (r.hop > 0 || r.hopV > 0) { r.hopV -= 30 * dt; r.hop = Math.max(0, r.hop + r.hopV * dt); if (r.hop === 0) r.hopV = 0; }

  if (r.wrecked || r.crashT > 0) {
    r.v = Math.max(0, r.v - 20 * dt);
    r.z += r.v * dt;
    if (!r.wrecked) { r.crashT -= dt; if (r.crashT <= 0) respawn(r); }
    return;
  }
  if (ctl.throttle) r.v += r.accel * (1 - r.v / r.top) * dt;
  if (ctl.brake) r.v -= T.brake * dt;
  r.v -= T.drag * dt;
  if (Math.abs(r.x) > T.roadHalf - 0.3) r.v -= (r.kerbDrag ?? T.kerbDrag) * dt;   // bumping along the pavement
  r.v = clamp(r.v, 0, r.top * 1.05);

  // Steering has momentum: sideways speed builds up and dies away instead of switching instantly.
  // Countersteering or letting go settles faster than turning in, so it stays responsive.
  // (The player's tyre upgrades raise steer and steerAccel.)
  const steerMax = r.steer ?? T.steer, steerAccel = r.steerAccel ?? T.steerAccel;
  const targetVx = ctl.steer * steerMax * clamp(r.v / 8, 0.3, 1);
  const settling = targetVx === 0 || Math.sign(targetVx) !== Math.sign(r.vx);
  const rate = settling ? T.steerRelease * steerAccel / T.steerAccel : steerAccel;
  r.vx += clamp(targetVx - r.vx, -rate * dt, rate * dt);
  r.steerVis = r.vx / T.steer;
  r.x += (r.vx + r.shove) * dt;
  r.shove *= Math.exp(-5 * dt);
  const lim = T.kerb - 0.9;
  if (Math.abs(r.x) > lim) { r.x = Math.sign(r.x) * lim; r.vx = 0; }
  r.z += r.v * dt;

  if (r.kickT > 0) {
    const prev = r.kickT;
    r.kickT += dt;
    if (prev < T.kickHitAt && r.kickT >= T.kickHitAt) resolveKick(r);
    if (r.kickT >= T.kickTime) r.kickT = 0;
  }
}

function startKick(r, side) {
  if (r.kickCd > 0 || r.kickT > 0 || r.crashT > 0 || r.wrecked) return;
  r.kickT = 1e-6; r.kickSide = side; r.kickCd = r.isPlayer ? T.kickCooldown : T.aiKickCooldown;
  sfx('whoosh', r.z);
}

function resolveKick(r) {
  let target = null, bestDx = Infinity;
  for (const t of racers) {
    if (t === r || t.crashT > 0 || t.wrecked) continue;
    const dz = t.z - r.z, dx = (t.x - r.x) * r.kickSide;
    if (Math.abs(dz) < 1.8 && dx > 0.6 && dx < (r.reach ?? T.kickReach) && dx < bestDx) { target = t; bestDx = dx; }
  }
  if (!target) return;
  const dmg = (r.isPlayer ? rand(16, 22) * tukStats.kick : rand(5, 8)) / (target.isPlayer ? tukStats.armour : 1);
  target.shove += r.kickSide * 4.5;
  target.v *= 0.92;
  target.wobble = 0.5;
  burst(r.x + r.kickSide * bestDx * 0.6, 1.0, r.z + 1, 8, 'spark');
  popup(pick(['WHAM!', 'THWACK!', 'BAM!', 'OOF!']), target.x, 2.6, target.z + 1, r.isPlayer ? '#f6c445' : '#ff6b5b');
  if (r.isPlayer || target.isPlayer) shake = Math.max(shake, 0.15);
  sfx('hit', r.z);
  if (target.damage + dmg >= 100) { target.damage += dmg; wreck(target, r); } else target.damage += dmg;
}

// All damage goes through here so a tuk is always wrecked once it reaches 100.
// The player's steel panels (armour) divide everything that isn't a kick (kicks apply it themselves).
const armourOf = r => (r.isPlayer ? tukStats.armour : 1);
function hurt(r, dmg) {
  if (r.wrecked) return;
  r.damage += dmg / armourOf(r);
  if (r.damage >= 100) wreck(r, null);
}

function crash(r, dmg) {
  r.crashT = T.crashTime; r.kickT = 0;
  r.damage += dmg / armourOf(r);
  burst(r.x, 0.8, r.z + 1.2, 16, 'debris');
  burst(r.x, 0.3, r.z + 1.2, 8, 'dust');
  sfx('crash', r.z);
  if (r.isPlayer) { shake = 0.4; popup('CRASH!', r.x, 2.8, r.z + 1, '#ff6b5b', 1.4); }
  if (r.damage >= 100) wreck(r, null);
}

function wreck(r, by) {
  if (r.wrecked) return;
  r.wrecked = true; r.crashT = 0; r.kickT = 0;
  burst(r.x, 0.8, r.z + 1.2, 24, 'debris');
  sfx('wreck', r.z);
  if (r.isPlayer) { shake = 0.5; popup('WRECKED!', r.x, 3, r.z + 1, '#ff6b5b', 1.6); endRaceForPlayer(); }
  else popup(`${r.name.toUpperCase()} IS OUT!`, r.x, 3, r.z + 1, '#ffffff', 1.1);
  if (by && by.isPlayer) { by.kos++; popup(`KNOCKOUT +Rs ${KO_BONUS}`, by.x, 3.6, by.z + 3, '#f6c445', 1.1); }
}

// After a crash the driver sets the tuk back on its wheels in a clear spot on our side.
function respawn(r) {
  r.v = 0; r.vx = 0; r.shove = 0; r.invulnT = T.invulnTime;
  const spots = [r.x, ...T.oursLanes, -2.5, -4.3].map(x => clamp(x, -4.3, -0.8));
  r.x = spots.find(x => !traffic.some(c => Math.abs(c.x - x) < VEHICLES[c.type].w / 2 + 1 &&
    c.z < r.z + 30 && c.z + VEHICLES[c.type].d > r.z - 15)) ?? -4.3;
}

// ===== Rival AI =====
const AI_XS = [-4.3, -3.2, -2.1, -1.0, 0.1, 1.2, 2.3, 3.4, 4.3];
function aiRival(r, dt) {
  if (r.wrecked || r.crashT > 0) return { throttle: false, brake: false, steer: 0 };
  // Rubber band: rivals far behind the player push harder, rivals far ahead ease off a little.
  r.top = r.baseTop * (1 + clamp((player.z - r.z) / 350, -0.1, 0.12));

  // Pick up a fight with the player now and then.
  const pdz = player.z - r.z, pdx = player.x - r.x;
  const fightable = !player.wrecked && player.crashT <= 0 && !player.finished && state === 'race';
  r.wantX = fightable && Math.abs(pdz) < 18 && r.aggro > 0.45 ? player.x - Math.sign(pdx || 1) * 1.7 : null;

  const L = 24 + r.v * 1.6;          // steering has momentum, so look a little further ahead
  let bestX = r.targetX, bestCost = Infinity;
  for (const cx of AI_XS) {
    let cost = Math.abs(cx - r.x) * 0.25 + (cx > 0 ? 1.2 : 0);
    if (r.wantX !== null) cost += Math.abs(cx - r.wantX) * 0.5;
    for (const c of traffic) {
      const vt = VEHICLES[c.type];
      if (Math.abs(cx - c.x) > vt.w / 2 + 1.0) continue;
      const dz = c.z - (r.z + T.tukD);
      if (dz < -vt.d || dz > L * 1.5) continue;
      const ttc = Math.max(0, dz) / Math.max(1, r.v - c.v);
      if (ttc < 4.2) cost += 12 * (1 - ttc / 4.2) + (c.oncoming ? 8 : 0);
    }
    for (const h of hazards) {
      if (h.type === 'bump' || h.gone || Math.abs(cx - h.x) > HAZARDS[h.type].w / 2 + 0.9) continue;
      const dz = h.z - r.z;
      if (dz > -1 && dz < L) cost += (h.type === 'pothole' ? 3 : 10) * (1 - dz / L);
    }
    for (const o of racers) {
      if (o === r || o.wrecked || Math.abs(cx - o.x) > 1.5) continue;
      const dz = o.z - r.z;
      if (dz > 0 && dz < 8 && o.v < r.v) cost += 3;
    }
    if (cost < bestCost) { bestCost = cost; bestX = cx; }
  }
  r.targetX = bestX;

  let brake = false;
  for (const c of traffic) {
    if (c.oncoming || Math.abs(c.x - r.x) > VEHICLES[c.type].w / 2 + 0.8) continue;
    const gap = c.z - (r.z + T.tukD);
    if (gap > 0 && gap < 7 && c.v < r.v) brake = true;
  }

  // Kick whoever is alongside: mostly the player, sometimes each other.
  if (r.kickCd <= 0) {
    for (const t of racers) {
      if (t === r || t.crashT > 0 || t.wrecked) continue;
      const dz = t.z - r.z, dx = t.x - r.x;
      if (Math.abs(dz) < 1.4 && Math.abs(dx) > 0.8 && Math.abs(dx) < 2.5 &&
          Math.random() < r.aggro * dt * (t.isPlayer ? 1.2 : 0.2)) { startKick(r, Math.sign(dx)); break; }
    }
  }
  // Steer towards the chosen line, easing off early because the tuk keeps drifting sideways.
  return { throttle: !r.finished, brake, steer: clamp((bestX - r.x) / 1.0 - r.vx * 0.22, -1, 1) };
}

// ===== Collisions =====
function collideRacer(r) {
  if (r.wrecked || r.crashT > 0) return;
  const x0 = r.x - T.tukHalf, x1 = r.x + T.tukHalf, z0 = r.z, z1 = r.z + T.tukD;

  if (r.invulnT <= 0) {
    for (const c of traffic) {
      const vt = VEHICLES[c.type];
      if (x1 < c.x - vt.w / 2 || x0 > c.x + vt.w / 2 || z1 < c.z || z0 > c.z + vt.d) continue;
      const xOverlap = (T.tukHalf + vt.w / 2) - Math.abs(r.x - c.x);
      const ahead = r.z + T.tukD / 2 > c.z + vt.d / 2;
      if (xOverlap < 0.5) {                                   // side scrape
        r.shove = Math.sign(r.x - c.x) * 4;
        if (r.scrapeT <= 0) { hurt(r, 3); r.v *= 0.95; r.scrapeT = 0.4; burst(r.x - Math.sign(r.x - c.x) * 0.7, 0.6, r.z + 1.2, 5, 'spark'); }
      } else if (ahead && !c.oncoming) {                       // traffic runs into our back
        c.v = Math.min(c.v, r.v); c.z = r.z - vt.d - 0.05;
      } else {
        const relV = r.v - c.v;
        if (relV > 7 || c.oncoming) { crash(r, clamp(relV * 0.6, 6, 18)); return; }
        r.v = Math.max(0, c.v - 1); r.z = c.z - T.tukD - 0.05;
        if (r.scrapeT <= 0) { hurt(r, 2); r.scrapeT = 0.4; }
      }
    }
    for (const h of hazards) {
      if (h.gone) continue;
      const hw = HAZARDS[h.type].w / 2;
      if (x1 < h.x - hw || x0 > h.x + hw || z1 < h.z || z0 > h.z + HAZARDS[h.type].d) continue;
      if (h.type === 'pothole') {
        if (r.potT <= 0) {
          const su = r.isPlayer ? tukStats.suspension : 1;        // heavy-duty springs soak it up
          hurt(r, 3 * su); r.v *= 1 - 0.15 * su; r.potT = 0.6; r.hopV = 3 * su;
          burst(r.x, 0.1, r.z + 1, 6, 'dust'); sfx('thud', r.z); if (r.isPlayer) shake = Math.max(shake, 0.15 * su);
        }
      } else if (h.type === 'bump') {
        if (r.bumpT <= 0 && r.v > 15) {
          const su = r.isPlayer ? tukStats.suspension : 1;
          r.hopV = 6 * (0.4 + 0.6 * su); r.v *= 1 - 0.07 * su; r.bumpT = 0.6; sfx('thud', r.z);
          if (r.isPlayer) shake = Math.max(shake, 0.12 * su);
        }
      } else {
        if (h.type !== 'parked') { h.gone = true; h.goneT = 0; h.fleeDir = Math.sign(h.x - r.x) || 1; }
        else r.x += Math.sign(r.x - h.x || 1) * 0.6;          // bounce off a parked car
        crash(r, h.type === 'dog' ? 8 : 10);
        return;
      }
    }
    if (Math.abs(r.x) + T.tukHalf > 5.5) {                       // poles, stalls and carts on the kerb
      for (const p of props) {
        const f = PROP_FOOT[p.type];
        if (Math.sign(p.side) !== Math.sign(r.x) || Math.abs(r.x) + T.tukHalf < f.x - f.hw) continue;
        if (p.z + f.hd > z0 && p.z - f.hd < z1) { crash(r, 10); r.x -= Math.sign(r.x) * 0.8; return; }
      }
    }
  }

  for (const o of racers) {
    if (o === r || o.wrecked || o.crashT > 0) continue;
    const dx = o.x - r.x, dz = o.z - r.z;
    if (Math.abs(dx) > T.tukHalf * 2 || Math.abs(dz) > T.tukD) continue;
    if (Math.abs(dz) < 1.6) {                                  // side by side: push apart
      r.shove -= Math.sign(dx || 1) * 2.5; o.shove += Math.sign(dx || 1) * 2.5;
      if (r.scrapeT <= 0) { hurt(r, 1); r.scrapeT = 0.4; }
    } else if (dz > 0) {                                       // tucked in behind
      r.v = Math.min(r.v, o.v); r.z = o.z - T.tukD - 0.02;
    }
  }
}

// ===== Particles and pop-up text =====
function burst(x, y, z, n, kind) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = kind === 'debris' ? rand(2, 6) : kind === 'spark' ? rand(1.5, 4) : rand(0.6, 1.8);
    particles.push({ x, y, z, kind,
      vx: Math.cos(a) * spd, vy: kind === 'dust' ? rand(0.2, 1) : rand(1, 4), vz: Math.sin(a) * spd * 0.5,
      g: kind === 'debris' ? 12 : kind === 'spark' ? 6 : 0,
      life: kind === 'debris' ? rand(0.6, 1.1) : rand(0.3, 0.6), max: 0.6,
      size: kind === 'debris' ? rand(0.08, 0.16) : kind === 'spark' ? 0.08 : rand(0.15, 0.3),
      color: kind === 'debris' ? pick(['#b3122e', '#f6c445', '#20262b', '#1aa39a']) : null });
  }
}
function popup(text, x, y, z, color, size = 1) { popups.push({ text, x, y, z, color, size, life: 1.1 }); }

function updateEffects(dt) {
  for (const q of particles) {
    q.life -= dt; q.vy -= q.g * dt;
    q.x += q.vx * dt; q.y = Math.max(0, q.y + q.vy * dt); q.z += q.vz * dt;
    if (q.kind === 'smoke' || q.kind === 'dust') q.size += dt * 0.6;
  }
  particles = particles.filter(q => q.life > 0 && q.z > player.z - T.camBack);
  for (const p of popups) { p.life -= dt; p.y += dt * 1.2; }
  popups = popups.filter(p => p.life > 0);
  for (const h of hazards) if (h.gone) h.goneT += dt;

  // Two-stroke smoke from every tuk near the camera; black smoke from wrecks.
  for (const r of racers) {
    if (Math.abs(r.z - player.z) > 60) continue;
    r.exhaustT -= dt;
    if (r.exhaustT > 0) continue;
    r.exhaustT = r.wrecked ? 0.12 : 0.06;
    particles.push({ kind: r.wrecked ? 'wreck' : 'smoke', x: r.x + 0.5, y: 0.28 + r.hop, z: r.z - 0.05,
      vx: rand(0.2, 0.7), vy: rand(0.3, r.wrecked ? 1.6 : 0.9), vz: rand(-0.4, 0.2), g: 0,
      life: r.wrecked ? 1.2 : 0.55, max: r.wrecked ? 1.2 : 0.55, size: 0.12 });
  }
}

// ===== Standings and results =====
function standings() {
  const done = finishOrder.slice();
  const running = racers.filter(r => !r.finished && !r.wrecked).sort((a, b) => b.z - a.z);
  const out = racers.filter(r => r.wrecked && !r.finished);
  return [...done, ...running, ...out];
}
const positionOf = r => standings().indexOf(r) + 1;

function endRaceForPlayer() {
  if (state !== 'race') return;
  state = 'finished'; finishedT = 0;
}

function buildResults() {
  const table = standings();
  const pos = table.indexOf(player) + 1;
  const dnf = player.wrecked;
  const prize = dnf ? 0 : PRIZES[pos - 1] || 0;
  const ko = player.kos * KO_BONUS;
  const repair = Math.round(player.damage * 4) + (dnf ? 250 : 0);
  const net = prize + ko - repair;
  wallet = Math.max(0, wallet + net);
  localStorage.setItem('tuk.wallet', wallet);
  const qualified = !dnf && pos <= 3;
  if (qualified && routeIdx + 1 > unlocked && routeIdx + 1 < ROUTES.length) {
    unlocked = routeIdx + 1; localStorage.setItem('tuk.progress', unlocked);
  }
  const bestKey = `tuk.bestTime.${routeIdx}`;
  const prevBest = +localStorage.getItem(bestKey) || 0;
  const newBest = !dnf && (prevBest === 0 || player.finishTime < prevBest);
  if (newBest) localStorage.setItem(bestKey, player.finishTime.toFixed(2));
  results = {
    pos, dnf, prize, ko, repair, net, qualified, newBest,
    champion: qualified && pos === 1 && routeIdx === ROUTES.length - 1,
    rows: table.map((r, i) => ({ name: r.name, isPlayer: r.isPlayer, pos: i + 1, paint: r.paint,
      time: r.finished ? r.finishTime : null, out: r.wrecked })),
  };
  selIdx = qualified ? Math.min(routeIdx + 1, unlocked) : routeIdx;
}

// ===== Garage screen =====
let garageSel = 0;
const garageFx = { flash: 0, nope: 0, idx: -1, msg: '' };
function openGarage() { state = 'garage'; garageFx.msg = ''; showCredits = false; }
function buyUpgrade(i) {
  const u = UPGRADES[i], lvl = levelOf(u.id);
  if (lvl >= MAX_LEVEL) { garageFx.nope = 0.4; garageFx.idx = i; garageFx.msg = `${u.name} is fully upgraded`; garageFx.good = false; sfx('nope'); return; }
  const cost = u.costs[lvl];
  if (wallet < cost) { garageFx.nope = 0.4; garageFx.idx = i; garageFx.msg = `Need Rs ${cost - wallet} more — win some races!`; garageFx.good = false; sfx('nope'); return; }
  wallet -= cost; localStorage.setItem('tuk.wallet', wallet);
  upgradeLevels[u.id] = lvl + 1; localStorage.setItem('tuk.upgrades', JSON.stringify(upgradeLevels));
  applyUpgrades();
  garageFx.flash = 0.7; garageFx.idx = i; garageFx.msg = `${u.name} → level ${lvl + 1}`; garageFx.good = true;
  sfx('buy');
  player = makeRacer({ name: 'YOU', isPlayer: true, paint: -1, x: player.x, z: player.z });   // rebuild with the new parts
}
// Card positions on the 1280×720 screen, shared by the drawing code and the mouse
function garageLayout() {
  const w = 300, h = 140, gap = 18, x0 = W - 2 * w - gap - 36, y0 = 118;
  return {
    cards: UPGRADES.map((_, i) => ({ x: x0 + (i % 2) * (w + gap), y: y0 + Math.floor(i / 2) * (h + gap), w, h })),
    back: { x: 36, y: H - 76, w: 170, h: 46 },
  };
}
function stageXY(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}
const inRect = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
canvas.addEventListener('mousemove', e => {
  if (state !== 'garage') { canvas.style.cursor = ''; return; }
  const p = stageXY(e), L = garageLayout();
  const i = L.cards.findIndex(c => inRect(p, c));
  if (i >= 0) garageSel = i;
  canvas.style.cursor = i >= 0 || inRect(p, L.back) ? 'pointer' : '';
});
canvas.addEventListener('click', e => {
  if (state !== 'garage') return;
  const p = stageXY(e), L = garageLayout();
  const i = L.cards.findIndex(c => inRect(p, c));
  if (i >= 0) buyUpgrade(i);
  else if (inRect(p, L.back)) state = 'title';
});

// ===== Update =====
function step(dt) {
  clock += dt;
  shake = Math.max(0, shake - dt);

  if (state === 'title') {
    player.z += 12 * dt;                               // cruise along behind the menu
    fillScenery();
    updateEffects(dt);
    if (pressed.left) selIdx = Math.max(0, selIdx - 1);
    if (pressed.right) selIdx = Math.min(unlocked, selIdx + 1);
    if (pressed.ok) startRace(selIdx);
    else if (pressed.garage) openGarage();
  } else if (state === 'results') {
    updateEffects(dt);
    if (pressed.ok || pressed.garage) {
      state = 'title';
      player = makeRacer({ name: 'YOU', isPlayer: true, paint: -1, x: -1.25, z: player.z });
      racers = []; traffic = []; hazards = []; decor = []; popups = [];
      if (pressed.garage) openGarage();
    }
  } else if (state === 'garage') {
    updateEffects(dt);
    garageFx.flash = Math.max(0, garageFx.flash - dt); garageFx.nope = Math.max(0, garageFx.nope - dt);
    const col = garageSel % 2, row = Math.floor(garageSel / 2), rows = Math.ceil(UPGRADES.length / 2);
    if (pressed.left || pressed.right) garageSel = row * 2 + (1 - col);
    if (pressed.gas) garageSel = Math.max(0, row - 1) * 2 + col;
    if (pressed.brake) garageSel = Math.min(rows - 1, row + 1) * 2 + col;
    garageSel = Math.min(garageSel, UPGRADES.length - 1);
    if (pressed.ok) buyUpgrade(garageSel);
    if (pressed.back || pressed.garage) state = 'title';
  } else if (state === 'countdown') {
    const before = Math.ceil(countdown - 0.4);
    countdown -= dt;
    updateEffects(dt);
    const now = Math.ceil(countdown - 0.4);
    if (now !== before && now >= 1 && now <= 3) sfx('beep');
    if (countdown <= 0) { state = 'race'; sfx('go'); }
  } else {
    raceTime += state === 'race' ? dt : 0;
    if (state === 'finished') {
      finishedT += dt;
      if (finishedT > 2.5) { buildResults(); state = 'results'; }
    }
    const ctl = state === 'race'
      ? { throttle: !!held.gas, brake: !!held.brake, steer: (held.right ? 1 : 0) - (held.left ? 1 : 0) }
      : { throttle: false, brake: player.v > 8, steer: 0 };
    if (state === 'race') {
      if (pressed.kickL) startKick(player, -1);
      if (pressed.kickR) startKick(player, 1);
    }
    for (const r of racers) updateRacer(r, dt, r.isPlayer ? ctl : aiRival(r, dt));
    updateTraffic(dt);
    for (const r of racers) collideRacer(r);

    for (const r of racers) {
      if (!r.finished && !r.wrecked && r.z >= route.length) {
        r.finished = true; r.finishTime = raceTime; finishOrder.push(r);
        if (r.isPlayer) { popup(`${ordinal(finishOrder.length)}!`, r.x, 3, r.z + 4, '#f6c445', 1.8); sfx('finish'); endRaceForPlayer(); }
      }
    }
    fillScenery();
    updateEffects(dt);
  }
  clearEdges();
}

// ===== Loop =====
const STEP = 1 / 120;
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (paused) clearEdges();
  else {
    acc += dt;
    while (acc >= STEP) { step(STEP); acc -= STEP; }
  }
  if (window.render3d) window.render3d();   // set by world3d.js once three.js has loaded
  else if (typeof render === 'function') render();   // until then, the 2D renderer keeps the screen alive
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
