// Race runtime: grid, countdown/start lights, checkpoints, laps, positions, wrong-way,
// respawn, drift scoring (combos, clipping zones, tandem), drag tree, speed cameras,
// time attack, finish and results. Rendering-independent (runs in tests too).
import { Vector3 } from '../vendor/three.module.js';
import { ROUTES, CHAMP_POINTS } from './events.js';
import { Route } from './route.js';
import { AIDriver, AI_PROFILES } from './ai.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _f = new Vector3(), _t = new Vector3();

/** Drift scorer, also used in free roam. */
export class DriftScorer {
  constructor() { this.reset(); }
  reset() { this.total = 0; this.combo = 0; this.mult = 1; this.chainT = 0; this.idleT = 0; this.active = false; this.angle = 0; this.best = 0; this.lastBank = 0; this.zoneBonus = false; this.tandem = false; this.events = []; }
  update(dt, v, { zones = [], leader = null } = {}) {
    const speed = Math.abs(v.speedKmh), slip = Math.abs(v.slipDeg);
    const onGround = v.wheels.filter(w => w.contact).length >= 3;
    const drifting = slip > 12 && slip < 110 && speed > 28 && onGround && v.surface !== 'grass';
    this.angle = slip; this.zoneBonus = false; this.tandem = false;
    if (drifting) {
      this.active = true; this.idleT = 0; this.chainT += dt;
      this.mult = clamp(1 + Math.floor(this.chainT / 2.5) * 0.5, 1, 5);
      let pts = dt * Math.min(slip, 70) * speed * 0.25;
      for (const z of zones) if (Math.hypot(v.pos.x - z.x, v.pos.z - z.z) < z.r) { pts *= 2; this.zoneBonus = true; }
      if (leader) {
        const d = leader.pos.distanceTo(v.pos);
        if (d < 14 && Math.abs(leader.slipDeg) > 10) { pts *= 1.5 + (14 - d) / 14; this.tandem = true; }
      }
      this.combo += pts;
    } else if (this.active) {
      this.idleT += dt;
      if (this.idleT > 1.3) this.bank();
    }
    for (const e of v.events) if (e.type === 'hit' && e.strength > 3 && this.active) { this.events.push({ type: 'fail', lost: Math.round(this.combo * this.mult) }); this.combo = 0; this.mult = 1; this.chainT = 0; this.active = false; }
  }
  bank() {
    const pts = Math.round(this.combo * this.mult);
    if (pts > 0) { this.total += pts; this.best = Math.max(this.best, pts); this.events.push({ type: 'bank', pts }); this.lastBank = pts; }
    this.combo = 0; this.mult = 1; this.chainT = 0; this.active = false; this.idleT = 0;
  }
  get live() { return Math.round(this.combo * this.mult); }
}

export class Race {
  /**
   * opts: { event, world, player: {veh, name}, makeOpponent(i, skill) -> veh, onRespawn }
   */
  constructor(world, event, opts) {
    this.world = world; this.ev = event; this.opts = opts;
    this.route = ROUTES[event.route](world);
    this.type = event.type; this.state = 'grid'; this.t = 0; this.countdown = 4; this.lights = 0;
    this.laps = event.duration ? 9999 : (event.laps || 1); this.closed = this.route.closed;
    this.cps = this.route.checkpoints(this.type === 'drag' ? 1e9 : 160);
    this.racers = [];
    this.messages = [];
    this.drift = new DriftScorer();
    this.results = null; this.clock = 0;
    this.setupGrid();
  }

