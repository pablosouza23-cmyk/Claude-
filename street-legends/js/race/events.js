// Event catalogue: every career event, its route, rules and rewards.
import { routeFromRoad, routeFromWaypoints, Route } from './route.js';

export const EVENT_TYPES = {
  circuit: 'Circuit Race', sprint: 'Sprint', street: 'Street Race', highway: 'Highway Battle', drag: 'Drag Race',
  drift: 'Drift Event', tandem: 'Tandem Drift', timeattack: 'Time Attack', speedtrap: 'Speed Challenge', offroad: 'Off-Road Rally',
  championship: 'Championship',
};

const cityLoop = (w, pts) => routeFromWaypoints(w, pts, true, { cornerRadius: 14, hw: 7, name: 'Downtown' });

/** route builders keyed by id so the server and clients build identical routes */
export const ROUTES = {
  circuit: w => routeFromRoad(w, 'circuit'),
  ring: w => routeFromRoad(w, 'ring'),
  coastSprint: w => routeFromRoad(w, 'coast', { from: 40, to: 700 }),
  coastFull: w => routeFromRoad(w, 'coast'),
  touge: w => routeFromRoad(w, 'mountain'),
  tougeDown: w => routeFromRoad(w, 'mountain', { reverse: true }),
  trail: w => {
    // rural road into the dirt trail
    const r = w.roads.find(x => x.id === 'trail');
    return new Route(r.pts.map((p, i) => ({ x: p.x, y: r.h[i], z: p.z })), false, { hw: r.hw, name: 'Valley Dirt Trail' });
  },
  cityA: w => cityLoop(w, [[-240, -240], [240, -240], [240, 240], [-240, 240]]),
  cityB: w => cityLoop(w, [[-360, -120], [0, -120], [0, -360], [360, -360], [360, 120], [120, 120], [120, 360], [-360, 360]]),
  drag: w => { const r = w.roads.find(x => x.id === 'drag'); const pts = []; for (let x = 330; x <= 1150; x += 4) pts.push({ x, y: r.h[0], z: 895 }); return new Route(pts, false, { hw: 10, name: 'Harbor Drag Strip' }); },
  arena: w => { const A = w.arena; return routeFromWaypoints(w, [[A.x - 60, A.z - 36], [A.x + 60, A.z - 36], [A.x + 60, A.z + 36], [A.x - 60, A.z + 36]], true, { cornerRadius: 30, hw: 14, name: 'Drift Arena' }); },
};

export const EVENTS = [
  // ---- tier 1 ----
  { id: 'e_city1', name: 'Downtown Dash', type: 'street', route: 'cityA', laps: 2, opponents: 4, ai: 0, level: 1, reward: [6000, 3500, 2000], xp: 600, desc: 'Four-corner city loop. Watch the crosswalks.' },
  { id: 'e_drag1', name: 'Harbor Quarter Mile', type: 'drag', route: 'drag', opponents: 1, ai: 1, level: 1, reward: [4000, 1200], xp: 400, desc: '402 m from a standing start. Launch on green.' },
  { id: 'e_drift1', name: 'Arena Drift Jam', type: 'drift', route: 'arena', duration: 90, target: [12000, 24000, 40000], level: 1, reward: [5000, 3000, 1500], xp: 500, desc: 'Free drift in the arena. Chain combos and hit the yellow clipping zones.' },
  { id: 'e_ta1', name: 'Apex Hot Lap', type: 'timeattack', route: 'circuit', laps: 3, target: [118, 128, 140], level: 1, reward: [5000, 3000, 1500], xp: 500, desc: 'Three laps alone. Beat the target lap times.' },
  // ---- tier 2 ----
  { id: 'e_circuit1', name: 'Apex Club Race', type: 'circuit', route: 'circuit', laps: 3, opponents: 5, ai: 1, level: 2, reward: [12000, 7000, 4000], xp: 1100, desc: 'Grid start on the international circuit.' },
  { id: 'e_coast', name: 'Sapphire Coast Sprint', type: 'sprint', route: 'coastSprint', opponents: 5, ai: 1, level: 2, reward: [11000, 6500, 3500], xp: 1000, desc: 'Point-to-point along the coastal highway.' },
  { id: 'e_trail', name: 'Valley Dirt Rally', type: 'offroad', route: 'trail', opponents: 3, ai: 1, level: 2, reward: [9000, 5000, 2500], xp: 900, desc: 'Loose dirt and tight turns. Tyres with tread help.' },
  { id: 'e_speed', name: 'Coastal Speed Cameras', type: 'speedtrap', route: 'coastSprint', cameras: 4, target: [700, 820, 920], level: 2, reward: [8000, 5000, 2500], xp: 800, desc: 'Hit the speed cameras as fast as you can. Score is the sum of speeds.' },
  // ---- tier 3 ----
  { id: 'e_ring', name: 'Ring Highway Battle', type: 'highway', route: 'ring', laps: 1, opponents: 5, ai: 2, level: 4, reward: [22000, 12000, 7000], xp: 1800, desc: 'Flat-out lap of the ring highway.' },
  { id: 'e_touge', name: 'Ironpeak Touge', type: 'sprint', route: 'touge', opponents: 3, ai: 2, level: 4, reward: [24000, 13000, 7000], xp: 1900, desc: 'Uphill mountain pass with hairpins and drops.' },
  { id: 'e_tandem', name: 'Arena Tandem Battle', type: 'tandem', route: 'arena', duration: 75, target: [15000, 28000, 45000], level: 3, reward: [14000, 8000, 4000], xp: 1300, desc: 'Follow the lead drifter. Stay close while sideways for the tandem multiplier.' },
  { id: 'e_city2', name: 'Midnight Grid Run', type: 'street', route: 'cityB', laps: 2, opponents: 5, ai: 2, level: 3, reward: [16000, 9000, 5000], xp: 1400, desc: 'A twisting route through downtown.' },
  { id: 'e_drag2', name: 'Pro Mod Shootout', type: 'drag', route: 'drag', opponents: 1, ai: 3, level: 5, reward: [20000, 6000], xp: 1600, desc: 'The fastest car on the harbor. Bring power.' },
  { id: 'e_downhill', name: 'Ironpeak Downhill Drift', type: 'drift', route: 'tougeDown', duration: 0, target: [20000, 40000, 70000], level: 5, reward: [20000, 11000, 6000], xp: 1800, desc: 'Drift the whole pass downhill. Score ends at the finish.' },
  // ---- championship ----
  { id: 'c_legends', name: 'Street Legends Championship', type: 'championship', rounds: ['e_city2', 'e_circuit1', 'e_ring'], level: 6, reward: [80000, 40000, 20000], xp: 6000, desc: 'Three rounds. Points 10-8-6-5-4-3. Winner takes the crown.' },
];
export const CHAMP_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
export function eventById(id) { return EVENTS.find(e => e.id === id); }
