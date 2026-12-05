// Routes: dense polylines AI drives along and races use for checkpoints/progress.
import { Vector3 } from '../vendor/three.module.js';

export class Route {
  /** pts: array of {x,y,z}; closed loop or open sprint */
  constructor(pts, closed, opts = {}) {
    this.closed = closed; this.hw = opts.hw || 6; this.name = opts.name || '';
    this.pts = pts.map(p => new Vector3(p.x, p.y, p.z));
    const n = this.pts.length;
    this.cum = new Float32Array(n + 1);
    for (let i = 1; i <= n; i++) {
      const a = this.pts[i - 1], b = this.pts[i % n];
      this.cum[i] = this.cum[i - 1] + (i === n && !closed ? 0 : Math.hypot(b.x - a.x, b.z - a.z));
    }
    this.length = closed ? this.cum[n] : this.cum[n - 1];
    // curvature (1/R) at each point
    this.curv = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = this.at(i - 3), b = this.pts[i], c = this.at(i + 3);
      const abx = b.x - a.x, abz = b.z - a.z, bcx = c.x - b.x, bcz = c.z - b.z;
      const cross = abx * bcz - abz * bcx;
      const la = Math.hypot(abx, abz), lb = Math.hypot(bcx, bcz), lc = Math.hypot(c.x - a.x, c.z - a.z);
      this.curv[i] = la * lb * lc > 1e-6 ? 2 * cross / (la * lb * lc) : 0; // signed, + = left turn? (x-z plane)
    }
    // vertical crest curvature (1/R, >0 over a crest): cars go light / airborne when v² · k > g
    this.crest = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = this.at(i - 4), b = this.pts[i], c = this.at(i + 4);
      const d1 = Math.hypot(b.x - a.x, b.z - a.z), d2 = Math.hypot(c.x - b.x, c.z - b.z);
      if (d1 < 0.5 || d2 < 0.5) continue;
      const ypp = 2 * ((c.y - b.y) / d2 - (b.y - a.y) / d1) / (d1 + d2);
      this.crest[i] = Math.max(0, -ypp);
    }
  }
  at(i) { const n = this.pts.length; return this.closed ? this.pts[((i % n) + n) % n] : this.pts[Math.max(0, Math.min(n - 1, i))]; }
  wrap(i) { const n = this.pts.length; return this.closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i)); }
  /** nearest index searching near a hint */
  nearest(x, z, hint = -1, window = 40) {
    const n = this.pts.length;
    let best = 0, bd = Infinity;
    if (hint < 0) { for (let i = 0; i < n; i++) { const p = this.pts[i]; const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i; } } return best; }
    for (let k = -window; k <= window; k++) {
      const i = this.wrap(hint + k); const p = this.pts[i]; const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  /** index at distance s ahead of index i */
  advance(i, s) {
    const n = this.pts.length; let j = i, acc = 0;
    while (acc < s) {
      const nj = j + 1;
      if (!this.closed && nj >= n) return n - 1;
      const a = this.pts[j % n], b = this.pts[nj % n];
      acc += Math.hypot(b.x - a.x, b.z - a.z); j = nj % n;
      if (j === i) break;
    }
    return j;
  }
  tangent(i, out = new Vector3()) { const a = this.at(i - 1), b = this.at(i + 1); return out.set(b.x - a.x, 0, b.z - a.z).normalize(); }
  /** distance along route for index */
  dist(i) { return this.cum[i]; }
  /** evenly spaced checkpoint indices */
  checkpoints(spacing = 150) {
    const out = []; const n = this.pts.length;
    let next = spacing;
    for (let i = 1; i < n; i++) if (this.cum[i] >= next) { out.push(i); next += spacing; }
    if (!this.closed) { if (out[out.length - 1] !== n - 1) out.push(n - 1); }
    else if (this.length - (out.length ? this.cum[out[out.length - 1]] : 0) < spacing * 0.4) out.pop();
    return out;
  }
  /** grid slots behind start index */
  gridSlot(k, startIdx = 0) {
    const row = Math.floor(k / 2), side = k % 2 === 0 ? -1 : 1;
    let i = startIdx, back = 10 + row * 9;
    // walk backwards along route
    let acc = 0; const n = this.pts.length;
    while (acc < back) {
      const pi = this.closed ? (i - 1 + n) % n : Math.max(0, i - 1);
      if (pi === i) break;
      acc += this.pts[i].distanceTo(this.pts[pi]); i = pi;
    }
    const p = this.pts[i], t = this.tangent(i);
    const off = side * Math.min(this.hw * 0.45, 3.2);
    return { x: p.x - t.z * off, y: p.y, z: p.z + t.x * off, heading: Math.atan2(-t.x, -t.z), idx: i };
  }
}

/** Route from a world road (optionally a slice / reversed). */
export function routeFromRoad(world, roadId, opts = {}) {
  const r = world.roads.find(x => x.id === roadId);
  let pts = r.pts.map((p, i) => ({ x: p.x, y: r.h[i], z: p.z }));
  if (opts.from !== undefined || opts.to !== undefined) pts = pts.slice(opts.from || 0, opts.to || pts.length);
  if (opts.reverse) pts.reverse();
  return new Route(pts, r.closed && opts.from === undefined, { hw: r.hw, name: r.def.name });
}

/** Route through explicit waypoints with rounded corners (city loops). */
export function routeFromWaypoints(world, wps, closed, opts = {}) {
  const out = []; const rad = opts.cornerRadius || 14; const n = wps.length;
  const segs = closed ? n : n - 1;
  const P = (i) => wps[((i % n) + n) % n];
  for (let s = 0; s < segs; s++) {
    const a = P(s), b = P(s + 1);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    const startTrim = (closed || s > 0) ? rad : 0, endTrim = (closed || s < segs - 1) ? rad : 0;
    for (let d = startTrim; d <= len - endTrim; d += 4) out.push([a[0] + ux * d, a[1] + uz * d]);
    if (closed || s < segs - 1) {
      // quadratic bezier corner around b
      const c = P(s + 2);
      const l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const vx = (c[0] - b[0]) / l2, vz = (c[1] - b[1]) / l2;
      const p0 = [b[0] - ux * rad, b[1] - uz * rad], p2 = [b[0] + vx * rad, b[1] + vz * rad];
      for (let t = 0.1; t < 1; t += 0.15) {
        const it = 1 - t;
        out.push([it * it * p0[0] + 2 * it * t * b[0] + t * t * p2[0], it * it * p0[1] + 2 * it * t * b[1] + t * t * p2[1]]);
      }
    }
  }
  return new Route(out.map(([x, z]) => ({ x, y: world.heightAt(x, z), z })), closed, { hw: opts.hw || 7, name: opts.name });
}
