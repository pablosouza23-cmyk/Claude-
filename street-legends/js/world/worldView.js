// Renders the World: terrain LOD chunks, roads, city, buildings, bridges, parking
// structure, tunnel, industrial harbour, circuit/drag/arena props, vegetation,
// street lights, water and a far backdrop. All geometry is procedural.
import * as THREE from '../vendor/three.module.js';
import { mergeGeometries } from '../vendor/addons/utils/BufferGeometryUtils.js';
import { fbm, mulberry32, smoothstep } from '../util/noise.js';
import { WORLD_HALF, CITY, cityLines, POI, coastDist } from './layout.js';
import * as TX from './textures.js';

const lin = (r, g, b) => [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];

/** Small geometry accumulator for merged static meshes. */
class GB {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  get count() { return this.p.length / 3; }
  vert(x, y, z, nx, ny, nz, u, v, col) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); this.c.push(col ? col[0] : 1, col ? col[1] : 1, col ? col[2] : 1); }
  /** quad from 4 points (CCW seen from the front) */
  quad(a, b, c, d, uvs = [0, 0, 1, 0, 1, 1, 0, 1], col) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const o = this.count;
    [a, b, c, d].forEach((p, k) => this.vert(p[0], p[1], p[2], nx, ny, nz, uvs[k * 2], uvs[k * 2 + 1], col));
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  /** box centred at (cx, cy, cz) with full sizes, rotated about Y. uv in metres / (su, sv). faces: string subset of 'xXyYzZ' (lower = negative). */
  box(cx, cy, cz, sx, sy, sz, rot = 0, { su = 1, sv = 1, col, faces = 'xXyYzZ', vBase = 0, uvTile = false } = {}) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const P = (lx, ly, lz) => [cx + lx * c + lz * s, cy + ly, cz - lx * s + lz * c];
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const F = {
      X: [[1, 0, 0], [0, 0, -1], [0, 1, 0], hx, hz, hy],
      x: [[-1, 0, 0], [0, 0, 1], [0, 1, 0], hx, hz, hy],
      Z: [[0, 0, 1], [1, 0, 0], [0, 1, 0], hz, hx, hy],
      z: [[0, 0, -1], [-1, 0, 0], [0, 1, 0], hz, hx, hy],
      Y: [[0, 1, 0], [1, 0, 0], [0, 0, -1], hy, hx, hz],
      y: [[0, -1, 0], [1, 0, 0], [0, 0, 1], hy, hx, hz],
    };
    for (const f of faces) {
      const [n, u, v, hn, hu, hv] = F[f];
      const corner = (su_, sv_) => P(n[0] * hn + u[0] * hu * su_ + v[0] * hv * sv_, n[1] * hn + u[1] * hu * su_ + v[1] * hv * sv_, n[2] * hn + u[2] * hu * su_ + v[2] * hv * sv_);
      const U = uvTile ? 1 : 2 * hu / su, V = uvTile ? 1 : 2 * hv / sv, v0 = f === 'y' || f === 'Y' ? 0 : vBase / sv;
      this.quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), [0, v0, U, v0, U, v0 + V, 0, v0 + V], col);
    }
  }
  /** box between two points on the ground (walls / beams) */
  beam(ax, az, bx, bz, y0, y1, thick, opts = {}) {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
    this.box((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2, l, y1 - y0, thick, Math.atan2(-dz, dx), opts);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i.length > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    return g;
  }
}

export class WorldView {
  constructor(world, scene, opts = {}) {
    this.w = world; this.scene = scene; this.group = new THREE.Group(); scene.add(this.group);
    this.nightMats = []; this.wetMats = []; this.animated = [];
    this.quality = opts.quality || 'high';
    this.mats = {};
    this.buildMaterials();
    this.buildTerrain();
    this.buildFar();
    this.buildWater();
    this.buildRoads();
    this.buildCity();
    this.buildBuildings();
    this.buildParking();
    this.buildTunnel();
    this.buildBridges();
    this.buildRails();
    this.buildIndustry();
    this.buildPads();
    this.buildCircuitProps();
    this.buildDragProps();
    this.buildGasStations();
    this.buildLamps();
    this.buildVegetation();
    this.buildCones();
  }

  add(geo, mat, { shadow = true, receive = true, name } = {}) {
    const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = receive; m.matrixAutoUpdate = false; m.updateMatrix();
    if (name) m.name = name;
    this.group.add(m); return m;
  }

