// Garage: a 3D workshop with the current car on a turntable. Orbit / walk / cockpit
// views, hood and doors, engine revving, the full parts and tuning catalogue with
// before/after comparison, installation animations, a dyno, servicing, test drives,
// and the dealership (buy / sell / select cars).
import * as THREE from '../vendor/three.module.js';
import { RoomEnvironment } from '../vendor/addons/environments/RoomEnvironment.js';
import { CARS, CATEGORY_ORDER, ENGINES, carById } from '../data/cars.js';
import {
  ENGINE_PARTS, ENGINE_PART_KEYS, LEVEL_NAMES, INDUCTION, NITRO, TYRES, SUSPENSION_LEVELS, GEARBOX_LEVELS,
  CLUTCH_LEVELS, DIFFS, BRAKE_LEVELS, WEIGHT_LEVELS, VISUAL, VISUAL_PRICES, RIM_SIZES,
  defaultConfig, computeSpec, estimatePerformance, powerCurve, piClass, upgradePrice, engineTorqueAt, steadyBoost,
} from '../data/parts.js';
import { createCarModel, usesAsset } from '../car/factory.js';
import { Vehicle } from '../physics/vehicle.js';
import { esc } from '../ui/hud.js';
import { reasonText } from '../cloud/cloud.js';

const TT_TOP = 0.14;           // turntable surface height
const ROOM = { x: 13, z: 10, h: 6.5 };
const clone = o => JSON.parse(JSON.stringify(o));
const getP = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const setP = (o, p, v) => { const k = p.split('.'); let a = o; for (let i = 0; i < k.length - 1; i++) a = a[k[i]]; a[k[k.length - 1]] = v; };
const money = n => '$' + Math.round(n).toLocaleString();
const h = html => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; };
const PAINTS = ['#f2f2f2', '#111317', '#7d8590', '#c0c6cc', '#d32f2f', '#ff2d55', '#ff6d00', '#ffd400', '#7cb342', '#00a86b', '#00e5ff', '#1e63d6', '#283593', '#7b1fa2', '#ff80ab', '#6d4c41'];

const TABS = [
  ['engine', 'Engine'], ['swap', 'Swap'], ['boost', 'Boost / N₂O'], ['drive', 'Drivetrain'],
  ['susp', 'Suspension'], ['brakes', 'Brakes'], ['tyres', 'Tyres'], ['rims', 'Wheels'],
  ['body', 'Body Kit'], ['paint', 'Paint'], ['dyno', 'Dyno'], ['service', 'Service'],
];
const ENGINE_TABS = new Set(['engine', 'swap', 'boost']);
const WHEEL_TABS = new Set(['susp', 'brakes', 'tyres', 'rims']);

// adjustable tuning (free once the hardware allowing it is installed)
const SUSP_SLIDERS = [
  ['susp.rideHeight', 'Ride height', -0.06, 0.04, 0.005, v => (v * 100).toFixed(1) + ' cm'],
  ['susp.springF', 'Front springs', 0.6, 1.6, 0.05, v => '×' + v.toFixed(2)],
  ['susp.springR', 'Rear springs', 0.6, 1.6, 0.05, v => '×' + v.toFixed(2)],
  ['susp.damper', 'Dampers', 0, 1, 0.05, v => Math.round(v * 100) + '%'],
  ['susp.arb', 'Anti-roll bars (F⇄R)', 0, 1, 0.05, v => v < 0.45 ? 'rear-biased' : v > 0.55 ? 'front-biased' : 'neutral'],
  ['susp.camberF', 'Front camber', -5, 0, 0.1, v => v.toFixed(1) + '°'],
  ['susp.camberR', 'Rear camber', -4, 0, 0.1, v => v.toFixed(1) + '°'],
  ['susp.toeF', 'Front toe', -0.5, 0.5, 0.05, v => v.toFixed(2) + '°'],
  ['susp.toeR', 'Rear toe', -0.5, 0.5, 0.05, v => v.toFixed(2) + '°'],
  ['susp.caster', 'Caster', 3, 9, 0.1, v => v.toFixed(1) + '°'],
];

