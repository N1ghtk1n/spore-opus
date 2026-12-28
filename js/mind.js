/* Разум: что житель делает прямо сейчас и почему. Сцена (js/orders.js) остаётся его работой, а поверх неё — короткое дерево решений:
   опасность, столкновение, событие рядом, нужда, дело, отдых. Верхнее прерывает нижнее, потом житель возвращается туда, где остановился.
   Живёт только рядом с камерой, в сохранение не пишется. Чистые данные без DOM и WebGL. */
(root => {
  'use strict';
  const KS = root.KS, { V, Rng, hash, hash01, clamp, lerp, smooth } = KS, PI = Math.PI, TAU = PI * 2, { sin, cos } = Math;
  const wrap = a => Math.atan2(sin(a), cos(a)), turn = (h, to, m) => h + clamp(wrap(to - h), -m, m), NONE = {}, now = () => performance.now();
  const NEAR = 40, STEPS = 130; // ближе NEAR житель решает сам; STEPS — сколько клеток осматривают за кадр в поисках дороги

  // --- Лестница: чем выше ступень, тем важнее. Дерево — список [ступень, когда, что делать]; берут первое, что подошло
  const RANK = { опасность: 0, столкновение: 1, событие: 2, нужда: 3, дело: 4, отдых: 5 };
  const choose = (tree, q) => { for (const e of tree) { const v = e[1](q); if (v) return e[2] ? e[2](q, v) : v; } return null; };

  // --- Пьеса: ход дела по шагам. yield число — подождать столько секунд, функция — дождаться, пока вернёт не undefined, список — пока готовы все
  const ready = (w, t) => { if (w === undefined || w === null) return () => 1; if (typeof w === 'number') { const e = t + w; return t => t >= e ? 1 : undefined; } if (Array.isArray(w)) { const L = w.map(q => ready(q, t)), D = L.map(() => undefined); return t => { let all = true; L.forEach((f, i) => { if (D[i] === undefined) { D[i] = f(t); if (D[i] === undefined) all = false; } }); return all ? D : undefined; }; } return w; };
  const play = gen => ({ gen, wait: null, val: undefined, over: false });
  const go = (q, t) => { for (let n = 0; n < 6 && !q.over; n++) { if (q.wait) { const v = q.wait(t); if (v === undefined) return; q.wait = null; q.val = v; } const r = q.gen.next(q.val); if (r.done) { q.over = true; return; } q.wait = ready(r.value, t); } };

  // --- Дорога по клеткам, порциями: искать её целиком за один кадр — это рывок. Клетки и цены — у места (js/civ.js)
  const pool = []; let stamp = 0;
  function* find(T, x0, z0, x1, z1) {
    const n = T.n, a = T.openCell(x0, z0), b = T.openCell(x1, z1); if (a < 0 || b < 0) return null; const end = T.mid(b), free = b === T.cell(x1, z1); if (!free && Math.hypot(end[0] - x1, end[1] - z1) > 0.9) return null; const goal = free ? [x1, z1] : end; if (a === b) return [goal];
    let W = pool.pop(); if (!W || W.g.length < n * n) W = { g: new Float32Array(n * n), from: new Int32Array(n * n), seen: new Int32Array(n * n), done: new Int32Array(n * n) }; const { g, from, seen, done } = W, st = ++stamp, H = [], bx = b % n, bz = Math.floor(b / n), h = k => { const u = Math.abs(k % n - bx), v = Math.abs(Math.floor(k / n) - bz); return Math.max(u, v) + 0.414 * Math.min(u, v); };
    const push = (k, f) => { let i = H.length; H.push([f, k]); while (i) { const p = i - 1 >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } }, pop = () => { const o = H[0], l = H.pop(); if (H.length) { H[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[i][0] <= H[c][0]) break; [H[c], H[i]] = [H[i], H[c]]; i = c; } } return o[1]; };
    g[a] = 0; seen[a] = st; from[a] = -1; push(a, h(a)); let ok = false, c0 = 0; while (H.length) { if (++c0 % 40 === 0) yield 40; const k = pop(); if (k === b) { ok = true; break; } if (done[k] === st) continue; done[k] = st; const x = k % n, z = Math.floor(k / n); for (const [i, j] of SIDES) { const u = x + i, v = z + j; if (u < 0 || v < 0 || u >= n || v >= n) continue; const q = v * n + u, c = T.cost(q); if (!c || i && j && (!T.cost(z * n + u) || !T.cost(v * n + x))) continue; const w = g[k] + c * (i && j ? 1.414 : 1); if (seen[q] === st && g[q] <= w) continue; seen[q] = st; g[q] = w; from[q] = k; push(q, w + h(q)); } }
    if (!ok) { pool.push(W); return null; } const P = [], out = []; for (let k = b; k >= 0; k = from[k]) P.push(k); P.reverse(); pool.push(W); let i = 0; while (i < P.length - 1) { let j = Math.min(P.length - 1, i + 22); while (j > i + 1) { yield 14; if (T.clear(P[i], P[j])) break; j = j - i > 6 ? j - 3 : j - 1; } out.push(T.mid(P[j])); i = j; } out.push(goal); return out;
  }
  const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

  // --- Тот, кто сейчас сам решает, куда идти. own — роль в пьесе; иначе это ходок, сошедший со своей дорожки: он на неё вернётся
  class Soul {
    constructor(M, T, a, x, z, h, own) { this.M = M; this.T = T; this.a = a; this.x = x; this.z = z; this.h = h; this.own = !!own; this.y = null; this.leg = null; this.st = NONE; this.act = ''; this.rank = RANK.дело; this.q = null; this.face = null; this.eye = null; this.mood = null; this.hide = false; this.load = null; this.grip = null; this.hugs = null; this.away = false; this.tread = null; this.home = null; this.tr = 0; this.rate = 5; this.near = true; a.soul = this; }
    // идти к (x, z). o: v — скорость, act — подпись, st — поза на ходу, pts — готовая дорога мимо поиска. Вернёт 1, если дошёл, и 2, если не вышло
    go(x, z, o) { o = o || NONE; const L = this.leg = { x, z, o, tr: null, on: false, t0: 0, at: 0, end: 0, tries: 0, mt: 0, mx: 0, mz: 0, ok: 0 }; if (o.act) this.act = o.act; this.face = null; return () => L.ok || (this.leg !== L ? 2 : undefined); }
    // делать на месте secs секунд: name — движение или его описание
    play(name, secs, act, x) { this.st = { ...(x || NONE), do: name }; if (act) this.act = act; const e = this.M.t + secs; return t => t >= e ? 1 : undefined; }
    look(p, mood) { this.face = this.eye = p; this.mood = mood || null; return this; } // куда повернуться: [x, z] или другой житель
    idle() { this.st = NONE; return this; }
    spot(p) { return p.a ? [p.x, p.z] : p; }
    slip(x) { if (this.leg) this.leg.t0 += x; }
    // через порог: дошёл до двери D, шагнул внутрь — и только там пропал из виду; выходит так же
    *into(D, act, o) { const W = sill(D); if ((yield this.go(D[0], D[1], { act, ...(o || NONE) })) === 2) return false; this.look([D[2].x, D[2].z]); yield 0.45; this.a.sill = true; yield this.go(W[0], W[1], { act: this.act, v: 0.45, pts: [[this.x, this.z], W] }); this.a.sill = false; this.hide = true; this.eye = this.face = null; return true; }
    *out(D, act) { const W = sill(D); this.x = D[0]; this.z = D[1]; this.y = null; this.place(); this.x = W[0]; this.z = W[1]; this.h = Math.atan2(D[0] - W[0], D[1] - W[1]); this.M.o.crowd.rebase(this.a, null); this.eye = this.face = this.leg = null; this.idle(); if (act) this.act = act; this.a.sill = true; this.hide = false; yield this.go(D[0], D[1], { act: this.act, v: 0.45, pts: [W, [D[0], D[1]]] }); this.a.sill = false; }
    walk() { return !!this.leg && this.leg.on; }
    step(t, dt) {
      const L = this.leg, K = KS.Orders.kit, b = this.a.bod; if (!L) { if (this.face) { const p = this.spot(this.face), x = p[0] - this.x, z = p[1] - this.z; if (x * x + z * z > 1e-4) this.h = turn(this.h, Math.atan2(x, z), 3.4 * dt); } return; }
      if (!L.tr) { const P = L.o.pts || this.M.path(L, this.T, this.x, this.z, L.x, L.z); if (P === undefined) return; /* дорогу ищут в следующий кадр */ if (!P) { L.ok = 2; this.leg = null; return; } let A = L.o.pts ? P : [[this.x, this.z], ...(L.via ? [L.via] : []), ...P]; L.via = null; A = A.filter((p, i) => !i || Math.hypot(p[0] - A[i - 1][0], p[1] - A[i - 1][1]) > 1e-3); if (A.length < 2 || Math.hypot(A[0][0] - L.x, A[0][1] - L.z) < 0.03 && A.length < 3) { L.ok = 1; this.leg = null; return; } L.tr = K.trail(A); L.v = (L.o.v || 0.5) * (0.94 + 0.12 * hash01(this.a.q, 31)); L.end = L.tr.len / L.v + 0.5; L.t0 = t; L.mt = t; L.mx = this.x; L.mz = this.z; }
      const s0 = L.on ? K.trip(t - L.t0, L.tr.len, L.v) : 0, aim = L.tr.at(Math.max(s0, 0.02))[2] + (L.o.back ? PI : 0) /* пятится: тянет за собой */, d = Math.abs(wrap(aim - this.h)); this.h = turn(this.h, aim, (L.o.v > 0.9 ? 8 : 5) * dt); if (!L.on) { L.t0 = t; if (d < 0.8) L.on = true; else return; }
      const p = L.tr.pt(s0); this.x = p[0]; this.z = p[1]; const slow = b && b.frame >= this.M.o.crowd.frame - 1 ? b.lag > 0.06 : false; if (t - L.t0 >= L.end && !slow) { L.ok = 1; this.leg = null; return; }
      if (t - L.mt > 3) { // застрял: через три секунды ищет другую дорогу, через десять бросает
        let u = this.x, w = this.z; if (b && b.P) [u, w] = this.T.loc(V.norm(b.P)); if (Math.hypot(u - L.mx, w - L.mz) < 0.12 && !(this.a.pause > t - 1) && !this.a.jolt) { this.M.stuck++; if (++L.tries > 2) { L.ok = 2; this.leg = null; this.M.lost++; if (b) { this.x = u; this.z = w; this.M.o.crowd.rebase(this.a, b.P); } return; } if (!L.o.pts && b) { const g = this.h + (L.tries % 2 ? 1 : -1) * 1.3, e = this.T.openCell(u + sin(g) * 0.9, w + cos(g) * 0.9); this.x = u; this.z = w; this.M.o.crowd.rebase(this.a, b.P); L.tr = null; L.on = false; L.ask = null; if (e >= 0) L.via = this.T.mid(e); } } L.mt = t; L.mx = u; L.mz = w;
      }
    }
    // где он стоит: пол берут тот, на который можно ступить с прежнего
    place() { const T = this.T, d = T.at(this.x, this.z), W = T.civ.solid, g = T.sole(d, this.x, this.z), q = this.tread ? this.tread(this.x, this.z) : 0; if (q) { this.y = q; return [d, q - g, q]; } /* палуба и сходни: пол под ногами качается */ let y = g; if (W.ready) y = Math.max(g, this.y === null ? W.floor(d) : W.floor(d, Math.max(this.y, g) + 0.02)); this.y = y; return [d, y - g, y]; }
    pose() {
      const on = this.leg && this.leg.on, g = this.grip, q = this.load; if (g || q && q.dim) { const B = on ? { ...(this.leg.o.st || NONE), walk: 1 } : this.st, e = g ? this.bow(g) : 0; return { ...B, do: this.hug(), sit: e * (g ? g.sit : 0), pitch: 0.1 * e, yaw: 0, stoop: 1 }; }
      return on ? { ...(this.leg.o.st || NONE), walk: 1, ...(q ? { do: this.heft() } : NONE) } : q && !this.st.do ? { ...this.st, do: this.heft() } : this.st;
    }
    // Ящик (у него есть dim — полглубины и высота) носят в обнимку. grip — его как раз берут или ставят: ладони уже на нём, а сам он плавно идёт от своего места к груди, а не прыгает
    bow(g) { const u = clamp((this.M.t - g.t0) / g.d, 0, 1); return g.take ? smooth(0.03, 0.4, u) * (1 - smooth(0.5, 0.92, u)) : smooth(0.08, 0.46, u) * (1 - smooth(0.62, 0.97, u)); }
    hug() {
      return this.hugs || (this.hugs = (a, loc) => {
        const g = this.grip, q = g ? g.q : this.load, O = KS.Orders, k = this.T.k, s0 = 0.3 * a.size; if (!q) return null; const [half, tall] = q.dim, H = O.hold(k, a.kind), D = KS.Moves.dims(a.sk || (a.sk = O.skel(k, a.kind))), u = g ? clamp((this.M.t - g.t0) / g.d, 0, 1) : 1;
        const s1 = !g ? 1 : g.take ? smooth(0.42, 0.66, u) : 1 - smooth(0.3, 0.52, u), s2 = !g ? 1 : g.take ? smooth(0.5, 0.8, u) : 1 - smooth(0.14, 0.42, u), up = a.up, F = a.F, X = V.cross(up, F), py = (D.sy - 0.5 * D.A) * s0 + 0.012, pz = Math.max((D.sz + 0.6 * D.A) * s0, H.chest + half + 0.005), w = g && g.w(), e = w ? V.sub(w[0], a.P) : null;
        a.box = e ? V.add(a.P, V.add(V.add(V.mul(X, lerp(V.dot(e, X), 0, s2)), V.mul(up, lerp(V.dot(e, up), py, s1))), V.mul(F, lerp(V.dot(e, F), pz, s2)))) : V.add(a.P, V.add(V.mul(up, py), V.mul(F, pz))); let f = F; if (w && s2 < 1) { const c = V.dot(w[1], F), n = V.tangent(V.mul(w[1], c < 0 ? -1 : 1), up); f = V.norm(V.lerp(n, F, s2)); } a.boxF = f;
        const h = this.load === q ? 1 : this.bow(g); return h > 0.01 ? ['heft', 0, h, { at: V.add(loc(a.box), [0, tall * 0.4 / s0, -0.75 * half / s0]), w: 0.13 * q.s / s0, see: 1 }] : null;
      });
    }
    heft() { const q = this.load; return q.heft || (q.heft = ['heft', null, 1, { w: clamp(0.13 * q.s / (0.3 * this.a.size), 0.1, 0.3) }]); } // ладони на боках ноши, а не внутри неё
  }
  const sill = D => { const x = D[2].x - D[0], z = D[2].z - D[1], l = Math.hypot(x, z) || 1; return [D[0] + x / l * 0.55, D[1] + z / l * 0.55]; };

  // --- Вести рядом: что случилось, далеко ли слышно, сколько ближайших бросят дело, а остальные только обернутся
  const NEWS = {
    падение: { r: 5.5, n: 3, face: 'wonder', stay: 1.8 }, грохот: { r: 7, n: 3, face: 'wonder', stay: 2.2 }, удар: { r: 4.5, n: 1, face: 'wonder', stay: 1.3 }, вспышка: { r: 9, n: 1, face: 'wonder', stay: 1.7 }, крик: { r: 7.5, n: 2, face: 'wonder', stay: 1.8 },
    песня: { r: 7, n: 3, face: 'joy', stay: 4.5 }, радость: { r: 6.5, n: 2, face: 'joy', stay: 2 }, беда: { r: 6.5, n: 9, face: 'fear', stay: 2.6 }
  };
  const IDLE = new Set([undefined, null, 'stand', 'listen', 'look', 'think', 'lap', 'talk', 'point']), ANSWER = { падение: ['laugh', 'point', 'think'], грохот: ['point', 'think', 'scare'], удар: ['look'], вспышка: ['point', 'look'], крик: ['look', 'point'], песня: ['clap', 'cheer', 'listen'], радость: ['clap', 'cheer', 'laugh'], беда: ['scare', 'cower'] };
  const nameOf = st => { const d = st && st.do; return Array.isArray(d) ? typeof d[0] === 'string' ? d[0] : 'x' : typeof d === 'function' ? 'x' : d; };

  // Кто разговаривает и кого зовут животным; где спят и чем подкрепляются — у каждого мира своё
  const FOLK = [[0, 1, 2, 3, 4, 5, 6], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 5], [0, 1, 2, 3], [0, 1, 3, 4, 5, 7, 9], [3], [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 18, 19, 22]].map(L => new Set(L));
  const HOME = [/^g(house|dome|tower|twin|loop)$/, /^y(barrack|forge)$/, /^rhut$/, null, null, null, /^m(shellb|inn|yurt2?|tenth|tent|dale2?|belf|lakeh|keep|orctent|clock|cooper|loft|farm|elf2?|stairf)$/]; // мёртвые и черти не спят
  const FOOD = [[/^gspring$/, 'drink', 'пьёт из светлого источника'], [/^yidol$/, 'bow', 'кланяется идолу'], [/^rbowl$/, 'drink', 'пьёт из чаши ярости'], [/^kstele$/, 'mourn', 'вспоминает, как его звали'], [/^h(pyre|ember)$/, 'warm', 'греет когти у огня'], null, [/^m(well|stall|table|pump)$/, 'eat', 'перекусывает']];
  const PET = [null, null, new Set([4]), null, new Set([2]), null, new Set([11, 16])]; // кого гладят
  const TALK = [['обсуждает дозор', 'спорит о клятве'], ['хвастается страхом', 'рычит на соседа'], ['делится яростью', 'лезет в драку'], ['шепчется о живых', 'молча спорит'], ['сплетничает о грешниках', 'делит добычу'], ['мычит', 'рычит'], ['болтает о погоде', 'спорит о цене']];

  class Mind {
    constructor(o) { this.o = o; this.k = o.k; this.r = new Rng(hash(o.n.seed, 7411)); this.t = -1e9; this.dt = 0; this.frame = -1; this.now = []; this.seen = []; this.news = []; this.souls = []; this.tales = new Map(); this.next = 0; this.nextR = 0; this.site = null; this.eye = [0, 0, 0]; this.asks = []; this.stuck = this.lost = 0; this.count = {}; this.ms = 0; this.O = { P: null, F: null, U: null, st: null, act: '' }; }
    note(k) { this.count[k] = (this.count[k] || 0) + 1; }
    add(T, tale) { const L = this.tales.get(T); if (L) L.push(tale); else this.tales.set(T, [tale]); }

    // --- начало кадра: один раз на все места
    begin(E, t) {
      if (this.frame === this.o.crowd.frame) return; const c0 = now(); this.frame = this.o.crowd.frame; const d = t - this.t; this.dt = d > 1e-4 && d < 0.34 ? d : 0; this.t = t; this.eye = E.eye; this.steps(); if (this.o.solid.heap) this.o.solid.heap.tick(t, E.eye, this.o.crowd); const L = this.seen; this.seen = this.now; this.now = L; L.length = 0;
      if (d > 3 || d < 0) { for (const s of [...this.souls]) if (!s.own) this.drop(s); this.news.length = 0; for (const Q of this.tales.values()) for (const q of Q) q.sleep(); this.asks.length = 0; this.next = t + this.r.range(4, 12); this.nextR = t + this.r.range(8, 20); }
      if (this.dt) { this.hear(t); this.wander(t); if (t > this.next) { this.next = t + this.r.range(20, 40); this.meet(t); } if (t > this.nextR) { this.nextR = t + this.r.range(18, 42) * (this.dusk() ? 0.4 : 1); this.relief(t); } }
      KS.Events.order(this, t, E); for (const s of [...this.souls]) if (!s.own) { if (s.tr < this.frame - 2) this.drop(s); else this.run(s, t); } this.ms += now() - c0;
    }
    day(T) { return this.o.sun && T.hour ? T.hour(this.o.sun) : 0.5; }
    dusk() { const T = this.site; if (!T) return false; const h = this.day(T); return h > 0.22 && h < 0.29 || h > 0.76 && h < 0.86; }
    night(T) { const h = this.day(T); return h < 0.24 || h > 0.84; }
    // место входит в кадр: клетки, где телу тесно, считаются понемногу
    enter(E, T, t) { this.site = T; this.begin(E, t); if (T.snug && T.occ && this.o.solid.ready && T.snugAt !== T.n * T.n) T.snug(60); }
    // дорога от (x0, z0) к (x1, z1); undefined — ещё ищут. По прямой, если ничто не мешает
    path(L, T, x0, z0, x1, z1) { if (!T.occ) return [[x1, z1]]; if (L.via) [x0, z0] = L.via; if (L.ask) return L.ask.over ? L.ask.val : undefined; const a = T.cell(x0, z0), b = T.cell(x1, z1); if (a >= 0 && b >= 0 && T.cost(a) && T.cost(b) && Math.hypot(x1 - x0, z1 - z0) < 12 && T.clear(a, b) && T.open([x0, z0], [x1, z1])) return [[x1, z1]]; this.asks.push(L.ask = { gen: find(T, x0, z0, x1, z1), over: false, val: null }); return undefined; }
    steps() { let n = STEPS; while (n > 0 && this.asks.length) { const q = this.asks[0], r = q.gen.next(); if (r.done) { q.over = true; q.val = r.value; this.asks.shift(); n -= 10; } else n -= r.value; } }

    // --- житель, которого поставила сцена: здесь его дело прерывают или возвращают
    turn(a, P, F, U, st, act) {
      const T = this.site, t = this.t, s = a.soul; if (!s && V.dist(P, this.eye) > NEAR) { a.look3 = null; a.heed = null; return null; } a.home0 = T; if (!a.P0 || V.dist(P, a.P0) > 0.02) a.restT = t; a.P0 = P; a.st0 = st; if (!st.fly && !this.o.crowd.troop) this.now.push(a);
      const O = this.O; let use = false; a.look3 = null; if (s && !s.own) { s.tr = this.frame; const q = T.loc(V.norm(P)), f = V.tangent(F, T.c); s.home = [q[0], q[1], Math.atan2(V.dot(f, T.X), V.dot(f, T.Z))]; if (s.hide) { a.hide = true; return O; } this.put(s, O); use = true; if (s.eye) this.gaze(a, s, O.P); }
      a.hide = false; if (s && s.own && s.eye) this.gaze(a, s, P); const h = a.heed; if (h) { if (t > h.till) a.heed = null; else if (t >= h.t0) { a.look3 = { P: h.who && h.who.P || h.P, face: h.face }; if (h.do && !(s && s.walk()) && IDLE.has(nameOf(use ? O.st : st))) { if (!use) { O.P = P; O.F = F; O.U = U; O.st = st; O.act = act; use = true; } O.st = { ...O.st, do: h.do }; } if (h.act) { if (!use) { O.P = P; O.F = F; O.U = U; O.st = st; use = true; } O.act = h.act; } if (h.stop) a.pause = Math.max(a.pause || 0, Math.min(h.till, t + 0.2)); } }
      return use ? O : null;
    }
    gaze(a, s, P) { const e = s.eye; let q; if (e.a) q = e.a.P; else { const d = s.T.at(e[0], e[1]); q = V.mul(d, V.len(P) + (e[2] === undefined ? 0.3 : e[2])); } if (q) a.look3 = { P: q, face: s.mood }; }
    put(s, O) { const T = s.T, [d, , y] = s.place(); O.P = V.mul(d, y + 0.05); O.U = d; O.F = T.vec(sin(s.h), cos(s.h), d); O.st = s.pose(); O.act = s.act; }
    // остановленный ходок поворачивается к тому, на что смотрит, и только потом идёт дальше
    face(a, F, U) { const h = a.heed, on = h && h.stop && this.t >= h.t0 && a.look3, to = on ? clamp((() => { const v = V.sub(a.look3.P, a.P || a.P0), X = V.cross(U, F); return Math.atan2(V.dot(v, X), V.dot(v, F)); })(), -2.6, 2.6) : 0; a.hy = turn(a.hy || 0, to, 3.6 * this.dt); if (Math.abs(a.hy) < 0.01) { a.hy = 0; return F; } if (!on && Math.abs(a.hy) > 0.45) a.pause = this.t + 0.05; const X = V.cross(U, F); return V.norm(V.add(V.mul(F, cos(a.hy)), V.mul(X, sin(a.hy)))); }

    // --- взять ходока у его дорожки и отдать обратно
    roam(a) { return !a.soul && !a.jolt && !a.cart && !a.hide && !a.sill && a.st0 && a.st0.walk && !a.st0.do && a.bod && a.bod.frame >= this.frame - 1 && FOLK[this.k].has(a.kind) && a.home0 && a.home0.occ && a.bod.lag < 3; }
    // стоит без дела на одном месте: тоже может отойти и вернуться
    loose(a) { return this.t - a.restT > 25 && !a.soul && !a.jolt && !a.hide && a.st0 && !a.st0.walk && !a.st0.seat && !(a.st0.sit > 0.1) && !a.st0.fly && !a.st0.still && !a.st0.tool && a.st0.do !== undefined && IDLE.has(nameOf(a.st0)) && a.bod && a.bod.kind === 0 && FOLK[this.k].has(a.kind) && a.home0 && a.home0.occ && this.still(a) !== null; }
    calm(a) { return !(a.calmT > this.t); }
    take(a, rank, gen) { const T = a.home0, b = a.bod, [x, z] = T.loc(V.norm(b.P)), f = V.tangent(b.F, T.c), s = new Soul(this, T, a, x, z, Math.atan2(V.dot(f, T.X), V.dot(f, T.Z))); s.y = V.len(b.P) - 0.05; s.rank = rank; s.tr = this.frame; s.home = [x, z, s.h]; s.act = a.act; a.heed = null; a.hy = 0; this.o.crowd.rebase(a, b.P); this.souls.push(s); s.q = play(gen(s)); return s; }
    // верхнее прерывает нижнее: новое дело берут, если оно важнее того, чем заняты
    urge(a, rank, gen) { const s = a.soul; if (s) { if (s.own || s.rank <= rank || s.hide) return null; s.rank = rank; s.leg = null; s.face = s.eye = null; s.idle(); s.q = play(gen(s)); return s; } return this.roam(a) || rank < RANK.нужда && this.loose(a) ? this.take(a, rank, gen) : null; }
    run(s, t) {
      s.a.late = (s.a.late || 0) + this.dt; if (KS.Bodies.held(s.a, t)) { s.slip(this.dt); return; } if (s.q) { go(s.q, t); if (s.q.over) { s.q = null; s.hide = false; s.face = s.eye = null; s.idle(); s.rank = RANK.дело; } }
      else if (!s.leg) { const [x, z, h] = s.home, d = Math.hypot(x - s.x, z - s.z); if (d > 0.12 && s.back !== 5) { const w = s.go(x, z, { act: 'возвращается к своему делу' }); s.back = (s.back || 0) + 1; s.q = play((function* () { yield w; })()); } else { s.h = turn(s.h, h, 4 * this.dt); if (Math.abs(wrap(h - s.h)) < 0.25 || s.back > 4) { this.drop(s, true); return; } } }
      s.step(t, this.dt);
    }
    drop(s, soft) { const a = s.a, i = this.souls.indexOf(s); if (i >= 0) this.souls.splice(i, 1); if (a.soul === s) a.soul = null; a.hide = a.sill = false; a.look3 = null; a.calmT = this.t + 12; const b = a.bod; if (soft && b && a.P0) { const e = V.sub(b.P, a.P0); this.o.crowd.rebase(a, a.P0, V.len(e) < 0.74 ? e : null); } }

    // --- вести. P — где, who — с кем, o.help — кого звать на помощь
    tell(kind, P, who, o) { if (!NEWS[kind]) return; for (const q of this.news) if (q.kind === kind && V.dist(q.P, P) < 2 && this.t - q.t < 2.5) return; this.news.push({ kind, P, who: who || null, t: this.t, done: false, ...(o || NONE) }); this.note('весть: ' + kind); }
    hear(t) {
      for (const q of this.news) { if (q.done || t < q.t + 0.12) continue; q.done = true; const N = NEWS[q.kind], L = []; for (const a of this.seen) { if (a === q.who || a.hide || a.jolt && a.jolt.k > 1 || q.skip && q.skip.includes(a) || !FOLK[this.k].has(a.kind) || !a.P) continue; const d = V.dist(a.P, q.P); if (d < N.r) L.push([d, a]); } L.sort((x, y) => x[0] - y[0]); if (q.who && (q.kind === 'падение' || q.kind === 'грохот')) { const i = L.findIndex(e => this.calm(e[1]) && (this.roam(e[1]) || this.loose(e[1]))); if (i > 0 && i < 9) L.unshift(L.splice(i, 1)[0]); } /* первым бежит тот, кто может отойти */ let n = 0;
        for (const [d, a] of L) { const w = hash01(a.q, Math.floor(t * 3)), t0 = t + 0.1 + d * 0.07 + 0.35 * w, near = n < N.n && this.calm(a); if (near) { n++; a.calmT = t + 9 + 8 * w; this.answer(q, a, n, t0, w); } else if (w < 0.62 && !(a.heed && a.heed.do)) a.heed = { t0, till: t0 + N.stay * (0.5 + 0.5 * w), P: q.P, who: q.who, face: N.face }; } q.heard = n; }
      if (this.news.length && t - this.news[0].t > 4) this.news.shift();
    }
    answer(q, a, n, t0, w) {
      const N = NEWS[q.kind], kind = q.kind, A = ANSWER[kind]; let s = null; this.note('отклик: ' + kind); if (kind === 'беда') s = this.urge(a, RANK.опасность, s => this.flee(s, q.P)); else if (n === 1 && (kind === 'падение' || kind === 'грохот') && q.who) s = this.urge(a, RANK.событие, s => this.help(s, q)); else if (n < 3 && (kind === 'песня' || kind === 'грохот' || kind === 'крик')) s = this.urge(a, RANK.событие, s => this.gawk(s, q, A[Math.floor(w * A.length)]));
      if (!s) a.heed = { t0, till: t0 + N.stay * (0.8 + 0.6 * w), P: q.P, who: q.who, face: kind === 'падение' && n === 2 ? 'joy' : N.face, do: A[Math.floor(w * A.length)], stop: a.st0 && a.st0.walk && !a.soul, act: kind === 'падение' && n === 2 ? 'смеётся над упавшим' : null };
    }
    // --- дела
    beside(T, p, x, z, r) { const d = Math.hypot(x - p[0], z - p[1]) || 1, u = (x - p[0]) / d, w = (z - p[1]) / d; for (const g of [0, 0.7, -0.7, 1.5, -1.5, 2.4, -2.4]) { const c = cos(g), e = sin(g), X = p[0] + (u * c - w * e) * r, Z = p[1] + (u * e + w * c) * r, k = T.cell(X, Z); if (k >= 0 && T.cost(k) && T.open(p, [X, Z])) return [X, Z]; } return null; }
    *help(s, q) { const T = s.T, v = q.who, p = T.loc(V.norm(v.P || q.P)), b = this.beside(T, p, s.x, s.z, 0.55); s.look(p, 'wonder'); yield 0.35; if (!b || (yield s.go(b[0], b[1], { v: 0.8, act: 'спешит на помощь' })) === 2) return; s.look(p); yield s.play('reach', 1.1, 'помогает подняться', NONE); s.st = { do: ['give', null, 1, NONE] }; yield 1; if (q.help) q.help(s); if (v.P && !v.soul) v.heed = { t0: this.t, till: this.t + 1.8, P: s.a.P, who: s.a, face: 'joy', do: 'bow', stop: true, act: 'благодарит' }; yield s.play('listen', 1.2, 'помог подняться'); this.note('помог'); }
    *gawk(s, q, how) { const T = s.T, p = T.loc(V.norm(q.P)), r = 1.1 + 0.6 * hash01(s.a.q, 3), b = this.beside(T, p, s.x, s.z, r); s.look(p, NEWS[q.kind].face); yield 0.3 + 0.4 * hash01(s.a.q, 4); if (b && Math.hypot(b[0] - s.x, b[1] - s.z) > 0.5) yield s.go(b[0], b[1], { v: 0.62, act: 'идёт посмотреть' }); s.look(p, NEWS[q.kind].face); yield s.play(how, 2 + 3 * hash01(s.a.q, 5), q.kind === 'песня' ? 'слушает песню' : 'разглядывает, что случилось'); }
    *flee(s, P) { const T = s.T, p = T.loc(V.norm(P)), a0 = Math.atan2(s.x - p[0], s.z - p[1]); s.mood = 'fear'; for (const g of [0, 0.6, -0.6, 1.2, -1.2]) { const l = 3.2 + 1.5 * hash01(s.a.q, 6), x = s.x + sin(a0 + g) * l, z = s.z + cos(a0 + g) * l, k = T.cell(x, z); if (k < 0 || !T.cost(k) || Math.hypot(x, z) > T.T) continue; yield s.go(x, z, { v: 1.35, act: 'убегает', st: { do: 'flail' } }); break; } s.look(p, 'fear'); yield s.play('scare', 1.4, 'оглядывается'); yield s.play('think', 1.5, 'переводит дух'); this.note('убежал'); }
    // двое встретились. mode: 0 — поболтать, 1 — поспорить
    *chat(s, o, mode) {
      const M = this, T = s.T, W = TALK[this.k][mode]; s.look(o); const b = this.beside(T, [o.x, o.z], s.x, s.z, this.reach(s.a, o.a)); if (!b || (yield s.go(b[0], b[1], { act: 'окликнул знакомого' })) === 2) { o.free = true; return; } s.look(o, mode ? 'anger' : 'joy'); o.look(s, mode ? 'anger' : 'joy'); o.met = true; yield s.play(mode ? 'point' : 'greet', 1.1, W); let n = 3 + this.r.int(4); while (n--) { const me = this.r.next() < 0.5 ? s : o, he = me === s ? o : s, d = 1.4 + this.r.next() * 1.8; he.play(mode ? this.r.next() < 0.5 ? 'think' : 'shout' : this.r.next() < 0.3 ? 'laugh' : 'listen', d, W); yield me.play(mode ? ['shout', 'point', 'talk'][this.r.int(3)] : ['talk', 'talk', 'speech', 'point'][this.r.int(4)], d, W); }
      if (mode && this.r.next() < 0.45) { const v = V.sub(o.a.P, s.a.P), X = V.cross(V.norm(o.a.P), T.vec(sin(o.h), cos(o.h), V.norm(o.a.P))), F = T.vec(sin(o.h), cos(o.h), V.norm(o.a.P)); s.play('push', 0.6, 'толкнул соседа'); yield 0.35; KS.Bodies.jolt(o.a, 2, [V.dot(v, X), V.dot(v, F)], 0, M.t); M.tell('удар', o.a.P, o.a, { skip: [s.a] }); yield 1.4; } else { s.play(mode ? 'bow' : 'hail', 1.2, mode ? 'помирились' : 'прощается'); yield o.play(mode ? 'bow' : 'hail', 1.2, mode ? 'помирились' : 'прощается'); } o.free = true; this.note(mode ? 'спор' : 'беседа');
    }
    *held(s) { while (!s.met && !s.free) yield 0.1; const e = this.t + 40; while (!s.free && this.t < e) yield 0.1; }
    reach(a, b) { return clamp(KS.Orders.touch(this.k, a, b) * 0.96, 0.4, 1.4); }
    *admire(s, b) { const T = s.T, l = Math.max(b.w, b.d) / 2 + 0.7, p = this.beside(T, [b.x, b.z], s.x, s.z, l) || null; if (!p || (yield s.go(p[0], p[1], { act: 'подходит посмотреть' })) === 2) return; s.look([b.x, b.z, Math.min(b.h, 2)]); yield s.play('look', 2.4, 'разглядывает'); yield s.play(['point', 'think', 'talk'][this.r.int(3)], 2 + 2 * this.r.next(), 'разглядывает'); }
    // подозвал и погладил зверя, а тот поднял голову
    *fondle(s, v) { const T = s.T, P = this.still(v); if (!P) return; const p = T.loc(V.norm(P)), b = this.beside(T, p, s.x, s.z, this.reach(s.a, v)); s.look(p, 'joy'); yield s.play('lure', 1.4, 'подзывает'); if (!b || (yield s.go(b[0], b[1], { act: 'идёт погладить', v: 0.4 })) === 2) return; s.look(p, 'joy'); v.heed = { t0: this.t, till: this.t + 4.5, P: s.a.P, who: s.a, face: 'joy' }; yield s.play('pat', 3.5, 'гладит'); yield s.play('laugh', 1.2, 'гладит'); this.note('погладил'); }
    // оступился и упал сам: соседи смеются и помогают
    *trip(s) { const T = s.T; yield 0.1; KS.Bodies.jolt(s.a, 3, [0.3, 1], 0, this.t); this.o.crowd.hit[3]++; if (this.o.crowd.noise && s.a.bod) this.o.crowd.noise(3, s.a.bod); this.tell('падение', s.a.P, s.a); yield 3.2; yield s.play(['think', 'laugh'][this.r.int(2)], 1.4, 'неловко вышло'); void T; }
    // нужды: спать, подкрепиться
    door(T, s) { if (!T.doors) { const H = HOME[this.k]; T.doors = []; if (H) for (const b of T.b) { if (!H.test(b.k)) continue; const p = T.rel(b, 0, b.d / b.s / 2 + 0.22), c = T.cell(p[0], p[1]); if (c >= 0 && T.cost(c)) T.doors.push([p[0], p[1], b]); } } let e = null, m = 1e9; for (const q of T.doors) { const d = Math.hypot(q[0] - s.x, q[1] - s.z) * (0.7 + 0.6 * hash01(s.a.q, q[2].id)); if (d < m) { m = d; e = q; } } return m < 26 ? e : null; }
    *sleep(s, e) { if (s.swift !== true) { yield s.play('dust', 1.2, 'зевает'); if (!(yield* s.into(e, 'идёт спать'))) return; } s.hide = true; s.act = 'спит'; while (this.night(s.T)) yield 2 + 3 * this.r.next(); yield 6 * hash01(s.a.q, 9); yield* s.out(e, 'проснулся'); this.note('сон'); yield s.play('look', 1.5, 'проснулся'); }
    *meal(s, b, F) { const T = s.T, p = this.beside(T, [b.x, b.z], s.x, s.z, Math.max(b.w, b.d) / 2 + 0.3); if (!p || (yield s.go(p[0], p[1], { act: 'идёт подкрепиться' })) === 2) return; s.look([b.x, b.z]); yield s.play(F[1], 5 + 4 * this.r.next(), F[2]); this.note('еда'); }

    // --- дерево решений ходока. Спрашивают по очереди, понемногу за кадр
    wander(t) { const L = this.seen, n = L.length; if (!n) return; for (let i = 0; i < 6; i++) { const a = L[(this.frame * 6 + i) % n]; if (!(a.askT > t)) { a.askT = t + 1 + hash01(a.q, 14); choose(TREE, { M: this, a, t, T: a.home0 }); } } }
    // --- встречи: раз в 20–40 секунд где-то на виду
    meet(t) {
      const L = this.seen.filter(a => this.roam(a) && this.calm(a) && V.dist(a.P, this.eye) < 30); if (!L.length) { this.next = t + 6; return; } const a = L[this.r.int(L.length)], q = this.r.next(); let b = null, m = 7; for (const c of L) if (c !== a && c.home0 === a.home0) { const d = V.dist(c.P, a.P); if (d < m) { m = d; b = c; } }
      if (b && q < 0.7) { const o = this.take(b, RANK.отдых, s => this.held(s)); this.take(a, RANK.отдых, s => this.chat(s, o, q < 0.24 ? 1 : 0)); a.calmT = b.calmT = t + 50; this.note('встреча'); return; }
      if (q < 0.85) { this.take(a, RANK.столкновение, s => this.trip(s)); a.calmT = t + 60; this.note('встреча'); return; }
      const pet = PET[this.k] && this.seen.find(v => PET[this.k].has(v.kind) && !v.soul && !v.jolt && v.home0 === a.home0 && V.dist(v.P, a.P) < 9 && this.still(v)); if (pet) { this.take(a, RANK.отдых, s => this.fondle(s, pet)); a.calmT = t + 40; this.note('встреча'); return; }
      const T = a.home0, B = T.b.filter(b => b.h > 0.9 && Math.hypot(b.x - T.loc(V.norm(a.P))[0], b.z - T.loc(V.norm(a.P))[1]) < 8); if (B.length) { const b = B[this.r.int(B.length)]; this.take(a, RANK.отдых, s => this.admire(s, b)); a.calmT = t + 40; this.note('встреча'); }
    }

    // --- смена: ходок подходит к тому, кто давно стоит при деле, и встаёт на его место, а тот уходит гулять
    relief(t) {
      const W = this.seen.filter(a => this.roam(a) && this.calm(a) && V.dist(a.P, this.eye) < 34), S = this.seen.filter(a => !a.soul && !a.jolt && a.st0 && !a.st0.walk && !a.st0.seat && !(a.st0.sit > 0.3) && !a.st0.still && !a.st0.astride && a.bod && a.bod.kind === 0 && FOLK[this.k].has(a.kind) && !(a.shiftT > t) && a.home0.occ); if (!W.length || !S.length) { this.nextR = t + 8; return; }
      for (let i = 0; i < 14; i++) { const w = W[this.r.int(W.length)], v = S[this.r.int(S.length)]; if (w.kind !== v.kind || w.home0 !== v.home0 || Math.abs(w.size - v.size) > 0.1 || V.dist(w.P, v.P) > 13 || this.still(v) === null) continue; w.calmT = t + 60; v.shiftT = t + 70; this.take(w, RANK.дело, s => this.shift(s, v)); return; } this.nextR = t + 6;
    }
    still(v) { return v.bod && v.P0 && V.dist(v.bod.D, v.P0) < 0.02 && v.bod.sp < 0.05 ? v.P0 : null; }
    *shift(s, v) {
      const T = s.T, P = this.still(v); if (!P) return; const p = T.loc(V.norm(P)), y = V.len(P), b = this.beside(T, p, s.x, s.z, 0.6); if (!b || (yield s.go(b[0], b[1], { act: 'идёт на смену' })) === 2) return; const Q = this.still(v); if (!Q || V.dist(Q, P) > 0.05 || v.soul || v.jolt || Math.abs(V.len(s.a.P) - y) > 0.2) return;
      s.look(p); v.heed = { t0: this.t, till: this.t + 1.3, P: s.a.P, who: s.a, face: 'joy' }; yield s.play('greet', 1.2, 'принимает смену'); if (!this.swap(v, s)) return; const g = Math.atan2(p[0] - b[0], p[1] - b[1]), c = this.beside(T, p, p[0] + sin(g), p[1] + cos(g), 0.8); s.act = 'сдал смену'; if (c) yield s.go(c[0], c[1], { act: 'сдал смену' }); yield s.play('dust', 1.3, 'сдал смену'); this.note('смена');
    }
    // Поменять двоих местами: дело и дорожка остаются, меняются тела и лица
    swap(v, s) {
      const w = s.a, C1 = this.o.crowd, A = v.bod, B = w.bod; if (!A || !B || !v.ps || !w.ps) return false; for (const k of new Set([...Object.keys(v), ...Object.keys(w)])) if (!STAY.has(k)) { const q = v[k]; v[k] = w[k]; w[k] = q; } v.bod = B; B.a = v; B.id = v.q | 0; w.bod = A; A.a = w; A.id = w.q | 0; const D = v.P0, e = V.sub(B.P, D); C1.rebase(v, D, V.len(e) < 0.74 ? e : null); B.soft = this.t + 1.6; C1.rebase(w, A.P);
      const [x, z] = s.T.loc(V.norm(A.P)), f = V.tangent(A.F, s.T.c); s.x = x; s.z = z; s.h = Math.atan2(V.dot(f, s.T.X), V.dot(f, s.T.Z)); s.y = V.len(A.P) - 0.05; s.eye = s.face = null; s.idle(); return true;
    }
  }
  const STAY = new Set(['q', 'ph', 'act', 'lane', 'late', 'soul', 'cart', 'lap', 'step1', 'st', 'st0', 'restT', 'heed', 'pause', 'set', 'kind', 'sk', 'arms', 'bod', 'home0', 'P0', 'look3', 'hy', 'askT', 'calmT', 'shiftT', 'hide', 'name']);
  // Дерево ходока: события приходят сами (hear), здесь — нужды. Не нашлось ничего — остаётся дело, то есть сцена
  const TREE = [
    ['столкновение', q => q.a.jolt || q.a.heed || q.a.soul, () => 'занят'],
    ['нужда: сон', q => HOME[q.M.k] && q.M.night(q.T) && hash01(q.a.q, 91) < 0.68 && q.M.roam(q.a), q => { const M = q.M, a = q.a, T = q.T, [x, z] = T.loc(V.norm(a.P)), e = M.door(T, { x, z, a }); if (!e) return null; const s = M.take(a, RANK.нужда, s => M.sleep(s, e)); if (q.t - (T.wokeT || 0) < 3) s.swift = true; return s; }],
    ['нужда: еда', q => FOOD[q.M.k] && q.M.r.next() < 0.012 && q.M.roam(q.a) && q.M.calm(q.a), q => { const M = q.M, F = FOOD[M.k], T = q.T, [x, z] = T.loc(V.norm(q.a.P)); let e = null, m = 9; for (const b of T.b) if (F[0].test(b.k)) { const d = Math.hypot(b.x - x, b.z - z); if (d < m) { m = d; e = b; } } if (!e) return null; q.a.calmT = q.t + 70; return M.take(q.a, RANK.нужда, s => M.meal(s, e, F)); }]
  ];

  // --- Пьеса места: свои роли, вещи и ход. cast — [[имя роли, житель, x, z, взгляд]…], script — генератор, который начинается заново, когда камера рядом
  class Tale {
    constructor(M, T, name, x, z, r, cast, script) { this.M = M; this.T = T; this.name = name; this.x = x; this.z = z; this.r = r; this.far = 0; this.dir = T.at(x, z); this.cast = cast; this.script = script; this.on = false; this.runs = []; this.things = []; this.shows = []; this.who = {}; this.L = []; this.times = 0; this.rng = new Rng(hash(T.seed, 5151 + x * 7 | 0)); M.add(T, this); }
    wake(t) { this.on = true; for (const q of this.things) this.calm(q); this.tie = this.chainOn = this.fire = null; /* что рисовалось каждый кадр, ставится заново */ this.runs.length = this.things.length = this.shows.length = 0; this.L = this.cast.map(([n, a, x, z, h]) => { const s = this.who[n] = new Soul(this.M, this.T, a, x, z, h || 0, true); s.act = a.act; a.bod = null; a.heed = null; a.sill = false; return s; }); this.runs.push(play(this.script(this, this.who))); }
    sleep() { if (!this.on) return; this.on = false; for (const q of this.things) this.calm(q); for (const s of this.L) if (s.a.soul === s) { s.a.soul = null; s.a.sill = false; } this.L = []; if (this.shut) this.shut(); }
    run(gen) { const q = play(gen); this.runs.push(q); return () => q.over ? 1 : undefined; }
    // вещь на земле: k — модель
    thing(k, x, z, s, h) { const q = { k, x, z, s: s || 1, h: h || 0, y: null, up: 0, tilt: 0, hide: false }; this.things.push(q); return q; }
    lose(q) { const i = this.things.indexOf(q); if (i >= 0) this.things.splice(i, 1); this.calm(q); }
    show(f, secs) { const q = { f, t0: this.M.t, d: secs || 1e9 }; this.shows.push(q); return q; } // рисовать каждый кадр: f(E, t, прошло)
    hush(q) { const i = this.shows.indexOf(q); if (i >= 0) this.shows.splice(i, 1); }
    tell(kind, x, z, who, o) { this.M.tell(kind, this.T.pos(x, z, 0.3), who && who.a, o); }
    // взять ношу и положить
    *lift(s, q) { s.look([q.x, q.z, 0.1]); yield s.play(['take', 0, 1], 0.1, s.act); const t0 = this.M.t; s.st = { do: () => ['take', clamp((this.M.t - t0) / 1.2, 0, 1), 1, NONE] }; yield 0.55; this.lose(q); this.calm(q); s.load = q; yield 0.65; s.idle(); }
    *lay(s, x, z, up) { const q = s.load; if (!q) return null; s.look([x, z, 0.1]); const t0 = this.M.t; s.st = { do: () => ['put', clamp((this.M.t - t0) / 1.1, 0, 1), 1, NONE] }; yield 0.55; s.load = null; q.x = x; q.z = z; q.up = up || 0; q.h = s.h; this.things.push(q); yield 0.55; s.idle(); return q; }
    // Взять ящик q оттуда, где он лежит: w() → [точка, вперёд, вверх]. got — его уже подняли; то же самое наоборот — stow. Стоять надо на расстоянии вытянутых рук (reach)
    *grab(s, q, w, got) { yield* this.grips(s, q, w, true); if (got) got(); this.lose(q); s.load = q; yield 0.73; s.grip = null; s.idle(); return q; }
    *stow(s, w, put) { const q = s.load; if (!q) return null; yield* this.grips(s, q, w, false); const ok = s.load === q; if (ok) { s.load = null; if (put) put(q); } yield 0.6; s.grip = null; s.idle(); return ok ? q : null; }
    *grips(s, q, w, take) { const T = this.T, p = w()[0], O = KS.Orders; s.look(T.loc(V.norm(p))); s.st = NONE; yield 0.3; s.grip = { q, w, take, t0: this.M.t, d: 1.3, sit: O.hold(T.k, s.a.kind).sit(V.len(w()[0]) - (s.y || V.len(p)) + q.dim[1] * 0.35) }; yield take ? 0.57 : 0.69; }
    reach(s, q) { return KS.Orders.hold(this.T.k, s.a.kind).reach + q.dim[0] + 0.01; }
    // выронил: дальше вещь живёт по законам js/things.js — падает, отскакивает, катится под уклон
    fall(s, help) { const q = s.load; if (!q) return null; s.load = null; const T = this.T, W = T.civ.solid, g = s.h + 0.5, d = T.at(s.x, s.z), b = s.a.bod, P = q.P || V.mad(T.pos(s.x, s.z, 0.3), T.vec(sin(g), cos(g), d), 0.3), v = V.mad(V.mad(V.mul(b ? b.v : T.vec(0, 0, d), 0.7), T.vec(sin(g), cos(g), d), 0.35 + 0.3 * this.rng.next()), d, 0.35); this.toss(q, P, v, s.a.F, V.mul(V.norm(T.vec(cos(g), -sin(g), d)), 2.5)); this.M.tell('грохот', T.pos(q.x, q.z, 0.1), s.a, { help }); void W; return q; }
    // вещь q отпущена в точке P со скоростью v
    toss(q, P, v, F, w) { const T = this.T, H = KS.Things.heap(T.civ.solid), e = H.add(q.k, { kind: KS.Things.of(q.k, q.s), P, V: v, F, U: V.norm(P), w, own: this }); e.mine = q; q.body = e.body; q.heap = e; q.heft = null; if (!this.things.includes(q)) this.things.push(q); this.track(q); return q; }
    // где она теперь: пока лежит — на том же месте, что и остановилась
    track(q) { const T = this.T, P = q.body.C, d = V.norm(P), [x, z] = T.loc(d), f = V.tangent(q.body.F, T.c); q.x = x; q.z = z; q.h = Math.atan2(V.dot(f, T.X), V.dot(f, T.Z)); q.up = 0; }
    calm(q) { if (q.body) { KS.Things.heap(this.T.civ.solid).lose(q.heap); q.body = q.heap = null; } }
    // идут следом за вожаком: G — жители, по двое; вожак ждёт отставших
    *follow(lead, G, over) { while (!over()) { G.forEach((s, i) => { const r = 1 + Math.floor(i / 2), o = (i % 2 ? 0.3 : -0.3) * (G.length > 1 ? 1 : 0), g = lead.h, x = lead.x - sin(g) * 0.75 * r + cos(g) * o, z = lead.z - cos(g) * 0.75 * r - sin(g) * o; if (Math.hypot(s.x - x, s.z - z) > (s.leg ? 0.35 : 0.5)) { const v = Math.hypot(s.x - lead.x, s.z - lead.z) > 0.75 * r + 0.7 ? 0.85 : 0.55; if (!s.leg || Math.hypot(s.leg.x - x, s.leg.z - z) > 0.5) s.go(x, z, { v, act: s.act, st: s.gaitSt }); } }); const far = G.some(s => Math.hypot(s.x - lead.x, s.z - lead.z) > 0.75 * Math.ceil(G.length / 2) + 1.6); if (far && lead.leg) lead.a.pause = this.M.t + 0.4; yield 0.25; } }
    act(E, t) {
      const M = this.M, near = E.near(this.T, this); if (!near) { if (this.on && t > (this.seenT || 0) + 4) this.sleep(); return; } this.seenT = t; if (!this.on) this.wake(t); const c0 = now(), dt = M.dt; this.E = E; if (dt) { for (const q of [...this.runs]) { go(q, t); if (q.over) { const i = this.runs.indexOf(q); if (i > 0) this.runs.splice(i, 1); } } if (this.runs[0] && this.runs[0].over) { this.times++; if (!this.quiet) M.note('пьеса: ' + this.name); this.runs[0] = play(this.script(this, this.who)); } for (const s of this.L) { if (KS.Bodies.held(s.a, t)) s.slip(dt); else s.step(t, dt); } } M.ms += now() - c0;
      const T = this.T; for (const s of this.L) { s.a.box = null; if (s.load && s.load.dim && s.a.drop) { s.grip = null; this.fall(s, false); } /* толкнули — ящик выпал */ if (s.away) { s.a.hide = false; continue; } /* его сейчас рисует обоз */ if (s.hide) { s.a.hide = true; continue; } s.a.hide = false; if (s.air) { s.fly(E, t); if (s.load) this.carry(E, s, s.a.P); continue; } const [, h] = s.place(), P = T.stand(E, s.a, s.x, s.z, sin(s.h), cos(s.h), s.pose(), s.act, h + (s.sink || 0)); if (s.load) this.carry(E, s, P); if (s.draw) s.draw(E, t, P, s); }
      for (const q of this.things) if (!q.hide) this.lie(E, q, t); for (const q of [...this.shows]) { if (t - q.t0 > q.d) this.hush(q); else q.f(E, t, t - q.t0); }
    }
    carry(E, s, P) { const a = s.a, H = KS.Orders.kit.hand, q = s.load, up = a.up; if (q.dim && a.box) { q.P = a.box; q.F = a.boxF; E.prop(q.k, q.P, q.s, q.F, up); return; } const m = V.lerp(H(a, 0), H(a, 1), 0.5); q.P = V.mad(m, up, -0.1 * q.s); q.F = a.F; E.prop(q.k, q.P, q.s, a.F, up); }
    lie(E, q, t) { if (q.body) { if (!q.body.still || q.x === undefined) this.track(q); E.prop(q.k, q.body.P, q.s, q.body.F, q.body.U); return; } const T = this.T, d = T.at(q.x, q.z), g = T.floor(d, q.x, q.z); let P = V.mul(d, g + 0.02 + q.up), F = T.vec(sin(q.h), cos(q.h), d), U = d; if (q.tilt) U = V.norm(V.add(V.mul(d, cos(q.tilt)), V.mul(V.cross(d, F), sin(q.tilt)))); E.prop(q.k, P, q.s, V.tangent(F, U), U); }
  }

  KS.Mind = { nameOf, IDLE, find, Mind, Soul, Tale, choose, play, go, ready, RANK, NEWS, FOLK, HOME, wrap, turn };
})(typeof window !== 'undefined' ? window : globalThis);
