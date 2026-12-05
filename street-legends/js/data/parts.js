// Parts catalogue + the function that turns (car, config) into a physics spec.
// Every installed part changes the spec, and the spec is what the simulation
// in js/physics/vehicle.js runs on: nothing here is cosmetic-only unless it's
// in the VISUAL section.
import { ENGINES, baseTorqueShape, carById } from './cars.js';

// ---------- engine internals: levels 0 (stock) .. 3 ----------
// tq: torque multiplier per level, rpm: redline delta, strength: safe boost (bar),
// inertia: engine inertia multiplier, heat: heat-generation multiplier, fuel: fuel-flow capacity (hp)
export const ENGINE_PARTS = {
  pistons:   { name: 'Pistons',          desc: 'Forged pistons raise compression and boost tolerance.', price: [0, 2200, 4800, 9000],  tq: [1, 1.03, 1.06, 1.08], strength: [0, 0.35, 0.8, 1.3] },
  rods:      { name: 'Connecting Rods',  desc: 'H-beam / billet rods allow higher revs and boost.',      price: [0, 1800, 3900, 7200],  rpm: [0, 300, 650, 1000], strength: [0, 0.3, 0.6, 1.0] },
  crank:     { name: 'Crankshaft',       desc: 'Lightweight crank: faster revving, higher limiter.',    price: [0, 2500, 5200, 9800],  rpm: [0, 200, 400, 700], inertia: [1, 0.88, 0.76, 0.65] },
  heads:     { name: 'Cylinder Heads',   desc: 'Ported heads improve airflow at high rpm.',             price: [0, 3000, 6200, 11000], tq: [1, 1.04, 1.08, 1.12], peakShift: [0, 0.02, 0.04, 0.06] },
  valves:    { name: 'Valves & Springs', desc: 'Stiffer springs prevent valve float.',                  price: [0, 1200, 2600, 4800],  rpm: [0, 250, 500, 800], tq: [1, 1.01, 1.02, 1.03] },
  cams:      { name: 'Camshafts',        desc: 'Aggressive cams move power up the rev range.',          price: [0, 1600, 3600, 6600],  tq: [1, 1.03, 1.06, 1.09], peakShift: [0, 0.03, 0.06, 0.1], idleLoss: [0, 0.03, 0.07, 0.12] },
  intake:    { name: 'Intake Manifold',  desc: 'Larger plenum and runners.',                            price: [0, 1100, 2500, 4600],  tq: [1, 1.03, 1.05, 1.07] },
  injectors: { name: 'Fuel Injectors',   desc: 'Bigger injectors raise the fuel-flow ceiling.',         price: [0, 900, 2100, 3900],   fuel: [0, 120, 300, 600] },
  fuelPump:  { name: 'Fuel Pump',        desc: 'High-flow pump feeds the injectors.',                   price: [0, 700, 1600, 3000],   fuel: [0, 100, 250, 500] },
  airFilter: { name: 'Air Filter',       desc: 'Low-restriction filter.',                               price: [0, 300, 700, 1300],    tq: [1, 1.015, 1.03, 1.04] },
  ecu:       { name: 'ECU',              desc: 'Remap: timing, fuel and boost control.',                price: [0, 1500, 3500, 6500],  tq: [1, 1.04, 1.07, 1.1], rpm: [0, 150, 300, 500], boostCtl: [0.8, 0.9, 1.0, 1.0] },
  cooling:   { name: 'Engine Cooling',   desc: 'Oil cooler and high-flow water pump.',                  price: [0, 800, 1900, 3600],   heat: [1, 0.85, 0.7, 0.55] },
  radiator:  { name: 'Radiator',         desc: 'Aluminium radiator rejects more heat.',                 price: [0, 600, 1400, 2800],   reject: [1, 1.25, 1.55, 1.9] },
  exhaust:   { name: 'Exhaust System',   desc: 'Cat-back to straight-pipe: less back-pressure, louder note, more pops.', price: [0, 700, 1600, 3200], tq: [1, 1.025, 1.045, 1.065], pops: [0, 0.3, 0.6, 1] },
  intercooler:{ name: 'Intercooler',     desc: 'Cools charge air: more power per bar of boost.',        price: [0, 1200, 2700, 5000],  icEff: [0.72, 0.82, 0.9, 0.96], heat: [1, 0.95, 0.9, 0.85] },
};
export const ENGINE_PART_KEYS = Object.keys(ENGINE_PARTS);
export const LEVEL_NAMES = ['Stock', 'Street', 'Sport', 'Race'];

