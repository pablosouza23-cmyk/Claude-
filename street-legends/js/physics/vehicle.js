// Rigid-body vehicle simulation: raycast suspension, combined-slip tyre model,
// engine + clutch + gearbox + differentials, turbo/supercharger, nitro,
// ABS/TCS/ESC, tyre temperature & wear, engine heat & damage.
// Runs at a fixed 240 Hz step. Local axes: +X right, +Y up, -Z forward.
import { Vector3, Quaternion } from '../vendor/three.module.js';
import { engineTorqueAt, steadyBoost } from '../data/parts.js';

const G = 9.81, RHO = 1.225;
export const PHYS_DT = 1 / 240;
const MF_C = 1.35, MF_B = Math.tan(Math.PI / (2 * MF_C)); // peak at s = 1
const mf = (s) => Math.sin(MF_C * Math.atan(MF_B * s));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _v1 = new Vector3(), _v2 = new Vector3(), _v3 = new Vector3(), _q = new Quaternion(), _qi = new Quaternion();

let _vid = 0;
export class Vehicle {
  constructor(spec, opts = {}) {
    this.id = opts.id || 'v' + (++_vid);
    this.pos = new Vector3(); this.quat = new Quaternion(); this.vel = new Vector3(); this.angVel = new Vector3();
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, clutch: 0, nitro: false };
    this.assists = Object.assign({ abs: true, tcs: true, esc: true, autoGear: true, steerSens: 1, steerAssist: true }, opts.assists || {});
    this.wet = 0; this.events = []; this.isAI = !!opts.ai; this.damageEnabled = opts.damage !== false;
    this.damage = { body: 0, engine: 0, tyres: [0, 0, 0, 0], frontLights: false, rearLights: false, panels: { front: 0, rear: 0, left: 0, right: 0 } };
    this.odometer = 0; this.airTime = 0; this.flippedTime = 0;
    this.setSpec(spec, true);
  }

  setSpec(spec, reset) {
    this.spec = spec;
    const m = spec.mass, len = spec.dims.len, wid = spec.dims.wid, h = 0.75;
    this.mass = m; this.invMass = 1 / m;
    this.inertia = new Vector3(m / 12 * (h * h + len * len) * 0.8, m / 12 * (wid * wid + len * len) * 0.85, m / 12 * (wid * wid + h * h) * 0.9);
    this.invInertia = new Vector3(1 / this.inertia.x, 1 / this.inertia.y, 1 / this.inertia.z);
    const L = spec.wheelbase, a = L * (1 - spec.frontBias), b = L * spec.frontBias, t = spec.track / 2, R = spec.tyreRadius;
    const s = spec.susp;
    const old = this.wheels;
    this.wheels = [0, 1, 2, 3].map(i => {
      const front = i < 2, left = i % 2 === 0;
      const k = front ? s.kF : s.kR;
      const share = (front ? spec.frontBias : 1 - spec.frontBias) * m * G / 2;
      const cStatic = Math.min(share / k, s.travel * 0.8);
      const hardY = -(spec.cgHeight - R) + (s.travel - cStatic);
      const w = {
        i, front, left, k, travel: s.travel, hardpoint: new Vector3(left ? -t : t, hardY, front ? -a : b),
        radius: R, inertia: 0.6 + R * R * 8, omega: 0, angle: 0, steer: 0, comp: cStatic, prevComp: cStatic,
        contact: false, load: share, staticLoad: share, slipRatio: 0, slipAngle: 0, slipVel: 0, temp: 40, wear: 0,
        surface: 'asphalt', camber: front ? s.camberF : s.camberR, toe: (front ? s.toeF : s.toeR) * Math.PI / 180,
        driven: spec.drivetrain === 'AWD' || (spec.drivetrain === 'FWD' ? front : !front),
        cp: new Vector3(), center: new Vector3(), Fx: 0, Fy: 0, brakeTemp: 30,
      };
      if (old && old[i] && !reset) { w.omega = old[i].omega; w.temp = old[i].temp; w.wear = old[i].wear; w.angle = old[i].angle; }
      return w;
    });
    this.drivenCount = this.wheels.filter(w => w.driven).length;
    if (reset || !this.eng) {
      this.eng = { omega: spec.engine.idle * Math.PI / 30, rpm: spec.engine.idle, boost: 0, temp: 82, health: 1, throttle: 0, torque: 0,
        nitro: spec.engine.nitroCap, nitroTemp: 20, nitroActive: false, limiter: false, lastThrottle: 0, popTimer: 0, load: 0 };
      this.gear = 1; this.shiftTimer = 0; this.pendingGear = null; this.clutchLocked = false; this.clutchEngage = 0;
    } else {
      this.eng.nitro = Math.min(this.eng.nitro, spec.engine.nitroCap);
      if (this.gear > spec.gears.length) this.gear = spec.gears.length;
    }
  }

  place(x, y, z, heading) {
    this.pos.set(x, y, z); this.quat.setFromAxisAngle(_v1.set(0, 1, 0), heading);
    this.vel.set(0, 0, 0); this.angVel.set(0, 0, 0);
    for (const w of this.wheels) { w.omega = 0; w.comp = w.prevComp = w.staticLoad / w.k; }
    this.gear = 1; this.shiftTimer = 0; this.eng.omega = this.spec.engine.idle * Math.PI / 30; this.eng.boost = 0;
    this.flippedTime = 0;
  }
  heading() { const f = this.forward(_v3); return Math.atan2(-f.x, -f.z); }
  forward(out = new Vector3()) { return out.set(0, 0, -1).applyQuaternion(this.quat); }
  right(out = new Vector3()) { return out.set(1, 0, 0).applyQuaternion(this.quat); }
  up(out = new Vector3()) { return out.set(0, 1, 0).applyQuaternion(this.quat); }
  get speed() { return this.vel.length(); }
  get speedKmh() { return this.forward(_v3).dot(this.vel) * 3.6; }
  get rpm() { return this.eng.rpm; }
  /** body slip angle in degrees (positive = sliding right) */
  get slipDeg() {
    const f = this.forward(_v1), r = this.right(_v2);
    const vx = this.vel.dot(f), vy = this.vel.dot(r);
    if (Math.hypot(vx, vy) < 3) return 0;
    return Math.atan2(vy, Math.abs(vx)) * 180 / Math.PI;
  }
  totalRatio(g = this.gear) {
    const s = this.spec;
    if (g === 0) return 0;
    if (g < 0) return -s.gears[0] * 1.15 * s.final;
    return s.gears[g - 1] * s.final;
  }

  shift(dir) {
    if (this.shiftTimer > 0) return;
    const n = this.spec.gears.length;
    const target = clamp(this.gear + dir, -1, n);
    if (target === this.gear) return;
    // don't allow reverse while moving forward quickly
    if (target === -1 && this.speedKmh > 8) return;
    this.pendingGear = target; this.shiftTimer = this.spec.shiftTime; this.events.push({ type: 'shift', up: dir > 0 });
  }

  // ---------------- main step ----------------
  step(dt, world) {
    const spec = this.spec, es = spec.engine, inp = this.input, eng = this.eng;
    const fwd = this.forward(new Vector3()), right = this.right(new Vector3()), up = this.up(new Vector3());
    const speedF = this.vel.dot(fwd);
    const F = new Vector3(0, -G * this.mass, 0), T = new Vector3();

    // ----- gearbox -----
    if (this.shiftTimer > 0) {
      this.shiftTimer -= dt;
      if (this.shiftTimer <= 0) { this.gear = this.pendingGear; this.pendingGear = null; this.clutchLocked = false; }
    }
    const drivenOmega = this.wheels.reduce((s, w) => s + (w.driven ? w.omega : 0), 0) / this.drivenCount;
    if (this.assists.autoGear && this.shiftTimer <= 0) this.autoShift(drivenOmega, speedF);

    // ----- steering -----
    const spd = Math.abs(speedF);
    let lock = spec.steerLock * Math.PI / 180;
    if (this.assists.steerAssist && !this.isAI) lock *= clamp(1 - (spd - 8) / 55, 0.28, 1);
    let steer = clamp(inp.steer * this.assists.steerSens, -1, 1) * lock;
    // counter-steer assist: blend the front wheels toward the direction of travel when sliding
    if (this.assists.countersteer && spd > 5) {
      // only beyond normal cornering slip, and only when the tail is actually stepping out
      const sd = this.slipDeg, over = Math.max(0, Math.abs(sd) - 9) * Math.sign(sd) * Math.PI / 180;
      const yawOut = Math.sign(sd) === -Math.sign(this.angVel.dot(up)) || Math.abs(sd) > 20;
      if (over !== 0 && yawOut) steer = clamp(steer + over * this.assists.countersteer, -spec.steerLock * Math.PI / 180, spec.steerLock * Math.PI / 180);
    }
    const L = spec.wheelbase, halfT = spec.track / 2;
    for (const w of this.wheels) {
      if (!w.front) { w.steer = w.left ? w.toe : -w.toe; continue; }
      let d = steer;
      if (Math.abs(d) > 1e-4) {
        const R = L / Math.tan(Math.abs(d));
        const inner = (d > 0) !== w.left; // right turn: right wheel is inner
        d = Math.sign(d) * Math.atan(L / (R + (inner ? -halfT : halfT)));
      }
      w.steer = d + (w.left ? w.toe : -w.toe);
    }

    // ----- engine torque -----
    const ratio = this.totalRatio(this.shiftTimer > 0 ? 0 : this.gear);
    // automatic gearbox in reverse: the brake pedal drives backwards, throttle brakes
    const revMode = this.assists.autoGear && this.gear === -1;
    const pedal = clamp(revMode ? inp.brake : inp.throttle, 0, 1);
    let throttle = pedal;
    if (this.shiftTimer > 0 && spec.shiftTime > 0.1) throttle *= 0.15;
    const rpm = eng.omega * 30 / Math.PI;
    eng.limiter = rpm > es.redline;
    if (eng.limiter) throttle = 0;
    // traction control: cut throttle when driven wheels spin
    if (this.assists.tcs) {
      let maxSlip = 0;
      for (const w of this.wheels) if (w.driven && w.contact) {
        const vx = Math.max(Math.abs(speedF), 6);
        maxSlip = Math.max(maxSlip, (w.omega * w.radius - Math.abs(speedF)) / vx);
      }
      const lim = spec.tyre.peak * 1.35;
      this.tcsCut = clamp((this.tcsCut ?? 1) + (maxSlip > lim ? -dt * 4 : dt * 3), 0.25, 1);
      throttle *= this.tcsCut;
      this.tcsActive = this.tcsCut < 0.98;
    }
    // ESC: limit power and brake outer front when the body slides
    let escBrake = null;
    if (this.assists.esc && spd > 8) {
      const beta = this.slipDeg;
      if (Math.abs(beta) > 9) {
        throttle *= clamp(1 - (Math.abs(beta) - 9) / 20, 0.4, 1);
        escBrake = beta > 0 ? 1 : 0; // velocity right of heading = oversteer in a left turn: brake the outer (right) front
      }
    }
    this.escActive = escBrake !== null;
    if (this.absActive > 0) this.absActive -= dt;
    // idle controller
    if (rpm < es.idle) throttle = Math.max(throttle, clamp((es.idle - rpm) / 300, 0, 0.35));
    eng.throttle = throttle;

    // boost dynamics
    const tgtBoost = steadyBoost(es, rpm) * (es.induction === 'super' ? Math.max(throttle, 0.2) : throttle);
    if (es.induction !== 'none') {
      const tc = tgtBoost > eng.boost ? Math.max(0.05, es.spool) : 0.22;
      eng.boost += (tgtBoost - eng.boost) * Math.min(1, dt / tc);
      if (eng.lastThrottle > 0.6 && throttle < 0.2 && eng.boost > 0.35 && es.induction !== 'super') { this.events.push({ type: 'bov', amount: eng.boost }); }
    } else eng.boost = 0;
    if (eng.lastThrottle > 0.5 && throttle < 0.1 && rpm > es.redline * 0.6 && Math.random() < 0.3 + (es.exhaustLevel || 0) * 0.23) this.events.push({ type: 'pop', amount: rpm / es.redline });
    eng.lastThrottle = throttle;

    // nitro
    let nitroMul = 1;
    eng.nitroActive = false;
    if (inp.nitro && eng.nitro > 0 && es.nitroCap > 0 && throttle > 0.3 && this.gear > 0) {
      const eff = clamp(1 - (eng.nitroTemp - 75) / 45, 0.2, 1);
      nitroMul = 1 + es.nitroBoost * eff; eng.nitro = Math.max(0, eng.nitro - dt); eng.nitroTemp += dt * 9; eng.nitroActive = true;
    } else eng.nitroTemp += (20 - eng.nitroTemp) * dt * 0.08;

    const health = 0.35 + 0.65 * eng.health;
    const overheat = eng.temp > 112 ? clamp(1 - (eng.temp - 112) / 25, 0.5, 1) : 1;
    const fullTq = engineTorqueAt(es, Math.max(rpm, 400), eng.boost) * nitroMul * health * overheat;
    const frac = clamp(rpm / es.redline, 0, 1.2);
    const friction = es.peakTq * (0.045 + 0.11 * frac * frac) * (es.idleLoss ? 1.1 : 1);
    const Te = throttle * fullTq - friction * (1 - throttle * 0.7);
    eng.torque = Te; eng.load = throttle;

    // ----- clutch -----
    let engage;
    const transOmega = drivenOmega * ratio;
    if (ratio === 0) engage = 0;
    else {
      const transRpm = Math.abs(transOmega) * 30 / Math.PI;
      // automatic clutch: slip below ~1.25x idle, like a launch
      // automatic clutch: open at a standstill off-throttle; while launching it slips
      // to hold the engine near a throttle-dependent launch rpm
      const launchRpm = es.idle * 1.2 + pedal * (es.redline * 0.48 - es.idle * 1.2);
      // once launched the clutch stays in until the car is nearly stopped
      if (transRpm >= launchRpm * 0.97) this.launched = true;
      if (transRpm < es.idle * 1.05 || (pedal < 0.05 && Math.abs(speedF) < 2)) this.launched = false;
      let auto = 1;
      if (!this.launched) auto = pedal > 0.05 ? clamp((rpm - es.idle * 1.05) / Math.max(200, launchRpm - es.idle * 1.05), 0.02, 1) : 0;
      engage = Math.min(auto, 1 - clamp(inp.clutch, 0, 1));
    }
    this.clutchEngage = engage;
    const Tcap = (es.peakTq * 1.3 / Math.max(1, 1 + es.boostTarget * 0.3)) * spec.clutchCap * engage + 1;
    let Tclutch = 0, locked = false;
    if (engage > 0.97 && Math.abs(eng.omega - transOmega) < 25 && Math.abs(Te) < Tcap && Math.abs(transOmega) * 30 / Math.PI > es.idle * 0.95) locked = true;
    if (engage > 0.97 && this.clutchLocked && Math.abs(Te) < Tcap && Math.abs(transOmega) * 30 / Math.PI > es.idle * 0.9) locked = true;
    this.clutchLocked = locked;
    if (!locked && engage > 0) {
      const dw = eng.omega - transOmega;
      Tclutch = clamp(dw * Tcap / 25, -Tcap, Tcap);
      eng.omega += (Te - Tclutch) / es.inertia * dt;
    } else if (!locked) {
      eng.omega += Te / es.inertia * dt;
    }
    const driveEff = 0.9;
    const axleTorque = (locked ? Te : Tclutch) * ratio * driveEff;
    const reflectedInertia = locked ? es.inertia * ratio * ratio / this.drivenCount : 0;
    // torque split
    const isAWD = spec.drivetrain === 'AWD';
    const frontShare = isAWD ? 0.4 : (spec.drivetrain === 'FWD' ? 1 : 0);

    // ----- brakes -----
    const brakeIn = clamp(revMode ? inp.throttle : inp.brake, 0, 1);
    const fadeHot = (w) => 1 - spec.brakes.fade * clamp((w.brakeTemp - 420) / 380, 0, 0.6);

    // ----- per wheel suspension + tyre -----
    const hp = _v1, cpRel = new Vector3(), vC = new Vector3(), hd = new Vector3(), sd = new Vector3();
    let surfaceInfo = null;
    const totalLoad = this.mass * G;
    for (const w of this.wheels) {
      hp.copy(w.hardpoint).applyQuaternion(this.quat).add(this.pos);
      const g = world.sample(hp.x, hp.z, hp.y);
      w.surface = g.surface; surfaceInfo = surfaceInfo || g;
      const upY = Math.max(up.y, 0.25);
      const dist = (hp.y - g.h) / upY;
      const susLen = dist - w.radius;
      w.prevComp = w.comp;
      let comp = w.travel - susLen;
      w.contact = comp > 0 && up.y > 0.2;
      w.comp = clamp(comp, 0, w.travel);
      const restSus = Math.min(susLen, w.travel);
      w.center.copy(hp).addScaledVector(up, -Math.max(0, restSus));
      // drive / brake torques for this wheel
      let Td = 0;
      if (w.driven) {
        const share = isAWD ? (w.front ? frontShare : 1 - frontShare) / 2 : 1 / this.drivenCount;
        Td = axleTorque * share;
      }
      let Tb = brakeIn * spec.brakes.torque * (w.front ? spec.brakes.bias : 1 - spec.brakes.bias) * fadeHot(w);
      if (!w.front && inp.handbrake > 0) Tb += inp.handbrake * 4200;
      if (escBrake !== null && w.front && (w.left ? 0 : 1) === escBrake) Tb += 1400;
      if (this.assists.abs && w.contact && w.slipRatio < -spec.tyre.peak * 1.3 && !(inp.handbrake > 0 && !w.front)) { Tb *= 0.25; this.absActive = 0.15; }
      const I = w.inertia + (w.driven ? reflectedInertia : 0);

      if (!w.contact) {
        w.load = 0; w.Fx = w.Fy = 0; w.slipRatio = 0; w.slipAngle = 0; w.slipVel = 0;
        w.omega += Td / I * dt;
        const dec = Tb / I * dt; w.omega = Math.abs(w.omega) <= dec ? 0 : w.omega - Math.sign(w.omega) * dec;
        w.omega *= 0.999;
        continue;
      }
      // suspension force
      const compVel = (w.comp - w.prevComp) / dt;
      const cornerMass = w.staticLoad / G;
      const crit = 2 * Math.sqrt(w.k * cornerMass);
      const damp = spec.susp.damper * crit * (compVel > 0 ? 0.75 : 1.3);
      let Fs = w.k * w.comp + damp * compVel;
      if (comp > w.travel) Fs += (comp - w.travel) * w.k * 12 + Math.max(0, compVel) * crit; // bump stop
      // anti-roll bar
      const other = this.wheels[w.i ^ 1];
      Fs += (w.comp - other.comp) * w.k * spec.susp.arb * (w.front ? 1.25 : 0.6);
      const N = clamp(Fs, 0, totalLoad * 2.2);
      w.load = N;
      // contact point & ground frame
      w.cp.copy(hp).addScaledVector(up, -dist);
      const n = _v2.set(g.nx, g.ny, g.nz);
      cpRel.copy(w.cp).sub(this.pos);
      vC.copy(this.angVel).cross(cpRel).add(this.vel);
      // wheel heading on ground plane
      hd.copy(fwd).multiplyScalar(Math.cos(w.steer)).addScaledVector(right, Math.sin(w.steer));
      hd.addScaledVector(n, -hd.dot(n)).normalize();
      sd.copy(hd).cross(n).normalize(); // right
      const vx = vC.dot(hd), vy = vC.dot(sd);
      // grip
      const tyre = spec.tyre;
      let mu = tyre.mu * g.grip;
      if (g.surface !== 'asphalt') mu = tyre.mu * (g.surface === 'dirt' || g.surface === 'sand' ? tyre.offMul * 1.05 : tyre.offMul) * (g.surface === 'sand' ? 0.8 : 1);
      if (this.wet > 0) mu *= 1 - (1 - tyre.wetMul) * this.wet;
      mu *= clamp(1 - Math.abs(w.temp - tyre.optT) * 0.0028, 0.8, 1.03);
      mu *= 1 - w.wear * 0.3;
      mu *= 1 - this.damage.tyres[w.i] * 0.45;
      mu *= 1 - 0.08 * (N / w.staticLoad - 1); // load sensitivity
      const camber = -w.camber; // positive = negative camber amount
      const muY = mu * (1 + clamp(camber, 0, 3.2) * 0.022 - Math.max(0, camber - 3.2) * 0.05) * (w.front ? 1 + (spec.susp.caster - 6) * 0.004 : 1);
      const muX = mu * (1 - Math.abs(camber) * 0.012);
      const kp = tyre.peak, ap = (tyre.peak + 0.035) * 1.05 + (tyre.id === 'drift' ? 0.02 : 0);
      const v0 = 3.0, den = Math.max(Math.abs(vx), v0);
      // --- longitudinal: semi-implicit wheel spin ---
      const R = w.radius;
      const alpha = Math.atan2(vy, den);
      const sy = alpha / ap;
      // secant stiffness at the previous operating point keeps the implicit solve energy-consistent
      const D = muX * N * (MF_C * MF_B) / kp / den * (w.secant || 1);
      let om = (w.omega + dt / I * (Td + R * D * vx)) / (1 + dt / I * R * R * D);
      let kappa = (om * R - vx) / den;
      const sxL = kappa / kp;
      if (Math.hypot(sxL, sy) > 1) {
        // saturated: explicit with sliding force
        const k0 = (w.omega * R - vx) / den, sx0 = k0 / kp, s0 = Math.max(1e-6, Math.hypot(sx0, sy));
        const Fx0 = muX * N * mf(s0) * sx0 / s0;
        om = w.omega + dt / I * (Td - Fx0 * R);
      }
      // brakes (can't reverse rotation)
      const dec = Tb / I * dt; om = Math.abs(om) <= dec ? 0 : om - Math.sign(om) * dec;
      w.omega = om;
      kappa = (w.omega * R - vx) / den;
      const sx = kappa / kp, sTot = Math.hypot(sx, sy);
      let Fx = 0, Fy = 0;
      if (sTot > 1e-6) { const Fm = mf(sTot); Fx = muX * N * Fm * sx / sTot; Fy = -muY * N * Fm * sy / sTot; }
      w.secant = sTot > 1e-3 ? clamp(mf(sTot) / (sTot * MF_B * MF_C), 0.05, 1) : 1;
      // rolling resistance
      Fx -= Math.sign(vx) * Math.min(Math.abs(vx) * 40, N * (g.surface === 'asphalt' ? 0.012 : 0.04));
      w.Fx = Fx; w.Fy = Fy; w.slipRatio = kappa; w.slipAngle = alpha;
      w.slipVel = Math.hypot(w.omega * R - vx, vy);
      // apply forces
      _v3.copy(hd).multiplyScalar(Fx).addScaledVector(sd, Fy).addScaledVector(n, N * Math.max(n.dot(up), 0.3));
      F.add(_v3); T.add(cpRel.clone().cross(_v3));
      // tyre temperature & wear
      const work = Math.abs(w.slipVel) * N * mu * 0.00002;
      w.temp += (work * 18 - (w.temp - 35) * 0.012 * (1 + spd * 0.02) + Math.max(0, spec.tyre.pressure < 2 ? (2 - spec.tyre.pressure) : 0) * spd * 0.002) * dt;
      w.temp = clamp(w.temp, 20, 160);
      w.wear = Math.min(0.95, w.wear + work * 0.00003 * tyre.wear * (w.temp > tyre.optT + 30 ? 2.5 : 1) * dt * 60);
      w.brakeTemp += (Tb * Math.abs(w.omega) * 0.00009 - (w.brakeTemp - 30) * 0.04 * (1 + spd * 0.02)) * dt;
    }
    this.surface = surfaceInfo ? surfaceInfo.surface : 'asphalt';

    // diff coupling (velocity-level)
    const couple = (a, b, lock) => {
      if (!a.driven || !b.driven) return;
      const avg = (a.omega + b.omega) / 2; const f = lock >= 0.99 ? 1 : 1 - Math.exp(-lock * 60 * dt);
      a.omega += (avg - a.omega) * f; b.omega += (avg - b.omega) * f;
    };
    if (spec.drivetrain !== 'FWD') couple(this.wheels[2], this.wheels[3], spec.diff.lock);
    if (spec.drivetrain !== 'RWD') couple(this.wheels[0], this.wheels[1], isAWD ? 0.2 : spec.diff.lock * 0.6);
    if (isAWD) { // center viscous coupling
      const fa = (this.wheels[0].omega + this.wheels[1].omega) / 2, ra = (this.wheels[2].omega + this.wheels[3].omega) / 2;
      const d = (ra - fa) * (1 - Math.exp(-25 * dt)) * 0.5;
      this.wheels[0].omega += d; this.wheels[1].omega += d; this.wheels[2].omega -= d; this.wheels[3].omega -= d;
    }
    // engine speed sync when locked
    const newDriven = this.wheels.reduce((s, w) => s + (w.driven ? w.omega : 0), 0) / this.drivenCount;
    if (locked) eng.omega = newDriven * ratio;
    eng.omega = clamp(eng.omega, es.idle * 0.55 * Math.PI / 30, (es.redline + 400) * Math.PI / 30);
    eng.rpm = eng.omega * 30 / Math.PI;
    for (const w of this.wheels) w.angle += w.omega * dt;

    // engine heat
    const powerFrac = clamp(Math.abs(Te) * eng.omega / Math.max(1, es.peakTq * es.redline * 0.105), 0, 1.5);
    const heat = (6 + powerFrac * 26 * (1 + eng.boost * 0.35)) * es.heatMul * (eng.nitroActive ? 1.4 : 1);
    const cool = (eng.temp - 70) * (0.25 + Math.min(spd, 60) * 0.012) * es.reject * (1 - this.damage.panels.front * 0.4);
    eng.temp += (heat - cool) * dt * 0.08;
    if (eng.temp > 118) eng.health = Math.max(0, eng.health - (eng.temp - 118) * 0.0004 * dt);
    if (eng.boost > es.strength) eng.health = Math.max(0, eng.health - (eng.boost - es.strength) * 0.004 * dt);
    if (this.damageEnabled) this.damage.engine = 1 - eng.health;

    // ----- aero -----
    const v2 = this.vel.lengthSq();
    if (v2 > 0.01) {
      const vmag = Math.sqrt(v2);
      F.addScaledVector(this.vel, -0.5 * RHO * spec.aero.cd * spec.aero.area * vmag * (1 + this.damage.body * 0.1));
      const vf2 = speedF * speedF;
      const dfF = 0.5 * RHO * spec.aero.clF * spec.aero.area * vf2, dfR = 0.5 * RHO * spec.aero.clR * spec.aero.area * vf2;
      const aF = spec.wheelbase * (1 - spec.frontBias), bR = spec.wheelbase * spec.frontBias;
      F.addScaledVector(up, -(dfF + dfR));
      T.add(_v3.copy(fwd).multiplyScalar(aF).cross(_v1.copy(up).multiplyScalar(-dfF)));
      T.add(_v3.copy(fwd).multiplyScalar(-bR).cross(_v1.copy(up).multiplyScalar(-dfR)));
    }

    // ----- body vs ground (rollover / bottoming) -----
    this.bodyGroundContact(world, F, T, up);

    // ----- integrate -----
    this.vel.addScaledVector(F, this.invMass * dt);
    _qi.copy(this.quat).invert();
    const Tl = _v1.copy(T).applyQuaternion(_qi);
    const wl = _v2.copy(this.angVel).applyQuaternion(_qi);
    wl.x += Tl.x * this.invInertia.x * dt; wl.y += Tl.y * this.invInertia.y * dt; wl.z += Tl.z * this.invInertia.z * dt;
    wl.multiplyScalar(0.9995);
    this.angVel.copy(wl).applyQuaternion(this.quat);
    // low-speed sleep to kill jitter
    if (this.vel.lengthSq() < 0.0025 && throttle < 0.05 && this.wheels.every(w => w.contact)) { this.vel.multiplyScalar(0.9); this.angVel.multiplyScalar(0.9); }
    this.pos.addScaledVector(this.vel, dt);
    const wq = _q.set(this.angVel.x * dt * 0.5, this.angVel.y * dt * 0.5, this.angVel.z * dt * 0.5, 0).multiply(this.quat);
    this.quat.x += wq.x; this.quat.y += wq.y; this.quat.z += wq.z; this.quat.w += wq.w; this.quat.normalize();
    this.odometer += Math.abs(speedF) * dt;

    // static world colliders
    world.collideVehicle(this);
    // water: heavy drag, flag for respawn
    const gw = world.heightAt ? world.heightAt(this.pos.x, this.pos.z) : 0;
    this.inWater = gw < -0.3 && this.pos.y < 0.6;
    if (this.inWater) { this.vel.multiplyScalar(1 - 2.5 * dt); this.angVel.multiplyScalar(1 - 2 * dt); }
    this.airTime = this.wheels.some(w => w.contact) ? 0 : this.airTime + dt;
    this.flippedTime = up.y < 0.3 ? this.flippedTime + dt : 0;
  }

  autoShift(drivenOmega, speedF) {
    const es = this.spec.engine, n = this.spec.gears.length;
    const inp = this.input;
    if (this.gear === 0) this.gear = 1;
    // reverse when holding brake at standstill
    if (this.gear >= 1 && inp.brake > 0.5 && inp.throttle < 0.1 && speedF < 0.5 && !this.holdForward) {
      this.revHold = (this.revHold || 0) + PHYS_DT;
      if (this.revHold > 0.35) { this.gear = -1; this.revHold = 0; return; }
    } else this.revHold = 0;
    if (this.gear === -1) { if (inp.throttle > 0.3 && speedF > -1) this.gear = 1; return; }
    const rpmAt = (g) => Math.abs(drivenOmega * this.totalRatio(g)) * 30 / Math.PI;
    this.shiftCooldown = Math.max(0, (this.shiftCooldown || 0) - PHYS_DT);
    if (this.shiftCooldown > 0) return;
    const upRpm = es.redline * (inp.throttle > 0.6 ? 0.96 : 0.72);
    const slipping = this.wheels.some(w => w.driven && w.slipRatio > 0.35);
    if (this.gear < n && this.eng.rpm > upRpm && (rpmAt(this.gear) > upRpm * 0.9 || slipping)) { this.shift(1); this.shiftCooldown = 0.8; }
    else if (this.gear > 1) {
      const lowRpm = inp.throttle > 0.6 ? es.redline * 0.5 : es.redline * 0.28;
      if (rpmAt(this.gear) < lowRpm && rpmAt(this.gear - 1) < upRpm * 0.8 && !slipping) { this.shift(-1); this.shiftCooldown = 0.6; }
    }
  }

  bodyGroundContact(world, F, T, up) {
    const d = this.spec.dims, cg = this.spec.cgHeight;
    const hx = d.wid / 2 * 0.95, hz = d.len / 2 * 0.95, yb = -cg + 0.22, yt = d.hei - cg - 0.05;
    const pts = [[-hx, yb, -hz], [hx, yb, -hz], [-hx, yb, hz], [hx, yb, hz], [-hx * 0.8, yt, -hz * 0.35], [hx * 0.8, yt, -hz * 0.35], [-hx * 0.8, yt, hz * 0.45], [hx * 0.8, yt, hz * 0.45], [0, yt, 0]];
    const p = new Vector3(), r = new Vector3(), vp = new Vector3();
    for (const q of pts) {
      r.set(q[0], q[1], q[2]).applyQuaternion(this.quat); p.copy(r).add(this.pos);
      const g = world.sample(p.x, p.z, p.y);
      const pen = g.h - p.y;
      if (pen > 0) {
        vp.copy(this.angVel).cross(r).add(this.vel);
        const vn = vp.y;
        const fn = (pen * this.mass * 260 - vn * this.mass * 18) / 2.5;
        if (fn > 0) {
          const f = new Vector3(-vp.x * this.mass * 1.2, fn, -vp.z * this.mass * 1.2);
          const fl = Math.hypot(f.x, f.z); if (fl > fn * 0.6) { f.x *= fn * 0.6 / fl; f.z *= fn * 0.6 / fl; }
          F.add(f); T.add(r.clone().cross(f));
          if (vn < -4 && this.damageEnabled) this.applyDamage(r, Math.abs(vn) * 0.02, 'top');
        }
      }
    }
  }

  /** Apply an impulse at world-relative point r (from CG). */
  applyImpulse(r, J) {
    this.vel.addScaledVector(J, this.invMass);
    _qi.copy(this.quat).invert();
    const tl = _v1.copy(r).cross(J).applyQuaternion(_qi);
    tl.x *= this.invInertia.x; tl.y *= this.invInertia.y; tl.z *= this.invInertia.z;
    this.angVel.add(tl.applyQuaternion(this.quat));
  }
  /** effective inverse mass along normal n at point r */
  invMassAlong(r, n) {
    _qi.copy(this.quat).invert();
    const rn = _v1.copy(r).cross(n).applyQuaternion(_qi);
    rn.x *= this.invInertia.x; rn.y *= this.invInertia.y; rn.z *= this.invInertia.z;
    rn.applyQuaternion(this.quat);
    return this.invMass + _v2.copy(rn).cross(r).dot(n);
  }
  pointVel(r, out) { return out.copy(this.angVel).cross(r).add(this.vel); }

  applyDamage(rWorld, amount, kind) {
    if (!this.damageEnabled || amount <= 0.002) return;
    const local = rWorld.clone().applyQuaternion(_qi.copy(this.quat).invert());
    const d = this.damage, len = this.spec.dims.len;
    d.body = Math.min(1, d.body + amount * 0.5);
    let zone;
    if (local.z < -len * 0.3) zone = 'front'; else if (local.z > len * 0.3) zone = 'rear'; else zone = local.x < 0 ? 'left' : 'right';
    d.panels[zone] = Math.min(1, d.panels[zone] + amount);
    const mech = this.mechDamage !== false; // 'visual only' damage mode leaves the mechanics intact
    if (zone === 'front') {
      if (d.panels.front > 0.35 && !d.frontLights) { d.frontLights = true; this.events.push({ type: 'glass' }); }
      if (mech) this.eng.health = Math.max(0, this.eng.health - amount * 0.25);
    }
    if (zone === 'rear' && d.panels.rear > 0.35) d.rearLights = true;
    if (zone === 'left' || zone === 'right') {
      const idx = (local.z < 0 ? 0 : 2) + (zone === 'left' ? 0 : 1);
      if (amount > 0.12 && mech) d.tyres[idx] = Math.min(1, d.tyres[idx] + amount * 0.8);
    }
    this.events.push({ type: 'damage', local, amount, zone, kind });
  }

  repair() {
    this.damage = { body: 0, engine: 0, tyres: [0, 0, 0, 0], frontLights: false, rearLights: false, panels: { front: 0, rear: 0, left: 0, right: 0 } };
    this.eng.health = 1; this.eng.temp = 85;
    for (const w of this.wheels) w.wear = 0;
    this.events.push({ type: 'repaired' });
  }
  refillNitro(amount = Infinity) { this.eng.nitro = Math.min(this.spec.engine.nitroCap, this.eng.nitro + amount); }

  telemetry() {
    const e = this.eng, es = this.spec.engine;
    const hp = Math.max(0, e.torque) * e.rpm / 7121;
    return { speed: Math.abs(this.speedKmh), rpm: e.rpm, redline: es.redline, gear: this.shiftTimer > 0 ? 'N' : (this.gear === -1 ? 'R' : this.gear === 0 ? 'N' : String(this.gear)),
      boost: e.boost, boostMax: es.boostTarget, temp: e.temp, nitro: es.nitroCap ? e.nitro / es.nitroCap : 0, nitroTemp: e.nitroTemp, nitroOn: e.nitroActive,
      hp, torque: e.torque, health: e.health, damage: this.damage.body, tyreTemps: this.wheels.map(w => w.temp), tyreWear: this.wheels.map(w => w.wear),
      slip: this.slipDeg, limiter: e.limiter, clutch: this.clutchEngage, hasNitro: es.nitroCap > 0, hasTurbo: es.induction !== 'none' };
  }
}

