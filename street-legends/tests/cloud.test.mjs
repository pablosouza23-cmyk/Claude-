// Cloud save integration test: the game's real Career + Cloud classes talking to the real
// SQL migrations (local PostgreSQL, RLS on) through a supabase-js stand-in.
// Covers: account creation on first sign-in, server-validated purchases and upgrades,
// rewards, offline retries (exactly-once), a reload with queued operations, restoring the
// account on a second device, conflict handling between devices, settings sync, sign-out.
import crypto from 'node:crypto';
import { startCluster, fakeSupabase, MemoryStorage } from './lib/pgcluster.mjs';
import { Career } from '../js/game/career.js';
import { Cloud } from '../js/cloud/cloud.js';
import { carById } from '../js/data/cars.js';
import { upgradePrice } from '../js/data/parts.js';
import { eventById } from '../js/race/events.js';

const db = await startCluster();
if (!db) { console.log('SKIP: PostgreSQL server binaries not found'); process.exit(0); }
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clone = o => JSON.parse(JSON.stringify(o));

const uid = crypto.randomUUID();
await db.sql(`insert into auth.users (id, email) values ($1, 'driver@example.com')`, [uid]);
const user = { id: uid, email: 'driver@example.com', user_metadata: { full_name: 'Test Driver', avatar_url: 'https://lh3.googleusercontent.com/a/test', provider_id: 'g-1' }, app_metadata: { provider: 'google' } };

