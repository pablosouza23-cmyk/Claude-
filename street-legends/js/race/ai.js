// AI driver: pure-pursuit steering on a route, curvature-based speed planning,
// overtaking offsets, stuck recovery, and an optional drift mode.
import { Vector3, Quaternion } from '../vendor/three.module.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _l = new Vector3(), _q = new Quaternion(), _t = new Vector3();

export const AI_PROFILES = [
  { name: 'Rookie',  pace: 0.8,  corner: 0.84, aggression: 0.2, mistakes: 0.03 },
  { name: 'Amateur', pace: 0.88, corner: 0.9,  aggression: 0.4, mistakes: 0.02 },
  { name: 'Pro',     pace: 0.95, corner: 0.96, aggression: 0.6, mistakes: 0.01 },
  { name: 'Legend',  pace: 1.0,  corner: 1.0,  aggression: 0.85, mistakes: 0.004 },
];

let rand = Math.random;
/** tests can make AI mistakes deterministic */
export function setAIRandom(fn) { rand = fn; }

export class AIDriver {
  constructor(vehicle, route, skill, opts = {}) {
    this.v = vehicle; this.route = route; this.skill = skill;
    this.idx = route.nearest(vehicle.pos.x, vehicle.pos.z);
    this.offset = 0; this.targetOffset = opts.laneOffset || 0; this.laneOffset = opts.laneOffset || 0;
    this.maxSpeed = opts.maxSpeed || 200; this.traffic = !!opts.traffic; this.drift = !!opts.drift;
    this.stuckT = 0; this.reverseT = 0; this.mistakeT = 0; this.rubber = 1; this.enabled = true;
    vehicle.assists = { abs: true, tcs: !this.drift, esc: !this.drift, autoGear: !this.drift, steerSens: 1, steerAssist: false, countersteer: this.drift ? 0 : 0.9 };
  }

