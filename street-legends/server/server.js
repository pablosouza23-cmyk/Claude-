// Street Legends multiplayer server.
//   npm install      (in this folder: installs the `ws` WebSocket package, MIT)
//   node server.js   (then open http://localhost:8080)
// Serves the game's static files and a WebSocket endpoint at /ws. It owns rooms,
// presence/friends, chat, WebRTC voice signalling, online race starts and results,
// rankings and leaderboards. Online race results are decided here: the server
// builds the same route as the clients and checks every checkpoint report against
// the positions it has received (no skipped checkpoints, no teleporting, plausible
// speed), then times the race with its own clock.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { World } from '../js/world/world.js';
import { ROUTES, eventById } from '../js/race/events.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DATA = process.env.SL_DATA || path.join(HERE, 'data');
const PORT = +(process.env.PORT || 8080);
const ONLINE_TYPES = new Set(['circuit', 'sprint', 'street', 'highway', 'offroad', 'drag']);
const MAX_PLAYERS = 8;
const MAX_SPEED = 125;          // m/s (450 km/h): anything faster between two updates is a teleport
const COUNTDOWN_MS = 6000;
const FINISH_GRACE_MS = 45000;  // after the first finisher, others get this long
const MAX_RACE_MS = 20 * 60000;
const REWARD_SCALE = 0.8;
// Optional: shared secret with the database (public.server_secrets 'race_result_key'). When set,
// each player's online result is signed so the claim_online_reward() function can verify it.
const RESULT_SECRET = process.env.SL_RESULT_SECRET || '';

// ---------- persistence ----------
fs.mkdirSync(DATA, { recursive: true });
const load = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch (e) { return d; } };
const db = { rankings: load('rankings.json', {}), boards: load('boards.json', {}) };
let saveT = null;
function persist() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    fs.writeFileSync(path.join(DATA, 'rankings.json'), JSON.stringify(db.rankings));
    fs.writeFileSync(path.join(DATA, 'boards.json'), JSON.stringify(db.boards));
  }, 500);
}

// ---------- world + routes (identical generation to the clients) ----------
let world = null;
const routeCache = new Map();
function routeFor(ev) {
  if (!world) { const t = Date.now(); world = new World(); log(`world generated in ${Date.now() - t} ms`); }
  if (!routeCache.has(ev.route)) {
    const r = ROUTES[ev.route](world);
    routeCache.set(ev.route, { route: r, cps: r.checkpoints(160) }); // online drag runs as a sprint (see net.js)
  }
  return routeCache.get(ev.route);
}

// ---------- static files ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const f = path.normalize(path.join(ROOT, p));
  if (!f.startsWith(ROOT + path.sep) || f.startsWith(HERE) || p.includes('..')) { res.writeHead(403); return res.end('forbidden'); }
  fs.stat(f, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(f).pipe(res);
  });
});

// ---------- state ----------
const clients = new Map();  // id -> client
const rooms = new Map();    // id -> room
let nextId = 1;
const log = (...a) => { if (!process.env.QUIET) console.log(new Date().toISOString().slice(11, 19), ...a); };
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const send = (c, m) => { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(m)); };

function roomView(r) {
  return { id: r.id, name: r.name, private: r.private, code: r.code, host: r.host, event: r.event, racing: !!r.race,
    players: [...r.players].map(id => clients.get(id)).filter(Boolean).map(c => ({ id: c.id, name: c.name, car: c.car, cfg: c.cfg, ready: c.ready, voice: c.voice })) };
}
function roomList() {
  return [...rooms.values()].filter(r => !r.private).map(r => ({ id: r.id, name: r.name, players: r.players.size, max: MAX_PLAYERS, event: eventById(r.event)?.name || r.event, racing: !!r.race }));
}
function broadcastRoom(r, m, except) { for (const id of r.players) { const c = clients.get(id); if (c && c !== except) send(c, m); } }
function pushRoom(r) { broadcastRoom(r, { t: 'room', room: roomView(r) }); }
function pushRoomList() { const rl = roomList(); for (const c of clients.values()) if (!c.room) send(c, { t: 'rooms', rooms: rl }); }
function pushPresence() {
  const online = new Set([...clients.values()].map(c => c.playerId));
  for (const c of clients.values()) send(c, { t: 'presence', online: (c.friends || []).filter(f => online.has(f)) });
}
function rankingList() {
  return Object.values(db.rankings).sort((a, b) => b.points - a.points || b.wins - a.wins).slice(0, 50).map(r => ({ name: r.name, points: r.points, wins: r.wins, races: r.races }));
}

