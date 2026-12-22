// Makes the game's sounds as 16-bit WAV files for Defold, and the sound components that play them.
//   game/assets/sfx     our own, made in code here (engine, horns, countdown...). In Git.
//   game/assets/packs   cut from the downloaded packs in third_party/. Not in Git: their licences don't allow sharing
//                       the files. Without the downloads, sounds made in code take their place.
// tools/bob.sh runs it before every build. To run it by hand: node tools/sounds.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OWN = path.join(ROOT, 'game/assets/sfx'), PACK = path.join(ROOT, 'game/assets/packs');
const COZY = path.join(ROOT, 'third_party/cozy-vehicles-sfx/cozy-vehicles-sfx'), DRIVE = path.join(ROOT, 'third_party/drive-destroy-sfx-lite/Drive-Destroy-SFX-Lite');
const RATE = 32000;
const write = (f, body) => { body = Buffer.from(body); if (fs.existsSync(f) && fs.readFileSync(f).equals(body)) return; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };

// ----- Working with samples (arrays of numbers from -1 to 1) -----
let seed = 1;
const rnd = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };
const silence = secs => new Float64Array(Math.round(secs * RATE));
function add(out, x, at = 0, gain = 1) { const o = Math.round(at * RATE); for (let i = 0; i < x.length && o + i < out.length; i++) out[o + i] += x[i] * gain; return out; }
const env = (i, a, dec) => { const t = i / RATE; return t < a ? t / a : Math.exp(-5 * (t - a) / dec); };
function tone(shape, f0, f1, dur) {
  const out = silence(dur * 1.1); let p = 0;
  for (let i = 0; i < out.length; i++) {
    p += f0 * (f1 / f0) ** Math.min(1, i / RATE / dur) / RATE;
    const c = p % 1, w = 2 * Math.PI * p;
    // Soft square and saw, so they don't ring
    out[i] = env(i, 0.005, dur) * (shape === 'sine' ? Math.sin(w) : shape === 'triangle' ? 1 - 4 * Math.abs(c - 0.5) : shape === 'square' ? Math.sin(w) + Math.sin(3 * w) / 3 + Math.sin(5 * w) / 5 + Math.sin(7 * w) / 9 : Math.sin(w) + Math.sin(2 * w) / 2 + Math.sin(3 * w) / 3 + Math.sin(4 * w) / 4);
  }
  return out;
}
// Two-pole filter; freq may be a function of time. wrap runs it round twice so a loop joins up.
function filter(x, type, freq, q = 0.7, wrap = false) {
  const out = new Float64Array(x.length); let lo = 0, band = 0;
  for (let lap = wrap ? 0 : 1; lap < 2; lap++) for (let i = 0; i < x.length; i++) {
    const g = Math.tan(Math.PI * Math.min(0.45, (typeof freq === 'function' ? freq(i / RATE) : freq) / RATE)), k = 1 / q, a = 1 / (1 + g * (g + k));
    const hi = (x[i] - lo * 1 - (g + k) * band) * a, b = g * hi + band, l = g * b + lo;
    band = g * hi + b; lo = g * b + l;
    out[i] = type === 'low' ? l : type === 'high' ? hi : b * k;
  }
  return out;
}
const noise = secs => silence(secs).map(() => rnd() * 2 - 1);
const hiss = (type, f0, f1, q, dur) => filter(noise(dur * 1.1), type, t => f0 * (f1 / f0) ** Math.min(1, t / dur), q).map((v, i) => v * env(i, 0.005, dur));
const mix = (secs, ...parts) => parts.reduce((o, [x, at, g]) => add(o, x, at, g), silence(secs));
// Even loudness: the loudest tenth of a second reaches `level`, with peaks rounded off
function level(x, to = 0.22) {
  const n = Math.min(x.length, RATE / 10); let sum = 0, best = 0;
  for (let i = 0; i < x.length; i++) { sum += x[i] ** 2; if (i >= n) sum -= x[i - n] ** 2; best = Math.max(best, sum); }
  const g = to / Math.sqrt(best / n || 1);
  return x.map(v => { v *= g; const a = Math.abs(v); return a < 0.6 ? v : Math.sign(v) * (0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35)); });
}
const fade = (x, secs) => x.map((v, i) => v * Math.min(1, (x.length - i) / (secs * RATE)));
function wav(x) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return b;
}
// Reads 16 or 24 bit, mixes to mono and resamples
function read(file) {
  const b = fs.readFileSync(file); let fmt, data;
  for (let o = 12; o + 8 <= b.length;) { const id = b.toString('latin1', o, o + 4), n = b.readUInt32LE(o + 4); if (id === 'fmt ') fmt = { ch: b.readUInt16LE(o + 10), rate: b.readUInt32LE(o + 12), bits: b.readUInt16LE(o + 22) }; if (id === 'data') data = b.subarray(o + 8, o + 8 + n); o += 8 + n + n % 2; }
  const w = fmt.bits / 8, n = Math.floor(data.length / w / fmt.ch), x = new Float64Array(n);
  for (let i = 0; i < n; i++) for (let c = 0; c < fmt.ch; c++) x[i] += data.readIntLE((i * fmt.ch + c) * w, w) / 2 ** (fmt.bits - 1) / fmt.ch;
  const step = fmt.rate / RATE, out = new Float64Array(Math.floor(n / step)), R = 16, cut = Math.min(1, 1 / step) * 0.95;
  for (let i = 0; i < out.length; i++) { const at = i * step; let v = 0; for (let k = Math.ceil(at - R); k <= at + R; k++) if (k >= 0 && k < n) { const d = at - k, s = d * cut * Math.PI; v += x[k] * cut * (s ? Math.sin(s) / s : 1) * (0.5 + 0.5 * Math.cos(Math.PI * d / R)); } out[i] = v; }
  return out;
}

