/*
 * BiniiPhones — renderizador Three.js do iPhone 3D.
 * Usa a mesma geometria do motor Binii (estrutura, vidro, câmeras, botões) com
 * materiais físicos (MeshPhysicalMaterial), reflexos de ambiente (RoomEnvironment)
 * e luz dourada. Se o Three.js não carregar ou der erro, o site volta para o
 * motor WebGL próprio (binii-3d.js) automaticamente.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const G = window.BiniiGeo;
const Base = window.BiniiPhone3D.prototype;

function shadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export class ThreePhone {
  constructor(canvas, opts = {}) {
    this.canvas = canvas; this.opts = opts;
    this.low = opts.low != null ? opts.low : G.lowEnd();
    this.dprMax = this.low ? 1.25 : 2;
    this.view = Object.assign({}, G.VIEWS[opts.view || 'hero']);
    this.cur = Object.assign({}, this.view);
    this.auto = opts.autoRotate !== false; this.autoSpeed = opts.autoSpeed || 0.18;
    this.autoAngle = 0; this.drag = 0; this.dragV = 0; this.scrollRot = 0; this.scrollTilt = 0;
    this.tilt = [0, 0]; this.tiltT = [0, 0];
    this.float = opts.float !== false;
    this.t0 = performance.now(); this.intro = opts.intro !== false ? 0 : 1;
    this.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (this.reduce) { this.auto = false; this.float = false; this.intro = 1; }

    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = opts.exposure || 1.05;
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    const key = new THREE.DirectionalLight(new THREE.Color(opts.key || '#ffd79a'), 2.6); key.position.set(-2.2, 2.6, 3);
    const rim = new THREE.DirectionalLight(new THREE.Color(opts.accent || '#6e4cff'), 1.6); rim.position.set(2.2, 0.4, -3);
    const fill = new THREE.DirectionalLight(0xffffff, 0.7); fill.position.set(3, 0.5, 2);
    this.scene.add(key, rim, fill, new THREE.HemisphereLight(0xffffff, 0x1a1408, 0.25));
    this.group = new THREE.Group(); this.scene.add(this.group);
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.64), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.55 }));
    sh.rotation.x = -Math.PI / 2; this.shadow = sh; this.scene.add(sh);
    this.screenTex = null;
    this.setModel(opts.layout || 'plateau', opts.color || '#2b2c2e', opts.cameraControl);
    this.setScreen(opts.screen || {});
    this._bind();
    this.resize();
    this.running = false; this.visible = true;
    if (opts.static) this.render(); else this.start();
  }

  setModel(layout, color, cameraControl) {
    this.layout = (G.LAYOUTS[layout] || G.DEVICES[layout]) ? layout : 'plateau';
    if (cameraControl == null) cameraControl = this.layout === 'plateau' || this.layout === 'vertical';
    const model = G.buildDevice({ layout: this.layout, cameraControl });
    this.H = model.H;
    this.group.children.slice().forEach((m) => { m.geometry.dispose(); this.group.remove(m); });
    this.matsThree = {};
    model.parts.forEach((pt) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pt.geo.p, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(pt.geo.n, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(pt.geo.uv, 2));
      geo.setIndex(pt.geo.i);
      this.group.add(new THREE.Mesh(geo, this._material(pt.mat)));
    });
    this.setColor(color);
    this.shadow.position.y = -this.H / 2 - 0.16;
  }

  _material(key) {
    if (this.matsThree[key]) return this.matsThree[key];
    let m;
    if (key === 'screen') {
      m = new THREE.MeshBasicMaterial({ map: this.screenTex, toneMapped: false });
    } else {
      m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, clearcoatRoughness: 0.06, envMapIntensity: 1.1 });
    }
    this.matsThree[key] = m;
    return m;
  }

  setColor(hex, animate) {
    const next = G.materials(hex, this.layout);
    if (animate && this.mats && !this.reduce) { this.matFrom = this.mats; this.matTo = next; this.matT = 0; }
    else { this.mats = next; this.matFrom = null; }
    this.color = hex;
    this._applyMats();
    this.requestRender();
  }

  _applyMats() {
    Object.keys(this.matsThree).forEach((k) => {
      const src = this.mats[k], m = this.matsThree[k];
      if (!src || k === 'screen') return;
      m.color.setRGB(src.base[0], src.base[1], src.base[2], THREE.LinearSRGBColorSpace);
      m.metalness = src.metal; m.roughness = Math.max(0.04, src.rough);
      m.clearcoat = src.coat || 0;
    });
  }

  setScreen(o) {
    const c = G.screenCanvas(Object.assign({}, o || {}));
    if (this.screenTex) this.screenTex.dispose();
    this.screenTex = new THREE.CanvasTexture(c);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    this.screenTex.anisotropy = 4;
    if (this.matsThree && this.matsThree.screen) { this.matsThree.screen.map = this.screenTex; this.matsThree.screen.needsUpdate = true; }
    this.requestRender();
  }

  resize() {
    const c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, this.dprMax);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(c.clientWidth || 1, c.clientHeight || 1, false);
    this.camera.aspect = (c.clientWidth || 1) / (c.clientHeight || 1);
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  _step(dt) {
    Base._step.call(this, dt);
    if (this.matFrom) this._applyMats();
  }

  render() {
    const time = (performance.now() - this.t0) / 1000;
    const e = 1 - Math.pow(1 - this.intro, 3);
    const fy = this.float ? Math.sin(time * 1.1) * 0.035 : 0;
    const ry = this.cur.ry + this.autoAngle + this.drag + this.scrollRot + this.tilt[0] * 0.28 + (1 - e) * -1.4;
    const rx = this.cur.rx + this.scrollTilt + this.tilt[1] * 0.12 + (this.float ? Math.sin(time * 0.7) * 0.025 : 0);
    const rz = this.float ? Math.sin(time * 0.5) * 0.02 : 0;
    this.group.rotation.set(rx, ry, rz, 'XZY');
    this.group.position.set(0, fy + (1 - e) * -0.55, 0);
    this.group.scale.setScalar(0.9 + e * 0.1);
    const asp = this.camera.aspect;
    const dist = this.cur.dist * (asp < 0.75 ? 0.75 / asp * 0.95 : 1);
    this.camera.position.set(this.cur.tx, 0.06 + this.cur.ty * 0.6, dist);
    this.camera.lookAt(this.cur.tx, this.cur.ty, 0);
    this.shadow.material.opacity = Math.max(0, (0.55 - fy * 2.5) * e);
    this.shadow.visible = this.opts.shadow !== false;
    this.renderer.render(this.scene, this.camera);
  }
}

['_bind', 'setView', 'setScroll', 'start', 'stop', 'requestRender'].forEach((k) => { ThreePhone.prototype[k] = Base[k]; });
// requestRender do motor base exige this.u (WebGL próprio); aqui basta o renderer
ThreePhone.prototype.requestRender = function () {
  if (this.running || this._pending || !this.renderer) return;
  this._pending = true;
  requestAnimationFrame(() => { this._pending = false; this._step(0.016); this.render(); });
};

window.BiniiThreePhone = ThreePhone;
window.dispatchEvent(new Event('binii-three-ready'));
