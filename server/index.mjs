// Online races for Tuk Tuk Rush: rooms with a short code, and the races themselves.
// The race runs here with the game's own Lua rules; players send what they press and get the state back.
//   npm install, then npm start. PORT (5180), MAX_RACES (5) and ORIGINS (web addresses allowed to connect,
//   separated by commas; empty = any) can be set in the environment.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { LuaFactory } from 'wasmoon';

const HERE = path.dirname(fileURLToPath(import.meta.url)), GAME = path.join(HERE, '../game');
const PORT = +(process.env.PORT || 5180), MAX_RACES = +(process.env.MAX_RACES || 5), MAX_ROOMS = 60, MAX_PLAYERS = 8;
const ORIGINS = (process.env.ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
const STEP = 1000 / 60, EVERY = 6;                  // a snapshot every 6 steps: 10 a second
const IDLE = 10 * 60e3;                             // close rooms where nothing happens, so a free host can sleep

const lua = new LuaFactory();
for (const f of ['road', 'rules', 'layout', 'ai', 'sim', 'wire', 'squeeze']) await lua.mountFile(`sim/${f}.lua`, fs.readFileSync(path.join(GAME, `sim/${f}.lua`), 'utf8'));
await lua.mountFile('data/tracks.lua', fs.readFileSync(path.join(GAME, 'data/tracks.lua'), 'utf8'));
await lua.mountFile('race.lua', fs.readFileSync(path.join(HERE, 'race.lua'), 'utf8'));
const L = await lua.createEngine();
if (process.env.LONGEST_RACE) L.global.set('LONGEST_RACE', +process.env.LONGEST_RACE);      // seconds, for testing
await L.doString(`package.path = "./?.lua;/?.lua;" .. package.path
local r = require "race"; race_start, race_input, race_leave, race_advance, race_snapshot, race_whole, race_stop = r.start, r.input, r.leave, r.advance, r.snapshot, r.whole, r.stop`);
const [start, input, leave, advance, snapshot, whole, stop] = ['start', 'input', 'leave', 'advance', 'snapshot', 'whole', 'stop'].map(n => L.global.get('race_' + n));

const ROUTES = ['galle', 'marine', 'pettah'], goodRoute = r => ROUTES.includes(r) ? r : ROUTES[0];
const rooms = new Map();
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';           // no I or O: too like 1 and 0
const newCode = () => { let c; do c = Array.from({ length: 4 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join(''); while (rooms.has(c)); return c; };
const cleanName = n => String(n ?? '').replace(/[^A-Za-z0-9 ._-]/g, '').trim().slice(0, 10) || 'Player';
const cleanLook = l => Array.isArray(l) && Number.isInteger(l[0]) && l[0] >= 1 && l[0] <= 12 ? [l[0], 0] : [1, 0];   // colour (game/data/looks.lua), and a sticker number only the first paint shop used
// The words on a tuk: any language, no control characters (the joiners Sinhala needs may stay)
const cleanWords = w => typeof w === 'string' ? Array.from(w.slice(0, 200).replace(/\s+/g, ' ').replace(/[^\P{C}\u200c\u200d]/gu, '').trim()).slice(0, 24).join('') : '';
const send = (p, m) => { if (p.ws && p.ws.readyState === 1) p.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); };
const refuse = (ws, text) => ws.send(JSON.stringify({ t: 'error', text }));

function tell(room) {
  const here = room.players.filter(p => p.ws);
  const host = here[0];
  room.players.forEach(p => send(p, { t: 'room', code: room.code, token: p.token, racing: !!room.race, route: room.route, host: p === host, players: here.map(q => ({ name: q.name, paint: q.look[0], host: q === host, you: q === p })) }));
}
function enter(ws, room, name, token, look, words) {
  let p = token && room.players.find(q => q.token === token);
  if (p) { if (p.ws && p.ws !== ws) p.ws.close(4000, 'opened elsewhere'); }
  else {
    if (room.players.filter(q => q.ws).length >= MAX_PLAYERS) return refuse(ws, 'That race is full');
    p = { token: crypto.randomUUID(), slot: 0, look: cleanLook(look), words: cleanWords(words) }; room.players.push(p);
    // Two players with the same name get a number
    const base = cleanName(name); p.name = base; for (let n = 2; room.players.some(q => q !== p && q.name === p.name); n++) p.name = base.slice(0, 8) + ' ' + n;
  }
  p.ws = ws; ws.room = room; ws.player = p; room.used = Date.now();
  tell(room);
  if (room.race && p.slot) { send(p, { ...room.race.hello, you: p.slot }); const line = whole(room.code); if (line) send(p, `s||${line}|`); }
}
function begin(room) {
  if ([...rooms.values()].filter(r => r.race).length >= MAX_RACES) return tellAll(room, { t: 'error', text: 'The server is full right now. Try again in a minute' });
  room.players = room.players.filter(p => p.ws);
  room.players.forEach((p, i) => { p.slot = i + 1; p.slack = null; });
  const seed = crypto.randomInt(1, 2 ** 31 - 2), names = room.players.map(p => p.name), looks = room.players.map(p => p.look), words = room.players.map(p => p.words);
  start(room.code, seed, names.join('\n'), room.route);
  room.race = { hello: { t: 'start', route: room.route, seed, names, looks, words }, from: performance.now(), done: 0, over: 0 };
  room.players.forEach(p => send(p, { ...room.race.hello, you: p.slot }));
}
const tellAll = (room, m) => room.players.forEach(p => send(p, m));

function runRaces() {
  const now = performance.now();
  for (const room of rooms.values()) {
    const race = room.race; if (!race) continue;
    let due = Math.floor((now - race.from) / STEP) - race.done;
    if (due > 30) { race.from += (due - 30) * STEP; due = 30; }              // the machine stalled: slow down rather than jump
    try {
      while (due > 0) {
        const n = Math.min(due, EVERY - race.done % EVERY);
        const phase = advance(room.code, n); race.done += n; due -= n;
        if (race.done % EVERY === 0) {
          const s = snapshot(room.code);
          for (const p of room.players) if (p.slot) { send(p, `s|${p.slack ?? ''}|${s}`); p.slack = null; }
          if (phase === 'results' && ++race.over > 10) { finish(room); break; }
        }
      }
    } catch (e) { console.error('race stopped', e); tellAll(room, { t: 'error', text: 'Something went wrong with the race' }); finish(room); }
  }
}
function finish(room) {
  stop(room.code); room.race = null; room.used = Date.now();
  room.players = room.players.filter(p => p.ws); room.players.forEach(p => { p.slot = 0; });
  tell(room);
}
function heard(ws, text) {
  const { room, player } = ws;
  if (text[0] === 'i') {                                                    // i,step,gas,brake,steer,kick
    if (!room?.race || !player.slot) return;
    const n = text.split(',').map(Number);
    if (n.length !== 6 || n.some((v, i) => i && !Number.isFinite(v))) return;
    const slack = input(room.code, player.slot, Math.trunc(n[1]), n[2] === 1, n[3] === 1, n[4], n[5]);
    player.slack = player.slack === null ? slack : Math.min(player.slack, slack);
    return;
  }
  let m; try { m = JSON.parse(text); } catch { return; }
  if (!m || typeof m !== 'object') return;
  if (m.t === 'create' && !room) {
    if (rooms.size >= MAX_ROOMS) return refuse(ws, 'The server is full right now. Try again in a minute');
    const r = { code: newCode(), route: goodRoute(m.route), players: [], race: null, used: Date.now() }; rooms.set(r.code, r); enter(ws, r, m.name, null, m.look, m.words);
  } else if (m.t === 'join' && !room) {
    const r = rooms.get(String(m.code ?? '').toUpperCase());
    if (!r) return refuse(ws, 'No race with that code');
    enter(ws, r, m.name, typeof m.token === 'string' ? m.token : null, m.look, m.words);
  } else if (m.t === 'route' && room && !room.race && player === room.players.find(p => p.ws)) { room.route = goodRoute(m.route); room.used = Date.now(); tell(room);
  } else if (m.t === 'start' && room && !room.race && player === room.players.find(p => p.ws)) begin(room);
}

const server = http.createServer((req, res) => {
  res.writeHead(req.url === '/' || req.url === '/healthz' ? 200 : 404, { 'Content-Type': 'text/plain' });
  res.end('Tuk Tuk Rush race server\n');
});
const wss = new WebSocketServer({
  server, maxPayload: 1024,
  verifyClient: ({ origin }) => !ORIGINS.length || ORIGINS.includes(origin),
  perMessageDeflate: process.env.NO_DEFLATE ? false : { threshold: 200, serverMaxWindowBits: 13, zlibDeflateOptions: { level: 5, memLevel: 7 } },   // helps where the host lets it through
});
wss.on('connection', ws => {
  ws.alive = true; ws.budget = 200;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', (data, binary) => { if (binary || --ws.budget < 0) return ws.close(4001, 'too many messages'); try { heard(ws, data.toString()); } catch (e) { console.error(e); } });
  ws.on('close', () => {
    const { room, player } = ws; if (!room || player.ws !== ws) return;
    player.ws = null;
    if (room.race && player.slot) leave(room.code, player.slot); else room.players = room.players.filter(p => p !== player);
    tell(room);
  });
});
setInterval(runRaces, 8);
setInterval(() => { for (const ws of wss.clients) ws.budget = Math.min(200, ws.budget + 80); }, 1000);
setInterval(() => {
  for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } }
  for (const room of rooms.values()) {
    const here = room.players.some(p => p.ws), quiet = Date.now() - room.used;
    if (room.race && here) room.used = Date.now();
    else if (!here && quiet > 60e3 || !room.race && quiet > IDLE) {
      if (room.race) stop(room.code);
      rooms.delete(room.code);
      for (const p of room.players) if (p.ws) { send(p, { t: 'error', text: 'The race was closed: nobody started it' }); p.ws.close(4002, 'idle'); }
    }
  }
}, 15e3);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { for (const ws of wss.clients) ws.close(1012, 'restarting'); server.close(); setTimeout(() => process.exit(0), 500); });
server.listen(PORT, () => console.log(`Race server on port ${PORT}`));
