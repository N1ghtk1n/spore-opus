/* Полотно дорог особых планет: одна поверхность через развилки, мосты и причалы.
   Каждая дорога — ряды точек поперёк пути. У точки есть место в раскладке плитки (поперёк и вдоль), расстояние до кромки и высота.
   Развилка. Кромка у сходящихся дорог общая и скруглена. Плитка сквозной дороги продолжается в устье ветки до порога — ровной черты
   поперёк ветки, а за порогом ветка начинается с целого ряда. Мост и причал несут то же полотно, а не свой рисунок: раскладка подогнана
   так, что пролёт начинается и кончается на шве. Между землёй и настилом — насыпь.
   Файл ничего не рисует: отдаёт сетки, их красит шейдер lane. */
(root => {
  'use strict';
  const KS = root.KS, { V, clamp, lerp, smooth } = KS, { SPAN, BROAD } = KS.Paths;
  // Для каждой планеты: шаг рисунка вдоль (в пролёте моста их целое число), ширина порога, полуширина полотна на мосту и на причале, за сколько до моста меняется материал
  const STEP = [1.25, 2.5, 5 / 14, 1.25, 0.625, 2.5, 1.25], SILL = [0.36, 0.3, 0, 0, 0.5, 0, 0], DECK = [1, 1, 1.05, 0.96, 1.07, 1.31, 1.02], PIER = [1.17, 1.18, 1.2, 1.22, 1.15, 1.31, 1.18], EASE = [1.2, 1.2, 4, 1.6, 1.2, 1.2, 2.4];
  const RAIL = [1.1, 1.12, 1.3, 1.05, 1.13, 1.4, 1.12]; // где стоят перила
  const STREET = 1.15, CITY = { citadel: 20, suburb: 7.5, road: 7.5 }, RAMP = 5.8, TOP = 7.5, FOOT = 13.7; // улицы Безмолвия: полуширина и докуда под них заходит шоссе (кратно шагу плит); докуда целы плиты эстакады, где верх и низ её въезда
  const FIL = 1.3, U = [-1, -0.85, -0.62, -0.32, 0, 0.32, 0.62, 0.85, 1], CLEAR = 9; // FIL — радиус скругления; U — где поперёк дороги стоят точки; CLEAR — «порога рядом нет»

  // Общая кромка двух дорог со скруглением. a и b — расстояния до них, внутри меньше нуля
  const union = (a, b, r) => Math.max(r, Math.min(a, b)) - Math.hypot(Math.max(r - a, 0), Math.max(r - b, 0));

  class Road {
    constructor(R) { this.R = R; this.d = []; this.v = []; this.H = []; this.k = []; this.w = []; this.z = []; this.on = []; this.ends = [null, null]; this.butt = false; }
    add(d, v, H, k, w) { this.d.push(d); this.v.push(v); this.H.push(H); this.k.push(k); this.w.push(w); }
    // касательные и поперечины; на изломе моста поперечина длиннее, чтобы кромка не ступалась
    done() { const n = this.d.length, L = this.v[n - 1], dir = (i, j) => V.norm(V.tangent(V.sub(this.d[j], this.d[i]), this.d[i])); this.L = L; this.f = []; this.x = []; this.m = []; for (let i = 0; i < n; i++) { const a = dir(Math.max(0, i - 1), Math.max(1, i)), b = i < n - 1 ? dir(i, i + 1) : a, f = V.norm(V.tangent(V.add(a, b), this.d[i])); this.f.push(f); this.x.push(V.cross(this.d[i], f)); this.m.push(1 / Math.max(0.8, V.dot(a, f))); } return this; }
    seek(v) { let i = 0, j = this.v.length - 1; while (j - i > 1) { const k = i + j >> 1; if (this.v[k] <= v) i = k; else j = k; } return i; }
    mix(A, v) { const i = this.seek(v), k = clamp((v - this.v[i]) / (this.v[i + 1] - this.v[i] || 1), 0, 1); return lerp(A[i], A[i + 1], k); }
    // точка на пути v (за краями — по прямой), сдвинутая вбок на x
    at(v, x) { const i = this.seek(v), k = (v - this.v[i]) / (this.v[i + 1] - this.v[i] || 1), q = clamp(k, 0, 1); let d = V.lerp(this.d[i], this.d[i + 1], q); if (k !== q) d = V.mad(d, k < 0 ? this.f[i] : this.f[i + 1], (v - this.v[k < 0 ? i : i + 1]) / this.R); return V.norm(x ? V.mad(d, V.norm(V.lerp(this.x[i], this.x[i + 1], q)), x / this.R) : d); }
    // где точка p относительно дороги: [вбок, путь, насколько за краем]. Ищем не дальше span от пути v0
    local(p, v0, span) {
      const { d, v, f, x, R } = this, n = d.length, a = this.seek(v0 - span), b = Math.min(n - 1, this.seek(v0 + span) + 1); let out = null, m = 1e9;
      const g = i => V.dot(V.sub(p, d[i]), f[i]) * R; let g0 = g(a); if (g0 < 0) { const X = V.dot(V.sub(p, d[a]), x[a]) * R; m = Math.hypot(X, g0); out = [X, v[a] + (a ? 0 : g0), a ? 0 : -g0]; }
      for (let i = a; i < b; i++) { const g1 = g(i + 1); if (g0 >= 0 && g1 <= 0) { const k = g0 / (g0 - g1 || 1), c = V.lerp(d[i], d[i + 1], k), X = V.dot(V.sub(p, c), V.norm(V.lerp(x[i], x[i + 1], k))) * R; if (Math.abs(X) < m) { m = Math.abs(X); out = [X, lerp(v[i], v[i + 1], k), 0]; } } g0 = g1; }
      if (g0 > 0) { const X = V.dot(V.sub(p, d[b]), x[b]) * R, l = Math.hypot(X, g0); if (l < m) out = [X, v[b] + (b === n - 1 ? g0 : 0), b === n - 1 ? g0 : 0]; }
      if (!out) { let i = a; for (let j = a; j <= b; j++) if (V.dist(p, d[j]) < V.dist(p, d[i])) i = j; out = [V.dot(V.sub(p, d[i]), x[i]) * R, v[i], 0]; } return out;
    }
  }

  // Все дороги планеты рядами. Настил моста — по его пролётам, от стыка к стыку, причал — ровная площадка над водой
  function roads(net) {
    const R = net.R, k = net.k, W = net.w / 2, gd = net.env.ground, L = [], of = new Map(), quays = new Map();
    for (const t of net.ports) { const q = new Road(R), z = t.quay + 1.3; for (let i = 0; i <= 20; i++) q.add(t.at(-7.5 + i * 0.75, z), i * 0.75, net.sea + 0.5, 1, PIER[k]); q.butt = true; q.quay = t; quays.set(t, q); }
    for (const s of net.strokes) {
      const q = new Road(R), T = s.s[s.s.length - 1], In = (s.in0 || []).slice().reverse(), Out = s.in1 || [], pier = g => g && g.t.quay !== undefined ? g.t : null, t0 = pier(s.g0), t1 = pier(s.g1); if (t0) In.unshift(t0.at(0, t0.quay + 1.3)); if (t1) Out.push(t1.at(0, t1.quay + 1.3));
      const near = v => { let m = 1e9; for (const r of s.runs) m = Math.min(m, v < r.s0 ? r.s0 - v : v > r.s1 ? v - r.s1 : 0); return m; }, onDeck = v => 1 - smooth(0, EASE[k], near(v)), hw = v => lerp(W, DECK[k], 1 - smooth(0, 1.2, near(v)));
      // внутри порта: до уреза воды земля, дальше настил
      const wharf = (t, d) => { const z = t.loc(d)[1], a = 1 - smooth(0, EASE[k] * 0.6, z - t.pier); return [z < t.pier + 0.3 ? net.sea + 0.5 : 0, a, lerp(W, PIER[k], 1 - smooth(0, 1, z - t.pier))]; };
      // город Безмолвия: шоссе сужается до улицы и заходит под неё, а с боков эстакады поднимается по её въезду
      const town = g => g && k === 5 && CITY[g.t.kind] ? g : null, c0 = town(s.g0), c1 = town(s.g1), up = g => g.t.kind === 'road' && Math.abs(Math.sin(g.a)) > 0.5, reach = g => { const T = g.t.T - 1.2, to = up(g) ? RAMP : CITY[g.t.kind], n = Math.ceil((T - to) / 0.8), L = Array.from({ length: n }, (_, i) => lerp(T, to, (i + 1) / n)); if (up(g)) L.push(TOP + 0.05, TOP - 0.05); return L.sort((a, b) => b - a).map(r => g.t.at(Math.sin(g.a) * r, Math.cos(g.a) * r)); };
      if (c0) In.unshift(...reach(c0).reverse()); if (c1) Out.push(...reach(c1)); q.city = [c0 && !up(c0), c1 && !up(c1)];
      const flank = g => (d, v0) => { const [x, z] = g.t.loc(d), r = Math.abs(x * Math.sin(g.a) + z * Math.cos(g.a)); if (!up(g)) return [0, 0, lerp(STREET, W, smooth(g.t.T - 0.5, g.t.T + 3, r))]; const w = lerp(1.27, W, smooth(FOOT, 16.5, r)); if (r > FOOT + 0.02) return [0, 0, w]; const h = (c, y) => Math.hypot(gd(g.t.at(Math.sign(x) * c, 0)) + y, r - c), a = r > TOP - 0.1 ? h(10.6, lerp(0.07, 2.56, clamp((FOOT - r) / 6.2, 0, 1))) : 0, b = r < TOP + 0.1 ? h(5.4, 2.555) : 0; return [Math.max(a, b), 1, w]; }, f0 = c0 ? flank(c0) : t0 ? d => wharf(t0, d) : null, f1 = c1 ? flank(c1) : t1 ? d => wharf(t1, d) : null, span = d => { for (const [c, f] of [[c0, f0], [c1, f1]]) if (c && V.dist(d, c.t.c) * R < c.t.T + 3) return f(d); return null; };
      let v = 0; const l0 = In.reduce((l, d, i) => l + V.dist(d, In[i + 1] || s.p[0]) * R, 0), land = (d, dv, f) => { v += dv; const [H, a, w] = f ? f(d) : [0, 0, W]; q.add(d, v, Math.max(H, net.slope(s, v - l0)), a, w); }; In.forEach((d, i) => land(d, i ? V.dist(d, In[i - 1]) * R : 0, f0));
      // там, где начинается въезд эстакады, полотно переламывается: здесь нужен свой ряд
      const P0 = s.p.slice(), S0 = Array.from(s.s); for (const g of [c0, c1]) if (g && up(g)) { const e = d => { const [x] = g.t.loc(d); return Math.abs(x) - FOOT; }; for (let j = 1; j < P0.length; j++) if (V.dist(P0[j], g.t.c) * R < g.t.T + 3 && e(P0[j - 1]) * e(P0[j]) < 0) { const u = e(P0[j - 1]) / (e(P0[j - 1]) - e(P0[j])); P0.splice(j, 0, V.norm(V.lerp(P0[j - 1], P0[j], u))); S0.splice(j, 0, lerp(S0[j - 1], S0[j], u)); break; } }
      let i = 0; const n = P0.length, dry = to => { for (; i < n && S0[i] < to; i++) { const o = span(P0[i]); q.add(P0[i], l0 + S0[i], Math.max(net.slope(s, S0[i]), o ? o[0] : 0), Math.max(onDeck(S0[i]), o ? o[1] : 0), o ? Math.min(o[2], hw(S0[i])) : hw(S0[i])); } };
      for (const r of s.runs) { const cut = []; for (const [a, , b] of s.slopes) for (const c of [a, b]) if (c < r.s0 - 0.3) cut.push(c); dry(r.s0 - 0.25); for (let j = 0; j < r.n; j++) for (const h of [0, 0.25, 0.5, 0.75]) q.add(V.norm(V.lerp(r.d[j], r.d[j + 1], h)), l0 + r.s0 + (j + h) * SPAN, lerp(r.y[j], r.y[j + 1], h), 1, DECK[k]); q.add(r.d[r.n], l0 + r.s1, r.y[r.n], 1, DECK[k]); while (i < n && S0[i] < r.s1 + 0.25) i++; }
      dry(1e9); v = l0 + T; Out.forEach((d, j) => land(d, V.dist(d, j ? Out[j - 1] : P0[n - 1]) * R, f1)); if (q.d.length < 2) continue; q.done(); q.l0 = l0; q.s = s; q.T = T; of.set(s, q); L.push(q);
      if (t0) q.ends[0] = { road: quays.get(t0), v: 7.5 }; if (t1) q.ends[1] = { road: quays.get(t1), v: 7.5 };
    }
    for (const q of quays.values()) L.push(q.done());
    for (const q of L) if (q.s) for (const [e, o] of [[0, q.s.head], [1, q.s.tail]]) if (o && of.has(o[0]) && !q.ends[e]) { const m = of.get(o[0]); q.ends[e] = { road: m, v: m.l0 + o[0].s[o[1]] }; }
    return L;
  }

  // Развилки: где кончается устье, с какой стороны ветка, какие ветки рядом
  function* forks(L) {
    const J = []; for (const b of L) b.ends.forEach((o, e) => { if (!o) return; const m = o.road, j = { m, b, e, vm: o.v, u: u => e ? b.L - u : u, r: m.mix(m.k, o.v) > 0.5 ? 0.02 : FIL, sd: 0, to: 0 }; let best = 0; for (let u = 1; u < Math.min(12, b.L); u += 0.5) { const [x] = m.local(b.at(j.u(u)), j.vm, 14); if (Math.abs(x) > Math.abs(best)) best = x; if (Math.abs(x) > 1.6) break; } j.sd = Math.sign(best) || 1; j.wm = m.mix(m.w, o.v); m.on.push(j); J.push(j); });
    let c = 0; for (const j of J) { const { m, b } = j, other = b.ends[1 - j.e], lim = Math.min(18, other ? b.L * 0.5 : b.L - 1), gap = j.r < 0.1 ? 0.12 : 0.35; let u = j.wm; for (; u < lim; u += 0.2) { const w = b.mix(b.w, j.u(u)), A = [-w, w].map(x => b.at(j.u(u), x)); if (A.every(p => { const [x, v] = m.local(p, j.vm, 22); return x * j.sd > m.mix(m.w, v) + gap - 1e-3 && -edge(m, p, x, v, null) < 0.04; })) break; } j.to = Math.min(u, Math.max(0.4, lim)); if (++c % 6 === 0) yield; }
    return J;
  }
  // расстояние до ветки развилки j; с другой стороны сквозной дороги её не видно
  const toBranch = (j, p, x) => { if (x * j.sd <= 0) return 99; const [a, v, over] = j.b.local(p, j.u(0), 24); return (over ? Math.hypot(a, over) : Math.abs(a)) - j.b.mix(j.b.w, v); };
  // насколько точка p за общей кромкой дороги m и всех веток у этого места
  const edge = (m, p, x, v) => { let f = Math.abs(x) - m.mix(m.w, v); for (const j of m.on) if (Math.abs(j.vm - v) < 13) f = union(f, toBranch(j, p, x), j.r); return f; };

  // Раскладка вдоль пути: между опорными точками (порог, начало моста) помещается целое число шагов
  function lay(q, k) {
    const P = STEP[k], A = []; q.ends.forEach((o, e) => { if (o) A.push(e ? q.L - q.sill[1] - SILL[k] : q.sill[0] + SILL[k]); }); if (q.s) for (const r of q.s.runs) A.push(q.l0 + r.s0, q.l0 + r.s1); if (q.butt) A.push(0); if (q.city) q.city.forEach((c, e) => { if (c) A.push(e ? q.L : 0); }); A.sort((a, b) => a - b); const K = [], B = []; for (const a of A) if (!B.length || a - B[B.length - 1] > P * 0.4) B.push(a);
    B.forEach((a, i) => K.push(i ? K[i - 1] + Math.max(1, Math.round((a - B[i - 1]) / P)) * P : 0)); if (!B.length) return v => v;
    return v => { if (v <= B[0]) return K[0] + v - B[0]; const n = B.length - 1; if (v >= B[n]) return K[n] + v - B[n]; let i = 0; while (v > B[i + 1]) i++; return lerp(K[i], K[i + 1], (v - B[i]) / (B[i + 1] - B[i])); };
  }

  class Mesh {
    constructor() { this.P = []; this.C = []; this.E = []; this.H = []; this.I = []; this.n = 0; }
    // место, поперёк, вдоль, сила, полуширина, до кромки, за порогом, настил, своё ли место, высота
    put(d, x, y, z, w, e, t, k, cut, h) { this.P.push(...d); this.C.push(x, y, z, w); this.E.push(e, t, k, cut); this.H.push(h); return this.n++; }
    // сетка из рядов по m точек; skip(a, b, c, d) — клетка не нужна
    weave(i0, rows, m, skip) { for (let i = 0; i < rows - 1; i++) for (let j = 0; j < m - 1; j++) { const a = i0 + i * m + j, b = a + 1, c = a + m, d = c + 1; if (!skip || !skip(a, b, c, d)) this.I.push(a, c, d, a, d, b); } }
    piece(R) { if (!this.I.length) return null; const n = this.n; let c = [0, 0, 0], r = 0; for (let i = 0; i < n * 3; i += 3) { c[0] += this.P[i]; c[1] += this.P[i + 1]; c[2] += this.P[i + 2]; } c = V.norm(c); for (let i = 0; i < n * 3; i += 3) r = Math.max(r, V.dist(c, [this.P[i], this.P[i + 1], this.P[i + 2]])); return { P: new Float32Array(this.P), C: new Float32Array(this.C), E: new Float32Array(this.E), H: new Float32Array(this.H), I: new Uint16Array(this.I), c, r: r * R + 0.5 }; }
  }

  // Устье ветки: всё между кромкой сквозной дороги и порогом. Плитка здесь — продолжение сквозной дороги
  function mouth(j, k) {
    const { m, b } = j, M = new Mesh(), W = j.b.mix(b.w, j.u(j.to)) + 2 * j.r + 0.25, nx = Math.ceil(W / 0.34) * 2 + 1, U0 = j.r < 0.1 ? 0 : -1, ny = Math.max(3, Math.ceil((j.to - U0) / 0.4) + 1), near = m.on.filter(o => o !== j && Math.abs(o.vm - j.vm) < 10);
    for (let i = 0; i < ny; i++) { const u = lerp(U0, j.to + 0.06, i / (ny - 1)), v0 = j.u(u); for (let q = 0; q < nx; q++) {
      const p = b.at(v0, lerp(-W, W, q / (nx - 1))), [x, v] = m.local(p, j.vm, 24), wm = m.mix(m.w, v), own = toBranch(j, p, x); let cut = x * j.sd - wm + 0.05; for (const o of near) if (o.sd === j.sd) cut = Math.min(cut, toBranch(o, p, x) - own + 0.02);
      const Hm = m.mix(m.H, v), hb = b.mix(b.H, v0), h = Math.max(Hm ? Hm - Math.max(0, Math.abs(x) - lerp(wm, BROAD[k], m.mix(m.k, v))) * 0.5 : 0, hb); M.put(p, x, m.Y(v), 1, wm, -edge(m, p, x, v), Math.min(0, u - j.to), Math.max(m.mix(m.k, v), b.mix(b.k, v0)), cut, h);
    } }
    const E = M.E; M.weave(0, ny, nx, (a, b, c, d) => [a, b, c, d].every(q => E[q * 4 + 3] < -0.1) || [a, b, c, d].every(q => E[q * 4] < -0.35)); return M;
  }

  // Дорога от порога до порога кусками, чтобы невидимые не рисовать
  function* strip(q, k, R, gd) {
    const [a, b] = q.sill, V0 = [], end = q.L - b; for (let i = 0; i < q.v.length; i++) if (q.v[i] > a + 0.12 && q.v[i] < end - 0.12) V0.push([q.v[i], i]); V0.unshift([a, -1]); V0.push([end, -1]); if (SILL[k] && end - a > 2) V0.push([a + SILL[k], -1], [end - SILL[k], -1]); if (q.butt) for (const v of [0.18, 0.4, q.L - 0.4, q.L - 0.18]) V0.push([v, -1]); V0.sort((x, y) => x[0] - y[0]); if (end - a < 0.3) return;
    for (let i0 = 0; i0 < V0.length - 1; i0 += 44) {
      const M = new Mesh(), n = Math.min(V0.length, i0 + 45) - i0, side = []; for (let i = i0; i < i0 + n; i++) {
        const [v, id] = V0[i], w = q.mix(q.w, v), y = q.Y(v), H = q.mix(q.H, v), kd = q.mix(q.k, v), m = id >= 0 ? q.m[id] : 1, open = q.on.some(j => Math.abs(j.vm - v) < 9), t = Math.min(q.ends[0] ? v - a : CLEAR, q.ends[1] ? end - v : CLEAR), z = q.butt ? 1 : Math.max(smooth(0.9, 1, kd), (q.ends[0] ? 1 : smooth(0, 1.2, v)) * (q.ends[1] ? 1 : smooth(0, 1.2, q.L - v))); // у открытого конца рисунок тает, но не на настиле
        for (const u of U) { const p = q.at(v, u * w * m); let e = w * (1 - Math.abs(u)); if (open) e = Math.max(e, -edge(q, p, u * w, v)); if (q.butt) e = Math.min(e, v, q.L - v); M.put(p, u * w, y, z, w, e, t, kd, CLEAR, H); }
        if (H && kd < 0.999) side.push([v, w * m, H, y, id]);
      }
      M.weave(0, n, U.length); yield M;
      // откос насыпи: от кромки до земли
      if (side.length > 1) { const B = new Mesh(); for (const s of [1, -1]) { let row = 0, last = null; for (const [v, w, H, y] of side) { const g = gd(q.at(v, s * w)), h = H - g; if (h < 0.03 || last !== null && v - last > 2) { if (row > 1) B.weave(B.n - row * 2, row, 2); row = 0; if (h < 0.03) continue; } last = v; row++; const o = h * 0.9 + 0.12; B.put(q.at(v, s * w), 0, y, 1, h, 0, CLEAR, 2, CLEAR, H); B.put(q.at(v, s * (w + o)), 1, y, 1, h, 0, CLEAR, 2, CLEAR, 0); } if (row > 1) B.weave(B.n - row * 2, row, 2); } yield B; }
    }
  }

  // Пролёты и перила. Торцы соседних пролётов скошены под половину угла между ними, на изгибе нет щелей. Перила прерываются там, где с моста уходит или на него приходит другая дорога
  function* spans(net, L) {
    const R = net.R, k = net.k, S = [], rails = [], stops = [], xr = RAIL[k], ang = v => Math.tan(Math.asin(clamp(v, -0.9, 0.9)) / 2), near = q => { const O = q.on.map(j => [j.b, j.u(0), j]); for (const e of q.ends) if (e) for (const j of e.road.on) if (Math.abs(j.vm - e.v) < 8) { if (j.b === q) O.push([j.m, j.vm, j]); else O.push([j.b, j.u(0), j]); } return O.map(([o, v, j]) => [o, v, j.m.at(j.vm), j.r > 0.1 ? 0.7 : 0.2]); };
    for (const q of L) { if (!q.s || !q.s.runs.length) continue; const O = near(q); for (const r of q.s.runs) {
      const A = r.d.map((d, j) => V.mul(d, r.y[j])), F = A.slice(1).map((a, j) => V.norm(V.sub(a, A[j]))); for (let j = 0; j < r.n; j++) {
        const d = V.norm(V.lerp(r.d[j], r.d[j + 1], 0.5)), P = V.mul(V.add(A[j], A[j + 1]), 0.5), f = F[j], X = V.norm(V.cross(d, f)), up = V.cross(f, X), t0 = j ? -ang(V.dot(F[j - 1], X)) : 0, t1 = j < r.n - 1 ? -ang(V.dot(F[j + 1], X)) : 0, h = V.dist(A[j], A[j + 1]) / 2; S.push({ P, F: f, U: up, T: [t0, t1, h / 2.5] });
        const my = O.filter(o => V.dist(o[2], d) * R < 16); for (const s of [1, -1]) {
          const x = s * xr, a = -h + x * t0, b = h + x * t1, n = my.length ? Math.ceil((b - a) / 0.1) : 1, at = z => V.mad(V.mad(P, X, x), f, z), shut = z => { const p = V.norm(at(z)); return !my.some(([o, v, , m]) => { const [u, w, over] = o.local(p, v, 10); return !over && Math.abs(u) < o.mix(o.w, w) + m; }); }, Q = []; let z0 = null;
          for (let i = 0; i <= n; i++) { const z = lerp(a, b, i / n), ok = !my.length || shut(z); if (ok && z0 === null) z0 = z; if (z0 !== null && (!ok || i === n)) { Q.push([z0, ok ? z : z - 0.1]); z0 = null; } }
          for (const [u, v] of Q) { if (v - u < 0.4) continue; rails.push({ P: V.mad(P, f, (u + v) / 2), F: V.mul(f, s), U: up, T: [0, 0, (v - u + 0.03) / 5.06] }); for (const z of [u, v]) if (z > a + 0.05 && z < b - 0.05) stops.push({ P: V.mad(P, f, z), F: V.mul(f, s), U: up, T: [0, 0, 1] }); }
        }
      } } yield; }
    return { spans: S, rails, stops };
  }

  // Всё полотно планеты: сперва устья, потом ветки, потом сквозные дороги, их край ложится сверху
  function* pave(net) {
    const k = net.k, R = net.R, gd = net.env.ground, out = [], push = (M, kind) => { const p = M.piece(R); if (p) { p.kind = kind; out.push(p); } }, L = roads(net); yield; for (const q of L) q.sill = [0, 0]; const J = yield* forks(L); for (const j of J) j.b.sill[j.e] = j.to; for (const q of L) q.Y = lay(q, k); yield;
    let c = 0; for (const j of J) { push(mouth(j, k), 'mouth'); if (++c % 2 === 0) yield; } const rank = q => (q.ends[0] ? 1 : 0) + (q.ends[1] ? 1 : 0); L.sort((a, b) => rank(b) - rank(a));
    for (const q of L) for (const M of strip(q, k, R, gd)) { push(M, 'road'); yield; }
    for (const s of net.rails) { const q = new Road(R); s.p.forEach((d, i) => q.add(d, s.s[i], 0, 0, 0.95)); q.done(); q.sill = [0, 0]; q.Y = v => v; for (const M of strip(q, k, R, gd)) { push(M, 'rail'); yield; } }
    return { pieces: out, roads: L, forks: J, works: yield* spans(net, L) };
  }
  KS.Paving = { pave, STEP, SILL, DECK, PIER, union, Road };
})(typeof window !== 'undefined' ? window : globalThis);
