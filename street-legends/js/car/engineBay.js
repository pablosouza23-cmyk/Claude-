// Detailed procedural engine compartment, built from the car's actual engine spec:
// cylinder layout (I4/I6/V6/V8/V10/V12), induction (NA / single / twin turbo / supercharger),
// intercooler, nitrous, exhaust level. Parts are modelled from lathed, extruded and swept
// profiles (blocks with ribbed valve covers, runners, snail-shell turbo housings, finned
// cores, curved hoses), not plain boxes. The returned group rocks on its mounts with engine
// torque (see updateEngineBay).
import * as THREE from '../vendor/three.module.js';
import { mergeGeometries } from '../vendor/addons/utils/BufferGeometryUtils.js';

let M = null;
function mats() {
  if (M) return M;
  const tex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const fins = typeof document !== 'undefined' ? tex(64, 64, (g, w) => { g.fillStyle = '#2a2d31'; g.fillRect(0, 0, w, w); g.fillStyle = '#7d848c'; for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1.5, w); g.fillStyle = 'rgba(0,0,0,0.5)'; for (let y = 0; y < w; y += 16) g.fillRect(0, y, w, 2); }) : null;
  const ribs = typeof document !== 'undefined' ? tex(64, 64, (g, w) => { g.fillStyle = '#b01020'; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(255,255,255,0.18)'; for (let y = 4; y < w; y += 10) g.fillRect(0, y, w, 3); g.fillStyle = 'rgba(0,0,0,0.35)'; for (let y = 8; y < w; y += 10) g.fillRect(0, y, w, 2); }) : null;
  M = {
    alu: new THREE.MeshStandardMaterial({ color: 0xa9adb3, metalness: 0.85, roughness: 0.38 }),
    cast: new THREE.MeshStandardMaterial({ color: 0x5b5f64, metalness: 0.7, roughness: 0.6 }),
    black: new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.2, roughness: 0.55 }),
    cover: new THREE.MeshStandardMaterial({ color: 0xffffff, map: ribs, metalness: 0.5, roughness: 0.35 }),
    header: new THREE.MeshStandardMaterial({ color: 0x8f6a4a, metalness: 0.9, roughness: 0.3 }),
    hoseRed: new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.55 }),
    hoseBlue: new THREE.MeshStandardMaterial({ color: 0x1565c0, roughness: 0.55 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.85 }),
    core: new THREE.MeshStandardMaterial({ color: 0xffffff, map: fins, metalness: 0.6, roughness: 0.45 }),
  };
  if (fins) fins.repeat.set(7, 5);
  M = Object.assign(M, {
    turbo: new THREE.MeshStandardMaterial({ color: 0x9a9ea3, metalness: 0.95, roughness: 0.25 }),
    hot: new THREE.MeshStandardMaterial({ color: 0x6d5a4f, metalness: 0.85, roughness: 0.45, emissive: 0x000000 }),
    nos: new THREE.MeshStandardMaterial({ color: 0x1e63d6, metalness: 0.4, roughness: 0.25 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.5 }),
  });
  return M;
}

const tube = (pts, r, seg = 24) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, r, 10, false);
const lathe = (prof, seg = 24) => new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), seg);
function roundedBox(w, h, d, r = 0.02) {
  const s = new THREE.Shape(); const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -(d - 2 * r) / 2); return g;
}
/** turbocharger: snail-shell turbine housing + compressor cover + centre section */
function turboGeo() {
  const parts = [];
  // volute: torus segment with growing radius
  const pts = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 1.75; const r = 0.07 + i / 40 * 0.025; pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0)); }
  const vol = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.035, 10, false); parts.push(vol);
  const comp = lathe([[0.0, -0.09], [0.05, -0.09], [0.085, -0.06], [0.09, -0.02], [0.06, 0.0], [0.0, 0.0]], 28); comp.rotateX(Math.PI / 2); comp.translate(0, 0, -0.05); parts.push(comp);
  const mid = new THREE.CylinderGeometry(0.045, 0.045, 0.08, 18); mid.rotateX(Math.PI / 2); mid.translate(0, 0, -0.01); parts.push(mid);
  const inlet = new THREE.CylinderGeometry(0.035, 0.04, 0.07, 18); inlet.rotateX(Math.PI / 2); inlet.translate(0, 0, -0.17); parts.push(inlet);
  return mergeGeometries(parts.map(g => g.toNonIndexed ? g.toNonIndexed() : g));
}

/**
 * @param {object} es  engine spec (computeSpec().engine)
 * @param {object} bay { w, l, h } available volume (metres); engine is centred at 0, sits on y=0, length along z
 * @param {object} opts { induction, nitro, intercooler, frontZ (sign of the car's front along z) }
 */
