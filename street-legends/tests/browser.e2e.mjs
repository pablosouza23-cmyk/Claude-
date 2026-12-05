// Browser end-to-end test (optional, needs Playwright + Chromium and `npm install` in server/):
//   node tests/browser.e2e.mjs
// Starts server/server.js in-process, opens the real game in two browser pages and checks:
// boot without console errors, free roam driving, garage install (cash + config saved),
// multiplayer room join, chat, remote car ghosts and an online race start.
// Headless Chromium renders in software (a few fps), so the game loop is stepped
// directly at 60 Hz where timing matters (`sim`).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.log('SKIP: playwright is not installed'); process.exit(0); }
process.env.SL_NO_LISTEN = '1'; process.env.QUIET = '1';
process.env.SL_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'sl-e2e-'));
const srv = await import('../server/server.js');
const PORT = 19000 + Math.floor(Math.random() * 1000);
await srv.listen(PORT);

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
async function open(name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => localStorage.setItem('streetLegends.settings.v1', JSON.stringify({ quality: 'low', shadows: false, traffic: 3 })));
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !m.text().includes('ReadPixels')) errors.push(`${name}: ${m.text()}`); });
  await p.goto(`http://localhost:${PORT}/`);
  await p.waitForFunction('window.__app && __app.state === "menu"', null, { timeout: 120000 });
  await p.evaluate(n => { __app.career.s.name = n; __app.career.save(); }, name);
  return p;
}
const sim = (p, sec) => p.evaluate(sec => { const a = __app, pr = a.post.render; a.post.render = () => {};
  try { for (let i = 0; i < sec * 60; i++) { if (a.state === 'drive') a.frameDrive(1 / 60); else if (a.state === 'garage') a.garage.update(1 / 60); a.input.endFrame(); } } finally { a.post.render = pr; } }, sec);

const A = await open('Alice'), B = await open('Bob');
ok(true, 'game boots in two pages');

// free roam: hold W for 6 simulated seconds
await A.click('[data-a=drive]');
await A.keyboard.down('w'); await sim(A, 6); await A.keyboard.up('w');
const spd = await A.evaluate('__app.session.player.veh.speedKmh');
ok(spd > 60, `free roam: car accelerates (${spd.toFixed(0)} km/h after 6 s)`);

// garage: buy a part
await A.evaluate('__app.openGarage()');
const cash0 = await A.evaluate('__app.career.s.cash');
await A.click('[data-tab=engine]'); await A.click('[data-path="parts.airFilter"][data-v="2"]');
await A.click('[data-a=install]'); await sim(A, 3);
const after = await A.evaluate('({ cash: __app.career.s.cash, lvl: __app.career.cfg.parts.airFilter, saved: JSON.parse(localStorage.getItem("streetLegends.save.v1")).garage.hatch88.cfg.parts.airFilter })');
ok(after.cash === cash0 - 700 && after.lvl === 2 && after.saved === 2, `garage: air filter installed, $700 charged and saved (cash ${cash0} -> ${after.cash})`);

// multiplayer
for (const p of [A, B]) await p.evaluate(port => { __app.toMenu(); __app.net.connect(`ws://localhost:${port}/ws`); }, PORT);
await A.waitForFunction('__app.net.connected'); await B.waitForFunction('__app.net.connected');
ok(true, 'both clients connected to the server');
await A.evaluate('__app.net.createRoom(false)');
await A.waitForFunction('__app.net.room');
await B.waitForFunction('__app.net.rooms.length > 0');
await B.evaluate('__app.net.joinRoom(__app.net.rooms[0].id)');
await A.waitForFunction('__app.net.room && __app.net.room.players.length === 2');
ok(true, 'Bob joined Alice\'s public room');
await B.evaluate('__app.net.chat("gg")');
await A.waitForFunction('__app.net.chatLog.some(m => m.from === "Bob" && m.text === "gg")');
ok(true, 'chat delivered');
// free roam together: each sees the other's car
for (const p of [A, B]) await p.evaluate('__app.startDrive()');
await sim(A, 1); await sim(B, 1); await A.waitForTimeout(500); await sim(A, 1);
const ghosts = await A.evaluate('__app.session.remote.size');
ok(ghosts === 1, 'remote player car is shown in free roam');
// online race
await A.evaluate('__app.net.setEvent("e_city1")');
await B.evaluate('__app.net.toggleReady()');
await A.waitForFunction('__app.net.room.players.find(p => p.name === "Bob").ready');
await A.evaluate('__app.net.startRace()');
await A.waitForFunction('__app.session.race && __app.session.race.online', null, { timeout: 10000 });
await B.waitForFunction('__app.session.race && __app.session.race.online', null, { timeout: 10000 });
const grid = await Promise.all([A, B].map(p => p.evaluate('({ st: __app.session.race.state, x: __app.session.player.veh.pos.x, z: __app.session.player.veh.pos.z })')));
ok(grid.every(g => g.st === 'grid') && Math.hypot(grid[0].x - grid[1].x, grid[0].z - grid[1].z) > 3, 'online race started on separate grid slots');
await A.screenshot({ path: path.join(os.tmpdir(), 'sl-e2e-race.png') });

ok(errors.length === 0, 'no page errors' + (errors.length ? ':\n  ' + errors.slice(0, 10).join('\n  ') : ''));
await browser.close(); srv.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
