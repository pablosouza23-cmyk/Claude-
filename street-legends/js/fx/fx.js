// Particle and decal effects: tyre smoke, dust/spray, skid marks, nitro flames,
// backfire flashes, sparks, damage smoke.
import * as THREE from '../vendor/three.module.js';

const SMOKE_VS = `
attribute float size; attribute float alpha; attribute vec3 tint; varying float vA; varying vec3 vT;
void main(){ vA = alpha; vT = tint; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * 300.0 / -mv.z; gl_Position = projectionMatrix * mv; }`;
const SMOKE_FS = `
uniform sampler2D map; varying float vA; varying vec3 vT;
void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vT * t.rgb, t.a * vA); if (gl_FragColor.a < 0.01) discard; }`;

function puffTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  for (let k = 0; k < 7; k++) {
    const x = 20 + Math.random() * 24, y = 20 + Math.random() * 24, r = 12 + Math.random() * 14;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c); return t;
}

class ParticleSystem {
  constructor(scene, max, { additive = false, tex } = {}) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max); this.size1 = new Float32Array(max); this.a0 = new Float32Array(max);
    this.g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.tintAttr = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.g.setAttribute('position', this.posAttr); this.g.setAttribute('size', this.sizeAttr); this.g.setAttribute('alpha', this.alphaAttr); this.g.setAttribute('tint', this.tintAttr);
    this.mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex || puffTexture() } }, vertexShader: SMOKE_VS, fragmentShader: SMOKE_FS, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(this.g, this.mat); this.points.frustumCulled = false; scene.add(this.points);
    this.drag = 1.2; this.rise = 0.6;
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, a0, r, g, b) {
    let i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life; this.size0[i] = s0; this.size1[i] = s1; this.a0[i] = a0;
    this.tintAttr.array[i * 3] = r; this.tintAttr.array[i * 3 + 1] = g; this.tintAttr.array[i * 3 + 2] = b;
  }
  update(dt) {
    const P = this.posAttr.array, S = this.sizeAttr.array, A = this.alphaAttr.array;
    const dr = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { A[i] = 0; continue; }
      this.life[i] -= dt;
      this.v[i * 3] *= dr; this.v[i * 3 + 1] = this.v[i * 3 + 1] * dr + this.rise * dt; this.v[i * 3 + 2] *= dr;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      const t = 1 - this.life[i] / this.maxLife[i];
      P[i * 3] = this.p[i * 3]; P[i * 3 + 1] = this.p[i * 3 + 1]; P[i * 3 + 2] = this.p[i * 3 + 2];
      S[i] = this.size0[i] + (this.size1[i] - this.size0[i]) * t;
      A[i] = this.a0[i] * Math.min(1, t * 6) * (1 - t);
    }
    this.g.setDrawRange(0, this.n);
    this.posAttr.needsUpdate = this.sizeAttr.needsUpdate = this.alphaAttr.needsUpdate = this.tintAttr.needsUpdate = true;
  }
  clear() { this.n = 0; }
}