  setupGrid() {
    const { player } = this.opts, r = this.route;
    // point-to-point routes: move the start line in far enough for every grid row to fit behind it
    const nSlots = this.ev.online ? 8 : (this.ev.opponents || 0) + 2;
    let startIdx = 0;
    if (!this.closed) { const need = 14 + 9 * Math.ceil(nSlots / 2); startIdx = 2; while (startIdx < r.pts.length - 2 && r.cum[startIdx] < need) startIdx++; }
    this.startIdx = startIdx;
    const add = (veh, name, ai, isPlayer) => {
      const rc = { veh, name, ai, isPlayer, lap: 0, cp: 0, idx: startIdx, dist: 0, finished: false, time: 0, lapStart: 0, lapTimes: [], best: null, pos: 0, hits: 0, respawnT: 0 };
      this.racers.push(rc); return rc;
    };
    const place = (veh, slot) => { veh.place(slot.x, slot.y + veh.spec.cgHeight + 0.15, slot.z, slot.heading); veh.repairBetween = false; };
    if (this.type === 'drag') {
      const y = this.world.heightAt(355, 895);
      place(player.veh, { x: 352, y, z: 895, heading: -Math.PI / 2 });
      this.player = add(player.veh, player.name, null, true);
      if (this.ev.opponents) {
        const skill = AI_PROFILES[this.ev.ai || 0];
        const v = this.opts.makeOpponent(0, skill);
        place(v, { x: 352, y, z: 905, heading: -Math.PI / 2 });
        const lane = new Route(this.route.pts.map(p => ({ x: p.x, y: p.y, z: 905 })), false, { hw: 10 });
        const ai = new AIDriver(v, lane, skill, { laneOffset: 0 }); ai.noOvertake = true; ai.enabled = false;
        this.opp = add(v, 'Rival', ai, false);
      }
      this.dragState = { stage: 0, greenAt: null, reaction: null, foul: false, finishX: 360 + 402.3, startX: 360 };
      return;
    }
    const solo = this.type === 'drift' || this.type === 'timeattack' || this.type === 'speedtrap';
    const n = solo ? 0 : (this.type === 'tandem' ? 1 : this.ev.opponents || 0);
    // player starts at the back of the grid (more overtaking), tandem: behind the leader
    const slots = []; for (let k = 0; k <= n; k++) slots.push(r.gridSlot(k, startIdx));
    for (let k = 0; k < n; k++) {
      const skill = this.type === 'tandem' ? AI_PROFILES[3] : AI_PROFILES[clamp((this.ev.ai || 0) + (k % 3 === 0 ? 1 : 0) - (k === n - 1 ? 1 : 0), 0, 3)];
      const v = this.opts.makeOpponent(k, skill);
      place(v, slots[k]);
      const ai = new AIDriver(v, r, skill, { drift: this.type === 'tandem', laneOffset: 0 });
      ai.enabled = false;
      add(v, this.opts.names ? this.opts.names[k] : 'Rival ' + (k + 1), ai, false);
    }
    place(player.veh, this.type === 'tandem' ? r.gridSlot(2, startIdx) : slots[n]);
    this.player = add(player.veh, player.name, null, true);
    if (this.type === 'drift' || this.type === 'tandem') {
      this.zones = [];
      if (this.world.arena && this.ev.route === 'arena') { const A = this.world.arena; this.zones.push({ x: A.x - 0.23 * A.w, z: A.z, r: 12 }, { x: A.x + 0.23 * A.w, z: A.z, r: 12 }); }
      else for (let i = 40; i < r.pts.length - 10; i += 90) if (Math.abs(r.curv[i]) > 0.02) { const p = r.at(i), t = r.tangent(i), s = Math.sign(r.curv[i]); this.zones.push({ x: p.x + t.z * s * r.hw * 0.6, z: p.z - t.x * s * r.hw * 0.6, r: 9 }); }
      this.timeLeft = this.ev.duration || 0;
    }
    if (this.type === 'speedtrap') {
      const k = this.ev.cameras || 3; this.cameras = [];
      for (let c = 1; c <= k; c++) { const i = Math.floor(r.pts.length * c / (k + 1)); this.cameras.push({ idx: i, x: r.pts[i].x, z: r.pts[i].z, speed: null }); }
    }
  }

  msg(text, dur = 2, kind = '') { this.messages.push({ text, t: dur, kind }); }

  /** progress along the route (monotonic over laps) */
  progress(rc) {
    const r = this.route;
    rc.idx = r.nearest(rc.veh.pos.x, rc.veh.pos.z, rc.idx, 25);
    const base = r.cum[rc.idx];
    return rc.lap * r.length + base;
  }

