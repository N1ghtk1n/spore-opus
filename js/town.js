// Краски народа, одежда четырёх эпох и сборка моделей для городов. Сами здания, машины, лодки и вещи — чертежи из library/. Чистая геометрия без WebGL.
// Размеры в единицах мира: 1 = 3,3 м, житель ростом 0,5. Дверь здания и нос машины смотрят по +Z.
(function (root) {
  'use strict';
  const KS = root.KS, { V, Rng, hash, hsl, clamp, smooth } = KS, Kit = KS.Kit, { B } = Kit, { KIND, SPIN, WHEELS, TOOL } = KS.Library.SETS, TAU = 6.28318531;
  // Четвёртое число цвета: -1 — красится цветом дома, 1 — окно (ночью горит), 2 и больше — светится всегда
  const TINT = -1, WIN = [1, 0.62, 0.24], WOOD = [0.16, 0.085, 0.04], WOOD2 = [0.27, 0.16, 0.075], STONE = [0.26, 0.25, 0.24], DARK = [0.025, 0.024, 0.026], IRON = [0.07, 0.072, 0.08], STRAW = [0.5, 0.36, 0.13], BRICK = [0.3, 0.085, 0.05], WHITE = [0.75, 0.74, 0.7], CONC = [0.38, 0.38, 0.39], GLASS = [0.07, 0.14, 0.2], ONE = [1, 1, 1];
  const X = [1, 0, 0], Z = [0, 0, 1];

  // Краски народа: свои у каждой планеты
  function palette(n) {
    const r = new Rng(hash(n.seed, 1)), h = n.hue, e = n.era;
    const wall = [[0, 1, 2, 3, 4].map(i => hsl(0.09 + r.range(-0.03, 0.03), 0.35, 0.5 + i * 0.05)), [0, 1, 2, 3, 4].map(i => hsl(h + r.range(-0.05, 0.05), 0.16 + i * 0.05, 0.84 - i * 0.05)), [0, 1, 2, 3, 4].map(i => hsl(0.02 + r.range(-0.015, 0.05), 0.42, 0.34 + i * 0.05)), [0, 1, 2, 3, 4].map(i => hsl(h + i * 0.13, 0.14, 0.9 - i * 0.08))][e];
    return { wall, roof: hsl(h + 0.48, [0.3, 0.5, 0.2, 0.35][e], [0.35, 0.4, 0.26, 0.38][e]), roof2: hsl(h + 0.4, 0.35, 0.3), flag: hsl(h, 0.8, 0.5), flag2: hsl(h + 0.5, 0.7, 0.62), cloth: [0, 1, 2, 3].map(i => hsl(h + i * 0.27 + 0.05, [0.4, 0.45, 0.18, 0.55][e], [0.42, 0.42, 0.3, 0.5][e])) };
  }

  // Портной: собирает одежду по скелету и пришивает её к телу. sleeve — труба вокруг ломаной, stick — жёсткая вещь на кости
  function tailor(model) {
    const add = { p: [], n: [], c: [], b: [], w: [] };
    // труба вокруг ломаной; bones[i] — две кости кольца
    const sleeve = (path, rad, bones, col, stripe) => {
      const seg = 12, rings = path.map((p, i) => { const f = V.norm(V.sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)])), x = V.tangent(Math.abs(f[0]) < 0.9 ? X : Z, f), z = V.cross(x, f), o = []; for (let j = 0; j < seg; j++) { const a = j / seg * TAU, q = V.add(V.mul(x, Math.cos(a)), V.mul(z, Math.sin(a))); o.push([V.mad(p, q, rad[i]), q]); } return o; });
      for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < seg; j++) { const k = (j + 1) % seg; for (const [a, q] of [[i, j], [i + 1, j], [i + 1, k], [i, j], [i + 1, k], [i, k]]) { add.p.push(...rings[a][q][0]); add.n.push(...rings[a][q][1]); { const c = stripe && stripe[i] || col; add.c.push(c[0], c[1], c[2], c[3] || 0); } add.b.push(bones[a][0], bones[a][1], 0, 0); add.w.push(0.5, 0.5, 0, 0); } }
    };
    // flow — на сколько метров вниз от верха ткань становится совсем вольной: такая висит на мягкой кости спины и запаздывает за телом
    const { sk } = model, stick = (bone, at, make, flow) => { const b = new B(); make(b); for (let i = 0; i < b.p.length; i += 3) { add.p.push(b.p[i] + at[0], b.p[i + 1] + at[1], b.p[i + 2] + at[2]); add.n.push(b.n[i], b.n[i + 1], b.n[i + 2]); { const f = flow ? smooth(0, flow, -b.p[i + 1]) : 0; add.b.push(bone, f ? sk.jaw + 2 : 0, 0, 0); add.w.push(1 - f, f, 0, 0); } } for (let i = 0; i < b.c.length; i++) add.c.push(b.c[i]); };
    const done = () => {
      // общий набор вершин: тело и одежда
      KS.C.lids(model);
      const nb = model.pos.length / 3, na = add.p.length / 3, cat = (i, extra) => { const a = model.attrs[i], q = new Float32Array(a[2].length + extra.length); q.set(a[2]); q.set(extra, a[2].length); return [a[0], a[1], q]; };
      const idx = new Uint16Array(model.idx.length + na); idx.set(model.idx); for (let i = 0; i < na; i++) idx[model.idx.length + i] = nb + i;
      return { attrs: [cat(0, add.p), cat(1, add.n), cat(2, add.c), cat(3, add.b), cat(4, add.w)], idx };
    };
    return { sleeve, stick, done };
  }

  // --- одежда: сшита по скелету и едет вместе с костями
  // out — массивы из C.meshSteps; kind: 0 работник, 1 земледелец, 2 служилый, 3 знатный или учёный
  function dress(model, n, kind, P) {
    const { sk } = model, e = n.era, r = new Rng(hash(n.seed, 70 + kind)), S = sk.S, R = sk.r;
    const { sleeve, stick, done } = tailor(model);
    const last = sk.n - 2, seg = i => clamp(i, 0, last), arm = sk.limbs.find(l => l.k === 'arm'), leg = sk.legs[sk.legs.length - 1], top = Math.min(sk.n - 2, Math.ceil(arm.at) ), lo = sk.root;
    // грудь: от таза до плеч
    const DYE = [1, 1, 1, -1], m = (c, k) => c[3] ? [c[0] * k, c[1] * k, c[2] * k, c[3]] : V.mul(c, k); // DYE — ткань, которую красит цвет жителя
    const c2 = P.cloth[(kind + 3) % 4], main = [e ? DYE : [0.3, 0.17, 0.08], DYE, e === 1 ? [0.5, 0.5, 0.53] : e === 2 ? [0.03, 0.05, 0.14] : [0.05, 0.1, 0.25], e === 2 ? [0.3, 0.3, 0.3, -1] : e === 3 ? DYE : P.flag][kind], body = e === 3 && kind === 0 ? [0.6, 0.35, 0.04] : main;
    const at = [], rad = [], bn = [], up = S[Math.min(sk.n - 1, lo + 1)][1] - S[lo][1] > 0.08; // стоит прямо
    for (let i = Math.max(0, lo - (up ? 0 : 1)); i <= top; i++) { at.push(S[i]); rad.push(R[i] * 1.07 + 0.014); bn.push([seg(i - 1), seg(i)]); }
    if (at.length > 1) {
      const n0 = V.norm(V.sub(at[at.length - 1], at[at.length - 2])); at.push(V.mad(S[top], n0, R[top] * 0.35)); rad.push(R[top] * 0.92 + 0.012); bn.push([seg(top), seg(top)]);
      if (up) { const long = [0.45, kind === 3 ? 0.95 : 0.6, 0.45, 0.3][e] * (e === 1 && kind === 2 ? 0.8 : 1), y = S[lo][1], foot = Math.max(0.12, y - sk.reach * long), k = seg(lo); const hem = sk.jaw + 3; at.unshift([S[lo][0], foot, S[lo][2]]); rad.unshift(R[lo] * (kind === 3 && e < 3 ? 1.75 : 1.32) + 0.03); bn.unshift([hem, hem]); }
      sleeve(at, rad, bn, body, { 0: e === 0 ? m(body, 0.7) : kind === 3 ? m(body, 0.75) : e === 3 && kind === 0 ? body : e > 1 ? [0.06, 0.06, 0.08] : body });
      if (up) { const y = S[lo]; sleeve([V.add(y, [0, -0.015, 0]), V.add(y, [0, 0.05, 0])], [R[lo] * 1.13 + 0.02, R[lo] * 1.13 + 0.02], [[seg(lo), seg(lo)], [seg(lo), seg(lo)]], e === 0 ? P.flag2 : WOOD); }
    }
    // рукава и штаны
    if (e > 0) for (const q of [0, 1]) { const J = arm.j.map(p => q ? [-p[0], p[1], p[2]] : p), k = arm.base[q]; sleeve([J[0], J[1], V.lerp(J[1], J[2], e === 3 && kind !== 3 ? 0.15 : 0.95)], [arm.r[0] * 1.35 + 0.008, arm.r[1] * 1.35 + 0.012, arm.r[2] * 1.4 + 0.012], [[k, k], [k, k + 1], [k + 1, k + 1]], m(body, 0.88)); }
    if (e > 1 && sk.legs.length === 1) for (const q of [0, 1]) { const J = leg.j.map(p => q ? [-p[0], p[1], p[2]] : p), k = leg.base[q]; sleeve([J[0], J[1], J[2], V.lerp(J[2], J[3], 0.7)], [leg.r[0] * 1.25, leg.r[1] * 1.3 + 0.01, leg.r[2] * 1.3 + 0.014, leg.r[3] * 1.2 + 0.014], [[k, k], [k, k + 1], [k + 1, k + 2], [k + 2, k + 2]], e === 3 ? [[0.03, 0.06, 0.16], [0.1, 0.1, 0.11], [0.03, 0.03, 0.06], [0.12, 0.12, 0.14]][kind] : [0.07, 0.06, 0.055]); }
    // голова: самый толстый из верхних узлов
    let h = sk.n - 1; if (R[sk.n - 2] > R[h] * 1.08) h = sk.n - 2; const hr = R[h], hat = V.add(S[h], [0, hr * 0.62, 0]), hb = seg(h - 1), k = hr / 0.17;
    const ringHat = (w, hh, col, band) => stick(hb, hat, b => { b.lathe([[w, 0], [w, 0.012]], { col, seg: 14 }); b.lathe([[w, 0.012], [0.13 * k, 0.03 * k], [0.125 * k, hh], [0, hh + 0.01]], { col, seg: 14 }); if (band) b.lathe([[0.135 * k, 0.035 * k], [0.135 * k, 0.075 * k]], { col: band, seg: 14 }); });
    if (e === 0) { if (kind === 0) stick(hb, hat, b => { b.lathe([[0.17 * k, -0.02], [0.17 * k, 0.03]], { col: P.flag, seg: 12 }); b.quad([-0.02, 0, -0.16 * k], [0.02, 0, -0.16 * k], [0.03, 0.3, -0.22 * k], [-0.03, 0.3, -0.22 * k], P.flag2); }); else if (kind === 2) stick(hb, hat, b => { for (const s of [1, -1]) b.tube([[0.08 * s * k, 0, 0], [0.17 * s * k, 0.1, 0], [0.15 * s * k, 0.26, 0.05]], [0.03, 0.022, 0.004], { col: WHITE, seg: 6 }); }); else if (kind === 3) stick(hb, hat, b => { b.lathe([[0.17 * k, -0.02], [0.17 * k, 0.04]], { col: P.flag2, seg: 12 }); for (let i = -4; i <= 4; i++) { const a = i * 0.3, x = Math.sin(a), y = Math.cos(a); b.quad([x * 0.12 * k - 0.02, y * 0.02, -0.08], [x * 0.12 * k + 0.02, y * 0.02, -0.08], [x * 0.38 + 0.03, 0.05 + y * 0.36, -0.12], [x * 0.38 - 0.03, 0.05 + y * 0.36, -0.12], i % 2 ? P.flag : WHITE); } }); }
    else if (e === 1) { if (kind === 1) ringHat(0.32 * k, 0.12 * k, STRAW, P.flag); else if (kind === 2) stick(hb, hat, b => b.lathe([[0.19 * k, -0.05], [0.18 * k, 0.05], [0.1 * k, 0.16], [0, 0.24]], { col: [0.4, 0.41, 0.44], seg: 12 })); else if (kind === 3) stick(hb, hat, b => { b.lathe([[0.15 * k, 0], [0.17 * k, 0.1]], { col: [0.8, 0.5, 0.08], seg: 12 }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; b.lathe([[0.025, 0], [0, 0.08]], { at: [Math.cos(a) * 0.165 * k, 0.09, Math.sin(a) * 0.165 * k], col: [0.8, 0.5, 0.08], seg: 4 }); } }); else stick(hb, hat, b => b.lathe([[0.19 * k, -0.06], [0.17 * k, 0.05], [0.05, 0.17], [0, 0.2]], { col: c2, seg: 11 })); }
    else if (e === 2) { if (kind === 3) ringHat(0.24 * k, 0.3 * k, DARK, P.flag); else if (kind === 1) ringHat(0.27 * k, 0.13 * k, m(STRAW, 0.8), WOOD); else if (kind === 2) stick(hb, hat, b => { b.lathe([[0.19 * k, -0.03], [0.17 * k, 0.1], [0.09 * k, 0.22], [0, 0.25]], { col: main, seg: 12 }); b.ball(0.035, { at: [0, 0.1, 0.165 * k], col: [0.8, 0.5, 0.1], seg: 6, st: 4 }); }); else stick(hb, hat, b => { b.lathe([[0.19 * k, 0], [0.2 * k, 0.05], [0, 0.1]], { col: [0.12, 0.1, 0.085], seg: 11 }); b.box(0, 0, 0.19 * k, 0.2 * k, 0.018, 0.12, [0.08, 0.07, 0.06]); }); }
    else if (kind === 0) stick(hb, hat, b => { b.lathe([[0.2 * k, 0], [0.18 * k, 0.09], [0.1 * k, 0.16], [0, 0.18]], { col: [0.85, 0.5, 0.03], seg: 12 }); b.lathe([[0.24 * k, 0], [0.24 * k, 0.015]], { col: [0.85, 0.5, 0.03], seg: 12 }); }); else if (kind === 1) stick(hb, hat, b => { b.lathe([[0.185 * k, -0.02], [0.17 * k, 0.07], [0, 0.13]], { col: P.flag, seg: 11 }); b.box(0, -0.01, 0.2 * k, 0.2 * k, 0.018, 0.15, P.flag); }); else if (kind === 2) stick(hb, hat, b => { b.lathe([[0.17 * k, 0], [0.22 * k, 0.07], [0, 0.11]], { col: main, seg: 12 }); b.box(0, 0, 0.18 * k, 0.2 * k, 0.018, 0.1, DARK); });
    return done();
  }

  // Окна, пояса, вывески и балки лежат почти в одной плоскости со стеной: издалека видеокарта их не различает и рвёт одну грань другой.
  // Каждой накладке — свой слой: длина нормали 1 + слой говорит шейдеру, насколько придвинуть грань к глазу
  const SKIN = 0.05;
  function layers(b) {
    const n = b.p.length / 9, sets = new Map(), p = b.p, c = b.c;
    for (let i = 0; i < n; i++) {
      const o = i * 9, A = [p[o], p[o + 1], p[o + 2]], N = V.cross([p[o + 3] - A[0], p[o + 4] - A[1], p[o + 5] - A[2]], [p[o + 6] - A[0], p[o + 7] - A[1], p[o + 8] - A[2]]), l = V.len(N); if (l < 1e-6) continue; const m0 = V.mul(N, 1 / l), u = V.norm(Math.abs(m0[1]) < 0.9 ? [m0[2], 0, -m0[0]] : [0, -m0[2], m0[1]]), w = V.cross(m0, u);
      const t = { i, d: V.dot(m0, A), lay: 0, x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, c: i * 12 }; for (let j = 0; j < 9; j += 3) { const q = [p[o + j], p[o + j + 1], p[o + j + 2]], x = V.dot(q, u), y = V.dot(q, w); t.x0 = Math.min(t.x0, x); t.x1 = Math.max(t.x1, x); t.y0 = Math.min(t.y0, y); t.y1 = Math.max(t.y1, y); }
      const k = m0.map(x => Math.round(x * 40)).join(); if (!sets.has(k)) sets.set(k, []); sets.get(k).push(t);
    }
    for (const L of sets.values()) { if (L.length < 2) continue; L.sort((a, q) => Math.abs(a.d - q.d) < 1e-4 ? a.i - q.i : a.d - q.d);
      for (let j = 1; j < L.length; j++) { const t = L[j]; for (let i = j - 1; i >= 0 && t.d - L[i].d < SKIN; i--) { const q = L[i]; if (q.lay < t.lay || q.x1 < t.x0 + 1e-3 || q.x0 > t.x1 - 1e-3 || q.y1 < t.y0 + 1e-3 || q.y0 > t.y1 - 1e-3) continue; if (Math.abs(c[q.c] - c[t.c]) + Math.abs(c[q.c + 1] - c[t.c + 1]) + Math.abs(c[q.c + 2] - c[t.c + 2]) + Math.abs(c[q.c + 3] - c[t.c + 3]) < 0.01) continue; t.lay = Math.min(7, q.lay + 1); }
        if (t.lay) for (let q = t.i * 9; q < t.i * 9 + 9; q++) b.n[q] *= 1 + t.lay; } }
    return b;
  }
  // модель по чертежу: краски народа n ложатся на материалы чертежа. У стройки чертежа нет — её куски режет js/craft.js
  const raw = (list, k, n) => { const P = n.pal || (n.pal = palette(n)), q = list[k]; if (q.bp) return Kit.raw(q.bp, P.wall ? P : null); const b = new B(); q.make(b, P); return b; }, build = (list, k, n) => layers(raw(list, k, n));
  KS.Town = { KIND, SPIN, WHEELS, TOOL, palette, tailor, dress, build, raw, layers, B, INK: { TINT, WIN, WOOD, WOOD2, STONE, DARK, IRON, STRAW, BRICK, WHITE, CONC, GLASS, ONE } };
})(typeof window !== 'undefined' ? window : globalThis);
