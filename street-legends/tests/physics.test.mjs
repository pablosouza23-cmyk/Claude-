// Headless physics checks: node street-legends/tests/physics.test.mjs
import { Vehicle, PHYS_DT } from '../js/physics/vehicle.js';
import { CARS, carById } from '../js/data/cars.js';
import { defaultConfig, computeSpec, estimatePerformance } from '../js/data/parts.js';

const flat = { sample: () => ({ h: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', grip: 1 }), collideVehicle() {} };
let fails = 0; const check = (c, msg) => { if (!c) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

function makeCar(id, mod) {
  const car = carById(id); const cfg = defaultConfig(car); if (mod) mod(cfg);
  const v = new Vehicle(computeSpec(car, cfg), {}); v.place(0, car.cgHeight + 0.05, 0, 0); return v;
}
function run(v, secs, f) { const n = Math.round(secs / PHYS_DT); for (let i = 0; i < n; i++) { if (f) f(i * PHYS_DT); v.step(PHYS_DT, flat); } }
function accel(v) {
  let t100 = null, t = 0; v.input.throttle = 1;
  for (let i = 0; i < 240 * 60; i++) { v.step(PHYS_DT, flat); t += PHYS_DT; if (t100 === null && v.speedKmh >= 100) t100 = t; }
  return { t100, vmax: v.speedKmh };
}
// settle
for (const c of CARS) {
  const v = makeCar(c.id); run(v, 2);
  const stable = Math.abs(v.vel.length()) < 0.2 && v.wheels.every(w => w.contact) && Math.abs(v.pos.x) < 0.1;
  check(stable, `${c.id} settles at rest (y=${v.pos.y.toFixed(3)} v=${v.vel.length().toFixed(3)})`);
  const r = accel(v);
  const est = estimatePerformance(v.spec);
  console.log(`     ${c.name.padEnd(26)} sim 0-100 ${r.t100?.toFixed(2)}s vmax ${r.vmax.toFixed(0)} | est ${est.t100.toFixed(2)}s ${est.vmax.toFixed(0)} hp ${est.hp.toFixed(0)}`);
  check(r.t100 && r.t100 < 15 && r.vmax > 140 && isFinite(v.pos.x) && Math.abs(v.pos.x) < 30, `${c.id} accelerates straight`);
}
// upgrades must change the sim
{
  const base = accel(makeCar('silvia'));
  const up = accel(makeCar('silvia', cfg => { cfg.parts.ecu = 3; cfg.parts.intake = 3; cfg.induction = 'single'; cfg.boost = 1.2; cfg.parts.pistons = 3; cfg.parts.injectors = 3; cfg.parts.fuelPump = 3; cfg.parts.intercooler = 3; cfg.trans.clutch = 3; cfg.tyres = 'semi'; }));
  check(up.t100 < base.t100 - 0.3 && up.vmax > base.vmax, `upgrades improve sim: 0-100 ${base.t100.toFixed(2)} -> ${up.t100.toFixed(2)}, vmax ${base.vmax.toFixed(0)} -> ${up.vmax.toFixed(0)}`);
  const swap = accel(makeCar('silvia', cfg => { cfg.engine = 'V8_62'; cfg.induction = 'none'; }));
  check(swap.t100 < base.t100, `V8 swap faster: ${swap.t100.toFixed(2)}`);
  const nos = makeCar('silvia', cfg => { cfg.nitro = 3; }); nos.input.nitro = true; const rn = accel(nos);
  check(rn.t100 < base.t100, `nitro faster: ${rn.t100.toFixed(2)} (left ${nos.eng.nitro.toFixed(1)}s)`);
}
// braking from 100
{
  const v = makeCar('m4'); v.input.throttle = 1; for (let i = 0; i < 240 * 30 && v.speedKmh < 100; i++) v.step(PHYS_DT, flat);
  v.input.throttle = 0; v.input.brake = 1; const x0 = v.pos.clone(); let t = 0;
  while (v.speedKmh > 0.5 && t < 10) { v.step(PHYS_DT, flat); t += PHYS_DT; }
  const d = v.pos.distanceTo(x0);
  check(d > 25 && d < 60 && Math.abs(v.pos.x) < 3, `braking ~${v.speedKmh.toFixed(0)}->0 distance ${d.toFixed(1)}m in ${t.toFixed(2)}s, drift x ${v.pos.x.toFixed(2)}`);
}
// steady cornering: turn right at 60 km/h
{
  const v = makeCar('m4'); v.assists.steerAssist = false;
  run(v, 25, () => { v.input.throttle = v.speedKmh < 60 ? 0.6 : 0.15; });
  v.input.steer = 0.25; let maxLat = 0;
  run(v, 6, () => { v.input.throttle = v.speedKmh < 60 ? 0.5 : 0.2; const lat = v.angVel.y * v.vel.length(); maxLat = Math.max(maxLat, Math.abs(lat)); });
  const right = v.right(); 
  check(maxLat > 3 && v.up().y > 0.9, `cornering lat accel ${(maxLat / 9.81).toFixed(2)} g, upright ${v.up().y.toFixed(3)}, yaw ${v.angVel.y.toFixed(2)} (neg=right)`);
  check(v.angVel.y < 0, 'steer right turns right');
}
// drift: RWD with handbrake + power should exceed 20deg slip
{
  const v = makeCar('silvia', c => { c.tyres = 'drift'; c.trans.diff = 'locked'; c.induction='single'; c.boost=1.0; }); v.assists = { abs: false, tcs: false, esc: false, autoGear: true, steerSens: 1, steerAssist: false };
  run(v, 15, () => { v.input.throttle = v.speedKmh < 70 ? 1 : 0.3; });
  let maxSlip = 0;
  run(v, 4, (t) => { v.input.steer = t < 0.6 ? 0.6 : -0.25; v.input.handbrake = t < 0.4 ? 1 : 0; v.input.throttle = 1; maxSlip = Math.max(maxSlip, Math.abs(v.slipDeg)); });
  check(maxSlip > 20 && isFinite(v.pos.x), `drift slip reached ${maxSlip.toFixed(1)} deg`);
}
// reverse
{
  const v = makeCar('hatch88'); v.input.brake = 1; run(v, 3);
  check(v.gear === -1 && v.speedKmh < -2, `reverses with brake held: gear ${v.gear} speed ${v.speedKmh.toFixed(1)}`);
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