export const INDUCTION = {
  none:  { name: 'Naturally Aspirated', price: 0, maxBoost: 0, spool: 0, lagRpm: 0, parasitic: 0 },
  single:{ name: 'Single Turbo',  price: 9500,  maxBoost: 1.6, spool: 1.1,  lagRpm: 0.48, parasitic: 0, desc: 'Big top-end, noticeable lag.' },
  twin:  { name: 'Twin Turbo',    price: 15500, maxBoost: 1.4, spool: 0.55, lagRpm: 0.36, parasitic: 0, desc: 'Faster spool, broad torque.' },
  super: { name: 'Supercharger',  price: 13000, maxBoost: 1.0, spool: 0.08, lagRpm: 0.0,  parasitic: 0.06, desc: 'Instant boost tied to rpm, costs some crank power.' },
};

export const NITRO = [
  { name: 'None',            price: 0,    capacity: 0,  boost: 0 },
  { name: 'NOS Street 5lb',  price: 3500, capacity: 7,  boost: 0.25 },
  { name: 'NOS Sport 10lb',  price: 7000, capacity: 11, boost: 0.35 },
  { name: 'NOS Race Dual',   price: 12500,capacity: 15, boost: 0.48 },
];

export const TYRES = {
  street:  { name: 'Street',       price: 0,    mu: 1.0,  peak: 0.11, wear: 1.0, optT: 70,  wetMul: 0.78, offMul: 0.62 },
  sport:   { name: 'Sport',        price: 1800, mu: 1.1,  peak: 0.1,  wear: 1.2, optT: 80,  wetMul: 0.72, offMul: 0.55 },
  semi:    { name: 'Semi-Slick',   price: 3600, mu: 1.22, peak: 0.095,wear: 1.6, optT: 90,  wetMul: 0.6,  offMul: 0.48 },
  slick:   { name: 'Racing Slick', price: 6200, mu: 1.36, peak: 0.09, wear: 2.2, optT: 95,  wetMul: 0.4,  offMul: 0.4 },
  drift:   { name: 'Drift Compound',price: 2400,mu: 0.96, peak: 0.13, wear: 1.8, optT: 75,  wetMul: 0.7,  offMul: 0.55, smoke: 1.6 },
  offroad: { name: 'All-Terrain',  price: 2900, mu: 0.92, peak: 0.13, wear: 0.8, optT: 60,  wetMul: 0.85, offMul: 0.95 },
};

export const SUSPENSION_LEVELS = [
  { name: 'Stock',      price: 0,    adjustable: false, kMul: 1.0, damp: 0.30 },
  { name: 'Sport Springs', price: 2200, adjustable: false, kMul: 1.25, damp: 0.34 },
  { name: 'Coilovers',  price: 5200, adjustable: true,  kMul: 1.35, damp: 0.36 },
  { name: 'Race Coilovers', price: 9800, adjustable: true, kMul: 1.6, damp: 0.4 },
];

