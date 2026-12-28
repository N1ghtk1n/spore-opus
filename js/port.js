/* Порты особых планет работают. Судно встало — выдвигают сходни, кран снимает с палубы ящик и ставит на причал, носильщики несут его на склад или к повозке, повозка уходит по дороге.
   Навстречу едет груз на вывоз. У каждого ящика в любой миг ровно одно место (at), поэтому сколько сняли, столько и увезли: см. count().
   Кран, груз и повозки видны издалека, люди — только рядом. Модели — library/, причал и суда — js/roads.js. */
(root => {
  'use strict';
  const KS = root.KS, { V, Rng, hash, clamp, lerp, smooth } = KS, O = KS.Orders, { hold } = O, { SIDE, LOAD, DECK, PIER, moored, cast: men } = KS.Roads, { hand } = O.kit, PRE = 'gyrkhwm', RIG = [...PRE].map(c => KS.Relics.RIG[c]), PI = Math.PI, TAU = PI * 2, { sin, cos } = Math;
  const HI = 2.15, DWELL = 72, BACK = 2.35, wrap = a => Math.atan2(sin(a), cos(a)), half = a => { a = wrap(a); return a > PI / 2 ? a - PI : a < -PI / 2 ? a + PI : a; }; // HI — на какой высоте над водой крюк идёт с грузом; BACK — насколько повозка позади тех, кто её тянет
  const FLAT = { 0: 1, 1: 1, 6: 1 }, HANDS = [[1, 5], [4, 3], [5, 0], [0, 3], [8, 0], 0, null], PULL = [[1, 4], [5, 5], [0, 5], [0, 0], [8, 8], 0, [5, 5]]; // чей груз ставят в два яруса; кто работает в порту; кто тянет повозку
  const SAY = [['сани из света', 'саням'], ['повозку', 'повозке'], ['волокушу', 'волокуше'], ['чёрную телегу', 'телеге'], ['железную телегу', 'телеге'], 0, ['телегу', 'телеге']];

  class Port {
    // store — [x, z, высота пола над водой] или null; sd — с какой стороны маяк: там же стоит повозка
    constructor(T, store, sd) {
      const k = T.k, net = T.civ.net, S = SIDE[k], q = T.quay, l = net.lines.find(l => l.stops.some(s => s && s.t === T)); this.T = T; this.k = k; this.net = net; this.sd = sd; this.store = store; this.boxes = []; this.ids = 0; this.name = PRE[k]; this.r = new Rng(hash(T.seed, 6600)); this.t = -1e9; this.tale = null; this.route = null; this.wains = []; this.ok = !!l; if (!l) return;
      const g = T.loc(l.d[l.stops.findIndex(s => s && s.t === T)]); this.xg = g[0] - S.z; this.zb = g[1] + S.w; this.cells = S.slots.map(([x, z]) => [g[0] - z, g[1] - x]); const cx = this.cx = this.cells.reduce((a, c) => a + c[0], 0) / this.cells.length + 1.6, cz = this.cz = q + 0.55;
      const pad = (dir, x, z, mx, mz, dx, dz) => ({ kind: 'quay', dir, x, z, y: PIER + 0.02, man: [mx, mz], dock: [dx, dz], box: null, res: null }); // man — куда встаёт носильщик, dock — причальный
      this.pads = [pad('in', cx + 2.6, q + 0.35, 1, 0, cx + 2.05, q + 0.55), pad('in', cx + 2.45, q + 0.98, 1, 0, cx + 1.98, q + 0.8), pad('out', cx + 2, q + 2.2, 1, 0, cx + 1.62, q + 1.8), pad('out', cx + 1.42, q + 2.38, 1, 0, cx + 1.3, q + 1.86)];
      this.nooks = []; if (store) for (const s of [1, -1]) for (let f = 0; f < (FLAT[k] ? 2 : 1); f++) for (const v of [-0.23, 0, 0.23]) this.nooks.push({ kind: 'store', dir: s > 0 ? 'in' : 'out', x: store[0] + v, z: store[1] + 1.1 * s, y: store[2] + 0.01 + f * LOAD[k][2] * 1.02, man: [0, -s], tier: f, box: null, res: null });
      const R = RIG[k]; this.C = { g: 1.6, R: R.r, y: HI, lean: 0, box: null, yaw: 0, wind: 0, sway: 0, vg: 0, to: null, mt: 0 }; T.port = this; T.crew = null;
    }
    // --- места
    at(x, z, y) { return V.mul(this.T.at(x, z), this.net.sea + y); }
    make(dir) { const [s, h, t] = LOAD[this.k]; return { k: this.name + 'load', s, dim: [h, t], id: ++this.ids, dir, at: '', res: null }; }
    // место sp в мире: [точка, вперёд, вверх]
    spot(sp) { const T = this.T; if (sp.wain) { const [P, F, U] = sp.wain.pose || this.seat(sp.wain), [sx, sz, o] = RIG[this.k].slot, X = V.cross(U, F); return [V.mad(V.mad(V.mad(P, X, sx * sp.u), F, o + sz * sp.v), U, RIG[this.k].bed + 0.005), F, U]; } if (sp.deck !== undefined) { const h = this.ship; if (!h) return null; const c = SIDE[this.k].slots[sp.deck]; return [V.mad(V.mad(V.mad(h.P, h.X, c[0]), h.U, this.net.bed().slots[sp.deck]), h.F, c[1]), h.F, h.U]; } const d = T.at(sp.x, sp.z); return [V.mul(d, this.net.sea + sp.y), sp.F ? V.tangent(sp.F, d) : T.vec(0, 1, d), d]; }
    // где встать, чтобы дотянуться до места sp; e — ближе какой точки
    stand(sp, r, e) { const T = this.T; if (sp.wain) { const [P, F, U] = this.spot(sp), X = V.cross(U, F), W = KS.Relics.WORKS[this.name + 'wain'].w / 2, l = Math.max(r, W - RIG[this.k].slot[0] + 0.17); return T.loc(V.norm(V.mad(P, X, l * sp.u))); } const m = sp.man; return [sp.x + m[0] * r, sp.kind === 'store' ? sp.z + m[1] * Math.max(r, 0.36) : sp.z + m[1] * r]; }
    // счёт: сколько пришло, снято, увезено, пропало и лежит сейчас. Приход минус расход всегда равен тому, что на виду
    count() { const c = { in: 0, out: 0 }; for (const b of this.boxes) c[b.dir]++; return { ...this.sum, now: c, ok: c.in === this.sum.base.in + this.sum.taken - this.sum.sent - this.sum.lost.in && c.out === this.sum.base.out + this.sum.came - this.sum.given - this.sum.lost.out }; }
    add(dir, at, sp) { const b = this.make(dir); b.at = at; this.boxes.push(b); if (sp) sp.box = b; return b; }
    drop(b) { const i = this.boxes.indexOf(b); if (i >= 0) this.boxes.splice(i, 1); }
    // груз на палубе судна i линии l: [ящик или пусто, …]; пока порт никто не видел — полный
    cargo(l, i) { const H = l.hold || (l.hold = []); return H[i] || (H[i] = SIDE[this.k].slots.map(() => this.make('in'))); }

    // камера пришла: что было в руках и на крюке, уже донесли; повозка и склад — как после обычного дня
    reset() {
      const r = this.r, all = [...this.pads, ...this.nooks, ...this.wains.flatMap(w => w.slots)]; this.C.box = null; this.C.to = null; this.C.g = 1.6; this.C.R = RIG[this.k].r; this.C.y = HI; for (const sp of all) sp.res = null; for (const b of [...this.boxes]) { b.res = null; if (b.at === 'hand' || b.at === 'hook' || b.at === 'ground') this.drop(b); }
      if (!this.woke) { this.woke = true; const w = this.wains[0]; for (const dir of ['in', 'out']) { const L = this.nooks.filter(n => n.dir === dir), n = dir === 'out' ? 2 + r.int(2) : r.int(3); for (let i = 0; i < Math.min(n, L.length); i++) this.add(dir, 'store', L[i]); } if (w) { w.st = 'here'; for (const sp of w.slots) if (r.next() < 0.75) this.add('out', 'cart', sp); this.wains[1].st = 'gone'; this.wains[1].t = 0; } }
      const c = { in: 0, out: 0 }; for (const b of this.boxes) c[b.dir]++; this.sum = { base: c, taken: 0, given: 0, sent: 0, came: 0, lost: { in: 0, out: 0 } };
    }

    // --- сходни: выдвинуты, пока судно меняет груз. slide: 0 — лежат на причале, 1 — на борту
    slide(s, D) { return s < 0 ? 0 : smooth(2, 4, s) * (1 - smooth(D - 5, D - 3, s)); }
    gang(t) {
      const c = this.G; if (c && c.t === t) return c; const T = this.T, M = moored(T, t), S = SIDE[this.k], q = T.quay, V2 = this.ship = M && this.net.hull(M.l, M.i, M.j, t), slide = M ? this.slide(M.s, M.D) : 0, zi = q + 1.38 - 1.04 * slide, ya = PIER + 0.055, rise = smooth(0.15, 0.7, slide), A = this.at(this.xg, zi, ya); let e = this.at(this.xg, zi - S.l, lerp(ya, S.top + 0.055 + 0.07 * (1 - smooth(0.85, 1, slide)), rise)), end = null;
      if (V2) { end = V.mad(V.mad(V.mad(V2.P, V2.X, -(S.w - 0.1)), V2.U, S.top + 0.055), V2.F, S.z); e = V.lerp(e, end, smooth(0.85, 1, slide)); } const d = V.norm(A), F = V.norm(V.sub(e, A)), X = V.norm(V.cross(d, F)); return this.G = { t, M, s: M ? M.s : -1, V2, slide, A, end, P: V.mad(A, F, S.l / 2), F, U: V.cross(F, X) };
    }
    // пол под ногами того, кто на сходнях и на палубе; на причале — обычный
    tread(x, z) { const G = this.G, T = this.T, q = T.quay, zb = this.zb; if (!G || !G.V2 || z > q + 0.42) return 0; const r0 = V.len(G.A), r1 = V.len(G.end), z0 = zb - 0.1, d = T.at(x, z), V2 = G.V2; return z > z0 ? lerp(lerp(r1, r0, (z - z0) / (q + 0.36 - z0)), this.net.sea + PIER, smooth(q + 0.28, q + 0.42, z)) : lerp(r1, (V.dot(V2.P, V2.U) + DECK[this.k]) / V.dot(d, V2.U), smooth(z0, z0 - 0.34, z)); }

    // --- кран. g — куда повёрнута стрела (0 — к берегу, растёт к востоку; через берег она не ходит), R — вылет, y — крюк над водой
    foot() { return this.at(this.cx, this.cz, PIER); }
    polar(P) { const T = this.T, B = this.foot(), d = V.norm(B), Q = V.mul(V.norm(P), V.len(B) + RIG[this.k].h), e = V.sub(Q, B), x = V.dot(e, T.vec(1, 0, d)), z = V.dot(e, T.vec(0, 1, d)); return [(Math.atan2(x, z) + TAU) % TAU, clamp(Math.hypot(x, z), 1.9, 3)]; }
    // повернуть к месту sp и вести крюк на высоту y(); части движения ложатся внахлёст. Место может качаться вместе с судном — крюк идёт за ним
    aim(t, sp, y, d0) { const C = this.C, f = { g: C.g, R: C.R, y: C.y, yaw: C.yaw }, S = sp && this.spot(sp), [g] = S ? this.polar(S[0]) : [sp ? C.g : 1.6]; /* судна уже нет — стрела остаётся, где была */ C.to = { sp, y, f, t, d0: d0 || 0, Tg: Math.abs(g - C.g) < 0.03 ? 0.2 : Math.abs(g - C.g) / 0.75 + 0.5, Ty: 0 }; C.to.Ty = Math.abs(y() - C.y) / 0.95 + 0.25; }
    swing(t, dt) {
      const C = this.C, m = C.to; if (!m) return; const S = m.sp && this.spot(m.sp); if (m.sp && !S) return; const [g, R] = S ? this.polar(S[0]) : [1.6, RIG[this.k].r], a = smooth(0, m.Tg, t - m.t - m.d0), b = smooth(0, m.Ty, t - m.t), g0 = C.g, y0 = C.y; C.g = lerp(m.f.g, g, a); C.R = lerp(m.f.R, R, a); C.y = lerp(m.f.y, m.y(), b);
      if (C.box) { const w = S ? Math.atan2(V.dot(S[1], this.T.X), V.dot(S[1], this.T.Z)) : 0; C.yaw = m.f.yaw + half(w - m.f.yaw) * a; } if (dt) { const v = (C.g - g0) / dt; C.vg = lerp(C.vg, v, 1 - Math.exp(-dt * 2)); C.sway += (C.vg - v) * dt * 0.5 - C.sway * dt * 1.8; C.wind += (Math.abs(C.g - g0) * 2.4 + (C.y - y0) * 5); C.busy = Math.abs(C.g - g0) + Math.abs(C.y - y0) > dt * 0.02; }
    }
    done(t) { const m = this.C.to; return !m || t >= m.t + Math.max(m.Ty, m.Tg + m.d0) ? 1 : undefined; }
    top(sp) { const b = this.spot(sp); return b ? V.len(b[0]) + LOAD[this.k][2] + 0.03 - this.net.sea : HI; }
    jib() { const T = this.T, C = this.C, B = this.foot(), d = V.norm(B), q = RIG[this.k], f = T.vec(sin(C.g), cos(C.g), d), n = (C.R - q.r) / q.h, U = V.add(V.mul(d, cos(n)), V.mul(f, sin(n))), F = V.sub(V.mul(f, cos(n)), V.mul(d, sin(n))), tip = V.mad(V.mad(B, U, q.h), F, q.r), u = V.norm(tip), hook = V.mad(V.mul(u, this.net.sea + C.y), V.cross(u, f), C.sway * 0.16); return { B, U, F, d, tip, u, hook, f }; }
    rig(E, t, near) {
      const p = this.name, C = this.C, T = this.T, J = this.jib(), q = RIG[this.k]; E.prop(p + 'boom', J.B, 1, J.F, J.U); if (!near) return; const top = V.mad(J.hook, J.u, 0.16), a = V.sub(J.tip, top), l = V.len(a), u = V.mul(a, 1 / l), f = V.tangent(J.f, u), n = Math.ceil(l / 0.2); for (let i = 1; i <= n; i++) E.prop(p + 'rope', V.mad(J.tip, u, -0.2 * i), 1, f, u); E.prop(p + 'hook', J.hook, 1, f, u);
      const w = V.mad(this.at(this.cx, this.cz + q.w[1] + 0.05, PIER), J.d, q.w[0]), z = T.vec(0, 1, J.d), x = V.cross(J.d, z); E.prop(p + 'winch', w, 1, z, V.add(V.mul(J.d, cos(C.wind)), V.mul(x, sin(C.wind)))); this.axle = V.mad(w, z, 0.02);
      if (C.box) { const d = J.u, b = this.hung = V.mad(J.hook, u, -LOAD[this.k][2] - 0.03); E.prop(C.box.k, b, C.box.s, T.vec(sin(C.yaw), cos(C.yaw), d), u); }
    }

    // --- повозка: где она стоит и как едет. Её путь — кольцо: от стоянки на дорогу, по ней вокруг и назад, с разворотом у пристани
    lane() {
      const T = this.T, net = this.net, R = net.R, p = this.park; if (!p) return; const [px, pz] = p, s = Math.sign(px), zc = pz - 3.1, xs = px - s * 2.45;
      for (const ring of net.rings) {
        const n = ring.d.length, L = ring.d.map(d => V.dist(d, T.c) * R < T.T + 14 ? T.loc(d) : null), cross = (z, up) => { const r = []; for (let i = 0; i < n; i++) { const a = L[i], b = L[(i + 1) % n]; if (a && b && Math.abs(a[0]) < 6 && (up ? a[1] <= z && b[1] > z : a[1] >= z && b[1] < z)) r.push(i); } return r; }; let i0 = -1, i1 = -1, loop = 90; for (const e of cross(zc + 2.4, false)) for (const u of cross(pz + 0.4, true)) { const l = (u - e + n) % n; if (l > 4 && l < loop) { loop = l; i0 = u; i1 = e; } } if (i0 < 0) continue; const a = (i0 + 4) % n, m = ((i1 - a) % n + n) % n; if (m < 30) continue;
        const arc = [[xs, zc + 0.8], [xs, zc]]; for (let i = 1; i < 8; i++) { const g = i / 8 * PI; arc.push([px - s * 1.225 - s * 1.225 * cos(g), zc - 1.225 * sin(g)]); } arc.push([px, zc], [px, zc + 0.8], [px, zc + 1.6], [px, pz - 0.6], [px, pz], [px, pz + 0.7]); let D = [ring.d[i1], ...arc.map(c => T.at(c[0], c[1])), ring.d[a]]; const step = 0.45, Q = []; let c = 0; for (let i = 0; i + 1 < D.length; i++) { const l = V.dist(D[i], D[i + 1]) * R; for (; c < l; c += step) Q.push(V.norm(V.lerp(D[i], D[i + 1], c / l))); c -= l; }
        for (let j = 0; j < 4; j++) { const O1 = Q.slice(); for (let i = 1; i + 1 < Q.length; i++) Q[i] = V.norm(V.add(V.mul(O1[i], 0.5), V.mul(V.add(O1[i - 1], O1[i + 1]), 0.25))); } const home = T.at(px, pz); let h = 0; Q.forEach((d, i) => { if (V.dist(d, home) < V.dist(Q[h], home)) h = i; }); const v = ring.step / step, S = [], add = (d, y) => S.push([d, y]); for (let i = h; i < Q.length; i++) add(Q[i], null); for (let j = 0; j < Math.floor(m * v); j++) { const e = a + j / v, i = Math.floor(e) % n, u = e - Math.floor(e); add(V.norm(V.lerp(ring.d[i], ring.d[(i + 1) % n], u)), [i, u]); } for (let i = 0; i < h; i++) add(Q[i], null);
        this.route = { ring, S, r: { d: S.map(q => q[0]), y: null, len: S.length * step, step }, src: null, a: a * ring.step, b: i1 * ring.step, split: (S.length - h) * step }; this.level(); break;
      }
      if (this.route) for (let i = 0; i < 2; i++) { const w = { st: i ? 'gone' : 'here', t: 0, i, slots: [], L: men(this.k, hash(this.T.seed, 6700 + i), PULL[this.k], 'возчик'), troop: null, pose: null, bod: null }; for (const v of [-1, 1]) for (const u of [1, -1]) w.slots.push({ kind: 'cart', wain: w, u, v, box: null, res: null }); this.wains.push(w); }
    }
    // Чужие обозы на том же кольце. Их путь — от нуля до длины кольца; r1 позади и r2 впереди точки v никого — можно вливаться. Пока у пристани разворачивается обоз, повозка на узкую петлю не выходит
    busy(v, r1, r2, t) { const R = this.route.ring, len = R.len; for (const g of this.net.troops) if (g.ring === R) { const s = g.s + t * g.v - g.lag, l = g.q.len || g.L.length, x = (((s - v) % len) + len * 1.5) % len - len / 2; if (x > -r1 && x < r2 + l) return true; } return false; }
    level() { const q = this.route, y = q.ring.y; if (q.src === y) return; q.src = y; const Y = q.r.y = new Float32Array(q.S.length), n = Y.length, g = this.net; for (let i = 0; i < n; i++) { const [d, m] = q.S[i]; Y[i] = m ? lerp(y[m[0]], y[(m[0] + 1) % y.length], m[1]) : g.level(d); } for (let i = 1; i < n; i++) Y[i] = Math.max(Y[i], Y[i - 1] - 0.36); for (let i = n - 1; i; i--) Y[i - 1] = Math.max(Y[i - 1], Y[i] - 0.36); }
    put(s) { const [d, h, f] = this.net.on(this.route.r, s), F = V.tangent(f, d); return [V.mul(d, h + 0.05), F, d]; }
    seat(w) { const s = w.troop ? w.s : 0, a = this.put(s - BACK + 0.85), b = this.put(s - BACK - 0.85), P = V.lerp(a[0], b[0], 0.5), F = V.norm(V.sub(a[0], b[0])), U = V.norm(V.cross(F, V.cross(V.norm(P), F))); return [P, F, U]; }
    // место возчика i у оглобли
    yoke(w, i) { const [P, F, U] = this.seat(w), [x, , z] = RIG[this.k].bar, Q = V.mad(V.mad(P, F, z - 0.08), V.cross(U, F), i ? x + 0.12 : -x - 0.12); return [Q, F, U]; }
    grip(w) { const [P, F, U] = w.pose, [x, y, z] = RIG[this.k].bar; return (a, loc) => { const X = V.cross(U, F), s = V.dot(V.sub(a.P, P), X) > 0 ? x : -x, e = loc(V.mad(V.mad(V.mad(P, F, z - 0.05), U, y), X, s)), r = e[0] > 0; return ['reach', 0, 1, { [r ? 'r' : 'l']: e, lean: w.troop ? 0.2 : 0.02, load: 0.8 }]; }; }
    load(E, w) { const [P, F, U] = w.pose = this.seat(w), n = this.name + 'wain', M = KS.Relics.WORKS[n], B = this.net.o.crowd; E.prop(n, P, 1, F, U); if (M.lamps && E.shine) E.shine(M, P, F, U, 1, V.dist(P, E.eye), E.dark ? E.dark(V.norm(P)) : 0, 0.4); B.cart(w, P, F, U, M.w, M.d); for (const sp of w.slots) if (sp.box) { const [p, f, u] = this.spot(sp); E.prop(sp.box.k, p, sp.box.s, f, u); } }
    // тронулись: дальше повозка — такой же обоз, как другие (js/roads.js, Net.act)
    leave(w, t) { const net = this.net, self = this, v = KS.Roads.PACE[this.k][0]; w.st = 'out'; w.s = 0; w.t = t; w.troop = { ring: this.route.r, base: this.route.ring, S: this.route.S, q: { who: PULL[this.k], len: 4.4, f: (E, L, at, t) => { w.s = w.troop.s + t * w.troop.v - w.troop.lag; self.load(E, w); L.forEach((a, i) => { const q = self.yoke(w, i); E.man(a, q[0], q[1], q[2], { do: self.grip(w) }, w.st === 'out' ? 'увозит груз по дороге' : 'везёт груз в порт'); }); } }, id: 900 + w.i, lag: 0, rate: 0.2, jog: null, side: 0.35, tt: -9, bod: null, s: -t * v, v, L: w.L }; net.troops.push(w.troop); }
    stop(w) { const L = this.net.troops, i = L.indexOf(w.troop); if (i >= 0) L.splice(i, 1); w.troop = null; w.s = 0; }
    // повозки в пути: ушедшая с глаз увезла груз, а возвращается уже с новым. Доехавшая встаёт на стоянку
    roll(E, t) {
      if (!this.route || !this.net.troops) return; this.level(); const len = this.route.r.len, eye = E.eye; for (const w of this.wains) {
        if (w.troop) { const g = w.troop; w.s = g.s + t * g.v - g.lag; { const r = this.route, loop = ((r.a - r.b) % r.ring.len + r.ring.len) % r.ring.len; g.halt = w.st === 'in' && w.s > r.split - 2.6 && w.s < r.split + 0.4 && this.busy(r.b, 0.5, loop + 0.5, t); } const P = this.put(w.s)[0], far = V.dist(P, eye) > 88 || V.dot(P, eye) < this.net.R * this.net.R * 0.86; if (w.st === 'out' && (far && w.s > 12 || w.s > len * 0.5)) { for (const sp of w.slots) if (sp.box) { this.drop(sp.box); if (sp.box.dir === 'in') this.sum.sent++; else this.sum.given++; sp.box = null; } if (far) { this.stop(w); w.st = 'gone'; w.t = t; } else { w.st = 'in'; this.fill(w); } } if (w.st === 'in' && w.troop && w.s >= len - 0.02) { this.stop(w); w.st = 'here'; w.t = t; } }
        else if (w.st === 'gone' && t > w.t + 6 && !this.wains.some(o => o !== w && (o.st === 'here' || o.st === 'in' || o.st === 'out' && o.s < 9))) { let s = Math.max(12, len - 60); while (s > 12 && V.dist(this.put(s)[0], eye) < 84 && V.dot(this.put(s)[0], eye) > this.net.R * this.net.R * 0.9) s -= 3; const m = this.route.S[Math.min(this.route.S.length - 1, Math.floor(s / this.route.r.step))][1]; if (!m || this.busy((m[0] + m[1]) * this.route.ring.step, 9, 9, t)) { w.t = t - 4.5; continue; } this.leave(w, t); w.st = 'in'; w.troop.s = s - t * w.troop.v; w.troop.rate = 1; w.s = s; this.fill(w); }
      }
    }
    // повозка на стоянке — препятствие и для дороги: иначе носильщик ищет путь сквозь неё. Клетки, где встают к грузу и к оглоблям, свободны
    wall(w) {
      const T = this.T, on = w && w.pose ? w : null; if (this.shut === on) return; this.shut = on; if (this.was) for (const [k, v] of this.was) T.occ[k] = v; this.was = null; if (!on) return;
      const [P, F] = w.pose, [x, z] = T.loc(V.norm(P)), M = KS.Relics.WORKS[this.name + 'wain'], G = [...w.slots.map(q => this.stand(q, 0.3)), ...[0, 1].map(i => T.loc(V.norm(this.yoke(w, i)[0])))]; this.was = []; T.rect(x, z, V.dot(F, T.X), V.dot(F, T.Z), M.w - 0.1, M.d, k => { const m = T.mid(k); if (T.occ[k] !== 3 && G.every(g => Math.hypot(g[0] - m[0], g[1] - m[1]) > 0.29)) { this.was.push([k, T.occ[k]]); T.occ[k] = 3; } });
    }
    fill(w) { const n = 2 + this.r.int(3); w.slots.forEach((sp, i) => { sp.res = null; if (i < n && !sp.box) { this.add('out', 'cart', sp); this.sum.came++; } }); }

    // --- всё, что видно и без людей. Зовёт js/roads.js раз в кадр
    draw(E, t) {
      if (!this.ok) return; if (!this.sum) this.reset(); const dt = clamp(t - this.t, 0, 0.3); this.roll(E, t); const p0 = this.at(this.cx, this.T.quay, 0), z = E.see(p0, 330); if (z) { const G = this.gang(t), d = V.dist(p0, E.eye), near = d < 130; if (this.tale && this.tale.on) this.swing(t, dt); E.prop(this.name + 'plank', G.P, 1, G.F, G.U); this.rig(E, t, near); if (near) { for (const sp of this.pads) if (sp.box) this.show(E, sp); for (const sp of this.nooks) if (sp.box) this.show(E, sp); } let here = null; for (const w of this.wains) if (w.st === 'here') { this.load(E, w); here = w; } this.wall(here); } this.t = t;
    }
    show(E, sp) { const [P, F, U] = this.spot(sp); E.prop(sp.box.k, P, sp.box.s, F, U); }

    // --- что нужно сделать носильщику: сначала поднять уроненное, потом освободить причал, потом разгрузить повозку, подать вывоз к крану и догрузить повозку
    task(s) {
      const w = this.wains.find(w => w.st === 'here' && !w.go), free = L => L.filter(q => !q.box && !q.res && !(q.tier && !this.nooks.find(n => n.x === q.x && n.z === q.z && !n.tier).box)), cart = () => w ? free(w.slots)[0] : null, bay = dir => free(this.nooks.filter(n => n.dir === dir))[0], pad = () => free(this.pads.filter(p => p.dir === 'out'))[0], ripe = q => q.box && !q.box.res && !(q.tier === 0 && this.nooks.some(n => n.tier && n.x === q.x && n.z === q.z && (n.box || n.res)));
      const end = b => b.dir === 'in' ? cart() || bay('in') : pad() || bay('out'); for (const b of this.boxes) if (b.at === 'ground' && !b.res && b.body && b.body.still) { const to = end(b); if (to) return { b, to, from: null }; }
      const near = L => L.sort((a, b) => { const u = this.stand(a, 0.4), v = this.stand(b, 0.4); return Math.hypot(u[0] - s.x, u[1] - s.z) - Math.hypot(v[0] - s.x, v[1] - s.z); }); const L = [];
      for (const q of near(this.pads.filter(q => q.dir === 'in' && ripe(q)))) { const to = end(q.box); if (to) L.push([0, q, to]); } if (w) for (const q of near(w.slots.filter(q => ripe(q) && q.box.dir === 'out'))) { const to = end(q.box); if (to) L.push([Math.hypot(s.x - (this.park || [0, 0])[0], s.z - (this.park || [0, 0])[1]) < 4 ? -1 : 1, q, to]); }
      const p = pad(); if (p) for (const q of near(this.nooks.filter(q => q.dir === 'out' && ripe(q)))) L.push([1.5, q, p]); const c = cart(); if (c) for (const q of near(this.nooks.filter(q => q.dir === 'in' && ripe(q)))) L.push([2, q, c]); if (!L.length) return null; L.sort((a, b) => a[0] - b[0]); return { b: L[0][1].box, from: L[0][1], to: L[0][2] };
    }
    // дойти до точки a у места sp. В склад ведёт проезд: до ворот дорогу ищут, внутри идут прямо; выходят так же
    *walk(s, a, o) {
      const B = this.store, sd = this.sd, inside = (x, z) => B && Math.abs(x - B[0]) < 2.5 && Math.abs(z - B[1]) < 1.2, gate = [B && B[0] + sd * 2.75, B && B[1] + (s.load ? -0.2 : 0.2) * sd], i0 = inside(s.x, s.z), i1 = inside(a[0], a[1]);
      if (i0 && i1) return yield s.go(a[0], a[1], { ...o, pts: [[s.x, s.z], [s.x, B[1] + clamp(s.z - B[1], -0.3, 0.3)], [a[0], B[1] + clamp(a[1] - B[1], -0.3, 0.3)], a] }); if (i0) { if ((yield s.go(gate[0], gate[1], { ...o, pts: [[s.x, s.z], [s.x, gate[1]], gate] })) === 2) return 2; }
      if (i1) { if ((yield s.go(gate[0], gate[1], o)) === 2) return 2; return yield s.go(a[0], a[1], { ...o, pts: [[s.x, s.z], [a[0], gate[1]], a] }); } return yield s.go(a[0], a[1], o);
    }
    word(sp) { return sp.kind === 'quay' ? 'к крану' : sp.kind === 'store' ? 'на склад' : 'к ' + SAY[this.k][1]; }
    *porter(c, s, i) {
      const T = this.T, home = [s.x, s.z]; for (;;) {
        let lay = null; const j = this.task(s); if (!j) { if (Math.hypot(s.x - home[0], s.z - home[1]) > 1) { yield* this.walk(s, home, { act: 'ждёт груза' }); } s.look([this.cx, this.cz]); s.act = 'ждёт груза'; yield s.play(c.rng.next() < 0.3 ? 'wipe' : null, 1 + c.rng.next(), 'ждёт груза'); continue; }
        const { b, from, to } = j; b.res = s; to.res = b; const r = c.reach(s, b), where = () => { if (from) return this.stand(from, r); const [x, z] = T.loc(V.norm(b.body.C)), l = Math.hypot(s.x - x, s.z - z) || 1; return [x + (s.x - x) / l * r, z + (s.z - z) / l * r]; }, free = () => { b.res = null; if (to.res === b) to.res = null; };
        let a = where(); s.eye = null; if ((yield* this.walk(s, a, { v: 0.72, act: b.dir === 'in' ? 'идёт за грузом с судна' : 'идёт за грузом для судна' })) === 2 || (from ? from.box !== b : b.at !== 'ground') || Math.hypot(s.x - a[0], s.z - a[1]) > 0.6) { free(); yield 0.8; continue; }
        s.act = 'поднимает груз'; yield* c.grab(s, b, () => from ? this.spot(from) : b.body ? lay = [b.body.P, b.body.F, b.body.U] : lay, () => { if (from) { from.box = null; } b.at = 'hand'; b.by = s; }); const say = 'несёт груз ' + this.word(to); s.act = say; let tries = 0, ok = false;
        while (s.load === b && tries++ < 4) { a = this.stand(to, r); if (!to.wain && a[1] > T.pier + 0.6 && c.rng.next() < 0.05) { s.go(a[0], a[1], { v: 0.6, act: say }); yield 1.5 + 2 * c.rng.next(); if (s.load === b) { s.leg = null; c.fall(s, false); yield s.play('fall', 0.01); s.idle(); yield s.play('scare', 0.8, 'уронил груз'); break; } } if ((yield* this.walk(s, a, { v: 0.6, act: say })) === 1) { ok = true; break; } yield 0.6; }
        if (ok && s.load === b) { s.act = 'ставит груз'; yield* c.stow(s, () => this.spot(to), q => { to.box = q; to.res = null; q.at = to.kind; q.res = null; q.by = null; }); }
        if (s.load === b) { c.fall(s, false); yield 0.6; } if (b.at === 'hand' || b.at === 'ground') { b.at = 'ground'; free(); yield 1; } b.res = null;
      }
    }
    // уроненное: лежит — можно поднять, уплыло — пропало
    spills(t) { for (const b of [...this.boxes]) { if (b.at === 'hand' && b.by && b.by.load !== b && b.body) { b.at = 'ground'; b.by = null; b.lie = t; } if (b.at === 'ground' && b.body && !b.res) { if (b.body.still) { const [x, z] = this.T.loc(V.norm(b.body.C)); if (this.T.openCell(x, z) >= 0) b.lie = t; } if (t - b.lie > 25) { this.sum.lost[b.dir]++; this.drop(b); this.tale.lose(b); } } } }

    // --- судно у причала: матрос на палубе, причальный на берегу, крановщик у ворота. Каждый шаг — пока хватает времени
    *visit(c, w, M) {
      const { rig, dock, win } = w, T = this.T, q = T.quay, xg = this.xg, zb = this.zb, l = M.l, i = M.i, H = this.cargo(l, i), left = () => { const m = moored(T, c.M.t); return m && m.i === i && m.l === l ? m.D - m.s : 0; }, sea = [xg, q - 3], C = this.C, get = n => ({ deck: n, get box() { return H[n]; }, set box(b) { H[n] = b; } }), deck = H.map((_, n) => get(n)); for (const b of H) if (b) { b.dir = 'in'; b.at = 'deck'; }
      const slide = () => this.gang(c.M.t).slide, by = n => { const a = this.cells[n], x = xg - a[0], z = zb - 0.34 - a[1], k = Math.hypot(x, z) || 1, r = Math.max(0.34, hold(this.k, rig.a.kind).reach); return [a[0] + x / k * r, a[1] + z / k * r]; }, off = { over: false };
      // матрос: сходни, палуба, назад
      const aboard = c.run((function* () {
        const push = { do: ['take', 0.44, 1], sit: hold(T.k, rig.a.kind).sit(0.1), stoop: 1, yaw: 0, walk: 1 }, bed = this.name; void bed; yield rig.go(xg, q + 1.56, { act: 'спешит к сходням', v: 0.8 }); rig.tread = (x, z) => this.tread(x, z); if (left() < 50) return; rig.look(sea); rig.st = push; rig.act = 'выдвигает сходни'; yield () => { rig.x = xg; rig.z = q + 1.56 - 1.04 * slide(); return slide() > 0.995 ? 1 : undefined; }; rig.idle(); const p = by(0), way = [[xg, rig.z], [xg, zb - 0.12], p]; yield rig.go(p[0], p[1], { pts: way, act: 'поднимается на борт' }); rig.look(this.cells[0]); rig.act = 'ждёт крюка';
        yield () => off.over || left() < 9.5 ? 1 : undefined; const a = [rig.x, rig.z], e = [xg, q + 0.52]; yield rig.go(e[0], e[1], { pts: [a, [xg, zb - 0.12], e], act: 'сходит на причал', v: 0.8 }); rig.look(sea); yield () => left() < 5.1 ? 1 : undefined; rig.st = push; rig.act = 'убирает сходни'; yield () => { rig.x = xg; rig.z = q + 1.56 - 1.04 * slide(); return slide() < 0.005 || !this.G.M ? 1 : undefined; }; rig.idle(); rig.tread = null; rig.look(sea); yield rig.play('hail', 2.4, 'машет вслед судну'); rig.eye = null; yield rig.go(c.base.rig[0], c.base.rig[1], { act: 'ждёт судно' });
      }).call(this));
      const hook = () => this.jib().hook, both = (a, loc) => { const h = loc(this.C.box ? V.mad(hook(), V.norm(hook()), -LOAD[T.k][2] * 0.5) : hook()); return ['reach', 0, 1, { r: V.add(h, [0.12, 0, 0]), l: V.add(h, [-0.12, 0, 0]), load: 0.3 }]; };
      const M1 = c.M, now = () => M1.t, up = () => HI, tend = sp => sp.deck === undefined ? dock : rig, wait = () => t => this.done(t), stand = function* (sp) { const s = tend(sp); if (s === dock) { if (Math.hypot(dock.x - sp.dock[0], dock.z - sp.dock[1]) > 0.12) { yield dock.go(sp.dock[0], sp.dock[1], { act: 'идёт принимать груз', v: 0.6 }); } dock.look([sp.x, sp.z]); dock.act = 'ждёт крюка'; } else { const p = by(sp.deck); if (Math.hypot(rig.x - p[0], rig.z - p[1]) > 0.12) yield rig.go(p[0], p[1], { pts: [[rig.x, rig.z], p], act: 'идёт по палубе', v: 0.4 }); rig.look(this.cells[sp.deck]); } }.bind(this);
      const take = function* (sp) { const go = c.run(stand(sp)); this.aim(now(), sp, up); win.act = 'крутит ворот'; yield wait(); this.aim(now(), sp, () => this.top(sp)); yield [wait(), go]; const s = tend(sp); s.st = { do: both }; s.act = 'цепляет груз крюком'; yield 0.75; const b = sp.box, w = this.spot(sp); sp.box = null; sp.res = null; b.at = 'hook'; C.box = b; if (w) C.yaw = Math.atan2(V.dot(w[1], T.X), V.dot(w[1], T.Z)); if (sp.deck !== undefined) { this.boxes.push(b); this.sum.taken++; } yield 0.15; s.idle(); return b; }.bind(this);
      const give = function* (sp) { sp.res = C.box; const go = c.run(stand(sp)); this.aim(now(), sp, up, 0.8); yield wait(); this.aim(now(), sp, () => this.top(sp)); yield [wait(), go]; const s = tend(sp); s.st = { do: both }; s.act = 'отцепляет груз'; yield 0.55; const b = C.box; C.box = null; sp.box = b; sp.res = null; b.at = sp.deck === undefined ? 'quay' : 'deck'; if (sp.deck !== undefined) { this.drop(b); this.sum.given++; } yield 0.15; s.idle(); s.act = 'груз на месте'; this.aim(now(), sp, up); yield 0.5; }.bind(this);
      // снял — поставил на место снятого новый; пока вывоз ещё несут, снимает следующий, а потом ждёт
      this.aim(now(), deck[0], up); win.act = 'крутит ворот'; yield () => slide() > 0.99 || left() < 25 ? 1 : undefined; const fresh = H.map(() => false); while (left() > 20 && !fresh.every(Boolean)) {
        const o = this.pads.find(p => p.dir === 'out' && p.box && !p.box.res), hole = H.findIndex(b => !b), full = H.findIndex((b, i) => b && !fresh[i]), pad = this.pads.find(p => p.dir === 'in' && !p.box && !p.res);
        if (o && hole >= 0) { const b = o.box; b.res = c; yield* take(o); b.res = null; yield* give(deck[hole]); fresh[hole] = true; } else if (full >= 0 && pad && left() > 24) { yield* take(deck[full]); yield* give(pad); } else yield 0.5;
      }
      off.over = true; this.aim(now(), null, up); yield aboard; win.act = 'следит за тросом'; c.M.note('судно разгружено'); yield () => moored(T, c.M.t) ? undefined : 1;
    }
    // --- возчики: ждут, пока повозку разгрузят и нагрузят, берутся за оглобли и уходят; следующая уже едет сюда
    *drivers(c, S) {
      const T = this.T, sync = (w, i, a) => { const s = S[w.i][i], q = this.yoke(w, i), [x, z] = T.loc(V.norm(q[0])); if (!a) { s.x = x; s.z = z; s.y = null; } return [x, z]; }, rest = (w, i) => { const [px, pz] = this.park, s = Math.sign(px); return [px + s * (1.15 + 0.1 * i), pz - 0.5 - 1.1 * i]; }; for (const w of this.wains) S[w.i].forEach((s, i) => { s.away = w.st !== 'here'; if (!s.away) { [s.x, s.z] = rest(w, i); s.look([this.park[0], this.park[1] - 2]); s.h = Math.atan2(this.park[0] - s.x, this.park[1] - 2 - s.z); s.act = 'отдыхает у повозки'; } });
      let last = null; for (;;) {
        const w = this.wains.find(w => w.st === 'here'); if (!w) { last = null; yield 0.1; continue; } if (last !== w) { last = w; if (S[w.i][0].away) { S[w.i].forEach((s, i) => { sync(w, i); s.h = Math.atan2(V.dot(w.L[i].F || T.Z, T.X), V.dot(w.L[i].F || T.Z, T.Z)); s.away = false; }); yield 0.4; yield S[w.i].map((s, i) => { const p = rest(w, i); return s.go(p[0], p[1], { act: 'отходит от оглобель', v: 0.45 }); }); S[w.i].forEach(s => s.look([this.park[0], this.park[1] - 2])); yield 0.9; /* сперва повернулся, потом сел */ } }
        const t0 = c.M.t; w.go = false; S[w.i].forEach((s, i) => { s.st = i ? { sit: 0.7 } : NONE; s.act = i ? 'отдыхает у повозки' : 'считает ящики'; }); yield t => { const n = w.slots.filter(q => q.box && q.box.dir === 'in').length, o = w.slots.some(q => q.res || q.box && (q.box.dir === 'out' || q.box.res)); return !o && (n > 3 || n > 1 && t - t0 > 70 || n && t - t0 > 130) ? 1 : undefined; };
        w.go = true; S[w.i].forEach(s => { s.idle(); s.eye = null; }); yield S[w.i].map((s, i) => { const p = sync(w, i, true); return s.go(p[0], p[1], { act: 'берётся за оглобли', v: 0.5 }); }); S[w.i].forEach((s, i) => { const [x, z] = sync(w, i, true); s.look([x + (x - this.park[0]) * 0 + V.dot(w.pose[1], T.X), z + V.dot(w.pose[1], T.Z)]); s.st = { do: this.grip(w) }; }); yield 0.9; S[w.i].forEach(s => { s.act = 'пропускает обоз'; }); yield t => this.busy(this.route.a, 15, 3, t) ? undefined : 1; S[w.i].forEach(s => { s.idle(); s.away = true; }); w.go = false; this.leave(w, c.M.t); c.M.note('повозка ушла'); yield 1;
      }
    }
    // крановщик крутит ворот, пока стрела или трос движутся
    *winch(c, s) { for (;;) { s.look([this.cx, this.cz - 1]); s.st = { do: (a, loc) => this.C.busy && this.axle ? ['crank', this.C.wind / TAU, 1, { at: loc(this.axle) }] : null }; s.act = this.C.busy ? 'крутит ворот' : this.C.box ? 'держит груз на весу' : 'следит за тросом'; yield 0.3; } }
    *script(c, w) {
      if (!c.fire) { c.fire = true; this.reset(); const S = [[w.m1, w.m2], [w.m3, w.m4]]; [w.p1, w.p2, w.p3].forEach((s, i) => { if (s) c.run(this.porter(c, s, i)); }); c.run(this.winch(c, w.win)); if (this.wains.length) c.run(this.drivers(c, S)); c.show((E, t) => this.spills(t)); w.rig.look([this.xg, this.T.quay - 3]); w.dock.look([this.xg, this.T.quay - 3]); }
      let M = null, old = moored(this.T, c.M.t); if (old && (old.s < 4 || old.D - old.s > 60)) old = null; yield t => { const m = moored(this.T, t); if (!m) { old = null; return undefined; } if (old && old.i === m.i && old.l === m.l) return undefined; M = m; return 1; }; w.dock.eye = null; w.dock.act = 'встречает судно'; yield* this.visit(c, w, M); w.dock.look([this.xg, this.T.quay - 3]); w.dock.act = 'ждёт судно'; yield 1;
    }
    // роли; зовётся, когда дороги уже проложены
    cast(M) {
      const T = this.T, q = T.quay, k = this.k; if (!this.ok) return; this.lane(); const kinds = HANDS[k] || KS.Saga.dockers(), one = (kind, act) => T.folk(1, [kind], act)[0], any = act => T.folk(1, kinds, act)[0], w = RIG[k].w, L = [['rig', any('ждёт судно'), this.xg + 0.5, q + 1.05, PI], ['dock', any('ждёт судно'), this.pads[1].dock[0], this.pads[1].dock[1], PI]], tall = kinds.slice().sort((a, b) => O.girth(k, b).tall - O.girth(k, a).tall)[0], win = one(tall, 'следит за тросом'); /* ворот на высоте груди: коротышка до него не дотянется */ L.push(['win', win, this.cx, this.cz + w[1] + 0.07 + Math.max(O.girth(k, win.kind).nose + 0.03, hold(k, win.kind).reach * win.size / (O.CAST[k][win.kind].size || 1)), PI]);
      for (let i = 0; i < 3; i++) L.push(['p' + (i + 1), any('ждёт груза'), [-1.5, -1.9, -3.5][i], q + [0.9, 2, 2][i], PI]); /* в стороне от дороги: на пристань заходят обозы */ this.wains.forEach(w => w.L.forEach((a, i) => L.push(['m' + (w.i * 2 + i + 1), a, this.park[0], this.park[1] + i * 0.5, 0]))); const c = this.tale = new KS.Mind.Tale(M, T, 'порт', 0, q + 3, 10, L, (c, w) => this.script(c, w)); c.at = [0, q + 3]; c.base = {}; for (const [n, , x, z] of L) c.base[n] = [x, z]; c.quiet = true; return c;
    }
    // где встать повозке: ровная суша у дороги с той стороны, где нет склада
    berth() {
      const T = this.T, h = (x, z) => T.civ.env.ground(T.at(x, z)) - this.net.sea, z0 = T.pier; let b = null, m = 1e9; for (const s of [this.sd, -this.sd]) for (const x of [1.95, 2.2, 1.75, 2.5]) for (let z = z0 + 4.6; z < Math.min(z0 + 7.4, T.T + 0.5); z += 0.3) { const X = x * s; let lo = 9, hi = -9, bad = false; for (const v of [0.4, -0.6, -1.5, -2.4, -3.3]) for (const u of [-0.5, 0.5]) { const y = h(X + u, z + v); lo = Math.min(lo, y); hi = Math.max(hi, y); } for (const [u, v] of [[0, -4], [-0.6 * s, -4.3], [-1.2 * s, -4.4], [1.1 * s, -0.5], [1.1 * s, -1.6]]) lo = Math.min(lo, h(X + u, z + v) - 0.02); if (lo < 0.1 || hi - lo > 1.3) continue; T.rect(X, z - 1.7, 0, 1, 1.5, 4.4, k => { if (T.occ[k] === 3) { bad = true; return false; } }); if (bad) continue; const c = (hi - lo) * 2 + (s === this.sd ? 0 : 0.8) + z * 0.3 + x * 0.1; if (c < m) { m = c; b = [X, z]; } }
      this.park = b; if (b) T.rect(b[0], b[1] - 1.7, 0, 1, 1.4, 4.4, k => { if (T.occ[k] === 0 || T.occ[k] === 2) T.occ[k] = 4; });
    }
  }
  const NONE = {};
  KS.Port = { Port, DWELL, cast(o) { if (o.net && o.mind) for (const T of o.net.ports) if (T.port) T.port.cast(o.mind); } };
})(typeof window !== 'undefined' ? window : globalThis);
