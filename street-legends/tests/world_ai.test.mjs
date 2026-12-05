// Headless: AI cars drive real routes on the generated world.
import { World } from '../js/world/world.js';
import { Vehicle, PHYS_DT } from '../js/physics/vehicle.js';
import { carById } from '../js/data/cars.js';
import { defaultConfig, computeSpec } from '../js/data/parts.js';
import { AIDriver, AI_PROFILES, setAIRandom } from '../js/race/ai.js';
import { mulberry32 } from '../js/util/noise.js';
setAIRandom(mulberry32(7));
import { routeFromRoad, routeFromWaypoints } from '../js/race/route.js';

const world = new World();
let fails = 0; const check = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails++; };
function drive(carId, route, maxT, label) {
  const car = carById(carId); const v = new Vehicle(computeSpec(car, defaultConfig(car)), { ai: true });
  const s = route.gridSlot(0, 0); v.place(s.x, s.y + car.cgHeight + 0.3, s.z, s.heading);
  const ai = new AIDriver(v, route, AI_PROFILES[3]);
  let t = 0, maxOff = 0, respawns = 0, dist = 0, lastIdx = ai.idx, laps = 0, vmax = 0;
  const startIdx = ai.idx;
  while (t < maxT) {
    ai.update(PHYS_DT * 4, []);
    for (let k = 0; k < 4; k++) { v.step(PHYS_DT, world); }
    t += PHYS_DT * 4;
    for (const e of v.events) if (e.type === 'respawn') respawns++;
    v.events.length = 0;
    const p = route.at(ai.idx); const off = Math.hypot(p.x - v.pos.x, p.z - v.pos.z); if (off > maxOff) { maxOff = off; v.maxOffAt = `${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)} idx ${ai.idx} t ${t.toFixed(1)}`; }
    vmax = Math.max(vmax, v.speedKmh);
    let d = route.dist(ai.idx) - route.dist(lastIdx); if (route.closed && d < -route.length / 2) { d += route.length; laps++; }
    if (d > -50) dist += Math.max(0, d); lastIdx = ai.idx;
    if (!route.closed && ai.idx >= route.pts.length - 4) break;
    if (route.closed && laps >= 1 && ai.idx > startIdx) break;
  }
  console.log(`     ${label}: ${carId} t=${t.toFixed(1)}s dist=${dist.toFixed(0)}/${route.length.toFixed(0)}m vmax=${vmax.toFixed(0)} maxOff=${maxOff.toFixed(1)} respawns=${respawns} worst@${v.maxOffAt}`);
  return { t, dist, maxOff, respawns };
}
let r = drive('m4', routeFromRoad(world, 'circuit'), 400, 'circuit lap');
check(r.dist > 2700 && r.respawns === 0 && r.maxOff < 14, 'AI completes a circuit lap cleanly');
r = drive('huracan', routeFromRoad(world, 'ring'), 500, 'ring highway lap');
check(r.dist > 4700 && r.respawns === 0, 'AI completes the ring highway');
r = drive('silvia', routeFromRoad(world, 'mountain'), 400, 'mountain pass');
check(r.dist > 2300 && r.respawns <= 1, 'AI climbs the mountain pass');
r = drive('suv', routeFromRoad(world, 'trail'), 300, 'dirt trail');
check(r.dist > 1100 && r.respawns <= 1, 'AI completes the dirt trail');
r = drive('mustang', routeFromWaypoints(world, [[-360, -360], [360, -360], [360, 360], [-360, 360]], true), 300, 'city loop');
check(r.dist > 2700 && r.respawns === 0, 'AI drives a city loop');
r = drive('gtr32', routeFromRoad(world, 'coast'), 400, 'coast sprint');
check(r.dist > 4600 && r.respawns <= 1, 'AI completes the coast highway (bridge crossing)');
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