export const GEARBOX_LEVELS = [
  { name: 'Stock',           price: 0,    shift: 0.32, custom: false },
  { name: 'Short-Shift',     price: 2600, shift: 0.2,  custom: false },
  { name: 'Close-Ratio Sport',price: 6500, shift: 0.13, custom: true },
  { name: 'Sequential Race', price: 14000, shift: 0.06, custom: true },
];
export const CLUTCH_LEVELS = [
  { name: 'Stock',          price: 0,    cap: 1.25 },
  { name: 'Sport Clutch',   price: 1400, cap: 1.7 },
  { name: 'Twin-Plate',     price: 3200, cap: 2.4 },
  { name: 'Carbon Triple',  price: 6200, cap: 3.5 },
];
export const DIFFS = {
  open:   { name: 'Open',        price: 0,    lock: 0.0 },
  lsd:    { name: 'Limited-Slip',price: 2400, lock: 0.45 },
  locked: { name: 'Welded/Spool',price: 900,  lock: 1.0 },
};
export const BRAKE_LEVELS = [
  { name: 'Stock',        price: 0,    torque: 1.0, fade: 1.0 },
  { name: 'Sport Brakes', price: 2800, torque: 1.2, fade: 0.6 },
  { name: 'Racing Brakes',price: 7400, torque: 1.42, fade: 0.3 },
];
export const WEIGHT_LEVELS = [
  { name: 'Stock', price: 0, mul: 1.0 }, { name: 'Stage 1 (-3%)', price: 2500, mul: 0.97 },
  { name: 'Stage 2 (-6%)', price: 6500, mul: 0.94 }, { name: 'Stage 3 (-10%)', price: 14000, mul: 0.9 },
];

// ---------- VISUAL ----------
export const VISUAL = {
  frontBumper: ['Stock', 'Street Lip', 'Aero Splitter'],
  rearBumper:  ['Stock', 'Diffuser', 'Race Diffuser'],
  skirts:      ['Stock', 'Side Skirts', 'Aero Skirts'],
  spoiler:     ['None', 'Ducktail', 'Lip Spoiler', 'GT Wing', 'Drift Wing'],
  hood:        ['Stock', 'Vented', 'Scoop', 'Carbon'],
  mirrors:     ['Stock', 'Aero'],
  headlights:  ['Stock', 'LED Projector', 'Angel Eyes'],
  taillights:  ['Stock', 'LED Bar', 'Smoked'],
  livery:      ['None', 'Racing Stripes', 'Side Stripe', 'Race Number', 'Two-Tone', 'Flames', 'Checker'],
  finish:      ['gloss', 'metallic', 'matte', 'pearl', 'chrome'],
  rims:        ['spoke5', 'spoke6', 'spoke10', 'mesh', 'turbine', 'race', 'classic', 'offroad', 'deepdish'],
};
export const VISUAL_PRICES = {
  frontBumper: [0, 900, 2200], rearBumper: [0, 800, 2000], skirts: [0, 700, 1600],
  spoiler: [0, 600, 900, 2600, 2400], hood: [0, 800, 1200, 2400], mirrors: [0, 500],
  headlights: [0, 900, 700], taillights: [0, 700, 400], livery: [0, 600, 500, 400, 900, 1200, 1100],
  widebody: 9000, paint: 500, finish: { gloss: 0, metallic: 800, matte: 1200, pearl: 2000, chrome: 6000 },
  rims: 1200, neon: 800, tint: 200, plate: 100,
};

export const RIM_SIZES = [15, 16, 17, 18, 19, 20, 21];

export function defaultConfig(car) {
  return {
    engine: car.engine,
    parts: Object.fromEntries(ENGINE_PART_KEYS.map(k => [k, 0])),
    induction: car.stockTurbo || 'none',
    boost: car.stockTurbo ? 0.8 : 0,
    nitro: 0,
    tyres: car.racing ? 'slick' : 'street',
    tyreWidth: car.racing ? 305 : Math.round((car.body.wid * 120) / 5) * 5,
    pressure: 2.2,
    rimSize: Math.max(15, Math.min(21, Math.round(car.tyreRadius * 2 / 0.0254 - 7))),
    rimOffset: 0,
    susp: { level: 0, rideHeight: 0, springF: 1, springR: 1, damper: 0.5, arb: 0.5, camberF: -1.0, camberR: -0.6, toeF: 0, toeR: 0.1, caster: 6 },
    trans: { level: 0, ratios: car.gears.slice(), final: car.final, clutch: 0, diff: car.diff || 'open', lsdLock: (DIFFS[car.diff || 'open'].lock) },
    brakes: { level: 0, pressure: 1.0, bias: 0.62 },
    weight: 0,
    visual: {
      paint: car.body.color, finish: 'metallic', frontBumper: 0, rearBumper: 0, skirts: 0,
      spoiler: car.racing ? 3 : 0, hood: 0, widebody: false, mirrors: 0, headlights: 0, taillights: 0,
      livery: car.racing ? 3 : 0, liveryColor: '#ffcc00', liveryColor2: '#111111', number: Math.floor(Math.random() * 98 + 1),
      tint: 0.35, neon: null, plate: 'SL-' + String(Math.floor(Math.random() * 9000 + 1000)),
      rims: car.body.rims, rimColor: '#c8ccd2', caliperColor: '#c81e1e', stickers: [],
    },
  };
}

