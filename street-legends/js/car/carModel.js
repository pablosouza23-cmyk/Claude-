// Procedural 3D car models.
//
// The body is a lofted surface: smooth cross-sections (rocker roll, door bulge, shoulder
// line, crowned hood/deck) swept along the car, closed by rounded nose and tail caps, with
// the wheel arches formed into the surface. Hood (or engine cover), trunk (or tailgate /
// frunk) and both doors are cut out of the same surface, so their seams line up exactly,
// and they open on hinges. The greenhouse is a second loft carrying the windscreen, side
// and rear glass, pillars and roof. Lights are lens pods with reflectors set into the
// surface, the grille and intakes are recessed meshes, mirrors are shaped housings on
// stalks, wings use an airfoil section. Wheels: profiled tyres with tread and sidewall
// lettering, rims with tapered spokes, lug nuts and centre cap, vented discs, calipers,
// hubs, coilovers and control arms. Interior: shaped bucket seats with stitching, padded
// dash, live instrument display, console, gear selector, pedals, door cards, headliner.
// Engine bay: js/car/engineBay.js. Body style silhouettes come from STYLES.
import * as THREE from '../vendor/three.module.js';
import { ENGINES } from '../data/cars.js';
import { buildEngineBay, updateEngineBay } from './engineBay.js';
import { makeCoilover } from './assetCar.js';

// ---------- body style profiles ----------
// lower: top line of the body (hood / belt / deck), t: 0 front .. 1 rear, y as a fraction of height
// cabin: greenhouse outline (windscreen base, roof front, roof rear, rear glass base)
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

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sampleLine = (line, t) => {
  if (t <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) if (t <= line[i][0]) {
    const a = line[i - 1], b = line[i], k0 = (t - a[0]) / (b[0] - a[0]);
    const k = k0 * k0 * (3 - 2 * k0) * 0.6 + k0 * 0.4;
    return a[1] + (b[1] - a[1]) * k;
  }
  return line[line.length - 1][1];
};
const cr = (p0, p1, p2, p3, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
/** smooth curve through points [[x,y]...] sampled at parameter u in [0,1] */
function curveAt(pts, u) {
  const n = pts.length - 1, f = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), t = f - i;
  const P = k => pts[clamp(k, 0, n)];
  return [cr(P(i - 1)[0], P(i)[0], P(i + 1)[0], P(i + 2)[0], t), cr(P(i - 1)[1], P(i)[1], P(i + 1)[1], P(i + 2)[1], t)];
}

// ---------- shared textures ----------
let TEX = null;
function sharedTextures() {
  if (TEX) return TEX;
  const mk = (w, h, draw, rep) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; };
  const carbon = mk(64, 64, (g, w, h) => { for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) { g.fillStyle = ((x + y) / 8) % 2 ? '#1b1d21' : '#2a2d33'; g.fillRect(x, y, 8, 8); g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x, y, 8, 2); } }, [8, 8]);
  const grille = mk(64, 64, (g, w, h) => { g.fillStyle = '#060606'; g.fillRect(0, 0, w, h); g.strokeStyle = '#3c3c3c'; g.lineWidth = 2.2; for (let y = 0; y < h + 8; y += 8) for (let x = 0; x < w + 8; x += 10) { const ox = (y / 8) % 2 ? 5 : 0; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; g.lineTo(x + ox + Math.cos(a) * 4.2, y + Math.sin(a) * 4.2); } g.closePath(); g.stroke(); } }, [6, 2]);
  const tread = mk(64, 256, (g, w, h) => { g.fillStyle = '#161616'; g.fillRect(0, 0, w, h); g.fillStyle = '#080808'; for (let y = 0; y < h; y += 12) { g.beginPath(); g.moveTo(6, y); g.lineTo(26, y + 6); g.lineTo(26, y + 9); g.lineTo(6, y + 3); g.fill(); g.beginPath(); g.moveTo(58, y); g.lineTo(38, y + 6); g.lineTo(38, y + 9); g.lineTo(58, y + 3); g.fill(); } g.fillRect(29, 0, 6, h); g.fillRect(14, 0, 2, h); g.fillRect(48, 0, 2, h); }, [1, 10]);
  const sidewall = mk(1024, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#9a9a9a'; g.font = 'bold 30px Arial'; g.textBaseline = 'middle'; for (let k = 0; k < 2; k++) { g.fillText('STREET LEGENDS', k * 512 + 20, 34); g.font = 'bold 22px Arial'; g.fillText('R-COMPOUND  255/40 ZR18', k * 512 + 270, 34); g.font = 'bold 30px Arial'; } });
  const stitch = mk(128, 128, (g, w, h) => { g.fillStyle = '#2b2b2e'; g.fillRect(0, 0, w, h); for (let i = 0; i < 2000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); } g.strokeStyle = '#c8102e'; g.setLineDash([5, 4]); g.lineWidth = 1.6; for (const x of [22, 106]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } g.strokeStyle = 'rgba(0,0,0,0.5)'; g.setLineDash([]); g.lineWidth = 3; for (let y = 16; y < h; y += 22) { g.beginPath(); g.moveTo(26, y); g.lineTo(102, y); g.stroke(); } }, [2, 2]);
  const disc = mk(128, 128, (g, w) => { g.fillStyle = '#8a8d92'; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(0,0,0,0.35)'; for (let k = 0; k < 400; k++) g.fillRect(Math.random() * w, Math.random() * w, 2, 1); g.fillStyle = '#1b1b1b'; for (let r = 0; r < 3; r++) for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2 + r * 0.13, rr = 38 + r * 9; g.beginPath(); g.arc(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr, 2.2, 0, 7); g.fill(); } g.fillStyle = '#555'; g.beginPath(); g.arc(64, 64, 28, 0, 7); g.fill(); });
  const vents = mk(64, 32, (g, w, h) => { g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, w, h); g.fillStyle = '#2d2d2d'; for (let x = 2; x < w; x += 6) g.fillRect(x, 3, 3, h - 6); }, [3, 1]);
  TEX = { carbon, grille, tread, sidewall, stitch, disc, vents };
  return TEX;
}

// ---------- livery canvas (regions: side L = v 0..0.25, side R = v .25..0.5, top = v .5..1) ----------
function drawLivery(canvas, v, len, H, dmgMarks) {
  const g = canvas.getContext('2d'); const W = canvas.width, Hh = canvas.height;
  g.fillStyle = v.paint; g.fillRect(0, 0, W, Hh);
  const c1 = v.liveryColor, c2 = v.liveryColor2;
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
      case 5: {
        g.fillStyle = c1;
        for (let k = 0; k < 7; k++) { g.beginPath(); const yb = Y(0.28 + k * 0.03); g.moveTo(0, yb); g.quadraticCurveTo(W * (0.25 + k * 0.03), yb - h * 0.12, W * (0.38 + (k % 3) * 0.05), yb + h * 0.02); g.quadraticCurveTo(W * 0.2, yb + h * 0.06, 0, yb + h * 0.08); g.fill(); }
        g.fillStyle = '#ffd34d'; for (let k = 0; k < 4; k++) { g.beginPath(); const yb = Y(0.3 + k * 0.04); g.moveTo(0, yb); g.quadraticCurveTo(W * 0.18, yb - h * 0.06, W * 0.26, yb + h * 0.01); g.quadraticCurveTo(W * 0.1, yb + h * 0.04, 0, yb + h * 0.05); g.fill(); }
        break;
      }
      case 6: { const s = h * 0.06; for (let x = 0; x < W * 0.3; x += s) for (let yy = 0; yy < 3; yy++) { g.fillStyle = (Math.floor(x / s) + yy) % 2 ? '#111' : '#fff'; g.fillRect(W * 0.62 + x, Y(0.45) + yy * s, s, s); } break; }
      default: break;
    }
  };
  side(Hh * 0.75, Hh, false);
  side(Hh * 0.5, Hh * 0.75, true);
  const T0 = 0, th = Hh * 0.5;
  if (v.livery === 1 || v.livery === 3) { g.fillStyle = c1; g.fillRect(0, T0 + th * 0.38, W, th * 0.09); g.fillRect(0, T0 + th * 0.53, W, th * 0.09); }
  if (v.livery === 6) { const s = th * 0.08; for (let x = 0; x < W; x += s) for (let y = 0; y < th; y += s) if ((x / s + y / s) % 2 < 1 && x > W * 0.45 && x < W * 0.6) { g.fillStyle = '#111'; g.fillRect(x, T0 + y, s, s); } }
  for (const s of v.stickers || []) { g.fillStyle = s.color || '#fff'; g.font = `bold ${s.size || 28}px Arial`; g.fillText(s.text, s.u * W, Hh * (1 - s.v)); }
  if (dmgMarks) for (const m of dmgMarks) {
    g.strokeStyle = `rgba(${m.dark ? '30,30,30' : '200,200,200'},0.55)`; g.lineWidth = 1.5;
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

/**
 * Grid surface from a parametric function. Faces can be dropped (keep) and assigned to
 * material groups (matOf). Winding is fixed automatically so normals face away from `centre`.
 */
function gridSurface({ nt, nu, t0, t1, u0, u1, pos, uv, keep, matOf, nMats = 1, centre, tWarp }) {
  const P = [], UV = [], T = [], U = [];
  for (let i = 0; i <= nt; i++) {
    let ft = i / nt; if (tWarp) ft = tWarp(ft);
    const t = t0 + (t1 - t0) * ft;
    for (let j = 0; j <= nu; j++) {
      const u = u0 + (u1 - u0) * j / nu; const p = pos(t, u); P.push(p[0], p[1], p[2]);
      const q = uv ? uv(t, u, p) : [ft, j / nu]; UV.push(q[0], q[1]); T.push(t); U.push(u);
    }
  }
  const idx = Array.from({ length: nMats }, () => []);
  let flipVote = 0;
  const vx = k => new THREE.Vector3(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
  for (let i = 0; i < nt; i++) for (let j = 0; j < nu; j++) {
    const a = i * (nu + 1) + j, b = a + 1, c = a + nu + 1, d = c + 1;
    const tc = (T[a] + T[d]) / 2, uc = (U[a] + U[d]) / 2;
    if (keep && !keep(tc, uc)) continue;
    const m = matOf ? matOf(tc, uc) : 0;
    idx[m].push(a, c, b, b, c, d);
    if (centre && (i * 7 + j) % 5 === 0) {
      const pa = vx(a), n = vx(c).sub(pa).cross(vx(b).sub(pa));
      if (n.lengthSq() > 1e-12) flipVote += Math.sign(n.dot(pa.clone().sub(centre)));
    }
  }
  const all = [], groups = [];
  for (let m = 0; m < nMats; m++) { if (!idx[m].length) continue; groups.push({ start: all.length, count: idx[m].length, materialIndex: m }); all.push(...idx[m]); }
  if (flipVote < 0) for (let k = 0; k < all.length; k += 3) { const tmp = all[k + 1]; all[k + 1] = all[k + 2]; all[k + 2] = tmp; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(all); for (const gr of groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  g.computeVertexNormals();
  return g;
}
const endWarp = f => 0.55 * (0.5 - 0.5 * Math.cos(f * Math.PI)) + 0.45 * f; // denser sampling near the nose and tail
function roundedRect(w, h, r) { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; r = Math.min(r, w / 2, h / 2); s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; }
const extrudeShape = (shape, depth, bevel = 0.004) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 }); g.translate(0, 0, -depth / 2); return g; };
const tubeAlong = (pts, r, seg = 20) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : new THREE.Vector3(...p))), seg, r, 8, false);
function airfoil(chord, thick) {
  const s = new THREE.Shape(); const n = 24, up = [], lo = [];
  for (let i = 0; i <= n; i++) { const x = i / n, yt = 5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4); up.push([x * chord, yt * chord]); lo.push([x * chord, -yt * chord * 0.6]); }
  s.moveTo(up[0][0], up[0][1]); for (const p of up) s.lineTo(p[0], p[1]); for (let i = lo.length - 1; i >= 0; i--) s.lineTo(lo[i][0], lo[i][1]); return s;
}

