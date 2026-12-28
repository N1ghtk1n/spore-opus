// Набор для постройки: из каких фигур складывается любое здание, судно или вещь, и как чертёж превращается в модель.
// Чертёж — это данные: список материалов и список фигур. Готовые чертежи лежат в library/, здесь — только сами фигуры. Чистая геометрия без WebGL.
// Размеры в единицах мира: 1 = 3,3 м, житель ростом 0,5. Дверь здания и нос машины смотрят по +Z.
(function (root) {
  'use strict';
  const KS = root.KS, { V, lerp, clamp, smooth, Builder } = KS, TAU = 6.28318531, PI = Math.PI, S = Math.sin, K = Math.cos;
  // Четвёртое число цвета: -1 — красится цветом дома, 1 — окно (ночью горит), 2 и больше — светится всегда
  const TINT = -1, WIN = [1, 0.62, 0.24], STONE = [0.26, 0.25, 0.24], WOOD = [0.16, 0.085, 0.04], X = [1, 0, 0];
  const m = (c, k) => V.mul(c, k);

  class B extends Builder {
    quad(a, b, c, d, col, g) { const n = V.norm(V.cross(V.sub(b, a), V.sub(d, a))); for (const p of d === c ? [a, b, c] : [a, b, c, a, c, d]) { this.p.push(...p); this.n.push(...n); this.c.push(...col, g || 0); } return this; }
    tri(a, b, c, col, g) { return this.quad(a, b, c, c, col, g); }
    lathe(L, o) {
      if (this.fine && o.flat && !o.own && !o.lit && !this.crude && (o.seg || 8) >= 9 && L.length > 1) { // купол, шатёр, башня: по кругу — гладко, а кромки, где профиль круто поворачивает, остаются кромками
        const R = L.reduce((a, p) => Math.max(a, p[0]), 0); if (R > 0.5) { const ang = i => Math.atan2(L[i + 1][1] - L[i][1], L[i + 1][0] - L[i][0]); let s = 0; const cut = (a, b) => this.lathe(L.slice(a, b + 1), { ...o, flat: false, seg: Math.max(o.seg, Math.min(28, Math.round(14 + R * 4))), own: true }); for (let i = 1; i < L.length - 1; i++) { let d = Math.abs(ang(i) - ang(i - 1)); d = Math.min(d, TAU - d); if (d > 0.7) { cut(s, i); s = i; } } cut(s, L.length - 1); return this; }
      }
      if (this.fine && !o.flat && !o.own && !o.lit) { const R = L.reduce((a, p) => Math.max(a, p[0]), 0) * (o.scale ? Math.max(Math.abs(o.scale[0]), Math.abs(o.scale[2])) : 1), q = round(R, o.seg || 8); if (q.n !== (o.seg || 8)) return super.lathe(q.k < 1 && !o.arc ? L.map(p => [p[0] * q.k, p[1]]) : L, { ...o, seg: q.n }); } return super.lathe(L, o);
    }
    tube(P, R, o) { if (this.fine && !o.flat) { const r = Math.max(...R), n = o.seg || 7; if (r > 0.018 && r < 0.4 && n > 3) { const q = Math.max(n, Math.min(14, Math.round(6 + r * 28))), k = q > n ? (1 + K(PI / n)) / 2 : 1; o = { ...o, seg: q }; if (k < 1) R = R.map(x => x * k); /* та же толщина в среднем: круглое не вылезает там, где гранёное сидело впритык */ } } return super.tube(P, R, o); }
    // коробка: x, z — середина, y — низ; top — цвет крыши
    box(x, y, z, w, h, d, col, g, top) {
      if (this.fine && !(g >= 0.3)) return chunk(this, (u, t, v) => [x + u, y + t, z + v], w / 2, h, d / 2, this.floor, col, top, g);
      const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, t = y + h;
      this.quad([a, y, e], [b, y, e], [b, t, e], [a, t, e], col, g).quad([b, y, c], [a, y, c], [a, t, c], [b, t, c], col, g).quad([b, y, e], [b, y, c], [b, t, c], [b, t, e], col, g).quad([a, y, c], [a, y, e], [a, t, e], [a, t, c], col, g);
      return this.quad([a, t, e], [b, t, e], [b, t, c], [a, t, c], top || col, top ? 0 : g);
    }
    // плита из n × k кусков: её можно гнуть по рельефу
    slab(x, y, z, w, h, d, col, n, k) {
      const t = y + h, X = i => x + (i / n - 0.5) * w, Q = j => z + (j / k - 0.5) * d, a = X(0), b = X(n), c = Q(0), e = Q(k);
      for (let i = 0; i < n; i++) { const p = X(i), q = X(i + 1); this.quad([p, y, e], [q, y, e], [q, t, e], [p, t, e], col).quad([q, y, c], [p, y, c], [p, t, c], [q, t, c], col); for (let j = 0; j < k; j++) this.quad([p, t, Q(j + 1)], [q, t, Q(j + 1)], [q, t, Q(j)], [p, t, Q(j)], col); }
      for (let j = 0; j < k; j++) { const p = Q(j), q = Q(j + 1); this.quad([b, y, q], [b, y, p], [b, t, p], [b, t, q], col).quad([a, y, p], [a, y, q], [a, t, q], [a, t, p], col); } return this;
    }
    // двускатная крыша, конёк вдоль X; wall — цвет фронтона
    gable(x, y, z, w, h, d, o, col, g, wall, wg) {
      const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, t = y + h, k = o * h / (d / 2), A = a - o, D = b + o;
      this.quad([A, y - k, e + o], [D, y - k, e + o], [D, t, z], [A, t, z], col, g).quad([D, y - k, c - o], [A, y - k, c - o], [A, t, z], [D, t, z], col, g);
      const u = 0.06; this.quad([A, y - k - u, e + o], [D, y - k - u, e + o], [D, y - k, e + o], [A, y - k, e + o], m(col, 0.6), g).quad([D, y - k - u, c - o], [A, y - k - u, c - o], [A, y - k, c - o], [D, y - k, c - o], m(col, 0.6), g);
      if (wall) this.tri([b, y, e], [b, y, c], [b, t - 0.02, z], wall, wg).tri([a, y, c], [a, y, e], [a, t - 0.02, z], wall, wg); return this;
    }
    // то же, но конёк вдоль Z
    gableZ(x, y, z, w, h, d, o, col, g, wall, wg) {
      const a = x - w / 2, b = x + w / 2, c = z - d / 2 - o, e = z + d / 2 + o, t = y + h, k = o * h / (w / 2);
      this.quad([b + o, y - k, e], [b + o, y - k, c], [x, t, c], [x, t, e], col, g).quad([a - o, y - k, c], [a - o, y - k, e], [x, t, e], [x, t, c], col, g);
      if (wall) this.tri([a, y, e - o], [b, y, e - o], [x, t - 0.02, e - o], wall, wg).tri([b, y, c + o], [a, y, c + o], [x, t - 0.02, c + o], wall, wg); return this;
    }
    hip(x, y, z, w, h, d, o, col, g) { const a = x - w / 2 - o, b = x + w / 2 + o, c = z - d / 2 - o, e = z + d / 2 + o, T = [x, y + h, z]; return this.tri([a, y, e], [b, y, e], T, col, g).tri([b, y, c], [a, y, c], T, col, g).tri([b, y, e], [b, y, c], T, col, g).tri([a, y, c], [a, y, e], T, col, g); }
    // плоская панель на стене: side 0 перед, 1 право, 2 зад, 3 лево; u — вдоль стены
    pane(side, u, y, off, w, h, col, g) { const S = [[1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0]][side], q = (k, t) => [S[0] * (u + k) + S[2] * off, t, S[1] * (u + k) + S[3] * off]; return this.quad(q(-w / 2, y), q(w / 2, y), q(w / 2, y + h), q(-w / 2, y + h), col, g); }
    win(side, u, y, off, w, h, frame) { if (frame) this.pane(side, u, y - 0.03, off + 0.012, w + 0.07, h + 0.07, frame); this.wn = (this.wn || 0) + 1; return this.pane(side, u, y, off + 0.022, w, h, WIN, 1.02 + 0.9 * KS.hash01(this.wn, 7)); } // дробная часть — когда окно гаснет
    door(side, u, off, col, w, h) { w = w || 0.32; h = h || 0.6; this.pane(side, u, 0, off + 0.012, w + 0.09, h + 0.06, m(col, 0.45)); return this.pane(side, u, 0, off + 0.022, w, h, col); }
    cyl(x, y, z, r, h, col, g, seg, r2) { r2 = r2 === undefined ? r : r2; if (this.fine && !(g >= 0.3)) { const R = Math.max(r, r2), q = round(R, seg || 8), c = Math.min(0.03, R * 0.16, Math.abs(h) * 0.2); if (r2 > 0.02 && h > 0) { const f = q.k, o = { at: [x, y, z], col, glow: g, seg: q.n, own: true }, e = V.norm([h, r - r2]); this.lathe([[r * f, 0], [r2 * f + (r - r2) * f * c / h, h - c]], o); rim(this, x, y, z, r2 * f, h, c, q.n, col, g, e); return this.lathe([[r2 * f - c, h], [0, h + 0.001]], o); } } this.lathe([[r, 0], [r2, h]], { at: [x, y, z], col, glow: g, seg: seg || 8 }); return this.lathe([[r2, 0], [0, 0.001]], { at: [x, y + h, z], col, glow: g, seg: seg || 8 }); }
    cone(x, y, z, r, h, col, g, seg) { return this.lathe([[r, 0], [0, h]], { at: [x, y, z], col, glow: g, seg: seg || 8, flat: (seg || 8) < 7 }); }
    pole(a, b, r, col, g) { return this.tube([a, b], [r, r], { col, glow: g, seg: 5 }); }
    soft(f) { const s = this.p.length; f(this); (this.thru || (this.thru = [])).push([s, this.p.length]); return this; } // сквозь это проходят: трава, колосья, ткань, рыхлая земля
    wheel(x, y, z, r, col, rim) { this.lathe([[0, -0.035], [r, -0.035], [r, 0.035], [0, 0.035]], { at: [x, y, z], dir: X, col, seg: 12, flat: true }); if (rim) this.lathe([[0, -0.05], [r * 0.5, -0.045], [r * 0.5, 0.045], [0, 0.05]], { at: [x, y, z], dir: X, col: rim, seg: 8 }); return this; }
    // корпус лодки: нос по +Z, вода на y = 0
    hull(L, W, H, col, g, deck, o) {
      const S = [], n = 9, k0 = o && o.stern !== undefined ? o.stern : 0.55; for (let i = 0; i <= n; i++) { const t = i / n, w = W / 2 * Math.pow(Math.sin(Math.PI * (0.5 * k0 + t * (1 - 0.5 * k0))), 0.7), sh = 1 + 0.35 * Math.pow(Math.abs(t - 0.4) * 1.7, 2), z = (t - 0.5) * L; S.push([[-w, H * sh, z], [-w * 0.85, H * 0.3, z], [-w * 0.35, -H * 0.45, z * 0.94], [w * 0.35, -H * 0.45, z * 0.94], [w * 0.85, H * 0.3, z], [w, H * sh, z]]); }
      for (let i = 0; i < n; i++) for (let j = 0; j < 5; j++) this.quad(S[i][j + 1], S[i + 1][j + 1], S[i + 1][j], S[i][j], j === 0 || j === 4 ? col : m(col, 0.7), g);
      this.quad(S[0][0], S[0][1], S[0][4], S[0][5], m(col, 0.8), g); if (deck) for (let i = 0; i < n; i++) { const y = [S[i][0][1] - H * 0.25, S[i + 1][0][1] - H * 0.25]; this.quad([S[i][0][0] * 0.94, y[0], S[i][0][2]], [S[i][5][0] * 0.94, y[0], S[i][5][2]], [S[i + 1][5][0] * 0.94, y[1], S[i + 1][5][2]], [S[i + 1][0][0] * 0.94, y[1], S[i + 1][0][2]], deck); }
      return this;
    }
  }
  // --- близкий взгляд (fine): рёбра скруглены, круглое — круглое
  // Во сколько граней вписать круг радиуса R, если в чертеже их seg. Прежние вершины остаются на месте; если круг заметно шире многоугольника, он чуть ужимается, чтобы не проглотить окна на его гранях
  const round = (R, seg) => { if (R < 0.012 || seg < 7 && R > 0.13) return { n: seg, k: 1 }; const k = Math.min(3, Math.ceil(PI / Math.acos(Math.max(0, 1 - 0.005 / R)) / seg)); if (k < 2) return { n: seg, k: 1 }; const q = R * (1 - K(PI / seg)); return { n: seg * k, k: q < 0.02 ? 1 : 1 - (q - 0.012) / R }; };
  // скруглённый край крышки: полоса от стенки к верху, нормали поворачиваются плавно
  const rim = (b, x, y, z, r, h, c, n, col, g, e) => { const p = (a, q, t) => [x + K(a) * q, y + t, z + S(a) * q], w = a => [K(a) * e[0], e[1], S(a) * e[0]]; for (let i = 0; i < n; i++) { const a = i / n * TAU, d = (i + 1) / n * TAU; for (const [P, N] of [[p(a, r, h - c), w(a)], [p(a, r - c, h), [0, 1, 0]], [p(d, r - c, h), [0, 1, 0]], [p(a, r, h - c), w(a)], [p(d, r - c, h), [0, 1, 0]], [p(d, r, h - c), w(d)]]) { b.p.push(...P); b.n.push(...N); b.c.push(...col, g || 0); } } };
  // коробка с фасками. q(вбок, вверх, вперёд) — куда попадает точка; low — есть ли дно
  function chunk(b, q, W, h, D, low, col, top, g) {
    const c = Math.min(0.026, W * 0.24, D * 0.24, h * 0.24), o = q(0, 0, 0), ax = [q(1, 0, 0), q(0, 1, 0), q(0, 0, 1)].map(p => V.norm(V.sub(p, o))), y0 = low ? c : 0, put = (P, N, cc, gg) => { let I = P.length > 3 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]; const f = V.cross(V.sub(P[1], P[0]), V.sub(P[2], P[0])); if (V.dot(f, V.add(V.add(N[0], N[1]), N[2])) < 0) I = I.map((_, i) => I[i - i % 3 + (3 - i % 3) % 3]); for (const i of I) { b.p.push(...P[i]); b.n.push(...N[i]); b.c.push(...cc, gg || 0); } };
    const X = s => m(ax[0], s), Y = s => m(ax[1], s), Z = s => m(ax[2], s), A = W - c, E = D - c, t = h - c, tc = top || col, tg = top ? 0 : g, one = n => [n, n, n, n], big = c > 0.004;
    if (!big) { for (const s of [1, -1]) { put([q(-W, 0, D * s), q(W, 0, D * s), q(W, h, D * s), q(-W, h, D * s)], one(Z(s)), col, g); put([q(W * s, 0, D), q(W * s, 0, -D), q(W * s, h, -D), q(W * s, h, D)], one(X(s)), col, g); } put([q(-W, h, D), q(W, h, D), q(W, h, -D), q(-W, h, -D)], one(Y(1)), tc, tg); if (low) put([q(-W, 0, -D), q(W, 0, -D), q(W, 0, D), q(-W, 0, D)], one(Y(-1)), col, g); return b; }
    for (const s of [1, -1]) { put([q(-A, y0, D * s), q(A, y0, D * s), q(A, t, D * s), q(-A, t, D * s)], one(Z(s)), col, g); put([q(W * s, y0, E), q(W * s, y0, -E), q(W * s, t, -E), q(W * s, t, E)], one(X(s)), col, g); put([q(-A, t, D * s), q(A, t, D * s), q(A, h, E * s), q(-A, h, E * s)], [Z(s), Z(s), Y(1), Y(1)], tc, tg); put([q(W * s, t, -E), q(W * s, t, E), q(A * s, h, E), q(A * s, h, -E)], [X(s), X(s), Y(1), Y(1)], tc, tg);
      for (const r of [1, -1]) { put([q(W * s, y0, E * r), q(A * s, y0, D * r), q(A * s, t, D * r), q(W * s, t, E * r)], [X(s), Z(r), Z(r), X(s)], col, g); put([q(W * s, t, E * r), q(A * s, t, D * r), q(A * s, h, E * r)], [X(s), Z(r), Y(1)], tc, tg); if (low) put([q(W * s, c, E * r), q(A * s, c, D * r), q(A * s, 0, E * r)], [X(s), Z(r), Y(-1)], col, g); }
      if (low) { put([q(-A, c, D * s), q(A, c, D * s), q(A, 0, E * s), q(-A, 0, E * s)], [Z(s), Z(s), Y(-1), Y(-1)], col, g); put([q(W * s, c, -E), q(W * s, c, E), q(A * s, 0, E), q(A * s, 0, -E)], [X(s), X(s), Y(-1), Y(-1)], col, g); } }
    put([q(-A, h, E), q(A, h, E), q(A, h, -E), q(-A, h, -E)], one(Y(1)), tc, tg); if (low) put([q(-A, 0, -E), q(A, 0, -E), q(A, 0, E), q(-A, 0, E)], one(Y(-1)), col, g); return b;
  }
  const INK = [
    { stone: [0.5, 0.58, 0.52], dark: [0.035, 0.07, 0.05], metal: [0.03, 0.2, 0.1], trim: [0.55, 0.42, 0.14], glow: [0.045, 0.9, 0.2] },
    { stone: [0.13, 0.105, 0.075], dark: [0.035, 0.028, 0.022], metal: [0.32, 0.19, 0.03], trim: [0.5, 0.34, 0.06], glow: [1, 0.66, 0.06] },
    { stone: [0.15, 0.07, 0.06], dark: [0.045, 0.016, 0.016], metal: [0.2, 0.02, 0.02], trim: [0.52, 0.45, 0.34], glow: [1, 0.07, 0.03] },
    { stone: [0.15, 0.15, 0.165], dark: [0.02, 0.02, 0.026], metal: [0.05, 0.05, 0.06], trim: [0.36, 0.37, 0.4], glow: [0.72, 0.76, 1] },
    { stone: [0.098, 0.062, 0.054], dark: [0.034, 0.02, 0.02], metal: [0.055, 0.05, 0.054], trim: [0.2, 0.128, 0.072], glow: [1, 0.3, 0.035] }, // Ад: закопчённый камень, железо, кость и огонь
    { stone: [0.2, 0.2, 0.17], dark: [0.04, 0.042, 0.036], metal: [0.16, 0.085, 0.045], trim: [0.3, 0.28, 0.2], glow: [0.35, 1, 0.12] }, // Безмолвие: бетон, гарь, ржавчина и радиация
    { stone: [0.56, 0.54, 0.48], dark: [0.05, 0.046, 0.044], metal: [0.2, 0.2, 0.21], trim: [0.52, 0.36, 0.11], glow: [1, 0.62, 0.2] } // Лукоречье: светлый камень, тёмный камень врага, сталь, золото и огонь очага
  ];
  // --- знаки. У всех общая оправа — дужка сверху и подставка снизу, а внутри своё: росток воли, маска страха, рассечённая капля, треснувший круг
  const SIGN = (() => {
    const arc = (x, y, r, a, b, w, n) => { const o = []; for (let i = 0; i < n; i++) { const p = (k, q) => { const t = lerp(a, b, k / n); return [x + Math.sin(t) * q, y + Math.cos(t) * q]; }; o.push([p(i, r - w), p(i + 1, r - w), p(i + 1, r + w), p(i, r + w)]); } return o; };
    const P = Math.PI, frame = [...arc(0, 0.62, 0.3, -P / 2, P / 2, 0.055, 8), [[-0.42, -0.95], [0.42, -0.95], [0.34, -0.83], [-0.34, -0.83]]];
    return [
      [...frame, ...arc(0, -0.08, 0.66, 0.2 * P, 0.8 * P, 0.075, 8), ...arc(0, -0.08, 0.66, 1.2 * P, 1.8 * P, 0.075, 8), [[0, -0.55], [0.25, -0.08], [0, 0.4], [-0.25, -0.08]]],
      [...frame, [[-0.86, 0.55], [-0.5, -0.72], [-0.36, -0.72], [-0.62, 0.3]], [[0.36, -0.72], [0.5, -0.72], [0.86, 0.55], [0.62, 0.3]], [[-0.46, 0.34], [-0.08, 0.06], [-0.12, 0.24], [-0.4, 0.44]], [[0.08, 0.06], [0.46, 0.34], [0.4, 0.44], [0.12, 0.24]], ...[-0.26, 0, 0.26].map(x => [[x - 0.1, -0.12 - Math.abs(x) * 0.2], [x + 0.1, -0.12 - Math.abs(x) * 0.2], [x, -0.66 + Math.abs(x) * 0.7], [x, -0.66 + Math.abs(x) * 0.7]])],
      [...frame, ...arc(0, -0.08, 0.68, 0.32 * P, 0.86 * P, 0.07, 6), ...arc(0, -0.08, 0.68, 1.14 * P, 1.68 * P, 0.07, 6), [[-0.08, 0.02], [-0.02, 0.34], [-0.02, 0.5], [-0.36, -0.12]], [[-0.36, -0.12], [-0.08, 0.02], [-0.18, -0.16], [-0.32, -0.32]], [[0.06, 0.32], [0.34, -0.12], [0.12, -0.02], [0.02, 0.08]], [[0.34, -0.12], [0.32, -0.34], [0.02, -0.52], [0.12, -0.02]], [[0.02, -0.52], [-0.18, -0.46], [-0.02, -0.2], [0.12, -0.02]]],
      [...frame, ...arc(0, -0.08, 0.62, 0.06 * P, 0.94 * P, 0.06, 10), ...arc(0, -0.08, 0.62, 1.06 * P, 1.94 * P, 0.06, 10), [[0.03, 0.46], [0.1, 0.12], [-0.02, 0.1], [-0.05, 0.46]], [[0.1, 0.12], [-0.08, -0.24], [-0.17, -0.2], [-0.02, 0.1]], [[-0.08, -0.24], [0.06, -0.62], [-0.02, -0.62], [-0.17, -0.2]]],
      [...arc(0, 0.12, 0.74, 0.6 * P, 1.4 * P, 0.1, 9), [[0.6, -0.1], [0.82, -0.1], [0.98, 0.62], [0.98, 0.62]], [[-0.82, -0.1], [-0.6, -0.1], [-0.98, 0.62], [-0.98, 0.62]], [[0, -0.36], [0.27, 0.02], [0.02, 0.78], [-0.27, 0.02]], [[-0.09, -0.6], [0.09, -0.6], [0, -1.02], [0, -1.02]]],
      [0, 1, 2].flatMap(k => arc(0, 0, 0.62, P + k * TAU / 3 - P / 6, P + k * TAU / 3 + P / 6, 0.36, 4)).concat(arc(0, 0, 0.08, 0, TAU, 0.08, 8)), // Безмолвие: знак радиации
      [...arc(0, 0, 0.84, 0, TAU, 0.07, 20), ...[0, 1, 2, 3, 4, 5, 6, 7].map(k => { const a = k * P / 4, L = k % 2 ? 0.34 : 0.64, s = [Math.sin(a), Math.cos(a)], t = [s[0] * L, s[1] * L]; return [[-s[1] * 0.1, s[0] * 0.1], t, t, [s[1] * 0.1, -s[0] * 0.1]]; })] // Лукоречье: кольцо и вечерняя звезда
    ];
  })();
  // положить знак на плоскость: o — середина, x и y — оси (их длина — размер)
  const sign = (b, k, o, x, y, col, g) => { for (const q of SIGN[k]) { const P = q.map(p => V.mad(V.mad(o, x, p[0]), y, p[1])); b.quad(P[0], P[1], P[2], P[3], col, g); } return b; };
  const svg = k => `<svg class="sign" viewBox="-1.05 -1.05 2.1 2.1" aria-hidden="true"><path fill="rgb(${KS.U.ORDERS[k].col.map(c => Math.round(255 * Math.pow(c, 0.6))).join()})" d="${SIGN[k].map(q => 'M' + q.map(p => p[0].toFixed(3) + ' ' + (-p[1]).toFixed(3)).join('L') + 'Z').join('')}"/></svg>`;
  // --- общие заготовки
  // Строитель без дыр: у труб закруглены концы, у коробок и цилиндров, приподнятых над землёй, есть дно
  class Solid extends B {
    tube(path, radii, o) {
      const n = path.length - 1; if (o.open || n < 1) return super.tube(path, radii, o); const P = path.slice(), R = radii.slice(), cap = (p, q, r) => { const d = V.norm(V.sub(p, q)); return [V.mad(p, d, r * 0.34), V.mad(p, d, r * 0.5)]; };
      if (radii[n] > 0.03) { P.push(...cap(path[n], path[n - 1], radii[n])); R.push(radii[n] * 0.72, radii[n] * 0.02); } if (radii[0] > 0.03) { P.unshift(...cap(path[0], path[1], radii[0]).reverse()); R.unshift(radii[0] * 0.02, radii[0] * 0.72); } return super.tube(P, R, o);
    }
    box(x, y, z, w, h, d, col, g, top) { if (this.fine && !(g >= 0.3)) { this.floor = y > 0.05 || this.light; super.box(x, y, z, w, h, d, col, g, top); this.floor = false; return this; } super.box(x, y, z, w, h, d, col, g, top); const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2; return y > 0.05 || this.light ? this.quad([a, y, c], [b, y, c], [b, y, e], [a, y, e], col, g) : this; }
    cyl(x, y, z, r, h, col, g, seg, r2) { super.cyl(x, y, z, r, h, col, g, seg, r2); return y > 0.05 ? this.lathe([[0, 0], [r, 0]], { at: [x, y, z], col, glow: g, seg: seg || 8 }) : this; }
    cone(x, y, z, r, h, col, g, seg) { super.cone(x, y, z, r, h, col, g, seg); return y > 0.05 ? this.lathe([[0, 0], [r, 0]], { at: [x, y, z], col, glow: g, seg: seg || 8 }) : this; }
  }
  // Дальняя точка уже построенного (числа b.p с s по e) на луче из o вдоль d: по ней окна, глаза и трещины ложатся на саму стену
  const cast = (b, [s, e], o, d) => { let best = 0; for (let i = s; i < e; i += 9) { const p = b.p, A = [p[i], p[i + 1], p[i + 2]], x = [p[i + 3] - A[0], p[i + 4] - A[1], p[i + 5] - A[2]], y = [p[i + 6] - A[0], p[i + 7] - A[1], p[i + 8] - A[2]], h = V.cross(d, y), q = V.dot(x, h); if (Math.abs(q) < 1e-9) continue; const w = V.sub(o, A), u = V.dot(w, h) / q; if (u < -1e-4 || u > 1.0001) continue; const k = V.cross(w, x), v = V.dot(d, k) / q; if (v < -1e-4 || u + v > 1.0001) continue; best = Math.max(best, V.dot(y, k) / q); } return V.mad(o, d, best); };
  // четырёхугольник на стене: a — куда смотрит (0 — вперёд), углы [вбок, высота]
  const patch = (b, on, a, q, col, g, off) => { const d = [Math.sin(a), 0, Math.cos(a)], P = q.map(([u, y]) => V.mad(cast(b, on, [d[2] * u, y, -d[0] * u], d), d, off || 0.03)); return b.quad(P[0], P[1], P[2], P[3], col, g); };
  const G = 2.6, ring = (b, y, r, t, col, g, seg, x, z) => b.lathe([[r - t, y], [r, y - t], [r + t, y], [r, y + t], [r - t, y]], { at: [x || 0, 0, z || 0], col, glow: g, seg: seg || 18 });
  const arch = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n)); // точки дуги
  // светящийся поясок на башне: P — её профиль [радиус, высота], по нему пояс прилегает к стене
  const belt = (b, P, y, h, col, seg, x, z) => { const at = q => { let i = 0; while (i < P.length - 2 && P[i + 1][1] < q) i++; const [r0, y0] = P[i], [r1, y1] = P[i + 1]; return lerp(r0, r1, (q - y0) / (y1 - y0)); }; return b.lathe([[at(y) - 0.02, y - 0.001], [at(y) + 0.02, y], [at(y + h) + 0.02, y + h], [at(y + h) - 0.02, y + h + 0.001]], { at: [x || 0, 0, z || 0], col, glow: 2.2, seg: seg || 10 }); };
  const pane = (b, s, u, y, off, w, h, col) => b.pane(s, u, y, off + 0.02, w, h, col, 2.1);
  const rock = (b, x, z, r, h, col, lean, seg) => { const l = lean || [0, 0]; return b.lathe([[r, -0.6], [r * 0.86, h * 0.3], [r * 0.5, h * 0.72], [0, h]], { at: [x, 0, z], dir: [l[0], 1, l[1]], col, seg: seg || 5, flat: true }); };
  const gem = (b, x, y, z, r, h, dir, col, g) => b.lathe([[r * 0.7, 0], [r, h * 0.22], [r * 0.8, h * 0.72], [0, h]], { at: [x, y, z], dir, col, glow: g || 0, seg: 6, flat: true });
  // плавная кривая через точки: n отрезков между соседними
  const curl = (pts, n) => { const o = [], p = i => pts[Math.max(0, Math.min(pts.length - 1, i))]; for (let i = 0; i + 1 < pts.length; i++) for (let j = 0; j < n; j++) { const t = j / n, a = p(i - 1), q = p(i), c = p(i + 1), d = p(i + 2); o.push(q.map((v, k) => 0.5 * (2 * v + (c[k] - a[k]) * t + (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * t * t + (3 * v - a[k] - 3 * c[k] + d[k]) * t * t * t))); } o.push(pts[pts.length - 1]); return o; };
  // рог, клык, шип: гнётся плавно и сходится в остриё
  const bone = (b, pts, r, col, seg) => { const P = curl(pts, pts.length > 3 ? 3 : 4), n = P.length - 1; return b.tube(P, P.map((_, i) => r * Math.pow(1 - i / n, 0.6)), { col, seg: seg || 7 }); };
  // кость ровной толщины: r — толщина у каждой точки
  const limb = (b, pts, r, col, seg) => { const P = curl(pts, 3); return b.tube(P, P.map((_, i) => { const k = Math.min(r.length - 1.001, i / 3), j = Math.floor(k); return lerp(r[j], r[j + 1], k - j); }), { col, seg: seg || 7 }); };
  // Кожа, натянутая на сечения [середина, ось x, ось y]: так ладонь и запястье — одно целое. cut(a, i) — поправка радиуса. Возвращает точку на этой коже
  const hide = (b, R, n, col, cut) => {
    const at = (i, a, k) => { const [c, x, y] = R[i], q = (k || 1) * (cut ? cut(a, i) : 1); return V.add(c, V.add(m(x, Math.cos(a) * q), m(y, Math.sin(a) * q))); }, P = R.map((_, i) => Array.from({ length: n }, (_, j) => at(i, j / n * TAU))), g = (i, j) => P[Math.max(0, Math.min(R.length - 1, i))][(j + n) % n];
    const N = R.map((q, i) => P[i].map((p, j) => { const v = V.norm(V.cross(V.sub(g(i, j + 1), g(i, j - 1)), V.sub(g(i + 1, j), g(i - 1, j)))); return V.dot(v, V.sub(p, q[0])) < 0 ? m(v, -1) : v; }));
    for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < n; j++) for (const [u, v] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { b.p.push(...g(u, v)); b.n.push(...N[u][v % n]); b.c.push(...col, 0); } return at;
  };
  // Череп как одно целое: кожа по сечениям R, а глазницы, ноздри и надбровья вылеплены в ней самой, без приставных колец.
  // ямка: [где, куда смотрит, вдоль чего вытянута, длина, ширина, глубина (меньше нуля — бугор), насколько темнее дно]
  const axes = (N, X) => { N = V.norm(N); X = V.tangent(X, N); return [N, X, V.cross(N, X)]; };
  const carve = (b, R, n, col, cut, pits) => {
    const g = (i, j) => P[Math.max(0, Math.min(R.length - 1, i))][(j + n) % n], T = R.map(() => new Float32Array(n).fill(1)), P = R.map(([c, x, y], i) => Array.from({ length: n }, (_, j) => { const a = j / n * TAU, q = cut(a, i); return V.add(c, V.add(m(x, Math.cos(a) * q), m(y, Math.sin(a) * q))); }));
    for (const [c, N0, X0, w, h, deep, dark] of pits) { const [N, X, Y] = axes(N0, X0); P.forEach((L, i) => L.forEach((p, j) => { const d = V.sub(p, c), u = V.dot(d, X) / w, v = V.dot(d, Y) / h; if (Math.abs(V.dot(d, N)) > w * 1.4 || u * u > 4 || v * v > 6) return; const k = deep < 0 ? Math.exp(-1.6 * (u * u + v * v)) : 1 - KS.smooth(0.22, 1.3, Math.hypot(u, v * (1 + 0.55 * u * u))); if (k < 0.01) return; L[j] = V.mad(p, N, -deep * k); T[i][j] *= 1 - (dark || 0) * k; })); }
    const Q = R.map((q, i) => P[i].map((p, j) => { const v = V.norm(V.cross(V.sub(g(i, j + 1), g(i, j - 1)), V.sub(g(i + 1, j), g(i - 1, j)))); return V.dot(v, V.sub(p, q[0])) < 0 ? m(v, -1) : v; }));
    for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < n; j++) for (const [u, v] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) { const w = v % n; b.p.push(...P[u][w]); b.n.push(...Q[u][w]); b.c.push(...m(col, T[u][w]), 0); }
  };
  // раскосый глаз без зрачка: жар от белёсой середины к тёмно-красным углам. Лежит на дне ямки
  const glare = (b, c, N0, X0, w, h, deep, heat) => { const [N, X, Y] = axes(N0, X0), Z = heat || [[0, [1, 0.2, 0.014], 2.9], [0.5, [1, 0.085, 0.005], 2.7], [1, [0.6, 0.018, 0.002], 2.1]], at = (k, a) => { const u = Math.cos(a) * k, v = Math.sin(a) * k * (1 - 0.6 * u * u); return V.add(V.mad(c, N, h * 0.42 * (1 - k * k) - deep * (1 + 0.75 * k ** 4)), V.add(m(X, u * w), m(Y, v * h))); }, put = (k, a) => { const [q, col, g] = Z[k]; b.p.push(...at(q, a)); b.n.push(...N); b.c.push(...col, g); }; for (let k = 0; k < 2; k++) for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, e = (i + 1) / 14 * TAU; for (const [x, y] of [[k, a], [k + 1, a], [k + 1, e], ...(k ? [[k, a], [k + 1, e], [k, e]] : [])]) put(x, y); } };
  const sink = (b, dy) => { for (let i = 1; i < b.p.length; i += 3) b.p[i] -= dy; };
  // грудная клетка: рёбра сходятся на хребте. n — рёбер, z0 и dz — где они, k(i) — размах
  const ribs = (b, n, z0, dz, k, col) => { const top = i => [0, 4.6 * k(i), z0 + i * dz + 0.42]; for (let i = 0; i < n; i++) { const q = k(i), z = z0 + i * dz, t = top(i); for (const s of [1, -1]) limb(b, [[2.3 * s * q, -0.7, z], [2.8 * s * q, 1.5 * q, z + 0.08], [2.25 * s * q, 3.4 * q, z + 0.22], [1.1 * s * q, 4.42 * q, z + 0.36], [0.12 * s, t[1], t[2]]], [0.17, 0.25, 0.24, 0.2, 0.17], col); b.ball(0.36, { at: t, scale: [1.05, 0.85, 1.15], col: m(col, 0.92), seg: 9, st: 6 }); bone(b, [V.add(t, [0, 0.15, 0]), V.add(t, [0, 0.62, -0.12]), V.add(t, [0, 1.02, -0.42])], 0.17, m(col, 0.88)); } limb(b, Array.from({ length: n }, (_, i) => top(i)), Array(n).fill(0.2), m(col, 0.8)); };

  // --- куда можно взойти: ярусы, ступени, перила. Пол у них ровный, по ним ходят и на них сидят
  // Сектор кольца: радиусы r0..r1, углы a0..a1 (0 — вперёд, дальше вправо), высоты y0..y1. o: top — цвет верха, at — середина, g — свет, step — длина грани, ends: 0 — без торцов
  const sector = (b, r0, r1, a0, a1, y0, y1, col, o) => {
    o = o || {}; const n = Math.max(1, Math.ceil((a1 - a0) * r1 / (o.step || 0.5))) * (b.fine && r1 * (1 - K(Math.min(1, (o.step || 0.5) / r1 / 2))) < 0.02 ? 2 : 1), [cx, cz] = o.at || [0, 0], P = (r, a, y) => [cx + Math.sin(a) * r, y, cz + Math.cos(a) * r], up = [0, 1, 0], put = (A, N, c) => { for (const i of A[2] === A[3] ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) { b.p.push(...A[i]); b.n.push(...N[i]); b.c.push(...c, o.g || 0); } };
    for (let i = 0; i < n; i++) { const a = lerp(a0, a1, i / n), e = lerp(a0, a1, (i + 1) / n), A = [Math.sin(a), 0, Math.cos(a)], E = [Math.sin(e), 0, Math.cos(e)], q = P(r0, e, y1); put([P(r1, a, y1), P(r1, e, y1), q, r0 > 0 ? P(r0, a, y1) : q], [up, up, up, up], o.top || col); put([P(r1, a, y0), P(r1, e, y0), P(r1, e, y1), P(r1, a, y1)], [A, E, E, A], col); if (r0 > 0) put([P(r0, e, y0), P(r0, a, y0), P(r0, a, y1), P(r0, e, y1)], [m(E, -1), m(A, -1), m(A, -1), m(E, -1)], col); if (y0 > 0.05 || b.light) { const z = P(r1, a, y0); put([P(r0, a, y0), P(r0, e, y0), P(r1, e, y0), z], up.map(() => [0, -1, 0]).concat([[0, -1, 0]]), col); } }
    if (a1 - a0 < TAU - 1e-3 && o.ends !== 0) { b.quad(P(r0, a0, y0), P(r1, a0, y0), P(r1, a0, y1), P(r0, a0, y1), col, o.g); b.quad(P(r1, a1, y0), P(r0, a1, y0), P(r0, a1, y1), P(r1, a1, y1), col, o.g); } return b;
  };
  // Брус под любым углом: середина (x, z), вперёд (fx, fz), ширина w, длина l, высоты y0..y1
  const block = (b, x, z, fx, fz, w, l, y0, y1, col, top, g) => { const q = (u, y, v) => [x + fz * u + fx * v, y, z - fx * u + fz * v], a = w / 2, e = l / 2; if (b.fine && !(g >= 0.3) && y1 > y0) return chunk(b, (u, t, v) => q(u, y0 + t, v), a, y1 - y0, e, y0 > 0.05, col, top, g); b.quad(q(-a, y0, e), q(a, y0, e), q(a, y1, e), q(-a, y1, e), col, g).quad(q(a, y0, -e), q(-a, y0, -e), q(-a, y1, -e), q(a, y1, -e), col, g).quad(q(a, y0, e), q(a, y0, -e), q(a, y1, -e), q(a, y1, e), col, g).quad(q(-a, y0, -e), q(-a, y0, e), q(-a, y1, e), q(-a, y1, -e), col, g); if (y0 > 0.05) b.quad(q(-a, y0, -e), q(a, y0, -e), q(a, y0, e), q(-a, y0, e), col, g); return b.quad(q(-a, y1, e), q(a, y1, e), q(a, y1, -e), q(-a, y1, -e), top || col, g); };
  // Лестницы от земли начинаются на две ступени ниже неё (dry: 1 — без них): у широкой постройки земля у края уходит вниз, и нижняя ступень вышла бы высокой
  // Лестница от (x, z) вверх вдоль (fx, fz), ширина w, с высоты y0 на y1. o: rise и run — ступень, base — докуда вниз идёт камень, top — цвет ступеней. Возвращает, где кончилась
  const stairs = (b, x, z, fx, fz, w, y0, y1, col, o) => { o = o || {}; const n = Math.max(1, Math.ceil((y1 - y0) / (o.rise || 0.1) - 1e-6)), h = (y1 - y0) / n, run = o.run || 0.16; for (let i = y0 < 0.05 && !o.dry ? -2 : 0; i < n; i++) block(b, x + fx * run * (i + 0.5), z + fz * run * (i + 0.5), fx, fz, w, run + 0.002, o.base === undefined ? -0.5 : o.base, y0 + h * (i + 1), i % 2 && o.alt || col, o.top); return [x + fx * run * n, z + fz * run * n]; };
  // Ступени на круглый ярус: снаружи (радиус r1, высота y0) внутрь (r0, y1), середина под углом a, полуширина w в единицах. o: rise, base, top, alt, at, in — насколько ступень заходит под ярус
  const flight = (b, r0, r1, a, w, y0, y1, col, o) => { o = o || {}; const n = Math.max(1, Math.ceil((y1 - y0) / (o.rise || 0.11) - 1e-6)), h = (y1 - y0) / n; for (let i = y0 < 0.05 && !o.dry ? -2 : 0; i < n - (o.last ? 0 : 1); i++) { const r = r1 - (r1 - r0) * i / n, e = w / r; sector(b, r0 - (o.in || 0.06), r, a - e, a + e, o.base === undefined ? -0.6 : o.base, y0 + h * (i + 1), i % 2 && o.alt || col, { top: o.top, at: o.at, step: 1 }); } return b; };
  // Скат от A к B (точки [x, высота, z]) шириной w. o: base — низ, th — толщина вместо низа (сходни), top, g
  const ramp = (b, A, B, w, col, o) => { o = o || {}; const l = Math.hypot(B[0] - A[0], B[2] - A[2]), fx = (B[0] - A[0]) / l, fz = (B[2] - A[2]) / l, x = (A[0] + B[0]) / 2, z = (A[2] + B[2]) / 2, a = w / 2, e = l / 2, y0 = o.base === undefined ? -0.5 : o.base, ya = o.th ? A[1] - o.th : y0, yb = o.th ? B[1] - o.th : y0, q = (u, y, v) => [x + fz * u + fx * v, y, z - fx * u + fz * v], g = o.g; b.quad(q(-a, yb, e), q(a, yb, e), q(a, B[1], e), q(-a, B[1], e), col, g).quad(q(a, ya, -e), q(-a, ya, -e), q(-a, A[1], -e), q(a, A[1], -e), col, g).quad(q(a, yb, e), q(a, ya, -e), q(a, A[1], -e), q(a, B[1], e), col, g).quad(q(-a, ya, -e), q(-a, yb, e), q(-a, B[1], e), q(-a, A[1], -e), col, g); if (o.th) b.quad(q(-a, ya, -e), q(a, ya, -e), q(a, yb, e), q(-a, yb, e), col, g); return b.quad(q(-a, B[1], e), q(a, B[1], e), q(a, A[1], -e), q(-a, A[1], -e), o.top || col, g); };
  // Перила по точкам [x, y, z] пола: стойки не реже gap, поручень на высоте h, под ним жердь
  const rail = (b, P, h, r, col, o) => { o = o || {}; const gap = o.gap || 0.7, L = P.map(p => [p[0], p[1] + h, p[2]]); b.tube(L, L.map(() => r), { col: o.top || col, seg: o.seg || 5, glow: o.g || 0 }); if (o.mid !== 0) { const M = P.map(p => [p[0], p[1] + h * 0.52, p[2]]); b.tube(M, M.map(() => r * 0.7), { col, seg: 4 }); } for (let i = 0; i < P.length; i++) { const n = i + 1 < P.length ? Math.max(1, Math.round(V.dist(P[i], P[i + 1]) / gap)) : 1; for (let j = 0; j < n; j++) { const p = j ? V.lerp(P[i], P[i + 1], j / n) : P[i]; b.pole([p[0], p[1] - 0.06, p[2]], [p[0], p[1] + h + (o.knob || 0), p[2]], r * 1.15, col); } } return b; };
  // Выбоина на полу: рваное пятно, от него лучами трещины. y — высота пола
  const scar = (b, x, z, y, l, col, r, g) => { const n = 11, a0 = r.next() * TAU, p = i => { const a = a0 + i / n * TAU, q = l * (i % 2 ? 0.62 : 1) * (0.75 + 0.5 * r.next()); return [x + Math.sin(a) * q, y, z + Math.cos(a) * q]; }, L = Array.from({ length: n }, (_, i) => p(i)); for (let i = 0; i < n; i++) b.tri([x, y, z], L[i], L[(i + 1) % n], col, 0); for (let i = 0; i < 4; i++) { const a = a0 + (i + r.next() * 0.6) / 4 * TAU, e = l * (1.3 + r.next()), s = Math.sin(a), c = Math.cos(a), w = 0.022 + 0.014 * r.next(); b.tri([x + s * l * 0.4 - c * w, y + 0.008, z + c * l * 0.4 + s * w], [x + s * e, y + 0.008, z + c * e], [x + s * l * 0.4 + c * w, y + 0.008, z + c * l * 0.4 - s * w], g || col, g ? 1.5 : 0); } return b; };

  // --- заготовки городов, крепостей и кораблей
  const grid = (b, sides, w, d, y0, floors, step, per, ww, hh, frame) => { for (const s of sides) { const L = s % 2 ? d : w, off = (s % 2 ? w : d) / 2, n = Math.max(1, Math.round(L / per)); for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) b.win(s, (i + 0.5) / n * L - L / 2, y0 + f * step, off, ww, hh, frame); } };
  const beams = (b, w, d, y, h, col) => { // фахверк
    const t = 0.055; h -= 0.035; /* под свесом: вровень с крышей балка вылезала бы наружу */ for (const s of [0, 1, 2, 3]) { const L = s % 2 ? d : w, o = (s % 2 ? w : d) / 2 + 0.008; for (const k of [y, y + h - t]) b.pane(s, 0, k, o, L, t, col); const n = Math.max(2, Math.round(L / 0.55)); for (let i = 0; i <= n; i++) b.pane(s, (i / n - 0.5) * (L - t), y, o, t, h, col); }
  };
  const merlons = (b, x, y, z, w, d, n, col, h) => { const q = w / (n * 2 - 1), k = Math.max(2, Math.round((d / q + 1) / 2)), e = d / (k * 2 - 1); h = h || q * 1.15; for (let i = 0; i < n; i++) for (const s of [1, -1]) b.box(x - w / 2 + q * (i * 2 + 0.5), y - 0.02, z + s * (d / 2 - q * 0.45), q, h, q * 0.9, col); for (let i = 1; i < k - 1; i++) for (const s of [1, -1]) b.box(x + s * (w / 2 - q * 0.45), y - 0.02, z - d / 2 + e * (i * 2 + 0.5), q * 0.9, h, e, col); };
  const ext = (b, P, x0, x1, col, g) => { const n = P.length; for (let i = 0; i < n; i++) { const [z, y] = P[i], [w, h] = P[(i + 1) % n]; b.quad([x0, y, z], [x1, y, z], [x1, h, w], [x0, h, w], col, g); } for (const x of [x0, x1]) for (let i = 1; i < n - 1; i++) b.tri([x, P[0][1], P[0][0]], [x, P[i][1], P[i][0]], [x, P[i + 1][1], P[i + 1][0]], col, g); return b; };
  const loft = (b, R, col, g, ends, skip) => { const n = R[0].length; for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < n; j++) if (!skip || !skip(i, j)) b.quad(R[i][j], R[i][(j + 1) % n], R[i + 1][(j + 1) % n], R[i + 1][j], col, g); if (ends !== 0) for (const L of [R[0], R[R.length - 1]]) for (let i = 1; i < n - 1; i++) b.tri(L[0], L[i], L[i + 1], col, g); return b; };
  const wall = (b, A, B, y0, ya, yb, t, col, g) => { const l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, nx = (B[1] - A[1]) / l * t / 2, nz = -(B[0] - A[0]) / l * t / 2, p = (Q, s, y) => [Q[0] + nx * s, y, Q[1] + nz * s]; for (const s of [1, -1]) b.quad(p(A, s, y0), p(B, s, y0), p(B, s, yb), p(A, s, ya), col, g); b.quad(p(A, 1, ya), p(B, 1, yb), p(B, -1, yb), p(A, -1, ya), m(col, 0.8), g); b.quad(p(A, 1, y0), p(A, -1, y0), p(A, -1, ya), p(A, 1, ya), m(col, 0.7), g); b.quad(p(B, 1, y0), p(B, -1, y0), p(B, -1, yb), p(B, 1, yb), m(col, 0.7), g); if (y0 > 0.05) b.quad(p(A, 1, y0), p(B, 1, y0), p(B, -1, y0), p(A, -1, y0), m(col, 0.7), g); return b; };
  const turn = (x, y, z, a) => { const s = S(a), k = K(a); return (u, v, t) => [x + u * k + v * s, y + t, z - u * s + v * k]; };
  const obox = (b, x, y, z, a, w, h, d, col, top, g) => { const p = turn(x, y, z, a), U = w / 2, D = d / 2; if (b.fine && !(g >= 0.3)) { chunk(b, (u, t, v) => p(u, v, t), U, h, D, y > 0.05, col, top, g); return p; } b.quad(p(-U, D, 0), p(U, D, 0), p(U, D, h), p(-U, D, h), col, g).quad(p(U, -D, 0), p(-U, -D, 0), p(-U, -D, h), p(U, -D, h), col, g).quad(p(U, D, 0), p(U, -D, 0), p(U, -D, h), p(U, D, h), col, g).quad(p(-U, -D, 0), p(-U, D, 0), p(-U, D, h), p(-U, -D, h), col, g).quad(p(-U, D, h), p(U, D, h), p(U, -D, h), p(-U, -D, h), top || col, g); if (y > 0.05) b.quad(p(-U, -D, 0), p(U, -D, 0), p(U, D, 0), p(-U, D, 0), col, g); return p; };
  const crag = (b, x, z, r, h, col, lean, seg) => { const l = lean || [0, 0], n = seg || 6; b.lathe([[r, -0.8], [r * 0.93, h * 0.3], [r * 0.8, h * 0.62], [r * 0.7, h * 0.86], [r * 0.4, h * 0.97], [0, h]], { at: [x, 0, z], dir: [l[0], 1, l[1]], col, seg: n, flat: true }); const a = KS.hash01(Math.round(x * 31 + z * 57 + h * 13), 21) * TAU; b.lathe([[r * 0.62, -0.8], [r * 0.56, h * 0.34], [r * 0.34, h * 0.52], [0, h * 0.56]], { at: [x + S(a) * r * 0.72, 0, z + K(a) * r * 0.72], dir: [l[0], 1, l[1]], col: m(col, 0.86), seg: n - 1, flat: true }); };
  const rope = (b, A, B, sag, r, col, g, n) => b.tube(arch(n || 6, t => { const p = V.lerp(A, B, t); p[1] -= 4 * t * (1 - t) * sag; return p; }), Array((n || 6) + 1).fill(r), { col, glow: g || 0, seg: 4 });
  const prism = (b, P, z0, z1, col, g) => { const n = P.length, q = (p, z) => [p[0], p[1], z]; for (let i = 0; i < n; i++) { const p = P[i], u = P[(i + 1) % n]; b.quad(q(p, z1), q(p, z0), q(u, z0), q(u, z1), col, g); if (i && i + 1 < n) b.tri(q(P[0], z1), q(p, z1), q(u, z1), col, g).tri(q(P[0], z0), q(u, z0), q(p, z0), col, g); } return b; };
  const crate = (b, x, y, z, s, col, rim) => { b.box(x, y, z, s, s, s, col); for (const e of [0, s * 0.88]) b.box(x, y + e, z, s * 1.06, s * 0.12, s * 1.06, rim || m(col, 0.6)); };
  const keg = (b, x, y, z, k, col, dir) => { const at = [x, y, z], T = [[0.12, 0], [0.16, 0.1], [0.165, 0.2], [0.16, 0.3], [0.12, 0.4], [0, 0.401]].map(p => [p[0] * k, p[1] * k]); b.lathe(dir ? [[0, -0.001], ...T] : T, { at, dir, col, seg: 9 }); for (const h of [0.09, 0.29]) b.lathe([[0.162, 0], [0.172, 0.01], [0.172, 0.035], [0.162, 0.045]].map(p => [p[0] * k, (p[1] + h) * k]), { at, dir, col: V.mul([0.075, 0.068, 0.07], 1.6), seg: 9 }); };
  // ================= материалы. Один материал — один цвет: чертёж ссылается на имя, оттенок — множитель к нему
  const MAT = {
    'город.дерево': [0.16, 0.085, 0.04], 'город.доска': [0.27, 0.16, 0.075], 'город.камень': [0.26, 0.25, 0.24], 'город.чернота': [0.025, 0.024, 0.026], 'город.железо': [0.07, 0.072, 0.08], 'город.солома': [0.5, 0.36, 0.13], 'город.кирпич': [0.3, 0.085, 0.05], 'город.белила': [0.75, 0.74, 0.7], 'город.бетон': [0.38, 0.38, 0.39], 'город.стекло': [0.07, 0.14, 0.2], 'город.окно': [1, 0.62, 0.24], 'краска': [1, 1, 1], 'город.сурик': [0.6, 0.06, 0.04], 'город.ржавчина': [0.32, 0.12, 0.05], 'город.смола': [0.05, 0.05, 0.055],
    'ад.огонь': [1, 0.11, 0.01], 'ад.багрец': [0.3, 0.014, 0.012], 'ад.золото': [0.64, 0.36, 0.05], 'ад.сера': [0.72, 0.56, 0.07], 'ад.железо': [0.075, 0.068, 0.07], 'ад.пустота': [0.008, 0.004, 0.004], 'ад.шкура': [0.21, 0.028, 0.02], 'ад.дерево': [0.055, 0.032, 0.022],
    'пепел.бетон': [0.2, 0.2, 0.17], 'пепел.панель': [0.3, 0.295, 0.24], 'пепел.плитка': [0.13, 0.17, 0.145], 'пепел.кирпич': [0.21, 0.09, 0.052], 'пепел.ржавчина': [0.15, 0.075, 0.036], 'пепел.сталь': [0.1, 0.105, 0.098], 'пепел.броня': [0.088, 0.105, 0.05], 'пепел.дерево': [0.052, 0.042, 0.032], 'пепел.доска': [0.15, 0.135, 0.105], 'пепел.пустота': [0.006, 0.007, 0.006], 'пепел.резина': [0.026, 0.026, 0.024], 'пепел.брезент': [0.13, 0.135, 0.09], 'пепел.жёлтая краска': [0.42, 0.33, 0.045], 'пепел.радий': [0.24, 1, 0.09], 'пепел.белила': [0.42, 0.42, 0.36], 'пепел.сажа': [0.03, 0.028, 0.024],
    'край.белый камень': [0.6, 0.585, 0.53], 'край.известняк': [0.44, 0.43, 0.4], 'край.сланец': [0.12, 0.145, 0.19], 'край.дерево': [0.15, 0.085, 0.042], 'край.доска': [0.27, 0.165, 0.085], 'край.солома': [0.4, 0.28, 0.1], 'край.дёрн': [0.085, 0.2, 0.028], 'край.штукатурка': [0.52, 0.45, 0.33], 'край.кирпич': [0.3, 0.12, 0.07], 'край.серый камень': [0.25, 0.25, 0.24], 'край.тёмный камень': [0.15, 0.15, 0.15], 'край.мох': [0.1, 0.14, 0.05], 'край.чёрный камень': [0.034, 0.032, 0.038], 'край.чёрная кладка': [0.06, 0.055, 0.06], 'край.железо': [0.1, 0.098, 0.105], 'край.золото': [0.56, 0.38, 0.1], 'край.зелень': [0.03, 0.13, 0.045], 'край.листва': [0.09, 0.2, 0.03], 'край.молодая листва': [0.14, 0.26, 0.04], 'край.дуб': [0.12, 0.08, 0.05], 'край.огонь': [1, 0.32, 0.05], 'край.свет': [1, 0.62, 0.22], 'край.угли': [1, 0.12, 0.015], 'край.луна': [0.36, 0.95, 0.62], 'край.береста': [0.55, 0.52, 0.44], 'край.серебро': [0.5, 0.5, 0.5], 'край.холст': [0.42, 0.4, 0.36], 'край.вода': [0.42, 0.55, 0.6], 'край.медь': [0.45, 0.2, 0.07], 'край.терракота': [0.44, 0.2, 0.11], 'край.охра': [0.56, 0.38, 0.21], 'край.изразец': [0.05, 0.26, 0.27], 'край.рог': [0.5, 0.45, 0.35], 'край.мгла': [0.17, 0.2, 0.18], 'край.бледный свет': [0.5, 0.95, 0.55], 'край.войлок': [0.56, 0.52, 0.44], 'край.алая ткань': [0.35, 0.06, 0.05], 'край.синяя ткань': [0.09, 0.13, 0.32], 'край.королевский камень': [0.4, 0.385, 0.35], 'край.сталь': [0.42, 0.43, 0.45], 'край.пенька': [0.42, 0.34, 0.2]
  };
  const PAL = { wall: 'стена', roof: 'крыша', roof2: 'вторая крыша', flag: 'цвет флага', flag2: 'второй цвет флага', cloth: 'ткань' }, INKS = { stone: 'камень', dark: 'тёмный камень', metal: 'металл', trim: 'отделка', glow: 'свет' };
  // материал чертежа: [имя или [r, g, b], оттенок, свечение]. 'p.roof' — краска народа, 'c.stone' — краска ордена; вокруг них чертёж одинаков на любой планете
  const tone = (q, bp, P) => { const [n, k, g] = q; let c = n; if (typeof n === 'string') { if (n[0] === 'p' && n[1] === '.') { const v = P || DAY; c = n.slice(2, 6) === 'wall' && n.length > 6 ? v.wall[+n[6]] : n.slice(2, 7) === 'cloth' && n.length > 7 ? v.cloth[+n[7]] : v[n.slice(2)]; } else if (n[0] === 'c' && n[1] === '.') c = INK[bp.ink || 0][n.slice(2)]; else c = MAT[n]; } if (!c) throw new Error('нет материала ' + n); return { c: k === undefined || k === null || k === 1 ? c : m(c, k), g: g || 0 }; };
  // краски, когда народ не назван: ими рисуются карточки библиотеки
  const DAY = { wall: [[0.62, 0.52, 0.38], [0.7, 0.62, 0.5], [0.42, 0.2, 0.14], [0.7, 0.68, 0.64], [0.55, 0.5, 0.44]], roof: [0.36, 0.1, 0.06], roof2: [0.1, 0.16, 0.22], flag: [0.6, 0.09, 0.05], flag2: [0.72, 0.5, 0.1], cloth: [[0.5, 0.12, 0.08], [0.12, 0.26, 0.4], [0.5, 0.38, 0.12], [0.18, 0.34, 0.16]] };

  // ================= фигуры: [название, разряд, что у неё есть, как строится]
  // x y z — место; p — точка, P — ряд точек, L — профиль [радиус, высота]; v — направление, a — угол; C — материал со светом, c — без; остальное — числа
  const F = {
    box: ['Короб', 'корпус', 'x y z w h d C c', (b, x, y, z, w, h, d, q, t) => b.box(x, y, z, w, h, d, q.c, q.g, t && t.c)],
    turnbox: ['Короб под углом', 'корпус', 'x y z a w h d C c', (b, x, y, z, a, w, h, d, q, t) => obox(b, x, y, z, a, w, h, d, q.c, t && t.c, q.g)],
    block: ['Брус', 'корпус', 'x z v2 w l y0 y1 C c', (b, x, z, f, w, l, y0, y1, q, t) => block(b, x, z, f[0], f[1], w, l, y0, y1, q.c, t && t.c, q.g)],
    slab: ['Гибкая плита', 'корпус', 'x y z w h d c nx nz', (b, x, y, z, w, h, d, q, n, k) => b.slab(x, y, z, w, h, d, q.c, n, k)],
    cyl: ['Цилиндр', 'корпус', 'x y z r h C seg r2', (b, x, y, z, r, h, q, seg, r2) => b.cyl(x, y, z, r, h, q.c, q.g, seg || undefined, r2 === null ? undefined : r2)],
    lathe: ['Точёная фигура', 'корпус', 'L p v s3 arc C seg flat', (b, L, at, dir, scale, arc, q, seg, flat) => b.lathe(L, { at: at || undefined, dir: dir || undefined, scale: scale || undefined, arc: arc ? [arc[0], Math.abs(arc[1] - 6.2832) < 1e-4 ? TAU : arc[1]] : undefined, col: q.c, glow: q.g, seg: seg || undefined, flat: !!flat })],
    ball: ['Шар', 'корпус', 'r p s3 C seg st v flat', (b, r, at, scale, q, seg, st, dir, flat) => b.ball(r, { at: at || undefined, scale: scale || undefined, col: q.c, glow: q.g, seg: seg || undefined, st: st || undefined, dir: dir || undefined, flat: !!flat })],
    prism: ['Призма', 'корпус', 'L2 z0 z1 C', (b, L, z0, z1, q) => prism(b, L, z0, z1, q.c, q.g)],
    ext: ['Вытяжка по профилю', 'корпус', 'L2 x0 x1 C', (b, L, x0, x1, q) => ext(b, L, x0, x1, q.c, q.g)],
    loft: ['Оболочка по кольцам', 'корпус', 'R C ends', (b, R, q, e) => loft(b, R, q.c, q.g, e === null ? undefined : e)],
    hull: ['Корпус лодки', 'корпус', 'l w h C c stern', (b, l, w, h, q, t, st) => b.hull(l, w, h, q.c, q.g, t && t.c, st === null || st === undefined ? undefined : { stern: st })],
    gable: ['Двускатная крыша', 'крыша', 'x y z w h d o C C', (b, x, y, z, w, h, d, o, q, t) => b.gable(x, y, z, w, h, d, o, q.c, q.g, t && t.c, t && t.g)],
    gableZ: ['Двускатная крыша вдоль', 'крыша', 'x y z w h d o C C', (b, x, y, z, w, h, d, o, q, t) => b.gableZ(x, y, z, w, h, d, o, q.c, q.g, t && t.c, t && t.g)],
    hip: ['Шатровая крыша', 'крыша', 'x y z w h d o C', (b, x, y, z, w, h, d, o, q) => b.hip(x, y, z, w, h, d, o, q.c, q.g)],
    cone: ['Конус', 'крыша', 'x y z r h C seg', (b, x, y, z, r, h, q, seg) => b.cone(x, y, z, r, h, q.c, q.g, seg || undefined)],
    pane: ['Панель на стене', 'окно', 'side u y off w h C', (b, s, u, y, o, w, h, q) => b.pane(s, u, y, o, w, h, q.c, q.g)],
    win: ['Окно', 'окно', 'side u y off w h c lit', (b, s, u, y, o, w, h, q, lit) => { if (q) b.pane(s, u, y - 0.03, o + 0.012, w + 0.07, h + 0.07, q.c); return b.pane(s, u, y, o + 0.022, w, h, WIN, 1.02 + 0.9 * (lit || 0)); }],
    grid: ['Ряды окон', 'окно', 'sides w d y0 floors step per ww hh c n', (b, sd, w, d, y0, f, step, per, ww, hh, q, n) => { b.wn = n || 0; return grid(b, sd, w, d, y0, f, step, per, ww, hh, q && q.c); }],
    door: ['Дверь', 'дверь', 'side u off c w h', (b, s, u, o, q, w, h) => b.door(s, u, o, q.c, w || undefined, h || undefined)],
    pole: ['Жердь', 'опора', 'p p r C', (b, A, B, r, q) => b.pole(A, B, r, q.c, q.g)],
    tube: ['Труба по точкам', 'опора', 'P N C seg flat open', (b, P, r, q, seg, flat, open) => b.tube(P, typeof r === 'number' ? P.map(() => r) : r, { col: q.c, glow: q.g, seg: seg || undefined, flat: flat || undefined, open: !!open })],
    limb: ['Плавный сук', 'опора', 'P N c seg', (b, P, r, q, seg) => limb(b, P, typeof r === 'number' ? P.map(() => r) : r, q.c, seg || undefined)],
    rope: ['Канат', 'опора', 'p p sag r C n', (b, A, B, sag, r, q, n) => rope(b, A, B, sag, r, q.c, q.g, n || undefined)],
    beams: ['Фахверк', 'украшение', 'w d y h c', (b, w, d, y, h, q) => beams(b, w, d, y, h, q.c)],
    bone: ['Рог', 'украшение', 'P r c seg', (b, P, r, q, seg) => bone(b, P, r, q.c, seg || undefined)],
    fin: ['Плавник', 'украшение', 'F C', (b, L, q) => b.fin(L, { col: q.c, glow: q.g })],
    wheel: ['Колесо', 'ход', 'x y z r c c', (b, x, y, z, r, q, t) => b.wheel(x, y, z, r, q.c, t && t.c)],
    quad: ['Лоскут', 'украшение', 'p p p p C', (b, A, B, D, E, q) => b.quad(A, B, D, E, q.c, q.g)],
    tri: ['Косынка', 'украшение', 'p p p C', (b, A, B, D, q) => b.tri(A, B, D, q.c, q.g)],
    rock: ['Скала', 'украшение', 'x z r h c v2 seg', (b, x, z, r, h, q, l, seg) => rock(b, x, z, r, h, q.c, l || undefined, seg || undefined)],
    crag: ['Утёс', 'украшение', 'x z r h c v2 seg e', (b, x, z, r, h, q, l, seg, e) => crag(b, x, z, r, h, q.c, l || undefined, seg || undefined, e)],
    gem: ['Кристалл', 'украшение', 'x y z r h v C', (b, x, y, z, r, h, dir, q) => gem(b, x, y, z, r, h, dir || undefined, q.c, q.g)],
    sign: ['Знак ордена', 'вывеска', 'k p v v C', (b, k, o, x, y, q) => sign(b, k, o, x, y, q.c, q.g)],
    merlons: ['Зубцы', 'крыша', 'x y z w d n c h', (b, x, y, z, w, d, n, q, h) => merlons(b, x, y, z, w, d, n, q.c, h || undefined)],
    wall: ['Косая стена', 'корпус', 'q2 q2 y0 y1 y2 t C', (b, A, B, y0, y1, y2, t, q) => wall(b, A, B, y0, y1, y2, t, q.c, q.g)],
    sector: ['Круглый ярус', 'корпус', 'r0 r1 a a y0 y1 C c q2 step ends', (b, r0, r1, a0, a1, y0, y1, q, t, at, step, ends) => sector(b, r0, r1, a0, a1, y0, y1, q.c, { top: t && t.c, g: q.g, at: at || undefined, step: step || undefined, ends: ends === null ? undefined : ends })],
    stairs: ['Лестница', 'лестница', 'x z v2 w y0 y1 c c c rise run base dry', (b, x, z, f, w, y0, y1, q, t, e, rise, run, base, dry) => stairs(b, x, z, f[0], f[1], w, y0, y1, q.c, { top: t && t.c, alt: e && e.c, rise: rise || undefined, run: run || undefined, base: base === null ? undefined : base, dry })],
    flight: ['Ступени на ярус', 'лестница', 'r0 r1 a w y0 y1 c c c q2 rise base in dry last', (b, r0, r1, a, w, y0, y1, q, t, e, at, rise, base, i, dry, last) => flight(b, r0, r1, a, w, y0, y1, q.c, { top: t && t.c, alt: e && e.c, at: at || undefined, rise: rise || undefined, base: base === null ? undefined : base, in: i || undefined, dry, last })],
    ramp: ['Скат', 'лестница', 'p p w C c base th', (b, A, B, w, q, t, base, th) => ramp(b, A, B, w, q.c, { top: t && t.c, g: q.g, base: base === null ? undefined : base, th: th || undefined })],
    rail: ['Перила', 'лестница', 'P h r C c gap seg mid knob', (b, P, h, r, q, t, gap, seg, mid, knob) => rail(b, P, h, r, q.c, { top: t && t.c, g: q.g, gap: gap || undefined, seg: seg || undefined, mid: mid === null ? undefined : mid, knob: knob || undefined })],
    crate: ['Ящик', 'украшение', 'x y z s c c', (b, x, y, z, s, q, t) => crate(b, x, y, z, s, q.c, t && t.c)],
    keg: ['Бочонок', 'украшение', 'x y z k c v', (b, x, y, z, k, q, dir) => keg(b, x, y, z, k, q.c, dir || undefined)],
    skin: ['Лепная форма', 'украшение', 'R3 seg c cut pits', (b, R, n, q, cut, pits) => { const f = !cut ? null : Array.isArray(cut[0]) ? (a, i) => cut[i][Math.round(a / TAU * n) % n] : a => cut[Math.round(a / TAU * n) % n]; return pits ? carve(b, R, n, q.c, f || (() => 1), pits) : hide(b, R, n, q.c, f || undefined); }],
    glare: ['Глаз', 'украшение', 'p v v w h deep heat', (b, c, N, X0, w, h, deep, heat) => glare(b, c, N, X0, w, h, deep, heat || undefined)],
    crown: ['Крона', 'украшение', 'r p s3 c seg st amp', (b, r, at, scale, q, seg, st, amp) => { const s = b.p.length; b.ball(r, { at, scale, col: q.c, seg, st }); return KS.Mesh.leafy(b, s, at, amp); }]
  };
  const SPEC = {}; for (const k in F) SPEC[k] = F[k][2].split(' ');

  // ================= правки фигуры целиком: сжать, согнуть, скрутить, повернуть, сдвинуть
  // Гнуть можно только то, у чего есть где гнуться: длинные грани сначала режутся на пояса
  function belts(b, s, step, all) {
    const p = b.p.splice(s), n = b.n.splice(s), c = b.c.splice(s / 3 * 4), K4 = b.k ? b.k.splice(s / 3 * 4) : null, put = v => { b.p.push(v[0], v[1], v[2]); b.n.push(v[3], v[4], v[5]); b.c.push(v[6], v[7], v[8], v[9]); if (K4) b.k.push(v[10], v[11], v[12], v[13]); }, mid = (a, e) => a.map((x, i) => (x + e[i]) / 2), far = e => all ? Math.hypot(e[0][0] - e[1][0], e[0][1] - e[1][1], e[0][2] - e[1][2]) : Math.abs(e[0][1] - e[1][1]);
    const cut = (A, B, D, q) => { const e = [[A, B, D], [B, D, A], [D, A, B]].sort((u, v) => far(v) - far(u))[0]; if (q > (all ? 9 : 5) || far(e) <= step) { put(A); put(B); put(D); return; } const M = mid(e[0], e[1]); cut(e[0], M, e[2], q + 1); cut(M, e[1], e[2], q + 1); };
    for (let i = 0; i < p.length / 9; i++) { const v = j => { const k = i * 3 + j; return [p[k * 3], p[k * 3 + 1], p[k * 3 + 2], n[k * 3], n[k * 3 + 1], n[k * 3 + 2], c[k * 4], c[k * 4 + 1], c[k * 4 + 2], c[k * 4 + 3], ...(K4 ? [K4[k * 4], K4[k * 4 + 1], K4[k * 4 + 2], K4[k * 4 + 3]] : [])]; }; cut(v(0), v(1), v(2), 0); }
  }
  // t: k — сужение к верху, b — изгиб вперёд, w — скручивание, q — скругление стен, o — опора, s — размер [x, y, z] или число, r — повороты вокруг x, y, z, at — сдвиг, m — у коробок есть дно, soft — проходимо, soot — копоть, met — чем покрыто то, у чего нет материала
  function bend(b, s, t) {
    if (t.k || t.b || t.w || t.q) {
      let y0 = 1e9, y1 = -1e9, cx = 0, cz = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = s; i < b.p.length; i += 3) { y0 = Math.min(y0, b.p[i + 1]); y1 = Math.max(y1, b.p[i + 1]); x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]); z0 = Math.min(z0, b.p[i + 2]); z1 = Math.max(z1, b.p[i + 2]); } cx = (x0 + x1) / 2; cz = (z0 + z1) / 2; const H = Math.max(1e-3, y1 - y0); const X = Math.max(1e-3, (x1 - x0) / 2), Z = Math.max(1e-3, (z1 - z0) / 2); if (t.q) belts(b, s, Math.max(X, Z) / 2.5, true); else if (t.b || t.w) belts(b, s, H / 7);
      const f = p => { const u = (p[1] - y0) / H, q = 1 - (t.k || 0) * u, a = (t.w || 0) * u; let x = p[0] - cx, z = p[2] - cz, y = p[1]; if (t.q) { const g = x / X, h = z / Z; x *= lerp(1, Math.sqrt(Math.max(0, 1 - h * h / 2)), t.q); z *= lerp(1, Math.sqrt(Math.max(0, 1 - g * g / 2)), t.q); } x *= q; z *= q; if (a) { const c = K(a), n = S(a); [x, z] = [x * c + z * n, z * c - x * n]; } if (t.b) { const g = t.b * u, r = H / t.b; y = y0 + (r - z) * S(g); z = r - (r - z) * K(g); } return [cx + x, y, cz + z]; };
      for (let i = s; i < b.p.length; i += 3) { const p = [b.p[i], b.p[i + 1], b.p[i + 2]], q = f(p), e = 1e-3, J = [0, 1, 2].map(k => { const h = p.slice(); h[k] += e; return V.mul(V.sub(f(h), q), 1 / e); }), n = [b.n[i], b.n[i + 1], b.n[i + 2]], N = V.norm(V.add(V.add(m(V.cross(J[1], J[2]), n[0]), m(V.cross(J[2], J[0]), n[1])), m(V.cross(J[0], J[1]), n[2]))); for (let k = 0; k < 3; k++) { b.p[i + k] = q[k]; b.n[i + k] = N[k]; } }
    }
    const o = t.o || [0, 0, 0], at = t.at || [0, 0, 0], sc = t.s === undefined || t.s === null ? null : typeof t.s === 'number' ? [t.s, t.s, t.s] : t.s, R = t.r ? [[t.r[0], 1, 2], [t.r[1], 2, 0], [t.r[2], 0, 1]].filter(a => a[0]).map(([a, x, y]) => [K(a), S(a), x, y]) : [], odd = sc && !(sc[0] === sc[1] && sc[1] === sc[2]);
    if (sc || R.length || t.at) for (let i = s; i < b.p.length; i += 3) {
      const p = [b.p[i] - o[0], b.p[i + 1] - o[1], b.p[i + 2] - o[2]]; let n = [b.n[i], b.n[i + 1], b.n[i + 2]]; if (sc) for (let j = 0; j < 3; j++) p[j] *= sc[j]; if (odd) n = V.norm(n.map((x, j) => x / sc[j]));
      for (const [c, q, x, y] of R) { let u = p[x] * c - p[y] * q; p[y] = p[x] * q + p[y] * c; p[x] = u; u = n[x] * c - n[y] * q; n[y] = n[x] * q + n[y] * c; n[x] = u; } for (let j = 0; j < 3; j++) { b.p[i + j] = p[j] + o[j] + at[j]; b.n[i + j] = n[j]; }
    }
  }
  // вертикальное зеркало выворачивает грани: возвращаем им лицо
  const face = (b, s) => { for (let i = s; i < b.p.length; i += 9) for (let j = 3; j < 6; j++) { let q = b.p[i + j]; b.p[i + j] = b.p[i + j + 3]; b.p[i + j + 3] = q; q = b.n[i + j]; b.n[i + j] = b.n[i + j + 3]; b.n[i + j + 3] = q; } for (let i = s / 3 * 4; i < b.c.length; i += 12) for (let j = 4; j < 8; j++) { const q = b.c[i + j]; b.c[i + j] = b.c[i + j + 4]; b.c[i + j + 4] = q; if (b.k) { const u = b.k[i + j]; b.k[i + j] = b.k[i + j + 4]; b.k[i + j + 4] = u; } } };
  // Сажа: снизу темнее (2 — вещь не на земле), по остальному пятна. Цвет зависит только от места, поэтому швов нет
  const soot = (b, s, dry) => { for (let i = s / 3; i < b.p.length / 3; i++) { if (b.c[i * 4 + 3] > 0) continue; const x = b.p[i * 3], y = b.p[i * 3 + 1], z = b.p[i * 3 + 2], n = S(x * 1.9 + z * 1.3 + 0.7) * S(y * 2.1 - z * 1.1) + 0.5 * S(x * 4.3 - y * 3.7) * S(z * 4.9 + y), k = (dry ? 1 : lerp(0.24, 1, smooth(-0.1, 1.8, y))) * Math.min(1.25, Math.max(0.34, 0.9 + 0.5 * n)); for (let j = 0; j < 3; j++) b.c[i * 4 + j] *= k; } };

  // ================= повторы: ряд — у каждой следующей копии числа сдвинуты на один и тот же шаг, круг — копия повёрнута вокруг оси
  const leaves = (a, f) => { for (let i = 0; i < a.length; i++) { const v = a[i]; if (typeof v === 'number') f(a, i); else if (Array.isArray(v)) leaves(v, f); else if (v && typeof v === 'object') for (const k in v) { if (typeof v[k] === 'number') f(v, k); else if (Array.isArray(v[k])) leaves(v[k], f); } } };
  const copy = x => Array.isArray(x) ? x.map(copy) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, copy(v)])) : x;
  // сдвинуть номера материалов: так фигуры одного чертежа переезжают в другой
  const remat = (L, d) => copy(L).map(q => { if (q[0] === 'g') return ['g', q[1], remat(q[2], d)]; if (q[0] === 'n') return ['n', q[1], q[2], q[3], remat(q[4], d)]; SPEC[q[0]].forEach((t, i) => { const v = q[i + 1]; if ((t === 'C' || t === 'c') && v !== undefined && v !== null) q[i + 1] = Array.isArray(v) ? [v[0] + d, v[1]] : v + d; }); return q; });
  // поворот фигуры вокруг оси (cx, cz) на угол a: только то, что задаёт место и направление
  function spun(q, cx, cz, a) {
    const c = K(a), s = S(a), o = copy(q), sp = SPEC[q[0]]; if (!sp) return o; const at = p => { const x = p[0] - cx, z = p[2] - cz; p[0] = cx + x * c + z * s; p[2] = cz + z * c - x * s; }, dir = p => { const x = p[0], z = p[2]; p[0] = x * c + z * s; p[2] = z * c - x * s; }; let ix = -1;
    sp.forEach((t, i) => { const v = o[i + 1]; if (v === undefined || v === null) return; if (t === 'x') ix = i + 1; else if (t === 'z' && ix > 0) { const p = [o[ix], 0, v]; at(p); o[ix] = p[0]; o[i + 1] = p[2]; } else if (t === 'p') at(v); else if (t === 'P') v.forEach(at); else if (t === 'v') dir(v); else if (t === 'v2') { const p = [v[0], 0, v[1]]; dir(p); v[0] = p[0]; v[1] = p[2]; } else if (t === 'q2') { const p = [v[0], 0, v[1]]; at(p); v[0] = p[0]; v[1] = p[2]; } else if (t === 'a') o[i + 1] = v + a; }); return o;
  }
  // ['n', сколько, 0, сдвиги, фигуры] — ряд; ['n', сколько, 1, [cx, cz, шаг], фигуры] — круг. Сдвиги — [номер числа, шаг] подряд для всех фигур
  function each(q, f) { const [, n, way, D, L] = q; for (let i = 0; i < n; i++) { if (way) { for (const x of L) f(spun(x, D[0], D[1], D[2] * i), i); continue; } const M = copy(L); if (i) { let j = 0, k = 0; leaves(M, (a, e) => { while (k < D.length && D[k][0] === j) { a[e] += D[k][1] * i; k++; } j++; }); } for (const x of M) f(x, i); } }

  // ================= чертёж → модель
  // mode: 0 — город (коробки без дна), 1 — постройка (у поднятых есть дно), 2 — мосты, вещи и всё переносное (дно всегда)
  const maker = (mode, o) => { const b = mode ? new Solid() : new B(); b.light = mode === 2; if (o && o.tag) b.k = []; if (o && o.fine) b.fine = true; return b; }; // o: tag — запоминать материалы, fine — скруглять рёбра
  function lay(b, q, T, on) {
    const k = q[0]; if (k === 'n') { each(q, x => lay(b, x, T, on)); return; } const s = b.p.length;
    if (k === 'g') { const t = q[1], L = b.light; if (t.m) b.light = true; for (const x of q[2]) lay(b, x, T, on); b.light = L; if (t.spin && b.spins) { const [x, y, z] = t.o, [u, v, w] = t.spin === 'x' ? [1, 0, 0] : t.spin === 'y' ? [0, 1, 0] : [0, 0, 1], e = b.p.length; b.p.push(x, y, z, x + u, y + v, z + w, x + u, y + v, z + w); for (let i = 0; i < 9; i++) b.n.push(0); for (let i = 0; i < 12; i++) { b.c.push(0); if (b.k) b.k.push(0); } b.spins.push([s, e, t.spin]); /* за деталью едет её ось: три точки, которые поворачиваются вместе с ней */ } bend(b, s, t); if (Array.isArray(t.s) && t.s[0] * t.s[1] * t.s[2] < 0) face(b, s); if (t.soft) (b.thru || (b.thru = [])).push([s, b.p.length]); if (t.met) for (let i = s / 3 * 4 + 3; i < b.c.length; i += 4) if (!b.c[i]) b.c[i] = t.met; if (t.soot) soot(b, s, t.soot > 1); return; }
    const f = F[k]; if (!f) throw new Error('нет фигуры ' + k); const sp = SPEC[k], a = [b]; for (let i = 0; i < sp.length; i++) { const v = q[i + 1]; a.push((sp[i] === 'C' || sp[i] === 'c') && v !== undefined && v !== null ? Array.isArray(v) ? { c: T[v[0]].c, g: v[1] } : T[v] : v === undefined ? null : v); } f[3](...a); if (b.k) KS.Finish.mark(b, s, q, sp, T); if (on) on(q, s, b.p.length);
  }
  const paints = (b, bp, P) => bp.mats.map(q => { const t = tone(q, bp, P); if (b.k) t.k = KS.Finish.kindOf(q, bp); return t; });
  const make = (b, bp, P, on) => { const T = paints(b, bp, P); (typeof bp.parts === 'string' ? JSON.parse(bp.parts) : bp.parts).forEach((q, i) => lay(b, q, T, on && ((x, s, e) => on(i, s, e, x)))); return b; };
  // готовая геометрия без слоёв: на ней же считаются твёрдая форма и стройка
  const raw = (bp, P) => { const b = make(maker(bp.mode === undefined ? 2 : bp.mode), bp, P); b.redo = o => steps(bp, P, o, b); return b; };
  // та же модель ещё раз, понемногу за кадр: с пометками материалов и, если надо, со скруглениями. warp — чем её потом правили
  function* steps(bp, P, o, b0) { const b = maker(bp.mode === undefined ? 2 : bp.mode, o), T = paints(b, bp, P), crude = b.crude = /:(slag|hmound|mvent)$/.test(bp.id) /* шлак и насыпи — нарочно гранёные */, L = typeof bp.parts === 'string' ? JSON.parse(bp.parts) : bp.parts; let n = 0; for (const q of L) { lay(b, q, T); if (b.p.length - n > 9000) { n = b.p.length; yield; } } if (b0.warp) b0.warp(b); return b; }

  KS.Kit = { steps, B, Solid, INK, SIGN, sign, svg, MAT, PAL, INKS, DAY, F, SPEC, tone, make, raw, maker, lay, each, spun, bend, leaves, copy, remat, soot, kit: { cast, patch, belt, ring, arch, pane, rock, gem, curl, bone, limb, hide, carve, glare, sink, ribs, sector, block, stairs, flight, ramp, rail, scar, G } };
})(typeof window !== 'undefined' ? window : globalThis);