// ----- The two-stroke engine -----
// One puff per turn: a sharp exhaust pop ringing in the silencer, never quite the same twice, with a rattle on top.
// Three loops at different revs; the game crossfades them and changes their speed (see game/render/audio.lua).
function engine(hz, beats, rough, bright) {
  const n = Math.round(RATE * beats / hz), x = new Float64Array(n);
  for (let k = 0; k < beats; k++) {
    const size = 1 - rough * rnd() * (k % 4 === 3 ? 1.6 : 0.5), at = k * n / beats + (rnd() - 0.5) * rough * 0.06 * n / beats;
    for (let i = 0; i < RATE * 0.03; i++) {
      const t = i / RATE, j = ((Math.floor(at) + i) % n + n) % n;
      x[j] += size * (Math.exp(-t * 260) * Math.sin(2 * Math.PI * 165 * t) * 1.2 + Math.exp(-t * 420) * Math.sin(2 * Math.PI * 430 * t) * 0.7 + Math.exp(-t * 700) * Math.sin(2 * Math.PI * 1150 * t) * bright + Math.exp(-t * 900) * (rnd() * 2 - 1) * bright * 0.8);
    }
  }
  return level(filter(filter(x, 'low', 3800, 0.7, true), 'high', 70, 0.7, true), 0.2);
}
// Busy street: a low rumble that swells and fades over the loop
function streetHum(secs) {
  const x = filter(noise(secs), 'low', 380, 0.7, true), y = filter(noise(secs), 'band', 900, 0.8, true);
  return level(x.map((v, i) => { const a = i / x.length * 2 * Math.PI; return v * (1 + 0.35 * Math.sin(2 * a)) + y[i] * 0.12 * (1 + 0.8 * Math.sin(3 * a + 1)); }), 0.12);
}
// A small cheap horn: two notes with a nasal edge
const horn = (a, b, dur) => { const x = silence(dur); for (let i = 0; i < x.length; i++) { const t = i / RATE; let v = 0; for (const f of [a, b]) for (let h = 1; h < 9; h++) v += Math.sin(2 * Math.PI * f * h * t) * (h === 3 || h === 4 ? 0.9 : 1 / h); x[i] = v * Math.min(1, t / 0.012, (dur - t) / 0.03); } return level(x, 0.2); };
const beepBeep = (a, b) => mix(0.42, [horn(a, b, 0.13), 0, 1], [horn(a, b, 0.2), 0.2, 1]);

