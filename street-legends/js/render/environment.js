// Sky, sun/moon, day-night cycle, weather (clear / cloudy / rain / storm / fog),
// rain particles, wet roads, fog and a periodically refreshed environment map.
import * as THREE from '../vendor/three.module.js';
import { Sky } from '../vendor/addons/objects/Sky.js';

export const WEATHERS = {
  clear:  { clouds: 0.15, rain: 0, fog: 0.00022, turb: 2.5, name: 'Clear' },
  cloudy: { clouds: 0.65, rain: 0, fog: 0.0003, turb: 6, name: 'Overcast' },
  rain:   { clouds: 0.85, rain: 0.6, fog: 0.0007, turb: 10, name: 'Rain' },
  storm:  { clouds: 1.0, rain: 1.0, fog: 0.0011, turb: 14, name: 'Storm' },
  fog:    { clouds: 0.5, rain: 0, fog: 0.0028, turb: 12, name: 'Fog' },
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Environment {
  constructor(renderer, scene) {
    this.r = renderer; this.scene = scene;
    this.time = 16.5;           // hours
    this.daySpeed = 1 / 60;     // in-game hours per real second (1 day = 24 min)
    this.cycle = true;
    this.weather = 'clear'; this.dynamicWeather = true; this.weatherT = 240;
    this.cur = { ...WEATHERS.clear }; this.wet = 0; this.flash = 0;
    this.sky = new Sky(); this.sky.scale.setScalar(40000);
    // keep the sky's HDR radiance below the bloom threshold
    const sm = this.sky.material;
    sm.uniforms.skyGain = { value: 0.45 };
    sm.fragmentShader = sm.fragmentShader.replace('void main()', 'uniform float skyGain;\nvoid main()').replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( texColor * skyGain, 1.0 );');
    const u = this.sky.material.uniforms;
    u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82; u.rayleigh.value = 1.6;
    if (u.cloudCoverage) { u.cloudScale.value = 0.0002; u.cloudSpeed.value = 0.00004; u.cloudDensity.value = 0.5; }
    scene.add(this.sky);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera; sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 1; sc.far = 600;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x4a4030, 0.6); scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xa8c0d8, 0.00025);
    this.stars = this.makeStars(); scene.add(this.stars);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(180, 16, 12), new THREE.MeshBasicMaterial({ color: 0xdfe6f0, fog: false }));
    scene.add(this.moon);
    this.rain = this.makeRain(); scene.add(this.rain);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene(); this.envSky = new Sky(); this.envSky.scale.setScalar(1000); this.envScene.add(this.envSky);
    this.envTarget = null; this.envAge = 1e9;
    this.sunDir = new THREE.Vector3();
    this.night = 0;
  }

  makeStars() {
    const n = 2500, p = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = 30000, s = Math.sqrt(1 - u * u);
      p[k * 3] = Math.cos(a) * s * r; p[k * 3 + 1] = Math.abs(u) * r; p[k * 3 + 2] = Math.sin(a) * s * r;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  }
  makeRain() {
    const n = 7000, p = new Float32Array(n * 6);
    this.rainSeeds = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { this.rainSeeds[k * 3] = Math.random() * 60 - 30; this.rainSeeds[k * 3 + 1] = Math.random() * 30; this.rainSeeds[k * 3 + 2] = Math.random() * 60 - 30; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaabbcc, transparent: true, opacity: 0.0, depthWrite: false }));
    m.frustumCulled = false; return m;
  }

  setWeather(w, instant = false) { this.weather = w; if (instant) this.cur = { ...WEATHERS[w] }; }
  setTime(h) { this.time = ((h % 24) + 24) % 24; this.envAge = 1e9; }

  /** dt real seconds; focus = player position; vel for rain streak slant */
  update(dt, focus, camPos, vel) {
    if (this.cycle) this.time = (this.time + dt * this.daySpeed) % 24;
    if (this.dynamicWeather) {
      this.weatherT -= dt;
      if (this.weatherT <= 0) {
        const opts = ['clear', 'clear', 'clear', 'cloudy', 'cloudy', 'rain', 'storm', 'fog'];
        this.weather = opts[Math.floor(Math.random() * opts.length)]; this.weatherT = 180 + Math.random() * 240;
      }
    }
    const tgt = WEATHERS[this.weather], k = 1 - Math.exp(-dt / 12);
    for (const key of ['clouds', 'rain', 'fog', 'turb']) this.cur[key] += (tgt[key] - this.cur[key]) * k;
    // wetness: rain soaks the roads quickly, they dry slowly
    if (this.cur.rain > 0.1) this.wet = Math.min(1, this.wet + dt * this.cur.rain * 0.08);
    else this.wet = Math.max(0, this.wet - dt * 0.006 * (1 - this.night * 0.5));

    // sun path
    const t = this.time, ang = (t - 6) / 12 * Math.PI; // 0 at 6h (sunrise), PI at 18h
    const elev = Math.sin(ang) * 62 * Math.PI / 180, az = ang * 0.9 + 0.6;
    this.sunDir.set(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev));
    const day = sstep(-0.12, 0.18, this.sunDir.y); this.night = 1 - day;
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.sunDir); u.turbidity.value = this.cur.turb; u.rayleigh.value = 1.2 + this.cur.clouds * 1.5 * day;
    if (u.cloudCoverage) { u.cloudCoverage.value = this.cur.clouds; u.cloudDensity.value = 0.4 + this.cur.rain * 0.5; u.time.value += dt; }
    if (u.showSunDisc) u.showSunDisc.value = this.cur.clouds < 0.8 ? 1 : 0;

    // key light: sun by day, moon by night
    const lowSun = 1 - sstep(0.05, 0.4, this.sunDir.y);
    const overcast = 1 - this.cur.clouds * 0.55;
    const sunCol = new THREE.Color().setRGB(1, 0.92 - lowSun * 0.25, 0.82 - lowSun * 0.45);
    if (day > 0.02) {
      this.sun.color.copy(sunCol); this.sun.intensity = 2.1 * day * overcast;
      this.sun.position.copy(focus).addScaledVector(this.sunDir, 300);
    } else {
      this.sun.color.setRGB(0.55, 0.65, 0.9); this.sun.intensity = 0.45 * (1 - this.cur.clouds * 0.6);
      this.sun.position.copy(focus).addScaledVector(this.moonDir(), 300);
    }
    this.sun.target.position.copy(focus);
    // snap the shadow camera to texels to reduce shimmering
    this.sun.target.updateMatrixWorld();
    this.hemi.intensity = 0.3 + 0.32 * day * (0.8 + this.cur.clouds * 0.4);
    this.hemi.color.setRGB(0.65 + 0.1 * day, 0.75 + 0.05 * day, 1);
    this.hemi.groundColor.setRGB(0.25 * day + 0.04, 0.22 * day + 0.04, 0.18 * day + 0.05);

    // fog colour tracks the horizon
    const fogDay = new THREE.Color(0xb9cde0).lerp(new THREE.Color(0x9aa3ad), this.cur.clouds * 0.8);
    const fogDusk = new THREE.Color(0xd59a74), fogNight = new THREE.Color(0x0c1220);
    const fc = fogNight.clone().lerp(fogDusk, sstep(-0.12, 0.05, this.sunDir.y)).lerp(fogDay, sstep(0.05, 0.35, this.sunDir.y));
    if (this.weather === 'fog') fc.lerp(new THREE.Color(0xb0b6bc).multiplyScalar(0.15 + day * 0.85), 0.5);
    this.scene.fog.color.copy(fc); this.scene.fog.density = this.cur.fog;
    this.scene.background = null;
    this.stars.material.opacity = sstep(0.4, 0.95, this.night) * (1 - this.cur.clouds * 0.9);
    this.stars.position.copy(camPos);
    this.moon.position.copy(camPos).addScaledVector(this.moonDir(), 20000);
    this.moon.visible = this.night > 0.3;

    // lightning
    if (this.weather === 'storm' && this.cur.rain > 0.7 && Math.random() < dt * 0.08) this.flash = 1;
    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.flash > 0) { this.hemi.intensity += this.flash * 3; }

    // rain particles around the camera
    const R = this.cur.rain;
    this.rain.material.opacity = 0.35 * R;
    this.rain.visible = R > 0.03;
    if (this.rain.visible) {
      const p = this.rain.geometry.attributes.position.array, s = this.rainSeeds, n = s.length / 3;
      const fall = 18, len = 0.6 + R * 0.4;
      const vx = vel ? -vel.x * 0.04 : 0, vz = vel ? -vel.z * 0.04 : 0;
      for (let k = 0; k < n; k++) {
        s[k * 3 + 1] -= fall * dt; if (s[k * 3 + 1] < -2) s[k * 3 + 1] += 30;
        const x = camPos.x + wrap(s[k * 3] - camPos.x * 0, 30), z = camPos.z + wrap(s[k * 3 + 2], 30), y = camPos.y - 6 + s[k * 3 + 1];
        p[k * 6] = x; p[k * 6 + 1] = y; p[k * 6 + 2] = z;
        p[k * 6 + 3] = x + vx * len; p[k * 6 + 4] = y + len; p[k * 6 + 5] = z + vz * len;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }

    // refresh the reflection environment occasionally
    this.envAge += dt;
    if (this.envAge > 6) this.refreshEnv();
  }
  moonDir() { return this.sunDir.clone().multiplyScalar(-1).setY(Math.max(0.25, -this.sunDir.y)).normalize(); }
  refreshEnv() {
    this.envAge = 0;
    const a = this.sky.material.uniforms, b = this.envSky.material.uniforms;
    for (const k in a) if (b[k] && k !== 'skyGain') { if (a[k].value && a[k].value.copy) b[k].value.copy(a[k].value); else b[k].value = a[k].value; }
    if (b.showSunDisc) b.showSunDisc.value = 0;
    const old = this.envTarget;
    this.envTarget = this.pmrem.fromScene(this.envScene, 0, 0.1, 2000);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.06 + 0.26 * (1 - this.night);
    if (old) old.dispose();
  }
  get label() { const h = Math.floor(this.time), m = Math.floor((this.time - h) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }
}
function wrap(v, r) { return ((v + r) % (2 * r) + 2 * r) % (2 * r) - r; }
