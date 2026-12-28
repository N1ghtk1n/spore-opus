/* Представления: бои, испытания, советы, смотры и бега. У каждого есть начало, ход и конец: зрители сходятся из округи, занимают места, болеют и расходятся,
   а исход каждый раз свой. Всё считается от времени, поэтому прилететь можно в любую минуту — и застать хоть сбор, хоть развязку. */
(root => {
  'use strict';
  const KS = root.KS, { V, clamp, lerp, smooth, hash, hash01 } = KS, PI = Math.PI, TAU = PI * 2, { sin, cos } = Math, NONE = {};
  const kit = () => KS.Orders.kit, CALM = 0.8, SIT = 0.8; // CALM — шаг зрителя, SIT — за сколько садятся и встают
  // который идёт круг представления и сколько секунд прошло с его начала; соседние площадки живут вразнобой
  const round = (T, C, q) => { const p = hash01(T.seed, 700 + (q || 0)) * C; return t => { const s = t + p, n = Math.floor(s / C); return [s - n * C, n]; }; };
  // ход одного: пришёл к a, пробыл, ушёл в b
  const span = (s, a, b, w) => smooth(a, a + w, s) * (1 - smooth(b - w, b, s));

  // Где зрители проводят время между представлениями: парами, лицом друг к другу, на свободном месте, откуда до входа g идут прямо
  function haunts(T, n, g, r, sd, c) {
    const H = [], o = KS.Civ, way = (x, z) => { const l = Math.hypot(x - g[0], z - g[1]), n = Math.ceil(l / 0.18); for (let i = 0; i <= n; i++) { const X = lerp(g[0], x, i / n), Z = lerp(g[1], z, i / n), k = T.cell(X, Z), far = l * i / n > 1.6; if (k < 0 || T.occ[k] === o.WALL || far && (T.occ[k] === o.KEEP || r[2] && !r[2](X, Z))) return false; } return true; }, bare = (x, z) => { const k = T.cell(x, z); return k >= 0 && (T.occ[k] === o.FREE || T.occ[k] === o.WALK && hash01(sd, k) < 0.4) && Math.hypot(x, z) < T.T + 2 && T.civ.env.height(T.at(x, z)) > 0.05; }, ok = (x, z) => bare(x, z) && way(x, z);
    const off = (x, z, a, b) => { const X = b[0] - a[0], Z = b[1] - a[1], k = clamp(((x - a[0]) * X + (z - a[1]) * Z) / (X * X + Z * Z || 1), 0, 1); return Math.hypot(x - a[0] - k * X, z - a[1] - k * Z); }, aside = (x, z) => off(x, z, g, c) > 0.85 && H.every((p, i) => i % 2 || off(x, z, g, p) > 0.62 && off(p[0], p[1], g, [x, z]) > 0.62); /* не на дороге у тех, кто идёт мимо */ const walk = (x, z) => { let q; const G = KS.Mind.find(T, x, z, g[0], g[1]); do q = G.next(); while (!q.done); const L = q.value; if (!L) return null; let l = 0, a = [x, z]; for (const b of L) { l += Math.hypot(b[0] - a[0], b[1] - a[1]); a = b; } return l < 24 ? L.slice(0, -1) : null; }; // прямо не пройти — в обход
    for (let i = 0; i < n; i += 2) { let P = null, tries = 0; for (let j = 0; j < 260 && !P; j++) { const h = k => hash01(sd + k, i * 97 + j), a = TAU * h(1), l = lerp(r[0], r[1] + j * 0.05, h(2)), b = TAU * h(3), x = g[0] + sin(a) * l, z = g[1] + cos(a) * l, u = [x + sin(b) * 0.36, z + cos(b) * 0.36, b + PI], v = [x - sin(b) * 0.36, z - cos(b) * 0.36, b]; if (!H.every(p => Math.hypot(p[0] - x, p[1] - z) > 1.05) || j % 130 < 100 && !aside(x, z)) continue; const near = j < 130, w = near ? ok(u[0], u[1]) && ok(v[0], v[1]) : bare(u[0], u[1]) && bare(v[0], v[1]) && (!r[2] || r[2](x, z)) && tries++ < 5 && walk(x, z); if (w) { u[3] = v[3] = near ? [] : w; P = [u, v]; T.keep(x, z, 0.75); } } if (!P) { const l = r[0] + 0.45 * i, a = Math.atan2(g[0] - c[0], g[1] - c[1]) + (i % 4 ? 0.12 : -0.12), x = g[0] + sin(a) * l, z = g[1] + cos(a) * l; P = [[x + 0.3, z, -PI / 2, []], [x - 0.3, z, PI / 2, []]]; H.miss = (H.miss || 0) + 1; } H.push(...P); }
    return H;
  }

  // Зрители L и их места S: { x, z, fx, fz, sit, path } — path ведёт от входа до места, sit — сядет или останется стоять. o: gate, r — где бродят, v — шаг, act — подписи
  class Guests {
    constructor(T, L, S, o) {
      this.T = T; this.L = L; this.S = S; this.o = o; this.v = o.v || CALM; this.on = L.map(() => false); // on — кто уже на месте
      const { trail } = kit(), H = this.H = haunts(T, L.length, o.gate, o.r || [1.5, 6], hash(T.seed, 811 + (o.q || 0)), [0, 1].map(k => S.reduce((q, s) => q + (k ? s.z : s.x), 0) / S.length));
      this.W = L.map((a, i) => { const s = S[i], e = s.sit ? T.foot(a, s.x, s.z, s.fx, s.fz) : [s.x, s.z], w = trail([H[i], ...H[i][3], o.gate, ...(s.path || []), e]); let d = 0; while (d < w.len && Math.hypot(w.pt(d)[0] - o.gate[0], w.pt(d)[1] - o.gate[1]) > 0.3) d += 0.1; w.inn = d; w.dur = w.len / this.v + 0.5; w.hs = null; w.key = null; return w; }); T.miss = (T.miss || 0) + (H.miss || 0);
      // через вход проходят по одному, с шагом GAP: туда первыми дальние места, обратно — ближние, и никто никого не обгоняет на лестнице
      const W = this.W, GAP = 0.42 / this.v, { trip } = kit(), n = W.length, by = W.map((_, i) => i).sort((a, b) => (W[b].len - W[b].inn) - (W[a].len - W[a].inn)); const way = S.map(s => (s.path || [])[0] || [s.x, s.z]), one = way.every(p => Math.hypot(p[0] - way[0][0], p[1] - way[0][1]) < 0.1); W.forEach((w, i) => { const p = one ? way[i] : o.gate, l = Math.hypot(p[0] - o.gate[0], p[1] - o.gate[1]) || 1, k = Math.min(1, 0.9 / l), x = lerp(o.gate[0], p[0], k), z = lerp(o.gate[1], p[1], k); let d = 0, m = 9; for (let e = 0; e < w.len; e += 0.04) { const q = w.pt(e), c = Math.hypot(q[0] - x, q[1] - z); if (c < m) { m = c; d = e; } } /* точка за входом, которую не минует никто */ let u = 0; while (u < w.dur && trip(u, w.len, this.v) < d) u += 0.02; w.a = u; u = 0; while (u < w.dur && w.len - trip(u, w.len, this.v) > d) u += 0.02; w.b = u; });
      const lo = Math.max(...by.map((i, k) => W[i].a - k * GAP)), hi = Math.max(...by.map((i, k) => W[i].b - (n - 1 - k) * GAP)); by.forEach((i, k) => { W[i].k = k; W[i].t0 = lo + k * GAP - W[i].a; W[i].t1 = hi + (n - 1 - k) * GAP - W[i].b; }); this.need = Math.max(...W.map(w => Math.max(w.t0, w.t1) + w.dur)) + SIT + 0.5;
    }
    // высота пола на пути от входа: считается один раз и сглажена, по ярусам поднимаются шагом
    high(w, d) {
      const T = this.T, W = T.civ.solid, m = W.env.map ? W.env.map() : 0, D = 0.12; if (!w.hs || w.m !== m || w.key !== W.ready) { const n = Math.ceil((w.len - w.inn) / D) + 2, A = Array.from({ length: n }, (_, i) => { const p = w.pt(w.inn + i * D), q = T.at(p[0], p[1]); return T.floor(q, p[0], p[1]) - T.sole(q, p[0], p[1]); }), B = A.map((h, i) => Math.max(h, i && i < n - 1 ? Math.min(A[i - 1], A[i + 1]) : h, i > 1 && i < n - 2 ? Math.min(A[i - 2], A[i + 2]) : h)); w.hs = B.map((h, i) => { let s = 0, c = 0; for (let j = -2; j <= 2; j++) if (B[i + j] !== undefined) { s += B[i + j]; c++; } return s / c; }); w.m = m; w.key = W.ready; }
      const q = clamp((d - w.inn) / D, 0, w.hs.length - 1.001), i = Math.floor(q); return lerp(w.hs[i], w.hs[i + 1], q - i);
    }
    // s — сколько идёт круг, open — к этому времени все сидят, end — конец: начинают расходиться. react(i, a) → { up, do, act, … }
    draw(E, t, s, open, end, react) {
      const { T, L, S, W, H, v, o, on } = this, { trip, veer } = kit(), A = o.act;
      L.forEach((a, i) => {
        const w = W[i], q = S[i], h = H[i], slack = Math.max(0, open - this.need) * 0.9, t0 = w.t0 + slack * w.k / L.length, t1 = end + w.t1, f = Math.atan2(q.fx, q.fz), late = s - t1 - SIT; a.sill = on[i] = false;
        if (s < t0 || late > w.dur) { const back = late > w.dur ? late - w.dur : 99, m = i ^ 1, two = m < L.length, me = Math.floor(t / 2.6 + (i >> 1) * 0.37) % 2 === (i & 1) ? 1 : 0, g0 = w.at(0)[2], g = back < 1 ? veer(g0 + PI, h[2], smooth(0, 0.9, back)) : s > t0 - 0.6 && s < t0 ? veer(h[2], g0, smooth(t0 - 0.6, t0, s)) : h[2]; T.stand(E, a, h[0], h[1], sin(g), cos(g), { do: two ? me ? hash01(a.q, Math.floor(t / 5.2)) < 0.25 ? 'laugh' : 'talk' : 'listen' : 'look' }, back < 60 ? A.after || A.wait : A.wait); return; }
        const inn = s - t0; if (inn < w.dur || late > 0) { const out = late > 0, d = out ? w.len - trip(late, w.len, v) : trip(inn, w.len, v), p = w.at(d), g = out ? veer(f, p[2] + PI, smooth(0, 0.6, late)) : veer(p[2], f, smooth(w.dur - 0.7, w.dur, inn)); a.sill = !o.flat && d > w.inn; T.stand(E, a, p[0], p[1], sin(g), cos(g), NONE, out ? A.back : A.go, a.sill ? this.high(w, d) : undefined); return; }
        on[i] = true; const R = react(i, a) || NONE; if (!q.sit) { T.stand(E, a, q.x, q.z, q.fx, q.fz, R.st || { do: R.do || 'listen', yaw: R.yaw || 0, pitch: R.pitch || 0 }, R.act || A.sit, o.flat ? undefined : this.high(w, w.len)); return; }
        const k = Math.max(1 - smooth(0, SIT, inn - w.dur), smooth(0, SIT, s - t1), R.up || 0); T.seat(E, a, q.x, q.z, q.fx, q.fz, k, { do: R.do || 'lap', yaw: R.yaw || 0, pitch: R.pitch || 0 }, R.act || A.sit);
      });
    }
  }
  // путь к месту по полукругу: от входа по кругу радиуса r0 до угла a. c — середина
  const arc = (c, r0, a0, a) => { let d = (a - a0) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; const n = Math.max(1, Math.round(Math.abs(d) * r0 / 0.6)); return Array.from({ length: n + 1 }, (_, i) => [c[0] + sin(a0 + d * i / n) * r0, c[1] + cos(a0 + d * i / n) * r0]); };

  // Конец схватки: k 0…1 — упал, лежит, ему подали руку, встал. Одинаков для всех боёв, оружие у каждого своё
  const FALL = 0.95, LIE = 2.6, HELP = 2.2, OVER = FALL + LIE + HELP + 1.4;
  const beaten = (s, L = LIE) => s < 0 ? null : s < FALL + L ? ['fall', clamp(s / FALL, 0, 1), 1, NONE] : s < FALL + L + HELP ? ['rise', clamp((s - FALL - L) / HELP, 0, 1), 1, NONE] : ['bow', clamp((s - FALL - L - HELP) / 1.4, 0, 1), 1, NONE];
  const victor = (s, L = LIE) => s < 0 ? null : s < FALL + 0.6 ? 'raise' : s < FALL + L - 0.3 ? 'cheer' : s < FALL + L + HELP ? ['give', null, 1, NONE] : ['bow', clamp((s - FALL - L - HELP) / 1.4, 0, 1), 1, NONE];

  /* Драка двоих без зрителей: сходятся, N обменов, один падает, второй помогает встать, отдышались — и снова. blow(E, t, u, n, P, M, me) рисует удар.
     o: C — длина обмена, N — сколько их, near — на сколько сближаются (0…1 от хода обмена), poses(u, me) → [поза, подпись], far — расстояние на отдыхе */
  function duel(T, x, z, a, b, o) {
    const C1 = o.C, F0 = 2.4, REST = 5, L = F0 + o.N * C1 + OVER + REST, at = round(T, L, a.q % 97), a0 = hash01(a.q, 5) * TAU, D = KS.Orders.touch(T.k, a, b) / 2 + (o.gap || 0);
    T.scene(x, z, o.r || 4, (E, t) => {
      const [s, n] = at(t), win1 = hash01(n, a.q % 89) < 0.5 ? 0 : 1, f = s - F0, i = clamp(Math.floor(f / C1), 0, o.N - 1), over = f - o.N * C1, turn = over > -C1 ? win1 : hash01(n * 11 + i, a.q % 83) < 0.5 ? 0 : 1, u = clamp(f / C1 - i, 0, 1), w = a0 + 0.11 * ((n % 997) * o.N * C1 + clamp(f, 0, o.N * C1)) /* кружат, пока дерутся, и с того же места начинают снова */, sx = sin(w), sz = cos(w), fight = f > 0 && over < 0, Q = [a, b];
      const P = Q.map((q, j) => {
        const g = j ? -1 : 1, me = j === turn, won = j === win1; let l = o.far, st, act; if (f <= 0) { st = { do: s < 1.3 ? 'point' : ['bow', clamp((s - 1.3) / 1, 0, 1), 1, NONE] }; act = o.act[0]; }
        else if (over < 0) { l = lerp(o.far, D, o.near(u, me)); [st, act] = o.poses(u, me, j, t); }
        else { const h = Math.min(over, OVER), lose = beaten(h), up = victor(h), rest = over - OVER; const close = won ? smooth(FALL + LIE - 2.2, FALL + LIE - 0.2, over) * (1 - smooth(OVER - 0.2, OVER + 1, over)) : 0; l = won ? lerp(lerp(o.far, D, o.near(1, me)), D * 0.55, close) : lerp(o.far, D, o.near(1, me)) + 0.35 * smooth(0, 0.5, over) - 0.35 * smooth(OVER, OVER + 1.2, over); l = lerp(l, o.far, smooth(0, 1.6, rest)); if (rest > 0) { st = { do: won ? 'wipe' : 'dust' }; act = o.act[3]; } else { st = { do: won ? up : lose }; act = won ? over < FALL + LIE ? o.act[1] : 'помогает подняться' : over < FALL + LIE ? o.act[2] : over < FALL + LIE + HELP ? 'поднимается' : 'благодарит за бой'; } }
        return T.stand(E, q, x + sx * l * g, z + sz * l * g, -sx * g, -sz * g, st, act);
      });
      if (o.each) o.each(E, t, P, Q, { fight, u, n: n * 31 + i, me: turn, over, last: i === o.N - 1 }); if (fight) o.blow(E, t, u, n * 31 + i, P, Q, turn); if (over > 0.1 && over < 0.9) { const p = T.pos(x - sx * (win1 ? -1 : 1) * (D + 0.35), z - sz * (win1 ? -1 : 1) * (D + 0.35), 0.06); E.puff(p, 0.7 * (1 - over), 4, 9, n % 50); }
    });
  }

  KS.Arena = { Guests, haunts, round, span, arc, duel, beaten, victor, FALL, LIE, HELP, OVER, CALM, SIT };
})(typeof window !== 'undefined' ? window : globalThis);