  buildMaterials() {
    const M = this.mats;
    const road = (type) => { const m = new THREE.MeshStandardMaterial({ map: TX.roadTexture(type), roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); this.wetMats.push({ m, dry: 0.92, wet: 0.22, c: 1 }); return m; };
    M.road = {}; for (const t of ['highway', 'street', 'coastal', 'rural', 'mountain', 'trail', 'circuit', 'drag']) M.road[t] = road(t);
    M.asphalt = new THREE.MeshStandardMaterial({ map: TX.asphaltTexture(), roughness: 0.92 }); this.wetMats.push({ m: M.asphalt, dry: 0.92, wet: 0.25 });
    M.sidewalk = new THREE.MeshStandardMaterial({ map: TX.sidewalkTexture(), roughness: 0.85, vertexColors: true }); this.wetMats.push({ m: M.sidewalk, dry: 0.85, wet: 0.35 });
    M.concrete = new THREE.MeshStandardMaterial({ map: TX.concreteTexture(), roughness: 0.88, vertexColors: true });
    M.crosswalk = new THREE.MeshStandardMaterial({ map: TX.crosswalkTexture(), transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false });
    const fc = TX.facadeTextures('concrete'), fg = TX.facadeTextures('glass'), fw = TX.facadeTextures('warehouse');
    M.facadeConcrete = new THREE.MeshStandardMaterial({ map: fc.map, emissiveMap: fc.emissive, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85, vertexColors: true });
    M.facadeGlass = new THREE.MeshStandardMaterial({ map: fg.map, emissiveMap: fg.emissive, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.12, metalness: 0.55, vertexColors: true, envMapIntensity: 1.4 });
    M.metal = new THREE.MeshStandardMaterial({ map: fw.map, roughness: 0.55, metalness: 0.4, vertexColors: true });
    M.roof = new THREE.MeshStandardMaterial({ map: TX.roofTexture(), roughness: 0.95, vertexColors: true });
    this.nightMats.push({ m: M.facadeConcrete, night: 1.1 }, { m: M.facadeGlass, night: 0.9 });
    M.paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 });
    M.steel = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.35, metalness: 0.85 });
    M.lampHead = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 });
    this.nightMats.push({ m: M.lampHead, night: 4 });
    M.lightStrip = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d8, emissiveIntensity: 2.5 });
    M.tyrewall = new THREE.MeshStandardMaterial({ map: TX.tyreWallTexture(), roughness: 0.9 });
    M.curb = new THREE.MeshStandardMaterial({ map: TX.curbTexture(), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    M.checker = new THREE.MeshStandardMaterial({ map: TX.checkerTexture(), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  }

  // ---------------- terrain ----------------
  terrainColour(x, z, h, slope, k) {
    const w = this.w;
    const n = fbm(x / 60, z / 60), n2 = fbm(x / 13, z / 13);
    let c = [0.32 + n * 0.12, 0.43 + n * 0.1, 0.19 + n2 * 0.05]; // grass
    const mtn = 1 - smoothstep(450, 1000, Math.hypot(x + 1100, z + 1050));
    if (mtn > 0.2 || h > 60) c = mixc(c, [0.27, 0.35, 0.2], 0.5);
    if (h > 95) c = mixc(c, [0.46, 0.44, 0.4], smoothstep(95, 135, h));
    if (slope > 0.45) c = mixc(c, [0.42, 0.4, 0.37], smoothstep(0.45, 0.9, slope));
    if (h > 165 && slope < 0.7) c = mixc(c, [0.92, 0.93, 0.96], smoothstep(165, 190, h));
    const cd = coastDist(x, z);
    if (h < 2.8 && cd > -110) c = mixc(c, [0.78, 0.71, 0.53], smoothstep(2.8, 1.9, h));
    if (h < 2.4 && cd <= -110) c = mixc(c, [0.36, 0.32, 0.24], smoothstep(2.4, 1.0, h));
    if (h < -0.5) c = mixc(c, [0.42, 0.38, 0.28], 0.7);
    if (x > 520 && x < 1300 && z > -260 && z < 800 && h < 6) c = mixc(c, [0.42, 0.41, 0.39], 0.75 + n2 * 0.1);
    if (x > 280 && x < 1100 && z > -1470 && z < -720) c = mixc(c, [0.27, 0.48, 0.2], 0.6); // mown circuit grass
    const rd = w.roadDist[k];
    if (rd < 1e8) {
      const r = w.roads[w.roadIdx[k]];
      if (rd < r.hw + 3) c = r.surface === 'dirt' ? [0.47, 0.38, 0.28] : mixc(c, [0.4, 0.37, 0.33], 0.85);
      else if (rd < r.hw + 7) c = mixc(c, [0.45, 0.4, 0.3], 0.35);
    }
    return c;
  }
  buildTerrain() {
    const w = this.w, N = w.N, C = 100, cell = w.cell;
    const H = w.h, cityLow = CITY.half + 2;
    const pos = new Float32Array(N * N * 3), nor = new Float32Array(N * N * 3), col = new Float32Array(N * N * 3);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, x = i * cell - WORLD_HALF, z = j * cell - WORLD_HALF;
      let h = H[k];
      const hx = H[j * N + Math.min(N - 1, i + 1)] - H[j * N + Math.max(0, i - 1)], hz = H[Math.min(N - 1, j + 1) * N + i] - H[Math.max(0, j - 1) * N + i];
      const nx = -hx / (2 * cell), nz = -hz / (2 * cell), l = Math.hypot(nx, 1, nz);
      nor[k * 3] = nx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = nz / l;
      const slope = Math.hypot(nx, nz);
      if (Math.abs(x) < cityLow && Math.abs(z) < cityLow) h -= 0.3; // hidden under city surfaces
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
      const c = lin(...this.terrainColour(x, z, H[k], slope, k));
      col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2];
    }
    const detail = TX.grassTexture();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: 0.97 });
    this.mats.terrain = mat;
    this.wetMats.push({ m: mat, dry: 0.97, wet: 0.6 });
    const chunks = (N - 1) / C;
    for (let cj = 0; cj < chunks; cj++) for (let ci = 0; ci < chunks; ci++) {
      const lod = new THREE.LOD();
      const cx = (ci * C + C / 2) * cell - WORLD_HALF, cz = (cj * C + C / 2) * cell - WORLD_HALF;
      [[1, 0], [2, 480], [5, 1100]].forEach(([step, dist]) => {
        const g = this.chunkGeo(ci * C, cj * C, C, step, pos, nor, col, N); g.translate(-cx, 0, -cz);
        const m = new THREE.Mesh(g, mat);
        m.receiveShadow = true; m.castShadow = step === 1;
        lod.addLevel(m, dist);
      });
      lod.position.set(cx, 0, cz);
      this.group.add(lod);
    }
  }
  chunkGeo(i0, j0, C, step, pos, nor, col, N) {
    const n = C / step + 1;
    const P = [], NN = [], CC = [], UV = [], I = [];
    const push = (gi, gj, dy = 0) => {
      const k = gj * N + gi;
      P.push(pos[k * 3], pos[k * 3 + 1] + dy, pos[k * 3 + 2]); NN.push(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]);
      CC.push(col[k * 3], col[k * 3 + 1], col[k * 3 + 2]); UV.push(pos[k * 3] / 14, pos[k * 3 + 2] / 14);
    };
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) push(i0 + a * step, j0 + b * step);
    for (let b = 0; b < n - 1; b++) for (let a = 0; a < n - 1; a++) {
      const v = b * n + a; I.push(v, v + n, v + 1, v + 1, v + n, v + n + 1);
    }
    // skirts hide LOD cracks (deeper at the world's outer edge)
    const ring = [];
    for (let a = 0; a < n; a++) ring.push([a, 0]);
    for (let b = 1; b < n; b++) ring.push([n - 1, b]);
    for (let a = n - 2; a >= 0; a--) ring.push([a, n - 1]);
    for (let b = n - 2; b > 0; b--) ring.push([0, b]);
    ring.push(ring[0]);
    const base = P.length / 3;
    ring.forEach(([a, b]) => {
      const gi = i0 + a * step, gj = j0 + b * step;
      const outer = gi === 0 || gj === 0 || gi === N - 1 || gj === N - 1;
      push(gi, gj, outer ? -80 : -5);
    });
    for (let r = 0; r < ring.length - 1; r++) {
      const [a0, b0] = ring[r], [a1, b1] = ring[r + 1];
      const t0 = b0 * n + a0, t1 = b1 * n + a1, s0 = base + r, s1 = base + r + 1;
      I.push(t0, s0, t1, t1, s0, s1, t0, t1, s0, t1, s1, s0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(NN, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(CC, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    g.setIndex(I); g.computeBoundingSphere();
    return g;
  }
  /** low-res landscape beyond the playable square: hills to the north/west, open sea south/east */
  buildFar() {
    const S = 7000, n = 140, step = S * 2 / n;
    const geo = new THREE.PlaneGeometry(S * 2, S * 2, n, n); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position, cols = [];
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), z = p.getZ(k);
      const ex = Math.max(Math.abs(x) - WORLD_HALF, 0), ez = Math.max(Math.abs(z) - WORLD_HALF, 0);
      const outside = Math.max(ex, ez);
      let y;
      if (outside <= 0) y = -60;
      else {
        const north = smoothstep(0, 1, (-z - x * 0.15) / 1600 + 0.5), west = smoothstep(0, 1, (-x - z * 0.15) / 1600 + 0.5);
        const land = Math.max(north, west);
        const mtn = (90 + 380 * (fbm(x / 900, z / 900) + 0.5)) * smoothstep(0, 1600, outside) + 60;
        y = land * mtn + (1 - land) * -25;
        if (outside < step * 1.01) y = Math.min(y, this.w.heightAt(Math.max(-WORLD_HALF, Math.min(WORLD_HALF, x)), Math.max(-WORLD_HALF, Math.min(WORLD_HALF, z))) - 2);
      }
      p.setY(k, y);
      const snow = smoothstep(260, 380, y), g = lin(0.3, 0.38, 0.25), r = lin(0.45, 0.45, 0.47);
      const t = smoothstep(60, 220, y);
      cols.push(...mixc(mixc(g, r, t), lin(0.9, 0.92, 0.95), snow));
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    m.matrixAutoUpdate = false; this.group.add(m);
  }
  buildWater() {
    const nm = TX.waterNormal(); nm.repeat.set(900, 900);
    const mat = new THREE.MeshStandardMaterial({ color: 0x14465a, roughness: 0.06, metalness: 0.05, normalMap: nm, normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.86, envMapIntensity: 1.2 });
    const g = new THREE.PlaneGeometry(14000, 14000); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, mat); m.position.y = 0; m.receiveShadow = true; m.renderOrder = 1;
    this.group.add(m); this.water = m;
    this.animated.push((dt, t) => { nm.offset.set(t * 0.012, t * 0.007); });
  }

  // ---------------- roads ----------------
  buildRoads() {
    const w = this.w, byType = {};
    for (const r of w.roads) {
      const type = r.def.type === 'street' ? 'street' : r.def.type;
      const gb = byType[type] || (byType[type] = new GB());
      const n = r.pts.length, cnt = r.closed ? n + 1 : n, W = r.hw + 0.4, K = 5;
      const base = gb.count, lift = 0.035 + r.idx * 0.002;
      for (let s = 0; s < cnt; s++) {
        const i = s % n, p = r.pts[i], t = r.tangents[i];
        const v = (s === n ? r.cum[n - 1] + r.pts[n - 1].distanceTo(r.pts[0]) : r.cum[i]) / TX.ROAD_TILE;
        for (let q = 0; q < K; q++) {
          const f = (q / (K - 1)) * 2 - 1, x = p.x - t.z * W * f, z = p.z + t.x * W * f;
          const y = r.bridge[i] ? r.h[i] + 0.02 : Math.max(w.heightAt(x, z), r.h[i] - 0.3) + lift;
          gb.vert(x, y, z, 0, 1, 0, q / (K - 1), v);
        }
      }
      for (let s = 0; s < cnt - 1; s++) for (let q = 0; q < K - 1; q++) {
        const a = base + s * K + q, b = a + K;
        gb.i.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    for (const [type, gb] of Object.entries(byType)) { const g = gb.build(); g.computeVertexNormals(); this.add(g, this.mats.road[type], { shadow: false, name: 'road_' + type }); }
  }

  // ---------------- city ----------------
  buildCity() {
    const H = CITY.half + 8, S = CITY.street;
    // asphalt base for the whole grid
    const ag = new THREE.PlaneGeometry(H * 2, H * 2); ag.rotateX(-Math.PI / 2);
    const uv = ag.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * H * 2 / 12, uv.getY(k) * H * 2 / 12);
    const am = this.add(ag, this.mats.asphalt, { shadow: false }); am.position.y = 4.0; am.updateMatrix();
    // streets with markings between intersections, crosswalks at each approach
    const st = new GB(), cw = new GB();
    const lines = cityLines;
    const segs = [];
    for (let k = -1; k < lines.length; k++) {
      const a = k < 0 ? -H : lines[k] + S, b = k === lines.length - 1 ? H : lines[k + 1] - S;
      if (b > a) segs.push([a, b]);
    }
    const y = 4.02;
    for (const L of lines) for (const [a, b] of segs) {
      // along z (north-south street at x = L)
      st.quad([L - S, y, b], [L + S, y, b], [L + S, y, a], [L - S, y, a], [0, b / TX.ROAD_TILE, 1, b / TX.ROAD_TILE, 1, a / TX.ROAD_TILE, 0, a / TX.ROAD_TILE]);
      // along x (east-west street at z = L)
      st.quad([a, y, L + S], [b, y, L + S], [b, y, L - S], [a, y, L - S], [0, a / TX.ROAD_TILE, 0, b / TX.ROAD_TILE, 1, b / TX.ROAD_TILE, 1, a / TX.ROAD_TILE]);
      for (const e of [a, b]) {
        if (Math.abs(e) >= H) continue;
        const d = e === a ? 1 : -1, e2 = e + d * 3.5;
        cw.quad([L - S, y + 0.005, Math.max(e, e2)], [L + S, y + 0.005, Math.max(e, e2)], [L + S, y + 0.005, Math.min(e, e2)], [L - S, y + 0.005, Math.min(e, e2)]);
        cw.quad([Math.min(e, e2), y + 0.005, L + S], [Math.max(e, e2), y + 0.005, L + S], [Math.max(e, e2), y + 0.005, L - S], [Math.min(e, e2), y + 0.005, L - S], [0, 0, 0, 1, 1, 1, 1, 0]);
      }
    }
    this.add(st.build(), this.mats.road.street, { shadow: false });
    this.add(cw.build(), this.mats.crosswalk, { shadow: false });
    // blocks: sidewalks / parks / plaza
    const side = new GB(), park = new GB(), plaza = new GB(), curb = new GB();
    for (const bl of this.w.blocks) {
      const sp = this.w.blockSpecial(bl);
      const tgt = sp === 'park' ? park : sp === 'plaza' ? plaza : side;
      const cx = (bl.x0 + bl.x1) / 2, cz = (bl.z0 + bl.z1) / 2, sx = bl.x1 - bl.x0, sz = bl.z1 - bl.z0;
      tgt.box(cx, 4.15 - 0.2, cz, sx - 0.6, 0.4, sz - 0.6, 0, { su: 4, sv: 4, faces: 'Y' });
      curb.box(cx, 4.15 - 0.2, cz, sx, 0.4, sz, 0, { su: 2, sv: 2, faces: 'xXzZ', col: lin(0.75, 0.74, 0.72) });
      curb.box(cx, 4.15 - 0.2, cz, sx, 0.4, sz, 0, { su: 2, sv: 2, faces: 'Y', col: lin(0.75, 0.74, 0.72) });
    }
    this.add(side.build(), this.mats.sidewalk, { shadow: false });
    this.add(curb.build(), this.mats.concrete, { shadow: false });
    const grassM = new THREE.MeshStandardMaterial({ color: 0x4f7a32, map: TX.grassTexture(), roughness: 0.95 });
    this.add(park.build(), grassM, { shadow: false });
    this.add(plaza.build(), new THREE.MeshStandardMaterial({ map: TX.plazaTexture(), roughness: 0.8 }), { shadow: false });
    this.buildGarageHQ();
    this.buildPlaza();
  }

  buildBuildings() {
    const conc = new GB(), glass = new GB(), roofs = new GB();
    const rng = mulberry32(77);
    for (const b of this.w.buildings) {
      if (b.kind !== 'glass' && b.kind !== 'concrete') continue;
      const y0 = 4.15, h = Math.round(b.h / 3.5) * 3.5;
      const tint = b.kind === 'glass'
        ? lin(...[[0.85, 0.95, 1.05], [0.8, 1.0, 0.95], [1.0, 1.0, 1.0], [0.9, 0.9, 1.0]][Math.floor(b.hue * 4)].map(v => Math.min(1, v)))
        : lin(...[[1, 0.95, 0.88], [0.9, 0.88, 0.85], [0.95, 0.82, 0.72], [0.78, 0.8, 0.82], [0.92, 0.9, 0.95]][Math.floor(b.hue * 5)]);
      const gb = b.kind === 'glass' ? glass : conc;
      // podium (ground floor) slightly wider for tall towers
      if (h > 50) {
        conc.box(b.x, y0 + 3, b.z, b.w + 1, 6, b.d + 1, 0, { su: 16, sv: 14, faces: 'xXzZ', col: lin(0.55, 0.55, 0.58) });
        roofs.box(b.x, y0 + 3, b.z, b.w + 1, 6, b.d + 1, 0, { su: 8, sv: 8, faces: 'Y', col: lin(0.7, 0.7, 0.7) });
      }
      gb.box(b.x, y0 + h / 2, b.z, b.w, h, b.d, 0, { su: 16, sv: 14, faces: 'xXzZ', col: tint });
      roofs.box(b.x, y0 + h / 2, b.z, b.w, h, b.d, 0, { su: 8, sv: 8, faces: 'Y', col: [1, 1, 1] });
      // parapet & rooftop units
      roofs.box(b.x, y0 + h + 0.5, b.z - b.d / 2 + 0.2, b.w, 1, 0.4, 0, { su: 4, sv: 4, col: lin(0.6, 0.6, 0.6) });
      roofs.box(b.x, y0 + h + 0.5, b.z + b.d / 2 - 0.2, b.w, 1, 0.4, 0, { su: 4, sv: 4, col: lin(0.6, 0.6, 0.6) });
      roofs.box(b.x - b.w / 2 + 0.2, y0 + h + 0.5, b.z, 0.4, 1, b.d, 0, { su: 4, sv: 4, col: lin(0.6, 0.6, 0.6) });
      roofs.box(b.x + b.w / 2 - 0.2, y0 + h + 0.5, b.z, 0.4, 1, b.d, 0, { su: 4, sv: 4, col: lin(0.6, 0.6, 0.6) });
      const units = 1 + Math.floor(rng() * 3);
      for (let u = 0; u < units; u++) roofs.box(b.x + (rng() - 0.5) * b.w * 0.5, y0 + h + 1.2, b.z + (rng() - 0.5) * b.d * 0.5, 3 + rng() * 4, 2.4, 3 + rng() * 4, 0, { su: 4, sv: 4, col: lin(0.75, 0.75, 0.76) });
      if (h > 120 && rng() < 0.6) roofs.box(b.x, y0 + h + 10, b.z, 0.5, 20, 0.5, 0, { col: lin(0.4, 0.4, 0.4) });
    }
    this.add(conc.build(), this.mats.facadeConcrete, { name: 'buildings' });
    this.add(glass.build(), this.mats.facadeGlass, { name: 'towers' });
    this.add(roofs.build(), this.mats.roof);
  }

  buildGarageHQ() {
    const g = this.w.buildings.find(b => b.kind === 'garage'); if (!g) return;
    const gb = new GB(), y0 = 4.15;
    gb.box(g.x, y0 + g.h / 2, g.z, g.w, g.h, g.d, 0, { su: 16, sv: 14, faces: 'xXzZ', col: lin(0.22, 0.23, 0.26) });
    const roofs = new GB(); roofs.box(g.x, y0 + g.h / 2, g.z, g.w, g.h, g.d, 0, { su: 8, sv: 8, faces: 'Y', col: [1, 1, 1] });
    this.add(gb.build(), this.mats.metal); this.add(roofs.build(), this.mats.roof);
    // roll-up doors on the north face (toward the street), glowing trims
    const doors = new GB(), front = g.z - g.d / 2;
    for (let k = -1; k <= 1; k++) doors.box(g.x + k * 20, y0 + 3.2, front - 0.06, 14, 6.4, 0.12, 0, { su: 14, sv: 6.4, col: k === 0 ? lin(0.05, 0.05, 0.06) : lin(0.55, 0.56, 0.58) });
    this.add(doors.build(), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.4 }));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(36, 6), new THREE.MeshStandardMaterial({ map: TX.signTexture('garage', 'STREET LEGENDS GARAGE', { glow: '#ff2d55', font: 'bold 120px Arial' }), emissive: 0xffffff, emissiveMap: TX.signTexture('garage', 'STREET LEGENDS GARAGE'), emissiveIntensity: 0.9 }));
    sign.position.set(g.x, y0 + 10.2, front - 0.15); sign.rotation.y = Math.PI; this.group.add(sign);
    this.nightMats.push({ m: sign.material, day: 0.9, night: 2.2 });
    const strip = new THREE.Mesh(new THREE.BoxGeometry(g.w, 0.25, 0.2), new THREE.MeshStandardMaterial({ color: 0xff2d55, emissive: 0xff2d55, emissiveIntensity: 1.5 }));
    strip.position.set(g.x, y0 + 7.2, front - 0.1); this.group.add(strip);
    this.garageHQ = { x: g.x, z: front - 8, y: y0 };
  }
  buildPlaza() {
    const M = POI.meet, gb = new GB();
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; gb.box(M.x + Math.cos(a) * 30, 4.15 + 0.25, M.z + Math.sin(a) * 30, 3, 0.5, 0.7, -a, { col: lin(0.45, 0.32, 0.2) }); }
    gb.box(M.x, 4.4, M.z, 6, 0.5, 6, 0, { col: lin(0.6, 0.6, 0.62) });
    this.add(gb.build(), this.mats.paint);
  }

  buildParking() {
    const P = this.w.parking; if (!P) return;
    const slab = new GB(), walls = new GB();
    const conc = lin(0.62, 0.61, 0.6);
    for (let l = 1; l < P.levels.length; l++) {
      const y = P.base + P.levels[l];
      slab.box(P.x, y - 0.2, P.z, P.x1 - P.x0, 0.4, P.z1 - P.z0, 0, { su: 4, sv: 4, faces: 'xXzZy', col: conc });
      walls.box(P.x, y + 0.5, P.z0, P.x1 - P.x0, 1, 0.4, 0, { su: 4, sv: 4, col: conc });
      walls.box(P.x, y + 0.5, P.z1, P.x1 - P.x0, 1, 0.4, 0, { su: 4, sv: 4, col: conc });
      walls.box(P.x1, y + 0.5, P.z, 0.4, 1, P.z1 - P.z0, 0, { su: 4, sv: 4, col: conc });
      walls.box(P.x0, y + 0.5, P.z, 0.4, 1, P.z1 - P.z0 - 18, 0, { su: 4, sv: 4, col: conc });
    }
    for (let px = P.x0 + 8; px < P.x1 - 4; px += 16) for (let pz = P.z0 + 11; pz < P.z1 - 4; pz += 22)
      walls.box(px, P.base + 7, pz, 0.8, 14, 0.8, 0, { su: 2, sv: 4, col: conc });
    for (const d of this.w.decks) if (d.kind === 'ramp' || d.kind === 'landing') this.deckSlab(slab, d, 0.4, conc);
    walls.box(P.x0 - 8.4, P.base + 7, P.z, 0.4, 14, P.z1 - P.z0, 0, { su: 4, sv: 4, col: conc });
    this.add(walls.build(), this.mats.concrete);
    this.add(slab.build(), this.mats.concrete);
    // painted deck tops
    const tops = new GB();
    for (let l = 1; l < P.levels.length; l++) tops.quad([P.x0, P.base + P.levels[l] + 0.01, P.z1], [P.x1, P.base + P.levels[l] + 0.01, P.z1], [P.x1, P.base + P.levels[l] + 0.01, P.z0], [P.x0, P.base + P.levels[l] + 0.01, P.z0]);
    this.add(tops.build(), new THREE.MeshStandardMaterial({ map: TX.parkingTexture(), roughness: 0.85 }), { shadow: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), new THREE.MeshStandardMaterial({ map: TX.signTexture('park', 'P  PARKING', { bg: '#0d47a1', glow: '#fff', font: 'bold 140px Arial' }), emissive: 0xffffff, emissiveMap: TX.signTexture('park', 'P  PARKING'), emissiveIntensity: 0.6 }));
    sign.position.set(P.x, P.base + 14.4, P.z1 + 0.25); this.group.add(sign);
  }
  deckSlab(gb, d, thick, col) {
    const corner = (u, v, top) => {
      const t = (u + d.hl) / (2 * d.hl), h = d.h0 + (d.h1 - d.h0) * t - (top ? 0 : thick);
      return [d.cx + d.ux * u - d.uz * v, h, d.cz + d.uz * u + d.ux * v];
    };
    const L = d.hl, W = d.hw;
    const a = corner(-L, -W, 1), b = corner(L, -W, 1), c = corner(L, W, 1), e = corner(-L, W, 1);
    const a2 = corner(-L, -W, 0), b2 = corner(L, -W, 0), c2 = corner(L, W, 0), e2 = corner(-L, W, 0);
    const len = 2 * L / 4, wid = 2 * W / 4;
    gb.quad(a, e, c, b, [0, 0, wid, 0, wid, len, 0, len], col); // top (winding chosen for +y normal)
    gb.quad(a2, b2, c2, e2, [0, 0, len, 0, len, wid, 0, wid], col);
    gb.quad(a2, a, b, b2, [0, 0, 0, 1, len, 1, len, 0], col);
    gb.quad(c2, c, e, e2, [0, 0, 0, 1, len, 1, len, 0], col);
  }

  buildTunnel() {
    const T = this.w.tunnel; if (!T) return;
    const gb = new GB(), c = lin(0.55, 0.55, 0.56), z0 = T.z - T.len / 2, z1 = T.z + T.len / 2;
    gb.box(-8.6, 7.25, T.z, 1, 6.5, T.len, 0, { su: 4, sv: 4, col: c });
    gb.box(8.6, 7.25, T.z, 1, 6.5, T.len, 0, { su: 4, sv: 4, col: c });
    gb.box(0, 10.9, T.z, 18.4, 0.8, T.len, 0, { su: 4, sv: 4, col: c });
    for (const z of [z0, z1]) gb.box(0, 12, z, 26, 3, 1.2, 0, { su: 4, sv: 4, col: lin(0.4, 0.4, 0.42) });
    this.add(gb.build(), this.mats.concrete);
    const lights = new GB();
    for (let z = z0 + 4; z < z1 - 2; z += 7) { lights.box(-4, 10.45, z, 0.4, 0.1, 3, 0, {}); lights.box(4, 10.45, z, 0.4, 0.1, 3, 0, {}); }
    this.add(lights.build(), this.mats.lightStrip, { shadow: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.2), new THREE.MeshStandardMaterial({ map: TX.signTexture('tunnel', 'CENTRAL TUNNEL', { bg: '#14532d', glow: '#fff', font: 'bold 110px Arial' }) }));
    sign.position.set(0, 12, z1 + 0.62); this.group.add(sign);
  }

  buildBridges() {
    const gb = new GB(), c = lin(0.6, 0.6, 0.6);
    for (const d of this.w.decks) if (d.kind === 'bridge') {
      const D = { ...d, h0: d.h0 - 0.05, h1: d.h1 - 0.05 };
      this.deckSlab(gb, D, 1.3, c);
    }
    for (const r of this.w.roads) {
      for (let i = 0; i < r.pts.length; i += 6) {
        if (!r.bridge[i]) continue;
        const p = r.pts[i], t = r.tangents[i], top = r.h[i] - 1.3;
        const ground = this.w.heightAt(p.x, p.z);
        if (top - ground < 1) continue;
        for (const s of [-1, 1]) {
          const x = p.x - t.z * r.hw * 0.6 * s, z = p.z + t.x * r.hw * 0.6 * s;
          gb.box(x, (top + ground - 2) / 2, z, 1.4, top - ground + 2, 1.4, Math.atan2(-t.z, t.x), { su: 2, sv: 4, col: c });
        }
      }
    }
    this.add(gb.build(), this.mats.concrete);
  }

  buildRails() {
    const guard = new GB(), posts = new GB(), tyres = new GB(), jersey = new GB();
    for (const run of this.w.rails) {
      for (let i = 0; i < run.pts.length - 1; i++) {
        const a = run.pts[i], b = run.pts[i + 1];
        if (run.type === 'guardrail') {
          guard.beam(a.x, a.z, b.x, b.z, a.y + 0.45, a.y + 0.8, 0.08, { su: 4, sv: 1 });
          posts.box(a.x, a.y + 0.4, a.z, 0.14, 0.9, 0.14, 0, { col: lin(0.5, 0.5, 0.5) });
        } else if (run.type === 'tyrewall') tyres.beam(a.x, a.z, b.x, b.z, a.y - 0.1, a.y + 1.1, 0.9, { su: 2, sv: 1.2 });
        else jersey.beam(a.x, a.z, b.x, b.z, a.y - 0.1, a.y + 1.1, 0.6, { su: 3, sv: 3, col: lin(0.75, 0.75, 0.73) });
      }
    }
    const A = this.w.arena;
    if (A) {
      const ax0 = A.x - A.w / 2, ax1 = A.x + A.w / 2, az0 = A.z - A.d / 2, az1 = A.z + A.d / 2, y = A.h;
      const col = lin(0.85, 0.85, 0.82);
      jersey.beam(ax0, az0, ax1, az0, y, y + 1.1, 0.8, { su: 3, sv: 3, col }); jersey.beam(ax0, az1, ax1, az1, y, y + 1.1, 0.8, { su: 3, sv: 3, col });
      jersey.beam(ax1, az0, ax1, az1, y, y + 1.1, 0.8, { su: 3, sv: 3, col });
      jersey.beam(ax0, az0, ax0, A.z - 18, y, y + 1.1, 0.8, { su: 3, sv: 3, col }); jersey.beam(ax0, A.z + 18, ax0, az1, y, y + 1.1, 0.8, { su: 3, sv: 3, col });
    }
    this.add(guard.build(), this.mats.steel);
    this.add(posts.build(), this.mats.paint);
    this.add(tyres.build(), this.mats.tyrewall);
    this.add(jersey.build(), this.mats.concrete);
  }

  buildIndustry() {
    const I = this.w.industry; if (!I) return;
    const wh = new GB(), roofs = new GB(), doors = new GB();
    const pal = [[0.55, 0.62, 0.7], [0.75, 0.72, 0.65], [0.6, 0.35, 0.3], [0.7, 0.7, 0.72], [0.4, 0.5, 0.45]];
    for (const w of I.warehouses) {
      const y0 = this.w.heightAt(w.x, w.z) - 0.5;
      wh.box(w.x, y0 + w.h / 2, w.z, w.w, w.h, w.d, 0, { su: 16, sv: 14, faces: 'xXzZ', col: lin(...pal[Math.floor(w.hue * pal.length)]) });
      roofs.box(w.x, y0 + w.h / 2, w.z, w.w, w.h, w.d, 0, { su: 8, sv: 8, faces: 'Y', col: [0.9, 0.9, 0.9] });
      for (let k = 0; k < Math.floor(w.w / 14); k++) doors.box(w.x - w.w / 2 + 7 + k * 14, y0 + 3.2, w.z + w.d / 2 + 0.05, 6, 5.5, 0.1, 0, { col: lin(0.25, 0.27, 0.3) });
    }
    this.add(wh.build(), this.mats.metal); this.add(roofs.build(), this.mats.roof); this.add(doors.build(), this.mats.paint);
    // containers (instanced)
    const ct = TX.containerTexture();
    const cg = new THREE.BoxGeometry(12.2, 2.6, 2.44);
    const cm = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ map: ct, roughness: 0.6, metalness: 0.3 }), I.containers.length);
    const cols = [0xb33a2e, 0x1f5fa8, 0x2f7a3c, 0xd9822b, 0x7a7d80, 0x237a7a].map(c => new THREE.Color(c));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    I.containers.forEach((c, k) => { q.setFromAxisAngle(up, c.rot); m4.compose(new THREE.Vector3(c.x, c.y + 1.3, c.z), q, one); cm.setMatrixAt(k, m4); cm.setColorAt(k, cols[c.color]); });
    cm.castShadow = cm.receiveShadow = true; this.group.add(cm);
    // cranes and tanks
    const cr = new GB(), y = lin(0.9, 0.68, 0.1);
    for (const c of I.cranes) {
      const g = this.w.heightAt(c.x, c.z);
      for (const [dx, dz] of [[-6, -8], [-6, 8], [10, -8], [10, 8]]) cr.box(c.x + dx, g + 20, c.z + dz, 1.4, 40, 1.4, 0, { col: y });
      cr.box(c.x + 2, g + 40.5, c.z - 8, 18, 1.8, 1.6, 0, { col: y }); cr.box(c.x + 2, g + 40.5, c.z + 8, 18, 1.8, 1.6, 0, { col: y });
      cr.box(c.x + 14, g + 43, c.z, 70, 2.2, 3, 0, { col: y }); cr.box(c.x - 2, g + 44, c.z, 10, 4, 8, 0, { col: lin(0.8, 0.8, 0.8) });
    }
    this.add(cr.build(), this.mats.paint);
    const tanks = I.tanks.map(t => { const g = new THREE.CylinderGeometry(t.r, t.r, t.h, 28); g.translate(t.x, this.w.heightAt(t.x, t.z) + t.h / 2, t.z); return g; });
    if (tanks.length) this.add(mergeGeometries(tanks), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.4, metalness: 0.3 }));
  }

  buildPads() {
    for (const p of this.w.pads) {
      const arena = p.id === 'driftArena';
      const g = new THREE.PlaneGeometry(p.w, p.d); g.rotateX(-Math.PI / 2);
      const mat = arena ? new THREE.MeshStandardMaterial({ map: TX.arenaTexture(), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }) : this.mats.asphalt;
      if (arena) this.wetMats.push({ m: mat, dry: 0.9, wet: 0.25 });
      const m = this.add(g, mat, { shadow: false }); m.position.set(p.x, p.h + 0.03, p.z); m.updateMatrix();
      if (arena) {
        const tw = new GB(), c = lin(0.35, 0.35, 0.38);
        const heads = [];
        for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const x = p.x + sx * (p.w / 2 + 4), z = p.z + sz * (p.d / 2 + 4);
          tw.box(x, p.h + 10, z, 0.8, 20, 0.8, 0, { col: c });
          heads.push([x - sx * 0.8, p.h + 20, z - sz * 0.8]);
        }
        this.add(tw.build(), this.mats.paint);
        const hg = mergeGeometries(heads.map(([x, y, z]) => new THREE.BoxGeometry(3, 1.6, 0.6).translate(x, y, z)));
        this.add(hg, this.mats.lampHead, { shadow: false });
        this.floodlights = heads;
      }
    }
  }

  buildCircuitProps() {
    const r = this.w.roads.find(x => x.id === 'circuit'); if (!r) return;
    const p0 = r.pts[0], t0 = r.tangents[0], y = r.h[0];
    // curbs on corners
    const curb = new GB();
    for (let i = 0; i < r.pts.length; i++) {
      const a = r.tangents[(i - 3 + r.pts.length) % r.pts.length], b = r.tangents[(i + 3) % r.pts.length];
      const turn = Math.abs(a.x * b.z - a.z * b.x);
      if (turn < 0.12) continue;
      const j = (i + 1) % r.pts.length, p = r.pts[i], q = r.pts[j], ti = r.tangents[i], tj = r.tangents[j];
      for (const s of [-1, 1]) {
        const o0 = r.hw - 0.3, o1 = r.hw + 1.2;
        const P = (pp, tt, o) => [pp.x - tt.z * o * s, r.h[0] + 0.07, pp.z + tt.x * o * s];
        const A = P(p, ti, o0), B = P(p, ti, o1), C = P(q, tj, o1), D = P(q, tj, o0);
        if (s > 0) curb.quad(A, D, C, B, [0, 0, 0, 1, 1, 1, 1, 0]); else curb.quad(A, B, C, D, [0, 0, 1, 0, 1, 1, 0, 1]);
      }
    }
    this.add(curb.build(), this.mats.curb, { shadow: false });
    // start / finish line + gantry with 5 start lights
    const rx = -t0.z, rz = t0.x, heading = Math.atan2(-t0.x, -t0.z);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(r.hw * 2, 1.6), this.mats.checker);
    line.rotation.set(-Math.PI / 2, 0, heading); line.position.set(p0.x, y + 0.06, p0.z); this.group.add(line);
    const gan = new GB(), gc = lin(0.85, 0.85, 0.88);
    for (const s of [-1, 1]) gan.box(p0.x + rx * (r.hw + 1.5) * s, y + 4, p0.z + rz * (r.hw + 1.5) * s, 0.8, 8, 0.8, heading, { col: gc });
    gan.box(p0.x, y + 8.4, p0.z, r.hw * 2 + 4, 1.4, 1, heading + Math.PI / 2, { col: lin(0.15, 0.15, 0.18) });
    this.add(gan.build(), this.mats.paint);
    this.startLights = this.makeLightRow(5, p0.x, y + 8.4, p0.z, rx, rz, heading, 1.6);
    // grandstand on the outside of the main straight
    this.grandstand(r, 12, 40, r.hw + 16);
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(r.hw * 2, 1.3), new THREE.MeshStandardMaterial({ map: TX.signTexture('apex', 'APEX INTERNATIONAL', { bg: '#b71c1c', glow: '#000', font: 'bold 130px Arial' }) }));
    banner.position.set(p0.x - t0.x * 0.55, y + 8.4, p0.z - t0.z * 0.55); banner.rotation.y = heading; this.group.add(banner);
    const b2 = banner.clone(); b2.position.set(p0.x + t0.x * 0.55, y + 8.4, p0.z + t0.z * 0.55); b2.rotation.y = heading + Math.PI; this.group.add(b2);
  }
  makeLightRow(n, x, y, z, rx, rz, heading, gap, opts = {}) {
    const offMat = new THREE.MeshStandardMaterial({ color: 0x220000, roughness: 0.3 });
    const meshes = [];
    for (let k = 0; k < n; k++) {
      const f = (k - (n - 1) / 2) * gap;
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), offMat.clone());
      m.position.set(x + rx * f, y - 0.1, z + rz * f); this.group.add(m);
      const m2 = m.clone(); m2.material = m.material; this.group.add(m2);
      const fx = -Math.sin(heading), fz = -Math.cos(heading);
      m.position.x += fx * 0.55; m.position.z += fz * 0.55; m2.position.x -= fx * 0.55; m2.position.z -= fz * 0.55;
      meshes.push(m);
    }
    const set = (reds, green) => meshes.forEach((m, k) => {
      const on = green ? 'g' : k < reds ? 'r' : '';
      m.material.color.setHex(on === 'g' ? 0x00ff55 : on === 'r' ? 0xff1010 : 0x220000);
      m.material.emissive.setHex(on === 'g' ? 0x00ff55 : on === 'r' ? 0xff0000 : 0);
      m.material.emissiveIntensity = on ? 3 : 0;
    });
    void opts;
    return { meshes, set };
  }
  grandstand(r, i0, i1, off) {
    const gb = new GB(), seat = [lin(0.8, 0.1, 0.1), lin(0.1, 0.3, 0.8), lin(0.9, 0.9, 0.9)];
    for (let i = i0; i < i1; i += 2) {
      const p = r.pts[i], q = r.pts[i + 2], t = r.tangents[i];
      const h = Math.atan2(-t.z, t.x);
      for (let s = 0; s < 6; s++) {
        const o = off + s * 1.6;
        const x = (p.x + q.x) / 2 - t.z * o, z = (p.z + q.z) / 2 + t.x * o;
        gb.box(x, r.h[i] + 0.6 + s * 0.8, z, p.distanceTo(q) + 0.05, 1.2 + s * 1.6 - s * 0.8 + s * 0.8, 1.6, h, { col: seat[(s + i) % 3] });
      }
      const x = (p.x + q.x) / 2 - t.z * (off + 6 * 1.6 + 0.5), z = (p.z + q.z) / 2 + t.x * (off + 6 * 1.6 + 0.5);
      gb.box(x, r.h[i] + 5, z, p.distanceTo(q) + 0.05, 10, 0.6, h, { col: lin(0.5, 0.5, 0.55) });
      const xr = (p.x + q.x) / 2 - t.z * (off + 4.5), zr = (p.z + q.z) / 2 + t.x * (off + 4.5);
      gb.box(xr, r.h[i] + 10.2, zr, p.distanceTo(q) + 0.05, 0.4, 11, h, { col: lin(0.85, 0.85, 0.88) });
    }
    this.add(gb.build(), this.mats.paint);
  }

  buildDragProps() {
    const r = this.w.roads.find(x => x.id === 'drag'); if (!r) return;
    const y = r.h[0];
    const startX = 360, finishX = 360 + 402.3, z = 900;
    this.drag = { startX, finishX, z, y, laneZ: [z - 5, z + 5] };
    for (const [x, w] of [[startX, 1], [finishX, 2.5]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, r.hw * 2), x === finishX ? this.mats.checker : new THREE.MeshStandardMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.06, z); this.group.add(m);
    }
    const gb = new GB(), c = lin(0.2, 0.2, 0.22);
    gb.box(startX + 1.5, y + 1.6, z, 0.25, 3.2, 0.25, 0, { col: c }); gb.box(startX + 1.5, y + 3.0, z, 0.3, 2.2, 1.2, 0, { col: c });
    for (const s of [-1, 1]) gb.box(finishX, y + 4.5, z + s * (r.hw + 1), 0.6, 9, 0.6, 0, { col: lin(0.8, 0.8, 0.8) });
    gb.box(finishX, y + 9, z, 0.8, 1.2, r.hw * 2 + 3, 0, { col: c });
    this.add(gb.build(), this.mats.paint);
    // christmas tree: per lane column of [stage, amber x3, green, red]
    const colours = [0xffffff, 0xffaa00, 0xffaa00, 0xffaa00, 0x00ff44, 0xff0000];
    const lamps = [];
    for (const side of [-1, 1]) {
      const col = [];
      colours.forEach((c, k) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: c, emissiveIntensity: 0 }));
        m.position.set(startX + 1.32, y + 3.9 - k * 0.3, z + side * 0.3); this.group.add(m); col.push(m);
      });
      lamps.push(col);
    }
    this.dragTree = { lamps, set(stage) { // stage: 0 off, 1 staged, 2-4 ambers, 5 green, 6 red (foul)
      for (const col of lamps) col.forEach((m, k) => { m.material.emissiveIntensity = (k === 0 && stage >= 1 && stage < 6) || (k >= 1 && k <= 3 && stage === k + 1) || (k === 4 && stage === 5) || (k === 5 && stage === 6) ? 4 : 0; });
    } };
    // stands on the north side
    const gs = new GB(), seat = [lin(0.8, 0.1, 0.1), lin(0.1, 0.3, 0.8), lin(0.9, 0.9, 0.9)];
    for (let s = 0; s < 5; s++) gs.box(startX + 160, y + 0.6 + s * 0.8, z - r.hw - 14 - s * 1.6, 220, 1.2 + s * 0.8 * 0, 1.6, 0, { col: seat[s % 3] });
    for (let s = 0; s < 5; s++) gs.box(startX + 160, y + s * 0.4 + 0.2, z - r.hw - 14 - s * 1.6, 220, 0.4 + s * 0.8, 1.6, 0, { col: lin(0.5, 0.5, 0.5) });
    this.add(gs.build(), this.mats.paint);
  }

  buildGasStations() {
    const gb = new GB(), canopy = new GB();
    this.gasStations = [];
    for (const p of this.w.pads.filter(x => x.id === 'gas')) {
      const y = p.h;
      for (const sx of [-7, 7]) for (const sz of [-4, 4]) gb.box(p.x + sx, y + 2.7, p.z + sz, 0.5, 5.4, 0.5, 0, { col: lin(0.85, 0.85, 0.85) });
      canopy.box(p.x, y + 5.7, p.z, 22, 0.8, 14, 0, { col: lin(0.9, 0.9, 0.92) });
      for (const sx of [-7, 7]) {
        gb.box(p.x + sx, y + 0.15, p.z, 1.6, 0.3, 4.4, 0, { col: lin(0.7, 0.7, 0.7) });
        for (const sz of [-1.2, 1.2]) gb.box(p.x + sx, y + 1.0, p.z + sz, 0.8, 1.7, 0.6, 0, { col: lin(0.85, 0.15, 0.15) });
      }
      gb.box(p.x, y + 2.25, p.z + 10, 16, 4.5, 5, 0, { col: lin(0.92, 0.92, 0.9), su: 4, sv: 4 });
      gb.box(p.x + 14, y + 4, p.z - 10, 0.6, 8, 0.6, 0, { col: lin(0.3, 0.3, 0.3) });
      this.gasStations.push({ x: p.x, z: p.z, y });
    }
    this.add(gb.build(), this.mats.paint);
    this.add(canopy.build(), this.mats.paint);
    const strip = mergeGeometries(this.gasStations.map(s => new THREE.BoxGeometry(22.2, 0.3, 14.2).translate(s.x, s.y + 5.95, s.z)));
    const sm = new THREE.MeshStandardMaterial({ color: 0xe53935, emissive: 0xe53935, emissiveIntensity: 0.4 });
    this.add(strip, sm, { shadow: false }); this.nightMats.push({ m: sm, day: 0.4, night: 1.6 });
    const under = mergeGeometries(this.gasStations.map(s => new THREE.PlaneGeometry(18, 10).rotateX(Math.PI / 2).translate(s.x, s.y + 5.29, s.z)));
    this.add(under, this.mats.lampHead, { shadow: false });
    const signMat = new THREE.MeshStandardMaterial({ map: TX.signTexture('fuel', 'FUEL · NITRO', { bg: '#0b0b0b', glow: '#00e5ff', font: 'bold 130px Arial' }), emissive: 0xffffff, emissiveMap: TX.signTexture('fuel', 'FUEL · NITRO'), emissiveIntensity: 0.5, side: THREE.DoubleSide });
    this.nightMats.push({ m: signMat, day: 0.5, night: 1.8 });
    for (const s of this.gasStations) { const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), signMat); m.position.set(s.x + 14, s.y + 8.6, s.z - 10); this.group.add(m); }
  }

  buildLamps() {
    const L = this.w.lamps || [];
    const poleG = mergeGeometries([new THREE.CylinderGeometry(0.1, 0.15, 8.5, 8).translate(0, 4.25, 0), new THREE.BoxGeometry(0.12, 0.12, 2.6).translate(0, 8.4, 1.2)]);
    const headG = new THREE.BoxGeometry(0.5, 0.18, 1.0).translate(0, 8.3, 2.4);
    const poles = new THREE.InstancedMesh(poleG, new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.5, metalness: 0.6 }), L.length);
    const heads = new THREE.InstancedMesh(headG, this.mats.lampHead, L.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    this.lampHeads = [];
    L.forEach(([x, y, z, dx, dz], k) => {
      const a = Math.atan2(dx, dz); q.setFromAxisAngle(up, a);
      m4.compose(new THREE.Vector3(x, y, z), q, one); poles.setMatrixAt(k, m4); heads.setMatrixAt(k, m4);
      this.lampHeads.push(new THREE.Vector3(x + dx * 2.4, y + 8.1, z + dz * 2.4));
    });
    poles.castShadow = true; this.group.add(poles, heads);
    // a small pool of real point lights follows the camera at night
    this.lightPool = [];
    for (let k = 0; k < 6; k++) { const pl = new THREE.PointLight(0xffc98a, 0, 34, 1.6); this.group.add(pl); this.lightPool.push(pl); }
  }

  buildVegetation() {
    const T = this.w.trees; if (!T) return;
    const colorize = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) { a[k * 3] = c[0]; a[k * 3 + 1] = c[1]; a[k * 3 + 2] = c[2]; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.index) return g.toNonIndexed(); return g; };
    const jitter = (g, amt, seed) => { const r = mulberry32(seed), p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) * (1 + (r() - 0.5) * amt), p.getY(k) * (1 + (r() - 0.5) * amt * 0.5), p.getZ(k) * (1 + (r() - 0.5) * amt)); g.computeVertexNormals(); return g; };
    const bark = lin(0.33, 0.24, 0.16);
    const strip = (g) => { g.deleteAttribute('uv'); return g; };
    const geos = {
      conifer: mergeGeometries([
        colorize(strip(new THREE.CylinderGeometry(0.18, 0.3, 3, 6).translate(0, 1.5, 0)), bark),
        colorize(strip(jitter(new THREE.ConeGeometry(2.7, 4.4, 8).translate(0, 4.4, 0), 0.15, 1)), lin(0.13, 0.27, 0.15)),
        colorize(strip(jitter(new THREE.ConeGeometry(2.1, 3.8, 8).translate(0, 6.6, 0), 0.15, 2)), lin(0.15, 0.3, 0.16)),
        colorize(strip(jitter(new THREE.ConeGeometry(1.3, 3.2, 8).translate(0, 8.7, 0), 0.15, 3)), lin(0.17, 0.33, 0.18)),
      ]),
      broad: mergeGeometries([
        colorize(strip(new THREE.CylinderGeometry(0.2, 0.32, 3.6, 6).translate(0, 1.8, 0)), bark),
        colorize(strip(jitter(new THREE.IcosahedronGeometry(2.8, 1).scale(1, 0.8, 1).translate(0, 5.2, 0), 0.25, 4)), lin(0.24, 0.4, 0.15)),
        colorize(strip(jitter(new THREE.IcosahedronGeometry(1.9, 1).translate(1.2, 6.4, 0.5), 0.25, 5)), lin(0.28, 0.45, 0.17)),
      ]),
      palm: mergeGeometries([
        colorize(strip(new THREE.CylinderGeometry(0.16, 0.26, 7, 6).translate(0, 3.5, 0)), lin(0.45, 0.36, 0.25)),
        ...Array.from({ length: 7 }, (_, k) => colorize(strip(new THREE.BoxGeometry(0.6, 0.06, 3.4).translate(0, 0, 1.6).rotateX(0.45).rotateY(k / 7 * Math.PI * 2).translate(0, 7, 0)), lin(0.22, 0.42, 0.13))),
      ]),
      rock: colorize(strip(jitter(new THREE.DodecahedronGeometry(1, 0).scale(1, 0.65, 1), 0.4, 6)), lin(0.45, 0.43, 0.4)),
      bush: colorize(strip(jitter(new THREE.IcosahedronGeometry(1.1, 0).scale(1, 0.7, 1).translate(0, 0.5, 0), 0.3, 7)), lin(0.22, 0.36, 0.14)),
    };
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    const rng = mulberry32(3);
    // instanced per 320 m cell so frustum culling (camera and shadow) and distance culling work
    const CELL = 320; this.vegCells = [];
    for (const [kind, list] of Object.entries(T)) {
      if (!list.length) continue;
      const cells = new Map();
      for (const t of list) { const key = Math.floor(t[0] / CELL) + ',' + Math.floor(t[2] / CELL); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(t); }
      for (const [key, items] of cells) {
        const im = new THREE.InstancedMesh(geos[kind], mat, items.length);
        items.forEach(([x, y, z, sc, rot], k) => {
          q.setFromAxisAngle(up, rot); s.set(sc, sc * (0.85 + rng() * 0.3), sc); p.set(x, y - 0.15, z);
          m4.compose(p, q, s); im.setMatrixAt(k, m4);
          const v = 0.8 + rng() * 0.35; c.setRGB(v * (0.95 + rng() * 0.1), v, v * (0.9 + rng() * 0.1)); im.setColorAt(k, c);
        });
        im.castShadow = kind !== 'rock' && kind !== 'bush'; im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'veg_' + kind;
        const [cx, cz] = key.split(',').map(n => (+n + 0.5) * CELL);
        this.vegCells.push({ im, x: cx, z: cz, far: kind === 'bush' || kind === 'rock' ? 650 : 1500 });
        this.group.add(im);
      }
    }
  }

  buildCones() {
    const props = this.w.props.filter(p => p.type === 'cone');
    const g = mergeGeometries([
      new THREE.BoxGeometry(0.42, 0.04, 0.42).translate(0, 0.02, 0).toNonIndexed(),
      new THREE.ConeGeometry(0.17, 0.7, 12).translate(0, 0.39, 0).toNonIndexed(),
    ].map(x => { x.deleteAttribute('uv'); return x; }));
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let k = 0; k < g.attributes.position.count; k++) { const y = g.attributes.position.getY(k); const white = y > 0.38 && y < 0.5; col.set(white ? [0.9, 0.9, 0.9] : [1, 0.25, 0.02], k * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.cones = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), Math.max(1, props.length));
    this.cones.castShadow = true; this.coneProps = props; this.group.add(this.cones);
    this.updateCones();
  }
  updateCones() {
    const m4 = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    this.coneProps.forEach((c, k) => { e.set(c.tilt, c.rot, 0, 'YXZ'); q.setFromEuler(e); p.set(c.x, c.y, c.z); m4.compose(p, q, one); this.cones.setMatrixAt(k, m4); });
    this.cones.instanceMatrix.needsUpdate = true;
  }

  /** per-frame: water animation, night light pool, cones */
  update(dt, t, camPos, night) {
    for (const f of this.animated) f(dt, t);
    // distance culling of vegetation cells (fog hides the cut-off)
    if (this.vegCells && (!this._vegT || Math.abs(t - this._vegT) > 0.02 || !this._vegP || this._vegP.distanceToSquared(camPos) > 400)) {
      this._vegT = t; this._vegP = (this._vegP || new THREE.Vector3()).copy(camPos);
      for (const c of this.vegCells) c.im.visible = Math.hypot(c.x - camPos.x, c.z - camPos.z) < c.far + 230;
    }
    if (this.coneProps.some(c => c.knocked)) this.updateCones();
    // nearest lamps get real lights (only at night)
    if (night > 0.05 && this.lampHeads.length) {
      if (!this._lampT || t - this._lampT > 0.5) {
        this._lampT = t;
        const near = this.lampHeads.map(p => [p, p.distanceToSquared(camPos)]).sort((a, b) => a[1] - b[1]).slice(0, this.lightPool.length);
        near.forEach(([p], k) => this.lightPool[k].position.copy(p));
      }
      for (const l of this.lightPool) l.intensity = 60 * night;
    } else for (const l of this.lightPool) l.intensity = 0;
  }
  setNight(n) { for (const e of this.nightMats) e.m.emissiveIntensity = (e.day || 0) + ((e.night || 1) - (e.day || 0)) * n; }
  setWet(w) { for (const e of this.wetMats) { e.m.roughness = e.dry + (e.wet - e.dry) * w; e.m.color.setScalar(1 - 0.35 * w); } }

  /** 2D map image for the minimap / world map */
  mapCanvas(size = 1024) {
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
    const img = g.createImageData(size, size), w = this.w, S = WORLD_HALF * 2;
    for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
      const x = px / size * S - WORLD_HALF, z = py / size * S - WORLD_HALF, h = w.heightAt(x, z);
      let col;
      if (h < 0) col = [28, 70, 96];
      else if (w.inCity(x, z)) col = [70, 72, 78];
      else if (h < 2.6) col = [190, 176, 130];
      else { const t = Math.min(1, h / 180); col = [70 + 70 * t, 100 + 40 * t, 55 + 70 * t]; }
      const k = (py * size + px) * 4; img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const P = (x) => (x + WORLD_HALF) / S * size;
    g.fillStyle = '#9aa0a8';
    for (const b of w.buildings) if (b.w) g.fillRect(P(b.x - b.w / 2), P(b.z - b.d / 2), b.w / S * size, b.d / S * size);
    g.strokeStyle = '#d8d8d8'; g.lineCap = 'round';
    for (const L of cityLines) { g.lineWidth = 16 / S * size; g.beginPath(); g.moveTo(P(L), P(-CITY.half)); g.lineTo(P(L), P(CITY.half)); g.moveTo(P(-CITY.half), P(L)); g.lineTo(P(CITY.half), P(L)); g.stroke(); }
    for (const r of w.roads) {
      g.strokeStyle = r.def.type === 'circuit' ? '#ff5252' : r.def.type === 'trail' ? '#b08850' : r.def.type === 'highway' ? '#ffd54f' : '#eeeeee';
      g.lineWidth = Math.max(2, r.hw * 2 / S * size);
      g.beginPath(); r.pts.forEach((p, i) => i ? g.lineTo(P(p.x), P(p.z)) : g.moveTo(P(p.x), P(p.z))); if (r.closed) g.closePath(); g.stroke();
    }
    for (const p of w.pads) { g.fillStyle = '#555'; g.fillRect(P(p.x - p.w / 2), P(p.z - p.d / 2), p.w / S * size, p.d / S * size); }
    return c;
  }
}

function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
