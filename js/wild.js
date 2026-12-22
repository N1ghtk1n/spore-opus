// Местная фауна: добавочные строения тела и «порода» планеты — общие черты, по которым её зверей не спутать с чужими.
(function (root) {
  'use strict';
  const KS = root.KS, { V, C, Rng, hash, clamp, lerp } = KS, { make, eyeAt, PARTS, TIPS } = C;
  // Строения, которых нет среди заготовок редактора
  const WILD = [
    make({ name: 'Шаронос', pat: 2, col: [[0.5, 0.4, 0.45], [0.1, 0.4, 0.75], [0.9, 0.5, 0.5]], spine: [[0.7, -0.52, 0.12], [0.76, -0.24, 0.32], [0.8, 0.06, 0.44], [0.78, 0.36, 0.34], [0.74, 0.62, 0.2]],
      limbs: [{ tip: 'flip', t: 2.7, d: [0.8, -0.65, 0], r: 0.07, bend: 0.03 }, { tip: 'flip', t: 1.2, d: [0.8, -0.65, 0], r: 0.07, bend: 0.04 }], parts: [eyeAt(3.4, [0.5, 0.85, 0.1], 'stalk', 1.1), eyeAt(4, [0, -0.2, 1], 'trunk', 1.5, 0), eyeAt(0, [0, 0.2, -1], 'tuft', 1.2, 0)] }),
    make({ name: 'Ходулей', pat: 1, col: [[0.6, 0.35, 0.4], [0.1, 0.4, 0.75], [0.1, 0.6, 0.5]], spine: [[1.5, -0.56, 0.06], [1.56, -0.3, 0.15], [1.6, -0.02, 0.21], [1.58, 0.26, 0.17], [1.5, 0.5, 0.13]],
      limbs: [[3, 0.12], [2, 0], [1, -0.12]].map(([t, z]) => ({ tip: 'hoof', t, d: [1, 0.05, 0], r: 0.034, w: 0.34, z, bend: 0 })), parts: [eyeAt(3.7, [0.7, 0.6, 0.4], 'round', 0.9), eyeAt(4, [0, -0.6, 0.8], 'trunk', 1.7, 0), eyeAt(3.9, [0.4, 0.8, 0.4], 'feeler', 1.2)] }),
    make({ name: 'Слизень', pat: 2, col: [[0.15, 0.45, 0.45], [0.12, 0.4, 0.7], [0.55, 0.6, 0.5]], spine: [[0.08, -1.25, 0.06], [0.15, -0.94, 0.14], [0.24, -0.6, 0.24], [0.29, -0.24, 0.29], [0.28, 0.12, 0.27], [0.34, 0.45, 0.2], [0.56, 0.68, 0.16], [0.76, 0.86, 0.14]],
      limbs: [], parts: [eyeAt(6.8, [0.5, 0.9, 0.1], 'stalk', 1.3), eyeAt(7, [0, -0.3, 1], 'nibble', 1.1, 0), ...[1.6, 2.4, 3.2, 4].map(t => eyeAt(t, [0, 1, 0], 'plate', 1.3, 0)), eyeAt(6.9, [0.8, 0.1, 0.5], 'feeler', 0.9)] }),
    make({ name: 'Страусник', pat: 0, col: [[0.05, 0.4, 0.35], [0.1, 0.4, 0.78], [0.6, 0.6, 0.5]], spine: [[1.24, -0.52, 0.07], [1.16, -0.26, 0.2], [1.16, 0, 0.25], [1.26, 0.24, 0.17], [1.52, 0.34, 0.08], [1.82, 0.38, 0.07], [2.1, 0.42, 0.07], [2.28, 0.58, 0.11]],
      limbs: [{ tip: 'paw', t: 1.8, d: [0.8, -0.6, 0], r: 0.05, bend: 0.14, w: 0.02 }], parts: [eyeAt(6.8, [0.85, 0.5, 0.1], 'round', 0.8), eyeAt(7, [0, -0.2, 1], 'nibble', 0.9, 0), eyeAt(6.7, [0, 1, 0], 'tuft', 1, 0), eyeAt(0, [0, 0.4, -1], 'tuft', 1.8, 0), eyeAt(2.2, [0.95, 0.3, 0], 'fin', 1.3)] }),
    make({ name: 'Рыхлитель', pat: 3, col: [[0.08, 0.3, 0.3], [0.1, 0.35, 0.65], [0.95, 0.5, 0.5]], spine: [[0.4, -0.7, 0.06], [0.42, -0.42, 0.2], [0.44, -0.12, 0.29], [0.44, 0.2, 0.28], [0.42, 0.5, 0.2], [0.38, 0.76, 0.13]],
      limbs: [{ tip: 'paw', t: 2.6, d: [1, -0.4, 0], r: 0.06, w: 0.12, bend: 0.02 }, { tip: 'paw', t: 1, d: [1, -0.4, 0], r: 0.06, w: 0.1, bend: -0.02 }, { tip: 'claw', t: 3.8, d: [0.95, -0.1, 0.3], r: 0.06, j: [[0.16, -0.02, 0.12], [0.2, -0.08, 0.28], [0.14, -0.14, 0.42]] }], parts: [eyeAt(4.6, [0.7, 0.7, 0.2], 'bead', 0.8), eyeAt(5, [0, -0.1, 1], 'nibble', 1.1, 0), ...[1, 2, 3].map(t => eyeAt(t, [0.45, 0.9, 0], 'spike', 1.4))] }),
    make({ name: 'Четверорук', pat: 0, col: [[0.75, 0.4, 0.4], [0.1, 0.4, 0.78], [0.12, 0.6, 0.5]], spine: [[0.62, -0.66, 0.07], [0.66, -0.4, 0.17], [0.7, -0.1, 0.19], [0.86, 0.12, 0.17], [1.1, 0.2, 0.16], [1.36, 0.22, 0.1], [1.56, 0.32, 0.15]],
      limbs: [{ tip: 'hoof', t: 2.4, d: [0.8, -0.6, 0], r: 0.05, bend: -0.03 }, { tip: 'hoof', t: 0.8, d: [0.8, -0.6, 0], r: 0.05, bend: 0.09 }, ...[4.5, 3.6].map(t => ({ tip: 'hand', t, d: [0.95, -0.2, 0.1], r: 0.035, j: [[0.1, -0.15, 0.05], [0.12, -0.28, 0.14], [0.1, -0.32, 0.25]] }))], parts: [eyeAt(5.8, [0.7, 0.4, 0.6], 'round', 1), eyeAt(6, [0, -0.3, 1], 'nibble', 0.8, 0), eyeAt(5.7, [0.6, 0.9, 0], 'horn', 0.9)] }),
    make({ name: 'Богомор', pat: 1, col: [[0.25, 0.5, 0.42], [0.15, 0.45, 0.7], [0.95, 0.6, 0.45]], spine: [[0.62, -0.95, 0.06], [0.68, -0.66, 0.16], [0.72, -0.34, 0.17], [0.8, -0.04, 0.14], [1.02, 0.16, 0.1], [1.28, 0.24, 0.09], [1.48, 0.32, 0.12], [1.56, 0.5, 0.1]],
      limbs: [{ tip: 'paw', t: 3, d: [1, 0, 0], r: 0.036, w: 0.34, bend: 0.03 }, { tip: 'paw', t: 1.4, d: [1, 0, 0], r: 0.036, w: 0.34, bend: -0.03 }, { tip: 'claw', t: 5, d: [0.9, 0, 0.4], r: 0.045, j: [[0.1, 0.16, 0.16], [0.1, -0.08, 0.36], [0.05, 0.08, 0.54]] }], parts: [eyeAt(6.5, [0.85, 0.5, 0.2], 'round', 1.2), eyeAt(7, [0, -0.2, 1], 'pincer', 1.1, 0), eyeAt(6.6, [0.3, 1, 0.2], 'feeler', 1.4)] }),
    make({ name: 'Топехват', pat: 2, col: [[0.2, 0.4, 0.3], [0.14, 0.4, 0.65], [0.1, 0.4, 0.2]], spine: [[0.28, -1.5, 0.05], [0.3, -1.18, 0.09], [0.32, -0.84, 0.15], [0.34, -0.5, 0.21], [0.35, -0.14, 0.23], [0.35, 0.2, 0.2], [0.36, 0.52, 0.16], [0.38, 0.84, 0.15]],
      limbs: [{ tip: 'paw', t: 5.2, d: [1, -0.3, 0], r: 0.055, w: 0.2, bend: 0.04 }, { tip: 'paw', t: 2.8, d: [1, -0.3, 0], r: 0.055, w: 0.2, bend: -0.04 }], parts: [eyeAt(6.4, [0.5, 0.9, 0], 'slit', 0.8), eyeAt(7, [0, -0.1, 1], 'maw', 1.6, 0), ...[1.4, 2.4, 3.4, 4.4].map(t => eyeAt(t, [0.35, 0.95, 0], 'spike', 1.1))] }),
    make({ name: 'Клюворез', pat: 3, col: [[0.65, 0.4, 0.35], [0.1, 0.4, 0.7], [0.05, 0.8, 0.5]], spine: [[1.3, -0.6, 0.06], [1.22, -0.34, 0.16], [1.18, -0.06, 0.24], [1.28, 0.2, 0.2], [1.54, 0.34, 0.13], [1.76, 0.42, 0.18], [1.78, 0.68, 0.15]],
      limbs: [{ tip: 'paw', t: 2, d: [0.85, -0.5, 0], r: 0.07, bend: 0.16, w: 0.03 }], parts: [eyeAt(5.4, [0.8, 0.6, 0.1], 'slit', 1.1), eyeAt(6, [0, -0.2, 1], 'maw', 1.5, 0), eyeAt(5, [0, 1, -0.1], 'fin', 1.4, 0), eyeAt(0, [0, 0.3, -1], 'fin', 1, 0)] })
  ];

  // Порода планеты: что общего у всех её видов
  function kin(seed) {
    const r = new Rng(hash(seed, 52)), D = ['horn', 'antler', 'ear', 'feeler', 'spike', 'plate', 'fin', 'leafy', 'tuft'], some = (p, f) => r.next() < p ? f() : null;
    return {
      neck: r.pick([-1, 0, 0, 1, 2, 3]), tail: r.pick([-1, 0, 0, 1, 2, 3]), head: r.range(-0.4, 0.55), tailUp: r.range(-0.2, 0.85), fat: r.range(0.72, 1.32), hump: r.range(-0.08, 0.2), size: r.range(0.82, 1.2),
      leg: r.range(0.68, 1.42), splay: r.next() < 0.35 ? r.range(1.5, 2.4) : 1, thick: r.range(0.75, 1.35), pairs: r.next() < 0.3 ? 1 : 0, foot: r.pick(['hoof', 'paw', 'flip', null]),
      eye: r.pick(['bead', 'round', 'slit', 'stalk']), eyes: r.next() < 0.3 ? 2 : 1, row: some(0.6, () => ({ k: r.pick(['plate', 'fin', 'spike', 'tuft', 'leafy']), n: 3 + r.int(4), s: r.range(0.8, 1.7), pair: r.next() < 0.3 })), crown: some(0.75, () => ({ k: r.pick(D), s: r.range(0.8, 1.6), two: r.next() < 0.7 })), end: some(0.6, () => r.pick(['tuft', 'spike', 'fin', 'plate', 'leafy'])),
      hue: r.next(), wide: r.next() < 0.6 ? 0.05 : 0.22, sat: r.range(0.2, 0.75), light: r.range(0.24, 0.6), belly: r.range(-0.2, 0.2), mark: r.range(0.2, 0.8), pat: r.int(4)
    };
  }
  const ends = g => { const n = g.spine.length, t = g.limbs.map(l => l.a.t), legs = g.limbs.filter(l => l.k === 'leg').map(l => l.a.t); return [legs.length ? clamp(Math.floor(Math.min(...legs)), 1, n - 2) : clamp(Math.round(n * 0.4), 1, n - 2), t.length ? clamp(Math.ceil(Math.max(...t)), 1, n - 2) : clamp(Math.round(n * 0.6), 1, n - 2)]; };
  // вставить позвонок между i и i + 1: всё, что держится на позвоночнике, остаётся на своих местах
  function insert(g, i) { const a = g.spine[i], b = g.spine[i + 1], f = t => t <= i ? t : t >= i + 1 ? t + 1 : i + (t - i) * 2; g.spine.splice(i + 1, 0, a.map((x, k) => (x + b[k]) / 2)); for (const l of g.limbs) l.a.t = f(l.a.t); for (const p of g.parts) if (p.a.c < 0) p.a.t = f(p.a.t); }
  // растянуть и повернуть конец позвоночника вокруг узла k; side: 1 — шея, −1 — хвост
  function swing(g, k, side, len, ang) { const [y0, z0] = g.spine[k], c = Math.cos(ang), s = Math.sin(ang); for (let i = k + side; i >= 0 && i < g.spine.length; i += side) { const p = g.spine[i], y = (p[0] - y0) * len, z = (p[1] - z0) * len * side; p[0] = y0 + y * c + z * s; p[1] = z0 + (z * c - y * s) * side; } }
  const hipOf = (g, l) => { const S = g.spine.map(p => [0, p[0], p[1]]), f = C.frameAt(S, l.a.t), d = l.a.d, D = V.norm(V.add(V.add(V.mul(f.x, Math.max(0.05, d[0])), V.mul(f.u, d[1])), V.mul(f.w, d[2]))); return V.mad(f.p, D, lerp(g.spine[f.i][2], g.spine[f.i + 1][2], f.f) * 0.55); };
  // поставить все ступни на одну землю: после правок позвоночника бёдра оказались на разной высоте
  function stand(g, splay) {
    const legs = g.limbs.filter(l => l.k === 'leg'); if (!legs.length) return; let lift = 0; for (const p of g.spine) lift = Math.max(lift, p[2] + 0.06 - p[0]); for (const l of legs) lift = Math.max(lift, C.footH(l) + 0.2 - hipOf(g, l)[1]); for (const p of g.spine) p[0] += lift;
    for (const l of legs) { const y = C.footH(l) - hipOf(g, l)[1], k = y / Math.min(-0.05, l.j[2][1]); l.j = l.j.map(p => [p[0] * splay, p[1] * k, p[2] * Math.min(1.5, Math.sqrt(Math.max(0.2, k)))]); }
  }
  // Местный вид: строение base, изменённое породой планеты и собственным seed'ом
  function native(base, seed, K) {
    const r = new Rng(hash(seed, 3)), g0 = C.clone(base), like = p => r.next() < p, other = kin(hash(seed, 4)), T = k => like(0.72) ? K[k] : other[k];
    // шея и хвост
    for (const [side, key, turn] of [[1, 'neck', T('head')], [-1, 'tail', T('tailUp')]]) {
      let q = T(key), add = 0; const before = ends(g0)[side > 0 ? 1 : 0], m = side > 0 ? g0.spine.length - 1 - before : before; for (; add < q && g0.spine.length < 12; add++) { const e = ends(g0); insert(g0, side > 0 ? e[1] + r.int(g0.spine.length - 1 - e[1]) : r.int(e[0])); }
      swing(g0, ends(g0)[side > 0 ? 1 : 0], side, (m + add) / m * (q < 0 ? 0.72 : r.range(0.92, 1.12)), turn * (g0.limbs.length ? 1 : 0.3));
    }
    const n = g0.spine.length, mid = (ends(g0)[0] + ends(g0)[1]) / 2, fat = T('fat') * r.range(0.9, 1.1), hump = T('hump'), leg = T('leg') * r.range(0.9, 1.1), stands = g0.limbs.some(l => l.k === 'leg');
    g0.spine.forEach((p, i) => { const w = Math.exp(-(((i - mid) / 2) ** 2)); p[2] *= lerp(1, fat, w); p[0] += hump * w; if (stands) p[0] *= leg; }); if (g0.spine[n - 1][0] < 0.3 && stands) g0.spine[n - 1][0] = 0.3;
    // ноги: лишняя пара, другие ступни, толщина
    const legs = g0.limbs.filter(l => l.k === 'leg').sort((a, b) => a.a.t - b.a.t); if (T('pairs') && legs.length === 2 && g0.limbs.length < 4) { const l = JSON.parse(JSON.stringify(legs[0])); l.a.t = (legs[0].a.t + legs[1].a.t) / 2; g0.limbs.push(l); }
    const foot = T('foot'), thick = T('thick'); for (const l of g0.limbs) if (l.k === 'leg') { if (foot && legs.length < 4) l.tip = foot; l.r = l.r.map(x => clamp(x * thick, ...C.RULE.limbR)); }
    C.relax(g0.spine, g0.spine.length >> 1); let g = C.variant(g0, seed); stand(g, legs.length > 1 ? T('splay') : 1);
    // глаза и украшения
    const S = g.spine.length - 1, eye = T('eye'), ey = g.parts.filter(p => PARTS[p.k].cat === 'eye'); for (const p of ey) p.k = eye; if (T('eyes') > 1 && ey[0]) { const q = JSON.parse(JSON.stringify(ey[0])); q.a.t = Math.max(0, q.a.t - 0.45); q.s = q.s.map(x => x * 0.7); g.parts.push(q); }
    const e = ends(g), row = T('row'), crown = T('crown'), end = T('end'), head = p => p.a.c < 0 && p.a.t > S - 1.8; g.parts = g.parts.filter(p => PARTS[p.k].cat !== 'deco' || (head(p) ? !crown : p.a.t < 0.6 ? !end : !row));
    const put = (t, d, k, s, m) => { if (g.parts.length < C.RULE.parts) g.parts.push(eyeAt(clamp(t, 0, S), d, k, s, m)); };
    if (crown) put(S - 0.4, crown.two ? [0.55, 0.85, -0.1] : [0, 1, -0.1], crown.k, crown.s, crown.two ? 2 : 0); if (end) put(0, [0, 0.25, -1], end, r.range(0.9, 1.6), 0);
    if (row) for (let i = 0; i < row.n; i++) { const q = i / (row.n - 1); put(lerp(Math.max(0.6, e[0] - 0.8), Math.min(S - 1, e[1] + 0.6), q), row.pair ? [0.5, 0.86, 0] : [0, 1, 0], row.k, row.s * (0.65 + 0.35 * Math.sin(q * Math.PI)), row.pair ? 2 : 0); }
    // цвета: гамма планеты с отступлениями
    const hue = K.hue + r.range(-K.wide, K.wide), w = x => (x % 1 + 1) % 1; g.col = [[w(hue), clamp(K.sat * r.range(0.7, 1.2), 0.08, 0.8), clamp(K.light * r.range(0.75, 1.25), 0.14, 0.7)], [w(hue + K.belly * 0.5), K.sat * 0.6, clamp(K.light + 0.28, 0.4, 0.85)], [w(hue + K.mark), clamp(K.sat + 0.15, 0.2, 0.85), clamp(0.85 - K.light, 0.2, 0.62)]]; if (like(0.65)) g.pat = K.pat;
    C.resize(g, K.size * r.range(0.8, 1.2)); C.fix(g);
    if (legs.length === 1) { const sk = C.skeleton(g), l = g.limbs.find(q => q.k === 'leg'), z = sk.legs[0].j[3][2] + sk.lean; if (!sk.stable) { l.j.forEach((p, i) => { p[2] -= z * [0.4, 0.75, 1][i]; }); C.fix(g); } } // двуногий ставит ступни под себя
    return g;
  }
  Object.assign(C, { WILD, kin, native });
})(typeof window === 'undefined' ? globalThis : window);
