/* Вещи с весом. Пока вещь лежит, её держат руки, крюк или повозка — она стоит там, куда её поставили. Как только её выронили, толкнули или отпустили из луча,
   она живёт по простым законам: тяжесть, отскок, трение, скат по склону, вода. Успокоилась — снова просто лежит и ничего не стоит процессору.
   Середина вещи — C, P — точка модели, от которой её рисуют. Чистые данные без DOM и WebGL. */
(root => {
  'use strict';
  const KS = root.KS, { V, clamp, hash01 } = KS, G = 3, SUB = 1 / 50, STEP = 0.155, GRIP = 0.1;

  // Что за вещь: r — полуширина, h — высота, m — вес, e — упругость, mu — трение, round — катится, sink — тонет, side — может лечь на любой бок
  const KIND = {
    ящик: { r: 0.1, h: 0.19, m: 1, e: 0.18, mu: 0.55, side: 1 }, урна: { r: 0.08, h: 0.19, m: 0.8, e: 0.1, mu: 0.6 }, мешок: { r: 0.09, h: 0.13, m: 1, e: 0.02, mu: 0.8 }, камень: { r: 0.12, h: 0.2, m: 3, e: 0.22, mu: 0.5, sink: 1, round: 0.35 },
    кость: { r: 0.05, h: 0.08, m: 0.4, e: 0.2, mu: 0.5 }, мяч: { r: 0.07, h: 0.14, m: 0.15, e: 0.62, mu: 0.4, round: 1 }, бутылка: { r: 0.035, h: 0.07, m: 0.1, e: 0.3, mu: 0.4, round: 0.8 }, бревно: { r: 0.08, h: 0.13, m: 2.4, e: 0.1, mu: 0.5, round: 0.4 }, железо: { r: 0.06, h: 0.1, m: 2, e: 0.14, mu: 0.5, sink: 1 }, еда: { r: 0.06, h: 0.1, m: 0.4, e: 0.1, mu: 0.7 }
  };
  // Модели, которые роняют и пинают: вид, полуширина и высота при размере 1
  const MODEL = {
    gload: ['ящик', 0.14, 0.29], yload: ['ящик', 0.15, 0.21], rload: ['камень', 0.12, 0.3], kload: ['урна', 0.13, 0.36], hload: ['урна', 0.14, 0.33], mload: ['ящик', 0.15, 0.24], rshank: ['кость', 0.1, 0.12], hgem: ['камень', 0.12, 0.2]
  };
  // какое тело у модели k размером s
  const of = (k, s) => { const M = MODEL[k]; if (!M) return KIND.ящик; const K = KIND[M[0]]; s = s || 1; return { ...K, r: M[1] * s, h: M[2] * s, m: K.m * Math.max(0.2, s * 1.5), round: K === KIND.камень ? 0.2 : K.round }; };
  const spin = (v, k, c, s) => { const x = V.cross(k, v), d = V.dot(k, v) * (1 - c); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };

  class Body {
    // o: kind — вид из KIND или свои r, h, m…; s — размер; P — где точка модели; F, U — вперёд и вверх; V — скорость; w — вращение, вектор
    constructor(W, o) {
      const K = typeof o.kind === 'object' ? o.kind : KIND[o.kind] || KIND.ящик, s = o.s || 1; this.W = W; this.r = K.r * s; this.h = K.h * s; this.m = K.m * s * s * s; this.e = K.e; this.mu = K.mu; this.round = K.round || 0; this.sink = !!K.sink; this.side = !!K.side;
      this.U = o.U || V.norm(o.P); this.F = V.tangent(o.F || V.anyTangent(this.U), this.U); this.C = V.mad(o.P, this.U, this.h / 2); this.V = o.V ? o.V.slice() : [0, 0, 0]; this.w = o.w ? o.w.slice() : null; this.st = 'падает'; this.quiet = 0; this.L = null; this.LC = null; this.goal = null; this.n = null; this.nl = null; /* на чём стояла в прошлый раз */ this.wet = 0; this.hits = 0; this.hit = 0; /* сила последнего удара: звуку и соседям */ this.where = ''; this.id = o.id || 0; this.age = 0;
    }
    get P() { return V.mad(this.C, this.U, -this.h / 2); }
    get still() { return this.st === 'лежит'; }
    // на сколько середина выше опоры с нормалью n
    prop(n) { if (this.round > 0.6) return Math.max(this.r, Math.min(this.h / 2, 1e9) * Math.abs(V.dot(this.U, n))); const c = Math.min(1, Math.abs(V.dot(this.U, n))); return this.h / 2 * c + this.r * Math.sqrt(1 - c * c); }
    wake(st) { if (this.st === 'лежит') this.L = null; this.st = st || 'падает'; this.quiet = 0; }
    kick(v, w) { this.V = V.add(this.V, v); if (w) this.w = w; this.wake(); }
    // тянуть к точке: луч корабля. null — отпустить
    pull(p) { if (p) this.wake('в луче'); else if (this.goal) this.wake(); this.goal = p; }
    step(dt, t, o) { if (this.still || !dt) return; this.age += dt; const n = Math.max(1, Math.ceil(dt / SUB)); for (let i = 0; i < n && !this.still; i++) this.sub(dt / n, t, o || {}); }
    under(d, y) { return this.W.floor(d, y - GRIP, false, true, this.L); }
    sub(h, t, o) {
      const W = this.W, free = !this.goal; let d = V.norm(this.C), y = V.len(this.C); if (!this.L || V.dist(this.LC, this.C) > 0.45) { this.L = W.list(d, this.r + 0.95); this.LC = this.C; }
      if (free) this.V = V.mad(this.V, d, -G * h); else { const q = 1 / Math.max(0.6, Math.sqrt(this.m)), e = V.sub(this.goal, this.C), l = V.len(e), a = Math.min(l, 2.4) / (l || 1) * 9 * q; for (let i = 0; i < 3; i++) this.V[i] += (e[i] * a - this.V[i] * 3.6 * q) * h; if (!this.w) this.w = V.mul(V.norm(V.add(d, V.anyTangent(d))), 0.9); }
      // вода: всплывает или тонет, а волна прибивает к берегу
      const sea = W.env.sea ? W.env.sea() : 0; let deep = 0; if (sea > 0 && y - this.h < sea + 0.15) { const g = W.ground(d), s = sea + (KS.wave ? KS.wave(V.mul(d, sea), t) * 0.12 : 0), b = this.prop(d); if (g < s) { deep = clamp((s - (y - b)) / (2 * b), 0, 1); if (deep > 0) { if (!this.wet && V.dot(this.V, d) < -0.7 && o.splash) o.splash(this); this.V = V.mad(this.V, d, G * deep * (this.sink ? 0.45 : 1.75) * h); const k = Math.exp(-h * 2.6 * deep); this.V = V.mul(this.V, k); if (this.w) this.w = V.mul(this.w, k); if (!this.sink && free) { const X = V.anyTangent(d), Z = V.cross(d, X), q = 0.5 / W.R, a = W.ground(V.norm(V.mad(d, X, q))) - g, c = W.ground(V.norm(V.mad(d, Z, q))) - g, l = Math.hypot(a, c) || 1; this.V = V.mad(V.mad(this.V, X, a / l * 0.12 * h), Z, c / l * 0.12 * h); } } } } this.wet = deep;
      const n0 = this.n || this.nl || d, b = this.prop(n0), foot0 = y - b; let C = V.mad(this.C, this.V, h), y1 = V.len(C), d1 = V.norm(C);
      if (this.L.length) { const D = W.push(d1, Math.max(foot0, y1 - b) - GRIP, this.r * 0.9, Math.max(this.h, 0.1) + GRIP, this.L); if (D !== d1) { const u = V.tangent(V.sub(D, d1), D), v = V.dot(this.V, u); if (v < 0) { this.V = V.mad(this.V, u, -v * (1 + this.e)); if (-v > 0.7) this.bang(-v, o); } d1 = D; C = V.mul(D, y1); } }
      let fl = this.under(d1, foot0), top = null; if (o.all) for (const q of o.all) if (q !== this && q.still && Math.abs(V.dot(q.C, d1) - y1) < 1) { const e = V.sub(q.C, C), v = V.dot(e, d1), l = Math.sqrt(Math.max(0, V.dot(e, e) - v * v)), m = (q.r + this.r) * 0.8; if (l < m && v < 0) { const u = V.len(q.C) + q.prop(d1); if (u > fl && u < foot0 + 0.06) { fl = u; top = q; } } } // вещь на вещи
      if (y1 - b <= fl + (this.n && V.dot(this.V, d1) < 0.25 ? 0.03 : 0.002) && fl > -1e8) { /* уже на земле — от неё не отрывается на каждой кочке */
        const n = top ? V.norm(V.mad(d1, V.sub(C, top.C), 0.9)) : this.slope(d1, fl, foot0), v = V.dot(this.V, n); let T = V.mad(this.V, n, -v), back = 0; this.n = this.nl = n; C = V.mul(d1, fl + b);
        if (v < -0.42) { back = -v * this.e; this.bang(-v, o); T = V.mul(T, 1 - 0.3 * this.mu); const l = V.len(T); if (!this.round || l < 0.2) this.w = back > 0.12 ? V.mad(V.mul(V.cross(n, T), 1 / this.r * 0.5), V.anyTangent(n), (hash01(this.hits, this.id + 5) - 0.5) * 2.4 * -v) : null; }
        const l = V.len(T), gn = V.mad(V.mul(d1, -G), n, G * V.dot(d1, n)); if (this.round) { T = V.mad(T, gn, -h * 2 / 7); T = V.mul(T, 1 - h * 0.12 * l); /* чем быстрее, тем сильнее тормозит трава */ } const drag = (this.round ? lerpR(this.round, this.mu) : this.mu) * G * Math.max(0.2, V.dot(n, d1)) * h; T = l > drag ? V.mul(T, 1 - drag / l) : [0, 0, 0]; this.V = back > 0.12 ? V.mad(T, n, back) : T;
        if (back <= 0.12) { const v1 = V.len(T); if (this.round && v1 > 0.02) { const k = V.norm(V.cross(n, T)), g = v1 * h / Math.max(this.r, 0.03); this.F = spin(this.F, k, Math.cos(g), Math.sin(g)); this.U = spin(this.U, k, Math.cos(g), Math.sin(g)); this.w = null; } else if (this.round < 0.6) this.settle(n, h); this.st = v1 > 0.04 ? this.round ? 'катится' : 'скользит' : this.st === 'падает' ? 'падает' : this.st; if (v1 < 0.05 && (!deep || this.sink) && free) { this.quiet += h; if (this.quiet > 0.3) { this.st = 'лежит'; this.V = [0, 0, 0]; this.w = null; } } else this.quiet = 0; }
      } else { this.n = null; if (y1 - b > fl + 0.12) this.nl = null; this.quiet = 0; this.st = free ? deep > 0.15 && !this.sink ? 'плывёт' : 'падает' : 'в луче'; if (deep > 0.15 && !this.sink) { this.w = null; this.settle(d1, h * 0.25); } }
      if (this.w) { const l = V.len(this.w); if (l > 0.05) { const k = V.mul(this.w, 1 / l), g = Math.min(l, 9) * h; this.F = spin(this.F, k, Math.cos(g), Math.sin(g)); this.U = spin(this.U, k, Math.cos(g), Math.sin(g)); } } this.C = C;
    }
    // нормаль под вещью: пробы вокруг. Обрыв и стена — не склон
    slope(d, y, foot) { const X = V.anyTangent(d), Z = V.cross(d, X), e = Math.max(0.12, this.r), q = e / V.len(this.C), s = v => { const a = this.under(V.norm(V.mad(d, v, q)), foot + 0.1) - y, b = this.under(V.norm(V.mad(d, v, -q)), foot + 0.1) - y, A = Math.abs(a) > e * 1.6 ? null : a, B = Math.abs(b) > e * 1.6 ? null : b; return A === null ? B === null ? 0 : -B / e : B === null ? A / e : (A - B) / (2 * e); }; return V.norm(V.mad(V.mad(d, X, -s(X)), Z, -s(Z))); }
    // коснулась земли: ложится ближним боком, а не встаёт углом
    settle(n, h) { const X = V.cross(this.U, this.F); let a = this.U; if (this.side) for (const v of [this.F, X, V.mul(this.F, -1), V.mul(X, -1), V.mul(this.U, -1)]) if (V.dot(v, n) > V.dot(a, n)) a = v; const x = V.cross(a, n), s = V.len(x); if (s < 1e-4) return; const g = Math.min(Math.atan2(s, V.dot(a, n)), h * 9), k = V.mul(x, 1 / s); this.F = spin(this.F, k, Math.cos(g), Math.sin(g)); this.U = spin(this.U, k, Math.cos(g), Math.sin(g)); this.w = null; }
    bang(v, o) { this.hits++; this.hit = v; if (o.loud) o.loud(this, v); }
  }
  const lerpR = (round, mu) => 0.05 + (1 - Math.min(1, round)) * mu * 0.8; // круглое катится почти без трения, угловатый камень — недолго

  /* Всё, что сейчас движется или лежит само по себе на одной планете: выроненное, пинаемое, поднятое лучом. q: { k — модель, s — размер, body, … }.
     Кто рядом идёт, тот лёгкое пинает, а тяжёлое обходит */
  class Heap {
    constructor(W) { this.W = W; this.list = []; this.t = -1e9; this.news = []; this.ms = 0; this.ids = 0; this.crowd = null; }
    add(k, o) { const b = new Body(this.W, { ...o, id: ++this.ids }), q = { k, s: o.s || 1, body: b, own: o.own || null, tag: o.tag || '', life: o.life || 0 }; this.list.push(q); if (this.list.length > 90) { const i = this.list.findIndex(e => e.body.still && !e.own); if (i >= 0) this.list.splice(i, 1); } return q; }
    lose(q) { const i = this.list.indexOf(q); if (i >= 0) this.list.splice(i, 1); }
    // раз в кадр, кто бы ни позвал. eye — откуда смотрят: дальше 70 всё замирает
    tick(t, eye, crowd) {
      const d = t - this.t; if (d === 0) return; const dt = d > 0 && d < 0.34 ? d : 0; this.t = t; this.news.length = 0; if (crowd) this.crowd = crowd; const c0 = performance.now(), all = this.all || (this.all = []); all.length = 0; for (const q of this.list) all.push(q.body);
      const o = { all, loud: (b, v) => { if (v > 0.8 && this.news.length < 6) this.news.push({ kind: 'стук', P: b.C, v, m: b.m }); }, splash: b => this.news.push({ kind: 'плеск', P: b.C, v: 1, m: b.m }) };
      for (const q of [...this.list]) { const b = q.body, far = eye && V.dist(b.C, eye) > 70; if (far) { if (!q.own && (q.life && t > q.life || b.still && this.list.length > 60)) this.lose(q); continue; } if (dt && this.crowd && b.m < 0.6 && !b.goal && (b.still || b.n) && ((q.i = (q.i || 0) + 1) + b.id) % 3 === 0) this.boot(b, dt); b.step(dt, t, o); }
      this.ms += performance.now() - c0;
    }
    // кто-то наткнулся ногой: лёгкая вещь отлетает туда, куда он шёл
    boot(b, dt) { const y = V.norm(b.C); for (const q of this.crowd.around(b.C, 0.5)) { if (!q.P || q.frame < this.crowd.frame - 1) continue; const v = q.v || [0, 0, 0], sp = V.len(v); if (sp < 0.12 || sp > 4) continue; const e = V.sub(b.C, q.P), up = V.dot(e, y); if (up > 0.3 || up < -0.1) continue; const f = V.mul(v, 1 / sp), al = V.dot(e, f), lat = V.len(V.mad(V.mad(e, y, -up), f, -al)); if (al < -0.05 || al > q.l + q.r + b.r + 0.05 || lat > q.r + b.r) continue; const s = Math.min(2.2, 0.55 + sp * 1.1) / (1 + b.m), X = V.cross(y, f), k = (hash01(b.id, Math.floor(this.t * 7)) - 0.5) * 0.7; b.kick(V.mad(V.mad(V.mul(f, s), X, s * k), y, 0.35 * s)); this.news.push({ kind: 'пинок', P: b.C, v: s, m: b.m, who: q.a || null }); b.kicked = (b.kicked || 0) + 1; return; } void dt; }
  }
  const heap = W => W.heap || (W.heap = new Heap(W));

  KS.Things = { Body, Heap, KIND, MODEL, of, heap, spin, G };
})(typeof window !== 'undefined' ? window : globalThis);