// a "device": its own storage, its own Career and Cloud, sharing the database
function device(name, net = { down: false, calls: 0 }, storage = new MemoryStorage()) {
  const career = new Career(storage);
  const app = { settings: { fov: 62 }, applyCloudSettings(r) { this.settings = { ...this.settings, ...r }; this.remoteApplied = r; } };
  const cloud = new Cloud({ app, career, storage, config: { supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon' }, createClient: () => fakeSupabase(db, user, net), opWait: 300, toast: () => {} });
  return { name, career, cloud, net, storage, app };
}

try {
  // ---- device 1: first sign-in creates the account ----
  const d1 = device('laptop');
  d1.career.s.cash = 999999; d1.career.save(); // a tampered guest save must not leak into the account
  await d1.cloud.init();
  ok(d1.cloud.signedIn && d1.career.mode === 'cloud', 'session recovered on start-up, cloud mode active');
  ok(d1.career.s.cash === 15000 && d1.career.s.name === 'Test Driver' && /^SL-/.test(d1.career.s.playerId), 'new account created from the Google profile ($15,000, name, player ID)');

  // money for the test, granted through the server ledger
  await db.sql(`select sl_private.move_cash($1, gen_random_uuid(), 'test_grant', 100000)`, [uid]);
  await d1.cloud.resync();
  const buy = await d1.career.buyCar('silvia');
  ok(buy.ok && !buy.queued && d1.career.owned('silvia') && d1.career.s.cash === 115000 - carById('silvia').price, 'buy car through the server: cash and garage updated from the server reply');

  // ---- workshop upgrade ----
  const cfg = clone(d1.career.cfg); cfg.parts.ecu = 1; cfg.parts.intake = 2; cfg.visual.paint = '#1e63d6'; cfg.visual.rims = 'mesh';
  const price = upgradePrice(carById('silvia'), d1.career.cfg, cfg);
  const cash0 = d1.career.s.cash;
  const up = await d1.career.installUpgrade(cfg);
  ok(up.ok && d1.career.s.cash === cash0 - price && d1.career.cfg.visual.paint === '#1e63d6', `upgrade installed and charged $${price} by the server`);
  const srv = (await db.sql(`select config from public.player_garage where player_id = $1 and car_id = 'silvia'`, [uid]))[0].config;
  ok(srv.parts.intake === 2 && srv.visual.rims === 'mesh', 'vehicle configuration stored in player_garage');

  // ---- offline: operation queued, retried, applied once ----
  d1.net.down = true;
  const cfg2 = clone(d1.career.cfg); cfg2.nitro = 1;
  const p2 = upgradePrice(carById('silvia'), d1.career.cfg, cfg2);
  const cashBefore = d1.career.s.cash;
  const r2 = await d1.career.installUpgrade(cfg2);
  ok(r2.ok && r2.queued && d1.career.cfg.nitro === 1 && d1.cloud.status === 'offline', 'offline install is applied locally and queued');
  await sleep(1500); // a couple of failed retries
  d1.net.down = false; d1.cloud.backoff = 0; await d1.cloud.pump();
  const ledger = await db.sql(`select count(*)::int as n from public.transactions where player_id = $1 and kind = 'upgrade' and amount = $2`, [uid, -p2]);
  ok(ledger[0].n === 1 && d1.career.s.cash === cashBefore - p2 && d1.cloud.status === 'online', 'after reconnecting the queued purchase is applied exactly once');

  // ---- race reward + progress autosave ----
  const ev = eventById('e_city1');
  const rw = await d1.career.claimEventReward(ev, { place: 1, clean: false, cash: 6000, xp: 600, rep: 50, time: 130 });
  ok(rw.ok && d1.career.s.eventsDone.e_city1 === 1, 'event reward granted by the server and recorded as completed');
  d1.career.stat('km', 12.5); d1.career.stat('topSpeed', 214, 'max'); d1.career.s.discovered = ['Downtown', 'Harbor'];
  await d1.cloud.flushProgress();
  const pr = (await db.sql(`select stats, unlocked_locations, version from public.player_progress where player_id = $1`, [uid]))[0];
  ok(pr.stats.km === 12.5 && pr.stats.topSpeed === 214 && pr.unlocked_locations.length === 2, 'progress (stats, discovered locations) autosaved to player_progress');

  // ---- settings sync ----
  d1.cloud.saveSettings({ fov: 75, units: 'mph' }); await sleep(1800);
  // ---- reload with a pending operation (survives page reload / app restart) ----
  d1.net.down = true;
  const cfg3 = clone(d1.career.cfg); cfg3.visual.neon = '#00e5ff';
  await d1.career.installUpgrade(cfg3);
  const pending = JSON.parse(d1.storage.getItem('streetLegends.cloud.queue') || '[]').length;
  d1.cloud.stopLoops();
  const d1b = device('laptop-after-reload', { down: false, calls: 0 }, d1.storage);
  await d1b.cloud.init(); await d1b.cloud.whenIdle();
  const neon = (await db.sql(`select config -> 'visual' ->> 'neon' as n from public.player_garage where player_id = $1 and car_id = 'silvia'`, [uid]))[0].n;
  ok(pending >= 1 && neon === '#00e5ff' && d1b.cloud.queue.length === 0, `operation queued before a reload is sent after restart (${pending} pending → 0)`);

  // ---- device 2: same account, fresh install ----
  const d2 = device('phone');
  await d2.cloud.init();
  const a = d1b.career.s, b = d2.career.s;
  ok(b.cash === a.cash && Object.keys(b.garage).sort().join() === Object.keys(a.garage).sort().join(), `second device restores cash ($${b.cash}) and garage (${Object.keys(b.garage).join(', ')})`);
  ok(b.garage.silvia.cfg.visual.paint === '#1e63d6' && b.garage.silvia.cfg.nitro === 1 && b.garage.silvia.cfg.visual.neon === '#00e5ff', 'vehicle customisation restored on the second device');
  ok(b.stats.km === 12.5 && b.eventsDone.e_city1 === 1 && b.level === a.level && b.xp === a.xp, 'progress, level and XP restored on the second device');
  ok(d2.app.remoteApplied && d2.app.remoteApplied.fov === 75, 'settings from the first device applied on the second');

  // ---- conflicts between devices ----
  d1b.career.stat('km', 5); d1b.career.stat('topSpeed', 250, 'max');
  d2.career.stat('nitroUsed', 3); d2.career.stat('km', 1);
  await d1b.cloud.flushProgress(); await d2.cloud.flushProgress();
  const merged = (await db.sql(`select stats from public.player_progress where player_id = $1`, [uid]))[0].stats;
  ok(merged.topSpeed === 250 && merged.nitroUsed === 3 && merged.km >= 17.5, `concurrent saves from two devices merged (topSpeed ${merged.topSpeed}, nitro ${merged.nitroUsed}, km ${merged.km})`);
  // garage edited on device 1, then device 2 tries with its stale copy
  const c1 = clone(d1b.career.cfg); c1.visual.tint = 0.6; await d1b.career.installUpgrade(c1);
  const c2 = clone(d2.career.cfg); c2.visual.tint = 0.1;
  const stale = await d2.career.installUpgrade(c2);
  ok(!stale.ok && /conflict/.test(stale.reason) && d2.career.cfg.visual.tint === 0.6, 'stale garage edit rejected; the device reloads the newer configuration');

  // ---- cheating attempts from the client ----
  d2.career.s.cash = 10_000_000; // local edit
  const v12 = clone(d2.career.cfg); v12.engine = 'V12_65'; // $120,000 swap the account cannot afford
  const exp = await d2.career.installUpgrade(v12);
  const srvCash = (await db.sql(`select cash from public.player_economy where player_id = $1`, [uid]))[0].cash;
  ok(!exp.ok && Number(srvCash) === d1b.career.s.cash && d2.career.s.cash === Number(srvCash), 'locally edited cash is ignored: the server refuses and the real balance is restored');

  // ---- sign out ----
  await d2.cloud.signOut();
  ok(!d2.cloud.signedIn && d2.career.mode === 'guest', 'sign out returns to the local guest profile');
  d1b.cloud.stopLoops(); d2.cloud.stopLoops();
} catch (e) {
  console.log('FAIL exception:', e.stack); fails++;
} finally { await db.stop(); }
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