/** Car-to-car collision: three spheres per car along its length. */
export function collideVehicles(a, b) {
  const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z;
  if (dx * dx + dz * dz > 49) return 0;
  const fa = a.forward(new Vector3()), fb = b.forward(new Vector3());
  const ra = a.spec.dims.wid * 0.5, rb = b.spec.dims.wid * 0.5;
  const la = a.spec.dims.len * 0.5 - ra, lb = b.spec.dims.len * 0.5 - rb;
  let worst = null;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const pa = a.pos.clone().addScaledVector(fa, i * la), pb = b.pos.clone().addScaledVector(fb, j * lb);
    const d = pa.clone().sub(pb); d.y *= 0.5;
    const dist = d.length(), pen = ra + rb - dist;
    if (pen > 0 && (!worst || pen > worst.pen)) worst = { pen, n: d.multiplyScalar(1 / Math.max(dist, 1e-4)), pa, pb };
  }
  if (!worst) return 0;
  const n = worst.n; n.y = 0; n.normalize();
  const cp = worst.pb.clone().addScaledVector(n, rb);
  const rA = cp.clone().sub(a.pos), rB = cp.clone().sub(b.pos);
  const va = a.pointVel(rA, new Vector3()), vb = b.pointVel(rB, new Vector3());
  const vrel = va.sub(vb).dot(n);
  const ma = a.mass, mb = b.mass;
  // positional correction
  const corr = worst.pen * 0.6;
  a.pos.addScaledVector(n, corr * mb / (ma + mb)); b.pos.addScaledVector(n, -corr * ma / (ma + mb));
  if (vrel >= 0) return 0;
  const e = 0.25;
  const j = -(1 + e) * vrel / (a.invMassAlong(rA, n) + b.invMassAlong(rB, n));
  const J = n.clone().multiplyScalar(j);
  a.applyImpulse(rA, J); b.applyImpulse(rB, J.clone().negate());
  const sev = Math.abs(vrel) / 25;
  a.applyDamage(rA, sev * 0.35, 'car'); b.applyDamage(rB, sev * 0.35, 'car');
  a.events.push({ type: 'hit', strength: Math.abs(vrel), point: cp.clone() });
  b.events.push({ type: 'hit', strength: Math.abs(vrel), point: cp.clone() });
  return Math.abs(vrel);
}
