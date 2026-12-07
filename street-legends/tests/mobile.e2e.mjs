// Phone end-to-end test (optional, needs Playwright + Chromium): node tests/mobile.e2e.mjs
// Builds dist/ against a fake backend (requests are answered here, nothing leaves the
// machine), opens /play/ on an emulated phone in landscape and checks: the founder banner,
// the founder claim on "Play" (fully tuned hypercar selected and spawned), the touch
// controls (gas pedal accelerates, steering pad steers), the compact HUD sizes and the
// full-screen request. Screenshots go to $SL_SHOTS (if set).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { carById } from '../js/data/cars.js';
import { defaultConfig } from '../js/data/parts.js';

const require = createRequire(import.meta.url);
let chromium, devices;
try { ({ chromium, devices } = require('playwright')); } catch (e) { console.log('SKIP: playwright is not installed'); process.exit(0); }
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FAKE = 'https://fake-backend.lovable.cloud';
execFileSync('node', ['tools/build.mjs'], { cwd: ROOT, env: { ...process.env, SUPABASE_URL: FAKE, SUPABASE_ANON_KEY: 'sb_publishable_test' }, stdio: 'pipe' });
const DIST = path.join(ROOT, 'dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.webmanifest': 'application/manifest+json', '.ktx2': 'image/ktx2', '.bin': 'application/octet-stream' };
const server = http.createServer((req, res) => {
  let f = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!f.startsWith(DIST) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, r));
const PORT = server.address().port;

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const shots = process.env.SL_SHOTS;
const shot = async (p, n) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await p.screenshot({ path: path.join(shots, n + '.png') }); } };

// fake backend: the founder reward is still available, the first claim wins
const car = carById('hyper'), cfg = defaultConfig(car);
for (const k of Object.keys(cfg.parts)) cfg.parts[k] = 3;
Object.assign(cfg, { nitro: 3, tyres: 'slick', tyreWidth: 355, weight: 3, boost: 1.4 });
cfg.susp.level = 3; cfg.trans.level = 3; cfg.trans.clutch = 3; cfg.brakes.level = 2; Object.assign(cfg.visual, { widebody: true, spoiler: 3, plate: 'FOUNDER' });
let claimed = false, claims = 0;
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7 landscape'] });
await ctx.addInitScript(() => {
  localStorage.setItem('streetLegends.settings.v1', JSON.stringify({ quality: 'low', shadows: false, traffic: 2 }));
  window.__fsRequests = 0;
  const orig = Element.prototype.requestFullscreen;
  Element.prototype.requestFullscreen = function (o) { window.__fsRequests++; return orig ? orig.call(this, o).catch(() => {}) : Promise.resolve(); };
});
await ctx.route(FAKE + '/**', async route => {
  const u = route.request().url();
  if (u.includes('/rpc/founder_status')) return route.fulfill({ json: { claimed, car: 'hyper', mine: false } });
  if (u.includes('/rpc/claim_founder_reward')) { claims++; const first = !claimed; claimed = true; return route.fulfill({ json: first ? { ok: true, car: 'hyper', config: cfg, code: 'c0de' } : { ok: false, reason: 'already_claimed' } }); }
  return route.fulfill({ status: 404, json: { message: 'not in fake backend' } });
});
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', e => errors.push(e.message));
p.on('console', m => { if (m.type() === 'error' && !/ReadPixels|404|Failed to load resource/.test(m.text())) errors.push(m.text()); });
await p.goto(`http://localhost:${PORT}/play/`);
await p.waitForFunction('window.__app && __app.state === "menu"', null, { timeout: 180000 });
await p.waitForFunction('document.querySelector("#founder") && document.querySelector("#founder").textContent.includes("FOUNDER REWARD")', null, { timeout: 15000 }).catch(() => {});
ok(await p.evaluate('document.body.classList.contains("touchdev") && !!__app.touch'), 'phone detected: touch controls created');
ok(await p.evaluate('document.querySelector("#founder").textContent.includes("FOUNDER REWARD")'), 'menu shows the founder reward is still available');
const menuFits = await p.evaluate(() => { const b = [...document.querySelectorAll('.menu .items .btn')].map(e => e.getBoundingClientRect()); return b.every(r => r.bottom <= innerHeight && r.right <= innerWidth); });
ok(menuFits, 'all menu buttons fit on a landscape phone screen');
await shot(p, 'mobile-menu');

// press Play: the claim runs first, then the fully tuned car is spawned
await p.tap('[data-a=drive]');
await p.waitForFunction('__app.state === "drive"', null, { timeout: 20000 });
const st = await p.evaluate(() => ({ cur: __app.career.s.current, parts: __app.career.cfg.parts, spawned: __app.session.player.veh.spec.engine.id, pop: !!document.querySelector('.founder-pop'), code: JSON.parse(localStorage.getItem('streetLegends.founder') || 'null'), fs: window.__fsRequests }));
ok(st.cur === 'hyper' && Object.values(st.parts).every(v => v === 3) && st.spawned === 'V12_65', 'first Play wins: fully tuned Aurelion Vortex Hyper selected and spawned');
ok(st.pop && st.code && st.code.code === 'c0de', 'winner sees the founder message; the code is kept for signing in later');
ok(st.fs > 0, `full screen requested on tap (${st.fs}x)`);
await shot(p, 'mobile-founder');
await p.tap('.founder-pop button');

// compact HUD
const hud = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); return { g: r('.hud-gauge'), m: r('.hud-mini'), h: innerHeight, w: innerWidth }; });
ok(hud.g.height <= hud.h * 0.4 && hud.m.height <= hud.h * 0.32, `HUD fits the phone: gauge ${Math.round(hud.g.height)} px, map ${Math.round(hud.m.height)} px of ${hud.h} px`);
const sim = sec => p.evaluate(sec => { const a = __app, pr = a.post.render; a.post.render = () => {};
  try { for (let i = 0; i < sec * 60; i++) { a.frameDrive(1 / 60); a.input.endFrame(); } } finally { a.post.render = pr; } }, sec);
// touch the GAS pedal (real pointer events on the button)
const gas = await p.locator('.tc-gas').boundingBox();
await p.mouse.move(gas.x + gas.width / 2, gas.y + gas.height / 2); await p.mouse.down();
await sim(4);
const spd = await p.evaluate('__app.session.player.veh.speedKmh');
await p.mouse.up();
ok(spd > 50, `GAS pedal accelerates the car (${spd.toFixed(0)} km/h after 4 s)`);
// steering pad: press on its right side
const pad = await p.locator('.tc-pad').boundingBox();
await p.mouse.move(pad.x + pad.width * 0.9, pad.y + pad.height / 2); await p.mouse.down();
await sim(0.5);
const steer = await p.evaluate('({ t: __app.input.touchSteer, s: __app.session.player.veh.input.steer })');
await shot(p, 'mobile-drive');
await p.mouse.up();
ok(steer.t > 0.5 && steer.s > 0.05, `steering pad steers right (pad ${steer.t.toFixed(2)}, wheel ${steer.s.toFixed(2)})`);
ok(await p.evaluate('__app.input.touchSteer === null'), 'releasing the pad centres the steering');
// pause button
await p.locator('.tc-top .tc-b', { hasText: '⏸' }).dispatchEvent('pointerdown', { pointerId: 9 });
await sim(0.05);
await p.locator('.tc-top .tc-b', { hasText: '⏸' }).dispatchEvent('pointerup', { pointerId: 9 });
ok(await p.evaluate('__app.paused === true'), 'pause button pauses the game');
ok(claims === 1, 'founder reward claimed once');
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));

await browser.close(); server.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
