/* Тела: у каждого рядом с камерой есть размер, вес и скорость. Сцена говорит, где житель должен быть, а тело идёт туда само: обходит встречных,
   ждёт у узкого места, догоняет, а если его задели — отшатывается или падает. Далеко от камеры остаётся одна формула. Чистые данные без DOM и WebGL. */
(root => {
  'use strict';
  const KS = root.KS, { V, hash01, clamp, lerp, smooth } = KS, UM = 0.3, NEAR = 40, FAR = 52; // ближе NEAR тело живёт само, к FAR возвращается к формуле
  const TIGHT = 1.03, ROOM = 0.05, LOOK = 2.3, LAG = 3.5, KEEP = 3; // TIGHT — на каком расстоянии тела расталкивает, ROOM — зазор, с которым расходятся, LOOK — за сколько секунд замечают, LAG — на сколько можно отстать, KEEP — сколько секунд пути помнят, чтобы пятиться
  const CAST = 1, WALK = 2, TROOP = 3, HERO = 4, CART = 5; // занят делом, ходок, идёт в обозе, игрок, повозка; 0 — стоит на месте

  // --- размеры тела по скелету: r — полширины, l — полдлины спины без закруглений, c — где середина спины впереди ног, h — рост, m — вес (взрослый житель — около 0,014)
  function box(sk) {
    if (sk.hull) return sk.hull; const z = sk.S.map(p => p[2]), a = Math.min(...z), b = Math.max(...z), r = Math.max(...sk.r, ...sk.limbs.map(l => 0.9 * Math.max(...l.j.slice(0, 3).map(j => Math.abs(j[0]) + l.r[1] * 0.5)))); let m = 0; for (let i = 0; i + 1 < sk.n; i++) m += sk.r[i] * sk.r[i] * V.dist(sk.S[i], sk.S[i + 1]);
    return sk.hull = { r: r * UM, l: (b - a) / 2 * UM, c: (a + b) / 2 * UM, h: Math.max(...sk.S.map((p, i) => p[1] + sk.r[i])) * UM, m, back: Math.max(...sk.r) * UM, biped: sk.legs.length < 2 };
  }

  // --- Куда податься. Всё меряется вдоль и поперёк своего пути; o — насколько тело сейчас в стороне от тропы. Каждый, кто впереди, занимает полосу поперёк пути; тело выбирает ближайшее к тропе место вне полос
  class Dodge {
    constructor() { this.A = []; this.B = []; }
    start(r, nose, v, o) { this.r = r; this.nose = nose; this.v = v; this.o = o; this.want = 1; this.A.length = this.B.length = 0; this.face = null; this.busy = false; }
    // al, lat — где середина того тела вдоль и поперёк; qv, qx — его скорость; la, lx — его полдлины и полширины; share — какую долю расхождения беру на себя; first — моя очередь идти
    add(q, al, lat, qv, qx, la, lx, share, first, shy) {
      const need = this.r + lx + ROOM * (shy ? 1 : -1.6), front = al - la - this.nose, close = this.v - qv; if (al + la < -this.nose) return; const beside = front <= 0; if (!beside && (close < 0.03 || front > Math.max(0.4, close * LOOK))) return;
      const tt = beside ? 0 : front / close, at = lat + clamp(qx * tt, -1.5, 1.5), miss = Math.abs(at) >= need; if (Math.abs(qx) > 0.14 && Math.abs(qx) > Math.abs(qv)) { // идёт поперёк: пропускает тот, чья очередь позже
        if (!miss && !beside && !first && tt < 1.8) { this.want = Math.min(this.want, front < 0.3 ? 0 : 0.3); this.busy = true; } return; }
      if (qv > 0.08 && qv > this.v * 0.6 && !beside) { if (!miss) this.want = Math.min(this.want, clamp((qv + (front - 0.14) * 1.4) / Math.max(0.05, this.v), 0, 1)); return; } /* почти с той же скоростью: просто идёт следом */
      let e0 = at - need, e1 = at + need; if (!miss) { if (-e0 < e1) e0 *= share; else e1 *= share; this.busy = true; } this.A.push(this.o + e0); this.B.push(this.o + e1); if (miss) return;
      if (qv > 0.08) this.want = Math.min(this.want, clamp((qv + (front - 0.14) * 1.4) / Math.max(0.05, this.v), 0, 1)); // попутный медленнее: держится за ним, пока не обойдёт
      else if (Math.abs(at) < need * 0.8) { this.want = Math.min(this.want, clamp((front - 0.04) / 0.4, 0, 1)); if (front < 0.8 && qv < -0.02) this.face = q; }
    }
    // ближайшее к тропе свободное место: lim — на сколько можно отойти, ok(o) — пускают ли туда стены. null — обойти негде
    pick(lim, ok, was) {
      const { A, B, o } = this, n = A.length; if (!n) return 0; let best = null, cost = 1e9; for (let i = -1; i < n * 2; i++) {
        const c = i < 0 ? 0 : i % 2 ? B[i >> 1] : A[i >> 1], w = Math.abs(c) + (c < 0 ? 0.1 : 0) + 0.4 * Math.abs(c - o) + 0.3 * Math.abs(c - was); if (Math.abs(c) > lim || w >= cost) continue; let free = true; for (let j = 0; j < n; j++) if (c > A[j] + 1e-3 && c < B[j] - 1e-3) { free = false; break; }
        if (free && (Math.abs(c) < 0.03 || !ok || ok(c))) { best = c; cost = w; } } return best;
    }
  }

  // --- Последствия. k: 1 — задели плечом, 2 — отшатнулся, 3 — упал. w — куда толкнули в осях тела [вбок, вперёд]; look — где виновник: угол от взгляда
  const TIME = [0, 1, 1.35, 3.3];
  function jolt(a, k, w, look, t) { const j = a.jolt; if (j && t >= j.t && t < j.t + TIME[j.k] && j.k >= k) return false; const l = Math.hypot(w[0], w[1]) || 1; a.jolt = { k, t, w: [w[0] / l, w[1] / l], look: clamp(look, -1.25, 1.25) }; return true; }
  const held = (a, t) => a.jolt && a.jolt.k > 1 && t >= a.jolt.t && t < a.jolt.t + (a.jolt.k === 2 ? 0.75 : 2.5); // на ногах не держится, идти не может
  // Поза толчка поверх обычной: lean — на сколько завалился в сторону w, down — лежит, drop — рука выпустила ношу. null — толчка нет
  function shake(a, t) {
    const j = a.jolt; if (!j) return null; const s = t - j.t; if (s < 0 || s >= TIME[j.k]) { a.jolt = null; return null; }
    if (j.k === 1) { const p = smooth(0, 0.12, s) * (1 - smooth(0.2, 0.7, s)), g = smooth(0.1, 0.3, s) * (1 - smooth(0.7, 1, s)); return { lean: 0.17 * p, yaw: j.look * g, yk: g, do: null, ak: 0, bite: 0, sit: 0 }; }
    if (j.k === 2) { const p = smooth(0, 0.16, s) * (1 - smooth(0.4, 0.95, s)), g = smooth(0.35, 0.6, s) * (1 - smooth(1.05, 1.35, s)); return { lean: 0.34 * p, yaw: j.look * g, yk: Math.max(g, p), do: ['flail', s / 0.42, smooth(0, 0.1, s) * (1 - smooth(0.6, 1, s))], face: s > 0.8 ? 'anger' : 'fear', bite: 0.75 * p, sit: 0.12 * p }; }
    const f = clamp(s / 0.5, 0, 1), up = smooth(1.35, 2.45, s), dust = smooth(2.45, 2.65, s) * (1 - smooth(3, 3.3, s)); // валится с ускорением, лежит, поднимается через корточки и отряхивается
    return { lean: 1.42 * f * f * (1 - up), yaw: j.look * dust, yk: 1 - smooth(2.9, 3.3, s), do: s < 1.2 ? ['flail', s / 0.42, smooth(0, 0.12, s) * (1 - smooth(0.5, 1, s))] : ['dust', s / 0.5, dust], face: s < 1.4 ? 'fear' : 'sad', bite: 0.8 * smooth(0, 0.1, s) * (1 - smooth(0.6, 1, s)), sit: 0.95 * smooth(1.35, 1.7, s) * (1 - smooth(1.95, 2.5, s)), down: s > 0.12 && s < 2.2, drop: s > 0.12 && s < 2.55 };
  }
  // оси завалившегося тела: [место, вперёд, вверх]. thick — на сколько приподнять, чтобы спина легла на землю, а не в неё
  function topple(P, F, U, w, g, thick) { const X = V.cross(U, F), c = Math.cos(g), s = Math.sin(g), D = V.add(V.mul(X, w[0]), V.mul(F, w[1])), k = V.dot(F, D), U1 = V.add(V.mul(U, c), V.mul(D, s)), F1 = V.add(F, V.sub(V.mul(D, k * (c - 1)), V.mul(U, k * s))); return [V.mad(P, U, thick * s), V.norm(F1), U1]; }

  // Ноша упавшего: вылетает из руки, лежит на земле, пока он встаёт, и возвращается в руку. p, f, u — какой она была бы в руке, floor(d) — где пол. → [место, вперёд, вверх] или null, если она и так в руке
  function spill(a, i, p, f, u, t, floor) {
    const j = a.jolt, s = j ? t - j.t : -1; if (!j || j.k < 3 || s < 0.12 || s > 2.8) { if (a.lost) a.lost[i] = null; return null; } const L = a.lost || (a.lost = []); let q = L[i]; if (!q || q.t !== j.t) { const n = V.norm(p), w = V.tangent(V.add(V.mul(f, 0.7), V.mul(V.cross(n, f), i ? 0.8 : -0.8)), n), d = V.norm(V.mad(p, w, 0.14)); q = L[i] = { t: j.t, p, f, u, n: d, to: V.mul(d, floor(d) + 0.025), w }; }
    const k = clamp((s - 0.12) / 0.34, 0, 1), b = smooth(2.45, 2.8, s), g = smooth(0, 1, k), lie = V.norm(V.lerp(q.u, q.w, g)), P = V.lerp(q.p, q.to, k); for (let c = 0; c < 3; c++) P[c] += q.n[c] * 0.1 * k * (1 - k) * 4 * (1 - k); const U1 = V.norm(V.lerp(lie, u, b)), F1 = V.tangent(V.lerp(V.lerp(q.f, q.n, g), f, b), U1); return [V.lerp(P, p, b), F1, U1];
  }

  // --- Толпа одного мира: Орден спрашивает у неё место каждого жителя. env: { solid, env.ground, R }
  const G = 4, key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512; // соседей ищут по клеткам со стороной G
  class Crowd {
    constructor(o) { this.o = o; this.grid = new Map(); this.live = []; this.now = []; this.t = -1e9; this.dt = 0; this.frame = 0; this.eye = [0, 0, 0]; this.hero = null; this.scene = null; this.troop = null; this.dodge = new Dodge(); this.hit = [0, 0, 0, 0]; this.noise = null; this.out = [null, null]; }
    // начало кадра: кто где был в прошлый раз, раскладывается по клеткам. hero — игрок { P, v, r, h } или null
    begin(t, eye, hero) {
      const dt = t - this.t; this.dt = dt > 1e-4 && dt < 0.34 ? dt : 0; this.t = t; this.eye = eye; this.frame++; const L = this.live; this.live = this.now; this.now = L; L.length = 0; this.grid.clear(); if (!this.dt) this.live.length = 0;
      if (hero) { const h = this.me || (this.me = { kind: HERO, m: 1e6, l: 0, c: 0, id: 0, own: null }); h.P = hero.P; h.F = hero.F; h.U = V.norm(hero.P); h.v = hero.v; h.r = hero.r; h.h = hero.h; h.frame = this.frame; this.now.push(h); this.put(h); } this.hero = hero ? this.me : null;
      for (const b of this.live) if (b.kind !== HERO) this.put(b);
    }
    put(b) { const P = b.P, k = key(Math.floor(P[0] / G), Math.floor(P[1] / G), Math.floor(P[2] / G)), c = this.grid.get(k); if (c) c.push(b); else this.grid.set(k, [b]); }
    around(P, r) { const out = [], x0 = Math.floor((P[0] - r) / G), x1 = Math.floor((P[0] + r) / G), y0 = Math.floor((P[1] - r) / G), y1 = Math.floor((P[1] + r) / G), z0 = Math.floor((P[2] - r) / G), z1 = Math.floor((P[2] + r) / G); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) { const c = this.grid.get(key(x, y, z)); if (c) for (const b of c) if (V.dist(b.P, P) < r + b.l) out.push(b); } return out; }
    // повозка занимает место: q — чья она (обоз или { of: житель, который её толкает }), w и d — ширина и длина
    cart(q, P, F, U, w, d) { const near = V.dist(P, this.eye); if (near > FAR || !this.dt) return; let b = q.bod; if (!b) b = q.bod = { kind: CART, m: 3, c: 0, h: 0.6, id: 1, own: null, of: q.of || null, v: [0, 0, 0] }; b.v = b.frame === this.frame - 1 ? V.mul(V.sub(P, b.P), 1 / this.dt) : [0, 0, 0]; b.P = P; b.F = F; b.U = U; b.r = Math.min(w, d) / 2 * 0.92; b.l = Math.max(0, d / 2 - b.r); b.own = this.troop; b.frame = this.frame; this.now.push(b); }

    // Место жителя: P, F, U — где он должен быть по формуле. → [место, взгляд]; за пределами круга вокруг камеры возвращается сама формула
    place(a, P, F, U, st, sk) {
      const out = this.out, dt = this.dt; out[0] = P; out[1] = F; const d = V.dist(P, this.eye), y = V.len(P); if (!dt || d > FAR || st.fly || a.sill || V.dot(U, P) < 0.7 * y) { a.bod = null; return out; } if (st.still || st.astride) { a.bod = null; return out; } /* кого везут, тот место занимает вместе с повозкой */
      let b = a.bod; if (b && b.frame === this.frame) { out[0] = b.P; out[1] = b.F; return out; } const x = box(sk), s = a.size, t = this.t;
      if (!b || b.frame !== this.frame - 1) b = a.bod = { a, id: a.q | 0, kind: 0, P, F, U, D: P, v: [0, 0, 0], f: F, sp: 0, rate: 1, lag: 0, o: 0, os: 0, side: 0, e: null, ev: null, push: null, turn: 0, H: [], head: 0, near: null, nearT: 0, wall: null, wallT: 0, wait: 0, thin: 0, from: null, fromT: -9, r: x.r * s * 0.95, l: x.l * s, c: x.c * s, h: x.h * s, m: x.m * s * s * s, own: null, scene: null, fresh: true };
      b.frame = this.frame; b.scene = this.scene; b.own = this.troop; b.U = U; this.now.push(b);
      const go = V.sub(P, b.D), gone = V.len(go), sp = gone / dt; if (sp > 7 && gone > 0.6) { /* не рывок, а перенос: сцена началась заново */ b.H.length = 0; b.lag = b.o = b.os = b.side = b.sp = 0; b.e = b.ev = null; b.rate = 1; } else { b.sp = b.fresh ? b.sp || sp : lerp(b.sp, sp, 1 - Math.exp(-dt * 7)); if (sp > 0.05) b.f = V.tangent(go, U); } b.fresh = false; b.D = P;
      const seat = st.seat > 0.01 || st.sit > 0.3 && !st.stoop; b.seat = seat; b.kind = this.troop ? TROOP : seat ? 0 : st.walk ? WALK : b.sp > 0.09 ? CAST : 0; const busy = b.kind, fade = smooth(FAR, NEAR, d);
      if (!b.near || t > b.nearT) { b.near = this.around(P, 3.2); b.nearT = t + 0.16 + (b.id % 7) * 0.012; } else if (this.hero && !b.near.includes(this.hero) && V.dist(this.hero.P, P) < 3.2) b.near.push(this.hero);
      let N = P, Fn = F; if (busy === WALK || busy === CAST || b.lag > 0) [N, Fn] = this.stride(b, a, P, F, U, dt, fade, x); else { b.H.length = 0; b.rate = 1; b.os = 0; b.o *= Math.exp(-dt * 2.5); if (Math.abs(b.o) < 1e-3) b.o = 0; }
      if (b.e || b.push) { // толкают — отъезжает с разгоном, отпустили — сам переступает обратно
        const e = b.e || (b.e = [0, 0, 0]), v = b.ev || (b.ev = [0, 0, 0]), p = b.push, back = held(a, t) ? -0.3 : fade < 0.5 ? -6 : b.soft > t ? -1.3 : -2, k = 1 - Math.exp(-dt * (p ? 16 : 7)); for (let i = 0; i < 3; i++) { v[i] = lerp(v[i], p ? p[i] : e[i] * back, k); e[i] += v[i] * dt; } b.push = null; const l = V.len(e); if (l > 0.75) { e[0] *= 0.75 / l; e[1] *= 0.75 / l; e[2] *= 0.75 / l; } if (l < 2e-3 && V.len(v) < 0.02) b.e = b.ev = null; else N = V.add(N, e); }
      if (N !== P && (b.e || b.o)) N = this.ground(b, N, b.base || P, U); this.touch(b, a, N, Fn, U, dt, busy); const was = b.P; b.P = N; b.F = Fn; const v = V.mul(V.sub(N, was), 1 / dt); b.v = V.dot(v, v) > 49 ? [0, 0, 0] : V.lerp(b.v, v, 1 - Math.exp(-dt * 14)); out[0] = N; out[1] = Fn; return out;
    }

    // ход по следу формулы: своим темпом и чуть в стороне
    stride(b, a, P, F, U, dt, fade, x) {
      const t = this.t, H = b.H, W = b.kind === WALK, D = this.dodge, v0 = Math.max(b.sp, 0.05), stop = held(a, t) || a.pause > t; H.push([t, P, F]); if (b.sp > 0.03 || b.lag > 0) {
        const f = b.lag > 0.05 && b.dir ? b.dir : b.f, X = V.cross(U, f); const C = a.cart && a.cart.bod; D.start(Math.max(b.r * (b.thin > t ? 0.5 : 1), C ? C.r : 0), b.l + b.r + (C ? C.l + C.r + 0.3 : 0), v0 * Math.max(0.4, b.rate), b.o); /* толкает тележку — обходит вместе с ней */ if (fade > 0.3) for (const q of b.near) this.see(b, q, f, X, U, D, W);
        let want = D.want, side = 0; if (D.A.length) { const s = D.pick(W ? 0.85 : 0.3, D.busy ? c => this.free(b, X, c, U, f) : null, b.side); if (s === null) { side = b.o; want = Math.min(want, D.busy ? 0 : 1); } else side = s; } if (W && D.face) { const q = D.face; if (this.gate(b, q)) want = this.rank(b, q) ? Math.min(want, 0.15) : -0.75; } // разойтись негде: младший пятится до места пошире
        if (W && want > 0 && a.lane && a.lane.slim) want = Math.min(want, this.door(b, a.lane, U)); if (b.block > 0) { b.block -= dt; if (b.thin < t) want = Math.min(want, 0); } if (stop) want = 0;
        if (want < 0.12 && !stop) { b.wait += dt; if (b.wait > 4.5) { b.thin = t + 1.6; b.wait = 0; } } else b.wait = Math.max(0, b.wait - dt * 2); b.side = side; if (b.thin > t && !stop) want = Math.max(want, 0.7); // стоят лоб в лоб слишком долго — протискиваются
        if (want >= 1 && b.lag > 0.02) want = 1 + (b.lag * v0 > 4 * (b.l + b.r) + 0.4 ? 0.6 : Math.min(0.4, 0.12 + b.lag * 0.35)); if (fade < 0.5) want = 2.6; const k = 1 - Math.exp(-dt * (stop ? 14 : want < b.rate ? 8 : 3.4) / (1 + Math.min(3, b.m * 0.8))); b.rate = lerp(b.rate, want, k);
        b.lag = clamp(b.lag + dt * (1 - b.rate), 0, W ? 1e3 : 0.6); if (W && b.lag > LAG) this.late(b, a, b.lag - LAG * 0.7); const vl = 0.2 + 0.55 * v0, os = clamp((side * fade - b.o) * 3.2, -vl, vl), as = (1.2 + 2 * v0) * dt; b.os += clamp(os - b.os, -as, as); b.o += b.os * dt; if (Math.abs(b.o) < 2e-3 && !side && Math.abs(b.os) < 0.02) b.o = b.os = 0;
      }
      // где он был бы, отстав на lag: ровно по пройденной формулой тропе, поэтому ни углов не срезает, ни с лестницы не сходит
      const T = t - b.lag; let i = b.head; if (i > H.length - 2) i = Math.max(0, H.length - 2); while (i > 0 && H[i][0] > T) i--; while (i + 2 < H.length && H[i + 1][0] <= T) i++; b.head = i; let N = P, Fn = F; if (H.length > 1 && b.lag > 1e-4) { const p = H[i], q = H[i + 1], k = clamp((T - p[0]) / (q[0] - p[0] || 1), 0, 1); if (T < H[0][0]) b.lag = t - H[0][0]; N = V.lerp(p[1], q[1], k); Fn = V.tangent(V.lerp(p[2], q[2], k), U); const g = V.sub(q[1], p[1]); if (V.dot(g, g) > 1e-8) b.dir = V.tangent(g, U); } else b.dir = b.f;
      if (H.length > 30 && H[8][0] < T - KEEP) { let n = 8; while (n + 2 < H.length && H[n + 1][0] < T - KEEP) n++; H.splice(0, n); b.head = Math.max(0, i - n); } b.base = N; const f = b.dir || b.f, X = V.cross(U, f); if (b.o) N = V.mad(N, X, b.o);
      const dx = b.v[0] * X[0] + b.v[1] * X[1] + b.v[2] * X[2], dz = b.v[0] * f[0] + b.v[1] * f[1] + b.v[2] * f[2], ang = W && Math.abs(dx) > 0.03 && dz > 0 && !stop ? clamp(Math.atan2(dx, Math.max(dz, 0.08)), -0.8, 0.8) * (b.o || b.side ? clamp(b.rate * 1.6 - 0.2, 0, 1) : 0) : 0; b.turn = lerp(b.turn, ang, 1 - Math.exp(-dt * 7)); if (Math.abs(b.turn) > 0.01) { const X1 = V.cross(U, Fn); Fn = V.norm(V.add(V.mul(Fn, Math.cos(b.turn)), V.mul(X1, Math.sin(b.turn)))); } // идёт лицом туда, куда на самом деле ступает
      return [N, Fn];
    }
    // Отстал так, что не догнать: расписание ходока сдвигается на x секунд (Site.walk отсчитывает своё время от a.late), и след пути — вместе с ним
    late(b, a, x) { const H = b.H, T = this.t - x; while (H.length > 1 && H[H.length - 1][0] > T) H.pop(); for (const h of H) h[0] += x; b.D = H[H.length - 1][1]; b.lag -= x; if (a.soul) a.soul.slip(x); else a.late = (a.late || 0) + x; b.head = Math.min(b.head, Math.max(0, H.length - 2)); b.fresh = true; }
    // начать отсчёт заново с места P: житель сошёл со своей дорожки или вернулся на неё. e — на сколько тело пока в стороне
    rebase(a, P, e) { const b = a.bod; if (!b) return; if (!P) { a.bod = null; return; } b.H.length = 0; b.lag = b.o = b.os = b.side = b.head = b.wait = 0; b.rate = 1; b.D = b.base = P; b.near = null; b.e = e || null; b.ev = null; b.fresh = true; }
    // чья очередь идти: обоз, крупный, гружёный; при равных — по жребию, одному и тому же для обоих
    rank(b, q) { return this.score(b) > this.score(q); }
    score(b) { return b.kind === HERO ? 1e9 : b.kind === CART || b.kind === TROOP ? 50 + b.id % 97 * 0.01 : Math.log2(b.m + 1e-4) + (b.a && b.a.st && b.a.st.arm && b.a.st.armK && b.a.st.arm[0] > 0.8 ? 1.2 : 0) + (b.kind === 0 ? 3 : 0) + hash01(b.id, 77) * 0.9; }
    // сосед q перед глазами у b
    see(b, q, f, X, U, D, W) {
      if (q === b || q.frame < this.frame - 1 || q.own && q.own === b.own || q.of && q.of === b.a || !W && q.scene === b.scene && q.kind !== HERO) return; const d = V.sub(q.P, b.P), h = V.dot(d, U); if (h > b.h * 0.8 || h < -q.h * 0.8) return; const f1 = V.dot(q.F, f), x1 = V.dot(q.F, X), al = V.dot(d, f) + q.c * f1 - b.c, lat = V.dot(d, X) + q.c * x1; if (al > 3.4) return;
      const free = q.kind === WALK && q.frame >= this.frame - 1, shy = !free || hash01(b.id ^ q.id, Math.floor(this.t / 8)) > 0.16; // иногда оба зазеваются и заденут друг друга плечом
      D.add(q, al, lat, V.dot(q.v, f), V.dot(q.v, X), q.l * Math.abs(f1) + q.r, q.l * Math.abs(x1) + q.r, free ? clamp(q.m / (b.m + q.m) * 1.1, 0.12, 1) : 1, this.rank(b, q), shy);
    }
    // пускают ли стены отойти вбок на c: и здесь, и на шаг вперёд
    free(b, X, c, U, f) {
      const n = Math.round(c * 20), M = b.ok && b.okT > this.t ? b.ok : (b.okT = this.t + 0.22, b.ok = new Map()); if (M.has(n)) return M.get(n); const W = this.o.solid, base = b.base || b.D, y = V.len(base); let ok = true;
      if (W && W.ready) for (const s of [0.1, 0.55]) { const p = V.mad(V.mad(base, X, c), f, s), d = V.norm(p), L = this.walls(b, base); if (L.length && W.push(d, y, b.r * 0.9, b.h, L) !== d) { ok = false; break; } const g = this.floor(d, y), g0 = this.floor(V.norm(V.mad(base, f, s)), y); if (g < g0 - 0.2 || g > g0 + 0.3) { ok = false; break; } } M.set(n, ok); return ok;
    }
    walls(b, P) { if (!b.wall || this.t > b.wallT) { b.wall = this.o.solid.list(V.norm(P), b.r + 1.5); b.wallT = this.t + 0.3; } return b.wall; }
    floor(d, y) { const W = this.o.solid, g = W.env.ground(d), f = W.floor(d, y + 0.02, true); return f > g ? f : g; }
    // узко ли здесь: ни вправо, ни влево двоим не разойтись
    gate(b, q) { const f = b.dir || b.f, X = V.cross(b.U, f), w = (b.r + q.r) * 1.05 + ROOM; return !this.free(b, X, w * 0.6, b.U, f) && !this.free(b, X, -w * 0.6, b.U, f); }
    // узкий проход впереди (метки считает Site.mold): пока там встречный, ждут у входа
    door(b, L, U) {
      const n = L.N, i = ((b.a.step1 - Math.round(b.lag * b.sp * 10)) % n + n) % n; if (L.slim[i]) return 1; let a = -1; for (let j = 1; j < 11; j++) if (L.slim[(i + j) % n]) { a = j; break; } if (a < 0) return 1; let e = a; while (e < 90 && L.slim[(i + e) % n]) e++; const at = j => L.site.at(L.p[(i + j) % n * 2], L.p[(i + j) % n * 2 + 1]), A = at(a), B = at(e), R = this.o.R, w = V.sub(B, A), l = V.len(w) * R, u = V.mul(w, R / (l || 1));
      for (const q of this.around(V.mul(V.norm(V.add(A, B)), V.len(b.P)), l / 2 + 1)) { if (q === b || q.kind === HERO || q.own && q.own === b.own) continue; const d = V.sub(V.norm(q.P), A), s = V.dot(d, u) * R, o = V.len(V.mad(d, u, -s / R)) * R; if (o > 0.6 || V.dot(q.v, u) > 0.05) continue; if (s > -0.1 && s < l + 0.1 || s >= l + 0.1 && s < l + 0.9 && V.dot(q.v, u) < -0.05 && this.rank(q, b)) return a * 0.1 < b.l + b.r + 0.35 ? 0 : 0.5; } return 1;
    }
    // сдвинутое тело: из стен вытолкнуть, с настила не уронить, высоту взять у пола под ногами
    ground(b, N, base, U) {
      const W = this.o.solid, y = V.len(base); if (!W || !W.ready) return V.mul(V.norm(N), y); const d0 = V.norm(base), g0 = this.floor(d0, y), L = this.walls(b, base); let k = 1; for (let i = 0; i < 3; i++) { let d = V.norm(V.lerp(base, N, k)); if (L.length) d = W.push(d, y, b.r * 0.9, b.h, L); const g = this.floor(d, y); if (g > g0 - 0.2 && g < g0 + 0.3) { if (k < 1 && b.e) b.e = V.mul(b.e, k); return V.mul(d, y + g - g0); } k *= 0.5; } b.e = null; return base;
    }

    // Соприкосновение: разойтись по весу, а если налетели — с последствием
    touch(b, a, N, F, U, dt, kind) {
      const t = this.t; for (const q of b.near) {
        if (q === b || q.frame < this.frame - 1 || kind === TROOP && q.own === b.own || q.of && q.of === b.a) continue; const mine = q.scene === b.scene && q.scene, still = kind !== WALK; if (still && (q.kind === 0 || q.kind === CAST || mine) && q.kind !== HERO) continue; // кто при деле, расставлен сценой: дерутся, обнимаются, сидят плечом к плечу
        const dx = N[0] - q.P[0], dy = N[1] - q.P[1], dz = N[2] - q.P[2], R1 = b.l + b.r + Math.abs(b.c), R2 = q.l + q.r + Math.abs(q.c), dd = dx * dx + dy * dy + dz * dz; if (dd > (R1 + R2) * (R1 + R2)) continue; const h = dx * U[0] + dy * U[1] + dz * U[2]; if (h > q.h * 0.75 || h < -b.h * 0.75) continue;
        const g = apart(N, F, b, q); const m = (b.r * (b.thin > t ? 0.6 : 1) + q.r) * TIGHT, n = apart.n; if (g > m + 0.025) continue; const ox = -V.dot(n, U); n[0] += U[0] * ox; n[1] += U[1] * ox; n[2] += U[2] * ox; const nl = V.len(n); if (nl < 1e-3) continue; n[0] /= nl; n[1] /= nl; n[2] /= nl;
        const w = q.m / (b.m + q.m), close = -((b.v[0] - q.v[0]) * n[0] + (b.v[1] - q.v[1]) * n[1] + (b.v[2] - q.v[2]) * n[2]);
        if (g < m) { const part = q.kind === HERO ? kind === WALK ? 1 : 0 : kind === WALK ? q.kind === WALK ? w : 1 : kind === TROOP ? 0 : clamp((w - 0.75) * 3, 0, 0.7), z = Math.min(1.4, (m - g) * part * 11); if (z > 0.01) { const p = b.push || (b.push = [0, 0, 0]); p[0] += n[0] * z; p[1] += n[1] * z; p[2] += n[2] * z; const l = V.len(p); if (l > 1.4) { p[0] *= 1.4 / l; p[1] *= 1.4 / l; p[2] *= 1.4 / l; } }
          if (kind === WALK) { const f = b.dir || b.f, al = -(dx * f[0] + dy * f[1] + dz * f[2]) + q.c * V.dot(q.F, f) - b.c, same = V.dot(q.v, f) > -0.05; if (al > 0.2 * (b.l + b.r) && (q.kind !== WALK || (same ? al > 0 : !this.rank(b, q)))) b.block = 0.12; } } // стоит тот, кто сзади, а лоб в лоб — младший
        if (q.kind === HERO || b.from === q && t - b.fromT < 3) { if (b.from === q) b.fromT = Math.max(b.fromT, t - 2.2); continue; } const I = close * w * 2; if (I < 0.07 && !(q.kind === TROOP && g < m && q.sp > 0.2)) continue; b.from = q; b.fromT = t; if (q.a) { const c = q; if (c.from !== b) { c.from = null; } }
        const k = b.seat || kind === TROOP ? 1 : I > 1.45 ? 3 : I > 0.62 ? 2 : 1; this.shove(a, b, k, n, V.mul(V.sub(q.P, N), 1), F, U, I);
      }
    }
    // толкнули: n — куда. Тело отшатывается, а кто помельче — и отлетает на шаг
    shove(a, b, k, n, to, F, U, I) {
      const X = V.cross(U, F), side = V.dot(n, X), fwd = V.dot(n, F); if (!jolt(a, k, b.l > 0.12 && k === 3 ? [side < 0 ? -1 : 1, 0] : [side, fwd], Math.atan2(V.dot(to, X), V.dot(to, F)), this.t)) return; /* длинное тело валится на бок */ this.hit[k]++; if (this.noise) this.noise(k, b); if (this.tell && k > 1) this.tell(k, b);
      if (k > 1) { const v = b.ev || (b.ev = [0, 0, 0]), s = Math.min(1.3, 0.75 * I); if (!b.e) b.e = [0, 0, 0]; for (let i = 0; i < 3; i++) v[i] += n[i] * s; }
    }

    // Игрок упёрся: новое направление d. Сквозь жителя и повозку не пройти
    bar(d, y, r, tall) { let D = d; for (const b of this.around(V.mul(d, y), 1.6)) { if (b.kind === HERO || b.frame < this.frame - 1) continue; D = block(D, y, r, tall, b.P, b.F, b.U || V.norm(b.P), b.r * 0.85, b.l, b.c, b.h, b.a && b.a.jolt && b.a.jolt.k === 3); } return D; }
  }
  // расстояние между спинами: b в точке N смотрит на F, q — сосед. apart.n — куда от него отойти
  function apart(N, F, b, q) {
    const Q = q.F, d0 = N[0] + F[0] * b.c - q.P[0] - Q[0] * q.c, d1 = N[1] + F[1] * b.c - q.P[1] - Q[1] * q.c, d2 = N[2] + F[2] * b.c - q.P[2] - Q[2] * q.c, e = F[0] * Q[0] + F[1] * Q[1] + F[2] * Q[2], u = F[0] * d0 + F[1] * d1 + F[2] * d2, v = Q[0] * d0 + Q[1] * d1 + Q[2] * d2, k = 1 - e * e;
    let s = k > 0.01 ? clamp((e * v - u) / k, -b.l, b.l) : 0; const h = clamp(e * s + v, -q.l, q.l); s = clamp(e * h - u, -b.l, b.l); const n = apart.n; n[0] = d0 + F[0] * s - Q[0] * h; n[1] = d1 + F[1] * s - Q[1] * h; n[2] = d2 + F[2] * s - Q[2] * h; const l = Math.hypot(n[0], n[1], n[2]); if (l < 0.02) { n[0] = d0; n[1] = d1; n[2] = d2; } return l;
  }
  apart.n = [0, 0, 0];
  // то же на плоскости города: a и q — { x, z, h — взгляд, bl, bc }. → расстояние, а в flat.x и flat.z — куда от q отойти
  function flat(a, q) {
    const fx = Math.sin(a.h), fz = Math.cos(a.h), gx = Math.sin(q.h), gz = Math.cos(q.h), dx = a.x + fx * a.bc - q.x - gx * q.bc, dz = a.z + fz * a.bc - q.z - gz * q.bc, e = fx * gx + fz * gz, u = fx * dx + fz * dz, v = gx * dx + gz * dz, k = 1 - e * e; let s = k > 0.01 ? clamp((e * v - u) / k, -a.bl, a.bl) : 0; const h = clamp(e * s + v, -q.bl, q.bl); s = clamp(e * h - u, -a.bl, a.bl);
    let x = dx + fx * s - gx * h, z = dz + fz * s - gz * h; const l = Math.hypot(x, z); if (l < 0.02) { x = dx; z = dz; } const m = Math.hypot(x, z); flat.x = m > 1e-4 ? x / m : 1; flat.z = m > 1e-4 ? z / m : 0; return l;
  }
  // столб игрока (d, y, r, tall) против тела: вытолкнуть его наружу. Через лежащего перешагивают
  function block(d, y, r, tall, P, F, U, br, l, c, h, down) { if (down) return d; const q = V.sub(V.mul(d, y), P), up = V.dot(q, U); if (up > h * 0.9 || up < -tall) return d; const s = clamp(V.dot(q, F) - c, -l, l), n = V.mad(V.mad(q, U, -up), F, -(s + c)), g = V.len(n), m = r + br; if (g >= m) return d; return V.norm(V.mad(V.mul(d, y), g > 1e-4 ? V.mul(n, 1 / g) : V.cross(U, F), m - g)); }

  KS.Bodies = { Crowd, Dodge, box, jolt, shake, held, topple, spill, block, flat, TIME, UM, NEAR, FAR };
})(typeof window !== 'undefined' ? window : globalThis);
