// Существа: геном -> позвоночник и суставы -> кожа (изоповерхность) -> веса костей -> процедурная анимация.
// Чистые функции без DOM и WebGL. Единицы генома — метры, z смотрит вперёд, позвоночник лежит в плоскости x = 0.
(function (root) {
  'use strict';
  const KS = root.KS, { V, M3, clamp, lerp, smooth, Rng, hash, hash01, hsl, gn, Builder } = KS;

  // Пределы тела. Именно они не дают собрать гиганта или сломать позвоночник.
  const RULE = {
    nodes: [3, 13], seg: [0.13, 0.42], bend: 0.8, r: [0.05, 0.46], len: 3.6, tall: 3.3, wide: 1.5, mass: 260,
    limbs: 4, parts: 18, bone: [0.08, 0.8], limbR: [0.025, 0.16], scale: [0.4, 2.4], bones: 48
  };
  const clone = g => JSON.parse(JSON.stringify(g));
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

  // --- позвоночник: узел = [y, z, радиус], от хвоста к голове
  // Узел k стоит, соседи тянутся за ним, как звенья: длина и изгиб каждого сустава ограничены.
  function relax(sp, k) {
    const n = sp.length;
    const pull = (i, j) => { const y = sp[i][0] - sp[j][0], z = sp[i][1] - sp[j][1], l = Math.hypot(y, z) || 1e-6, q = clamp(l, RULE.seg[0], RULE.seg[1]) / l; sp[i][0] = sp[j][0] + y * q; sp[i][1] = sp[j][1] + (l < 1e-5 ? RULE.seg[0] * Math.sign(i - j) : z * q); };
    const bend = (i, j, h) => {
      const a = Math.atan2(sp[j][0] - sp[h][0], sp[j][1] - sp[h][1]), y = sp[i][0] - sp[j][0], z = sp[i][1] - sp[j][1], d = wrap(Math.atan2(y, z) - a);
      if (Math.abs(d) > RULE.bend) { const b = a + Math.sign(d) * RULE.bend, l = Math.hypot(y, z); sp[i][0] = sp[j][0] + Math.sin(b) * l; sp[i][1] = sp[j][1] + Math.cos(b) * l; }
    };
    for (let i = k + 1; i < n; i++) { pull(i, i - 1); if (i >= 2) bend(i, i - 1, i - 2); }
    for (let i = k - 1; i >= 0; i--) { pull(i, i + 1); if (i + 2 < n) bend(i, i + 1, i + 2); }
    // толщина меняется плавно: шар не может проглотить соседний позвонок
    for (const p of sp) p[2] = clamp(p[2], RULE.r[0], RULE.r[1]);
    const taper = (i, j) => { const l = Math.hypot(sp[i][0] - sp[j][0], sp[i][1] - sp[j][1]) * 0.8; sp[i][2] = clamp(sp[i][2], sp[j][2] - l, sp[j][2] + l); };
    for (let i = k + 1; i < n; i++) taper(i, i - 1); for (let i = k - 1; i >= 0; i--) taper(i, i + 1);
    return sp;
  }

  function mass(g) {
    let m = 0; const s = g.spine;
    for (let i = 0; i + 1 < s.length; i++) { const l = Math.hypot(s[i][0] - s[i + 1][0], s[i][1] - s[i + 1][1]), a = s[i][2], b = s[i + 1][2]; m += Math.PI / 3 * l * (a * a + a * b + b * b); }
    for (const q of g.limbs) { let p = [0, 0, 0]; q.j.forEach((b, i) => { m += 2 * Math.PI * V.dist(p, b) * q.r[i] * q.r[i + 1]; p = b; }); }
    for (const p of g.parts) m += 0.004 * p.s[0] * p.s[1] * p.s[2] * (p.m === 2 ? 2 : 1);
    return m * 1000 * 0.55;
  }
  // null — тело годится, иначе причина отказа
  function problem(g) {
    const s = g.spine;
    if (s.length < RULE.nodes[0]) return 'Позвоночник слишком короткий';
    if (s.length > RULE.nodes[1]) return 'Больше позвонков добавить нельзя';
    if (g.limbs.length > RULE.limbs) return 'Больше четырёх пар конечностей не вырастить';
    if (g.parts.length > RULE.parts) return 'Слишком много деталей';
    const sk = skeleton(g), b = sk.box;
    if (b[1][2] - b[0][2] > RULE.len) return 'Существо стало бы слишком длинным';
    if (b[1][1] - b[0][1] > RULE.tall) return 'Существо стало бы слишком высоким';
    if (b[1][0] > RULE.wide) return 'Конечности слишком широко расставлены';
    if (mass(g) > RULE.mass) return 'Слишком тяжёлое: кости не выдержат';
    for (let i = 0; i < s.length; i++) for (let j = i + 3; j < s.length; j++) if (Math.hypot(s[i][0] - s[j][0], s[i][1] - s[j][1]) < (s[i][2] + s[j][2]) * 0.7) return 'Позвоночник пересёк сам себя';
    return null;
  }

  // --- рамки: точка на цепочке и её локальные оси
  function frameAt(P, t, limb) {
    const n = P.length, i = clamp(Math.floor(t), 0, n - 2), f = clamp(t - i, 0, 1), w = V.norm(V.sub(P[i + 1], P[i]));
    let x = [1, 0, 0];
    if (limb) x = V.tangent(Math.abs(w[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1], w);
    return { p: V.lerp(P[i], P[i + 1], f), x, u: V.cross(w, x), w, i, f };
  }
  const footH = l => l.r[3] * 0.9 + 0.02;

  // Геном -> положения костей в покое. Начало координат — земля под центром масс.
  function skeleton(g, shift) {
    let S = g.spine.map(p => [0, p[0], p[1]]); const r = g.spine.map(p => p[2]), n = S.length;
    let limbs = g.limbs.map(l => {
      const f = frameAt(S, l.a.t), d = l.a.d, D = V.norm(V.add(V.add(V.mul(f.x, Math.max(0.05, d[0])), V.mul(f.u, d[1])), V.mul(f.w, d[2])));
      const hip = V.mad(f.p, D, lerp(r[f.i], r[f.i + 1], f.f) * 0.55);
      return { k: l.k, tip: l.tip, r: l.r, seg: f.i, at: l.a.t, j: [hip, ...l.j.map(o => V.add(hip, o))] };
    });
    if (!shift) {
      let y = 1e9, m = 0, mz = 0;
      const legs = limbs.filter(l => l.k === 'leg'); for (const l of legs) y = Math.min(y, l.j[3][1] - footH(l));
      S.forEach((p, i) => { y = Math.min(y, p[1] - r[i]); });
      for (let i = 0; i + 1 < n; i++) { const a = V.dist(S[i], S[i + 1]) * (r[i] + r[i + 1]) ** 2; m += a; mz += a * (S[i][2] + S[i + 1][2]) / 2; }
      shift = [0, -y, -mz / m];
    }
    S = S.map(p => V.add(p, shift)); for (const l of limbs) l.j = l.j.map(p => V.add(p, shift));
    const box = [[0, 1e9, 1e9], [0, -1e9, -1e9]], grow = (p, q) => { box[1][0] = Math.max(box[1][0], p[0] + q); for (const k of [1, 2]) { box[0][k] = Math.min(box[0][k], p[k] - q); box[1][k] = Math.max(box[1][k], p[k] + q); } };
    S.forEach((p, i) => grow(p, r[i])); for (const l of limbs) l.j.forEach((p, i) => grow(p, l.r[i])); box[0][0] = -box[1][0];

    // кости: сегменты позвоночника, затем конечности (правая, левая), затем челюсть и три мягкие: уши, плащ, живот
    const bones = []; for (let i = 0; i + 1 < n; i++) bones.push({ a: S[i], b: S[i + 1], r: (r[i] + r[i + 1]) / 2 });
    const flip = p => [-p[0], p[1], p[2]];
    for (const l of limbs) { l.base = [0, 0]; [1, -1].forEach((s, q) => { l.base[q] = bones.length; const J = s > 0 ? l.j : l.j.map(flip); for (let i = 0; i < 3; i++) bones.push({ a: J[i], b: J[i + 1], r: (l.r[i] + l.r[i + 1]) / 2 }); if (l.k === 'leg') bones.push({ a: J[3], b: V.add(J[3], [0, 0, 0.02]), r: l.r[3], tip: true }); }); }
    const legs = limbs.filter(l => l.k === 'leg').sort((a, b) => b.j[0][2] - a.j[0][2]);
    const rootSeg = legs.length ? clamp(Math.round(legs.reduce((a, l) => a + l.at, 0) / legs.length), 1, n - 2) : clamp(n >> 1, 1, n - 2);
    const top = limbs.length ? Math.max(...limbs.map(l => l.at)) : rootSeg;
    const sk = { S, r, limbs, legs, bones, jaw: bones.length, shift, box, root: rootSeg, neck: clamp(Math.ceil(top), rootSeg, n - 2), n };
    const arm = limbs.find(l => l.k === 'arm'); sk.arm = arm || null; sk.nod = arm ? Math.min(n - 2, Math.max(sk.neck, arm.seg + 1)) : sk.neck; /* шея гнётся выше плеч: голова поворачивается, а руки нет */ sk.height = box[1][1]; sk.reach = legs.length ? legs.reduce((a, l) => a + l.j[0][1], 0) / legs.length : 0.2;
    // чтобы не упасть, двуногий держит ступни под центром масс
    sk.lean = 0; if (legs.length === 1) sk.lean = clamp(-legs[0].j[3][2], -sk.reach * 0.55, sk.reach * 0.55);
    sk.stable = legs.length > 1 ? Math.min(...legs.map(l => l.j[3][2])) < 0.05 && Math.max(...legs.map(l => l.j[3][2])) > -0.05 : !legs.length || Math.abs(legs[0].j[3][2] + sk.lean) < 0.12;
    if (arm) { const L = [0, 1, 2].map(i => V.dist(arm.j[i], arm.j[i + 1])); sk.palm = arm.r[3] * 1.65; sk.span = L[0] + L[1] + L[2] + sk.palm; sk.L = L; } // span — рука от плеча до середины ладони
    sk.soft = [n - 2, Math.max(sk.root, Math.min(n - 2, arm ? arm.seg - (arm.seg > sk.root ? 1 : 0) : sk.neck - 1)), sk.root]; // за какой костью идёт мягкая
    return sk;
  }

  // --- тело как поле расстояний: скруглённые конусы вдоль костей, слитые гладким минимумом
  function cone(a, b, r1, r2) { const d = V.sub(b, a), l2 = Math.max(1e-6, V.dot(d, d)), rr = clamp(r1 - r2, -Math.sqrt(l2) * 0.95, Math.sqrt(l2) * 0.95); return { ax: a[0], ay: a[1], az: a[2], x: d[0], y: d[1], z: d[2], l2, rr, a2: l2 - rr * rr, il: 1 / l2, r1, r2: r1 - rr }; }
  function dCone(c, px, py, pz) {
    const ax = px - c.ax, ay = py - c.ay, az = pz - c.az, y = ax * c.x + ay * c.y + az * c.z, z = y - c.l2;
    const qx = ax * c.l2 - c.x * y, qy = ay * c.l2 - c.y * y, qz = az * c.l2 - c.z * y, x2 = qx * qx + qy * qy + qz * qz, y2 = y * y * c.l2, z2 = z * z * c.l2;
    const k = Math.sign(c.rr) * c.rr * c.rr * x2;
    if (Math.sign(z) * c.a2 * z2 > k) return Math.sqrt(x2 + z2) * c.il - c.r2;
    if (Math.sign(y) * c.a2 * y2 < k) return Math.sqrt(x2 + y2) * c.il - c.r1;
    return (Math.sqrt(x2 * c.a2 * c.il) + y * c.rr) * c.il - c.r1;
  }
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
  function field(sk, min) { // min — не тоньше этого: у грубой сетки тонкая нога иначе распадается на капли
    const w = r => Math.max(r, min || 0);
    const body = [], arms = [];
    for (let i = 0; i + 1 < sk.n; i++) body.push(cone(sk.S[i], sk.S[i + 1], sk.r[i], sk.r[i + 1]));
    for (const l of sk.limbs) { const c = []; for (let i = 0; i < 3; i++) c.push(cone(l.j[i], l.j[i + 1], w(l.r[i]), w(l.r[i + 1]))); arms.push(c); }
    return (x, y, z) => {
      x = Math.abs(x); let d = 1e3; for (const c of body) d = smin(d, dCone(c, x, y, z), 0.05);
      for (const q of arms) { let e = 1e3; for (const c of q) e = smin(e, dCone(c, x, y, z), 0.025); d = smin(d, e, 0.09); } return d;
    };
  }
  const grad = (f, p) => { const e = 0.004; return V.norm([f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)]); };

  // Поверхностные сети: сетка считается только справа, левая половина — отражение
  // fat — та же форма с утолщёнными ногами: по ней строится связность, а вершины ложатся на настоящую поверхность f
  function* surfaceNet(f, box, h, fat) {
    const cx = Math.ceil((box[1][0] + h * 2) / h), nx = cx * 2 + 1, y0 = box[0][1] - h * 2, z0 = box[0][2] - h * 2, ny = Math.ceil((box[1][1] - y0) / h) + 3, nz = Math.ceil((box[1][2] - z0) / h) + 3;
    const F = new Float32Array(nx * ny * nz).fill(1), id = (i, j, k) => i + nx * (j + ny * k), B = 4, lim = B * h * 0.95;
    for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) { yield; for (let i = cx; i < nx; i += B) {
      const d = fat((i - cx + 1.5) * h, y0 + (j + 1.5) * h, z0 + (k + 1.5) * h), far = Math.abs(d) > lim;
      for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) { const v = far ? d : fat((a - cx) * h, y0 + b * h, z0 + c * h); F[id(a, b, c)] = v; F[id(2 * cx - a, b, c)] = v; }
    } }
    const pos = [], idx = [], map = new Int32Array(nx * ny * nz).fill(-1), st = [1, nx, nx * ny], off = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      if (!i && !(j & 7)) yield; const o = id(i, j, k); let m = 0; for (let q = 0; q < 8; q++) if (F[o + off[q]] < 0) m |= 1 << q; if (m === 0 || m === 255) continue;
      let x = 0, y = 0, z = 0, c = 0;
      for (let q = 0; q < 8; q++) for (let ax = 0; ax < 3; ax++) if (!(q >> ax & 1)) { const p = q | 1 << ax; if ((m >> q & 1) === (m >> p & 1)) continue; const a = F[o + off[q]], b = F[o + off[p]], t = a / (a - b); x += (q & 1) + (ax === 0 ? t : 0); y += (q >> 1 & 1) + (ax === 1 ? t : 0); z += (q >> 2 & 1) + (ax === 2 ? t : 0); c++; }
      map[o] = pos.length; let p = [(i - cx + x / c) * h, y0 + (j + y / c) * h, z0 + (k + z / c) * h];
      const g = grad(f, p); p = V.mad(p, g, -clamp(f(p[0], p[1], p[2]), -h, h)); p = V.mad(p, g, -clamp(f(p[0], p[1], p[2]), -h, h) * 0.9); pos.push([p, g]);
    }
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const o = id(i, j, k), s = F[o] < 0;
      for (let a = 0; a < 3; a++) { if (s === F[o + st[a]] < 0) continue; const u = st[(a + 1) % 3], v = st[(a + 2) % 3], q = [map[o], map[o - u], map[o - u - v], map[o - v]]; if (q.some(e => e < 0)) continue; if (s) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); else idx.push(q[0], q[2], q[1], q[0], q[3], q[2]); }
    }
    return { pos, idx };
  }

  // --- детали. Локально: Y — наружу от кожи, Z — вперёд.
  const BLACK = [0.012, 0.014, 0.016], BONE = hsl(0.12, 0.35, 0.82), TOOTH = hsl(0.13, 0.3, 0.92);
  // Веко: скорлупа цвета кожи, спрятанная внутри глаза радиуса r1. Моргая, шейдер выдвигает её наружу сверху вниз. gaze — куда глаз смотрит
  const lid = (b, at, gaze, r0, r1, col, scale) => { const p = []; for (let i = 5; i >= 0; i--) { const a = i * 0.36; p.push([Math.sin(a) * r0, Math.cos(a) * r0]); } b.lid = [at, gaze, r1 - r0, r1]; b.lathe(p, { at, dir: gaze, scale, col, seg: 12 }); b.lid = null; return b; }, pupil = (b, at, make) => { b.lid = [at]; make(); b.lid = null; }, lip = (b, k, make) => { b.lid = k; make(); b.lid = null; };
  // Метка вершины лежит рядом со свечением: 8..9 — веко, 16.. — зрачок (сколько до середины глаза), 40.. — губа (насколько едет вверх в улыбке), 100.. — бровь (рост и доля от переносицы к виску)
  const PARTS = {
    bead: { cat: 'eye', name: 'Глаз-бусина', make: (b, c) => { b.ball(0.055, { at: [0, 0.02, 0], col: BLACK, seg: 12, st: 8 }); pupil(b, [0, 0.02, 0], () => b.ball(0.014, { at: [0.018, 0.066, 0.02], col: [1, 1, 1], seg: 6, st: 4 })); lid(b, [0, 0.02, 0], [0, 1, 0], 0.048, 0.071, c[0]); } },
    round: { cat: 'eye', name: 'Большой глаз', make: (b, c) => { b.ball(0.095, { at: [0, 0.03, 0], col: [0.82, 0.8, 0.72], seg: 16, st: 10 }); pupil(b, [0, 0.03, 0], () => { b.ball(0.062, { at: [0, 0.076, 0], scale: [1, 0.8, 1], col: V.lerp(c[2], [0.9, 0.5, 0.05], 0.4), seg: 14, st: 8 }); b.ball(0.036, { at: [0, 0.104, 0], scale: [1, 0.75, 1], col: BLACK, seg: 12, st: 6 }); b.ball(0.012, { at: [0.022, 0.127, 0.022], col: [1, 1, 1], seg: 6, st: 4 }); }); b.lathe([[0.108, -0.02], [0.112, 0.02], [0.098, 0.05]], { col: c[0], seg: 16 }); lid(b, [0, 0.03, 0], [0, 1, 0], 0.085, 0.118, c[0]); } },
    slit: { cat: 'eye', name: 'Глаз-щёлка', make: (b, c) => { b.ball(0.08, { at: [0, 0.02, 0], scale: [1.1, 0.9, 0.8], col: hsl(0.13, 0.9, 0.55), glow: 0.15, seg: 14, st: 9 }); pupil(b, [0, 0.02, 0], () => b.ball(0.03, { at: [0, 0.073, 0], scale: [0.35, 0.7, 1.7], col: BLACK, seg: 10, st: 6 })); b.ball(0.095, { at: [0, 0.01, 0.045], scale: [1.15, 0.85, 0.5], col: V.mul(c[0], 0.7), seg: 12, st: 7 }); lid(b, [0, 0.02, 0], [0, 1, 0], 0.066, 0.09, c[0], [1.1, 0.95, 0.9]); } },
    stalk: { cat: 'eye', name: 'Глаз на стебле', make: (b, c) => { b.tube([[0, -0.03, 0], [0, 0.12, 0.02], [0, 0.24, 0.06]], [0.035, 0.026, 0.03], { col: c[0] }); b.ball(0.07, { at: [0, 0.29, 0.08], col: [0.85, 0.83, 0.75], seg: 14, st: 9 }); pupil(b, [0, 0.29, 0.08], () => b.ball(0.036, { at: [0, 0.305, 0.128], col: BLACK, seg: 10, st: 6 })); lid(b, [0, 0.29, 0.08], [0, 0.3, 0.95], 0.062, 0.09, c[0]); } },
    nibble: { cat: 'mouth', name: 'Щипалка', diet: 'herb', make: (b, c) => { const l = V.lerp(c[1], [0.5, 0.2, 0.18], 0.5); lip(b, 0.115, () => { b.ball(0.1, { at: [0, 0.02, 0.035], scale: [1.15, 0.8, 0.55], col: l, seg: 12, st: 7 }); b.jaw = 1; b.ball(0.09, { at: [0, 0.015, -0.035], scale: [1.1, 0.8, 0.5], col: V.mul(l, 0.8), seg: 12, st: 7 }); b.jaw = 0; }); } },
    trunk: { cat: 'mouth', name: 'Хоботок', diet: 'herb', make: (b, c) => { b.tube([[0, -0.03, 0], [0, 0.1, -0.01], [0, 0.2, -0.05], [0, 0.27, -0.12]], [0.07, 0.055, 0.04, 0.045], { col: c[1], seg: 10 }); b.jaw = 1; b.ball(0.045, { at: [0, 0.275, -0.13], scale: [1.2, 0.5, 1.2], col: V.mul(c[1], 0.55), seg: 9, st: 5 }); b.jaw = 0; } },
    maw: { cat: 'mouth', name: 'Пасть', diet: 'pred', make: (b, c) => {
      const g = [0.32, 0.05, 0.05], half = (s) => { lip(b, 0.124, () => b.ball(0.13, { at: [0, 0.06, 0.05 * s], scale: [0.95, 1.35, 0.42], col: s > 0 ? c[0] : c[1], seg: 14, st: 8 })); b.ball(0.11, { at: [0, 0.07, 0.022 * s], scale: [0.9, 1.35, 0.2], col: g, seg: 12, st: 6 }); for (let i = -2; i <= 2; i++) b.lathe([[0.016, 0], [0, 0.055 - Math.abs(i) * 0.006]], { at: [i * 0.036, 0.2 - i * i * 0.013, 0.012 * s], dir: [0, 0.25, -s], col: TOOTH, seg: 5 }); };
      half(1); b.jaw = 1; half(-1); b.jaw = 0; } },
    pincer: { cat: 'mouth', name: 'Жвала', diet: 'pred', make: (b, c) => { b.ball(0.07, { at: [0, 0.01, 0], col: [0.25, 0.05, 0.05], seg: 10, st: 6 }); for (const s of [1, -1]) { b.jaw = s > 0 ? 0 : 1; b.tube([[0.05 * s, 0, 0], [0.12 * s, 0.09, 0], [0.09 * s, 0.19, 0], [0.01 * s, 0.24, 0]], [0.04, 0.034, 0.022, 0.004], { col: V.mul(BONE, 0.7) }); } b.jaw = 0; } },
    horn: { cat: 'deco', name: 'Рог', make: b => b.tube([[0, -0.04, 0], [0, 0.12, -0.02], [0, 0.24, -0.09], [0, 0.31, -0.2]], [0.05, 0.04, 0.025, 0.003], { col: BONE, seg: 8 }) },
    antler: { cat: 'deco', name: 'Ветвистый рог', make: b => { b.tube([[0, -0.04, 0], [0.03, 0.16, -0.05], [0.1, 0.34, -0.06], [0.12, 0.5, 0.02]], [0.034, 0.028, 0.02, 0.004], { col: BONE }); b.tube([[0.03, 0.17, -0.05], [0.0, 0.29, 0.06], [0, 0.37, 0.09]], [0.022, 0.015, 0.003], { col: BONE }); b.tube([[0.09, 0.32, -0.06], [0.2, 0.4, -0.12], [0.25, 0.5, -0.12]], [0.018, 0.013, 0.003], { col: BONE }); } },
    ear: { cat: 'deco', name: 'Ухо-лист', make: (b, c) => { b.lathe([[0, -0.03], [0.05, 0.03], [0.085, 0.13], [0.06, 0.23], [0, 0.31]], { scale: [1, 1, 0.25], col: c[0], seg: 12 }); b.lathe([[0, 0], [0.032, 0.05], [0.055, 0.13], [0.036, 0.21], [0, 0.27]], { at: [0, 0, 0.012], scale: [1, 1, 0.24], col: c[1], seg: 10 }); } },
    feeler: { cat: 'deco', name: 'Усик', make: (b, c) => { b.tube([[0, -0.02, 0], [0, 0.16, 0.02], [0, 0.29, 0.09], [0, 0.36, 0.19]], [0.014, 0.011, 0.009, 0.008], { col: V.mul(c[0], 0.6), seg: 6 }); b.ball(0.028, { at: [0, 0.37, 0.2], col: c[2], glow: 0.5, seg: 8, st: 5 }); } },
    spike: { cat: 'deco', name: 'Шип', make: (b, c) => b.lathe([[0.045, -0.04], [0.034, 0.05], [0, 0.18]], { col: V.lerp(c[2], BONE, 0.4), seg: 7 }) },
    plate: { cat: 'deco', name: 'Гребень', make: (b, c) => b.lathe([[0, -0.05], [0.12, 0], [0.13, 0.08], [0.06, 0.2], [0, 0.26]], { scale: [0.18, 1, 1], col: c[2], seg: 12 }) },
    fin: { cat: 'deco', name: 'Плавник', make: (b, c) => { b.lathe([[0, -0.04], [0.1, 0.02], [0.17, 0.16], [0.1, 0.34], [0, 0.42]], { dir: [0, 1, -0.35], scale: [0.1, 1, 1], col: V.lerp(c[0], c[2], 0.6), seg: 12 }); } },
    leafy: { cat: 'deco', name: 'Росток', make: (b, c) => { const g = hsl(0.27, 0.6, 0.4); b.tube([[0, -0.03, 0], [0, 0.1, 0.01], [0.01, 0.2, 0.0]], [0.018, 0.013, 0.01], { col: g, seg: 6 }); for (const s of [1, -1]) b.lathe([[0, 0], [0.05, 0.06], [0.06, 0.12], [0, 0.23]], { at: [0.01, 0.19, 0], dir: [s * 0.9, 0.5, 0.1], scale: [0.25, 1, 1], col: g, seg: 9 }); } },
    tuft: { cat: 'deco', name: 'Кисточка', make: (b, c) => { for (let i = 0; i < 7; i++) { const a = i * 0.898, q = i ? 0.045 : 0; b.tube([[0, -0.02, 0], [Math.cos(a) * q, 0.1, Math.sin(a) * q], [Math.cos(a) * q * 2.4, 0.2, Math.sin(a) * q * 2.4]], [0.03, 0.026, 0.003], { col: i % 2 ? c[2] : V.mul(c[2], 0.75), seg: 5 }); } } }
  };
  const SOFT = { ear: 0.9, feeler: 1, tuft: 0.9, leafy: 1, antler: 0.25, fin: 0.6, stalk: 0.6 }; // насколько деталь головы отстаёт от неё
  // Концы конечностей: ступни стоят на y = -h, кисти вытянуты вдоль Y
  const TIPS = {
    hoof: { k: 'leg', name: 'Нога с копытом', make: (b, c, r, h) => b.lathe([[r * 1.35, -h], [r * 1.3, -h * 0.4], [r * 0.95, h * 0.5]], { col: [0.05, 0.045, 0.04], seg: 12 }).lathe([[0, -h], [r * 1.35, -h]], { col: [0.05, 0.045, 0.04], seg: 12 }) },
    paw: { k: 'leg', name: 'Нога с лапой', make: (b, c, r, h) => { b.ball(r * 1.25, { at: [0, -h * 0.35, r * 0.5], scale: [1.1, h * 0.55 / r, 1.35], col: c[0], seg: 12, st: 7 }); for (let i = -1; i <= 1; i++) { b.ball(r * 0.55, { at: [i * r * 0.85, -h * 0.6, r * 1.75 - Math.abs(i) * r * 0.25], scale: [1, h * 0.65 / r, 1.4], col: c[0], seg: 9, st: 5 }); b.tube([[i * r * 0.9, -h * 0.6, r * 2.2], [i * r, -h * 0.95, r * 2.9]], [r * 0.2, 0.002], { col: BLACK, seg: 5 }); } } },
    flip: { k: 'leg', name: 'Нога-ласта', make: (b, c, r, h) => b.ball(r * 1.6, { at: [0, -h * 0.55, r * 1.3], scale: [1.35, h * 0.28 / r, 1.7], col: V.lerp(c[0], c[2], 0.5), seg: 14, st: 7 }) },
    hand: { k: 'arm', name: 'Рука с пальцами', make: (b, c, r) => { b.ball(r * 1.35, { at: [0, r * 0.7, 0], scale: [1.1, 1.1, 0.7], col: c[0], seg: 10, st: 6 }); for (let i = -1; i <= 1; i++) b.tube([[i * r * 0.8, r * 1.3, 0], [i * r * 1.3, r * 2.6, r * 0.2], [i * r * 1.2, r * 3.6, r * 0.9]], [r * 0.45, r * 0.38, r * 0.22], { col: c[0], seg: 6 }); b.tube([[r * 0.9, r * 0.5, r * 0.3], [r * 1.5, r * 1.3, r * 1.2]], [r * 0.42, r * 0.22], { col: c[0], seg: 6 }); } },
    claw: { k: 'arm', name: 'Рука с клешнёй', make: (b, c, r) => { b.ball(r * 1.4, { at: [0, r * 0.7, 0], col: c[2], seg: 10, st: 6 }); for (const s of [1, -1]) b.tube([[s * r * 0.7, r * 1.2, 0], [s * r * 1.9, r * 2.8, 0], [s * r * 0.35, r * 4.6, 0]], [r * 0.75, r * 0.6, 0.004], { col: V.mul(c[2], 0.8), seg: 8 }); } }
  };
  const colors = g => g.col.map(c => hsl(c[0], c[1], c[2]));

  // --- привязка детали: точка на цепочке + направление. Тело изменилось — деталь снова ложится на кожу.
  const chainOf = (sk, c) => c < 0 ? sk.S : sk.limbs[c].j;
  function anchorPos(sk, f, a) {
    const c = a.c < sk.limbs.length ? a.c : -1, fr = frameAt(chainOf(sk, c), a.t, c >= 0), D = V.norm(V.add(V.add(V.mul(fr.x, a.d[0]), V.mul(fr.u, a.d[1])), V.mul(fr.w, a.d[2])));
    let s = 0, p = fr.p; for (let i = 0; i < 40; i++) { const v = f(p[0], p[1], p[2]); if (v > -0.002) break; s += Math.max(-v, 0.004); p = V.mad(fr.p, D, s); }
    const n = grad(f, p); return { p, n, seg: fr.i, c, fr: surfFrame(n) };
  }
  function surfFrame(n) { const z = Math.abs(n[2]) < 0.8 ? V.tangent([0, 0, 1], n) : V.tangent([0, n[2] > 0 ? 1 : 1, 0], n), x = V.cross(n, z); return [...x, ...n, ...z]; }
  function anchorFrom(sk, hit) { // точка на коже -> привязка (в правой половине)
    const p = [Math.abs(hit[0]), hit[1], hit[2]]; let best = null, bd = 1e9;
    const scan = (P, R, c) => { for (let i = 0; i + 1 < P.length; i++) { const d = V.sub(P[i + 1], P[i]), f = clamp(V.dot(V.sub(p, P[i]), d) / V.dot(d, d), 0, 1), q = V.mad(P[i], d, f), e = V.dist(p, q) - lerp(R[i], R[i + 1], f); if (e < bd) { bd = e; best = { c, t: i + f, q }; } } };
    scan(sk.S, sk.r, -1); sk.limbs.forEach((l, i) => scan(l.j, l.r, i));
    const fr = frameAt(chainOf(sk, best.c), best.t, best.c >= 0), D = V.norm(V.sub(p, best.q));
    return { c: best.c, t: +best.t.toFixed(3), d: [V.dot(D, fr.x), V.dot(D, fr.u), V.dot(D, fr.w)].map(x => +x.toFixed(3)) };
  }

  // Вклеить модель детали: масштаб, поворот, место; m: 2 — пара, 1/-1 — одна сторона, 0 — по центру
  function place(out, make, args, R, pos, s, side, bone, jaw, tag, soft) {
    const b = new Builder(), flags = [], lids = []; b.jaw = 0; b.lid = null; const push = b.c.push.bind(b.c); b.c.push = (...v) => { flags.push(b.jaw); lids.push(b.lid); return push(...v); };
    make(b, ...args); const E = lids.find(q => q && q.length === 4); if (E) brow(b, E, R, s, args[0][0]); const n = b.p.length / 3, from = out.p.length / 3, tri = out.i.length / 3; // кожа делит вершины между треугольниками, поэтому счёт по индексам
    for (let i = 0; i < n; i++) {
      const p = M3.v(R, [b.p[i * 3] * s[0], b.p[i * 3 + 1] * s[1], b.p[i * 3 + 2] * s[2]]), q = V.norm(M3.v(R, [b.n[i * 3] / s[0], b.n[i * 3 + 1] / s[1], b.n[i * 3 + 2] / s[2]]));
      let m = 1, h = b.c[i * 4 + 3]; const tg = lids[i], z3 = tg && Math.cbrt(s[0] * s[1] * s[2]); if (typeof tg === 'number') { if (!(b.jaw < 0)) h = 40 + 0.03 * Math.min(1, Math.abs(b.p[i * 3] / tg)) ** 2.2 * z3 * 100; } else if (tg && tg.length === 1) { const at = tg[0], c = M3.v(R, [at[0] * s[0], at[1] * s[1], at[2] * s[2]]), o = V.sub(p, c), l = V.len(o); for (let k = 0; k < 3; k++) q[k] = o[k] / (l || 1); h = 16 + Math.min(l, 0.45) * 40; } else if (tg && tg.length === 2) h = 100 + Math.round(tg[0] * 1000) + tg[1] * 0.98; else if (tg) { const [at, gaze, d] = tg, g = M3.v(R, gaze), u = V.mad([0, 1, 0], g, -g[1]), w = V.norm(V.len(u) < 0.3 ? V.mad([0, 0, -1], g, g[2]) : u), c = M3.v(R, [at[0] * s[0], at[1] * s[1], at[2] * s[2]]); const o = V.norm(V.sub(p, c)); /* веко растёт от середины глаза, а не по нормали: иначе на макушке остаётся дырка */ for (let k = 0; k < 3; k++) q[k] = o[k]; m = d * z3; h = 8 + clamp(0.5 + 0.5 * V.dot(o, w), 0, 0.999); }
      out.p.push((p[0] + pos[0]) * side, p[1] + pos[1], p[2] + pos[2]); out.n.push(q[0] * side * m, q[1] * m, q[2] * m); for (let k = 0; k < 3; k++) out.c.push(b.c[i * 4 + k]); out.c.push(h);
      const k1 = soft && !(flags[i] && jaw >= 0) ? soft[1] * smooth(0.02, 0.24, b.p[i * 3 + 1] * s[1]) : 0; out.b.push(flags[i] && jaw >= 0 ? jaw : bone, k1 ? soft[0] : 0, 0, 0); out.w.push(1 - k1, k1, 0, 0); out.i.push(from + i);
    }
    if (tag !== undefined) out.ranges.push({ part: tag, side, from: tri, to: tri + n / 3 });
    return out;
  }
  // Бровь — складка кожи над глазом. Она лежит по отвесу, а не по повороту детали, поэтому собирается уже на месте
  function brow(b, [at, gaze, , r], R, s, col) {
    const inv = v => { const p = M3.tv(R, v); return [p[0] / s[0], p[1] / s[1], p[2] / s[2]]; }, g = V.norm(M3.v(R, gaze)), z = Math.cbrt(s[0] * s[1] * s[2]), r1 = r * z; let w = V.mad([0, 1, 0], g, -g[1]); if (V.len(w) < 0.35) return; w = V.norm(w); const x = V.cross(w, g), out = x[0] - x[2] * 0.5 >= 0 ? 1 : -1, c = M3.v(R, [at[0] * s[0], at[1] * s[1], at[2] * s[2]]), P = [], n = 6, h = r1 * 0.34;
    for (let i = 0; i <= n; i++) { const a = (i / n * 2 - 1) * 0.95, e = 0.86 - 0.16 * a * a, d = V.norm(V.add(V.add(V.mul(g, Math.cos(e) * Math.cos(a)), V.mul(x, Math.sin(a) * 0.95)), V.mul(w, Math.sin(e)))); P.push([V.mad(c, d, r1 * 1.12), d]); }
    for (let i = 0; i < n; i++) { const t0 = r1 * 0.17 * Math.sin((i + 0.25) / (n + 0.5) * Math.PI), t1 = r1 * 0.17 * Math.sin((i + 1.25) / (n + 0.5) * Math.PI), k = u => out > 0 ? u / n : 1 - u / n, ring = ([p, d], t) => [V.mad(p, w, t), V.mad(p, d, t * 1.1), V.mad(p, w, -t), V.mad(p, d, -t)], A = ring(P[i], t0), B = ring(P[i + 1], t1); for (let j = 0; j < 4; j++) { const m = (j + 1) % 4, N = V.norm(V.add(V.sub(A[j], P[i][0]), V.sub(A[m], P[i][0]))); for (const [p, u] of [[A[j], i], [B[m], i + 1], [B[j], i + 1], [A[j], i], [A[m], i], [B[m], i + 1]]) { b.p.push(...inv(p)); const q = M3.tv(R, N); b.n.push(q[0] * s[0], q[1] * s[1], q[2] * s[2]); b.lid = [h, k(u)]; b.c.push(...col, 0); b.lid = null; } } }
  }
  const newOut = () => ({ p: [], n: [], c: [], b: [], w: [], i: [], ranges: [] });
  // веки — цвета той кожи, что вокруг глаза; после перекраски народа считаются заново
  const isLid = (A, i) => { const a = A[i * 4 + 3]; return a >= 8 && a < 16 || a >= 100; };
  function lids(model) {
    const P = model.pos, A = model.attrs[2][2], I = model.idx; let nv = 0; for (let i = 0; i < model.skinTris * 3; i++) nv = Math.max(nv, I[i] + 1);
    for (const r of model.ranges) {
      if (r.part === undefined) continue; const L = [], c = [0, 0, 0], q = [0, 0, 0, 0]; for (let t = r.from * 3; t < r.to * 3; t++) if (isLid(A, I[t])) { const i = I[t]; L.push(i); for (let k = 0; k < 3; k++) c[k] += P[i * 3 + k]; } if (!L.length) continue;
      for (let k = 0; k < 3; k++) c[k] /= L.length; const far = i => Math.hypot(P[i * 3] - c[0], P[i * 3 + 1] - c[1], P[i * 3 + 2] - c[2]); let m = 1e9; for (let i = 0; i < nv; i++) m = Math.min(m, far(i));
      for (let i = 0; i < nv; i++) if (far(i) < m + 0.05) { for (let k = 0; k < 3; k++) q[k] += A[i * 4 + k]; q[3]++; } if (q[3]) for (const i of L) for (let k = 0; k < 3; k++) A[i * 4 + k] = q[k] / q[3] * (A[i * 4 + 3] >= 100 ? 0.6 : 0.86);
    } return model;
  }

  // Геном -> готовая сетка с весами костей
  function mesh(g, cell, shift) { const it = meshSteps(g, cell, shift); let r; do r = it.next(); while (!r.done); return r.value; }
  // То же порциями: yield — место, где работу можно отложить до следующего кадра
  function* meshSteps(g, cell, shift) {
    const sk = skeleton(g, shift), f = field(sk), C = colors(g), net = yield* surfaceNet(f, sk.box, cell, field(sk, cell * 0.72)), out = newOut(), pat = g.pat || 0, top = sk.box[1][1], nb = sk.bones.length;
    let done = 0; for (const [p, n] of net.pos) {
      if (!(++done & 63)) yield; out.p.push(...p); out.n.push(...n);
      let bz = 1e9, ty = 0; for (let i = 0; i < sk.n; i++) { const d = V.dist([0, p[1], p[2]], sk.S[i]); if (d < bz) { bz = d; ty = p[1] - sk.S[i][1]; } }
      let c = V.lerp(C[0], C[1], smooth(0.15, 0.75, -n[1] * 0.7 - ty * 1.2 + 0.25)); const w = gn(p[0] * 5, p[1] * 5, p[2] * 5);
      const mark = pat === 1 ? smooth(0.25, 0.5, Math.sin(p[2] * 17 + w * 3) - (ty < -0.05 ? 1 : 0)) : pat === 2 ? smooth(0.1, 0.18, gn(Math.abs(p[0]) * 8, p[1] * 8, p[2] * 8 + 9)) : pat === 3 ? smooth(0.05, 0.22, ty + w * 0.1) : 0;
      c = V.lerp(c, C[2], mark * 0.85); c = V.mul(c, 0.92 + w * 0.3); out.c.push(...c, 0);
      const ws = []; for (let b = 0; b < nb; b++) { const q = sk.bones[b]; if (q.tip) continue; const d = V.sub(q.b, q.a), t = clamp(V.dot(V.sub(p, q.a), d) / Math.max(1e-6, V.dot(d, d)), 0, 1), e = V.dist(p, V.mad(q.a, d, t)) / q.r; ws.push([b, Math.pow(Math.max(e, 0.2), -6)]); }
      ws.sort((a, b) => b[1] - a[1]); let s = 0; for (let k = 0; k < 4; k++) s += ws[k] ? ws[k][1] : 0; const fat = smooth(0.13, 0.3, sk.r[sk.root]) * smooth(0.15, 0.75, -n[1] * 0.5 + 0.35 - Math.abs(p[2] - sk.S[sk.root][2]) / (sk.r[sk.root] * 2.2)) * 0.7 * (ws[0] && sk.bones[ws[0][0]].a[0] === 0 ? 1 : 0); for (let k = 0; k < 4; k++) { const e = fat > 0.03 && k === 3; out.b.push(e ? sk.jaw + 3 : ws[k] ? ws[k][0] : 0); out.w.push(e ? fat : ws[k] ? ws[k][1] / s * (fat > 0.03 ? 1 - fat : 1) : 0); } if (fat > 0.03) { const m = out.w.length - 4, q = out.w[m] + out.w[m + 1] + out.w[m + 2] || 1; for (let k = 0; k < 3; k++) out.w[m + k] *= (1 - fat) / q; } /* живот */
    }
    out.i = net.idx.slice(); const skinTris = out.i.length / 3;
    sk.limbs.forEach((l, li) => { const T = TIPS[l.tip], h = footH(l); [1, -1].forEach((s, q) => { const R = l.k === 'leg' ? M3.id() : (() => { const w = V.norm(V.sub(l.j[3], l.j[2])), x = V.tangent([1, 0.01, 0], w); return [...x, ...w, ...V.cross(x, w)]; })(); const a = out.i.length / 3; place(out, T.make, [C, l.r[3], h], R, l.j[3], [1, 1, 1], s, l.base[q] + (l.k === 'leg' ? 3 : 2), -1); out.ranges.push({ limb: li, side: s, from: a, to: out.i.length / 3 }); }); });
    sk.parts = []; sk.mouth = null;
    yield; g.parts.forEach((p, pi) => {
      const D = PARTS[p.k], a = anchorPos(sk, f, p.a), R = M3.mul(a.fr, M3.quat(p.q)); sk.parts.push({ ...a, R });
      const first = D.cat === 'mouth' && !sk.mouth; if (first) sk.mouth = { p: a.p, seg: a.c < 0 ? Math.min(a.seg, sk.n - 2) : 0, z: [R[0], R[1], R[2]] };
      for (const s of p.m === 2 ? [1, -1] : [p.m || 1]) place(out, D.make, [C], R, V.mad(a.p, a.n, -0.012), p.s, s, a.c < 0 ? a.seg : sk.limbs[a.c].base[s > 0 ? 0 : 1] + a.seg, first ? sk.jaw : -1, pi, a.c < 0 && a.seg === sk.soft[0] && SOFT[p.k] ? [sk.jaw + 1, SOFT[p.k]] : undefined);
    });
    if (out.p.length / 3 > 65000) throw new Error('слишком подробная модель');
    return lids({ sk, f, skinTris, ranges: out.ranges, pos: new Float32Array(out.p), idx: new Uint16Array(out.i), attrs: [[0, 3, new Float32Array(out.p)], [1, 3, new Float32Array(out.n)], [2, 4, new Float32Array(out.c)], [3, 4, new Float32Array(out.b)], [4, 4, new Float32Array(out.w)]] });
  }

  // --- анимация. st: phase, gait 0..1, run 0..1, yaw, pitch, graze, bite, dead, t, ground(x,z)
  const IDENT = (() => { const o = new Float32Array(RULE.bones * 12); for (let b = 0; b < RULE.bones; b++) { o[b * 12] = o[b * 12 + 5] = o[b * 12 + 10] = 1; } return o; })();
  function setBone(o, b, R, p, p0) { const q = M3.v(R, p0), k = b * 12; for (let r = 0; r < 3; r++) { o[k + r * 4] = R[r]; o[k + r * 4 + 1] = R[3 + r]; o[k + r * 4 + 2] = R[6 + r]; o[k + r * 4 + 3] = p[r] - q[r]; } }

  // Сколько надо наклонить шею, чтобы голова достала до травы
  function grazeAngle(sk) {
    if (sk.grz !== undefined) return sk.grz; const k = sk.n - 1 - sk.nod; let best = 0, by = 1e9;
    for (let a = 0; a <= 2.3; a += 0.05) { let y = sk.S[sk.nod][1]; for (let i = sk.nod, c = 0; i < sk.n - 1; i++) { c += a / k; const d = V.sub(sk.S[i + 1], sk.S[i]); y += d[1] * Math.cos(c) - d[2] * Math.sin(c); } const e = Math.abs(y - sk.r[sk.n - 1] - 0.03); if (e < by - 1e-4) { by = e; best = a; } }
    return sk.grz = best;
  }
  // FABRIK: таз и ступня закреплены, длины костей сохраняются
  function ik(J, L, target) {
    const hip = J[0];
    if (V.dist(hip, target) >= L[0] + L[1] + L[2] - 1e-4) { const d = V.norm(V.sub(target, hip)); let p = hip; for (let i = 0; i < 3; i++) { p = V.mad(p, d, L[i]); J[i + 1] = p; } return; }
    for (let it = 0; it < 5; it++) {
      J[3] = target; for (let i = 2; i > 0; i--) J[i] = V.mad(J[i + 1], V.norm(V.sub(J[i], J[i + 1])), L[i]);
      J[0] = hip; for (let i = 0; i < 3; i++) J[i + 1] = V.mad(J[i], V.norm(V.sub(J[i + 1], J[i])), L[i]);
    }
  }
  // Походка. Пока ступня стоит, тело проходит над ней ровно длину шага, поэтому путь за полный цикл фазы известен заранее: stride, в метрах скелета.
  // Им пользуются все, кто переставляет ноги: жители, звери, игрок и сцены
  const stance = run => lerp(0.62, 0.36, run), stride = (sk, run, gait) => sk.legs.length ? sk.reach * lerp(0.75, 1.05, run) * gait / stance(run) : 0.35 * lerp(1.2, 3.1, run);
  // Ноги идут за телом: vx, vz — его скорость вбок и вперёд в метрах скелета за секунду, om — поворот на месте. w помнит фазу, походку и шаг [вбок, вперёд]
  function trot(w, sk, vx, vz, dt, om, now) {
    if (!(dt > 0)) { if (w.step) return w; dt = 1e-3; vx = vz = om = 0; } // два кадра в одно мгновение: времени не прошло, скорости нет
    const e = now ? 1 : 1 - Math.exp(-dt * 12), ev = now ? 1 : 1 - Math.exp(-dt * 45), z0 = w.vz || 0; w.vx = lerp(w.vx || 0, vx, ev); w.vz = lerp(w.vz || 0, vz, ev); const v = Math.hypot(w.vx, w.vz), u = v / Math.sqrt(Math.max(0.12, sk.reach)), sp = w.spr || (w.spr = { x: 0, z: 0, p: 0, q: 0, a: 0, w: 0, v: 0 });
    om = clamp(om || 0, -9, 9); sp.w = now ? 0 : lerp(sp.w, om, 1 - Math.exp(-dt * 20)); if (Math.abs(sp.w) < 1e-3) sp.w = 0; const turn = v < 0.5 ? smooth(0.04, 0.12, Math.abs(sp.w)) * clamp(0.14 + Math.abs(sp.w) * 0.2, 0, 0.6) * (1 - v) : 0; /* поворот на месте — это шаги: ступня стоит, тело над ней поворачивается */
    if (now) sp.x = sp.z = sp.p = sp.q = sp.a = 0; else { const h = Math.min(dt, 0.045), a = clamp((w.vz - z0) / Math.max(dt, 1e-3), -9, 9), tx = clamp(sp.w * 0.2, -0.75, 0.75), tz = clamp(-w.vz * 0.11 - sp.a * 0.05, -0.75, 0.75); sp.a = lerp(sp.a, a, 1 - Math.exp(-dt * 9)); sp.p += ((tx - sp.x) * 120 - sp.p * 7) * h; sp.x += sp.p * h; sp.q += ((tz - sp.z) * 120 - sp.q * 7) * h; sp.z += sp.q * h; } sp.v = w.vz; // пружина: хвост, уши и плащ догоняют тело
    w.run = lerp(w.run || 0, clamp((u - 1.7) / 1.5, 0, 1), e); w.gait = lerp(w.gait || 0, Math.max(clamp(u / 0.9, 0, 1.25 - 0.25 * w.run), turn), turn > (w.gait || 0) ? 1 - Math.exp(-dt * 40) : e); if (w.gait < 0.01) w.gait = 0;
    const f = clamp(Math.max(turn ? Math.abs(sp.w) * 0.9 : 0, v / stride(sk, w.run, Math.max(w.gait, 0.2)) * (1 + 0.3 * (w.load || 0))) / (1 - 0.4 * Math.abs(w.vx) / (v + 1e-6)), w.gait > 0.04 ? 0.7 : 0, 7); /* вбок ноги шагают короче и чаще */ w.rate = now || !w.rate ? f : lerp(w.rate, f, e); w.phase = ((w.phase || 0) + w.rate * dt) % 1000;
    const k = w.rate > 1e-3 ? stance(w.run) / w.rate : 0, l = v * k, m = sk.reach * 1.2, q = l > m ? k * m / l : k; w.step = [w.vx * q, w.vz * q, sp.w * Math.min(k, 0.9 / Math.max(0.05, Math.abs(sp.w)))]; return w;
  }
  // То же по месту тела: сцена говорит только, где оно сейчас, а как туда дошли ноги, решается здесь. k — сколько мира в метре этого скелета
  function tread(w, sk, P, F, U, t, k) {
    const dt = t - (w.tt === undefined ? -1e9 : w.tt); if (dt === 0) return w;
    if (dt > 0 && dt < 0.5) { const d = V.sub(P, w.tp), q = 1 / (dt * k); let vx = V.dot(d, V.cross(U, F)) * q, vz = V.dot(d, F) * q; if (vx * vx + vz * vz > 500) vx = vz = 0; /* перенесли в другое место */ trot(w, sk, vx, vz, dt, V.dot(V.cross(w.tf, F), U) / dt, w.fresh); w.fresh = false; }
    else { w.fresh = true; if (!w.step) { w.phase = w.ph || 0; w.gait = w.run = w.rate = 0; w.step = [0, 0, 0]; } } w.tt = t; w.tp = P; w.tf = F; return w;
  }
  // Моргание: 0 — глаз открыт, 1 — закрыт. У каждого свой черёд, раз в 2–6 секунд, иногда дважды подряд
  const blink = (q, t) => { const T = 2.6 + hash01(q, 91) * 2.8, u = t / T + hash01(q, 92) * 7, n = Math.floor(u), s = (u - n) * T - hash01(n, q % 9973) * (T - 0.8), w = x => x > 0 && x < 0.2 ? Math.min(1, Math.sin(x / 0.2 * Math.PI) * 1.3) : 0; return Math.max(w(s), hash01(n, q % 9973 + 7) < 0.2 ? w(s - 0.3) : 0); };
  // насколько опустить таз, чтобы ступня на краю шага длиной 2a ещё доставала до земли
  function squat(sk, a, run) { let m = 0; for (const l of sk.legs) { if (!l.reach) { const q = l.j; l.reach = (V.dist(q[0], q[1]) + V.dist(q[1], q[2]) + V.dist(q[2], q[3])) * 0.998; l.rise = q[0][1] - q[3][1]; l.off = Math.hypot(q[3][0] - q[0][0], q[3][2] - q[0][2] + sk.lean); } const z = l.off * 0.5 + a; m = Math.max(m, l.rise - Math.sqrt(Math.max(0.01, l.reach * l.reach - z * z))); } return Math.min(m, sk.reach * 0.13); }
  // --- поза считается в два хода: сперва позвоночник (chain), потом руки и ноги к своим точкам.
  // st: lean — наклон вперёд, twist — плечи против таза, roll — наклон вбок, hip — сдвиг таза [вправо, вверх, вперёд], lie — лежит, stag — одна нога впереди другой,
  // grab — куда тянутся кисти [правая, левая], каждая { p: точка в осях тела, w: 0..1 }; paw — то же для передних ног; snout — то же для морды; w — кто идёт: его пружины считает trot
  const NIL = [0, 0, 0], G0 = () => 0;
  const flop = sk => { if (sk.flop === undefined) { const v = sk.nod > sk.root ? V.sub(sk.S[sk.nod], sk.S[sk.root]) : V.sub(sk.S[Math.min(sk.n - 1, sk.root + 1)], sk.S[Math.max(0, sk.root - 1)]); sk.flop = sk.root > 1 ? Math.max(0.1, 1.5 - Math.atan2(v[2], v[1])) : 1.42 + Math.atan2(v[2], v[1]); } return sk.flop; }; // на сколько повернуть корпус, чтобы лёг
  // корпус: поворот, место корня позвоночника, наклон по рельефу и изгиб шеи к траве
  function trunk(sk, st, ex) {
    const n = sk.n, S = sk.S, ro = sk.root, t = st.t || 0, gait = st.gait || 0, run = st.run || 0, dead = st.dead || 0, gy = st.ground || G0, legs = sk.legs.length, two = legs === 1, ph = (st.phase || 0) * 6.2832, amp = !legs || !gait ? 0 : st.step ? Math.hypot(st.step[0], st.step[1]) / 2 : sk.reach * lerp(0.75, 1.05, run) * gait / 2, sp = st.w && st.w.spr, lie = st.lie || 0, up = 1 - Math.max(dead, lie), face = sk.root > 1 ? -1 : 1; // хвостатый ложится на живот, остальные на спину
    const low = amp && dead < 0.5 ? squat(sk, amp, run) : 0, bob = (legs ? Math.abs(Math.sin(ph)) * ((0.02 + 0.05 * run) * gait * sk.reach + low * 0.6) : 0) - low + Math.sin(t * 2.1) * 0.008 * (1 - dead);
    const seat = two ? st.seat || 0 : 0; let slope = 0; if (up > 0.5 && seat < 1) { const zf = S[Math.min(n - 1, sk.neck)][2] || 0.3, zb = S[Math.max(0, ro - 2)][2], d = Math.max(0.25, zf - zb); slope = clamp(Math.atan2(gy(0, zb) - gy(0, zf), d), -0.6, 0.6) * (two ? 0.25 : 0.85) * (1 - seat); }
    const crouch = (st.graze || 0) * 0.1 + (st.sit || (two ? 0 : st.seat) || 0) * 1.25, lean = ((st.lean || 0) + (ex ? ex[0] : 0) + (sp ? clamp(sp.a * 0.035, -0.14, 0.18) * (two ? 1 : 0.3) : 0)) * up, d1 = two ? lean * 0.55 : sk.arm ? 0 : lean * 0.3; // sit: присел, на земле или верхом
    let base = gy(0, S[ro][2]) * (1 - dead) + (dead ? lerp(0, sk.r[ro] * 1.05 - S[ro][1], dead) : 0) + bob * (1 - dead) * (1 - lie) - crouch * sk.reach * 0.4 * (1 - lie) - (ex ? ex[1] : 0);
    if (seat) { const l = sk.legs[0]; base = lerp(base, Math.sin(t * 2.1) * 0.006 - Math.min(S[ro][1] - sk.r[ro] * 0.95, l.j[0][1] - l.r[0] * 0.85), seat); } // seat: сидит на лавке. Точка тела лежит на сиденье, пол для ступней — ниже
    // вес: таз уходит на опорную ногу, дальняя сторона его провисает; стоя, переминается с ноги на ногу
    const c1 = Math.cos(ph - stance(run) * 3.1416), rest = two ? clamp(Math.sin(t * 0.43 + 1.3 * Math.sin(t * 0.17)) * 4, -1, 1) * (1 - Math.min(1, gait * 3)) * (1 - seat) * up * (1 - Math.min(1, crouch)) * (1 - Math.min(1, (st.stag || 0) * 5)) : 0, sway = legs ? (c1 * gait * (1 - 0.6 * run) * (two ? 0.06 : 0.018) + rest * 0.045) * sk.reach : 0, list = legs ? (c1 * gait * (two ? 0.07 : 0.02) + rest * 0.045) * up : 0, spin = two ? -0.12 * gait * Math.cos(ph) * up : 0;
    const h = st.hip || NIL, bank = sp && gait > 0.1 ? clamp(sp.w * Math.abs(sp.v) * -0.03, -0.16, 0.16) : 0, tall = two ? sk.S[Math.min(n - 1, sk.nod)][1] - S[ro][1] : 0; if (lie) base = lerp(base, two ? sk.r[ro] * 1.05 - S[ro][1] : -0.72 * sk.reach, lie); if (!two && !dead) base = Math.max(base, -(sk.clear === undefined ? sk.clear = Math.max(0, Math.min(...S.map((p, i) => p[1] - sk.r[i])) - 0.01) : sk.clear) + Math.min(0, gy(0, S[ro][2])));
    let R0 = M3.rx((two ? -slope * 1.3 * gait * (1 - run * 0.4) : slope) + run * gait * 0.08 + crouch * (two ? face < 0 ? 0.12 : 0.6 : -0.22) * (1 - lie) + d1 - (two ? flop(sk) * lie * face : 0)); const yw = spin + (st.turn || 0), rl = (st.roll || 0) * 0.6 + list + bank + (two ? 0 : 0.12 * lie); if (rl) R0 = M3.mul(M3.rz(rl), R0); if (yw) R0 = M3.mul(M3.ry(yw), R0); if (dead) R0 = M3.mul(M3.rz(dead * 1.5), R0);
    return { R0, P0: [h[0] + sway * up + (ex ? ex[3] : 0), S[ro][1] + base + h[1], S[ro][2] + h[2] + (ex ? ex[4] : 0) - Math.sin(d1) * tall * 0.55], slope, tilt: two ? d1 * 0.5 - slope * 0.4 + (face < 0 ? 0.25 * lie : 0) : slope * 0.6, face, gz: (st.graze || 0) * grazeAngle(sk), lean: lean - d1, list, spin };
  }
  // позвоночник целиком: R — повороты костей, P — узлы
  function chain(sk, st, ex) {
    const n = sk.n, S = sk.S, ro = sk.root, T = trunk(sk, st, ex), R = new Array(n - 1), P = new Array(n), t = st.t || 0, gait = st.gait || 0, run = st.run || 0, dead = st.dead || 0, ph = (st.phase || 0) * 6.2832, legs = sk.legs.length, sp = st.w && st.w.spr, live = 1 - dead, nd = sk.nod, nk = n - 1 - nd, chest = Math.max(1, nd - ro - 1);
    const wv = legs ? 0.05 + 0.1 * gait : 0.12 + 0.42 * gait, wf = legs ? 1 : 1.6, tw = ((st.twist || 0) + (ex ? ex[2] : 0) - T.spin * 2.1) * live / chest, ln = T.lean / chest, rl = ((st.roll || 0) * 0.4 - T.list * 1.7) * live / chest, ny = (st.yaw || 0) * live / nk, np = (T.gz + (st.pitch || 0) - T.tilt - (sk.arm ? T.lean * 0.5 : 0)) * live / nk;
    P[ro] = T.P0; let Q = T.R0; for (let i = ro; i < n - 1; i++) {
      if (i >= nd) { if (ny) Q = M3.mul(Q, M3.ry(ny)); if (np) Q = M3.mul(Q, M3.rx(np)); } else if (!legs) Q = M3.mul(Q, M3.ry(Math.sin(ph * wf - i * 0.9) * wv * live)); else if (i > ro) { if (tw) Q = M3.mul(Q, M3.ry(tw)); if (rl) Q = M3.mul(Q, M3.rz(rl)); if (ln) Q = M3.mul(Q, M3.rx(ln)); }
      R[i] = Q; const v = M3.v(Q, V.sub(S[i + 1], S[i])), p = P[i]; v[0] += p[0]; v[1] += p[1]; v[2] += p[2]; P[i + 1] = v;
    }
    Q = T.R0; const sx = sp ? sp.x * 0.45 : 0, sz = sp ? clamp(sp.z * 0.12, -0.12, 0.12) : 0, tu = (st.tail || 0) * -0.35; // хвост опаздывает за поворотом и подпрыгивает на шаге; tail — поднят или поджат
    for (let i = ro - 1; i >= 0; i--) { const k = ro - i, yaw = (Math.sin((legs ? t * (1.3 + run * 5) : ph * wf) + k * 0.8) * wv * (legs ? 0.6 + k * 0.25 : 1) + (legs ? sx : 0) + (st.wag || 0) * Math.sin(t * 9 - k * 0.7) * 0.3) * live; Q = M3.mul(Q, M3.mul(M3.ry(yaw), M3.rx(-T.slope * 0.12 + sz + tu + (legs === 1 && k === 1 && T.face < 0 ? -flop(sk) * (st.lie || 0) : 0) + (legs ? Math.sin(ph * 2 - k) * 0.05 * gait : 0)))); R[i] = Q; const v = M3.v(Q, V.sub(S[i], S[i + 1])), p = P[i + 1]; v[0] += p[0]; v[1] += p[1]; v[2] += p[2]; P[i] = v; }
    return { T, R, P };
  }
  const side = (l, q) => q ? l.jm || (l.jm = l.j.map(p => [-p[0], p[1], p[2]])) : l.j, shoulder = (sk, B, q, l) => { const s = Math.min(l.seg, sk.n - 2), v = M3.v(B.R[s], V.sub(side(l, q)[0], sk.S[s])), p = B.P[s]; return [v[0] + p[0], v[1] + p[1], v[2] + p[2]]; };
  // Весь корпус вместе с тем, как он помогает рукам: если до точки не достать, существо наклоняется, приседает и подаёт вперёд плечо
  function body(sk, st) {
    let B = chain(sk, st); const g = st.grab, l = sk.arm; if (st.snout && st.snout.w > 0.01 && !st.dead) { B = nose(sk, st, B); st = B.st; }
    if (l && g && (g[0] && g[0].w > 0.001 || g[1] && g[1].w > 0.001) && !st.dead) { const D0 = [0, 0]; /* сколько было до точки, пока корпус прямой: наклон растёт вместе с тем, как рука тянется */
      const seat0 = st.seat || 0, max = sk.span * 0.985, ex = [0, 0, 0, 0, 0], sh = sk.reach * (sk.legs.length > 1 ? 0.4 : 0.2) * (1 - seat0), ro = sk.root, seat = st.seat || 0, H = V.dist(sk.S[ro], sk.S[Math.min(l.seg, sk.n - 1)]) || 0.3;
      for (let it = 0; it < 9; it++) {
        let dl = 0, dd = 0, dt = 0, dx = 0, dz = 0, worst = 0, high = 1.6; for (let q = 0; q < 2; q++) { const e = g[q]; if (!e || e.loc || !(e.w > 0.001)) continue; const s = shoulder(sk, B, q, l), v = V.sub(e.p, s), d = V.len(v); if (!it) D0[q] = Math.max(max, d); const need = d - lerp(D0[q], max, Math.min(1, e.w)); if (need <= 0.002) continue; worst = Math.max(worst, need); if (v[1] > 0) high = 0.5; const y = v[1] / d, z = v[2] / d, r = V.sub(s, B.P[ro]), tan = (r[1] * z - r[2] * y) / H; /* куда едет плечо при наклоне */
          if (Math.abs(tan) > 0.15) { const a = clamp(need / (H * tan), -0.5, 0.5); if (Math.abs(a) > Math.abs(dl)) dl = a; } dx += need * v[0] / d; if (Math.abs(z) > 0.3) dz += need * z * 0.7; if (y < -0.45) dd = Math.max(dd, need * -y); if (z > 0.3 && !(g[1 - q] && g[1 - q].w > 0.5)) dt += (q ? 1 : -1) * need / Math.max(0.05, Math.abs(l.j[0][0])) * 0.5; }
        if (worst <= 0.002) break; ex[0] = clamp(ex[0] + dl * 0.9, -0.5, high); ex[1] = clamp(ex[1] + dd * 0.8, 0, sk.reach * 0.55 * (1 - seat)); ex[2] = clamp(ex[2] + dt, -0.5, 0.5); ex[3] = clamp(ex[3] + dx * 0.7, -sh, sh); ex[4] = clamp(ex[4] + dz * 0.6, -sh, sh); B = chain(sk, st, ex);
      }
    }
    return B;
  }
  // морда к точке: шея поворачивается и гнётся, пока конец головы не дойдёт
  function nose(sk, st, B) {
    { const w = st.snout.w, p = st.snout.p, nd = sk.nod, n = sk.n, s2 = { ...st }, y0 = st.yaw || 0, p0 = st.pitch || 0; const busy = st.grab && (st.grab[0] || st.grab[1]) ? 0.25 : 1; let yw = y0, pt = p0, ln = 0; for (let it = 0; it < 6; it++) {
        const c = B.P[nd], h = B.P[n - 1], a = V.sub(p, c), b = V.sub(h, c), ey = wrap(Math.atan2(a[0], a[2]) - Math.atan2(b[0], b[2])), ep = Math.atan2(b[1], Math.hypot(b[0], b[2])) - Math.atan2(a[1], Math.hypot(a[0], a[2])), far = V.len(a) - V.len(b);
        yw = clamp(yw + ey * 1.1, -1.5, 1.5); pt = clamp(pt + ep * 1.3, -1.4, 2.6); ln = clamp(ln + far * 0.7, -0.16 * busy, 0.26 * busy); s2.yaw = lerp(y0, yw, w); s2.pitch = lerp(p0, pt, w); s2.hip = [(st.hip || NIL)[0], (st.hip || NIL)[1] - (a[1] < 0 ? Math.max(0, ln) * 0.5 * w : 0), (st.hip || NIL)[2] + ln * w]; B = chain(sk, s2); if (Math.abs(ey) + Math.abs(ep) + Math.abs(far) < 0.02) break; }
      B.st = s2; return B; }
  }
  // рука от плеча: качается в такт шагу, дышит, поджимается при укусе.
  function limbUp(J0, q, hip, Rb, L, st) {
    const gait = st.gait || 0, a = Math.cos(((st.phase || 0) + (q ? 0.5 : 0)) * 6.2832) * 0.5 * gait * (0.6 + (st.run || 0)) + Math.sin((st.t || 0) * 1.4 + q) * 0.05 - (st.bite || 0) * 0.3 - (st.reach || 0) * 0.8, f = (st.run || 0) * gait * 0.9 + 0.12, A = M3.rx(a), F = M3.mul(A, M3.rx(-Math.abs(a) * 0.25 - f)), J = [hip]; /* на бегу локти согнуты */
    for (let i = 1; i < 4; i++) { const v = M3.v(Rb, M3.v(i > 1 ? F : A, V.sub(J0[i], J0[i - 1]))), l = L[i - 1] / (V.len(v) || 1), p = J[i - 1]; J[i] = [p[0] + v[0] * l, p[1] + v[1] * l, p[2] + v[2] * l]; } return J;
  }
  const palmOf = (J, k) => V.mad(J[3], V.norm(V.sub(J[3], J[2])), k);
  // Рука к точке T: плечо и предплечье складываются точно, локоть смотрит вниз, наружу и назад. pole — куда смотрит локоть, если не туда
  function reachTo(sk, hip, Rb, q, T, pole) {
    const [a, l1, l2] = sk.L, b = l1 + l2 + sk.palm, d = V.sub(T, hip), D = V.len(d) || 1e-4, n = V.mul(d, 1 / D); if (D >= (a + b) * 0.9995) return [hip, V.mad(hip, n, a), V.mad(hip, n, a + l1), V.mad(hip, n, a + l1 + l2)];
    const s = q ? -1 : 1, o = M3.v(Rb, pole ? [pole[0] * s, pole[1], pole[2]] : [0.6 * s, -0.75, -0.35]); let e = V.mad(o, n, -V.dot(o, n)); e = V.len(e) > 1e-3 ? V.norm(e) : V.anyTangent(n);
    if (D > Math.abs(b - a) * 1.02 + 0.004) { const x = (a * a - b * b + D * D) / (2 * D), h = Math.sqrt(Math.max(0, a * a - x * x)), E = V.mad(V.mad(hip, n, x), e, h), w = V.mul(V.sub(T, E), 1 / b); return [hip, E, V.mad(E, w, l1), V.mad(E, w, l1 + l2)]; }
    const L = [a, l1, l2 + sk.palm], J = [hip, V.mad(hip, e, a), V.mad(V.mad(hip, e, a * 0.8), n, l1), T]; for (let it = 0; it < 12; it++) { J[3] = T; for (let i = 2; i > 0; i--) J[i] = V.mad(J[i + 1], V.norm(V.sub(J[i], J[i + 1])), L[i]); J[0] = hip; for (let i = 0; i < 3; i++) J[i + 1] = V.mad(J[i], V.norm(V.sub(J[i + 1], J[i])), L[i]); } /* у самого плеча складывается и кисть */ J[3] = V.mad(J[2], V.norm(V.sub(J[3], J[2])), l2); return J;
  }
  function armAt(sk, st, B, q, l) {
    const s = Math.min(l.seg, sk.n - 2), hip = shoulder(sk, B, q, l), Rb = B.R[s], g0 = l === sk.arm && st.grab && st.grab[q], w = g0 ? g0.w : 0, g = g0 && g0.loc ? { p: V.add(B.P[s], M3.v(Rb, V.sub(g0.p, sk.S[s]))), e: g0.e } : g0; /* loc — точка едет вместе с грудью */ if (w > 0.999) return reachTo(sk, hip, Rb, q, g.p, g.e);
    const J = limbUp(side(l, q), q, hip, Rb, l.L || (l.L = [0, 1, 2].map(i => V.dist(l.j[i], l.j[i + 1]))), st); if (!(w > 0.001)) return J;
    const T = V.lerp(palmOf(J, sk.palm), g.p, w), A = reachTo(sk, hip, Rb, q, T, g.e), k = smooth(0, 0.4, w); if (k >= 1) return A; for (let i = 1; i < 4; i++) J[i] = V.lerp(J[i], A[i], k); for (let i = 1; i < 4; i++) J[i] = V.mad(J[i - 1], V.norm(V.sub(J[i], J[i - 1])), sk.L[i - 1]); return J;
  }
  // куда рука q должна прийти — в осях тела
  function goal(sk, st, q) { const g = st.grab && st.grab[q]; if (!g || !g.loc) return g ? g.p : null; const B = body(sk, st), s = Math.min(sk.arm.seg, sk.n - 2); return V.add(B.P[s], M3.v(B.R[s], V.sub(g.p, sk.S[s]))); }
  // Где сейчас кисть (q: 0 — правая, 1 — левая) в осях тела: та же рука, что рисует pose, вместе с приседанием и дыханием. У безруких — морда
  function palm(sk, st, q) { const B = body(sk, st); return sk.arm ? palmOf(armAt(sk, st, B, q || 0, sk.arm), sk.palm) : B.P[sk.n - 1]; }
  // точка p (в осях стоящего скелета) на кости корпуса i — для вещей за спиной, рта, темени
  function spot(sk, st, i, p) { const B = body(sk, st), k = Math.min(i, sk.n - 2); return V.add(B.P[k], M3.v(B.R[k], V.sub(p, sk.S[k]))); }
  // на сколько ступни сидящего впереди таза: встаёт он ровно на них, и ноги не едут
  const perch = sk => { const l = sk.legs.length === 1 && sk.legs[0].j; return l ? l[0][2] + V.dist(l[0], l[1]) * 0.9 + V.dist(l[2], l[3]) * 0.35 - l[3][2] - sk.lean : 0; };
  function pose(sk, st, o) {
    const n = sk.n, S = sk.S, t = st.t || 0, gait = st.gait || 0, run = st.run || 0, dead = st.dead || 0, lie = st.lie || 0, ph = st.phase || 0, gy = st.ground || G0, legs = sk.legs.length, seat = legs === 1 ? st.seat || 0 : 0;
    const B = body(sk, st), { T, R, P } = B, slope = T.slope, duty = stance(run), sx = st.step ? st.step[0] : 0, sz = st.step ? st.step[1] : sk.reach * lerp(0.75, 1.05, run) * gait, sw = st.step ? st.step[2] || 0 : 0, stag = (st.stag || 0) * sk.reach * (1 - seat), sp = st.w && st.w.spr;
    for (let i = 0; i < n - 1; i++) setBone(o, i, R[i], P[i], S[i]);
    // конечности
    for (let li = 0; li < sk.limbs.length; li++) {
      const l = sk.limbs[li], pair = sk.legs.indexOf(l), L = l.L || (l.L = [0, 1, 2].map(i => V.dist(l.j[i], l.j[i + 1])));
      for (let q = 0; q < 2; q++) {
        const J0 = side(l, q), sg = Math.min(l.seg, n - 2), Rb = R[sg]; let J, toe = 0, fa = 0, free = false;
        if (l.k === 'arm' && dead < 0.5) J = armAt(sk, st, B, q, l); else {
          const hip = shoulder(sk, B, q, l); J = [hip, null, null, null]; for (let i = 1; i < 4; i++) { const v = M3.v(Rb, V.sub(J0[i], J0[0])); J[i] = [hip[0] + v[0], hip[1] + v[1], hip[2] + v[2]]; }
          if (l.k === 'leg' && dead < 0.5) {
            const h = footH(l), p = ((ph + (q ? 0.5 : 0) + pair * (0.5 + 0.1 * (1 - run))) % 1 + 1) % 1; let z, up = 0;
            if (p < duty) z = 0.5 - p / duty; else { const u = (p - duty) / (1 - duty); z = smooth(0, 1, u) - 0.5; up = Math.sin(u * Math.PI) * l.j[0][1] * lerp(0.13, 0.28, run) * Math.min(1, gait * 1.5); toe = Math.sin(u * Math.PI) * 0.5 * gait; }
            let x = J0[3][0] + sx * z, fz = J0[3][2] + sk.lean + sz * z + (stag ? (q ? stag : -stag) * (pair & 1 ? -1 : 1) : 0); if (sw) { fa = -sw * z; const c = Math.cos(fa), s = Math.sin(fa), x1 = x * c + fz * s; fz = fz * c - x * s; x = x1; } /* на повороте ступня стоит в мире, а под телом описывает дугу */
            let y = seat < 1 ? gy(x, fz) + h + up : 0;
            if (seat) { const f1 = hip[2] + L[0] * 0.9 + L[2] * 0.35, y1 = Math.max(gy(x, f1) + h, hip[1] - (L[1] + L[2]) * 0.96), K1 = [x, hip[1] + L[0] * 0.12, hip[2] + L[0]]; y = lerp(y, y1, seat); fz = lerp(fz, f1, seat); J[1] = V.lerp(J[1], K1, seat); J[2] = V.lerp(J[2], V.lerp(K1, [x, y1, f1], 0.62), seat); } /* бёдра на сиденье, колени вперёд, ступни на полу, а у коротконогих висят */
            if (st.astride) { const o = hip[0] < 0 ? -1 : 1, dx = clamp(st.astride - Math.abs(hip[0]), 0, L[0] * 0.8), dy = L[0] * 0.42, K2 = [hip[0] + o * dx, hip[1] - dy, hip[2] + Math.sqrt(Math.max(0.01, L[0] * L[0] - dx * dx - dy * dy))]; J[1] = K2; x = o * Math.max(st.astride, Math.abs(hip[0])); y = K2[1] - (L[1] + L[2]) * 0.9; fz = K2[2] - L[1] * 0.12; J[2] = V.lerp(K2, [x, y, fz], 0.62); } /* верхом: бёдра в стороны, голени вдоль боков */
            if (lie && legs === 1) { const r = (L[0] + L[1] + L[2]) * 0.93 * T.face; fz = lerp(fz, hip[2] + r, lie); y = lerp(y, h + 0.02, lie) + Math.sin(lie * Math.PI) * 0.12 * sk.reach; J[1] = V.lerp(J[1], [x, hip[1] + L[0] * (T.face > 0 ? 0.3 : 0), hip[2] + L[0] * 0.95 * T.face], lie); J[2] = V.lerp(J[2], [x, hip[1] + 0.03, hip[2] + r * 0.72], lie); toe = -1.2 * lie; }
            const g = st.paw && pair === 0 && st.paw[q]; if (g && g.w > 0.01) { x = lerp(x, g.p[0], g.w); y = lerp(y, g.p[1], g.w); fz = lerp(fz, g.p[2], g.w); toe = lerp(toe, 0.9, g.w); free = g.w > 0.5; J[1] = V.mad(J[1], [0, 0.4, 1], 0.1 * g.w); }
            if (free || lie) { const v = V.sub([x, y, fz], hip), d = V.len(v), m = (L[0] + L[1] + L[2]) * 0.985; if (d > m) { x = hip[0] + v[0] / d * m; y = hip[1] + v[1] / d * m; fz = hip[2] + v[2] / d * m; } } ik(J, L, [x, y, fz]);
          }
        }
        let K = Rb; for (let i = 0; i < 3; i++) { const d0 = V.norm(M3.v(K, V.sub(J0[i + 1], J0[i]))), d1 = V.norm(V.sub(J[i + 1], J[i])); K = M3.mul(M3.between(d0, d1), K); setBone(o, l.base[q] + i, K, J[i], J0[i]); }
        if (l.k === 'leg') setBone(o, l.base[q] + 3, dead > 0.5 ? K : fa ? M3.mul(M3.ry(fa), M3.rx(slope + toe)) : M3.rx(slope + toe), J[3], J0[3]);
      }
    }
    if (sk.mouth) { // челюсть ходит вокруг угла рта
      const m = sk.mouth, a = ((st.bite || 0) * 0.75 + (st.graze || 0) * (0.12 + 0.12 * Math.sin(t * 9))) , A = M3.rx(a), H = R[m.seg], hinge = m.p, w = V.add(P[m.seg], M3.v(H, V.sub(hinge, S[m.seg]))); setBone(o, sk.jaw, M3.mul(H, A), w, hinge);
    }
    // мягкое опаздывает за телом: уши и усики назад на ходу, плащ отлетает от спины, живот колышется на шаге
    const bx = sp ? sp.x : 0, bz = sp ? sp.z : 0, tk = Math.sin(ph * 12.566 - 1.1) * gait, wind = Math.sin(t * 1.7) * 0.03 + Math.sin(t * 2.9 + 1) * 0.02, [e, c, b] = sk.soft, ear = st.ear || 0, live = 1 - dead;
    setBone(o, sk.jaw + 1, M3.mul(R[e], M3.mul(M3.rz(-bx * 0.35 * live), M3.rx((bz * 0.9 - tk * 0.12 + wind + ear * 0.5) * live))), P[e], S[e]);
    { const y = S[Math.min(n - 1, c + 1)], w = V.add(P[c], M3.v(R[c], V.sub(y, S[c]))); setBone(o, sk.jaw + 2, M3.mul(R[c], M3.mul(M3.rz(-bx * 0.3), M3.rx(Math.max(-0.04, (-bz * 0.9 + tk * 0.08 + wind + (st.fly ? 0.5 + 0.12 * Math.sin(t * 7) : 0)) * live)))), w, y); }
    { const r = sk.r[b], v = M3.v(R[b], [bx * 0.2 * r, tk * 0.14 * r, clamp(bz * 0.15, -0.12, 0.12) * r]); const k = sk.gown && seat ? 1 - 0.74 * seat : 1; setBone(o, sk.jaw + 3, k < 1 ? M3.mul(R[b], [1, 0, 0, 0, k, 0, 0, 0, 1]) : R[b], V.add(P[b], v), S[b]); /* сел — подол ложится на сиденье, а не проходит сквозь него */ }
    return o;
  }

  // --- сборка пресетов и вариаций
  const eyeAt = (t, d, k, s, m) => ({ k, a: { c: -1, t, d: V.norm(d) }, s: Array.isArray(s) ? s : [s, s, s], q: [0, 0, 0, 1], m: m === undefined ? 2 : m });
  function make(o) {
    const g = { name: o.name, spine: o.spine.map(p => p.slice()), limbs: [], parts: o.parts, col: o.col, pat: o.pat || 0 };
    relax(g.spine, g.spine.length >> 1); const S = g.spine.map(p => [0, p[0], p[1]]);
    for (const l of o.limbs) {
      const leg = TIPS[l.tip].k === 'leg', r = l.r, L = { k: leg ? 'leg' : 'arm', tip: l.tip, a: { t: l.t, d: V.norm(l.d) }, r: [r * 1.5, r * 1.1, r * 0.8, r * 0.85], j: [] };
      const f = frameAt(S, l.t), D = V.norm(V.add(V.add(V.mul(f.x, L.a.d[0]), V.mul(f.u, L.a.d[1])), V.mul(f.w, L.a.d[2]))), hip = V.mad(f.p, D, lerp(g.spine[f.i][2], g.spine[f.i + 1][2], f.f) * 0.55);
      if (leg) { const F = [hip[0] + (l.w || 0.05), footH(L), hip[2] + (l.z || 0)], b = l.bend === undefined ? 0.1 : l.bend; L.j = [V.add(V.lerp(hip, F, 0.42), [0.02, 0, b]), V.add(V.lerp(hip, F, 0.78), [0, 0, -b * 0.8]), F].map(p => V.sub(p, hip)); }
      else L.j = l.j; g.limbs.push(L);
    }
    return fix(g);
  }
  // Привести любой геном к правилам
  function fix(g) {
    relax(g.spine, g.spine.length >> 1);
    for (const l of g.limbs) { l.r = l.r.map(r => clamp(r, ...RULE.limbR)); let p = [0, 0, 0]; l.j = l.j.map(b => { const d = V.sub(b, p), n = V.dist(b, p) || 1; return p = V.mad(p, d, clamp(n, ...RULE.bone) / n); }); }
    for (const p of g.parts) p.s = p.s.map(x => clamp(x, ...RULE.scale));
    for (let i = 0; i < 40 && problem(g); i++) resize(g, 0.95);
    return g;
  }
  function resize(g, k) { for (const p of g.spine) { p[0] *= k; p[1] *= k; p[2] *= k; } for (const l of g.limbs) { l.j = l.j.map(p => V.mul(p, k)); l.r = l.r.map(r => Math.max(RULE.limbR[0], r * k)); } for (const p of g.parts) p.s = p.s.map(x => clamp(x * k, ...RULE.scale)); relax(g.spine, g.spine.length >> 1); return g; }

  const PRESETS = [
    make({ name: 'Долгошей', pat: 2, col: [[0.1, 0.5, 0.55], [0.12, 0.4, 0.78], [0.05, 0.6, 0.35]], spine: [[0.92, -1, 0.05], [1, -0.72, 0.09], [1.08, -0.44, 0.2], [1.1, -0.14, 0.27], [1.12, 0.17, 0.26], [1.24, 0.44, 0.18], [1.52, 0.6, 0.12], [1.8, 0.72, 0.1], [2.06, 0.86, 0.12], [2.1, 1.08, 0.1]],
      limbs: [{ tip: 'hoof', t: 4.4, d: [0.8, -0.6, 0], r: 0.06, bend: -0.05 }, { tip: 'hoof', t: 2.2, d: [0.8, -0.6, 0], r: 0.065, bend: 0.1 }],
      parts: [eyeAt(8.2, [0.8, 0.5, 0.2], 'round', 0.7), eyeAt(9, [0, -0.35, 1], 'nibble', 0.9, 0), eyeAt(7.9, [0.45, 0.85, -0.2], 'ear', 0.8), eyeAt(8.1, [0.25, 1, 0], 'antler', 0.7), eyeAt(0, [0, 0.1, -1], 'tuft', 1, 0)] }),
    make({ name: 'Бокогрей', pat: 3, col: [[0.45, 0.35, 0.42], [0.13, 0.35, 0.72], [0.92, 0.45, 0.45]], spine: [[0.6, -0.78, 0.07], [0.66, -0.5, 0.24], [0.72, -0.18, 0.38], [0.74, 0.18, 0.38], [0.7, 0.5, 0.26], [0.66, 0.74, 0.18]],
      limbs: [{ tip: 'hoof', t: 3.7, d: [0.8, -0.65, 0], r: 0.085, bend: 0.03 }, { tip: 'hoof', t: 1.4, d: [0.8, -0.65, 0], r: 0.09, bend: 0.05 }],
      parts: [eyeAt(4.6, [0.85, 0.5, 0.2], 'bead', 1.1), eyeAt(5, [0, -0.3, 1], 'trunk', 1, 0), ...[1.2, 2, 2.8, 3.6].map(t => eyeAt(t, [0, 1, 0], 'plate', 1.1, 0)), eyeAt(4.5, [0.7, 0.7, 0], 'ear', 0.7)] }),
    make({ name: 'Шестиног', pat: 1, col: [[0.28, 0.45, 0.42], [0.2, 0.4, 0.7], [0.1, 0.6, 0.35]], spine: [[0.5, -0.95, 0.07], [0.55, -0.68, 0.16], [0.58, -0.38, 0.2], [0.58, -0.06, 0.19], [0.58, 0.26, 0.2], [0.64, 0.56, 0.17], [0.74, 0.8, 0.15]],
      limbs: [{ tip: 'paw', t: 4.5, d: [1, -0.1, 0], r: 0.04, w: 0.28, bend: 0.03 }, { tip: 'paw', t: 3, d: [1, -0.1, 0], r: 0.04, w: 0.32, bend: 0.02 }, { tip: 'paw', t: 1.6, d: [1, -0.1, 0], r: 0.04, w: 0.28, bend: -0.03 }],
      parts: [eyeAt(5.9, [0.5, 0.9, 0.2], 'stalk', 0.9), eyeAt(6, [0, -0.2, 1], 'nibble', 1, 0), eyeAt(6, [0.35, 0.6, 0.7], 'feeler', 0.9)] }),
    make({ name: 'Попрыгай', pat: 0, col: [[0.95, 0.45, 0.6], [0.1, 0.5, 0.85], [0.6, 0.5, 0.5]], spine: [[0.38, -0.85, 0.05], [0.44, -0.6, 0.08], [0.55, -0.34, 0.15], [0.68, -0.06, 0.23], [0.86, 0.12, 0.2], [1.08, 0.22, 0.13], [1.28, 0.32, 0.15]],
      limbs: [{ tip: 'flip', t: 3, d: [0.9, -0.4, 0], r: 0.07, bend: 0.16, z: 0.08 }, { tip: 'hand', t: 4.4, d: [0.9, -0.4, 0], r: 0.03, j: [[0.07, -0.16, 0.06], [0.08, -0.24, 0.2], [0.07, -0.25, 0.3]] }],
      parts: [eyeAt(6, [0.85, 0.25, 0.3], 'round', 1), eyeAt(6, [0, -0.85, 0.5], 'nibble', 0.8, 0), eyeAt(6, [0.4, 0.4, 0.9], 'ear', 1.2)] }),
    make({ name: 'Серпохват', pat: 1, col: [[0.03, 0.6, 0.38], [0.09, 0.5, 0.68], [0.02, 0.4, 0.12]], spine: [[0.75, -1.15, 0.05], [0.78, -0.86, 0.07], [0.8, -0.56, 0.13], [0.8, -0.24, 0.19], [0.82, 0.1, 0.22], [0.9, 0.42, 0.16], [1.02, 0.66, 0.14], [1.04, 0.9, 0.14]],
      limbs: [{ tip: 'paw', t: 4.4, d: [0.8, -0.6, 0], r: 0.055, bend: -0.09 }, { tip: 'paw', t: 2.4, d: [0.8, -0.6, 0], r: 0.06, bend: 0.15 }],
      parts: [eyeAt(6.7, [0.75, 0.65, 0.2], 'slit', 0.85), eyeAt(7, [0, -0.15, 1], 'maw', 1, 0), eyeAt(6.4, [0.5, 0.85, -0.1], 'horn', 0.8), ...[2, 3, 4, 5].map(t => eyeAt(t, [0, 1, 0], 'spike', 1, 0))] }),
    make({ name: 'Рвач', pat: 2, col: [[0.72, 0.35, 0.4], [0.08, 0.4, 0.65], [0.12, 0.7, 0.5]], spine: [[1.12, -1.05, 0.05], [1.12, -0.76, 0.09], [1.1, -0.46, 0.15], [1.1, -0.14, 0.23], [1.2, 0.16, 0.23], [1.42, 0.4, 0.15], [1.58, 0.62, 0.16], [1.56, 0.88, 0.14]],
      limbs: [{ tip: 'paw', t: 3.1, d: [0.85, -0.5, 0], r: 0.085, bend: 0.2, z: 0.1 }, { tip: 'claw', t: 4.6, d: [0.85, -0.5, 0], r: 0.035, j: [[0.1, -0.2, 0.06], [0.1, -0.24, 0.26], [0.07, -0.26, 0.4]] }],
      parts: [eyeAt(6.4, [0.8, 0.6, 0.1], 'slit', 1), eyeAt(7, [0, -0.2, 1], 'maw', 1.2, 0), eyeAt(6.1, [0, 1, 0], 'fin', 0.9, 0)] }),
    make({ name: 'Полоз', pat: 1, col: [[0.17, 0.55, 0.4], [0.14, 0.5, 0.75], [0.03, 0.7, 0.3]], spine: [[0.06, -1.6, 0.05], [0.09, -1.26, 0.08], [0.12, -0.9, 0.11], [0.14, -0.54, 0.14], [0.15, -0.18, 0.15], [0.15, 0.2, 0.14], [0.2, 0.55, 0.12], [0.42, 0.8, 0.11], [0.68, 0.94, 0.13], [0.76, 1.16, 0.12]],
      limbs: [], parts: [eyeAt(8.6, [0.75, 0.65, 0.2], 'slit', 0.8), eyeAt(9, [0, -0.2, 1], 'maw', 0.95, 0), eyeAt(8, [0.95, 0.1, 0], 'fin', 0.8), eyeAt(0, [0, 0.2, -1], 'spike', 1.3, 0)] }),
    make({ name: 'Черепан', pat: 2, col: [[0.22, 0.4, 0.4], [0.13, 0.45, 0.7], [0.08, 0.55, 0.45]], spine: [[0.36, -0.82, 0.05], [0.42, -0.56, 0.18], [0.5, -0.26, 0.38], [0.52, 0.06, 0.4], [0.46, 0.36, 0.26], [0.46, 0.6, 0.14], [0.56, 0.82, 0.13]],
      limbs: [{ tip: 'paw', t: 3.7, d: [0.9, -0.5, 0], r: 0.08, w: 0.08, bend: 0.03 }, { tip: 'paw', t: 1.6, d: [0.9, -0.5, 0], r: 0.08, w: 0.08, bend: -0.03 }],
      parts: [eyeAt(5.8, [0.8, 0.6, 0.2], 'bead', 1.1), eyeAt(6, [0, -0.25, 1], 'nibble', 1.1, 0), ...[1.4, 2, 2.6, 3.2].map(t => eyeAt(t, [0, 1, 0], 'plate', 1.5, 0)), ...[1.8, 2.8].map(t => eyeAt(t, [0.75, 0.65, 0], 'plate', 1.3)), eyeAt(0, [0, 0.1, -1], 'spike', 0.9, 0)] }),
    make({ name: 'Рогач', pat: 2, col: [[0.06, 0.5, 0.42], [0.1, 0.35, 0.78], [0.12, 0.3, 0.6]], spine: [[1.02, -0.72, 0.05], [0.98, -0.5, 0.13], [0.96, -0.2, 0.19], [0.97, 0.1, 0.2], [1.06, 0.38, 0.17], [1.28, 0.55, 0.11], [1.52, 0.66, 0.1], [1.62, 0.86, 0.11]],
      limbs: [{ tip: 'hoof', t: 3.8, d: [0.8, -0.6, 0], r: 0.045, bend: -0.06 }, { tip: 'hoof', t: 1.4, d: [0.8, -0.6, 0], r: 0.05, bend: 0.13 }],
      parts: [eyeAt(6.6, [0.85, 0.4, 0.2], 'round', 0.8), eyeAt(7, [0, -0.3, 1], 'nibble', 0.9, 0), eyeAt(6.3, [0.35, 1, -0.1], 'antler', 1.6), eyeAt(6.2, [0.8, 0.6, -0.3], 'ear', 0.9), eyeAt(0, [0, 0.3, -1], 'tuft', 0.8, 0)] }),
    make({ name: 'Топтун', pat: 3, col: [[0.55, 0.45, 0.42], [0.12, 0.5, 0.75], [0.04, 0.7, 0.5]], spine: [[0.98, -0.6, 0.06], [0.94, -0.34, 0.2], [1, -0.04, 0.33], [1.16, 0.2, 0.27], [1.44, 0.3, 0.14], [1.74, 0.32, 0.12], [1.92, 0.5, 0.13]],
      limbs: [{ tip: 'flip', t: 2, d: [0.8, -0.6, 0], r: 0.075, w: 0.05, bend: 0.12, z: 0.04 }],
      parts: [eyeAt(5.8, [0.85, 0.5, 0.1], 'round', 1.1), eyeAt(6, [0, -0.3, 1], 'nibble', 1.2, 0), eyeAt(5.6, [0, 1, -0.1], 'leafy', 1.2, 0), eyeAt(0, [0, 0.3, -1], 'tuft', 1.5, 0), eyeAt(2.4, [0.95, 0.3, 0], 'fin', 1.1)] }),
    make({ name: 'Сороконог', pat: 1, col: [[0.8, 0.45, 0.42], [0.1, 0.5, 0.72], [0.13, 0.7, 0.5]], spine: [[0.38, -1.4, 0.05], [0.4, -1.08, 0.11], [0.42, -0.74, 0.15], [0.43, -0.4, 0.16], [0.43, -0.06, 0.16], [0.43, 0.28, 0.16], [0.44, 0.6, 0.15], [0.52, 0.9, 0.14], [0.68, 1.12, 0.14]],
      limbs: [6.2, 4.6, 3, 1.5].map((t, i) => ({ tip: 'paw', t, d: [1, -0.2, 0], r: 0.036, w: 0.22, bend: i % 2 ? 0.03 : -0.03 })),
      parts: [eyeAt(7.8, [0.6, 0.8, 0.2], 'stalk', 1), eyeAt(8, [0, -0.25, 1], 'nibble', 1, 0), eyeAt(8, [0.4, 0.5, 0.8], 'feeler', 1.4), ...[2, 3.2, 4.4, 5.6].map(t => eyeAt(t, [0, 1, 0], 'fin', 0.7, 0))] }),
    make({ name: 'Клинозуб', pat: 1, col: [[0.09, 0.6, 0.45], [0.11, 0.4, 0.8], [0.03, 0.5, 0.2]], spine: [[1.02, -1.25, 0.05], [0.9, -0.98, 0.06], [0.84, -0.68, 0.12], [0.84, -0.36, 0.19], [0.86, -0.02, 0.21], [0.92, 0.3, 0.21], [1.04, 0.56, 0.16], [1.08, 0.82, 0.16]],
      limbs: [{ tip: 'paw', t: 4.8, d: [0.8, -0.6, 0], r: 0.07, bend: -0.07 }, { tip: 'paw', t: 2.5, d: [0.8, -0.6, 0], r: 0.075, bend: 0.14 }],
      parts: [eyeAt(6.6, [0.75, 0.65, 0.3], 'slit', 0.9), eyeAt(7, [0, -0.2, 1], 'maw', 1.25, 0), eyeAt(6.3, [0.6, 0.8, -0.2], 'ear', 0.8), eyeAt(5, [0, 1, 0], 'tuft', 1.3, 0), eyeAt(0, [0, 0.3, -1], 'tuft', 0.7, 0)] }),
    make({ name: 'Жалохвост', pat: 0, col: [[0.98, 0.5, 0.32], [0.08, 0.6, 0.6], [0.1, 0.8, 0.5]], spine: [[1.5, -0.62, 0.05], [1.44, -0.88, 0.06], [1.2, -1.08, 0.07], [0.88, -1.1, 0.09], [0.62, -0.9, 0.13], [0.5, -0.6, 0.18], [0.48, -0.26, 0.21], [0.5, 0.08, 0.2], [0.53, 0.38, 0.17], [0.57, 0.62, 0.14]],
      limbs: [{ tip: 'paw', t: 7.4, d: [1, -0.15, 0], r: 0.04, w: 0.26, bend: 0.03 }, { tip: 'paw', t: 6.2, d: [1, -0.15, 0], r: 0.04, w: 0.3, bend: 0 }, { tip: 'paw', t: 5, d: [1, -0.15, 0], r: 0.04, w: 0.26, bend: -0.03 }, { tip: 'claw', t: 8.4, d: [0.9, -0.1, 0.3], r: 0.05, j: [[0.16, 0.02, 0.12], [0.2, 0.03, 0.32], [0.12, 0, 0.5]] }],
      parts: [eyeAt(8.7, [0.6, 0.8, 0.2], 'bead', 0.9), eyeAt(9, [0, -0.2, 1], 'maw', 0.9, 0), eyeAt(0, [0, 0.3, 1], 'spike', 1.8, 0), ...[5, 6, 7].map(t => eyeAt(t, [0, 1, 0], 'plate', 0.9, 0))] })
  ];
  const PILOT = make({ name: 'Проросток', pat: 0, col: [[0.23, 0.45, 0.55], [0.14, 0.5, 0.78], [0.06, 0.7, 0.5]], spine: [[0.66, -0.02, 0.13], [0.84, 0, 0.17], [1.03, 0, 0.13], [1.18, 0.01, 0.08], [1.36, 0.03, 0.2], [1.52, 0.04, 0.17]],
    limbs: [{ tip: 'paw', t: 0.3, d: [0.9, -0.1, -0.4], r: 0.055, w: 0.03, bend: 0.05 }, { tip: 'hand', t: 2, d: [1, 0, 0], r: 0.036, j: [[0.12, -0.2, -0.02], [0.14, -0.38, 0.05], [0.13, -0.46, 0.09]] }],
    parts: [eyeAt(4.25, [0.5, -0.9, 0.1], 'round', 0.9), eyeAt(4, [0, -1, -0.35], 'nibble', 0.6, 0), eyeAt(5, [0, 0.1, 1], 'leafy', 1.3, 0)] });

  const diet = g => { const m = g.parts.find(p => PARTS[p.k].cat === 'mouth'); return m ? PARTS[m.k].diet : 'herb'; };
  // Тела разумных: у всех есть свободные руки. Одежда и вещи добавляются отдельно (js/town.js)
  const arm = (t, r, o) => ({ tip: 'hand', t, d: [0.95, -0.25, 0.1], r: r || 0.035, j: [[0.09, -0.17, 0.02], [0.12, -0.32, 0.08], [0.12, -0.4, 0.17]], ...o });
  // У прямой шеи d считается от позвонка: [вбок, назад, вверх], поэтому лицо — это отрицательное второе число
  const FOLK = [
    make({ name: 'прямоходы', pat: 0, col: [[0.5, 0.4, 0.5], [0.1, 0.4, 0.75], [0.9, 0.5, 0.5]], spine: [[0.74, -0.02, 0.13], [0.94, 0, 0.17], [1.14, 0, 0.15], [1.3, 0.01, 0.08], [1.5, 0.04, 0.19], [1.64, 0.05, 0.16]],
      limbs: [{ tip: 'paw', t: 0.3, d: [0.8, -0.6, 0], r: 0.055, w: 0.02, bend: 0.05 }, arm(2.1)], parts: [eyeAt(4.3, [0.5, -0.85, 0.15], 'round', 0.9), eyeAt(3.92, [0, -1, -0.15], 'nibble', 0.6, 0), eyeAt(4.6, [0.95, 0.5, 0], 'ear', 0.8)] }),
    make({ name: 'длинношеи', pat: 3, col: [[0.35, 0.35, 0.5], [0.12, 0.35, 0.8], [0.05, 0.7, 0.55]], spine: [[0.9, -0.03, 0.1], [1.08, -0.01, 0.13], [1.26, 0.01, 0.11], [1.44, 0.03, 0.06], [1.64, 0.05, 0.06], [1.82, 0.1, 0.13], [1.9, 0.26, 0.1]],
      limbs: [{ tip: 'flip', t: 0.3, d: [0.8, -0.6, 0], r: 0.045, w: 0.02, bend: 0.07 }, arm(2, 0.03)], parts: [eyeAt(5.2, [0.85, 0.5, 0.2], 'bead', 1.2), eyeAt(6, [0, -0.3, 1], 'nibble', 0.6, 0), eyeAt(5, [0.4, 0.9, -0.2], 'feeler', 0.8)] }),
    make({ name: 'хвостатые', pat: 1, col: [[0.08, 0.5, 0.45], [0.12, 0.45, 0.75], [0.02, 0.6, 0.35]], spine: [[0.36, -0.86, 0.05], [0.46, -0.6, 0.07], [0.6, -0.34, 0.11], [0.76, -0.12, 0.17], [0.98, 0, 0.18], [1.2, 0.06, 0.12], [1.36, 0.14, 0.15], [1.4, 0.34, 0.11]],
      limbs: [{ tip: 'paw', t: 3.1, d: [0.85, -0.5, 0], r: 0.07, bend: 0.1, z: 0.08 }, arm(4.5, 0.035)], parts: [eyeAt(6.2, [0.8, 0.55, 0.25], 'round', 0.9), eyeAt(7, [0, -0.2, 1], 'nibble', 0.8, 0), eyeAt(6, [0, 1, -0.1], 'fin', 0.7, 0)] }),
    make({ name: 'четвероноги', pat: 2, col: [[0.75, 0.35, 0.5], [0.1, 0.4, 0.78], [0.55, 0.5, 0.4]], spine: [[0.6, -0.62, 0.1], [0.62, -0.36, 0.16], [0.66, -0.08, 0.16], [0.86, 0.1, 0.14], [1.08, 0.14, 0.13], [1.26, 0.15, 0.07], [1.44, 0.18, 0.16], [1.56, 0.2, 0.13]],
      limbs: [{ tip: 'hoof', t: 2.2, d: [0.8, -0.6, 0], r: 0.045, bend: -0.03 }, { tip: 'hoof', t: 0.5, d: [0.8, -0.6, 0], r: 0.045, bend: 0.08 }, arm(4.2)], parts: [eyeAt(6.35, [0.5, -0.85, 0.15], 'bead', 1.1), eyeAt(5.96, [0, -1, -0.15], 'nibble', 0.7, 0), eyeAt(6.6, [0.7, 0.8, 0], 'horn', 0.6)] }),
    make({ name: 'крепыши', pat: 2, col: [[0.25, 0.4, 0.45], [0.15, 0.45, 0.75], [0.1, 0.6, 0.5]], spine: [[0.46, -0.02, 0.17], [0.68, 0, 0.24], [0.92, 0.01, 0.23], [1.14, 0.05, 0.2], [1.28, 0.08, 0.16]],
      limbs: [{ tip: 'flip', t: 0.4, d: [0.85, -0.55, 0], r: 0.075, w: 0.03, bend: 0.03 }, arm(2, 0.045)], parts: [eyeAt(3.5, [0.55, -0.75, 0.3], 'stalk', 0.9), eyeAt(3.02, [0, -1, -0.1], 'nibble', 1, 0)] })
  ];
  function folk(seed, k) { // местный народ: тело с цветами и пропорциями планеты
    const g = variant(FOLK[k % FOLK.length], seed), r = new Rng(hash(seed, 5)); g.col[0][1] = clamp(g.col[0][1], 0.2, 0.55); g.col[0][2] = clamp(g.col[0][2], 0.32, 0.66); const h = skeleton(g).height; return fix(resize(g, r.range(1.5, 1.72) / h));
  }
  function stats(g) {
    const sk = skeleton(g), m = mass(g), legs = sk.legs.length, L = legs ? sk.reach : 0;
    return { mass: m, height: sk.height, length: sk.box[1][2] - sk.box[0][2], legs, diet: diet(g), stable: sk.stable, speed: legs ? clamp(2.4 + L * 5.2 - m / 130 + Math.min(legs, 3) * 0.35, 1.5, 8.5) : clamp(4.2 - m / 90, 1.5, 4.2) };
  }
  // Местный вид: пресет, изменённый seed'ом планеты в рамках тех же правил
  const SYL = [['Му', 'Ки', 'Та', 'Ло', 'Ше', 'Гу', 'Ри', 'Во', 'Пе', 'Ня'], ['хо', 'ли', 'ру', 'ма', 'зи', 'бо', 'ке'], ['гон', 'рык', 'пуш', 'нога', 'хвост', 'лист', 'зуб', 'бок']];
  function variant(preset, seed) {
    const r = new Rng(seed), g = clone(preset), len = r.range(0.88, 1.12), fat = r.range(0.82, 1.18), leg = r.range(0.85, 1.18), hue = r.next(), sat = r.range(0.7, 1.15);
    const mid = g.spine[g.spine.length >> 1]; const my = mid[0], mz = mid[1];
    for (const p of g.spine) { p[1] = mz + (p[1] - mz) * len; p[0] = my + (p[0] - my) * r.range(0.95, 1.05); p[2] *= fat * r.range(0.94, 1.06); }
    for (const l of g.limbs) { l.j = l.j.map(p => [p[0], p[1] * (l.k === 'leg' ? leg : 1), p[2]]); l.r = l.r.map(x => x * r.range(0.9, 1.15)); }
    g.col = g.col.map((c, i) => [(hue + (c[0] - preset.col[0][0]) * 1.2 + 1) % 1, clamp(c[1] * sat, 0.1, 0.8), clamp(c[2] + r.range(-0.06, 0.06), 0.1, 0.85)]); g.pat = r.int(4);
    const deco = ['horn', 'antler', 'ear', 'feeler', 'spike', 'plate', 'fin', 'tuft'], eyes = ['bead', 'round', 'stalk'];
    for (const p of g.parts) { if (PARTS[p.k].cat === 'deco' && r.next() < 0.45) p.k = r.pick(deco); if (PARTS[p.k].cat === 'eye' && p.k !== 'slit' && r.next() < 0.4) p.k = r.pick(eyes); p.s = p.s.map(x => x * r.range(0.85, 1.2)); }
    g.name = r.pick(SYL[0]) + r.pick(SYL[1]) + r.pick(SYL[2]); return resize(fix(g), 1) && fix(resize(g, r.range(0.72, 1.12)));
  }
  // Компактная запись генома: числа округлены до миллиметра
  const pack = g => JSON.stringify(g, (k, v) => typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);

  KS.C = { make, eyeAt, RULE, PARTS, TIPS, SOFT, face: { lid, pupil, lip, BLACK, BONE, TOOTH }, PRESETS, PILOT, FOLK, folk, clone, relax, mass, problem, skeleton, field, anchorPos, anchorFrom, mesh, meshSteps, lids, isLid, pose, palm, goal, spot, body, shoulder, perch, stride, trot, tread, blink, IDENT, fix, resize, variant, stats, diet, pack, place, newOut, frameAt, footH, colors, surfFrame };
})(typeof window !== 'undefined' ? window : globalThis);
