// Vehicle catalogue. Every number here feeds the physics simulation directly:
// mass, drivetrain, engine layout, gear ratios, tyre size, weight balance, etc.
// Bodies are generated procedurally from `body` (see js/car/carModel.js).

export const ENGINES = {
  I4_18:   { id: 'I4_18',   name: '1.8L Inline-4',          layout: 'I4', cyl: 4,  disp: 1.8, peakTq: 175, tqRpm: 4600, redline: 7600, idle: 850,  mass: 120, inertia: 0.11, price: 0,     sound: { base: 0.9, rasp: 0.55 } },
  I4_20T:  { id: 'I4_20T',  name: '2.0L Inline-4 (SR-type)', layout: 'I4', cyl: 4,  disp: 2.0, peakTq: 215, tqRpm: 4800, redline: 8000, idle: 900,  mass: 135, inertia: 0.12, price: 9000,  sound: { base: 1.0, rasp: 0.6 } },
  I4_25:   { id: 'I4_25',   name: '2.5L Inline-4 Boxer-feel', layout: 'I4', cyl: 4, disp: 2.5, peakTq: 255, tqRpm: 4200, redline: 7200, idle: 850, mass: 145, inertia: 0.13, price: 12000, sound: { base: 0.8, rasp: 0.75 } },
  I6_30:   { id: 'I6_30',   name: '3.0L Inline-6',          layout: 'I6', cyl: 6,  disp: 3.0, peakTq: 330, tqRpm: 4500, redline: 7500, idle: 800,  mass: 190, inertia: 0.16, price: 22000, sound: { base: 1.0, rasp: 0.35 } },
  I6_26TT: { id: 'I6_26TT', name: '2.6L Inline-6 (RB-type)', layout: 'I6', cyl: 6, disp: 2.6, peakTq: 300, tqRpm: 5200, redline: 8200, idle: 850, mass: 185, inertia: 0.15, price: 26000, sound: { base: 1.05, rasp: 0.4 } },
  V6_35:   { id: 'V6_35',   name: '3.5L V6',                layout: 'V6', cyl: 6,  disp: 3.5, peakTq: 370, tqRpm: 4800, redline: 7400, idle: 750,  mass: 175, inertia: 0.15, price: 24000, sound: { base: 0.95, rasp: 0.5 } },
  V8_50:   { id: 'V8_50',   name: '5.0L V8',                layout: 'V8', cyl: 8,  disp: 5.0, peakTq: 540, tqRpm: 4400, redline: 7200, idle: 700,  mass: 210, inertia: 0.2,  price: 34000, sound: { base: 0.7, rasp: 0.45 } },
  V8_62:   { id: 'V8_62',   name: '6.2L V8 Big-Block',      layout: 'V8', cyl: 8,  disp: 6.2, peakTq: 640, tqRpm: 4000, redline: 6600, idle: 650,  mass: 245, inertia: 0.24, price: 42000, sound: { base: 0.6, rasp: 0.5 } },
  V10_52:  { id: 'V10_52',  name: '5.2L V10',               layout: 'V10', cyl: 10, disp: 5.2, peakTq: 560, tqRpm: 6400, redline: 8700, idle: 900, mass: 235, inertia: 0.19, price: 68000, sound: { base: 1.1, rasp: 0.3 } },
  V12_65:  { id: 'V12_65',  name: '6.5L V12',               layout: 'V12', cyl: 12, disp: 6.5, peakTq: 720, tqRpm: 6000, redline: 8900, idle: 950, mass: 255, inertia: 0.2,  price: 120000, sound: { base: 1.2, rasp: 0.2 } },
};

// Torque curve shape (normalised 0..1 of peak) as a function of rpm/redline.
export function baseTorqueShape(rpmFrac, tqFrac) {
  // Smooth hump peaking at tqFrac, falling ~25% at redline, ~45% at idle.
  if (rpmFrac <= tqFrac) {
    const t = rpmFrac / tqFrac;
    return 0.45 + 0.55 * Math.sin(t * Math.PI / 2);
  }
  const t = (rpmFrac - tqFrac) / Math.max(0.01, 1 - tqFrac);
  return 1 - 0.27 * t * t;
}

