// Driving session: player car, physics stepping, race / free roam, traffic, effects,
// audio, damage visuals, event markers, fuel stations, garage entrance.
import * as THREE from '../vendor/three.module.js';
import { Vehicle, PHYS_DT, collideVehicles } from '../physics/vehicle.js';
import { createCarModel } from '../car/factory.js';
import { computeSpec, defaultConfig } from '../data/parts.js';
import { carById, CARS } from '../data/cars.js';
import { Race, DriftScorer, Championship } from '../race/raceManager.js';
import { EVENTS, ROUTES, eventById, EVENT_TYPES } from '../race/events.js';
import { Traffic } from './traffic.js';
import { POI, REGIONS } from '../world/layout.js';
import { reasonText } from '../cloud/cloud.js';

const RIVAL_NAMES = ['Kenji "Ghost" Mori', 'Lena Voss', 'Marco Russo', 'Tasha Reid', 'Diego Alvarez', 'Yuki Tanaka', 'Omar Haddad', 'Sven Larsen'];
const _v = new THREE.Vector3();

export class Session {
  constructor(app) {
    this.app = app; this.world = app.world; this.scene = app.scene;
    this.acc = 0; this.time = 0; this.race = null; this.mode = 'free';
    this.models = new Map(); // veh.id -> model
    this.drift = new DriftScorer();
    this.markers = []; this.buildMarkers();
    this.traffic = new Traffic(this.world, { count: app.settings.traffic, makeModel: (d, c, s) => this.addModel(d, c, s), removeModel: m => this.removeModel(m) });
    this.remote = new Map(); // multiplayer ghosts
    this.paused = false; this.lightsOn = false; this.camMode = 'chase';
    this.statT = 0; this.nitroUsedAcc = 0;
  }