// Ensure older saves get any newly-added fields.
export function normaliseConfig(car, cfg) {
  const d = defaultConfig(car);
  const out = Object.assign({}, d, cfg);
  out.parts = Object.assign({}, d.parts, cfg.parts || {});
  out.susp = Object.assign({}, d.susp, cfg.susp || {});
  out.trans = Object.assign({}, d.trans, cfg.trans || {});
  out.brakes = Object.assign({}, d.brakes, cfg.brakes || {});
  out.visual = Object.assign({}, d.visual, cfg.visual || {});
  if (!Array.isArray(out.trans.ratios) || out.trans.ratios.length !== car.gears.length) out.trans.ratios = car.gears.slice();
  return out;
}

const lvl = (part, key, cfg) => {
  const def = ENGINE_PARTS[part]; const l = cfg.parts[part] || 0;
  return def[key] ? def[key][l] : undefined;
};

/** Turn car + config into the physical spec the simulation uses. */
export function computeSpec(carOrId, cfg) {
  const car = typeof carOrId === 'string' ? carById(carOrId) : carOrId;
  const eng = ENGINES[cfg.engine] || ENGINES[car.engine];
  const P = (k, key, def) => { const v = lvl(k, key, cfg); return v === undefined ? def : v; };

  // ----- engine -----
  let tqMul = 1;
  for (const k of ['pistons', 'heads', 'valves', 'cams', 'intake', 'airFilter', 'ecu', 'exhaust']) tqMul *= P(k, 'tq', 1);
  const redline = eng.redline + P('rods', 'rpm', 0) + P('crank', 'rpm', 0) + P('valves', 'rpm', 0) + P('ecu', 'rpm', 0);
  const peakShift = P('heads', 'peakShift', 0) + P('cams', 'peakShift', 0);
  const tqFrac = Math.min(0.9, eng.tqRpm / eng.redline + peakShift);
  const idleLoss = P('cams', 'idleLoss', 0);
  const strength = 0.9 + P('pistons', 'strength', 0) + P('rods', 'strength', 0); // safe boost, bar
  const ind = INDUCTION[cfg.induction] || INDUCTION.none;
  const boostCtl = P('ecu', 'boostCtl', 0.8);
  const boost = ind.maxBoost > 0 ? Math.min(cfg.boost, ind.maxBoost * boostCtl) : 0;
  const icEff = P('intercooler', 'icEff', 0.72);
  // fuel ceiling in hp: stock engine supports its NA power * 1.35
  const naHp = eng.peakTq * tqMul * (eng.redline * (tqFrac + 0.08)) / 7121;
  const fuelCap = naHp * 1.35 + 40 + P('injectors', 'fuel', 0) + P('fuelPump', 'fuel', 0);
  const heatMul = P('cooling', 'heat', 1) * P('intercooler', 'heat', 1);
  const reject = P('radiator', 'reject', 1);
  const inertia = eng.inertia * P('crank', 'inertia', 1);
  const nitro = NITRO[cfg.nitro] || NITRO[0];

  const engineSpec = {
    id: eng.id, name: eng.name, layout: eng.layout, cyl: eng.cyl, disp: eng.disp,
    peakTq: eng.peakTq * tqMul, tqFrac, redline, idle: eng.idle, inertia,
    idleLoss, strength, induction: cfg.induction, boostTarget: boost, spool: ind.spool, lagRpm: ind.lagRpm,
    parasitic: ind.parasitic, icEff, fuelCap, heatMul, reject,
    nitroCap: nitro.capacity, nitroBoost: nitro.boost, sound: eng.sound, exhaustLevel: cfg.parts.exhaust || 0,
  };

  // ----- chassis -----
  const engMassDelta = eng.mass - ENGINES[car.engine].mass;
  const turboMass = cfg.induction === 'none' ? 0 : (cfg.induction === 'twin' ? 28 : 18);
  const nitroMass = cfg.nitro ? 12 + cfg.nitro * 4 : 0;
  const wl = WEIGHT_LEVELS[cfg.weight || 0];
  const mass = (car.mass + engMassDelta + turboMass + nitroMass) * wl.mul;
  const v = cfg.visual;
  const tyre = TYRES[cfg.tyres] || TYRES.street;
  const maxWidth = v.widebody ? 355 : (car.body.wid * 150);
  const width = Math.min(cfg.tyreWidth, maxWidth);
  const widthGrip = Math.pow(width / 225, 0.28);
  const pressureGrip = 1 - Math.min(0.18, Math.abs(cfg.pressure - 2.2) * 0.22);
  const sl = SUSPENSION_LEVELS[cfg.susp.level];
  const adj = sl.adjustable;
  const rideHeight = adj ? cfg.susp.rideHeight : (cfg.susp.level > 0 ? -0.025 : 0);
  const kBase = car.susp.k * sl.kMul;
  const springF = kBase * (adj ? cfg.susp.springF : 1);
  const springR = kBase * (adj ? cfg.susp.springR : 1);
  const damper = sl.damp * (adj ? (0.6 + cfg.susp.damper * 0.8) : 1);
  const camberF = adj ? cfg.susp.camberF : -1.0, camberR = adj ? cfg.susp.camberR : -0.6;
  const toeF = adj ? cfg.susp.toeF : 0, toeR = adj ? cfg.susp.toeR : 0.1;
  const caster = adj ? cfg.susp.caster : 6;
  const gb = GEARBOX_LEVELS[cfg.trans.level];
  const ratios = gb.custom ? cfg.trans.ratios.slice() : car.gears.slice();
  const finalDrive = gb.custom ? cfg.trans.final : car.final;
  const clutch = CLUTCH_LEVELS[cfg.trans.clutch || 0];
  const diff = DIFFS[cfg.trans.diff] || DIFFS.open;
  const br = BRAKE_LEVELS[cfg.brakes.level];

  // aero from body kit: spoilers and splitters add downforce (and drag)
  const spoilerDf = [0, 0.12, 0.08, 0.42, 0.34][v.spoiler] || 0;
  const splitterDf = [0, 0.06, 0.16][v.frontBumper] || 0;
  const diffDf = [0, 0.04, 0.09][v.rearBumper] || 0;
  const clFront = (car.racing ? 0.35 : 0.05) + splitterDf;
  const clRear = (car.racing ? 0.5 : 0.06) + spoilerDf + diffDf;
  const cd = car.dragCd + spoilerDf * 0.12 + splitterDf * 0.05 + (v.widebody ? 0.02 : 0) + (width - 225) * 0.0001;

  const travel = car.susp.travel * (cfg.susp.level >= 2 ? 0.9 : 1);

  return {
    carId: car.id, name: car.name, drivetrain: car.drivetrain,
    engine: engineSpec,
    mass, cgHeight: Math.max(0.3, car.cgHeight + rideHeight * 0.9), frontBias: car.frontBias,
    wheelbase: car.wheelbase, track: car.track + (v.widebody ? 0.08 : 0) + cfg.rimOffset * 0.002,
    tyreRadius: car.tyreRadius, tyre: { ...tyre, id: cfg.tyres, mu: tyre.mu * widthGrip * pressureGrip, width, pressure: cfg.pressure },
    susp: { kF: springF, kR: springR, damper, travel, rideHeight, arb: adj ? cfg.susp.arb : 0.5, camberF, camberR, toeF, toeR, caster },
    gears: ratios, final: finalDrive, shiftTime: gb.shift, clutchCap: clutch.cap,
    diff: { type: cfg.trans.diff, lock: cfg.trans.diff === 'lsd' ? Math.max(0.1, Math.min(0.9, cfg.trans.lsdLock)) : diff.lock },
    brakes: { torque: car.brakeTorque * br.torque * cfg.brakes.pressure, bias: cfg.brakes.bias, fade: br.fade },
    steerLock: car.steerLock + (cfg.tyres === 'drift' ? 6 : 0) + (cfg.susp.level >= 2 ? 4 : 0),
    aero: { cd, area: car.frontalArea * (v.widebody ? 1.04 : 1), clF: clFront, clR: clRear },
    dims: { len: car.body.len, wid: car.body.wid + (v.widebody ? 0.12 : 0), hei: car.body.hei },
  };
}

