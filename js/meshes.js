// Модели собираются из тел вращения по seed'у. Файлов с моделями в игре нет.
(function (root) {
  'use strict';
  const KS = root.KS, { V, Rng, hash, hsl } = KS;

  class Builder {
    // lod меньше 1 — та же фигура из меньшего числа граней, для предметов вдали
    constructor(lod) { this.p = []; this.n = []; this.c = []; this.lod = lod || 1; }
    cut(n, min) { return this.lod < 1 ? Math.max(Math.min(n, min), Math.round(n * this.lod)) : n; }
    // profile: [[радиус, высота]...]; o: at, dir (ось Y), scale, arc [начало, сколько] — не весь оборот, col, glow, seg, flat, lit {номер пояска: цвет свечения}
    lathe(profile, o) {
      const seg = this.cut(o.seg || 8, o.seg > 13 ? 12 : 4), y = V.norm(o.dir || [0, 1, 0]), x = V.anyTangent(y), z = V.cross(x, y), s = o.scale || [1, 1, 1], at = o.at || [0, 0, 0], arc = o.arc || [0, 6.28318531];
      const pt = (r, h, a) => {
        const l = [Math.cos(a) * r * s[0], h * s[1], Math.sin(a) * r * s[2]];
        return [0, 1, 2].map(i => at[i] + x[i] * l[0] + y[i] * l[1] + z[i] * l[2]);
      };
      const nrm = (k, a) => {
        const A = profile[Math.max(0, k - 1)], B = profile[Math.min(profile.length - 1, k + 1)];
        const l = V.norm([Math.cos(a) * (B[1] - A[1]) / s[0], -(B[0] - A[0]) / s[1], Math.sin(a) * (B[1] - A[1]) / s[2]]);
        return V.norm([0, 1, 2].map(i => x[i] * l[0] + y[i] * l[1] + z[i] * l[2]));
      };
      for (let k = 0; k + 1 < profile.length; k++) for (let j = 0; j < seg; j++) {
        const a0 = arc[0] + j / seg * arc[1], a1 = arc[0] + (j + 1) / seg * arc[1], [r0, h0] = profile[k], [r1, h1] = profile[k + 1];
        const v = [[pt(r0, h0, a0), nrm(k, a0)], [pt(r1, h1, a0), nrm(k + 1, a0)], [pt(r1, h1, a1), nrm(k + 1, a1)], [pt(r0, h0, a1), nrm(k, a1)]];
        const fn = o.flat ? nrm(k, 0) && V.norm(V.add(V.add(v[0][1], v[1][1]), V.add(v[2][1], v[3][1]))) : null;
        for (const t of [r1 > 1e-5 ? [0, 1, 2] : null, r0 > 1e-5 ? [0, 2, 3] : null]) if (t) for (const q of t) {
          this.p.push(...v[q][0]); this.n.push(...(fn || v[q][1])); this.c.push(...(o.lit && o.lit[k] || o.col), o.lit && o.lit[k] ? 1.5 : o.glow || 0);
        }
      }
      return this;
    }
    ball(r, o) {
      if (this.lod < 1 && r < 0.036) return this; // бусины издали не видны
      const st = this.cut(o.st || 5, 2), pr = [];
      for (let i = 0; i <= st; i++) { const a = i / st * Math.PI; pr.push([Math.sin(a) * r, -Math.cos(a) * r]); }
      return this.lathe(pr, o);
    }
    // Труба вдоль ломаной: рога, усы, пальцы
    tube(path, radii, o) {
      if (this.lod < 1 && path.length > 5) { const keep = (_, i) => i % 2 === 0 || i === path.length - 1; radii = radii.filter(keep); path = path.filter(keep); }
      const seg = this.cut(o.seg || 7, 3), fr = path.map((p, i) => V.norm(V.sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)])));
      let x = V.anyTangent(fr[0]); const rings = path.map((p, i) => { x = V.tangent(x, fr[i]); const z = V.cross(x, fr[i]), out = []; for (let j = 0; j < seg; j++) { const a = j / seg * 6.28318531, n = V.add(V.mul(x, Math.cos(a)), V.mul(z, Math.sin(a))); out.push([V.mad(p, n, radii[i] * (o.flat || 1) * 1), n]); } return out; });
      for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < seg; j++) {
        const q = (j + 1) % seg, v = [rings[i][j], rings[i + 1][j], rings[i + 1][q], rings[i][q]];
        for (const k of [0, 1, 2, 0, 2, 3]) { this.p.push(...v[k][0]); this.n.push(...v[k][1]); this.c.push(...o.col, o.glow || 0); }
      }
      return this;
    }
    // Острое крыло: сечения-ромбы [высота, передний край, задний край, толщина, сдвиг вбок]
    fin(secs, o) {
      const ring = secs.map(([y, f, b, t, x]) => { const m = f * 0.4 + b * 0.6, q = x || 0; return [[q, y, f], [q + t, y, m], [q, y, b], [q - t, y, m]]; });
      for (let i = 0; i + 1 < ring.length; i++) for (let j = 0; j < 4; j++) {
        const q = (j + 1) % 4, v = [ring[i][j], ring[i + 1][j], ring[i + 1][q], ring[i][q]], mid = V.mul(V.add(V.add(ring[i][0], ring[i][2]), V.add(ring[i + 1][0], ring[i + 1][2])), 0.25), c = V.mul(V.add(V.add(v[0], v[1]), V.add(v[2], v[3])), 0.25);
        let n = V.norm(V.cross(V.sub(v[2], v[0]), V.sub(v[1], v[3]))); if (V.dot(n, V.sub(c, mid)) < 0) n = V.mul(n, -1);
        for (const k of [0, 1, 2, 0, 2, 3]) { this.p.push(...v[k]); this.n.push(...n); this.c.push(...o.col, o.glow || 0); }
      }
      return this;
    }
    attrs() { return [[0, 3, new Float32Array(this.p)], [1, 3, new Float32Array(this.n)], [2, 4, new Float32Array(this.c)]]; }
  }

  // Листва из последнего шара: s0 — с какого числа начинаются его вершины. Бока мнутся, грани ловят свет каждая по-своему
  function leafy(b, s0, c, amp) {
    const h = (x, y, z) => { const v = Math.sin(Math.round(x * 97) * 12.9898 + Math.round(y * 97) * 78.233 + Math.round(z * 97) * 37.719) * 43758.5453; return v - Math.floor(v); }; for (let i = s0; i < b.p.length; i += 9) { const P = [0, 3, 6].map(j => { const q = [b.p[i + j], b.p[i + j + 1], b.p[i + j + 2]], v = V.sub(q, c), k = 1 + (h(...v) - 0.45) * amp; return V.mad(c, v, k); }); let n = V.cross(V.sub(P[1], P[0]), V.sub(P[2], P[0])); const m = V.sub(V.mul(V.add(V.add(P[0], P[1]), P[2]), 1 / 3), c); if (V.len(n) < 1e-9) n = m; if (V.dot(n, m) < 0) n = V.mul(n, -1); n = V.norm(n); const o = V.norm(m), t = (0.8 + 0.34 * o[1]) * (0.88 + 0.24 * h(P[0][0] + 3, P[1][1], P[2][2])), z = V.norm(V.add(V.mul(n, 0.6), V.mul(o, 0.4))); for (let j = 0; j < 3; j++) { for (let q = 0; q < 3; q++) { b.p[i + j * 3 + q] = P[j][q]; b.n[i + j * 3 + q] = z[q]; } const w = (i / 3 + j) * 4; for (let q = 0; q < 3; q++) b.c[w + q] = Math.min(1, b.c[w + q] * t); } }
    return b;
  }

  const beam = () => new Builder().lathe([[0.1, 0], [1, -1]], { col: hsl(0.13, 0.9, 0.6), glow: 1, seg: 24 });

  function crystal() {
    const b = new Builder(), w = [1, 1, 1];
    for (const [dx, dz, h, r] of [[0, 0, 1.9, 0.3], [0.45, 0.1, 1.2, 0.22], [-0.35, 0.3, 1.05, 0.2], [-0.1, -0.45, 1.35, 0.2], [0.25, -0.35, 0.8, 0.16]])
      b.lathe([[r * 0.8, -0.3], [r, h * 0.65], [0, h]], { at: [dx * 0.6, 0, dz * 0.6], dir: [dx * 0.8, 1, dz * 0.8], col: w, glow: 0.3, seg: 6, flat: true });
    return b;
  }
  function pod() {
    const b = new Builder(), g = hsl(0.25, 0.5, 0.35), c = [1, 1, 1];
    b.lathe([[0.07, -0.2], [0.05, 0.9]], { col: g, seg: 5 });
    for (let i = 0; i < 4; i++) { const a = i * 1.571; b.lathe([[0, 0], [0.16, 0.3], [0, 0.75]], { at: [0, 0.8, 0], dir: [Math.cos(a), 0.7, Math.sin(a)], scale: [0.3, 1, 1], col: g, seg: 6 }); }
    return b.ball(0.32, { at: [0, 1.15, 0], col: c, glow: 0.55, seg: 10 });
  }
  function grain() {
    const b = new Builder(), gold = hsl(0.12, 0.95, 0.6), husk = hsl(0.07, 0.6, 0.35);
    b.lathe([[0, 0.2], [0.45, 0.6], [0.7, 1.3], [0.55, 2], [0.2, 2.6], [0, 2.9]], { col: gold, glow: 0.8, seg: 14 });
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; b.lathe([[0, 0], [0.35, 0.6], [0.25, 1.4], [0, 1.9]], { at: [Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4], dir: [Math.cos(a) * 0.7, 1, Math.sin(a) * 0.7], scale: [0.25, 1, 1], col: husk, seg: 7 }); }
    return b;
  }
  // Оранжерея: купола на стеблях, выращенные кораблём
  function post(cr) {
    const b = new Builder(), shell = hsl(0.11, 0.35, 0.78), rib = hsl(0.07, 0.4, 0.35), glass = hsl(0.3, 0.6, 0.5);
    const dome = (x, z, r) => {
      b.lathe([[r * 1.12, -0.6], [r * 1.12, 0.25], [r, 0.35]], { at: [x, 0, z], col: shell, seg: 14 });
      b.lathe([[r, 0.3], [r * 0.92, r * 0.55], [r * 0.6, r * 0.95], [0, r * 1.15]], { at: [x, 0, z], col: glass, glow: 0.22, seg: 14 });
      for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; b.ball(0.12, { at: [x + Math.cos(a) * r * 1.12, 0.3, z + Math.sin(a) * r * 1.12], col: cr, glow: 1.4, seg: 6, st: 4 }); }
    };
    dome(0, 0, 2.1); dome(3.9, 1.1, 1.3); dome(-2.7, 2.9, 1.1); dome(-1.4, -3.5, 1.5);
    for (const [x, z] of [[3.9, 1.1], [-2.7, 2.9], [-1.4, -3.5]]) b.lathe([[0.3, 0], [0.3, Math.hypot(x, z)]], { at: [0, 0.35, 0], dir: [x, 0, z], col: rib, seg: 8 });
    b.lathe([[0.32, 0], [0.14, 3.6], [0.5, 4.3], [0.62, 5], [0, 5.5]], { at: [2, 0, -2.2], col: cr, glow: 0.4, seg: 9 });
    return b;
  }

  // Растения: три дерева, два куста и две мелкие травы на планету. Формы не повторяются, выбор и цвет — из seed'а.
  // slot — номер вида в KS.R.FLORA: 0–2 деревья, 3–4 кусты, 5–6 мелочь под ногами
  function thin(b) { const q = k => Math.max(3, Math.round(k * 0.45)); for (const f of ['lathe', 'tube', 'ball']) { const o = b[f].bind(b); b[f] = (a, c, d) => f === 'tube' ? a.length > 3 || d.seg > 5 ? o(a, c, { ...d, seg: 3 }) : b : o(a, { ...c, seg: q(c.seg || 8), st: c.st ? 3 : c.st }, d); } return b; }
  // low — та же форма втрое меньшим числом треугольников, для дальнего плана
  function plant(seed, slot, srf, low) { const s = KS.Flora.style(seed); return KS.Flora.shape(grow(seed, slot, srf, low, s), s); }
  function grow(seed, slot, srf, low, st) {
    const t = KS.Flora.forms(seed)[slot], r = new Rng(hash(seed, 40 + slot)), b = low ? thin(new Builder()) : new Builder(), bark = V.lerp(srf.rockB, hsl(0.07, 0.4, 0.22), 0.55), up = (c, k) => c.map(x => Math.min(1, x * k));
    const leaf = V.lerp(srf.vegA, srf.flower, st.tone[slot]), dark = srf.vegB, h = r.range(1.2, 1.9), bx = r.range(-0.22, 0.22), bz = r.range(-0.22, 0.22);
    // ствол с изгибом и корнями; at(k) — точка на стволе
    const at = (H, k) => [bx * Math.sin(k * 2.6) * H * 0.5, H * k, bz * Math.sin(k * 3.1) * H * 0.5];
    if (slot > 4) return sprout(b, t, r, leaf, dark, srf.flower, bark);
    const trunk = (H, w) => { b.tube([[0, -0.3, 0], at(H, 0.08), at(H, 0.4), at(H, 0.75), at(H, 1)], [w * 1.7, w * 1.05, w * 0.8, w * 0.62, w * 0.4], { col: bark, seg: 7 }); for (let i = 0; i < 3; i++) { const a = i * 2.1 + h * 5; b.tube([[Math.cos(a) * w * 3, -0.16, Math.sin(a) * w * 3], [Math.cos(a) * w * 1.1, 0.03, Math.sin(a) * w * 1.1], at(H, 0.16)], [w * 0.25, w * 0.45, w * 0.3], { col: bark, seg: 5 }); } };
    if (t > 13) KS.Flora.BIG[t](b, { h, at, trunk, leaf, dark, bark, flower: srf.flower, bx, bz, fat: st.fat }, r);
    else if (t === 0) { // ярусы: юбки с опущенным краем
      trunk(h * 1.5, 0.085); for (let i = 0; i < 5; i++) { const k = 1 - i * 0.17, p = at(h * 1.5, 0.3 + i * 0.16); b.lathe([[k * 0.62, -0.06], [k * 0.74, -0.02], [k * 0.4, 0.2], [0.03, 0.46 - i * 0.02]], { at: p, dir: [r.range(-0.12, 0.12), 1, r.range(-0.12, 0.12)], col: up(V.lerp(dark, leaf, i / 4), 1), seg: 10 }); b.lathe([[0.02, 0.05], [k * 0.62, -0.06]], { at: p, col: up(dark, 0.55), seg: 10 }); }
    } else if (t === 1) { // зонтики на ветвях
      trunk(h, 0.1); const crowns = [[0, h * 1.12, 0, 0.92]]; for (let i = 0; i < 3; i++) { const a = i * 2.09 + r.range(-0.4, 0.4), l = r.range(0.55, 0.85); crowns.push([Math.cos(a) * l, h * r.range(0.72, 1.0), Math.sin(a) * l, r.range(0.38, 0.6)]); }
      for (const [x, y, z, q] of crowns) { const s0 = at(h, 0.62), s1 = [x, y, z]; b.tube([s0, V.add(V.lerp(s0, s1, 0.55), [0, 0.05, 0]), s1], [0.055, 0.04, 0.03], { col: bark, seg: 5 }); b.lathe([[q * 0.93, 0.0], [q, 0.05], [q * 0.86, 0.17], [q * 0.5, 0.29], [0, 0.34]], { at: s1, dir: [x * 0.25, 1, z * 0.25], col: q > 0.8 ? leaf : V.lerp(leaf, dark, 0.35), seg: 13 }); b.lathe([[0.02, 0.07], [q * 0.93, 0]], { at: s1, dir: [x * 0.25, 1, z * 0.25], col: up(dark, 0.6), seg: 13 }); }
    } else if (t === 2) { // пышная крона из шаров
      trunk(h, 0.11); for (let i = 0; i < 7; i++) { const a = i * 2.4, l = i ? r.range(0.34, 0.62) : 0, q = i ? r.range(0.27, 0.42) : 0.56, p = [Math.cos(a) * l, h * 1.05 + (i ? r.range(-0.25, 0.3) : 0.12), Math.sin(a) * l]; if (i) b.tube([at(h, 0.6), p], [0.045, 0.02], { col: bark, seg: 5 }); b.ball(q, { at: p, scale: [1, 0.82, 1], col: V.lerp(dark, leaf, 0.25 + (p[1] - h * 0.8) / (h * 0.6)), seg: 9, st: 6 }); }
    } else if (t === 3) { // веер: длинные листья дугой
      trunk(h * 0.9, 0.09); const top = at(h * 0.9, 1); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + r.range(-0.2, 0.2), l = r.range(0.75, 1.1), c = Math.cos(a), s1 = Math.sin(a), q = i % 2 ? 0.85 : 0.5; const P = k => [top[0] + c * l * k, top[1] + q * k * (1.35 - k * 1.25), top[2] + s1 * l * k]; b.tube([P(0), P(0.3), P(0.62), P(1)], [0.05, 0.13, 0.1, 0.004], { col: i % 2 ? leaf : dark, seg: 5 }); } b.ball(0.13, { at: top, col: srf.flower, seg: 8, st: 5 });
    } else if (t === 5) { // бамбук: коленчатые стебли пучком
      for (let i = 0; i < 6; i++) { const a = i * 2.4, l = 0.08 + i * 0.045, H = h * r.range(1.2, 1.9), x = Math.cos(a) * l, z = Math.sin(a) * l, P = k => [x * (1 + k * 1.6), H * k - 0.1, z * (1 + k * 1.6)]; for (let j = 0; j < 5; j++) b.lathe([[0.038, 0], [0.032, 0.03], [0.034, H * 0.185], [0.044, H * 0.2]], { at: P(j / 5), dir: V.sub(P(1), P(0)), col: V.lerp(dark, leaf, j / 5), seg: 7 }); for (let j = 0; j < 5; j++) { const p = P(0.5 + j * 0.12), c = a + j * 2.1; b.lathe([[0, 0], [0.075, 0.16], [0, 0.46]], { at: p, dir: [Math.cos(c), 0.35 - j * 0.1, Math.sin(c)], scale: [0.25, 1, 1], col: leaf, seg: 5 }); } }
    } else if (t === 6) { // грибы-великаны
      const cap = (x, z, H, q) => { const top = [x * 1.25, H, z * 1.25]; b.tube([[x, -0.2, z], [x * 1.05, H * 0.35, z], [x * 1.3, H * 0.75, z * 1.2], top], [q * 0.24, q * 0.17, q * 0.13, q * 0.16], { col: V.lerp(bark, [0.75, 0.68, 0.55], 0.7), seg: 9 }); b.lathe([[q, -0.05], [q * 1.02, 0.02], [q * 0.86, q * 0.32], [q * 0.45, q * 0.56], [0, q * 0.64]], { at: top, dir: [x * 0.2, 1, z * 0.2], col: leaf, seg: 18 }); b.lathe([[0.03, q * 0.12], [q * 0.7, q * 0.06], [q, -0.05]], { at: top, dir: [x * 0.2, 1, z * 0.2], col: srf.flower, glow: 0.35, seg: 18 }); for (let i = 0; i < 7; i++) { const a = i * 2.4, k = 0.25 + (i % 3) * 0.24; b.ball(q * 0.085, { at: [top[0] + Math.cos(a) * q * k, top[1] + q * 0.62 * Math.sqrt(1 - k * k * 0.9), top[2] + Math.sin(a) * q * k], scale: [1, 0.5, 1], col: srf.flower, glow: 0.25, seg: 7, st: 4 }); } };
      cap(0, 0, h * 1.05, 0.62); cap(0.5, 0.22, h * 0.6, 0.34); cap(-0.38, 0.4, h * 0.42, 0.26);
    } else if (t === 7) { // канделябр: толстые рёбра и поднятые руки
      const rib = (pts, w) => { b.tube(pts, pts.map((_, i) => i === pts.length - 1 ? w * 0.72 : w), { col: dark, seg: 9 }); const e = pts[pts.length - 1]; b.ball(w * 0.74, { at: e, col: leaf, seg: 9, st: 6 }); b.lathe([[0, 0], [w * 0.7, 0.07], [w * 0.95, 0.15]], { at: V.add(e, [0, w * 0.5, 0]), col: srf.flower, glow: 0.3, seg: 7 }); for (let i = 0; i + 1 < pts.length; i++) for (let j = 0; j < 5; j++) { const a = j * 1.257 + i, m = V.lerp(pts[i], pts[i + 1], 0.5); b.lathe([[0.012, 0], [0, 0.09]], { at: V.add(m, [Math.cos(a) * w * 0.9, 0, Math.sin(a) * w * 0.9]), dir: [Math.cos(a), 0.2, Math.sin(a)], col: [0.8, 0.75, 0.6], seg: 4 }); } };
      rib([[0, -0.2, 0], [0, h * 0.5, 0], [0, h, 0], [0, h * 1.45, 0]], 0.17); for (let i = 0; i < 4; i++) { const a = i * 1.6 + r.range(-0.3, 0.3), y = h * r.range(0.4, 0.85), l = r.range(0.38, 0.55), x = Math.cos(a), z = Math.sin(a); rib([[x * 0.1, y, z * 0.1], [x * l, y + 0.08, z * l], [x * l * 1.12, y + 0.3, z * l * 1.12], [x * l * 1.08, y + r.range(0.5, 0.85), z * l * 1.08]], 0.1); }
    } else if (t === 8) { // завитки: побеги, закрученные улиткой
      for (let i = 0; i < 6; i++) { const a = i * 1.047 + r.range(-0.2, 0.2), H = h * r.range(0.75, 1.25), x = Math.cos(a), z = Math.sin(a), P = [], W = []; for (let j = 0; j <= 18; j++) { const k = j / 18; let u, y; if (k < 0.5) { u = 0.08 + k * 0.5; y = H * k * 2; } else { const q = (k - 0.5) * 2, c = q * 8.4, w = 0.24 * (1 - q * 0.85); u = 0.33 + 0.24 - Math.cos(c) * w; y = H + Math.sin(c) * w; } P.push([x * u, y - 0.08, z * u]); W.push(0.055 * (1 - k * 0.7)); } b.tube(P, W, { col: V.lerp(dark, leaf, i / 5), seg: 6 }); b.ball(0.055, { at: P[18], col: srf.flower, glow: 0.6, seg: 7, st: 5 }); for (let j = 2; j < 9; j++) for (const s of [1, -1]) b.lathe([[0, 0], [0.05, 0.08], [0, 0.2]], { at: P[j], dir: [-z * s + x * 0.3, 0.25, x * s + z * 0.3], scale: [0.3, 1, 1], col: leaf, seg: 4 }); }
    } else if (t === 9) { // плакучая ива со светящимися нитями
      trunk(h * 1.15, 0.12); const top = at(h * 1.15, 1); b.ball(0.5, { at: V.add(top, [0, 0.08, 0]), scale: [1.25, 0.6, 1.25], col: V.lerp(dark, leaf, 0.7), seg: 13, st: 7 }); for (let i = 0; i < 26; i++) { const a = i * 2.4, l = 0.32 + 0.4 * ((i * 7 % 10) / 10), x = Math.cos(a) * l, z = Math.sin(a) * l, d = h * r.range(0.5, 0.95); b.tube([V.add(top, [x * 0.8, 0.12, z * 0.8]), V.add(top, [x * 1.15, -d * 0.3, z * 1.15]), V.add(top, [x * 1.2, -d * 0.7, z * 1.2]), V.add(top, [x * 1.12, -d, z * 1.12])], [0.035, 0.032, 0.022, 0.006], { col: i % 3 ? leaf : dark, seg: 4 }); if (i % 4 === 0) b.ball(0.04, { at: V.add(top, [x * 1.12, -d, z * 1.12]), col: srf.flower, glow: 0.8, seg: 6, st: 4 }); }
    } else if (t === 10) { // бутылочник: пузатый ствол и жидкая крона
      b.lathe([[0.42, -0.2], [0.34, 0.02], [0.4, h * 0.28], [0.36, h * 0.5], [0.17, h * 0.8], [0.12, h * 0.98]], { col: V.lerp(bark, [0.6, 0.5, 0.4], 0.35), seg: 13 }); for (let i = 0; i < 7; i++) { const a = i * 0.9, l = r.range(0.32, 0.6), e = [Math.cos(a) * l, h * r.range(1.1, 1.34), Math.sin(a) * l]; b.tube([[0, h * 0.93, 0], V.lerp([0, h * 0.95, 0], e, 0.5), V.lerp([0, h * 1, 0], e, 0.8), e], [0.07, 0.045, 0.035, 0.025], { col: bark, seg: 5 }); b.ball(r.range(0.15, 0.23), { at: e, scale: [1.3, 0.55, 1.3], col: V.lerp(dark, leaf, r.next()), seg: 9, st: 5 }); }
    } else if (t === 11) { // цветок-исполин
      b.tube([[0, -0.2, 0], at(h * 1.3, 0.3), at(h * 1.3, 0.7), at(h * 1.3, 1)], [0.1, 0.07, 0.06, 0.08], { col: dark, seg: 7 }); const top = at(h * 1.3, 1), tilt = V.norm([bx * 2, 1, bz * 2]); for (let k = 0; k < 2; k++) for (let i = 0; i < 8; i++) { const a = i * 0.785 + k * 0.39, u = k ? 0.95 : 0.35; b.lathe([[0.02, 0], [0.17, 0.26], [0.15, 0.44], [0, 0.66]].map(q => [q[0], q[1] * (k ? 0.75 : 1)]), { at: top, dir: V.add([Math.cos(a), u, Math.sin(a)], V.mul(tilt, 0.3)), scale: [0.16, 1, 1], col: k ? up(srf.flower, 1.15) : srf.flower, seg: 6 }); } b.ball(0.15, { at: V.add(top, V.mul(tilt, 0.1)), col: V.lerp(srf.flower, [1, 0.9, 0.4], 0.7), glow: 0.7, seg: 10, st: 6 }); for (let i = 0; i < 4; i++) { const a = i * 1.8; b.lathe([[0.02, 0], [0.16, 0.35], [0, 0.85]], { at: at(h * 1.3, 0.12 + i * 0.12), dir: [Math.cos(a), 0.55, Math.sin(a)], scale: [0.16, 1, 1], col: leaf, seg: 6 }); }
    } else if (t === 12) { // агава: розетка клинков со стрелой соцветия
      for (let i = 0; i < 26; i++) { const a = i * 2.4, k = i / 26, l = h * (0.95 - k * 0.4); b.lathe([[0.05, 0], [0.11, l * 0.3], [0.07, l * 0.65], [0, l]], { at: [0, 0.02, 0], dir: [Math.cos(a) * (1.1 - k), 0.35 + k * 1.5, Math.sin(a) * (1.1 - k)], scale: [0.3, 1, 1], col: V.lerp(dark, leaf, k), seg: 5 }); } b.tube([[0, 0.2, 0], [0, h * 0.7, 0], [0, h * 1.2, 0], [0, h * 1.6, 0]], [0.05, 0.04, 0.03, 0.02], { col: bark, seg: 6 }); for (let i = 0; i < 12; i++) { const a = i * 2.4, y = h * (1 + i * 0.052), q = 0.17 * (1 - i * 0.055); b.ball(0.055, { at: [Math.cos(a) * q, y, Math.sin(a) * q], col: srf.flower, glow: 0.4, seg: 6, st: 4 }); }
    } else if (t === 13) { // ходульник: корни-арки держат плоскую крону
      for (let i = 0; i < 7; i++) { const a = i * 0.898, x = Math.cos(a), z = Math.sin(a); b.tube([[x * 0.75, -0.25, z * 0.75], [x * 0.6, h * 0.28, z * 0.6], [x * 0.25, h * 0.55, z * 0.25], [0, h * 0.66, 0]], [0.03, 0.045, 0.055, 0.07], { col: bark, seg: 6 }); } b.tube([[0, h * 0.6, 0], [bx * 0.3, h * 0.85, 0], [bx * 0.5, h * 1.05, bz * 0.3], [bx * 0.5, h * 1.2, bz * 0.5]], [0.1, 0.08, 0.06, 0.05], { col: bark, seg: 7 }); for (let i = 0; i < 6; i++) { const a = i * 1.05, l = i ? 0.42 : 0, q = i ? 0.36 : 0.5; b.lathe([[0.03, -0.03], [q * 0.8, 0], [q, 0.07], [q * 0.6, 0.16], [0, 0.2]], { at: [bx * 0.5 + Math.cos(a) * l, h * (1.12 + (i % 2) * 0.12), bz * 0.5 + Math.sin(a) * l], col: V.lerp(dark, leaf, 0.4 + 0.12 * i), seg: 11 }); }
    } else { // высокая тонкая мачта с дисками и светящимися плодами
      trunk(h * 1.6, 0.07); for (let i = 0; i < 4; i++) { const p = at(h * 1.6, 0.42 + i * 0.17), q = 0.62 - i * 0.12; b.lathe([[0.04, 0], [q * 0.6, 0.06], [q, 0.2], [q * 0.94, 0.22], [q * 0.5, 0.1], [0.03, 0.06]], { at: p, dir: [r.range(-0.15, 0.15), 1, r.range(-0.15, 0.15)], col: V.lerp(dark, leaf, i / 3), seg: 11 }); if (i > 0) b.ball(0.085, { at: [p[0] + q * 0.7, p[1] - 0.02, p[2] + 0.1 * i], col: srf.flower, glow: 0.4, seg: 7, st: 5 }); } b.ball(0.17, { at: at(h * 1.6, 1.04), col: srf.flower, glow: 0.3, seg: 9, st: 6 });
    }
    return b;
  }

  // Мелочь под ногами: папоротник, грибная семейка, цветы, камыш, розетка, пуховики
  function sprout(b, t, r, leaf, dark, flower, bark) {
    const ring = (n, f) => { for (let i = 0; i < n; i++) f(i * 2.4 + r.range(-0.2, 0.2), i / n, i); };
    if (t === 0) ring(8, (a, k) => { const x = Math.cos(a), z = Math.sin(a), l = r.range(0.7, 1.05), P = q => [x * l * q, 0.75 * q * (1.5 - q) - 0.04, z * l * q]; b.tube([0, 0.35, 0.7, 1].map(P), [0.022, 0.018, 0.012, 0.003], { col: dark, seg: 4 }); for (let i = 2; i < 9; i++) for (const s of [1, -1]) { const p = P(i / 9), w = 0.3 * (1.05 - i / 9); b.p.push(...p, ...V.add(p, [-z * s * w + x * 0.08, 0.02, x * s * w + z * 0.08]), ...V.add(p, [x * 0.09, 0.03, z * 0.09])); for (let j = 0; j < 3; j++) { b.n.push(x * 0.2, 0.95, z * 0.2); b.c.push(...leaf, 0); } } });
    else if (t === 1) ring(7, (a, k, i) => { const l = i ? 0.12 + k * 0.42 : 0, h = r.range(0.25, 0.7) * (1 - k * 0.4), q = h * 0.36, p = [Math.cos(a) * l, h, Math.sin(a) * l]; b.tube([[p[0], -0.05, p[2]], [p[0] * 1.05, h * 0.5, p[2]], p], [q * 0.3, q * 0.22, q * 0.2], { col: [0.7, 0.65, 0.55], seg: 6 }); b.lathe([[0.01, 0.02], [q, -0.02], [q * 0.8, q * 0.5], [0, q * 0.8]], { at: p, col: flower, glow: 0.3, seg: 10 }); });
    else if (t === 2) ring(9, (a, k, i) => { const l = 0.08 + k * 0.45, h = r.range(0.45, 0.95), p = [Math.cos(a) * l * 1.3, h, Math.sin(a) * l * 1.3]; b.tube([[p[0] * 0.5, -0.05, p[2] * 0.5], [p[0] * 0.8, h * 0.5, p[2] * 0.8], p], [0.018, 0.015, 0.012], { col: dark, seg: 4 }); for (let j = 0; j < 5; j++) { const c = j * 1.257 + i; b.lathe([[0, 0], [0.045, 0.07], [0, 0.15]], { at: p, dir: [Math.cos(c), 0.45, Math.sin(c)], scale: [0.25, 1, 1], col: i % 3 ? flower : V.lerp(flower, [1, 1, 1], 0.5), seg: 4 }); } b.ball(0.035, { at: p, col: [1, 0.75, 0.2], glow: 0.4, seg: 5, st: 3 }); });
    else if (t === 3) ring(11, (a, k, i) => { const l = k * 0.3, h = r.range(0.8, 1.5), x = Math.cos(a) * l, z = Math.sin(a) * l; b.tube([[x, -0.05, z], [x * 1.3, h * 0.6, z * 1.3], [x * 1.9, h, z * 1.9]], [0.02, 0.016, 0.01], { col: i % 2 ? leaf : dark, seg: 4 }); if (i % 2) b.lathe([[0, 0], [0.045, 0.04], [0.045, 0.2], [0, 0.25]], { at: [x * 1.9, h - 0.05, z * 1.9], col: V.lerp(bark, flower, 0.5), glow: 0.15, seg: 7 }); });
    else if (t === 4) { ring(16, (a, k) => { b.lathe([[0.03, 0], [0.07, 0.25], [0, 0.75 - k * 0.3]], { dir: [Math.cos(a) * (1.05 - k), 0.3 + k * 1.3, Math.sin(a) * (1.05 - k)], scale: [0.35, 1, 1], col: V.lerp(dark, leaf, k), seg: 5 }); }); b.ball(0.09, { at: [0, 0.22, 0], col: flower, glow: 0.4, seg: 8, st: 5 }); }
    else if (t > 5) KS.Flora.LOW[t](b, { leaf, dark, flower, bark }, r, ring);
    else ring(6, (a, k, i) => { const l = i ? 0.3 : 0, q = r.range(0.13, 0.26), p = [Math.cos(a) * l, q + (i % 2) * 0.22, Math.sin(a) * l]; b.tube([[p[0] * 0.7, -0.05, p[2] * 0.7], [p[0], p[1] * 0.5, p[2]], p], [0.02, 0.02, 0.02], { col: dark, seg: 4 }); b.ball(q, { at: p, col: V.lerp(leaf, flower, k), glow: 0.12, seg: 10, st: 7 }); b.ball(q * 0.35, { at: V.add(p, [0, q * 0.9, 0]), col: flower, glow: 0.6, seg: 6, st: 4 }); });
    return b;
  }

  // диск тени, пучок травы, камень, валун
  function shade() { const b = new Builder(); for (let j = 0; j < 12; j++) { const a = j / 12 * 6.28318531, c = (j + 1) / 12 * 6.28318531; b.p.push(0, 0, 0, Math.cos(a), 0, Math.sin(a), Math.cos(c), 0, Math.sin(c)); for (let k = 0; k < 3; k++) { b.n.push(0, 1, 0); b.c.push(0, 0, 0, k ? 0 : 1); } } return b; }
  function tuft() { const b = new Builder(); for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.4, l = 0.7 + (i % 3) * 0.22, x = Math.cos(a), z = Math.sin(a), w = 0.045, q = [[x * 0.05 - z * w, 0, z * 0.05 + x * w], [x * 0.05 + z * w, 0, z * 0.05 - x * w], [x * 0.16 + z * w * 0.6, l * 0.6, z * 0.16 - x * w * 0.6], [x * 0.16 - z * w * 0.6, l * 0.6, z * 0.16 + x * w * 0.6], [x * 0.4, l, z * 0.4]]; for (const k of [0, 1, 2, 0, 2, 3, 3, 2, 4]) { const t = q[k][1] / l; b.p.push(...q[k]); b.n.push(x * 0.5, 0.8, z * 0.5); b.c.push(0.62 + t * 0.55, 0.62 + t * 0.55, 0.62 + t * 0.55, t > 0.55 ? 1 : 0); } } return b; }
  function stone(seed) { const b = new Builder(), r = new Rng(seed), pr = [[0, -0.3], [0.5, -0.2], [0.62, 0.12], [0.42, 0.42], [0, 0.52]]; b.lathe(pr.map(p => [p[0] * r.range(0.8, 1.2), p[1]]), { scale: [r.range(0.8, 1.3), 1, r.range(0.7, 1.1)], col: [1, 1, 1], seg: 7, flat: true }); return b; }
  // Скала как у настоящей глыбы: её обкололи плоскостями. planes — [направление, расстояние от середины]; soft — скол вдоль рёбер
  function hewn(b, planes, o) {
    const cut = L => L.map(([n, d], i) => { const x = V.anyTangent(n), y = V.cross(n, x), c = V.mul(n, d); let P = [[-6, -6], [6, -6], [6, 6], [-6, 6]].map(q => V.mad(V.mad(c, x, q[0]), y, q[1])), E = [-1, -1, -1, -1]; for (let k = 0; k < L.length && P.length; k++) { if (k === i) continue; const [m, e] = L[k], Q = [], F = []; for (let a = 0; a < P.length; a++) { const z = (a + 1) % P.length, u = V.dot(P[a], m) - e, v = V.dot(P[z], m) - e; if (u <= 0) { Q.push(P[a]); F.push(v <= 0 ? E[a] : E[a]); if (v > 0) { Q.push(V.lerp(P[a], P[z], u / (u - v))); F.push(k); } } else if (v <= 0) { Q.push(V.lerp(P[a], P[z], u / (u - v))); F.push(E[a]); } } P = Q; E = F; } return [n, P, E]; });
    let faces = cut(planes); if (o.soft) { const more = []; faces.forEach(([n, P, E], i) => E.forEach((k, a) => { if (k <= i || P.length < 3) return; const m = planes[k][0], h = V.norm(V.add(n, m)); if (V.dot(n, m) < 0.93) more.push([h, V.dot(h, P[a]) - o.soft * (0.6 + 0.8 * KS.hash01(i, k))]); })); faces = cut(planes.concat(more)); }
    for (const [n, P] of faces) for (let a = 1; a + 1 < P.length; a++) { const T = [P[0], P[a], P[a + 1]].map(o.put), N = V.cross(V.sub(T[1], T[0]), V.sub(T[2], T[0])), l = V.len(N); if (l < 1e-7) continue; for (const p of T) { const k = o.shade ? o.shade(p) : 1; b.p.push(...p); b.n.push(...V.mul(N, 1 / l)); b.c.push(o.col[0] * k, o.col[1] * k, o.col[2] * k, 0); } }
  }
  // Породы камней: 0 глыба, 1 слоистый останец, 2 окатанный валун, 3 зубцы. На планете три породы из четырёх
  const breeds = seed => { const skip = hash(seed, 45) % 4; return [0, 1, 2, 3].filter(k => k !== skip); }, breed = (seed, z) => breeds(seed)[Math.floor(z * 97.13 % 1 * 3)];
  // near — вид в упор: сколы по рёбрам и осыпь у подножия; hold — камень в луче: без глубокого основания
  function boulder(seed, srf, kind, near, hold) {
    const b = new Builder(), k = kind === undefined ? breeds(seed)[0] : kind, r = new Rng(hash(seed, 440 + k)), base = hold ? -0.35 : -0.95, tone = () => V.lerp(srf.rockB, srf.rockA, r.range(0.25, 0.75)), foot = p => 0.62 + 0.38 * KS.smooth(-0.05, 0.4, p[1]);
    const rock = (at, S, n, lean, col, shade, soft, low) => { const pl = []; for (let i = 0; i < n; i++) { const y = 1 - (i + 0.5) * 2 / n, a = i * 2.39996 + r.range(-0.45, 0.45), q = Math.sqrt(1 - y * y); pl.push([V.norm([Math.cos(a) * q, y + r.range(-0.18, 0.18), Math.sin(a) * q]), r.range(0.8, 1)]); } const up = V.norm([lean[0], 1, lean[1]]), x = V.norm(V.cross(up, [0, 0, 1])), z = V.cross(x, up); hewn(b, pl, { soft: near ? soft : 0, col, shade, put: p => { const v = V.add(at, V.add(V.add(V.mul(x, p[0] * S[0]), V.mul(up, p[1] * S[1])), V.mul(z, p[2] * S[2]))); if (low !== undefined && v[1] < 0) v[1] *= low; return v; } }); };
    if (k === 0) { rock([0, 0.15, 0], [0.82, 0.88, 0.74], 13, [r.range(-0.25, 0.25), r.range(-0.25, 0.25)], tone(), foot, 0.035, base / -0.6); rock([r.range(0.36, 0.5), -0.05, r.range(-0.34, 0.34)], [0.42, 0.5, 0.46], 11, [0.3, r.range(-0.3, 0.3)], tone(), foot, 0.04, hold ? 0.6 : 1.5); }
    else if (k === 1) { let y = base, w = 1; const c = tone(), n = 5; for (let i = 0; i < n; i++) { const h = i ? r.range(0.17, 0.32) : 0.28 - base, s = w * r.range(0.86, 1.02), a = r.range(0, 6.28), pl = [[[0, 1, 0], h], [[0, -1, 0], 0]]; for (let j = 0; j < 7; j++) { const t = a + j * 0.8976 + r.range(-0.2, 0.2); pl.push([V.norm([Math.cos(t), r.range(-0.08, 0.16), Math.sin(t)]), s * r.range(0.8, 0.95)]); } const o = i ? [r.range(-0.1, 0.1), y, r.range(-0.1, 0.1)] : [0, y, 0], q = i % 2 ? 0.86 : 1.06; hewn(b, pl, { soft: near ? 0.03 : 0, col: V.mul(c, q), shade: foot, put: p => V.add(p, o) }); y += h - 0.012; w *= r.range(0.78, 0.95); } }
    else if (k === 2) { const c = tone(), s = r.range(0, 9), seg = near ? 16 : 9, st = near ? 11 : 7, P = (i, j) => { const a = i / seg * 6.2831853, t = j / st * Math.PI, q = Math.sin(t), d = [Math.cos(a) * q, Math.cos(t), Math.sin(a) * q], w = 1 + 0.3 * KS.gn(d[0] * 1.3 + s, d[1] * 1.3, d[2] * 1.3); const p = [d[0] * w * 0.94, d[1] * w * 0.82 + 0.16, d[2] * w * 0.84]; if (p[1] < 0) p[1] *= base / -0.6; return p; }; for (let j = 0; j < st; j++) for (let i = 0; i < seg; i++) for (const T of [[[i, j], [i + 1, j], [i + 1, j + 1]], [[i, j], [i + 1, j + 1], [i, j + 1]]]) { const Q = T.map(q => P(q[0] % seg, q[1])); if (V.len(V.cross(V.sub(Q[1], Q[0]), V.sub(Q[2], Q[0]))) < 1e-6) continue; for (const [x, y] of T) { const p = P(x % seg, y), e = 0.02, n = V.cross(V.sub(P(x + e, KS.clamp(y, 0.03, st - 0.03)), P(x - e, KS.clamp(y, 0.03, st - 0.03))), V.sub(P(x, KS.clamp(y, 0.03, st - 0.03) + e), P(x, KS.clamp(y, 0.03, st - 0.03) - e))), l = V.len(n) || 1, g = V.dot(n, [p[0], p[1] - 0.1, p[2]]) < 0 ? -1 / l : 1 / l; b.p.push(...p); b.n.push(...V.mul(n, g)); b.c.push(...V.mul(c, foot(p)), 0); } } rock([-0.74, 0, 0.3], [0.28, 0.3, 0.26], 11, [0, 0], tone(), foot, 0.05, hold ? 0.8 : 1.5); }
    else for (let i = 0; i < 5; i++) { const a = i * 1.2566 + r.range(-0.3, 0.3), q = i ? r.range(0.42, 0.62) : 0.05, h = i ? r.range(0.45, 0.85) : 1.02, w = i ? r.range(0.24, 0.34) : 0.42; rock([Math.cos(a) * q, i ? 0 : 0.05, Math.sin(a) * q], [w, h, w * 0.85], 11, [Math.cos(a) * q * 0.75, Math.sin(a) * q * 0.75], tone(), foot, 0.06, hold ? 0.4 : 1.2); }
    if (near && !hold) for (let i = 0; i < 11; i++) { const a = i * 2.4 + r.range(-0.4, 0.4), q = r.range(0.88, 1.24), s = r.range(0.045, 0.13); rock([Math.cos(a) * q, s * 0.3, Math.sin(a) * q], [s, s * 0.8, s * 0.9], 8, [r.range(-0.4, 0.4), r.range(-0.4, 0.4)], tone(), () => 0.86, 0); } // осыпь
    return b;
  }
  // Поющая друза: высокие тонкие призмы на каменной пятке
  function spire() {
    const b = new Builder(), w = [1, 1, 1], st = [0.16, 0.15, 0.17]; b.lathe([[0.62, -0.5], [0.55, 0.05], [0.3, 0.2], [0, 0.24]], { col: st, seg: 7, flat: true });
    for (const [dx, dz, h, r, l] of [[0, 0, 2.6, 0.2, 0.05], [0.2, 0.08, 1.9, 0.14, 0.2], [-0.18, 0.14, 1.6, 0.13, 0.22], [-0.06, -0.2, 2.05, 0.13, 0.16], [0.14, -0.2, 1.1, 0.1, 0.34], [-0.26, -0.1, 0.95, 0.09, 0.42]]) b.lathe([[r * 0.7, -0.2], [r, h * 0.78], [0, h]], { at: [dx, 0, dz], dir: [dx * l * 4, 1, dz * l * 4], col: w, glow: 1, seg: 6, flat: true });
    return b;
  }
  // Слиток: раскалённое ядро в чёрных обломках корки
  function ember() {
    const b = new Builder(), r = new Rng(77); b.ball(0.62, { at: [0, 0.35, 0], col: [1, 0.3, 0.05], glow: 0.9, seg: 9 });
    for (let i = 0; i < 13; i++) { const y = 1 - 2 * (i + 0.5) / 13, a = i * 2.4, k = Math.sqrt(1 - y * y), d = [Math.cos(a) * k, y, Math.sin(a) * k], s = r.range(0.26, 0.36); b.lathe([[s, 0], [s * 0.92, 0.14], [0, 0.24]], { at: [d[0] * 0.55, 0.35 + d[1] * 0.55, d[2] * 0.55], dir: d, col: V.mul([0.09, 0.075, 0.075], r.range(0.7, 1.3)), seg: 5, flat: true }); }
    return b;
  }
  KS.Builder = Builder;
  KS.Mesh = { breeds, breed, leafy, beam, crystal, pod, grain, post, plant, shade, tuft, stone, boulder, spire, ember };
})(typeof window !== 'undefined' ? window : globalThis);
