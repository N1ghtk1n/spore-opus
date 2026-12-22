// Как выглядят народы: сетки зданий, улиц, жителей и машин и их отрисовка. Логика жизни — в js/civ.js.
(function () {
  'use strict';
  const KS = window.KS, { V, M3, G, R, C, Civ, clamp, lerp, smooth, hash, hash01, Rng } = KS, T0 = KS.Town, UM = 0.3, TAU = 6.28318531;
  const MAX = 900, NEAR = 64, CROWD = 44, fade = (d, lim) => 1 - smooth(lim * 0.75, lim, d); // копий одной модели; дальность, с которой видно жителей; сколько их рисуется сразу
  const INST = [['iP', 4, MAX], ['iF', 4, MAX], ['iU', 4, MAX], ['iT', 4, MAX]];

  // Списки копий: один на модель, заполняется заново каждый кадр
  class Batch {
    constructor(builder) { this.m = G.mesh(builder.attrs(), null, { inst: INST }); this.a = [0, 1, 2, 3].map(() => new Float32Array(64 * 4)); this.n = 0; }
    add(p, s, f, u, light, t, own) {
      if (this.n >= MAX) return; const k = this.n++ * 4; if (k >= this.a[0].length) this.a = this.a.map(x => { const y = new Float32Array(x.length * 2); y.set(x); return y; }); const [P, F, U, T] = this.a;
      P[k] = p[0]; P[k + 1] = p[1]; P[k + 2] = p[2]; P[k + 3] = s; F[k] = f[0]; F[k + 1] = f[1]; F[k + 2] = f[2]; U[k] = u[0]; U[k + 1] = u[1]; U[k + 2] = u[2]; U[k + 3] = light; T[k] = t[0]; T[k + 1] = t[1]; T[k + 2] = t[2]; T[k + 3] = own ? 1 : 0;
    }
    draw(vals) { if (this.n) R.add('town', this.m, vals, 'off', 'tw', this.n, this.a.map(x => x.subarray(0, this.n * 4))); this.n = 0; }
    free() { this.m.free(); }
  }
  // плоские копии: тени, огни, дым
  class Quads {
    constructor(attrs, names, max, idx) { this.m = G.mesh(attrs, idx, { inst: names.map(n => [n, 4, max]) }); this.a = names.map(() => new Float32Array(max * 4)); this.n = 0; this.max = max; }
    add(...v) { if (this.n >= this.max) return; const k = this.n++ * 4; v.forEach((x, i) => { const a = this.a[i]; a[k] = x[0]; a[k + 1] = x[1]; a[k + 2] = x[2]; a[k + 3] = x[3]; }); }
    draw(prog, vals, blend) { if (this.n) R.add(prog, this.m, vals, blend, 't', this.n, this.a.map(x => x.subarray(0, this.n * 4))); this.n = 0; }
    free() { this.m.free(); }
  }

  // --- улицы: ленты, которые шейдер сам укладывает на рельеф
  function pave(civ, t) {
    const P = [], A = [], put = (d, u, v, k, w) => { P.push(...d); A.push(u, v, k, w); }, e = t ? t.era : civ.n.era, R0 = civ.R;
    // точки пути -> лента; at(i, поперёк) — направление на планете
    const strip = (at, L, w, kind, mark) => { const n = Math.max(1, Math.ceil(w / 0.85)); for (let i = 0; i + 1 < L.length; i++) for (let j = 0; j < n; j++) { const u0 = j / n * 2 - 1, u1 = (j + 1) / n * 2 - 1, q = [[i, u0], [i + 1, u0], [i + 1, u1], [i, u0], [i + 1, u1], [i, u1]]; for (const [a, u] of q) put(at(a, u * w / 2), u, L[a], kind, mark ? -w : w); } };
    const flat = (pts, w, kind, ext) => { // путь в плоскости города
      const S = [], L = []; let s = 0; for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / 0.8)); for (let k = i ? 1 : 0; k <= n; k++) { S.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]); L.push(s + l * k / n); } s += l; }
      const N = S.map((p, i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], loop = Math.hypot(S[0][0] - S[S.length - 1][0], S[0][1] - S[S.length - 1][1]) < 0.01, x = loop && i === 0 ? S[S.length - 2] : a, y = loop && i === S.length - 1 ? S[1] : b, l = Math.hypot(y[0] - x[0], y[1] - x[1]) || 1; return [-(y[1] - x[1]) / l, (y[0] - x[0]) / l]; });
      if (ext) for (const [i, j, g] of [[0, 1, -1], [S.length - 1, S.length - 2, 1]]) { const l = Math.hypot(S[i][0] - S[j][0], S[i][1] - S[j][1]) || 1; S[i] = [S[i][0] + (S[i][0] - S[j][0]) / l * ext, S[i][1] + (S[i][1] - S[j][1]) / l * ext]; }
      strip((i, u) => t.at(S[i][0] + N[i][0] * u, S[i][1] + N[i][1] * u), L, w, kind);
    };
    const globe = (pts, w, kind, off) => { const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + V.dist(pts[i], pts[i - 1]) * R0); strip((i, u) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = pts[i], s = V.cross(d, V.tangent(V.sub(b, a), d)); return V.norm(V.mad(d, s, (u + (off || 0)) / R0)); }, L, w, kind, true); };
    if (!t) { for (const q of civ.roads || []) globe(q.pts, q.w, q.kind); if (e === 3) for (const q of civ.roads || []) for (let i = 0; i + 1 < q.pts.length; i += 2) globe([q.pts[i], V.norm(V.lerp(q.pts[i], q.pts[i + 1], 0.7))], 0.09, 5); for (const q of civ.tracks || []) { globe(q.pts, 1.3, 6); for (const s of [0.3, -0.3]) globe(q.pts, 0.055, 8, s); } }
    else {
      const disc = q => { const n = Math.max(3, Math.ceil(q.r / 0.7)), m = 30; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const c = (a, b) => { const l = q.r * a / n, g = b / m * TAU; return [q.x + Math.sin(g) * l, q.z + Math.cos(g) * l]; }; for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { const p = c(a, b), x = p[0] - q.x, z = p[1] - q.z; P.push(...t.at(p[0], p[1])); A.push(q.kind === 0 ? a / n : clamp(x / q.r, -0.8, 0.8) * (q.kind === 1 && a === n ? 1.25 : 1), z, q.kind, q.r * 2); } } };
      for (const q of t.roads) if (q.walk) flat(q.pts, q.w + q.walk * 2, 4, q.walk); for (const q of t.discs) disc(q); for (const q of t.roads) if (!q.car) flat(q.pts, q.w, q.kind); for (const q of t.roads) if (q.car) flat(q.pts, q.w, q.kind, q.walk ? q.w * 0.3 : 0);
      if (e === 3) { // разметка и «зебры»
        const S = t.roads.filter(q => q.car); for (const q of S) { const [a, b] = [q.pts[0], q.pts[1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, X = []; for (const o of S) if (o !== q) { const [c, d] = [o.pts[0], o.pts[1]], D = ux * (d[1] - c[1]) - uz * (d[0] - c[0]); if (Math.abs(D) < 1e-3) continue; const s = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / D, px = a[0] + ux * s, pz = a[1] + uz * s; if (s > -0.1 && s < l + 0.1 && px > Math.min(c[0], d[0]) - 0.1 && px < Math.max(c[0], d[0]) + 0.1 && pz > Math.min(c[1], d[1]) - 0.1 && pz < Math.max(c[1], d[1]) + 0.1) X.push([s, o.w]); }
          for (let s = 0.3; s < l; s += 0.95) if (!X.some(x => Math.abs(x[0] - s) < x[1] / 2 + 1.5)) flat([[a[0] + ux * s, a[1] + uz * s], [a[0] + ux * (s + 0.5), a[1] + uz * (s + 0.5)]], 0.07, 5);
          for (const [s, w] of X) for (const g of [1, -1]) { const c = s + g * (w / 2 + 0.42); if (c < 0.3 || c > l - 0.3) continue; const n = Math.round(q.w / 0.3); for (let i = 0; i < n; i++) { const o = ((i + 0.5) / n - 0.5) * q.w, x = a[0] + ux * c - uz * o, z = a[1] + uz * c + ux * o; flat([[x - ux * 0.24, z - uz * 0.24], [x + ux * 0.24, z + uz * 0.24]], 0.14, 5); } } } }
    }
    return P.length ? G.mesh([['aP', 3, new Float32Array(P)], ['aC', 4, new Float32Array(A)]]) : null;
  }

  class Folk {
    // ground(направление) — земля или мост; beast(вид, состояние) рисует зверя
    constructor(civ, planet) { this.civ = civ; this.p = planet; this.b = {}; this.skin = []; this.sk = null; this.roads = []; this.seen = []; this.said = []; this.job = this.build(); this.done = false; this.frame = 0; }
    step() { if (this.done) return false; if (this.job.next().done) { this.done = true; this.job = null; } return true; }
    *build() {
      const c = this.civ, n = c.n; while (!c.ready) yield; const grid = []; for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) grid.push((i + a) / 7 * 2 - 1, 0, (j + b) / 7 * 2 - 1);
      const quad = [['aV', 1, new Float32Array([0, 1, 2, 2, 1, 3])]]; this.cast = new Quads([['aP', 3, new Float32Array(grid)]], ['iP', 'iF', 'iU'], 420); this.pool = new Quads(quad, ['iP', 'iT'], 260); this.glow = new Quads(quad, ['iP', 'iT'], 900); this.smoke = new Quads(quad, ['iP', 'iT'], 1300); yield;
      for (const t of c.towns) { this.roads.push([t, pave(c, t)]); yield; } if (c.links.length) this.roads.push([null, pave(c, null)]); yield;
      const kinds = [...new Set(c.towns.flatMap(t => t.b.map(b => b.k)))]; for (const k of kinds) { this.b[k] = new Batch(T0.build(T0.KIND, k, n)); yield; if (T0.SPIN[k]) { this.b['spin:' + k] = new Batch(T0.build(T0.SPIN, k, n)); yield; } }
      const wheels = new Set(c.cars.map(q => q.k).concat(c.boats.map(q => q.k), c.trains.flatMap(q => q.cars.map(x => x[0])), n.era === 3 ? ['jeep'] : [])); for (const k of wheels) if (T0.WHEELS[k]) { this.b['go:' + k] = new Batch(T0.build(T0.WHEELS, k, n)); yield; }
      const tools = new Set(['sack', 'log', 'basket', 'bucket', 'meat', 'hammer', 'ball', 'arrow', 'spear', 'halberd', 'rifle', 'torch']); for (const k in Civ.ACT) { const x = Civ.ACT[k].tool, y = Array.isArray(x) ? x[n.era] : x; if (y) tools.add(y); } for (const k of tools) { this.b['tool:' + k] = new Batch(T0.build(T0.TOOL, k, n)); yield; }
      // тело общее, одежда четырёх видов
      const g = C.folk(n.seed, n.body); for (const cell of [0.05, 0.12]) { const it = C.meshSteps(g, cell); let r; for (;;) { r = it.next(); if (r.done) break; yield; } this.sk = this.sk || r.value.sk; const set = []; for (let k = 0; k < 4; k++) { const d = T0.dress(r.value, n, k, c.pal); set.push(G.mesh(d.attrs, d.idx)); yield; } this.skin.push(set); }
    }
    free() { for (const k in this.b) this.b[k].free(); for (const s of this.skin) s.forEach(m => m.free()); for (const [, m] of this.roads) if (m) m.free(); for (const k of ['cast', 'pool', 'glow', 'smoke']) if (this[k]) this[k].free(); }

    ground(d) { const p = this.p; return Math.max(p.ground(d), p.sea_ ? p.sea_ + 0.32 : 0) + 0.035; } // верх дороги
    // сколько окон горит: вечером почти все, ночью единицы, под утро снова загораются
    windows(t) { const n = 1 - t.light, h = t.day, late = [0.85, 0.85, 0.88, 0.95][t.era]; return n < 0.05 ? 0 : n * (h > 0.5 && h < late ? 0.95 : h > 0.23 && h < 0.4 ? 0.6 : t.era === 3 ? 0.3 : 0.12); }

    put(k, ...v) { const b = this.b[k]; if (b) b.add(...v); } // модель могла ещё не собраться
    // vals — общие значения шейдеров планеты; o: {t, sun, sky, atm, foot, pull (доля подробностей), beast}
    roadsDraw(cam, vals) { const e = V.len(cam.eye); for (const [t, m] of this.roads) if (m && (!t || this.inView(cam, t, e))) R.add('road', m, vals, 'alpha', 't'); }
    inView(cam, t, el) { const R0 = this.civ.R, k = Math.acos(clamp(R.horizon(el, R0) / el, -1, 1)) + t.half / R0; if (Math.acos(clamp(V.dot(t.c, cam.eye) / el, -1, 1)) > k) return false; const to = V.sub(V.mul(t.c, R0), cam.eye); return V.dot(to, cam.fwd) > -t.half * 1.4; }
    draw(cam, vals, o) {
      const c = this.civ, eye = cam.eye, el = V.len(eye), t = o.t, B = this.b, R0 = c.R, high = el - R0, sun = o.sun; this.frame++; this.seen = []; this.said = []; if (!this.cast) return; const day = d => smooth(-0.12, 0.12, V.dot(d, sun)), F = cam.fwd, hide = (p, r) => (p[0] - eye[0]) * F[0] + (p[1] - eye[1]) * F[1] + (p[2] - eye[2]) * F[2] < -r;
      const puff = (p, s, kind, n, q) => { for (let i = 0; i < n; i++) this.smoke.add([p[0], p[1], p[2], s], [hash01(q, i * 3), hash01(q, i * 3 + 1), hash01(q, i * 3 + 2), kind]); };
      for (const T of c.towns) {
        if (!T.ready || !this.inView(cam, T, el)) continue; T.light = day(T.c); T.day = T.hour(sun); const night = 1 - T.light, win = this.windows(T);
        for (const b of T.b) { const batch = B[b.k]; if (!batch) continue; if (!b.dir) { b.dir = T.at(b.x, b.z); b.F = T.vec(b.fx, b.fz, b.dir); b.big = Math.max(b.w, b.d, b.h); } if (b.map !== this.p.map) { b.map = this.p.map; b.p = V.mul(b.dir, this.p.ground(b.dir)); }
          const d = V.dist(b.p, eye); const lim = b.big * 105, z = fade(d, lim); if (d >= lim || d > 7 && hide(b.p, b.big)) continue; batch.add(b.dir, b.s * z, b.F, b.dir, win && clamp(win * (0.62 + 0.55 * b.q), 0.02, 1), b.tint, !b.soft && b.k !== 'field'); if (T.light > 0.03 && d < 130 && b.h > 0.5 && b.k !== 'field' && b.k !== 'fire') this.cast.add([...b.dir, b.w / 2 * (b.k === 'tree' ? 0.8 : 0.94)], [...b.F, b.d / 2 * (b.k === 'tree' ? 0.8 : 0.94)], [b.h * (b.k === 'tree' ? 0.95 : 0.88), 0.5 * o.pull * z * fade(d, 130), 0, 0]);
          if (T0.SPIN[b.k]) { const H = T0.KIND[b.k].hub, a = t * (b.k === 'mill' ? 0.55 : 1.1) + b.q * 6, rt = V.cross(b.dir, b.F), up = V.add(V.mul(b.dir, Math.cos(a)), V.mul(rt, Math.sin(a))); this.put('spin:' + b.k, V.mad(V.mad(b.p, b.dir, H[1] * b.s * z), b.F, H[2] * b.s * z), b.s * z, b.F, up, 0, b.tint); }
        }
        // огни и дым
        const Lp = V.dist(V.mul(T.c, R0), eye); if (night > 0.04) for (const l of T.lamps) { if (!l.p || l.map !== this.p.map) { const d = T.at(l.x, l.z); l.map = this.p.map; l.g = V.mul(d, this.p.ground(d) + 0.05); l.p = V.mad(l.g, d, l.h); } const d = V.dist(l.p, eye); if (d > 7 && hide(l.p, 2)) continue; const f = T.era < 2 ? 0.85 + 0.15 * Math.sin(t * 9 + l.x * 7) : 1, k = night * f, cl = T.era < 2 ? [1, 0.5, 0.16] : T.era === 2 ? [1, 0.68, 0.32] : [1, 0.86, 0.62]; this.glow.add([...l.p, 0.55 + d * 0.012], [...V.mul(cl, k * 0.8), 0.7]); if (d < 90) this.pool.add([...l.g, T.era === 3 ? 2.6 : 2], [...V.mul(cl, k * 0.2 * fade(d, 90)), -1]); }
        if (night > 0.04 && Lp > 60) for (const b of T.b) if (b.big > 1.7 && !b.soft && b.p && b.q < win + 0.2) this.glow.add([...V.mad(b.p, b.dir, Math.min(b.h * 0.6, 4)), 0.4 + Lp * 0.007], [...V.mul([1, 0.66, 0.3], night * 0.55 * smooth(60, 95, Lp)), 0.3]); // город виден издалека
        for (const f of T.fires) { const d = T.at(f.x, f.z), p = V.mul(d, this.p.ground(d) + 0.1), q = V.dist(p, eye), k = 0.85 + 0.15 * Math.sin(t * 11) * Math.sin(t * 7.3); if (q < 230) { const z = fade(q, 230); puff(p, 1.05 * z, 1, 26, T.seed); puff(p, 0.75 * z, 4, 9, T.seed + 1); puff(V.mad(p, d, 0.5), 0.9 * z, 0, 9, T.seed + 2); } this.glow.add([...V.mad(p, d, 0.35), (1.6 + 1.7 * night) * k + q * 0.008], [...V.mul([1, 0.42, 0.1], (0.18 + 0.6 * night) * k), 0.2]); this.pool.add([...p, 5.2], [...V.mul([1, 0.45, 0.14], night * 0.42 * k), -1]); }
        if (Lp < 280) T.smokes.forEach((s, i) => { const work = s.big ? 1 : T.day > 0.68 && T.day < 0.95 || T.day > 0.24 && T.day < 0.34 ? 1 : (i % 4 === 0 ? 1 : 0); if (!work) return; const d = T.at(s.x, s.z); puff(V.mul(d, this.p.ground(d) + s.h), (s.big ? 1.5 : 0.8) * fade(Lp, 280), s.big && T.era === 2 ? 2 : 0, s.big ? 13 : 7, hash(T.seed, 60 + i)); });
        if (Lp < 130) for (const b of T.b) if (b.k === 'fountain' && b.p) puff(V.mad(b.p, b.dir, 0.85), 0.75 * fade(Lp, 130), 3, 34, T.seed + 9);
      }
      this.cars(cam, o, hide, puff, day); if (high < NEAR + 12) this.people(cam, o, hide, day);
      const V0 = { ...vals, uRight: cam.right, uUp: cam.up, uTime: t % 3000 }; this.roadsDraw(cam, V0); this.cast.draw('cast', V0, 'alpha'); this.pool.draw('lights', V0, 'add'); for (const k in B) B[k].draw(V0); this.V0 = V0;
    }
    // дым и сияние — после всех твёрдых предметов
    after() { if (!this.V0) return; this.smoke.draw('smoke', this.V0, 'pre'); this.glow.draw('lights', this.V0, 'add'); this.V0 = null; }

    // --- машины, поезда, лодки
    cars(cam, o, hide, puff, day) {
      const c = this.civ, eye = cam.eye, B = this.b, R0 = c.R, hz = R.horizon(V.len(eye), R0), UP = (d, f, l) => { const a = V.norm(V.mad(d, f, l / R0)), b = V.norm(V.mad(d, f, -l / R0)), pa = V.mul(a, this.ground(a)), pb = V.mul(b, this.ground(b)), F = V.norm(V.sub(pa, pb)); return { F, U: V.norm(V.cross(F, V.cross(d, F))), p: V.mul(V.add(pa, pb), 0.5) }; };
      const lamps = (p, F, U, l, w, d, back) => { const n = 1 - day(d); if (n < 0.05) return; const rt = V.cross(U, F); for (const s of [1, -1]) { this.glow.add([...V.mad(V.mad(V.mad(p, F, l / 2 + 0.03), U, 0.27), rt, s * w * 0.33), 0.26], [...V.mul([1, 0.92, 0.75], n * 0.8), 0.9]); if (back) this.glow.add([...V.mad(V.mad(V.mad(p, F, -l / 2 - 0.03), U, 0.27), rt, s * w * 0.33), 0.16], [...V.mul([1, 0.06, 0.03], n * 0.7), 0.6]); } this.pool.add([...V.mad(p, F, l / 2 + 1.1), 1.25], [...V.mul([1, 0.9, 0.7], n * 0.22), -1]); };
      const shade = (d, f, w, l, h) => this.cast.add([...d, w / 2], [...f, l / 2], [h, 0.5 * o.pull, 0, 0]);
      for (const q of c.cars) {
        const d0 = V.dist(V.mul(q.d, R0), eye); const zf = fade(d0, 190); if (d0 > 189 || V.dot(q.d, eye) < hz || hide(V.mul(q.d, R0), 4)) continue; const beast = q.beast && c.beast(), { p, F, U } = UP(q.d, q.f, q.len * 0.4), K = T0.WHEELS[q.k]; let seat = null;
        if (beast) { const z = UM * c.beastSize(beast) * zf, gap = q.k === 'rider' ? 0 : q.len / 2 + beast.st.length * z * 0.5 + 0.1, d = V.norm(V.mad(q.d, q.f, gap / R0)), gp = V.mul(d, this.ground(d)), sk = o.beast(beast, { dir: d, pos: gp, fwd: q.f, size: z, phase: q.phase, gait: q.gait, run: q.run, q: q.q, far: d0 }); if (q.k === 'rider' && sk) seat = V.mad(gp, d, (sk.S[sk.root][1] + sk.r[sk.root] * 0.8) * z); shade(d, q.f, 0.35, beast.st.length * z * 0.8, beast.st.height * z * 0.7); }
        if (B['go:' + q.k]) { this.put('go:' + q.k, p, zf, F, U, day(q.d) < 0.5 ? 1 : 0, q.tint, true); shade(q.d, q.f, K.w, K.l * 0.95, 0.55); if (!beast && q.k !== 'cart') lamps(p, F, U, K.l, K.w, q.d, c.n.era === 3); if (K.seat) seat = V.mad(V.mad(V.mad(p, U, K.seat[1]), F, K.seat[2]), U, 0); if (K.funnel && d0 < 110) puff(V.mad(V.mad(p, U, K.funnel[1]), F, K.funnel[2]), 0.5 * fade(d0, 110), 0, 6, q.q); }
        if (q.drive && seat && d0 < 60) this.rider(cam, o, q, seat, F, U, q.beast === 2); if (q.walk && d0 < 60) { const rt = V.cross(q.d, q.f), d = V.norm(V.mad(V.mad(q.d, q.f, 1 / R0), rt, 0.55 / R0)); this.rider(cam, o, q, V.mul(d, this.ground(d)), q.f, d, false, q.v); }
      }
      for (const t of c.trains) for (let i = 0; i < t.cars.length; i++) { const [k, off] = t.cars[i], s = t.s + 5 - off; if (s < 0.6 || s > t.L.len - 0.6) continue; const a = c.along(t.L, s), P = V.mul(a.d, R0); const dp = V.dist(P, eye), zf = fade(dp, 280); if (dp > 279 || V.dot(a.d, eye) < hz || hide(P, 5)) continue; const { p, F, U } = UP(a.d, a.f, 0.9), q = V.mad(p, U, 0.07), K = T0.WHEELS[k]; this.put('go:' + k, q, zf, F, U, day(a.d) < 0.5 ? 1 : 0, t.tint[i], true); shade(a.d, a.f, K.w, K.l * 0.95, 1.1); if (K.funnel) { puff(V.mad(V.mad(q, U, K.funnel[1] + 0.06), F, K.funnel[2]), 1.25 * zf, 2, 22, 77 + i); lamps(q, F, U, K.l, 0.5, a.d); } }
      const sea = this.p.sea_; if (sea) for (const b of c.boats) { const T = b.t, x = b.x + Math.sin(b.a) * b.rad, z = b.z + Math.cos(b.a) * b.rad, d = T.at(x, z), w = V.mul(d, R0), y = sea + KS.wave(w, o.t) * R.WAVE * 0.7, p = V.mul(d, y); const dp = V.dist(p, eye), zf = fade(dp, 250); if (dp > 249 || V.dot(d, eye) < hz || hide(p, 6)) continue; const f = T.vec(Math.cos(b.a) * b.way, -Math.sin(b.a) * b.way, d), rt = V.cross(d, f), U = V.norm(V.add(d, V.add(V.mul(rt, Math.sin(o.t * 0.9 + b.x) * 0.05), V.mul(f, Math.sin(o.t * 0.7 + b.z) * 0.035)))), K = T0.WHEELS[b.k]; this.put('go:' + b.k, p, zf, f, U, day(d) < 0.5 ? 1 : 0, b.tint, true); if (K.funnel) puff(V.mad(V.mad(p, U, K.funnel[1]), f, K.funnel[2]), 1.3 * zf, 2, 16, b.q); if (day(d) < 0.6) this.glow.add([...V.mad(p, U, 1), 0.8 + V.dist(p, eye) * 0.01], [0.7, 0.5, 0.25, 0.5]); if (K.seat && dp < 60) this.rider(cam, o, b, V.mad(V.mad(p, U, K.seat[1]), f, K.seat[2]), f, U, false); }
      for (const T of c.towns) { const L = T.trips.filter(q => q.car).map(q => q.car); if (!L.length && T.parked) L.push(T.parked); for (const q of L) { const d = T.at(q.x, q.z), f = T.vec(Math.sin(q.h), Math.cos(q.h), d), { p, F, U } = UP(d, f, 0.5); q.p = p; q.F = F; q.U = U; const dp = V.dist(p, eye); if (dp > 189 || hide(p, 3)) continue; this.put('go:jeep', p, fade(dp, 190), F, U, day(d) < 0.5 ? 1 : 0, [1, 1, 1], true); shade(d, f, 0.7, 1.3, 0.6); if (q.v > 0.1) lamps(p, F, U, 1.35, 0.7, d, true); } }
    }
    // возница, всадник, лодочник: сидит и держит поводья
    rider(cam, o, q, pos, F, U, wide, walk) {
      if (!this.skin.length) return; const w = q.who || (q.who = { bones: new Float32Array(C.RULE.bones * 12), kind: q.kind || 0, size: 0.95 + hash01(q.q, 4) * 0.12, dye: this.civ.pal.cloth[q.q % 4], tone: 0.88 + hash01(q.q, 5) * 0.25, ph: 0 }), s = UM * w.size * Math.max(0.02, fade(V.dist(pos, cam.eye), 60)), vm = (walk || 0) / (UM * w.size); w.ph = (w.ph + vm * o.dt / 0.8) % 1000;
      C.pose(this.sk, walk === undefined ? { t: o.t + q.q % 40, sit: 1, arm: [0.95 + 0.06 * Math.sin(o.t * 2), 0.95], armK: 1, yaw: Math.sin(o.t * 0.4 + q.q) * 0.3 } : { t: o.t, phase: w.ph, gait: clamp(vm / 0.8, 0, 1), run: 0, yaw: 0.2 }, w.bones);
      const p = walk === undefined ? V.mad(pos, U, -this.sk.reach * s * 0.45) : pos, near = V.dist(p, cam.eye) < 13; R.creature(cam, (near ? this.skin[0] : this.skin[1] || this.skin[0])[w.kind], w.bones, R.shipMatrix({ up: U, fwd: F, pos: p, size: s }), V.norm(pos), o.sun, o.sky, o.atm, false, w.dye, w.tone);
    }

    // --- жители
    people(cam, o, hide, day) {
      if (this.skin.length < 1 || !this.skin[0][3]) return; const c = this.civ, eye = cam.eye, L = [], P = this.p;
      for (const T of c.towns) if (T.awake) for (const a of T.agents) { if (a.hide) { a.out = 0; continue; } a.out = a.out === undefined ? 1 : Math.min(1, a.out + o.dt * 2.5); /* из двери выходят, а не возникают */ const d0 = V.dist(V.mul(a.dir, V.len(eye)), eye); if (d0 > NEAR) continue; let up = a.dir, fwd = T.vec(Math.sin(a.h), Math.cos(a.h), a.dir), pos; if (a.ride) { const q = a.ride, i = T.trips.find(x => x.car === q) ? T.trips.find(x => x.car === q).m.indexOf(a) : 0; if (!q.p || i > 3) continue; const S = [[0.15, -0.08], [-0.15, -0.08], [0.15, -0.42], [-0.15, -0.42]][Math.max(0, i)]; up = q.U; fwd = q.F; pos = V.mad(V.mad(V.mad(q.p, q.U, 0.3 - this.sk.reach * UM * a.size * 0.45), q.F, S[1]), V.cross(q.U, q.F), S[0]); }
          else { const on = T.get(a.x, a.z); let y = P.ground(a.dir) + (on === Civ.ROAD || on === Civ.WALK ? 0.035 : 0); if (a.act === 'train') y += 0.12; if (a.act === 'swing') y += 0.06; if (a.act === 'dance') y += Math.abs(Math.sin(o.t * 5 + a.q % 7)) * 0.05; if (P.sea_) y = Math.max(y, P.sea_ - 0.05); pos = V.mul(a.dir, y); if (a.swing) { pos = V.mad(V.mad(pos, fwd, a.swing * 0.7), up, Math.abs(a.swing) * 0.12); const s = Math.sin(a.swing * 0.8), k = Math.cos(a.swing * 0.8), f = fwd; fwd = V.add(V.mul(f, k), V.mul(up, s)); up = V.sub(V.mul(up, k), V.mul(f, s)); } }
          const d = V.dist(pos, eye); if (d > NEAR || hide(pos, 0.8)) continue; a.wp = pos; a.far = d; L.push([d, a, T, up, fwd]); }
      L.sort((x, y) => x[0] - y[0]); const edge = L.length > CROWD ? L[CROWD][0] : NEAR; if (L.length > CROWD) L.length = CROWD; // лишние в толпе сходят в ноль так же плавно, как дальние
      for (const [d, a, T, up, fwd] of L) {
        const zf = (1 - smooth(edge * 0.8, edge, d)) * smooth(0, 1, a.out), s = UM * a.size * Math.max(0.02, zf), near = d < 11; if (!a.bones) a.bones = new Float32Array(C.RULE.bones * 12); if (d < 17 || !a.posed || (this.frame + a.id) % 3 === 0) { a.posed = true; const rt = V.cross(up, fwd), pos = a.wp; C.pose(this.sk, { phase: a.phase, gait: a.gait, run: a.run, yaw: a.yaw, pitch: a.pitch, graze: a.graze, bite: a.bite, dead: 0, sit: a.sit, arm: a.arm, armK: a.armK, t: o.t + a.q % 97, ground: near && !a.ride && !a.swing && a.act !== 'train' ? (x, z) => { const q = V.add(pos, V.add(V.mul(rt, x * s), V.mul(fwd, z * s))), l = V.len(q), n = V.mul(q, 1 / l); return (P.ground(n) - V.dot(q, n)) / s; } : undefined }, a.bones); }
        R.creature(cam, (d < 15 ? this.skin[0] : this.skin[1] || this.skin[0])[a.kind], a.bones, R.shipMatrix({ up, fwd, pos: a.wp, size: s }), a.dir, o.sun, o.sky, o.atm, false, a.dye, a.tone); this.seen.push(a); if (!a.ride) this.cast.add([...a.dir, 0.075], [...V.tangent(fwd, a.dir), 0.06], [0.5 * a.size * (1 - a.sit * 0.35), 0.55 * o.pull * zf, 0, 0]);
        if (a.tool && d < 50) this.tool(a, up, fwd, s, day, d); if (a.flashT && o.t - a.flashT < 0.14) this.glow.add([...V.mad(V.mad(a.wp, up, 0.46), fwd, 0.15), 0.9], [0.9, 0.95, 1, 1]); if (a.act === 'talk' && a.speak && d < 20) this.said.push(a);
      }
      // летящие копья, стрелы и мячи
      for (const T of c.towns) if (T.awake) for (const q of T.shots) { const at = k => { const x = lerp(q.a[0], q.b[0], k), z = lerp(q.a[1], q.b[1], k), d = T.at(x, z); return V.mul(d, P.ground(d) + lerp(q.a[2], q.b[2], k) + q.arc * 4 * k * (1 - k)); }, k = clamp(q.p, 0, 1), p = at(k), d = V.dist(p, eye); if (d > 60) continue; if (q.k === 'shot') { if (k < 0.7) { const m = at(0.07); this.glow.add([...m, 0.55], [1, 0.75, 0.35, 1]); } continue; } const v = V.norm(V.sub(at(Math.min(1, k + 0.05)), at(Math.max(0, k - 0.05)))), n = V.norm(p), x = V.tangent(n, v), b = this.b['tool:' + q.k]; if (b) { if (q.k === 'spear') b.add(p, UM, x, v, 0, [1, 1, 1]); else b.add(p, UM, v, x, 0, q.k === 'ball' ? [1, 1, 1] : [1, 1, 1]); } }
    }
    // вещь в правой руке: место берётся у кости кисти
    tool(a, up, fwd, s, day, d) {
      const b = this.b['tool:' + a.tool], l = this.sk.limbs.find(q => q.k === 'arm'); if (!b || !l) return; if (a.throwT > 0.3 && a.town.era === 0 && a.act === 'throw' && a.cool < 0.1) return; const k = (l.base[0] + 2) * 12, B = a.bones, r = l.j[3], q = [0, 4, 8].map(i => B[k + i] * r[0] + B[k + i + 1] * r[1] + B[k + i + 2] * r[2] + B[k + i + 3]), rt = V.cross(up, fwd); let p = V.add(a.wp, V.add(V.add(V.mul(rt, q[0] * s), V.mul(up, q[1] * s)), V.mul(fwd, q[2] * s))), u = up, f = fwd; const tilt = g => { u = V.add(V.mul(up, Math.cos(g)), V.mul(fwd, Math.sin(g))); f = V.sub(V.mul(fwd, Math.cos(g)), V.mul(up, Math.sin(g))); };
      if (['axe', 'hammer'].includes(a.tool) && !a.carry) tilt(1.75 - a.arm[0]); else if (a.tool === 'spear' && (a.act === 'throw' || a.act === 'stalk' || a.act === 'chase')) tilt(1.35); else if (['hoe', 'broom'].includes(a.tool)) tilt(0.25 + (a.arm[0] - 1) * 0.5); else if (a.tool === 'rifle' && (a.act === 'guard' || a.path)) tilt(-1.1); else if (['drum', 'log', 'meat', 'sack', 'camera', 'book', 'paper', 'ball'].includes(a.tool)) { if (a.tool !== 'camera') p = V.mad(p, rt, -q[0] * s); if (a.tool === 'sack' || a.tool === 'log') p = V.mad(V.mad(p, up, 0.04), fwd, -0.02); }
      b.add(p, s, f, u, 0, a.dye); if (a.tool === 'torch') { const n = 1 - day(a.dir), h = V.mad(p, u, 0.46 * s); this.glow.add([...h, 0.6 + 0.5 * n], [...V.mul([1, 0.5, 0.15], 0.3 + 0.6 * n), 0.5]); if (n > 0.05) this.pool.add([...V.mad(a.wp, a.dir, 0.05), 2.6], [...V.mul([1, 0.5, 0.18], n * 0.32), -1]); }
    }
  }
  KS.Folk = Folk;
})();
