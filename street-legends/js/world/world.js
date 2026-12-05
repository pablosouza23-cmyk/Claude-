// World generation and physics queries (no rendering here; see worldView.js).
// Heightmap terrain with stamped roads, bridges/parking decks, static colliders.
import { Vector3, CatmullRomCurve3 } from '../vendor/three.module.js';
import { fbm, ridged, smoothstep, lerp, mulberry32 } from '../util/noise.js';
import { WORLD_HALF, CELL, ROADS, PADS, PARKING, POI, CITY, cityLines, riverX, RIVER_HALF, coastDist } from './layout.js';

const N = Math.round(WORLD_HALF * 2 / CELL) + 1;
const SURF = ['asphalt', 'grass', 'dirt', 'sand', 'rock'];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function baseHeight(x, z) {
  let h = 8 + fbm(x / 700, z / 700) * 22 + fbm(x / 180, z / 180) * 4;
  const dm = Math.hypot(x + 1100, z + 1050);
  const m = 1 - smoothstep(450, 1000, dm);
  if (m > 0) h += m * (35 + ridged(x / 420, z / 420) * 190 + fbm(x / 90, z / 90) * 10);
  // world edges: hills framing north and west
  const e = smoothstep(1250, 1600, -z) + smoothstep(1250, 1600, -x);
  h += e * (60 + 60 * fbm(x / 200, z / 200));
  // flatten zones
  const box = (x0, x1, z0, z1, soft) => {
    const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1);
    return 1 - smoothstep(0, soft, Math.hypot(dx, dz));
  };
  h = lerp(h, 4, box(-CITY.half - 20, CITY.half + 20, -CITY.half - 20, CITY.half + 20, 300));
  h = lerp(h, 3, box(520, 1300, -260, 800, 90));
  h = lerp(h, 8, box(280, 1100, -1470, -720, 110));
  h = lerp(h, 3, box(300, 1220, 840, 960, 70));
  // coast / beach / sea
  const cd = coastDist(x, z);
  if (cd > -170) {
    h = lerp(h, 1.6, smoothstep(-170, -45, cd));
    if (cd > -45) h = lerp(1.6, -16, smoothstep(-45, 160, cd));
  }
  // river channel
  const dr = Math.abs(x - riverX(z));
  if (dr < 70) {
    const t = smoothstep(RIVER_HALF - 4, 70, dr);
    h = lerp(-3.5, Math.max(h, 2.2), t);
  }
  return h;
}

export class World {
  constructor() {
    this.N = N; this.cell = CELL; this.half = WORLD_HALF;
    this.h = new Float32Array(N * N);
    this.roadDist = new Float32Array(N * N).fill(1e9);
    this.roadIdx = new Int16Array(N * N).fill(-1);
    this.roadH = new Float32Array(N * N);
    this.decks = []; this.deckGrid = new Map();
    this.colliders = []; this.colGrid = new Map();
    this.roads = []; this.props = [];
    this._s = { h: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', grip: 1, deck: false, water: false };
    this.generate();
  }

  idx(i, j) { return j * N + i; }
  toGrid(x) { return (x + WORLD_HALF) / CELL; }

  generate() {
    const t0 = Date.now();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * CELL - WORLD_HALF, z = j * CELL - WORLD_HALF;
      this.h[j * N + i] = baseHeight(x, z);
    }
    this.buildRoads();
    this.stampRoads();
    this.stampPads();
    this.stampCity();
    this.buildParking();
    this.buildColliders();
    this.genTime = Date.now() - t0;
  }