function leaveRoom(c) {
  const r = c.room && rooms.get(c.room); c.room = null; c.ready = false; c.voice = false;
  if (!r) return;
  r.players.delete(c.id);
  if (r.race) { const rc = r.race.racers.get(c.id); if (rc && !rc.finished) rc.dnf = 'left'; checkRaceEnd(r); }
  if (!r.players.size) { if (r.race) clearTimeout(r.race.timer); rooms.delete(r.id); log(`room ${r.id} closed`); }
  else { if (r.host === c.id) r.host = [...r.players][0]; pushRoom(r); }
  send(c, { t: 'left' }); pushRoomList();
}

// ---------- online races ----------
function startRace(r) {
  const ev = eventById(r.event);
  const { route, cps } = routeFor(ev);
  const startAt = Date.now() + COUNTDOWN_MS;
  const ids = [...r.players];
  r.race = { eventId: ev.id, ev, route, cps, laps: route.closed ? (ev.laps || 1) : 1, startAt, racers: new Map(), firstFinish: null };
  ids.forEach((id, slot) => {
    const c = clients.get(id);
    r.race.racers.set(id, { id, name: c.name, car: c.carName || c.car, slot, cp: 0, lap: 0, finished: false, time: null, dnf: null, last: null, idx: 0, flags: [] });
    send(c, { t: 'raceStart', eventId: ev.id, slot, startAt, players: ids.length });
  });
  r.race.timer = setTimeout(() => endRace(r), COUNTDOWN_MS + MAX_RACE_MS);
  for (const id of ids) { const c = clients.get(id); if (c) c.ready = false; }
  pushRoom(r); pushRoomList();
  log(`room ${r.id}: race ${ev.id} with ${ids.length} players`);
}
// position updates are used to detect teleports and to know where each car really is
function trackState(c, s) {
  const r = c.room && rooms.get(c.room); const race = r && r.race; if (!race) return;
  const rc = race.racers.get(c.id); if (!rc || rc.finished || rc.dnf) return;
  if (!Array.isArray(s.p) || s.p.length !== 3 || !s.p.every(Number.isFinite)) return;
  const now = Date.now(), [x, , z] = s.p;
  const nearest = (hint) => { const i = race.route.nearest(x, z, hint, 60), p = race.route.pts[i]; return { i, dist: Math.hypot(p.x - x, p.z - z) }; };
  let near = nearest(rc.last ? rc.idx : -1);
  if (near.dist > race.route.hw + 40) near = nearest(-1);
  if (rc.last && now > race.startAt) {
    const dt = Math.max(0.02, (now - rc.last.t) / 1000);
    const d = Math.hypot(x - rc.last.x, z - rc.last.z);
    if (d / dt > MAX_SPEED && d > 25) {
      // allowed only if it is a reset back onto the route that does not gain ground
      const nextCp = race.cps[rc.cp];
      const legal = near.dist < race.route.hw + 20 && (nextCp === undefined || near.i <= nextCp + 5) && near.i <= rc.idx + 10;
      if (!legal) { rc.flags.push('teleport'); rc.dnf = 'invalid movement'; log(`room ${r.id}: ${c.name} flagged (teleport ${Math.round(d)} m)`); checkRaceEnd(r); return; }
    }
  }
  rc.last = { x, z, t: now }; rc.idx = near.i;
}
function trackProgress(c, m) {
  const r = c.room && rooms.get(c.room); const race = r && r.race; if (!race) return;
  const rc = race.racers.get(c.id); if (!rc || rc.finished || rc.dnf) return;
  const now = Date.now(); if (now < race.startAt) { rc.dnf = 'jump start'; return checkRaceEnd(r); }
  const n = race.cps.length, cp = m.cp | 0, lap = m.lap | 0;
  const val = v => v.lap * (n + 1) + v.cp;
  const prev = val(rc), next = val({ cp, lap });
  // a lap completion resets cp to 0: (lap, n) -> (lap + 1, 0) is one step
  const step = next - prev === 1 || (lap === rc.lap + 1 && cp === 0 && rc.cp === n) || (next === prev && m.finished);
  if (!step) { rc.flags.push('skipped checkpoint'); rc.dnf = 'missed checkpoint'; log(`room ${r.id}: ${c.name} skipped from ${rc.lap}/${rc.cp} to ${lap}/${cp}`); return checkRaceEnd(r); }
  // the car must really be at that checkpoint (according to its own position stream)
  const target = cp > 0 ? race.cps[cp - 1] : (race.route.closed ? 0 : race.route.pts.length - 1);
  const p = race.route.pts[target];
  const pos = rc.last || { x: p.x + 1e6, z: 0 };
  if (Math.hypot(pos.x - p.x, pos.z - p.z) > race.route.hw + 70) { rc.flags.push('far from checkpoint'); rc.dnf = 'invalid checkpoint'; return checkRaceEnd(r); }
  rc.cp = cp; rc.lap = lap;
  const done = race.route.closed ? lap >= race.laps : cp >= n && m.finished;
  if (done) {
    const t = (now - race.startAt) / 1000;
    const len = race.route.length * (race.route.closed ? race.laps : 1);
    if (len / t > 95) { rc.dnf = 'implausible time'; rc.flags.push('too fast'); return checkRaceEnd(r); } // > 342 km/h average
    rc.finished = true; rc.time = t;
    if (!race.firstFinish) { race.firstFinish = now; clearTimeout(race.timer); race.timer = setTimeout(() => endRace(r), FINISH_GRACE_MS); broadcastRoom(r, { t: 'chat', from: 'Server', text: `${rc.name} finished in ${t.toFixed(2)} s. ${FINISH_GRACE_MS / 1000} s left for everyone else.` }); }
    checkRaceEnd(r);
  }
}
function checkRaceEnd(r) {
  const race = r.race; if (!race) return;
  if ([...race.racers.values()].every(rc => rc.finished || rc.dnf || !r.players.has(rc.id))) endRace(r);
}
function endRace(r) {
  const race = r.race; if (!race) return;
  clearTimeout(race.timer); r.race = null;
  const ev = race.ev, n = race.cps.length;
  const rows = [...race.racers.values()].sort((a, b) => {
    if (!!a.dnf !== !!b.dnf) return a.dnf ? 1 : -1;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished) return a.time - b.time;
    return (b.lap * (n + 1) + b.cp) - (a.lap * (n + 1) + a.cp);
  });
  const field = rows.length;
  const results = rows.map((rc, k) => {
    const place = k + 1, finished = rc.finished && !rc.dnf;
    const base = finished ? (ev.reward[k] ?? Math.round(ev.reward[ev.reward.length - 1] * 0.5)) : 0;
    const cash = Math.round(base * REWARD_SCALE * (1 + (field - 1) * 0.1));
    const xp = finished ? Math.round(ev.xp * (1 - k * 0.12) * (1 + (field - 1) * 0.1)) : Math.round(ev.xp * 0.1);
    const rep = finished ? Math.max(5, 60 - k * 12) * (field > 1 ? 1 : 0.3) : 0;
    return { id: rc.id, name: rc.name, carName: rc.car, place, time: finished ? rc.time : null, dnf: rc.dnf, cash, xp, rep: Math.round(rep) };
  });
  // rankings: points only for races against at least one other player
  if (field > 1) {
    const pts = [10, 7, 5, 4, 3, 2, 1, 1];
    for (const res of results) {
      const c = clients.get(res.id); const key = c ? c.playerId : res.id;
      const e = db.rankings[key] || (db.rankings[key] = { name: res.name, points: 0, wins: 0, races: 0 });
      e.name = res.name; e.races++;
      if (!res.dnf && res.time !== null) { e.points += pts[res.place - 1] || 0; if (res.place === 1) e.wins++; }
    }
    persist();
  }
  for (const id of r.players) {
    const c = clients.get(id); if (!c) continue;
    const rows = results.map(x => {
      if (x.id !== id || !RESULT_SECRET || !c.publicId || x.dnf) return x;
      const payload = JSON.stringify({ race: `${r.id}:${race.startAt}`, pid: c.publicId, place: x.place, cash: x.cash, xp: x.xp, rep: x.rep, exp: Math.floor(Date.now() / 1000) + 3600 });
      return { ...x, claim: { payload, sig: crypto.createHmac('sha256', RESULT_SECRET).update(payload).digest('hex') } };
    });
    send(c, { t: 'raceResult', eventId: ev.id, results: rows });
  }
  for (const c of clients.values()) send(c, { t: 'rankings', list: rankingList() });
  pushRoom(r); pushRoomList();
  log(`room ${r.id}: results ${results.map(x => `${x.place}.${x.name}${x.dnf ? '(' + x.dnf + ')' : ''}`).join(' ')}`);
}

