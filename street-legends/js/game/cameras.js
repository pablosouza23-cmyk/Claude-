// Driving cameras: chase (near/far), hood, bumper, cockpit, cinematic; dynamic FOV and shake.
import * as THREE from '../vendor/three.module.js';

export const CAM_MODES = ['chase', 'far', 'hood', 'bumper', 'cockpit', 'cinematic'];
const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _t = new THREE.Vector3(), _q = new THREE.Quaternion();

export class CameraRig {
  constructor(camera) {
    this.cam = camera; this.mode = 'chase'; this.baseFov = 62; this.sens = 1; this.shake = 0; this.lookBack = false;
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.yaw = 0; this.init = false;
    this.cine = { t: 0, anchor: new THREE.Vector3() }; this.orbit = { yaw: 0, pitch: 0, active: false, idle: 0 };
    this.fovBoost = 0;
    // mouse look (chase cams)
    addEventListener('mousemove', e => { if (e.buttons & 2 || document.pointerLockElement) { this.orbit.yaw -= e.movementX * 0.005 * this.sens; this.orbit.pitch = Math.max(-0.3, Math.min(0.8, this.orbit.pitch + e.movementY * 0.004 * this.sens)); this.orbit.idle = 0; } });
    addEventListener('contextmenu', e => { if (e.target && e.target.tagName === 'CANVAS') e.preventDefault(); });
  }
  next() { this.mode = CAM_MODES[(CAM_MODES.indexOf(this.mode) + 1) % CAM_MODES.length]; this.init = false; return this.mode; }
  snap() { this.init = false; }

  update(dt, veh, model, opts = {}) {
    const cam = this.cam;
    const f = veh.forward(_f), up = veh.up(_u), speed = veh.vel.length();
    const nitro = veh.eng.nitroActive ? 1 : 0;
    this.orbit.idle += dt; if (this.orbit.idle > 2.5) { this.orbit.yaw *= Math.pow(0.02, dt); this.orbit.pitch *= Math.pow(0.05, dt); }
    this.fovBoost += ((Math.min(1, speed / 75) * 14 + nitro * 8) - this.fovBoost) * Math.min(1, dt * 2);
    let fov = this.baseFov + this.fovBoost;
    const m = this.mode;
    if (m === 'chase' || m === 'far') {
      const dist = (m === 'far' ? 8.5 : 5.6) + veh.spec.dims.len * 0.35 + Math.min(speed, 60) * 0.015;
      const height = (m === 'far' ? 2.9 : 1.75) + veh.spec.dims.len * 0.05;
      // follow the velocity direction a little (shows drift angle)
      const velDir = _t.copy(veh.vel).setY(0);
      const heading = speed > 4 ? velDir.normalize().lerp(_v.copy(f).setY(0).normalize(), 0.65).normalize() : _v.copy(f).setY(0).normalize();
      let yaw = Math.atan2(heading.x, heading.z) + this.orbit.yaw + (this.lookBack ? Math.PI : 0);
      if (!this.init) this.yaw = yaw;
      let d = yaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * (this.lookBack ? 30 : 6));
      const pitch = this.orbit.pitch;
      const target = _v.set(veh.pos.x - Math.sin(this.yaw) * dist * Math.cos(pitch), veh.pos.y + height + Math.sin(pitch) * dist, veh.pos.z - Math.cos(this.yaw) * dist * Math.cos(pitch));
      if (opts.world) { const g = opts.world.sample(target.x, target.z, target.y + 1).h; if (target.y < g + 0.6) target.y = g + 0.6; }
      if (!this.init) this.pos.copy(target); else this.pos.lerp(target, Math.min(1, dt * 12));
      this.look.copy(veh.pos).addScaledVector(up, 0.75).addScaledVector(f, this.lookBack ? -2 : 2);
      cam.position.copy(this.pos); cam.up.set(0, 1, 0); cam.lookAt(this.look);
    } else if (m === 'hood' || m === 'bumper' || m === 'cockpit') {
      const local = m === 'hood' ? model.hoodCam : m === 'bumper' ? model.bumperCam : model.eye;
      cam.position.copy(local).applyQuaternion(veh.quat).add(veh.pos);
      _q.copy(veh.quat);
      if (this.lookBack) _q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
      else if (m === 'cockpit') _q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.06 + this.orbit.pitch * 0.5, this.orbit.yaw - veh.input.steer * 0.12, 0, 'YXZ')));
      cam.quaternion.copy(_q);
      if (m === 'cockpit') fov = this.baseFov - 4 + this.fovBoost * 0.6;
    } else if (m === 'cinematic') {
      // trackside cameras that the car drives past, re-anchored when it gets far
      const c = this.cine;
      if (!this.init || c.anchor.distanceTo(veh.pos) > 70) {
        const side = Math.random() < 0.5 ? -1 : 1, r = veh.right(_t);
        c.anchor.copy(veh.pos).addScaledVector(f, 30 + speed * 0.9).addScaledVector(r, side * (6 + Math.random() * 6));
        c.anchor.y = (opts.world ? opts.world.sample(c.anchor.x, c.anchor.z, veh.pos.y + 5).h : veh.pos.y) + 1 + Math.random() * 3;
      }
      cam.position.copy(c.anchor); cam.up.set(0, 1, 0); cam.lookAt(_v.copy(veh.pos).addScaledVector(up, 0.6));
      const d = c.anchor.distanceTo(veh.pos); fov = Math.max(18, Math.min(60, 2400 / Math.max(d, 1) * 0.5 + 15));
    }
    // shake from speed / impacts / rough surfaces
    this.shake = Math.max(0, this.shake - dt * 3);
    const sh = this.shake * 0.12 + (speed > 50 ? (speed - 50) * 0.0004 : 0) + (veh.surface && veh.surface !== 'asphalt' ? speed * 0.0006 : 0);
    if (sh > 0 && m !== 'cinematic') { cam.position.x += (Math.random() - 0.5) * sh; cam.position.y += (Math.random() - 0.5) * sh; cam.position.z += (Math.random() - 0.5) * sh; }
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); }
    this.init = true;
  }
}