  // ---------- roads ----------
  buildRoads() {
    ROADS.forEach((def, ri) => {
      const curve = new CatmullRomCurve3(def.pts.map(p => new Vector3(p[0], 0, p[1])), !!def.closed, 'centripetal', 0.5);
      const len = curve.getLength();
      const n = Math.max(8, Math.ceil(len / 4));
      let pts = curve.getSpacedPoints(n);
      if (def.closed) pts = pts.slice(0, -1);
      const ds = len / n;
      const bridge = pts.map(p => Math.abs(p.x - riverX(p.z)) < RIVER_HALF + 16);
      let h = pts.map(p => def.flat !== undefined ? def.flat : baseHeight(p.x, p.z));
      if (def.flat === undefined) {
        // bridge spans: interpolate over the river
        this.fillSpans(h, bridge, def.closed);
        h = this.smooth(h, def.smooth || 20, def.closed);
        // pin heights where this road meets roads already built, or enters the city
        const pin = new Array(pts.length).fill(null);
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          if (Math.max(Math.abs(p.x), Math.abs(p.z)) <= CITY.half + 4) { pin[i] = 4; continue; }
          const isEnd = !def.closed && (i < 3 || i > pts.length - 4);
          let bd = Infinity;
          for (const o of this.roads) {
            const lim = isEnd ? 30 : (o.hw + def.hw) * 0.7;
            for (let q = 0; q < o.pts.length; q++) {
              const dx = o.pts[q].x - p.x, dz = o.pts[q].z - p.z;
              if (Math.abs(dx) > lim || Math.abs(dz) > lim) continue;
              const d = Math.hypot(dx, dz);
              if (d < lim && d < bd) { bd = d; pin[i] = o.h[q]; }
            }
          }
          if (pin[i] === null && bridge[i]) pin[i] = Math.max(h[i], 5.5);
        }
        for (let i = 0; i < pts.length; i++) if (pin[i] !== null) h[i] = pin[i];
        const g = (def.maxGrade || (def.type === 'street' ? 0.1 : 0.08)) * ds;
        const n = h.length, laps = def.closed ? 2 : 1;
        for (let pass = 0; pass < 4; pass++) {
          for (let k = 1; k < n * laps; k++) { const i = k % n, pv = (k - 1) % n; if (pin[i] === null) h[i] = clamp(h[i], h[pv] - g, h[pv] + g); }
          for (let k = n * laps - 2; k >= 0; k--) { const i = k % n, nx = (k + 1) % n; if (pin[i] === null) h[i] = clamp(h[i], h[nx] - g, h[nx] + g); }
        }
        for (let k = 1; k < n * laps; k++) { const i = k % n, pv = (k - 1) % n; if (pin[i] === null) h[i] = clamp(h[i], h[pv] - g, h[pv] + g); }
        for (let i = 0; i < h.length; i++) if (pin[i] === null) h[i] = Math.max(h[i], bridge[i] ? 5.5 : 1.8);
      }
      // tangents
      const tangents = pts.map((p, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        const t = new Vector3().subVectors(def.closed ? pts[(i + 1) % pts.length] : b, def.closed ? pts[(i - 1 + pts.length) % pts.length] : a);
        t.y = 0; return t.normalize();
      });
      const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
      const road = { def, id: def.id, idx: ri, hw: def.hw, pts, h, tangents, bridge, closed: !!def.closed, length: len, cum, surface: def.surface || 'asphalt' };
      this.roads.push(road);
    });
    // bridge decks
    for (const r of this.roads) {
      for (let i = 0; i < r.pts.length - 1; i++) {
        if (!(r.bridge[i] || r.bridge[i + 1])) continue;
        this.addDeck(r.pts[i].x, r.pts[i].z, r.h[i], r.pts[i + 1].x, r.pts[i + 1].z, r.h[i + 1], r.hw + 1.2, 'bridge');
      }
    }
  }
  fillSpans(h, flag, closed) {
    const n = h.length;
    let i = 0;
    while (i < n) {
      if (!flag[i]) { i++; continue; }
      let j = i; while (j < n && flag[j]) j++;
      const a = i > 0 ? h[i - 1] : (j < n ? h[j] : 5);
      const b = j < n ? h[j] : a;
      const top = Math.max(a, b, 5.5);
      for (let k = i; k < j; k++) { const t = (k - i + 1) / (j - i + 1); h[k] = Math.max(top - 0.5 * Math.sin(t * Math.PI) * 0, lerp(a, b, t)); }
      i = j;
    }
  }
  smooth(h, w, closed) {
    const n = h.length, out = new Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let k = -w; k <= w; k++) {
        let j = i + k;
        if (closed) j = (j + n) % n; else if (j < 0 || j >= n) continue;
        s += h[j]; c++;
      }
      out[i] = s / c;
    }
    return out;
  }
  stampRoads() {
    const blend = 16;
    for (const r of this.roads) {
      const R = r.hw + 3 + blend;
      const steps = r.closed ? r.pts.length : r.pts.length - 1;
      for (let s = 0; s < steps; s++) {
        const a = r.pts[s], b = r.pts[(s + 1) % r.pts.length];
        const ha = r.h[s], hb = r.h[(s + 1) % r.pts.length];
        const bridged = r.bridge[s] && r.bridge[(s + 1) % r.pts.length];
        const minX = Math.min(a.x, b.x) - R, maxX = Math.max(a.x, b.x) + R, minZ = Math.min(a.z, b.z) - R, maxZ = Math.max(a.z, b.z) + R;
        const i0 = Math.max(0, Math.floor(this.toGrid(minX))), i1 = Math.min(N - 1, Math.ceil(this.toGrid(maxX)));
        const j0 = Math.max(0, Math.floor(this.toGrid(minZ))), j1 = Math.min(N - 1, Math.ceil(this.toGrid(maxZ)));
        const abx = b.x - a.x, abz = b.z - a.z, l2 = abx * abx + abz * abz || 1;
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const x = i * CELL - WORLD_HALF, z = j * CELL - WORLD_HALF;
          const t = clamp(((x - a.x) * abx + (z - a.z) * abz) / l2, 0, 1);
          const px = a.x + abx * t, pz = a.z + abz * t;
          const d = Math.hypot(x - px, z - pz);
          if (d > R) continue;
          const k = j * N + i;
          if (bridged && d < r.hw + 3) continue; // leave the river channel under the deck
          if (d < this.roadDist[k]) { this.roadDist[k] = d; this.roadIdx[k] = r.idx; this.roadH[k] = lerp(ha, hb, t); }
        }
      }
    }
    for (let k = 0; k < N * N; k++) {
      const d = this.roadDist[k]; if (d > 1e8) continue;
      const r = this.roads[this.roadIdx[k]];
      const inner = r.hw + 3;
      if (d <= inner) this.h[k] = this.roadH[k] - 0.02;
      else { const t = smoothstep(inner, inner + blend, d); this.h[k] = lerp(this.roadH[k] - 0.02, this.h[k], t); }
    }
  }
  stampPads() {
    this.pads = PADS.map(p => ({ ...p }));
    for (const g of POI.gasStations) this.pads.push({ id: 'gas', name: 'Fuel Station', x: g.x, z: g.z, w: 34, d: 26, h: null, surface: 'asphalt' });
    for (const p of this.pads) {
      if (p.h === null) p.h = this.heightAt(p.x, p.z);
      const soft = 14;
      const i0 = Math.floor(this.toGrid(p.x - p.w / 2 - soft)), i1 = Math.ceil(this.toGrid(p.x + p.w / 2 + soft));
      const j0 = Math.floor(this.toGrid(p.z - p.d / 2 - soft)), j1 = Math.ceil(this.toGrid(p.z + p.d / 2 + soft));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = i * CELL - WORLD_HALF, z = j * CELL - WORLD_HALF;
        const dx = Math.max(Math.abs(x - p.x) - p.w / 2, 0), dz = Math.max(Math.abs(z - p.z) - p.d / 2, 0);
        const t = smoothstep(0, soft, Math.hypot(dx, dz)), k = j * N + i;
        if (this.roadIdx[k] >= 0 && this.roadDist[k] < this.roads[this.roadIdx[k]].hw + 3) continue; // roads keep their profile
        this.h[k] = lerp(p.h, this.h[k], t);
      }
    }
  }
  stampCity() {
    // raise sidewalks inside each city block by 0.15 m
    const s = CITY.street;
    this.blocks = [];
    for (let a = 0; a < cityLines.length - 1; a++) for (let b = 0; b < cityLines.length - 1; b++) {
      const x0 = cityLines[a] + s, x1 = cityLines[a + 1] - s, z0 = cityLines[b] + s, z1 = cityLines[b + 1] - s;
      this.blocks.push({ x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 });
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i * CELL - WORLD_HALF, z = j * CELL - WORLD_HALF;
      if (Math.abs(x) > CITY.half + 4 || Math.abs(z) > CITY.half + 4) continue;
      this.h[j * N + i] = 4;
    }
    for (const bl of this.blocks) {
      for (let j = Math.ceil(this.toGrid(bl.z0 + 2)); j <= Math.floor(this.toGrid(bl.z1 - 2)); j++)
        for (let i = Math.ceil(this.toGrid(bl.x0 + 2)); i <= Math.floor(this.toGrid(bl.x1 - 2)); i++) this.h[j * N + i] = 4.15;
    }
  }

  // ---------- decks (bridges, parking structure) ----------
  addDeck(x0, z0, h0, x1, z1, h1, halfW, kind) {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz) || 1;
    const d = { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, ux: dx / len, uz: dz / len, hl: len / 2 + 0.6, hw: halfW, h0, h1, kind };
    this.decks.push(d);
    const r = Math.max(d.hl, d.hw);
    for (let gx = Math.floor((d.cx - r) / 32); gx <= Math.floor((d.cx + r) / 32); gx++)
      for (let gz = Math.floor((d.cz - r) / 32); gz <= Math.floor((d.cz + r) / 32); gz++) {
        const key = gx * 10007 + gz; if (!this.deckGrid.has(key)) this.deckGrid.set(key, []); this.deckGrid.get(key).push(d);
      }
    return d;
  }
  buildParking() {
    const P = PARKING, x0 = P.x - P.w / 2, x1 = P.x + P.w / 2, z0 = P.z - P.d / 2, z1 = P.z + P.d / 2;
    const base = 4.15;
    this.parking = { ...P, x0, x1, z0, z1, base };
    for (let l = 1; l < P.levels.length; l++) {
      const y = base + P.levels[l];
      this.addDeck(x0, P.z, y, x1, P.z, y, P.d / 2, 'parking');
    }
    // scissor ramps along the west side (outside the footprint)
    const rx = x0 - 4.5;
    this.parking.ramps = [];
    for (let l = 0; l < P.levels.length - 1; l++) {
      const ya = base + P.levels[l], yb = base + P.levels[l + 1];
      const up = l % 2 === 0; // even ramps climb northwards
      const za = up ? z1 - 2 : z0 + 2, zb = up ? z0 + 2 : z1 - 2;
      this.addDeck(rx, za, ya, rx, zb, yb, 3.6, 'ramp');
      this.parking.ramps.push({ x: rx, za, zb, ya, yb });
      // short landing linking ramp end to the deck
      if (l + 1 < P.levels.length) this.addDeck(rx, zb, yb, x0 + 2, zb, yb, 3.6, 'landing');
      if (l > 0) this.addDeck(rx, za, ya, x0 + 2, za, ya, 3.6, 'landing');
    }
  }
  deckAt(x, z, y) {
    const list = this.deckGrid.get(Math.floor(x / 32) * 10007 + Math.floor(z / 32));
    if (!list) return null;
    let best = null, bh = -1e9;
    for (const d of list) {
      const rx = x - d.cx, rz = z - d.cz;
      const u = rx * d.ux + rz * d.uz, v = -rx * d.uz + rz * d.ux;
      if (Math.abs(u) > d.hl || Math.abs(v) > d.hw) continue;
      const t = clamp((u + d.hl - 0.6) / Math.max(0.01, 2 * (d.hl - 0.6)), 0, 1);
      const h = lerp(d.h0, d.h1, t);
      if (h <= y + 0.55 && h > bh) { bh = h; best = { h, d }; }
    }
    return best;
  }

  // ---------- queries ----------
  heightAt(x, z) {
    const gx = clamp(this.toGrid(x), 0, N - 1.001), gz = clamp(this.toGrid(z), 0, N - 1.001);
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    const k = j * N + i, h = this.h;
    return (h[k] * (1 - fx) + h[k + 1] * fx) * (1 - fz) + (h[k + N] * (1 - fx) + h[k + N + 1] * fx) * fz;
  }
  roadInfo(x, z) {
    const gx = clamp(Math.round(this.toGrid(x)), 0, N - 1), gz = clamp(Math.round(this.toGrid(z)), 0, N - 1);
    const k = gz * N + gx; const ri = this.roadIdx[k];
    return ri < 0 ? null : { road: this.roads[ri], dist: this.roadDist[k] };
  }
  inCity(x, z) { return Math.abs(x) < CITY.half + 6 && Math.abs(z) < CITY.half + 6; }
  surfaceAt(x, z, h) {
    const ri = this.roadInfo(x, z);
    if (ri && ri.dist <= ri.road.hw + 0.8) return ri.road.surface;
    if (this.inCity(x, z)) return 'asphalt';
    for (const p of this.pads) if (Math.abs(x - p.x) < p.w / 2 && Math.abs(z - p.z) < p.d / 2) return 'asphalt';
    if (h < 2.4 && coastDist(x, z) > -80) return 'sand';
    if (h > 70) return 'dirt';
    return 'grass';
  }
  /** Ground under (x, z) for something at height y. Reuses one object. */
  sample(x, z, y = 1e9) {
    const s = this._s;
    let h = this.heightAt(x, z);
    const dk = this.decks.length ? this.deckAt(x, z, y) : null;
    if (dk && dk.h > h - 0.05) {
      s.h = dk.h; const d = dk.d; const slope = (d.h1 - d.h0) / Math.max(0.01, 2 * (d.hl - 0.6));
      const nx = -slope * d.ux, nz = -slope * d.uz, l = Math.hypot(nx, 1, nz);
      s.nx = nx / l; s.ny = 1 / l; s.nz = nz / l; s.surface = 'asphalt'; s.grip = 1; s.deck = true; s.water = false;
      return s;
    }
    const e = 2;
    const hx = this.heightAt(x + e, z) - this.heightAt(x - e, z), hz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    const nx = -hx / (2 * e), nz = -hz / (2 * e), l = Math.hypot(nx, 1, nz);
    s.h = h; s.nx = nx / l; s.ny = 1 / l; s.nz = nz / l; s.deck = false;
    s.water = h < -0.3;
    s.surface = this.surfaceAt(x, z, h);
    s.grip = s.surface === 'asphalt' ? 1 : 0.9;
    return s;
  }

  /** nearest road point (for respawn / AI) */
  nearestRoadPoint(x, z, roadId) {
    let best = null, bd = Infinity;
    for (const r of this.roads) {
      if (roadId && r.id !== roadId) continue;
      for (let i = 0; i < r.pts.length; i += 2) {
        const p = r.pts[i]; const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bd) { bd = d; best = { road: r, i, x: p.x, z: p.z, y: r.h[i], t: r.tangents[i] }; }
      }
    }
    if (this.inCity(x, z)) {
      // snap to nearest city street line
      let bx = null, bdist = Infinity;
      for (const L of cityLines) {
        if (Math.abs(x - L) < bdist) { bdist = Math.abs(x - L); bx = { x: L, z: clamp(z, -CITY.half, CITY.half), t: new Vector3(0, 0, 1) }; }
        if (Math.abs(z - L) < bdist) { bdist = Math.abs(z - L); bx = { x: clamp(x, -CITY.half, CITY.half), z: L, t: new Vector3(1, 0, 0) }; }
      }
      if (bdist * bdist < bd) return { road: null, x: bx.x, z: bx.z, y: 4, t: bx.t };
    }
    return best;
  }

  // ---------- static colliders ----------
  addBox(cx, cz, hx, hz, angle, y0, y1, kind = 'wall') {
    const c = { type: 'box', cx, cz, hx, hz, c: Math.cos(angle), s: Math.sin(angle), y0, y1, kind };
    this.colliders.push(c); this.hashCollider(c, Math.hypot(hx, hz)); return c;
  }
  addCircle(cx, cz, r, y0, y1, kind = 'pole') {
    const c = { type: 'circle', cx, cz, r, y0, y1, kind };
    this.colliders.push(c); this.hashCollider(c, r); return c;
  }
  hashCollider(c, r) {
    for (let gx = Math.floor((c.cx - r) / 32); gx <= Math.floor((c.cx + r) / 32); gx++)
      for (let gz = Math.floor((c.cz - r) / 32); gz <= Math.floor((c.cz + r) / 32); gz++) {
        const key = gx * 10007 + gz; if (!this.colGrid.has(key)) this.colGrid.set(key, []); this.colGrid.get(key).push(c);
      }
  }
  /** Segment wall helper (guardrail/barrier) */
  addWall(x0, z0, x1, z1, thick, y0, y1, kind) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    return this.addBox((x0 + x1) / 2, (z0 + z1) / 2, len / 2, thick / 2, Math.atan2(z1 - z0, x1 - x0), y0, y1, kind);
  }
  buildColliders() {
    const rng = mulberry32(1234);
    // world boundary
    const B = WORLD_HALF - 20;
    this.addBox(0, -B - 5, B + 10, 5, 0, -50, 500, 'bound'); this.addBox(0, B + 5, B + 10, 5, 0, -50, 500, 'bound');
    this.addBox(-B - 5, 0, 5, B + 10, 0, -50, 500, 'bound'); this.addBox(B + 5, 0, 5, B + 10, 0, -50, 500, 'bound');
    // city buildings: lots per block
    this.buildings = [];
    const P = this.parking;
    for (const bl of this.blocks) {
      const special = this.blockSpecial(bl);
      if (special === 'park' || special === 'plaza') continue;
      if (special === 'parking') {
        // pillars + parapets
        for (let l = 1; l < P.levels.length; l++) {
          const y = P.base + P.levels[l];
          const gapN = (l % 2 === 1), wallH = 1.0;
          this.addWall(P.x0, P.z0, P.x1, P.z0, 0.4, y, y + wallH, 'parapet');
          this.addWall(P.x0, P.z1, P.x1, P.z1, 0.4, y, y + wallH, 'parapet');
          this.addWall(P.x1, P.z0, P.x1, P.z1, 0.4, y, y + wallH, 'parapet');
          // west side: open only where landings join
          this.addWall(P.x0, P.z0 + 9, P.x0, P.z1 - 9, 0.4, y, y + wallH, 'parapet');
          void gapN;
        }
        for (let px = P.x0 + 8; px < P.x1 - 4; px += 16) for (let pz = P.z0 + 11; pz < P.z1 - 4; pz += 22) this.addCircle(px, pz, 0.45, 0, 30, 'pillar');
        // ramp side walls (outer)
        this.addWall(P.x0 - 8.4, P.z0, P.x0 - 8.4, P.z1, 0.4, 0, 18, 'rampwall');
        this.buildings.push({ kind: 'parking', x: P.x, z: P.z });
        continue;
      }
      if (special === 'garage') {
        const g = { x: bl.cx, z: bl.cz + 8, w: 70, d: 60, h: 14, kind: 'garage' };
        this.buildings.push(g); this.addBox(g.x, g.z, g.w / 2, g.d / 2, 0, 0, 40, 'building');
        continue;
      }
      const dc = Math.max(Math.abs(bl.cx), Math.abs(bl.cz));
      const lots = dc < 200 ? 2 : (rng() < 0.5 ? 2 : 3);
      const lw = (bl.x1 - bl.x0 - 6) / lots, ld = (bl.z1 - bl.z0 - 6) / lots;
      for (let a = 0; a < lots; a++) for (let b = 0; b < lots; b++) {
        if (special === 'tunnel' && b === 0) continue;
        const cx = bl.x0 + 3 + lw * (a + 0.5), cz = bl.z0 + 3 + ld * (b + 0.5);
        const w = lw - 4 - rng() * 5, d = ld - 4 - rng() * 5;
        const tall = dc < 200 ? 70 + rng() * 150 : dc < 320 ? 30 + rng() * 60 : 14 + rng() * 26;
        const bd = { x: cx, z: cz, w, d, h: tall, kind: rng() < (dc < 200 ? 0.55 : 0.15) ? 'glass' : 'concrete', hue: rng() };
        this.buildings.push(bd);
        this.addBox(cx, cz, w / 2, d / 2, 0, 0, 400, 'building');
      }
    }
    // tunnel walls (cut-and-cover tunnel on North Ave x = 0)
    const T = POI.tunnel; this.tunnel = T;
    this.addWall(-8.6, T.z - T.len / 2, -8.6, T.z + T.len / 2, 1, 0, 20, 'tunnel');
    this.addWall(8.6, T.z - T.len / 2, 8.6, T.z + T.len / 2, 1, 0, 20, 'tunnel');
    // barriers along circuit & drag strip; guardrails on highways/mountain/coast
    this.rails = [];
    for (const r of this.roads) {
      const type = r.def.type;
      const want = type === 'circuit' || type === 'drag' || type === 'highway' || type === 'mountain' || type === 'coastal';
      if (!want && !r.bridge.some(Boolean)) continue;
      const off = type === 'circuit' ? r.hw + 10 : type === 'drag' ? r.hw + 2.5 : r.hw + 1.6;
      const step = 3;
      for (const side of [-1, 1]) {
        let run = null;
        const flush = () => { if (run && run.pts.length > 1) this.rails.push(run); run = null; };
        for (let i = 0; i < r.pts.length + (r.closed ? 1 : 0); i += step) {
          const k = i % r.pts.length;
          const p = r.pts[k], t = r.tangents[k];
          const nx = -t.z * side, nz = t.x * side;
          const x = p.x + nx * off, z = p.z + nz * off;
          let ok = true;
          // skip near other roads (junctions), the city, and pit entries
          for (const o of this.roads) {
            if (o === r) continue;
            for (let q = 0; q < o.pts.length; q += 3) { if (Math.hypot(o.pts[q].x - x, o.pts[q].z - z) < o.hw + 14) { ok = false; break; } }
            if (!ok) break;
          }
          if (this.inCity(x, z)) ok = false;
          for (const pd of this.pads) if (Math.abs(x - pd.x) < pd.w / 2 + 14 && Math.abs(z - pd.z) < pd.d / 2 + 14) ok = false;
          if (type === 'mountain' || type === 'coastal') { const drop = r.h[k] - this.heightAt(x + nx * 4, z + nz * 4); if (drop < 1.2 && !r.bridge[k]) ok = false; }
          if (r.bridge[k]) ok = true;
          else if (!want) ok = false;
          if (!ok) { flush(); continue; }
          if (!run) run = { type: type === 'circuit' ? 'tyrewall' : type === 'drag' ? 'concrete' : 'guardrail', pts: [] };
          run.pts.push({ x, z, y: r.bridge[k] ? r.h[k] : this.heightAt(x, z) });
        }
        flush();
      }
    }
    for (const run of this.rails) for (let i = 0; i < run.pts.length - 1; i++) {
      const a = run.pts[i], b = run.pts[i + 1];
      const y = Math.min(a.y, b.y);
      this.addWall(a.x, a.z, b.x, b.z, 0.5, y - 1, y + (run.type === 'guardrail' ? 0.9 : 1.1), run.type);
    }
    // drift arena low walls with an opening on the west
    const A = this.pads.find(p => p.id === 'driftArena'); this.arena = A;
    const ax0 = A.x - A.w / 2, ax1 = A.x + A.w / 2, az0 = A.z - A.d / 2, az1 = A.z + A.d / 2;
    this.addWall(ax0, az0, ax1, az0, 0.8, 0, A.h + 1.1, 'jersey'); this.addWall(ax0, az1, ax1, az1, 0.8, 0, A.h + 1.1, 'jersey');
    this.addWall(ax1, az0, ax1, az1, 0.8, 0, A.h + 1.1, 'jersey');
    this.addWall(ax0, az0, ax0, A.z - 18, 0.8, 0, A.h + 1.1, 'jersey'); this.addWall(ax0, A.z + 18, ax0, az1, 0.8, 0, A.h + 1.1, 'jersey');
    // fuel stations: canopy columns, pump islands, shop
    for (const g of this.pads.filter(p => p.id === 'gas')) {
      for (const sx of [-7, 7]) for (const sz of [-4, 4]) this.addCircle(g.x + sx, g.z + sz, 0.35, 0, 8, 'pole');
      for (const sx of [-7, 7]) this.addBox(g.x + sx, g.z, 0.8, 2.2, 0, 0, 1.6, 'island');
      this.addBox(g.x, g.z + 10, 8, 2.5, 0, 0, 8, 'building');
    }
    // industrial: warehouses & container stacks
    this.industry = { warehouses: [], containers: [], cranes: [], tanks: [] };
    const tryPlace = (x, z, hw, hd) => {
      for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) {
        const ri = this.roadInfo(x + a * (hw + 6), z + b * (hd + 6)); if (ri && ri.dist < ri.road.hw + 3) return false;
      }
      for (const p of this.pads) if (Math.abs(x - p.x) < p.w / 2 + hw + 6 && Math.abs(z - p.z) < p.d / 2 + hd + 6) return false;
      for (const w of this.industry.warehouses) if (Math.abs(x - w.x) < w.w / 2 + hw + 8 && Math.abs(z - w.z) < w.d / 2 + hd + 8) return false;
      return coastDist(x, z) < -20 - Math.max(hw, hd);
    };
    for (let n = 0; n < 220 && this.industry.warehouses.length < 18; n++) {
      const x = 660 + rng() * 580, z = -220 + rng() * 980, w = 40 + rng() * 40, d = 24 + rng() * 26;
      if (!tryPlace(x, z, w / 2, d / 2)) continue;
      const wh = { x, z, w, d, h: 10 + rng() * 6, hue: rng() }; this.industry.warehouses.push(wh);
      this.addBox(x, z, w / 2, d / 2, 0, 0, 30, 'building');
    }
    for (let n = 0; n < 600 && this.industry.containers.length < 180; n++) {
      const x = 1080 + rng() * 180, z = -150 + rng() * 650; const rot = rng() < 0.5 ? 0 : Math.PI / 2;
      if (!tryPlace(x, z, 7, 7)) continue;
      const stack = 1 + Math.floor(rng() * 3);
      const yb = this.heightAt(x, z);
      for (let s = 0; s < stack; s++) this.industry.containers.push({ x, z, y: yb + s * 2.6, rot, color: Math.floor(rng() * 6) });
      this.addBox(x, z, rot ? 1.25 : 6.1, rot ? 6.1 : 1.25, 0, 0, 40, 'container');
    }
    for (let k = 0; k < 4; k++) this.industry.cranes.push({ x: 1265, z: -60 + k * 140 });
    for (const c of this.industry.cranes) { this.addCircle(c.x - 6, c.z - 8, 1, 0, 60); this.addCircle(c.x - 6, c.z + 8, 1, 0, 60); this.addCircle(c.x + 10, c.z - 8, 1, 0, 60); this.addCircle(c.x + 10, c.z + 8, 1, 0, 60); }
    for (let k = 0; k < 5; k++) { const t = { x: 740 + k * 26, z: 690, r: 10, h: 14 }; this.industry.tanks.push(t); this.addCircle(t.x, t.z, t.r, 0, 30, 'tank'); }
    this.buildLamps();
    // vegetation (positions also used by the renderer)
    this.scatterVegetation(rng);
    // drift arena cones (dynamic props)
    for (let k = 0; k < 14; k++) {
      const ang = k / 14 * Math.PI * 2;
      this.props.push({ type: 'cone', x: A.x + Math.cos(ang) * 32, z: A.z + Math.sin(ang) * 22, y: A.h, vx: 0, vz: 0, vy: 0, rot: 0, tilt: 0, home: null });
    }
    for (const p of this.props) p.home = { x: p.x, z: p.z };
  }
  /** street lights: positions shared by the renderer (light pool) and colliders */
  buildLamps() {
    this.lamps = []; // [x, y, z, armDirX, armDirZ]
    const S = CITY.street + 1.4;
    for (const L of cityLines) {
      for (let s = -CITY.half + 10, k = 0; s < CITY.half - 4; s += 32, k++) {
        const nearX = cityLines.some(M => Math.abs(s - M) < CITY.street + 4);
        if (nearX) continue;
        const side = k % 2 ? 1 : -1;
        if (!(L === 0 && Math.abs(s - POI.tunnel.z) < POI.tunnel.len / 2 + 6)) this.lamps.push([L + side * S, 4.15, s, -side, 0]);
        this.lamps.push([s, 4.15, L - side * S, 0, side]);
      }
    }
    for (const r of this.roads) {
      const t = r.def.type;
      if (t !== 'highway' && t !== 'coastal' && t !== 'street') continue;
      const every = t === 'highway' ? 12 : t === 'coastal' ? 16 : 9; // in road points (4 m)
      for (let i = 4; i < r.pts.length - 2; i += every) {
        const p = r.pts[i], tg = r.tangents[i];
        if (this.inCity(p.x, p.z)) continue;
        const side = 1, off = r.hw + 2.3;
        const x = p.x - tg.z * off * side, z = p.z + tg.x * off * side;
        let clear = true;
        for (const o of this.roads) { if (o === r) continue; for (let q = 0; q < o.pts.length; q += 2) if (Math.hypot(o.pts[q].x - x, o.pts[q].z - z) < o.hw + 3) { clear = false; break; } if (!clear) break; }
        if (!clear) continue;
        const y = r.bridge[i] ? r.h[i] : this.heightAt(x, z);
        this.lamps.push([x, y, z, tg.z * side, -tg.x * side]);
      }
    }
    for (const L of this.lamps) this.addCircle(L[0], L[2], 0.2, L[1] - 1, L[1] + 9, 'pole');
  }
  blockSpecial(bl) {
    const P = this.parking, T = POI.tunnel, G = POI.garage, M = POI.meet;
    const inB = (x, z) => x > bl.x0 && x < bl.x1 && z > bl.z0 && z < bl.z1;
    if (inB(P.x, P.z)) return 'parking';
    if (inB(G.x, G.z + 40)) return 'garage';
    if (inB(M.x, M.z)) return 'plaza';
    if ((bl.cx === -300 && bl.cz === -300) || (bl.cx === 300 && bl.cz === 300) || (bl.cx === -60 && bl.cz === -180)) return 'park';
    if (Math.abs(bl.cx - T.x) < 70 && Math.abs(bl.cz - T.z) < 60) return 'tunnel';
    return null;
  }
  scatterVegetation(rng) {
    this.trees = { conifer: [], broad: [], palm: [], rock: [], bush: [] };
    const ok = (x, z, clear) => {
      const ri = this.roadInfo(x, z); if (ri && ri.dist < ri.road.hw + clear) return false;
      if (this.inCity(x, z)) return false;
      for (const p of this.pads) if (Math.abs(x - p.x) < p.w / 2 + 8 && Math.abs(z - p.z) < p.d / 2 + 8) return false;
      if (x > 520 && x < 1300 && z > -260 && z < 800) return false; // industrial
      if (x > 260 && x < 1120 && z > -1480 && z < -700) { if (!(ri && ri.dist > 40)) return false; }
      return true;
    };
    for (let n = 0; n < 60000; n++) {
      const x = (rng() * 2 - 1) * (WORLD_HALF - 30), z = (rng() * 2 - 1) * (WORLD_HALF - 30);
      const h = this.heightAt(x, z); if (h < 2.5) { if (h > 0.8 && h < 2.4 && coastDist(x, z) < -25 && rng() < 0.06 && ok(x, z, 6)) this.trees.palm.push([x, h, z, 0.8 + rng() * 0.5, rng() * 6.28]); continue; }
      const sl = Math.abs(this.heightAt(x + 3, z) - this.heightAt(x - 3, z)) + Math.abs(this.heightAt(x, z + 3) - this.heightAt(x, z - 3));
      if (!ok(x, z, 7)) continue;
      const mtn = 1 - smoothstep(450, 1000, Math.hypot(x + 1100, z + 1050));
      const dens = 0.18 + 0.5 * (fbm(x / 260, z / 260) + 0.5);
      if (rng() > dens) continue;
      if (h > 190) continue;
      if (sl > 6) { if (rng() < 0.3) this.trees.rock.push([x, h, z, 1 + rng() * 3, rng() * 6.28]); continue; }
      if (mtn > 0.3 || h > 60) { if (this.trees.conifer.length < 5200) this.trees.conifer.push([x, h, z, 0.8 + rng() * 0.6, rng() * 6.28]); }
      else if (rng() < 0.75) { if (this.trees.broad.length < 4200) this.trees.broad.push([x, h, z, 0.7 + rng() * 0.6, rng() * 6.28]); }
      else if (this.trees.bush.length < 3000) this.trees.bush.push([x, h, z, 0.6 + rng() * 0.8, rng() * 6.28]);
      if (this.trees.conifer.length >= 5200 && this.trees.broad.length >= 4200) break;
    }
    // city parks
    for (const bl of this.blocks) {
      if (this.blockSpecial(bl) !== 'park') continue;
      for (let x = bl.x0 + 8; x < bl.x1 - 6; x += 13) for (let z = bl.z0 + 8; z < bl.z1 - 6; z += 13) {
        const px = x + (rng() - 0.5) * 6, pz = z + (rng() - 0.5) * 6;
        this.trees.broad.push([px, 4.15, pz, 0.8 + rng() * 0.5, rng() * 6.28]);
        this.addCircle(px, pz, 0.45, -10, 400, 'tree');
      }
    }
    // trunks are solid (only within 30 m of a road, to keep the hash small)
    for (const [x, , z] of [...this.trees.conifer, ...this.trees.broad, ...this.trees.palm]) {
      const ri = this.roadInfo(x, z); if (ri && ri.dist < 40) this.addCircle(x, z, 0.45, -10, 400, 'tree');
    }
    for (const [x, , z, s] of this.trees.rock) this.addCircle(x, z, s * 0.9, -10, 400, 'rock');
  }

  /** resolve car body vs static colliders */
  collideVehicle(v) {
    const list = this.colGrid.get(Math.floor(v.pos.x / 32) * 10007 + Math.floor(v.pos.z / 32));
    const list2 = [];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const l = this.colGrid.get((Math.floor(v.pos.x / 32) + dx) * 10007 + Math.floor(v.pos.z / 32) + dz);
      if (l) for (const c of l) list2.push(c);
    }
    void list;
    if (!list2.length) return;
    const f = v.forward(_f), r = v.right(_r);
    const hl = v.spec.dims.len / 2, hw = v.spec.dims.wid / 2;
    const y = v.pos.y;
    const seen = new Set();
    for (const c of list2) {
      if (seen.has(c)) continue; seen.add(c);
      if (y + 1 < c.y0 || y - 0.4 > c.y1) continue;
      let hit = null;
      if (c.type === 'circle') {
        // closest point on car rectangle to circle centre
        const dx = c.cx - v.pos.x, dz = c.cz - v.pos.z;
        const lf = clamp(dx * f.x + dz * f.z, -hl, hl), lr = clamp(dx * r.x + dz * r.z, -hw, hw);
        const px = v.pos.x + f.x * lf + r.x * lr, pz = v.pos.z + f.z * lf + r.z * lr;
        const ex = px - c.cx, ez = pz - c.cz, d = Math.hypot(ex, ez);
        if (d < c.r) {
          if (d > 1e-4) hit = { px, pz, nx: ex / d, nz: ez / d, pen: c.r - d };
          else hit = { px, pz, nx: -f.x, nz: -f.z, pen: c.r };
        }
      } else {
        // car corners inside box
        for (const [sf, sr] of CORNERS) {
          const px = v.pos.x + f.x * hl * sf + r.x * hw * sr, pz = v.pos.z + f.z * hl * sf + r.z * hw * sr;
          const lx = (px - c.cx) * c.c + (pz - c.cz) * c.s, lz = -(px - c.cx) * c.s + (pz - c.cz) * c.c;
          if (Math.abs(lx) < c.hx && Math.abs(lz) < c.hz) {
            const penX = c.hx - Math.abs(lx), penZ = c.hz - Math.abs(lz);
            let nlx = 0, nlz = 0, pen;
            if (penX < penZ) { nlx = Math.sign(lx) || 1; pen = penX; } else { nlz = Math.sign(lz) || 1; pen = penZ; }
            const nx = nlx * c.c - nlz * c.s, nz = nlx * c.s + nlz * c.c;
            if (!hit || pen > hit.pen) hit = { px, pz, nx, nz, pen };
          }
        }
        // box corners inside car
        if (!hit) for (const [sx, sz] of CORNERS) {
          const bx = c.cx + c.c * c.hx * sx - c.s * c.hz * sz, bz = c.cz + c.s * c.hx * sx + c.c * c.hz * sz;
          const dx = bx - v.pos.x, dz = bz - v.pos.z;
          const lf = dx * f.x + dz * f.z, lr = dx * r.x + dz * r.z;
          if (Math.abs(lf) < hl && Math.abs(lr) < hw) {
            const pf = hl - Math.abs(lf), pr = hw - Math.abs(lr);
            let nx, nz, pen;
            if (pf < pr) { nx = -f.x * Math.sign(lf); nz = -f.z * Math.sign(lf); pen = pf; } else { nx = -r.x * Math.sign(lr); nz = -r.z * Math.sign(lr); pen = pr; }
            if (!hit || pen > hit.pen) hit = { px: bx, pz: bz, nx, nz, pen };
          }
        }
      }
      if (hit) resolveStatic(v, hit, c);
    }
  }

  /** dynamic props (cones) */
  updateProps(dt, vehicles) {
    for (const p of this.props) {
      for (const v of vehicles) {
        const dx = p.x - v.pos.x, dz = p.z - v.pos.z, d = Math.hypot(dx, dz);
        if (d < v.spec.dims.len / 2 + 0.3 && d > 0.01) {
          const sp = v.vel.length();
          if (sp > 1) { p.vx = v.vel.x * 1.2 + dx / d * 3; p.vz = v.vel.z * 1.2 + dz / d * 3; p.vy = 2 + sp * 0.15; p.knocked = true; v.events.push({ type: 'cone' }); }
        }
      }
      if (p.knocked) {
        p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt; p.vy -= 9.81 * dt; p.rot += dt * 8; p.tilt = Math.min(Math.PI / 2, p.tilt + dt * 6);
        const g = this.heightAt(p.x, p.z); if (p.y < g) { p.y = g; p.vy = 0; p.vx *= 0.85; p.vz *= 0.85; }
      }
    }
  }
  resetProps() { for (const p of this.props) { p.x = p.home.x; p.z = p.home.z; p.y = this.heightAt(p.x, p.z); p.vx = p.vz = p.vy = 0; p.tilt = 0; p.knocked = false; } }
}

