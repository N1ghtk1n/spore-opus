/* Твёрдый мир. Форма каждой модели берётся из неё самой: сетка режется на столбики 0,1 × 0,1, и в каждом записано, что в нём нарисовано:
   от какой высоты до какой и какую часть клетки занимает. По этой форме ходят, упираются и заслоняют камеру пешеход, звери, жители и корабль.
   Отдельных «размеров для столкновений» у построек нет: что нарисовано, то и твёрдое. */
(function (root) {
  'use strict';
  const KS = root.KS, { V, clamp } = KS, INF = 1e9;
  const STEP = 0.155, TALL = 0.44, DROP = 0.42; // на какую ступень поднимаются с ходу; какой просвет нужен телу; с какой высоты спрыгивают

  // --- разрезать треугольники на столбики
  const A = new Float64Array(48), B = new Float64Array(48), C = new Float64Array(48), D = new Float64Array(48);
  // часть многоугольника по одну сторону плоскости: ось k, граница v, sg — с какой стороны оставить
  const clip = (S, n, T, k, v, sg) => { let m = 0, a = (n - 1) * 3, p = (S[a + k] - v) * sg; for (let i = 0; i < n; i++) { const b = i * 3, q = (S[b + k] - v) * sg; if (p > 0 && q < 0 || p < 0 && q > 0) { const t = p / (p - q); T[m++] = S[a] + (S[b] - S[a]) * t; T[m++] = S[a + 1] + (S[b + 1] - S[a + 1]) * t; T[m++] = S[a + 2] + (S[b + 2] - S[a + 2]) * t; } if (q >= 0) { T[m++] = S[b]; T[m++] = S[b + 1]; T[m++] = S[b + 2]; } a = b; p = q; } return m / 3; };

  // Куски столбиков: низ, верх, стоят ли на нём, края внутри клетки. В одной клетке их несколько, они связаны в список
  class Bits {
    constructor(n) { this.head = new Int32Array(n).fill(-1); this.n = 0; this.grow(2048); }
    grow(c) { this.c = c; for (const [k, T, w] of [['lo', Float32Array, 1], ['hi', Float32Array, 1], ['e', Float32Array, 4], ['up', Uint8Array, 1], ['nx', Int32Array, 1]]) { const q = new T(c * w); if (this[k]) q.set(this[k]); this[k] = q; } }
    put(c, lo, hi, up, a, b, d, e) {
      const w = b - a > 0.05 ? b - a : 0.05, h = e - d > 0.05 ? e - d : 0.05, s0 = w * h, L = this.lo, H = this.hi, E = this.e; for (let i = this.head[c]; i >= 0; i = this.nx[i]) {
        if (lo > H[i] + 0.02 || hi < L[i] - 0.02 || up !== this.up[i] && (up ? H[i] > hi + 0.006 : hi > H[i] + 0.006)) continue; /* стенка выше пола: пол остаётся сам по себе, иначе у ступеней пропадает верх */ const q = i * 4, a1 = E[q], b1 = E[q + 1], d1 = E[q + 2], e1 = E[q + 3], w1 = b1 - a1 > 0.05 ? b1 - a1 : 0.05, h1 = e1 - d1 > 0.05 ? e1 - d1 : 0.05, s1 = w1 * h1, a2 = a < a1 ? a : a1, b2 = b > b1 ? b : b1, d2 = d < d1 ? d : d1, e2 = e > e1 ? e : e1, U = (b2 - a2 > 0.05 ? b2 - a2 : 0.05) * (e2 - d2 > 0.05 ? e2 - d2 : 0.05), big = s0 > s1 ? s0 : s1, small = s0 > s1 ? s1 : s0;
        if (U - big > 0.15 || small < 0.4 * big && !(s0 < s1 ? lo >= L[i] - 0.01 && hi <= H[i] + 0.01 : L[i] >= lo - 0.01 && H[i] <= hi + 0.01)) continue; // стенку и пол не сливаем: у них разная ширина
        if (hi > H[i] + 0.006) this.up[i] = up; else if (hi > H[i] - 0.006) this.up[i] |= up; if (lo < L[i]) L[i] = lo; if (hi > H[i]) H[i] = hi; E[q] = a2; E[q + 1] = b2; E[q + 2] = d2; E[q + 3] = e2; return;
      } if (this.n === this.c) this.grow(this.c * 2); const i = this.n++, q = i * 4; this.lo[i] = lo; this.hi[i] = hi; this.up[i] = up; this.e[q] = a; this.e[q + 1] = b; this.e[q + 2] = d; this.e[q + 3] = e; this.nx[i] = this.head[c]; this.head[c] = i;
    }
  }
  // уложить в клетки список треугольников; берётся только то, что между low и high
  function* fill(P, each, K, g, x0, z0, X, low, high) {
    let work = 0; for (const i of each) {
      const ax = P[i], ay = P[i + 1], az = P[i + 2], bx = P[i + 3], by = P[i + 4], bz = P[i + 5], cx = P[i + 6], cy = P[i + 7], cz = P[i + 8], nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), nl = Math.sqrt(nx * nx + ny * ny + nz * nz); if (nl < 1e-9) continue;
      const up = Math.abs(ny) > 0.62 * nl ? 1 : 0, tilt = up ? (Math.abs(nx) + Math.abs(nz)) / Math.abs(ny) * g / 2 : 0; let n = 3, S = A; for (let k = 0; k < 9; k++) A[k] = P[i + k]; if (ay < low || by < low || cy < low) { n = clip(S, n, C, 1, low, 1); A.set(C); } if (n && (ay > high || by > high || cy > high)) { n = clip(A, n, C, 1, high, -1); A.set(C); } if (!n) continue;
      let zl = INF, zh = -INF; for (let k = 2; k < n * 3; k += 3) { if (A[k] < zl) zl = A[k]; if (A[k] > zh) zh = A[k]; } const j0 = Math.floor((zl - z0) / g), j1 = Math.floor((zh - z0) / g);
      for (let j = j0; j <= j1; j++) {
        const z = z0 + j * g; let m = n; S = A; if (j1 > j0) { m = clip(A, n, C, 2, z, 1); m = clip(C, m, B, 2, z + g, -1); S = B; } if (m < 1) continue; let xl = INF, xh = -INF, a0 = INF, b0 = -INF, a1 = INF, b1 = -INF; for (let k = 0; k < m * 3; k += 3) { const x = S[k], w = S[k + 2]; if (x < xl) xl = x; if (x > xh) xh = x; if (w < z + 1e-6) { if (x < a0) a0 = x; if (x > b0) b0 = x; } if (w > z + g - 1e-6) { if (x < a1) a1 = x; if (x > b1) b1 = x; } }
        const i0 = Math.floor((xl - x0) / g), i1 = Math.floor((xh - x0) / g), fa = up ? Math.max(a0, a1) : INF, fb = up ? Math.min(b0, b1) : -INF; for (let e = i0; e <= i1; e++) {
          const x = x0 + e * g; if (x >= fa && x + g <= fb) { const y = ay - (nx * (x + g / 2 - ax) + nz * (z + g / 2 - az)) / ny; K.put(j * X + e, y - tilt, y, 1, 0, 1, 0, 1); continue; } // клетка внутри плиты целиком
          let q = m, T = S; if (i1 > i0) { q = clip(S, m, C, 0, x, 1); q = clip(C, q, D, 0, x + g, -1); T = D; } if (q < 1) continue; let a = INF, b = -INF, c = INF, d = -INF, y0 = INF, y1 = -INF; for (let k = 0; k < q * 3; k += 3) { const u = T[k], y = T[k + 1], w = T[k + 2]; if (u < a) a = u; if (u > b) b = u; if (w < c) c = w; if (w > d) d = w; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          if (up) y1 = clamp(ay - (nx * (x + g / 2 - ax) + nz * (z + g / 2 - az)) / ny, y0, y1); a = (a - x) / g; b = (b - x) / g; c = (c - z) / g; d = (d - z) / g; K.put(j * X + e, y0, y1, up, a < 0 ? 0 : a, b > 1 ? 1 : b, c < 0 ? 0 : c, d > 1 ? 1 : d);
        } if ((work += i1 - i0 + 3) > 1500) { work = 0; yield; }
      }
    }
  }

  // P — вершины треугольников подряд. o: hole — модель уходит под землю, а земли внутри круга нет: [радиус, вправо, вперёд] или просто радиус; open — настил, на который заходят с края; tall — до какой высоты по модели ходят;
  // low — модель стоит выше земли, и скаты её уходят вниз до этой высоты; thru — куски [с, по) чисел P, сквозь которые проходят: трава, ткань, свет
  function* cut(P, o = {}) {
    const thru = o.thru || [], [hr, hx, hz] = o.hole ? [].concat(o.hole, 0, 0) : [0, 0, 0], low = o.hole ? -INF : o.low || -0.02, tall = o.tall || 3; let x0 = INF, x1 = -INF, z0 = INF, z1 = -INF, top = 0, q = 0, X0 = INF, X1 = -INF, Z0 = INF, Z1 = -INF; const near = [], high = [];
    for (let i = 0; i < P.length; i += 9) {
      while (q < thru.length && i >= thru[q][1]) q++; if (q < thru.length && i >= thru[q][0]) { i = thru[q][1] - 9; continue; } const y0 = Math.min(P[i + 1], P[i + 4], P[i + 7]), y1 = Math.max(P[i + 1], P[i + 4], P[i + 7]), a = Math.min(P[i], P[i + 3], P[i + 6]), b = Math.max(P[i], P[i + 3], P[i + 6]), c = Math.min(P[i + 2], P[i + 5], P[i + 8]), d = Math.max(P[i + 2], P[i + 5], P[i + 8]); if (y1 < low) continue; top = Math.max(top, y1);
      if (y0 < tall) { near.push(i); x0 = Math.min(x0, a); x1 = Math.max(x1, b); z0 = Math.min(z0, c); z1 = Math.max(z1, d); } if (y1 > tall) { high.push(i); X0 = Math.min(X0, a); X1 = Math.max(X1, b); Z0 = Math.min(Z0, c); Z1 = Math.max(Z1, d); }
    }
    let over = null; if (high.length) { const g = 0.4, X = Math.ceil((X1 - X0) / g) + 1, Z = Math.ceil((Z1 - Z0) / g) + 1, K = new Bits(X * Z); yield* fill(P, high, K, g, X0, Z0, X, tall, INF); over = yield* pack(K, g, X0, Z0, X, Z, top, null, null, null); } // выше — крупной сеткой: туда достают только корабль и камера
    if (!near.length) { const s = new Shape(0.1, 0, 0, 0, 0, 0, top); s.over = over; s.r = over ? over.r : 0; return s; }
    const g = 0.1; x0 -= g * 1.01; z0 -= g * 1.01; const X = Math.ceil((x1 - x0) / g) + 1, Z = Math.ceil((z1 - z0) / g) + 1, K = new Bits(X * Z); yield* fill(P, near, K, g, x0, z0, X, low, tall);
    // Куда можно зайти пешком от земли вокруг: волной по клеткам, со ступени на ступень. Что закрыто со всех сторон, то сплошное внутри
    let { lo, hi, e, up, nx } = K; const head = K.head, wide = (i, c) => { let a = 0; for (let j = head[c]; j >= 0; j = nx[j]) if (j === i || up[j] && Math.abs(hi[j] - hi[i]) < 0.06) a += (e[j * 4 + 1] - e[j * 4]) * (e[j * 4 + 3] - e[j * 4 + 2]); return a > 0.28; }, /* край яруса и край ступени в одной клетке — один пол */ H2 = hr * hr, inHole = c => { if (!H2) return false; const x = x0 + (c % X + 0.5) * g - hx, z = z0 + (Math.floor(c / X) + 0.5) * g - hz; return x * x + z * z < H2; };
    const free = (c, y) => { for (let i = head[c]; i >= 0; i = nx[i]) if (hi[i] > y + STEP && lo[i] < y + TALL) return false; return true; }, land = new Uint8Array(X * Z), been = new Uint8Array(K.n), Q = [];
    const enter = (c, y) => { if (!land[c] && y > -STEP && y < DROP && !inHole(c) && free(c, 0)) { land[c] = 1; Q.push(c, -1); } for (let i = head[c]; i >= 0; i = nx[i]) { if (been[i] || !up[i] || hi[i] > y + STEP || hi[i] < y - DROP || !wide(i, c) || !free(c, hi[i])) continue; been[i] = 1; Q.push(c, i); } };
    for (let x = 0; x < X; x++) for (const z of [0, Z - 1]) enter(z * X + x, 0); for (let z = 0; z < Z; z++) for (const x of [0, X - 1]) enter(z * X + x, 0);
    if (o.open) for (let c = 0; c < X * Z; c++) { const x = c % X, z = (c - x) / X; if (x < 3 || z < 3 || x > X - 4 || z > Z - 4) for (let i = head[c]; i >= 0; i = nx[i]) if (up[i] && !been[i] && wide(i, c) && free(c, hi[i])) { been[i] = 1; Q.push(c, i); } }
    for (let s = 0; s < Q.length; s += 2) { const c = Q[s], y = Q[s + 1] < 0 ? 0 : hi[Q[s + 1]], x = c % X, z = (c - x) / X; if (x > 0) enter(c - 1, y); if (x < X - 1) enter(c + 1, y); if (z > 0) enter(c - X, y); if (z < Z - 1) enter(c + X, y); if (s % 8000 === 7998) yield; }
    const s = yield* pack(K, g, x0, z0, X, Z, top, been, wide, H2 ? [hr, hx, hz] : null); yield* stuff(s, Math.min(top, tall)); s.over = over; if (over) s.r = Math.max(s.r, over.r); return s;
  }
  // Полости. Воздух растекается от краёв модели по просветам между кусками; куда он не дошёл, то закрыто со всех сторон: комната без входа, нутро обелиска. Такое место сплошное
  function* stuff(s, tall) {
    const { X, Z, at, lo, hi, box, is } = s, n = at[X * Z], mark = new Uint8Array(n + X * Z), Q = [], [hr, hx, hz] = s.hole || [0, 0, 0], H2 = hr * hr; let work = 0;
    for (let c = 0; c < X * Z; c++) for (let i = at[c] + 1; i < at[c + 1]; i++) { const l = lo[i], h = hi[i], f = is[i], b = [box[i * 4], box[i * 4 + 1], box[i * 4 + 2], box[i * 4 + 3]]; let j = i - 1; for (; j >= at[c] && lo[j] > l; j--) { lo[j + 1] = lo[j]; hi[j + 1] = hi[j]; is[j + 1] = is[j]; box.copyWithin(j * 4 + 4, j * 4, j * 4 + 4); } lo[j + 1] = l; hi[j + 1] = h; is[j + 1] = f; box.set(b, j * 4 + 4); }
    // просвет номер j в клетке c: от верха всего, что ниже, до низа следующего куска
    const under = (c, j) => { let h = -INF; for (let i = at[c]; i < at[c] + j; i++) if (hi[i] > h) h = hi[i]; if (h < 0 && !(H2 && ((c % X + 0.5) * s.g + s.x0 - hx) ** 2 + ((Math.floor(c / X) + 0.5) * s.g + s.z0 - hz) ** 2 < H2)) h = 0; return h; }, above = (c, j) => at[c] + j < at[c + 1] ? lo[at[c] + j] : INF;
    const enter = (c, a, b) => { let h = under(c, 0); /* просвет уже 0,1 — это скат, разрезанный на столбики, а не щель */ for (let j = 0, k = at[c]; k <= at[c + 1]; j++, k++) { const t = k < at[c + 1] ? lo[k] : INF; if (!mark[k + c] && h < tall - 0.02 && Math.min(t, b) - Math.max(h, a) > 0.1) { mark[k + c] = 1; Q.push(c, j); } if (k < at[c + 1] && hi[k] > h) h = hi[k]; } };
    for (let x = 0; x < X; x++) for (const z of [0, Z - 1]) enter(z * X + x, 0, INF); for (let z = 0; z < Z; z++) for (const x of [0, X - 1]) enter(z * X + x, 0, INF);
    while (Q.length) { const j = Q.pop(), c = Q.pop(), a = under(c, j), b = above(c, j), x = c % X; if (x > 0) enter(c - 1, a, b); if (x < X - 1) enter(c + 1, a, b); if (c >= X) enter(c - X, a, b); if (c < X * Z - X) enter(c + X, a, b); if (++work % 9000 === 0) yield; }
    for (let c = 0; c < X * Z; c++) { const e = at[c + 1]; for (let k = at[c], h = under(c, 0); k <= e; k++) { const t = k < e ? lo[k] : tall; if (!mark[k + c] && h < tall - 0.02 && t - h > 0.03) { if (k < e && k > at[c] && t - h < 0.105) { lo[k] = h; if (hi[k] > h) h = hi[k]; continue; } /* под краем следующей ступени: сплошное только под ним, а не вся клетка */ const q = k > at[c] ? k - 1 : k; if (q < e) { if (k > at[c]) { hi[q] = Math.max(hi[q], t); is[q] = 0; } else lo[q] = Math.min(lo[q], -1); if (k > at[c] || h > -INF) box.set([0, 255, 0, 255], q * 4); /* в яме под нижним куском всегда земля: сам кусок от этого шире не становится */ } } if (k < e && hi[k] > h) h = hi[k]; } }
  }
  // переложить списки подряд, клетка за клеткой
  function* pack(K, g, x0, z0, X, Z, top, been, wide, hole) {
    const { head, nx, lo, hi, e, up } = K; let n = 0; for (let c = 0; c < X * Z; c++) for (let i = head[c]; i >= 0; i = nx[i]) n++; const s = new Shape(g, x0, z0, X, Z, n, top); let k = 0; s.hole = hole; if (n > 9000) yield;
    for (let c = 0; c < X * Z; c++) { s.at[c] = k; for (let i = head[c]; i >= 0; i = nx[i]) { const q = i * 4, r = k * 4; s.lo[k] = lo[i]; s.hi[k] = hi[i]; if (lo[i] < s.low) s.low = lo[i]; s.box[r] = Math.floor(e[q] * 255); s.box[r + 1] = Math.ceil(e[q + 1] * 255); s.box[r + 2] = Math.floor(e[q + 2] * 255); s.box[r + 3] = Math.ceil(e[q + 3] * 255); if (been) { s.is[k] = (up[i] && wide(i, c) ? 1 : 0) | (been[i] ? 2 : 0); if (been[i] && Math.abs(hi[i]) > 0.03) s.floors = true; } k++; } if (c % 20000 === 19999) yield; } s.at[X * Z] = k; return s;
  }
  // то же самое сразу, без пауз
  const now = it => { for (;;) { const r = it.next(); if (r.done) return r.value; } };

  // --- форма модели
  class Shape {
    // is: 1 — можно стоять, 2 — дойдёшь пешком. over — та же форма выше tall, крупной сеткой
    constructor(g, x0, z0, X, Z, n, top) { this.g = g; this.x0 = x0; this.z0 = z0; this.X = X; this.Z = Z; this.top = top; this.hole = null; this.over = null; this.floors = false; this.low = -3; this.at = new Int32Array(X * Z + 1); this.lo = new Float32Array(n); this.hi = new Float32Array(n); this.box = new Uint8Array(n * 4); this.is = new Uint8Array(n); this.r = X ? Math.hypot(Math.max(-x0, x0 + X * g), Math.max(-z0, z0 + Z * g)) : 0; }
    col(u, w) { const x = Math.floor((u - this.x0) / this.g), z = Math.floor((w - this.z0) / this.g); return x < 0 || z < 0 || x >= this.X || z >= this.Z ? -1 : z * this.X + x; }
    // пол в клетке c не выше y; mask 2 — только тот, до которого дойдёшь пешком
    tread(c, y, mask) { let h = -INF; if (c >= 0) for (let i = this.at[c]; i < this.at[c + 1]; i++) if (this.is[i] & mask && this.hi[i] <= y && this.hi[i] > h) h = this.hi[i]; return h; }
    // Пол под точкой, сглаженный между соседними клетками: по пандусу поднимаются ровно, а не рывками. -INF — пола модели здесь нет
    floor(u, w, y, mask) {
      const h = this.tread(this.col(u, w), y, mask); if (h === -INF) return h; const g = this.g, x = (u - this.x0) / g - 0.5, z = (w - this.z0) / g - 0.5, i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j; let s = 0, k = 0;
      for (let q = 0; q < 4; q++) { const e = i + (q & 1), f = j + (q >> 1), v = (q & 1 ? a : 1 - a) * (q >> 1 ? b : 1 - b); if (v < 1e-3 || e < 0 || f < 0 || e >= this.X || f >= this.Z) continue; const t = this.tread(f * this.X + e, h + STEP, mask); if (t < h - STEP) continue; s += t * v; k += v; } return k > 0 ? s / k : h;
    }
    // Куда вытолкнуть круг радиуса r с ногами на высоте y: [вправо, вперёд] или null. Ступени до step не мешают
    push(u, w, y, r, tall, step) {
      const g = this.g, x0 = this.x0, z0 = this.z0, { at, lo, hi, box } = this, top = y + step, head = y + tall; let U = u, W = w, hit = false; for (let n = 0; n < 5; n++) {
        let best = 1e-4, bx = 0, bz = 0, deep = false; const i0 = Math.max(0, Math.floor((U - r - x0) / g)), i1 = Math.min(this.X - 1, Math.floor((U + r - x0) / g)), j0 = Math.max(0, Math.floor((W - r - z0) / g)), j1 = Math.min(this.Z - 1, Math.floor((W + r - z0) / g));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let c = j * this.X + i, k = at[c]; k < at[c + 1]; k++) { if (hi[k] <= top || lo[k] >= head) continue; const q = k * 4, xl = x0 + i * g, zl = z0 + j * g, dx = U - clamp(U, xl + box[q] / 255 * g, xl + box[q + 1] / 255 * g), dz = W - clamp(W, zl + box[q + 2] / 255 * g, zl + box[q + 3] / 255 * g), l = Math.sqrt(dx * dx + dz * dz); if (l < 1e-5) { deep = true; continue; } if (r - l > best) { best = r - l; bx = dx / l; bz = dz / l; } }
        if (deep && best < r * 0.5) { const e = this.escape(U, W, y, tall, step); if (!e) return hit ? [U, W] : null; U = e[0]; W = e[1]; hit = true; continue; } if (best <= 1e-4) break; U += bx * best; W += bz * best; hit = true;
      } return hit ? [U, W] : null;
    }
    // тело оказалось внутри стены: ближайшая свободная клетка
    escape(u, w, y, tall, step) { const g = this.g, X = this.X, i = Math.floor((u - this.x0) / g), j = Math.floor((w - this.z0) / g); let b = null, m = INF; for (let r = 1; r < 90 && r * g < m + g; r++) for (let k = -r; k <= r; k++) for (const [a, c] of [[k, -r], [k, r], [-r, k], [r, k]]) { const x = i + a, z = j + c, l = Math.hypot(a, c) * g; if (l >= m || x >= 0 && z >= 0 && x < X && z < this.Z && !this.free(z * X + x, y, tall, step)) continue; m = l; b = [this.x0 + (x + 0.5) * g, this.z0 + (z + 0.5) * g]; } return b; }
    free(c, y, tall, step) { for (let k = this.at[c]; k < this.at[c + 1]; k++) if (this.hi[k] > y + (step || STEP) && this.lo[k] < y + tall) return false; return true; }
    // шар радиуса r вокруг точки: куда его вытолкнуть, [вправо, вверх, вперёд], или null
    ball(u, y, w, r) {
      const A1 = [0, 0, 0, 0]; for (const S of [this, this.over]) {
        if (!S || !S.X) continue; const g = S.g, x0 = S.x0, z0 = S.z0, i0 = Math.max(0, Math.floor((u - r - x0) / g)), i1 = Math.min(S.X - 1, Math.floor((u + r - x0) / g)), j0 = Math.max(0, Math.floor((w - r - z0) / g)), j1 = Math.min(S.Z - 1, Math.floor((w + r - z0) / g));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let c = j * S.X + i, k = S.at[c]; k < S.at[c + 1]; k++) { if (S.hi[k] < y - r || S.lo[k] > y + r) continue; const q = k * 4, xl = x0 + i * g, zl = z0 + j * g, dx = u - clamp(u, xl + S.box[q] / 255 * g, xl + S.box[q + 1] / 255 * g), dy = y - clamp(y, S.lo[k], S.hi[k]), dz = w - clamp(w, zl + S.box[q + 2] / 255 * g, zl + S.box[q + 3] / 255 * g), l = Math.sqrt(dx * dx + dy * dy + dz * dz), d = r - l; if (d <= 0) continue; if (l < 1e-4) { A1[3] = Math.max(A1[3], r); continue; } const f = d * d / l; A1[0] += dx * f; A1[1] += dy * f; A1[2] += dz * f; A1[3] = Math.max(A1[3], d); }
      } const m = A1[3]; if (!m) return null; let l = Math.hypot(A1[0], A1[1], A1[2]); if (l < 1e-6) { const q = Math.hypot(u, w) || 1; return [u / q * m, 0, w / q * m]; } return [A1[0] / l * m, A1[1] / l * m, A1[2] / l * m];
    }
    // доля отрезка до первого препятствия: камере
    ray(a, b, pad) {
      const l = V.dist(a, b); let m = 1; for (const S of [this, this.over]) { if (!S || !S.X) continue; const n = Math.ceil(l / Math.min(0.06, S.g)), { box, g } = S, e = pad / g * 255; for (let i = 1; i <= n; i++) { const t = i / n; if (t >= m) break; const u = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, w = a[2] + (b[2] - a[2]) * t, c = S.col(u, w); if (c < 0) continue; const p = ((u - S.x0) / g - c % S.X) * 255, q = ((w - S.z0) / g - Math.floor(c / S.X)) * 255; for (let k = S.at[c]; k < S.at[c + 1]; k++) { if (y > S.hi[k] + pad || y < S.lo[k] - pad) continue; const j = k * 4; if (p >= box[j] - e && p <= box[j + 1] + e && q >= box[j + 2] - e && q <= box[j + 3] + e) { m = t; break; } } } } return m;
    }
  }

  // --- формы всех моделей одного мира. make(k) → [вершины, условия разреза] или null. Вид режет их порциями через add, а проверки спрашивают сразу: форма считается при первом вопросе
  /* --- столб: ствол дерева. Клеток не нужно: радиус 1, высота top, размер задаёт предмет. Камеру ствол не дёргает */
  class Pole {
    constructor(top) { this.top = top; this.r = 1; this.hole = null; this.floors = false; this.low = -3; }
    floor() { return -INF; }
    push(u, w, y, r, tall, step) { if (y + step > this.top || y + tall < 0) return null; const l = Math.hypot(u, w), q = 1 + r; return l >= q ? null : l < 1e-4 ? [q, 0] : [u / l * q, w / l * q]; }
    ball(u, y, w, r) { const q = this.push(u, w, y, r, 0, 0); return q && [q[0] - u, 0, q[1] - w]; }
    ray() { return 1; }
  }

  // --- брусок: перила. Вбок от x0 до x1, по высоте от y0 до y1, вдоль хода на l в обе стороны
  class Bar {
    constructor(x0, x1, y0, y1, l) { this.x0 = x0; this.x1 = x1; this.y0 = y0; this.top = y1; this.l = l; this.r = Math.hypot(Math.max(Math.abs(x0), Math.abs(x1)), l); this.hole = null; this.floors = false; this.low = -3; }
    floor() { return -INF; }
    push(u, w, y, r, tall, step) { if (y + step >= this.top || y + tall <= this.y0) return null; const { x0, x1, l } = this, a = clamp(u, x0, x1), b = clamp(w, -l, l), dx = u - a, dz = w - b, q = Math.sqrt(dx * dx + dz * dz); return q >= r ? null : q > 1e-4 ? [a + dx / q * r, b + dz / q * r] : [u - x0 < x1 - u ? x0 - r : x1 + r, w]; }
    ball(u, y, w, r) { const { x0, x1, l } = this, dx = u - clamp(u, x0, x1), dy = y - clamp(y, this.y0, this.top), dz = w - clamp(w, -l, l), q = Math.sqrt(dx * dx + dy * dy + dz * dz); if (q >= r) return null; if (q < 1e-4) return [u - x0 < x1 - u ? x0 - r - u : x1 + r - u, 0, 0]; const k = (r - q) / q; return [dx * k, dy * k, dz * k]; }
    ray(a, b, pad) { let t0 = 0, t1 = 1; for (const [i, l, h] of [[0, this.x0, this.x1], [1, this.y0, this.top], [2, -this.l, this.l]]) { const d = b[i] - a[i], p = l - pad - a[i], q = h + pad - a[i]; if (Math.abs(d) < 1e-9) { if (p > 0 || q < 0) return 1; continue; } t0 = Math.max(t0, Math.min(p / d, q / d)); t1 = Math.min(t1, Math.max(p / d, q / d)); if (t0 > t1) return 1; } return t0; }
  }

  class Book {
    constructor(make) { this.make = make; this.m = new Map(); this.lazy = !!make; }
    *add(k, P, o) { if (!this.m.has(k)) this.m.set(k, yield* cut(P, o)); }
    get(k) { let s = this.m.get(k); if (s || !this.lazy) return s; const q = this.make(k); s = q ? now(cut(q[0], q[1])) : new Shape(0.1, 0, 0, 0, 0, 0, 0); this.m.set(k, s); return s; }
  }

  // --- предмет на своём месте: форма, середина и оси. o — точка мира; F и U — вперёд и вверх, s — размер, lay — каждая вершина лежит на рельефе, X — вправо, если модель отражена
  class Thing {
    constructor(shape) { this.shape = shape; this.map = NaN; this.mark = 0; }
    set(o, F, U, s, lay, X) { this.o = o; this.u = U; this.r = X || V.norm(V.cross(U, F)); this.f = X ? F : V.cross(this.r, U); this.s = s || 1; this.lay = !!lay; this.base = V.dot(o, U); return this; }
    loc(P) { const { o, r, u, f, s } = this, a = P[0] - o[0], b = P[1] - o[1], c = P[2] - o[2]; return [(a * r[0] + b * r[1] + c * r[2]) / s, (a * u[0] + b * u[1] + c * u[2]) / s, (a * f[0] + b * f[1] + c * f[2]) / s]; }
    out(p) { const { o, r, u, f, s } = this; return [0, 1, 2].map(i => o[i] + (r[i] * p[0] + u[i] * p[1] + f[i] * p[2]) * s); }
  }

  /* --- мир: кто что загораживает. Предметы приходят из источников: дома, пустоши, валуны, корабль.
     Высоты везде — расстояние от центра планеты, d — направление от него, y — где сейчас ноги */
  let mark = 0; const S = 2; // сторона клетки, по которым разложены постройки
  class World {
    // env: { R, ground(d), sea(), map() — по какой карте высот считаем }
    constructor(env, make) { this.env = env; this.R = env.R; this.book = new Book(make); this.src = []; this.extra = []; this.live = null; this.road = null; }
    get ready() { return this.book.lazy || !!this.book.done; }
    ground(d) { return this.env.ground(d); }
    // предмет q из модели k; where() → [место, вперёд, вверх, размер, лежит ли по рельефу, вправо]. Пришла новая карта высот — место считается заново
    thing(q, k, where) { const shape = this.book.get(k); if (!shape || !shape.r) return null; let t = q.it; const m = this.env.map ? this.env.map() : null; if (!t || t.map !== m || t.shape !== shape) { if (!t) t = q.it = new Thing(shape); t.shape = shape; t.set(...where()); t.map = m; t.k = k; t.q = q; } return t; }
    // поселения: постройки каждого разложены по клеткам. where(T, b) — как в thing
    towns(L, where) { this.src.push((d, r, out, walk) => { for (const T of L) {
      if (!T.ready || V.dist(T.c, d) * this.R > T.half * 1.35 + r) continue; let g = T.solids; if (!g || g.n !== T.b.length || g.v !== this.book.m.size) { g = T.solids = { n: T.b.length, m: new Map() }; for (const b of T.b) { const s = this.book.get(b.m || b.k); if (!s || !s.r) continue; const l = s.r * b.s + 0.3; for (let i = Math.floor((b.x - l) / S); i <= Math.floor((b.x + l) / S); i++) for (let j = Math.floor((b.z - l) / S); j <= Math.floor((b.z + l) / S); j++) { const k = i * 4096 + j; let c = g.m.get(k); if (!c) g.m.set(k, c = [[], []]); c[0].push(b); if (s.floors || s.hole || b.sea !== undefined || b.lift) c[1].push(b); /* мостки над водой ровные, но под ними не земля */ } } g.v = this.book.m.size; }
      const [x, z] = T.loc(d), q = Math.max(0, r - 0.3); for (let i = Math.floor((x - q) / S); i <= Math.floor((x + q) / S); i++) for (let j = Math.floor((z - q) / S); j <= Math.floor((z + q) / S); j++) { const c = g.m.get(i * 4096 + j); if (c) for (const b of c[walk ? 1 : 0]) { const t = this.thing(b, b.m || b.k, () => where(T, b)); if (t && t.mark !== mark) { t.mark = mark; out.push(t); } } }
    } }); }
    // Россыпь вдоль дорог: опоры и ворота мостов, фонари, перила. name — какую прежнюю россыпь она заменяет: с новой картой высот всё встаёт заново.
    // L: { d — направление, r — радиус, at() → [место, вперёд, вверх, размер], k — модель или shape — готовая форма }. Стоять на них незачем, корабль проходит выше
    strew(name, L) {
      const R = this.R, g = 4, m = new Map(), key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + k + 512, cells = (d, r, f) => { const [a, b, c] = d, i1 = Math.floor((a * R + r) / g), j1 = Math.floor((b * R + r) / g), k1 = Math.floor((c * R + r) / g); for (let i = Math.floor((a * R - r) / g); i <= i1; i++) for (let j = Math.floor((b * R - r) / g); j <= j1; j++) for (let k = Math.floor((c * R - r) / g); k <= k1; k++) f(key(i, j, k)); };
      for (const q of L) cells(q.d, q.r, e => { const c = m.get(e); if (c) c.push(q); else m.set(e, [q]); });
      const f = (d, r, out, walk) => { if (!walk) cells(d, r, e => { const c = m.get(e); if (c) for (const q of c) { if (V.dist(q.d, d) * R > q.r + r) continue; const t = q.shape ? q.it || (q.it = new Thing(q.shape).set(...q.at())) : this.thing(q, q.k, q.at); if (t && t.mark !== mark) { t.mark = mark; if (!t.k) t.k = name; out.push(t); } } }); }; f.low = true; f.strewn = name; this.src = this.src.filter(q => q.strewn !== name); if (L.length) this.src.push(f);
    }
    // всё, что ближе r к точке; walk — только то, на что можно взойти, fly — только то, что стоит на пути корабля (кроны он раздвигает)
    list(d, r, walk, fly) { const out = []; mark++; for (const f of this.src) if (!fly || !f.low) f(d, r, out, walk, fly); for (const t of this.extra) if ((!walk || t.shape.floors) && !fly && V.dist(V.norm(t.o), d) * this.R < t.shape.r * t.s + r) out.push(t); if (this.live && !fly) for (const t of this.live) if (V.dist(V.norm(t.o), d) * this.R < t.shape.r * t.s + r) out.push(t); return out; }

    // Высота, на которой стоит тело: земля, пол модели или дорога. Без y — самый верхний пол, до которого доходят пешком. L — готовый список предметов рядом; all — считая и то, на что можно лишь запрыгнуть или сесть: ящик, бревно, лавку
    floor(d, y, road, all, L) {
      const g = this.ground(d), any = y === undefined; let best = -INF, hole = false; for (const t of L || this.list(d, 0, !all)) {
        const s = t.shape, c = V.dot(d, t.u); if (c < 0.5) continue; if (t.lay) { const p = t.loc(V.mul(d, V.dot(t.o, d))), f = s.floor(p[0], p[2], any ? INF : (y - g + STEP) / t.s, any ? 2 : 1); if (f > -INF) best = Math.max(best, g + f * t.s); continue; }
        let q = any ? g : y, f = -INF; for (let i = 0; i < 3; i++) { const p = t.loc(V.mul(d, q)); if (!i && s.hole && (p[0] - s.hole[1]) ** 2 + (p[2] - s.hole[2]) ** 2 < s.hole[0] ** 2) hole = true; f = s.floor(p[0], p[2], any ? INF : p[1] + (y - q) * c / t.s + STEP / t.s, any ? 2 : 1); if (f === -INF) break; const n = (t.base + f * t.s) / c; if (Math.abs(n - q) < 0.15) { q = n; break; } q = n; } if (f > -INF) best = Math.max(best, q); // у высоких этажей место под ногами сдвинуто: вертикали модели и планеты расходятся
      } if (road && this.road) { const h = this.road(d); if (h && (any || h <= y + 0.45) && (!hole || h > g + 0.15)) best = Math.max(best, h); } /* над ямой дорога считается, только если это мост */ this.dug = hole; /* под ногами яма: ни земли, ни моря в ней нет */ return hole ? best > -INF ? best : g - 2 : Math.max(g, best);
    }
    // Вытолкнуть тело из стен: новое направление. r — толщина, tall — рост
    push(d, y, r, tall, L) {
      let D = d; const h = tall || TALL; for (let n = 0; n < 3; n++) { let any = false; for (const t of L || this.list(D, r)) { const s = t.shape, P = V.mul(D, y), p = t.loc(P), v = t.lay ? (y - this.ground(D)) / t.s : p[1]; if (v > s.top || v < s.low - h / t.s || Math.abs(p[0]) > s.r + r / t.s || Math.abs(p[2]) > s.r + r / t.s) continue; const q = s.push(p[0], p[2], v, r / t.s, h / t.s, STEP / t.s); if (q) { D = V.norm(t.out([q[0], p[1], q[1]])); any = true; } } if (!any) break; } return D;
    }
    // Пройти от d (ноги на высоте y) со скоростью v за время dt. Шажки короткие: ни сквозь стену, ни мимо ступени. feet — идёт, а не плывёт и не летит в прыжке.
    // → [куда пришёл, на какой высоте, что помешало: 0 — ничего, 1 — стена, 2 — круча]
    walk(d, y, v, dt, r, tall, feet) {
      const step = V.len(v) * dt, n = Math.max(1, Math.ceil(step / 0.07)); let hit = 0;
      for (let i = 0; i < n; i++) {
        const to = V.norm(V.mad(d, v, dt / n / this.R)), g = this.ground(to); if (feet && step > 1e-5 && g - y > step / n * 1.7 && Math.abs(g - this.floor(to, y, true, true)) < 0.01 && !(g - y < 0.5 && this.road && this.road(to))) return [d, y, 2];
        d = this.push(to, feet ? clamp(this.floor(to, y, true, true), y, y + STEP) : y, r, tall); if (d !== to) hit = 1; /* нога уже на следующей ступени: по ней и судим, что мешает */ if (feet) { const h = this.floor(d, y, true, true); if (h > y - STEP) y = h; }
      }
      return [d, y, hit];
    }
    // судно или сходни, на которых стоит тело: low — высота пола под ним. В прыжке он ниже ступней
    under(d, y, low) { if (this.live) for (const t of this.live) { const p = t.loc(V.mul(d, low)), f = t.shape.floor(p[0], p[2], p[1] + STEP, 1); if (f > -INF && Math.abs(p[1] - f) < 0.07 && y - low < 1.2) return t; } return null; }
    // Насколько тело вошло в стену: [глубина, предмет] или null. P — где ступни, r — толщина, tall — рост
    touch(P, r, tall) { let b = null; const d = V.norm(P); for (const t of this.list(d, r)) { const s = t.shape, p = t.loc(P), v = t.lay ? (V.len(P) - this.ground(d)) / t.s : p[1]; if (v > s.top) continue; const q = s.push(p[0], p[2], v, r / t.s, tall / t.s, STEP / t.s), l = q ? Math.hypot(q[0] - p[0], q[1] - p[2]) * t.s : 0; if (l > (b ? b[0] : 0)) b = [l, t]; } return b; }
    // Предмет, внутри которого точка p, или null
    inside(p, r) { for (const t of this.list(V.norm(p), r)) if (!t.lay) { const q = t.loc(p), s = t.shape, w = s.ball(q[0], q[1], q[2], r / t.s); if (w && Math.hypot(...w) > r / t.s * 0.6) return t; } return null; }
    // Доля пути от a до b (точки мира) до первой стены
    ray(a, b, pad) { let m = 1; const l = V.dist(a, b), c = V.lerp(a, b, 0.5); for (const t of this.list(V.norm(c), l / 2 + 0.3)) { const s = t.shape, p = t.loc(a), q = t.loc(b); if (t.lay || Math.min(p[1], q[1]) > s.top + 0.2) continue; m = Math.min(m, s.ray(p, q, (pad || 0.05) / t.s)); } return m; }
    // Шар радиуса r в точке P: на сколько его сдвинуть, чтобы он не был в стене, или null
    bump(P, r) { let Q = P, hit = false; for (let n = 0; n < 4; n++) { let any = false; for (const t of this.list(V.norm(Q), r, false, true)) { const s = t.shape, p = t.loc(Q); if (t.lay || p[1] > s.top + r / t.s || p[1] < -r / t.s) continue; const q = s.ball(p[0], p[1], p[2], r / t.s); if (!q) continue; Q = V.mad(V.mad(V.mad(Q, t.r, q[0] * t.s), t.u, q[1] * t.s), t.f, q[2] * t.s); any = hit = true; } if (!any) break; } return hit ? V.sub(Q, P) : null; }
  }

  KS.Solid = { cut, now, Shape, Pole, Bar, Book, Thing, World, STEP, TALL };
})(typeof window !== 'undefined' ? window : globalThis);
