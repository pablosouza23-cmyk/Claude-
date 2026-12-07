// Database test: applies supabase/migrations/* to a throwaway local PostgreSQL 16 cluster
// (Unix socket only, no TCP) with a small Supabase shim, then checks Row Level Security,
// privileges, server-side pricing (against the game's own upgradePrice), config validation,
// idempotent retries, conflict detection, reward rules and signed online rewards.
// Needs PostgreSQL server binaries (initdb/pg_ctl) and `npm install` (pg).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { CARS, ENGINES, carById } from '../js/data/cars.js';
import * as P from '../js/data/parts.js';
import { mulberry32 } from '../js/util/noise.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const BIN = fs.readdirSync('/usr/lib/postgresql').map(v => `/usr/lib/postgresql/${v}/bin`).find(d => fs.existsSync(d + '/initdb'));
if (!BIN) { console.log('SKIP: PostgreSQL server binaries not found'); process.exit(0); }
const asRoot = process.getuid && process.getuid() === 0;
const run = (cmd, args) => execFileSync(asRoot ? 'runuser' : cmd, asRoot ? ['-u', 'postgres', '--', cmd, ...args] : args, { stdio: 'pipe' }).toString();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sl-db-'));
if (asRoot) execFileSync('chown', ['postgres', dir]);
run(`${BIN}/initdb`, ['-D', dir + '/data', '-U', 'postgres', '--auth=trust', '-E', 'UTF8']);
run(`${BIN}/pg_ctl`, ['-D', dir + '/data', '-o', `-k ${dir} -c listen_addresses=''`, '-w', '-l', dir + '/log', 'start']);
const stop = () => { try { run(`${BIN}/pg_ctl`, ['-D', dir + '/data', '-m', 'fast', 'stop']); } catch (e) { /* already stopped */ } };
process.on('exit', stop);

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const db = new pg.Pool({ host: dir, user: 'postgres', database: 'postgres', max: 6 });
const sql = (q, p) => db.query(q, p).then(r => r.rows);
// run a query as a signed-in player (exactly what PostgREST does with the user's JWT)
async function as(uid, q, p = [], meta = {}) {
  const c = await db.connect();
  try {
    await c.query('begin');
    await c.query(`set local role ${uid ? 'authenticated' : 'anon'}`);
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(uid ? { sub: uid, role: 'authenticated', email: meta.email || 'p@example.com', user_metadata: meta } : { role: 'anon' })]);
    const r = await c.query(q, p); await c.query('commit'); return r.rows;
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}
const fail = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };
const rpc = async (uid, fn, args = []) => (await as(uid, `select public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(',')}) as r`, args))[0].r;
const uuid = () => crypto.randomUUID();

