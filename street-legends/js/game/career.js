// Career / profile: cash, XP, level, reputation, owned cars with their configs and
// damage, achievements, daily challenges, records, settings. Saved in localStorage.
import { CARS, carById } from '../data/cars.js';
import { defaultConfig, normaliseConfig } from '../data/parts.js';

const KEY = 'streetLegends.save.v1';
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

export class Career {
  constructor(storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
    this.storage = storage; this.listeners = [];
    this.s = this.load() || this.fresh();
    this.rollDaily();
  }
  fresh() {
    const start = CARS.find(c => c.price === 0);
    return {
      version: 1, name: 'Driver', cash: 15000, xp: 0, level: 1, rep: 0,
      garage: { [start.id]: { cfg: defaultConfig(start), damage: 0, km: 0, bought: Date.now() } }, current: start.id,
      achievements: {}, stats: { wins: 0, races: 0, km: 0, topSpeed: 0, swaps: 0, inductionInstalls: 0, nitroUsed: 0, cleanWins: 0, onlineRaces: 0, events: 0 },
      records: { bestDrift: 0, bestQuarter: null, laps: {}, events: {} }, eventsDone: {},
      daily: null, settings: null, playerId: 'p' + Math.random().toString(36).slice(2, 10), friends: [], created: Date.now(),
    };
  }
  load() {
    try { const raw = this.storage && this.storage.getItem(KEY); if (!raw) return null; const s = JSON.parse(raw);
      for (const [id, g] of Object.entries(s.garage)) { const car = carById(id); if (!car) delete s.garage[id]; else g.cfg = normaliseConfig(car, g.cfg); }
      if (!s.garage[s.current]) s.current = Object.keys(s.garage)[0];
      return Object.assign(this.fresh(), s);
    } catch (e) { return null; }
  }
  save() { try { this.storage && this.storage.setItem(KEY, JSON.stringify(this.s)); } catch (e) { /* storage full / blocked */ } }
  reset() { this.s = this.fresh(); this.rollDaily(); this.save(); }
  on(fn) { this.listeners.push(fn); }
  emit(type, data) { for (const f of this.listeners) f(type, data); }

  get car() { return carById(this.s.current); }
  get cfg() { return this.s.garage[this.s.current].cfg; }
  owned(id) { return !!this.s.garage[id]; }
  canAfford(n) { return this.s.cash >= n; }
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
  buyCar(id) {
    const car = carById(id); if (!car || this.owned(id)) return false;
    if (this.s.level < (car.unlockLevel || 1)) return false;
    if (!this.spend(car.price, car.name)) return false;
    this.s.garage[id] = { cfg: defaultConfig(car), damage: 0, km: 0, bought: Date.now() }; this.s.current = id;
    this.checkAchievements(); this.save(); return true;
  }
  sellCar(id) {
    if (!this.owned(id) || Object.keys(this.s.garage).length <= 1) return 0;
    const car = carById(id), value = Math.round(car.price * 0.55);
    delete this.s.garage[id]; if (this.s.current === id) this.s.current = Object.keys(this.s.garage)[0];
    this.earn(value, 'Sold ' + car.name); return value;
  }
  select(id) { if (this.owned(id)) { this.s.current = id; this.save(); } }
  setCfg(cfg) { this.s.garage[this.s.current].cfg = cfg; this.save(); }
  stat(k, v, mode = 'add') {
    if (mode === 'max') this.s.stats[k] = Math.max(this.s.stats[k] || 0, v); else this.s.stats[k] = (this.s.stats[k] || 0) + v;
    this.progressDaily(k, v, mode); this.checkAchievements();
  }
  checkAchievements() {
    for (const a of ACHIEVEMENTS) if (!this.s.achievements[a.id] && a.test(this.s)) {
      this.s.achievements[a.id] = Date.now(); this.s.cash += a.reward; this.emit('achievement', a);
    }
  }
  // ---- daily challenges ----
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
    for (const c of this.s.daily.list) {
      if (c.done || c.kind !== map[kind]) continue;
      if (c.kind === 'speed' || c.kind === 'drift') c.progress = Math.max(c.progress, v); else c.progress += v;
      if (c.progress >= c.target) { c.done = true; this.s.cash += c.reward; this.emit('daily', c); }
    }
    void mode;
  }
  // ---- records ----
  record(eventId, value, lowerBetter = true) {
    const r = this.s.records.events; const old = r[eventId];
    const better = old === undefined || (lowerBetter ? value < old : value > old);
    if (better) { r[eventId] = value; this.save(); }
    return better;
  }
}
