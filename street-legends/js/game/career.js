// Career / profile: cash, XP, level, reputation, owned cars with their configs and
// damage, achievements, daily challenges, records.
//
// Two modes:
//  * guest (default): everything runs locally and is saved in localStorage.
//  * cloud (signed in with Google through Supabase, see js/cloud/cloud.js): money, XP,
//    levels, garage and rewards are decided by the database functions; this class only
//    mirrors the server state (cached locally for offline start) and sends intents.
// The economy methods (buyCar, installUpgrade, claimEventReward, ...) are async and
// return { ok, reason?, queued? } in both modes, so callers do not care which is active.
import { CARS, carById } from '../data/cars.js';
import { defaultConfig, normaliseConfig, upgradePrice } from '../data/parts.js';

const KEY = 'streetLegends.save.v1';
const CLOUD_KEY = uid => 'streetLegends.cloud.' + uid;
export const LEVEL_XP = (lvl) => Math.round(1000 * Math.pow(lvl, 1.45));

export const ACHIEVEMENTS = [
  { id: 'first_win', name: 'First Blood', desc: 'Win your first race.', test: s => s.stats.wins >= 1, reward: 2000 },
  { id: 'wins10', name: 'Street King', desc: 'Win 10 races.', test: s => s.stats.wins >= 10, reward: 15000 },
  { id: 'drift50k', name: 'Sideways Legend', desc: 'Score 50,000 points in a single drift event.', test: s => s.records.bestDrift >= 50000, reward: 10000 },
  { id: 'speed300', name: 'Three Hundred', desc: 'Reach 300 km/h.', test: s => s.stats.topSpeed >= 300, reward: 8000 },
  { id: 'speed200', name: 'Double Ton', desc: 'Reach 200 km/h.', test: s => s.stats.topSpeed >= 200, reward: 2500 },
  { id: 'quarter10', name: 'Ten-Second Car', desc: 'Run the quarter mile in under 10 seconds.', test: s => s.records.bestQuarter && s.records.bestQuarter < 10, reward: 12000 },
  { id: 'garage5', name: 'Collector', desc: 'Own 5 cars.', test: s => Object.keys(s.garage).length >= 5, reward: 20000 },
  { id: 'swap', name: 'Heart Transplant', desc: 'Perform an engine swap.', test: s => s.stats.swaps >= 1, reward: 3000 },
  { id: 'turbo', name: 'Spooled Up', desc: 'Install a turbo or supercharger.', test: s => s.stats.inductionInstalls >= 1, reward: 2000 },
  { id: 'distance100', name: 'Road Warrior', desc: 'Drive 100 km.', test: s => s.stats.km >= 100, reward: 6000 },
  { id: 'level10', name: 'Legend in the Making', desc: 'Reach level 10.', test: s => s.level >= 10, reward: 25000 },
  { id: 'nitro', name: 'Bottled Lightning', desc: 'Use 20 full nitro bottles.', test: s => s.stats.nitroUsed >= 20, reward: 5000 },
  { id: 'clean', name: 'Clean Racer', desc: 'Win a race without hitting anything.', test: s => s.stats.cleanWins >= 1, reward: 4000 },
  { id: 'online', name: 'Connected', desc: 'Finish an online race.', test: s => s.stats.onlineRaces >= 1, reward: 3000 },
];

const DAILY_POOL = [
  { id: 'd_drift', text: 'Score {n} drift points in one event', kind: 'drift', n: [15000, 25000, 40000] },
  { id: 'd_win', text: 'Win {n} races', kind: 'wins', n: [1, 2, 3] },
  { id: 'd_speed', text: 'Hit {n} km/h', kind: 'speed', n: [180, 220, 260] },
  { id: 'd_km', text: 'Drive {n} km', kind: 'km', n: [5, 10, 20] },
  { id: 'd_near', text: 'Finish {n} events', kind: 'events', n: [2, 3, 5] },
];

function today() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
function seededPick(seed, arr) { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return arr[Math.abs(h) % arr.length]; }
const clone = o => JSON.parse(JSON.stringify(o));