// ---------- quick analytic performance estimate (for workshop comparisons) ----------
export function engineTorqueAt(es, rpm, boostBar) {
  const f = Math.max(0.05, Math.min(1.05, rpm / es.redline));
  let tq = es.peakTq * baseTorqueShape(f, es.tqFrac) * (1 - es.idleLoss * Math.max(0, 1 - f * 2));
  const boostMul = 1 + boostBar * es.icEff;
  tq *= boostMul * (1 - es.parasitic * f);
  // fuel ceiling
  const hp = tq * rpm / 7121;
  if (hp > es.fuelCap) tq *= es.fuelCap / hp;
  return tq;
}
export function steadyBoost(es, rpm) {
  if (es.induction === 'none') return 0;
  const f = rpm / es.redline;
  if (es.induction === 'super') return es.boostTarget * Math.min(1, 0.35 + f * 0.8);
  const t = Math.max(0, Math.min(1, (f - es.lagRpm * 0.7) / 0.28));
  return es.boostTarget * t;
}
export function powerCurve(spec, steps = 40) {
  const es = spec.engine; const out = [];
  for (let i = 0; i <= steps; i++) {
    const rpm = es.idle + (es.redline - es.idle) * i / steps;
    const tq = engineTorqueAt(es, rpm, steadyBoost(es, rpm));
    out.push({ rpm, tq, hp: tq * rpm / 7121 });
  }
  return out;
}
export function peakNumbers(spec) {
  const c = powerCurve(spec, 60);
  let hp = 0, tq = 0, hpRpm = 0, tqRpm = 0;
  for (const p of c) { if (p.hp > hp) { hp = p.hp; hpRpm = p.rpm; } if (p.tq > tq) { tq = p.tq; tqRpm = p.rpm; } }
  return { hp, tq, hpRpm, tqRpm };
}
/** Simple longitudinal sim: 0-100 km/h, quarter mile, top speed. */
export function estimatePerformance(spec) {
  const es = spec.engine; const g = 9.81; const rho = 1.225;
  const driven = spec.drivetrain === 'AWD' ? 1 : (spec.drivetrain === 'FWD' ? spec.frontBias : 1 - spec.frontBias);
  const mu = spec.tyre.mu * 1.05;
  let v = 0, t = 0, x = 0, gear = 0, t100 = null, tQuarter = null, vmax = 0;
  const dt = 0.01; let shiftTimer = 0;
  for (let i = 0; i < 9000; i++) {
    const ratio = spec.gears[gear] * spec.final;
    let rpm = Math.max(es.idle * 1.6, v / spec.tyreRadius * ratio * 60 / (2 * Math.PI));
    if (rpm > es.redline * 0.985 && gear < spec.gears.length - 1) { gear++; shiftTimer = spec.shiftTime; continue; }
    rpm = Math.min(rpm, es.redline);
    let F = 0;
    if (shiftTimer > 0) shiftTimer -= dt;
    else {
      const tq = engineTorqueAt(es, rpm, steadyBoost(es, rpm));
      F = tq * ratio * 0.88 / spec.tyreRadius;
      const df = 0.5 * rho * (spec.aero.clF + spec.aero.clR) * spec.aero.area * v * v;
      const grip = mu * (spec.mass * g * (driven + (spec.drivetrain === 'AWD' ? 0 : 0.08)) + df * driven);
      F = Math.min(F, grip);
    }
    const drag = 0.5 * rho * spec.aero.cd * spec.aero.area * v * v + spec.mass * g * 0.013;
    const a = (F - drag) / spec.mass;
    v = Math.max(0, v + a * dt); x += v * dt; t += dt;
    if (t100 === null && v >= 27.78) t100 = t;
    if (tQuarter === null && x >= 402.3) tQuarter = t;
    vmax = Math.max(vmax, v);
    if (t > 60 && a < 0.01) break;
  }
  const pk = peakNumbers(spec);
  return { hp: pk.hp, tq: pk.tq, t100: t100 ?? 99, quarter: tQuarter ?? 99, vmax: vmax * 3.6, mass: spec.mass,
    grip: spec.tyre.mu, pi: performanceIndex(pk.hp, spec.mass, spec.tyre.mu, vmax * 3.6) };
}
export function performanceIndex(hp, mass, mu, vmax) {
  const pw = hp / (mass / 1000);
  return Math.round(Math.min(999, 100 + pw * 0.9 + (mu - 1) * 400 + (vmax - 180) * 0.5));
}
export function piClass(pi) {
  if (pi >= 800) return 'X'; if (pi >= 700) return 'S2'; if (pi >= 600) return 'S1';
  if (pi >= 500) return 'A'; if (pi >= 400) return 'B'; if (pi >= 300) return 'C'; return 'D';
}