// ---------- leaderboards for single-player events (sanity-checked, client-reported) ----------
function submitScore(c, m) {
  const ev = eventById(m.eventId); if (!ev) return;
  const v = +m.value; if (!Number.isFinite(v) || v <= 0) return;
  const lower = !!m.lowerBetter;
  if (lower) {
    const { route } = routeFor(ev);
    const len = ev.type === 'drag' ? 402 : (ev.type === 'timeattack' ? route.length : route.length * (route.closed ? ev.laps || 1 : 1));
    if (len / v > 95) return; // faster than physically plausible
  } else if (v > 2e6) return;
  const b = db.boards[ev.id] || (db.boards[ev.id] = []);
  const ex = b.find(e => e.playerId === c.playerId);
  const row = { playerId: c.playerId, name: clean(m.name || c.name, 20), car: clean(m.car, 40), value: v, lowerBetter: lower, at: Date.now() };
  if (ex) { if (lower ? v < ex.value : v > ex.value) Object.assign(ex, row); } else b.push(row);
  b.sort((a, b2) => lower ? a.value - b2.value : b2.value - a.value); b.splice(100);
  persist();
}

// ---------- connections ----------
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
wss.on('connection', ws => {
  const c = { id: 'c' + (nextId++), ws, name: 'Driver', playerId: null, car: '', carName: '', cfg: null, room: null, ready: false, voice: false, friends: [], msgT: [], hello: false };
  clients.set(c.id, c);
  send(c, { t: 'welcome', id: c.id, now: Date.now() });
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    // simple flood protection for chat
    if (m.t === 'chat') { const now = Date.now(); c.msgT = c.msgT.filter(t => now - t < 5000); if (c.msgT.length >= 5) return send(c, { t: 'error', message: 'Slow down: too many chat messages' }); c.msgT.push(now); }
    try { handle(c, m); } catch (e) { log('error handling', m.t, e.message); }
  });
  ws.on('close', () => { leaveRoom(c); clients.delete(c.id); pushPresence(); });
});