export class Garage {
  constructor(app) {
    this.app = app; this.active = false;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x0b0d12);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, 200);
    this.mode = 'orbit'; this.tab = 'engine'; this.view = 'workshop'; this.dealerCat = CATEGORY_ORDER[0];
    this.orbit = { yaw: 0.75, pitch: 0.28, dist: 8.2, target: new THREE.Vector3(0, 0.75, 0) };
    this.camPos = new THREE.Vector3(6, 2.5, 6); this.camLook = new THREE.Vector3(0, 0.75, 0);
    this.walk = { x: 4.5, z: 4.5, yaw: 0.8, pitch: -0.1 };
    this.look = { yaw: 0, pitch: -0.05 };
    this.eng = { on: false, rpm: 0, boost: 0, lim: 0, lastThr: 0 };
    this.turn = 0; this.perfCache = new Map(); this.built = false;
    this.bindPointer();
  }

  // ---------- scene ----------
  buildRoom() {
    const s = this.scene, r = this.app.renderer;
    const pm = new THREE.PMREMGenerator(r); s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
    s.environmentIntensity = 0.55;
    const tex = (w, hgt, draw, rep) => { const c = document.createElement('canvas'); c.width = w; c.height = hgt; draw(c.getContext('2d'), w, hgt); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; };
    // epoxy floor with tile seams and a painted work bay
    const floorT = tex(512, 512, (g, w) => {
      g.fillStyle = '#3a3f47'; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.05})`; g.fillRect(Math.random() * w, Math.random() * w, 2, 2); }
      g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 3; g.strokeRect(0, 0, w, w);
    }, [ROOM.x / 2, ROOM.z / 2]);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.z * 2), new THREE.MeshStandardMaterial({ map: floorT, roughness: 0.28, metalness: 0.05 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor);
    const bay = new THREE.Mesh(new THREE.RingGeometry(4.1, 4.3, 64), new THREE.MeshStandardMaterial({ color: 0xffd400, roughness: 0.6 }));
    bay.rotation.x = -Math.PI / 2; bay.position.y = 0.005; s.add(bay);
    // walls: corrugated panels
    const wallT = tex(256, 256, (g, w) => { g.fillStyle = '#262b33'; g.fillRect(0, 0, w, w); for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x, 0, 6, w); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + 10, 0, 3, w); } g.fillStyle = '#ff2d55'; g.fillRect(0, w - 26, w, 8); }, [8, 1]);
    const wallM = new THREE.MeshStandardMaterial({ map: wallT, roughness: 0.7, metalness: 0.3 });
    const wall = (w, x, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, ROOM.h), wallM); m.position.set(x, ROOM.h / 2, z); m.rotation.y = ry; m.receiveShadow = true; s.add(m); };
    wall(ROOM.x * 2, 0, -ROOM.z, 0); wall(ROOM.z * 2, -ROOM.x, 0, Math.PI / 2); wall(ROOM.z * 2, ROOM.x, 0, -Math.PI / 2);
    // roller door
    const doorT = tex(256, 256, (g, w) => { g.fillStyle = '#6d747e'; g.fillRect(0, 0, w, w); for (let y = 0; y < w; y += 12) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, y + 3, w, 1); } });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.h), wallM); back.position.set(0, ROOM.h / 2, ROOM.z); back.rotation.y = Math.PI; s.add(back);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(7, 4.6), new THREE.MeshStandardMaterial({ map: doorT, roughness: 0.5, metalness: 0.6 })); door.position.set(0, 2.3, ROOM.z - 0.02); door.rotation.y = Math.PI; s.add(door);
    // ceiling + light strips
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.z * 2), new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.9 })); ceil.rotation.x = Math.PI / 2; ceil.position.y = ROOM.h; s.add(ceil);
    const stripM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.2 });
    for (const x of [-7, -2.4, 2.4, 7]) for (const z of [-5, 0, 5]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.06, 3.2), stripM); st.position.set(x, ROOM.h - 0.04, z); s.add(st); }
    // neon wall sign
    const signT = tex(1024, 192, (g, w, hh) => { g.clearRect(0, 0, w, hh); g.font = 'italic 900 120px Arial'; g.textAlign = 'center'; g.shadowColor = '#ff2d55'; g.shadowBlur = 30; g.fillStyle = '#fff'; g.fillText('STREET', w * 0.32, 140); g.fillStyle = '#ff2d55'; g.fillText('LEGENDS', w * 0.7, 140); });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.7), new THREE.MeshBasicMaterial({ map: signT, transparent: true })); sign.position.set(0, 4.6, -ROOM.z + 0.05); s.add(sign);
    const signL = new THREE.PointLight(0xff2d55, 12, 12, 2); signL.position.set(0, 4.2, -ROOM.z + 1); s.add(signL);
    // turntable
    const ttM = new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.35, metalness: 0.8 });
    this.turntable = new THREE.Group(); s.add(this.turntable);
    const tt = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.5, TT_TOP, 72), ttM); tt.position.y = TT_TOP / 2; tt.receiveShadow = true; this.turntable.add(tt);
    for (let i = 0; i < 24; i++) { const ln = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.005, 3.2), new THREE.MeshStandardMaterial({ color: 0x3a4049 })); ln.position.y = TT_TOP + 0.002; ln.rotation.y = i / 24 * Math.PI; this.turntable.add(ln); }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.025, 8, 96), new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x00e5ff, emissiveIntensity: 2 })); ring.rotation.x = Math.PI / 2; ring.position.y = TT_TOP; s.add(ring);
    // props: tool chests, workbench + pegboard, tyre stacks, lift, engine stand, drums, shelves
    const box = (w, hh, d, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; s.add(m); return m; };
    const chestT = tex(128, 128, (g, w) => { g.fillStyle = '#b71c1c'; g.fillRect(0, 0, w, w); for (let y = 8; y < w; y += 20) { g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(4, y, w - 8, 2); g.fillStyle = '#ccc'; g.fillRect(w * 0.35, y + 7, w * 0.3, 3); } });
    const chestM = new THREE.MeshStandardMaterial({ map: chestT, roughness: 0.35, metalness: 0.4 });
    box(1.5, 1.05, 0.65, chestM, -10.5, 0.53, -9.2); box(1.5, 1.05, 0.65, chestM, -8.8, 0.53, -9.2); box(1.5, 0.6, 0.6, chestM, -10.5, 1.36, -9.25);
    const benchM = new THREE.MeshStandardMaterial({ color: 0x5d4037, roughness: 0.8 }); const steelM = new THREE.MeshStandardMaterial({ color: 0x8c939c, roughness: 0.4, metalness: 0.8 });
    box(0.8, 0.06, 4.5, benchM, -12.4, 0.95, 1); for (const z of [-1.1, 3.1]) box(0.06, 0.95, 0.06, steelM, -12.1, 0.47, z);
    const pegT = tex(256, 256, (g, w) => { g.fillStyle = '#8d6e63'; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(0,0,0,0.5)'; for (let x = 6; x < w; x += 12) for (let y = 6; y < w; y += 12) g.fillRect(x, y, 2, 2); g.strokeStyle = '#d0d4da'; g.lineWidth = 5; for (let k = 0; k < 9; k++) { const x = 20 + k * 26; g.beginPath(); g.moveTo(x, 60); g.lineTo(x + (k % 2) * 6, 60 + 50 + (k % 3) * 20); g.stroke(); } g.fillStyle = '#ff9100'; g.fillRect(30, 180, 60, 40); g.fillStyle = '#1e88e5'; g.fillRect(140, 175, 70, 50); });
    const peg = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 1.6), new THREE.MeshStandardMaterial({ map: pegT, roughness: 0.9 })); peg.position.set(-12.97, 2, 1); peg.rotation.y = Math.PI / 2; s.add(peg);
    const tyreG = new THREE.TorusGeometry(0.32, 0.13, 10, 24); const tyreM = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
    for (const [x, z, n] of [[11.2, -8.8, 5], [11.2, -7.6, 4], [10.0, -8.8, 3], [11.2, 7.4, 4]]) for (let i = 0; i < n; i++) { const t = new THREE.Mesh(tyreG, tyreM); t.rotation.x = Math.PI / 2; t.position.set(x, 0.13 + i * 0.26, z); t.castShadow = true; s.add(t); }
    const liftM = new THREE.MeshStandardMaterial({ color: 0x1565c0, roughness: 0.5, metalness: 0.5 });
    for (const x of [7.6, 11]) box(0.35, 3.6, 0.35, liftM, x, 1.8, -2.5);
    box(3.75, 0.2, 0.35, liftM, 9.3, 3.5, -2.5); for (const x of [7.9, 10.7]) for (const z of [-3.3, -1.7]) box(0.12, 0.08, 1.0, steelM, x, 0.12, z + (z < -2.5 ? 0.25 : -0.25));
    // engine on a stand
    const blockM = new THREE.MeshStandardMaterial({ color: 0x6b7178, roughness: 0.45, metalness: 0.7 });
    box(0.05, 0.9, 0.05, steelM, -9.5, 0.45, 6); box(0.9, 0.05, 0.6, steelM, -9.5, 0.03, 6);
    box(0.7, 0.45, 0.5, blockM, -9.2, 0.95, 6); box(0.62, 0.12, 0.42, new THREE.MeshStandardMaterial({ color: 0xc62828, roughness: 0.4, metalness: 0.5 }), -9.2, 1.24, 6);
    const drumM = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.5, metalness: 0.5 });
    for (const [x, z] of [[-11.8, 8.6], [-11.0, 8.9], [-11.6, 7.8]]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.88, 20), drumM); d.position.set(x, 0.44, z); d.castShadow = true; s.add(d); }
    const shelfM = new THREE.MeshStandardMaterial({ color: 0x424852, roughness: 0.6, metalness: 0.6 });
    for (const y of [0.4, 1.3, 2.2]) box(4, 0.05, 0.7, shelfM, 4, y, -9.6);
    const boxM = [0xa1887f, 0x8d6e63, 0xff7043, 0x546e7a].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
    let k = 0; for (const y of [0.4, 1.3, 2.2]) for (let x = 2.4; x < 5.8; x += 0.75) { k++; const hh = 0.3 + (k * 37 % 5) * 0.06; box(0.6, hh, 0.5, boxM[k % 4], x, y + 0.025 + hh / 2, -9.6); }
    // lighting
    s.add(new THREE.HemisphereLight(0xdfe8ff, 0x22252b, 0.6));
    const key = new THREE.SpotLight(0xffffff, 380, 30, 0.75, 0.6, 1.6); key.position.set(1.5, ROOM.h - 0.3, 2.5); key.target.position.set(0, 0, 0);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.camera.near = 1; key.shadow.camera.far = 15; s.add(key, key.target);
    for (const [x, z] of [[-6, -4], [6, 5]]) { const f = new THREE.SpotLight(0xfff4e6, 160, 30, 0.9, 0.8, 1.6); f.position.set(x, ROOM.h - 0.3, z); f.target.position.set(0, 0.5, 0); s.add(f, f.target); }
    this.built = true;
  }

  // ---------- car ----------
  loadCar(def, cfg, opts = {}) {
    if (this.model) { this.turntable.remove(this.model.group); this.model.dispose(); }
    const spec = computeSpec(def, cfg);
    const m = createCarModel(def, cfg, spec);
    m.group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    m.group.position.set(0, TT_TOP + spec.cgHeight, 0);
    this.turntable.add(m.group);
    const veh = new Vehicle(spec); veh.gear = 0;
    veh.telemetry = () => ({ speed: 0, rpm: this.eng.on ? this.eng.rpm : 0, redline: spec.engine.redline, gear: 'N', boost: this.eng.boost, hasTurbo: spec.engine.induction !== 'none' });
    // keep the hood / door state across rebuilds
    if (this.model) { m.hoodOpen = this.model.hoodOpen; m.hoodTarget = this.model.hoodTarget; m.doorOpen = this.model.doorOpen; m.doorTarget = this.model.doorTarget; if (m.trunkTarget !== undefined) { m.trunkOpen = this.model.trunkOpen || 0; m.trunkTarget = this.model.trunkTarget || 0; } m.setLights(this.model.lightsOn); }
    this.model = m; this.veh = veh; this.spec = spec; this.def = def;
    m.update(veh, 0.016, this.mode === 'cockpit' ? 'cockpit' : 'chase');
    // show stored body damage on the workshop car
    const dmg = opts.damage || 0;
    if (dmg > 0.03) {
      const W = def.body.wid, z0 = m.zF, L = m.len;
      const spots = [[W * 0.45, 0.0, z0 + 0.25], [-W * 0.5, 0.05, z0 + L * 0.3], [W * 0.5, 0.05, z0 + L * 0.65], [-W * 0.4, 0.0, z0 + L - 0.2], [0, 0.05, z0 + 0.05], [W * 0.5, 0.1, z0 + L * 0.45]];
      const n = Math.min(spots.length, Math.ceil(dmg * 8));
      for (let i = 0; i < n; i++) m.applyDamage(new THREE.Vector3(...spots[i]), Math.min(0.5, 0.15 + dmg * 0.4));
    }
    if (this.eng.on) this.startEngine(true);
  }
  curEntry() { return this.app.career.s.garage[this.app.career.s.current]; }
  loadCurrent(keepPending) {
    const c = this.app.career;
    this.carDef = c.car; this.cfg = c.cfg;
    if (!keepPending || !this.pending || this.pendingCar !== this.carDef.id) { this.pending = clone(this.cfg); this.pendingCar = this.carDef.id; }
    this.loadCar(this.carDef, this.pending, { damage: this.curEntry().damage });
  }
  dirty() { return JSON.stringify(this.cfg) !== JSON.stringify(this.pending); }
  perf(def, cfg) {
    const key = def.id + JSON.stringify(cfg);
    let p = this.perfCache.get(key);
    if (!p) { const spec = computeSpec(def, cfg); p = estimatePerformance(spec); p.spec = spec; this.perfCache.set(key, p); if (this.perfCache.size > 200) this.perfCache.delete(this.perfCache.keys().next().value); }
    return p;
  }

  // ---------- lifecycle ----------
  show(tab) {
    if (!this.built) this.buildRoom();
    this.active = true; this.mode = 'orbit'; this.inst = null;
    this.app.ui.hideAll();
    this.loadCurrent(true);
    if (tab === 'dealer') { this.view = 'dealer'; this.dealerSel = null; this.dealerCat = this.carDef.category; } else this.view = 'workshop';
    this.mountUI(); this.render();
    this.resize(innerWidth, innerHeight);
  }
  hide() {
    if (!this.active) return;
    this.active = false; this.stopEngine();
    if (this.el && this.app.ui.cur === this.el) this.app.ui.hideAll();
    this.el = null; this.app.input.typing = false;
  }
  resize(w, hh) { this.camera.aspect = w / hh; this.camera.updateProjectionMatrix(); }
  render() {
    const r = this.app.renderer;
    const shadows = r.shadowMap.enabled;
    r.render(this.scene, this.camera);
    void shadows;
  }

  // ---------- input ----------
  bindPointer() {
    const st = { down: false, x: 0, y: 0 };
    addEventListener('pointerdown', e => { if (!this.active || e.target.tagName !== 'CANVAS' || e.button !== 0) return; st.down = true; st.x = e.clientX; st.y = e.clientY; });
    addEventListener('pointerup', () => { st.down = false; });
    addEventListener('pointermove', e => {
      if (!this.active || !st.down) return;
      const dx = (e.clientX - st.x) * 0.005, dy = (e.clientY - st.y) * 0.005; st.x = e.clientX; st.y = e.clientY;
      if (this.mode === 'orbit') { this.orbit.yaw -= dx; this.orbit.pitch = Math.max(0.02, Math.min(1.25, this.orbit.pitch + dy)); this.userOrbit = true; }
      else if (this.mode === 'walk') { this.walk.yaw -= dx; this.walk.pitch = Math.max(-1.2, Math.min(1.2, this.walk.pitch - dy)); }
      else if (this.mode === 'cockpit') { this.look.yaw = Math.max(-2.2, Math.min(2.2, this.look.yaw - dx)); this.look.pitch = Math.max(-0.8, Math.min(0.6, this.look.pitch - dy)); }
    });
    addEventListener('wheel', e => { if (!this.active || e.target.tagName !== 'CANVAS') return; if (this.mode === 'orbit') this.orbit.dist = Math.max(3.2, Math.min(13, this.orbit.dist * (1 + Math.sign(e.deltaY) * 0.08))); }, { passive: true });
  }
  setMode(m) {
    if (this.inst) return;
    if (m === 'cockpit' && this.mode !== 'cockpit') { this.enterCar(); return; }
    if (this.mode === 'cockpit' && m !== 'cockpit') { this.exitCar(m); return; }
    this.mode = m;
    if (m === 'walk') { const a = Math.atan2(this.camPos.x, this.camPos.z); const r = Math.max(4.6, Math.hypot(this.camPos.x, this.camPos.z)); this.walk.x = Math.sin(a) * Math.min(r, 9); this.walk.z = Math.cos(a) * Math.min(r, 8.5); this.walk.yaw = Math.atan2(this.walk.x, this.walk.z); this.walk.pitch = -0.15; }
    this.refreshBottom();
  }
  driverSide() { return this.model.eye.x < 0 ? -1 : 1; }
  doorWorld() { const m = this.model; return m.group.localToWorld(new THREE.Vector3(this.driverSide() * (this.def.body.wid / 2 + 0.55), -this.spec.cgHeight + 0.3, m.eye.z)); }
  enterCar() {
    if (this.entering) return;
    this.model.doorTarget = 1; this.entering = 0.65; this.app.audio.click();
  }
  exitCar(next = 'walk') {
    if (this.entering) return;
    this.model.doorTarget = 1; this.exiting = { t: 0.5, next };
  }

  // ---------- frame ----------
  update(dt) {
    if (!this.active) return;
    const inp = this.app.input, m = this.model;
    // keys
    if (!inp.typing) {
      if (inp.take('camera')) this.setMode({ orbit: 'walk', walk: 'cockpit', cockpit: 'orbit' }[this.mode]);
      if (inp.take('hood')) this.toggleHood();
      if (inp.take('lights')) this.toggleLights();
      if (inp.take('pause') && this.mode !== 'orbit') this.setMode('orbit');
      if (inp.take('interact')) { if (this.mode === 'cockpit') this.exitCar('walk'); else if (this.mode === 'walk' && this.nearDoor) this.enterCar(); }
      if (inp.take('horn')) { this.app.audio.init(); this.app.audio.horn(true); setTimeout(() => this.app.audio.horn(false), 350); }
    }
    // door choreography for getting in / out
    if (this.entering) { this.entering -= dt; if (this.entering <= 0) { this.entering = 0; this.mode = 'cockpit'; this.look.yaw = 0; this.look.pitch = -0.05; m.doorTarget = 0; this.refreshBottom(); } }
    if (this.exiting) {
      this.exiting.t -= dt;
      if (this.exiting.t <= 0) {
        const next = this.exiting.next; this.exiting = null; m.doorTarget = 0; this.mode = next;
        if (next === 'walk') { const d = this.doorWorld(); this.walk.x = d.x + this.driverSide() * 0.4; this.walk.z = d.z; this.walk.yaw = Math.atan2(-this.driverSide(), 0) + Math.PI; this.walk.pitch = -0.2; }
        this.refreshBottom();
      }
    }
    // dealership turntable spins slowly
    if (this.view === 'dealer' && this.mode === 'orbit') this.turn += dt * 0.22;
    this.turntable.rotation.y = this.turn;
    this.updateEngine(dt);
    m.update(this.veh, dt, this.mode === 'cockpit' ? 'cockpit' : 'chase');
    // install animation
    if (this.inst) this.updateInstall(dt);
    this.updateCamera(dt);
    // walk-mode prompts
    let prompt = '';
    this.nearDoor = false;
    if (this.mode === 'walk') {
      const d = this.doorWorld(); const dist = Math.hypot(d.x - this.walk.x, d.z - this.walk.z);
      if (dist < 1.4) { this.nearDoor = true; prompt = '<kbd>F</kbd> get in'; }
      const e = m.engineGroup ? m.engineGroup.getWorldPosition(new THREE.Vector3()) : null;
      if (e && Math.hypot(e.x - this.walk.x, e.z - this.walk.z) < 2.6) prompt += (prompt ? ' &nbsp; ' : '') + `<kbd>O</kbd> ${m.hoodTarget ? 'close' : 'open'} ${m.hoodDir === 1 ? 'engine cover' : 'hood'}`;
      if (!prompt) prompt = '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk · drag to look · <kbd>C</kbd> change view';
    } else if (this.mode === 'cockpit') prompt = `<kbd>F</kbd> get out · drag to look around · ${this.eng.on ? 'hold <kbd>W</kbd> to rev' : 'start the engine from the bar below'}`;
    if (this.promptEl) { this.promptEl.classList.toggle('hidden', !prompt || !!this.inst); if (this.promptEl.innerHTML !== prompt) this.promptEl.innerHTML = prompt; }
    if (this.tachEl) this.tachEl.textContent = this.eng.on ? `${Math.round(this.eng.rpm)} rpm${this.spec.engine.induction !== 'none' ? ` · ${this.eng.boost.toFixed(2)} bar` : ''}` : '';
    if (this.dyno) this.updateDyno(dt);
  }
  updateCamera(dt) {
    const cam = this.camera, m = this.model;
    if (this.mode === 'cockpit') {
      const eye = m.group.localToWorld(m.eye.clone());
      cam.position.copy(eye);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.look.pitch, this.look.yaw, 0, 'YXZ'));
      cam.quaternion.copy(m.group.getWorldQuaternion(new THREE.Quaternion()).multiply(q));
      if (cam.fov !== 70) { cam.fov = 70; cam.updateProjectionMatrix(); }
      this.camPos.copy(eye); return;
    }
    if (cam.fov !== 45 && this.mode !== 'walk') { cam.fov = 45; cam.updateProjectionMatrix(); }
    if (this.mode === 'walk') {
      const inp = this.app.input, w = this.walk;
      if (cam.fov !== 65) { cam.fov = 65; cam.updateProjectionMatrix(); }
      if (!inp.typing && !this.inst) {
        const sp = (inp.held('nitro') ? 4.5 : 2.4) * dt;
        const f = (inp.held('throttle') ? 1 : 0) - (inp.held('brake') ? 1 : 0), s = (inp.held('right') ? 1 : 0) - (inp.held('left') ? 1 : 0);
        w.x += (-Math.sin(w.yaw) * f + Math.cos(w.yaw) * s) * sp; w.z += (-Math.cos(w.yaw) * f - Math.sin(w.yaw) * s) * sp;
      }
      // stay in the room and out of the car (ellipse around the body) and off the props
      w.x = Math.max(-ROOM.x + 0.6, Math.min(ROOM.x - 0.6, w.x)); w.z = Math.max(-ROOM.z + 0.6, Math.min(ROOM.z - 0.6, w.z));
      const loc = m.group.worldToLocal(new THREE.Vector3(w.x, 1, w.z));
      const a = this.def.body.wid / 2 + 0.35, b = this.def.body.len / 2 + 0.35, e = Math.hypot(loc.x / a, loc.z / b);
      if (e < 1) { loc.x /= e; loc.z /= e; const back = m.group.localToWorld(loc); w.x = back.x; w.z = back.z; }
      cam.position.set(w.x, 1.65, w.z);
      cam.quaternion.setFromEuler(new THREE.Euler(w.pitch, w.yaw, 0, 'YXZ'));
      this.camPos.copy(cam.position); return;
    }
    // orbit (or a scripted focus shot during installs / tab focus)
    let wantPos, wantLook;
    if (this.focus) { wantPos = this.focus.pos; wantLook = this.focus.look; }
    else {
      const o = this.orbit, c = Math.cos(o.pitch);
      wantLook = o.target; wantPos = new THREE.Vector3(Math.sin(o.yaw) * c * o.dist, o.target.y + Math.sin(o.pitch) * o.dist, Math.cos(o.yaw) * c * o.dist);
    }
    const k = Math.min(1, dt * 3.5);
    this.camPos.lerp(wantPos, k); this.camLook.lerp(wantLook, k);
    this.camPos.y = Math.max(0.3, Math.min(ROOM.h - 0.3, this.camPos.y));
    cam.position.copy(this.camPos); cam.lookAt(this.camLook);
  }
  focusShot(kind) {
    const m = this.model; if (!m) return null;
    const g = m.group, W = this.def.body.wid, L = this.def.body.len;
    if (kind === 'engine' && m.engineGroup) {
      const p = m.engineGroup.getWorldPosition(new THREE.Vector3());
      const centre = g.getWorldPosition(new THREE.Vector3());
      const out = p.clone().sub(centre).setY(0); if (out.lengthSq() < 0.01) out.set(0, 0, -1); out.normalize();
      const side = new THREE.Vector3(-out.z, 0, out.x);
      return { pos: p.clone().addScaledVector(out, 2.6).addScaledVector(side, 1.1).add(new THREE.Vector3(0, 1.9, 0)), look: p.clone().add(new THREE.Vector3(0, 0.05, 0)) };
    }
    if (kind === 'wheel') {
      const p = g.localToWorld(new THREE.Vector3(W / 2, -this.spec.cgHeight + this.spec.tyreRadius, -this.spec.wheelbase / 2));
      return { pos: p.clone().add(new THREE.Vector3(2.4, 0.5, -1.2).applyQuaternion(g.getWorldQuaternion(new THREE.Quaternion()))), look: p };
    }
    if (kind === 'rear') { const p = g.localToWorld(new THREE.Vector3(0, 0, L / 2)); return { pos: g.localToWorld(new THREE.Vector3(2.2, 1.3, L / 2 + 3.2)), look: p }; }
    return { pos: g.localToWorld(new THREE.Vector3(4.6, 1.8, -L / 2 - 3.2)), look: new THREE.Vector3(0, 0.7, 0) };
  }
  toggleHood() { this.model.hoodTarget = this.model.hoodTarget ? 0 : 1; this.app.audio.click(); this.refreshBottom(); }
  toggleDoors() { this.model.doorTarget = this.model.doorTarget ? 0 : 1; this.app.audio.click(); this.refreshBottom(); }
  toggleLights() { this.model.setLights(!this.model.lightsOn); this.app.audio.click(); this.refreshBottom(); }

  // ---------- engine revving (free-revving model in neutral) ----------
  startEngine(rebuilt) {
    const a = this.app.audio; a.init();
    if (this.voice) a.removeVoice(this.voice);
    this.voice = a.createVoice(this.spec);
    if (!rebuilt) { this.eng.rpm = this.spec.engine.idle * 2.2; a.burst && a.burst({ type: 'lowpass', freq: 220, decay: 0.5, gain: 0.25 }); }
    this.eng.on = true; this.refreshBottom();
  }
  stopEngine() { if (this.voice) this.app.audio.removeVoice(this.voice); this.voice = null; this.eng.on = false; this.eng.rpm = 0; this.eng.boost = 0; this.refreshBottom(); }
  updateEngine(dt) {
    const e = this.eng, es = this.spec.engine;
    if (!e.on) return;
    const inp = this.app.input;
    const walkingAround = this.mode === 'walk';
    let thr = (!inp.typing && !walkingAround && inp.held('throttle')) ? 1 : 0;
    if (this.dyno && this.dyno.running) thr = 0; // the dyno drives the rpm itself
    if (e.rpm > es.redline) { e.lim = 0.07; }
    if (e.lim > 0) { e.lim -= dt; thr = 0; }
    const tq = engineTorqueAt(es, Math.max(es.idle, e.rpm), e.boost) * thr;
    const friction = es.peakTq * (0.06 + 0.16 * e.rpm / es.redline) + (e.rpm < es.idle ? -es.peakTq * 0.5 * (es.idle - e.rpm) / es.idle * 3 : 0);
    const inertia = es.inertia * 1.8; // flywheel + clutch
    if (!(this.dyno && this.dyno.running)) e.rpm = Math.max(es.idle * 0.7, e.rpm + (tq - friction) / inertia * dt * 30 / Math.PI);
    const bt = steadyBoost(es, e.rpm) * thr * 0.55;
    e.boost += (bt - e.boost) * Math.min(1, dt * (es.induction === 'super' ? 12 : 3 / Math.max(0.3, es.spool || 1)));
    // blow-off valve and overrun pops when lifting
    if (e.lastThr > 0.5 && thr < 0.5) {
      if (e.boost > 0.25 && es.induction !== 'super') this.app.audio.bov(Math.min(1, e.boost));
      if (e.rpm > es.redline * 0.6 && Math.random() < 0.3 + (es.exhaustLevel || 0) * 0.25) this.app.audio.pop(0.6 + (es.exhaustLevel || 0) * 0.2);
    }
    e.lastThr = thr;
    if (this.voice) this.voice.update({ rpm: e.rpm, redline: es.redline, limiter: e.lim > 0, health: 1, boost: e.boost, boostMax: es.boostTarget || 1 }, this.dyno && this.dyno.running ? 1 : thr, null, dt);
  }

  // ---------- UI ----------
  mountUI() {
    const el = h(`<div class="garage">
      <div class="panel leftbar" data-r="left"></div>
      <div class="panel side" data-r="side"></div>
      <div class="panel bottombar" data-r="bottom"></div>
      <div class="hud-prompt hidden" data-r="prompt" style="position:fixed;bottom:auto;top:18px;z-index:21;pointer-events:none"></div>
      <div class="tach" data-r="tach"></div>
      <div class="hud-toasts" data-r="toasts" style="position:fixed;left:50%;transform:translateX(-50%);right:auto;top:16px;z-index:40;align-items:center"></div>
      <div class="panel progress hidden" data-r="progress"><div data-r="plabel"></div><div class="bar"><i data-r="pbar"></i></div></div>
    </div>`);
    this.el = this.app.ui.mount(el);
    const R = k => el.querySelector(`[data-r="${k}"]`);
    this.leftEl = R('left'); this.sideEl = R('side'); this.bottomEl = R('bottom'); this.promptEl = R('prompt'); this.tachEl = R('tach');
    this.toastEl = R('toasts'); this.progEl = R('progress'); this.plabel = R('plabel'); this.pbar = R('pbar');
    // events
    el.addEventListener('click', e => this.onClick(e));
    el.addEventListener('input', e => this.onInput(e));
    el.addEventListener('change', e => this.onInput(e, true));
    el.addEventListener('focusin', e => { if (e.target.matches('input[type=text],input[type=number]')) this.app.input.typing = true; });
    el.addEventListener('focusout', () => { this.app.input.typing = false; });
    this.refreshAll();
  }
  toast(text, kind = '') {
    if (!this.toastEl) return;
    const t = document.createElement('div'); t.className = 'toast ' + kind; t.innerHTML = text; this.toastEl.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2800); setTimeout(() => t.remove(), 3400);
  }
  notifyNet() { const n = this.app.net, c = this.app.career; if (n && n.connected) n.send({ t: 'carChange', car: c.s.current, cfg: c.cfg }); }
  refreshAll() { this.notifyNet(); if (!this.el) return; this.refreshLeft(); this.refreshSide(); this.refreshBottom(); }
  refreshBottom() {
    if (!this.bottomEl) return;
    const m = this.model, eng = this.eng.on;
    const mb = (a, label, on) => `<button class="btn sm ${on ? 'primary' : ''}" data-a="${a}">${label}</button>`;
    let html = '';
    html += mb('mode:orbit', '🎥 Orbit', this.mode === 'orbit') + mb('mode:walk', '🚶 Walk', this.mode === 'walk') + mb('mode:cockpit', '💺 Sit in car', this.mode === 'cockpit');
    html += mb('hood', m && m.hoodTarget ? 'Close hood' : 'Open hood') + mb('doors', m && m.doorTarget ? 'Close doors' : 'Open doors') + (m && m.trunkTarget !== undefined ? mb('trunk', m.trunkTarget ? 'Close trunk' : 'Open trunk') : '') + mb('lights', m && m.lightsOn ? 'Lights off' : 'Lights on');
    if (this.view === 'workshop') {
      html += mb('engine', eng ? '■ Stop engine' : '▶ Start engine', eng);
      html += `<button class="btn sm cyan" data-a="test">🏁 Test drive${this.dirty() ? ' (with preview parts)' : ''}</button>`;
      html += mb('dealer', '🚗 Dealership') + mb('drive', '▶ Drive (free roam)') + mb('menu', 'Main menu');
    } else html += mb('workshop', '🔧 Back to workshop') + mb('menu', 'Main menu');
    if (this.bottomEl.innerHTML !== html) this.bottomEl.innerHTML = html;
  }
  statRows(a, b, labels = ['Installed', 'Preview']) {
    const rows = [
      ['Power', a.hp, b.hp, v => Math.round(v) + ' hp', 1], ['Torque', a.tq, b.tq, v => Math.round(v) + ' Nm', 1],
      ['Weight', a.mass, b.mass, v => Math.round(v) + ' kg', -1], ['0–100 km/h', a.t100, b.t100, v => v >= 99 ? '—' : v.toFixed(2) + ' s', -1],
      ['¼ mile', a.quarter, b.quarter, v => v >= 99 ? '—' : v.toFixed(2) + ' s', -1], ['Top speed', a.vmax, b.vmax, v => Math.round(v) + ' km/h', 1],
      ['Grip (µ)', a.grip, b.grip, v => v.toFixed(2), 1],
    ];
    const same = rows.every(r => Math.abs(r[1] - r[2]) < 1e-6);
    let out = `<div class="compare"><div class="r mut"><span></span><span>${labels[0]}${same ? '' : ` → ${labels[1]}`}</span></div>`;
    for (const [n, x, y, f, dir] of rows) {
      const d = y - x, better = Math.abs(d) < 1e-6 ? '' : (d * dir > 0 ? 'up' : 'down');
      out += `<div class="r"><span>${n}</span><span>${f(x)}${same || !better ? '' : ` → <b class="${better}">${f(y)}</b>`}</span></div>`;
    }
    out += `<div class="r"><span>Class</span><span><span class="tag ${piClass(a.pi)[0]}">${piClass(a.pi)} ${a.pi}</span>${same ? '' : ` → <span class="tag ${piClass(b.pi)[0]}">${piClass(b.pi)} ${b.pi}</span>`}</span></div></div>`;
    return out;
  }
  refreshLeft() {
    if (!this.leftEl) return;
    const c = this.app.career.s;
    if (this.view === 'dealer') {
      const def = this.dealerSel ? carById(this.dealerSel) : this.carDef;
      const p = this.perf(def, this.dealerSel ? this.dealerCfg : this.cfg);
      this.leftEl.innerHTML = `<div class="mut" style="font-size:12px;letter-spacing:2px">DEALERSHIP · ${esc(def.category)}</div>
        <h2 style="margin:2px 0 4px;font-style:italic">${esc(def.name)}</h2>
        <div class="mut" style="font-size:12.5px">${def.year} · ${def.drivetrain} · ${esc(ENGINES[def.engine].name)}${def.stockTurbo ? ' · turbo' : ''}</div>
        ${this.statRows(this.perf(this.carDef, this.cfg), p, ['Your car', 'This car'])}
        <div style="margin-top:10px;font-size:22px;font-weight:900;color:var(--gold)">${money(c.cash)}</div>`;
      return;
    }
    const g = this.curEntry();
    const a = this.perf(this.carDef, this.cfg), b = this.perf(this.carDef, this.pending);
    this.leftEl.innerHTML = `<div class="mut" style="font-size:12px;letter-spacing:2px">WORKSHOP · ${esc(this.carDef.category)}</div>
      <h2 style="margin:2px 0 4px;font-style:italic">${esc(this.carDef.name)}</h2>
      <div class="mut" style="font-size:12.5px">${this.carDef.year} · ${this.carDef.drivetrain} · ${esc(ENGINES[this.pending.engine].name)} · ${esc(INDUCTION[this.pending.induction].name)}</div>
      ${this.statRows(a, b)}
      <div class="mut" style="font-size:12px;margin-top:8px">Odometer ${(g.km || 0).toFixed(1)} km · Body damage ${Math.round((g.damage || 0) * 100)}%</div>
      <div style="margin-top:8px;font-size:22px;font-weight:900;color:var(--gold)">${money(c.cash)}</div>`;
  }
  refreshSide() {
    if (!this.sideEl) return;
    const scroll = this.sideEl.querySelector('.body') ? this.sideEl.querySelector('.body').scrollTop : 0;
    if (this.view === 'dealer') this.sideEl.innerHTML = this.dealerHTML();
    else {
      const price = upgradePrice(this.carDef, this.cfg, this.pending), dirty = this.dirty();
      const changes = dirty ? this.describeChanges(this.cfg, this.pending) : [];
      this.sideEl.innerHTML = `<h2>Workshop</h2>
        <div class="cats">${TABS.map(([k, n]) => `<button class="btn ${this.tab === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}</div>
        <div class="body">${this.tabHTML(this.tab)}</div>
        <div style="border-top:1px solid var(--line);padding-top:10px;margin-top:8px">
          ${dirty ? `<div class="mut" style="font-size:12px;max-height:64px;overflow:auto">${changes.map(esc).join('<br>')}</div>` : '<div class="mut" style="font-size:12px">Pick parts or tuning above to preview them on the car.</div>'}
          <div class="row" style="margin-top:8px">
            <button class="btn sm" data-a="revert" ${dirty ? '' : 'disabled'}>Revert</button>
            <button class="btn primary" style="flex:1" data-a="install" ${dirty ? '' : 'disabled'}>${dirty ? (price > 0 ? `Install · ${money(price)}` : 'Apply (free)') : 'Nothing to install'}</button>
          </div>
          ${dirty && price > this.app.career.s.cash ? `<div class="down" style="font-size:12px;margin-top:4px">Not enough cash (${money(this.app.career.s.cash)})</div>` : ''}
        </div>`;
    }
    const b = this.sideEl.querySelector('.body'); if (b) b.scrollTop = scroll;
    if (this.tab === 'dyno' && this.view === 'workshop') this.drawDyno();
  }

  // ----- workshop tabs -----
  tabHTML(tab) {
    const P = this.pending, I = this.cfg, car = this.carDef;
    const opt = (path, v, name, desc, price, extra = '') => {
      const cur = getP(P, path), inst = getP(I, path);
      const on = JSON.stringify(cur) === JSON.stringify(v), installed = JSON.stringify(inst) === JSON.stringify(v);
      return `<div class="opt ${on ? 'on' : ''}" data-path="${path}" data-v='${esc(JSON.stringify(v))}'${extra}><div><div class="n">${esc(name)}</div>${desc ? `<div class="d">${esc(desc)}</div>` : ''}</div><div class="p ${installed ? 'own' : ''}">${installed ? 'Installed' : price}</div></div>`;
    };
    const slider = (path, label, min, max, step, f, disabled) => {
      const v = getP(P, path);
      return `<div class="slider"><div class="l"><span>${label}</span><b data-out="${path}">${f(v)}</b></div><input type="range" data-path="${path}" data-fmt="${esc(path)}" min="${min}" max="${max}" step="${step}" value="${v}" ${disabled ? 'disabled' : ''}></div>`;
    };
    this.fmts = {};
    const reg = (path, f) => { this.fmts[path] = f; return f; };
    const note = t => `<div class="mut" style="font-size:12px;margin:6px 0">${t}</div>`;
    const sec = t => `<div style="margin:14px 0 4px;font-weight:800;letter-spacing:1px;font-size:12px;color:var(--acc2)">${t}</div>`;
    switch (tab) {
      case 'engine': {
        let s = note(`${esc(ENGINES[P.engine].name)} · redline ${Math.round(computeSpec(car, P).engine.redline)} rpm. Each level changes the torque curve, rev limit, boost tolerance or cooling used by the physics.`);
        for (const k of ENGINE_PART_KEYS) {
          const d = ENGINE_PARTS[k], cur = P.parts[k], inst = I.parts[k];
          s += `<div class="part"><div class="row" style="justify-content:space-between"><b>${esc(d.name)}</b><span class="levels" style="width:90px">${[1, 2, 3].map(l => `<span class="${cur >= l ? 'f' : ''}"></span>`).join('')}</span></div>
            <div class="d mut">${esc(d.desc)}</div><div class="lv">${[0, 1, 2, 3].map(l => `<button class="btn sm ${cur === l ? 'on' : ''}" data-path="parts.${k}" data-v="${l}">${LEVEL_NAMES[l]}${inst === l ? ' ✓' : (l > inst ? ` ${money(d.price[l])}` : '')}</button>`).join('')}</div></div>`;
        }
        return s;
      }
      case 'swap': {
        let s = note('Swapping changes power, torque curve, rev range, weight and sound. Internal engine parts are engine-specific and reset to stock with a new engine.');
        for (const e of Object.values(ENGINES)) {
          const p = this.perf(car, { ...P, engine: e.id, parts: Object.fromEntries(ENGINE_PART_KEYS.map(k => [k, 0])) });
          s += opt('engine', e.id, e.name + (e.id === car.engine ? ' (original)' : ''), `${e.cyl} cyl · ${e.disp.toFixed(1)} L · ${Math.round(p.hp)} hp with current setup · ${e.mass} kg · redline ${e.redline}`, e.price ? money(e.price) : 'Free');
        }
        return s;
      }
      case 'boost': {
        const es = computeSpec(car, P).engine;
        let s = sec('FORCED INDUCTION');
        for (const [k, d] of Object.entries(INDUCTION)) s += opt('induction', k, d.name, d.desc || 'No boost, sharpest throttle response.', d.price ? money(d.price) : 'Free');
        if (P.induction !== 'none') {
          const max = INDUCTION[P.induction].maxBoost * [0.8, 0.9, 1, 1][P.parts.ecu];
          s += slider('boost', 'Boost pressure', 0.2, +max.toFixed(2), 0.05, reg('boost', v => v.toFixed(2) + ' bar'));
          s += note(`ECU (${LEVEL_NAMES[P.parts.ecu]}) allows up to ${max.toFixed(2)} bar. Safe boost for your pistons/rods: <b>${es.strength.toFixed(2)} bar</b>${P.boost > es.strength ? ' — <b class="down">above this the engine takes damage under load</b>' : ''}. Intercooler, injectors and fuel pump are in the Engine tab.`);
        }
        s += sec('NITROUS OXIDE');
        NITRO.forEach((n, i) => { s += opt('nitro', i, n.name, i ? `${n.capacity} s bottle · +${Math.round(n.boost * 100)}% torque` : 'No nitrous.', n.price ? money(n.price) : 'Free'); });
        return s;
      }
      case 'drive': {
        const gb = GEARBOX_LEVELS[P.trans.level];
        let s = sec('GEARBOX');
        GEARBOX_LEVELS.forEach((g, i) => { s += opt('trans.level', i, g.name, `Shift time ${Math.round(g.shift * 1000)} ms${g.custom ? ' · adjustable ratios' : ''}`, g.price ? money(g.price) : 'Stock'); });
        if (gb.custom) {
          s += sec('GEAR RATIOS');
          P.trans.ratios.forEach((r, i) => { s += slider(`trans.ratios.${i}`, `Gear ${i + 1}`, 0.45, 5.6, 0.01, reg(`trans.ratios.${i}`, v => v.toFixed(2))); });
          s += slider('trans.final', 'Final drive', 2.4, 5.8, 0.01, reg('trans.final', v => v.toFixed(2)));
        } else s += note('Install a Close-Ratio or Sequential gearbox to adjust individual ratios.');
        s += sec('CLUTCH');
        CLUTCH_LEVELS.forEach((c, i) => { s += opt('trans.clutch', i, c.name, `Holds ${Math.round(c.cap * 100)}% of stock torque`, c.price ? money(c.price) : 'Stock'); });
        s += sec('DIFFERENTIAL');
        for (const [k, d] of Object.entries(DIFFS)) s += opt('trans.diff', k, d.name, k === 'open' ? 'Smooth, but spins the inside wheel.' : k === 'lsd' ? 'Adjustable locking: traction and controllable slides.' : 'Both wheels always locked: great for drifting, understeers in tight turns.', d.price ? money(d.price) : 'Free');
        if (P.trans.diff === 'lsd') s += slider('trans.lsdLock', 'LSD lock', 0.1, 0.9, 0.05, reg('trans.lsdLock', v => Math.round(v * 100) + '%'));
        s += sec('WEIGHT REDUCTION');
        WEIGHT_LEVELS.forEach((w, i) => { s += opt('weight', i, w.name, i ? 'Lighter panels, seats and glass.' : '', w.price ? money(w.price) : 'Stock'); });
        s += note(`Drivetrain: <b>${car.drivetrain}</b> (fixed by the chassis).`);
        return s;
      }
      case 'susp': {
        const adj = SUSPENSION_LEVELS[P.susp.level].adjustable;
        let s = '';
        SUSPENSION_LEVELS.forEach((l, i) => { s += opt('susp.level', i, l.name, `Spring rate ×${l.kMul}${l.adjustable ? ' · fully adjustable' : ''}`, l.price ? money(l.price) : 'Stock'); });
        s += sec('ALIGNMENT & SETUP');
        if (!adj) s += note('Install Coilovers to adjust ride height, springs, dampers, anti-roll bars and alignment.');
        for (const [p, l, mn, mx, st, f] of SUSP_SLIDERS) s += slider(p, l, mn, mx, st, reg(p, f), !adj);
        return s;
      }
      case 'brakes': {
        let s = '';
        BRAKE_LEVELS.forEach((b, i) => { s += opt('brakes.level', i, b.name, `Torque ×${b.torque} · fade ${Math.round(b.fade * 100)}%`, b.price ? money(b.price) : 'Stock'); });
        s += sec('BRAKE SETUP');
        s += slider('brakes.pressure', 'Brake pressure', 0.7, 1.3, 0.01, reg('brakes.pressure', v => Math.round(v * 100) + '%'));
        s += slider('brakes.bias', 'Front bias', 0.45, 0.8, 0.01, reg('brakes.bias', v => Math.round(v * 100) + '% F'));
        return s;
      }
      case 'tyres': {
        let s = sec('COMPOUND');
        for (const [k, t] of Object.entries(TYRES)) s += opt('tyres', k, t.name, `Grip ×${t.mu} · wet ×${t.wetMul} · off-road ×${t.offMul} · wear ×${t.wear}`, t.price ? money(t.price) : 'Free');
        const maxW = P.visual.widebody ? 355 : Math.floor(car.body.wid * 150 / 5) * 5;
        s += sec('SIZE & PRESSURE');
        s += slider('tyreWidth', 'Tyre width', 165, maxW, 5, reg('tyreWidth', v => v + ' mm'));
        s += note(P.visual.widebody ? 'Widebody kit installed: up to 355 mm.' : `The stock arches fit up to ${maxW} mm. A widebody kit (Body Kit tab) allows 355 mm.`);
        s += slider('pressure', 'Tyre pressure', 1.6, 2.8, 0.05, reg('pressure', v => v.toFixed(2) + ' bar'));
        return s;
      }
      case 'rims': {
        if (usesAsset(car)) {
          let s = note('This car uses its factory-modelled wheels (rims, tyres, drilled discs and calipers are part of the 3D model), so rim style and diameter are fixed. Colours and track width can still be changed.');
          s += sec('FITMENT') + slider('rimOffset', 'Offset (track width)', -10, 30, 1, reg('rimOffset', v => (v > 0 ? '+' : '') + v + ' mm'));
          s += sec('COLOURS');
          s += `<div class="slider"><div class="l"><span>Rim colour</span><input type="color" data-path="visual.rimColor" value="${P.visual.rimColor}"></div></div>`;
          s += `<div class="slider"><div class="l"><span>Caliper colour</span><input type="color" data-path="visual.caliperColor" value="${P.visual.caliperColor}"></div></div>`;
          return s;
        }
        let s = sec('RIM STYLE');
        s += `<div class="grid" style="grid-template-columns:1fr 1fr;gap:6px">${VISUAL.rims.map(r => opt('visual.rims', r, r[0].toUpperCase() + r.slice(1), '', money(VISUAL_PRICES.rims))).join('')}</div>`;
        s += sec('SIZE & FITMENT');
        s += `<div class="lv">${RIM_SIZES.map(z => `<button class="btn sm ${P.rimSize === z ? 'on' : ''}" data-path="rimSize" data-v="${z}">${z}"</button>`).join('')}</div>`;
        s += slider('rimOffset', 'Offset (track width)', -10, 30, 1, reg('rimOffset', v => (v > 0 ? '+' : '') + v + ' mm'));
        s += sec('COLOURS');
        s += `<div class="slider"><div class="l"><span>Rim colour</span><input type="color" data-path="visual.rimColor" value="${P.visual.rimColor}"></div></div>`;
        s += `<div class="slider"><div class="l"><span>Caliper colour</span><input type="color" data-path="visual.caliperColor" value="${P.visual.caliperColor}"></div></div>`;
        return s;
      }
      case 'body': {
        if (usesAsset(car)) return note('This car keeps its factory bodywork and aerodynamics: it is a detailed 3D model, so bolt-on body kit parts cannot be fitted to it. Paint, finish, two-tone, glass, neon and plate are in the Paint tab.');
        const names = { frontBumper: 'Front bumper', rearBumper: 'Rear bumper', skirts: 'Side skirts', spoiler: 'Spoiler / wing', hood: 'Hood', mirrors: 'Mirrors', headlights: 'Headlights', taillights: 'Taillights' };
        let s = note('Splitters, diffusers and wings add real downforce (and drag) in the physics.');
        for (const k of Object.keys(names)) {
          s += sec(names[k].toUpperCase());
          s += `<div class="lv">${VISUAL[k].map((n, i) => `<button class="btn sm ${P.visual[k] === i ? 'on' : ''}" data-path="visual.${k}" data-v="${i}">${esc(n)}${I.visual[k] === i ? ' ✓' : (VISUAL_PRICES[k][i] ? ' ' + money(VISUAL_PRICES[k][i]) : '')}</button>`).join('')}</div>`;
        }
        s += sec('WIDEBODY');
        s += opt('visual.widebody', false, 'Stock arches', '', 'Free') + opt('visual.widebody', true, 'Widebody kit', 'Wider track and room for 355 mm tyres.', money(VISUAL_PRICES.widebody));
        return s;
      }
      case 'paint': {
        const V = P.visual;
        let s = sec('PAINT');
        s += `<div class="swatches">${PAINTS.map(c => `<i style="background:${c}" class="${V.paint.toLowerCase() === c ? 'on' : ''}" data-path="visual.paint" data-v='"${c}"'></i>`).join('')}</div>`;
        s += `<div class="slider"><div class="l"><span>Custom colour</span><input type="color" data-path="visual.paint" value="${V.paint}"></div></div>`;
        s += `<div class="lv">${VISUAL.finish.map(f => `<button class="btn sm ${V.finish === f ? 'on' : ''}" data-path="visual.finish" data-v='"${f}"'>${f}${VISUAL_PRICES.finish[f] && I.visual.finish !== f ? ' ' + money(VISUAL_PRICES.finish[f]) : ''}</button>`).join('')}</div>`;
        s += sec('LIVERY');
        const liveries = usesAsset(car) ? [0, 4] : VISUAL.livery.map((_, i) => i);
        if (usesAsset(car)) s += note('Two-tone colours the lower body panels of this model; painted graphics are not available for it.');
        s += `<div class="lv">${liveries.map(i => `<button class="btn sm ${V.livery === i ? 'on' : ''}" data-path="visual.livery" data-v="${i}">${esc(VISUAL.livery[i])}</button>`).join('')}</div>`;
        s += `<div class="slider"><div class="l"><span>Livery colour</span><input type="color" data-path="visual.liveryColor" value="${V.liveryColor}"></div></div>`;
        s += `<div class="slider"><div class="l"><span>Second colour</span><input type="color" data-path="visual.liveryColor2" value="${V.liveryColor2}"></div></div>`;
        if (!usesAsset(car)) s += `<div class="slider"><div class="l"><span>Race number</span><input type="number" min="1" max="99" data-path="visual.number" value="${V.number}" style="width:70px"></div></div>`;
        s += sec('GLASS, NEON & PLATE');
        s += slider('visual.tint', 'Window tint', 0, 0.95, 0.05, reg('visual.tint', v => Math.round(v * 100) + '%'));
        s += `<div class="lv"><button class="btn sm ${!V.neon ? 'on' : ''}" data-path="visual.neon" data-v="null">No neon</button>${['#00e5ff', '#ff2d55', '#7c4dff', '#76ff03', '#ffd400', '#ffffff'].map(c => `<button class="btn sm ${V.neon === c ? 'on' : ''}" data-path="visual.neon" data-v='"${c}"'><span style="color:${c}">●</span> Neon</button>`).join('')}</div>`;
        s += `<div class="slider"><div class="l"><span>Licence plate</span><input type="text" maxlength="8" data-path="visual.plate" value="${esc(V.plate)}" style="width:110px;text-transform:uppercase"></div></div>`;
        return s;
      }
      case 'dyno': {
        const a = this.perf(car, I), b = this.perf(car, P);
        return `${note('Wheel-free engine dyno: torque and power across the rev range. Cyan = installed, pink = preview.')}
          <canvas class="dyno" width="740" height="380" data-r="dyno"></canvas>
          <div class="compare"><div class="r"><span>Peak power</span><span>${Math.round(a.hp)} hp${this.dirty() ? ` → <b>${Math.round(b.hp)}</b>` : ''}</span></div><div class="r"><span>Peak torque</span><span>${Math.round(a.tq)} Nm${this.dirty() ? ` → <b>${Math.round(b.tq)}</b>` : ''}</span></div></div>
          <button class="btn" style="width:100%;margin-top:10px" data-a="dynorun">▶ Run dyno pull${this.app.audio.ready || true ? '' : ''}</button>`;
      }
      case 'service': {
        const g = this.curEntry(), dmg = g.damage || 0, cost = this.repairCost();
        return `${note('Body damage is saved with your car and reduces engine health when it is serious.')}
          <div class="compare"><div class="r"><span>Body damage</span><span>${Math.round(dmg * 100)}%</span></div><div class="r"><span>Odometer</span><span>${(g.km || 0).toFixed(1)} km</span></div></div>
          <button class="btn primary" style="width:100%;margin-top:10px" data-a="repair" ${dmg > 0.005 ? '' : 'disabled'}>${dmg > 0.005 ? `Full repair · ${money(cost)}` : 'No damage to repair'}</button>
          ${sec('TUNING')}
          <button class="btn" style="width:100%" data-a="resettune">Reset suspension, gearing and brake setup to default</button>
          ${note('Resetting only changes the preview; apply it with the button below (free).')}`;
      }
    }
    return '';
  }
  repairCost() { const g = this.curEntry(); return Math.round(250 + (g.damage || 0) * Math.max(8000, this.carDef.price * 0.12)); }

  dealerHTML() {
    const c = this.app.career.s;
    const cats = ['Owned', ...CATEGORY_ORDER];
    let list = '';
    const cars = this.dealerCat === 'Owned' ? CARS.filter(x => c.garage[x.id]) : CARS.filter(x => x.category === this.dealerCat);
    for (const car of cars) {
      const own = !!c.garage[car.id], locked = c.level < (car.unlockLevel || 1);
      const p = this.perf(car, own ? c.garage[car.id].cfg : this.stockCfg(car));
      list += `<div class="card ${this.dealerSel === car.id ? 'sel' : ''} ${locked && !own ? 'locked' : ''}" data-car="${car.id}" style="margin:6px 0;padding:10px 12px">
        <div class="row" style="justify-content:space-between"><h3 style="font-size:15px">${esc(car.name)}</h3><span class="tag ${piClass(p.pi)[0]}">${piClass(p.pi)} ${p.pi}</span></div>
        <div class="meta">${car.year} · ${car.drivetrain} · ${Math.round(p.hp)} hp · ${Math.round(p.mass)} kg${c.current === car.id ? ' · <b style="color:var(--acc2)">driving</b>' : ''}</div>
        <div class="price" style="font-size:15px;margin-top:4px">${own ? '<span class="up">Owned</span>' : (locked ? `🔒 Level ${car.unlockLevel}` : (car.price ? money(car.price) : 'Free'))}</div></div>`;
    }
    if (!cars.length) list = '<div class="mut">No cars here.</div>';
    let action = '<div class="mut" style="font-size:12px">Select a car to inspect it on the turntable.</div>';
    const sel = this.dealerSel && carById(this.dealerSel);
    if (sel) {
      const own = !!c.garage[sel.id], locked = c.level < (sel.unlockLevel || 1), n = Object.keys(c.garage).length;
      if (own) action = `<div class="row"><button class="btn primary" style="flex:1" data-a="select" ${c.current === sel.id ? 'disabled' : ''}>${c.current === sel.id ? 'Currently driving' : 'Drive this car'}</button>
        <button class="btn" data-a="sell" ${n <= 1 ? 'disabled title="You need at least one car"' : ''}>Sell · ${money(sel.price * 0.55)}</button></div>`;
      else if (locked) action = `<button class="btn" style="width:100%" disabled>Unlocks at level ${sel.unlockLevel} (you are ${c.level})</button>`;
      else action = `<button class="btn primary" style="width:100%" data-a="buy" ${c.cash < sel.price ? 'disabled' : ''}>${c.cash < sel.price ? `Need ${money(sel.price - c.cash)} more` : `Buy · ${money(sel.price)}`}</button>`;
    }
    return `<h2>Dealership</h2>
      <div class="cats">${cats.map(k => `<button class="btn ${this.dealerCat === k ? 'on' : ''}" data-cat="${k}">${k}</button>`).join('')}</div>
      <div class="body">${list}</div>
      <div style="border-top:1px solid var(--line);padding-top:10px;margin-top:8px">${action}</div>`;
  }
  stockCfg(car) { this.stockCfgs = this.stockCfgs || {}; return this.stockCfgs[car.id] || (this.stockCfgs[car.id] = defaultConfig(car)); }

  // ---------- UI events ----------
  onClick(e) {
    const t = e.target.closest('[data-a],[data-tab],[data-cat],[data-car],[data-path]');
    if (!t || t.disabled) return;
    if (t.dataset.tab) { this.tab = t.dataset.tab; this.focusForTab(); this.refreshSide(); return; }
    if (t.dataset.cat) { this.dealerCat = t.dataset.cat; this.refreshSide(); return; }
    if (t.dataset.car) { this.previewDealer(t.dataset.car); return; }
    if (t.dataset.path && t.dataset.v !== undefined && !t.matches('input')) {
      let v; try { v = JSON.parse(t.dataset.v); } catch (err) { v = t.dataset.v; }
      this.change(t.dataset.path, v, true); return;
    }
    const a = t.dataset.a; if (!a) return;
    const app = this.app, c = app.career;
    if (a.startsWith('mode:')) this.setMode(a.slice(5));
    else if (a === 'hood') this.toggleHood();
    else if (a === 'doors') this.toggleDoors();
    else if (a === 'trunk') { this.model.trunkTarget = this.model.trunkTarget ? 0 : 1; this.app.audio.click(); this.refreshBottom(); }
    else if (a === 'lights') this.toggleLights();
    else if (a === 'engine') { if (this.eng.on) this.stopEngine(); else this.startEngine(); }
    else if (a === 'revert') { this.pending = clone(this.cfg); this.loadCar(this.carDef, this.pending, { damage: this.curEntry().damage }); this.refreshAll(); }
    else if (a === 'install') this.install();
    else if (a === 'repair') {
      const cost = this.repairCost();
      if (cost > c.s.cash) { this.toast('Not enough cash', 'warn'); return; }
      const req = c.repairCar();
      this.startInstall('Repairing body and mechanicals…', 'body', 2.2, async () => {
        const r = await req;
        if (!r.ok) { this.toast(reasonText(r.reason), 'warn'); this.refreshAll(); return; }
        app.audio.cash(); this.loadCar(this.carDef, this.pending, { damage: 0 }); this.toast(r.queued ? 'Car repaired (will sync when online)' : 'Car fully repaired', 'gold'); this.refreshAll();
      });
    }
    else if (a === 'resettune') {
      const d = defaultConfig(this.carDef);
      Object.assign(this.pending.susp, { rideHeight: d.susp.rideHeight, springF: 1, springR: 1, damper: d.susp.damper, arb: d.susp.arb, camberF: d.susp.camberF, camberR: d.susp.camberR, toeF: d.susp.toeF, toeR: d.susp.toeR, caster: d.susp.caster });
      this.pending.trans.ratios = d.trans.ratios.slice(); this.pending.trans.final = d.trans.final; this.pending.trans.lsdLock = d.trans.lsdLock;
      this.pending.brakes.pressure = 1; this.pending.brakes.bias = d.brakes.bias; this.pending.pressure = 2.2;
      this.afterChange(false); this.refreshSide();
    }
    else if (a === 'dynorun') this.runDyno();
    else if (a === 'test') this.testDrive();
    else if (a === 'drive') { const at = this.spawnPoint(); app.startDrive(at); }
    else if (a === 'menu') app.toMenu();
    else if (a === 'dealer') { this.view = 'dealer'; this.dealerSel = null; this.dealerCat = this.carDef.category; this.stopEngine(); this.focus = null; this.refreshAll(); }
    else if (a === 'workshop') { this.view = 'workshop'; this.loadCurrent(true); this.turn = 0; this.refreshAll(); }
    else if (a === 'buy') {
      const id = this.dealerSel, car = carById(id);
      t.disabled = true;
      c.buyCar(id).then(r => {
        if (r.ok) { app.audio.cash(); this.toast(`Bought the ${esc(car.name)}!${r.queued ? ' (will sync when online)' : ''}`, 'gold'); this.pending = null; this.loadCurrent(false); this.dealerSel = id; }
        else this.toast(reasonText(r.reason), 'warn');
        this.refreshAll();
      });
    }
    else if (a === 'select') { c.select(this.dealerSel).then(() => { this.pending = null; this.loadCurrent(false); this.dealerSel = c.s.current; this.toast(`Now driving the ${esc(this.carDef.name)}`); this.refreshAll(); }); }
    else if (a === 'sell') {
      const id = this.dealerSel, car = carById(id);
      if (!confirm(`Sell the ${car.name} for ${money(car.price * 0.55)}? All its upgrades go with it.`)) return;
      t.disabled = true;
      c.sellCar(id).then(r => {
        if (r.ok) { app.audio.cash(); this.toast(`Sold for ${money(r.value)}`, 'gold'); this.dealerSel = null; this.pending = null; this.loadCurrent(false); }
        else this.toast(reasonText(r.reason), 'warn');
        this.refreshAll();
      });
    }
  }
  onInput(e, committed) {
    const t = e.target; if (!t.dataset || !t.dataset.path || !t.matches('input')) return;
    const path = t.dataset.path;
    let v;
    if (t.type === 'range' || t.type === 'number') { v = parseFloat(t.value); if (!Number.isFinite(v)) return; if (t.type === 'number') v = Math.max(1, Math.min(99, Math.round(v))); }
    else if (t.type === 'text') v = t.value.toUpperCase().replace(/[^A-Z0-9 -]/g, '').slice(0, 8) || 'SL';
    else v = t.value;
    if (t.type === 'range') { const out = this.sideEl.querySelector(`[data-out="${path}"]`); const f = this.fmts && this.fmts[path]; if (out && f) out.textContent = f(v); }
    if (t.type === 'text' && !committed) return; // plate: apply on change (blur/enter)
    this.change(path, v, false, t.type === 'range' && !committed);
  }
  change(path, v, rerender, live) {
    const P = this.pending;
    setP(P, path, v);
    // dependent rules
    if (path === 'engine') { for (const k of ENGINE_PART_KEYS) P.parts[k] = path === 'engine' && v === this.cfg.engine ? this.cfg.parts[k] : 0; }
    if (path === 'induction') { if (v === 'none') P.boost = 0; else { const max = INDUCTION[v].maxBoost * [0.8, 0.9, 1, 1][P.parts.ecu]; P.boost = Math.min(max, Math.max(0.5, P.boost || 0.7)); } }
    if (path === 'parts.ecu' && P.induction !== 'none') P.boost = Math.min(P.boost, INDUCTION[P.induction].maxBoost * [0.8, 0.9, 1, 1][v]);
    if (path === 'visual.widebody' && !v) P.tyreWidth = Math.min(P.tyreWidth, Math.floor(this.carDef.body.wid * 150 / 5) * 5);
    if (path === 'trans.diff') P.trans.lsdLock = DIFFS[v].lock || 0.45;
    const visualPath = path.startsWith('visual') || path === 'rimSize' || path === 'rimOffset' || path === 'induction' || path === 'nitro' || path === 'parts.intercooler' || path === 'engine' || path === 'tyreWidth' || path === 'susp.rideHeight' || path === 'susp.level' || path.startsWith('parts.exhaust');
    this.afterChange(visualPath, live);
    if (rerender) this.refreshSide();
  }
  afterChange(rebuild, live) {
    if (rebuild) {
      clearTimeout(this.rebuildT);
      this.rebuildT = setTimeout(() => { if (this.active && this.view === 'workshop') this.loadCar(this.carDef, this.pending, { damage: this.curEntry().damage }); }, live ? 160 : 30);
    }
    this.refreshLeft(); this.refreshBottom();
    // update the install bar without re-rendering the tab (keeps slider drags smooth)
    if (live && this.sideEl) {
      const btn = this.sideEl.querySelector('[data-a="install"]'), rv = this.sideEl.querySelector('[data-a="revert"]');
      const price = upgradePrice(this.carDef, this.cfg, this.pending), dirty = this.dirty();
      if (btn) { btn.disabled = !dirty; btn.textContent = dirty ? (price > 0 ? `Install · ${money(price)}` : 'Apply (free)') : 'Nothing to install'; }
      if (rv) rv.disabled = !dirty;
    } else if (!live) this.refreshSide();
    if (this.tab === 'dyno') this.drawDyno();
  }
  focusForTab() {
    if (this.mode !== 'orbit') return;
    const m = this.model;
    if (ENGINE_TABS.has(this.tab)) { this.focus = this.focusShot('engine'); m.hoodTarget = 1; }
    else if (WHEEL_TABS.has(this.tab)) { this.focus = this.focusShot('wheel'); m.hoodTarget = 0; }
    else if (this.tab === 'drive') { this.focus = this.focusShot('rear'); m.hoodTarget = 0; }
    else { this.focus = null; m.hoodTarget = 0; }
    this.refreshBottom();
    // a drag gives the camera back to the player
    clearTimeout(this.focusT);
    const release = () => { if (this.userOrbit) { this.focus = null; this.userOrbit = false; } else this.focusT = setTimeout(release, 200); };
    this.userOrbit = false; this.focusT = setTimeout(release, 200);
  }

  describeChanges(a, b) {
    const out = [], car = this.carDef;
    if (a.engine !== b.engine) out.push(`Engine swap: ${ENGINES[a.engine].name} → ${ENGINES[b.engine].name}`);
    for (const k of ENGINE_PART_KEYS) if (a.parts[k] !== b.parts[k] && a.engine === b.engine) out.push(`${ENGINE_PARTS[k].name}: ${LEVEL_NAMES[a.parts[k]]} → ${LEVEL_NAMES[b.parts[k]]}`);
    if (a.induction !== b.induction) out.push(`Induction: ${INDUCTION[a.induction].name} → ${INDUCTION[b.induction].name}`);
    if (Math.abs(a.boost - b.boost) > 1e-6 && b.induction !== 'none') out.push(`Boost: ${b.boost.toFixed(2)} bar`);
    if (a.nitro !== b.nitro) out.push(`Nitrous: ${NITRO[b.nitro].name}`);
    if (a.tyres !== b.tyres) out.push(`Tyres: ${TYRES[b.tyres].name}`);
    if (a.tyreWidth !== b.tyreWidth) out.push(`Tyre width: ${b.tyreWidth} mm`);
    if (a.pressure !== b.pressure) out.push(`Tyre pressure: ${b.pressure.toFixed(2)} bar`);
    if (a.rimSize !== b.rimSize || a.visual.rims !== b.visual.rims) out.push(`Rims: ${b.visual.rims} ${b.rimSize}"`);
    if (a.rimOffset !== b.rimOffset) out.push(`Rim offset ${b.rimOffset} mm`);
    if (a.susp.level !== b.susp.level) out.push(`Suspension: ${SUSPENSION_LEVELS[b.susp.level].name}`);
    else if (JSON.stringify(a.susp) !== JSON.stringify(b.susp)) out.push('Suspension setup');
    if (a.trans.level !== b.trans.level) out.push(`Gearbox: ${GEARBOX_LEVELS[b.trans.level].name}`);
    if (JSON.stringify(a.trans.ratios) !== JSON.stringify(b.trans.ratios) || a.trans.final !== b.trans.final) out.push('Gear ratios');
    if (a.trans.clutch !== b.trans.clutch) out.push(`Clutch: ${CLUTCH_LEVELS[b.trans.clutch].name}`);
    if (a.trans.diff !== b.trans.diff) out.push(`Differential: ${DIFFS[b.trans.diff].name}`);
    else if (a.trans.lsdLock !== b.trans.lsdLock) out.push(`LSD lock ${Math.round(b.trans.lsdLock * 100)}%`);
    if (a.brakes.level !== b.brakes.level) out.push(`Brakes: ${BRAKE_LEVELS[b.brakes.level].name}`);
    else if (a.brakes.pressure !== b.brakes.pressure || a.brakes.bias !== b.brakes.bias) out.push('Brake setup');
    if (a.weight !== b.weight) out.push(`Weight reduction: ${WEIGHT_LEVELS[b.weight].name}`);
    const vis = Object.keys(b.visual).filter(k => JSON.stringify(a.visual[k]) !== JSON.stringify(b.visual[k]) && k !== 'rims');
    if (vis.length) out.push('Visual: ' + vis.map(k => ({ paint: 'paint', finish: 'finish', liveryColor: 'livery colour', liveryColor2: 'livery colour 2', rimColor: 'rim colour', caliperColor: 'calipers', frontBumper: 'front bumper', rearBumper: 'rear bumper' }[k] || k)).join(', '));
    void car;
    return out;
  }
  install() {
    if (this.inst) return;
    const c = this.app.career, a = this.cfg, b = this.pending;
    const price = upgradePrice(this.carDef, a, b);
    if (price > c.s.cash) { this.toast(`Not enough cash: ${money(price)} needed`, 'warn'); return; }
    const changes = this.describeChanges(a, b);
    const engineWork = a.engine !== b.engine || a.induction !== b.induction || a.nitro !== b.nitro || ENGINE_PART_KEYS.some(k => a.parts[k] !== b.parts[k]);
    const wheelWork = a.tyres !== b.tyres || a.rimSize !== b.rimSize || a.visual.rims !== b.visual.rims || a.susp.level !== b.susp.level || a.brakes.level !== b.brakes.level || a.tyreWidth !== b.tyreWidth;
    const focus = engineWork ? 'engine' : wheelWork ? 'wheel' : (a.trans.level !== b.trans.level || a.trans.diff !== b.trans.diff || a.trans.clutch !== b.trans.clutch) ? 'rear' : 'body';
    const dur = price === 0 ? 0.8 : Math.min(5, 1.4 + changes.length * 0.45 + (a.engine !== b.engine ? 1.5 : 0));
    const label = price === 0 ? 'Applying setup…' : (changes.length === 1 ? `Installing: ${changes[0]}` : `Installing ${changes.length} changes…`);
    // the purchase runs (server-validated when signed in) while the install animation plays
    const req = c.installUpgrade(clone(b));
    this.startInstall(label, focus, dur, async () => {
      const r = await req;
      if (!r.ok) { this.toast(reasonText(r.reason), 'warn'); this.cfg = c.cfg; this.loadCar(this.carDef, this.pending, { damage: this.curEntry().damage }); this.refreshAll(); return; }
      this.cfg = c.cfg; this.pending = clone(this.cfg);
      this.loadCar(this.carDef, this.pending, { damage: this.curEntry().damage });
      if (price) this.app.audio.cash();
      const p = this.perf(this.carDef, this.cfg);
      this.toast(`${price ? `Installed for ${money(price)}` : 'Setup applied'} · ${Math.round(p.hp)} hp · <span class="tag ${piClass(p.pi)[0]}">${piClass(p.pi)} ${p.pi}</span>`, 'gold');
      this.refreshAll();
    });
  }
  startInstall(label, focus, dur, done) {
    const m = this.model;
    if (this.mode !== 'orbit') { if (this.mode === 'cockpit') { this.mode = 'orbit'; } else this.mode = 'orbit'; }
    this.inst = { t: 0, dur, done, focus, hoodWas: m.hoodTarget, tick: 0 };
    if (focus === 'engine') m.hoodTarget = 1;
    if (focus === 'wheel') this.liftCar = true;
    this.focus = this.focusShot(focus);
    this.plabel.textContent = label; this.progEl.classList.remove('hidden'); this.pbar.style.width = '0%';
    this.el.querySelectorAll('.side button, .bottombar button').forEach(b => { b.dataset.was = b.disabled ? '1' : ''; b.disabled = true; });
  }
  updateInstall(dt) {
    const s = this.inst; s.t += dt; s.tick -= dt;
    const k = Math.min(1, s.t / s.dur);
    this.pbar.style.width = (k * 100).toFixed(1) + '%';
    // workshop sounds: ratchet clicks and the odd clunk
    if (s.tick <= 0) { s.tick = 0.09 + Math.random() * 0.25; if (Math.random() < 0.75) { this.app.audio.click(); } else this.app.audio.shiftClunk(); }
    // car rises on the turntable lift for wheel work
    const lift = s.focus === 'wheel' ? Math.sin(Math.min(1, k * 1.2) * Math.PI) * 0.12 : 0;
    this.model.group.position.y = TT_TOP + this.spec.cgHeight + lift;
    if (s.t >= s.dur) {
      this.inst = null; this.progEl.classList.add('hidden'); this.model.group.position.y = TT_TOP + this.spec.cgHeight;
      this.model.hoodTarget = ENGINE_TABS.has(this.tab) ? 1 : s.hoodWas;
      this.app.audio.ding(3);
      this.el.querySelectorAll('.side button, .bottombar button').forEach(b => { b.disabled = b.dataset.was === '1'; });
      s.done();
      setTimeout(() => { if (!this.inst) this.focus = null; }, 900);
    }
  }

  // ---------- dyno ----------
  drawDyno(sweep) {
    const cv = this.sideEl && this.sideEl.querySelector('canvas.dyno'); if (!cv) return;
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, pad = { l: 46, r: 46, t: 16, b: 34 };
    const a = powerCurve(this.perf(this.carDef, this.cfg).spec, 60), b = this.dirty() ? powerCurve(this.perf(this.carDef, this.pending).spec, 60) : null;
    const all = b ? a.concat(b) : a;
    const maxR = Math.max(...all.map(p => p.rpm)), maxHp = Math.max(...all.map(p => p.hp)) * 1.12, maxTq = Math.max(...all.map(p => p.tq)) * 1.12;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1; g.font = '16px Arial'; g.fillStyle = '#8b9bb0';
    for (let r = 1000; r <= maxR; r += 1000) { const x = pad.l + (r / maxR) * (W - pad.l - pad.r); g.beginPath(); g.moveTo(x, pad.t); g.lineTo(x, H - pad.b); g.stroke(); g.fillText(String(r / 1000), x - 4, H - 10); }
    for (let i = 0; i <= 4; i++) { const y = pad.t + i / 4 * (H - pad.t - pad.b); g.beginPath(); g.moveTo(pad.l, y); g.lineTo(W - pad.r, y); g.stroke(); g.fillText(String(Math.round(maxHp * (1 - i / 4))), 4, y + 5); g.fillText(String(Math.round(maxTq * (1 - i / 4))), W - pad.r + 6, y + 5); }
    g.fillText('hp', 8, H - 10); g.fillText('Nm', W - 34, H - 10); g.fillText('rpm ×1000', W / 2 - 40, H - 10 + 0);
    const X = r => pad.l + (r / maxR) * (W - pad.l - pad.r), Yh = v => H - pad.b - v / maxHp * (H - pad.t - pad.b), Yt = v => H - pad.b - v / maxTq * (H - pad.t - pad.b);
    const line = (pts, f, col, dash, upto) => { g.strokeStyle = col; g.lineWidth = 3; g.setLineDash(dash ? [8, 6] : []); g.beginPath(); let first = true; for (const p of pts) { if (upto !== undefined && p.rpm > upto) break; const x = X(p.rpm), y = f(p); if (first) g.moveTo(x, y); else g.lineTo(x, y); first = false; } g.stroke(); g.setLineDash([]); };
    line(a, p => Yh(p.hp), '#00e5ff', false, sweep); line(a, p => Yt(p.tq), '#00e5ff', true, sweep);
    if (b) { line(b, p => Yh(p.hp), '#ff2d55', false, sweep); line(b, p => Yt(p.tq), '#ff2d55', true, sweep); }
    if (sweep !== undefined) { g.strokeStyle = '#ffd400'; g.lineWidth = 2; g.beginPath(); g.moveTo(X(sweep), pad.t); g.lineTo(X(sweep), H - pad.b); g.stroke(); }
    g.fillStyle = '#e8eef6'; g.font = 'bold 15px Arial'; g.fillText('— power   - - torque', pad.l + 8, pad.t + 16);
  }
  runDyno() {
    if (this.dyno) return;
    this.app.audio.init();
    if (!this.eng.on) this.startEngine();
    const es = this.spec.engine;
    this.dyno = { t: 0, dur: 4.5, running: true, from: es.idle * 1.2, to: es.redline };
    this.focus = this.focusShot('engine');
  }
  updateDyno(dt) {
    const d = this.dyno; d.t += dt;
    const k = Math.min(1, d.t / d.dur);
    this.eng.rpm = d.from + (d.to - d.from) * k;
    this.eng.boost += (steadyBoost(this.spec.engine, this.eng.rpm) - this.eng.boost) * Math.min(1, dt * 4);
    this.drawDyno(this.eng.rpm);
    if (k >= 1) {
      d.running = false; this.dyno = null; this.eng.lastThr = 1; this.eng.rpm = this.spec.engine.redline * 0.95; this.drawDyno();
      const p = this.perf(this.carDef, this.dirty() ? this.pending : this.cfg);
      this.toast(`Dyno: ${Math.round(p.hp)} hp · ${Math.round(p.tq)} Nm`, 'gold');
      setTimeout(() => { if (!this.inst) this.focus = null; }, 800);
    }
  }

  // ---------- driving out ----------
  spawnPoint() { const g = this.app.worldView.garageHQ; return g ? { x: g.x, z: g.z - 2, heading: 0 } : null; }
  testDrive() {
    const cfg = this.dirty() ? clone(this.pending) : null;
    this.app.startDrive(this.spawnPoint(), { testCfg: cfg });
    this.app.hud.toast(cfg ? 'TEST DRIVE with preview parts: drive back to the garage (F) to buy them' : 'Test drive: drive back to the garage (F) when you are done', 'gold');
  }

  // ---------- dealership ----------
  previewDealer(id) {
    this.dealerSel = id; const car = carById(id), c = this.app.career.s;
    this.dealerCfg = c.garage[id] ? c.garage[id].cfg : this.stockCfg(car);
    this.loadCar(car, this.dealerCfg, { damage: c.garage[id] ? c.garage[id].damage : 0 });
    this.refreshLeft(); this.refreshSide();
  }
}
