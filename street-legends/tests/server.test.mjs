// Multiplayer server test: runs server/server.js in-process on a free port and connects
// scripted WebSocket clients. Checks rooms (public + private code), chat, friends
// presence, leaderboard sanity checks, and that online race results are decided by
// the server: an honest driver wins, a client that skips checkpoints and a client
// that teleports are disqualified. Needs `npm install` in server/ (the ws package).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { World } from '../js/world/world.js';
import { ROUTES, eventById } from '../js/race/events.js';

const require = createRequire(new URL('../server/package.json', import.meta.url));
const WebSocket = require('ws');
process.env.SL_NO_LISTEN = '1'; process.env.QUIET = '1';
process.env.SL_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'sl-test-'));
const srv = await import('../server/server.js');
const PORT = 18000 + Math.floor(Math.random() * 1000);
await srv.listen(PORT);

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

class Client {
  constructor(name, playerId) {
    this.name = name; this.playerId = playerId; this.msgs = []; this.waiters = [];
    this.ws = new WebSocket(`ws://localhost:${PORT}/ws`);
    this.ws.on('message', d => { const m = JSON.parse(d); this.msgs.push(m); if (m.t === 'welcome') this.id = m.id; if (m.t === 'room') this.room = m.room; this.waiters = this.waiters.filter(w => !w(m)); });
    this.open = new Promise(r => this.ws.on('open', r));
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  wait(pred, ms = 8000) { return new Promise((res, rej) => { const f = this.msgs.find(pred); if (f) return res(f); const t = setTimeout(() => rej(new Error(`${this.name}: timeout`)), ms); this.waiters.push(m => { if (pred(m)) { clearTimeout(t); res(m); return true; } return false; }); }); }
  async hello(friends = []) { await this.open; await this.wait(m => m.t === 'welcome'); this.send({ t: 'hello', name: this.name, playerId: this.playerId, car: 'hatch88', friends }); }
}

// ---- rooms, chat, presence ----
const A = new Client('Alice', 'pA'), B = new Client('Bob', 'pB'), C = new Client('Cheater', 'pC'), D = new Client('Teleporter', 'pD');
await Promise.all([A.hello(['pB']), B.hello(), C.hello(), D.hello()]);
const pres = await A.wait(m => m.t === 'presence' && m.online.includes('pB'));
ok(pres.online.includes('pB') && !pres.online.includes('pC'), 'presence reports online friends only');

A.send({ t: 'createRoom', private: true, name: 'Test room' });
const r1 = await A.wait(m => m.t === 'room');
ok(r1.room.private && /^\d{4}$/.test(r1.room.code), `private room created with code ${r1.room.code}`);
B.send({ t: 'joinRoom', id: null, code: '0000' });
await B.wait(m => m.t === 'error' && /not found/i.test(m.message));
ok(true, 'wrong private code is rejected');
for (const c of [B, C, D]) c.send({ t: 'joinRoom', id: null, code: r1.room.code });
await A.wait(m => m.t === 'room' && m.room.players.length === 4);
ok(true, 'three players joined by code (4 in room)');
B.send({ t: 'listRooms' });
const rl = await B.wait(m => m.t === 'rooms');
ok(!rl.rooms.some(r => r.id === r1.room.id), 'private room is not listed publicly');

B.send({ t: 'chat', text: 'hello <b>world</b>' });
const chat = await A.wait(m => m.t === 'chat' && m.from === 'Bob');
ok(chat.text === 'hello bworld/b', 'chat relayed and sanitised');

A.send({ t: 'setEvent', eventId: 'e_drift1' });
await A.wait(m => m.t === 'error' && /online/.test(m.message));
ok(true, 'drift events are refused for online races');
A.send({ t: 'setEvent', eventId: 'e_drag1' });
await A.wait(m => m.t === 'room' && m.room.event === 'e_drag1');
B.send({ t: 'startRace' });
await B.wait(m => m.t === 'error' && /host/.test(m.message));
ok(true, 'only the host can start');
A.send({ t: 'startRace' });
await A.wait(m => m.t === 'error' && /Waiting/.test(m.message));
ok(true, 'race waits until everyone is ready');
for (const c of [B, C, D]) c.send({ t: 'ready', ready: true });
await A.wait(m => m.t === 'room' && m.room.players.filter(p => p.ready).length === 3);

// ---- online race (drag strip run as a sprint) ----
const world = new World();
const ev = eventById('e_drag1'), route = ROUTES[ev.route](world), cps = route.checkpoints(160);
A.send({ t: 'startRace' });
const starts = await Promise.all([A, B, C, D].map(c => c.wait(m => m.t === 'raceStart')));
ok(starts.every(s => s.eventId === 'e_drag1') && new Set(starts.map(s => s.slot)).size === 4, 'everyone got raceStart with distinct grid slots');
const startAt = starts[0].startAt;

// a scripted car: drives along the route at `speed` m/s in real time, reporting like the client does
async function drive(c, speed, { cheat = null } = {}) {
  let i = 0; const pt = k => route.pts[Math.min(route.pts.length - 1, k)];
  const state = p => c.send({ t: 'state', s: { p: [p.x, p.y, p.z], q: [0, 0, 0, 1], v: [speed, 0, 0] } });
  state(pt(5));
  while (Date.now() < startAt) await sleep(20);
  let cp = 0, s = route.cum[5], last = Date.now(), jumped = false;
  while (true) {
    await sleep(66);
    const now = Date.now(); s += speed * (now - last) / 1000; last = now;
    while (i < route.pts.length - 1 && route.cum[i + 1] <= s) i++;
    if (cheat === 'teleport' && !jumped && s > 200) { jumped = true; s += 400; while (i < route.pts.length - 1 && route.cum[i + 1] <= s) i++; }
    state(pt(i));
    if (cheat === 'skip' && s > 120) { c.send({ t: 'progress', cp: cps.length, lap: 0, finished: true }); return; }
    while (cp < cps.length && i >= cps[cp]) { cp++; c.send({ t: 'progress', cp, lap: 0, finished: false }); }
    if (cp >= cps.length && i >= route.pts.length - 3) { c.send({ t: 'progress', cp, lap: 0, finished: true }); return; }
    if (i >= route.pts.length - 1) return;
  }
}
const t0 = Date.now();
await Promise.all([drive(A, 62), drive(B, 55), drive(C, 60, { cheat: 'skip' }), drive(D, 60, { cheat: 'teleport' })]);
const res = await A.wait(m => m.t === 'raceResult', 30000);
const by = n => res.results.find(r => r.name === n);
console.log('     results:', res.results.map(r => `${r.place}.${r.name} ${r.time ? r.time.toFixed(2) + 's' : r.dnf}`).join(' | '), `(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
ok(by('Alice').place === 1 && by('Bob').place === 2, 'honest drivers ranked by server time (faster car wins)');
ok(Math.abs(by('Alice').time - (route.length - route.cum[5]) / 62) < 1.5, `server timed the winner (${by('Alice').time.toFixed(2)} s)`);
ok(by('Cheater').dnf === 'missed checkpoint' && by('Cheater').cash === 0, 'checkpoint skipper disqualified, no reward');
ok(by('Teleporter').dnf === 'invalid movement' && by('Teleporter').cash === 0, 'teleporter disqualified, no reward');
ok(by('Alice').cash > by('Bob').cash && by('Bob').cash > 0, 'rewards decided by the server');
const rk = await B.wait(m => m.t === 'rankings' && m.list.length > 0);
ok(rk.list[0].name === 'Alice' && rk.list[0].points === 10 && rk.list[0].wins === 1, 'global rankings updated');

// ---- leaderboards ----
A.send({ t: 'score', eventId: 'e_ta1', value: 3, lowerBetter: true, name: 'Alice', car: 'x' }); // 3 s for 3 circuit laps: impossible
A.send({ t: 'score', eventId: 'e_ta1', value: 95.5, lowerBetter: true, name: 'Alice', car: 'Kaze Hatch 88' });
B.send({ t: 'score', eventId: 'e_ta1', value: 99.1, lowerBetter: true, name: 'Bob', car: 'Akagi S15' });
await sleep(200);
A.send({ t: 'board', eventId: 'e_ta1', rid: 7 });
const board = await A.wait(m => m.t === 'board' && m.rid === 7);
ok(board.list.length === 2 && board.list[0].value === 95.5 && board.list[1].name === 'Bob', 'leaderboard sorted, implausible time rejected');

// ---- voice signalling is room-scoped ----
const E = new Client('Outsider', 'pE'); await E.hello();
A.send({ t: 'rtc', to: B.id, data: { sdp: { type: 'offer', sdp: 'x' } } });
A.send({ t: 'rtc', to: E.id, data: { sdp: { type: 'offer', sdp: 'x' } } });
await B.wait(m => m.t === 'rtc' && m.from === A.id);
await sleep(200);
ok(!E.msgs.some(m => m.t === 'rtc'), 'WebRTC signalling only relayed inside the room');

for (const c of [A, B, C, D, E]) c.ws.close();
srv.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
