// Ambient traffic for free roam: AI cars in traffic mode on city loops and highways,
// recycled around the player so a handful of cars feel like a living city.
import { Vehicle } from '../physics/vehicle.js';
import { AIDriver, AI_PROFILES } from '../race/ai.js';
import { routeFromRoad, routeFromWaypoints } from '../race/route.js';
import { computeSpec, defaultConfig } from '../data/parts.js';
import { carById } from '../data/cars.js';

const TRAFFIC_CARS = ['hatch88', 's_luxury', 'suv', 'm4', 'mustang', 'hatch88', 'suv'];
const COLORS = ['#c9c9c9', '#2b2b2b', '#7a1f1f', '#1f3a7a', '#e8e8e8', '#4a5a3a', '#b08a3a', '#5a5f66'];

export class Traffic {
  constructor(world, { count = 10, makeModel, removeModel } = {}) {
    this.world = world; this.count = count; this.cars = []; this.makeModel = makeModel; this.removeModel = removeModel;
    const L = [-360, -240, -120, 0, 120, 240, 360];
    this.routes = [
      { r: routeFromWaypoints(world, [[-360, -360], [360, -360], [360, 360], [-360, 360]], true, { cornerRadius: 12, hw: 8 }), speed: 55, lane: 3.6 },
      { r: routeFromWaypoints(world, [[-120, -240], [240, -240], [240, 120], [-120, 120]], true, { cornerRadius: 12, hw: 8 }), speed: 50, lane: 3.6 },
      { r: routeFromWaypoints(world, [[-240, 360], [-240, -120], [120, -120], [120, 360]], true, { cornerRadius: 12, hw: 8 }), speed: 50, lane: 3.6 },
      { r: routeFromRoad(world, 'ring'), speed: 105, lane: 4.5 },
      { r: routeFromRoad(world, 'ring', { reverse: true }), speed: 100, lane: 4.5 },
      { r: routeFromRoad(world, 'coast'), speed: 85, lane: 3.4 },
    ];
    void L;
    this.seed = 1;
  }
  rand() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  spawn(car, player) {
    // choose a route point 180-450 m from the player
    for (let tries = 0; tries < 30; tries++) {
      const R = this.routes[Math.floor(this.rand() * this.routes.length)];
      const i = Math.floor(this.rand() * R.r.pts.length), p = R.r.pts[i];
      const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
      if (d < 180 || d > 450) continue;
      if (this.cars.some(c => c !== car && c.veh.pos.distanceTo(p) < 25)) continue;
      const t = R.r.tangent(i), off = R.lane;
      car.veh.place(p.x - t.z * off, p.y + car.veh.spec.cgHeight + 0.3, p.z + t.x * off, Math.atan2(-t.x, -t.z));
      car.veh.vel.set(-Math.sin(Math.atan2(-t.x, -t.z)), 0, -Math.cos(Math.atan2(-t.x, -t.z))).multiplyScalar(R.speed / 3.6 * 0.7);
      car.ai = new AIDriver(car.veh, R.r, AI_PROFILES[0], { traffic: true, laneOffset: off, maxSpeed: R.speed * (0.85 + this.rand() * 0.25) });
      car.ai.idx = i; return true;
    }
    return false;
  }
  ensure(player) {
    while (this.cars.length < this.count) {
      const def = carById(TRAFFIC_CARS[this.cars.length % TRAFFIC_CARS.length]);
      const cfg = defaultConfig(def); cfg.visual.paint = COLORS[this.cars.length % COLORS.length]; cfg.visual.finish = 'gloss';
      const veh = new Vehicle(computeSpec(def, cfg), { ai: true }); veh.traffic = true; veh.carName = def.name;
      veh.damageEnabled = true;
      const car = { veh, def, cfg, ai: null, model: null };
      if (!this.spawn(car, player)) { veh.place(0, -100, 0, 0); }
      car.model = this.makeModel ? this.makeModel(def, cfg, veh.spec) : null;
      this.cars.push(car);
    }
  }
  update(dt, player, others) {
    this.ensure(player);
    const all = others.concat(this.cars.map(c => c.veh));
    for (const c of this.cars) {
      const d = c.veh.pos.distanceTo(player.pos);
      if (d > 650 || c.veh.flippedTime > 3 || c.veh.inWater) { this.spawn(c, player); c.veh.repair(); if (c.model) c.model.repair(); continue; }
      if (c.ai) c.ai.update(dt, all);
    }
  }
  clear() { for (const c of this.cars) if (this.removeModel && c.model) this.removeModel(c.model); this.cars = []; }
  get vehicles() { return this.cars.map(c => c.veh); }
}
