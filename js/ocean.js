// Живность без хранения: рыбы, птицы, медузы и кораллы. Где кто плывёт и что где растёт — функция seed'а, номера и времени.
(function (root) {
  'use strict';
  const KS = root.KS, { V, M3, Rng, hash, hsl, clamp, lerp, smooth, gn, det, hv, Builder } = KS;
  const Z = [0, 0, 1], TAU = 6.28318531;

  // --- сборка рыб: нос смотрит по +Z, длина тела около 1
  const body = (b, pr, h, w, col, o) => b.lathe(pr, { dir: Z, scale: [h, 1, w], col, seg: 12, ...o }); // h — высота, w — ширина
  function put(b, R, at, make) { const q = new Builder(); make(q); for (let i = 0; i < q.p.length; i += 3) { b.p.push(...V.add(M3.v(R, q.p.slice(i, i + 3)), at)); b.n.push(...M3.v(R, q.n.slice(i, i + 3))); } b.c.push(...q.c); return b; }
  const sides = (b, f) => { for (const s of [1, -1]) f(s); return b; };
  const flat = s => [0, 1, 0, s, 0, 0, 0, 0, 1]; // плавник лёг набок: его высота уходит в сторону s
  const eyes = (b, x, y, z, r, lamp) => sides(b, s => { b.ball(r, { at: [x * s, y, z], col: [0.9, 0.88, 0.75], glow: lamp ? 0.6 : 0, seg: 8, st: 5 }); b.ball(r * 0.66, { at: [(x + r * 0.55) * s, y, z + r * 0.25], col: [0.01, 0.01, 0.015], seg: 7, st: 4 }); });
  // раскраска: тёмная спина, светлое брюхо и узор
  function paint(b, from, back, belly, mark, kind) {
    for (let i = from; i < b.p.length / 3; i++) {
      const x = b.p[i * 3], y = b.p[i * 3 + 1], z = b.p[i * 3 + 2], n = b.n[i * 3 + 1]; let c = V.lerp(belly, back, smooth(-0.45, 0.35, n));
      const k = kind === 1 ? smooth(0.2, 0.5, Math.sin(z * 19)) : kind === 2 ? smooth(0.1, 0.2, gn(x * 9 + 3, y * 9, z * 9)) : kind === 3 ? smooth(0.05, 0.02, Math.abs(y - 0.02)) : kind === 4 ? smooth(-0.05, -0.2, z) : 0; c = V.lerp(c, mark, k); b.c.splice(i * 4, 3, ...c);
    }
  }
  // mode: 0 хвост вбок, 1 взмах крыльев, 2 пульс купола, 3 птица, 4 хвост вверх-вниз, 5 змея
  // n — сколько в стае, size — длина, v — скорость, lvl — высота в толще воды 0..1, amp, hz, need — нужная глубина, life — с какой ступени жизни
  const FISH = [
    { name: 'серебрянка', mode: 0, n: 24, size: 0.38, v: 1.5, lvl: 0.55, amp: 0.16, hz: 11, need: 1.6, life: 1, spread: 2.4, make(b, c) { body(b, [[0, -0.42], [0.05, -0.36], [0.14, -0.1], [0.16, 0.12], [0.1, 0.36], [0, 0.48]], 1, 0.5, c[0]); paint(b, 0, c[0], [0.8, 0.85, 0.88], c[1], 3); b.fin([[-0.19, -0.6, -0.68, 0.004], [0, -0.36, -0.5, 0.012], [0.19, -0.6, -0.68, 0.004]], { col: c[1] }); b.fin([[0.1, 0.12, -0.08, 0.008], [0.25, -0.08, -0.14, 0.002]], { col: c[1] }); eyes(b, 0.055, 0.03, 0.34, 0.03); } },
    { name: 'лунник', mode: 0, n: 9, size: 0.6, v: 0.8, lvl: 0.45, amp: 0.1, hz: 6, need: 1.8, life: 1, spread: 2, make(b, c) { body(b, [[0, -0.36], [0.12, -0.32], [0.4, -0.05], [0.42, 0.1], [0.2, 0.36], [0, 0.46]], 1, 0.24, c[0], { seg: 16 }); paint(b, 0, c[0], c[0], c[2], 1); b.fin([[0.3, 0.1, -0.2, 0.012], [0.62, -0.2, -0.36, 0.006], [0.88, -0.55, -0.6, 0.002]], { col: c[1] }); b.fin([[-0.3, 0.1, -0.2, 0.012], [-0.6, -0.2, -0.36, 0.006], [-0.8, -0.52, -0.57, 0.002]], { col: c[1] }); b.fin([[-0.17, -0.52, -0.62, 0.004], [0, -0.3, -0.5, 0.012], [0.17, -0.52, -0.62, 0.004]], { col: c[1] }); eyes(b, 0.06, 0.08, 0.3, 0.04); } },
    { name: 'пузан', mode: 0, n: 4, size: 0.6, v: 0.45, lvl: 0.3, amp: 0.07, hz: 8, need: 1.6, life: 2, spread: 2.2, make(b, c) { b.ball(0.32, { dir: Z, scale: [0.95, 1.1, 1], col: c[0], seg: 16, st: 10 }); paint(b, 0, c[0], [0.82, 0.8, 0.7], c[1], 2); const r = new Rng(4); for (let i = 0; i < 34; i++) { const d = r.dir(); if (d[2] > 0.8) continue; b.lathe([[0.018, 0], [0, 0.09]], { at: V.mul(d, 0.31), dir: d, col: c[1], seg: 4 }); } b.fin([[-0.1, -0.44, -0.5, 0.005], [0, -0.3, -0.5, 0.015], [0.1, -0.44, -0.5, 0.005]], { col: c[1] }); sides(b, s => put(b, flat(s), [0.27 * s, 0, 0], q => q.fin([[0, 0.07, -0.05, 0.01], [0.2, 0.02, -0.12, 0.003]], { col: c[1] }))); eyes(b, 0.19, 0.12, 0.24, 0.07); } },
    { name: 'лентоус', mode: 5, n: 3, size: 1.7, v: 0.55, lvl: 0.12, amp: 0.16, hz: 4, need: 1.8, life: 2, spread: 3, make(b, c) { const P = [], q = []; for (let i = 0; i <= 14; i++) { const k = i / 14; P.push([0, 0, 0.5 - k]); q.push(0.008 + 0.05 * Math.sin(Math.min(1, k * 1.15 + 0.12) * 2.9)); } b.tube(P, q, { col: c[0], seg: 8 }); paint(b, 0, c[0], c[2], c[1], 1); const f = []; for (let i = 0; i <= 10; i++) f.push([0, 0.04 + 0.05 * Math.sin(i / 10 * 3), 0.32 - i * 0.08]); b.tube(f, f.map((_, i) => 0.012 * Math.sin((i + 0.5) / 11 * 3.1)), { col: c[1], glow: 0.7, seg: 4 }); eyes(b, 0.035, 0.03, 0.46, 0.018, true); } },
    { name: 'скат', mode: 1, n: 3, size: 1.7, v: 0.9, lvl: 0.35, amp: 0.5, hz: 2.4, need: 2.4, life: 2, spread: 4, make(b, c) { body(b, [[0, -0.34], [0.09, -0.26], [0.17, 0], [0.13, 0.24], [0, 0.34]], 0.42, 1, c[0]); const n0 = b.p.length / 3; sides(b, s => put(b, flat(s), [0, 0, 0], q => { q.fin([[0.05, 0.31, -0.24, 0.05], [0.25, 0.2, -0.2, 0.035], [0.5, -0.02, -0.18, 0.015], [0.72, -0.25, -0.28, 0.002]], { col: c[0] }); })); paint(b, 0, c[0], [0.75, 0.78, 0.8], c[1], 2); b.tube([[0, 0.01, -0.28], [0, 0.02, -0.6], [0, 0, -1]], [0.022, 0.012, 0.002], { col: c[1], seg: 5 }); eyes(b, 0.09, 0.06, 0.22, 0.026); if (n0) b.fin([[0.02, -0.2, -0.3, 0.01], [0.1, -0.3, -0.33, 0.002]], { col: c[1] }); } },
    { name: 'медуза', mode: 2, n: 7, size: 0.75, v: 0.16, lvl: 0.62, amp: 0.2, hz: 2.1, need: 2.2, life: 1, spread: 4.5, make(b, c) { b.lathe([[0.36, 0], [0.4, 0.06], [0.37, 0.2], [0.24, 0.34], [0, 0.4]], { col: c[2], glow: 0.35, seg: 18 }); b.lathe([[0.36, 0], [0.2, 0.12], [0, 0.16]], { col: c[1], glow: 0.6, seg: 14 }); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, l = 0.6 + (i % 3) * 0.25, x = Math.cos(a) * 0.33, z = Math.sin(a) * 0.33; b.tube([[x, 0.02, z], [x * 0.9, -l * 0.5, z * 0.9], [x * 0.7, -l, z * 0.7]], [0.014, 0.01, 0.002], { col: c[2], glow: 0.5, seg: 3 }); } for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; b.tube([[Math.cos(a) * 0.08, 0.1, Math.sin(a) * 0.08], [Math.cos(a) * 0.13, -0.25, Math.sin(a) * 0.13], [Math.cos(a) * 0.05, -0.55, Math.sin(a) * 0.05]], [0.04, 0.05, 0.01], { col: c[1], glow: 0.3, seg: 5 }); } } },
    { name: 'парусник', mode: 0, n: 3, size: 1.25, v: 2.4, lvl: 0.6, amp: 0.13, hz: 8, need: 2.6, life: 2, spread: 4, make(b, c) { body(b, [[0, -0.42], [0.04, -0.36], [0.11, -0.1], [0.125, 0.1], [0.07, 0.3], [0.018, 0.4], [0, 0.72]], 1, 0.62, c[0], { seg: 14 }); paint(b, 0, c[0], [0.8, 0.84, 0.86], c[1], 0); b.fin([[0.09, 0.24, -0.26, 0.012], [0.26, 0.14, -0.24, 0.007], [0.4, 0, -0.2, 0.002]], { col: c[1] }); b.fin([[-0.27, -0.62, -0.68, 0.003], [0, -0.36, -0.46, 0.014], [0.27, -0.62, -0.68, 0.003]], { col: c[1] }); sides(b, s => put(b, flat(s), [0.06 * s, -0.04, 0.14], q => q.fin([[0, 0.05, -0.04, 0.008], [0.24, -0.12, -0.16, 0.002]], { col: c[1] }))); eyes(b, 0.045, 0.03, 0.27, 0.024); } },
    { name: 'огонёк', mode: 0, n: 30, size: 0.22, v: 1, lvl: 0.25, amp: 0.16, hz: 13, need: 1.6, life: 1, spread: 1.7, make(b, c) { body(b, [[0, -0.4], [0.13, -0.1], [0.17, 0.12], [0, 0.44]], 1, 0.55, c[0], { seg: 8 }); paint(b, 0, c[0], c[2], c[1], 4); sides(b, s => b.tube([[0.07 * s, 0.03, 0.26], [0.1 * s, 0.03, 0], [0.03 * s, 0.02, -0.34]], [0.008, 0.026, 0.008], { col: c[2], glow: 1.5, seg: 4 })); b.fin([[-0.16, -0.58, -0.64, 0.004], [0, -0.34, -0.46, 0.015], [0.16, -0.58, -0.64, 0.004]], { col: c[1] }); eyes(b, 0.06, 0.04, 0.3, 0.036); } },
    { name: 'удильщик', mode: 0, n: 2, size: 0.85, v: 0.35, lvl: 0.06, amp: 0.1, hz: 4, need: 3, life: 3, spread: 5, make(b, c) { body(b, [[0, -0.4], [0.08, -0.34], [0.26, -0.05], [0.33, 0.18], [0.27, 0.36], [0.2, 0.33], [0, 0.18]], 0.95, 0.85, V.mul(c[0], 0.35), { seg: 14 }); paint(b, 0, V.mul(c[0], 0.35), V.mul(c[0], 0.18), c[1], 2); for (let i = 0; i < 9; i++) { const a = -0.4 - i / 8 * 2.35; b.lathe([[0.014, 0], [0, 0.1]], { at: [Math.cos(a) * 0.21, Math.sin(a) * 0.23, 0.34], dir: [0, 1, 0.5], col: [0.85, 0.85, 0.75], seg: 4 }); } b.tube([[0, 0.25, 0.14], [0, 0.5, 0.26], [0, 0.5, 0.5], [0, 0.4, 0.58]], [0.016, 0.012, 0.008, 0.008], { col: c[1], seg: 5 }); b.ball(0.06, { at: [0, 0.37, 0.6], col: c[2], glow: 2.6, seg: 10, st: 7 }); b.fin([[-0.17, -0.5, -0.56, 0.005], [0, -0.32, -0.46, 0.02], [0.17, -0.5, -0.56, 0.005]], { col: c[1] }); eyes(b, 0.17, 0.17, 0.25, 0.035, true); } },
    { name: 'панцирник', mode: 1, n: 1, size: 1.3, v: 0.5, lvl: 0.5, amp: 0.45, hz: 2.6, need: 2, life: 3, spread: 1, make(b, c) { b.lathe([[0.3, -0.03], [0.31, 0.02], [0.24, 0.11], [0.1, 0.17], [0, 0.18]], { scale: [0.88, 1, 1.15], col: c[0], seg: 9, flat: true }); b.lathe([[0.3, -0.03], [0.2, -0.08], [0, -0.09]], { scale: [0.88, 1, 1.15], col: [0.72, 0.66, 0.45], seg: 9 }); b.tube([[0, 0, 0.26], [0, 0.03, 0.4], [0, 0.05, 0.5]], [0.06, 0.07, 0.045], { col: c[1], seg: 8 }); b.ball(0.07, { at: [0, 0.055, 0.5], col: c[1], seg: 9, st: 6 }); eyes(b, 0.05, 0.08, 0.53, 0.016); sides(b, s => { put(b, flat(s), [0.2 * s, -0.02, 0.18], q => q.fin([[0, 0.09, -0.06, 0.02], [0.24, 0.05, -0.08, 0.014], [0.5, -0.16, -0.21, 0.003]], { col: c[1] })); put(b, flat(s), [0.18 * s, -0.02, -0.25], q => q.fin([[0, 0.05, -0.05, 0.016], [0.2, -0.1, -0.17, 0.003]], { col: c[1] })); }); } },
    { name: 'левиафан', mode: 4, n: 1, size: 6.5, v: 1, lvl: 0.5, amp: 0.2, hz: 1.1, need: 5, life: 2, spread: 0, make(b, c) { body(b, [[0, -0.46], [0.02, -0.42], [0.05, -0.28], [0.1, -0.06], [0.125, 0.14], [0.115, 0.3], [0.07, 0.43], [0, 0.49]], 0.95, 1, c[0], { seg: 22 }); paint(b, 0, V.mul(c[0], 0.6), [0.62, 0.68, 0.72], c[2], 0); for (let i = 0; i < 9; i++) sides(b, s => b.ball(0.007 + 0.003 * (i % 3), { at: [0.108 * s * Math.sin(0.9 + i * 0.16), 0.03, 0.34 - i * 0.075], col: c[2], glow: 2, seg: 6, st: 4 })); sides(b, s => { put(b, flat(s), [0.09 * s, -0.05, 0.2], q => q.fin([[0, 0.05, -0.05, 0.012], [0.13, 0, -0.08, 0.008], [0.27, -0.13, -0.16, 0.002]], { col: c[0] })); put(b, flat(s), [0, 0, -0.4], q => q.fin([[0, 0.03, -0.06, 0.01], [0.1, -0.02, -0.09, 0.006], [0.19, -0.1, -0.13, 0.002]], { col: c[0] })); }); b.fin([[0.09, 0, -0.1, 0.01], [0.15, -0.08, -0.12, 0.002]], { col: c[0] }); eyes(b, 0.095, -0.005, 0.37, 0.011); } }
  ];
  function shoalSpecies(seed, life, sky, folk) {
    if (sky) return KS.Birds.flock(seed, life, folk); if (life < 1) return []; const r = new Rng(hash(seed, 30)), all = FISH;
    const list = all.filter(s => s.life <= life), must = list.filter(s => ['серебрянка', 'медуза', 'левиафан'].includes(s.name)), rest = list.filter(s => !must.includes(s));
    while (rest.length > [0, 1, 5, 8][life]) rest.splice(r.int(rest.length), 1);
    return [...must, ...rest].map(s => { const h = new Rng(hash(seed, 700 + all.indexOf(s))), a = h.next(), d = h.range(0.12, 0.5); return { ...s, col: [hsl(a, h.range(0.55, 0.85), h.range(0.42, 0.6)), hsl(a + d, 0.8, h.range(0.45, 0.62)), hsl(a + d * 1.6 + 0.2, 0.85, 0.66)], seed: h.int(1e9) }; });
  }

  // Стаи планеты. env: { R, ground(d), sea() } — высота дна и радиус моря
  // Дальше s.far стаю не видно: к этой границе размер плавно сходит в ноль, поэтому никто не возникает рывком. В небе видно дальше, чем в воде
  const reach = (s, sky) => sky ? clamp(s.size * 200, 42, 190) : s.size > 5 ? 84 : clamp(56 + s.size * 6, 58, 72); // в воде рыба уходит в ноль там, где её уже закрыла муть
  const TIGHT = [[1, 1], [0.7, 1], [0.5, 1], [0.35, 0.8], [0.22, 0.6], [0.12, 0.4]]; // круги стаи от полного до самого тесного: доля радиуса и доля разброса
  const CLEAR = [0, 0, 0, 0]; // сверху дымку воздуха уже дала поверхность моря
  class Shoals {
    constructor(seed, life, env, sky) {
      this.env = env; this.sky = sky; this.species = shoalSpecies(seed, life, sky, env.folk); const N = this.N = sky ? 420 : 3000, small = this.species.filter(s => s.size < 5), big = this.species.find(s => s.size >= 5); this.home = []; if (!small.length) return;
      for (let i = 0; i < N; i++) { const y = 1 - (i + 0.5) * 2 / N, a = i * 2.39996323, q = Math.sqrt(1 - y * y), h = hv(i, (seed & 0xffff) + (sky ? 7001 : 5003)); this.home.push({ d: V.norm([Math.cos(a) * q + (h[0] - 0.5) * 0.1, y + (h[1] - 0.5) * 0.1, Math.sin(a) * q + (h[2] - 0.5) * 0.1]), s: big && i % 23 === 5 ? big : small[Math.floor(h[1] * 0.999 * small.length)], h, i }); }
      this.max = {}; for (const s of this.species) { s.far = reach(s, sky); s.max = s.n * Math.min(110, this.home.filter(o => o.s === s).length + 1); s.buf = [0, 1].map(() => new Float32Array(s.max * 4)); s.count = 0; }
    }
    // где центр стаи в момент t: круги вокруг дома и медленное покачивание
    center(o, t) {
      const s = o.s, r0 = this.girth(o), f = o.fit, r = f ? r0 * f.k : r0, a = o.h[1] * 40 + (f ? f.ph + t * f.w : t * this.pace(o, r0)); if (!o.x) { o.x = V.anyTangent(o.d); o.z = V.cross(o.d, o.x); }
      return V.add(V.mul(o.x, Math.cos(a) * r + Math.sin(a * 2.3) * r * 0.25 + (f ? f.x : 0)), V.mul(o.z, Math.sin(a) * r + (f ? f.z : 0)));
    }
    girth(o) { return (3 + 6 * o.h[0]) * (o.s.size > 5 ? 2.2 : 1); }
    pace(o, r) { return o.s.v / Math.max(1, r) * (o.h[2] > 0.5 ? 1 : -1); }
    // Круг стаи должен целиком лежать в воде: иначе рыбы уходят в берег и выныривают из него с другой стороны.
    // Ищется самый широкий круг у дома или рядом, где глубины хватает всем; k — доля полного круга, q — насколько стая сбилась. Нет такого — стаи здесь нет
    room(o, t) {
      const { env } = this, R = env.R, s = o.s, sea = env.sea(), r0 = this.girth(o), deep = (x, z) => sea - env.ground(V.norm(V.add(V.mul(o.d, R), V.add(V.mul(o.x, x), V.mul(o.z, z))))); if (!o.x) { o.x = V.anyTangent(o.d); o.z = V.cross(o.d, o.x); }
      const fits = (cx, cz, k, q) => { const m = s.spread * 0.5 * q + s.size * 0.75, a = r0 * k * 1.25 + m, b = r0 * k + m, n = a > 5 ? 16 : 10; for (const l of a > 5 ? [1, 0.66, 0.33] : [1, 0.5]) for (let i = 0; i < n; i++) { const e = (i + l) / n * TAU; if (deep(cx + Math.cos(e) * a * l, cz + Math.sin(e) * b * l) < s.need) return false; } return true; };
      const best = (cx, cz) => { if (deep(cx, cz) >= s.need) for (const [k, q] of TIGHT) if (fits(cx, cz, k, q)) return { k, q, x: cx, z: cz }; return null; };
      let f = best(0, 0); if (!f || f.k < 0.3) { const L = []; for (const l of [3.5, 7]) for (let i = 0; i < 8; i++) { const x = Math.cos(i * 0.785 + l) * l, z = Math.sin(i * 0.785 + l) * l; L.push([deep(x, z), x, z]); } L.sort((p, q) => q[0] - p[0]); for (const [d, x, z] of L.slice(0, 3)) { if (d < s.need) break; const g = best(x, z); if (g && (!f || g.k > f.k)) f = g; } }
      o.map = env.map && env.map(); o.sea = Math.round(sea * 4); if (!f) { o.goal = null; if (!o.fit) o.fit = null; return; }
      const w = this.pace(o, r0 * f.k), F = o.fit; o.goal = f; if (!F) o.fit = { ...f, w, ph: 0 }; else { F.ph += t * (F.w - w); F.w = w; } // круг сменился — место на нём прежнее
    }
    // где сейчас крупные рыбы: считается до косяков и для всех рядом, даже за спиной, иначе косяк дёргался бы, когда хищник входит в кадр
    hunters(t, eye, sea) {
      const R = this.env.R, L = []; for (const o of this.giants || (this.giants = this.home.filter(o => o.s.size >= 5))) { if (V.dist(V.mul(o.d, R - 3), eye) > o.s.far + 44) continue; if (o.goal === undefined) this.room(o, t); if (!o.fit) continue; const c = this.chase(o, t, this.center(o, t)); o.mv = V.lerp(o.mv || [0, 0, 0], o.was ? V.sub(c, o.was) : [0, 0, 0], 0.15); o.was = c; if (V.dot(o.mv, o.mv) > 1e-8) o.nose = o.mv; const d = V.norm(V.add(V.mul(o.d, R), c)), g = this.env.ground(d); if (sea - g > o.s.need * 0.7) L.push(V.mul(d, lerp(g + 1, sea - 1, clamp(o.s.lvl, 0, 1)))); } return L;
    }
    // Крупная рыба время от времени бросается к ближайшему косяку: круг её смещается к нему, пока под ней хватает глубины
    chase(o, t, c) {
      const R = this.env.R, u = t * 0.17 + o.h[0] * 30, k0 = Math.sin(u), want = smooth(0.25, 0.75, k0), n = Math.floor(u / TAU), dt = clamp(t - (o.ct || t), 0, 0.1), sea = this.env.sea(); o.ct = t; if (o.prey === undefined || k0 < 0 && o.preyT !== n) { o.preyT = n; o.prey = null; let bd = 26; for (const q of this.home) if (q.s.size < 3 && q.fit) { const d = V.dist(q.d, o.d) * R; if (d < bd) { bd = d; o.prey = q; } } }
      const O = V.mul(o.d, R), F = o.off || (o.off = [0, 0, 0]), deep = f => sea - this.env.ground(V.norm(V.add(O, V.add(c, f)))) > o.s.need; let to = [0, 0, 0]; if (o.prey && want && o.prey.fit) { const w = V.sub(V.sub(V.add(V.mul(o.prey.d, R), this.center(o.prey, t - 0.9)), O), c); for (const k of [want, want * 0.6, want * 0.3]) if (deep(V.mul(w, k))) { to = V.mul(w, k); break; } }
      const v = V.sub(to, F), l = V.len(v), m = 2.6 * dt; o.off = l > m ? V.mad(F, v, m / l) : to; if (!deep(o.off)) o.off = V.mul(F, 1 - 1.5 * dt); return V.add(c, o.off);
    }
    // разложить видимых рыб по буферам видов; ship — от чего шарахаться, fwd — куда смотрит камера (стаи за спиной не считаются)
    update(t, eye, ship, fwd) {
      const { env } = this, R = env.R, el = V.len(eye), low = R * 0.97, hor = this.sky ? Math.cos(Math.acos(Math.min(1, low / el)) + Math.acos(low / (R + 22)) + 14 / R) * el : 0, up = R + (this.sky ? 8 : -3), sea = env.sea(); for (const s of this.species) s.count = 0; if (!this.sky && !sea) return 0; let total = 0, jobs = 8; const map = env.map && env.map(), lvl = Math.round(sea * 4), ease = 1 - Math.exp(-clamp(Math.abs(t - (this.t || t)), 0, 1) * 0.7); this.t = t; const hunt = this.sky ? null : this.hunters(t, eye, sea), rocks = !this.sky && this.rocks && this.rocks.length ? this.rocks : null; this.frame = (this.frame || 0) + 1;
      for (const o of this.home) {
        const s = o.s, D = o.d; if (D[0] * eye[0] + D[1] * eye[1] + D[2] * eye[2] < hor) continue;
        const X = D[0] * up - eye[0], Y = D[1] * up - eye[1], Z0 = D[2] * up - eye[2], far = s.far + (s.size > 5 ? 32 : 22), q2 = X * X + Y * Y + Z0 * Z0; if (q2 > far * far) continue;
        // круг считается заранее, пока стая далеко или за спиной; если её уже видно — сразу, иначе она возникла бы на глазах
        if (!this.sky && (o.sea !== lvl || o.map !== map) && (o.goal === undefined && q2 < (far - 12) ** 2 || jobs-- > 0)) this.room(o, t);
        if (fwd && X * fwd[0] + Y * fwd[1] + Z0 * fwd[2] < -26) continue;
        if (!this.sky) { const F = o.fit, g = o.goal; if (!F || !g) { if (!g) o.fit = null; continue; } if (F.k !== g.k || F.q !== g.q || F.x !== g.x || F.z !== g.z) for (const n of ['k', 'q', 'x', 'z']) F[n] = Math.abs(F[n] - g[n]) < 1e-3 ? g[n] : lerp(F[n], g[n], ease); }
        const q = this.sky ? 1 : o.fit.q, fish = !this.sky && s.size >= 5, c = fish ? o.was && o.ct === t ? o.was : this.chase(o, t, this.center(o, t)) : this.center(o, t), mv = fish ? o.mv || [0, 0, 0] : V.sub(this.center(o, t + 0.12), c), wob = Math.sin(t * 0.13 + o.h[0] * 30) * 0.16, nose = fish ? o.nose || V.sub(this.center(o, t + 0.12), this.center(o, t)) : mv;
        let foes = null, stones = null; if (!this.sky && s.size < 3 && (hunt.length || rocks)) { const O = V.add(V.mul(o.d, R), c); for (const q of hunt) if (V.dist(q, O) < 9 + s.spread) (foes || (foes = [])).push(q); if (rocks) { let e = o.near; if (!e || --e.left < 0 || V.dist(e.at, O) > 2) e = o.near = { at: O, left: 40 + o.i % 20, L: rocks.filter(q => V.dist(q, O) < q[3] + 4 + s.spread) }; if (e.L.length) stones = e.L; } }
        for (let k = 0; k < s.n && s.count < s.max; k++) {
          const h = hv(o.i * 64 + k, s.seed & 0xffff), b = t * (0.35 + h[0] * 0.3) + h[1] * 20, off = [(h[0] - 0.5) * s.spread * q + Math.sin(b) * 0.22 * s.size, (h[2] - 0.5) * s.spread * q + Math.cos(b * 0.8) * 0.22 * s.size];
          const flat = V.add(V.add(V.mul(o.d, R), c), V.add(V.mul(o.x, off[0]), V.mul(o.z, off[1]))), d = V.norm(flat), gr = env.ground(d); let r, sc = s.size * (this.sky ? 1 : s.size < 5 ? 1.3 : 1) * (0.75 + h[1] * 0.5);
          if (this.sky) { const base = Math.max(gr, sea || 0); if (s.lvl[0] < 3 && gr < (sea || 0) + 0.2) continue; r = base + lerp(s.lvl[0], s.lvl[1], o.h[2]) + (h[1] - 0.5) * s.spread * 0.4 + Math.sin(b * 1.7) * 0.2; }
          else { const dep = sea - gr; if (dep < s.need * 0.7) continue; sc *= smooth(s.need * 0.7, s.need, dep); const lo = gr + 0.22 + sc * 0.2, hi = sea - 0.3 - sc * 0.22; r = clamp(lerp(lo, hi, clamp(s.lvl + wob + (o.h[1] - 0.5) * 0.5, 0.03, 0.97)) + (h[1] - 0.5) * s.spread * 0.55, lo, Math.max(lo, hi)); }
          let p = V.mul(d, r), f = V.tangent(V.add(fish ? V.mul(V.norm(nose), 0.2) : mv, V.mul(o.x, Math.cos(b) * 0.01)), d); 
          if (foes || stones) { // от хищника косяк шарахается, камни обтекает; из воды при этом никто не выходит
            let hit = false; for (const at of foes || []) { const v = V.sub(p, at), l = V.len(v); if (l >= 7) continue; const n = V.mul(v, 1 / (l || 1)), k = 1 - l / 7; p = V.mad(p, n, k * 4.5); f = V.tangent(V.lerp(f, n, Math.min(1, k * 1.4)), d); hit = true; this.fled = t; }
            for (const at of stones || []) { const v = V.sub(p, at), l = V.len(v), m = at[3] + 0.3; if (l < m) { p = V.mad(at, v, m / (l || 1)); hit = true; } } if (hit) { const y = V.len(p), g2 = env.ground(V.mul(p, 1 / y)); if (sea - g2 < s.need * 0.6) p = V.mul(d, r); else p = V.mul(p, clamp(y, g2 + 0.2, sea - 0.2) / y); }
          }
          if (ship) for (const at of fish ? [ship, eye] : [ship]) { /* громадина обходит и корабль, и камеру за ним */ const q = V.sub(p, at), l = V.len(q), far = fish ? 10 : s.size > 3 ? 5.5 : 3.4; if (l < far) { let k2 = (1 - l / far); if (!this.sky) for (let i = 0; i < 3 && sea - env.ground(V.norm(V.mad(p, V.mul(q, 1 / (l || 1)), k2 * far * 0.7))) < s.need * 0.7; i++) k2 *= 0.45; /* не в берег */ p = V.mad(p, V.mul(q, 1 / (l || 1)), k2 * far * 0.7); f = V.tangent(V.lerp(f, V.mul(q, 1 / (l || 1)), Math.min(1, k2 * 1.6)), d); const pr = V.len(p); if (!this.sky) p = V.mul(p, clamp(pr, gr + 0.2, sea - 0.2) / pr); } }
          if (this.sky) sc *= 1 - smooth(s.far * 0.68, s.far, V.dist(p, eye)); else if (V.dist(p, eye) > s.far) continue; if (sc < 0.004) continue; // рыбы вдали не мельчают, а тают: это делает шейдер
          const j = s.count++ * 4; s.buf[0][j] = p[0]; s.buf[0][j + 1] = p[1]; s.buf[0][j + 2] = p[2]; s.buf[0][j + 3] = sc; s.buf[1][j] = f[0]; s.buf[1][j + 1] = f[1]; s.buf[1][j + 2] = f[2]; s.buf[1][j + 3] = t % 600 * s.hz * (0.9 + h[2] * 0.2) + h[0] * 6.28; total++;
        }
      }
      return total;
    }
    build(s) { const b = new Builder(); s.make(b, s.col); s.mesh = KS.G.mesh(b.attrs(), null, { inst: [['iP', 4, s.max], ['iF', 4, s.max]] }); }
    // модели готовятся заранее, по одной за раз, чтобы погружение не дёргалось
    step() { const s = this.max && this.species.find(q => !q.mesh); if (!s) return false; this.build(s); return true; }
    // top — смотрим сквозь поверхность моря сверху; mark — перед морем пометить, где их вообще видно
    draw(cam, ctx, top, mark) {
      const { R } = KS; for (const s of this.species) { if (!s.count) continue; if (!s.mesh) this.build(s);
        R.add(mark ? 'fishmark' : top ? 'fishtop' : 'fish', s.mesh, { ...R.lit(cam), ...ctx, uMode: s.mode, uAmp: s.amp, uFar: this.sky ? 0 : s.far, ...(top ? { uAir: CLEAR } : null) }, top && !mark ? 'alpha' : 'off', mark ? 'ts' : top ? 'twm' : 'tw', s.count, s.buf.map(q => q.subarray(0, s.count * 4))); }
    }
    free() { for (const s of this.species) if (s.mesh) { s.mesh.free(); s.mesh = null; } }
  }

  // --- кораллы и водоросли. Высота модели около 1, цвет даёт экземпляр
  const W = [0.92, 0.92, 0.92], DIMC = [0.5, 0.5, 0.5];
  const CORAL = [
    { name: 'олений рог', sway: 0, size: 1.3, make(b, r) { const grow = (p, d, l, w, k) => { const e = V.mad(p, d, l), m = V.mad(V.lerp(p, e, 0.5), r.dir(), l * 0.1); b.tube([p, m, e], [w, w * 0.85, w * 0.7], { col: V.lerp(DIMC, W, 1 - k / 3), seg: 5 }); if (!k) { b.ball(w * 0.95, { at: e, col: W, glow: 0.55, seg: 6, st: 4 }); return; } const n = k > 1 ? 3 : 2; for (let i = 0; i < n; i++) grow(e, V.norm(V.add(V.mad(d, r.dir(), 0.75), [0, 0.28, 0])), l * 0.74, w * 0.72, k - 1); }; for (let i = 0; i < 3; i++) { const a = i * 2.1; grow([0, -0.1, 0], V.norm([Math.cos(a) * 0.6, 1, Math.sin(a) * 0.6]), 0.36, 0.065, 2); } } },
    { name: 'мозговик', sway: 0, size: 1, make(b, r) { const at = b.p.length; b.ball(0.55, { at: [0, 0.18, 0], scale: [1, 0.78, 1], col: W, seg: 26, st: 16 }); for (let i = at; i < b.p.length; i += 3) { const n = V.norm([b.p[i], b.p[i + 1], b.p[i + 2]]), k = Math.sin(gn(n[0] * 3.2 + 5, n[1] * 3.2, n[2] * 3.2) * 24), q = 1 + 0.055 * k; b.p[i] *= q; b.p[i + 1] *= q; b.p[i + 2] *= q; const c = 0.6 + 0.4 * smooth(-0.7, 0.6, k), j = i / 3 * 4; b.c[j] *= c; b.c[j + 1] *= c; b.c[j + 2] *= c; } } },
    { name: 'веер', sway: 0.35, size: 1.7, make(b, r) { const rec = (x, y, a, l, w, k) => { const e = [x + Math.sin(a) * l, y + Math.cos(a) * l]; b.tube([[x, y, 0], [e[0], e[1], r.range(-0.03, 0.03)]], [w, w * 0.75], { col: k > 3 ? DIMC : W, glow: k < 2 ? 0.2 : 0, seg: 4 }); if (k) for (const s of [-1, 1]) rec(e[0], e[1], a + s * r.range(0.2, 0.42), l * r.range(0.72, 0.86), w * 0.72, k - 1); }; rec(0, -0.1, 0, 0.27, 0.05, 5); } },
    { name: 'трубчатая губка', sway: 0, size: 1.2, make(b, r) { for (let i = 0; i < 6; i++) { const a = i * 2.4, l = i ? r.range(0.12, 0.3) : 0, h = r.range(0.45, 1), w = r.range(0.09, 0.15); b.lathe([[w * 0.7, -0.1], [w, h * 0.5], [w * 1.12, h], [w * 0.92, h + 0.02], [w * 0.7, h - 0.12], [0, h * 0.4]], { at: [Math.cos(a) * l, 0, Math.sin(a) * l], dir: [Math.cos(a) * l * 0.8, 1, Math.sin(a) * l * 0.8], col: W, seg: 11 }); b.lathe([[w * 0.85, h - 0.08], [0, h - 0.18]], { at: [Math.cos(a) * l, 0, Math.sin(a) * l], dir: [Math.cos(a) * l * 0.8, 1, Math.sin(a) * l * 0.8], col: W, glow: 0.8, seg: 9 }); } } },
    { name: 'столовый', sway: 0, size: 1.5, make(b, r) { b.tube([[0, -0.15, 0], [0.03, 0.3, 0], [0, 0.6, 0.02]], [0.13, 0.08, 0.1], { col: DIMC, seg: 8 }); for (let i = 0; i < 3; i++) { const q = 0.72 - i * 0.16, a = i * 2.2, x = i ? Math.cos(a) * 0.28 : 0, z = i ? Math.sin(a) * 0.28 : 0; b.lathe([[0.05, 0], [q * 0.8, 0.05], [q, 0.11], [q * 0.95, 0.14], [q * 0.4, 0.09], [0, 0.1]], { at: [x, 0.6 - i * 0.22, z], dir: [r.range(-0.12, 0.12), 1, r.range(-0.12, 0.12)], col: V.lerp(W, DIMC, i * 0.25), seg: 18 }); for (let j = 0; j < 14; j++) { const c = r.next() * TAU, l = Math.sqrt(r.next()) * q * 0.88; b.ball(0.035, { at: [x + Math.cos(c) * l, 0.72 - i * 0.22, z + Math.sin(c) * l], col: W, glow: 0.3, seg: 5, st: 3 }); } } } },
    { name: 'актиния', sway: 1, size: 0.75, make(b, r) { b.lathe([[0.26, -0.1], [0.22, 0.2], [0.3, 0.34], [0, 0.32]], { col: DIMC, seg: 14 }); for (let i = 0; i < 34; i++) { const a = i * 2.39996, l = Math.sqrt((i + 1) / 34), x = Math.cos(a), z = Math.sin(a), h = r.range(0.45, 0.65); b.tube([[x * l * 0.26, 0.3, z * l * 0.26], [x * l * 0.4, 0.3 + h * 0.55, z * l * 0.4], [x * l * 0.52, 0.3 + h, z * l * 0.52]], [0.032, 0.028, 0.018], { col: W, seg: 4 }); b.ball(0.036, { at: [x * l * 0.52, 0.3 + h, z * l * 0.52], col: W, glow: 1.1, seg: 5, st: 4 }); } } },
    { name: 'светоросль', sway: 0.7, size: 1.4, make(b, r) { for (let i = 0; i < 6; i++) { const a = i * 1.9, x = Math.cos(a), z = Math.sin(a), h = r.range(0.6, 1.25), q = r.range(0.12, 0.42); b.tube([[x * 0.05, -0.1, z * 0.05], [x * q * 0.5, h * 0.5, z * q * 0.5], [x * q, h, z * q]], [0.022, 0.017, 0.013], { col: DIMC, seg: 4 }); b.lathe([[0, -0.03], [0.08, 0.04], [0.085, 0.12], [0.04, 0.2], [0, 0.22]], { at: [x * q, h, z * q], col: W, glow: 1.5, seg: 9 }); } } },
    { name: 'спираль', sway: 0.25, size: 1.4, make(b, r) { for (let j = 0; j < 2; j++) { const p = [], q = [], s = j ? 0.62 : 1; for (let i = 0; i <= 34; i++) { const k = i / 34, a = k * 15 + j * 2; p.push([Math.cos(a) * 0.3 * (1 - k * 0.6) * s + j * 0.42, k * 1.15 * s - 0.08, Math.sin(a) * 0.3 * (1 - k * 0.6) * s]); q.push(0.055 * (1 - k * 0.72) * s); } b.tube(p, q, { col: W, glow: 0.12, seg: 6 }); } } },
    { name: 'ламинария', sway: 1.5, size: 1, tall: true, make(b, r) { for (let j = 0; j < 3; j++) { const a = j * 2.1, x = Math.cos(a) * 0.09, z = Math.sin(a) * 0.09, h = [1, 0.8, 0.62][j], P = k => [x * (1 + k), h * k - 0.03, z * (1 + k)]; b.tube([0, 0.25, 0.5, 0.75, 1].map(P), [0.012, 0.01, 0.009, 0.007, 0.004], { col: DIMC, seg: 4 }); for (let i = 1; i < 11; i++) { const k = i / 11, c = i * 2.4 + j, p = P(k), l = 0.19 * (1.15 - k * 0.5), dx = Math.cos(c), dz = Math.sin(c), e = [p[0] + dx * l, p[1] + 0.07, p[2] + dz * l], m = V.lerp(p, e, 0.45), s = [-dz * 0.03, 0, dx * 0.03]; for (const t of [[p, V.add(m, s), e], [p, V.sub(m, s), e]]) for (const v of t) { b.p.push(...v); b.n.push(dx * 0.3, 0.9, dz * 0.3); b.c.push(...W, 0); } b.ball(0.012, { at: p, col: W, glow: 0.25, seg: 4, st: 3 }); } } } },
    { name: 'морская трава', sway: 1.1, size: 0.6, grass: true, make(b, r) { for (let i = 0; i < 13; i++) { const a = i * 2.4, l = Math.sqrt(i / 13) * 0.5, x = Math.cos(a) * l, z = Math.sin(a) * l, h = r.range(0.55, 1.1), c = a * 1.7, w = 0.035, sx = Math.cos(c) * w, sz = Math.sin(c) * w, P = [[x - sx, -0.05, z - sz], [x + sx, -0.05, z + sz], [x * 1.2 + sx * 0.8, h * 0.6, z * 1.2 + sz * 0.8], [x * 1.2 - sx * 0.8, h * 0.6, z * 1.2 - sz * 0.8], [x * 1.5, h, z * 1.5]]; for (const k of [0, 1, 2, 0, 2, 3, 3, 2, 4]) { b.p.push(...P[k]); b.n.push(x * 0.4, 0.9, z * 0.4); const q = 0.45 + 0.6 * P[k][1] / h; b.c.push(q, q, q, 0); } } } },
    { name: 'камень', sway: 0, size: 1.5, rock: true, make(b, r) { for (let i = 0; i < 3; i++) b.lathe([[0, -0.5], [0.5, -0.3], [0.62, 0.1], [0.4, 0.45], [0, 0.55]].map(p => [p[0] * r.range(0.7, 1.2), p[1] * r.range(0.8, 1.2)]), { at: [i * r.range(-0.4, 0.4), 0, i * r.range(-0.4, 0.4)], dir: [r.range(-0.4, 0.4), 1, r.range(-0.4, 0.4)], scale: V.mul([1, 1, 1], i ? 0.6 : 1), col: W, seg: 7, flat: true }); } }
  ];
  const FAR = 66, TOP = 84, SPAN = 96, POINTS = 90000, CAP = 3000, NEAR = 24; // дальше FAR всё закрывает муть, а сверху сквозь воду видно на TOP; список собран с запасом, на SPAN
  class Reef {
    constructor(seed, srf, env, life) {
      this.seed = seed; this.env = env; this.life = life; const r = new Rng(hash(seed, 33)), hue = r.next(); this.at = null;
      this.pal = [hsl(hue, 0.85, 0.6), hsl(hue + r.range(0.25, 0.45), 0.85, 0.58), hsl(hue + r.range(0.55, 0.75), 0.8, 0.62), hsl(0.95 + r.range(-0.06, 0.09), 0.85, 0.62)]; this.rock = V.lerp(srf.rockB, srf.rockA, 0.4); this.weed = V.lerp(srf.vegA, hsl(0.2 + r.range(-0.08, 0.12), 0.7, 0.42), 0.6);
      const pool = CORAL.filter(c => !c.tall && !c.rock && !c.grass); while (pool.length > [0, 4, 6, 8][life]) pool.splice(r.int(pool.length), 1);
      this.kinds = [...(life ? [...pool, CORAL.find(c => c.tall), CORAL.find(c => c.grass)] : []), CORAL.find(c => c.rock)].map(c => ({ c, n: 0, buf: [0, 1, 2].map(() => new Float32Array(CAP * 4)), out: [0, 1, 2].map(() => new Float32Array(CAP * 4)), mesh: null, thin: null, away: [0, 1, 2].map(() => new Float32Array(CAP * 4)), next: [0, 1, 2].map(() => new Float32Array(CAP * 4)), m: 0 }));
    }
    // Пересобрать список вокруг камеры. Точки — золотая спираль по сфере, поэтому швов и повторов нет
    // Новый список собирается порциями в запасные массивы, а потом они меняются местами с рабочими
    refresh(d, stamp, now, step = 5) {
      if (this.stamp !== stamp) { this.at = this.job = null; this.stamp = stamp; }
      if (!this.job) { if (this.at && V.dist(this.at, d) * this.env.R < step) return; this.job = this.gather(d); this.goal = d; }
      const lag = this.at ? V.dist(this.at, d) * this.env.R : 36, end = performance.now() + 1.2 * clamp(lag / 12, 1, 3); /* отстал от корабля — наверстывает */ while (!this.job.next().done) if (!now && performance.now() > end) return;
      this.job = null; this.at = this.goal; for (const k of this.kinds) { [k.buf, k.next] = [k.next, k.buf]; k.n = k.m; }
      { const k = this.kinds.find(k => k.c.rock); this.stones = []; for (let i = 0; i < k.n && this.stones.length < 160; i++) { const o = i * 4, z = k.buf[0][o + 3]; if (z > 0.7) this.stones.push([k.buf[0][o], k.buf[0][o + 1], k.buf[0][o + 2], z * 0.62]); } } // крупные камни: косяк их обходит
    }
    *gather(d) {
      const { env } = this, R = env.R; for (const k of this.kinds) k.m = 0; const sea = env.sea(); if (!sea) return;
      const lawn = this.kinds.find(k => k.c.grass), live = this.kinds.filter(k => !k.c.rock && !k.c.tall && !k.c.grass), tall = this.kinds.find(k => k.c.tall), rock = this.kinds.find(k => k.c.rock), n = POINTS, lim = SPAN / R, l2 = lim * lim, i0 = clamp(Math.floor((1 - d[1] - lim) * n / 2), 0, n), i1 = clamp(Math.ceil((1 - d[1] + lim) * n / 2), 0, n), S = (this.seed & 0xffff) + 9001;
      for (let id = i0; id < i1; id++) {
        if (!(id & 127)) yield; const y = 1 - (id + 0.5) * 2 / n, a = (Math.imul(id, 2654435769 | 0) >>> 0) * TAU / 4294967296, q = Math.sqrt(1 - y * y), x = Math.cos(a) * q, z = Math.sin(a) * q, dx = x - d[0], dy = y - d[1], dz = z - d[2]; if (dx * dx + dy * dy + dz * dz > l2) continue;
        const h = hv(id, S), j = 1.7 / R, p = V.norm([x + (h[0] - 0.5) * j, y + (h[1] - 0.5) * j, z + (h[2] - 0.5) * j]), h2 = hv(id, S + 1); if (!live.length && h2[0] >= 0.07) continue; const zone = gn(p[0] * 11 + 3, p[1] * 11, p[2] * 11), g = env.ground(p), dep = sea - g; if (dep < 0.7) continue;
        let k = null, sc = 1, col;
        if (h2[0] < 0.07) { k = rock; sc = 0.3 + h2[1] * h2[1] * 1.3; col = V.mul(this.rock, 0.7 + h2[2] * 0.5); }
        else if (tall && gn(p[0] * 17, p[1] * 17 + 8, p[2] * 17) > 0.16 && dep > 1.8) { if (h2[0] < 0.42) continue; k = tall; sc = Math.min(dep * (0.55 + 0.35 * h2[1]), 5.5); col = V.mul(this.weed, 0.7 + 0.6 * h2[2]); }
        else { if (h2[0] > 0.66 + zone * 1.6) { if (gn(p[0] * 23, p[1] * 23, p[2] * 23 + 4) < -0.12) continue; k = lawn; sc = 0.45 + h2[1] * 0.6; col = V.mul(this.weed, 0.8 + 0.7 * h2[2]); } else { k = live[Math.floor(clamp(zone * 1.6 + 0.5 + (h2[1] - 0.5) * 0.7, 0, 0.999) * live.length)]; sc = (0.55 + h2[2] * h2[2] * 1.35) * k.c.size; sc = Math.min(sc, dep * 0.6); col = V.mul(this.pal[Math.floor(h[2] * 3.999)], 0.75 + 0.5 * h2[1]); } }
        if (k.m >= CAP || dep < env.deep && !(k.c.rock || k.c.tall || k.c.grass)) continue; /* в реках кораллов нет */ const o = k.m++ * 4; k.next[0].set([p[0] * g, p[1] * g, p[2] * g, sc], o); k.next[1].set([h[0] * TAU, h[1], (h2[1] - 0.5) * 0.35, (h2[2] - 0.5) * 0.35], o); k.next[2].set([col[0], col[1], col[2], 0], o);
      }
    }
    // у каждого вида две сетки: подробная вблизи и простая дальше NEAR
    build(k, thin) { const b = new Builder(thin ? 0.42 : 1); k.c.make(b, new Rng(hash(this.seed, 800 + CORAL.indexOf(k.c)))); k[thin ? 'thin' : 'mesh'] = KS.G.mesh(b.attrs(), null, { inst: [['iP', 4, CAP], ['iS', 4, CAP], ['iT', 4, CAP]] }); }
    step() { const k = this.kinds.find(q => !q.mesh || !q.thin); if (!k) return false; this.build(k, !!k.mesh); return true; }
    draw(cam, ctx, dir, top, mark) {
      const { R } = KS, e = cam.eye, F = cam.fwd, deep = top ? (ctx.uSeaR - 15) ** 2 : 0, near = (top ? 16 : NEAR) ** 2; if (!top || mark) this.refresh(dir, ctx.stamp, !this.at && !top, top ? 10 : 5);
      // видно не дальше, чем достаёт список; граница отступает сразу, а возвращается плавно — новое не выскакивает
      if (!top || mark) { const off = this.at ? V.dist(this.at, dir) * this.env.R : 0, goal = Math.min(top ? TOP : FAR, SPAN - off); this.lim = off > 60 ? undefined : this.lim === undefined || this.lim > goal || !top ? goal : Math.min(goal, this.lim + 0.5); } const lim = this.lim === undefined ? 0 : this.lim;
      for (const k of this.kinds) {
        let n = 0, m = 0; const [P, S] = k.buf; if (top && !mark) [n, m] = k.vis; // список уже отобран при разметке
        else for (let i = 0; i < k.n; i++) {
          const o = i * 4, x = P[o] - e[0], y = P[o + 1] - e[1], z = P[o + 2] - e[2], f = x * F[0] + y * F[1] + z * F[2], q = x * x + y * y + z * z, far = Math.min(lim, (top ? 64 : 50) + P[o + 3] * 16) * (top && !k.c.rock ? 0.5 + 0.5 * S[o + 1] : 0.88 + 0.12 * S[o + 1]); // сверху чем дальше, тем реже: каждый куст гаснет на своём расстоянии
          if (q > far * far || f < -3 - P[o + 3] || q > 90 && f * f < q * 0.3 || top && P[o] * P[o] + P[o + 1] * P[o + 1] + P[o + 2] * P[o + 2] < deep) continue;
          const away = q > near, T = away ? k.away : k.out, j = (away ? m++ : n++) * 4; for (let b = 0; b < 3; b++) for (let c = 0; c < 4; c++) T[b][j + c] = k.buf[b][o + c]; T[2][j + 3] = 1 - smooth(far * 0.8, far, Math.sqrt(q));
        }
        k.vis = [n, m]; for (const [key, count, data] of [['mesh', n, k.out], ['thin', m, k.away]]) {
          if (!count) continue; if (!k[key]) this.build(k, key === 'thin'); const u = { ...R.lit(cam), ...ctx, uSway: k.c.sway, uTall: k.c.tall ? 1 : 0 }; if (top) u.uAir = CLEAR;
          R.add(mark ? 'coralmark' : top ? 'coraltop' : 'coral', k[key], u, top && !mark ? 'alpha' : 'off', mark ? 'ts' : top ? 'twm' : 'tw', count, data.map(q => q.subarray(0, count * 4)));
        }
      }
    }
    free() { for (const k of this.kinds) for (const q of ['mesh', 'thin']) if (k[q]) { k[q].free(); k[q] = null; } }
  }
  KS.O = { kit: { body, put, sides, flat, eyes, paint }, FISH, CORAL, Shoals, Reef, shoalSpecies };
})(typeof window !== 'undefined' ? window : globalThis);