export function buildEngineBay(es, bay, opts = {}) {
  const m = mats(); const g = new THREE.Group(); g.name = 'engineBay';
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o; };
  const cyl = es.cyl || 4, layout = es.layout || 'I4';
  const vee = layout.startsWith('V');
  const perBank = vee ? cyl / 2 : cyl;
  const L = Math.min(bay.l * 0.78, 0.13 * perBank + 0.16), W = vee ? Math.min(bay.w * 0.62, 0.62) : Math.min(bay.w * 0.36, 0.34);
  const H = Math.min(bay.h * 0.62, 0.42);
  const fz = opts.frontZ || -1; // car front direction along z
  // block + sump + bell housing
  add(roundedBox(W * (vee ? 0.55 : 0.85), H * 0.55, L, 0.025), m.cast, 0, H * 0.3, 0);
  add(roundedBox(W * 0.6, H * 0.18, L * 0.85, 0.02), m.black, 0, 0.05, 0);
  add(lathe([[0, 0], [0.2, 0], [0.24, 0.12], [0.22, 0.16], [0, 0.16]], 24).rotateX(Math.PI / 2 * -fz), m.alu, 0, H * 0.32, -fz * L / 2);
  // cylinder banks: heads + ribbed valve covers with coil packs
  const banks = vee ? [-1, 1] : [0];
  for (const b of banks) {
    const tilt = vee ? b * 0.52 : 0, bx = vee ? b * W * 0.3 : 0, by = H * 0.68;
    const head = add(roundedBox(W * (vee ? 0.34 : 0.75), H * 0.16, L * 0.96, 0.02), m.cast, bx, by, 0, 0, 0, tilt);
    const cov = add(roundedBox(W * (vee ? 0.3 : 0.62), H * 0.14, L * 0.92, 0.03), m.cover, bx + Math.sin(-tilt) * -H * 0.12, by + H * 0.13, 0, 0, 0, tilt);
    for (let k = 0; k < perBank; k++) {
      const z = -L * 0.42 + (k + 0.5) * (L * 0.84 / perBank);
      const coil = add(new THREE.CylinderGeometry(0.018, 0.022, 0.07, 10), m.black, 0, 0, z);
      coil.position.set(cov.position.x + Math.sin(-tilt) * -0.07, cov.position.y + 0.07, z); coil.rotation.z = tilt;
      // exhaust headers: each port sweeps down and out to a collector
      const out = vee ? b : 1, px = bx + out * W * (vee ? 0.2 : 0.42);
      add(tube([[px, by, z], [px + out * 0.07, by - 0.05, z], [px + out * 0.11, by - 0.2, z * 0.6], [px + out * 0.12, 0.02, fz * -L * 0.35]], 0.018, 16), m.header);
    }
    void head;
  }
  // intake: plenum + runners (NA/turbo) or blower (supercharger)
  const ind = opts.induction || es.induction || 'none';
  if (ind === 'super') {
    add(roundedBox(W * 0.55, 0.16, L * 0.7, 0.04), m.alu, 0, H * 1.02, 0);
    add(roundedBox(W * 0.6, 0.05, 0.22, 0.015), m.black, 0, H * 1.14, fz * L * 0.15);
    add(lathe([[0, 0], [0.07, 0], [0.07, 0.05], [0.05, 0.06], [0, 0.06]], 18), m.alu, 0, H * 1.12, fz * L * 0.32);
    const pul = add(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 24), m.black, 0, H * 0.95, fz * (L / 2 + 0.03), Math.PI / 2);
    void pul;
  } else {
    const ix = vee ? 0 : -W * 0.42;
    add(roundedBox(vee ? W * 0.35 : 0.14, 0.12, L * 0.8, 0.04), m.alu, ix, H * (vee ? 1.0 : 0.95), 0);
    for (let k = 0; k < perBank; k++) {
      const z = -L * 0.42 + (k + 0.5) * (L * 0.84 / perBank);
      for (const b of banks) { const hx = vee ? b * W * 0.18 : -W * 0.22; add(tube([[ix, H * 0.95, z], [ (ix + hx) / 2, H * 1.0, z], [hx, H * 0.78, z]], 0.02, 8), m.alu); }
    }
    // throttle body + intake tube to the air box
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 20), m.alu, ix, H * 0.98, fz * (L * 0.45), Math.PI / 2);
    const boxX = (vee ? 1 : -1) * bay.w * 0.33;
    add(roundedBox(0.2, 0.12, 0.26, 0.03), m.black, boxX, H * 0.8, fz * L * 0.45);
    add(tube([[ix, H * 0.98, fz * L * 0.5], [ix, H * 0.98, fz * (L * 0.62)], [boxX * 0.6, H * 0.9, fz * L * 0.62], [boxX, H * 0.85, fz * L * 0.52]], 0.04, 20), m.rubber);
  }
  // turbo(s), intercooler and charge pipes
  if (ind === 'single' || ind === 'twin') {
    const list = ind === 'twin' && vee ? [-1, 1] : ind === 'twin' ? [-0.5, 0.5] : [1];
    for (const s of list) {
      const tx = (vee ? s * W * 0.55 : W * 0.55) * (ind === 'twin' && !vee ? 1 : 1), tz = ind === 'twin' && !vee ? s * L * 0.3 : fz * L * 0.1;
      const t = add(turboGeo(), m.turbo, tx, H * 0.45, tz, 0, Math.PI / 2 * (s < 0 ? -1 : 1), 0); t.scale.setScalar(0.9);
      add(tube([[tx, H * 0.45, tz], [tx, H * 0.7, tz + fz * 0.1], [tx * 0.5, H * 0.9, fz * (L / 2 + 0.05)], [0, H * 0.6, fz * (bay.l / 2 - 0.06)]], 0.035, 24), m.hoseBlue);
    }
  }
  if (ind !== 'none' || opts.intercooler) {
    // slim front-mount intercooler low in the nose
    add(roundedBox(bay.w * 0.78, 0.11, 0.05, 0.01), m.core, 0, 0.07, fz * (bay.l / 2 - 0.02));
    add(tube([[-bay.w * 0.36, 0.08, fz * (bay.l / 2 - 0.05)], [-bay.w * 0.36, H * 0.45, fz * (bay.l / 2 - 0.2)], [vee ? 0 : -W * 0.42, H * 0.95, fz * L * 0.5]], 0.03, 20), m.hoseBlue);
  }
  // radiator + fan shroud + coolant hoses
  // radiator laid back at an angle (low bonnet line) with twin fans behind it
  const rad = new THREE.Group(); rad.position.set(0, 0.2, fz * (bay.l / 2 - 0.1)); rad.rotation.x = fz * -0.75; g.add(rad);
  const core = new THREE.Mesh(roundedBox(bay.w * 0.66, 0.26, 0.045, 0.01), m.core); core.castShadow = true; rad.add(core);
  for (const sx of [-1, 1]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 8, 32), m.black); ring.position.set(sx * bay.w * 0.15, 0, -fz * 0.04); rad.add(ring);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 12).rotateX(Math.PI / 2), m.black); hub.position.copy(ring.position); rad.add(hub);
    for (let b = 0; b < 7; b++) { const blade = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.085, 0.004), m.black); blade.position.copy(ring.position); blade.rotation.z = b / 7 * Math.PI * 2; blade.translateY(0.05); blade.rotation.y = 0.5; rad.add(blade); } }
  add(tube([[bay.w * 0.3, 0.42, fz * (bay.l / 2 - 0.12)], [W * 0.5, H * 0.85, fz * (L / 2 + 0.05)], [0.05, H * 0.82, fz * L * 0.48]], 0.022, 20), m.hoseRed);
  add(tube([[-bay.w * 0.3, 0.16, fz * (bay.l / 2 - 0.12)], [-W * 0.4, 0.12, fz * (L / 2 + 0.06)], [-W * 0.3, H * 0.3, fz * L * 0.45]], 0.022, 20), m.hoseRed);
  // accessories: battery, fluid reservoirs, strut brace, oil cap, nitrous bottle feed
  add(roundedBox(0.18, 0.16, 0.12, 0.01), m.black, -bay.w * 0.38, 0.12, -fz * bay.l * 0.32);
  add(lathe([[0, 0], [0.045, 0], [0.05, 0.1], [0.03, 0.13], [0, 0.13]], 14), new THREE.MeshStandardMaterial({ color: 0xe8e2c8, roughness: 0.4, transparent: true, opacity: 0.85 }), bay.w * 0.38, 0.18, -fz * bay.l * 0.3);
  add(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 16), m.yellow, banks.length > 1 ? W * 0.2 : 0, H * 0.96, -fz * L * 0.25);
  add(tube([[-bay.w * 0.46, H * 1.05, -fz * bay.l * 0.36], [0, H * 1.1, -fz * bay.l * 0.4], [bay.w * 0.46, H * 1.05, -fz * bay.l * 0.36]], 0.018, 20), m.alu);
  if (opts.nitro) add(tube([[bay.w * 0.4, H * 0.3, -fz * bay.l * 0.45], [bay.w * 0.2, H * 0.9, 0], [0, H * 1.0, fz * L * 0.3]], 0.008, 20), m.nos);
  g.userData.rest = g.position.clone();
  return g;
}

/** torque reaction: the engine rocks on its mounts with load and revs */
export function updateEngineBay(g, tel, t) {
  if (!g) return;
  const rpm = tel.rpm || 0, load = Math.max(0, Math.min(1, tel.load ?? (tel.torque > 0 ? 1 : 0)));
  const idleShake = rpm > 0 ? Math.sin(t * rpm / 60 * Math.PI) * 0.002 : 0;
  g.rotation.z = load * 0.035 + idleShake;
  g.position.y = (g.userData.rest ? g.userData.rest.y : 0) + (rpm > 0 ? Math.sin(t * rpm / 30) * 0.0008 : 0);
}
