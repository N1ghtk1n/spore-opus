// Как выглядят миры орденов: постройки, жители в форме, свет колец. Кто где стоит и что делает — в js/orders.js.
(function () {
  'use strict';
  const KS = window.KS, { V, G, R, C, U, clamp, lerp, smooth, hash01 } = KS, T0 = KS.Town, Rl = KS.Relics, O = KS.Orders, { Batch, Quads, fade, thin, horizon, sunk, FAR } = KS.Folk, UM = 0.3;
  const NEAR = 66, SKY = 105, CROWD = 58, UP = { htrident: 0.12, hreaper: 0.1, hladle: 0.4, hshield: 0 }; // с какого расстояния видно стоящего и летящего; сколько тел рисуется сразу; UP — что в опущенной руке держат стоймя

  const WHITE = [1, 1, 1];

  // Копии одной фигуры из света
  class Glass extends Batch {
    put(p, s, f, u, pw, st, col, dark, tall) { this.add(p, s, f, u, pw, col); const k = this.n * 4 - 1; this.a[1][k] = st || 1; this.a[3][k] = (tall || 1) * (dark ? -1 : 1); } // st — растяжение вдоль f, tall — вдоль u
    pass(vals, flags) { if (this.n) R.add('light', this.m, vals, 'pre', flags, this.n, this.a.map(x => x.subarray(0, this.n * 4))); }
    draw(vals) { this.pass(vals, 't'); this.n = 0; }
  }

  // Сияния, купола и кубики прозрачны насквозь. Остальные фигуры цельные: сначала их глубина, потом цвет, и части не просвечивают друг через друга
  const SOFT = { aura: 1, egg: 1, dome: 1, globe: 1, hoop: 1, block: 1 };

  // Пятно земли собрано из плиток: большая доска провалилась бы под холмы. Плитка: место, вид, сдвиг и размеры готовы заранее, меняется только сила
  const tiles = (q, d, f) => { const nx = Math.ceil(q.rx / 2.6), ny = Math.ceil(q.ry / 2.6), hx = q.rx / nx, hy = q.ry / ny, r = V.cross(d, f), out = []; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = (2 * i + 1) * hx - q.rx, y = (2 * j + 1) * hy - q.ry; if (Math.hypot(Math.max(0, Math.abs(x) - hx) / q.rx, Math.max(0, Math.abs(y) - hy) / q.ry) > 1) continue; out.push({ d, r: Math.hypot(hx, hy), x, y, X: r, Y: f, P: [...d, hx], F: [...f, hy], U: [q.kind, q.sd, 1, q.ex], T: [x, y, q.rx, q.ry] }); } return out; };

  const MD = k => Rl.TOWERS[k] || Rl.WORKS[k], PRE = 'gyrkhw'; // модель постройки или моста; первая буква моделей у каждой планеты своя

  // Какой тенью ложится предмет: 0 — угловатой, как дом, 1 — мягким пятном, 2 — круглой. Судим по очертанию сверху: насколько он заполняет свой прямоугольник
  const shape = (M, p) => { if (M.cast === undefined) { const q = []; let w = 1e9, d = 1e9; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28318531, x = Math.cos(a), z = Math.sin(a); let b = -1e9, k = 0; for (let j = 0; j < p.length; j += 3) { const v = p[j] * x + p[j + 2] * z; if (v > b) { b = v; k = j; } } q.push([p[k], p[k + 2], b]); } w = q[0][2] + q[8][2]; d = q[4][2] + q[12][2]; let s = 0; for (let i = 0; i < 16; i++) { const a = q[i], b = q[(i + 1) % 16]; s += (a[0] * b[1] - b[0] * a[1]) / 2; } s = Math.abs(s) / Math.max(1e-3, w * d); M.cast = M.airy ? 1 : M.round || s < 0.9 ? 2 : 0; } return M; };

  const WAKE = [[0.17, 0.24, 0.2], [0.24, 0.22, 0.13], [0.34, 0.12, 0.11], [0.15, 0.16, 0.19], [0.62, 0.17, 0.02]];
  // Лента дорог кусками, чтобы невидимые не рисовать. Под мостом ленты нет; там, где вливается другая дорога, у бордюра разрыв, а сама она расширяется раструбом
  function* lanes(net) {
    const out = [], W = net.w / 2, R0 = net.R, open = new Map(); for (const s of net.strokes) for (const [o, i, j] of [[s.head, 0, 5], [s.tail, s.p.length - 1, -5]]) if (o) { const [q, k] = o, d = q.p[k], f = V.tangent(V.sub(q.p[Math.min(q.p.length - 1, k + 1)], q.p[Math.max(0, k - 1)]), d); if (!open.has(q)) open.set(q, []); open.get(q).push([q.s[k], Math.sign(V.dot(V.cross(f, d), V.sub(s.p[clamp(i + j, 0, s.p.length - 1)], d))) || 1]); }
    const strip = (p, L, k, side, hide, rail) => { for (let i0 = 0; i0 < p.length - 1; i0 += 56) { const i1 = Math.min(p.length - 1, i0 + 56), P = [], A = [], E = [], row = i => { const d = p[i], f = V.tangent(V.sub(p[Math.min(p.length - 1, i + 1)], p[Math.max(0, i - 1)]), d), x = V.cross(f, d), [z, w] = k(i); return [-1, -0.5, 0, 0.5, 1].map(u => [V.norm(V.mad(d, x, u * w / R0)), [u * w, L[i], z, w], side(i, u)]); }; let a = row(i0); for (let i = i0; i < i1; i++) { const b = row(i + 1); if (!hide(i)) for (let j = 0; j < 4; j++) for (const q of [a[j], b[j], b[j + 1], a[j], b[j + 1], a[j + 1]]) { P.push(...q[0]); A.push(...q[1]); E.push(q[2]); } a = b; } if (P.length) { const c = p[(i0 + i1) >> 1]; let r = 0; for (let i = i0; i <= i1; i++) r = Math.max(r, V.dist(p[i], c)); out.push({ m: G.mesh([['aP', 3, new Float32Array(P)], ['aC', 4, new Float32Array(A)], ['aE', 1, new Float32Array(E)]]), c, r: r * R0 + 2.5, rail }); } } };
    for (const q of net.rails) { const T = q.s[q.s.length - 1]; strip(q.p, q.s, i => [smooth(0, 1.5, q.s[i]) * smooth(0, 1.5, T - q.s[i]), 0.95], () => 0, () => false, true); yield; }
    // сначала ветки, что упираются в другие, потом сквозные: их край ложится сверху
    for (const s of [...net.strokes].sort((a, b) => (b.head ? 1 : 0) + (b.tail ? 1 : 0) - (a.head ? 1 : 0) - (a.tail ? 1 : 0))) {
      const p = [...(s.in0 || []).slice().reverse(), ...s.p, ...(s.in1 || [])], n0 = (s.in0 || []).length, L = [0], T = s.s[s.s.length - 1], O = open.get(s) || []; for (let i = 1; i < p.length; i++) L.push(L[i - 1] + V.dist(p[i], p[i - 1]) * R0); const l0 = L[n0], end = L[L.length - 1], mouth = v => Math.pow(Math.max(0, 1 - Math.max(0, v - W) / 1.7), 2) * 1.1;
      strip(p, L, i => { const v = L[i] - l0, a = s.head ? smooth(W - 0.75, W - 0.2, v) : smooth(0, 1.2, L[i]), b = s.tail ? smooth(W - 0.75, W - 0.2, T - v) : smooth(0, 1.2, end - L[i]); return [Math.min(a, b), W + (s.head ? mouth(v) : 0) + (s.tail ? mouth(T - v) : 0)]; }, (i, u) => O.reduce((m, [v, sd]) => u * sd > 0.4 ? Math.max(m, 1 - smooth(W * 0.9, W + 1.1, Math.abs(L[i] - l0 - v))) : m, 0), i => { const a = L[i] - l0, b = L[i + 1] - l0; return s.runs.some(q => a > q.s0 + 0.15 && b < q.s1 - 0.15); }); yield;
    } return out;
  }

  class OrderView {
    constructor(civ, planet) { this.civ = civ; this.k = civ.k; this.p = planet; this.b = {}; this.far = {}; this.l = {}; this.skin = []; this.seen = []; this.said = []; this.job = this.build(); this.done = false; this.frame = 0; this.crowd = []; this.eye = [0, 0, 0]; this.fwd = [0, 0, 1]; this.t = 0; this.ref = up => V.anyTangent(up); }
    step() { if (this.done && this.civ.net && this.netMap !== this.p.map) { this.done = false; this.job = this.relay(); } if (this.done) return false; if (this.job.next().done) { this.done = true; this.job = null; } return true; }
    // мосты и дороги считаются по карте высот; пришла точная карта — перекладываем
    *relay() { this.netMap = this.p.map; yield* this.civ.net.relay(); yield* this.pave(); }
    *pave() { const old = this.roads, net = this.civ.net, L = yield* lanes(net), e = this.p.e; if (e && net.ports.length) { e.quays = net.ports.map(t => ({ dir: t.c, T: t.T })); if (e.ways) { e.ways.free(); e.ways = null; } } /* жилы обходят и порты */ this.roads = L; if (old) old.forEach(q => q.m.free()); }
    *build() {
      const c = this.civ, k = this.k; while (!c.ready) yield; const grid = []; for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) grid.push((i + a) / 7 * 2 - 1, 0, (j + b) / 7 * 2 - 1);
      const quad = [['aV', 1, new Float32Array([0, 1, 2, 2, 1, 3])]]; this.cast = new Quads([['aP', 3, new Float32Array(grid)]], ['iP', 'iF', 'iU'], k > 3 ? 700 : 420); this.pool = new Quads(quad, ['iP', 'iT'], 160); { const W = []; for (let i = 0; i < 120; i++) for (let j = 0; j < 4; j++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { const q = (i + a) / 120 * 6.2831853; W.push(Math.sin(q), Math.cos(q), (j + b) / 4); } this.waves = new Quads([['aP', 3, new Float32Array(W)]], ['iP', 'iF', 'iT'], 48); } this.glows = new Quads(quad, ['iP', 'iT'], 700); this.smoke = new Quads(quad, ['iP', 'iT'], k > 3 ? 3600 : 1300); this.streak = new Quads(quad, ['iP', 'iF', 'iU', 'iT'], 1900); yield;
      { const S = []; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) S.push((i + a) / 4 - 1, 0, (j + b) / 4 - 1); this.soil = new Quads([['aP', 3, new Float32Array(S)]], ['iP', 'iF', 'iU', 'iT'], 1400); for (const t of c.towns) t.tiles = t.soil.flatMap(q => { const d = t.at(q.x, q.z); return tiles(q, d, t.vec(q.fx, q.fz, d)); }); yield; }
      this.netMap = this.p.map; yield* this.pave(); for (const q in Rl.WORKS) if (q[0] === PRE[k]) { { const m = Rl.build(Rl.WORKS, q, k, c.n.seed); shape(Rl.WORKS[q], m.p); this.b[q] = new Batch(m); } yield; }
      for (const q of new Set(c.towns.flatMap(t => t.b.map(b => b.k).filter(q => Rl.TOWERS[q])).concat(k > 3 ? c.wildKinds : [], k === 4 ? ['hcart'] : []))) { const m = Rl.build(Rl.TOWERS, q, k, c.n.seed); shape(Rl.TOWERS[q], m.p); this.b[q] = new Batch(m); yield; if (k > 3 && m.p.length > 2700 && c.wildKinds.includes(q)) { const z = Rl.TOWERS[q]; this.far[q] = new Batch(thin(m, clamp(Math.max(z.w, z.d, z.h) * 0.035, 0.1, 0.22))); yield; } }
      for (const q of [['aura', 'egg', 'dome', 'shield', 'fist', 'hammer', 'sword', 'gear', 'ram', 'bridge', 'block', 'hand', 'bird', 'wing', 'globe', 'hoop', 'drop'], ['aura', 'egg', 'hoop', 'maw', 'jaw', 'scythe', 'sword', 'shield'], ['aura', 'egg', 'hoop', 'drop', 'link'], ['aura', 'egg', 'hoop', 'scythe', 'dome'], ['idol', 'link'], []][k]) { this.l[q] = new Glass(Rl.build(Rl.LIGHT, q, k)); yield; }
      if (k > 3) for (const q in Rl.ARMS) { if (q[0] !== 'hw'[k - 4]) continue; this.b[q] = new Batch(Rl.build(Rl.ARMS, q, k)); yield; }
      if (k === 1) this.tools = new Batch(T0.build(T0.TOOL, 'hammer', { seed: 1, pal: {} }));
      for (const who of O.CAST[k]) { const g = who.g(), set = []; let sk = null, box = null; for (const cell of [0.055, 0.12]) { const it = C.meshSteps(g, cell); let r; for (;;) { r = it.next(); if (r.done) break; yield; } sk = sk || r.value.sk; const d = O.outfit(r.value, g, k, who); if (!box) { const p = r.value.pos; let x = 0, y = 0, a = 1e9, b = -1e9; for (let i = 0; i < p.length; i += 3) { x = Math.max(x, Math.abs(p[i])); y = Math.max(y, p[i + 1]); a = Math.min(a, p[i + 2]); b = Math.max(b, p[i + 2]); } box = [Math.max(0.42 * y, x * 1.25), y * 1.12 / 2, Math.max(0.42 * y, (b - a) * 0.66), (a + b) / 2]; } set.push(G.mesh(d.attrs, d.idx)); yield; } this.skin.push({ sk, hi: set[0], lo: set[1], box }); }
    }
    free() { if (this.roads) this.roads.forEach(q => q.m.free()); for (const k in this.b) this.b[k].free(); for (const k in this.far) this.far[k].free(); for (const k in this.l) this.l[k].free(); for (const s of this.skin) { s.hi.free(); s.lo.free(); } for (const k of ['cast', 'waves', 'pool', 'glows', 'smoke', 'streak', 'tools', 'soil']) if (this[k]) this[k].free(); }
    ground(d) { const p = this.p; return Math.max(p.ground(d), p.sea_ || 0) + 0.05; }

    // --- то, чем пользуются сцены
    hide(p, r) { const e = this.eye, F = this.fwd; return (p[0] - e[0]) * F[0] + (p[1] - e[1]) * F[1] + (p[2] - e[2]) * F[2] < -r; }
    near(T, s) { const p = V.mul(s.dir, T.base), d = V.dist(p, this.eye); return d < NEAR + 4 + s.r + s.far && !this.hide(p, s.r + 5) && T.seen; }
    see(p, lim) { const d = V.dist(p, this.eye); if (d >= lim || d > 6 && this.hide(p, 4) || V.dot(p, this.eye) < this.low * V.len(p)) return 0; return fade(d, lim); }
    man(a, P, F, U1, st, act) { a.act = act; a.F = F; a.P = P; a.up = U1; const d = V.dist(P, this.eye), lim = st && st.fly ? SKY : NEAR; if (d > lim || d > 4 && this.hide(P, 2 + a.size) || V.dot(P, this.eye) < this.low * V.len(P)) return; a.far = d; a.wp = P; a.dir = V.norm(P); a.U = U1; a.st = st || {}; a.lim = lim; this.crowd.push(a); }
    light(n, P, s, F, U1, pw, st, tall) { if (pw < 0.012 || s < 0.01) return; const d = V.dist(P, this.eye), lim = 70 + s * 75; if (d > lim || this.hide(P, s * 3 + 2)) return; const b = this.l[n]; if (b) b.put(P, s, F, U1, pw * fade(d, lim) * this.pull, st, this.civ.col, this.k === 3, tall); }
    // сияние вокруг тела, которое только что поставили через man: по его росту и ширине, низ — у ступней
    aura(a, pw, k) { const S = this.skin[a.kind]; if (!S) return; const b = S.box, s = UM * a.size * (k || 1); this.light('aura', V.mad(V.mad(a.P, a.F, b[3] * s), a.up, -0.012), b[0] * s, a.F, a.up, pw, b[2] / b[0], b[1] / b[0]); }
    // волна света бежит по земле и воде, поэтому постройки её загораживают, а не протыкают. r — где гребень, w — ширина шлейфа
    wave(P, r, w, pw) { if (pw < 0.02 || V.dist(P, this.eye) > 90 + r || this.hide(P, r + 3)) return; const c = this.civ.col, z = pw * this.pull, d = V.norm(P); this.waves.add([d[0], d[1], d[2], r], [...V.anyTangent(d), Math.min(w, r)], [c[0], c[1], c[2], this.k === 3 ? -z : z]); }
    // цепь от A до B: звенья одного размера, соседние повёрнуты на четверть. sag — провис
    chain(A, B, sag, pw, w) { const l = V.dist(A, B), n = Math.max(2, Math.round((l + sag * sag * 2.6 / l) / (0.94 * w))), up = V.norm(A), q = k => V.mad(V.lerp(A, B, k), up, -4 * k * (1 - k) * sag); let p = A; for (let i = 0; i < n; i++) { const e = q((i + 1) / n), f = V.norm(V.sub(e, p)), x = V.norm(V.cross(up, f)); this.light('link', V.lerp(p, e, 0.5), w, f, i % 2 ? x : V.cross(f, x), pw); p = e; } }
    line(A, B, a, b, c, d, kind, q, col) { if (c < 0.01 && d < 0.01) return; const s = this.streak; if (this.hide(A, 6) && this.hide(B, 6)) return; const z = this.pull, w = col || this.civ.col; s.add([A[0], A[1], A[2], a], [B[0], B[1], B[2], b], [c * z, d * z, kind || 0, q || 0], [w[0], w[1], w[2], this.k === 3 && !col ? 1 : 0]); }
    // след судна: за кормой дорожка пены, от носа расходятся два уса. В лаве вместо пены — разошедшаяся кора. l — путь, s — где судно на нём, d — далеко ли до глаз
    wake(l, s, pw, d) {
      const c = WAKE[this.k], h = this.civ.net.sea + 0.06, at = (x, y) => { const p = l.pt(s - x).d, n = l.pt(s - x - 0.6).d; return V.mul(V.norm(y ? V.mad(p, V.norm(V.cross(V.sub(p, n), p)), y / h) : p), h); }, dim = c.map(v => v * pw);
      for (let i = 0; i < 7; i++) { const k = 1 - i / 7; this.pool.add([...at(1.7 + i * 1.25), 0.6 + i * 0.17], [dim[0] * k, dim[1] * k, dim[2] * k, -1]); }
      if (d < 90) for (const y of [1, -1]) { let p = null; for (let i = 0; i < 6; i++) { const x = -1.7 + i * 1.7, q = at(x, y * (0.22 + 0.3 * (x + 1.7))); if (p) this.line(p, q, 0.035 + 0.02 * i, 0.055 + 0.02 * i, 0.55 * pw * (1.18 - i / 5), 0.55 * pw * (1 - i / 5), 0, 0, c.map(v => v * 2.4)); p = q; } }
    }
    glow(P, s, pw, core, col) { if (pw < 0.01) return; const d = V.dist(P, this.eye); if (d > 240 || this.hide(P, s)) return; const c = col || this.civ.col, z = pw * 0.8 * this.pull * fade(d, 240) * (this.k === 3 ? 0.55 : 1); this.glows.add([P[0], P[1], P[2], s + d * 0.004], [c[0] * z, c[1] * z, c[2] * z, core === undefined ? 0.5 : core]); }
    puddle(P, s, pw) { const c = this.civ.col, z = pw * 0.55 * this.pull; this.pool.add([P[0], P[1], P[2], s], [c[0] * z, c[1] * z, c[2] * z, -1]); }
    puff(P, s, kind, n, q) { if (V.dist(P, this.eye) > 230 || this.hide(P, 2)) return; if (kind === 4 && (this.k === 0 || this.k === 5)) kind = 7; if (kind === 1 && this.k === 4) kind = 1.25; /* плотное пламя: видно и на светлом небе */ for (let i = 0; i < n; i++) this.smoke.add([P[0], P[1], P[2], s * this.pull], [(i + hash01(q, i * 3)) / n + hash01(q, 98), hash01(q, i * 3 + 1), hash01(q, i * 3 + 2), kind]); } // фазы разложены ровно: от случайных огонь временами гас целиком
    prop(k, P, s, F, U1) { const b = this.b[k]; if (b && s > 0.01) b.add(P, s * this.pull, F, U1, this.k === 4 ? 1 : 0, WHITE); }
    // радиация: дымка у самой земли и слабое свечение. p — место, r — размах, v — насколько горячо
    fog(p, up, r, v, q, day) { const d = V.dist(p, this.eye); if (d > 230 || this.hide(p, r * 2)) return; this.puff(p, r * 0.42, 8, d < 60 ? 11 : d < 130 ? 7 : 5, q); if (d < 60) this.puff(p, r * 0.5, 4, 6, q + 31); const z = fade(d, 230) * v; this.glow(V.mad(p, up, 0.12 * r), 0.95 * r, (0.05 + 0.13 * (1 - day)) * z, 0); if (day < 0.95) this.puddle(p, 1.2 * r, 0.42 * (1 - day) * z); }
    // огни постройки или предмета: M — где они горят, p — место на земле
    burn(M, p, F, up, s, d, q, night) { if (d > 230) return; const r = V.cross(up, F), n = d < 22 ? 9 : d < 45 ? 6 : d < 85 ? 4 : 2, z = fade(d, 230); M.flames.forEach(([x, y, w, l], i) => { const f = V.add(p, V.add(V.add(V.mul(r, x * s), V.mul(up, y * s)), V.mul(F, w * s))); this.puff(f, l * s * 1.5, 1, n, q * 5 + i); if (d < 30) this.puff(f, l * s, 4, 3, q * 5 + i + 90); this.glow(V.mad(f, up, 0.35 * l * s), 1.7 * l * s, (0.34 + 0.22 * night) * z, 0.1); if (night > 0.05 && d < 50 && y * s < 3) this.puddle(f, 2.6 * l * s, night * 0.6 * z); }); }
    // четыре плоскости кадра: всё, что снаружи, не рисуем
    frame4(m) { this.pl = [[0, 1], [0, -1], [1, 1], [1, -1]].map(([i, s]) => { const q = [0, 1, 2, 3].map(k => m[k * 4 + 3] + s * m[k * 4 + i]), l = Math.hypot(q[0], q[1], q[2]); return q.map(x => x / l); }); }
    out(p, r) { for (const q of this.pl) if (q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] < -r) return true; return false; }
    // пятна земли: сходят на нет прозрачностью, а не размером
    ground4(L, lim) { const map = this.p.map; for (const q of L) { if (q.map !== map) { q.map = map; const d = V.norm(V.mad(V.mad(V.mul(q.d, this.civ.R), q.X, q.x), q.Y, q.y)); q.p = V.mul(d, this.p.ground(d)); } const d = V.dist(q.p, this.eye); if (d >= lim || this.out(q.p, q.r) || V.dot(q.p, this.eye) < this.low * this.civ.R) continue; q.U[2] = fade(d, lim) * this.pull; this.soil.add(q.P, q.F, q.U, q.T); } }
    // пустоши Ада и Безмолвия: всё до самого горизонта и всегда в полный рост. Вдали — упрощённые модели
    wilds(W, day) {
      const eye = this.eye, R0 = this.civ.R, map = this.p.map, low = this.low * R0;
      for (const c of W.cells) { const cp = V.mul(c.d, R0); if (V.dot(cp, eye) < low - 12 * V.len(eye) || this.out(cp, 16)) continue; for (const q of c.L) {
        if (q.map !== map) { q.map = map; q.p = V.mul(q.d, q.flare ? Math.max(this.p.sea_ || 0, this.p.ground(q.d)) : this.p.ground(q.d)); } if (V.dot(q.p, eye) < low || this.out(q.p, q.big + 1) || sunk(this, q, q.flare ? 12 : q.h + 4)) continue; const d = V.dist(q.p, eye), nt = 1 - day(q.d);
        if (q.flare) { if (d > 170) continue; const u = (this.t / 6.5 + q.ph) % 1, g = smooth(0, 0.1, u) * (1 - smooth(0.25, 0.5, u)); this.puff(q.p, q.flare * (0.8 + 1.2 * g), 1, d < 45 ? 8 : d < 90 ? 4 : 2, q.id); this.glow(V.mad(q.p, q.d, 0.4), q.flare * (0.7 + 0.8 * g), 0.35, 0.1); continue; }
        if (q.mark) { if (d > 110) continue; const [kind, rx, ry, ex] = q.mark; if (!q.soil) q.soil = tiles({ kind, rx, ry, ex: ex || 0, sd: 1 + q.id % 61 }, q.d, q.F); this.ground4(q.soil, 110); if (q.pool) this.fog(q.p, q.d, 2.6, 0.9, q.id % 83, 1 - nt); continue; } // рисунок на земле без предмета
        const M = Rl.TOWERS[q.k], B = d > 45 * q.s && this.far[q.k] || this.b[q.k]; if (!B) continue; /* модель ещё собирается */ B.add(q.d, q.s, q.F, q.d, this.k === 5 ? hash01(q.id, 11) : 1, q.tint || WHITE, !q.lay, q.lay); if (q.soil === undefined) { const X = V.cross(q.d, q.F); q.soil = (this.civ.land.UNDER[q.k] || []).flatMap(([kind, x, z, rx, ry, ex], i) => tiles({ kind, rx: rx * q.s, ry: (ry || rx) * q.s, ex: ex || 0, sd: 1 + (q.id * 3 + i) % 61 }, V.norm(V.mad(V.mad(V.mul(q.d, R0), X, x * q.s), q.F, z * q.s)), q.F)); } if (d < 80) this.ground4(q.soil, 80);
        if (d < 60 && !q.lay && nt < 0.97) this.cast.add([...q.d, M.w * q.s * 0.5 * (M.slim || (M.airy ? 1 : 0.92))], [...q.F, M.d * q.s * 0.5 * (M.slim || (M.airy ? 1 : 0.92))], [Math.min(q.h * (M.airy ? 0.6 : 0.85), 7), 0.5 * this.pull * fade(d, 60), M.cast || 0, 0]); if (M.flames) this.burn(M, q.p, q.F, q.d, q.s, d, q.id, nt); if (M.hot) this.heat(M, q.p, q.F, q.d, q.s, q.id % 83, 1 - nt);
      } }
    }

    // мосты и столбы вдоль дорог: видны до горизонта, как и дома
    bridges(day) {
      const net = this.civ.net, eye = this.eye, low = this.low * this.civ.R, k = PRE[this.k], K = q => k + q + (this.k === 5 ? '3' : ''), deck = K('deck'), pier = K('pier'), put = (n, q, P, F, u, big, s) => { if (V.dot(P, eye) < low || this.out(P, big)) return false; const B = this.b[n]; if (!B) return false; const d = q.dist = V.dist(P, eye); if (d > 420) return false; B.add(P, s || 1, F, u, this.k === 4 ? 1 : 0, q.tint || WHITE); return true; };
      const lit = (n, q, P, F, u, s) => { const M = MD(n), nt = 1 - day(u); if (M.flames) this.burn(M, P, F, u, s || 1, q.dist, q.id % 83, nt); if (M.lamps) this.shine(M, P, F, u, s || 1, q.dist, nt, (q.id % 83) / 83); };
      for (const q of net.spans) { if (!q.P) { q.P = V.mul(V.add(q.A, q.B), 0.5); q.F = V.norm(V.sub(q.B, q.A)); q.U = V.norm(V.cross(q.F, V.cross(q.d, q.F))); } put(deck, q, q.P, q.F, q.U, 3.4); }
      for (const [i, q] of net.piers.entries()) { q.id = i * 7 + 3; const n = q.end ? q.q.n > 2 && this.b[k + 'portal'] ? k + 'portal' : null : pier; if (!n) continue; if (put(n, q, q.P, q.F, q.d, 5)) lit(n, q, q.P, q.F, q.d); if (q.stay && this.b[k + 'stay']) put(k + 'stay', q, q.P, q.F, q.d, 4); }
      const post = k + 'lantern'; if (this.b[post]) for (const q of net.posts || []) { if (q.map !== this.p.map) { q.map = this.p.map; q.P = V.mul(q.d, this.p.ground(q.d)); } if (put(post, q, q.P, q.F, q.d, 1.6, q.s)) lit(post, q, q.P, q.F, q.d, q.s); }
    }
    // холодные фонари: свет у лампы и отсвет на земле ночью
    shine(M, p, F, up, s, d, night, q) { if (d > 210) return; const r = V.cross(up, F), z = fade(d, 210), f = this.k === 1 || this.k === 4 ? 0.9 + 0.1 * Math.sin(this.t * 5 + q * 40) : 1; for (const [x, y, w, l] of M.lamps) { const a = V.add(p, V.add(V.add(V.mul(r, x * s), V.mul(up, y * s)), V.mul(F, w * s))); this.glow(a, l * s * (1.1 + 0.5 * night), (0.22 + 0.42 * night) * z * f, 0.25); if (night > 0.05 && d < 70 && l < 1.5) this.puddle(V.mad(p, up, 0.05), 2.4 * l * s, night * 0.5 * z * f); } }

    // то, что светится у самой постройки: разлитые отходы, раскрытый реактор
    heat(M, p, F, up, s, q, day) { const r = V.cross(up, F); M.hot.forEach(([x, y, z, l], i) => this.fog(V.add(p, V.add(V.add(V.mul(r, x * s), V.mul(up, y * s)), V.mul(F, z * s))), up, l * s, 1, q + i * 7, day)); }

    // --- кадр
    draw(cam, vals, o) {
      const c = this.civ, eye = this.eye = cam.eye, el = V.len(eye), t = this.t = o.t, R0 = c.R; this.fwd = cam.fwd; this.pull = o.pull; this.frame++; this.seen = []; this.crowd.length = 0; if (!this.soil) return; /* буферы создаются за два шага, а кадр может прийти между ними */ const day = d => smooth(-0.12, 0.12, V.dot(d, o.sun)), hz = Math.acos(clamp(R.horizon(el, R0) / el, -1, 1)); this.low = el * Math.cos(Math.min(3.1, hz + 0.32)) * 0.97; horizon(this, eye, R0); this.dark = d => 1 - day(d); const V0 = { ...vals, uRight: cam.right, uUp: cam.up, uTime: t % 3000, uCol: c.col }, map = this.p.map; this.frame4(cam.vp);
      for (const T of c.towns) {
        const to = V.sub(V.mul(T.c, R0), eye); T.seen = T.ready && Math.acos(clamp(V.dot(T.c, eye) / el, -1, 1)) < hz + T.half / R0 + 0.12 && V.dot(to, cam.fwd) > -T.half * 1.5; if (!T.seen) continue; const dk = day(T.c), night = 1 - dk;
        for (const b of T.b) {
          const batch = this.b[b.k]; if (!batch) continue; if (!b.dir) { b.dir = T.at(b.x, b.z); b.F = T.vec(b.fx, b.fz, b.dir); } if (b.map !== map) { b.map = map; b.p = V.mul(b.dir, this.p.ground(b.dir)); }
          const d = V.dist(b.p, eye), lim = Math.max(230, b.big * FAR); if (d >= lim || d > 7 && this.hide(b.p, b.big) || sunk(this, b, b.h + 4)) continue; const M = MD(b.k); if (b.sea !== undefined) b.p = V.mul(b.dir, this.p.sea_ + b.sea); if (b.lift) { const q = b.stand, D = q.dir || T.at(q.x, q.z); b.p = V.mul(b.dir, this.p.ground(D) + b.lift * q.s); } /* стоит не на земле, а на мосту */ (d > 45 * b.s && this.far[b.k] || batch).add(b.lift || b.sea !== undefined ? b.p : b.dir, b.s, b.F, b.dir, this.k === 4 ? 1 : this.k === 5 ? b.q : 0, b.tint, !b.soft, this.k === 5 && b.soft && !b.lift); if (M.lamps) this.shine(M, b.p, b.F, b.dir, b.s, d, night, b.q); if (M.flames && this.k === 4) this.burn(M, b.p, b.F, b.dir, b.s, d, b.id + T.i * 131, night); if (M.hot) this.heat(M, b.p, b.F, b.dir, b.s, b.id + T.i * 31, dk); if (dk > 0.03 && d < 130 && b.h > 0.5 && !b.lift && b.sea === undefined) { const w = (M.slim || 0.92) / 2; this.cast.add([...b.dir, b.w * w], [...b.F, b.d * w], [Math.min(b.h * 0.85, 9), 0.5 * o.pull * fade(d, 130), M.cast || 0, 0]); }
        }
        this.ground4(T.tiles, 170);
        const B0 = T.b[0], Lp = V.dist(V.mul(T.c, R0), eye); if (B0 && B0.k.endsWith('beacon') && B0.p) { const h = V.mad(B0.p, B0.dir, 6.8 * B0.s), k = 0.85 + 0.15 * Math.sin(t * 1.7); this.glow(h, 9 * B0.s * k, 0.5 + 0.35 * night, 0.05); if (this.k !== 3) this.puddle(V.mad(B0.p, B0.dir, 0.1), 15 * B0.s, 0.35 + 0.65 * night); } // светоч заливает город своим светом
        if (Lp < 230) { (T.haze || []).forEach((h, i) => { const d = T.at(h.x, h.z); this.fog(V.mul(d, this.p.ground(d)), d, h.r, h.v, T.seed % 40 + i * 9, dk); }); for (const f of T.fires) { if (f.map !== map) { const d = T.at(f.x, f.z); f.map = map; f.p = V.mad(V.mul(d, this.p.ground(d)), d, f.h); } this.puff(f.p, 0.9, 5, 9, T.seed + (f.x * 7 | 0)); this.glow(f.p, 1.6 + 0.8 * night, 0.5 + 0.4 * night, 0.1); if (night > 0.05) this.puddle(f.p, 3, night * 0.7); } T.smokes.forEach((s, i) => { const d = T.at(s.x, s.z), p = V.mul(d, this.p.ground(d) + s.h); if (V.dist(p, eye) < 160 && !this.hide(p, 4)) for (let j = 0, m = this.k === 5 ? 18 : 12; j < m; j++) this.smoke.add([...p, (m > 12 ? 0.8 : 1.4) * fade(V.dist(p, eye), 160)], [hash01(i + 60, j * 3), hash01(i + 60, j * 3 + 1), hash01(i + 60, j * 3 + 2), 2]); }); }
      }
      if (c.wild && c.ready) { this.wilds(c.wild, day); for (const [i, q] of (c.pits || []).entries()) { const p = V.mul(q.d, this.p.ground(q.d)); if (V.dot(p, eye) > this.low * R0) this.fog(p, q.d, q.r * R0 * 0.42, 0.7 + 0.5 * q.v, i * 5, day(q.d)); } } // над каждой воронкой стоит своя дымка
      if (this.roads) this.bridges(day); c.act(this, t); this.people(cam, o, day);
      // сначала дома с пометкой в трафарете, потом земля, тени и отсветы мимо них: то, что за домом, видеокарта уже не считает
      const wall = this.k === 5 ? 'ruin' : 'town'; for (const k in this.b) this.b[k].draw(V0, 'twh', wall); for (const k in this.far) this.far[k].draw(V0, 'twh', wall); if (this.tools) this.tools.draw(V0, 'twh');
      if (this.roads) { const VL = { ...V0, uKind: this.k }, VR = { ...V0, uKind: 6 }; for (const q of this.roads) { const p = V.mul(q.c, R0); if (V.dot(q.c, eye) < this.low - q.r || this.out(p, q.r)) continue; if (!q.rail) R.add('lane', q.m, VL, 'alpha', 'to'); } for (const q of this.roads) if (q.rail && V.dot(q.c, eye) > this.low - q.r && !this.out(V.mul(q.c, R0), q.r)) R.add('lane', q.m, VR, 'alpha', 'to'); /* рельсы ложатся поверх дорог: на переездах */ }
      this.soil.draw(this.k === 5 ? 'blight' : this.k === 4 ? 'soil' : 'turf', V0, 'alpha', 'to'); this.cast.draw('cast', V0, 'alpha', 'to'); this.pool.draw('lights', V0, 'add', 'to'); this.waves.draw('wave', V0, 'pre', 'to'); this.V0 = V0;
    }
    // свет — после всего твёрдого
    after() { if (!this.V0) return; this.smoke.draw('smoke', this.V0, 'pre'); for (const k in this.l) if (SOFT[k]) this.l[k].draw(this.V0); for (const k in this.l) if (!SOFT[k]) this.l[k].pass(this.V0, 'twd'); for (const k in this.l) if (!SOFT[k]) this.l[k].draw(this.V0); this.streak.draw('streak', this.V0, 'pre'); this.glows.draw('lights', this.V0, 'add'); this.V0 = null; }

    people(cam, o, day) {
      const L = this.crowd, P = this.p; L.sort((x, y) => x.far - y.far); const edge = L.length > CROWD ? L[CROWD].far : 1e9; if (L.length > CROWD) L.length = CROWD;
      for (const a of L) {
        const S = this.skin[a.kind]; if (!S) continue; const st = a.st, d = a.far, far = fade(d, Math.min(a.lim, edge)), sz = st.z === undefined ? 1 : st.z, zf = far * sz, s = UM * a.size * Math.max(0.02, sz) * o.pull, up = a.U, fwd = a.F, foot = !st.fly && d < 11 && Math.abs(V.len(a.wp) - P.ground(a.dir)) < 0.06; if (!a.bones) a.bones = new Float32Array(C.RULE.bones * 12);
        if (d < 24 * a.size || !a.posed || (this.frame + a.q) % 2 === 0) { a.posed = true; const rt = V.cross(up, fwd), pos = a.wp; C.pose(S.sk, { phase: 0, gait: 0, run: 0, yaw: Math.sin(o.t * 0.45 + a.ph * 20) * (st.fly ? 0 : 0.16), pitch: 0, bite: 0, sit: 0, dead: 0, ...st, t: o.t + a.ph * 90, ground: foot ? (x, z) => { const q = V.add(pos, V.add(V.mul(rt, x * s), V.mul(fwd, z * s))), l = V.len(q), n = V.mul(q, 1 / l); return (P.ground(n) - V.dot(q, n)) / s; } : undefined }, a.bones); }
        R.creature(cam, d < 13 * a.size ? S.hi : S.lo, a.bones, R.shipMatrix({ up, fwd, pos: a.wp, size: s }), a.dir, o.sun, o.sky, o.atm, false, [1, 1, 1], a.tone, 1 - far); if (zf > 0.3) this.seen.push(a);
        if (this.k > 3 && far > 0.4) this.gear(a, S, up, fwd, s, d, o.t);
        const h = V.len(a.wp) - P.ground(a.dir); if (h < 3 && h > -0.1) this.cast.add([...a.dir, 0.085 * a.size], [...V.tangent(fwd, a.dir), 0.07 * a.size], [Math.max(0.05, 0.5 * a.size * (1 - (st.sit || 0) * 0.35)), 0.55 * o.pull * zf * (1 - h / 3), 2, 0]);
        if (d < 26 && this.k < 4) { const l = S.sk.limbs.find(q => q.k === 'arm'); if (l) { const k = (l.base[0] + 2) * 12, B = a.bones, r = l.j[3], q = [0, 4, 8].map(i => B[k + i] * r[0] + B[k + i + 1] * r[1] + B[k + i + 2] * r[2] + B[k + i + 3]), p = V.add(a.wp, V.add(V.add(V.mul(V.cross(up, fwd), q[0] * s), V.mul(up, q[1] * s)), V.mul(fwd, q[2] * s))); if (st.tool && this.tools) { const g = 1.75 - st.arm[0], u = V.add(V.mul(up, Math.cos(g)), V.mul(fwd, Math.sin(g))); this.tools.add(p, s * 1.2, V.sub(V.mul(fwd, Math.cos(g)), V.mul(up, Math.sin(g))), u, 0, [1, 1, 1]); } else if (!(this.k === 0 && a.kind === 6)) this.glow(p, 0.2 * a.size, 0.75 * zf * (1 - d / 26), 1); } }
      }
    }
  }

  // Оружие в руках и крылья за спиной: приклеены к костям, по клинку бежит пламя. Клинок смотрит туда же, куда и рука
  OrderView.prototype.gear = function (a, S, up, fwd, s, d, t) {
    const who = O.CAST[this.k][a.kind], st = a.st, B = a.bones, sk = S.sk, rt = V.cross(up, fwd), on = (b, r) => { const k = b * 12, q = [0, 4, 8].map(i => B[k + i] * r[0] + B[k + i + 1] * r[1] + B[k + i + 2] * r[2] + B[k + i + 3]); return V.add(a.wp, V.add(V.add(V.mul(rt, q[0] * s), V.mul(up, q[1] * s)), V.mul(fwd, q[2] * s))); }, l = sk.limbs.find(q => q.k === 'arm'), H = a.arms || who.arms;
    if (H && l && d < 60) H.forEach((n, i) => {
      const b = this.b[n]; if (!b) return; const J = l.j[3], p = on(l.base[i] + 2, i ? [-J[0], J[1], J[2]] : J), g = st.tilt ? st.tilt[i] : UP[n] !== undefined ? UP[n] : st.arm ? 1.75 - st.arm[i] : 0.5, u = V.add(V.mul(up, Math.cos(g)), V.mul(fwd, Math.sin(g))), f = V.sub(V.mul(fwd, Math.cos(g)), V.mul(up, Math.sin(g)));
      if (n === 'hshield') { b.add(V.mad(p, up, 0.04 * s), s * 0.95, V.norm(V.mad(fwd, rt, -0.75)), up, 1, [1, 1, 1]); return; } b.add(p, s, f, u, 1, [1, 1, 1]); const F = Rl.ARMS[n].fire; if (!F || d > 45) return; const [y0, y1, m] = F, z = fade(d, 45), q0 = V.mad(p, u, y0 * s), q1 = V.mad(p, u, y1 * s);
      for (let j = 0; j < m; j++) this.puff(V.lerp(q0, q1, m > 1 ? j / (m - 1) : 0.5), 0.62 * s, 1, d < 12 ? 4 : 2, a.q % 83 + j * 7 + i * 3); this.line(q0, q1, 0.15 * s, 0.1 * s, 0.5 * z, 0.4 * z); this.glow(V.lerp(q0, q1, 0.6), 1.1 * s, 0.4 * z, 0.15);
    });
    if (who.wings) { const c = Math.min(sk.n - 2, l ? Math.ceil(l.at) : sk.neck - 1), k = Math.max(0, c - 1), fly = st.fly && !st.sit, w = 9 / Math.sqrt(a.size), f = fly ? lerp(0.15 + 0.7 * Math.sin(t * w + a.ph * 40), 0.2 + 0.06 * Math.sin(t * 1.7 + a.ph * 9), st.soar || 0) : 0.42 + 0.05 * Math.sin(t * 1.3 + a.ph * 9), q = fly ? 0.12 : 1.02; const W2 = who.wing || ['hwingr', 'hwingl']; for (const [n, m] of [[W2[0], 1], [W2[1], -1]]) { const X = V.mul(rt, m), x1 = V.add(V.mul(X, Math.cos(f)), V.mul(up, Math.sin(f))), u = V.sub(V.mul(up, Math.cos(f)), V.mul(X, Math.sin(f))), x2 = V.sub(V.mul(x1, Math.cos(q)), V.mul(fwd, Math.sin(q))), r = V.mul(x2, m); this.b[n].add(on(k, [0.06 * m, sk.S[c][1] + 0.06, sk.S[c][2] - sk.r[c] * 0.8]), s * who.wings, V.cross(r, u), u, 1, [1, 1, 1]); } }
  };

  // Свет ордена на самой планете: жилы и столб над светочем. Одинаковы вблизи, с орбиты и из системы. e — запись потока, Rp — радиус в этой камере
  OrderView.halo = (cam, e, gfx, Rp, sea, t, k) => {
    const b = e.body, srf = e.lo.srf, n = b.order, col = Rl.INK[n].glow; if (n === undefined || k < 0.01) return; if (n === 5) { for (const q of srf.brushes) if (q.hot) R.glow(cam, V.mul(q.dir, Rp * (1 + srf.sea * R.AMP * 0.5)), Rp * q.rad * 1.5, V.mul(col, 0.13 * q.hot * k), 0, true); return; } /* воронки светятся и с орбиты */ const c = srf.order.sites[0].dir;
    if (!e.ways) { const Rw = U.worldR(b), x = V.tangent(V.sub(srf.siteDir, c), c), P = [], N = [], A = []; for (const [pts, w, sh, f0, f1] of O.spare(O.ways(n, b.seed, Rw, c, x, srf.order.sites), e.quays || [], Rw)) { const S = []; let s = 0; const Lg = [0]; for (let i = 0; i + 1 < pts.length; i++) { const l = V.dist(pts[i], pts[i + 1]) * Rw, m = Math.max(1, Math.ceil(l / 1.6)); for (let j = i ? 1 : 0; j <= m; j++) S.push(V.norm(V.lerp(pts[i], pts[i + 1], j / m))); } for (let i = 1; i < S.length; i++) Lg.push(s += V.dist(S[i], S[i - 1]) * Rw); const Q = S.map((d, i) => V.cross(d, V.tangent(V.sub(S[Math.min(S.length - 1, i + 1)], S[Math.max(0, i - 1)]), d))); for (let i = 0; i + 1 < S.length; i++) for (const [j, u] of [[i, -1], [i + 1, -1], [i + 1, 1], [i, -1], [i + 1, 1], [i, 1]]) { P.push(...S[j]); N.push(...Q[j]); A.push(u, Lg[j], sh, w / 2 / Rw * Math.pow(Math.min(1, f0 ? Lg[j] / 7 : 1, f1 ? (s - Lg[j]) / 7 : 1), 0.6)); } } e.ways = G.mesh([['aP', 3, new Float32Array(P)], ['aN', 3, new Float32Array(N)], ['aC', 4, new Float32Array(A)]]); }
    R.add('way', e.ways, { uVP: cam.vp, uCam: cam.eye, uHeight: gfx.height.tex, uR: Rp, uAmp: R.AMP, uSeaR: sea, uCol: col, uTime: t % 3000, uDark: n === 4 ? 2 : n === 3 ? 1 : 0, uFade: k }, 'pre', 't');
    const top = V.mul(c, Rp * (1 + 0.075)); R.pillar(cam, top, c, Rp * 0.75, Rp * 0.02, V.mul(col, (n === 3 ? 0.5 : 0.85) * k)); R.glow(cam, top, Rp * (0.2 + 0.02 * Math.sin(t * 1.7)), V.mul(col, (n === 3 ? 0.3 : 0.55) * k), 0, true);
  };
  KS.OrderView = OrderView;
})();
