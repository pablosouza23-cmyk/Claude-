'use strict';
// Mapas da v7 (substituem os mapas antigos, que ficam guardados em arquivo/mapas_antigos e continuam no código,
// fora da lista de escolha). Cada ponto de interesse é montado com as construções que já têm interior e colisão
// (W.building, W.house, W.shed, W.hangar), organizadas em ruas e quarteirões em vez de espalhadas ao acaso.
// Pontes: colocadas sozinhas onde uma estrada cruza água. Nada encosta em nada: cada construção reserva sua área.
(function () {
  const face = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
  const CYL = new THREE.CylinderGeometry(1, 1, 1, 16);
  const PAL = { concreto: 0xb9b6ad, verdeMil: 0x5d6b47, areia: 0xc8b48a, metal: 0x8d969c, escuro: 0x3d4247, amarelo: 0xe8b21c, vermelho: 0xb8322a };
  const BCOL = [0xd9cfbf, 0xc9b79c, 0xb8c4cc, 0xe0d6c2, 0x9fc7e0, 0xe8b7a6, 0xb9d9a8, 0xd8c2e8, 0xf0e0c0, 0xc4ccd6];
  const BTRIM = [0x8a5a33, 0x5b6268, 0x3f4a57, 0x7a3b2e, 0x2f6fd6, 0x3c6e47];
  const pick = (rnd, a) => a[Math.floor(rnd() * a.length)];
  // reserva o espaço de uma construção (árvores, pedras e itens espalhados não entram)
  const reserve = (x, z, r) => W.occupied.push([x, z, r]);

  // ---------- base militar: muro com portão, torres de vigia, hangares, alojamentos, quartel-general e heliponto ----------
  W.v7Base = function (P, a, rnd) {
    const base = a.h - 0.05, rot = face(a.x, a.z, 0, 0), S = a.r * 0.68;
    const F = W.frame(P, a.x, a.z, rot, base);
    // pátio de concreto
    F.box(0, -0.25, 0, S * 2, 0.3, S * 2, 0x9d9a92, 'stone', 2);
    // muro (2,8 m) com portão largo virado para o centro do mapa (+z local) e um portão menor atrás
    const H = 2.8, T = 0.45, gate = 7, back = 4;
    const run = (along, fixed, from, to) => { const m = (from + to) / 2, L = to - from; if (L < 0.3) return; if (along === 'x') F.box(m, 0, fixed, L, H, T, PAL.concreto, 'stone', 1); else F.box(fixed, 0, m, T, H, L, PAL.concreto, 'stone', 1); };
    run('x', S, -S, -gate); run('x', S, gate, S);
    run('x', -S, -S, -back); run('x', -S, back, S);
    run('z', -S, -S, S); run('z', S, -S, S);
    // faixa amarela e preta no topo do muro e cancela no portão
    for (const sx of [-1, 1]) { F.box(sx * (gate + 0.4), 0, S, 0.8, 3.4, 0.8, PAL.amarelo, 'metal', 1); }
    F.box(-gate * 0.5, 1.0, S + 0.6, gate, 0.12, 0.12, 0xd8322a, 'metal');
    // guarita do portão
    F.box(gate + 3, 0, S - 2.5, 3, 2.6, 3, PAL.verdeMil, 'plaster', 1); F.box(gate + 3, 2.6, S - 2.5, 3.5, 0.2, 3.5, PAL.escuro, 'metal', 2);
    // torres de vigia (prédio estreito de 3 andares com escada até o terraço) nos cantos
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const lx = sx * (S - 4.2), lz = sz * (S - 5);
      W.building(P, F.wx(lx, lz), F.wz(lx, lz), rot + (sz > 0 ? Math.PI : 0), base, 2.8, 3.4, 3, PAL.verdeMil, PAL.escuro);  // porta para o pátio
    }
    // dois hangares lado a lado, abertos para o pátio
    W.hangar(P, F.wx(-S * 0.42, -S * 0.42), F.wz(-S * 0.42, -S * 0.42), rot, base, 8.5, 9.5, 6.5, 0x7d8a6a, 0x5d6b47);
    W.hangar(P, F.wx(S * 0.42, -S * 0.42), F.wz(S * 0.42, -S * 0.42), rot, base, 8.5, 9.5, 6.5, 0x7d8a6a, 0x5d6b47);
    // quartel-general (3 andares) e dois alojamentos (2 andares), portas para o pátio
    W.building(P, F.wx(0, S * 0.5), F.wz(0, S * 0.5), rot + Math.PI, base, 6.5, 4.6, 3, 0xc8c0a8, 0x3c6e47);
    W.building(P, F.wx(-S * 0.62, S * 0.2), F.wz(-S * 0.62, S * 0.2), rot + Math.PI / 2, base, 5.5, 3.6, 2, 0xb8b29c, 0x5d6b47);
    W.building(P, F.wx(S * 0.62, S * 0.2), F.wz(S * 0.62, S * 0.2), rot - Math.PI / 2, base, 5.5, 3.6, 2, 0xb8b29c, 0x5d6b47);
    // heliponto entre os hangares
    const hx = 0, hz = -S * 0.42;
    F.part(CYL, 0x5a5e62, hx, 0.06, hz, 'stone', 4, 0.12, 4);
    F.box(hx - 1.1, 0.13, hz, 0.45, 0.02, 3, 0xf2f2ea, 'plain'); F.box(hx + 1.1, 0.13, hz, 0.45, 0.02, 3, 0xf2f2ea, 'plain'); F.box(hx, 0.13, hz, 2.2, 0.02, 0.45, 0xf2f2ea, 'plain');
    // tanques de combustível e barreiras de sacos de areia
    for (const [lx, lz] of [[-S * 0.86, -2], [-S * 0.86, -7]]) { F.part(CYL, 0xd9dcd6, lx, 1.6, lz, 'metal', 2.1, 3.2, 2.1); F.post(lx, lz, 2.2, 0, 3.3); }
    for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) F.box(sx * (gate + 4 + i * 1.3), 0, S - 6, 1.2, 0.85, 0.7, 0xb59f74, 'fabric', 2);
    for (let i = 0; i < 5; i++) F.box(-5 + i * 2.5, 0, S * 0.16, 2.2, 0.9, 0.8, 0xb59f74, 'fabric', 2);
    // contêineres de suprimentos
    const cc = [0x556b2f, 0x6b6b45, 0x4a5a3a];
    for (let i = 0; i < 3; i++) F.box(S * 0.86 - (i - 1) * 2.6, 0, -1, 6.1, 2.6, 2.45, cc[i], 'metal', 2, Math.PI / 2);
    F.box(S * 0.86, 2.6, -1, 6.1, 2.6, 2.45, cc[0], 'metal', 2, Math.PI / 2);
    F.loot(0, -S * 0.1); F.loot(-S * 0.86, -S * 0.3); F.loot(S * 0.6, 3); F.loot(0, S * 0.15); F.loot(gate + 3, S - 2.5);
    reserve(a.x, a.z, S * 1.42);
  };

  // ---------- zona industrial: galpões, chaminés, tanques, tubulação, pátio de contêineres e escritório ----------
  W.v7Industria = function (P, a, rnd) {
    const base = a.h - 0.05, rot = face(a.x, a.z, 0, 0), S = a.r * 0.82;
    const F = W.frame(P, a.x, a.z, rot, base);
    F.box(0, -0.22, 0, S * 2, 0.28, S * 2, 0x8f9296, 'stone', 2);
    W.shed(P, F.wx(-S * 0.45, -S * 0.3), F.wz(-S * 0.45, -S * 0.3), rot, base, 8, 11, 7.5, 0x9aa4ab, 0x5b6268, 'metal', 'metal');
    W.shed(P, F.wx(S * 0.35, -S * 0.45), F.wz(S * 0.35, -S * 0.45), rot, base, 7, 8, 6.5, 0xb8322a, 0x4d5257, 'metal', 'metal');
    W.shed(P, F.wx(S * 0.5, S * 0.3), F.wz(S * 0.5, S * 0.3), rot - Math.PI / 2, base, 6, 7, 6, 0x6f8a99, 0x4d5257, 'metal', 'metal');
    // chaminés de tijolo com faixas brancas e vermelhas
    for (const [lx, lz] of [[-S * 0.05, -S * 0.82], [S * 0.08, -S * 0.86]]) {
      F.part(new THREE.CylinderGeometry(0.9, 1.4, 22, 16), 0x9a5b45, lx, 11, lz, 'stone');
      F.part(new THREE.CylinderGeometry(0.95, 0.95, 1.2, 16), 0xf3f3f0, lx, 19.5, lz, 'plaster');
      F.part(new THREE.CylinderGeometry(0.93, 0.93, 1.2, 16), 0xd84f2a, lx, 17.8, lz, 'plaster');
      F.post(lx, lz, 1.4, 0, 22);
    }
    // tanques verticais com escada e tubulação entre eles
    const tanks = [[-S * 0.72, S * 0.2], [-S * 0.72, S * 0.48], [-S * 0.45, S * 0.34]];
    for (const t of tanks) {
      F.part(new THREE.CylinderGeometry(2.6, 2.6, 6.5, 20), 0xdfe3e6, t[0], 3.25, t[1], 'metal');
      F.part(new THREE.ConeGeometry(2.7, 1.1, 20), 0xc5cbd0, t[0], 7.05, t[1], 'metal');
      F.box(t[0] + 2.65, 0, t[1], 0.12, 6.5, 0.7, PAL.escuro, 'metal');
      F.post(t[0], t[1], 2.65, 0, 7.6);
    }
    const pipe = new THREE.CylinderGeometry(0.35, 0.35, 1, 10).rotateX(Math.PI / 2);
    F.part(pipe, 0x8a9096, -S * 0.72, 4.6, S * 0.34, 'metal', 1, 1, S * 0.28);
    F.part(pipe, 0x8a9096, -S * 0.58, 4.6, S * 0.34, 'metal', 1, 1, S * 0.27, Math.PI / 2);
    for (let i = 0; i < 4; i++) F.box(-S * 0.72, 0, S * 0.24 + i * 0.07 * S, 0.3, 4.4, 0.3, 0x5b6268, 'metal', 1);
    // escritório de 3 andares virado para a entrada
    W.building(P, F.wx(-S * 0.08, S * 0.62), F.wz(-S * 0.08, S * 0.62), rot, base, 5.5, 4.2, 3, 0xd6d0c4, 0x2f6fd6);
    // pátio de contêineres empilhados (corredores entre as pilhas)
    const cols = [0x2e6fb5, 0x3fa36b, 0xe67e22, 0xc0392b, 0x7d3c98, 0x16a085];
    for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) {
      const lx = S * 0.2 + r * 7, lz = -S * 0.02 + i * 2.6;
      F.box(lx, 0, lz, 6.1, 2.6, 2.45, cols[(r * 4 + i) % cols.length], 'metal', 2);
      if ((i + r) % 2 === 0) F.box(lx, 2.6, lz, 6.1, 2.6, 2.45, cols[(r * 4 + i + 3) % cols.length], 'metal', 2);
    }
    // paletes e tambores
    for (let i = 0; i < 6; i++) F.box(-S * 0.2 + (i % 3) * 1.6, 0, S * 0.15 + Math.floor(i / 3) * 1.6, 1.3, 0.9 + (i % 2) * 0.6, 1.3, 0xa86f3c, 'wood', 2);
    F.loot(0, 0); F.loot(S * 0.2 + 3.5, S * 0.3); F.loot(-S * 0.45, S * 0.6); F.loot(S * 0.8, -S * 0.1);
    reserve(a.x, a.z, S * 1.42);
  };

  // ---------- cidade em quarteirões: ruas retas, prédios de 2 a 4 andares virados para a rua e praça no meio ----------
  W.v7Cidade = function (P, a, rnd) {
    const base = a.h - 0.05, B = 22, n = a.grid || 3, half = (n - 1) / 2;
    const F = W.frame(P, a.x, a.z, 0, base);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const lx = (i - half) * B, lz = (j - half) * B;
      if (i === Math.floor(n / 2) && j === Math.floor(n / 2)) {
        // praça: piso, chafariz, bancos e postes
        F.box(0, -0.1, 0, 15, 0.15, 15, 0xc9c2b4, 'stone', 2);
        F.part(new THREE.CylinderGeometry(2.6, 2.9, 0.7, 24), 0xd9d4c7, lx, 0.35, lz, 'stone'); F.post(lx, lz, 2.9, 0, 0.7);
        F.part(new THREE.CylinderGeometry(0.35, 0.5, 2.2, 12), 0xd9d4c7, lx, 1.1, lz, 'stone');
        F.part(new THREE.CylinderGeometry(2.3, 2.3, 0.1, 24), 0x4a90b8, lx, 0.62, lz, 'glass');
        for (const [bx, bz, r] of [[-5, 0, Math.PI / 2], [5, 0, Math.PI / 2], [0, -5, 0], [0, 5, 0]]) F.box(lx + bx, 0, lz + bz, 2.2, 0.45, 0.6, 0x7a5232, 'wood', 2, r);
        for (const [px, pz] of [[-6.5, -6.5], [6.5, -6.5], [-6.5, 6.5], [6.5, 6.5]]) { F.box(lx + px, 0, lz + pz, 0.16, 4, 0.16, 0x2f3438, 'metal'); F.post(lx + px, lz + pz, 0.12, 0, 4); F.part(new THREE.SphereGeometry(0.28, 10, 8), 0xfff2c0, lx + px, 4.1, lz + pz, 'glass'); }
        F.loot(lx + 3, lz + 3);
        continue;
      }
      // prédio no quarteirão, virado para a rua mais próxima do centro
      const fw = Math.abs(lx) > Math.abs(lz) ? -Math.sign(lx) * Math.PI / 2 : (lz > 0 ? Math.PI : 0);
      const fl = 2 + Math.floor(rnd() * 3), hw = 5.2 + rnd() * 1.0, hd = 4.2 + rnd() * 0.8;
      W.building(P, F.wx(lx, lz), F.wz(lx, lz), fw, base, hw, hd, fl, pick(rnd, BCOL), pick(rnd, BTRIM));
      // calçada em volta do prédio
      F.box(lx, -0.05, lz, 16, 0.28, 16, 0xbdb7aa, 'stone', 2);
    }
    // ruas de asfalto entre os quarteirões, com faixa central tracejada e faixas de pedestre nos cruzamentos
    const span = n * B + 6;
    for (let k = 0; k <= n; k++) {
      const s0 = (k - half - 0.5) * B;
      F.box(s0, 0, 0, 7, 0.1, span, 0x3c3f42, 'stone'); F.box(0, 0, s0, span, 0.1, 7, 0x3c3f42, 'stone');
      for (let q = -span / 2 + 2; q < span / 2 - 1; q += 4) { F.box(s0, 0.1, q, 0.18, 0.02, 2, 0xe8e6dc, 'plain'); F.box(q, 0.1, s0, 2, 0.02, 0.18, 0xe8e6dc, 'plain'); }
      for (let k2 = 0; k2 <= n; k2++) { const s1 = (k2 - half - 0.5) * B; for (let w = -2; w <= 2; w++) { F.box(s0 + w * 1.1, 0.1, s1 + 4.6, 0.6, 0.02, 1.6, 0xf2f2ea, 'plain'); } }
    }
    // postes e carros estacionados ao longo das ruas
    for (let k = 0; k < n - 1; k++) {
      const s = (k - half + 0.5) * B;
      for (let t = -1; t <= 1; t += 2) {
        const q = t * (B * half);
        F.box(s + 2.8, 0, q, 0.14, 4.2, 0.14, 0x2f3438, 'metal'); F.post(s + 2.8, q, 0.1, 0, 4.2);
        if (rnd() < 0.6) W.fuPut('car', F.wx(s - 2.2, q * 0.5), F.wz(s - 2.2, q * 0.5), 0, 'box', 0.9);
      }
    }
    reserve(a.x, a.z, a.r);
  };

  // ---------- bairro residencial: rua reta com casas dos dois lados, cercas e quintais ----------
  W.v7Bairro = function (P, a, rnd) {
    const base = a.h - 0.05, rot = a.rot !== undefined ? a.rot : face(a.x, a.z, 0, 0) + Math.PI / 2;
    const F = W.frame(P, a.x, a.z, rot, base), L = a.r * 0.8, step = 12.5;
    const cnt = Math.floor(L * 2 / step);
    for (let i = 0; i < cnt; i++) {
      const lx = -L + step / 2 + i * step;
      for (const sd of [-1, 1]) {
        const lz = sd * 10.5, hrot = rot + (sd > 0 ? Math.PI : 0);
        W.house(P, F.wx(lx, lz), F.wz(lx, lz), hrot, base, i * 2 + (sd > 0 ? 1 : 0) + Math.floor(rnd() * 4), 'colorida', [3.7, 3.1]);
        // cerca do quintal (fundos e laterais), aberta para a rua
        const fz = sd * 16.2;
        F.box(lx, 0, fz, step - 0.6, 1.0, 0.12, 0xe8e2d6, 'wood', 1);
        if (rnd() < 0.5) W.fuPut(rnd() < 0.5 ? 'crate' : 'barrel', F.wx(lx + 4.5, sd * 14.5), F.wz(lx + 4.5, sd * 14.5), rnd() * 6, 'box');
      }
      if (rnd() < 0.5) W.fuPut('car', F.wx(lx + 5, sd2(i) * 4), F.wz(lx + 5, sd2(i) * 4), rot + Math.PI / 2, 'box', 0.9);
    }
    // rua de asfalto com faixa tracejada e calçadas
    F.box(0, 0, 0, L * 2 + 8, 0.1, 7, 0x3c3f42, 'stone');
    for (let q = -L - 2; q < L + 2; q += 4) F.box(q, 0.1, 0, 2, 0.02, 0.18, 0xe8e6dc, 'plain');
    for (const sd of [-1, 1]) F.box(0, 0, sd * 4.6, L * 2 + 8, 0.2, 2.2, 0xbdb7aa, 'stone');
    // postes de luz no meio-fio
    for (let i = 0; i <= cnt; i += 2) { const lx = -L + i * step; F.box(lx, 0, 6, 0.14, 4.2, 0.14, 0x2f3438, 'metal'); F.post(lx, 6, 0.1, 0, 4.2); }
    F.loot(0, 0); F.loot(-L * 0.6, 0); F.loot(L * 0.6, 0);
    reserve(a.x, a.z, a.r);
  };
  const sd2 = (i) => (i % 2 ? 1 : -1);

  // ---------- vila de pescadores: casas de tábua na areia, píer e barcos ----------
  W.v7Pescadores = function (P, a, rnd) {
    const base = a.h - 0.05, out = Math.atan2(a.x, a.z); // de costas para o centro, de frente para o mar
    const n = a.casas || 6, R = a.r * 0.55;
    for (let i = 0; i < n; i++) {
      const an = out - 1.1 + (i / (n - 1)) * 2.2, x = a.x + Math.sin(an) * R * 0.2 - Math.sin(out) * R * 0.6 + Math.cos(out) * (i - (n - 1) / 2) * 9.5, z = a.z - Math.cos(out) * R * 0.6 - Math.sin(out) * (i - (n - 1) / 2) * 9.5;
      W.house(P, x, z, out, W.height(x, z) - 0.05, i + Math.floor(rnd() * 4), 'pescador', [3.3, 2.8]);
    }
    // píer de madeira entrando no mar
    const px = a.x + Math.sin(out) * (a.r * 0.4), pz = a.z + Math.cos(out) * (a.r * 0.4), plen = 26;
    const F = W.frame(P, px, pz, out, Math.max(0.3, W.height(px, pz)));
    F.box(0, 0.1, plen / 2, 3.2, 0.3, plen, 0x8a6a48, 'wood', 2);
    for (let k = 0; k <= plen; k += 4) for (const sx of [-1.4, 1.4]) { F.box(sx, -3, k, 0.3, 3.3, 0.3, 0x5a4632, 'wood'); F.post(sx, k, 0.2, -3, 0.4); }
    W.fuPut('umbrella', a.x + 6, a.z - 3, 0, false); W.fuPut('umbrella', a.x - 7, a.z + 2, 1, false);
    for (let i = 0; i < 4; i++) W.fuPut(i % 2 ? 'barrel' : 'crate', a.x + (rnd() - 0.5) * a.r, a.z + (rnd() - 0.5) * a.r * 0.6, rnd() * 6, 'box');
    W.lootSpots.push([px, pz, W.height(px, pz)]);
    reserve(a.x, a.z, a.r);
  };

  // ---------- fazenda: celeiro, casa, silos, fardos de feno e cerca em volta da plantação ----------
  W.v7Fazenda = function (P, a, rnd) {
    const base = a.h - 0.05, rot = face(a.x, a.z, 0, 0), F = W.frame(P, a.x, a.z, rot, base);
    W.shed(P, F.wx(-12, 4), F.wz(-12, 4), rot, base, 6.5, 9, 6.5, 0xa8322a, 0x5a3a2a, 'wood', 'metal');
    W.house(P, F.wx(10, 10), F.wz(10, 10), rot, base, 3, 'tropical', [4, 3.2]);
    for (const [lx, lz] of [[-24, -4], [-24, 4]]) { F.part(CYL, 0xd6d9d4, lx, 5, lz, 'metal', 2.4, 10, 2.4); F.part(new THREE.SphereGeometry(2.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xbfc4c0, lx, 10, lz, 'metal'); F.post(lx, lz, 2.5, 0, 12); }
    for (let i = 0; i < 6; i++) { const lx = -2 + (i % 3) * 2.4, lz = -8 - Math.floor(i / 3) * 2.4; F.part(new THREE.CylinderGeometry(0.8, 0.8, 1.2, 14).rotateZ(Math.PI / 2), 0xd9b85a, lx, 0.8, lz, 'fabric'); F.post(lx, lz, 0.8, 0, 1.6); }
    // cerca de madeira em volta da plantação
    if (a.fields) {
      const cx = a.x + a.fields[0], cz = a.z + a.fields[1], R = a.fields[2] + 1.5;
      for (let k = 0; k < 28; k++) {
        const an = k / 28 * Math.PI * 2, x = cx + Math.cos(an) * R, z = cz + Math.sin(an) * R;
        if (k % 7 === 0) continue; // porteiras
        W.fuPut('fence', x, z, -an, 'box');
      }
    }
    F.loot(-12, 4); F.loot(10, 10); F.loot(-2, -8);
    reserve(a.x, a.z, a.r);
  };

  // ---------- porto: armazéns, pátio de contêineres, guindaste de pórtico e cais ----------
  W.v7Porto = function (P, a, rnd) {
    const base = a.h - 0.05, out = Math.atan2(a.x, a.z), F = W.frame(P, a.x, a.z, out, base), S = a.r * 0.8;
    F.box(0, -0.2, 0, S * 2, 0.25, S * 1.6, 0x8f9296, 'stone', 2);
    W.shed(P, F.wx(-S * 0.5, -S * 0.35), F.wz(-S * 0.5, -S * 0.35), out, base, 7, 9, 6.5, 0x9aa4ab, 0x5b6268, 'metal', 'metal');
    W.shed(P, F.wx(S * 0.5, -S * 0.35), F.wz(S * 0.5, -S * 0.35), out, base, 7, 9, 6.5, 0x6f8a99, 0x4d5257, 'metal', 'metal');
    const cols = [0x2e6fb5, 0x3fa36b, 0xe67e22, 0xc0392b, 0x7d3c98];
    for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) {
      const lx = -9 + r * 9, lz = S * 0.25 + i * 2.6;
      F.box(lx, 0, lz, 6.1, 2.6, 2.45, cols[(r + i) % 5], 'metal', 2);
      if (r !== 1) F.box(lx, 2.6, lz, 6.1, 2.6, 2.45, cols[(r + i + 2) % 5], 'metal', 2);
    }
    // guindaste de pórtico na beira do cais
    const gz = S * 0.7;
    for (const sx of [-6, 6]) for (const sz of [-1.5, 1.5]) { F.box(sx, 0, gz + sz, 0.6, 14, 0.6, PAL.amarelo, 'metal', 1); }
    F.box(0, 14, gz, 14, 1.2, 4.2, PAL.amarelo, 'metal'); F.box(0, 12.2, gz + 6, 2.4, 0.8, 12, PAL.amarelo, 'metal'); F.box(0, 10.6, gz + 3, 1.6, 1.6, 1.6, PAL.escuro, 'metal');
    // cais de concreto com cabeços de amarração, entrando na água
    const qx = a.x + Math.sin(out) * (S * 0.9), qz = a.z + Math.cos(out) * (S * 0.9);
    const Q = W.frame(P, qx, qz, out, base);
    Q.box(0, -1.2, 8, S * 1.6, 1.5, 16, 0xa8a59c, 'stone', 2);
    for (let i = -3; i <= 3; i++) { Q.part(new THREE.CylinderGeometry(0.3, 0.35, 0.6, 10), PAL.escuro, i * S * 0.22, 0.3, 15.4, 'metal'); }
    F.loot(-S * 0.5, -S * 0.35); F.loot(S * 0.5, -S * 0.35); F.loot(0, S * 0.25 + 3.9);
    reserve(a.x, a.z, a.r * 1.1);
  };

  // ---------- morro da antena: torre treliçada no topo, casa de equipamentos e sacos de areia ----------
  W.v7Antena = function (P, a, rnd) {
    const y = a.h - 0.05, F = W.frame(P, a.x, a.z, 0.3, y), Ht = 30;
    F.box(0, -0.3, 0, 12, 0.5, 12, 0xbfb8aa, 'stone', 2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) F.box(sx * 1.4, 0, sz * 1.4, 0.16, Ht, 0.16, 0xd9dde0, 'metal');
    for (let h = 2; h < Ht; h += 2.5) { F.box(0, h, 1.4, 2.9, 0.08, 0.08, 0xd84f2a, 'metal'); F.box(0, h, -1.4, 2.9, 0.08, 0.08, 0xd84f2a, 'metal'); F.box(1.4, h, 0, 0.08, 0.08, 2.9, 0xd84f2a, 'metal'); F.box(-1.4, h, 0, 0.08, 0.08, 2.9, 0xd84f2a, 'metal'); }
    F.part(new THREE.SphereGeometry(0.3, 8, 6), 0xff3b2a, 0, Ht + 0.3, 0, 'glass');
    F.post(0, 0, 2.1, 0, Ht);
    W.house(P, F.wx(0, -7.5), F.wz(0, -7.5), 0.3 + Math.PI, y, 2, 'tropical', [3, 2.4]);
    for (let i = 0; i < 6; i++) F.box(-4 + i * 1.3, 0, 6, 1.2, 0.8, 0.6, 0xb59f74, 'fabric', 2);
    F.loot(3, 4); F.loot(-4, -2);
    reserve(a.x, a.z, 14);
  };

  // ---------- farol na ponta da ilha ----------
  W.v7Farol = function (P, a) {
    W.fuPut('lighthouse', a.x, a.z, 0, 'box');
    for (let i = 0; i < 6; i++) { const an = i * 1.05; W.fuPut('rock_' + (i % 3), a.x + Math.cos(an) * 8, a.z + Math.sin(an) * 8, an, 'box'); }
    W.lootSpots.push([a.x + 5, a.z, W.height(a.x + 5, a.z)]);
    reserve(a.x, a.z, a.r);
  };

  // ---------- pontes: onde uma estrada atravessa água, um tabuleiro de concreto com guarda-corpo e pilares ----------
  W.v7Pontes = function (P) {
    for (const p of W.paths) for (let s = 0; s < p.length - 1; s++) {
      const [x0, z0] = p[s], [x1, z1] = p[s + 1], L = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / L, dz = (z1 - z0) / L;
      let inW = -1;
      for (let t = 0; t <= L; t += 1) {
        const wet = W.height(x0 + dx * t, z0 + dz * t) < W.SEA_Y + 0.15;
        if (wet && inW < 0) inW = t;
        if ((!wet || t + 1 > L) && inW >= 0) {
          const a0 = Math.max(0, inW - 5), a1 = Math.min(L, t + 5), m = (a0 + a1) / 2, len = a1 - a0;
          const mx = x0 + dx * m, mz = z0 + dz * m, rot = Math.atan2(dx, dz);
          const deck = Math.max(W.height(x0 + dx * a0, z0 + dz * a0), W.height(x0 + dx * a1, z0 + dz * a1), 0.3) + 0.15;
          const F = W.frame(P, mx, mz, rot, deck);
          F.box(0, -0.35, 0, 6.5, 0.4, len, 0xa8a59c, 'stone', 2);
          for (const sx of [-3.1, 3.1]) { F.box(sx, 0.05, 0, 0.25, 1.0, len, 0xd9d6cc, 'stone', 1); }
          for (let k = -len / 2 + 4; k < len / 2 - 3; k += 8) for (const sx of [-2.2, 2.2]) { F.box(sx, -4, k, 0.9, 3.65, 0.9, 0x8f8c84, 'stone'); F.post(sx, k, 0.6, -4, -0.35); }
          W.occupied.push([mx, mz, len / 2 + 2]);
          inW = -1;
        }
      }
    }
  };

  // ---------- montagem de um mapa v7: cada área com "v7" chama o seu construtor ----------
  const BUILD = { base: W.v7Base, industria: W.v7Industria, cidade: W.v7Cidade, bairro: W.v7Bairro, pescadores: W.v7Pescadores, fazenda: W.v7Fazenda, porto: W.v7Porto, antena: W.v7Antena, farol: W.v7Farol };
  W.v7Build = function (P, rnd) {
    for (const a of W.areaDefs) if (a.v7 && BUILD[a.v7]) BUILD[a.v7](P, a, rnd);
    W.v7Pontes(P);
    // vegetação e pedras pelo resto da ilha (fora das áreas reservadas), orla com coqueiros
    W.buildFuria(P, rnd);
  };

  // ================= mapas da v7 =================
  W.MAPS.sentinela = {
    name: 'Ilha Sentinela', desc: 'Base militar, cidade, indústria, porto, rio com pontes e praias', color: '#3d9be0',
    landR: 250, playR: 276, show: 'CIDADE CENTRAL', trees: 230, v7: true,
    areas: [
      { name: 'CIDADE CENTRAL', x: 0, z: 0, r: 50, flat: true, paved: true, v7: 'cidade', grid: 3 },
      { name: 'BASE MILITAR', x: 148, z: -122, r: 50, flat: true, lift: 2, v7: 'base' },
      { name: 'ZONA INDUSTRIAL', x: -160, z: -50, r: 42, flat: true, paved: true, v7: 'industria' },
      { name: 'PORTO VELHO', x: -132, z: 170, r: 34, flat: true, sandy: 0.25, v7: 'porto' },
      { name: 'BAIRRO JARDIM', x: 120, z: 85, r: 42, flat: true, v7: 'bairro' },
      { name: 'VILA DOS PESCADORES', x: 30, z: 222, r: 26, flat: true, sandy: 0.7, v7: 'pescadores', casas: 6 },
      { name: 'FAZENDA', x: -50, z: -172, r: 36, flat: true, v7: 'fazenda', fields: [18, -4, 15] },
      { name: 'MORRO DA ANTENA', x: 205, z: 30, r: 14, flat: true, hills: 14, v7: 'antena' },
      { name: 'FAROL', x: -10, z: -236, r: 12, flat: true, lift: 4, v7: 'farol' },
      { name: 'PRAIA DO SOL', x: 185, z: 150, r: 30, sandy: 0.85, palms: true },
      { name: 'FLORESTA NEGRA', x: -150, z: 70, r: 52, forest: true },
      { name: 'MATA DO NORTE', x: 55, z: -175, r: 34, forest: true },
      { name: 'SERRA', x: -60, z: 100, r: 30, hills: 12 },
      { name: 'LAGOA AZUL', x: -20, z: 125, r: 18, lake: true },
      { name: 'RIO 0', x: -120, z: -106, r: 12, lake: true },
      { name: 'RIO 1', x: -96, z: -94, r: 12, lake: true },
      { name: 'RIO 2', x: -72, z: -106, r: 12, lake: true },
      { name: 'RIO 3', x: -48, z: -94, r: 12, lake: true },
      { name: 'RIO 4', x: -24, z: -106, r: 12, lake: true },
      { name: 'RIO 5', x: 0, z: -94, r: 12, lake: true },
      { name: 'RIO 6', x: 24, z: -106, r: 12, lake: true },
      { name: 'RIO 7', x: 48, z: -94, r: 12, lake: true }
    ],
    paths: [[[0, 0], [-50, -172]], [[0, 0], [-160, -50]], [[0, 0], [148, -122]], [[0, 0], [120, 85]], [[0, 0], [30, 222]], [[0, 0], [-132, 170]],
      [[-160, -50], [-50, -172]], [[120, 85], [185, 150]], [[148, -122], [205, 30], [120, 85]], [[-132, 170], [30, 222]], [[-50, -172], [-10, -236]]],
    fu: { coast: 110, umbrellas: true, scatter: [['palm_a|palm_b|palm_c', 40, 'trunk'], ['tree_a|tree_b', 70, 'trunk'], ['bush_a', 120, false], ['rock_0|rock_1|rock_2', 60, 'box']] },
    build: [['Cidade, base, indústria, porto e pontes', (P, rnd) => W.v7Build(P, rnd)]],
  };
  W.MAPS.coral = {
    name: 'Arquipélago Coral', desc: 'Três ilhas ligadas por pontes: centro, base naval e cais', color: '#2ec5c0',
    landR: 205, playR: 228, show: 'CENTRO', trees: 120, v7: true,
    look: { s1: 0xf3dcb0, s2: 0xe6c896, skyHor: 0xd8ecf4, fog: 0xc4dcea },
    areas: [
      { name: 'CENTRO', x: -30, z: -10, r: 46, flat: true, paved: true, v7: 'cidade', grid: 3 },
      { name: 'BASE NAVAL', x: -122, z: -92, r: 44, flat: true, v7: 'base' },
      { name: 'CAIS', x: 165, z: -45, r: 30, flat: true, sandy: 0.25, v7: 'porto' },
      { name: 'ARMAZÉNS', x: 110, z: -128, r: 34, flat: true, paved: true, v7: 'industria' },
      { name: 'BAIRRO DA ILHA', x: -20, z: 140, r: 38, flat: true, v7: 'bairro' },
      { name: 'PESCADORES', x: 128, z: 128, r: 24, flat: true, sandy: 0.7, v7: 'pescadores', casas: 5 },
      { name: 'MIRANTE', x: -168, z: 30, r: 14, flat: true, hills: 10, v7: 'antena' },
      { name: 'FAROL', x: -40, z: -186, r: 10, flat: true, lift: 3, v7: 'farol' },
      { name: 'PRAIA', x: 60, z: 170, r: 26, sandy: 0.85, palms: true },
      { name: 'CANAL L0', x: -200, z: 72, r: 13, lake: true },
      { name: 'CANAL L1', x: -178, z: 80, r: 13, lake: true },
      { name: 'CANAL L2', x: -156, z: 72, r: 13, lake: true },
      { name: 'CANAL L3', x: -134, z: 80, r: 13, lake: true },
      { name: 'CANAL L4', x: -112, z: 72, r: 13, lake: true },
      { name: 'CANAL L5', x: -90, z: 80, r: 13, lake: true },
      { name: 'CANAL L6', x: -68, z: 72, r: 13, lake: true },
      { name: 'CANAL L7', x: -46, z: 80, r: 13, lake: true },
      { name: 'CANAL L8', x: -24, z: 72, r: 13, lake: true },
      { name: 'CANAL L9', x: -2, z: 80, r: 13, lake: true },
      { name: 'CANAL L10', x: 20, z: 72, r: 13, lake: true },
      { name: 'CANAL L11', x: 42, z: 80, r: 13, lake: true },
      { name: 'CANAL L12', x: 64, z: 72, r: 13, lake: true },
      { name: 'CANAL L13', x: 86, z: 80, r: 13, lake: true },
      { name: 'CANAL L14', x: 108, z: 72, r: 13, lake: true },
      { name: 'CANAL L15', x: 130, z: 80, r: 13, lake: true },
      { name: 'CANAL L16', x: 152, z: 72, r: 13, lake: true },
      { name: 'CANAL L17', x: 174, z: 80, r: 13, lake: true },
      { name: 'CANAL L18', x: 196, z: 72, r: 13, lake: true },
      { name: 'CANAL N0', x: 54, z: -200, r: 13, lake: true },
      { name: 'CANAL N1', x: 62, z: -178, r: 13, lake: true },
      { name: 'CANAL N2', x: 54, z: -156, r: 13, lake: true },
      { name: 'CANAL N3', x: 62, z: -134, r: 13, lake: true },
      { name: 'CANAL N4', x: 54, z: -112, r: 13, lake: true },
      { name: 'CANAL N5', x: 62, z: -90, r: 13, lake: true },
      { name: 'CANAL N6', x: 54, z: -68, r: 13, lake: true },
      { name: 'CANAL N7', x: 62, z: -46, r: 13, lake: true },
      { name: 'CANAL N8', x: 54, z: -24, r: 13, lake: true },
      { name: 'CANAL N9', x: 62, z: -2, r: 13, lake: true },
      { name: 'CANAL N10', x: 54, z: 20, r: 13, lake: true },
      { name: 'CANAL N11', x: 62, z: 42, r: 13, lake: true }
    ],
    paths: [[[-30, -10], [-122, -92]], [[-30, -10], [-168, 30]], [[-30, -10], [165, -45]], [[-30, -10], [-20, 140]], [[-20, 140], [128, 128]], [[165, -45], [110, -128]],
      [[128, 128], [165, -45]], [[-30, -10], [-40, -186]], [[110, -128], [-30, -10]]],
    fu: { coast: 120, umbrellas: true, scatter: [['palm_a|palm_b|palm_c', 70, 'trunk'], ['tree_a|tree_b', 40, 'trunk'], ['bush_a', 90, false], ['rock_0|rock_1|rock_2', 40, 'box']] },
    build: [['Ilhas, pontes e construções', (P, rnd) => W.v7Build(P, rnd)]],
  };
  // mapas antigos: guardados (arquivo/mapas_antigos) e ainda carregáveis pelo código, mas fora da escolha
  W.MAP_ARCHIVE = ['tropical', 'savana', 'por_do_sol', 'megacidade', 'metropole', 'ilha', 'triangulo'];
  W.MAP_LIST = ['sentinela', 'coral'];
})();