const own = {
  engine_idle: engine(26, 26, 0.55, 0.35), engine_mid: engine(52, 52, 0.22, 0.5), engine_high: engine(92, 92, 0.12, 0.65),
  street: streetHum(9),
  horn_tuk_1: beepBeep(415, 520), horn_tuk_2: horn(465, 585, 0.38), horn_tuk_3: beepBeep(370, 440),
  whoosh: level(hiss('band', 500, 2400, 1.2, 0.24), 0.16),
  beep: level(tone('square', 660, 660, 0.2), 0.16), go: level(tone('square', 990, 990, 0.5), 0.2),
  finish: level(mix(1.1, ...[523, 659, 784, 1047].map((f, i) => [tone('triangle', f, f, i === 3 ? 0.6 : 0.25), i * 0.12, 1])), 0.2),
  yelp: level(mix(0.5, [tone('triangle', 620, 1250, 0.12), 0, 1], [tone('triangle', 1150, 520, 0.22), 0.1, 1]), 0.16),
  click: level(tone('sine', 900, 700, 0.05), 0.12),
};
// Stand-ins for when a pack isn't there
const thump = () => mix(0.35, [tone('sine', 140, 50, 0.2), 0, 1], [hiss('low', 1800, 600, 0.7, 0.12), 0, 0.6]);
const smashUp = () => mix(1, [tone('sine', 110, 35, 0.4), 0, 1], [hiss('low', 2500, 300, 0.5, 0.7), 0, 1.4]);
const metal = f => mix(0.9, ...[1, 1.5, 2.76, 4.1].map((k, i) => [tone('sine', f * k, f * k * 0.99, 0.7 / (i + 1)), 0, 1 / (i + 1)]));
const cozy = f => path.join(COZY, f + '.wav'), drive = f => path.join(DRIVE, 'DD_' + f + '.wav');
// name: [file in the pack, seconds to keep, stand-in]
const pack = {
  crash_1: [cozy('crashes-scrapes/collision-heavy-1'), 1.4, smashUp], crash_2: [cozy('crashes-scrapes/collision-heavy-3'), 1.3, smashUp], crash_3: [cozy('crashes-scrapes/collision-heavy-5'), 1.4, smashUp],
  crunch_1: [cozy('crashes-scrapes/metal-crunch-1'), 0.7, thump], crunch_2: [cozy('crashes-scrapes/metal-crunch-6'), 0.7, thump],
  smash_1: [drive('crate_smash_01'), 0.6, smashUp],
  clang_1: [cozy('crashes-scrapes/hubcap-clang-2'), 0.9, () => metal(420)], clang_2: [cozy('crashes-scrapes/hubcap-clang-5'), 0.9, () => metal(510)],
  glass_1: [cozy('crashes-scrapes/glass-tinkle-2'), 1, () => metal(1900)], glass_2: [cozy('crashes-scrapes/glass-tinkle-5'), 1, () => metal(2300)],
  horn_car: [drive('horn_sedan_01'), 0.45, () => horn(400, 500, 0.4)],
  horn_bus_1: [cozy('horns-alarms/truck-air-horn-2'), 1, () => horn(210, 262, 0.8)], horn_bus_2: [cozy('horns-alarms/truck-air-horn-6'), 1, () => horn(190, 240, 0.8)],
  cash: [drive('cash_bag_01'), 0.95, () => metal(1320)],
};
for (const i of [1, 2, 3, 4]) pack['hit_' + i] = [cozy('crashes-scrapes/bumper-thud-' + i), 0.45, thump];
for (const i of [1, 2, 3]) {
  pack['scrape_' + i] = [cozy('crashes-scrapes/metal-scrape-' + i), 0.55, () => hiss('band', 2200, 1500, 1.5, 0.4)];
  pack['thud_' + i] = [cozy('tires-roads/speed-bump-thump-' + i), 0.55, thump];
  pack['skid_' + i] = [cozy('tires-roads/tire-screech-' + (i + 1)), 0.8, () => hiss('band', 1500, 1100, 6, 0.6)];
}
for (const i of [1, 2]) pack['pass_' + i] = [cozy('tires-roads/car-passby-' + i), 2.3, () => filter(noise(2), 'band', 500, 0.7).map((v, k) => v * Math.sin(Math.PI * k / RATE / 2) ** 4)];

const list = [];
let missing = 0, bytes = 0;
const done = (dir, name, x) => { const b = wav(x); bytes += b.length; write(path.join(dir === 'sfx' ? OWN : PACK, name + '.wav'), b); list.push([name, dir]); };
for (const [name, x] of Object.entries(own)) done('sfx', name, x);
for (const [name, [file, secs, standIn]] of Object.entries(pack)) {
  const have = fs.existsSync(file); if (!have) missing++;
  const x = (have ? read(file) : standIn()).slice(0, Math.round(secs * RATE));
  done('packs', name, level(fade(x, 0.06), 0.22));
}
// Components: every sound once, and loops for our engine and the two nearest rivals'
const part = (id, file, loop) => `embedded_components {\n  id: "${id}"\n  type: "sound"\n  data: "sound: \\"/assets/${file}.wav\\"\\n${loop ? 'looping: 1\\n' : ''}group: \\"master\\"\\ngain: 1.0\\n"\n}\n`;
const LOOPS = { street: 'street', idle: 'engine_idle', mid: 'engine_mid', high: 'engine_high', other_1: 'engine_mid', other_2: 'engine_mid' };
write(path.join(ROOT, 'game/render/audio.go'), Object.entries(LOOPS).map(([id, f]) => part(id, 'sfx/' + f, true)).join('') + list.filter(([n]) => !Object.values(LOOPS).includes(n)).map(([n, d]) => part(n, d + '/' + n)).join(''));
console.log(`${list.length} sounds, ${(bytes / 1048576).toFixed(1)} MB${missing ? `, ${missing} made in code because the packs aren't downloaded (see CREDITS.md)` : ''}`);
