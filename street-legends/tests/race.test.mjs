// Headless race tests: full events run to the finish with AI-controlled "players".
import { World } from '../js/world/world.js';
import { CARS, carById } from '../js/data/cars.js';
import { defaultConfig, computeSpec } from '../js/data/parts.js';
import { Vehicle, PHYS_DT, collideVehicles } from '../js/physics/vehicle.js';
import { AIDriver, AI_PROFILES, setAIRandom } from '../js/race/ai.js';
import { Race } from '../js/race/raceManager.js';
import { EVENTS, eventById, ROUTES } from '../js/race/events.js';
import { mulberry32 } from '../js/util/noise.js';

setAIRandom(mulberry32(3));
const world = new World();
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const mk = (id) => { const c = carById(id); return new Vehicle(computeSpec(c, defaultConfig(c))); };

function run(evId, carId, { maxT = 400, playerAI = true, drift = false, playerFn } = {}) {
  const ev = eventById(evId);
  const pv = mk(carId);
  const race = new Race(world, ev, { player: { veh: pv, name: 'P' }, makeOpponent: (k) => mk(['m4', 'silvia', 'mustang', 'gtr32', 'p911'][k % 5]) });
  let pai = null;
  const steps = Math.round(1 / 60 / PHYS_DT);
  let t = 0;
  while (t < maxT && !(race.state === 'finished' && t > (race.finishedAt || 0) + 1)) {
    if (race.state === 'racing' && !pai && playerAI) { pai = new AIDriver(pv, race.route, AI_PROFILES[3], { drift }); pai.idx = race.player.idx; }
    if (pai && race.state === 'racing') pai.update(1 / 60, race.racers.map(r => r.veh));
    if (playerFn) playerFn(pv, race, t);
    race.update(1 / 60);
    if (race.state === 'finished' && !race.finishedAt) race.finishedAt = t;
    const vs = race.racers.map(r => r.veh);
    for (let s = 0; s < steps; s++) {
      for (const v of vs) { v.events.length = 0; v.step(PHYS_DT, world); world.collideVehicle(v); }
      for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) collideVehicles(vs[i], vs[j]);
    }
    t += 1 / 60;
  }
  return { race, t };
}

{ const { race, t } = run('e_city1', 'm4');
  ok(race.state === 'finished', `street race finishes (${t.toFixed(1)} s, place ${race.results && race.results.place}, cps ${race.cps.length})`);
  ok(race.results && race.results.rows.length === 5, 'results list all 5 racers'); }
{ const { race, t } = run('e_circuit1', 'gt3', { maxT: 600 });
  ok(race.state === 'finished', `circuit 3 laps finishes (${t.toFixed(1)} s, best lap ${race.player.best && race.player.best.toFixed(2)})`);
  ok(race.player.lapTimes.length === 3, 'three lap times recorded'); }
{ const { race } = run('e_drag1', 'mustang', { playerAI: false, playerFn: (v, r) => { v.input.throttle = r.state === 'racing' || r.state === 'grid' ? 1 : 0; v.input.brake = r.state === 'grid' ? 1 : 0; v.input.steer = 0; }, maxT: 60 });
  ok(race.state === 'finished', `drag finishes: ET ${race.results && race.results.et && race.results.et.toFixed(2)} s, trap ${race.results && Math.round(race.results.trap)} km/h, reaction ${race.results && race.results.reaction && race.results.reaction.toFixed(3)}`);
  ok(race.results.et > 9 && race.results.et < 18, 'quarter-mile ET plausible for a V8 muscle car'); }
{ const { race } = run('e_drift1', 'silvia', { drift: true, maxT: 120 });
  ok(race.state === 'finished', `timed drift event ends, score ${race.drift.total}`);
  ok(race.drift.total > 1000, 'drift AI scores points (scoring works)'); }
{ const { race } = run('e_speed', 'huracan', { maxT: 200 });
  ok(race.state === 'finished' && race.cameras.every(c => c.speed > 0), `speed cameras recorded: ${race.cameras.map(c => Math.round(c.speed)).join(', ')}`); }
for (const id of ['cityB', 'trail', 'touge', 'ring', 'coastSprint', 'arena']) { const r = ROUTES[id](world); ok(r.length > 300, `route ${id} builds (${Math.round(r.length)} m)`); }
// grids on point-to-point routes: no two cars may overlap at the start
for (const evId of ['e_coast', 'e_touge', 'e_trail']) {
  const ev = eventById(evId), pv = mk('hatch88');
  const race = new Race(world, ev, { player: { veh: pv, name: 'P' }, makeOpponent: k => mk(['m4', 'silvia', 'mustang', 'gtr32', 'p911'][k % 5]) });
  let minD = Infinity;
  for (let i = 0; i < race.racers.length; i++) for (let j = i + 1; j < race.racers.length; j++) minD = Math.min(minD, race.racers[i].veh.pos.distanceTo(race.racers[j].veh.pos));
  ok(minD > 3.5, `${evId}: ${race.racers.length} cars on the grid, closest pair ${minD.toFixed(1)} m apart`);
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