/** Total price of changing from cfg a to cfg b (only charges for new parts). */
export function upgradePrice(car, a, b) {
  let p = 0;
  if (b.engine !== a.engine) p += ENGINES[b.engine].price;
  for (const k of ENGINE_PART_KEYS) if (b.parts[k] > a.parts[k]) p += ENGINE_PARTS[k].price[b.parts[k]];
  if (b.induction !== a.induction) p += INDUCTION[b.induction].price;
  if (b.nitro > a.nitro) p += NITRO[b.nitro].price;
  if (b.tyres !== a.tyres) p += TYRES[b.tyres].price;
  if (b.susp.level > a.susp.level) p += SUSPENSION_LEVELS[b.susp.level].price;
  if (b.trans.level > a.trans.level) p += GEARBOX_LEVELS[b.trans.level].price;
  if (b.trans.clutch > a.trans.clutch) p += CLUTCH_LEVELS[b.trans.clutch].price;
  if (b.trans.diff !== a.trans.diff) p += DIFFS[b.trans.diff].price;
  if (b.brakes.level > a.brakes.level) p += BRAKE_LEVELS[b.brakes.level].price;
  if (b.weight > a.weight) p += WEIGHT_LEVELS[b.weight].price;
  const va = a.visual, vb = b.visual;
  for (const k of Object.keys(VISUAL_PRICES)) {
    if (Array.isArray(VISUAL_PRICES[k]) && vb[k] !== va[k]) p += VISUAL_PRICES[k][vb[k]] || 0;
  }
  if (vb.widebody && !va.widebody) p += VISUAL_PRICES.widebody;
  if (vb.paint !== va.paint) p += VISUAL_PRICES.paint;
  if (vb.finish !== va.finish) p += VISUAL_PRICES.finish[vb.finish];
  if (vb.rims !== va.rims || b.rimSize !== a.rimSize) p += VISUAL_PRICES.rims;
  if (vb.neon !== va.neon && vb.neon) p += VISUAL_PRICES.neon;
  if (vb.tint !== va.tint) p += VISUAL_PRICES.tint;
  if (vb.plate !== va.plate) p += VISUAL_PRICES.plate;
  if (b.tyreWidth !== a.tyreWidth) p += 300;
  return Math.round(p);
}