export class Career {
  constructor(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
    this.storage = storage; this.listeners = [];
    this.cloud = null; this.uid = null;          // set while signed in
    this.s = this.load() || this.fresh();
    this.rollDaily();
  }
  get mode() { return this.cloud ? 'cloud' : 'guest'; }
  fresh() {
    const start = CARS.find(c => c.price === 0);
    return {
      version: 1, name: 'Driver', cash: 15000, xp: 0, level: 1, rep: 0,
      garage: { [start.id]: { cfg: defaultConfig(start), damage: 0, km: 0, bought: Date.now() } }, current: start.id,
      achievements: {}, stats: { wins: 0, races: 0, km: 0, topSpeed: 0, swaps: 0, inductionInstalls: 0, nitroUsed: 0, cleanWins: 0, onlineRaces: 0, events: 0 },
      records: { bestDrift: 0, bestQuarter: null, laps: {}, events: {} }, eventsDone: {}, discovered: [],
      daily: null, settings: null, playerId: 'p' + Math.random().toString(36).slice(2, 10), friends: [], created: Date.now(),
    };
  }
  sanitize(s) {
    for (const [id, g] of Object.entries(s.garage)) { const car = carById(id); if (!car) delete s.garage[id]; else g.cfg = normaliseConfig(car, g.cfg); }
    if (!s.garage[s.current]) s.current = Object.keys(s.garage)[0];
    const f = this.fresh(); const out = Object.assign(f, s);
    out.stats = Object.assign(f.stats, s.stats || {}); out.records = Object.assign(this.fresh().records, s.records || {});
    return out;
  }
  load(key = KEY) {
    try { const raw = this.storage && this.storage.getItem(key); if (!raw) return null; return this.sanitize(JSON.parse(raw)); } catch (e) { return null; }
  }
  save() {
    try { this.storage && this.storage.setItem(this.uid ? CLOUD_KEY(this.uid) : KEY, JSON.stringify(this.s)); } catch (e) { /* storage full / blocked */ }
    if (this.cloud) this.cloud.progressChanged();
  }
  reset() { if (this.cloud) return; this.s = this.fresh(); this.rollDaily(); this.save(); }
  on(fn) { this.listeners.push(fn); }
  emit(type, data) { for (const f of this.listeners) f(type, data); }

  get car() { return carById(this.s.current); }
  get cfg() { return this.s.garage[this.s.current].cfg; }
  owned(id) { return !!this.s.garage[id]; }
  canAfford(n) { return this.s.cash >= n; }

