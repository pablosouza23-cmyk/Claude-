// Procedural 3D car models. Bodies are extruded side profiles with arches,
// plan-view rounding and tumblehome; separate hood/engine cover and doors so
// they can open; full interior; engine bay that reflects the installed engine,
// turbos, supercharger, intercooler and NOS; every visual part is real geometry.
import * as THREE from '../vendor/three.module.js';
import { ENGINES } from '../data/cars.js';

// ---------- body style profiles ----------
// lower: top line of the lower body (t: 0 front .. 1 rear, y as fraction of height)
// cabin: greenhouse outline from windshield base to rear glass base
const STYLES = {
  hatch:    { lower: [[0, .34], [.012, .47], [.05, .52], [.27, .56], [.9, .6], [.985, .58], [1, .5]], cabin: [[.27, .56], [.46, .97], [.84, .99], [.965, .62]], clear: .15, ohF: .55, bay: 'front', bayT: [.035, .26], doorT: [.33, .58], cabW: .9, round: [.1, .06] },
  coupe:    { lower: [[0, .3], [.012, .44], [.06, .5], [.33, .55], [.88, .58], [.985, .57], [1, .48]], cabin: [[.33, .55], [.5, .95], [.66, .97], [.86, .6]], clear: .13, ohF: .5, bay: 'front', bayT: [.06, .32], doorT: [.37, .6], cabW: .86, round: [.14, .08] },
  muscle:   { lower: [[0, .3], [.01, .5], [.05, .55], [.38, .58], [.85, .6], [.98, .6], [1, .5]], cabin: [[.38, .58], [.53, .96], [.66, .97], [.86, .62]], clear: .14, ohF: .55, bay: 'front', bayT: [.05, .37], doorT: [.42, .64], cabW: .84, round: [.08, .06] },
  classic:  { lower: [[0, .32], [.008, .52], [.04, .56], [.39, .58], [.85, .58], [.985, .58], [1, .5]], cabin: [[.39, .58], [.52, .95], [.64, .96], [.82, .6]], clear: .16, ohF: .6, bay: 'front', bayT: [.04, .38], doorT: [.42, .63], cabW: .86, round: [.05, .04] },
  sedan:    { lower: [[0, .3], [.012, .45], [.06, .5], [.31, .54], [.86, .58], [.985, .57], [1, .48]], cabin: [[.31, .54], [.45, .95], [.68, .96], [.86, .6]], clear: .13, ohF: .5, bay: 'front', bayT: [.06, .3], doorT: [.35, .66], cabW: .88, round: [.13, .08] },
  suv:      { lower: [[0, .3], [.012, .46], [.05, .53], [.27, .56], [.95, .58], [.99, .56], [1, .46]], cabin: [[.27, .56], [.42, .96], [.92, .97], [.985, .6]], clear: .22, ohF: .5, bay: 'front', bayT: [.05, .26], doorT: [.32, .62], cabW: .92, round: [.1, .05] },
  sports:   { lower: [[0, .3], [.015, .42], [.08, .46], [.3, .5], [.75, .55], [.97, .55], [1, .46]], cabin: [[.3, .5], [.47, .98], [.58, 1], [.94, .58]], clear: .12, ohF: .45, bay: 'rear', bayT: [.8, .97], doorT: [.35, .58], cabW: .84, round: [.16, .1] },
  supercar: { lower: [[0, .28], [.015, .38], [.1, .44], [.33, .5], [.62, .58], [.97, .58], [1, .5]], cabin: [[.33, .5], [.47, .97], [.57, .98], [.72, .6]], clear: .11, ohF: .5, bay: 'rear', bayT: [.66, .95], doorT: [.38, .6], cabW: .78, round: [.18, .1] },
  hyper:    { lower: [[0, .26], [.015, .36], [.12, .42], [.34, .48], [.6, .56], [.97, .56], [1, .46]], cabin: [[.34, .48], [.48, .96], [.56, .97], [.73, .58]], clear: .1, ohF: .5, bay: 'rear', bayT: [.66, .95], doorT: [.38, .6], cabW: .74, round: [.2, .12] },
  gt:       { lower: [[0, .25], [.015, .38], [.1, .45], [.34, .5], [.7, .58], [.97, .6], [1, .52]], cabin: [[.34, .5], [.48, .97], [.6, .98], [.82, .6]], clear: .08, ohF: .5, bay: 'front', bayT: [.08, .33], doorT: [.38, .6], cabW: .82, round: [.16, .08] },
};

const sampleLine = (line, t) => {
  if (t <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) if (t <= line[i][0]) {
    const a = line[i - 1], b = line[i], k0 = (t - a[0]) / (b[0] - a[0]);
    const k = k0 * k0 * (3 - 2 * k0) * 0.6 + k0 * 0.4;
    return a[1] + (b[1] - a[1]) * k;
  }
  return line[line.length - 1][1];
};

