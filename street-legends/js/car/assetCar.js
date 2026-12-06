// Vehicles built from real 3D assets (glTF). The asset is re-rigged for the game:
//  * wheels: tyre + rim + brake disc spin, calipers stay put, everything steers and follows
//    the physics suspension; a modelled coilover (spring + damper) compresses with it
//  * doors, front clam (hood) and rear clam (trunk) open on hinges, steering wheel turns on
//    its column, pedals follow throttle / brake, the engine bay holds a detailed engine
//    that rocks with torque, lights / brake lights / dashboard display are live
//  * paint, finish, two-tone, rims, calipers, tint, plate and neon follow the car config
//  * three levels of detail per part (LOD0 full, LOD1, LOD2) switched by camera distance
// Geometry is shared between instances; a part is copied only when it gets dented.
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/addons/libs/meshopt_decoder.module.js';
import { buildEngineBay, updateEngineBay } from './engineBay.js';

// rig description per asset (names are glTF node names; coordinates are in the asset's
// own space after turning it to face -Z like every car in the game)
export const ASSETS = {
  aurora: {
    files: ['lod0.glb', 'lod1.glb', 'lod2.glb'].map(f => new URL('../../models/cars/aurora/' + f, import.meta.url).href),
    lodDist: [0, 22, 70],
    wheels: ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'], // physics order FL, FR, RL, RR
    doors: { left: 'BodyDoorLColor1', right: 'BodyDoorRColor1' },
    hood: 'BodyHood', hoodHinge: 'rear',        // clamshell hinged at the windscreen: the front edge lifts
    trunk: 'BodyRearPanelsColor1',              // rear clam, hinged at the roof
    steering: ['InteriorSteeringCylinder', 'InteriorSteeringHandleL', 'InteriorSteeringHandleR'],
    steeringBase: 'InteriorSteeringBase',
    pedals: { throttle: ['InteriorPedalAccel', 'InteriorPedalAccelArm'], brake: ['InteriorPedalBrake', 'InteriorPedalBrakeArm'] },
    hideNodes: ['Engine'],                      // 60-triangle placeholder: replaced by the detailed engine bay
    paint: 'Paint 1 Carmine', paint2: 'Paint 2 Carmine',
    glass: 'Glass', rim: 'Rim2', rimDark: 'Rim1', caliper: 'Brake', head: 'Headlight', tail: 'Brakelight', signal: 'Signallight',
    dash: 'Dashboard', plate: 'License',
    eye: [0, 0.89, 0.3],                       // driver's eye (central seat), asset space
  },
};

const cache = new Map();   // id -> { parts, ready }
let loader = null;
const FLIP = new THREE.Matrix4().makeRotationY(Math.PI); // asset faces +Z, the game faces -Z

function bake(obj, flip = true) {
  const g = obj.geometry.clone();
  // quantized attributes (EXT_meshopt / KHR_mesh_quantization) -> float before transforming
  for (const k of Object.keys(g.attributes)) {
    const a = g.attributes[k];
    if (!(a.array instanceof Float32Array) || a.isInterleavedBufferAttribute) {
      const out = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent ? a.getComponent(i, c) : [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)][c];
      g.setAttribute(k, new THREE.BufferAttribute(out, a.itemSize));
    }
  }
  const m = obj.matrixWorld.clone(); if (flip) m.premultiply(FLIP);
  g.applyMatrix4(m); g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}
/** key that is stable across LOD files: names up the hierarchy, unnamed nodes by order */
function partKey(o) {
  const path = []; let n = o;
  while (n && n.parent) {
    let name = n.name;
    if (!name || /^(mesh|Mesh|node)_?\d*$/.test(name)) { const sib = n.parent.children.filter(c => !c.name || /^(mesh|Mesh|node)_?\d*$/.test(c.name)); name = '#' + sib.indexOf(n); }
    path.unshift(name); n = n.parent;
  }
  return path.join('/');
}
function nodeNameOf(o) { let n = o; while (n && (!n.name || /^(mesh|Mesh|node)_?\d*$/.test(n.name))) n = n.parent; return n ? n.name : ''; }
function ancestors(o) { const out = []; let n = o; while (n) { if (n.name) out.push(n.name); n = n.parent; } return out; }