  // ---------------- cloud mode switching ----------------
  /** Switch to a signed-in account. `state` is what the bootstrap_player() RPC returned. */
  useCloud(cloud, uid, state) {
    this.cloud = cloud; this.uid = uid;
    const cached = this.load(CLOUD_KEY(uid));
    this.s = cached || this.fresh();
    this.s.friends = this.s.friends || [];
    this.applyCloudState(state, { initial: true });
  }
  /** Back to the local guest profile (sign-out). */
  useGuest() { this.cloud = null; this.uid = null; this.s = this.load() || this.fresh(); this.rollDaily(); this.emit('profile', {}); }
  /** Mirror the authoritative server state. */
  applyCloudState(st, { initial = false } = {}) {
    if (!st || !st.player) return;
    const s = this.s, oldLevel = s.level, oldAch = new Set(Object.keys(s.achievements || {}));
    s.cash = Number(st.economy.cash); s.xp = Number(st.player.xp); s.level = st.player.level; s.rep = Number(st.player.rep);
    s.name = st.player.username; s.playerId = st.player.public_id; s.avatar = st.player.avatar_url; s.created = Date.parse(st.player.created_at) || s.created;
    s.email = st.email || s.email;
    const garage = {};
    for (const g of st.garage) {
      const car = carById(g.car_id); if (!car) continue;
      // server values win: damage only drops by paying for a repair; km keeps the larger (local km not yet reported)
      const prev = s.garage[g.car_id];
      garage[g.car_id] = { cfg: normaliseConfig(car, g.config), damage: g.damage, km: Math.max(g.km, (prev && prev.km) || 0), kmReported: g.km, version: g.version };
    }
    s.garage = garage;
    const pr = st.progress;
    if (pr) {
      s.current = garage[pr.current_car] ? pr.current_car : Object.keys(garage)[0];
      s.achievements = pr.achievements || {}; s.eventsDone = pr.events_done || {};
      s.unlockedVehicles = pr.unlocked_vehicles || [];
      // statistics and records: keep the best of local cache and server (both only grow)
      s.stats = mergeStats(s.stats, pr.stats || {});
      s.records = mergeRecords(s.records, pr.records || {});
      s.discovered = [...new Set([...(s.discovered || []), ...(pr.unlocked_locations || [])])];
      if (pr.daily && pr.daily.date === today()) s.daily = mergeDaily(s.daily, pr.daily);
      this.progressVersion = pr.version;
    }
    if (st.settings) this.cloudSettings = st.settings;
    this.transactions = st.transactions || this.transactions || [];
    this.rollDaily();
    try { this.storage && this.storage.setItem(CLOUD_KEY(this.uid), JSON.stringify(s)); } catch (e) { /* ignore */ }
    if (!initial) {
      if (s.level > oldLevel) this.emit('level', { level: s.level });
      for (const a of ACHIEVEMENTS) if (s.achievements[a.id] && !oldAch.has(a.id)) this.emit('achievement', a);
    }
    this.emit('cash', {}); this.emit('profile', {});
  }
  /** progress document sent to save_progress() (non-economic data only) */
  progressDoc() {
    const s = this.s;
    return { stats: s.stats, records: s.records, daily: s.daily, unlocked_locations: s.discovered || [], current_car: s.current };
  }

  // ---------------- local primitives (guest mode) ----------------
  spend(n, what) { if (this.s.cash < n) return false; this.s.cash -= n; this.emit('cash', { delta: -n, what }); this.save(); return true; }
  earn(n, what) { this.s.cash += Math.round(n); this.emit('cash', { delta: Math.round(n), what }); this.save(); }
  addXP(n) {
    this.s.xp += Math.round(n);
    let up = false;
    while (this.s.xp >= LEVEL_XP(this.s.level)) { this.s.xp -= LEVEL_XP(this.s.level); this.s.level++; up = true; this.earn(2500 * this.s.level, 'Level up'); }
    if (up) this.emit('level', { level: this.s.level });
    this.checkAchievements(); this.save();
  }
  addRep(n) { this.s.rep = Math.max(0, this.s.rep + Math.round(n)); this.save(); }