function handle(c, m) {
  const r = c.room && rooms.get(c.room);
  const reply = (o) => send(c, m.rid ? { ...o, rid: m.rid } : o);
  switch (m.t) {
    case 'hello':
      c.name = clean(m.name, 20) || 'Driver'; c.playerId = clean(m.playerId, 24) || c.id; c.car = clean(m.car, 24);
      c.cfg = m.cfg && typeof m.cfg === 'object' ? m.cfg : null; c.friends = Array.isArray(m.friends) ? m.friends.map(f => clean(f, 24)).slice(0, 200) : [];
      c.publicId = /^SL-[0-9A-F]{8}$/.test(m.publicId || '') ? m.publicId : null;
      c.hello = true; pushPresence(); break;
    case 'listRooms': send(c, { t: 'rooms', rooms: roomList() }); break;
    case 'rankings': send(c, { t: 'rankings', list: rankingList() }); break;
    case 'friends': c.friends = Array.isArray(m.ids) ? m.ids.map(f => clean(f, 24)).slice(0, 200) : []; pushPresence(); break;
    case 'createRoom': {
      if (c.room) leaveRoom(c);
      const id = 'r' + (nextId++);
      const room = { id, name: clean(m.name, 40) || `${c.name}'s room`, private: !!m.private, code: String(Math.floor(1000 + Math.random() * 9000)), host: c.id, event: 'e_circuit1', players: new Set([c.id]), race: null };
      rooms.set(id, room); c.room = id; pushRoom(room); pushRoomList(); log(`room ${id} created by ${c.name}${room.private ? ' (private ' + room.code + ')' : ''}`); break;
    }
    case 'joinRoom': {
      let room = m.id ? rooms.get(m.id) : null;
      if (room && room.private && String(m.code) !== room.code) room = null;
      if (!room && m.code) room = [...rooms.values()].find(x => x.code === String(m.code).trim());
      if (!room) return send(c, { t: 'error', message: 'Room not found (check the code)' });
      if (room.players.size >= MAX_PLAYERS) return send(c, { t: 'error', message: 'Room is full' });
      if (room.race) return send(c, { t: 'error', message: 'A race is running in that room, try again when it finishes' });
      if (c.room) leaveRoom(c);
      room.players.add(c.id); c.room = room.id; pushRoom(room); pushRoomList();
      broadcastRoom(room, { t: 'chat', from: 'Server', text: `${c.name} joined` }); break;
    }
    case 'leaveRoom': leaveRoom(c); break;
    case 'ready': if (r) { c.ready = !!m.ready; pushRoom(r); } break;
    case 'setEvent': {
      if (!r || r.host !== c.id || r.race) return;
      const ev = eventById(m.eventId);
      if (!ev || !ONLINE_TYPES.has(ev.type)) return send(c, { t: 'error', message: 'That event cannot be raced online' });
      r.event = ev.id; pushRoom(r); pushRoomList(); break;
    }
    case 'startRace': {
      if (!r || r.host !== c.id) return send(c, { t: 'error', message: 'Only the host can start the race' });
      if (r.race) return;
      const notReady = [...r.players].map(id => clients.get(id)).filter(p => p && p.id !== c.id && !p.ready);
      if (notReady.length) return send(c, { t: 'error', message: `Waiting for: ${notReady.map(p => p.name).join(', ')} to be ready` });
      startRace(r); break;
    }
    case 'chat': {
      const text = clean(m.text, 160); if (!text) return;
      if (r) broadcastRoom(r, { t: 'chat', from: c.name, text });
      else send(c, { t: 'chat', from: c.name, text: text + ' (join a room to chat with others)' });
      break;
    }
    case 'state': if (r && m.s && typeof m.s === 'object') { trackState(c, m.s); broadcastRoom(r, { t: 'state', id: c.id, s: m.s }, c); } break;
    case 'progress': trackProgress(c, m); break;
    case 'carChange': c.car = clean(m.car, 24); c.cfg = m.cfg || null; if (r) pushRoom(r); break;
    case 'score': if (c.hello) submitScore(c, m); break;
    case 'board': { const b = db.boards[m.eventId] || []; reply({ t: 'board', eventId: m.eventId, list: b.slice(0, 20).map(e => ({ name: e.name, car: e.car, value: e.value })) }); break; }
    case 'voiceJoin': if (r) { c.voice = true; pushRoom(r); } break;
    case 'voiceLeave': if (r) { c.voice = false; pushRoom(r); } break;
    case 'rtc': {
      // relay WebRTC offers/answers/ICE only between members of the same room
      const to = clients.get(m.to);
      if (r && to && to.room === r.id && m.data && typeof m.data === 'object') send(to, { t: 'rtc', from: c.id, data: m.data });
      break;
    }
  }
}

if (process.argv.includes('--check')) { // used by tests: build the routes, then exit
  for (const ev of ['e_circuit1', 'e_city1', 'e_coast']) { const { route, cps } = routeFor(eventById(ev)); console.log(ev, Math.round(route.length), 'm', cps.length, 'checkpoints'); }
  process.exit(0);
}
export function listen(port = PORT) { return new Promise(res => server.listen(port, () => { log(`Street Legends server on http://localhost:${port}  (WebSocket /ws)`); res(server); })); }
export function close() { wss.close(); server.close(); }
if (!process.env.SL_NO_LISTEN) listen();