  // ---------- cars ----------
  addModel(def, cfg, spec) { const m = createCarModel(def, cfg, spec); this.scene.add(m.group); m.group.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); return m; }
  removeModel(m) { if (!m) return; this.scene.remove(m.group); m.dispose(); }
  spawnPlayer(at, cfgOverride) {
    const c = this.app.career, def = c.car, cfg = cfgOverride || c.cfg, spec = computeSpec(def, cfg);
    if (this.player) { this.removeModel(this.player.model); this.app.audio.removeVoice(this.player.voice); }
    const veh = new Vehicle(spec, { damage: this.app.settings.damage !== 'off' });
    veh.carName = def.name; veh.assists = Object.assign(veh.assists, this.app.assistSettings());
    const model = this.addModel(def, cfg, spec);
    const p = at || { x: POI.spawn.x, z: POI.spawn.z, heading: POI.spawn.heading };
    veh.place(p.x, this.world.sample(p.x, p.z, 50).h + spec.cgHeight + 0.3, p.z, p.heading);
    this.player = { veh, model, def, cfg, voice: this.app.audio.createVoice(spec) };
    this.app.rig.snap();
    // carry over damage from the career save
    const g = c.s.garage[c.s.current]; if (g.damage > 0.05 && this.app.settings.damage === 'full') { veh.damage.body = g.damage; veh.eng.health = Math.max(0.3, 1 - g.damage * 0.6); }
    return veh;
  }
  makeOpponent(k, skill, carId) {
    const pl = this.player.def;
    // opponents: similar class to the player's car
    const pool = CARS.filter(c => !c.racing || pl.racing).sort((a, b) => Math.abs(a.price - pl.price) - Math.abs(b.price - pl.price));
    const def = carId ? carById(carId) : pool[(k + 1) % Math.min(6, pool.length)];
    const cfg = defaultConfig(def);
    // upgrade AI to keep pace with tuned player cars
    const lvl = Math.min(3, Math.floor((skill.pace - 0.75) * 12));
    for (const key of Object.keys(cfg.parts)) cfg.parts[key] = Math.max(0, Math.min(3, lvl));
    cfg.tyres = def.racing ? 'slick' : lvl >= 2 ? 'semi' : 'sport';
    cfg.visual.paint = ['#e53935', '#1e88e5', '#fdd835', '#43a047', '#8e24aa', '#fb8c00', '#212121'][k % 7];
    cfg.visual.livery = 1 + (k % 5);
    const veh = new Vehicle(computeSpec(def, cfg), { ai: true, damage: this.app.settings.damage !== 'off' });
    veh.carName = def.name;
    const model = this.addModel(def, cfg, veh.spec); this.models.set(veh.id, model);
    veh.voice = this.app.audio.createVoice(veh.spec, { spatial: true });
    return veh;
  }

  // ---------- markers ----------
  buildMarkers() {
    const g = new THREE.Group(); this.scene.add(g); this.markerGroup = g;
    const ringGeo = new THREE.TorusGeometry(6, 0.35, 8, 48); ringGeo.rotateX(Math.PI / 2);
    const beamGeo = new THREE.CylinderGeometry(5.6, 5.6, 40, 32, 1, true);
    for (const ev of EVENTS) {
      if (ev.type === 'championship') continue;
      const r = ROUTES[ev.route](this.world);
      const i = r.closed ? 0 : 2, p = r.at(i);
      let x = p.x, z = p.z;
      if (ev.type === 'drag') { x = 340; z = 890; }
      // offset markers sharing a start
      const dup = this.markers.filter(m => Math.hypot(m.x - x, m.z - z) < 14).length;
      const t = r.tangent(i); x += -t.z * dup * 14; z += t.x * dup * 14;
      const y = this.world.sample(x, z, p.y + 3).h;
      const color = { drift: 0xff2d55, tandem: 0xff2d55, drag: 0xffb000, timeattack: 0x00e5ff, speedtrap: 0xb388ff }[ev.type] || 0xffd400;
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, fog: false });
      const ring = new THREE.Mesh(ringGeo, mat); ring.position.set(x, y + 0.4, z);
      const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      beam.position.set(x, y + 20, z);
      g.add(ring, beam);
      this.markers.push({ ev, x, z, y, ring, beam, color: '#' + color.toString(16).padStart(6, '0') });
    }
    // garage entrance and fuel stations
    const gp = this.app.worldView.garageHQ;
    if (gp) this.garageMarker = { x: gp.x, z: gp.z, y: gp.y };
  }

  // ---------- race control ----------
  startEvent(ev, champ = null) {
    this.endRace(true);
    this.traffic.clear();
    if (ev.type === 'championship') { this.champ = new Championship(ev, eventById); return this.startEvent(this.champ.rounds[0], this.champ); }
    this.champ = champ;
    // events always use the installed setup (no racing on un-bought test-drive parts)
    if (this.app.testDrive) { this.app.testDrive = false; this.spawnPlayer(); this.app.hud.toast('Test drive ended: events use your installed setup', 'warn'); }
    this.player.veh.repair(); this.player.model.repair(); this.player.veh.refillNitro();
    const names = RIVAL_NAMES.slice().sort(() => Math.random() - 0.5);
    this.race = new Race(this.world, ev, {
      player: { veh: this.player.veh, name: this.app.career.s.name },
      makeOpponent: (k, skill) => this.makeOpponent(k, skill, ev.type === 'drag' && ev.ai >= 3 ? 'huracan' : null), names,
    });
    this.race.onBeep = high => this.app.audio.beep(high);
    this.race.onCheckpoint = () => this.app.audio.ding(1);
    this.race.onCamera = () => this.app.audio.cash();
    this.race.onFinish = res => this.onRaceFinish(res);
    this.drift.reset();
    this.app.rig.snap();
    this.app.fx.clear(); this.world.resetProps(); this.app.worldView.updateCones();
    this.setStartLights(0, false);
    this.mode = 'race';
    this.app.hud.toast(`${EVENT_TYPES[ev.type]} · ${ev.name}`);
  }
  restartEvent() { if (this.race) { const ev = this.race.ev; const ch = this.champ; this.startEvent(ev, ch); } }
  endRace(silent) {
    if (!this.race) return;
    for (const rc of this.race.racers) if (!rc.isPlayer) { this.removeModel(this.models.get(rc.veh.id)); this.models.delete(rc.veh.id); this.app.audio.removeVoice(rc.veh.voice); }
    this.race = null; this.mode = 'free'; this.setStartLights(0, false);
    if (!silent) this.app.rig.snap();
  }
  setStartLights(reds, green) { const sl = this.app.worldView.startLights; if (sl) sl.set(reds, green); const dt = this.app.worldView.dragTree; if (dt && !this.race) dt.set(0); }
  onRaceFinish(res) {
    const c = this.app.career, ev = res.event;
    c.stat('races', 1); c.stat('events', 1);
    if (res.win) { c.stat('wins', 1); if (res.clean) c.stat('cleanWins', 1); }
    if (res.score && (res.type === 'drift' || res.type === 'tandem')) { c.s.records.bestDrift = Math.max(c.s.records.bestDrift, res.score); c.stat('drift', res.score, 'max'); }
    if (res.type === 'drag' && res.et && !res.foul) { if (!c.s.records.bestQuarter || res.et < c.s.records.bestQuarter) c.s.records.bestQuarter = res.et; }
    // personal best for leaderboard
    const value = res.score !== undefined ? res.score : (res.bestLap && res.type === 'timeattack' ? res.bestLap : res.time);
    const lowerBetter = res.score === undefined;
    if (value && isFinite(value)) { res.pb = c.record(ev.id, value, lowerBetter); this.app.net && this.app.net.submitScore(ev.id, value, lowerBetter, this.player.def.name); }
    if (!this.app.testDrive) { c.s.garage[c.s.current].damage = this.player.veh.damage.body; c.save(); c.reportDrive(); }
    // rewards: local for guests, decided by the server for signed-in players
    c.claimEventReward(ev, res).then(r => { if (!r.ok) this.app.hud.toast('Reward not granted: ' + reasonText(r.reason), 'warn'); });
    if (this.champ) { this.champ.addResults(res); res.champ = { standings: this.champ.standings(), round: this.champ.round, total: this.champ.rounds.length, done: this.champ.done }; }
    setTimeout(() => this.app.ui.showResults(res), 2200);
  }
  nextChampionshipRound() {
    const ch = this.champ; if (!ch || ch.done) return;
    this.startEvent(ch.rounds[ch.round], ch);
  }

  // ---------- update ----------
  update(dt) {
    const app = this.app, input = app.input, pv = this.player.veh;
    this.time += dt;
    // controls
    if (input.take('camera')) { this.camMode = app.rig.next(); app.hud.toast('Camera: ' + this.camMode.toUpperCase()); }
    app.rig.lookBack = input.held('lookBack');
    if (input.take('lights')) { this.lightsOn = !this.lightsOn; this.player.model.setLights(this.lightsOn); }
    if (input.take('reset')) this.resetPlayer();
    app.audio.horn(input.held('horn'));
    const raceHold = this.race && this.race.state === 'grid';
    input.apply(pv, dt, { hold: false });
    if (this.race && this.race.state === 'finished') { /* race AI drives the player car */ }
    if (this.race) this.race.update(dt);
    if (raceHold && this.race.type !== 'drag') { pv.input.brake = 1; pv.input.handbrake = 0; }

    // free-roam traffic
    if (!this.race && app.settings.traffic > 0) this.traffic.update(dt, pv, [pv]); else if (this.traffic.cars.length) this.traffic.clear();
    const vehicles = [pv, ...(this.race ? this.race.racers.filter(r => !r.isPlayer).map(r => r.veh) : []), ...this.traffic.vehicles];
    // physics at fixed 240 Hz
    this.acc = Math.min(this.acc + dt, 0.1);
    const wet = app.env.wet;
    for (const v of vehicles) { v.wet = wet; v.events.length = 0; if (v.traffic) v.frozen = v.pos.distanceToSquared(pv.pos) > 320 * 320; }
    let steps = 0;
    while (this.acc >= PHYS_DT) {
      for (const v of vehicles) {
        // distant traffic is frozen (it is recycled before the player gets close)
        if (v.traffic && v.frozen) continue;
        v.step(PHYS_DT, this.world); this.world.collideVehicle(v);
      }
      for (let i = 0; i < vehicles.length; i++) for (let j = i + 1; j < vehicles.length; j++) collideVehicles(vehicles[i], vehicles[j]);
      this.acc -= PHYS_DT; steps++;
    }
    this.world.updateProps(dt, vehicles);
    // remote multiplayer cars
    for (const r of this.remote.values()) r.update(dt);

    // free-roam drift scoring
    if (!this.race) {
      this.drift.update(dt, pv);
      for (const e of this.drift.events) if (e.type === 'bank' && e.pts > 2000) { app.career.addActivityXP(Math.round(e.pts / 40)); }
    }
    // events: audio / fx / damage visuals
    this.handleEvents(pv, this.player.model, true);
    for (const v of vehicles) if (v !== pv) { const m = this.models.get(v.id) || this.traffic.cars.find(c => c.veh === v)?.model; if (m) this.handleEvents(v, m, false); }
    // place models
    this.syncModel(pv, this.player.model, this.camMode, dt);
    if (this.race) for (const rc of this.race.racers) if (!rc.isPlayer) this.syncModel(rc.veh, this.models.get(rc.veh.id), 'chase', dt);
    for (const c of this.traffic.cars) if (c.model) { this.syncModel(c.veh, c.model, 'chase', dt); c.model.group.visible = c.veh.pos.distanceToSquared(app.camera.position) < 500 * 500; }
    // fx
    app.fx.car(pv, this.player.model, dt, this.world, true);
    if (this.race) for (const rc of this.race.racers) if (!rc.isPlayer) app.fx.car(rc.veh, this.models.get(rc.veh.id), dt, this.world, rc.veh.pos.distanceTo(pv.pos) < 150);
    // audio
    const tel = pv.telemetry();
    if (this.player.voice) this.player.voice.update(tel, pv.eng.throttle, null, dt);
    if (this.race) for (const rc of this.race.racers) if (!rc.isPlayer && rc.veh.voice) rc.veh.voice.update(rc.veh.telemetry(), rc.veh.eng.throttle, rc.veh.pos, dt);
    let squeal = 0, gravel = 0;
    for (const w of pv.wheels) if (w.contact) { const s = Math.min(1, Math.max(Math.abs(w.slipAngle) * 3, Math.abs(w.slipRatio) * 2) * Math.min(1, w.slipVel / 5)); if (w.surface === 'asphalt') squeal = Math.max(squeal, s > 0.3 ? s : 0); else gravel = Math.max(gravel, Math.min(1, pv.vel.length() / 25)); }
    app.audio.ambience({ speed: tel.speed, rain: app.env.cur.rain, squeal: pv.wet > 0.4 ? squeal * 0.3 : squeal, gravel, nitro: pv.eng.nitroActive, scrape: this.scrapeT > 0 ? 1 : 0, inCar: this.camMode === 'cockpit' });
    this.scrapeT = Math.max(0, (this.scrapeT || 0) - dt);
    // light up the start gantry / drag tree
    if (this.race) {
      const r = this.race;
      if (r.ev.route === 'circuit' || r.ev.route === 'ring') this.setStartLights(r.state === 'grid' ? Math.round(r.lights * 5 / 3) : 0, r.green && r.clock < 3);
      if (r.type === 'drag' && app.worldView.dragTree) app.worldView.dragTree.set(r.dragState.stage);
    }
    // free roam: markers, fuel stations, garage door
    this.freeRoam(dt);
    // career stats
    this.statT += dt;
    if (this.statT > 1) {
      const km = pv.odometer / 1000; const delta = km - (this.lastKm || km); this.lastKm = km;
      if (delta > 0 && delta < 1) { app.career.s.stats.km += delta; app.career.progressDaily('km', delta); app.career.s.garage[app.career.s.current].km = (app.career.s.garage[app.career.s.current].km || 0) + delta; }
      if (tel.speed > app.career.s.stats.topSpeed) app.career.stat('topSpeed', tel.speed, 'max');
      this.statT = 0;
    }
    if (pv.eng.nitroActive) { this.nitroUsedAcc += dt * pv.spec.engine.nitroBoost; }
    if (pv.eng.nitroActive && pv.eng.nitro <= 0.01 && !this._nitroCounted) { this._nitroCounted = true; app.career.stat('nitroUsed', 1); }
    if (pv.eng.nitro > 0.5) this._nitroCounted = false;
  }

  syncModel(v, m, camMode, dt) {
    if (!m) return;
    m.group.position.copy(v.pos); m.group.quaternion.copy(v.quat);
    m.update(v, dt, camMode);
  }

  handleEvents(v, m, isPlayer) {
    const a = this.app.audio, near = isPlayer || v.pos.distanceTo(this.player.veh.pos) < 60;
    for (const e of v.events) {
      if (e.type === 'damage' && m && this.app.settings.damage !== 'off') {
        if (e.amount > 0.01) m.applyDamage(e.local, e.amount);
      } else if (e.type === 'hit' && near) {
        a.hit(e.strength * (isPlayer ? 1 : 0.5));
        if (isPlayer) { this.app.rig.shake = Math.min(1.5, e.strength / 8); this.app.input.rumble && this.app.input.rumble(e.strength / 20); }
      } else if (e.type === 'scrape' && isPlayer) this.scrapeT = 0.15;
      else if (e.type === 'glass' && near) a.glass();
      else if (e.type === 'cone' && near) a.cone();
      else if (isPlayer && e.type === 'shift') a.shiftClunk();
      else if (e.type === 'bov' && near) a.bov(e.amount);
      else if (e.type === 'pop' && near) a.pop(isPlayer ? 1 : 0.5);
      else if (e.type === 'repaired' && m) m.repair();
    }
  }

  resetPlayer() {
    const pv = this.player.veh;
    if (this.race && this.race.state !== 'grid') { this.race.respawnPlayer(); return; }
    if (this.race) return;
    const p = this.world.nearestRoadPoint(pv.pos.x, pv.pos.z);
    if (!p) return;
    const t = p.t, h = Math.atan2(-t.x, -t.z);
    const fwd = pv.forward(_v); const same = fwd.x * t.x + fwd.z * t.z >= 0;
    const y = p.road && p.road.bridge[p.i] ? p.y : this.world.sample(p.x, p.z, p.y + 3).h;
    pv.place(p.x, y + pv.spec.cgHeight + 0.4, p.z, same ? h : h + Math.PI);
    this.app.fx.skids.last.clear(); this.drift.reset();
  }

  freeRoam(dt) {
    const pv = this.player.veh, app = this.app;
    let prompt = '';
    for (const m of this.markers) {
      const show = !this.race; m.ring.visible = m.beam.visible = show;
      if (!show) continue;
      m.ring.rotation.y += dt; m.ring.scale.setScalar(1 + Math.sin(this.time * 3) * 0.04);
      const d = Math.hypot(pv.pos.x - m.x, pv.pos.z - m.z);
      if (d < 8) {
        const locked = app.career.s.level < m.ev.level;
        prompt = locked ? `<b>${m.ev.name}</b> — requires level ${m.ev.level}` : `<b>${m.ev.name}</b> · ${EVENT_TYPES[m.ev.type]}<br><kbd>F</kbd> start event`;
        if (!locked && app.input.take('interact')) { this.startEvent(m.ev); return; }
      }
    }
    if (!this.race) {
      // fuel stations refill nitro and fix tyres; garage door opens the workshop
      for (const g of app.worldView.gasStations || []) {
        if (Math.hypot(pv.pos.x - g.x, pv.pos.z - g.z) < 12 && Math.abs(pv.speedKmh) < 15) {
          const need = pv.spec.engine.nitroCap > 0 && pv.eng.nitro < pv.spec.engine.nitroCap * 0.99;
          const cost = Math.round((1 - pv.eng.nitro / Math.max(1, pv.spec.engine.nitroCap)) * 400) + Math.round(pv.damage.body * 3000);
          prompt = need || pv.damage.body > 0.02 ? `<b>Fuel Station</b><br><kbd>F</kbd> refill nitro & quick repair ($${cost})` : '<b>Fuel Station</b> — all topped up';
          if (app.input.take('interact') && (need || pv.damage.body > 0.02)) {
            const missing = pv.spec.engine.nitroCap > 0 ? 1 - pv.eng.nitro / pv.spec.engine.nitroCap : 0;
            if (cost > app.career.s.cash) app.hud.toast('Not enough cash', 'warn');
            else if (!this.servicing) {
              this.servicing = true;
              app.career.s.garage[app.career.s.current].damage = pv.damage.body; app.career.reportDrive();
              app.career.serviceCar(missing, cost).then(r => {
                this.servicing = false;
                if (r.ok) { pv.refillNitro(); pv.repair(); this.player.model.repair(); app.audio.cash(); app.hud.toast(`Serviced: -$${cost}`); }
                else app.hud.toast(reasonText(r.reason), 'warn');
              });
            }
          }
        }
      }
      const gm = this.garageMarker;
      if (gm && Math.hypot(pv.pos.x - gm.x, pv.pos.z - gm.z) < 10) {
        prompt = '<b>Street Legends Garage</b><br><kbd>F</kbd> enter the workshop';
        if (app.input.take('interact')) { app.openGarage(); return; }
      }
    }
    app.hud.setPrompt(prompt);
  }

  /** HUD side info for free roam */
  infoHTML() {
    const c = this.app.career.s, pv = this.player.veh;
    let region = 'Open Road';
    const best = Object.values(REGIONS).map(r => [r, Math.hypot(pv.pos.x - r.cx, pv.pos.z - r.cz)]).sort((a, b) => a[1] - b[1])[0];
    if (best && best[1] < 700) region = best[0].name;
    if (this.world.inCity(pv.pos.x, pv.pos.z)) region = REGIONS.city.name;
    const ri = this.world.roadInfo(pv.pos.x, pv.pos.z); const road = ri && ri.dist < ri.road.hw + 2 ? ri.road.def.name : '';
    return `<div class="cash">$${c.cash.toLocaleString()}</div><div class="lvl">LV ${c.level} · REP ${c.rep}</div><div class="loc">${region}${road ? ' · ' + road : ''}</div>${this.app.testDrive ? '<div class="loc" style="color:var(--gold)">TEST DRIVE · preview parts</div>' : ''}<div class="clock">${this.app.env.label} · ${this.app.env.cur.rain > 0.2 ? (this.app.env.weather === 'storm' ? 'Storm' : 'Rain') : this.app.env.weather === 'fog' ? 'Fog' : this.app.env.cur.clouds > 0.5 ? 'Overcast' : 'Clear'}</div>`;
  }

  dispose() {
    this.endRace(true); this.traffic.clear();
    if (this.player) { this.removeModel(this.player.model); this.app.audio.removeVoice(this.player.voice); this.player = null; }
    for (const r of this.remote.values()) r.dispose(); this.remote.clear();
    this.scene.remove(this.markerGroup);
  }
}