try {
  // ---- migrations ----
  await sql(fs.readFileSync(path.join(ROOT, 'supabase/tests/supabase_shim.sql'), 'utf8'));
  for (const f of fs.readdirSync(path.join(ROOT, 'supabase/migrations')).sort()) await sql(fs.readFileSync(path.join(ROOT, 'supabase/migrations', f), 'utf8'));
  ok(true, 'migrations apply cleanly on PostgreSQL ' + (await sql('show server_version'))[0].server_version);

  const A = uuid(), B = uuid();
  await sql(`insert into auth.users (id, email) values ($1, 'a@example.com'), ($2, 'b@example.com')`, [A, B]);
  const sA = await (async () => (await as(A, 'select public.bootstrap_player() as r', [], { full_name: 'Alice <script>', avatar_url: 'https://lh3.googleusercontent.com/a/x', provider_id: 'google-123' }))[0].r)();
  await rpc(B, 'bootstrap_player');
  ok(sA.economy.cash === 15000 && sA.garage.length === 1 && sA.garage[0].car_id === 'hatch88' && sA.player.level === 1, 'new account: $15,000 and the starter car');
  ok(sA.player.username === 'Alice script' && sA.player.google_id === 'google-123' && /^SL-[0-9A-F]{8}$/.test(sA.player.public_id), `profile from Google metadata, sanitised name, public id ${sA.player.public_id}`);
  const again = await rpc(A, 'bootstrap_player');
  ok(again.economy.cash === 15000 && again.garage.length === 1, 'bootstrap is idempotent (second login keeps progress)');
  ok(sA.progress.unlocked_vehicles.length === CARS.filter(c => (c.unlockLevel || 1) <= 1).length, 'unlocked vehicles derived from level');

  // ---- row level security & privileges ----
  ok((await as(A, 'select id from public.players')).length === 1, 'player sees only their own players row');
  ok((await as(A, 'select * from public.player_garage where player_id = $1', [B])).length === 0, "player cannot read another player's garage");
  ok((await as(A, 'select * from public.transactions where player_id = $1', [B])).length === 0, "player cannot read another player's transactions");
  ok(/permission denied/.test(await fail(() => as(null, 'select * from public.players'))), 'anonymous users cannot read players');
  ok(/permission denied/.test(await fail(() => as(A, 'update public.player_economy set cash = 9999999'))), 'cannot write cash directly');
  ok(/permission denied/.test(await fail(() => as(A, 'update public.players set level = 99 where id = $1', [A]))), 'cannot change own level / xp');
  ok(/permission denied/.test(await fail(() => as(A, `insert into public.player_garage (player_id, car_id, config) values ($1, 'f40', '{}')`, [A]))), 'cannot insert cars directly');
  ok(/permission denied/.test(await fail(() => as(A, `delete from public.transactions`))), 'cannot delete ledger rows');
  ok(/permission denied/.test(await fail(() => as(A, 'select * from public.server_secrets'))), 'server secrets are not readable');
  ok(/permission denied/.test(await fail(() => as(A, `select sl_private.move_cash($1, gen_random_uuid(), 'x', 1000000)`, [A]))), 'internal functions are not callable');
  ok(/permission denied/.test(await fail(() => as(null, 'select public.buy_car(gen_random_uuid(), $1)', ['silvia']))), 'anonymous users cannot call game functions');
  await as(A, 'update public.players set username = $1 where id = $2', ['Alice', A]);
  ok((await as(A, 'select username from public.players'))[0].username === 'Alice', 'player can rename themselves');
  ok(/check constraint/.test(await fail(() => as(A, 'update public.players set username = $1 where id = $2', ['<b>x', A]))), 'invalid username rejected');
  await as(B, 'update public.players set username = $1 where id = $2', ['Hacked', A]);
  ok((await as(A, 'select username from public.players'))[0].username === 'Alice', "cannot rename another player");
  await as(A, `insert into public.player_settings (player_id, settings) values ($1, '{"fov":70}') on conflict (player_id) do update set settings = excluded.settings, updated_at = now()`, [A]);
  ok((await as(A, 'select settings from public.player_settings'))[0].settings.fov === 70, 'settings cloud-saved via upsert on own row');
  ok(/row-level security/.test(await fail(() => as(A, `insert into public.player_settings (player_id, settings) values ($1, '{}')`, [B]))), "cannot write another player's settings");

  // ---- server pricing == client pricing ----
  const rng = mulberry32(42);
  const pick = a => a[Math.floor(rng() * a.length)];
  const randomCfg = (car) => {
    const c = P.normaliseConfig(car, P.defaultConfig(car)); c.visual.plate = 'SL-1000'; c.visual.number = 7;
    if (rng() < 0.5) c.engine = pick(Object.keys(ENGINES));
    for (const k of P.ENGINE_PART_KEYS) if (rng() < 0.4) c.parts[k] = Math.floor(rng() * 4);
    if (rng() < 0.4) c.induction = pick(Object.keys(P.INDUCTION));
    const maxB = P.INDUCTION[c.induction].maxBoost * P.ENGINE_PARTS.ecu.boostCtl[c.parts.ecu];
    c.boost = c.induction === 'none' ? 0 : Math.round(rng() * maxB * 20) / 20;
    if (c.boost > maxB) c.boost = 0;
    c.nitro = Math.floor(rng() * 4); c.tyres = pick(Object.keys(P.TYRES));
    c.visual.widebody = rng() < 0.3;
    const maxW = c.visual.widebody ? 355 : Math.max(c.tyreWidth, Math.floor(car.body.wid * 150 / 5) * 5);
    if (rng() < 0.5) c.tyreWidth = 165 + 5 * Math.floor(rng() * ((maxW - 165) / 5 + 1));
    c.pressure = Math.round((1.6 + rng() * 1.2) * 20) / 20; c.rimSize = pick(P.RIM_SIZES); c.rimOffset = Math.floor(rng() * 40) - 10;
    c.susp.level = Math.floor(rng() * 4); c.susp.rideHeight = -0.05; c.trans.level = Math.floor(rng() * 4); c.trans.clutch = Math.floor(rng() * 4);
    c.trans.diff = pick(Object.keys(P.DIFFS)); c.brakes.level = Math.floor(rng() * 3); c.weight = Math.floor(rng() * 4);
    for (const k of ['frontBumper', 'rearBumper', 'skirts', 'spoiler', 'hood', 'mirrors', 'headlights', 'taillights', 'livery']) if (rng() < 0.4) c.visual[k] = Math.floor(rng() * P.VISUAL[k].length);
    if (rng() < 0.3) c.visual.paint = pick(['#ff0000', '#00ff00', '#123456']);
    if (rng() < 0.3) c.visual.finish = pick(P.VISUAL.finish);
    if (rng() < 0.3) c.visual.rims = pick(P.VISUAL.rims);
    if (rng() < 0.3) c.visual.neon = pick([null, '#00e5ff']);
    if (rng() < 0.2) c.visual.tint = 0.6;
    if (rng() < 0.2) c.visual.plate = 'TUNED';
    return c;
  };
  let mism = 0, n = 0, rejected = 0;
  for (const car of CARS) for (let k = 0; k < 40; k++) {
    const a = randomCfg(car), b = randomCfg(car);
    const js = P.upgradePrice(car, a, b);
    const db1 = +(await sql('select sl_private.upgrade_price($1, $2) as p', [a, b]))[0].p;
    n++; if (js !== db1) { mism++; if (mism < 4) console.log('     mismatch', car.id, js, db1); }
    const v = await fail(() => sql('select sl_private.validate_cfg($1, $2)', [car.id, b]));
    if (v) { rejected++; if (rejected < 4) console.log('     valid config rejected:', car.id, v); }
  }
  ok(mism === 0, `server upgrade_price matches the game's upgradePrice on ${n} random config pairs`);
  ok(rejected === 0, `server accepts all ${n} valid random configs`);
  let stockOk = 0; for (const car of CARS) { const s = P.normaliseConfig(car, P.defaultConfig(car)); if (!(await fail(() => sql('select sl_private.validate_cfg($1, $2)', [car.id, s])))) stockOk++; }
  ok(stockOk === CARS.length, 'every stock config validates');
  const hatch = carById('hatch88');
  const bad = (f) => { const c = P.normaliseConfig(hatch, P.defaultConfig(hatch)); f(c); return c; };
  const badCases = {
    'boost above the ECU limit': c => { c.induction = 'single'; c.boost = 3; },
    'part level 4': c => { c.parts.pistons = 4; },
    'unknown part': c => { c.parts.warpDrive = 1; },
    'unknown engine': c => { c.engine = 'W16'; },
    'wrong number of gear ratios': c => { c.trans.ratios = [3, 2]; },
    'tyres wider than the arches': c => { c.tyreWidth = 345; },
    'script in a colour': c => { c.visual.paint = '<img src=x>'; },
    'lower-case plate': c => { c.visual.plate = 'abc'; },
    'camber -20°': c => { c.susp.camberF = -20; },
  };
  for (const [name, f] of Object.entries(badCases)) ok(!!(await fail(() => sql('select sl_private.validate_cfg($1, $2)', ['hatch88', bad(f)]))), `rejects config: ${name}`);

  // ---- purchases ----
  const cheapLocked = CARS.filter(c => (c.unlockLevel || 1) > 1).sort((a, b) => a.price - b.price)[0];
  ok(/locked/.test(await fail(() => rpc(A, 'buy_car', [uuid(), cheapLocked.id]))), `cannot buy a car above your level (${cheapLocked.name})`);
  const affordable = CARS.filter(c => (c.unlockLevel || 1) <= 1 && c.price > 0 && c.price <= 15000)[0];
  const expensive = CARS.filter(c => (c.unlockLevel || 1) <= 1 && c.price > 15000)[0];
  if (expensive) ok(/insufficient_funds/.test(await fail(() => rpc(A, 'buy_car', [uuid(), expensive.id]))), 'cannot buy a car you cannot afford');
  // give A money for the remaining tests through the proper ledger (as the database owner)
  await sql(`select sl_private.move_cash($1, gen_random_uuid(), 'test_grant', 200000)`, [A]);
  const target = affordable || expensive;
  const op = uuid();
  const s1 = await rpc(A, 'buy_car', [op, target.id]);
  const s2 = await rpc(A, 'buy_car', [op, target.id]); // network retry with the same op id
  ok(s1.economy.cash === 215000 - target.price && s2.economy.cash === s1.economy.cash && s2.garage.length === 2, `buy ${target.name}: charged once even when the call is retried`);
  ok(/already_owned/.test(await fail(() => rpc(A, 'buy_car', [uuid(), target.id]))), 'cannot buy the same car twice');
  ok(s1.progress.current_car === target.id, 'bought car becomes the current car');
  const bought = s1.garage.find(g => g.car_id === target.id);
  ok(/^SL-\d{4}$/.test(bought.config.visual.plate) && !(await fail(() => sql('select sl_private.validate_cfg($1, $2)', [target.id, bought.config]))), 'purchased car gets a valid stock config from the server');

  // ---- upgrades ----
  const before = bought.config, after = JSON.parse(JSON.stringify(before));
  after.parts.ecu = 2; after.parts.intake = 1; after.induction = 'twin'; after.boost = 1.2; after.visual.paint = '#00ff00'; after.susp.level = 2; after.susp.camberF = -2.5;
  const priceJs = P.upgradePrice(target, P.normaliseConfig(target, before), P.normaliseConfig(target, after));
  const u1 = await rpc(A, 'install_upgrade', [uuid(), target.id, after, bought.version]);
  ok(+u1.charged === priceJs && u1.economy.cash === s1.economy.cash - priceJs, `install upgrade charged $${priceJs} (same as the workshop shows)`);
  ok(/conflict/.test(await fail(() => rpc(A, 'install_upgrade', [uuid(), target.id, after, bought.version]))), 'stale garage version from another device is rejected (conflict)');
  const tampered = JSON.parse(JSON.stringify(after)); tampered.boost = 5;
  ok(/bad_config/.test(await fail(() => rpc(A, 'install_upgrade', [uuid(), target.id, tampered, bought.version + 1]))), 'tampered config (5 bar boost) rejected');
  const notMine = CARS.find(c => !s1.garage.some(g => g.car_id === c.id));
  ok(/not_owned/.test(await fail(() => rpc(A, 'install_upgrade', [uuid(), notMine.id, P.normaliseConfig(notMine, P.defaultConfig(notMine)), 1]))), 'cannot modify a car you do not own');
  const free = JSON.parse(JSON.stringify(after)); free.susp.camberF = -3; free.brakes.bias = 0.7;
  const u2 = await rpc(A, 'install_upgrade', [uuid(), target.id, free, bought.version + 1]);
  ok(+u2.charged === 0 && u2.economy.cash === u1.economy.cash, 'free tuning changes are saved at no cost');

  // ---- damage, repairs, service ----
  await rpc(A, 'report_drive', [target.id, 0.4, 3.5]);
  await rpc(A, 'report_drive', [target.id, 0.1, 1]); // a lower damage report must not "repair" the car
  let g = (await rpc(A, 'get_state')).garage.find(x => x.car_id === target.id);
  ok(Math.abs(g.damage - 0.4) < 1e-6 && Math.abs(g.km - 4.5) < 1e-4, 'damage can only increase without paying; km accumulates');
  const r = await rpc(A, 'repair_car', [uuid(), target.id]);
  const expectCost = Math.round(250 + 0.4 * Math.max(8000, target.price * 0.12));
  ok(Math.abs(+r.charged - expectCost) <= 1 && r.garage.find(x => x.car_id === target.id).damage === 0, `repair charged $${r.charged} (client formula $${expectCost}) and cleared damage`);

  // ---- rewards ----
  const ev = (await import('../js/race/events.js')).eventById('e_city1');
  const c1 = await rpc(A, 'claim_event_reward', [uuid(), 'e_city1', 1, true, 120.5]);
  ok(+c1.cash === Math.round(ev.reward[0] * 1.1) && +c1.xp === ev.xp, `event reward from the catalogue ($${c1.cash}, ${c1.xp} XP, clean bonus)`);
  ok(/too_fast/.test(await fail(() => rpc(A, 'claim_event_reward', [uuid(), 'e_city1', 1, false, 1]))), 'second claim before the event could be finished is refused');
  ok(/locked/.test(await fail(() => rpc(B, 'claim_event_reward', [uuid(), 'e_ring', 1, false, 1]))), 'cannot claim rewards for locked events');
  ok(/unknown_event/.test(await fail(() => rpc(B, 'claim_event_reward', [uuid(), 'e_fake', 1, false, 1]))), 'unknown events refused');
  ok(/bad_place/.test(await fail(() => rpc(B, 'claim_event_reward', [uuid(), 'e_city1', 0, false, 1]))), 'invalid placing refused');
  const a1 = await rpc(A, 'claim_achievement', [uuid(), 'first_win']);
  ok(a1.progress.achievements.first_win && /already_claimed/.test(await fail(() => rpc(A, 'claim_achievement', [uuid(), 'first_win']))), 'achievement paid once');
  ok(/not_earned/.test(await fail(() => rpc(B, 'claim_achievement', [uuid(), 'first_win']))), 'achievement refused when not earned (server-checked wins)');
  ok(/not_earned/.test(await fail(() => rpc(A, 'claim_achievement', [uuid(), 'level10']))), 'level-10 achievement refused at low level');
  const d1 = await rpc(B, 'claim_daily', [uuid(), 0]);
  ok(d1.economy.cash === 15000 + 3000 && /already_claimed/.test(await fail(() => rpc(B, 'claim_daily', [uuid(), 0]))), 'daily challenge reward once per day');
  const ev2 = await rpc(B, 'claim_event_reward', [uuid(), 'e_drag1', 2, false, 14.2]);
  ok(+ev2.cash === 1200, 'a daily claim just before does not block the race reward (rate limit counts races only)');
  const x1 = await rpc(B, 'add_activity_xp', [uuid(), 999999]);
  const x2 = await rpc(B, 'add_activity_xp', [uuid(), 999999]);
  const x3 = await rpc(B, 'add_activity_xp', [uuid(), 999999]);
  const x4 = await rpc(B, 'add_activity_xp', [uuid(), 999999]);
  ok(+x1.xp === 1000 && +x1.xp + +x2.xp + +x3.xp + +x4.xp === 3000, 'free-roam XP capped (1,000 per call, 3,000 per 10 minutes)');
  // level-ups happen on the server, with the bonus
  const lv = await sql('select level, xp from public.players where id = $1', [B]);
  ok(lv[0].level === 2 && (await as(B, `select count(*)::int as n from public.transactions where kind = 'level_up'`))[0].n === 1, 'level up computed by the server with its bonus');

  // ---- signed online race rewards ----
  const secret = crypto.randomBytes(24).toString('hex');
  await sql(`insert into public.server_secrets (name, value) values ('race_result_key', $1)`, [secret]);
  const pidA = (await rpc(A, 'get_state')).player.public_id;
  const sign = obj => { const s = JSON.stringify(obj); return [s, crypto.createHmac('sha256', secret).update(s).digest('hex')]; };
  const [pl, sig] = sign({ race: 'r42', pid: pidA, place: 1, cash: 9000, xp: 800, rep: 50, exp: Math.floor(Date.now() / 1000) + 600 });
  const o1 = await rpc(A, 'claim_online_reward', [uuid(), pl, sig]);
  ok(+o1.cash === 9000, 'signed online race reward accepted');
  ok(/duplicate key/.test(await fail(() => rpc(A, 'claim_online_reward', [uuid(), pl, sig]))), 'online reward cannot be replayed');
  const [pl2] = sign({ race: 'r43', pid: pidA, place: 1, cash: 99999, xp: 1, rep: 1, exp: Math.floor(Date.now() / 1000) + 600 });
  ok(/bad_signature/.test(await fail(() => rpc(A, 'claim_online_reward', [uuid(), pl2, sig]))), 'forged online reward rejected');
  const [pl3, sig3] = sign({ race: 'r44', pid: pidA, cash: 10, xp: 1, rep: 1, exp: Math.floor(Date.now() / 1000) + 600 });
  ok(/wrong_player/.test(await fail(() => rpc(B, 'claim_online_reward', [uuid(), pl3, sig3]))), "another player's reward cannot be claimed");

  // ---- cloud save with conflict protection ----
  const v0 = (await rpc(A, 'get_state')).progress.version;
  const sv = await rpc(A, 'save_progress', [{ stats: { km: 12, topSpeed: 201 }, records: { bestDrift: 1000 }, unlocked_locations: ['city', 'harbour'] }, v0]);
  const stale = await rpc(A, 'save_progress', [{ stats: { km: 1 } }, v0]); // second device still on the old version
  ok(!sv.conflict && sv.version === v0 + 1 && stale.conflict === true && stale.progress.stats.km === 12, 'progress save is versioned: a stale device gets a conflict and the server copy');
  const sp = await rpc(A, 'save_progress', [{ current_car: 'not-mine' }, v0 + 1]);
  ok(!sp.conflict && (await rpc(A, 'get_state')).progress.current_car === target.id, "progress cannot select a car you do not own");

  // ---- concurrency: two devices spending at once ----
  const cash0 = (await rpc(A, 'get_state')).economy.cash;
  const cfgNow = (await rpc(A, 'get_state')).garage.find(x => x.car_id === target.id);
  const nx = JSON.parse(JSON.stringify(cfgNow.config)); nx.nitro = 3;
  const res = await Promise.allSettled([1, 2, 3].map(() => rpc(A, 'install_upgrade', [uuid(), target.id, nx, cfgNow.version])));
  const cash1 = (await rpc(A, 'get_state')).economy.cash;
  ok(res.filter(x => x.status === 'fulfilled').length === 1 && cash0 - cash1 === P.NITRO[3].price, 'three devices installing the same part at once: charged exactly once');
  const ledger = await sql('select sum(amount)::bigint as s from public.transactions where player_id = $1', [A]);
  ok(+ledger[0].s === cash1, 'ledger sums to the balance');

  // ---- founder reward: first player to press Play gets a fully tuned hypercar ----
  const D1 = uuid(), D2 = uuid();
  ok((await rpc(null, 'founder_status')).claimed === false, 'founder reward starts unclaimed');
  const g1 = await rpc(null, 'claim_founder_reward', [D1]);
  const fc = g1.config;
  ok(g1.ok && g1.car === 'hyper' && /^[0-9a-f]{36}$/.test(g1.code), 'first (guest) claim wins and gets a one-time code');
  ok(Object.values(fc.parts).every(v => v === 3) && fc.nitro === 3 && fc.tyres === 'slick' && fc.susp.level === 3 && fc.trans.level === 3 && fc.trans.clutch === 3 && fc.brakes.level === 2 && fc.weight === 3 && fc.visual.widebody && fc.boost === 1.4 && fc.engine === 'V12_65', 'founder car is fully tuned (every part at max)');
  const fs1 = P.computeSpec('hyper', P.normaliseConfig(carById('hyper'), fc)), fs0 = P.computeSpec('hyper', P.defaultConfig(carById('hyper')));
  ok(fs1.engine.peakTq > fs0.engine.peakTq * 1.5 && fs1.mass < fs0.mass, `founder car physics: ${Math.round(fs0.engine.peakTq)} -> ${Math.round(fs1.engine.peakTq)} Nm, ${Math.round(fs0.mass)} -> ${Math.round(fs1.mass)} kg`);
  ok((await rpc(null, 'claim_founder_reward', [D2])).reason === 'already_claimed', 'second guest is too late');
  ok((await rpc(A, 'claim_founder_reward', [uuid()])).reason === 'already_claimed', 'signed-in player after the winner is too late');
  const g1b = await rpc(null, 'claim_founder_reward', [D1]);
  ok(g1b.ok && g1b.again && g1b.code && g1b.code !== g1.code, 'winning device asking again gets a fresh code');
  ok(/bad_code/.test(await fail(() => rpc(B, 'redeem_founder_code', [g1.code]))), 'replaced code no longer works');
  ok(/permission denied/.test(await fail(() => rpc(null, 'redeem_founder_code', [g1b.code]))), 'redeeming needs an account');
  ok(/permission denied/.test(await fail(() => as(null, 'select * from public.founder_reward'))), 'founder table is not readable');
  const cashB = (await rpc(B, 'get_state')).economy.cash;
  const rB = await rpc(B, 'redeem_founder_code', [g1b.code]);
  const hyB = rB.garage.find(g => g.car_id === 'hyper');
  ok(hyB && Object.values(hyB.config.parts).every(v => v === 3) && rB.progress.current_car === 'hyper' && Number(rB.economy.cash) === Number(cashB), 'guest winner signs in: car moves into the account, cash unchanged');
  ok((await rpc(B, 'founder_status')).mine === true && (await rpc(A, 'founder_status')).mine === false, 'status shows who owns it (only to the owner)');
  ok(/already_claimed/.test(await fail(() => rpc(A, 'redeem_founder_code', [g1b.code]))), 'code cannot be redeemed twice');
  // race: many players press Play at the same moment
  await sql('delete from public.founder_reward');
  const racers = [A, null, null, null, null];
  const rr = await Promise.all(racers.map(u => rpc(u, 'claim_founder_reward', [uuid()])));
  ok(rr.filter(r => r.ok).length === 1 && rr.filter(r => r.reason === 'already_claimed').length === 4, 'five players at the same instant: exactly one winner');
  const ledgerB = await sql('select sum(amount)::bigint as s from public.transactions where player_id = $1', [B]);
  ok(+ledgerB[0].s === Number((await rpc(B, 'get_state')).economy.cash), 'ledger still sums to the balance after the reward');
} catch (e) {
  console.log('FAIL exception:', e.message); fails++;
} finally {
  await db.end(); stop();
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