/** Load and pre-process all vehicle assets. Returns per-id status (true / error message). */
export async function preloadVehicleAssets(ids = Object.keys(ASSETS), onProgress) {
  loader = loader || new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const status = {};
  for (const id of ids) {
    const A = ASSETS[id];
    try {
      const scenes = [];
      for (const f of A.files) { const gl = await loader.loadAsync(f); gl.scene.updateMatrixWorld(true); scenes.push(gl.scene); onProgress && onProgress(id, f); }
      const parts = new Map();
      scenes[0].traverse(o => {
        if (!o.isMesh) return;
        parts.set(partKey(o), { key: partKey(o), node: nodeNameOf(o), anc: ancestors(o), material: o.material, geos: [bake(o)] });
      });
      scenes.forEach((sc, level) => { if (level === 0) return; sc.traverse(o => { if (!o.isMesh) return; const p = parts.get(partKey(o)); if (p) p.geos[level] = bake(o); }); });
      // overall measurements (asset space, facing -Z, ground at y = 0)
      const box = new THREE.Box3(); for (const p of parts.values()) box.union(p.geos[0].boundingBox);
      cache.set(id, { parts: [...parts.values()], box });
      status[id] = true;
    } catch (e) { console.warn('vehicle asset', id, 'failed to load:', e); status[id] = e.message || String(e); }
  }
  return status;
}
export const assetReady = id => cache.has(id);

const tmpV = new THREE.Vector3();
function boxOf(parts) { const b = new THREE.Box3(); for (const p of parts) b.union(p.geos[0].boundingBox); return b; }

/** coilover: helical spring around a damper body; `update(len)` stretches it */
export function makeCoilover(radius = 0.055, turns = 7) {
  const g = new THREE.Group();
  const pts = []; for (let i = 0; i <= turns * 24; i++) { const a = i / 24 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * radius, i / (turns * 24), Math.sin(a) * radius)); }
  const spring = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 24, radius * 0.14, 6, false), new THREE.MeshStandardMaterial({ color: 0xd32f2f, metalness: 0.5, roughness: 0.35 }));
  const body = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.45, radius * 0.45, 1, 14).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 0.9, roughness: 0.25 }));
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, 1, 10).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0xeeeeee, metalness: 1, roughness: 0.1 }));
  const perch = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.25, radius * 1.25, 0.012, 20), new THREE.MeshStandardMaterial({ color: 0x1565c0, metalness: 0.7, roughness: 0.3 }));
  g.add(spring, body, rod, perch);
  g.userData.update = (len) => { spring.scale.y = len; body.scale.y = len * 0.55; rod.position.y = len * 0.5; rod.scale.y = len * 0.5; perch.position.y = 0.01; };
  g.userData.update(0.3);
  return g;
}