const C = (o) => o;

export const CARS = [
  C({ id: 'hatch88', name: 'Kaze Hatch 88', category: 'JDM', price: 0, year: 1988,
      engine: 'I4_18', drivetrain: 'FWD', mass: 960, wheelbase: 2.43, track: 1.42, cgHeight: 0.5, frontBias: 0.61,
      gears: [3.25, 1.95, 1.36, 1.03, 0.82], final: 4.1, tyreRadius: 0.29, dragCd: 0.36, frontalArea: 1.9,
      steerLock: 36, brakeTorque: 2200, susp: { k: 32000, travel: 0.17 },
      body: { style: 'hatch', len: 3.85, wid: 1.68, hei: 1.36, color: '#d93b2b', rims: 'spoke5' }, unlockLevel: 1 }),
  C({ id: 'silvia', name: 'Akagi S15 Spec-R', category: 'Drift', price: 28000, year: 2001,
      engine: 'I4_20T', drivetrain: 'RWD', mass: 1240, wheelbase: 2.53, track: 1.48, cgHeight: 0.47, frontBias: 0.54,
      gears: [3.32, 1.9, 1.31, 1.0, 0.76, 0.62], final: 4.08, tyreRadius: 0.31, dragCd: 0.32, frontalArea: 1.95,
      steerLock: 48, brakeTorque: 2800, susp: { k: 42000, travel: 0.14 }, stockTurbo: 'single', diff: 'lsd',
      body: { style: 'coupe', len: 4.45, wid: 1.7, hei: 1.29, color: '#f2f2f2', rims: 'mesh' }, unlockLevel: 1 }),
  C({ id: 'gtr32', name: 'Raijin R32 GT', category: 'JDM', price: 52000, year: 1991,
      engine: 'I6_26TT', drivetrain: 'AWD', mass: 1430, wheelbase: 2.62, track: 1.48, cgHeight: 0.49, frontBias: 0.58,
      gears: [3.21, 1.93, 1.3, 1.0, 0.75], final: 4.11, tyreRadius: 0.32, dragCd: 0.34, frontalArea: 2.0,
      steerLock: 38, brakeTorque: 3200, susp: { k: 48000, travel: 0.14 }, stockTurbo: 'twin', diff: 'lsd',
      body: { style: 'coupe', len: 4.55, wid: 1.76, hei: 1.34, color: '#3a3f4a', rims: 'spoke6' }, unlockLevel: 3 }),
  C({ id: 'mustang', name: 'Bravado Stallion GT', category: 'Muscle', price: 46000, year: 2020,
      engine: 'V8_50', drivetrain: 'RWD', mass: 1710, wheelbase: 2.72, track: 1.58, cgHeight: 0.52, frontBias: 0.53,
      gears: [4.24, 2.54, 1.67, 1.24, 1.0, 0.63], final: 3.55, tyreRadius: 0.34, dragCd: 0.38, frontalArea: 2.2,
      steerLock: 38, brakeTorque: 3600, susp: { k: 46000, travel: 0.15 },
      body: { style: 'muscle', len: 4.79, wid: 1.92, hei: 1.38, color: '#1f4fd1', rims: 'spoke5' }, unlockLevel: 2 }),
  C({ id: 'charger69', name: 'Vapid Dominion 69', category: 'Classic', price: 61000, year: 1969,
      engine: 'V8_62', drivetrain: 'RWD', mass: 1680, wheelbase: 2.97, track: 1.53, cgHeight: 0.55, frontBias: 0.56,
      gears: [2.66, 1.91, 1.39, 1.0], final: 3.55, tyreRadius: 0.35, dragCd: 0.45, frontalArea: 2.25,
      steerLock: 34, brakeTorque: 2600, susp: { k: 36000, travel: 0.18 },
      body: { style: 'classic', len: 5.2, wid: 1.95, hei: 1.36, color: '#111111', rims: 'classic' }, unlockLevel: 4 }),
  C({ id: 'm4', name: 'Bayern M-Sport CS', category: 'Sports', price: 78000, year: 2022,
      engine: 'I6_30', drivetrain: 'RWD', mass: 1650, wheelbase: 2.86, track: 1.6, cgHeight: 0.49, frontBias: 0.52,
      gears: [4.11, 2.32, 1.54, 1.18, 1.0, 0.85, 0.69], final: 3.15, tyreRadius: 0.34, dragCd: 0.33, frontalArea: 2.15,
      steerLock: 37, brakeTorque: 4000, susp: { k: 55000, travel: 0.13 }, stockTurbo: 'twin', diff: 'lsd',
      body: { style: 'sedan', len: 4.8, wid: 1.89, hei: 1.39, color: '#2b8a6e', rims: 'spoke10' }, unlockLevel: 4 }),
  C({ id: 's_luxury', name: 'Imperator S-Class', category: 'Luxury', price: 110000, year: 2023,
      engine: 'V8_50', drivetrain: 'AWD', mass: 2150, wheelbase: 3.1, track: 1.64, cgHeight: 0.55, frontBias: 0.53,
      gears: [5.35, 3.24, 2.25, 1.64, 1.21, 1.0, 0.86, 0.72, 0.6], final: 2.65, tyreRadius: 0.36, dragCd: 0.24, frontalArea: 2.4,
      steerLock: 36, brakeTorque: 4600, susp: { k: 42000, travel: 0.15 }, stockTurbo: 'twin',
      body: { style: 'sedan', len: 5.2, wid: 1.95, hei: 1.5, color: '#2a2a33', rims: 'spoke10' }, unlockLevel: 6 }),
  C({ id: 'suv', name: 'Ridgeline Trophy SUV', category: 'SUV', price: 72000, year: 2021,
      engine: 'V8_62', drivetrain: 'AWD', mass: 2450, wheelbase: 2.95, track: 1.7, cgHeight: 0.72, frontBias: 0.54,
      gears: [4.7, 2.99, 2.15, 1.77, 1.52, 1.28, 1.0, 0.85, 0.69, 0.64], final: 3.73, tyreRadius: 0.42, dragCd: 0.42, frontalArea: 3.0,
      steerLock: 38, brakeTorque: 4800, susp: { k: 52000, travel: 0.25 },
      body: { style: 'suv', len: 5.0, wid: 2.0, hei: 1.85, color: '#6b5b3e', rims: 'offroad' }, unlockLevel: 5 }),
  C({ id: 'p911', name: 'Volken 9R Carrera', category: 'Sports', price: 125000, year: 2023,
      engine: 'I6_30', drivetrain: 'RWD', mass: 1480, wheelbase: 2.45, track: 1.55, cgHeight: 0.45, frontBias: 0.39,
      gears: [3.91, 2.29, 1.65, 1.3, 1.08, 0.88, 0.71], final: 3.44, tyreRadius: 0.34, dragCd: 0.3, frontalArea: 2.0,
      steerLock: 37, brakeTorque: 4400, susp: { k: 62000, travel: 0.12 }, stockTurbo: 'twin', diff: 'lsd',
      body: { style: 'sports', len: 4.52, wid: 1.85, hei: 1.3, color: '#e3c021', rims: 'spoke5' }, unlockLevel: 6 }),
  C({ id: 'huracan', name: 'Toreador V10 Strada', category: 'Supercar', price: 240000, year: 2022,
      engine: 'V10_52', drivetrain: 'AWD', mass: 1490, wheelbase: 2.62, track: 1.67, cgHeight: 0.42, frontBias: 0.43,
      gears: [3.13, 2.12, 1.63, 1.3, 1.08, 0.89, 0.73], final: 3.94, tyreRadius: 0.35, dragCd: 0.33, frontalArea: 2.0,
      steerLock: 36, brakeTorque: 5200, susp: { k: 70000, travel: 0.11 }, diff: 'lsd',
      body: { style: 'supercar', len: 4.52, wid: 1.93, hei: 1.17, color: '#7cd321', rims: 'spoke6' }, unlockLevel: 8 }),
  C({ id: 'f8', name: 'Cavallo 8 Tributo', category: 'Supercar', price: 280000, year: 2021,
      engine: 'V8_50', drivetrain: 'RWD', mass: 1430, wheelbase: 2.65, track: 1.65, cgHeight: 0.42, frontBias: 0.42,
      gears: [3.08, 2.19, 1.63, 1.29, 1.03, 0.84, 0.69], final: 4.44, tyreRadius: 0.35, dragCd: 0.31, frontalArea: 1.95,
      steerLock: 36, brakeTorque: 5200, susp: { k: 68000, travel: 0.11 }, stockTurbo: 'twin', diff: 'lsd',
      body: { style: 'supercar', len: 4.61, wid: 1.98, hei: 1.21, color: '#c4141c', rims: 'spoke5' }, unlockLevel: 9 }),
  // Rigged 3D asset (models/cars/aurora, CC BY 4.0 – see models/cars/aurora/LICENSE.txt). Physics
  // dimensions are measured from the model: 2.80 m wheelbase, 1.95 m track, 0.385 m tyres.
  C({ id: 'aurora', name: 'Aurora GT Concept', category: 'Supercar', price: 185000, year: 2024,
      engine: 'V8_50', drivetrain: 'AWD', mass: 1460, wheelbase: 2.80, track: 1.95, cgHeight: 0.43, frontBias: 0.49,
      gears: [3.18, 2.19, 1.65, 1.31, 1.08, 0.88], final: 3.55, tyreRadius: 0.385, dragCd: 0.30, frontalArea: 2.05,
      steerLock: 34, brakeTorque: 5400, susp: { k: 66000, travel: 0.11 }, stockTurbo: 'twin', diff: 'lsd',
      body: { style: 'supercar', len: 4.36, wid: 2.22, hei: 1.15, color: '#a50012', rims: 'turbine' }, asset: 'aurora', unlockLevel: 7 }),
  C({ id: 'hyper', name: 'Aurelion Vortex Hyper', category: 'Hypercar', price: 1800000, year: 2024,
      engine: 'V12_65', drivetrain: 'AWD', mass: 1550, wheelbase: 2.7, track: 1.7, cgHeight: 0.38, frontBias: 0.42,
      gears: [3.07, 2.24, 1.75, 1.41, 1.15, 0.94, 0.78], final: 3.7, tyreRadius: 0.36, dragCd: 0.33, frontalArea: 1.95,
      steerLock: 35, brakeTorque: 6500, susp: { k: 80000, travel: 0.1 }, stockTurbo: 'twin', diff: 'lsd',
      body: { style: 'hyper', len: 4.65, wid: 2.04, hei: 1.12, color: '#0d0d10', rims: 'turbine' }, unlockLevel: 12 }),
  C({ id: 'gt3', name: 'Apex GT3 Racer', category: 'Racing', price: 420000, year: 2023,
      engine: 'V8_50', drivetrain: 'RWD', mass: 1250, wheelbase: 2.7, track: 1.7, cgHeight: 0.38, frontBias: 0.46,
      gears: [3.0, 2.2, 1.75, 1.45, 1.22, 1.05], final: 3.9, tyreRadius: 0.34, dragCd: 0.4, frontalArea: 2.0,
      steerLock: 30, brakeTorque: 6800, susp: { k: 95000, travel: 0.08 }, diff: 'lsd', racing: true,
      body: { style: 'gt', len: 4.7, wid: 2.04, hei: 1.18, color: '#ffffff', rims: 'race' }, unlockLevel: 10 }),
];

export const CATEGORY_ORDER = ['JDM', 'Drift', 'Muscle', 'Classic', 'Sports', 'Luxury', 'SUV', 'Supercar', 'Hypercar', 'Racing'];

export function carById(id) { return CARS.find(c => c.id === id); }
