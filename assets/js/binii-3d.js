/*!
 * Binii 3D — motor WebGL leve para o iPhone 3D da BiniiPhones.
 * Modelo procedural real (estrutura, vidro, câmeras, botões), materiais
 * metálicos com reflexos de estúdio, rotação, inclinação pelo mouse,
 * arraste no toque e rotação ligada à rolagem. Sem dependências (~20 KB).
 */
(function (global) {
  'use strict';

  /* ---------------- Matemática ---------------- */
  var M4 = {
    ident: function () { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; },
    mul: function (a, b) {
      var o = new Array(16);
      for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) {
        o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
      }
      return o;
    },
    persp: function (fovy, asp, n, f) {
      var t = 1 / Math.tan(fovy / 2);
      return [t/asp,0,0,0, 0,t,0,0, 0,0,(f+n)/(n-f),-1, 0,0,2*f*n/(n-f),0];
    },
    lookAt: function (e, t, u) {
      var z = norm([e[0]-t[0], e[1]-t[1], e[2]-t[2]]);
      var x = norm(cross(u, z)), y = cross(z, x);
      return [x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0,
        -dot(x,e), -dot(y,e), -dot(z,e), 1];
    },
    rotY: function (a) { var c = Math.cos(a), s = Math.sin(a); return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]; },
    rotX: function (a) { var c = Math.cos(a), s = Math.sin(a); return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]; },
    rotZ: function (a) { var c = Math.cos(a), s = Math.sin(a); return [c,s,0,0, -s,c,0,0, 0,0,1,0, 0,0,0,1]; },
    trans: function (x, y, z) { return [1,0,0,0, 0,1,0,0, 0,0,1,0, x,y,z,1]; },
    scale: function (s) { return [s,0,0,0, 0,s,0,0, 0,0,s,0, 0,0,0,1]; },
    nmat: function (m) { return [m[0],m[1],m[2], m[4],m[5],m[6], m[8],m[9],m[10]]; }
  };
  function cross(a, b) { return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; }
  function dot(a, b) { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]; }
  function norm(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0]/l, a[1]/l, a[2]/l]; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function hexToLin(hex) {
    hex = String(hex || '#888888').replace('#', '');
    if (hex.length === 3) hex = hex[0]+hex[0]+hex[1]+hex[1]+hex[2]+hex[2];
    var n = parseInt(hex, 16);
    return [((n>>16)&255)/255, ((n>>8)&255)/255, (n&255)/255].map(function (c) { return Math.pow(c, 2.2); });
  }
  function mixc(a, b, t) { return [lerp(a[0],b[0],t), lerp(a[1],b[1],t), lerp(a[2],b[2],t)]; }

  /* ---------------- Geometria ---------------- */
  function Geo() { this.p = []; this.n = []; this.uv = []; this.i = []; }
  Geo.prototype.v = function (x, y, z, nx, ny, nz, u, w) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u || 0, w || 0);
    return this.p.length / 3 - 1;
  };
  Geo.prototype.apply = function (m) {
    for (var k = 0; k < this.p.length; k += 3) {
      var x = this.p[k], y = this.p[k+1], z = this.p[k+2];
      this.p[k]   = m[0]*x + m[4]*y + m[8]*z + m[12];
      this.p[k+1] = m[1]*x + m[5]*y + m[9]*z + m[13];
      this.p[k+2] = m[2]*x + m[6]*y + m[10]*z + m[14];
      var nx = this.n[k], ny = this.n[k+1], nz = this.n[k+2];
      this.n[k]   = m[0]*nx + m[4]*ny + m[8]*nz;
      this.n[k+1] = m[1]*nx + m[5]*ny + m[9]*nz;
      this.n[k+2] = m[2]*nx + m[6]*ny + m[10]*nz;
    }
    return this;
  };

  /* Contorno retangular com cantos contínuos (superelipse) */
  function outline(w, h, r, exp, seg) {
    seg = seg || 14; exp = exp || 2;
    var pts = [], hw = w/2, hh = h/2;
    r = Math.min(r, hw, hh);
    var corners = [[hw-r, hh-r, 0], [-hw+r, hh-r, 1], [-hw+r, -hh+r, 2], [hw-r, -hh+r, 3]];
    corners.forEach(function (c) {
      for (var s = 0; s <= seg; s++) {
        var t = (c[2] + s/seg) * Math.PI/2;
        var ct = Math.cos(t), st = Math.sin(t);
        var x = c[0] + r * Math.sign(ct) * Math.pow(Math.abs(ct), 2/exp);
        var y = c[1] + r * Math.sign(st) * Math.pow(Math.abs(st), 2/exp);
        var last = pts[pts.length-1];
        if (!last || Math.hypot(last[0]-x, last[1]-y) > 1e-6) pts.push([x, y]);
      }
    });
    var n = pts.length, out = [];
    for (var k = 0; k < n; k++) {
      var a = pts[(k-1+n)%n], b = pts[(k+1)%n];
      var dx = b[0]-a[0], dy = b[1]-a[1], l = Math.hypot(dx, dy) || 1;
      out.push({ x: pts[k][0], y: pts[k][1], nx: dy/l, ny: -dx/l });
    }
    return out;
  }

  /* Bloco arredondado: frente (z+), lateral e fundo (z-) em geometrias separadas */
  function slab(o) {
    var w = o.w, h = o.h, d = o.d, er = Math.min(o.edge || 0.004, d/2.01);
    var ol = outline(w, h, o.r, o.exp || 2.4, o.seg || 14);
    var zT = (o.z || 0) + d/2, zB = (o.z || 0) - d/2, S = o.pseg || 5;
    var prof = [];
    for (var k = 0; k <= S; k++) { var t = k/S * Math.PI/2; prof.push([er*Math.sin(t), zT - er + er*Math.cos(t), Math.sin(t), Math.cos(t)]); }
    for (k = 0; k <= S; k++) { t = Math.PI/2 + k/S * Math.PI/2; prof.push([er*Math.sin(t), zB + er + er*Math.cos(t), Math.sin(t), Math.cos(t)]); }
    var side = new Geo(), front = new Geo(), back = new Geo();
    var N = ol.length, P = prof.length;
    for (var i = 0; i < N; i++) {
      var q = ol[i], qx = q.x - q.nx*er, qy = q.y - q.ny*er;
      for (var j = 0; j < P; j++) {
        var pr = prof[j];
        side.v(qx + q.nx*pr[0], qy + q.ny*pr[0], pr[1], q.nx*pr[2], q.ny*pr[2], pr[3], i/N, j/(P-1));
      }
    }
    for (i = 0; i < N; i++) {
      var i2 = (i+1) % N;
      for (j = 0; j < P-1; j++) {
        var a = i*P+j, b = i2*P+j, c = i2*P+j+1, e = i*P+j+1;
        side.i.push(a, b, c, a, c, e);
      }
    }
    [[front, zT, 1], [back, zB, -1]].forEach(function (f) {
      var g = f[0], c0 = g.v(0, 0, f[1], 0, 0, f[2], 0.5, 0.5);
      for (var i = 0; i < N; i++) {
        var q = ol[i], qx = q.x - q.nx*er, qy = q.y - q.ny*er;
        g.v(qx, qy, f[1], 0, 0, f[2], qx/w + 0.5, qy/h + 0.5);
      }
      for (i = 0; i < N; i++) g.i.push(c0, 1+i, 1+((i+1)%N));
    });
    return { front: front, side: side, back: back };
  }

  /* ---------------- Modelos ---------------- */
  var LAYOUTS = {
    /* iPhone 17 Pro / 18 Pro: platô de câmeras em toda a largura */
    plateau: { bump: { x: 0, y: 0.505, w: 0.665, h: 0.40, r: 0.105, d: 0.016 },
      lenses: [[0.215, 0.605, 0.074], [0.215, 0.41, 0.074], [0.06, 0.508, 0.074]],
      flash: [[-0.2, 0.6, 0.03]], lidar: [[-0.2, 0.43, 0.028]], unibody: true },
    /* iPhone 14 Pro – 16 Pro: módulo quadrado com 3 câmeras */
    triple: { bump: { x: 0.155, y: 0.525, w: 0.37, h: 0.37, r: 0.095, d: 0.013 },
      lenses: [[0.24, 0.615, 0.071], [0.24, 0.435, 0.071], [0.083, 0.525, 0.071]],
      flash: [[0.08, 0.655, 0.026]], lidar: [[0.08, 0.395, 0.025]] },
    /* iPhone 14 / 15: duas câmeras na diagonal */
    diagonal: { bump: { x: 0.185, y: 0.575, w: 0.285, h: 0.285, r: 0.08, d: 0.01 },
      lenses: [[0.243, 0.633, 0.058], [0.127, 0.517, 0.058]],
      flash: [[0.243, 0.517, 0.022]], lidar: [] },
    /* iPhone 16 / 17: duas câmeras na vertical */
    vertical: { bump: { x: 0.215, y: 0.55, w: 0.165, h: 0.335, r: 0.0825, d: 0.01 },
      lenses: [[0.215, 0.627, 0.062], [0.215, 0.473, 0.062]],
      flash: [[0.105, 0.6, 0.022]], lidar: [] },
    /* iPhone 16e / 17e: câmera única */
    single: { bump: null, lenses: [[0.235, 0.615, 0.06]], flash: [[0.125, 0.64, 0.02]], lidar: [] }
  };
  global.BINII_LAYOUTS = LAYOUTS;
  var DEVICES = { ipad: 1, macbook: 1, watch: 1, airpods: 1 };

  function buildPhone(cfg) {
    var W = cfg.w || 0.715, H = cfg.h || 1.47, D = cfg.d || 0.082, R = cfg.r || 0.118;
    var L = LAYOUTS[cfg.layout] || LAYOUTS.plateau;
    var parts = [];
    function add(geo, mat) { parts.push({ geo: geo, mat: mat }); }
    var body = slab({ w: W, h: H, d: D, r: R, edge: 0.011, exp: 2.6, seg: 18, pseg: 6 });
    add(body.side, 'frame'); add(body.front, 'glassFront'); add(body.back, 'back');
    // Tela
    var scr = slab({ w: W - 0.036, h: H - 0.036, d: 0.0006, r: R - 0.02, exp: 2.6, seg: 18, z: D/2 + 0.0004 });
    add(scr.front, 'screen');
    // Câmeras
    var zb = -D/2;
    if (L.bump) {
      var b = slab({ w: L.bump.w, h: L.bump.h, d: L.bump.d, r: L.bump.r, edge: Math.min(0.006, L.bump.d/2.2), exp: 2.6, z: zb - L.bump.d/2 + 0.001 });
      [b.front, b.side, b.back].forEach(function (g) { g.apply(M4.trans(L.bump.x, L.bump.y, 0)); });
      add(b.back, L.unibody ? 'back' : 'bumpGlass'); add(b.side, L.unibody ? 'frame' : 'bumpGlass');
      zb -= L.bump.d;
    }
    L.lenses.forEach(function (l) {
      var x = l[0], y = l[1], r = l[2];
      var ring = slab({ w: r*2, h: r*2, d: 0.012, r: r, exp: 2, seg: 10, edge: 0.003, z: zb - 0.006 + 0.001 });
      [ring.side, ring.back].forEach(function (g) { g.apply(M4.trans(x, y, 0)); });
      add(ring.side, 'ring'); add(ring.back, 'ringFace');
      var glass = slab({ w: r*1.56, h: r*1.56, d: 0.003, r: r*0.78, exp: 2, seg: 10, edge: 0.001, z: zb - 0.0125 });
      glass.back.apply(M4.trans(x, y, 0)); add(glass.back, 'lensGlass');
      var core = slab({ w: r*0.8, h: r*0.8, d: 0.002, r: r*0.4, exp: 2, seg: 8, edge: 0.0008, z: zb - 0.0142 });
      core.back.apply(M4.trans(x, y, 0)); add(core.back, 'lensCore');
    });
    (L.flash || []).forEach(function (f) {
      var fl = slab({ w: f[2]*2, h: f[2]*2, d: 0.003, r: f[2], exp: 2, seg: 8, edge: 0.001, z: zb - 0.0012 });
      fl.back.apply(M4.trans(f[0], f[1], 0)); add(fl.back, 'flash');
    });
    (L.lidar || []).forEach(function (f) {
      var li = slab({ w: f[2]*2, h: f[2]*2, d: 0.003, r: f[2], exp: 2, seg: 8, edge: 0.001, z: zb - 0.0012 });
      li.back.apply(M4.trans(f[0], f[1], 0)); add(li.back, 'lidar');
    });
    // Botões laterais
    function button(side, y, len) {
      var bt = slab({ w: 0.026, h: len, d: 0.012, r: 0.011, exp: 2.2, edge: 0.004 });
      var m = M4.mul(M4.trans(side * (W/2 + 0.0015), y, 0), M4.rotY(side * Math.PI/2));
      [bt.front, bt.side].forEach(function (g) { g.apply(m); add(g, 'frame'); });
    }
    button(1, 0.33, 0.2);            // botão lateral
    button(-1, 0.47, 0.07);          // botão de ação
    button(-1, 0.32, 0.12);          // volume +
    button(-1, 0.17, 0.12);          // volume -
    if (cfg.cameraControl) {         // Controle da Câmera
      var cc = slab({ w: 0.024, h: 0.11, d: 0.006, r: 0.011, exp: 2.2, edge: 0.002 });
      cc.front.apply(M4.mul(M4.trans(W/2 - 0.001, -0.08, 0), M4.rotY(Math.PI/2)));
      add(cc.front, 'lensGlass');
    }
    return { parts: parts, W: W, H: H, D: D };
  }


  /* ---------- iPad, MacBook, Apple Watch, AirPods ---------- */
  function buildDevice(cfg) {
    var kind = cfg.layout;
    if (LAYOUTS[kind]) return buildPhone(cfg);
    var parts = [];
    function add(g, m) { parts.push({ geo: g, mat: m }); }
    function each(o, fn) { [o.front, o.side, o.back].forEach(fn); }
    if (kind === 'ipad') {
      var W = 1.08, H = 1.52, D = 0.042;
      var b = slab({ w: W, h: H, d: D, r: 0.1, edge: 0.008, exp: 2.4, seg: 16 });
      add(b.side, 'frame'); add(b.front, 'glassFront'); add(b.back, 'back');
      var sc = slab({ w: W - 0.07, h: H - 0.07, d: 0.0006, r: 0.07, exp: 2.4, z: D / 2 + 0.0004 });
      add(sc.front, 'screen');
      var ring = slab({ w: 0.1, h: 0.1, d: 0.01, r: 0.05, exp: 2, seg: 10, edge: 0.003, z: -D / 2 - 0.004 });
      [ring.side, ring.back].forEach(function (g) { g.apply(M4.trans(W / 2 - 0.1, H / 2 - 0.1, 0)); });
      add(ring.side, 'ring'); add(ring.back, 'lensGlass');
      return { parts: parts, W: W, H: H, D: D };
    }
    if (kind === 'watch') {
      var cw = 0.44, ch = 0.52, cd = 0.12;
      var c = slab({ w: cw, h: ch, d: cd, r: 0.13, edge: 0.03, exp: 2.6, seg: 16 });
      add(c.side, 'frame'); add(c.back, 'frame'); add(c.front, 'glassFront');
      var face = slab({ w: cw - 0.06, h: ch - 0.06, d: 0.0006, r: 0.1, exp: 2.6, z: cd / 2 + 0.0004 });
      add(face.front, 'screen');
      [1, -1].forEach(function (sg) {
        var band = slab({ w: 0.34, h: 0.4, d: 0.035, r: 0.06, edge: 0.012, exp: 2.2 });
        var m = M4.mul(M4.trans(0, sg * (ch / 2 + 0.17), -0.035), M4.rotX(sg * 0.35));
        each(band, function (g) { g.apply(m); add(g, 'band'); });
      });
      var crown = slab({ w: 0.07, h: 0.07, d: 0.04, r: 0.035, exp: 2, seg: 10, edge: 0.008 });
      each(crown, function (g) { g.apply(M4.mul(M4.trans(cw / 2 + 0.012, 0.08, 0), M4.rotY(Math.PI / 2))); add(g, 'frame'); });
      return { parts: parts, W: cw, H: ch + 0.8, D: cd };
    }
    if (kind === 'airpods') {
      var a = slab({ w: 0.62, h: 0.5, d: 0.25, r: 0.2, edge: 0.1, exp: 2.4, seg: 18, pseg: 8 });
      each(a, function (g) { add(g, 'shell'); });
      var led = slab({ w: 0.018, h: 0.018, d: 0.002, r: 0.009, exp: 2, z: 0.126 });
      led.front.apply(M4.trans(0, 0.02, 0)); add(led.front, 'flash');
      return { parts: parts, W: 0.62, H: 0.5, D: 0.25 };
    }
    if (kind === 'macbook') {
      var bw = 1.6, bh = 1.1, bd = 0.032, y0 = -0.38;
      var base = slab({ w: bw, h: bh, d: bd, r: 0.06, edge: 0.012, exp: 2.4, seg: 14 });
      var mb = M4.mul(M4.trans(0, y0, 0), M4.rotX(-Math.PI / 2));
      each(base, function (g) { g.apply(mb); add(g, 'frame'); });
      var kb = slab({ w: 1.3, h: 0.46, d: 0.002, r: 0.02, exp: 2.4, z: bd / 2 + 0.001 });
      kb.front.apply(M4.mul(mb, M4.trans(0, 0.18, 0))); add(kb.front, 'keys');
      var tp = slab({ w: 0.6, h: 0.36, d: 0.002, r: 0.03, exp: 2.4, z: bd / 2 + 0.0008 });
      tp.front.apply(M4.mul(mb, M4.trans(0, -0.3, 0))); add(tp.front, 'pad');
      var lh = 1.04, ld = 0.018, tilt = -0.28;
      var lid = slab({ w: bw, h: lh, d: ld, r: 0.06, edge: 0.008, exp: 2.4, seg: 14 });
      var cy = y0 + bd / 2 + (lh / 2) * Math.cos(tilt), cz = -bh / 2 - (lh / 2) * Math.sin(-tilt);
      var ml = M4.mul(M4.trans(0, cy, cz), M4.rotX(tilt));
      lid.side.apply(ml); add(lid.side, 'frame'); lid.back.apply(ml); add(lid.back, 'frame');
      lid.front.apply(ml); add(lid.front, 'glassFront');
      var ls = slab({ w: bw - 0.07, h: lh - 0.08, d: 0.0006, r: 0.03, exp: 2.4, z: ld / 2 + 0.0004 });
      ls.front.apply(M4.mul(ml, M4.trans(0, -0.01, 0))); add(ls.front, 'screen');
      return { parts: parts, W: bw, H: 1.5, D: bh };
    }
    return buildPhone(cfg);
  }

  /* ---------------- Shaders ---------------- */
  var VS = [
    'attribute vec3 aP; attribute vec3 aN; attribute vec2 aU;',
    'uniform mat4 uM, uV, uPr; uniform mat3 uNm;',
    'varying vec3 vW; varying vec3 vN; varying vec2 vU;',
    'void main(){ vec4 w = uM*vec4(aP,1.0); vW = w.xyz; vN = uNm*aN; vU = aU; gl_Position = uPr*uV*w; }'
  ].join('\n');

  var FS = [
    'precision highp float;',
    'varying vec3 vW; varying vec3 vN; varying vec2 vU;',
    'uniform vec3 uCam, uBase, uAccent, uKey; uniform float uMetal, uRough, uCoat, uMode, uAlpha, uExposure, uGlow;',
    'uniform sampler2D uTex;',
    'float box(vec3 d, vec3 c, vec3 up0, vec2 sz, float soft){',
    '  float k = dot(d,c); if(k <= 0.0) return 0.0;',
    '  vec3 r = normalize(cross(c, up0)); vec3 u = cross(r, c);',
    '  vec2 p = vec2(dot(d,r), dot(d,u)) / k; vec2 q = abs(p) - sz;',
    '  float dd = max(q.x, q.y); return 1.0 - smoothstep(-soft, soft, dd);',
    '}',
    'vec3 env(vec3 d, float ro){',
    '  float s = 0.015 + ro*ro*1.4; float e = 1.0/(1.0 + ro*3.0);',
    '  vec3 c = vec3(0.010,0.010,0.012) + vec3(0.050,0.050,0.056)*smoothstep(-0.3,1.0,d.y);',
    '  c += uKey * 4.2 * box(d, normalize(vec3(-0.55,0.55,0.65)), vec3(0.0,1.0,0.0), vec2(0.42,0.26), s) * e;',
    '  c += vec3(2.6,2.8,3.1) * box(d, normalize(vec3(0.88,0.12,0.38)), vec3(0.0,1.0,0.0), vec2(0.05,0.95), s) * e;',
    '  c += vec3(1.8) * box(d, normalize(vec3(-0.92,0.05,-0.35)), vec3(0.0,1.0,0.0), vec2(0.045,0.9), s) * e;',
    '  c += vec3(1.3) * box(d, normalize(vec3(0.0,1.0,0.08)), vec3(0.0,0.0,1.0), vec2(0.7,0.5), s+0.05) * e;',
    '  c += uAccent * 2.2 * box(d, normalize(vec3(0.35,-0.05,-0.94)), vec3(0.0,1.0,0.0), vec2(0.8,0.55), s+0.2) * e;',
    '  c += vec3(0.035,0.03,0.028) * smoothstep(0.0,-0.4,d.y);',
    '  return c;',
    '}',
    'vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }',
    'void main(){',
    '  if(uMode > 1.5){ float r = length((vU-0.5)*2.0); float a = (1.0 - smoothstep(0.0,1.0,r)); gl_FragColor = vec4(0.0,0.0,0.0, a*a*uAlpha); return; }',
    '  vec3 N = normalize(vN); vec3 V = normalize(uCam - vW);',
    '  if(dot(N,V) < 0.0) N = -N;',
    '  float nv = clamp(dot(N,V), 0.0, 1.0); vec3 R = reflect(-V, N);',
    '  float ro = clamp(uRough, 0.03, 1.0);',
    '  vec3 F0 = mix(vec3(0.04), uBase, uMetal);',
    '  vec3 F = F0 + (max(vec3(1.0-ro), F0) - F0) * pow(1.0-nv, 5.0);',
    '  vec3 spec = env(R, ro) * F;',
    '  float difm = 0.10 + 1.0*max(dot(N,normalize(vec3(-0.55,0.55,0.65))),0.0) + 0.5*max(dot(N,normalize(vec3(0.88,0.12,0.38))),0.0) + 0.35*max(N.y,0.0);',
    '  spec += F * difm * (0.18 + 0.6*ro) * uMetal;',
    '  vec3 kd = normalize(vec3(-0.55,0.55,0.65));',
    '  float dif = 0.10 + 1.0*max(dot(N,kd),0.0) + 0.45*max(dot(N,normalize(vec3(0.88,0.12,0.38))),0.0) + 0.25*max(N.y,0.0);',
    '  vec3 col = uBase * (1.0-uMetal) * dif * 0.9 * (1.0 - F) + spec;',
    '  float Fc = 0.04 + 0.96*pow(1.0-nv, 5.0);',
    '  if(uMode > 0.5){',
    '    vec3 t = pow(texture2D(uTex, vU).rgb, vec3(2.2)) * uGlow;',
    '    col = t + env(R, 0.02) * Fc * 0.9 + env(R,0.02)*0.012;',
    '  } else {',
    '    col = col*(1.0 - Fc*uCoat) + env(R, 0.03) * Fc * uCoat;',
    '    col *= 0.72 + 0.38*smoothstep(-0.9, 0.8, vW.y + vW.x*0.25);',
    '  }',
    '  col = aces(col * uExposure);',
    '  gl_FragColor = vec4(pow(col, vec3(1.0/2.2)), 1.0);',
    '}'
  ].join('\n');

  /* ---------------- Cores e materiais ---------------- */
  function materials(color, layout) {
    var base = hexToLin(color);
    var lum = 0.2126*base[0] + 0.7152*base[1] + 0.0722*base[2];
    var pro = layout === 'plateau' || layout === 'triple' || layout === 'watch';
    if (layout === 'ipad' || layout === 'macbook') return Object.assign(materials(color, 'plateau'), { back: { base: base, metal: 1, rough: 0.4, coat: 0.1 } });
    var frameCol = layout === 'plateau' ? base : (pro ? mixc(base, [0.45,0.44,0.42], 0.35) : mixc(base, [0.6,0.6,0.6], 0.25));
    return {
      frame:      { base: frameCol, metal: 1, rough: layout === 'plateau' ? 0.32 : 0.2, coat: 0 },
      back:       layout === 'plateau'
                    ? { base: base, metal: 1, rough: 0.42, coat: 0.15 }
                    : { base: base, metal: 0, rough: 0.55, coat: pro ? 0.35 : 0.55 },
      bumpGlass:  { base: mixc(base, [lum, lum, lum], 0.1), metal: 0, rough: 0.12, coat: 1 },
      glassFront: { base: [0.004,0.004,0.005], metal: 0, rough: 0.05, coat: 1 },
      screen:     { base: [0,0,0], metal: 0, rough: 0.03, coat: 1, mode: 1 },
      ring:       { base: pro ? mixc(frameCol, [0.08,0.08,0.09], 0.4) : frameCol, metal: 1, rough: 0.16, coat: 0 },
      ringFace:   { base: [0.01,0.01,0.012], metal: 0, rough: 0.2, coat: 0.6 },
      lensGlass:  { base: [0.006,0.007,0.012], metal: 0, rough: 0.04, coat: 1 },
      lensCore:   { base: [0.09,0.07,0.22], metal: 1, rough: 0.12, coat: 1 },
      flash:      { base: [0.85,0.8,0.65], metal: 0, rough: 0.3, coat: 0.8 },
      lidar:      { base: [0.02,0.02,0.025], metal: 0, rough: 0.1, coat: 1 },
      band:       { base: mixc(base, [0.02,0.02,0.02], 0.4), metal: 0, rough: 0.45, coat: 0.25 },
      keys:       { base: [0.012,0.012,0.014], metal: 0, rough: 0.6, coat: 0 },
      pad:        { base: mixc(base, [1,1,1], 0.05), metal: 0.6, rough: 0.35, coat: 0.3 },
      shell:      { base: [0.92,0.92,0.9], metal: 0, rough: 0.22, coat: 0.9 },
      seam:       { base: [0.55,0.55,0.53], metal: 0, rough: 0.5, coat: 0 }
    };
  }

  /* ---------------- Tela (textura) ---------------- */
  function screenCanvas(opts) {
    var c = document.createElement('canvas'); c.width = opts.cw || 560; c.height = opts.ch || 1150;
    var g = c.getContext('2d');
    var bg = g.createLinearGradient(0, 0, 0, c.height);
    bg.addColorStop(0, opts.top || '#120d06'); bg.addColorStop(1, '#030304');
    g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
    function orb(x, y, r, col) {
      var gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
    }
    var kx = c.width / 560, ky = c.height / 1150;
    orb(140 * kx, 760 * ky, 420 * Math.max(kx, ky), opts.orbA || 'rgba(201,162,74,0.75)');
    orb(470 * kx, 980 * ky, 360 * Math.max(kx, ky), opts.orbB || 'rgba(110,70,200,0.28)');
    orb(300 * kx, 420 * ky, 260 * Math.max(kx, ky), 'rgba(255,255,255,0.05)');
    if (opts.plain) return c;
    g.fillStyle = '#000';
    var iw = 150, ih = 44, ix = (c.width - iw)/2, iy = 26;
    g.beginPath(); g.moveTo(ix + ih/2, iy); g.arcTo(ix+iw, iy, ix+iw, iy+ih, ih/2); g.arcTo(ix+iw, iy+ih, ix, iy+ih, ih/2);
    g.arcTo(ix, iy+ih, ix, iy, ih/2); g.arcTo(ix, iy, ix+iw, iy, ih/2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.92)'; g.textAlign = 'center';
    g.font = '500 30px "DM Sans", system-ui, sans-serif';
    g.fillText(opts.date || 'sábado, 28 de novembro', c.width/2, 200);
    g.font = '700 150px "DM Sans", system-ui, sans-serif';
    g.fillText(opts.time || '9:41', c.width/2, 345);
    g.font = '600 24px "DM Sans", system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,0.55)';
    g.fillText(opts.brand || 'BINII PHONES', c.width/2, c.height - 70);
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(c.width/2 - 70, c.height - 30, 140, 7);
    return c;
  }

  /* ---------------- Renderizador ---------------- */
  function supported() {
    try { var c = document.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl'))); }
    catch (e) { return false; }
  }
  function lowEnd() {
    var mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 8;
    var save = navigator.connection && navigator.connection.saveData;
    return save || mem <= 2 || cores <= 4 && mem <= 4;
  }

  var VIEWS = {
    front:  { ry: 0.0,           rx: 0.0,  dist: 3.6, ty: 0,    tx: 0 },
    hero:   { ry: -0.42,         rx: 0.06, dist: 3.5, ty: 0,    tx: 0 },
    back:   { ry: Math.PI + 0.3, rx: 0.05, dist: 3.6, ty: 0,    tx: 0 },
    camera: { ry: Math.PI - 0.45, rx: 0.28, dist: 2.5, ty: 0.42, tx: 0.08 },
    side:   { ry: Math.PI/2 - 0.12, rx: 0.08, dist: 3.6, ty: 0.1, tx: 0 },
    screen: { ry: -0.08,         rx: 0.02, dist: 3.5, ty: 0.05, tx: 0 }
  };

  function BiniiPhone3D(canvas, opts) {
    opts = opts || {};
    this.canvas = canvas; this.opts = opts;
    var gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: !!opts.preserve })
          || canvas.getContext('experimental-webgl');
    if (!gl) throw new Error('WebGL indisponível');
    this.gl = gl;
    this.low = opts.low != null ? opts.low : lowEnd();
    this.dprMax = this.low ? 1.25 : 2;
    this.accent = hexToLin(opts.accent || '#5b3d8f');
    this.key = hexToLin(opts.key || '#fff3e2');
    this.exposure = opts.exposure || 1.0;
    this.view = Object.assign({}, VIEWS[opts.view || 'hero']);
    this.cur = Object.assign({}, this.view);
    this.auto = opts.autoRotate !== false;
    this.autoSpeed = opts.autoSpeed || 0.18;
    this.autoAngle = 0; this.drag = 0; this.dragV = 0; this.scrollRot = 0; this.scrollTilt = 0;
    this.tilt = [0, 0]; this.tiltT = [0, 0];
    this.float = opts.float !== false;
    this.t0 = performance.now(); this.intro = opts.intro !== false ? 0 : 1;
    this.reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (this.reduce) { this.auto = false; this.float = false; this.intro = 1; }
    this._initGL();
    this.setModel(opts.layout || 'plateau', opts.color || '#2b2c2e', opts.cameraControl);
    this._screenTex(opts.screen || {});
    this._bind();
    this.resize();
    this.running = false; this.visible = true;
    if (opts.static) this.render(); else this.start();
  }

  BiniiPhone3D.supported = supported;
  BiniiPhone3D.lowEnd = lowEnd;
  BiniiPhone3D.VIEWS = VIEWS;

  BiniiPhone3D.prototype._initGL = function () {
    var gl = this.gl;
    function sh(t, src) { var s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    var fs = FS;
    var hp = gl.getShaderPrecisionFormat && gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    if (hp && hp.precision === 0) fs = fs.replace('precision highp float;', 'precision mediump float;');
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.prog = p; gl.useProgram(p);
    var u = this.u = {};
    ['uM','uV','uPr','uNm','uCam','uBase','uAccent','uKey','uMetal','uRough','uCoat','uMode','uAlpha','uExposure','uGlow','uTex']
      .forEach(function (n) { u[n] = gl.getUniformLocation(p, n); });
    this.a = { p: gl.getAttribLocation(p, 'aP'), n: gl.getAttribLocation(p, 'aN'), u: gl.getAttribLocation(p, 'aU') };
    this.idx32 = !!gl.getExtension('OES_element_index_uint');
    // Sombra de contato
    var sg = new Geo();
    sg.v(-0.75, 0, -0.32, 0,1,0, 0,0); sg.v(0.75, 0, -0.32, 0,1,0, 1,0); sg.v(0.75, 0, 0.32, 0,1,0, 1,1); sg.v(-0.75, 0, 0.32, 0,1,0, 0,1);
    sg.i.push(0,1,2, 0,2,3);
    this.shadow = this._upload(sg);
  };

  BiniiPhone3D.prototype._upload = function (g) {
    var gl = this.gl;
    function buf(data, type, Ctor) { var b = gl.createBuffer(); gl.bindBuffer(type, b); gl.bufferData(type, new Ctor(data), gl.STATIC_DRAW); return b; }
    var big = g.p.length / 3 > 65535;
    return { p: buf(g.p, gl.ARRAY_BUFFER, Float32Array), n: buf(g.n, gl.ARRAY_BUFFER, Float32Array), uv: buf(g.uv, gl.ARRAY_BUFFER, Float32Array),
      i: buf(g.i, gl.ELEMENT_ARRAY_BUFFER, big ? Uint32Array : Uint16Array), count: g.i.length, type: big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
  };

  BiniiPhone3D.prototype.setModel = function (layout, color, cameraControl) {
    var self = this;
    if (this.meshes) this.meshes.forEach(function (m) { ['p','n','uv','i'].forEach(function (k) { self.gl.deleteBuffer(m.buf[k]); }); });
    this.layout = (LAYOUTS[layout] || DEVICES[layout]) ? layout : 'plateau';
    if (cameraControl == null) cameraControl = this.layout === 'plateau' || this.layout === 'vertical';
    var model = buildDevice({ layout: this.layout, cameraControl: cameraControl });
    this.H = model.H;
    this.meshes = model.parts.map(function (pt) { return { buf: self._upload(pt.geo), mat: pt.mat }; });
    this.setColor(color);
  };

  BiniiPhone3D.prototype.setColor = function (hex, animate) {
    var next = materials(hex, this.layout);
    if (animate && this.mats && !this.reduce) { this.matFrom = this.mats; this.matTo = next; this.matT = 0; }
    else { this.mats = next; this.matFrom = null; }
    this.color = hex;
    this.requestRender();
  };

  BiniiPhone3D.prototype._screenTex = function (o) {
    var gl = this.gl, c = screenCanvas(o);
    if (!this.tex) this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  BiniiPhone3D.prototype.setScreen = function (o) { this._screenTex(o || {}); this.requestRender(); };

  BiniiPhone3D.prototype.setView = function (name, keepAuto) {
    if (!VIEWS[name]) return;
    this.view = Object.assign({}, VIEWS[name]);
    if (!keepAuto) { this.auto = false; this.autoAngle = 0; this.drag = 0; }
    if (this.reduce) this.cur = Object.assign({}, this.view);
    this.requestRender();
  };
  BiniiPhone3D.prototype.setScroll = function (rot, tilt) { this.scrollRot = rot || 0; this.scrollTilt = tilt || 0; this.requestRender(); };

  BiniiPhone3D.prototype._bind = function () {
    var self = this, c = this.canvas, down = null;
    this._onResize = function () { self.resize(); };
    window.addEventListener('resize', this._onResize);
    if (this.opts.pointerTilt !== false) {
      window.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse') return;
        self.tiltT = [(e.clientX / innerWidth - 0.5) * 2, (e.clientY / innerHeight - 0.5) * 2];
      }, { passive: true });
    }
    if (this.opts.drag !== false) {
      c.style.touchAction = 'pan-y';
      c.addEventListener('pointerdown', function (e) { down = { x: e.clientX, t: performance.now() }; self.dragV = 0; self.userActive = true; });
      window.addEventListener('pointermove', function (e) {
        if (!down) return;
        var dx = e.clientX - down.x; down.x = e.clientX;
        var d = dx * 0.012; self.drag += d; self.dragV = d; self.requestRender();
      }, { passive: true });
      var up = function () { down = null; setTimeout(function () { self.userActive = false; }, 1800); };
      window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) {
        self.visible = en[0].isIntersecting;
        if (self.visible) self.start(); else self.stop();
      }).observe(c);
    }
    document.addEventListener('visibilitychange', function () { if (document.hidden) self.stop(); else if (self.visible) self.start(); });
  };

  BiniiPhone3D.prototype.resize = function () {
    var c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, this.dprMax);
    var w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.requestRender();
  };

  BiniiPhone3D.prototype.start = function () {
    if (this.running || this.opts.static) return;
    this.running = true; var self = this, last = performance.now();
    function loop(now) {
      if (!self.running) return;
      var dt = Math.min(0.05, (now - last) / 1000); last = now;
      self._step(dt); self.render();
      self.raf = requestAnimationFrame(loop);
    }
    this.raf = requestAnimationFrame(loop);
  };
  BiniiPhone3D.prototype.stop = function () { this.running = false; if (this.raf) cancelAnimationFrame(this.raf); };
  BiniiPhone3D.prototype.requestRender = function () {
    var self = this;
    if (this.running || this._pending || !this.u) return;
    this._pending = true;
    requestAnimationFrame(function () { self._pending = false; self._step(0.016); self.render(); });
  };

  BiniiPhone3D.prototype._step = function (dt) {
    var k = 1 - Math.pow(0.0025, dt);                 // suavização independente do FPS
    if (this.intro < 1) this.intro = Math.min(1, this.intro + dt / 1.8);
    if (this.auto && !this.userActive) this.autoAngle += dt * this.autoSpeed;
    if (!this.userActive) { this.drag += this.dragV; this.dragV *= 0.92; }
    this.tilt[0] = lerp(this.tilt[0], this.tiltT[0], k * 0.6);
    this.tilt[1] = lerp(this.tilt[1], this.tiltT[1], k * 0.6);
    var self = this;
    ['ry','rx','dist','ty','tx'].forEach(function (key) { self.cur[key] = lerp(self.cur[key], self.view[key], self.reduce ? 1 : k); });
    if (this.matFrom) {
      this.matT = Math.min(1, this.matT + dt * 2.2);
      var t = this.matT, mf = this.matFrom, mt = this.matTo, m = {};
      Object.keys(mt).forEach(function (key) {
        m[key] = Object.assign({}, mt[key], { base: mixc(mf[key].base, mt[key].base, t), rough: lerp(mf[key].rough, mt[key].rough, t) });
      });
      this.mats = m; if (t >= 1) { this.mats = mt; this.matFrom = null; }
    }
  };

  BiniiPhone3D.prototype.render = function () {
    var gl = this.gl, u = this.u, c = this.canvas;
    gl.viewport(0, 0, c.width, c.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    var time = (performance.now() - this.t0) / 1000;
    var e = 1 - Math.pow(1 - this.intro, 3);
    var fy = this.float ? Math.sin(time * 1.1) * 0.035 : 0;
    var ry = this.cur.ry + this.autoAngle + this.drag + this.scrollRot + this.tilt[0] * 0.28 + (1 - e) * -1.4;
    var rx = this.cur.rx + this.scrollTilt + this.tilt[1] * 0.12 + (this.float ? Math.sin(time * 0.7) * 0.025 : 0);
    var rz = this.float ? Math.sin(time * 0.5) * 0.02 : 0;
    var model = M4.mul(M4.trans(0, fy + (1 - e) * -0.55, 0), M4.mul(M4.rotX(rx), M4.mul(M4.rotZ(rz), M4.mul(M4.rotY(ry), M4.scale(0.9 + e * 0.1)))));
    var asp = c.width / c.height;
    var dist = this.cur.dist * (asp < 0.75 ? 0.75 / asp * 0.95 : 1);
    var eye = [this.cur.tx, 0.06 + this.cur.ty * 0.6, dist];
    var view = M4.lookAt(eye, [this.cur.tx, this.cur.ty, 0], [0, 1, 0]);
    var proj = M4.persp(30 * Math.PI / 180, asp, 0.1, 50);
    gl.uniformMatrix4fv(u.uV, false, view); gl.uniformMatrix4fv(u.uPr, false, proj);
    gl.uniform3fv(u.uCam, eye); gl.uniform3fv(u.uAccent, this.accent); gl.uniform3fv(u.uKey, this.key);
    gl.uniform1f(u.uExposure, this.exposure); gl.uniform1f(u.uGlow, 1.0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(u.uTex, 0);
    gl.uniformMatrix4fv(u.uM, false, model); gl.uniformMatrix3fv(u.uNm, false, M4.nmat(model));
    var self = this;
    this.meshes.forEach(function (m) {
      var mt = self.mats[m.mat];
      gl.uniform3fv(u.uBase, mt.base); gl.uniform1f(u.uMetal, mt.metal); gl.uniform1f(u.uRough, mt.rough);
      gl.uniform1f(u.uCoat, mt.coat); gl.uniform1f(u.uMode, mt.mode || 0);
      self._draw(m.buf);
    });
    // sombra
    if (this.opts.shadow !== false) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      var sm = M4.trans(0, -this.H / 2 - 0.16, 0);
      gl.uniformMatrix4fv(u.uM, false, sm); gl.uniformMatrix3fv(u.uNm, false, M4.nmat(sm));
      gl.uniform1f(u.uMode, 2); gl.uniform1f(u.uAlpha, (0.55 - fy * 2.5) * e);
      this._draw(this.shadow);
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
  };

  BiniiPhone3D.prototype._draw = function (b) {
    var gl = this.gl, a = this.a;
    gl.bindBuffer(gl.ARRAY_BUFFER, b.p); gl.enableVertexAttribArray(a.p); gl.vertexAttribPointer(a.p, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, b.n); gl.enableVertexAttribArray(a.n); gl.vertexAttribPointer(a.n, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, b.uv); gl.enableVertexAttribArray(a.u); gl.vertexAttribPointer(a.u, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.i);
    gl.drawElements(gl.TRIANGLES, b.count, b.type, 0);
  };

  global.BiniiPhone3D = BiniiPhone3D;
  global.BiniiGeo = { buildDevice: buildDevice, materials: materials, screenCanvas: screenCanvas, hexToLin: hexToLin, mixc: mixc, VIEWS: VIEWS, LAYOUTS: LAYOUTS, DEVICES: DEVICES, lowEnd: lowEnd, supported: supported };
})(window);
