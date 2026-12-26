/* Жизнь на дорогах особых планет: порты, суда между ними и обозы. Кто где — функция времени, поэтому считать нужно только тех, кто рядом.
   Сами дороги, мосты и кольца движения — в js/paths.js, модели — в js/spans.js. */
(root => {
  'use strict';
  const KS = root.KS, { V, Rng, hash, hash01, clamp, lerp, smooth } = KS, O = KS.Orders, { PLAN, CAST } = O, { cyc, win, curve, hand, lash, lashArm } = O.kit, { Net } = KS.Paths, PRE = 'gyrkhwm', UM = 0.3, TAU = 6.28318531, PI = Math.PI, sin = Math.sin, cos = Math.cos;
  const cast = (k, seed, kinds, act) => kinds.map((kind, i) => { const K = CAST[k][kind], q = hash(seed, 40 + i); return { kind, q, size: (K.size || 1) * (0.94 + hash01(q, 2) * 0.12), name: K.name, act: act || '', tone: 0.88 + hash01(q, 5) * 0.25, ph: hash01(q, 6), fly: 0, bones: null }; });

  // --- порт: причал от берега до глубины и поперечина, у которой встают суда; у берега маяк и склад, у воды подъёмник
  function* haven(T) {
    const net = T.civ.net, k = T.k, P = PRE[k], q = T.quay, gd = T.civ.env.ground, lv = (x, z) => gd(T.at(x, z)) - net.sea, D = { force: true, soft: true, sea: 0.5 }; let zs = 0.4; while (zs < 5 && lv(0, zs) < 0.47) zs += 0.2; T.pier = zs + 0.2; T.road0 = q + 1.9; T.way(0, q + 1.3, 0, T.T, 2.3);
    T.put(P + 'quay', 0, q + 1.3, 1, 0, D); for (let z = q + 3.85; z < zs + 1.3; z += 2.5) T.put(P + 'dock', 0, z, 0, 1, D);
    const W = KS.Relics.WORKS, gates = net.piers.filter(p => p.end && p.q.n > 2 && V.dist(p.d, T.c) * T.R < T.T + 9).map(p => { const [x, z] = T.loc(p.d), e = T.loc(V.norm(V.mad(p.d, p.F, 1 / T.R))), l = Math.hypot(e[0] - x, e[1] - z); return { d: [x, z], f: [(e[0] - x) / l, (e[1] - z) / l], w: W[P + 'portal'].w + 0.4, l: 4 }; }); // ворота мостов рядом: они шире дороги
    const fit = (w, K, face, L) => { let b = null, m = 1e9; for (const [x, z] of L) { const f = face(x), l0 = Math.hypot(f[0], f[1]), box = { d: [x, z], f: [f[0] / l0, f[1] / l0], w: K.w, l: K.d }; if (net.find(T.at(x, z), w + 1.6) || gates.some(g => KS.Traffic.hit(g, box))) continue; /* мимо проходит дорога */ const h = [[0, 0], [w, 0], [-w, 0], [0, w], [0, -w]].map(([a, c]) => lv(x + a, z + c)), lo = Math.min(...h), up = Math.max(...h); if (lo > 0.12 && up - lo + z * 0.05 < m) { m = up - lo + z * 0.05; b = [x, z]; } } return m < 1.6 ? b : null; };
    const sp = [[5.8, 1.6], [5.8, 3], [5.4, 4.6], [6.6, 2.2], [4.6, 5.8]], A = fit(1.2, W[P + 'light'], x => [-x, -0.6], sp.flatMap(([x, z]) => [[x, z], [-x, z]])), sd = A ? Math.sign(A[0]) : 1; if (A) T.put(P + 'light', A[0], A[1], -A[0], -0.6, { force: true });
    const B = fit(1.5, W[P + 'store'], () => [sd, 0], [[-3.9 * sd, 3.6], [-3.9 * sd, 4.8], [-4.6 * sd, 2.6], [-4.4 * sd, 5.6], [-5.3 * sd, 3.4], [-3.4 * sd, 6.2]]); if (B) T.put(P + 'store', B[0], B[1], sd, 0, { force: true }); T.sd = sd;
    T.put(k === 4 ? 'hhoist' : P + 'crane', 2.2 * sd, q + 0.95, 0, 1, { force: true, sea: 0.5 }); for (const s of [1, -1]) T.put(P + 'lantern', 7.1 * s, q + 2.1, -s, 0, { force: true, sea: 0.5 }); yield;
    // грузчики ходят от склада к подъёмнику и обратно налегке, старший смотрит на море
    const from = B ? [B[0] + sd * 2.1, B[1]] : [-sd * 1.6, zs + 2], way = [from, [-sd * 0.75, Math.max(zs, from[1] - 1.5)], [-sd * 0.75, q + 3.2], [sd * 1.2, q + 2.05]], kinds = [[1, 5], [4, 3], [5, 0], [0, 3], [8, 0], 0, KS.Saga && KS.Saga.dockers(T)][k], L = T.folk(k === 4 ? 4 : 3, kinds);
    L.forEach((a, i) => { a.ph = i / L.length; const v = 0.55; T.scene(0, 0, 12, (E, t) => { const w = way.len, u = w ? ((t * v + a.ph * w * 2) % (w * 2)) / w : 0, go = u < 1; T.walk(E, a, t, v, way, go ? 'несёт груз на судно' : 'идёт за следующим', { off: 0.1, arm: go ? [1.3, 1.3] : [0.15, 0.15], armK: go ? 1 : 0, pitch: go ? -0.08 : 0 }); if (go && a.P) E.prop(P + 'load', V.mad(V.mad(a.P, a.up, 0.24 * a.size), a.F, 0.2 * a.size), a.size, a.F, a.up); }); });
    const [m] = T.folk(1, [[3], [2], [3], [3], [4], 0, KS.Saga && KS.Saga.warden(T)][k], 'встречает суда'); T.scene(0, q, 9, (E, t) => { const near = net.lines.some(l => { for (let i = 0; i < l.n; i++) { const o = l.at(t + i * l.T / l.n); if (o.stop && o.stop.t === T) return true; } return false; }); T.stand(E, m, -sd * 3.4, q + 1.1, near ? sd * 0.8 : 0, -1, { arm: [near ? 2.5 + 0.35 * sin(t * 5) : 0.3, 0.2], armK: near ? 1 : 0 }, near ? 'машет судну у причала' : 'смотрит, не идёт ли судно'); });
  }
  for (const k of [0, 1, 2, 3, 4, 6]) if (PLAN[k]) PLAN[k].haven = haven;

  // --- суда: по кольцу от порта к порту, у причала стоят, пока грузятся
  const DECK = [0.34, 0.38, 0.36, 0.3, 0.46, 0, 0.36], CREW = [[[0, 0, -2, 'правит ладьёй'], [1, 0.25, 0.7, 'смотрит вперёд'], [5, -0.25, 1.2, 'смотрит вперёд']], [[2, 0, -1.45, 'правит баржей'], [0, 0.42, 1.75, 'стоит в карауле'], [0, -0.42, 1.75, 'стоит в карауле'], [5, 0.2, 0.3, 'сидит в клетке'], [5, -0.2, 0.75, 'сидит в клетке']], [[1, 0, -1.6, 'правит плотом-костяком'], [0, 0.3, 0.9, 'рычит на воду'], [2, -0.3, 1.3, 'рычит на воду']], [[3, 0, -1.75, 'перевозчик ведёт лодку шестом'], [0, 0, 1.55, 'плывёт в последний путь']], [[4, 0, -1.55, 'надсмотрщик отбивает такт гребцам'], [8, 0.4, -0.9, 'гребёт'], [8, -0.4, -0.9, 'гребёт'], [8, 0.4, -0.25, 'гребёт'], [8, -0.4, -0.25, 'гребёт'], [8, 0.4, 0.9, 'гребёт'], [8, -0.4, 0.9, 'гребёт'], [0, 0, 2, 'сидит на носу']], [], [[18, 0, -1.75, 'правит лодкой'], [0, 0.24, 0.9, 'высматривает каменных цапель'], [0, -0.24, 1.3, 'поёт гребную песню']]];
  Net.prototype.sail = function (E, t) {
    const k = this.k, n = PRE[k] + 'boat', M = KS.Relics.WORKS[n]; if (!M) return; this.fleet = this.fleet || this.lines.map((l, j) => Array.from({ length: l.n }, (_, i) => cast(k, hash(this.o.b.seed, 7700 + j * 20 + i), CREW[k].map(c => c[0])))); this.afloat = [];
    this.lines.forEach((l, j) => { for (let i = 0; i < l.n; i++) {
      const o = l.pose(i, t, 2.2), P0 = V.mul(o.d, this.sea), z = E.see(P0, 330); if (!z) continue; const F0 = V.norm(V.sub(V.mul(o.a.d, this.R), V.mul(o.b.d, this.R))), ph = i * 2.1 + j, w = KS.wave ? KS.wave(P0, t) * 0.12 : 0, roll = 0.035 * sin(t * 0.9 + ph), nod = 0.03 * sin(t * 0.7 + ph * 1.7), rt = V.cross(o.d, F0), U = V.norm(V.add(o.d, V.add(V.mul(rt, roll), V.mul(F0, nod)))), F = V.tangent(F0, U), P = V.mad(P0, o.d, w - 0.02), X = V.cross(U, F); this.afloat.push([P, F]);
      E.prop(n, P, 1, F, U); const d = V.dist(P, E.eye), night = E.dark ? E.dark(o.d) : 0; if (M.flames && E.burn) E.burn(M, P, F, U, 1, d, i * 9 + j, night); if (M.lamps && E.shine) E.shine(M, P, F, U, 1, d, night, ph % 1);
      if (d < 70) CREW[k].forEach(([, x, y, act], c) => { const a = this.fleet[j][i][c], q = V.add(P, V.add(V.add(V.mul(X, x), V.mul(U, DECK[k])), V.mul(F, y))), row = act === 'гребёт', s = sin(t * 2.2 + ph); E.man(a, q, F, U, { fly: 0, sit: row ? 0.75 : 0, arm: c === 0 ? [0.95 + 0.1 * s, 0.85] : row ? [1.2 + 0.35 * s, 1.2 + 0.35 * s] : [0.15, 0.15], armK: c === 0 || row ? 1 : 0, pitch: row ? 0.12 + 0.18 * s : 0, yaw: row ? 0 : 0.3 * sin(t * 0.3 + a.ph * 9) }, act); });
      if (o.v > 0.25 && d < 150 && E.wake) E.wake(l, o.s, clamp(o.v / 1.6, 0, 1) * z, d);
    } });
  };

  // --- обозы. at(назад, вбок) — точка пути: [место, вперёд, вверх]
  const go = (E, a, q, t, v, act, st) => { const m = v / (UM * a.size); E.man(a, q[0], q[1], q[2], { phase: t * m / (m > 3 ? 2.2 : 0.85) + a.ph, gait: clamp(m / 0.9, 0, 1), run: m > 3 ? 1 : 0, yaw: sin(t * 0.5 + a.ph * 9) * 0.25, ...st }, act); return q; };
  const file = (E, L, at, t, v, act, st, gap, side) => L.forEach((a, i) => go(E, a, at((i >> (side ? 1 : 0)) * gap, side ? (i % 2 ? side : -side) : 0), t, v, act, typeof st === 'function' ? st(i, a) : st));
  const pull = (E, n, at, back, l) => { const a = at(back - l * 0.45, 0), b = at(back + l * 0.45, 0), P = V.lerp(a[0], b[0], 0.5), F = V.norm(V.sub(a[0], b[0])), U = V.norm(V.cross(F, V.cross(V.norm(P), F))); E.prop(n, P, 1, F, U); return [P, F, U]; };
  // конвоир идёт следом и щёлкает хлыстом над головами. swing — секунда взмаха
  const swing = (a, t) => cyc(t, 4.2, a.ph)[0] * 4.2 - 0.9, crack = (E, a, q, t, l, w) => lash(E, a, q[0], q[1], q[2], swing(a, t), l * a.size, w, 0.95, a.q % 50);
  const TROOP = [
    [ // Веридан
      { who: [3, 0, 1, 2, 5], f: (E, L, at, t, v) => { go(E, L[0], at(0, 0), t, v, 'ведёт дозор'); L.slice(1).forEach((a, i) => go(E, a, at(1.1 + (i >> 1) * 0.8, i % 2 ? 0.24 : -0.24), t, v, 'идёт в дозоре', i < 2 ? { arm: [1.4, 0.2], armK: 1 } : null)); } },
      { who: [1, 4], len: 4, f: (E, L, at, t, v) => { const [P, F, U] = pull(E, 'gcart', at, 2.6, 1.8); L.forEach((a, i) => { const q = go(E, a, at(0.3, i ? 0.26 : -0.26), t, v, 'ведёт сани из света', { arm: i ? [0.2, -0.5] : [-0.5, 0.2], armK: 1, pitch: 0.1 }); E.line(V.mad(q[0], q[2], 0.22 * a.size), V.mad(V.mad(V.mad(P, F, 1.3), U, 0.55), V.cross(U, F), i ? 0.1 : -0.1), 0.05, 0.05, 0.8, 0.8); }); } },
      { who: [6, 6, 0, 2], f: (E, L, at, t, v) => file(E, L, at, t, v, 'идёт к Светочу за клятвой', i => ({ arm: [1.5, 1.5], armK: 0.8, pitch: 0.12 }), 0.95) }
    ],
    [ // Кхарат
      { who: [2, 0, 0, 1, 1, 3, 3], f: (E, L, at, t, v) => { go(E, L[0], at(0, 0), t, v, 'ведёт легион'); L.slice(1).forEach((a, i) => go(E, a, at(1.5 + (i >> 1) * 0.8, i % 2 ? 0.25 : -0.25), t, v, 'марширует', { yaw: 0, arm: [0.3 + 0.5 * sin(t * v * 5), 0.3 - 0.5 * sin(t * v * 5)], armK: 1 })); } },
      { who: [0, 5, 5, 5, 5, 2], len: 6, f: (E, L, at, t, v) => { let p = null; L.forEach((a, i) => { const last = i === L.length - 1, q = go(E, a, at(i * 0.95 + (last ? 0.5 : 0), 0), t, v, i && !last ? 'бредёт в цепях' : last ? 'подгоняет пленных хлыстом' : 'ведёт пленных', i && !last ? { arm: [0.9, 0.9], armK: 1, pitch: 0.35, yaw: 0 } : { arm: [last ? lashArm(swing(a, t)) : 0.6, 0.2], armK: 1 }), h = V.mad(V.mad(q[0], q[2], 0.27 * a.size), q[1], 0.1 * a.size); if (p && !last && V.dist(h, E.eye) < 60) E.chain(p, h, 0.16, 0.85, 0.05); if (last) crack(E, a, q, t, 1.05, 0.07); p = h; }); } },
      { who: [4, 5, 5], len: 5, f: (E, L, at, t, v) => { pull(E, 'ycart', at, 2.6, 1.9); L.forEach((a, i) => go(E, a, at(i ? 0.95 : 4.2, i ? (i > 1 ? 0.2 : -0.2) : 0), t, v, i ? 'тащит повозку с кольцами' : 'следит за грузом', i ? { arm: [-0.45, -0.45], armK: 1, pitch: 0.25 } : null)); } }
    ],
    [ // Гематр
      { who: [1, 0, 2, 5, 0, 2], f: (E, L, at, t, v) => L.forEach((a, i) => go(E, a, at(i * 0.85, 0.3 * sin(i * 2.4)), t, v, 'идёт на охоту стаей', { pitch: 0.18, bite: 0.5 + 0.5 * sin(t * 3 + i * 2), arm: [0.8 + 0.3 * sin(t * 4 + i), 0.8 - 0.3 * sin(t * 4 + i)], armK: 0.7 })) },
      { who: [4, 4, 0], len: 5, f: (E, L, at, t, v) => { const [P, F, U] = pull(E, 'rcart', at, 2.7, 2); L.forEach((a, i) => { const q = go(E, a, at(i < 2 ? 0.5 : 4.4, i < 2 ? (i ? 0.26 : -0.26) : 0), t, v, i < 2 ? 'тянет волокушу с хрусталём' : 'погоняет зверей', i < 2 ? { pitch: 0.1 } : { arm: [1.4 + 0.4 * sin(t * 2), 0.2], armK: 1 }); if (i < 2) E.line(V.mad(q[0], q[2], 0.2 * a.size), V.mad(V.mad(V.mad(P, F, 1.2), U, 0.36), V.cross(U, F), i ? 0.3 : -0.3), 0.035, 0.035, 0.7, 0.7); }); } },
      { who: [3, 5, 0, 5], f: (E, L, at, t, v) => file(E, L, at, t, v, 'несёт хрусталь к алому озеру', (i, a) => ({ arm: [1.3, 1.3], armK: 1 }), 0.95), load: 'rload', from: 1 }
    ],
    [ // Нихель
      { who: [0, 0, 0, 0, 1, 2], len: 5, f: (E, L, at, t, v) => { const A = at(0.75, 0), U = A[2]; L.slice(0, 4).forEach((a, i) => go(E, a, at((i >> 1) * 1.5, i % 2 ? 0.3 : -0.3), t, v, 'несёт гроб на погост', { arm: i % 2 ? [0.2, 2.6] : [2.6, 0.2], armK: 1, yaw: 0, pitch: 0.12 })); E.prop('kcoffin', V.mad(A[0], U, 0.5), 1, A[1], U); L.slice(4).forEach((a, i) => go(E, a, at(3 + i * 0.95, 0), t, v, 'провожает в последний путь', { pitch: 0.45, yaw: 0, arm: [0.9, 0.9], armK: 1 })); } },
      { who: [3, 0, 0, 2, 0, 0], f: (E, L, at, t, v) => file(E, L, at, t, v, 'молча идёт к Немому Светочу', i => ({ pitch: i ? 0.4 : 0.1, yaw: 0, arm: i ? [0.05, 0.05] : [1.5, 0.2], armK: i ? 0 : 1 }), 0.9) },
      { who: [4, 6, 6], len: 5, f: (E, L, at, t, v) => L.forEach((a, i) => go(E, a, at(i * 1.7, 0), t, v, i ? 'плетётся за хозяйкой' : 'ведёт поднятых зверей', { pitch: i ? 0.3 : 0 })) }
    ],
    [ // Ад
      { who: [8, 8, 8, 8, 8, 4], len: 6, f: (E, L, at, t, v) => { let p = null; L.forEach((a, i) => { const last = i === L.length - 1, q = go(E, a, at(i * 0.85 + (last ? 0.7 : 0), last ? 0.12 : 0), t, v, last ? 'гонит души на муки' : 'бредёт в кандалах', last ? { arm: [lashArm(swing(a, t)), 0.2], armK: 1 } : { arm: [0.8, 0.8], armK: 1, pitch: 0.4, yaw: 0 }), h = V.mad(V.mad(q[0], q[2], 0.2 * a.size), q[1], 0.08 * a.size); if (p && !last && V.dist(h, E.eye) < 60) E.chain(p, h, 0.13, 0.9, 0.05); if (last) crack(E, a, q, t, 1.2, 0.06); p = h; }); } },
      { who: [7, 7, 7, 7], f: (E, L, at, t, v) => file(E, L, at, t, v, 'объезжает владения дозором', null, 1.1, 0.26) },
      { who: [8, 8, 0], len: 4, f: (E, L, at, t, v) => { pull(E, 'hcart', at, 1.3, 1.5); L.forEach((a, i) => go(E, a, at(i < 2 ? 2.45 : 3.4, i < 2 ? (i ? 0.24 : -0.24) : 0), t, v, i < 2 ? 'толкает тележку с серой' : 'подгоняет носильщиков', i < 2 ? { arm: [1.35, 1.35], armK: 1, pitch: 0.22, yaw: 0 } : { arm: [2.2 + 0.5 * sin(t * 6), 0.3], armK: 1 })); } },
      { who: [0, 0, 0, 0, 9], len: 4, f: (E, L, at, t, v) => { const [P, F, U] = pull(E, 'hcask', at, 0.9, 1.6); const M = KS.Relics.WORKS.hcask, d = V.dist(P, E.eye); if (E.burn) E.burn(M, P, F, U, 1, d, L[0].q % 83, 0.5); L.forEach((a, i) => go(E, a, at(i < 4 ? (i >> 1) * 1.7 + 0.05 : 3, i < 4 ? (i % 2 ? 0.36 : -0.36) : 0), t, v, i < 4 ? 'тащит котёл с огнём' : 'читает заклятие над котлом', i < 4 ? { arm: i % 2 ? [0.2, 1.5] : [1.5, 0.2], armK: 1, yaw: 0 } : { arm: [2, 2], armK: 1 })); } },
      { who: [3, 2], len: 4, f: (E, L, at, t, v) => { const a = go(E, L[1], at(0, 0), t, v, 'рвётся с цепи', { bite: 0.5 + 0.5 * sin(t * 5) }), b = go(E, L[0], at(2.2, 0), t, v, 'ведёт цербера', { arm: [1.2, 1.2], armK: 1, pitch: -0.12 }); if (V.dist(a[0], E.eye) < 60) E.chain(V.mad(b[0], b[2], 0.3 * L[0].size), V.mad(a[0], a[2], 0.22 * L[1].size), 0.12, 0.9, 0.06); } }
    ],
    [ // Безмолвие: по шоссе бродит только зверьё
      { who: [0, 0, 0, 0], f: (E, L, at, t, v) => L.forEach((a, i) => go(E, a, at(i * 1.05, 0.28 * sin(i * 2.6)), t, v, 'трусит по шоссе за стаей', { pitch: 0.15 })) },
      { who: [1, 1], f: (E, L, at, t, v) => L.forEach((a, i) => go(E, a, at(i * 1.5, 0.15 * (i ? 1 : -1)), t, v, 'бредёт по пустому шоссе')) },
      { who: [2, 2, 2], f: (E, L, at, t, v) => L.forEach((a, i) => go(E, a, at(i * 1.2, 0.3 * sin(i * 3)), t, v, 'ползёт вдоль осевой')) }
    ],
    [ // Лукоречье: виды — по списку в js/peoples.js
      { who: [5, 5, 0], len: 5, f: (E, L, at, t, v) => { const [P, F, U] = pull(E, 'mcart', at, 2.6, 1.9); L.forEach((a, i) => { const q = go(E, a, at(i < 2 ? 0.5 : 4.2, i < 2 ? (i ? 0.26 : -0.26) : 0), t, v, i < 2 ? 'везёт игрушки на ярмарку' : 'присматривает за поклажей', i < 2 ? { arm: [-0.45, -0.45], armK: 1, pitch: 0.2 } : null); if (i < 2) E.line(V.mad(q[0], q[2], 0.2 * a.size), V.mad(V.mad(V.mad(P, F, 1.1), U, 0.4), V.cross(U, F), i ? 0.3 : -0.3), 0.03, 0.03, 0.7, 0.6); }); } },
      { who: [16, 1, 1], len: 6, f: (E, L, at, t, v) => { go(E, L[0], at(0.6, 0), t, v, 'несёт тюки с караваном'); L.slice(1).forEach((a, i) => go(E, a, at(i ? 4 : -1.8, i ? 0.15 : 0), t, v, i ? 'подгоняет караван' : 'ведёт мамонта за собой', { arm: [i ? 1.3 + 0.3 * sin(t * 3) : -0.4, 0.2], armK: 1 })); } },
      { who: [8, 0, 0], f: (E, L, at, t, v) => file(E, L, at, t, v, 'обходит придорожные фонари', i => (i ? { arm: [0.9, 0.9], armK: 1 } : null), 1) },
      { who: [2, 2, 2, 2], f: (E, L, at, t, v) => file(E, L, at, t, v, 'идёт в дорожном дозоре', null, 0.95, 0.24) },
      { who: [3, 11, 3, 11], len: 6, f: (E, L, at, t, v) => L.forEach((a, i) => go(E, a, at((i >> 1) * 3 + (i % 2) * 1.35, i % 2 ? 0.1 : 0), t, v, i % 2 ? 'идёт в поводу' : 'ведёт коня к броду', i % 2 ? null : { arm: [0.2, -0.5], armK: 1 })) },
      { who: [4, 4, 4], f: (E, L, at, t, v) => file(E, L, at, t, v, 'идёт на певчий сход', i => ({ yaw: 0.2 * sin(t * 0.7 + i) }), 1.05) }
    ]
  ];
  // v — скорость, gap — сколько пути между обозами
  const PACE = [[0.62, 40], [0.6, 40], [0.7, 42], [0.42, 38], [0.55, 44], [0.7, 95], [0.62, 42]];
  Net.prototype.act = function (E, t) {
    if (this.lines.length) this.sail(E, t); const k = this.k, [v0, gap] = PACE[k]; if (!this.troops) { this.troops = []; const r = new Rng(hash(this.o.b.seed, 7100)); let c = 0; this.rings.forEach((ring, j) => { const n = Math.max(1, Math.floor(ring.len / gap)); if (ring.len < 26) return; for (let i = 0; i < n; i++) { const q = TROOP[k][c++ % TROOP[k].length]; this.troops.push({ ring, q, s: ring.len * i / n, v: v0, L: cast(k, hash(this.o.b.seed, 7200 + c), q.who) }); } }); }
    const eye = E.eye, R0 = this.R; for (const g of this.troops) {
      const s = g.s + t * g.v, r = g.ring, i = Math.floor(((s / r.step) % r.d.length + r.d.length) % r.d.length), d = r.d[i], y = r.y[i], dx = d[0] * y - eye[0], dy = d[1] * y - eye[1], dz = d[2] * y - eye[2]; if (dx * dx + dy * dy + dz * dz > 5600) continue; if (!E.see(V.mul(d, y), 75)) continue;
      const at = (b, side) => { const [e, h, f] = this.on(r, s - b), F = V.tangent(f, e); return [V.mul(side ? V.norm(V.mad(e, V.cross(F, e), side / R0)) : e, h + 0.02), F, e]; }; g.q.f(E, g.L, at, t, g.v); if (g.q.load) for (const a of g.L.slice(g.q.from || 0)) if (a.P) E.prop(g.q.load, V.mad(V.mad(a.P, a.up, 0.24 * a.size), a.F, 0.2 * a.size), a.size, a.F, a.up);
    }
  };
  KS.Roads = { TROOP, CREW, PACE, haven, cast };
})(typeof window !== 'undefined' ? window : globalThis);