  update(dt, others = []) {
    const v = this.v, r = this.route, inp = v.input;
    if (!this.enabled) { inp.throttle = 0; inp.brake = 1; inp.steer = 0; return; }
    this.idx = r.nearest(v.pos.x, v.pos.z, this.idx, 30);
    const speed = Math.max(0, v.speedKmh / 3.6);
    // ---- overtaking / traffic awareness ----
    const fwd = v.forward(new Vector3());
    let blocker = null, bd = Infinity;
    for (const o of others) {
      if (o === v) continue;
      _t.subVectors(o.pos, v.pos); const ahead = _t.dot(fwd);
      if (ahead < 0 || ahead > (this.traffic ? 22 : 30)) continue;
      const lat = Math.abs(_t.x * -fwd.z + _t.z * fwd.x);
      if (lat < 3.2 && ahead < bd) { bd = ahead; blocker = o; }
    }
    if (blocker && !this.traffic && !this.noOvertake && this.skill.aggression > 0.1) {
      const t = r.tangent(this.idx);
      const side = (blocker.pos.x - v.pos.x) * -t.z + (blocker.pos.z - v.pos.z) * t.x; // >0 blocker right
      this.targetOffset = clamp(-Math.sign(side || 1) * r.hw * 0.55, -r.hw * 0.7, r.hw * 0.7);
      this.overtakeT = 2.5;
    } else if ((this.overtakeT = (this.overtakeT || 0) - dt) <= 0) {
      // racing line: hug the inside of upcoming corners
      const ahead = r.advance(this.idx, 25 + speed);
      const c = r.curv[ahead];
      this.targetOffset = this.traffic ? this.laneOffset : clamp(c * 180, -1, 1) * r.hw * 0.45;
    }
    this.offset += clamp(this.targetOffset - this.offset, -dt * 3, dt * 3);

    // ---- steering: pure pursuit ----
    const Ld = clamp(5 + speed * 0.38, 5, 32);
    const ti = r.advance(this.idx, Ld);
    const tp = r.at(ti), tt = r.tangent(ti);
    _l.set(tp.x - tt.z * this.offset - v.pos.x, 0, tp.z + tt.x * this.offset - v.pos.z);
    _q.copy(v.quat).invert(); _l.applyQuaternion(_q);
    const dist2 = _l.x * _l.x + _l.z * _l.z;
    const kappa = 2 * _l.x / Math.max(dist2, 1);
    const delta = Math.atan(v.spec.wheelbase * kappa);
    const lock = v.spec.steerLock * Math.PI / 180;
    let steer = clamp(delta / lock, -1, 1);
    if (this.drift) steer = this.driftSteer(steer, speed);

    // ---- speed planning ----
    const mu = v.spec.tyre.mu * 0.8 * this.skill.corner * (v.wet ? 1 - v.wet * 0.25 : 1) * (v.surface === 'asphalt' ? 1 : 0.7);
    const dfBoost = 1 + (v.spec.aero.clF + v.spec.aero.clR) * 0.35;
    const decel = 9.81 * mu * 0.68;
    let target = this.maxSpeed / 3.6 * this.skill.pace * this.rubber;
    let j = this.idx, acc = 0;
    const horizon = speed * speed / (2 * decel) + 40;
    while (acc < horizon) {
      const nj = r.wrap(j + 1); if (nj === j) break;
      acc += r.at(j).distanceTo(r.at(nj)); j = nj;
      // crests: keep the car on the ground (v² · k < ~0.7 g)
      const kc = r.crest ? r.crest[j] : 0;
      if (kc > 1e-4) target = Math.min(target, Math.sqrt(Math.sqrt(9.81 * 0.7 / kc) ** 2 + 2 * decel * acc));
      const k = Math.max(Math.abs(r.curv[j]), Math.abs(r.curv[r.wrap(j + 1)]) * 0.9);
      if (k < 1e-4) continue;
      const vc = Math.sqrt(mu * 9.81 * dfBoost / k) * (this.drift ? 0.85 : 1) * (k > 0.015 ? 0.9 : 1);
      target = Math.min(target, Math.sqrt(vc * vc + 2 * decel * acc));
    }
    if (!r.closed && this.idx >= r.pts.length - 3) target = 0;
    if (this.traffic && blocker) target = Math.min(target, Math.max(0, (bd - 9) * 0.8));
    // occasional mistakes
    if (this.mistakeT > 0) { this.mistakeT -= dt; target *= 0.75; }
    else if (rand() < this.skill.mistakes * dt) this.mistakeT = 0.8 + rand();

    let throttle = 0, brake = 0;
    if (this.drift && this.driftThrottle !== null && this.driftThrottle !== undefined) target = Math.max(target, speed + 1);
    if (speed < target - 0.8) throttle = clamp((target - speed) / 3, 0.3, 1);
    else if (speed > target + 0.3) brake = clamp(0.7 + (speed - target) * 0.15, 0.5, 1);
    else throttle = speed < target ? 0.3 : 0;
    if (!this.drift) {
      if (Math.abs(v.slipDeg) > 5) throttle = Math.min(throttle, clamp(1 - (Math.abs(v.slipDeg) - 5) / 12, 0.3, 1));
      throttle = Math.min(throttle, clamp(1 - Math.abs(r.curv[this.idx]) * 40, 0.25, 1));
    }

    // ---- stuck recovery ----
    const moving = v.vel.length();
    if (v.speedKmh < -8 && this.reverseT <= 0) { throttle = 1; brake = 0; } // rolling backwards: in auto-reverse the throttle brakes
    if (moving < 1.2 && throttle > 0.2 && !this.waiting) this.stuckT += dt; else this.stuckT = Math.max(0, this.stuckT - dt * 2);
    const tg = r.tangent(this.idx);
    this.wrongT = (fwd.x * tg.x + fwd.z * tg.z) < -0.3 ? (this.wrongT || 0) + dt : 0;
    if (this.wrongT > 2.5) { this.respawn(); this.wrongT = 0; }
    if (this.stuckT > 2.2 && this.reverseT <= 0) { this.reverseT = 1.6; this.stuckT = 0; }
    if (this.reverseT > 0) { this.reverseT -= dt; throttle = 0; brake = 1; steer = -steer; }
    const rp = r.at(this.idx), offR = Math.hypot(rp.x - v.pos.x, rp.z - v.pos.z);
    this.offT = offR > r.hw + 14 ? (this.offT || 0) + dt : 0;
    if (v.flippedTime > 2 || v.inWater || this.offT > 3 || (v.pos.y < -1 && v.wheels.every(w => !w.contact))) { this.respawn(); this.offT = 0; }

    if (this.drift && this.driftThrottle !== null && this.driftThrottle !== undefined && this.reverseT <= 0) { throttle = this.driftThrottle; brake = 0; }
    inp.throttle = throttle; inp.brake = brake; inp.steer = steer; inp.handbrake = this.handbrake || 0;
    inp.nitro = !this.traffic && v.spec.engine.nitroCap > 0 && throttle > 0.95 && speed > 20 && Math.abs(r.curv[r.advance(this.idx, 60)]) < 0.004 && v.eng.nitro > 1;
  }