  // ---------------- economy intents (guest: local, cloud: server-validated) ----------------
  async op(name, args, local) {
    if (!this.cloud) return local();
    const r = await this.cloud.op(name, args);
    if (r.queued && local) { this.pendingLocal = true; local(); } // offline: apply now, the server confirms or reverts later
    return r;
  }
  async buyCar(id) {
    const car = carById(id); if (!car || this.owned(id)) return { ok: false, reason: 'already_owned' };
    if (this.s.level < (car.unlockLevel || 1)) return { ok: false, reason: 'locked' };
    if (this.s.cash < car.price) return { ok: false, reason: 'insufficient_funds' };
    return this.op('buy_car', { p_car: id }, () => {
      this.spend(car.price, car.name);
      this.s.garage[id] = { cfg: defaultConfig(car), damage: 0, km: 0, bought: Date.now() }; this.s.current = id;
      this.checkAchievements(); this.save(); return { ok: true };
    });
  }
  async sellCar(id) {
    if (!this.owned(id) || Object.keys(this.s.garage).length <= 1) return { ok: false, reason: 'last_car' };
    const car = carById(id), value = Math.round(car.price * 0.55);
    const r = await this.op('sell_car', { p_car: id }, () => {
      delete this.s.garage[id]; if (this.s.current === id) this.s.current = Object.keys(this.s.garage)[0];
      this.earn(value, 'Sold ' + car.name); return { ok: true };
    });
    return { ...r, value };
  }
  async select(id) {
    if (!this.owned(id)) return { ok: false };
    this.s.current = id; this.save();
    if (this.cloud) this.cloud.op('select_car', { p_car: id }, { noOpId: true });
    return { ok: true };
  }
  /** Install parts / visual changes / tuning on the current car. */
  async installUpgrade(cfg) {
    const id = this.s.current, car = this.car, old = this.cfg, price = upgradePrice(car, old, cfg);
    if (price > this.s.cash) return { ok: false, reason: 'insufficient_funds', price };
    const g = this.s.garage[id];
    const r = await this.op('install_upgrade', { p_car: id, p_config: cfg, p_expected_version: g.version || 1 }, () => {
      if (!this.spend(price, 'Workshop')) return { ok: false, reason: 'insufficient_funds' };
      if (old.engine !== cfg.engine) this.stat('swaps', 1);
      if (old.induction !== cfg.induction && cfg.induction !== 'none') this.stat('inductionInstalls', 1);
      this.s.garage[id].cfg = clone(cfg); this.save(); return { ok: true };
    });
    if (r.ok && this.cloud && !r.queued) {
      if (old.engine !== cfg.engine) this.stat('swaps', 1);
      if (old.induction !== cfg.induction && cfg.induction !== 'none') this.stat('inductionInstalls', 1);
    }
    return { ...r, price };
  }
  repairCost(id = this.s.current) { const g = this.s.garage[id], car = carById(id); return Math.round(250 + (g.damage || 0) * Math.max(8000, car.price * 0.12)); }
  async repairCar() {
    const id = this.s.current, cost = this.repairCost(id);
    if (cost > this.s.cash) return { ok: false, reason: 'insufficient_funds' };
    return this.op('repair_car', { p_car: id }, () => { if (!this.spend(cost, 'Repair')) return { ok: false, reason: 'insufficient_funds' }; this.s.garage[id].damage = 0; this.save(); return { ok: true }; });
  }
  async serviceCar(nitroMissing, cost) {
    const id = this.s.current;
    if (cost > this.s.cash) return { ok: false, reason: 'insufficient_funds' };
    return this.op('service_car', { p_car: id, p_nitro_missing: nitroMissing }, () => { if (!this.spend(cost, 'Fuel station')) return { ok: false, reason: 'insufficient_funds' }; this.s.garage[id].damage = 0; this.save(); return { ok: true }; });
  }
  /** Race finished: reward from the event table (computed by Race.computeResults locally, by the server in cloud mode). */
  async claimEventReward(ev, res) {
    return this.op('claim_event_reward', { p_event: ev.id, p_place: res.place, p_clean: !!res.clean, p_value: res.score ?? res.time ?? null }, () => {
      this.earn(res.cash, ev.name); this.addXP(res.xp); this.addRep(res.rep);
      this.s.eventsDone[ev.id] = Math.min(this.s.eventsDone[ev.id] || 99, res.place); this.save(); return { ok: true };
    });
  }
  async claimChampionship(ce, place, prize, xp) {
    return this.op('claim_championship', { p_place: place }, () => { if (prize) this.earn(prize, ce.name); this.addXP(xp); if (place === 1) this.s.eventsDone[ce.id] = 1; this.save(); return { ok: true }; });
  }
  async addActivityXP(n) {
    if (!this.cloud) { this.addXP(n); return { ok: true }; }
    this.activityXP = (this.activityXP || 0) + n; // batched: sent at most every 20 s by the cloud sync loop
    return { ok: true, queued: true };
  }
  async claimOnline(res, claim) {
    if (!this.cloud) { this.earn(res.cash, 'Online race'); this.addXP(res.xp); this.addRep(res.rep); return { ok: true }; }
    if (!claim) return { ok: false, reason: 'unsigned' };
    return this.cloud.op('claim_online_reward', { p_payload: claim.payload, p_sig: claim.sig });
  }
  reportDrive() {
    if (!this.cloud) return;
    const g = this.s.garage[this.s.current]; if (!g) return;
    const km = (g.km || 0) - (g.kmReported || 0);
    this.cloud.op('report_drive', { p_car: this.s.current, p_damage: g.damage || 0, p_km: Math.max(0, km) }, { noOpId: true, fireAndForget: true });
    g.kmReported = g.km || 0;
  }

