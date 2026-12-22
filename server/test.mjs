// Starts the server and races three fake players over made-up connections (delay and jitter each way, in ms),
// using the game's own online code. Checks the lobby, that everyone sees the same race, and how much data it takes.
//   npm test            about a minute
//   SERVER=wss://... npm test   the same against a server that's already running (the real delay comes on top)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LuaFactory } from 'wasmoon';
import WebSocket from 'ws';
const HERE = path.dirname(fileURLToPath(import.meta.url)), PORT = 5190, wait = ms => new Promise(r => setTimeout(r, ms));
let failed = 0; const check = (name, ok, info = '') => { console.log((ok ? 'ok    ' : 'FAIL  ') + name + '  ' + info); if (!ok) failed++; };
const REMOTE = process.env.SERVER;
const server = REMOTE ? null : spawn(process.execPath, [path.join(HERE, 'index.mjs')], { env: { ...process.env, PORT }, stdio: ['ignore', 'pipe', 'inherit'] });
if (server) await new Promise(r => server.stdout.once('data', r));

async function player(name, delay, jitter) {
  const f = new LuaFactory();
  for (const p of ['sim/road', 'sim/rules', 'sim/layout', 'sim/ai', 'sim/sim', 'sim/wire', 'sim/squeeze', 'net/online', 'data/tracks']) await f.mountFile(p + '.lua', fs.readFileSync(path.join(HERE, '../game', p + '.lua'), 'utf8'));
  const L = await f.createEngine(), me = { name, inbox: [], room: null, errors: [], bytes: 0, starts: 0, events: {} };
  let last = { in: 0, out: 0 };
  // Messages stay in order, as they do on a real connection
  const later = (way, fn) => { const at = Math.max(last[way], performance.now() + delay / 2 + Math.random() * jitter); last[way] = at; setTimeout(fn, at - performance.now()); };
  L.global.set('js_send', s => later('out', () => me.ws.readyState === 1 && me.ws.send(s)));
  await L.doString(`math.atan2 = math.atan2 or math.atan; unpack = unpack or table.unpack
    package.path = "./?.lua;/?.lua;" .. package.path
    local road, sim, online, tracks = require "sim.road", require "sim.sim", require "net.online", require "data.tracks"
    local t, o = nil, nil
    function begin(seed, names, slot, route) t = tracks[route]; local h = {}; for n in (names .. "\\n"):gmatch("([^\\n]*)\\n") do h[#h + 1] = { name = n } end
      o = online.new(sim.new(road.new(t), { seed = seed, humans = h, skill = t.skill, traffic = t.traffic, oncoming = t.oncoming }), slot, js_send) end
    function receive(line) if o then online.receive(o, line) end end
    function frame(dt) if not o then return "" end
      local c = sim.autopilot(o.st, o.st.tuks[o.slot]); local out = {}
      for _, e in ipairs(online.advance(o, dt, c)) do out[#out + 1] = e.kind end
      return table.concat(out, ",") end
    function state() local st = o.st; local l = {}; for i, r in ipairs(st.tuks) do l[i] = string.format("%.2f", r.s) end
      return string.format("%d|%s|%s|%.3f|%.3f|%s|%s|%s", st.tick, st.phase, table.concat(l, ","), o.fixes > 0 and o.moved / o.fixes or 0, o.worst, tostring(o.slack), table.concat(st.order, ","), string.format("%.2f", st.tuks[o.slot].damage)) end`);
  const [begin, receive, frame, state] = ['begin', 'receive', 'frame', 'state'].map(n => L.global.get(n));
  me.connect = () => new Promise(r => {
    me.ws = new WebSocket(REMOTE || 'ws://127.0.0.1:' + PORT); me.ws.on('open', r); me.ws.on('error', e => { console.log('connection error', e.message); process.exit(1); });
    me.ws.on('message', d => later('in', () => {
      const s = d.toString();
      if (s[0] === 's') { receive(s); me.raw = (me.raw || 0) + s.length; me.lines = (me.lines || 0) + 1; return; }
      const m = JSON.parse(s); if (m.t === 'room') me.room = m; else if (m.t === 'error') me.errors.push(m.text); else if (m.t === 'start') { me.starts++; me.looks = m.looks; me.words = m.words; begin(m.seed, m.names.join('\n'), m.you, m.route); me.on = true; }
    }));
  });
  me.say = m => me.ws.send(JSON.stringify(m)); me.state = () => { const [tick, phase, s, avg, worst, slack, order, damage] = state().split('|'); return { tick: +tick, phase, s: s.split(',').map(Number), avg: +avg, worst: +worst, slack, order, damage }; };
  let t = performance.now(); me.frames = 0; me.cpu = 0;
  me.timer = setInterval(() => { const n = performance.now(); if (me.on && !me.frozen) { for (const k of frame(Math.min(0.1, (n - t) / 1000)).split(',')) if (k) me.events[k] = (me.events[k] || 0) + 1; me.frames++; me.cpu += performance.now() - n; } t = n; }, 16);
  await me.connect(); return me;
}
// Against a real server the internet supplies most of the delay
const D = REMOTE ? [[0, 0], [0, 0], [100, 40]] : [[40, 10], [120, 30], [260, 80]];
const a = await player('Amal', ...D[0]), b = await player('Bimali', ...D[1]), c = await player('Amal', ...D[2]);
if (REMOTE) { const t = performance.now(); await new Promise(r => { a.ws.once('pong', r); a.ws.ping(); }); console.log(`there and back: ${(performance.now() - t).toFixed(0)} ms`); }
a.say({ t: 'create', name: 'Amal<b>', look: [9, 0], words: 'ශ්\u200dරී "ලංකා" 🛺\n' + 'x'.repeat(50) }); await wait(REMOTE ? 1500 : 200);
check('a race gets a code', /^[A-Z]{4}$/.test(a.room?.code || ''), a.room?.code);
b.say({ t: 'join', code: 'zzzz', name: 'B' }); await wait(REMOTE ? 1500 : 400);
check('a wrong code is refused', b.errors[0] === 'No race with that code');
b.say({ t: 'join', code: a.room.code.toLowerCase(), name: 'Bimali', look: [99, 'x'], words: { a: 1 } }); c.say({ t: 'join', code: a.room.code, name: 'Amal' }); await wait(REMOTE ? 2000 : 700);
check('everyone is in the lobby', a.room.players.length === 3 && a.room.host && !b.room.host, a.room.players.map(p => p.name).join(', '));
b.say({ t: 'route', route: 'pettah' }); a.say({ t: 'route', route: process.env.ROUTE || 'marine' }); await wait(REMOTE ? 800 : 300);
check('the host picks the route', b.room.route === (process.env.ROUTE || 'marine'), b.room.route);
b.say({ t: 'start' }); await wait(200); check('only the host can start', a.starts === 0);
a.ws.send('{"t":"start"'); a.ws.send('i,1,1'); a.ws.send('i,x,1,1,1,1'); a.say({ t: 'start' }); await wait(12000);
const B0 = [a, b, c].map(p => p.ws._socket.bytesRead), t0 = performance.now();
const near = () => { const s = [a, b, c].map(p => p.state()); const lo = Math.min(...s.map(q => q.tick)); return s; };
await wait(10000);
let s = near();
check('everyone knows how the others look', JSON.stringify(c.looks) === JSON.stringify(a.looks) && a.looks.length === 3 && JSON.stringify(a.looks[0]) === '[9,0]' && a.looks.every(l => l[0] <= 12), JSON.stringify(a.looks));
check('and what is written on them', JSON.stringify(c.words) === JSON.stringify(a.words) && a.words[0] === 'ශ්\u200dරී "ලංකා" 🛺 ' + 'x'.repeat(24 - Array.from('ශ්\u200dරී "ලංකා" 🛺 ').length) && a.words[1] === '' && a.words[2] === '', JSON.stringify(a.words));
check('all three are racing', s.every(q => q.phase === 'race'), s.map(q => `step ${q.tick}`).join(', '));
const rate = [a, b, c].map((p, i) => (p.ws._socket.bytesRead - B0[i]) / (performance.now() - t0));
check('little data', Math.max(...rate) < 8, rate.map(r => r.toFixed(1) + ' KB/s').join(', ') + ` (${(a.raw / a.lines / 100).toFixed(1)} unpacked)`);
for (const [p, q, d] of [[a, s[0], D[0][0]], [b, s[1], D[1][0]], [c, s[2], D[2][0]]]) check(`corrections stay small with ${d} ms ${REMOTE ? 'extra ' : ''}delay`, q.avg < 0.4, `average ${(q.avg * 100).toFixed(0)} cm, largest ${q.worst.toFixed(1)} m, controls ${q.slack} steps early, ${(p.cpu / p.frames).toFixed(2)} ms a frame`);
// A connection drops: the autopilot takes over, and coming back picks up the same tuk
const token = b.room.token, was = b.state().s[1]; b.ws.terminate(); await wait(4000);
check('the others are told', a.room.players.length === 2);
await b.connect(); b.say({ t: 'join', code: a.room.code, name: 'Bimali', token }); await wait(2500);
const back = b.state(), all = a.state();
check('coming back after a drop', b.starts === 2 && (back.s[1] > was + 20 || +back.damage >= 100) && Math.abs(back.s[1] - all.s[1]) < 12, `tuk at ${was.toFixed(0)} m, now ${back.s[1].toFixed(0)} m; others see ${all.s[1].toFixed(0)} m${+back.damage >= 100 ? ' (knocked out)' : ''}`);
// Hidden tab for a while
c.frozen = true; await wait(4000); c.frozen = false; await wait(2500);
check('a hidden tab catches up', Math.abs(c.state().tick - a.state().tick) < 60, `${c.state().tick - a.state().tick} steps apart`);
console.log('events seen:', [a, b, c].map(p => Object.entries(p.events).map(([k, n]) => k + ' ' + n).join(', ')).join('\n             '));
if (process.argv.includes('--full')) {
  for (let i = 0; i < 400 && a.state().phase !== 'results'; i++) await wait(1000); await wait(2500);
  s = near(); check('the race ends the same for everyone', s.every(q => q.phase === 'results' && q.order === s[0].order && q.damage !== undefined), 'order ' + s[0].order);
  check('back in the lobby afterwards', a.room.racing === false); a.say({ t: 'start' }); await wait(800); check('race again', a.starts === 2);
}
server?.kill(); for (const p of [a, b, c]) { clearInterval(p.timer); p.ws.terminate(); }
process.exit(failed ? 1 : 0);
