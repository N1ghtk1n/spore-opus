// Корабль: корпус + детали, посаженные на его поверхность. Нос смотрит по +Z.
(function (root) {
  'use strict';
  const KS = root.KS, { V, M3, C, hsl, clamp, Builder } = KS;
  const RULE = { parts: 24, scale: [0.4, 2.5], hull: [0.7, 1.5] };

  // Корпуса — тела вращения; деталь помнит направление от центра, поэтому при смене корпуса сама ложится на новый
  const HULLS = [
    { name: 'Семя', dir: [0, 0, 1], flat: [1, 0.8, 1], pr: [[0, -1.05], [0.24, -0.98], [0.46, -0.7], [0.58, -0.25], [0.56, 0.2], [0.42, 0.62], [0.2, 0.95], [0, 1.08]] },
    { name: 'Чечевица', dir: [0, 1, 0], flat: [1, 1, 1], pr: [[0, -0.34], [0.45, -0.3], [0.82, -0.14], [0.95, 0], [0.82, 0.13], [0.45, 0.28], [0, 0.33]] },
    { name: 'Жёлудь', dir: [0, 0, 1], flat: [1, 0.95, 1], pr: [[0, -0.85], [0.3, -0.84], [0.62, -0.66], [0.7, -0.3], [0.6, -0.22], [0.58, 0.1], [0.46, 0.55], [0.22, 0.9], [0, 1.05]] },
    { name: 'Стручок', dir: [0, 0, 1], flat: [0.8, 1, 1], pr: [[0, -1.4], [0.16, -1.3], [0.36, -0.95], [0.44, -0.55], [0.37, -0.25], [0.46, 0.1], [0.4, 0.48], [0.45, 0.8], [0.26, 1.2], [0, 1.35]] },
    // lit — светящиеся пояски между сечениями профиля
    { name: 'Стрела', dir: [0, 0, 1], flat: [1, 0.5, 1], lit: [4, 9], pr: [[0, -1.12], [0.3, -1.1], [0.47, -0.95], [0.565, -0.55], [0.55, -0.535], [0.553, -0.5], [0.572, -0.485], [0.55, 0], [0.42, 0.62], [0.405, 0.63], [0.395, 0.66], [0.4, 0.675], [0.2, 1.25], [0, 1.72]] },
    { name: 'Диск', dir: [0, 1, 0], flat: [1, 1, 1.12], lit: [3], pr: [[0, -0.22], [0.5, -0.2], [0.86, -0.07], [0.98, -0.02], [0.98, 0.02], [0.84, 0.08], [0.46, 0.19], [0, 0.24]] }
  ];
  const DARK = [0.03, 0.035, 0.035], GLOW = hsl(0.12, 0.95, 0.6), ION = hsl(0.5, 0.95, 0.58), ICE = hsl(0.53, 0.75, 0.24);
  const PARTS = {
    blade: { name: 'Лопасть', make: (b, c) => { b.lathe([[0, -0.05], [0.16, 0.08], [0.3, 0.5], [0.33, 0.85], [0.2, 1.2], [0, 1.38]], { scale: [0.13, 1, 1], col: c[1], seg: 12 }); b.tube([[0, 0, 0], [0, 0.7, 0.02], [0, 1.3, 0]], [0.05, 0.035, 0.01], { col: c[2], seg: 6 }); b.ball(0.05, { at: [0, 1.37, 0], col: GLOW, glow: 1.2, seg: 7, st: 4 }); } },
    keel: { name: 'Киль', make: (b, c) => { b.lathe([[0, -0.06], [0.28, 0], [0.24, 0.25], [0.1, 0.5], [0, 0.56]], { dir: [0, 1, -0.45], scale: [0.13, 1, 1], col: c[1], seg: 12 }); } },
    nozzle: { name: 'Дюза', nozzle: 0.36, make: (b, c) => { b.lathe([[0.14, -0.06], [0.2, 0.05], [0.15, 0.16], [0.23, 0.36], [0.19, 0.36], [0.11, 0.2]], { col: DARK, seg: 16 }); b.lathe([[0.2, 0.04], [0.215, 0.08], [0.18, 0.12]], { col: c[2], seg: 16 }); b.lathe([[0.13, 0.22], [0, 0.23]], { col: GLOW, glow: 1.4, seg: 14 }); } },
    dome: { name: 'Кабина', make: (b, c) => { b.lathe([[0.33, -0.08], [0.35, 0.02], [0.29, 0.05]], { col: c[2], seg: 20 }); b.lathe([[0.29, 0.03], [0.27, 0.14], [0.17, 0.27], [0, 0.32]], { scale: [1, 1, 1.25], col: hsl(0.13, 0.8, 0.6), glow: 0.35, seg: 20 }); } },
    strut: { name: 'Опора', make: (b, c) => { b.tube([[0, -0.08, 0], [0, 0.18, 0.03], [0, 0.42, 0]], [0.055, 0.04, 0.04], { col: c[2], seg: 8 }); b.lathe([[0, 0.38], [0.15, 0.4], [0.17, 0.46], [0, 0.47]], { col: DARK, seg: 12 }); } },
    lamp: { name: 'Фонарь', make: (b, c) => { b.lathe([[0.1, -0.05], [0.12, 0.05], [0.09, 0.09]], { col: c[2], seg: 12 }); b.ball(0.09, { at: [0, 0.09, 0], col: GLOW, glow: 1.5, seg: 12, st: 7 }); } },
    mast: { name: 'Усик', make: (b, c) => { b.tube([[0, -0.04, 0], [0, 0.3, -0.03], [0, 0.56, 0.05], [0, 0.72, 0.2]], [0.03, 0.022, 0.016, 0.012], { col: c[2], seg: 6 }); b.ball(0.055, { at: [0, 0.74, 0.22], col: hsl(0.25, 0.8, 0.55), glow: 1.1, seg: 8, st: 5 }); } },
    halo: { name: 'Ореол', make: (b, c) => { const p = [], r = []; for (let i = 0; i <= 28; i++) { const a = i / 28 * 6.28318531; p.push([Math.cos(a) * 0.42, 0.34, Math.sin(a) * 0.42]); r.push(0.045); } b.tube(p, r, { col: c[1], seg: 8 }); for (const s of [1, -1]) b.tube([[0, -0.04, 0], [0.42 * s, 0.34, 0]], [0.05, 0.03], { col: c[2], seg: 6 }); } },
    tank: { name: 'Бак', make: (b, c) => { b.ball(0.24, { at: [0, 0.18, 0], scale: [0.85, 0.85, 1.7], col: c[0], seg: 16, st: 9 }); b.lathe([[0.215, -0.06], [0.22, 0.06]], { at: [0, 0.18, 0], dir: [0, 0, 1], col: c[1], seg: 16 }); b.tube([[0, -0.06, 0], [0, 0.1, 0]], [0.09, 0.07], { col: c[2], seg: 8 }); } },
    scale: { name: 'Чешуя', make: (b, c) => { b.lathe([[0, -0.05], [0.26, -0.02], [0.27, 0.03], [0.16, 0.09], [0, 0.11]], { scale: [0.8, 1, 1.15], col: c[1], seg: 14 }); } },
    thorn: { name: 'Колючка', make: (b, c) => b.tube([[0, -0.05, 0], [0, 0.25, 0.03], [0, 0.48, 0.13]], [0.1, 0.06, 0.003], { col: c[2], seg: 9 }) },
    grip: { name: 'Захват', make: (b, c) => { b.ball(0.12, { at: [0, 0.02, 0], col: c[2], seg: 10, st: 6 }); for (let i = 0; i < 3; i++) { const a = i * 2.094, x = Math.cos(a), z = Math.sin(a); b.tube([[x * 0.07, 0.04, z * 0.07], [x * 0.24, 0.25, z * 0.24], [x * 0.2, 0.45, z * 0.2], [x * 0.05, 0.56, z * 0.05]], [0.045, 0.045, 0.035, 0.012], { col: DARK, seg: 7 }); } } },
    wing: { name: 'Крыло', tip: [-0.16, 1.42, -1.02], make: (b, c) => { b.fin([[-0.12, 0.62, -0.42, 0.075], [0.35, 0.3, -0.62, 0.05], [1.12, -0.42, -0.94, 0.02], [1.42, -0.86, -1.08, 0.004, -0.16]], { col: c[0] }); b.fin([[-0.1, 0.2, -0.3, 0.09], [0.36, -0.02, -0.46, 0.063], [0.85, -0.42, -0.72, 0.034]], { col: c[1] }); b.tube([[0, 0.02, -0.5], [0, 0.35, -0.625], [0, 1.12, -0.945], [-0.16, 1.42, -1.08]], [0.016, 0.02, 0.018, 0.005], { col: ION, glow: 1.5, seg: 5 }); } },
    fin: { name: 'Стабилизатор', make: (b, c) => { b.fin([[-0.08, 0.3, -0.34, 0.05], [0.28, -0.02, -0.46, 0.03], [0.62, -0.4, -0.66, 0.005]], { col: c[1] }); b.tube([[0, 0.05, -0.38], [0, 0.28, -0.465], [0, 0.61, -0.65]], [0.012, 0.015, 0.004], { col: ION, glow: 1.4, seg: 5 }); } },
    ion: { name: 'Ионный двигатель', nozzle: 0.4, ion: true, make: (b, c) => { b.lathe([[0.1, -0.3], [0.2, -0.16], [0.235, 0.06], [0.225, 0.075], [0.225, 0.115], [0.235, 0.13], [0.205, 0.38], [0.185, 0.4], [0.15, 0.3]], { col: c[1], lit: { 3: ION }, seg: 20 }); b.lathe([[0.16, 0.31], [0.1, 0.27], [0.045, 0.33], [0, 0.38]], { col: ION, glow: 1.7, seg: 16 }); } },
    ring: { name: 'Кольцевой привод', nozzle: 0.34, ion: true, make: (b, c) => { const ring = (r, y, w, o) => { const p = [], q = []; for (let i = 0; i <= 36; i++) { const a = i / 36 * 6.28318531; p.push([Math.cos(a) * r, y, Math.sin(a) * r]); q.push(w); } b.tube(p, q, o); }; ring(0.52, 0.3, 0.05, { col: c[0], seg: 8 }); ring(0.465, 0.3, 0.022, { col: ION, glow: 1.7, seg: 6 }); for (let i = 0; i < 3; i++) { const a = i * 2.0944 + 0.5236; b.tube([[Math.cos(a) * 0.1, -0.06, Math.sin(a) * 0.1], [Math.cos(a) * 0.5, 0.3, Math.sin(a) * 0.5]], [0.05, 0.028], { col: c[1], seg: 6 }); } b.ball(0.11, { at: [0, 0.16, 0], col: ION, glow: 1.6, seg: 12, st: 7 }); } },
    canopy: { name: 'Остекление', make: (b, c) => { b.lathe([[0.235, -0.09], [0.25, 0.01], [0.215, 0.035]], { scale: [0.86, 1, 2.1], col: c[1], seg: 26 }); b.lathe([[0.215, 0.02], [0.195, 0.09], [0.13, 0.155], [0, 0.185]], { scale: [0.86, 1, 2.1], col: ICE, glow: 0.25, seg: 26 }); b.tube([[0, 0.17, 0.2], [0, 0.192, 0], [0, 0.14, -0.3]], [0.011, 0.014, 0.011], { col: ION, glow: 1.2, seg: 5 }); } },
    seam: { name: 'Световой шов', make: (b, c) => { b.fin([[-0.05, 0.34, -0.34, 0.05], [0.02, 0.3, -0.3, 0.028]], { col: c[1] }); b.tube([[0, 0.02, -0.3], [0, 0.026, 0], [0, 0.02, 0.3]], [0.008, 0.021, 0.008], { col: ION, glow: 1.6, seg: 6 }); } },
    skid: { name: 'Магнитная опора', make: (b, c) => { b.fin([[-0.1, 0.17, -0.17, 0.05], [0.2, 0.06, -0.14, 0.035], [0.4, 0.05, -0.07, 0.025]], { col: c[1] }); b.lathe([[0, 0.38], [0.13, 0.395], [0.15, 0.43], [0.14, 0.445], [0.12, 0.46], [0, 0.462]], { scale: [0.7, 1, 1.35], col: c[2], lit: { 2: ION }, seg: 16 }); } }
  };
  const colors = d => d.col.map(c => hsl(c[0], c[1], c[2]));

  function hull(d) { // треугольники корпуса с гладкими нормалями
    const H = HULLS[d.hull] || HULLS[0], b = new Builder(), C3 = colors(d); b.lathe(H.pr, { dir: H.dir, col: C3[0], seg: 36, lit: H.lit && Object.fromEntries(H.lit.map(k => [k, ION])) }); const s = V.mul(H.flat, 1).map((x, i) => x * d.s[i]);
    for (let i = 0; i < b.p.length; i += 3) { const n = V.norm([b.n[i] / s[0], b.n[i + 1] / s[1], b.n[i + 2] / s[2]]); for (let k = 0; k < 3; k++) { b.p[i + k] *= s[k]; b.n[i + k] = n[k]; } const y = b.n[i + 1], q = i / 3 * 4; if (y < -0.45 && !b.c[q + 3]) for (let k = 0; k < 3; k++) b.c[q + k] = b.c[q + k] * 0.45 + C3[2][k] * 0.4; }
    return { b, s };
  }
  // Пересечение луча с треугольниками; far — взять самое дальнее
  function hit(p, idx, o, d, from, to, far) {
    let best = null, bt = far ? 0 : 1e9;
    for (let t = from; t < to; t++) {
      const a = (idx ? idx[t * 3] : t * 3) * 3, b = (idx ? idx[t * 3 + 1] : t * 3 + 1) * 3, c = (idx ? idx[t * 3 + 2] : t * 3 + 2) * 3;
      const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2], e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2];
      const hx = d[1] * e2z - d[2] * e2y, hy = d[2] * e2x - d[0] * e2z, hz = d[0] * e2y - d[1] * e2x, k = e1x * hx + e1y * hy + e1z * hz; if (Math.abs(k) < 1e-12) continue;
      const f = 1 / k, sx = o[0] - p[a], sy = o[1] - p[a + 1], sz = o[2] - p[a + 2], u = f * (sx * hx + sy * hy + sz * hz); if (u < -1e-5 || u > 1.00001) continue;
      const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (d[0] * qx + d[1] * qy + d[2] * qz); if (v < -1e-5 || u + v > 1.00001) continue;
      const w = f * (e2x * qx + e2y * qy + e2z * qz); if (w > 1e-5 && (far ? w > bt : w < bt)) { bt = w; best = { t: w, tri: t, u, v, a: a / 3, b: b / 3, c: c / 3 }; }
    }
    return best;
  }
  function seat(H, a) { // направление от центра -> точка и нормаль на корпусе
    const D = V.norm([a[0] * H.s[0], a[1] * H.s[1], a[2] * H.s[2]]), n = H.b.p.length / 9, h = hit(H.b.p, null, [0, 0, 0], D, 0, n, true); if (!h) return null;
    const N = [0, 1, 2].map(k => H.b.n[h.a * 3 + k] * (1 - h.u - h.v) + H.b.n[h.b * 3 + k] * h.u + H.b.n[h.c * 3 + k] * h.v); return { p: V.mul(D, h.t), n: V.norm(N) };
  }
  const toAnchor = (H, p) => V.norm([Math.abs(p[0]) / H.s[0], p[1] / H.s[1], p[2] / H.s[2]]).map(x => +x.toFixed(3));

  function build(d) {
    const H = hull(d), out = C.newOut(), C3 = colors(d); out.p = H.b.p.slice(); out.n = H.b.n.slice(); out.c = H.b.c.slice(); const hullTris = out.p.length / 9; for (let i = 0; i < hullTris * 3; i++) out.i.push(i);
    const seats = [], nozzles = [], tips = [];
    d.parts.forEach((q, i) => {
      const P = PARTS[q.k], h = seat(H, q.a); if (!P || !h) { seats.push(null); return; } const fr = C.surfFrame(h.n), R = M3.mul(fr, M3.quat(q.q)); seats.push({ ...h, fr, R });
      for (const s of q.m === 2 ? [1, -1] : [q.m || 1]) { C.place(out, P.make, [C3], R, h.p, q.s, s, 0, -1, i); if (P.nozzle) { const e = V.add(h.p, M3.v(R, [0, P.nozzle * q.s[1], 0])), w = M3.v(R, [0, 1, 0]); nozzles.push({ p: [e[0] * s, e[1], e[2]], d: [w[0] * s, w[1], w[2]], r: 0.2 * Math.max(q.s[0], q.s[2]), ion: !!P.ion }); }
        if (P.tip) { const e = V.add(h.p, M3.v(R, P.tip.map((x, k) => x * q.s[k]))); tips.push([e[0] * s, e[1], e[2]]); } }
    });
    let bottom = 0, r = 0; for (let i = 0; i < out.p.length; i += 3) { bottom = Math.min(bottom, out.p[i + 1]); r = Math.max(r, Math.hypot(out.p[i], out.p[i + 1], out.p[i + 2])); }
    return { H, seats, nozzles, tips, bottom, r, hullTris, ranges: out.ranges, pos: new Float32Array(out.p), idx: null, attrs: [[0, 3, new Float32Array(out.p)], [1, 3, new Float32Array(out.n)], [2, 4, new Float32Array(out.c)]] };
  }
  const Q0 = [0, 0, 0, 1], one = x => [x, x, x];
  const DEFAULT = { hull: 4, s: [1.08, 1, 1.06], col: [[0.56, 0.22, 0.8], [0.6, 0.3, 0.17], [0.55, 0.12, 0.5]], parts: [
    { k: 'wing', a: [0.985, 0.03, -0.16], s: [1, 1, 1], q: Q0, m: 2 }, { k: 'canopy', a: [0, 0.6, 0.8], s: one(1.05), q: Q0, m: 0 }, { k: 'ion', a: [0.42, -0.1, -0.88], s: one(1.1), q: [-0.272, -0.721, 0.453, 0.448], m: 2 }, { k: 'fin', a: [0.5, 0.75, -0.55], s: one(0.95), q: Q0, m: 2 },
    { k: 'seam', a: [0.75, 0.55, 0.35], s: one(1), q: Q0, m: 2 }, { k: 'skid', a: [0.5, -0.75, 0.3], s: one(0.85), q: Q0, m: 2 }, { k: 'skid', a: [0, -0.8, -0.6], s: one(0.85), q: Q0, m: 0 }, { k: 'lamp', a: [0, -0.35, 0.93], s: one(0.6), q: Q0, m: 0 }] };
  const speed = d => 1 + Math.min(0.42, d.parts.reduce((a, p) => a + (PARTS[p.k].nozzle ? 0.06 * (p.m === 2 ? 2 : 1) * Math.min(1.5, p.s[1]) : 0), 0));
  const count = d => d.parts.reduce((a, p) => a + (p.m === 2 ? 2 : 1), 0);
  function valid(d) { return d && HULLS[d.hull] && Array.isArray(d.s) && Array.isArray(d.parts) && d.parts.every(p => PARTS[p.k] && p.a && p.s && p.q) && d.parts.length <= RULE.parts; }

  KS.Ship = { RULE, HULLS, PARTS, DEFAULT, build, hull, hit, seat, toAnchor, colors, speed, count, valid };
})(typeof window !== 'undefined' ? window : globalThis);