// ---------- the car ----------
export class CarModel {
  /** camera position used for level-of-detail switching (null = always full detail) */
  static viewer = null;
  constructor(carDef, cfg, spec, opts = {}) {
    this.def = carDef; this.cfg = cfg; this.spec = spec; this.opts = opts;
    this.group = new THREE.Group(); this.group.name = 'car:' + carDef.id;
    this.hoodOpen = 0; this.hoodTarget = 0; this.doorOpen = 0; this.doorTarget = 0; this.trunkOpen = 0; this.trunkTarget = 0;
    this.dmgMarks = []; this.lightsOn = false; this.t = 0;
    this.build();
  }

  build() {
    const g = this.group; while (g.children.length) g.remove(g.children[0]);
    this.disposeList = [];
    const def = this.def, cfg = this.cfg, spec = this.spec, v = cfg.visual;
    const st = STYLES[def.body.style] || STYLES.coupe;
    const len = def.body.len, H = def.body.hei, W = def.body.wid + (v.widebody ? 0.12 : 0);
    const L = spec.wheelbase, fb = spec.frontBias, a = L * (1 - fb), b = L * fb;
    const R = spec.tyreRadius, cg = spec.cgHeight + (spec.susp.rideHeight || 0) * 0.2;
    const zF = -(a + (len - L) * st.ohF), zR = zF + len;
    this.zF = zF; this.len = len; this.H = H; this.W = W; this.cg = cg;
    const rh = spec.susp.rideHeight || 0, clear = st.clear + rh, yOff = -cg;
    const tex = sharedTextures();

    // ---------- materials ----------
    const liveryCanvas = document.createElement('canvas'); liveryCanvas.width = 1024; liveryCanvas.height = 512;
    drawLivery(liveryCanvas, v, len, H, this.dmgMarks);
    const liveryTex = new THREE.CanvasTexture(liveryCanvas); liveryTex.colorSpace = THREE.SRGBColorSpace; liveryTex.anisotropy = 4;
    this.liveryCanvas = liveryCanvas; this.liveryTex = liveryTex;
    const fin = v.finish;
    const paint = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, map: liveryTex, metalness: fin === 'chrome' ? 1 : fin === 'metallic' ? 0.55 : fin === 'pearl' ? 0.3 : 0.05,
      roughness: fin === 'matte' ? 0.62 : fin === 'chrome' ? 0.04 : 0.26, clearcoat: fin === 'matte' ? 0 : 1, clearcoatRoughness: 0.05,
      iridescence: fin === 'pearl' ? 0.6 : 0, iridescenceIOR: 1.6, envMapIntensity: 1.25,
    });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x0b0d10, metalness: 0.15, roughness: 0.03, transparent: true, opacity: 0.42 + v.tint * 0.5, clearcoat: 1, envMapIntensity: 1.8, side: THREE.DoubleSide, depthWrite: false });
    const trim = new THREE.MeshStandardMaterial({ color: 0x0f1012, roughness: 0.55, metalness: 0.2 });
    const gloss = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.12, metalness: 0.3 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe2e4e8, roughness: 0.06, metalness: 1 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, map: tex.tread });
    const sideRubber = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.88 });
    const letters = new THREE.MeshStandardMaterial({ map: tex.sidewall, transparent: true, roughness: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const rimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(v.rimColor), roughness: 0.2, metalness: 0.9 });
    const interior = new THREE.MeshStandardMaterial({ color: 0x1d1c1e, roughness: 0.82 });
    const leather = new THREE.MeshStandardMaterial({ map: tex.stitch, roughness: 0.65 });
    const carbon = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.carbon, roughness: 0.28, metalness: 0.4 });
    const caliper = new THREE.MeshStandardMaterial({ color: new THREE.Color(v.caliperColor), roughness: 0.35, metalness: 0.3 });
    const discM = new THREE.MeshStandardMaterial({ map: tex.disc, roughness: 0.4, metalness: 0.85 });
    const grilleM = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.grille, roughness: 0.6, metalness: 0.3 });
    const ventM = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex.vents, roughness: 0.6 });
    const head = new THREE.MeshPhysicalMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 0.3, roughness: 0.05, metalness: 0.1, transmission: 0, clearcoat: 1 });
    const reflector = new THREE.MeshStandardMaterial({ color: 0xd8dbe0, roughness: 0.15, metalness: 1 });
    const tail = new THREE.MeshPhysicalMaterial({ color: v.taillights === 2 ? 0x2a0606 : 0x7a0a0a, emissive: 0xff1010, emissiveIntensity: 0.25, roughness: 0.15, clearcoat: 1 });
    const rev = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.2 });
    const liner = new THREE.MeshStandardMaterial({ color: 0x070707, roughness: 1, side: THREE.DoubleSide });
    const underside = new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.9, side: THREE.BackSide }); // inner skin of lids, seen only from below
    this.mats = { paint, glass, trim, chrome, rubber, rimMat, interior, carbon, caliper, head, tail, rev, engineM: chrome };
    this.disposeList.push(liveryTex, paint, glass, trim, gloss, chrome, rubber, sideRubber, letters, rimMat, interior, leather, carbon, caliper, discM, grilleM, ventM, head, reflector, tail, rev, liner, underside);

    // ---------- body shape functions ----------
    const yTop = t => sampleLine(st.lower, clamp(t, 0, 1)) * H;
    const [rf, rr] = st.round;
    const hwPlan = t => W / 2 * (1 - rf * Math.max(0, 1 - t / 0.16) ** 2 - rr * Math.max(0, (t - 0.88) / 0.12) ** 2);
    const capF = Math.min(0.05, 0.09 / len), capR = Math.min(0.045, 0.08 / len);
    const capS = t => Math.pow(Math.sin(Math.min(1, t / capF) * Math.PI / 2), 0.3) * Math.pow(Math.sin(Math.min(1, (1 - t) / capR) * Math.PI / 2), 0.3);
    const yBot = t => clear + 0.05 * Math.max(0, 1 - t / 0.1) + 0.06 * Math.max(0, (t - 0.9) / 0.1);
    const yMid = t => (yTop(t) + yBot(t)) / 2;
    const arches = [{ z: -a, r: R + 0.075 }, { z: b, r: R + 0.075 }];
    const wy = R + rh * 0.3;
    const crown = 0.03;
    // fender height over each arch (cars whose wheels reach above the hood line get bulging fenders)
    const fenderY = t => { let f = 0; const z = zF + t * len; for (const ar of arches) { const dz = Math.abs(z - ar.z), rr = ar.r + 0.16; if (dz < rr) { const k = Math.cos(dz / rr * Math.PI / 2); f = Math.max(f, (wy + ar.r + 0.04) * Math.pow(k, 0.6)); } } return f; };
    const yTopSide = t => Math.max(yTop(t), fenderY(t));
    const zOf = t => zF + t * len;
    // side section (u 0 = rocker bottom .. 1 = shoulder) for one side (sgn)
    const sidePts = t => { const hw = hwPlan(t), yb = yBot(t), yt = yTopSide(t); return [[hw * 0.84, yb], [hw * 0.97, yb + 0.045], [hw * 1.0, yb + (yt - yb) * 0.42], [hw * 0.985, yt - 0.075], [hw * 0.94, yt - 0.016]]; };
    const archLift = (x, y, z, hw) => {
      for (const ar of arches) {
        const dz = z - ar.z; if (Math.abs(dz) >= ar.r) continue;
        const top = wy + Math.sqrt(ar.r * ar.r - dz * dz);
        if (Math.abs(x) > hw * 0.55 && y < top) { const k = clamp((Math.abs(x) - hw * 0.55) / (hw * 0.2), 0, 1); y = y + (top - y) * k; }
        if (y >= top && y < top + 0.05 && Math.abs(x) > hw * 0.8) x *= 1 + 0.018 * (1 - (y - top) / 0.05); // fender lip
      }
      return [x, y];
    };
    const capApply = (x, y, t) => { const s = capS(t), ym = yMid(clamp(t, capF, 1 - capR)); return [x * s, ym + (y - ym) * (0.5 + 0.5 * s)]; }; // upright bumper faces
    const sidePos = sgn => (t, u) => {
      const [px, py] = curveAt(sidePts(t), u);
      let [x, y] = archLift(px, py, zOf(t), hwPlan(t));
      [x, y] = capApply(x, y, t);
      return [sgn * x, y + yOff, zOf(t)];
    };
    const topY = (t, ax) => {
      const base = yTop(t) + crown * (1 - ax * ax), fy = fenderY(t) - 0.016;
      const k = fy > base ? Math.min(1, Math.max(0, (ax - 0.5) / 0.35)) : 0; // blend from hood into the fender
      return base + (fy - base) * k * k * (3 - 2 * k) - 0.016 * ax ** 6;
    };
    const topPos = (t, u) => { const hw = hwPlan(t) * 0.94, x = u * hw; const [cx, cy] = capApply(x, topY(t, Math.abs(u)), t); return [cx, cy + yOff, zOf(t)]; };
    const botPos = (t, u) => { const hw = hwPlan(t) * 0.84, x = u * hw; let [px, py] = archLift(x, yBot(t), zOf(t), hwPlan(t)); [px, py] = capApply(px, py, t); return [px, py + yOff, zOf(t)]; };
    const sideUV = sgn => (t, u, p) => [t, (sgn < 0 ? 0 : 0.25) + 0.25 * clamp((p[1] - yOff) / H, 0, 1)];
    const topUV = (t, u) => [t, 0.5 + 0.5 * clamp(u * 0.47 + 0.5, 0, 1)];
    const centre = new THREE.Vector3(0, yMid(0.5) + yOff, zOf(0.5));
    const below = t => new THREE.Vector3(0, clear + yOff - 0.5, zOf(t));               // for lids: outward = up
    const inside = (t, sgn) => new THREE.Vector3(-sgn * 2, yMid(t) + yOff, zOf(t));      // for doors: outward = sideways

    // openings
    const c0 = st.cabin[0][0], c1 = st.cabin[1][0], c2 = st.cabin[2][0], c3 = st.cabin[3][0];
    const [d0, d1] = st.doorT, du0 = 0.2, du1 = 0.985;
    const bayT = st.bay === 'front' ? [st.bayT[0], Math.min(st.bayT[1], c0 - 0.01)] : [Math.max(st.bayT[0], c3 + 0.01), st.bayT[1]];
    const hatch = c3 > 0.93; // hatchback / SUV: the tailgate is the rear glass
    const trunkT = st.bay === 'front' ? (hatch ? null : [c3 + 0.015, 0.965]) : [0.05, c0 - 0.02];
    const cabU = (st.cabW * 0.98) / 0.94;
    const inT = (t, r) => r && t > r[0] && t < r[1];
    const gap = 0.0025;

    const meshOf = (geo, mats, parent = g, cast = true) => { const m = new THREE.Mesh(geo, mats); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };
    const bodyParts = [];
    const paintMesh = (geo, parent) => { const m = meshOf(geo, paint, parent); bodyParts.push(m); return m; };

    // main body: sides, top, underbody
    const NT = 110;
    for (const sgn of [-1, 1]) paintMesh(gridSurface({ nt: NT, nu: 14, t0: 0, t1: 1, u0: 0, u1: 1, pos: sidePos(sgn), uv: sideUV(sgn), centre, tWarp: endWarp, keep: (t, u) => !(inT(t, [d0, d1]) && u > du0 && u < du1) }));
    paintMesh(gridSurface({ nt: NT, nu: 28, t0: 0, t1: 1, u0: -1, u1: 1, pos: topPos, uv: topUV, centre, tWarp: endWarp,
      keep: (t, u) => !(inT(t, bayT) && Math.abs(u) < 0.93) && !(inT(t, trunkT) && Math.abs(u) < 0.9) && !(t > c0 + 0.004 && t < c3 - 0.004 && Math.abs(u) < cabU) }));
    meshOf(gridSurface({ nt: 50, nu: 8, t0: 0, t1: 1, u0: -1, u1: 1, pos: botPos, centre, tWarp: endWarp }), trim, g, false);

    // ---------- hood / engine cover (pivoting) ----------
    {
      const front = st.bay === 'front';
      const hingeT = front ? bayT[1] : bayT[0];
      const [hx, hy, hz] = topPos(hingeT, 0);
      const pivot = new THREE.Group(); pivot.position.set(hx, hy, hz); g.add(pivot);
      const hoodMat = v.hood === 3 ? carbon : paint;
      const geo = gridSurface({ nt: 26, nu: 22, t0: bayT[0] + gap, t1: bayT[1] - gap, u0: -0.93 + gap * 4, u1: 0.93 - gap * 4, pos: topPos, uv: topUV, centre: below((bayT[0] + bayT[1]) / 2) });
      geo.translate(-hx, -hy, -hz);
      const hood = meshOf(geo, hoodMat, pivot); if (hoodMat === paint) bodyParts.push(hood);
      // underside skin so the open hood is not paper-thin
      meshOf(geo, underside, pivot, false);
      const mid = (bayT[0] + bayT[1]) / 2, [mx, my, mz] = topPos(mid, 0);
      if (v.hood === 1) for (const s of [-1, 1]) { const vent = meshOf(extrudeShape(roundedRect(0.26, 0.34, 0.05), 0.02), ventM, pivot); vent.rotation.x = -Math.PI / 2; vent.position.set(mx - hx + s * W * 0.2, my - hy + 0.008, mz - hz); }
      if (v.hood === 2) { const sh = new THREE.Shape(); sh.moveTo(-0.24, 0); sh.quadraticCurveTo(-0.24, 0.11, -0.1, 0.12); sh.lineTo(0.1, 0.12); sh.quadraticCurveTo(0.24, 0.11, 0.24, 0); sh.lineTo(-0.24, 0);
        const sc = meshOf(extrudeShape(sh, 0.62, 0.01), hoodMat, pivot); sc.position.set(0, my - hy - 0.005, mz - hz + (front ? 0.04 : -0.04));
        const mouth = meshOf(extrudeShape(roundedRect(0.38, 0.07, 0.02), 0.02), grilleM, pivot); mouth.position.set(0, my - hy + 0.06, mz - hz + (front ? -0.29 : 0.29)); }
      if (cfg.induction === 'super' && front) { const hole = meshOf(extrudeShape(roundedRect(0.42, 0.3, 0.06), 0.02), trim, pivot); hole.rotation.x = -Math.PI / 2; hole.position.set(0, my - hy + 0.012, mz - hz); }
      this.hoodPivot = pivot; this.hoodDir = front ? -1 : 1;
      // engine bay tub + the detailed engine
      const zb0 = zOf(bayT[0]), zb1 = zOf(bayT[1]), bayL = zb1 - zb0, bayW = hwPlan(mid) * 1.55, floorY = clear + 0.06 + yOff;
      const bTop = Math.min(yTop(bayT[0]), yTop(bayT[1]), yTop(mid)) - 0.05 + yOff;
      const tub = meshOf(new THREE.BoxGeometry(bayW, Math.max(0.1, bTop - floorY), bayL * 0.94), liner, g, false); tub.position.set(0, (floorY + bTop) / 2, (zb0 + zb1) / 2); tub.material = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 1, side: THREE.BackSide }); this.disposeList.push(tub.material);
      const bayH = yTop(mid) + yOff - floorY - 0.03;
      const eg = buildEngineBay(spec.engine, { w: bayW, l: bayL, h: Math.max(0.25, bayH) }, { induction: cfg.induction, nitro: cfg.nitro, intercooler: cfg.parts.intercooler > 0, frontZ: front ? -1 : 1 });
      const sc = clamp(bayH / 0.62, 0.45, 1); eg.scale.setScalar(sc);
      eg.position.set(0, floorY, (zb0 + zb1) / 2); eg.userData.rest = eg.position.clone(); g.add(eg);
      this.engineGroup = eg;
    }

    // ---------- trunk / frunk / tailgate ----------
    if (trunkT) {
      const rear = st.bay === 'front';
      const hingeT = rear ? trunkT[0] : trunkT[1];
      const [hx, hy, hz] = topPos(hingeT, 0);
      const pivot = new THREE.Group(); pivot.position.set(hx, hy, hz); g.add(pivot);
      const geo = gridSurface({ nt: 20, nu: 22, t0: trunkT[0] + gap, t1: trunkT[1] - gap, u0: -0.9 + gap * 4, u1: 0.9 - gap * 4, pos: topPos, uv: topUV, centre: below((trunkT[0] + trunkT[1]) / 2) }); geo.translate(-hx, -hy, -hz);
      bodyParts.push(meshOf(geo, paint, pivot)); meshOf(geo, underside, pivot, false);
      this.trunkPivot = pivot; this.trunkDir = rear ? 1 : -1;
      const tm = (trunkT[0] + trunkT[1]) / 2, tl = (trunkT[1] - trunkT[0]) * len;
      const tTop = Math.min(yTop(trunkT[0]), yTop(trunkT[1]), yTop(tm)) - 0.05, tFloor = clear + 0.08;
      const tub = meshOf(new THREE.BoxGeometry(hwPlan(tm) * 1.45, Math.max(0.08, tTop - tFloor), tl * 0.9), new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 1, side: THREE.BackSide }), g, false);
      tub.position.set(0, (tTop + tFloor) / 2 + yOff, zOf(tm)); this.disposeList.push(tub.material);
      // spare wheel or luggage
      if (rear) { const sp = meshOf(new THREE.TorusGeometry(R * 0.62, R * 0.22, 10, 24), sideRubber, g, false); sp.rotation.x = Math.PI / 2; sp.position.set(0, clear + 0.18 + yOff, zOf(tm)); }
      else { const bag = meshOf(extrudeShape(roundedRect(0.42, 0.24, 0.05), 0.3, 0.02), new THREE.MeshStandardMaterial({ color: 0x2c3e50, roughness: 0.8 }), g, false); bag.position.set(0, clear + 0.25 + yOff, zOf(tm)); }
    }

    // ---------- doors (cut from the body side, with the side window glass) ----------
    this.doors = [];
    const ghPos = (sgn) => (t, s) => {
      const hw = hwPlan(t), base = topY(t, cabU) + yOff, roof = sampleLine(st.cabin, clamp(t, c0, c3)) * H + yOff;
      const hwc = hw * 0.94 * cabU, ang = s * Math.PI / 2;
      const x = hwc * Math.pow(Math.cos(ang), 0.42) * (1 - 0.13 * Math.sin(ang));
      const y = base + Math.max(0, roof - base) * Math.pow(Math.sin(ang), 0.62);
      return [sgn * x, y, zOf(t)];
    };
    for (const sgn of [-1, 1]) {
      const [hx, , hz] = sidePos(sgn)(d0, 0.6);
      const pivot = new THREE.Group(); pivot.position.set(hx, 0, hz); g.add(pivot);
      const geo = gridSurface({ nt: 20, nu: 12, t0: d0 + gap, t1: d1 - gap, u0: du0 + gap * 3, u1: du1, pos: sidePos(sgn), uv: sideUV(sgn), centre: inside((d0 + d1) / 2, sgn) }); geo.translate(-hx, 0, -hz);
      bodyParts.push(meshOf(geo, paint, pivot));
      // inner door card
      const card = geo.clone(); const p = card.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) - sgn * 0.06); card.computeVertexNormals();
      meshOf(card, new THREE.MeshStandardMaterial({ map: tex.stitch, roughness: 0.7, side: THREE.DoubleSide }), pivot, false);
      // window glass in the door
      const wgeo = gridSurface({ nt: 18, nu: 8, t0: Math.max(d0 + gap, c0 + 0.015), t1: Math.min(d1 - gap, c3 - 0.01), u0: 0.03, u1: 0.74, pos: ghPos(sgn), centre: inside((d0 + d1) / 2, sgn) }); wgeo.translate(-hx, 0, -hz);
      meshOf(wgeo, glass, pivot, false);
      // flush handle
      const [px, py, pz] = sidePos(sgn)(d1 - 0.04, 0.86);
      const hnd = meshOf(extrudeShape(roundedRect(0.16, 0.026, 0.012), 0.016, 0.003), chrome, pivot, false);
      hnd.rotation.y = Math.PI / 2; hnd.position.set(px - hx + sgn * 0.004, py, pz - hz);
      this.doors.push({ pivot, sgn });
      // dark aperture lining (visible when the door is open)
      const ap = meshOf(new THREE.PlaneGeometry((d1 - d0) * len * 0.95, (yTop((d0 + d1) / 2) - clear) * 0.85), liner, g, false);
      ap.position.set(sgn * hwPlan((d0 + d1) / 2) * 0.9, (yTop((d0 + d1) / 2) + clear) / 2 + yOff, zOf((d0 + d1) / 2)); ap.rotation.y = Math.PI / 2;
    }

    // ---------- greenhouse: glass, pillars, roof ----------
    {
      const bP = d1; // B pillar at the rear of the front door
      const mat = (t, s) => {
        if (s > 0.8 && t > c1 + 0.01 && t < c2 - 0.01) return 1;                       // roof (paint)
        if (Math.abs(t - c1) < 0.025 && s < 0.92) return 1;                              // A pillar
        if (s < 0.07) return 2;                                                           // belt seal
        if (Math.abs(t - bP) < 0.012 && t < c2) return 2;                                 // B pillar (black)
        if (t > c2 + 0.01 && s < 0.32 && !hatch) return 1;                                // C pillar base
        return 0;                                                                         // glass
      };
      for (const sgn of [-1, 1]) {
        const geo = gridSurface({ nt: 60, nu: 16, t0: c0, t1: c3, u0: 0, u1: 1, pos: ghPos(sgn), uv: (t, s, p) => [t, 0.5 + 0.5 * clamp(p[0] / W + 0.5, 0, 1)], centre, nMats: 3, matOf: mat,
          keep: (t, s) => !(t > d0 && t < d1 && s < 0.74 && s > 0.03) && !(hatch && this && t > c2 + 0.005) });
        const m = meshOf(geo, [glass, paint, gloss]); if (sgn < 0) this.cabin = m; bodyParts.push(m);
      }
      // hatch tailgate: rear glass + frame, hinged at the roof
      if (hatch) {
        const [hx, hy, hz] = ghPos(1)(c2, 1);
        const pivot = new THREE.Group(); pivot.position.set(0, hy, hz); g.add(pivot);
        for (const sgn of [-1, 1]) { const geo = gridSurface({ nt: 14, nu: 16, t0: c2 + 0.005, t1: c3, u0: 0, u1: 1, pos: ghPos(sgn), centre, nMats: 2, matOf: (t, s) => (s < 0.18 || t > c3 - 0.015) ? 1 : 0 }); geo.translate(0, -hy, -hz); meshOf(geo, [glass, paint], pivot); }
        this.trunkPivot = pivot; this.trunkDir = 1; void hx;
      }
      // headliner (hides the body from inside)
      const hl = meshOf(new THREE.PlaneGeometry(hwPlan((c1 + c2) / 2) * 1.5 * st.cabW, (c2 - c1) * len), interior, g, false);
      hl.rotation.x = Math.PI / 2; hl.position.set(0, sampleLine(st.cabin, (c1 + c2) / 2) * H + yOff - 0.03, zOf((c1 + c2) / 2));
    }

    // ---------- front: grille, intakes, headlights, splitter ----------
    const surf = (fn, t, u) => new THREE.Vector3(...fn(t, u));
    const normalAt = (fn, t, u) => { const p = surf(fn, t, u), pt = surf(fn, t + 0.002, u), pu = surf(fn, t, u + 0.01); const n = pt.sub(p).cross(pu.sub(p)).normalize(); return n.dot(p.clone().sub(centre)) < 0 ? n.negate() : n; };
    const place = (mesh, fn, t, u, inset = 0) => { const p = surf(fn, t, u), n = normalAt(fn, t, u); mesh.position.copy(p).addScaledVector(n, -inset); mesh.lookAt(p.clone().add(n)); return mesh; };
    {
      // grille (recessed, follows the nose)
      const gw = W * (def.body.style === 'muscle' || def.body.style === 'classic' ? 0.6 : 0.42), gh = Math.min(0.2, (yTop(0.02) - clear) * 0.45);
      const grille = meshOf(extrudeShape(roundedRect(gw, gh, gh * 0.35), 0.06, 0.006), [grilleM, trim], g, false);
      place(grille, topPos, 0.012, 0, 0.02); grille.position.y = clear + 0.2 + yOff + rh * 0.5;
      const ring = meshOf(new THREE.TorusGeometry(1, 0.012, 6, 48), def.body.style === 'classic' ? chrome : gloss, g, false); ring.scale.set(gw / 2, gh / 2, 1); ring.position.copy(grille.position); ring.quaternion.copy(grille.quaternion);
      // lower intakes
      for (const s of [-1, 1]) { const it = meshOf(extrudeShape(roundedRect(W * 0.14, 0.07, 0.03), 0.05, 0.004), grilleM, g, false); place(it, topPos, 0.006, s * 0.55, 0.02); it.position.y = clear + yOff + 0.13 + rh * 0.5; }
      // headlight pods: lens + reflector + projector + DRL
      this.headMeshes = [];
      const hlU = def.body.style === 'classic' || def.body.style === 'muscle' ? 0.78 : 0.9, hlT = 0.028;
      for (const s of [-1, 1]) {
        const unit = new THREE.Group(); place(unit, sidePos(s), hlT, hlU, 0.032); g.add(unit);
        const round = def.body.style === 'classic' || v.headlights === 2;
        const lens = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), head); lens.rotation.x = Math.PI / 2;
        lens.scale.set(round ? 0.085 : 0.16, round ? 0.085 : 0.055, 0.04); unit.add(lens); this.headMeshes.push(lens);
        const refl = new THREE.Mesh(new THREE.CylinderGeometry(round ? 0.075 : 0.05, 0.03, 0.05, 20, 1, true), reflector); refl.rotation.x = -Math.PI / 2; refl.position.z = -0.012; unit.add(refl);
        const proj = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), chrome); proj.position.set(round ? 0 : s * 0.05, 0, 0.004); unit.add(proj);
        if (v.headlights === 1 || !round) { const drl = new THREE.Mesh(new THREE.TorusGeometry(round ? 0.075 : 0.14, 0.006, 6, 32, round ? Math.PI * 2 : Math.PI * 0.6), head); drl.scale.y = round ? 1 : 0.35; drl.position.z = 0.012; drl.rotation.z = round ? 0 : Math.PI * 1.2; unit.add(drl); this.headMeshes.push(drl); }
      }
      const hp = surf(sidePos(1), hlT, hlU); this.headY = hp.y; this.headZ = hp.z;
      // splitter / lip following the nose outline
      if (v.frontBumper >= 1) {
        const sh = new THREE.Shape(), N = 16, depth = v.frontBumper === 2 ? 0.2 : 0.1;
        for (let i = 0; i <= N; i++) { const t = i / N * 0.12, x = hwPlan(t) * capS(t) * 0.98; sh.lineTo(x, zOf(t) - (v.frontBumper === 2 ? 0.05 : 0.02)); }
        for (let i = N; i >= 0; i--) { const t = i / N * 0.12, x = -hwPlan(t) * capS(t) * 0.98; sh.lineTo(x, zOf(t) - (v.frontBumper === 2 ? 0.05 : 0.02)); }
        const sp = meshOf(new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: false }), v.frontBumper === 2 ? carbon : trim, g); sp.rotation.x = Math.PI / 2; sp.position.y = clear + yOff + 0.01;
        void depth;
        if (v.frontBumper === 2) for (const s of [-1, 1]) { const cn = meshOf(extrudeShape(airfoil(0.18, 0.12), 0.012), carbon, g); cn.rotation.y = Math.PI / 2; cn.position.set(s * hwPlan(0.05) * 0.95, clear + 0.16 + yOff, zOf(0.04)); }
      }
    }

    // ---------- rear: taillights, diffuser, exhausts, plates ----------
    {
      this.tailMeshes = [];
      const tlT = 0.975, tlU = 0.88;
      for (const s of [-1, 1]) {
        const unit = new THREE.Group(); place(unit, sidePos(s), tlT, tlU, 0.015); g.add(unit);
        const lens = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), tail); lens.rotation.x = Math.PI / 2; lens.scale.set(0.17, 0.05, 0.03); unit.add(lens); this.tailMeshes.push(lens);
        const rl = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), rev); rl.rotation.x = Math.PI / 2; rl.scale.set(0.045, 0.025, 0.012); rl.position.set(-s * 0.1, -0.055, 0); unit.add(rl);
      }
      if (v.taillights === 1) { const pts = []; for (let k = 0; k <= 16; k++) pts.push(surf(topPos, 0.988, -0.85 + 1.7 * k / 16).add(new THREE.Vector3(0, -0.035, 0.004))); const bar = meshOf(tubeAlong(pts, 0.012, 32), tail, g, false); this.tailMeshes.push(bar); }
      const zR2 = surf(sidePos(1), 0.995, 0.3).z;
      if (v.rearBumper >= 1) {
        const df = meshOf(extrudeShape(roundedRect(W * 0.78, 0.3, 0.02), 0.02, 0), v.rearBumper === 2 ? carbon : trim, g); df.rotation.x = -Math.PI / 2 + 0.15; df.position.set(0, clear + yOff + 0.03, zR2 - 0.14);
        for (let k = -2; k <= 2; k++) { const fn = meshOf(extrudeShape(roundedRect(0.28, 0.11, 0.03), 0.012, 0.002), trim, g); fn.rotation.y = Math.PI / 2; fn.position.set(k * W * 0.15, clear + yOff + 0.07, zR2 - 0.16); }
      }
      // exhaust tips: hollow pipes with a dark inner bore
      this.exhausts = [];
      const exN = ['V8', 'V10', 'V12'].includes(ENGINES[cfg.engine].layout) || cfg.induction === 'twin' ? 2 : 1;
      const tipR = cfg.parts.exhaust >= 2 ? 0.055 : 0.044;
      const tipGeo = new THREE.LatheGeometry([[tipR * 0.82, 0], [tipR, 0.01], [tipR, 0.17], [tipR * 0.86, 0.175], [tipR * 0.82, 0.12]].map(([x, y]) => new THREE.Vector2(x, y)), 24); tipGeo.rotateX(Math.PI / 2);
      for (let k = 0; k < exN; k++) {
        const sx = exN === 1 ? W * 0.3 : (k === 0 ? -W * 0.3 : W * 0.3);
        for (const dx of (def.racing || def.body.style === 'muscle' ? [-0.065, 0.065] : [0])) {
          const tip = meshOf(tipGeo, chrome, g, false); tip.position.set(sx + dx, clear + yOff + 0.09, zR2 - 0.12);
          const bore = meshOf(new THREE.CircleGeometry(tipR * 0.8, 16), gloss, g, false); bore.position.set(sx + dx, clear + yOff + 0.09, zR2 - 0.04);
          this.exhausts.push(new THREE.Vector3(sx + dx, clear + yOff + 0.09, zR2 + 0.08));
        }
      }
      const plateTex = plateTexture(v.plate); this.disposeList.push(plateTex);
      const plateM = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.5 }); this.disposeList.push(plateM);
      const pr = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), plateM); place(pr, topPos, 0.996, 0, -0.006); pr.position.y = clear + yOff + 0.28; g.add(pr);
      const pf = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), plateM); place(pf, topPos, 0.004, 0, -0.006); pf.position.y = clear + yOff + 0.12; g.add(pf);
    }

    // ---------- mirrors, skirts, arch liners, wing ----------
    {
      const mt = c0 + 0.035;
      for (const s of [-1, 1]) {
        const p = new THREE.Vector3(...ghPos(s)(mt, 0.08));
        const stalk = meshOf(tubeAlong([p, p.clone().add(new THREE.Vector3(s * 0.07, 0.03, 0.02)), p.clone().add(new THREE.Vector3(s * 0.12, 0.05, 0.03))], 0.01, 8), trim, g, false); void stalk;
        const hous = meshOf(new THREE.SphereGeometry(1, 20, 14), paint, g); hous.scale.set(v.mirrors === 1 ? 0.07 : 0.085, v.mirrors === 1 ? 0.045 : 0.06, v.mirrors === 1 ? 0.09 : 0.1); hous.position.copy(p).add(new THREE.Vector3(s * 0.17, 0.06, 0.05));
        const mg = meshOf(new THREE.CircleGeometry(1, 20), chrome, g, false); mg.scale.set(0.075, 0.048, 1); mg.position.copy(hous.position).add(new THREE.Vector3(0, 0, 0.06)); mg.rotation.y = 0;
      }
      if (v.skirts >= 1) for (const s of [-1, 1]) { const sk = meshOf(extrudeShape(roundedRect(L - 2 * R - 0.25, v.skirts === 2 ? 0.08 : 0.06, 0.025), 0.05, 0.008), v.skirts === 2 ? carbon : trim, g); sk.rotation.y = Math.PI / 2; sk.position.set(s * hwPlan(0.5) * 0.97, clear + yOff + 0.03, (b - a) / 2); }
      for (const ar of arches) for (const s of [-1, 1]) { const lw = 0.34, lin = meshOf(new THREE.CylinderGeometry(ar.r - 0.01, ar.r - 0.01, lw, 24, 1, true, 0, Math.PI), liner, g, false); lin.rotation.z = Math.PI / 2; lin.position.set(s * (hwPlan(clamp((ar.z - zF) / len, 0, 1)) - lw / 2 - 0.02), wy + yOff, ar.z); }
      this.buildSpoiler(g, v.spoiler, surf(topPos, 0.985, 0).z, yTop(0.97) + yOff, W, { paint, carbon, trim });
    }

    // neon underglow
    if (v.neon) {
      const nm = new THREE.MeshBasicMaterial({ color: new THREE.Color(v.neon), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.2, len * 0.92), nm); pl.rotation.x = -Math.PI / 2; pl.position.set(0, -cg + 0.02, (zF + zR) / 2); g.add(pl);
      const glow = new THREE.PointLight(new THREE.Color(v.neon), 6, 6, 2); glow.position.set(0, -cg + 0.1, (zF + zR) / 2); g.add(glow);
      this.neon = { pl, glow }; this.disposeList.push(nm);
    }

    // interior
    this.buildInterior(g, st, { interior, leather, trim, chrome, carbon, gloss }, zOf, len, H, W, yTop, yOff, clear, c0, hwPlan);

    // NOS bottles in the trunk
    if (cfg.nitro > 0) {
      const bm = new THREE.MeshStandardMaterial({ color: 0x1f5fe0, roughness: 0.25, metalness: 0.6 }); this.disposeList.push(bm);
      const n = cfg.nitro >= 3 ? 2 : 1, zt = st.bay === 'rear' ? zOf(0.15) : zOf(Math.min(0.9, c3 + 0.06));
      for (let k = 0; k < n; k++) {
        const bt = meshOf(new THREE.CylinderGeometry(0.075, 0.075, 0.5, 18), bm, g, false); bt.rotation.z = Math.PI / 2;
        bt.position.set(0, clear + 0.2 + yOff + k * 0.16, zt);
        const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8), chrome); valve.position.set(0, 0.28, 0); bt.add(valve);
      }
    }

    // ---------- wheels ----------
    this.wheels = [];
    const rimR = Math.min(R - 0.05, cfg.rimSize * 0.0254 / 2);
    const tyreW = Math.min(spec.tyre.width, 355) / 1000;
    const trackHalf = spec.track / 2 + (cfg.rimOffset || 0) * 0.002;
    const tyreGeo = this.tyreGeometry(R, rimR, tyreW), letterGeo = this.letterGeometry(R, rimR, tyreW);
    for (let i = 0; i < 4; i++) {
      const front = i < 2, left = i % 2 === 0, wz = front ? -a : b, out = left ? -1 : 1;
      const steerG = new THREE.Group(); steerG.position.set(out * trackHalf, R - cg, wz);
      const spinG = new THREE.Group(); steerG.add(spinG);
      const tyre = new THREE.Mesh(tyreGeo, [rubber, sideRubber]); tyre.castShadow = true; tyre.rotation.z = Math.PI / 2; spinG.add(tyre);
      const lt = new THREE.Mesh(letterGeo, letters); lt.rotation.z = Math.PI / 2; lt.scale.y = -out; spinG.add(lt);
      const rim = this.rimGeometry(v.rims, rimR, tyreW, { rimMat, chrome, trim }); rim.scale.x = out; spinG.add(rim);
      // vented disc (spins) + hat
      const dR = rimR * 0.84;
      const dsk = new THREE.Mesh(new THREE.CylinderGeometry(dR, dR, 0.028, 32), [discM, discM, discM]); dsk.rotation.z = Math.PI / 2; dsk.position.x = -out * tyreW * 0.12; spinG.add(dsk);
      const hat = new THREE.Mesh(new THREE.CylinderGeometry(dR * 0.42, dR * 0.42, 0.05, 20), chrome); hat.rotation.z = Math.PI / 2; hat.position.x = -out * tyreW * 0.06; spinG.add(hat);
      // caliper (fixed): curved block hugging the disc, with the brand stripe
      const cs = new THREE.Shape(); cs.absarc(0, 0, dR + 0.012, Math.PI * 0.18, Math.PI * 0.62, false); cs.absarc(0, 0, dR - 0.065, Math.PI * 0.62, Math.PI * 0.18, true);
      const calGeo = new THREE.ExtrudeGeometry(cs, { depth: 0.06, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 12 }); calGeo.translate(0, 0, -0.03);
      const cal = new THREE.Mesh(calGeo, caliper); cal.rotation.y = Math.PI / 2; cal.position.x = -out * tyreW * 0.12; if (!front) cal.rotation.x = Math.PI * 0.35; steerG.add(cal);
      // hub, coilover and lower control arm
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 16), trim); hub.rotation.z = Math.PI / 2; hub.position.x = -out * (tyreW * 0.5 + 0.02); steerG.add(hub);
      const co = makeCoilover(0.048, 7); co.position.set(-out * (tyreW * 0.5 + 0.06), 0.04, 0); co.rotation.z = out * 0.12; steerG.add(co);
      const arm = new THREE.Mesh(tubeAlong([[-out * (tyreW * 0.5 + 0.04), -0.08, 0], [-out * (tyreW * 0.5 + 0.2), -0.1, 0.12], [-out * (tyreW * 0.5 + 0.34), -0.12, 0.02]], 0.014, 10), chrome); steerG.add(arm);
      g.add(steerG);
      this.wheels.push({ steerG, spinG, coil: co, baseY: R - cg, x: out * trackHalf, z: wz, flip: out });
    }
    this.tyreR = R;
    this.bodyParts = bodyParts;
    for (const m of bodyParts) m.userData.orig = Float32Array.from(m.geometry.attributes.position.array);

    // ---------- far level of detail: same surfaces at low resolution, a few draw calls ----------
    const near = new THREE.Group(); near.name = 'near';
    while (g.children.length) near.add(g.children[0]);
    const far = new THREE.Group(); far.name = 'far'; far.visible = false;
    const lo = (o) => gridSurface({ ...o, centre });
    const farMesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; far.add(m); return m; };
    for (const sgn of [-1, 1]) farMesh(lo({ nt: 34, nu: 5, t0: 0, t1: 1, u0: 0, u1: 1, pos: sidePos(sgn), uv: sideUV(sgn), tWarp: endWarp }), paint);
    farMesh(lo({ nt: 34, nu: 10, t0: 0, t1: 1, u0: -1, u1: 1, pos: topPos, uv: topUV, tWarp: endWarp, keep: (t, u) => !(t > c0 + 0.004 && t < c3 - 0.004 && Math.abs(u) < cabU) }), paint);
    farMesh(lo({ nt: 12, nu: 2, t0: 0, t1: 1, u0: -1, u1: 1, pos: botPos }), trim);
    for (const sgn of [-1, 1]) farMesh(lo({ nt: 16, nu: 6, t0: c0, t1: c3, u0: 0, u1: 1, pos: ghPos(sgn), nMats: 2, matOf: (t, s) => (s > 0.8 && t > c1 && t < c2) ? 1 : 0 }), [glass, paint]);
    const farTyre = new THREE.CylinderGeometry(R, R, tyreW, 14); farTyre.rotateZ(Math.PI / 2);
    const farRim = new THREE.CylinderGeometry(rimR, rimR, tyreW + 0.01, 10); farRim.rotateZ(Math.PI / 2);
    for (const w of this.wheels) { const t = new THREE.Mesh(farTyre, sideRubber); t.position.set(w.x, w.baseY, w.z); far.add(t); const rm = new THREE.Mesh(farRim, rimMat); rm.position.copy(t.position); far.add(rm); }
    for (const m of [...this.headMeshes, ...this.tailMeshes]) { const c = m.clone(); m.updateWorldMatrix(true, false); near.updateWorldMatrix(true, false); c.applyMatrix4(new THREE.Matrix4().copy(near.matrixWorld).invert().multiply(m.matrixWorld)); far.add(c); }
    g.add(near, far); this.near = near; this.far = far;
  }

  tyreGeometry(R, rimR, w) {
    // tread (material 0) + rounded shoulders and bulging sidewalls (material 1)
    const hw = w / 2, side = Math.max(0.04, R - rimR), pts = [];
    pts.push([rimR - 0.004, -hw * 0.9]);
    for (let k = 0; k <= 6; k++) { const s = k / 6; pts.push([rimR + side * s, -hw * (0.9 + 0.1 * Math.sin(s * Math.PI) * 0.6) - 0.004 * Math.sin(s * Math.PI)]); }
    for (let k = 0; k <= 8; k++) { const ang = -Math.PI / 2 + (Math.PI / 2) * k / 8; pts.push([R - side * 0.22 + Math.cos(ang) * side * 0.22, -hw + side * 0.22 + Math.sin(ang) * side * 0.22 + hw * 0]); }
    const treadStart = pts.length;
    for (let k = 1; k < 10; k++) pts.push([R, -hw * 0.78 + hw * 1.56 * k / 10]);
    const treadEnd = pts.length;
    for (let k = 8; k >= 0; k--) { const ang = Math.PI / 2 - (Math.PI / 2) * k / 8; pts.push([R - side * 0.22 + Math.cos(ang) * side * 0.22, hw - side * 0.22 + Math.sin(ang) * side * 0.22]); }
    for (let k = 6; k >= 0; k--) { const s = k / 6; pts.push([rimR + side * s, hw * (0.9 + 0.06 * Math.sin(s * Math.PI)) + 0.004 * Math.sin(s * Math.PI)]); }
    pts.push([rimR - 0.004, hw * 0.9]);
    const geo = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 56);
    // material groups: tread rows vs the rest
    const segs = 57, rows = pts.length, idx = geo.index.array, perRow = 6;
    void segs; void rows; void perRow;
    geo.clearGroups();
    const tri = idx.length / 3, treadTris = [], otherTris = [];
    for (let k = 0; k < tri; k++) { const vi = idx[k * 3]; const row = vi % pts.length; (row >= treadStart - 1 && row < treadEnd) ? treadTris.push(k) : otherTris.push(k); }
    const newIdx = []; for (const k of treadTris) newIdx.push(idx[k * 3], idx[k * 3 + 1], idx[k * 3 + 2]); const nTread = newIdx.length;
    for (const k of otherTris) newIdx.push(idx[k * 3], idx[k * 3 + 1], idx[k * 3 + 2]);
    geo.setIndex(newIdx); geo.addGroup(0, nTread, 0); geo.addGroup(nTread, newIdx.length - nTread, 1);
    return geo;
  }
  letterGeometry(R, rimR, w) {
    // thin ring on the outer sidewall carrying the lettering texture
    const r0 = rimR + (R - rimR) * 0.35, r1 = rimR + (R - rimR) * 0.75, y = w / 2 * 0.97 + 0.006;
    const geo = new THREE.LatheGeometry([new THREE.Vector2(r0, y), new THREE.Vector2(r1, y)], 64);
    return geo;
  }

  rimGeometry(style, rimR, w, m) {
    const grp = new THREE.Group();
    const face = w * 0.34, dish = style === 'deepdish' ? 0.06 : style === 'classic' ? 0.02 : 0.03;
    // barrel with bead seats and a rolled lip
    const barrel = new THREE.LatheGeometry([[rimR - 0.012, -w * 0.45], [rimR, -w * 0.43], [rimR - 0.025, -w * 0.3], [rimR - 0.025, w * 0.25], [rimR, w * 0.38], [rimR + 0.004, face], [rimR - 0.008, face + 0.01]].map(([x, y]) => new THREE.Vector2(x, y)), 40);
    const br = new THREE.Mesh(barrel, style === 'deepdish' ? m.chrome : m.rimMat); br.rotation.z = -Math.PI / 2; grp.add(br);
    // spokes: tapered extruded arms
    const n = { spoke5: 5, spoke6: 6, spoke10: 10, mesh: 12, turbine: 16, race: 6, classic: 8, offroad: 8, deepdish: 5 }[style] || 5;
    const wIn = style === 'turbine' ? 0.018 : style === 'mesh' ? 0.012 : style === 'offroad' ? 0.05 : style === 'spoke10' ? 0.022 : 0.04;
    const wOut = style === 'turbine' ? 0.03 : style === 'offroad' ? 0.06 : style === 'mesh' ? 0.014 : wIn * 1.35;
    const sh = new THREE.Shape(); sh.moveTo(-wIn / 2, rimR * 0.2); sh.lineTo(-wOut / 2, rimR - 0.03); sh.quadraticCurveTo(0, rimR - 0.02, wOut / 2, rimR - 0.03); sh.lineTo(wIn / 2, rimR * 0.2); sh.lineTo(-wIn / 2, rimR * 0.2);
    const spokeGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.028, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 4 });
    spokeGeo.rotateY(Math.PI / 2);
    for (let k = 0; k < n; k++) {
      const sp = new THREE.Mesh(spokeGeo, m.rimMat); sp.rotation.x = k / n * Math.PI * 2;
      sp.position.x = face - 0.03 - dish;
      if (style === 'turbine') sp.rotation.y = 0.35;
      if (style === 'mesh') { sp.rotation.z = 0.25; const s2 = sp.clone(); s2.rotation.z = -0.25; grp.add(s2); }
      grp.add(sp);
    }
    if (style === 'classic' || style === 'offroad') { const d = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.9, rimR * 0.9, 0.02, 32), style === 'classic' ? m.chrome : m.trim); d.rotation.z = Math.PI / 2; d.position.x = face - 0.06; grp.add(d); }
    // centre: hub face, lug nuts, cap
    const hubF = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [rimR * 0.24, 0], [rimR * 0.27, -0.02], [rimR * 0.2, -0.045]].map(([x, y]) => new THREE.Vector2(x, y)), 24), m.rimMat); hubF.rotation.z = -Math.PI / 2; hubF.position.x = face - 0.012 - dish; grp.add(hubF);
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2, nut = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.024, 6), m.chrome); nut.rotation.z = Math.PI / 2; nut.position.set(face - 0.006 - dish, Math.cos(a) * rimR * 0.16, Math.sin(a) * rimR * 0.16); grp.add(nut); }
    const cap = new THREE.Mesh(new THREE.SphereGeometry(rimR * 0.085, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.chrome); cap.rotation.z = -Math.PI / 2; cap.position.x = face - 0.004 - dish; grp.add(cap);
    return grp;
  }

  buildSpoiler(g, type, zR, deckY, W, m) {
    if (!type) return;
    const sp = new THREE.Group();
    // airfoils: chord along the car (trailing edge to the rear), extruded across the width
    const foil = (chord, thick, width, mat, angle) => { const d = new THREE.Mesh(extrudeShape(airfoil(chord, thick), width, 0.003), mat); d.rotation.set(0, Math.PI / 2, Math.PI - angle); return d; };
    if (type === 1) { const d = foil(0.16, 0.1, W * 0.84, m.paint, 0.35); d.position.set(0, deckY + 0.005, zR - 0.2); sp.add(d); }
    if (type === 2) { const d = foil(0.13, 0.08, W * 0.8, m.carbon, 0.15); d.position.set(0, deckY + 0.035, zR - 0.2); sp.add(d); }
    if (type === 3 || type === 4) {
      const wingW = type === 4 ? W * 1.02 : W * 0.92, h = type === 4 ? 0.36 : 0.27;
      // inverted main plane (downforce) + steeper flap
      const blade = foil(0.32, 0.12, wingW, m.carbon, 0.12); blade.position.set(0, deckY + h, zR - 0.36); sp.add(blade);
      const flap = foil(0.12, 0.1, wingW, m.carbon, 0.6); flap.position.set(0, deckY + h + 0.03, zR - 0.1); sp.add(flap);
      for (const s of [-1, 1]) {
        const ep = new THREE.Mesh(extrudeShape(roundedRect(0.42, 0.18, 0.04), 0.012, 0.002), m.carbon); ep.rotation.y = Math.PI / 2; ep.position.set(s * wingW / 2, deckY + h + 0.02, zR - 0.2); sp.add(ep);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, h, 10), m.trim); post.position.set(s * W * 0.25, deckY + h / 2, zR - 0.2); if (type === 4) post.rotation.x = -0.22; sp.add(post);
      }
    }
    g.add(sp);
  }

  buildInterior(g, st, m, zOf, len, H, W, yTop, yOff, clear, c0, hwPlan) {
    const ws = c0;
    const cw = hwPlan(ws + 0.15) * 2 * st.cabW * 0.92;
    const seatZ = zOf(ws + 0.14) + 0.15, floorY = clear + 0.1 + yOff;
    const tub = new THREE.Mesh(new THREE.BoxGeometry(cw, Math.max(0.2, yTop(ws + 0.15) - clear - 0.08), len * 0.42), new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.95, side: THREE.BackSide }));
    tub.position.set(0, (yTop(ws + 0.15) + clear + 0.1) / 2 + yOff, seatZ + 0.05); g.add(tub); this.disposeList.push(tub.material);
    // dashboard: padded profile extruded across the cabin
    const dashY = yTop(ws) + yOff - 0.02, dz0 = zOf(ws) + 0.08;
    const prof = new THREE.Shape(); prof.moveTo(0, 0); prof.lineTo(0.42, 0); prof.quadraticCurveTo(0.5, -0.02, 0.48, -0.12); prof.lineTo(0.34, -0.3); prof.lineTo(0.05, -0.3); prof.lineTo(0, -0.05);
    const dash = new THREE.Mesh(new THREE.ExtrudeGeometry(prof, { depth: cw * 0.96, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 3 }), m.interior);
    dash.rotation.y = -Math.PI / 2; dash.position.set(cw * 0.48, dashY, dz0); g.add(dash);
    const driverX = -cw * 0.24;
    // instrument cluster: hooded live display
    const c = document.createElement('canvas'); c.width = 256; c.height = 96; this.dashCanvas = c;
    const dt = new THREE.CanvasTexture(c); dt.colorSpace = THREE.SRGBColorSpace; this.dashTex = dt; this.disposeList.push(dt);
    const cluster = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.11), new THREE.MeshBasicMaterial({ map: dt, toneMapped: false }));
    cluster.position.set(driverX, dashY + 0.0, dz0 + 0.3); cluster.rotation.set(-0.35, Math.PI, 0); g.add(cluster);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.34, 20, 1, true, -Math.PI / 2, Math.PI), m.interior); visor.rotation.z = Math.PI / 2; visor.scale.set(1, 1, 0.5); visor.position.set(driverX, dashY + 0.06, dz0 + 0.26); g.add(visor);
    // centre screen + console with gear selector and handbrake
    const scr = new THREE.Mesh(extrudeShape(roundedRect(0.22, 0.13, 0.015), 0.01, 0.002), m.gloss); scr.position.set(0, dashY - 0.12, dz0 + 0.42); scr.rotation.x = 0.3; g.add(scr);
    const cons = new THREE.Mesh(extrudeShape(roundedRect(0.2, 0.2, 0.05), len * 0.22, 0.01), m.interior); cons.position.set(0, floorY + 0.1, seatZ - 0.1); g.add(cons);
    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.05, 0.06, 12), m.leather); boot.position.set(0, floorY + 0.23, seatZ - 0.22); g.add(boot);
    const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.13, 8), m.chrome); lever.position.set(0, floorY + 0.3, seatZ - 0.22); g.add(lever);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.026, 14, 10), m.leather); knob.position.set(0, floorY + 0.37, seatZ - 0.22); g.add(knob);
    const hb = new THREE.Mesh(tubeAlong([[0.07, floorY + 0.21, seatZ], [0.07, floorY + 0.26, seatZ - 0.12], [0.07, floorY + 0.3, seatZ - 0.2]], 0.012, 8), m.trim); g.add(hb);
    // steering wheel: rim, spokes, airbag boss, paddles
    const sw = new THREE.Group();
    sw.add(new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.019, 10, 40), m.leather));
    for (const ang of [Math.PI / 2, -Math.PI / 2, Math.PI]) { const sp = new THREE.Mesh(extrudeShape(roundedRect(0.15, 0.04, 0.015), 0.018, 0.004), m.interior); sp.rotation.z = ang; sp.position.set(Math.cos(ang) * 0.09, Math.sin(ang) * 0.09, 0); sw.add(sp); }
    const boss = new THREE.Mesh(extrudeShape(roundedRect(0.12, 0.09, 0.03), 0.05, 0.01), m.interior); sw.add(boss);
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.025), new THREE.MeshBasicMaterial({ color: 0xff3b1f })); marker.position.y = 0.18; sw.add(marker);
    for (const s of [-1, 1]) { const pad = new THREE.Mesh(extrudeShape(roundedRect(0.05, 0.08, 0.02), 0.006, 0.002), m.carbon); pad.position.set(s * 0.14, 0.02, -0.04); sw.add(pad); }
    const swPivot = new THREE.Group(); swPivot.position.set(driverX, dashY - 0.06, dz0 + 0.38); swPivot.rotation.x = -0.35; swPivot.add(sw); g.add(swPivot);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.25, 12), m.interior); column.rotation.x = Math.PI / 2 - 0.35; column.position.set(driverX, dashY - 0.03, dz0 + 0.26); g.add(column);
    this.steeringWheel = sw;
    // pedals
    this.pedals = {};
    [['clutch', -0.12], ['brake', 0], ['throttle', 0.1]].forEach(([k, dx]) => {
      const pv = new THREE.Group(); pv.position.set(driverX + dx, floorY + 0.4, dz0 + 0.08); g.add(pv);
      const armM = new THREE.Mesh(tubeAlong([[0, 0, 0], [0, -0.15, 0.03], [0, -0.28, 0.06]], 0.008, 8), m.chrome); pv.add(armM);
      const pad = new THREE.Mesh(extrudeShape(roundedRect(k === 'throttle' ? 0.05 : 0.07, k === 'throttle' ? 0.11 : 0.06, 0.01), 0.012, 0.002), m.chrome); pad.position.set(0, -0.29, 0.07); pad.rotation.x = -0.4; pv.add(pad);
      this.pedals[k] = pv;
    });
    // bucket seats: shaped cushion and backrest with side bolsters (stitched leather)
    const seatSide = new THREE.Shape(); seatSide.moveTo(0, 0); seatSide.lineTo(0.48, 0); seatSide.quadraticCurveTo(0.52, 0.02, 0.5, 0.1); seatSide.lineTo(0.12, 0.12); seatSide.lineTo(0.06, 0.74); seatSide.quadraticCurveTo(0.03, 0.8, -0.04, 0.78); seatSide.lineTo(-0.08, 0.1); seatSide.quadraticCurveTo(-0.06, 0, 0, 0);
    const seatGeo = new THREE.ExtrudeGeometry(seatSide, { depth: 0.34, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.04, bevelSegments: 4, curveSegments: 10 });
    seatGeo.translate(0, 0, -0.17); seatGeo.rotateY(Math.PI / 2);
    const bolsterGeo = new THREE.ExtrudeGeometry(seatSide, { depth: 0.06, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3, curveSegments: 8 }); bolsterGeo.rotateY(Math.PI / 2);
    for (const s of [-1, 1]) {
      const seat = new THREE.Group();
      const body = new THREE.Mesh(seatGeo, m.leather); body.rotation.y = Math.PI; seat.add(body);
      for (const bx of [-0.2, 0.2]) { const bo = new THREE.Mesh(bolsterGeo, m.interior); bo.rotation.y = Math.PI; bo.position.x = bx - 0.03; bo.scale.set(1, 1.02, 1.02); bo.position.y = 0.02; seat.add(bo); }
      const headrest = new THREE.Mesh(extrudeShape(roundedRect(0.24, 0.16, 0.06), 0.08, 0.02), m.leather); headrest.position.set(0, 0.86, 0.06); seat.add(headrest);
      seat.position.set(s * cw * 0.24, floorY, seatZ + 0.12); g.add(seat);
    }
    if (this.def.racing) { // roll cage
      const cm = new THREE.MeshStandardMaterial({ color: 0xc8c8c8, metalness: 0.8, roughness: 0.3 }); this.disposeList.push(cm);
      const top = yTop(ws + 0.2) + yOff + 0.35;
      for (const s of [-1, 1]) g.add(new THREE.Mesh(tubeAlong([[s * cw * 0.45, floorY, seatZ + 0.5], [s * cw * 0.45, top, seatZ + 0.45], [s * cw * 0.42, top, seatZ - 0.3], [s * cw * 0.45, floorY + 0.2, seatZ - 0.6]], 0.02, 24), cm));
      g.add(new THREE.Mesh(tubeAlong([[-cw * 0.45, top, seatZ + 0.45], [cw * 0.45, top, seatZ + 0.45]], 0.02, 6), cm));
    }
    // cockpit camera anchors
    this.eye = new THREE.Vector3(driverX, floorY + 0.78, seatZ + 0.22);
    this.hoodCam = new THREE.Vector3(0, yTop(ws) + yOff + 0.22, zOf(ws) + 0.1);
    this.bumperCam = new THREE.Vector3(0, clear + yOff + 0.28, zOf(0) - 0.05);
  }

  // ---------- runtime ----------
  update(veh, dt, camMode) {
    this.t += dt;
    // level of detail: distant cars use the low-resolution body (CarModel.viewer = camera position)
    const vp = CarModel.viewer;
    const isNear = !vp || camMode === 'cockpit' || this.group.position.distanceToSquared(vp) < 45 * 45;
    if (this.near.visible !== isNear) { this.near.visible = isNear; this.far.visible = !isNear; }
    if (!isNear) return;
    const spec = veh.spec;
    for (let i = 0; i < 4; i++) {
      const w = veh.wheels[i], wm = this.wheels[i];
      const susLen = w.travel - w.comp;
      wm.steerG.position.y = w.hardpoint.y - susLen + (this.tyreR - spec.tyreRadius);
      wm.steerG.rotation.y = -w.steer;
      wm.spinG.rotation.x = -w.angle;
      wm.steerG.rotation.z = (w.left ? 1 : -1) * (w.camber * Math.PI / 180) * 0.6;
      if (veh.damage.tyres[i] > 0.5) wm.spinG.position.y = Math.sin(w.angle) * 0.01;
      if (wm.coil) wm.coil.userData.update(Math.max(0.12, 0.24 + susLen * 0.9));
    }
    if (this.steeringWheel) this.steeringWheel.rotation.z = -veh.input.steer * 2.4;
    if (this.pedals) {
      if (this.pedals.throttle) this.pedals.throttle.rotation.x = (veh.input.throttle || 0) * 0.35;
      if (this.pedals.brake) this.pedals.brake.rotation.x = (veh.input.brake || 0) * 0.35;
      if (this.pedals.clutch) this.pedals.clutch.rotation.x = (1 - (veh.clutchEngage ?? 1)) * 0.4;
    }
    const braking = veh.input.brake > 0.1 && veh.gear !== -1 || veh.input.handbrake > 0;
    this.mats.tail.emissiveIntensity = veh.damage.rearLights ? 0 : (braking ? 3.2 : (this.lightsOn ? 1.2 : 0.25));
    this.mats.head.emissiveIntensity = veh.damage.frontLights ? 0 : (this.lightsOn ? 4 : 0.35);
    this.mats.rev.emissiveIntensity = veh.gear === -1 ? 2.5 : 0;
    const k = Math.min(1, dt * 4);
    this.hoodOpen += (this.hoodTarget - this.hoodOpen) * k; this.doorOpen += (this.doorTarget - this.doorOpen) * k; this.trunkOpen += (this.trunkTarget - this.trunkOpen) * k;
    if (this.hoodPivot) this.hoodPivot.rotation.x = -this.hoodDir * this.hoodOpen * 0.95;
    if (this.trunkPivot) this.trunkPivot.rotation.x = -this.trunkDir * this.trunkOpen * 0.9;
    for (const d of this.doors) d.pivot.rotation.y = d.sgn * this.doorOpen * 1.05;
    if (this.cabin) this.cabin.visible = true;
    const tel = veh.telemetry ? veh.telemetry() : { rpm: 0 };
    updateEngineBay(this.engineGroup, { rpm: tel.rpm, load: veh.input.throttle }, this.t);
    if (camMode === 'cockpit' && this.dashCanvas) {
      this.dashT = (this.dashT || 0) + dt;
      if (this.dashT > 0.066) {
        this.dashT = 0;
        const c = this.dashCanvas.getContext('2d'); c.fillStyle = '#05070a'; c.fillRect(0, 0, 256, 96);
        c.strokeStyle = '#223'; c.lineWidth = 10; c.beginPath(); c.arc(64, 70, 46, Math.PI, 2 * Math.PI); c.stroke();
        c.strokeStyle = tel.rpm > tel.redline * 0.9 ? '#ff3b1f' : '#29d3ff'; c.beginPath(); c.arc(64, 70, 46, Math.PI, Math.PI + Math.PI * Math.min(1, tel.rpm / tel.redline)); c.stroke();
        c.fillStyle = '#fff'; c.font = 'bold 34px Arial'; c.textAlign = 'center'; c.fillText(String(Math.round(tel.speed)), 180, 52);
        c.font = '12px Arial'; c.fillStyle = '#8aa'; c.fillText('KM/H', 180, 68); c.fillText('x1000', 64, 90);
        c.font = 'bold 26px Arial'; c.fillStyle = '#ffcc00'; c.fillText(tel.gear, 64, 66);
        if (tel.hasTurbo) { c.fillStyle = '#9cf'; c.font = '12px Arial'; c.fillText(`BOOST ${tel.boost.toFixed(2)}`, 180, 88); }
        this.dashTex.needsUpdate = true;
      }
    }
  }

  setLights(on) { this.lightsOn = on; }

  /** dent the body near a local impact point and scratch the paint */
  applyDamage(local, amount) {
    const r = 0.5 + amount * 1.2, depth = Math.min(0.12, amount * 0.35);
    const n = local.clone().setY(0); if (n.lengthSq() < 1e-6) return; n.normalize();
    for (const m of this.bodyParts) {
      if (m.parent !== this.group) continue; // hinged panels keep their shape (their local space differs)
      const pos = m.geometry.attributes.position, orig = m.userData.orig;
      let changed = false;
      for (let i = 0; i < pos.count; i++) {
        const dx = pos.getX(i) - local.x, dy = pos.getY(i) - local.y, dz = pos.getZ(i) - local.z;
        const d = Math.sqrt(dx * dx + dy * dy * 1.5 + dz * dz); if (d > r) continue;
        const f = (1 - d / r) ** 2 * depth;
        let x = pos.getX(i) - n.x * f, z = pos.getZ(i) - n.z * f, y = pos.getY(i) - f * 0.3;
        const ox = orig[i * 3], oy = orig[i * 3 + 1], oz = orig[i * 3 + 2];
        const tot = Math.hypot(x - ox, y - oy, z - oz); if (tot > 0.16) { const k = 0.16 / tot; x = ox + (x - ox) * k; y = oy + (y - oy) * k; z = oz + (z - oz) * k; }
        pos.setXYZ(i, x, y, z); changed = true;
      }
      if (changed) { pos.needsUpdate = true; m.geometry.computeVertexNormals(); }
    }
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