  /** drift controller: counter-steer toward the velocity, throttle holds the slip angle */
  driftSteer(steer, speed) {
    const v = this.v, r = this.route;
    const ahead = r.advance(this.idx, 12 + speed * 0.6);
    let c = 0; for (let k = -6; k <= 6; k += 3) c += r.curv[r.wrap(ahead + k)]; c /= 5;
    const lock = v.spec.steerLock * Math.PI / 180;
    const beta = v.slipDeg * Math.PI / 180; // + = velocity to the right of the nose
    const want = Math.abs(c) > 0.006 && speed > 9 ? -Math.sign(c) * 30 * Math.PI / 180 : 0;
    this.driftWant = want;
    // drifters hold a gear: 2nd for tight stuff, 3rd when fast
    const wantGear = speed < 3 ? 1 : speed < 17 ? 2 : 3;
    if (v.gear !== wantGear && v.shiftTimer <= 0 && v.gear !== -1) v.shift(Math.sign(wantGear - v.gear));
    // initiation: handbrake + steer into the corner
    this.kickT = Math.max(0, (this.kickT || 0) - 1 / 60);
    if (want !== 0 && Math.abs(beta) < 0.12 && speed > 11 && this.kickT <= 0) this.kickT = 0.35;
    this.handbrake = this.kickT > 0.15 ? 1 : 0;
    if (want === 0 && Math.abs(beta) < 0.15) { this.driftThrottle = null; return steer; }
    // path term: angle from the velocity direction to the look-ahead point
    const tp = r.at(r.advance(this.idx, 10 + speed * 0.5));
    const vel = v.vel, vx = vel.x, vz = vel.z, vl = Math.hypot(vx, vz) || 1;
    const dx = tp.x - v.pos.x, dz = tp.z - v.pos.z;
    const phi = Math.atan2((-vz * dx + vx * dz) / vl, (vx * dx + vz * dz) / vl); // + = target right of the velocity
    let d = beta * 1.0 + phi * 0.9;
    if (this.kickT > 0) d = -Math.sign(want) * lock * 0.7; // steer into the turn on the kick
    const s = Math.max(-1, Math.min(1, d / lock));
    // throttle: more when slip is below target, less above; lift if spinning
    const err = Math.abs(want || beta) - Math.abs(beta);
    let thr = 0.55 + err * 2.2;
    if (Math.abs(beta) > 0.95) thr = 0;
    if (speed > 22) thr -= (speed - 22) * 0.08;
    this.driftThrottle = Math.max(0, Math.min(1, thr));
    return s;
  }

  respawn() {
    const r = this.route, i = this.idx, p = r.at(i), t = r.tangent(i);
    this.v.place(p.x - t.z * this.offset, p.y + this.v.spec.cgHeight + 0.4, p.z + t.x * this.offset, Math.atan2(-t.x, -t.z));
    this.v.events.push({ type: 'respawn' });
    this.stuckT = 0; this.reverseT = 0;
  }
}