const CORNERS = [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1], [0.5, 1], [0.5, -1], [-0.5, 1], [-0.5, -1]];
const _f = new Vector3(), _r = new Vector3();
const _n = new Vector3(), _rp = new Vector3(), _vp = new Vector3(), _t = new Vector3();
function resolveStatic(v, hit, c) {
  _n.set(hit.nx, 0, hit.nz);
  v.pos.addScaledVector(_n, hit.pen * 0.9);
  _rp.set(hit.px - v.pos.x, 0.1, hit.pz - v.pos.z);
  v.pointVel(_rp, _vp);
  const vn = _vp.dot(_n);
  if (vn >= 0) return;
  const e = c.kind === 'tyrewall' ? 0.45 : 0.18;
  const j = -(1 + e) * vn / v.invMassAlong(_rp, _n);
  const J = _n.clone().multiplyScalar(j);
  // friction along the wall
  _t.copy(_vp).addScaledVector(_n, -vn); _t.y = 0;
  const vt = _t.length();
  if (vt > 0.01) {
    _t.multiplyScalar(1 / vt);
    const jt = Math.min(vt / v.invMassAlong(_rp, _t), j * (c.kind === 'guardrail' ? 0.25 : 0.4));
    J.addScaledVector(_t, -jt);
  }
  v.applyImpulse(_rp, J);
  const sev = Math.abs(vn);
  if (sev > 2.5) {
    v.applyDamage(_rp, (sev - 2.5) / (c.kind === 'tyrewall' ? 60 : 28), 'wall');
    v.events.push({ type: 'hit', strength: sev, point: new Vector3(hit.px, v.pos.y, hit.pz), scrape: false });
  } else if (vt > 4) v.events.push({ type: 'scrape', strength: vt, point: new Vector3(hit.px, v.pos.y, hit.pz) });
}
