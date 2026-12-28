/* Дальние пути: порты и корабли, железные дороги через полпланеты, тракты, самолёты и дирижабли.
   Сначала планета снимается сеткой высот, по ней ищутся берега, водные и сухие пути. Корабли и самолёты едут по расписанию:
   место каждого — функция времени, все идут по одному кольцу друг за другом, поэтому встретиться не могут, а в памяти лежит только кольцо. */
(root => {
  const KS = root.KS, { V, U, Rng, hash, clamp, lerp, smooth } = KS, { Civ, LOOP } = KS.Civ, { WHEELS } = KS.Town, TAU = 6.28318531;
  // --- сетка: шесть граней куба по N×N клеток; соседи считаются один раз на всю игру
  const N = 64, CN = N * N * 6, BEND = 6; let _grid = null; // BEND — самый крутой поворот рельсов между городами
  const cellOf = d => { const a = Math.abs(d[0]), b = Math.abs(d[1]), c = Math.abs(d[2]); let f, m, u, v; if (a >= b && a >= c) { f = d[0] > 0 ? 0 : 1; m = a; u = d[1]; v = d[2]; } else if (b >= c) { f = d[1] > 0 ? 2 : 3; m = b; u = d[0]; v = d[2]; } else { f = d[2] > 0 ? 4 : 5; m = c; u = d[0]; v = d[1]; } const i = clamp(Math.floor((Math.atan(u / m) / 0.78539816 + 1) * N / 2), 0, N - 1), j = clamp(Math.floor((Math.atan(v / m) / 0.78539816 + 1) * N / 2), 0, N - 1); return f * N * N + j * N + i; };
  const dirOf = (f, i, j) => { const u = Math.tan(((i + 0.5) / N * 2 - 1) * 0.78539816), v = Math.tan(((j + 0.5) / N * 2 - 1) * 0.78539816), s = f % 2 ? -1 : 1; return V.norm(f < 2 ? [s, u, v] : f < 4 ? [u, s, v] : [u, v, s]); };
  const grid = () => { if (!_grid) for (const _ of prep()); return _grid; };
  function* prep() { // по кусочкам, чтобы первая планета с дорогами не дёргала кадр
    if (_grid) return; const d = [], nb = new Int32Array(CN * 8), l = new Float32Array(CN * 8); for (let f = 0; f < 6; f++) { for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) d.push(dirOf(f, i, j)); yield; }
    const D = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]; for (let k = 0; k < CN; k++) { const i = k % N, j = Math.floor(k / N) % N, f = Math.floor(k / N / N), p = d[k]; for (let q = 0; q < 8; q++) { const x = i + D[q][0], y = j + D[q][1], m = nb[k * 8 + q] = x >= 0 && y >= 0 && x < N && y < N ? k + D[q][1] * N + D[q][0] : cellOf(dirOf(f, x, y)); l[k * 8 + q] = V.dist(p, d[m]); } if (k % 1024 === 1023) yield; }
    _grid = _grid || { d, nb, l };
  }
  // кратчайший путь по клеткам; cost(k) — цена клетки, 0 — нельзя
  let _work = null;
  function seek(a, b, cost, limit) {
    const { d, nb } = grid(), W = _work || (_work = { g: new Float32Array(CN), from: new Int32Array(CN), seen: new Int32Array(CN), done: new Int32Array(CN), st: 0 }), st = ++W.st, H = [], B = d[b], h = k => V.dist(d[k], B);
    const push = (k, f) => { let i = H.length; H.push([f, k]); while (i) { const p = i - 1 >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } }, pop = () => { const o = H[0], l = H.pop(); if (H.length) { H[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[i][0] <= H[c][0]) break; [H[c], H[i]] = [H[i], H[c]]; i = c; } } return o; };
    W.g[a] = 0; W.seen[a] = st; W.from[a] = -1; push(a, h(a)); while (H.length) { const [f, k] = pop(); if (f > (limit || 1e9)) return null; if (k === b) { const o = []; for (let q = b; q >= 0; q = W.from[q]) o.push(q); return { cells: o.reverse(), cost: W.g[b] }; } if (W.done[k] === st) continue; W.done[k] = st; for (let q = 0; q < 8; q++) { const n = nb[k * 8 + q]; if (W.done[n] === st) continue; const c = cost(n, k); if (!c && n !== b) continue; const w = W.g[k] + V.dist(d[k], d[n]) * (c || 1); if (W.seen[n] === st && W.g[n] <= w) continue; W.seen[n] = st; W.g[n] = w; W.from[n] = k; push(n, w + h(n)); } } return null;
  }
  // Путь для рельсов: ищем не только клетку, но и откуда в неё въехали. За клетку можно повернуть не больше чем на полчетверти,
  // поэтому линия не складывается вдвое ни у города, ни посреди степи. fa — куда смотрит выезд, fb — куда смотрит въезд
  let _track = null;
  function* seekTrack(a, fa, b, fb, cost, limit) {
    const { d, nb } = grid(), n = CN * 8 + 1, W = _track || (_track = { g: new Float32Array(n), from: new Int32Array(n), seen: new Int32Array(n), done: new Int32Array(n), st: 0 }), st = ++W.st, H = [], B = d[b], S0 = CN * 8, TURN = 0.6; let c = 0;
    const push = (k, f) => { let i = H.length; H.push([f, k]); while (i) { const p = i - 1 >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } }, pop = () => { const o = H[0], l = H.pop(); if (H.length) { H[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[i][0] <= H[c][0]) break; [H[c], H[i]] = [H[i], H[c]]; i = c; } } return o; };
    W.g[S0] = 0; W.seen[S0] = st; W.from[S0] = -1; push(S0, 0); const cell = s => s === S0 ? a : s >> 3;
    while (H.length) {
      const [f, s] = pop(); if (f > limit) return null; if (W.done[s] === st) continue; W.done[s] = st; const k = cell(s), P = d[k], p = W.from[s], F = p < 0 ? fa : V.norm(V.sub(P, d[cell(p)])); if (k === b && V.dot(F, fb) > TURN) { const o = []; for (let q = s; q >= 0; q = W.from[q]) o.push(cell(q)); return { cells: o.reverse(), cost: W.g[s] }; }
      if (++c % 1500 === 0) yield; for (let q = 0; q < 8; q++) { const m = nb[k * 8 + q], z = m * 8 + q; if (W.done[z] === st) continue; const x = V.sub(d[m], P), l = V.len(x), t = V.dot(x, F) / l; if (t < TURN) continue; const u = cost(m, k); if (!u && m !== b) continue; const w = W.g[s] + l * ((u || 1) + (1 - t) * 1.6); if (W.seen[z] === st && W.g[z] <= w) continue; W.seen[z] = st; W.g[z] = w; W.from[z] = s; push(z, w + V.dist(d[m], B)); } } return null;
  }
  // Рельс не гнётся круче радиуса r: где излом острее, вершина отходит внутрь, а соседи — наружу, и шпилька раскрывается в дугу.
  // Концы и направления в них (f0, f1) держатся; точки каждые десять шагов встают на равных расстояниях l. ok(d) — можно ли там быть
  const steer = (p, f0, f1, R, l, r, n, ok) => {
    for (let k = 0; k < n; k++) {
      p = spread(p, R, l); const m = p.length; if (m < 6) return p; const q = V.dist(p[0], p[1]) * R, lim = q * q / 2 / r / R; p[1] = step(p[0], f0, q, R); p[m - 2] = step(p[m - 1], f1, -q, R);
      const go = (i, v, w) => { if (i < 2 || i > m - 3) return; const d = V.norm(V.mad(p[i], v, w)); if (!ok || ok(d) || !ok(p[i])) p[i] = d; };
      for (let j = 0; j < 10; j++) for (let e = 0; e + 2 < m; e++) { const i = j % 2 ? m - 2 - e : e + 1, v = V.sub(V.lerp(p[i - 1], p[i + 1], 0.5), p[i]), s = V.len(v); if (s <= lim) continue; const w = 1 - lim / s; go(i, v, w * 0.5); go(i - 1, v, -w * 0.35); go(i + 1, v, -w * 0.35); }
    } return p;
  };
  // самый крутой поворот линии: радиус в единицах мира
  const tight = (p, R) => { let r = 1e9; for (let i = 1; i + 1 < p.length; i++) { const u = V.sub(p[i], p[i - 1]), v = V.sub(p[i + 1], p[i]), a = V.len(u), b = V.len(v); if (a * R < 0.05 || b * R < 0.05) continue; const t = Math.acos(clamp(V.dot(u, v) / a / b, -1, 1)); if (t > 1e-4) r = Math.min(r, (a + b) * R / 2 / t); } return r; };
  // не подходит ли линия слишком близко к самой себе: первые n точек сверяются со всеми, кроме соседних по ходу
  const crowd = (p, R, n) => { for (let i = 0; i < n; i += 2) for (let j = i + 10; j < p.length; j += j < n ? 2 : 1) { const l = V.dist(p[i], p[j]) * R; if (l < (j < n ? 4.2 : 2.6) && !(j >= n && (i < 14 || i > n - 14))) return true; else if (l > 12) j += Math.floor((l - 8) / 1.3 / 2) * 2; } return false; };
  const length = (p, R) => { let l = 0; for (let i = 1; i < p.length; i++) l += V.dist(p[i], p[i - 1]) * R; return l; };
  const spread = (p, R, step) => { const L = KS.Traffic.poly(p, R), n = Math.max(2, Math.round(L.len / step)), o = []; for (let i = 0; i <= n; i++) o.push(V.norm(KS.Traffic.at(L, L.len * i / n))); return o; };
  // сгладить линию, концы и пометка keep на месте; ok(d) — можно ли там быть
  const relax = (p, n, ok, head, tail) => { for (let k = 0; k < n; k++) { const q = p.slice(); for (let i = Math.max(1, head || 0); i + 1 < p.length - (tail || 0); i++) { const m = V.norm(V.add(V.mul(p[i], 0.4), V.mul(V.add(p[i - 1], p[i + 1]), 0.3))); if (!ok || ok(m) || !ok(p[i])) q[i] = m; } p = q; } return p; };
  const step = (d, f, l, R) => V.norm(V.mad(d, f, l / R));
  // дорога из точки p0 по направлению f0 в точку p1, куда приходят по f1
  const bend = (p0, f0, p1, f1, R, k) => { const l = V.dist(p0, p1), h = l * (k || 0.4), a = V.mad(p0, f0, h), b = V.mad(p1, f1, -h), n = Math.max(2, Math.ceil(l * R / 1.2)), o = []; for (let i = 0; i <= n; i++) { const t = i / n, m = 1 - t; o.push(V.norm(V.add(V.add(V.mul(p0, m * m * m), V.mul(a, 3 * m * m * t)), V.add(V.mul(b, 3 * m * t * t), V.mul(p1, t * t * t))))); } return o; };

  // --- кольцо с расписанием: узлы d (направление), h (высота), lim (предел скорости), stops: [{ i, dwell, t }]
  class Line {
    constructor(R, nodes, acc, o) {
      Object.assign(this, { R, acc }, o); const n = nodes.length, d = this.d = nodes.map(q => q.d), v = nodes.map(q => q.stop ? 0 : q.v); this.h = nodes.map(q => q.h || 0); this.stops = nodes.map((q, i) => q.stop ? { i, t: q.stop, dwell: q.dwell } : null); const ds = d.map((q, i) => Math.max(1e-3, V.dist(q, d[(i + 1) % n]) * R));
      for (let k = 0; k < 2; k++) { for (let i = 0; i < n; i++) { const j = (i + 1) % n; v[j] = Math.min(v[j], Math.sqrt(v[i] * v[i] + 2 * acc * ds[i])); } for (let i = n - 1; i >= 0; i--) { const j = (i + 1) % n; v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * acc * ds[i])); } }
      this.v = v; this.ds = ds; this.cum = new Float64Array(n + 1); this.in = new Float64Array(n + 1); this.out = new Float64Array(n + 1); let t = 0, s = 0; for (let i = 0; i <= n; i++) { this.cum[i] = s; this.in[i] = t; if (i < n && this.stops[i]) t += this.stops[i].dwell; this.out[i] = t; if (i < n) { t += ds[i] / Math.max(0.05, (v[i] + v[(i + 1) % n]) / 2); s += ds[i]; } } this.len = s; this.T = t; this.n = 1;
    }
    find(A, x) { let i = 0, j = A.length - 1; while (j - i > 1) { const m = i + j >> 1; if (A[m] <= x) i = m; else j = m; } return i; }
    wrap(t) { return ((t % this.T) + this.T) % this.T; }
    // путь, пройденный к моменту t, и у какой стоянки стоит
    at(t) { t = this.wrap(t); const i = this.find(this.in, t), n = this.d.length, q = this.stops[i]; if (t <= this.out[i]) return { s: this.cum[i], v: 0, stop: q, left: q ? this.out[i] - t : 0 }; const v0 = this.v[i], v1 = this.v[(i + 1) % n], T = this.in[i + 1] - this.out[i], u = t - this.out[i]; return { s: this.cum[i] + Math.min(this.ds[i], v0 * u + (v1 - v0) * u * u / (2 * T)), v: lerp(v0, v1, u / T), stop: null, left: 0 }; }
    pt(s) { s = ((s % this.len) + this.len) % this.len; const i = this.find(this.cum, s), j = (i + 1) % this.d.length, k = clamp((s - this.cum[i]) / this.ds[i], 0, 1); return { d: V.norm(V.lerp(this.d[i], this.d[j], k)), h: lerp(this.h[i], this.h[j], k) }; }
    // корабль k из n в момент t: середина, нос и крен берутся по точкам пути под носом и кормой
    pose(k, t, half) { const m = this.at(t + k * this.T / this.n), a = this.pt(m.s + half), b = this.pt(m.s - half), c = this.pt(m.s); return { ...m, d: c.d, h: (a.h + b.h) / 2, a, b }; }
    // сколько единиц пути можно выпустить, чтобы соседи не сблизились ближе gap
    crew(max, gap, r0) { const M = Math.min(900, Math.ceil(this.T)), P = []; for (let i = 0; i < M; i++) { const q = this.pt(this.at(i / M * this.T).s); P.push(V.mul(q.d, (r0 || this.R) + q.h)); } for (let n = max; n > 1; n--) { let ok = true; for (let k = 1; ok && k <= n / 2; k++) for (let i = 0; ok && i < M; i++) if (V.dist(P[i], P[(i + Math.round(k * M / n)) % M]) < gap) ok = false; if (ok) return this.n = n; } return this.n = 1; }
  }
  const era = (c, a) => a[c.n.era];

  Object.assign(Civ.prototype, {
    // съёмка планеты: высоты, вода, порты, дороги к малым местам, рельсы и тракты — до планировки городов
    *survey() {
      yield* prep(); const G = grid(), R = this.R, e = this.n.era, H = this.H = new Float32Array(CN), h = d => this.env.height(d); yield; for (let i = 0; i < CN; i++) { H[i] = h(G.d[i]); if (i % 1500 === 0) yield; }
      for (const [a, b] of this.links) { const A = this.towns[a], B = this.towns[b], z = A.T + (e ? 6 : 5.6), p = A.at(0, z), q = B.at(0, z), n = Math.max(2, Math.ceil(V.dist(p, q) * R / 1.2)), o = []; for (let i = 0; i <= n; i++) o.push(V.norm(V.lerp(p, q, i / n))); this.lay(o, era(this, [1.3, 1.8, 1.8, 2.3])); }
      for (const s of this.spurs) this.spur(s); yield; yield* this.ports(); yield; if (e > 1) yield* this.rails(); else yield* this.tract(); yield; yield* this.sea(); if (e === 3) yield* this.flights(); this.H = null;
    },
    spur(s) { const { a, g, b } = s, x = a.exit(g), y = b.exit(0), p0 = a.at(x.x, x.z), p1 = b.at(y.x, y.z); s.w = era(this, [1.3, 1.8, 1.8, 1.5]); s.kind = era(this, [0, a.kind ? 0 : 1, 2, 3]); s.pts = bend(p0, a.vec(x.fx, x.fz, p0), p1, b.vec(-y.fx, -y.fz, p1), this.R); this.lay(s.pts, s.w); },

    // --- порты: самое большое море, пологие берега, сначала там, куда можно провести дорогу
    *ports() {
      const G = grid(), H = this.H, R = this.R, e = this.n.era, h = d => this.env.height(d), nav = this.nav = new Uint8Array(CN), lab = new Int32Array(CN); this.havens = [];
      for (let k = 0; k < CN; k++) { let ok = H[k] < -1.1; for (let q = 0; ok && q < 8; q++) if (H[G.nb[k * 8 + q]] > -0.5) ok = false; nav[k] = ok ? 1 : 0; } yield;
      let best = 0, big = 0, id = 0; for (let k = 0; k < CN; k++) if (nav[k] && !lab[k]) { const st = [k]; lab[k] = ++id; let c = 0; while (st.length) { const q = st.pop(); c++; for (let i = 0; i < 8; i++) { const n = G.nb[q * 8 + i]; if (nav[n] && !lab[n]) { lab[n] = id; st.push(n); } } } if (c > big) { big = c; best = id; } } if (big < 110) return; for (let k = 0; k < CN; k++) if (nav[k] && lab[k] !== best) nav[k] = 0; yield;
      const T = U.PLACE.port, shore = []; for (let k = 0; k < CN; k++) if (H[k] > 0.05 && H[k] < 3.2) { let c = 0; for (let q = 0; q < 8; q++) { const n = G.nb[k * 8 + q]; if (nav[n]) c++; else if (H[n] < 0) for (let i = 0; i < 4; i++) if (nav[G.nb[n * 8 + i]]) { c++; break; } } if (c > 1 && c < 7) shore.push(k); } yield;
      const free = (d, more) => V.dist(d, this.siteDir) * R > T + 16 && this.towns.every(t => V.dist(t.c, d) * R > t.T + T + more + (t.kind || e < 2 ? 0 : 8)) && !this.onLink(d, 9), memo = new Map();
      // примерка порта к берегу: где линия воды, далеко ли глубина, ровно ли на суше
      const fit = k => { if (memo.has(k)) return memo.get(k); let o = null; const c0 = G.d[k], x = V.anyTangent(c0), y = V.cross(c0, x); let s = [0, 0, 0], wet = 0; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, f = V.add(V.mul(x, Math.cos(a)), V.mul(y, Math.sin(a))); if (h(step(c0, f, 9, R)) < -0.8) { wet++; s = V.add(s, f); } }
        if (wet > 3 && wet < 13 && V.len(s) > 1) { s = V.norm(s); let l0 = null; for (let l = -9; l < 15; l += 0.5) if (h(step(c0, s, l, R)) > 0.03 && h(step(c0, s, l + 0.5, R)) <= 0.03) { l0 = l; break; } if (l0 !== null) { const c = step(c0, s, l0 - 1.6, R), Z = V.tangent(V.mul(s, -1), c), X = V.cross(Z, c), at = (u, v) => h(V.norm(V.add(V.mad(V.mul(c, R), X, u), V.mul(Z, v)))); let quay = 0; for (let z = -4; z >= -11.5; z -= 0.5) if ([-5, -2, 0, 2, 5].every(u => at(u, z - 1) < -1)) { quay = z; break; }
          if (quay && free(c, 4)) { let ok = true, m = 0, r = 0; for (const u of [-13, -9, -4, 0, 4, 9, 13]) for (const v of [quay - 1.5, quay - 5, quay - 9]) if (at(u, v) > -0.75) ok = false; const L = []; for (const u of [-6, -3, 0, 3, 6]) for (const v of [1, 4, 7, 11]) { const q = at(u, v); if (q < 0.04 && !(v < 2 && Math.abs(u) > 4)) ok = false; L.push(q); } m = L.reduce((a, b) => a + b, 0) / L.length; r = L.reduce((a, b) => a + Math.abs(b - m), 0) / L.length; if (ok && r < 0.85 && m < 3) o = { c, Z, quay, rough: r * 14 + Math.abs(m - 1) * 3 + quay * -0.6 }; } } } memo.set(k, o); return o; };
      const apart = (c, l) => this.havens.every(q => V.dist(q.c, c) * R > l); let tries = 0; const add = (o, of, g) => { const t = this.found('port', o.c, of, g, o.Z, { quay: o.quay }); if (of) { t.Z = o.Z; t.X = V.cross(o.Z, o.c); } this.havens.push(t); return t; };
      // выезды, за которыми ничего нет, и задворки деревень
      const outs = []; for (const t of this.towns) for (let g = t.kind ? 1 : t.link ? 1 : 0; g < t.turns.length; g++) if (!t.next[g] && (!t.kind || t.kind === 'village')) outs.push([t, g]);
      for (const [t, g] of outs) { if (this.havens.length >= 3) break; const x = t.exit(g), p = t.at(x.x, x.z), f = t.vec(x.fx, x.fz, p), L = []; for (const k of shore) { const l = V.dist(G.d[k], p) * R; if (l < 62 && V.dot(V.sub(G.d[k], p), f) > 0) L.push([l, k]); } L.sort((a, b) => a[0] - b[0]); let bs = 60, bo = null; for (const [l, k] of L.slice(0, 26)) { if (++tries % 6 === 0) yield; const o = fit(k); if (!o || !apart(o.c, 55)) continue; const y = V.norm(V.mad(V.mul(o.c, R), o.Z, T + (e ? 6 : 5.6))), to = V.sub(y, p), q = V.len(to) * R, n = V.norm(to); if (q < 3 || V.dot(n, f) < 0.35 || V.dot(n, o.Z) > -0.25) continue; const way = bend(p, f, y, V.mul(o.Z, -1), R); let hi = 0, ok = true; way.forEach((d, i) => { const a = h(d); hi = Math.max(hi, i ? Math.abs(a - h(way[i - 1])) : 0); if (a < 0.15 || this.towns.some(w => w !== t && V.dist(w.c, d) * R < w.T + 3)) ok = false; }); const s = q * 0.5 + o.rough + hi * 20; if (ok && hi < 0.9 && s < bs) { bs = s; bo = o; } } if (bo) { add(bo, t, g); this.spur(this.spurs[this.spurs.length - 1]); } yield; }
      // остальные порты — сами по себе, подальше друг от друга, но ближе к людям
      const r = new Rng(hash(this.n.seed, 611)), pick = []; for (const k of shore) pick.push([Math.min(...this.cities.map(t => V.dist(t.c, G.d[k]) * R)) + r.next() * 40, k]); pick.sort((a, b) => a[0] - b[0]);
      for (const far of [85, 50]) for (let i = 0; i < pick.length && this.havens.length < 4 && tries < 900; i += this.havens.length < 2 ? 1 : 2) { const k = pick[i][1]; if (!apart(G.d[k], far)) continue; if (++tries % 6 === 0) yield; const o = fit(k); if (o && apart(o.c, far) && o.rough < 16) add(o); }
    },
    // морское кольцо через все порты: от причала к причалу по глубокой воде, держась правой стороны
    *sea() {
      const P = this.havens; if (!P || P.length < 2) return; const G = grid(), R = this.R, e = this.n.era, nav = this.nav, H = this.H, h = d => this.env.height(d), W = era(this, [1.3, 1.5, 1.4, 1.9]), top = era(this, [1.5, 1.9, 2.4, 3]);
      const deep = k => { if (!nav[k]) return 0; let s = 0; for (let q = 0; q < 8; q++) { const n = G.nb[k * 8 + q]; if (!nav[n]) s++; } return 1 + s * 0.35; }, near = d => { let b = -1, bd = 1e9; const c = cellOf(d), Q = [c], seen = new Set(Q); for (let i = 0; i < Q.length && i < 90; i++) { if (nav[Q[i]]) { const l = V.dist(G.d[Q[i]], d); if (l < bd) { bd = l; b = Q[i]; } } for (let q = 0; q < 8; q++) { const n = G.nb[Q[i] * 8 + q]; if (!seen.has(n)) { seen.add(n); Q.push(n); } } } return b; };
      for (const p of P) { p.dock = p.quay - W / 2 - 0.4; p.go = near(p.at(-13, p.dock - 8)); p.come = near(p.at(13, p.dock - 8)); } const L = P.filter(p => p.go >= 0 && p.come >= 0), D = []; for (let i = 0; i < L.length; i++) { D.push([]); for (let j = 0; j < L.length; j++) if (j < i) D[i][j] = D[j][i]; else if (j > i) { const w = seek(L[i].go, L[j].come, deep); D[i][j] = w ? w.cost : 1e6; yield; } } if (L.length < 2) return;
      let bo = null, bc = 1e5; const walk = (o, c) => { if (o.length === L.length) { c += D[o[o.length - 1]][0]; if (c < bc) { bc = c; bo = o; } return; } for (let j = 1; j < L.length; j++) if (!o.includes(j)) walk([...o, j], c + D[o[o.length - 1]][j]); }; walk([0], 0); if (!bo) return;
      const nodes = [], wet = d => h(d) < -0.8; for (let i = 0; i < bo.length; i++) {
        const A = L[bo[i]], B = L[bo[(i + 1) % bo.length]], w = seek(A.go, B.come, deep); yield; let p = [A.at(-13, A.dock - 8), ...w.cells.slice(1, -1).map(k => G.d[k]), B.at(13, B.dock - 8)]; p = relax(spread(p, R, 4), 14, wet); p = p.map((d, k) => { if (!k || k === p.length - 1) return d; const f = V.tangent(V.sub(p[k + 1], p[k - 1]), d), q = V.norm(V.mad(d, V.cross(f, d), 2.8 / R)); return wet(q) ? q : d; });
        const a = [0, -2, -4, -6].map(x => A.at(x, A.dock)).concat([A.at(-8.5, A.dock - 1), A.at(-11, A.dock - 3.6)]), b = [B.at(11, B.dock - 3.6), B.at(8.5, B.dock - 1)].concat([6, 4, 2].map(x => B.at(x, B.dock))); p = relax(spread([...a, ...p, ...b, B.at(0, B.dock)], R, 1.6), 8, d => h(d) < -0.5, 3, 3); yield;
        p.slice(0, -1).forEach((d, k) => nodes.push({ d, v: Math.min(top, 0.7 + Math.min(k, p.length - k) * 0.1), stop: k ? null : A, dwell: this.dwell || era(this, [56, 46, 46, 60]) /* судно успевают разгрузить: js/craft.js */ }));
      }
      const K = era(this, [['outrigger'], ['cog'], ['clipper', 'steamer'], ['ferry', 'freighter']]), line = new Line(R, nodes, 0.16, { sea: true, kinds: K, w: W }); line.crew(clamp(Math.round(line.len / 95), 2, 7), this.dwell ? 8.5 : era(this, [6, 5.2, 7.5, 8.5]) /* короткие суда расходятся ближе */); this.lines.push(line);
    },

    // --- железная дорога: кольцо из двух путей. Обычно оно обходит все города планеты, а если между парами не пройти — у каждой пары своё
    *rails() {
      const R = this.R, G = grid(), H = this.H, nav = this.nav, L = this.links.map(([a, b]) => [this.towns[a], this.towns[b]]), rc = era(this, [0, 0, 15.2, 22.35]), arc = (p, q) => { const n = Math.max(2, Math.ceil(V.dist(p, q) * R / 1.2)), o = []; for (let i = 0; i <= n; i++) o.push(V.norm(V.lerp(p, q, i / n))); return o; }; if (!L.length) return;
      for (const [A, B] of L) A.rc = B.rc = rc; const gone = t => { const e = t.half + 1.5, p = t.at(t.side * rc, -e); return { t, p, f: t.vec(0, -1, p) }; };
      const pair = (A, B, a, b) => { const e = A.half, end = (t, open) => open ? -e - 1.5 : -LOOP.y, on = (t, z) => t.at(t.side * rc, z); return [...arc(on(A, end(A, a)), on(A, e)), ...bend(on(A, e), A.vec(0, 1, on(A, e)), on(B, e), B.vec(0, -1, on(B, e)), R, 0.34).slice(1), ...arc(on(B, e), on(B, end(B, b))).slice(1)]; }; // a, b — уходит ли путь за город
      const off = (p, k) => p.map((d, i) => { const f = V.tangent(V.sub(p[Math.min(p.length - 1, i + 1)], p[Math.max(0, i - 1)]), d); return V.norm(V.mad(d, V.cross(f, d), k / R)); });
      const ring = (line, towns) => { // два пути по сторонам от оси и петли на концах. По каждому пути ездят только в одну сторону, правую
        const left = off(line, -0.9), right = off(line, 0.9), n = line.length - 1, turn = (t, from) => { const p = t.turnback().map(q => t.at(...q)); return (V.dist(p[0], from) < V.dist(p[p.length - 1], from) ? p : p.reverse()).slice(1, -1); }, tb = turn(towns[towns.length - 1], right[n]), ta = turn(towns[0], left[0]), no = q => q.map(() => -1), up = line.map((_, i) => i);
        let pts = [...right, ...tb, ...left.slice().reverse(), ...ta]; for (let k = 0; k < 4; k++) pts = pts.map((d, i, p) => V.norm(V.add(V.mul(d, 0.5), V.mul(V.add(p[(i + p.length - 1) % p.length], p[(i + 1) % p.length]), 0.25)))); pts.push(pts[0]); const li = [...up, ...no(tb), ...up.slice().reverse(), ...no(ta), 0]; // li — какой точке осевой линии отвечает точка кольца
        const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + V.dist(pts[i], pts[i - 1]) * R); const len = cum[cum.length - 1], stop = t => { const p = t.at((rc - 0.9) * t.side, 0); let b = 0, bd = 9; pts.forEach((q, i) => { const d = V.dist(p, q); if (d < bd) { bd = d; b = i; } }); return { t, s: (cum[b] + 5.6) % len }; }; // у платформы стоят пассажирские вагоны
        this.tracks.push({ pts, li, line, cum, len, a: towns[0], b: towns[1], stops: towns.map(stop).sort((x, y) => x.s - y.s), v: this.n.era > 2 ? 7 : 4.8 }); this.lay(pts, 1.3);
      };
      if (L.length > 1) { // между парами: по суше, полого, мосты только через проливы. Какими концами соединить пары — как ближе
        const no = new Uint8Array(CN); for (let k = 0; k < CN; k++) for (const t of this.towns) if (V.dist(t.c, G.d[k]) * R < t.T + (t.kind ? 5 : 8.5)) { no[k] = 1; break; } yield;
        for (let k = 0; k < CN; k++) if (!no[k] && (this.onLink(G.d[k], 4) || V.dist(G.d[k], this.siteDir) * R < 11)) no[k] = 1; yield;
        const ok = d => !this.onLink(d, 2) && this.towns.every(t => V.dist(t.c, d) * R > t.T + 3), J = []; for (const b of [0, 1]) for (const c of [0, 1]) { const B = gone(L[0][b]), C = gone(L[1][c]); J.push([V.dist(B.p, C.p), L[0][1 - b], B, C, L[1][1 - c]]); } J.sort((x, y) => x[0] - y[0]);
        for (const [, A, B, C, D] of J) {
          const f1 = V.mul(C.f, -1), a = step(B.p, B.f, 4, R), b = step(C.p, f1, -4, R), way = yield* seekTrack(cellOf(a), B.f, cellOf(b), f1, (n, k) => no[n] || nav && nav[n] ? 0 : (H[n] < 0.1 ? 3.2 : 1) + Math.abs(Math.max(0, H[n]) - Math.max(0, H[k])) * 2.6 + Math.max(0, H[n] - 5) * 0.4, 9); yield; if (!way) continue;
          let p = relax(spread([B.p, a, ...way.cells.slice(1, -1).map(k => G.d[k]), b, C.p], R, 3), 16, ok, 2, 2); yield; for (const [l, n] of [[4, 16], [2.4, 16], [1.2, 6]]) { p = steer(p, B.f, f1, R, l, BEND * 1.5, n, ok); yield; } if (tight(p, R) < BEND || p.some(d => this.onLink(d, 1.4))) continue;
          const line = [...pair(A, B.t, 0, 1), ...p.slice(1), ...pair(C.t, D, 1, 0).slice(1)], all = [...line, ...[A, D].flatMap(t => t.turnback().filter((q, i) => i % 3 === 1).map(q => t.at(...q)))]; if (crowd(all, R, line.length)) continue;
          B.t.through = C.t.through = true; ring(line, [A, B.t, C.t, D]); return;
        }
      }
      for (const [A, B] of L) ring(pair(A, B, 0, 0), [A, B]);
    },
    // профиль пути: рельсы не повторяют каждую кочку. Уклон не круче GR, переломы скруглены; base(d) — верх земли или воды.
    // L.Y — радиус полотна в точках кольца, L.spans — мосты и опоры, L.bank — где под полотном насыпь, а не мост
    *grade(L, base, sea) {
      const R = this.R, P = L.line, n = P.length, GR = 0.13, c = 0.011, x0 = GR / (2 * c), drop = x => x < x0 ? c * x * x : GR * x - GR * x0 / 2, s = [0], raw = [], F = []; for (let i = 1; i < n; i++) s.push(s[i - 1] + V.dist(P[i], P[i - 1]) * R);
      for (let i = 0; i < n; i++) { const f = F[i] = V.tangent(V.sub(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)]), P[i]), q = V.cross(f, P[i]); let m = 0; for (const k of [-1.55, -0.8, 0, 0.8, 1.55]) m = Math.max(m, base(V.norm(V.mad(P[i], q, k / R)))); raw.push(m); if (i % 250 === 249) yield; }
      const y = raw.slice(); for (let i = 0; i < n; i++) for (let j = Math.max(0, i - 30); j < Math.min(n, i + 31); j++) y[i] = Math.max(y[i], raw[j] - drop(Math.abs(s[i] - s[j]))); const slope = (y, s) => { for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i], y[i - 1] - GR * (s[i] - s[i - 1])); for (let i = y.length - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - GR * (s[i + 1] - s[i])); }; slope(y, s); yield;
      const z = y.map((v, i) => { let a = 0, w = 0; for (let j = Math.max(0, i - 4); j < Math.min(n, i + 5); j++) { const k = 5 - Math.abs(i - j); a += y[j] * k; w += k; } return Math.max(raw[i], a / w); }), Y = L.li.map((q, i) => q < 0 ? base(L.pts[i]) : z[q]); for (let k = 0; k < 2; k++) { slope(Y, L.cum); Y[0] = Y[Y.length - 1] = Math.max(Y[0], Y[Y.length - 1]); }
      const over = P.map((d, i) => this.env.height(d) < 0.12 || z[i] - raw[i] > 1.15), bank = L.li.map(q => q < 0 || !over[q]), spans = [], along = (step, f) => { let i = 0; for (let x = step / 2; x < s[n - 1]; x += step) { while (s[i + 1] < x) i++; const k = (x - s[i]) / (s[i + 1] - s[i]); f(i, V.norm(V.lerp(P[i], P[i + 1], k)), lerp(z[i], z[i + 1], k), (z[i + 1] - z[i]) / (s[i + 1] - s[i])); } };
      along(2.42, (i, d, r, g) => { if (over[i] || over[i + 1]) spans.push({ k: era(this, [0, 0, 'trestle', 'viaduct']), p: V.mul(d, r - 0.33), F: F[i], g }); }); if (this.n.era > 2) along(6, (i, d, r) => spans.push({ k: 'catenary', p: V.mul(d, r - 0.05), F: F[i], g: 0 })); L.Y = Y; L.bank = bank; L.spans = spans;
    },
    // --- тракт или тропа между дальними городами, пока нет железных дорог
    *tract() {
      const G = grid(), H = this.H, R = this.R, e = this.n.era, outs = []; for (const t of this.cities) for (let g = 1; g < t.turns.length; g++) if (!t.next[g]) outs.push([t, g]); if (!outs.length) return; const no = new Uint8Array(CN); for (let k = 0; k < CN; k++) { if (H[k] < 0.15) no[k] = 1; else for (const t of this.towns) if (V.dist(t.c, G.d[k]) * R < t.T + 8) { no[k] = 1; break; } } yield; for (let k = 0; k < CN; k++) if (!no[k] && (this.onLink(G.d[k], 3) || V.dist(G.d[k], this.siteDir) * R < 10)) no[k] = 1; yield;
      const mate = t => this.links.find(l => l.includes(t.i)), end = ([t, g]) => { const x = t.exit(g), p = t.at(x.x, x.z), f = t.vec(x.fx, x.fz, p); return { t, g, p, f, a: step(p, f, 5, R) }; }, E = outs.map(end); let best = null; let n = 0; const L = []; for (const a of E) for (const b of E) if (a.t.i < b.t.i && mate(a.t) !== mate(b.t)) L.push([V.dist(a.a, b.a), a, b]); L.sort((x, y) => x[0] - y[0]);
      for (const [l, a, b] of L.slice(0, 5)) { if (best && l > best.cost) break; const w = seek(cellOf(a.a), cellOf(b.a), (m, k) => no[m] ? 0 : 1 + Math.abs(H[m] - H[k]) * 1.2 + Math.max(0, H[m] - 5) * 0.4, best ? best.cost : 7); if (w) best = { ...w, a, b }; yield; } if (!best) return; const { a, b } = best;
      const dry = d => this.env.height(d) > 0.2 && !this.towns.some(t => V.dist(t.c, d) * R < t.T + 4), p = relax(spread([a.p, step(a.p, a.f, 2.5, R), a.a, ...best.cells.slice(1, -1).map(k => G.d[k]), b.a, step(b.p, b.f, 2.5, R), b.p], R, 3), 14, d => this.env.height(d) > 0.2, 2, 2), s = { a: a.t, g: a.g, b: b.t, w: era(this, [1.3, 1.8]), kind: 0, pts: spread(steer(p, a.f, V.mul(b.f, -1), R, 1.5, 4, 40, dry), R, 1.2), tract: true }; a.t.next[a.g] = b.t; b.t.next[b.g] = a.t; this.spurs.push(s); this.lay(s.pts, s.w);
    },

    // --- небо: самолёты между аэропортами, дирижабли между мачтами, воздушные шары
    // общее для самолётов и дирижаблей: плавная дуга перелёта и набор высоты над рельефом
    aero() {
      const R = this.R, e = this.n.era, h = d => Math.max(0, this.env.height(d)), go = (c, f, l) => { const a = l / R; return V.add(V.mul(c, Math.cos(a)), V.mul(f, Math.sin(a))); };
      // перелёт: по дуге вперёд от вылета и по дуге назад от посадки, посередине плавно с одной на другую
      const hop = (a, fa, b, fb) => { let best = null, bs = 1e9; const l = V.dist(a, b) * R, all = V.dist(a, b) < 0.02 || V.dist(a, b) * R < 170 && V.dot(fa, V.sub(b, a)) < 0; if (all && V.dist(a, b) * R < 170) { const o = [], n = 90, L = TAU * R - 150; for (let i = 0; i <= n; i++) { const t = i / n, k = t * t * t * (t * (t * 6 - 15) + 10); o.push(V.norm(V.lerp(go(a, fa, t * L), go(b, fb, (t - 1) * L), k))); } return o; }
        for (const k of [0.35, 0.55, 0.75, 1, 1.3]) { const L = Math.max(60, l * k), n = 60, o = []; let s = 0, low = 1; for (let i = 0; i <= n; i++) { const t = i / n, u = t * t * t * (t * (t * 6 - 15) + 10), q = V.lerp(go(a, fa, t * L), go(b, fb, (t - 1) * L), u); low = Math.min(low, V.len(q)); o.push(V.norm(q)); } for (let i = 1; i < n; i++) s = Math.max(s, V.dist(V.norm(V.sub(o[i], o[i - 1])), V.norm(V.sub(o[i + 1], o[i]))) / Math.max(1, V.dist(o[i], o[i + 1]) * R)); s = s * 400 + length(o, R) * 0.05 + (low < 0.4 ? 500 : 0); if (s < bs) { bs = s; best = o; } } return best; };
      // высоты: над рельефом с запасом, круче slope не лезть; на земле (g) высота ноль
      const climb = (P, clear, cruise, slope) => { const n = P.length, q = P.map(p => p.g ? p.h : Math.max(h(p.d) + clear, cruise)), ds = P.map((p, i) => V.dist(p.d, P[(i + 1) % n].d) * R), y = q.slice(); for (let k = 0; k < 2; k++) { for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (!P[j].g) y[j] = Math.min(y[j], y[i] + ds[i] * slope); } for (let i = n - 1; i >= 0; i--) { const j = (i + 1) % n; if (!P[i].g) y[i] = Math.min(y[i], y[j] + ds[i] * slope); } } for (let k = 0; k < 5; k++) { const z = y.slice(); for (let i = 0; i < n; i++) if (!P[i].g) z[i] = y[i] * 0.5 + (y[(i + n - 1) % n] + y[(i + 1) % n]) * 0.25; z.forEach((v, i) => { y[i] = v; }); } let low = 9; P.forEach((p, i) => { if (!p.g && !p.land) low = Math.min(low, y[i] - h(p.d)); p.h = y[i]; }); return low; };
      return { h, hop, climb };
    },
    // рейсы между аэропортами. До планировки: от них зависит, в какую сторону смотрит полоса (flip)
    *flights() {
      const R = this.R, { h, hop, climb } = this.aero(); yield;
      const F = this.towns.filter(t => t.kind === 'airport'), A = KS.Places.AIR; if (!F.length) return; let best = null;
        for (let m = 0; m < 1 << F.length; m++) { const P = [], out = [], S = []; F.forEach((t, i) => { const k = m >> i & 1 ? -1 : 1, at = (x, z) => t.at(x * k, z), h0 = h(t.c), nd = (x, z, v, g, stop) => ({ d: at(x, z), v, g: true, h: h0, stop, dwell: 15 }), L = []; for (let x = -76; x < -17; x += 4) L.push({ d: at(x, A.run), v: lerp(5, 9, clamp((-20 - x) / 50, 0, 1)), g: false, land: x > -34 }); for (let x = -17; x <= 15; x += 2) L.push(nd(x, A.run, x < -9 ? 5 : lerp(5, 1.2, clamp((x + 9) / 20, 0, 1)))); for (const [x, z] of [[17.4, A.run + 0.1], [18.9, A.run + 0.8], [19.4, A.run + 1.8], [19.4, A.taxi - 1.6], [18.9, A.taxi - 0.6], [17.6, A.taxi - 0.05], [15.5, A.taxi], [11, A.taxi], [8, A.taxi], [6.4, A.taxi + 0.4], [4.6, A.stand - 0.5], [3, A.stand], [1.5, A.stand]]) L.push(nd(x, z, 1.3)); L.push(nd(0, A.stand, 0, 1, t)); for (const [x, z] of [[-1.5, A.stand], [-3, A.stand], [-4.6, A.stand - 0.5], [-6.4, A.taxi + 0.4], [-8, A.taxi], [-11, A.taxi], [-15.5, A.taxi], [-17.6, A.taxi - 0.05], [-18.9, A.taxi - 0.6], [-19.4, A.taxi - 1.6], [-19.4, A.run + 1.8], [-18.9, A.run + 0.8], [-17.4, A.run + 0.1]]) L.push(nd(x, z, 1.3)); for (let x = -15; x <= 6; x += 2) L.push(nd(x, A.run, 9)); for (let x = 10; x < 40; x += 4) L.push({ d: at(x, A.run), v: 9, g: false, land: x < 34 }); S.push(L); out.push({ a: at(-80, A.run), fa: V.norm(V.sub(at(-79, A.run), at(-80, A.run))), b: at(42, A.run), fb: V.norm(V.sub(at(43, A.run), at(42, A.run))) }); });
          S.forEach((L, i) => { const a = out[i], b = out[(i + 1) % F.length]; P.push(...L, ...hop(a.b, a.fb, b.a, b.fa).map(d => ({ d, v: 9, g: false }))); }); const low = climb(P, 8, 17, 0.27); if (!best || low > best.low) best = { low, P, m }; yield; }
        F.forEach((t, i) => { t.flip = best.m >> i & 1 ? -1 : 1; }); this.airLow = best.low; if (best.low > 1.2) { const line = new Line(R, best.P, 0.55, { sky: true, kinds: ['jet'] }); line.crew(clamp(Math.floor(line.T / 38), 1, 6), 9); this.lines.push(line); const low = []; for (let s = 0; s < line.len; s += 1.5) { const q = line.pt(s); if (q.h - h(q.d) < 8) low.push(q.d); } this.lay(low, 7, this.airway = new Map()); } // под глиссадой лес не растёт
    },
    *air() {
      const R = this.R, e = this.n.era, { h, hop, climb } = this.aero();
      if (e === 2) { // дирижабль проходит боком к мачте и причаливает к мостику
        const M = [0, 2, 1, 3].map(i => this.cities[i]).filter(t => t && t.mast).slice(0, 3); if (M.length > 1) { const Q = M.map((t, i) => { const b = t.mast, s = i % 2 ? -1 : 1, f = [b.fz * s, -b.fx * s], at = l => t.at(b.x + b.fx * 2.05 + f[0] * l, b.z + b.fz * 2.05 + f[1] * l), g = h(t.at(b.x, b.z)) + 6.85; return { t, g, at }; }), P = []; Q.forEach((q, i) => { const n = Q[(i + 1) % Q.length], dir = (c, l) => V.norm(V.sub(c.at(l + 1), c.at(l))); for (let l = -12; l <= 12; l += 2) P.push({ d: q.at(l), v: Math.min(2.6, 0.5 + Math.abs(l) * 0.16), g: Math.abs(l) < 5, h: q.g, stop: l ? null : q.t, dwell: 18 }); P.push(...hop(q.at(16), dir(q, 16), n.at(-16), dir(n, -16)).map(d => ({ d, v: 2.8, g: false }))); }); if (climb(P, 11, 15, 0.22) > 4) { const line = new Line(R, P, 0.12, { sky: true, kinds: ['airship'] }); line.crew(3, 26); this.lines.push(line); } }
      }
      const r = new Rng(hash(this.n.seed, 612)); if (e > 1) for (const t of this.cities.slice(0, 3)) for (let i = 0; i < (e === 2 ? 2 : 1); i++) this.balloons.push({ k: 'balloon', t, rad: t.T + r.range(4, 16), a: r.next() * TAU, w: r.range(0.008, 0.014) * (r.next() < 0.5 ? 1 : -1), h: r.range(13, 19) + (e === 3 ? 4 : 0), ph: r.next() * TAU }); if (e === 3) for (const t of this.towns.filter(t => t.kind === 'airport')) this.balloons.push({ k: 'prop', t: t.of, rad: 34 + r.next() * 8, a: r.next() * TAU, w: 0.13, h: 20, ph: r.next() * TAU });
      // шар и самолётик не должны встретиться с рейсом: ищем свободную высоту
      const way = this.lines.filter(l => l.sky).flatMap(l => { const o = []; for (let s = 0; s < l.len; s += 2) { const q = l.pt(s); o.push(V.mul(q.d, R + q.h)); } return o; }); if (way.length) for (const b of this.balloons) { let best = b.h, bm = -1; for (const k of [0, 4, 8, -4, 12]) { let m = 1e9; for (let a = 0; a < 48; a++) { const p = V.mul(b.t.at(Math.sin(a / 48 * TAU) * b.rad, Math.cos(a / 48 * TAU) * b.rad), R + b.h + k); for (const q of way) { const x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2], l = x * x + y * y + z * z; if (l < m) m = l; } } if (m > bm) { bm = m; best = b.h + k; } if (m > 64) break; } b.h = best; yield; }
    },
    // кто сейчас стоит у причала или у вокзала: пассажиры ждут именно этого
    sail(t) { for (const T of this.towns) T.call = 0; for (const L of this.lines) for (let k = 0; k < L.n; k++) { const q = L.at(t + k * L.T / L.n); if (q.stop && q.left > 0) q.stop.t.call = q.left; } },
    engines() {
      const P = this.pal, e = this.n.era; for (const L of this.tracks) { const n = clamp(Math.round(L.len / (e > 2 ? 230 : 190)), 2, 5); for (let i = 0; i < n; i++) { const c = [P.flag, P.flag2][i % 2], cars = e > 2 ? [['emu', 0], ['emucar', 2.98], ['emucar', 5.86], ['emucar', 8.74], ['emutail', 11.72]] : i % 2 ? [['loco', 0], ['tender', 2.35], ['freight', 4.4], ['freight', 6.55], ['coach', 8.85]] : [['loco', 0], ['tender', 2.35], ['coach', 4.4], ['coach', 6.85], ['freight', 9.15], ['freight', 11.3]]; this.trains.push({ L, s: (L.stops[0].s + i * L.len / n) % L.len, v: 0, stop: 0, at: null, cars, tint: cars.map(x => x[0] === 'coach' ? V.lerp(c, [0.3, 0.2, 0.1], 0.4) : x[0] === 'freight' ? [1, 1, 1] : c) }); } }
    }
  });
  KS.Routes = { Line, seek, grid, prep, cellOf, bend, spread, relax, steer, step, tight };
})(typeof window === 'undefined' ? globalThis : window);