  update(dt) {
    this.t += dt;
    for (const m of this.messages) m.t -= dt; this.messages = this.messages.filter(m => m.t > 0);
    const all = this.racers.map(x => x.veh);
    if (this.state === 'grid') {
      // hold all cars on the brakes, allow revving
      for (const rc of this.racers) { rc.veh.holdForward = true; if (this.type === 'drag' && rc.isPlayer) continue; rc.veh.input.brake = 1; rc.veh.input.handbrake = 0; if (rc.ai) { rc.veh.input.throttle = 0; } }
      if (this.type === 'drag') return this.updateDragStart(dt);
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n !== this.lastN && n <= 3 && n >= 1) { this.lights = 4 - n; this.onBeep && this.onBeep(false); this.msg(String(n), 0.9, 'count'); }
      this.lastN = n;
      if (this.countdown <= 0) this.go();
      return;
    }
    if (this.state === 'racing') {
      this.clock += dt;
      for (const rc of this.racers) if (rc.ai) rc.ai.update(dt, all);
      if (this.type === 'drag') this.updateDrag(dt);
      else this.updateCheckpoints(dt);
      if (this.type === 'drift' || this.type === 'tandem') this.updateDrift(dt);
      if (this.type === 'speedtrap') this.updateCameras();
      // positions
      const ranked = this.racers.slice().sort((a, b) => (a.finished !== b.finished ? (a.finished ? -1 : 1) : a.finished ? a.time - b.time : b.dist - a.dist));
      ranked.forEach((rc, k) => { rc.pos = k + 1; });
      // rubber band (gentle) for AI
      const pd = this.player.dist;
      for (const rc of this.racers) if (rc.ai && this.type !== 'tandem') rc.ai.rubber = clamp(1 + (pd - rc.dist) / 2500, 0.93, 1.06);
      // wrong way
      const t = this.route.tangent(this.player.idx, _t), f = this.player.veh.forward(_f);
      this.wrongWay = this.type !== 'drag' && t.dot(f) < -0.4 && Math.abs(this.player.veh.speedKmh) > 15;
      // off-track auto reset hint
      const rp = this.route.at(this.player.idx);
      this.offTrack = Math.hypot(rp.x - this.player.veh.pos.x, rp.z - this.player.veh.pos.z) > this.route.hw + 35;
      if (this.player.finished) this.finish();
    } else if (this.state === 'finished') {
      // keep AI driving to the line, player car coasts under AI control
      for (const rc of this.racers) if (rc.ai) rc.ai.update(dt, all);
      if (this.playerAI) this.playerAI.update(dt, all);
      if (this.type !== 'drag') this.updateCheckpoints(dt);
      else this.updateDrag(dt);
    }
  }

  go() {
    this.state = 'racing'; this.lights = 0; this.green = true; this.clock = 0;
    for (const rc of this.racers) { rc.veh.input.brake = 0; rc.veh.holdForward = false; rc.lapStart = 0; if (rc.ai) rc.ai.enabled = true; }
    this.onBeep && this.onBeep(true); this.msg('GO!', 1.2, 'go');
  }

  updateCheckpoints() {
    const r = this.route;
    for (const rc of this.racers) {
      if (rc.finished && !rc.isPlayer) { continue; }
      rc.dist = this.progress(rc);
      if (this.closed && rc.lap === 0 && rc.cp === 0 && r.cum[rc.idx] > r.length / 2) rc.dist -= r.length; // still behind the start line
      if (rc.isPlayer) for (const e of rc.veh.events) if (e.type === 'hit' && e.strength > 2) rc.hits++;
      if (rc.finished) continue;
      const cpIdx = this.cps[rc.cp];
      const done = () => {
        if (this.closed) {
          rc.lap++; rc.cp = 0;
          const lt = this.clock - rc.lapStart; rc.lapTimes.push(lt); rc.lapStart = this.clock;
          if (rc.best === null || lt < rc.best) rc.best = lt;
          if (rc.isPlayer && rc.lap < this.laps) this.msg(`LAP ${rc.lap + 1}/${this.laps}  ${fmt(lt)}`, 2.5, 'lap');
          if (rc.lap >= this.laps) { rc.finished = true; rc.time = this.clock; }
        } else { rc.finished = true; rc.time = this.clock; }
      };
      if (cpIdx === undefined) {
        // all checkpoints passed: crossing the line
        const near = this.closed ? (rc.idx < 12 && rc.idx >= 0) : rc.idx >= r.pts.length - 3;
        if (near && (this.closed ? r.cum[rc.idx] < 40 : true)) done();
      } else {
        const p = r.pts[cpIdx];
        const d = Math.hypot(p.x - rc.veh.pos.x, p.z - rc.veh.pos.z);
        const passed = (rc.idx >= cpIdx && rc.idx < cpIdx + 40) || d < r.hw + 6;
        if (passed) {
          rc.cp++; rc.lastCp = cpIdx;
          if (rc.isPlayer) { this.onCheckpoint && this.onCheckpoint(rc.cp); this.cpSplit = this.clock; }
        }
      }
    }
  }

  updateDrift(dt) {
    const leader = this.type === 'tandem' ? this.racers.find(x => x.ai) : null;
    this.drift.update(dt, this.player.veh, { zones: this.zones, leader: leader && leader.veh });
    if (this.ev.duration) {
      this.timeLeft = Math.max(0, this.ev.duration - this.clock);
      if (this.timeLeft <= 0 && !this.player.finished) { this.drift.bank(); this.player.finished = true; this.player.time = this.clock; }
    }
    if (this.player.finished && this.drift.active) this.drift.bank();
  }

  updateCameras() {
    const p = this.player;
    for (const c of this.cameras) {
      if (c.speed !== null) continue;
      if (Math.hypot(c.x - p.veh.pos.x, c.z - p.veh.pos.z) < this.route.hw + 4) { c.speed = Math.abs(p.veh.speedKmh); this.msg(`SPEED CAMERA  ${Math.round(c.speed)} km/h`, 2, 'cam'); this.onCamera && this.onCamera(c); }
      else if (p.idx > c.idx + 30) { c.speed = 0; this.msg('CAMERA MISSED', 1.5, 'warn'); }
    }
  }

  // ---------- drag ----------
  updateDragStart(dt) {
    const ds = this.dragState, pv = this.player.veh;
    // staging: once both cars are on the line, the tree runs .5 s per amber
    if (ds.stage === 0) { ds.t = 0; ds.stage = 1; this.msg('STAGED - hold the brake, rev it up', 2, 'info'); }
    ds.t += dt;
    if (ds.stage >= 1 && ds.stage < 5) {
      if (ds.t > (ds.stage === 1 ? 2.0 : 0.5)) { ds.stage++; ds.t = 0; this.onBeep && this.onBeep(false); }
      // foul: rolling before green
      if (pv.pos.x > 352 + 0.8 && ds.stage < 5) { ds.foul = true; ds.stage = 6; this.msg('FOUL START - RED LIGHT', 3, 'warn'); }
      // player controls the throttle on the line (brake held by default unless they launch)
      pv.input.brake = Math.max(pv.input.brake, 0);
    }
    if (ds.stage === 5 || ds.stage === 6) {
      ds.greenAt = this.t; this.state = 'racing'; this.clock = 0;
      for (const rc of this.racers) { rc.lapStart = 0; rc.veh.holdForward = false; if (rc.ai) { rc.ai.enabled = true; rc.ai.dragLaunch = 0.12 + (3 - (this.ev.ai || 0)) * 0.05; } }
      if (ds.stage === 5) { this.onBeep && this.onBeep(true); this.msg('GO!', 1, 'go'); }
    }
  }
  updateDrag(dt) {
    const ds = this.dragState;
    for (const rc of this.racers) {
      rc.dist = rc.veh.pos.x - ds.startX;
      if (rc.ai && rc.ai.dragLaunch > 0) { rc.ai.dragLaunch -= dt; rc.veh.input.throttle = 0; rc.veh.input.brake = 1; }
      if (rc.isPlayer && ds.reaction === null && rc.veh.vel.length() > 0.3) ds.reaction = this.clock;
      if (!rc.finished && rc.veh.pos.x >= ds.finishX) { rc.finished = true; rc.time = this.clock; rc.trap = Math.abs(rc.veh.speedKmh); }
      if (rc.ai && rc.finished) { rc.veh.input.throttle = 0; rc.veh.input.brake = 0.6; }
    }
    if (ds.foul && !this.player.finished) { /* still allowed to run, but loses */ }
  }

  respawnPlayer() {
    const rc = this.player, r = this.route;
    const i = rc.lastCp !== undefined ? rc.lastCp : this.startIdx;
    const useI = this.type === 'drag' ? rc.idx : (rc.idx >= i ? rc.idx : i);
    const p = r.at(useI), t = r.tangent(useI);
    rc.veh.place(p.x, p.y + rc.veh.spec.cgHeight + 0.4, p.z, Math.atan2(-t.x, -t.z));
    if (this.drift.active) { this.drift.combo = 0; this.drift.active = false; }
    this.msg('RESET', 1, 'info');
  }

  finish() {
    if (this.state === 'finished') return;
    this.state = 'finished';
    const p = this.player;
    // player car hands over to an AI to coast through
    this.playerAI = new AIDriver(p.veh, this.route, AI_PROFILES[0], { maxSpeed: 70 });
    this.playerAI.idx = p.idx;
    if (this.type === 'drag') { this.playerAI.enabled = false; p.veh.input.throttle = 0; p.veh.input.brake = 0.5; }
    // AI cars still racing get estimated finishing times (gap at their pace)
    const res = this.results = this.computeResults();
    this.onFinish && this.onFinish(res);
  }

  computeResults() {
    const ev = this.ev, p = this.player;
    const out = { event: ev, type: this.type, clean: p.hits === 0 };
    if (this.type === 'drift' || this.type === 'tandem') {
      const score = this.drift.total;
      const tier = ev.target.filter(t => score >= t).length; // 0..3
      out.score = score; out.place = tier ? 4 - tier : 4; out.win = tier === 3; out.medal = ['', 'Bronze', 'Silver', 'Gold'][tier];
      out.best = this.drift.best;
    } else if (this.type === 'timeattack') {
      const best = p.best ?? p.time; out.bestLap = best; out.time = p.time;
      const tier = ev.target.filter(t => best <= t).length; out.place = tier ? 4 - tier : 4; out.win = tier === 3; out.medal = ['', 'Bronze', 'Silver', 'Gold'][tier];
    } else if (this.type === 'speedtrap') {
      const score = this.cameras.reduce((a, c) => a + (c.speed || 0), 0); out.score = Math.round(score);
      const tier = ev.target.filter(t => score >= t).length; out.place = tier ? 4 - tier : 4; out.win = tier === 3; out.medal = ['', 'Bronze', 'Silver', 'Gold'][tier];
      out.cameras = this.cameras.map(c => Math.round(c.speed || 0));
    } else {
      // estimate remaining AI times from their average speed
      const len = this.closed ? this.route.length * this.laps : this.route.length;
      const rows = this.racers.map(rc => {
        let time = rc.time;
        if (!rc.finished) { const v = Math.max(5, rc.dist / Math.max(1, this.clock)); time = this.clock + Math.max(0, len - rc.dist) / v; }
        return { name: rc.name, time, isPlayer: rc.isPlayer, best: rc.best, car: rc.veh.carName || '' };
      });
      if (this.type === 'drag') {
        const ds = this.dragState;
        for (const r of rows) if (r.isPlayer && ds.foul) r.time += 999;
        out.reaction = ds.reaction; out.trap = p.trap; out.et = p.time; out.foul = ds.foul;
      }
      rows.sort((a, b) => a.time - b.time);
      out.rows = rows; out.place = rows.findIndex(r => r.isPlayer) + 1; out.win = out.place === 1; out.time = p.time; out.bestLap = p.best;
    }
    const rw = ev.reward || [0];
    out.cash = out.place <= rw.length ? rw[out.place - 1] : Math.round(rw[rw.length - 1] * 0.3);
    out.xp = Math.round(ev.xp * (out.place === 1 ? 1 : out.place === 2 ? 0.7 : out.place === 3 ? 0.5 : 0.3));
    out.rep = out.place === 1 ? 50 : out.place <= 3 ? 20 : 5;
    if (out.clean && out.win && this.type !== 'drift') { out.cash = Math.round(out.cash * 1.1); out.cleanBonus = true; }
    return out;
  }
}

/** Championship: sequence of events with points */
export class Championship {
  constructor(ev, eventById) { this.ev = ev; this.rounds = ev.rounds.map(eventById); this.round = 0; this.table = {}; }
  addResults(res) {
    (res.rows || []).forEach((r, k) => { this.table[r.name] = (this.table[r.name] || 0) + (CHAMP_POINTS[k] || 0); });
    this.round++;
  }
  get done() { return this.round >= this.rounds.length; }
  standings() { return Object.entries(this.table).sort((a, b) => b[1] - a[1]); }
}

export function fmt(t) {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`;
}