// ---------- shared textures ----------
let TEX = null;
function sharedTextures() {
  if (TEX) return TEX;
  const mk = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const carbon = mk(64, 64, (g, w, h) => { for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) { g.fillStyle = ((x + y) / 8) % 2 ? '#1b1d21' : '#2a2d33'; g.fillRect(x, y, 8, 8); g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x, y, 8, 2); } });
  carbon.wrapS = carbon.wrapT = THREE.RepeatWrapping; carbon.repeat.set(8, 8);
  const grille = mk(64, 32, (g, w, h) => { g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#3a3a3a'; g.lineWidth = 2; for (let x = -h; x < w; x += 6) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.stroke(); g.beginPath(); g.moveTo(x + h, 0); g.lineTo(x, h); g.stroke(); } });
  grille.wrapS = grille.wrapT = THREE.RepeatWrapping; grille.repeat.set(4, 1);
  const tread = mk(32, 128, (g, w, h) => { g.fillStyle = '#151515'; g.fillRect(0, 0, w, h); g.fillStyle = '#0b0b0b'; for (let y = 0; y < h; y += 8) { g.fillRect(4, y, 10, 3); g.fillRect(18, y + 4, 10, 3); } g.fillRect(14, 0, 4, h); });
  tread.wrapS = tread.wrapT = THREE.RepeatWrapping;
  const sidewall = mk(256, 32, (g, w, h) => { g.fillStyle = '#121212'; g.fillRect(0, 0, w, h); g.fillStyle = '#5a5a5a'; g.font = 'bold 18px Arial'; g.fillText('STREET LEGENDS  R-COMPOUND', 8, 22); });
  TEX = { carbon, grille, tread, sidewall };
  return TEX;
}

// ---------- livery canvas ----------
function drawLivery(canvas, v, len, H, dmgMarks) {
  const g = canvas.getContext('2d'); const W = canvas.width, Hh = canvas.height;
  g.fillStyle = v.paint; g.fillRect(0, 0, W, Hh);
  const c1 = v.liveryColor, c2 = v.liveryColor2;
  // regions: side L = v[0,.25], side R = v[.25,.5], top = v[.5,1]  (canvas y is flipped: top of canvas = v 1)
  const side = (y0, y1, mirrorText) => {
    const h = y1 - y0;
    const Y = f => y0 + (1 - f) * h; // f = height fraction (0 bottom .. 1 roof)
    switch (v.livery) {
      case 2: g.fillStyle = c1; g.fillRect(W * 0.05, Y(0.42), W * 0.9, h * 0.05); g.fillRect(W * 0.05, Y(0.34), W * 0.9, h * 0.02); break;
      case 3: {
        g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(W * 0.5, Y(0.33), h * 0.13, h * 0.13, 0, 0, 7); g.fill();
        g.fillStyle = '#111'; g.font = `bold ${Math.round(h * 0.18)}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.save(); g.translate(W * 0.5, Y(0.33)); if (mirrorText) g.scale(-1, 1); g.fillText(String(v.number), 0, 0); g.restore();
        g.fillStyle = c1; g.fillRect(0, Y(0.2), W, h * 0.05); break;
      }
      case 4: g.fillStyle = c2; g.fillRect(0, Y(0.3), W, h * 0.3); break;
      case 5: { // flames from the front (t=0 -> x=0)
        g.fillStyle = c1;
        for (let k = 0; k < 7; k++) { g.beginPath(); const yb = Y(0.28 + k * 0.03); g.moveTo(0, yb); g.quadraticCurveTo(W * (0.25 + k * 0.03), yb - h * 0.12, W * (0.38 + (k % 3) * 0.05), yb + h * 0.02); g.quadraticCurveTo(W * 0.2, yb + h * 0.06, 0, yb + h * 0.08); g.fill(); }
        g.fillStyle = '#ffd34d'; for (let k = 0; k < 4; k++) { g.beginPath(); const yb = Y(0.3 + k * 0.04); g.moveTo(0, yb); g.quadraticCurveTo(W * 0.18, yb - h * 0.06, W * 0.26, yb + h * 0.01); g.quadraticCurveTo(W * 0.1, yb + h * 0.04, 0, yb + h * 0.05); g.fill(); }
        break;
      }
      case 6: { const s = h * 0.06; for (let x = 0; x < W * 0.3; x += s) for (let yy = 0; yy < 3; yy++) { g.fillStyle = (Math.floor(x / s) + yy) % 2 ? '#111' : '#fff'; g.fillRect(W * 0.62 + x, Y(0.45) + yy * s, s, s); } break; }
      default: break;
    }
  };
  side(Hh * 0.75, Hh, false); // v 0..0.25 -> canvas bottom quarter
  side(Hh * 0.5, Hh * 0.75, true);
  // top view (canvas y 0..Hh*0.5): across width = canvas y
  const T0 = 0, T1 = Hh * 0.5, th = T1 - T0;
  if (v.livery === 1 || v.livery === 3) { g.fillStyle = c1; g.fillRect(0, T0 + th * 0.38, W, th * 0.09); g.fillRect(0, T0 + th * 0.53, W, th * 0.09); }
  if (v.livery === 4) { g.fillStyle = c2; g.fillRect(W * 0.3, T0, W * 0.4, th); }
  if (v.livery === 6) { const s = th * 0.08; for (let x = 0; x < W; x += s) for (let y = 0; y < th; y += s) if ((x / s + y / s) % 2 < 1 && x > W * 0.45 && x < W * 0.6) { g.fillStyle = '#111'; g.fillRect(x, T0 + y, s, s); } }
  for (const s of v.stickers || []) { g.fillStyle = s.color || '#fff'; g.font = `bold ${s.size || 28}px Arial`; g.fillText(s.text, s.u * W, Hh * (1 - s.v)); }
  // damage scratches
  if (dmgMarks) for (const m of dmgMarks) {
    g.strokeStyle = `rgba(${m.dark ? '30,30,30' : '200,200,200'},${0.55})`; g.lineWidth = 1.5;
    for (let k = 0; k < m.n; k++) { const x = m.u * W + (Math.random() - 0.5) * m.r * W, y = Hh * (1 - m.v) + (Math.random() - 0.5) * m.r * Hh * 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.5) * 8); g.stroke(); }
  }
}

function plateTexture(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#f4f4ef'; g.fillRect(0, 0, 256, 64); g.strokeStyle = '#222'; g.lineWidth = 4; g.strokeRect(3, 3, 250, 58);
  g.fillStyle = '#1b3a8a'; g.fillRect(3, 3, 26, 58); g.fillStyle = '#fff'; g.font = 'bold 12px Arial'; g.fillText('SL', 7, 38);
  g.fillStyle = '#111'; g.font = 'bold 38px "Arial Black", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(text).slice(0, 9), 142, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------- the car ----------
export class CarModel {
  constructor(carDef, cfg, spec, opts = {}) {
    this.def = carDef; this.cfg = cfg; this.spec = spec; this.opts = opts;
    this.group = new THREE.Group(); this.group.name = 'car:' + carDef.id;
    this.hoodOpen = 0; this.hoodTarget = 0; this.doorOpen = 0; this.doorTarget = 0;
    this.dmgMarks = []; this.lightsOn = false;
    this.build();
  }

  build() {
    const g = this.group; while (g.children.length) g.remove(g.children[0]);
    this.disposeList = [];
    const def = this.def, cfg = this.cfg, spec = this.spec, v = cfg.visual;
    const st = STYLES[def.body.style] || STYLES.coupe;
    const len = def.body.len, H = def.body.hei, W = def.body.wid * (v.widebody ? 1.0 : 1);
    const L = spec.wheelbase, fb = spec.frontBias, a = L * (1 - fb), b = L * fb;
    const R = spec.tyreRadius, cg = spec.cgHeight + (spec.susp.rideHeight || 0) * 0.2;
    const zF = -(a + (len - L) * st.ohF), zR = zF + len;
    this.zF = zF; this.len = len; this.H = H; this.W = W; this.cg = cg;
    const tOf = z => (z - zF) / len;
    const rh = spec.susp.rideHeight || 0;
    const clear = st.clear + rh;
    const yOff = -cg; // ground in model space
    const tex = sharedTextures();

    // materials
    const liveryCanvas = document.createElement('canvas'); liveryCanvas.width = 1024; liveryCanvas.height = 512;
    drawLivery(liveryCanvas, v, len, H, this.dmgMarks);
    const liveryTex = new THREE.CanvasTexture(liveryCanvas); liveryTex.colorSpace = THREE.SRGBColorSpace; liveryTex.anisotropy = 4;
    this.liveryCanvas = liveryCanvas; this.liveryTex = liveryTex;
    const fin = v.finish;
    const paint = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, map: liveryTex,
      metalness: fin === 'chrome' ? 1 : fin === 'metallic' ? 0.55 : fin === 'pearl' ? 0.3 : 0.05,
      roughness: fin === 'matte' ? 0.62 : fin === 'chrome' ? 0.04 : 0.28,
      clearcoat: fin === 'matte' ? 0 : 1, clearcoatRoughness: 0.06,
      iridescence: fin === 'pearl' ? 0.6 : 0, iridescenceIOR: 1.6,
      envMapIntensity: 1.2,
    });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b0d10, metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.5 + v.tint * 0.48, clearcoat: 1, envMapIntensity: 1.6 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.55, metalness: 0.2 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.08, metalness: 1 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.92, map: tex.tread });
    const rimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(v.rimColor), roughness: 0.22, metalness: 0.9 });
    const interior = new THREE.MeshStandardMaterial({ color: 0x1d1c1e, roughness: 0.8 });
    const carbon = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.carbon, roughness: 0.3, metalness: 0.4 });
    const caliper = new THREE.MeshStandardMaterial({ color: new THREE.Color(v.caliperColor), roughness: 0.4, metalness: 0.3 });
    const disc = new THREE.MeshStandardMaterial({ color: 0x777777, roughness: 0.45, metalness: 0.8 });
    const grilleM = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.grille, roughness: 0.6 });
    const engineM = new THREE.MeshStandardMaterial({ color: 0x6d7076, roughness: 0.45, metalness: 0.7 });
    const engineDark = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.5, metalness: 0.5 });
    const head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.15, roughness: 0.1, metalness: 0.2 });
    const tail = new THREE.MeshStandardMaterial({ color: v.taillights === 2 ? 0x3a0a0a : 0x8a0b0b, emissive: 0xff1010, emissiveIntensity: 0.25, roughness: 0.2 });
    const rev = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.2 });
    this.mats = { paint, glass, trim, chrome, rubber, rimMat, interior, carbon, caliper, head, tail, rev, engineM };
    this.disposeList.push(liveryTex, paint, glass, trim, chrome, rubber, rimMat, interior, carbon, caliper, disc, grilleM, engineM, engineDark, head, tail, rev);

    // ---------- profile ----------
    const yAt = t => sampleLine(st.lower, t) * H;
    const arches = [{ z: -a, r: R + 0.07 }, { z: b, r: R + 0.07 }];
    const bottomY = clear;
    const profile = (topFn, opts2 = {}) => {
      const pts = [];
      const N = 60;
      for (let i = 0; i <= N; i++) { const t = i / N; pts.push([zF + t * len, topFn(t)]); }
      // rear face down
      pts.push([zR - 0.01, bottomY + 0.12]); pts.push([zR - 0.06, bottomY]);
      // bottom with arches (rear -> front)
      const archList = opts2.noArch ? [] : [arches[1], arches[0]];
      for (const ar of archList) {
        const wy = R + rh * 0.3;
        const s = Math.max(-1, Math.min(1, (bottomY - wy) / ar.r));
        const a0 = Math.asin(s);
        for (let k = 0; k <= 16; k++) { const ang = a0 + (Math.PI - 2 * a0) * k / 16; pts.push([ar.z + ar.r * Math.cos(ang), wy + ar.r * Math.sin(ang)]); }
      }
      pts.push([zF + 0.06, bottomY]); pts.push([zF + 0.01, bottomY + 0.1]);
      return new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    };
    // custom UVs: caps get side-view UV, walls get top-view UV
    const self = this;
    const uvGen = (side) => ({
      generateTopUV(geometry, vertices, iA, iB, iC) {
        const f = i => { const x = vertices[i * 3], y = vertices[i * 3 + 1], z = vertices[i * 3 + 2]; const isB = z > 0.001; const s = side === 'auto' ? (isB ? 1 : 0) : side; return new THREE.Vector2((x - zF) / len, s * 0.25 + Math.min(1, Math.max(0, y / H)) * 0.25); };
        return [f(iA), f(iB), f(iC)];
      },
      generateSideWallUV(geometry, vertices, iA, iB, iC, iD) {
        const f = i => new THREE.Vector2((vertices[i * 3] - zF) / len, 0.5 + 0.5 * Math.min(1, Math.max(0, vertices[i * 3 + 2] / self._depth)));
        return [f(iA), f(iB), f(iC), f(iD)];
      },
    });
    const extrude = (shape, depth, bevel, side = 'auto') => {
      this._depth = depth;
      const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8, UVGenerator: uvGen(side) });
      geo.rotateY(-Math.PI / 2); // shape x -> car z, depth -> car -x
      return geo;
    };
    const shapeBody = (geo, xCenter, opts2 = {}) => {
      // position: depth axis now along -x; shift so the panel sits at xCenter
      geo.computeBoundingBox(); const bb = geo.boundingBox; geo.translate(xCenter - (bb.min.x + bb.max.x) / 2, yOff, 0);
      const pos = geo.attributes.position;
      const [rf, rr] = st.round;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i); const y = pos.getY(i) - yOff, z = pos.getZ(i);
        const t = tOf(z);
        let f = 1 - rf * Math.max(0, 1 - t / 0.14) ** 2 - rr * Math.max(0, (t - 0.9) / 0.1) ** 2;
        if (opts2.tumble) f *= 1 - opts2.tumble * Math.max(0, (y - opts2.tumbleFrom) / (H - opts2.tumbleFrom));
        x *= f; pos.setX(i, x);
        if (!opts2.noCrown) {
          const top = yAt(Math.min(1, Math.max(0, t)));
          const nearTop = 1 - Math.min(1, Math.max(0, (top - y) / 0.16));
          const ax = Math.min(1, Math.abs(x) / (W / 2));
          const k = Math.max(0, (ax - 0.55) / 0.45);
          const drop = 0.075 * k * k * nearTop;
          pos.setY(i, pos.getY(i) - drop);
          // pull the shoulder inward a little as it drops
          pos.setX(i, x * (1 - 0.035 * k * k * nearTop));
        }
      }
      geo.computeVertexNormals();
      return geo;
    };

    const sideT = 0.06;
    const bayT = st.bayT;
    const bayDrop = 0.32;
    const coreTop = t => (t > bayT[0] && t < bayT[1]) ? Math.max(yAt(t) - bayDrop, clear + 0.12) : yAt(t);
    // core body (full width, bay region lowered)
    const coreGeo = shapeBody(extrude(profile(coreTop), W - 2 * sideT - 0.06, 0.03), 0);
    const core = new THREE.Mesh(coreGeo, paint); core.castShadow = true; core.receiveShadow = true; g.add(core);
    // side panels (fenders/doors/quarters) left & right
    const bodyParts = [core];
    for (const sgn of [-1, 1]) {
      const sp = shapeBody(extrude(profile(yAt), sideT, 0.035, sgn < 0 ? 0 : 1), sgn * (W / 2 - sideT / 2 - 0.035));
      const m = new THREE.Mesh(sp, paint); m.castShadow = true; g.add(m); bodyParts.push(m);
    }
    this.bodyParts = bodyParts;
    for (const m of bodyParts) m.userData.orig = Float32Array.from(m.geometry.attributes.position.array);

    // hood / engine cover (pivoting)
    {
      const t0 = bayT[0], t1 = bayT[1];
      const pts = []; const N = 20;
      for (let i = 0; i <= N; i++) { const t = t0 + (t1 - t0) * i / N; pts.push(new THREE.Vector2(zF + t * len, yAt(t) + 0.005)); }
      for (let i = N; i >= 0; i--) { const t = t0 + (t1 - t0) * i / N; pts.push(new THREE.Vector2(zF + t * len, yAt(t) - 0.035)); }
      const hoodMat = v.hood === 3 ? carbon : paint;
      const hg = shapeBody(extrude(new THREE.Shape(pts), W - 2 * sideT - 0.12, 0.02, 1), 0);
      const pivotT = st.bay === 'front' ? t1 : t0; // hinge nearer the cabin
      const pz = zF + pivotT * len, py = yAt(pivotT) + yOff;
      hg.translate(0, -py, -pz);
      const hood = new THREE.Mesh(hg, hoodMat); hood.castShadow = true;
      const pivot = new THREE.Group(); pivot.position.set(0, py, pz); pivot.add(hood); g.add(pivot);
      this.hoodPivot = pivot; this.hoodDir = st.bay === 'front' ? -1 : 1;
      // hood details: vents / scoop
      const mid = (t0 + t1) / 2, hz = zF + mid * len - pz, hy = yAt(mid) + yOff - py;
      if (v.hood === 1) for (const s of [-1, 1]) { const vent = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.36), grilleM); vent.position.set(s * W * 0.2, hy + 0.012, hz); pivot.add(vent); }
      if (v.hood === 2) { const sc = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.6), paint); sc.position.set(0, hy + 0.06, hz + 0.05); pivot.add(sc); const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.02), trim); mouth.position.set(0, hy + 0.07, hz - 0.26 * this.hoodDir * -1); pivot.add(mouth); }
      if (cfg.induction === 'super' && st.bay === 'front') { const blower = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.5), engineM); blower.position.set(0, hy + 0.12, hz); const hat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.22), chrome); hat.position.set(0, hy + 0.26, hz - 0.05); pivot.add(blower, hat); }
      // engine bay floor + engine
      const bayLen = (t1 - t0) * len;
      const floorY = Math.max(yAt(mid) - bayDrop, clear + 0.12) + yOff + 0.01;
      const bayFloor = new THREE.Mesh(new THREE.BoxGeometry(W - 2 * sideT - 0.1, 0.02, bayLen), engineDark); bayFloor.position.set(0, floorY, zF + mid * len); g.add(bayFloor);
      this.buildEngine(g, cfg, zF + mid * len, floorY, Math.min(bayLen * 0.75, 0.9), W, { engineM, engineDark, chrome, trim, carbon });
      // fit the engine under the closed hood
      const avail = (yAt(mid) + yOff - 0.05) - floorY;
      const eh = cfg.induction === 'super' ? 0.64 : 0.5;
      this.engineGroup.scale.setScalar(Math.min(1, Math.max(0.35, avail / eh)));
    }

    // cabin / greenhouse
    {
      const pts = st.cabin.map(([t, y]) => new THREE.Vector2(zF + t * len, y * H));
      const t0 = st.cabin[0][0], t1 = st.cabin[st.cabin.length - 1][0];
      for (let i = 10; i >= 0; i--) { const t = t0 + (t1 - t0) * i / 10; pts.push(new THREE.Vector2(zF + t * len, yAt(t) - 0.04)); }
      const cw = W * st.cabW;
      const cg2 = shapeBody(extrude(new THREE.Shape(pts), cw - 0.1, 0.05), 0, { tumble: 0.2, tumbleFrom: sampleLine(st.lower, 0.5) * H, noCrown: true });
      const cabin = new THREE.Mesh(cg2, glass); g.add(cabin); this.cabin = cabin;
      // painted roof panel over the glass
      const r0 = st.cabin[1][0] + 0.01, r1 = st.cabin[2][0] - 0.01;
      const roofPts = []; for (let i = 0; i <= 10; i++) { const t = r0 + (r1 - r0) * i / 10; roofPts.push(new THREE.Vector2(zF + t * len, sampleLine(st.cabin, t) * H + 0.012)); }
      for (let i = 10; i >= 0; i--) { const t = r0 + (r1 - r0) * i / 10; roofPts.push(new THREE.Vector2(zF + t * len, sampleLine(st.cabin, t) * H - 0.03)); }
      const roof = new THREE.Mesh(shapeBody(extrude(new THREE.Shape(roofPts), cw * 0.8, 0.03, 1), 0, { tumble: 0.05, tumbleFrom: 0, noCrown: true }), paint); roof.castShadow = true; g.add(roof);
      bodyParts.push(roof); roof.userData.orig = Float32Array.from(roof.geometry.attributes.position.array);
      // A and C pillars
      const ws = st.cabin[0], rf = st.cabin[1], rr2 = st.cabin[2], rw = st.cabin[3];
      for (const s of [-1, 1]) {
        const pillar = (pa, pb, wdt) => {
          const A = new THREE.Vector3(s * cw * 0.47, pa[1] * H + yOff, zF + pa[0] * len), B = new THREE.Vector3(s * cw * 0.4, pb[1] * H + yOff, zF + pb[0] * len);
          const d = B.clone().sub(A); const m = new THREE.Mesh(new THREE.BoxGeometry(wdt, 0.05, d.length()), paint);
          m.position.copy(A).add(B).multiplyScalar(0.5); m.lookAt(B); g.add(m);
        };
        pillar(ws, rf, 0.07); pillar(rw, rr2, 0.16);
      }
    }

    // doors (overlay slabs that swing out) + dark apertures shown when open
    this.doors = [];
    {
      const d0 = st.doorT[0], d1 = st.doorT[1];
      const sill = clear + 0.12;
      for (const sgn of [-1, 1]) {
        const pts = [];
        for (let i = 0; i <= 12; i++) { const t = d0 + (d1 - d0) * i / 12; pts.push(new THREE.Vector2(zF + t * len, yAt(t) - 0.012)); }
        pts.push(new THREE.Vector2(zF + d1 * len, sill)); pts.push(new THREE.Vector2(zF + d0 * len, sill));
        const geo = shapeBody(extrude(new THREE.Shape(pts.reverse()), 0.03, 0.012, sgn < 0 ? 0 : 1), sgn * (W / 2 + 0.006));
        const hz = zF + d0 * len, hx = sgn * (W / 2);
        geo.translate(-hx, 0, -hz);
        const door = new THREE.Mesh(geo, paint); door.castShadow = true;
        const pivot = new THREE.Group(); pivot.position.set(hx, 0, hz); pivot.add(door); g.add(pivot);
        // handle
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.025, 0.14), chrome); handle.position.set(sgn * 0.025, yAt(d1) + yOff - 0.12, (d1 - d0) * len * 0.75); pivot.add(handle);
        // aperture
        const ap = new THREE.Mesh(new THREE.PlaneGeometry((d1 - d0) * len * 0.96, yAt((d0 + d1) / 2) - sill - 0.04), interior);
        ap.position.set(sgn * (W / 2 + 0.012), (yAt((d0 + d1) / 2) + sill) / 2 + yOff, zF + (d0 + d1) / 2 * len); ap.rotation.y = sgn * Math.PI / 2; ap.visible = false; g.add(ap);
        this.doors.push({ pivot, sgn, ap });
      }
    }

    // front fascia: grille, headlights, splitter
    const noseY = yAt(0.03) + yOff;
    {
      const gw = W * 0.5, grille = new THREE.Mesh(new THREE.BoxGeometry(gw, 0.14, 0.05), grilleM);
      grille.position.set(0, clear + 0.22 + yOff, zF + 0.02); g.add(grille);
      if (cfg.parts.intercooler > 0 || cfg.induction === 'single' || cfg.induction === 'twin') {
        const ic = new THREE.Mesh(new THREE.BoxGeometry(gw * 1.1, 0.16, 0.06), engineM); ic.position.set(0, clear + 0.2 + yOff, zF + 0.09); g.add(ic);
      }
      const hlY = Math.min(noseY - 0.03, yAt(0.06) + yOff - 0.05);
      const hlGeo = v.headlights === 1 ? new THREE.BoxGeometry(0.42, 0.04, 0.1) : new THREE.BoxGeometry(0.36, 0.09, 0.12);
      this.headMeshes = [];
      for (const s of [-1, 1]) {
        const hl = new THREE.Mesh(hlGeo, head); hl.position.set(s * W * 0.33, hlY, zF + 0.1); hl.rotation.y = s * 0.25; g.add(hl); this.headMeshes.push(hl);
        if (v.headlights === 2) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 6, 20), head); ring.position.set(s * W * 0.3, hlY, zF + 0.04); g.add(ring); this.headMeshes.push(ring); }
        const drl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.012, 0.02), head); drl.position.set(s * W * 0.33, hlY - 0.06, zF + 0.06); g.add(drl);
      }
      this.headY = hlY; this.headZ = zF + 0.05;
      // splitter
      if (v.frontBumper >= 1) {
        const sp = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.025, v.frontBumper === 2 ? 0.22 : 0.1), v.frontBumper === 2 ? carbon : trim);
        sp.position.set(0, clear + yOff + 0.01, zF + 0.06); g.add(sp);
        if (v.frontBumper === 2) for (const s of [-1, 1]) { const cn = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, 0.18), carbon); cn.position.set(s * W * 0.44, clear + yOff + 0.18, zF + 0.12); cn.rotation.z = s * 0.3; g.add(cn); }
      }
    }
    // rear fascia: taillights, diffuser, exhaust, plate
    {
      const tY = yAt(0.97) + yOff - 0.08;
      this.tailMeshes = [];
      if (v.taillights === 1) { const bar = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.05, 0.03), tail); bar.position.set(0, tY, zR - 0.015); g.add(bar); this.tailMeshes.push(bar); }
      for (const s of [-1, 1]) {
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.04), tail); tl.position.set(s * W * 0.34, tY, zR - 0.03); g.add(tl); this.tailMeshes.push(tl);
        const rl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.03), rev); rl.position.set(s * W * 0.18, tY - 0.04, zR - 0.02); g.add(rl);
      }
      if (v.rearBumper >= 1) {
        const df = new THREE.Mesh(new THREE.BoxGeometry(W * 0.8, 0.04, 0.3), v.rearBumper === 2 ? carbon : trim); df.position.set(0, clear + yOff + 0.02, zR - 0.1); df.rotation.x = -0.15; g.add(df);
        for (let k = -2; k <= 2; k++) { const fin = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.12, 0.28), trim); fin.position.set(k * W * 0.16, clear + yOff + 0.06, zR - 0.1); g.add(fin); }
      }
      // exhausts
      this.exhausts = [];
      const exN = ['V8', 'V10', 'V12'].includes(ENGINES[cfg.engine].layout) || cfg.induction === 'twin' ? 2 : 1;
      const tipR = cfg.parts.intake >= 2 ? 0.055 : 0.042;
      for (let k = 0; k < exN * (def.body.style === 'supercar' || def.body.style === 'hyper' ? 1 : 1); k++) {
        const sx = exN === 1 ? W * 0.3 : (k === 0 ? -W * 0.32 : W * 0.32);
        for (const dx of (def.racing || def.body.style === 'muscle' ? [-0.06, 0.06] : [0])) {
          const tip = new THREE.Mesh(new THREE.CylinderGeometry(tipR, tipR, 0.16, 14, 1, true), chrome); tip.rotation.x = Math.PI / 2; tip.position.set(sx + dx, clear + yOff + 0.1, zR + 0.02); g.add(tip);
          const inner = new THREE.Mesh(new THREE.CircleGeometry(tipR * 0.85, 12), trim); inner.position.set(sx + dx, clear + yOff + 0.1, zR + 0.0); inner.rotation.y = Math.PI; g.add(inner);
          this.exhausts.push(new THREE.Vector3(sx + dx, clear + yOff + 0.1, zR + 0.1));
        }
      }
      // plates
      const plateTex = plateTexture(v.plate); this.disposeList.push(plateTex);
      const plateM = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.5 });
      const pr = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), plateM); pr.position.set(0, clear + yOff + 0.3, zR + 0.005); g.add(pr);
      const pf = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), plateM); pf.position.set(0, clear + yOff + 0.12, zF - 0.005); pf.rotation.y = Math.PI; g.add(pf);
    }
    // side skirts, mirrors
    if (v.skirts >= 1) for (const s of [-1, 1]) { const sk = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, L * 0.72), v.skirts === 2 ? carbon : trim); sk.position.set(s * (W / 2 + 0.01), clear + yOff + 0.02, (b - a) / 2); g.add(sk); }
    {
      const mt = st.cabin[0][0] + 0.03, my = yAt(mt) + yOff + 0.1;
      for (const s of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.04), trim); arm.position.set(s * (W * st.cabW / 2 + 0.06), my, zF + mt * len); g.add(arm);
        const mir = new THREE.Mesh(v.mirrors === 1 ? new THREE.BoxGeometry(0.05, 0.07, 0.14) : new THREE.BoxGeometry(0.06, 0.1, 0.17), paint);
        mir.position.set(s * (W * st.cabW / 2 + 0.14), my + 0.03, zF + mt * len + 0.03); g.add(mir);
      }
    }
    // dark wheel-arch liners
    for (const ar of arches) {
      const liner = new THREE.Mesh(new THREE.CylinderGeometry(ar.r - 0.01, ar.r - 0.01, W - 0.04, 20, 1, true, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1, side: THREE.DoubleSide }));
      liner.rotation.z = Math.PI / 2; liner.position.set(0, R + rh * 0.3 + yOff, ar.z); g.add(liner);
    }
    // widebody fender flares
    if (v.widebody) for (const ar of arches) for (const s of [-1, 1]) {
      const flare = new THREE.Mesh(new THREE.TorusGeometry(ar.r + 0.02, 0.06, 6, 18, Math.PI), paint);
      flare.rotation.y = Math.PI / 2; flare.position.set(s * (W / 2 + 0.03), R + rh * 0.3 + yOff, ar.z); flare.scale.set(1, 1, 1.6); g.add(flare);
    }
    // spoilers
    this.buildSpoiler(g, v.spoiler, zR, yAt(0.97) + yOff, W, { paint, carbon, trim });

    // neon underglow
    if (v.neon) {
      const nm = new THREE.MeshBasicMaterial({ color: new THREE.Color(v.neon), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.25, len * 0.95), nm); pl.rotation.x = -Math.PI / 2; pl.position.set(0, -cg + 0.02, (zF + zR) / 2); g.add(pl);
      const glow = new THREE.PointLight(new THREE.Color(v.neon), 6, 6, 2); glow.position.set(0, -cg + 0.1, (zF + zR) / 2); g.add(glow);
      this.neon = { pl, glow };
      this.disposeList.push(nm);
    }

    // interior
    this.buildInterior(g, st, { interior, trim, chrome, carbon }, zF, len, H, W, yAt, yOff, clear);

    // NOS bottles (visible through rear glass / in trunk)
    if (cfg.nitro > 0) {
      const bm = new THREE.MeshStandardMaterial({ color: 0x1f5fe0, roughness: 0.25, metalness: 0.6 }); this.disposeList.push(bm);
      const n = cfg.nitro >= 3 ? 2 : 1;
      for (let k = 0; k < n; k++) {
        const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.55, 14), bm); bt.rotation.z = Math.PI / 2;
        bt.position.set((k - (n - 1) / 2) * 0.18 * 2.2, yAt(0.8) + yOff - 0.02, zF + (st.bay === 'rear' ? 0.34 : 0.74) * len);
        const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8), chrome); valve.position.set(0.3, 0, 0); valve.rotation.z = Math.PI / 2; bt.add(valve);
        g.add(bt);
      }
    }

    // wheels
    this.wheels = [];
    const rimR = Math.min(R - 0.05, cfg.rimSize * 0.0254 / 2);
    const tyreW = Math.min(spec.tyre.width, 355) / 1000;
    const trackHalf = spec.track / 2 + (cfg.rimOffset || 0) * 0.002;
    for (let i = 0; i < 4; i++) {
      const front = i < 2, left = i % 2 === 0;
      const wz = front ? -a : b;
      const wFlip = left ? -1 : 1;
      const steerG = new THREE.Group(); steerG.position.set(wFlip * trackHalf, R - cg, wz);
      const spinG = new THREE.Group(); steerG.add(spinG);
      const tyreGeo = this.tyreGeometry(R, rimR, tyreW);
      const tyre = new THREE.Mesh(tyreGeo, rubber); tyre.castShadow = true; tyre.rotation.z = Math.PI / 2; spinG.add(tyre);
      const sw = new THREE.MeshStandardMaterial({ map: tex.sidewall, color: 0xffffff, roughness: 0.9, transparent: true }); this.disposeList.push(sw);
      const rim = this.rimGeometry(v.rims, rimR, tyreW, { rimMat, chrome, trim });
      rim.scale.x = wFlip; spinG.add(rim);
      // brake disc and caliper (don't spin)
      const dR = rimR * 0.82;
      const dsk = new THREE.Mesh(new THREE.CylinderGeometry(dR, dR, 0.028, 24), disc); dsk.rotation.z = Math.PI / 2; dsk.position.x = -wFlip * tyreW * 0.15; steerG.add(dsk);
      const cal = new THREE.Mesh(new THREE.BoxGeometry(0.07, dR * 0.55, dR * 0.4), caliper); cal.position.set(-wFlip * tyreW * 0.1, dR * 0.55, front ? 0.06 : -0.06); steerG.add(cal);
      g.add(steerG);
      this.wheels.push({ steerG, spinG, baseY: R - cg, x: wFlip * trackHalf, z: wz, flip: wFlip });
      void sw;
    }
    this.tyreR = R;
    g.traverse(o => { if (o.isMesh) { o.castShadow = o.castShadow || false; } });
  }

  tyreGeometry(R, rimR, w) {
    const side = Math.max(0.04, R - rimR);
    const pts = [];
    const hw = w / 2;
    pts.push(new THREE.Vector2(rimR - 0.005, -hw * 0.92));
    for (let k = 0; k <= 8; k++) { const a = -Math.PI / 2 + Math.PI * k / 8; pts.push(new THREE.Vector2(R - side * 0.35 + Math.cos(a) * side * 0.35, Math.sin(a) * hw)); }
    pts.push(new THREE.Vector2(rimR - 0.005, hw * 0.92));
    const geo = new THREE.LatheGeometry(pts, 40);
    return geo;
  }

  rimGeometry(style, rimR, w, m) {
    const grp = new THREE.Group();
    const face = w * 0.32;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, w * 0.86, 28, 1, true), m.rimMat); barrel.rotation.z = Math.PI / 2; grp.add(barrel);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR - 0.006, 0.012, 6, 32), style === 'deepdish' ? m.chrome : m.rimMat); lip.rotation.y = Math.PI / 2; lip.position.x = face; grp.add(lip);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.2, rimR * 0.22, 0.05, 16), m.rimMat); hub.rotation.z = Math.PI / 2; hub.position.x = face - 0.02; grp.add(hub);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.1, rimR * 0.1, 0.055, 12), m.chrome); cap.rotation.z = Math.PI / 2; cap.position.x = face - 0.015; grp.add(cap);
    const spokes = { spoke5: 5, spoke6: 6, spoke10: 10, mesh: 14, turbine: 18, race: 6, classic: 8, offroad: 8, deepdish: 5 }[style] || 5;
    const sw = style === 'mesh' ? 0.012 : style === 'turbine' ? 0.018 : style === 'spoke10' ? 0.022 : style === 'offroad' ? 0.05 : 0.04;
    const dish = style === 'deepdish' ? -0.05 : 0;
    for (let k = 0; k < spokes; k++) {
      const ang = k / spokes * Math.PI * 2;
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, rimR * 0.82, sw), m.rimMat);
      sp.position.set(face - 0.03 + dish * 0.5, Math.cos(ang) * rimR * 0.5, Math.sin(ang) * rimR * 0.5);
      sp.rotation.x = -ang; if (style === 'turbine') sp.rotation.y = 0.5; if (style === 'mesh') sp.rotation.x += 0.35;
      grp.add(sp);
      if (style === 'mesh') { const sp2 = sp.clone(); sp2.rotation.x = -ang - 0.35; grp.add(sp2); }
    }
    if (style === 'classic' || style === 'offroad') { const dishM = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.9, rimR * 0.9, 0.02, 28), style === 'classic' ? m.chrome : m.trim); dishM.rotation.z = Math.PI / 2; dishM.position.x = face - 0.06; grp.add(dishM); }
    return grp;
  }

  buildSpoiler(g, type, zR, deckY, W, m) {
    if (!type) return;
    const sp = new THREE.Group();
    if (type === 1) { const d = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.05, 0.16), m.paint); d.position.set(0, deckY + 0.02, zR - 0.12); d.rotation.x = 0.35; sp.add(d); }
    if (type === 2) { const d = new THREE.Mesh(new THREE.BoxGeometry(W * 0.8, 0.03, 0.12), m.carbon); d.position.set(0, deckY + 0.04, zR - 0.18); d.rotation.x = 0.15; sp.add(d); }
    if (type === 3 || type === 4) {
      const wingW = type === 4 ? W * 1.02 : W * 0.92, h = type === 4 ? 0.38 : 0.28;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(wingW, 0.035, 0.32), m.carbon); blade.position.set(0, deckY + h, zR - 0.22); blade.rotation.x = 0.12; sp.add(blade);
      const gurney = new THREE.Mesh(new THREE.BoxGeometry(wingW, 0.04, 0.01), m.carbon); gurney.position.set(0, deckY + h + 0.02, zR - 0.07); sp.add(gurney);
      for (const s of [-1, 1]) {
        const ep = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.18, 0.42), m.carbon); ep.position.set(s * wingW / 2, deckY + h, zR - 0.22); sp.add(ep);
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.02, h, 0.1), m.trim); st.position.set(s * W * 0.25, deckY + h / 2, zR - 0.26); if (type === 4) st.rotation.x = -0.25; sp.add(st);
      }
    }
    g.add(sp);
  }

  buildInterior(g, st, m, zF, len, H, W, yAt, yOff, clear) {
    const ws = st.cabin[0][0];
    const seatZ = zF + (ws + 0.14) * len, floorY = clear + 0.1 + yOff;
    const cw = W * st.cabW;
    // floor & side trims (block the view into the body from the cockpit)
    const floor = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.95, 0.02, len * 0.42), m.interior); floor.position.set(0, floorY, seatZ + 0.15); g.add(floor);
    for (const s of [-1, 1]) { const tr = new THREE.Mesh(new THREE.BoxGeometry(0.03, yAt(ws + 0.15) - clear - 0.1, len * 0.42), m.interior); tr.position.set(s * (cw / 2 - 0.02), (yAt(ws + 0.15) + clear + 0.1) / 2 + yOff, seatZ + 0.15); g.add(tr); }
    // dashboard
    const dashY = yAt(ws) + yOff - 0.02;
    const dash = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.94, 0.16, 0.42), m.interior); dash.position.set(0, dashY - 0.06, zF + ws * len + 0.18); g.add(dash);
    const dashTop = new THREE.Mesh(new THREE.BoxGeometry(cw * 0.94, 0.02, 0.5), m.trim); dashTop.position.set(0, dashY + 0.02, zF + ws * len + 0.16); g.add(dashTop);
    // instrument cluster (live canvas)
    const c = document.createElement('canvas'); c.width = 256; c.height = 96; this.dashCanvas = c;
    const dt = new THREE.CanvasTexture(c); dt.colorSpace = THREE.SRGBColorSpace; this.dashTex = dt; this.disposeList.push(dt);
    const cluster = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.11), new THREE.MeshBasicMaterial({ map: dt, toneMapped: false }));
    const driverX = -cw * 0.22;
    cluster.position.set(driverX, dashY + 0.0, zF + ws * len + 0.39); cluster.rotation.x = -0.35; cluster.rotation.y = Math.PI; g.add(cluster);
    // steering wheel
    const sw = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.018, 8, 28), m.interior); sw.add(ring);
    for (let k = 0; k < 3; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.17, 0.02), m.trim); sp.rotation.z = k * Math.PI * 2 / 3; sp.position.set(Math.sin(k * 2.094) * -0.085, Math.cos(k * 2.094) * 0.085, 0); sw.add(sp); }
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), m.trim); boss.rotation.x = Math.PI / 2; sw.add(boss);
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.022), new THREE.MeshBasicMaterial({ color: 0xff3b1f })); marker.position.y = 0.18; sw.add(marker);
    const swPivot = new THREE.Group(); swPivot.position.set(driverX, dashY - 0.06, zF + ws * len + 0.47); swPivot.rotation.x = -0.35; swPivot.add(sw); g.add(swPivot);
    this.steeringWheel = sw;
    // seats
    for (const s of [-1, 1]) {
      const seat = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), m.interior); base.position.y = 0.06; seat.add(base);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.65, 0.1), m.interior); back.position.set(0, 0.4, 0.25); back.rotation.x = -0.18; seat.add(back);
      const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.12), m.trim); for (const bx of [-0.24, 0.24]) { const b2 = bolster.clone(); b2.position.set(bx, 0.38, 0.22); b2.rotation.x = -0.18; seat.add(b2); }
      seat.position.set(s * cw * 0.22, floorY, seatZ + 0.15); g.add(seat);
    }
    // gear lever + console
    const console = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.6), m.interior); console.position.set(0, floorY + 0.09, seatZ - 0.05); g.add(console);
    const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 6), m.chrome); lever.position.set(0, floorY + 0.24, seatZ - 0.2); g.add(lever);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), m.trim); knob.position.set(0, floorY + 0.32, seatZ - 0.2); g.add(knob);
    // cockpit camera anchor (driver's eyes)
    this.eye = new THREE.Vector3(driverX, floorY + 0.78, seatZ + 0.22);
    this.hoodCam = new THREE.Vector3(0, yAt(ws) + yOff + 0.22, zF + ws * len + 0.1);
    this.bumperCam = new THREE.Vector3(0, clear + yOff + 0.28, zF - 0.05);
  }

  buildEngine(g, cfg, zc, floorY, length, W, m) {
    const eng = ENGINES[cfg.engine];
    const grp = new THREE.Group(); grp.position.set(0, floorY, zc);
    const cyl = eng.cyl, vee = eng.layout.startsWith('V');
    const blockL = Math.min(length, 0.25 + cyl * (vee ? 0.045 : 0.085));
    const block = new THREE.Mesh(new THREE.BoxGeometry(vee ? 0.5 : 0.36, 0.3, blockL), m.engineM); block.position.y = 0.17; grp.add(block);
    const banks = vee ? [-1, 1] : [0];
    const perBank = vee ? cyl / 2 : cyl;
    for (const bnk of banks) {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, blockL * 0.95), m.engineDark);
      head.position.set(bnk * 0.17, 0.36, 0); head.rotation.z = -bnk * 0.5; grp.add(head);
      const cover = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.04, blockL * 0.9), cfg.parts.heads >= 2 ? m.carbon : m.chrome);
      cover.position.set(bnk * 0.2, 0.42, 0); cover.rotation.z = -bnk * 0.5; grp.add(cover);
      for (let k = 0; k < perBank; k++) {
        const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 8), m.trim);
        coil.position.set(bnk * 0.22, 0.46, -blockL * 0.42 + k * blockL * 0.84 / Math.max(1, perBank - 1)); grp.add(coil);
      }
    }
    // intake plenum + runners
    const plenum = new THREE.Mesh(new THREE.BoxGeometry(vee ? 0.2 : 0.12, 0.1, blockL * 0.8), cfg.parts.intake >= 2 ? m.carbon : m.engineM);
    plenum.position.set(vee ? 0 : -0.24, vee ? 0.48 : 0.36, 0); grp.add(plenum);
    // air filter
    const af = new THREE.Mesh(new THREE.CylinderGeometry(cfg.parts.airFilter ? 0.08 : 0.06, cfg.parts.airFilter ? 0.08 : 0.06, cfg.parts.airFilter ? 0.14 : 0.08, 14), cfg.parts.airFilter ? new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.7 }) : m.trim);
    af.rotation.z = Math.PI / 2; af.position.set(-0.3, 0.42, -blockL * 0.4); grp.add(af);
    // turbos
    const turbo = (x, z) => {
      const t = new THREE.Group();
      const snail = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.035, 8, 16), m.chrome); t.add(snail);
      const comp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.07, 14), m.engineM); comp.rotation.x = Math.PI / 2; comp.position.z = 0.06; t.add(comp);
      t.position.set(x, 0.2, z); t.rotation.y = Math.PI / 2; grp.add(t);
    };
    if (cfg.induction === 'single') turbo(0.32, 0);
    if (cfg.induction === 'twin') { turbo(0.32, -blockL * 0.25); turbo(vee ? -0.32 : 0.32, blockL * 0.25); }
    if (cfg.induction === 'super') { const sc = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, blockL * 0.7), m.engineM); sc.position.y = 0.56; grp.add(sc); const pul = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 16), m.chrome); pul.rotation.x = Math.PI / 2; pul.position.set(0, 0.56, -blockL * 0.38); grp.add(pul); }
    // radiator & intercooler pipes hint
    if (cfg.parts.radiator > 0) { const rad = new THREE.Mesh(new THREE.BoxGeometry(W * 0.5, 0.3, 0.04), new THREE.MeshStandardMaterial({ color: 0xb8bcc4, metalness: 0.9, roughness: 0.35 })); rad.position.set(0, 0.25, -length * 0.62); grp.add(rad); }
    this.engineGroup = grp;
    g.add(grp);
  }

  // ---------- runtime ----------
  update(veh, dt, camMode) {
    const spec = veh.spec;
    for (let i = 0; i < 4; i++) {
      const w = veh.wheels[i], wm = this.wheels[i];
      // suspension: local wheel height from compression
      const susLen = w.travel - w.comp;
      wm.steerG.position.y = w.hardpoint.y - susLen + (this.tyreR - spec.tyreRadius);
      wm.steerG.rotation.y = -w.steer;
      wm.spinG.rotation.x = -w.angle;
      wm.steerG.rotation.z = (w.left ? 1 : -1) * (w.camber * Math.PI / 180) * 0.6;
      if (veh.damage.tyres[i] > 0.5) wm.spinG.position.y = Math.sin(w.angle * 1) * 0.01;
    }
    if (this.steeringWheel) this.steeringWheel.rotation.z = -veh.input.steer * 2.4;
    const braking = veh.input.brake > 0.1 && veh.gear !== -1 || veh.input.handbrake > 0;
    this.mats.tail.emissiveIntensity = veh.damage.rearLights ? 0 : (braking ? 3.2 : (this.lightsOn ? 1.2 : 0.25));
    this.mats.head.emissiveIntensity = veh.damage.frontLights ? 0 : (this.lightsOn ? 4 : 0.35);
    this.mats.rev.emissiveIntensity = veh.gear === -1 ? 2.5 : 0;
    // hood / doors animation
    this.hoodOpen += (this.hoodTarget - this.hoodOpen) * Math.min(1, dt * 4);
    this.hoodPivot.rotation.x = this.hoodDir * this.hoodOpen * 1.05 * -1;
    this.doorOpen += (this.doorTarget - this.doorOpen) * Math.min(1, dt * 4);
    for (const d of this.doors) { d.pivot.rotation.y = -d.sgn * this.doorOpen * 1.1; d.ap.visible = this.doorOpen > 0.05; }
    if (this.cabin) this.cabin.visible = camMode !== 'cockpit';
    // dashboard canvas (only when visible)
    if (camMode === 'cockpit' && this.dashCanvas) {
      this.dashT = (this.dashT || 0) + dt;
      if (this.dashT > 0.066) {
        this.dashT = 0;
        const c = this.dashCanvas.getContext('2d'); c.fillStyle = '#05070a'; c.fillRect(0, 0, 256, 96);
        const t = veh.telemetry();
        c.strokeStyle = '#223'; c.lineWidth = 10; c.beginPath(); c.arc(64, 70, 46, Math.PI, 2 * Math.PI); c.stroke();
        c.strokeStyle = t.rpm > t.redline * 0.9 ? '#ff3b1f' : '#29d3ff'; c.beginPath(); c.arc(64, 70, 46, Math.PI, Math.PI + Math.PI * Math.min(1, t.rpm / t.redline)); c.stroke();
        c.fillStyle = '#fff'; c.font = 'bold 34px Arial'; c.textAlign = 'center'; c.fillText(String(Math.round(t.speed)), 180, 52);
        c.font = '12px Arial'; c.fillStyle = '#8aa'; c.fillText('KM/H', 180, 68); c.fillText('x1000', 64, 90);
        c.font = 'bold 26px Arial'; c.fillStyle = '#ffcc00'; c.fillText(t.gear, 64, 66);
        if (t.hasTurbo) { c.fillStyle = '#9cf'; c.font = '12px Arial'; c.fillText(`BOOST ${t.boost.toFixed(2)}`, 180, 88); }
        this.dashTex.needsUpdate = true;
      }
    }
  }

  setLights(on) { this.lightsOn = on; }

  /** dent the body near a local impact point and scratch the paint */
  applyDamage(local, amount) {
    const r = 0.5 + amount * 1.2, depth = Math.min(0.12, amount * 0.35);
    const c = new THREE.Vector3(0, 0, 0);
    const n = local.clone().setY(0); if (n.lengthSq() < 1e-6) return; n.normalize();
    for (const m of this.bodyParts) {
      const pos = m.geometry.attributes.position, orig = m.userData.orig;
      for (let i = 0; i < pos.count; i++) {
        const dx = pos.getX(i) - local.x, dy = pos.getY(i) - local.y, dz = pos.getZ(i) - local.z;
        const d = Math.sqrt(dx * dx + dy * dy * 1.5 + dz * dz); if (d > r) continue;
        const f = (1 - d / r) ** 2 * depth;
        let x = pos.getX(i) - n.x * f, z = pos.getZ(i) - n.z * f, y = pos.getY(i) - f * 0.3;
        // limit total displacement from original
        const ox = orig[i * 3], oy = orig[i * 3 + 1], oz = orig[i * 3 + 2];
        const tot = Math.hypot(x - ox, y - oy, z - oz); if (tot > 0.16) { const k = 0.16 / tot; x = ox + (x - ox) * k; y = oy + (y - oy) * k; z = oz + (z - oz) * k; }
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true; m.geometry.computeVertexNormals();
    }
    void c;
    // scratches on the livery canvas
    const u = (local.z - this.zF) / this.len, vv = Math.max(0, Math.min(0.25, (local.y + this.cg) / this.H * 0.25)) + (local.x > 0 ? 0.25 : 0);
    this.dmgMarks.push({ u, v: vv, r: 0.05 + amount * 0.1, n: 6 + Math.floor(amount * 40), dark: Math.random() < 0.5 });
    if (this.dmgMarks.length > 30) this.dmgMarks.shift();
    drawLivery(this.liveryCanvas, this.cfg.visual, this.len, this.H, this.dmgMarks); this.liveryTex.needsUpdate = true;
  }
  repair() {
    for (const m of this.bodyParts) { m.geometry.attributes.position.array.set(m.userData.orig); m.geometry.attributes.position.needsUpdate = true; m.geometry.computeVertexNormals(); }
    this.dmgMarks = []; drawLivery(this.liveryCanvas, this.cfg.visual, this.len, this.H, this.dmgMarks); this.liveryTex.needsUpdate = true;
  }

  dispose() {
    this.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } });
    for (const d of this.disposeList) d.dispose && d.dispose();
  }
}