function plateCanvas(text, w = 256, h = 64) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = '#f2f2ea'; g.fillRect(0, 0, w, h); g.strokeStyle = '#222'; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6);
  g.fillStyle = '#1a3a8a'; g.fillRect(6, 6, 22, h - 12);
  g.fillStyle = '#111'; g.font = `bold ${Math.round(h * 0.62)}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2 + 10, h / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class AssetCarModel {
  constructor(def, cfg, spec, opts = {}) {
    this.def = def; this.cfg = cfg; this.spec = spec; this.opts = opts; this.A = ASSETS[def.asset];
    this.group = new THREE.Group(); this.group.name = 'car:' + def.id;
    this.hoodOpen = 0; this.hoodTarget = 0; this.doorOpen = 0; this.doorTarget = 0; this.trunkOpen = 0; this.trunkTarget = 0;
    this.lightsOn = false; this.dmgMarks = []; this.disposeList = []; this.t = 0;
    this.build();
  }
  build() {
    const A = this.A, C = cache.get(this.def.asset), cfg = this.cfg, v = cfg.visual, spec = this.spec;
    const parts = C.parts;
    // origin = centre of gravity: ground at -cgHeight, front axle at -a (physics convention)
    const wheelParts = A.wheels.map(n => parts.filter(p => p.anc.includes(n)));
    const wheelCentre = wheelParts.map(ps => { const tyre = ps.find(p => /^#/.test(p.key.split('/').pop())) || ps[0]; return tyre.geos[0].boundingBox.getCenter(new THREE.Vector3()); });
    this.tyreR = (wheelParts[0].reduce((m, p) => Math.max(m, p.geos[0].boundingBox.max.y), 0)) / 2;
    const frontAxleZ = (wheelCentre[0].z + wheelCentre[1].z) / 2;
    const a = spec.wheelbase * (1 - spec.frontBias);
    const off = new THREE.Vector3(0, -spec.cgHeight, -a - frontAxleZ);
    this.off = off;
    const body = new THREE.Group(); body.position.copy(off); this.group.add(body); this.body = body;
    this.len = C.box.max.z - C.box.min.z; this.zF = C.box.min.z + off.z; this.H = C.box.max.y; this.W = C.box.max.x - C.box.min.x; this.cg = spec.cgHeight;

    // ---- materials (cloned per car so each can have its own paint) ----
    const matMap = new Map();
    const mat = (orig) => {
      if (!orig) return orig;
      if (matMap.has(orig)) return matMap.get(orig);
      let m = orig.clone();
      const n = orig.name;
      if (n === A.glass) m = new THREE.MeshPhysicalMaterial({ color: 0x0b0e12, metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.35 + (v.tint || 0) * 0.55, clearcoat: 1, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
      if (n === A.paint || (n === A.paint2 && v.livery === 4)) {
        m.color.set(n === A.paint ? v.paint : v.liveryColor2);
        const f = v.finish;
        m.metalness = f === 'chrome' ? 1 : f === 'metallic' || f === 'pearl' ? 0.6 : 0.05;
        m.roughness = f === 'matte' ? 0.62 : f === 'chrome' ? 0.04 : 0.22;
        m.clearcoat = f === 'matte' ? 0 : 1; m.clearcoatRoughness = 0.04;
        if (f === 'pearl') { m.iridescence = 0.7; m.iridescenceIOR = 1.25; m.iridescenceThicknessMinimum = 300; m.iridescenceThicknessMaximum = 800; } else m.iridescence = 0;
        if (f === 'chrome') m.color.lerp(new THREE.Color(0xffffff), 0.6);
      }
      if (n === A.rim) { m.color.set(v.rimColor); m.metalness = 1; m.roughness = 0.12; }
      if (n === A.caliper) { m.color.set(v.caliperColor); m.emissiveIntensity = 0.5; }
      if (n === A.head) { this.headMat = m; }
      if (n === A.tail) { this.tailMat = m; }
      if (n === A.signal) { this.revMat = m; }
      if (n === A.dash) { this.dashMat = m; }
      if (n === A.plate) { const t = plateCanvas(v.plate || 'SL'); this.disposeList.push(t); m.map = t; m.needsUpdate = true; }
      matMap.set(orig, m); this.disposeList.push(m);
      return m;
    };
    this.mats = { tail: null, head: null, rev: null };

    // ---- per-part LOD meshes ----
    const mkPart = (p, parent, offset) => {
      const lod = new THREE.LOD(); lod.name = p.key;
      const material = mat(p.material);
      p.geos.forEach((geo, k) => {
        const mesh = geo ? new THREE.Mesh(geo, material) : new THREE.Object3D();
        if (geo) { mesh.castShadow = k < 2; mesh.receiveShadow = k === 0; }
        if (offset) mesh.position.copy(offset).negate();
        lod.addLevel(mesh, A.lodDist[k] || 0);
      });
      if (p.geos.length < 3) lod.addLevel(new THREE.Object3D(), A.lodDist[2]);
      lod.userData.part = p; parent.add(lod); return lod;
    };
    const used = new Set();
    const groupOf = (names) => parts.filter(p => !used.has(p) && names.some(n => p.anc.includes(n)));
    const pivot = (name, partsList, hinge) => {
      const pv = new THREE.Group(); pv.name = name; pv.position.copy(hinge); body.add(pv);
      for (const p of partsList) { used.add(p); mkPart(p, pv, hinge); }
      return pv;
    };
    for (const p of parts) if (A.hideNodes.some(n => p.anc.includes(n))) used.add(p);

    // doors (hinge at the front edge, outer side)
    this.doors = [];
    for (const [side, node] of Object.entries(A.doors)) {
      const ps = groupOf([node]); if (!ps.length) continue;
      const b = boxOf(ps); const sgn = (b.min.x + b.max.x) / 2 < 0 ? -1 : 1;
      const pv = pivot('door_' + side, ps, new THREE.Vector3(sgn > 0 ? b.max.x - 0.04 : b.min.x + 0.04, 0, b.min.z + 0.04));
      this.doors.push({ pivot: pv, sgn });
    }
    // hood / front clam
    { const ps = groupOf([A.hood]); const b = boxOf(ps);
      const hinge = A.hoodHinge === 'front' ? new THREE.Vector3(0, b.min.y + 0.18, b.min.z + 0.02) : new THREE.Vector3(0, b.max.y - 0.02, b.max.z);
      this.hoodPivot = pivot('hood', ps, hinge); this.hoodDir = A.hoodHinge === 'front' ? 1 : -1; this.hoodBox = b; }
    // trunk / rear clam (hinged at its front-top edge)
    { const ps = groupOf([A.trunk]); const b = boxOf(ps); this.trunkPivot = pivot('trunk', ps, new THREE.Vector3(0, b.max.y - 0.01, b.min.z + 0.02)); }
    // steering wheel on its column
    { const ps = groupOf(A.steering); const b = boxOf(ps.filter(p => p.node.startsWith('InteriorSteeringWheel')));
      const c = b.getCenter(new THREE.Vector3());
      const base = parts.find(p => p.node === A.steeringBase); const bc = base ? base.geos[0].boundingBox.getCenter(new THREE.Vector3()) : c.clone().add(new THREE.Vector3(0, -0.2, -0.4));
      this.steerAxis = c.clone().sub(bc).normalize(); // column direction (towards the driver)
      this.steerPivot = pivot('steering', ps, c); }
    // pedals (pivot at the top of the arm)
    this.pedals = {};
    for (const [k, names] of Object.entries(A.pedals)) { const ps = groupOf(names); if (!ps.length) continue; const b = boxOf(ps); this.pedals[k] = pivot('pedal_' + k, ps, new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2)); }
    // wheels: spin group (tyre, rim, disc), caliper fixed, all inside a steer group positioned by the physics
    this.wheels = [];
    A.wheels.forEach((n, i) => {
      const ps = wheelParts[i].filter(p => !used.has(p)); const cen = wheelCentre[i];
      const steerG = new THREE.Group(), spinG = new THREE.Group(); steerG.add(spinG); this.group.add(steerG);
      for (const p of ps) {
        used.add(p);
        if (/BrakePad/.test(p.node)) {
          // calipers: rotate to a consistent position behind the axle (the source has them at random angles)
          const lod = mkPart(p, steerG, cen);
          const pc = p.geos[0].boundingBox.getCenter(new THREE.Vector3()).sub(cen);
          const cur = Math.atan2(pc.y, pc.z), want = Math.PI * 0.32; // above and behind the axle
          lod.rotation.x = cur - want;
        } else mkPart(p, spinG, cen);
      }
      // coilover from the hub up into the wheel arch
      const co = makeCoilover(0.05, 7); co.position.set(-Math.sign(cen.x) * 0.2, 0.05, 0); steerG.add(co);
      this.wheels.push({ steerG, spinG, centre: cen, coil: co, left: cen.x < 0 });
    });
    // everything else is static bodywork
    this.bodyParts = [];
    for (const p of parts) if (!used.has(p)) { const lod = mkPart(p, body, null); if (p.material && (p.material.name === A.paint || p.material.name === A.paint2)) this.bodyParts.push(lod); }

    // detailed engine bay inside the front clam
    const hb = this.hoodBox;
    const bayL = (hb.max.z - hb.min.z) * 0.62, bayW = (hb.max.x - hb.min.x) * 0.72, bayH = hb.max.y - 0.12;
    this.engineGroup = buildEngineBay(spec.engine, { w: bayW, l: bayL, h: bayH }, { induction: cfg.induction, nitro: cfg.nitro, intercooler: cfg.parts.intercooler > 0, frontZ: -1 });
    this.engineGroup.position.set(0, 0.2, hb.min.z + bayL / 2 + 0.2); this.engineGroup.scale.setScalar(1.1);
    this.engineGroup.userData.rest = this.engineGroup.position.clone();
    body.add(this.engineGroup);

    // cameras and effects anchors (model space)
    const eye = new THREE.Vector3(...A.eye); eye.z = -eye.z; this.eye = eye.add(off);
    this.hoodCam = new THREE.Vector3(0, hb.max.y + 0.12 + off.y, hb.max.z - 0.4 + off.z);
    this.bumperCam = new THREE.Vector3(0, 0.45 + off.y, C.box.min.z + 0.1 + off.z);
    this.exhausts = [-0.28, 0.28].map(x => new THREE.Vector3(x, 0.32 + off.y, C.box.max.z - 0.05 + off.z));
    this.headY = 0.65 + off.y; this.headZ = C.box.min.z + off.z;

    // dashboard display (replaces the static texture)
    if (this.dashMat) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 128; this.dashCanvas = c;
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; this.dashTex = t; this.disposeList.push(t);
      this.dashMat.emissiveMap = t; this.dashMat.emissive.set(0xffffff); this.dashMat.emissiveIntensity = 1.4; this.dashMat.needsUpdate = true;
      this.drawDash({ rpm: 0, redline: spec.engine.redline, speed: 0, gear: 'N', temp: 20, nitro: 0 });
    }
    // neon underglow
    if (v.neon) {
      const nm = new THREE.MeshBasicMaterial({ color: new THREE.Color(v.neon), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(this.W * 0.8, this.len * 0.8), nm); pl.rotation.x = -Math.PI / 2; pl.position.set(0, -spec.cgHeight + 0.03, (C.box.min.z + C.box.max.z) / 2 + off.z); this.group.add(pl);
      const glow = new THREE.PointLight(new THREE.Color(v.neon), 6, 6, 2); glow.position.set(0, -spec.cgHeight + 0.12, pl.position.z); this.group.add(glow);
      this.disposeList.push(nm, pl.geometry);
    }
  }
  drawDash(t) {
    const c = this.dashCanvas; if (!c) return; const g = c.getContext('2d'), W = c.width, H = c.height;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    const r = Math.min(1, t.rpm / t.redline);
    // segmented rev bar
    for (let k = 0; k < 24; k++) { const on = k / 24 < r; g.fillStyle = on ? (k > 19 ? '#ff2d55' : k > 15 ? '#ffb000' : '#29d3ff') : '#101418'; g.fillRect(20 + k * 13, 18, 10, 30); }
    g.fillStyle = '#fff'; g.font = 'bold 64px Arial'; g.textAlign = 'right'; g.fillText(String(Math.round(t.speed)), 470, 92);
    g.font = 'bold 18px Arial'; g.fillStyle = '#8aa'; g.fillText('KM/H', 490, 116);
    g.textAlign = 'left'; g.font = 'bold 52px Arial'; g.fillStyle = '#ffcc00'; g.fillText(t.gear, 30, 108);
    g.font = '15px Arial'; g.fillStyle = '#8aa'; g.fillText(`${Math.round(t.rpm)} RPM`, 90, 78); g.fillText(`${Math.round(t.temp || 0)}°C`, 90, 100);
    if (t.hasNitro) { g.fillStyle = '#38a1ff'; g.fillRect(90, 108, 120 * (t.nitro || 0), 8); }
    if (this.dashTex) this.dashTex.needsUpdate = true;
  }
  update(veh, dt, camMode) {
    this.t += dt;
    const spec = veh.spec;
    for (let i = 0; i < 4; i++) {
      const w = veh.wheels[i], wm = this.wheels[i]; if (!wm) continue;
      const susLen = w.travel - w.comp;
      wm.steerG.position.set(w.hardpoint.x, w.hardpoint.y - susLen + (this.tyreR - spec.tyreRadius), w.hardpoint.z);
      wm.steerG.rotation.y = -w.steer;
      wm.steerG.rotation.z = (w.left ? 1 : -1) * (w.camber * Math.PI / 180) * 0.6;
      wm.spinG.rotation.x = -w.angle;
      // coilover length: from the hub to a fixed point in the arch
      wm.coil.userData.update(Math.max(0.12, 0.26 + susLen * 0.9));
    }
    if (this.steerPivot) this.steerPivot.quaternion.setFromAxisAngle(this.steerAxis, veh.input.steer * 2.4);
    if (this.pedals.throttle) this.pedals.throttle.rotation.x = -(veh.input.throttle || 0) * 0.3;
    if (this.pedals.brake) this.pedals.brake.rotation.x = -(veh.input.brake || 0) * 0.3;
    const braking = (veh.input.brake > 0.1 && veh.gear !== -1) || veh.input.handbrake > 0;
    if (this.tailMat) { this.tailMat.emissiveIntensity = veh.damage.rearLights ? 0 : (braking ? 4 : (this.lightsOn ? 1.4 : 0.2)); }
    if (this.headMat) { this.headMat.emissiveIntensity = veh.damage.frontLights ? 0 : (this.lightsOn ? 5 : 0.4); }
    if (this.revMat) { this.revMat.emissiveIntensity = veh.gear === -1 ? 3 : 0.3; }
    // hood / doors / trunk
    const k = Math.min(1, dt * 4);
    this.hoodOpen += (this.hoodTarget - this.hoodOpen) * k; this.doorOpen += (this.doorTarget - this.doorOpen) * k; this.trunkOpen += (this.trunkTarget - this.trunkOpen) * k;
    this.hoodPivot.rotation.x = -this.hoodDir * this.hoodOpen * 0.9;
    this.trunkPivot.rotation.x = -this.trunkOpen * 0.75;
    for (const d of this.doors) d.pivot.rotation.y = d.sgn * this.doorOpen * 1.05; // rear edge swings outwards
    // engine rocks on its mounts
    const tel = veh.telemetry ? veh.telemetry() : { rpm: 0 };
    updateEngineBay(this.engineGroup, { rpm: tel.rpm, load: veh.input.throttle }, this.t);
    if (camMode === 'cockpit' && this.dashCanvas) { this.dashT = (this.dashT || 0) + dt; if (this.dashT > 0.066) { this.dashT = 0; this.drawDash(tel); } }
  }
  setLights(on) { this.lightsOn = on; }
  /** dent paint panels near the impact (geometry copied on first hit) */
  applyDamage(local, amount) {
    const r = 0.5 + amount * 1.2, depth = Math.min(0.1, amount * 0.3);
    const n = local.clone().setY(0); if (n.lengthSq() < 1e-6) return; n.normalize();
    const lp = local.clone().sub(this.off); // into body space
    for (const lod of this.bodyParts) {
      const mesh = lod.levels[0].object; if (!mesh.geometry) continue;
      const bb = mesh.geometry.boundingBox; if (bb && bb.distanceToPoint(lp) > r) continue;
      if (!mesh.userData.own) { mesh.geometry = mesh.geometry.clone(); mesh.userData.own = true; mesh.userData.orig = mesh.geometry.attributes.position.array.slice(); }
      const pos = mesh.geometry.attributes.position, orig = mesh.userData.orig;
      for (let i = 0; i < pos.count; i++) {
        const dx = pos.getX(i) - lp.x, dy = pos.getY(i) - lp.y, dz = pos.getZ(i) - lp.z;
        const d = Math.sqrt(dx * dx + dy * dy * 1.5 + dz * dz); if (d > r) continue;
        const f = (1 - d / r) ** 2 * depth;
        let x = pos.getX(i) - n.x * f, y = pos.getY(i) - f * 0.3, z = pos.getZ(i) - n.z * f;
        const ox = orig[i * 3], oy = orig[i * 3 + 1], oz = orig[i * 3 + 2], tot = Math.hypot(x - ox, y - oy, z - oz);
        if (tot > 0.14) { const s = 0.14 / tot; x = ox + (x - ox) * s; y = oy + (y - oy) * s; z = oz + (z - oz) * s; }
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true; mesh.geometry.computeVertexNormals();
    }
    this.dmgMarks.push(amount);
  }
  repair() {
    for (const lod of this.bodyParts) { const mesh = lod.levels[0].object; if (mesh.userData.own) { mesh.geometry.attributes.position.array.set(mesh.userData.orig); mesh.geometry.attributes.position.needsUpdate = true; mesh.geometry.computeVertexNormals(); } }
    this.dmgMarks = [];
  }
  dispose() {
    for (const lod of this.bodyParts) { const mesh = lod.levels[0].object; if (mesh.userData.own) mesh.geometry.dispose(); }
    for (const d of this.disposeList) d.dispose && d.dispose();
    this.engineGroup.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
  }
}