/** Skid marks: a ring buffer of quads laid on the ground behind sliding tyres. */
class SkidMarks {
  constructor(scene, max = 4000) {
    this.max = max; this.i = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 4 * 3); this.alpha = new Float32Array(max * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const idx = new Uint32Array(max * 6); for (let k = 0; k < max; k++) idx.set([k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3], k * 6);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.02,0.02,0.02, vA); }',
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.last = new Map(); this.dirty = false;
  }
  add(key, x, y, z, rx, rz, w, a) {
    const prev = this.last.get(key);
    const L = [x - rx * w / 2, y, z - rz * w / 2], R = [x + rx * w / 2, y, z + rz * w / 2];
    if (prev && Math.hypot(prev.x - x, prev.z - z) < 3 && Math.hypot(prev.x - x, prev.z - z) > 0.25) {
      const k = this.i; this.i = (this.i + 1) % this.max;
      this.pos.set([...prev.L, ...prev.R, ...R, ...L], k * 12);
      this.alpha.set([prev.a, prev.a, a, a], k * 4);
      this.dirty = true;
    } else if (prev && Math.hypot(prev.x - x, prev.z - z) <= 0.25) return;
    this.last.set(key, { x, z, L, R, a });
  }
  lift(key) { this.last.delete(key); }
  update() { if (this.dirty) { this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.alpha.needsUpdate = true; this.dirty = false; } }
  clear() { this.pos.fill(0); this.alpha.fill(0); this.dirty = true; this.last.clear(); }
}

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.smoke = new ParticleSystem(scene, 2500); this.smoke.drag = 1.4; this.smoke.rise = 0.5;
    this.dust = new ParticleSystem(scene, 1500); this.dust.drag = 1.8; this.dust.rise = -0.4;
    this.fire = new ParticleSystem(scene, 600, { additive: true }); this.fire.drag = 3; this.fire.rise = 0.5;
    this.sparks = new ParticleSystem(scene, 500, { additive: true }); this.sparks.drag = 0.6; this.sparks.rise = -9;
    this.skids = new SkidMarks(scene);
    this.flash = new THREE.PointLight(0xff8a3a, 0, 9, 2); scene.add(this.flash); this.flashT = 0;
    // nitro flame cones (re-used per exhaust)
    const fg = new THREE.ConeGeometry(0.09, 0.9, 10, 1, true); fg.rotateX(Math.PI / 2); fg.translate(0, 0, 0.45);
    this.flameGeo = fg;
    this.flameMat = new THREE.MeshBasicMaterial({ color: 0x66aaff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.flameMat2 = new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.flames = new Map();
    this.quality = 1;
  }
  flamesFor(model) {
    if (this.flames.has(model)) return this.flames.get(model);
    const list = (model.exhausts || []).map(p => { const m = new THREE.Mesh(this.flameGeo, this.flameMat); m.position.copy(p); m.visible = false; model.group.add(m); return m; });
    this.flames.set(model, list); return list;
  }

  /** per-vehicle effects; call once per frame per visible car */
  car(veh, model, dt, world, near = true) {
    const sp = veh.vel.length();
    const r = veh.right(_r);
    for (let i = 0; i < 4; i++) {
      const w = veh.wheels[i];
      if (!w.contact) { this.skids.lift(veh.id + ':' + i); continue; }
      const surf = w.surface;
      const slip = Math.abs(w.slipVel || 0);
      const lat = Math.min(1, Math.abs(w.slipAngle) * 4), lon = Math.min(1, Math.abs(w.slipRatio) * 2.5);
      const intensity = Math.max(lat, lon) * Math.min(1, slip / 6);
      const cp = w.cp;
      if (surf === 'asphalt') {
        if (intensity > 0.35 && near) {
          const a = Math.min(0.55, (intensity - 0.35) * 1.1);
          this.skids.add(veh.id + ':' + i, cp.x, cp.y + 0.02, cp.z, r.x, r.z, 0.24, a);
          if (Math.random() < intensity * dt * 60 * this.quality * (veh.wet > 0.3 ? 0.3 : 1)) {
            const c = 0.85 + Math.random() * 0.1;
            this.smoke.emit(cp.x, cp.y + 0.2, cp.z, veh.vel.x * 0.25 + (Math.random() - 0.5) * 1.5, 0.6 + Math.random(), veh.vel.z * 0.25 + (Math.random() - 0.5) * 1.5, 2.2 + Math.random() * 1.8, 0.8, 4.5 + intensity * 3, 0.55 * intensity, c, c, c);
          }
        } else this.skids.lift(veh.id + ':' + i);
        // wet spray
        if (veh.wet > 0.4 && sp > 12 && Math.random() < dt * 40 * this.quality) this.dust.emit(cp.x, cp.y + 0.15, cp.z, veh.vel.x * 0.4 + (Math.random() - 0.5) * 2, 0.8 + Math.random(), veh.vel.z * 0.4 + (Math.random() - 0.5) * 2, 0.6, 0.6, 2.4, 0.25, 0.8, 0.85, 0.9);
      } else {
        this.skids.lift(veh.id + ':' + i);
        if (sp > 3 && Math.random() < (0.3 + intensity) * dt * 50 * this.quality) {
          const col = surf === 'sand' ? [0.85, 0.78, 0.6] : surf === 'grass' ? [0.55, 0.5, 0.38] : [0.62, 0.52, 0.4];
          this.dust.emit(cp.x, cp.y + 0.2, cp.z, -veh.vel.x * 0.1 + (Math.random() - 0.5) * 2, 0.6 + Math.random() * 1.2, -veh.vel.z * 0.1 + (Math.random() - 0.5) * 2, 1.5 + Math.random(), 0.8, 4 + sp * 0.05, 0.45, ...col);
        }
      }
    }
    // exhaust: nitro flames, pops, idle smoke, damage smoke
    const flames = this.flamesFor(model);
    const nitro = veh.eng.nitroActive;
    for (const fm of flames) { fm.visible = nitro; if (nitro) { fm.scale.set(1, 1, 0.7 + Math.random() * 0.8); fm.material = Math.random() < 0.8 ? this.flameMat : this.flameMat2; } }
    for (const e of veh.events) {
      if (e.type === 'pop' || e.type === 'bov') {
        if (e.type === 'pop' && model.exhausts && model.exhausts.length) {
          const p = model.exhausts[Math.floor(Math.random() * model.exhausts.length)].clone().applyQuaternion(veh.quat).add(veh.pos);
          const b = veh.forward(_f);
          for (let k = 0; k < 8; k++) this.fire.emit(p.x, p.y, p.z, -b.x * (3 + Math.random() * 4) + veh.vel.x, (Math.random() - 0.3), -b.z * (3 + Math.random() * 4) + veh.vel.z, 0.12 + Math.random() * 0.1, 0.3, 0.9, 0.9, 1, 0.55, 0.2);
          this.flash.position.copy(p); this.flash.intensity = 25; this.flashT = 0.06;
        }
      } else if (e.type === 'hit' || e.type === 'scrape') {
        const p = e.point; if (!p) continue;
        const n = e.type === 'hit' ? Math.min(40, e.strength * 3) : 4;
        for (let k = 0; k < n; k++) this.sparks.emit(p.x, p.y + 0.3, p.z, (Math.random() - 0.5) * 8 + veh.vel.x * 0.5, Math.random() * 5, (Math.random() - 0.5) * 8 + veh.vel.z * 0.5, 0.3 + Math.random() * 0.4, 0.12, 0.05, 1, 1, 0.75, 0.3);
      }
    }
    if (nitro && model.exhausts) for (const ex of model.exhausts) { if (Math.random() < dt * 30) { const p = ex.clone().applyQuaternion(veh.quat).add(veh.pos); this.fire.emit(p.x, p.y, p.z, veh.vel.x * 0.8, 0, veh.vel.z * 0.8, 0.15, 0.35, 0.1, 0.6, 0.4, 0.6, 1); } }
    // engine damage smoke
    if (veh.eng.health < 0.55 || veh.eng.temp > 118) {
      const sev = Math.max(1 - veh.eng.health / 0.55, (veh.eng.temp - 118) / 20);
      if (Math.random() < dt * 25 * Math.min(1, sev + 0.2)) {
        const f = veh.forward(_f), p = _p.copy(veh.pos).addScaledVector(f, veh.spec.dims.len * 0.32); p.y += 0.6;
        const c = veh.eng.health < 0.25 ? 0.15 : 0.6;
        this.smoke.emit(p.x, p.y, p.z, veh.vel.x * 0.6, 1.2, veh.vel.z * 0.6, 2.5, 0.6, 3.5, 0.5, c, c, c);
      }
    }
  }
  update(dt) {
    this.smoke.update(dt); this.dust.update(dt); this.fire.update(dt); this.sparks.update(dt); this.skids.update();
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flash.intensity = 0; }
  }
  clear() { this.smoke.clear(); this.dust.clear(); this.fire.clear(); this.sparks.clear(); this.skids.clear(); }
}
const _r = new THREE.Vector3(), _f = new THREE.Vector3(), _p = new THREE.Vector3();
