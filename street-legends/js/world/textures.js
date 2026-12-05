// Procedural canvas textures (no downloaded assets): asphalt with lane markings,
// facades, concrete, corrugated metal, terrain detail, water normals, etc.
import * as THREE from '../vendor/three.module.js';
import { mulberry32 } from '../util/noise.js';

const cache = new Map();
let maxAniso = 4;
export function setMaxAnisotropy(a) { maxAniso = a; }

export function canvasTex(key, w, h, draw, { srgb = true, repeat = true } = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  cache.set(key, t);
  return t;
}

function speckle(g, w, h, base, amp, n, seed, size = 1.5) {
  const r = mulberry32(seed);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = (r() - 0.5) * amp;
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    const s = size * (0.5 + r());
    g.fillRect(r() * w, r() * h, s, s);
  }
}
function cracks(g, w, h, n, seed) {
  const r = mulberry32(seed);
  g.strokeStyle = 'rgba(10,10,10,0.35)'; g.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    let x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; g.lineTo(x, y); }
    g.stroke();
  }
}

/** Road surface. Width maps to u 0..1, one texture tile = `tileLen` metres along v. */
export const ROAD_TILE = 24;
export function roadTexture(type) {
  return canvasTex('road_' + type, 256, 1024, (g, w, h) => {
    if (type === 'trail') {
      speckle(g, w, h, '#7a6248', 0.5, 9000, 11, 3);
      const r = mulberry32(5);
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(60,45,30,${0.2 + r() * 0.2})`; g.fillRect(w * (0.22 + r() * 0.06), r() * h, 14, 40 + r() * 80); g.fillRect(w * (0.72 + r() * 0.06), r() * h, 14, 40 + r() * 80); }
      return;
    }
    speckle(g, w, h, type === 'circuit' ? '#3a3b3e' : '#404144', 0.35, 14000, 3 + type.length, 1.6);
    if (type !== 'circuit' && type !== 'drag') cracks(g, w, h, 6, 9);
    // tyre-polished lanes
    g.fillStyle = 'rgba(0,0,0,0.08)';
    const lanes = type === 'highway' ? [0.16, 0.38, 0.62, 0.84] : type === 'drag' ? [0.25, 0.75] : [0.27, 0.73];
    for (const l of lanes) { g.fillRect(w * (l - 0.07), 0, w * 0.04, h); g.fillRect(w * (l + 0.03), 0, w * 0.04, h); }
    const line = (u, col, dash = 0, wid = 0.018) => {
      g.fillStyle = col;
      if (!dash) g.fillRect(w * (u - wid / 2), 0, w * wid, h);
      else for (let y = 0; y < h; y += h / dash) g.fillRect(w * (u - wid / 2), y, w * wid, h / dash * 0.5);
    };
    const white = 'rgba(235,235,230,0.92)', yellow = 'rgba(240,190,40,0.92)';
    if (type === 'highway') { line(0.045, white); line(0.955, white); line(0.27, white, 2); line(0.73, white, 2); line(0.49, yellow, 0, 0.012); line(0.51, yellow, 0, 0.012); }
    else if (type === 'street') { line(0.06, white); line(0.94, white); line(0.488, yellow, 0, 0.012); line(0.512, yellow, 0, 0.012); }
    else if (type === 'circuit') { line(0.035, white, 0, 0.025); line(0.965, white, 0, 0.025); }
    else if (type === 'drag') { line(0.03, white, 0, 0.02); line(0.97, white, 0, 0.02); line(0.5, white, 0, 0.02); }
    else { line(0.07, white); line(0.93, white); line(0.5, type === 'mountain' ? yellow : white, 2, 0.016); }
  });
}
export function asphaltTexture() { return canvasTex('asphalt', 512, 512, (g, w, h) => { speckle(g, w, h, '#45464a', 0.35, 26000, 4, 1.6); cracks(g, w, h, 10, 21); }); }
export function crosswalkTexture() {
  return canvasTex('crosswalk', 256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(235,235,230,0.9)';
    for (let x = 6; x < w; x += 26) g.fillRect(x, 0, 14, h);
  }, { repeat: false });
}
export function sidewalkTexture() {
  return canvasTex('sidewalk', 256, 256, (g, w, h) => {
    speckle(g, w, h, '#a19d96', 0.18, 6000, 31, 1.4);
    g.strokeStyle = 'rgba(60,55,50,0.45)'; g.lineWidth = 2;
    for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  });
}
export function concreteTexture() { return canvasTex('concrete', 256, 256, (g, w, h) => { speckle(g, w, h, '#9a9894', 0.22, 9000, 41, 2); }); }
export function plazaTexture() {
  return canvasTex('plaza', 256, 256, (g, w, h) => {
    speckle(g, w, h, '#b2a58f', 0.15, 4000, 51, 1.4);
    for (let y = 0; y < h; y += 32) for (let x = (y / 32) % 2 * 16; x < w; x += 32) { g.fillStyle = 'rgba(120,80,60,0.18)'; g.fillRect(x, y, 30, 30); }
  });
}
export function grassTexture() {
  return canvasTex('grassDetail', 256, 256, (g, w, h) => {
    speckle(g, w, h, '#d8d8d8', 0.5, 16000, 61, 2.2);
  });
}
export function parkingTexture() {
  return canvasTex('parkdeck', 512, 512, (g, w, h) => {
    speckle(g, w, h, '#77777a', 0.25, 12000, 71, 1.6);
    g.fillStyle = 'rgba(240,240,240,0.85)';
    for (let x = 0; x < w; x += 42) { g.fillRect(x, 0, 4, 150); g.fillRect(x, h - 150, 4, 150); }
  }, { repeat: false });
}

/** Facade: 4 bays x 4 floors per tile (16 m x 14 m). Returns {map, emissive}. */
export function facadeTextures(kind) {
  const map = canvasTex('facade_' + kind, 256, 256, (g, w, h) => {
    if (kind === 'glass') {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#7f97ad'); gr.addColorStop(1, '#4d6276');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2a333c';
      for (let x = 0; x <= w; x += 32) g.fillRect(x - 2, 0, 4, h);
      for (let y = 0; y <= h; y += 64) g.fillRect(0, y - 3, w, 6);
    } else if (kind === 'warehouse') {
      for (let x = 0; x < w; x += 8) { g.fillStyle = x % 16 ? '#bfbfbf' : '#a8a8a8'; g.fillRect(x, 0, 8, h); }
    } else {
      speckle(g, w, h, '#c9c0b1', 0.15, 3000, 81, 2);
      g.fillStyle = '#28323b';
      for (let fx = 0; fx < 4; fx++) for (let fy = 0; fy < 4; fy++) g.fillRect(fx * 64 + 12, fy * 64 + 14, 40, 36);
      g.fillStyle = 'rgba(255,255,255,0.15)';
      for (let fx = 0; fx < 4; fx++) for (let fy = 0; fy < 4; fy++) g.fillRect(fx * 64 + 12, fy * 64 + 14, 40, 4);
    }
  });
  const emissive = canvasTex('facadeE_' + kind, 256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    if (kind === 'warehouse') return;
    const r = mulberry32(kind === 'glass' ? 7 : 8);
    for (let fx = 0; fx < (kind === 'glass' ? 8 : 4); fx++) for (let fy = 0; fy < 4; fy++) {
      if (r() < 0.45) continue;
      const warm = r() < 0.7;
      g.fillStyle = warm ? `rgb(${230 + r() * 25},${180 + r() * 40},${110 + r() * 40})` : `rgb(${170 + r() * 40},${200 + r() * 30},255)`;
      if (kind === 'glass') g.fillRect(fx * 32 + 3, fy * 64 + 4, 26, 56);
      else g.fillRect(fx * 64 + 12, fy * 64 + 14, 40, 36);
    }
  });
  return { map, emissive };
}
export function roofTexture() { return canvasTex('roof', 128, 128, (g, w, h) => speckle(g, w, h, '#5c5d5f', 0.3, 3000, 91, 2)); }
export function containerTexture() {
  return canvasTex('container', 256, 64, (g, w, h) => {
    for (let x = 0; x < w; x += 6) { g.fillStyle = x % 12 ? '#e6e6e6' : '#c4c4c4'; g.fillRect(x, 0, 6, h); }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
  });
}
export function tyreWallTexture() {
  return canvasTex('tyrewall', 128, 64, (g, w, h) => {
    g.fillStyle = '#151515'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) for (let y = 0; y < h; y += 16) { g.fillStyle = '#262626'; g.beginPath(); g.ellipse(x + 16, y + 8, 15, 7, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#0a0a0a'; g.beginPath(); g.ellipse(x + 16, y + 8, 6, 3, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, w, 6); g.fillStyle = '#c62828'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 16, 6);
  });
}
export function curbTexture() {
  return canvasTex('curb', 64, 128, (g, w, h) => { for (let y = 0; y < h; y += 32) { g.fillStyle = (y / 32) % 2 ? '#e8e8e8' : '#d32020'; g.fillRect(0, y, w, 32); } });
}
export function checkerTexture() {
  return canvasTex('checker', 128, 32, (g, w, h) => { for (let x = 0; x < w; x += 8) for (let y = 0; y < h; y += 8) { g.fillStyle = ((x + y) / 8) % 2 ? '#111' : '#eee'; g.fillRect(x, y, 8, 8); } }, { repeat: false });
}
export function waterNormal() {
  return canvasTex('waterN', 256, 256, (g, w, h) => {
    const img = g.createImageData(w, h); const r = mulberry32(99);
    const waves = []; for (let i = 0; i < 18; i++) waves.push([Math.floor(1 + r() * 6), Math.floor(r() * 7) - 3, r() * 6.28, 0.3 + r() * 0.7]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let dx = 0, dy = 0;
      for (const [kx, ky, ph, a] of waves) { const p = (kx * x / w + ky * y / h) * Math.PI * 2 + ph; const c = Math.cos(p) * a; dx += c * kx; dy += c * ky; }
      const k = (y * w + x) * 4;
      img.data[k] = 128 + dx * 4; img.data[k + 1] = 128 + dy * 4; img.data[k + 2] = 255; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { srgb: false });
}
/** Text sign (neon/board). */
export function signTexture(key, text, { w = 1024, h = 256, bg = '#111', fg = '#fff', glow = '#ff2d55', font = 'bold 150px Arial' } = {}) {
  return canvasTex('sign_' + key, w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = glow; g.shadowBlur = 30; g.fillStyle = fg;
    g.fillText(text, w / 2, h / 2 + 6);
  }, { repeat: false });
}
export function arenaTexture() {
  return canvasTex('arena', 1024, 666, (g, w, h) => {
    speckle(g, w, h, '#3c3d40', 0.3, 30000, 111, 1.6);
    g.strokeStyle = 'rgba(240,240,240,0.7)'; g.lineWidth = 6;
    g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.16, h * 0.17, 0, 0, Math.PI * 2); g.stroke();
    g.setLineDash([30, 20]); g.beginPath(); g.ellipse(w / 2, h / 2, w * 0.33, h * 0.36, 0, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    g.strokeStyle = 'rgba(255,200,0,0.75)'; g.lineWidth = 10;
    g.beginPath(); g.ellipse(w * 0.27, h / 2, w * 0.08, h * 0.14, 0, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.ellipse(w * 0.73, h / 2, w * 0.08, h * 0.14, 0, 0, Math.PI * 2); g.stroke();
    // tyre marks
    const r = mulberry32(5); g.strokeStyle = 'rgba(10,10,10,0.25)'; g.lineWidth = 5;
    for (let i = 0; i < 30; i++) { g.beginPath(); g.ellipse(w / 2 + (r() - 0.5) * 300, h / 2 + (r() - 0.5) * 100, 120 + r() * 200, 60 + r() * 120, r(), r() * 6, r() * 6 + 2); g.stroke(); }
    g.font = 'bold 60px Arial'; g.fillStyle = 'rgba(255,255,255,0.6)'; g.textAlign = 'center'; g.fillText('HARBOR DRIFT ARENA', w / 2, 70);
  }, { repeat: false });
}