  // ---------------- stats, achievements, daily ----------------
  stat(k, v, mode = 'add') {
    if (mode === 'max') this.s.stats[k] = Math.max(this.s.stats[k] || 0, v); else this.s.stats[k] = (this.s.stats[k] || 0) + v;
    this.progressDaily(k, v, mode); this.checkAchievements();
    if (this.cloud) this.cloud.progressChanged();
  }
  checkAchievements() {
    for (const a of ACHIEVEMENTS) if (!this.s.achievements[a.id] && a.test(this.s)) {
      if (this.cloud) {
        // the server re-checks the condition and pays once; state arrives with the reply
        this.claiming = this.claiming || new Set(); if (this.claiming.has(a.id)) continue; this.claiming.add(a.id);
        this.cloud.flushProgress().then(() => this.cloud.op('claim_achievement', { p_id: a.id })).finally(() => this.claiming.delete(a.id));
      } else { this.s.achievements[a.id] = Date.now(); this.s.cash += a.reward; this.emit('achievement', a); }
    }
  }
  rollDaily() {
    const d = today();
    if (this.s.daily && this.s.daily.date === d) return;
    const picks = [];
    const pool = DAILY_POOL.slice();
    for (let k = 0; k < 3; k++) {
      const c = seededPick(d + k + this.s.playerId, pool); pool.splice(pool.indexOf(c), 1);
      const n = seededPick(d + c.id, c.n);
      picks.push({ id: c.id, kind: c.kind, target: n, text: c.text.replace('{n}', n.toLocaleString()), progress: 0, done: false, reward: 3000 + k * 1500 });
    }
    this.s.daily = { date: d, list: picks }; this.save();
  }
  progressDaily(kind, v, mode) {
    if (!this.s.daily) return;
    const map = { wins: 'wins', topSpeed: 'speed', km: 'km', events: 'events', drift: 'drift' };
    this.s.daily.list.forEach((c, idx) => {
      if (c.done || c.kind !== map[kind]) return;
      if (c.kind === 'speed' || c.kind === 'drift') c.progress = Math.max(c.progress, v); else c.progress += v;
      if (c.progress >= c.target) {
        c.done = true;
        if (this.cloud) this.cloud.op('claim_daily', { p_index: idx }).then(r => { if (r.ok) this.emit('daily', c); });
        else { this.s.cash += c.reward; this.emit('daily', c); }
      }
    });
    void mode;
  }
  record(eventId, value, lowerBetter = true) {
    const r = this.s.records.events; const old = r[eventId];
    const better = old === undefined || (lowerBetter ? value < old : value > old);
    if (better) { r[eventId] = value; this.save(); }
    return better;
  }
}

// ---- merge helpers for cloud saves from several devices (all tracked values only grow) ----
export function mergeStats(a = {}, b = {}) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) if (typeof v === 'number') out[k] = Math.max(out[k] || 0, v);
  return out;
}
export function mergeRecords(a = {}, b = {}) {
  const out = { ...b, ...a };
  out.bestDrift = Math.max(a.bestDrift || 0, b.bestDrift || 0);
  const q = [a.bestQuarter, b.bestQuarter].filter(x => typeof x === 'number' && x > 0); out.bestQuarter = q.length ? Math.min(...q) : null;
  out.laps = { ...(b.laps || {}), ...(a.laps || {}) };
  out.events = { ...(b.events || {}), ...(a.events || {}) };
  return out;
}
function mergeDaily(a, b) {
  if (!a || a.date !== b.date) return b;
  return { date: a.date, list: a.list.map((c, k) => { const o = b.list && b.list[k]; return o ? { ...c, progress: Math.max(c.progress, o.progress), done: c.done || o.done } : c; }) };
}
