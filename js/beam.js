/* Луч корабля. Пока луч держат, он тянет вверх то, что стоит под кораблём: камень, ящик или зверя. Отпустили — вещь падает с той скоростью, с какой её несли,
   катится, тонет или всплывает, а зверь встаёт и убегает. Жителей луч не берёт. Камень остаётся лежать там, куда упал, пока планета рядом; в сохранение это не пишется.
   Всё считается без WebGL; рисует draw. */
(root => {
  'use strict';
  const KS = root.KS, { V, clamp, smooth, hash01 } = KS, UM = 0.3, REACH = 3.2, TOP = 26, ROCKS = 14, W1 = [1, 1, 1], ONE = { coal: 'уголь', ore: 'руда', grain: 'мешок зерна', flour: 'мешок муки', bread: 'хлеб', wares: 'поковки', crate: 'ящик', log: 'бревно', brick: 'кирпич', meat: 'добыча', plate: 'тарелка' };
  const PRE = 'gyrkhwm', near = (a, b, R) => V.dist(a, b) * R;

  class Beam {
    constructor(p) { this.p = p; this.heap = new KS.Things.Heap(p.solid); this.held = null; this.aim = null; this.spent = false; this.seekT = -1e9; this.rocks = []; this.m = {}; this.stats = { up: 0, down: 0 }; }

    // --- что сейчас под кораблём: ближайшее, до чего луч достаёт
    seek(dir) {
      const p = this.p, R = p.R; let b = null, bs = REACH; const see = (d, w, k, o) => { const s = near(d, dir, R) + w; if (s < bs) { bs = s; b = { k, dir: d, ...o }; } };
      if (p.fauna) for (const a of p.fauna.animals) if (this.light(a)) see(a.dir, -0.5, 'зверь', { a, name: a.s.g.name });
      for (const q of this.heap.list) if (!q.rock) see(V.norm(q.body.C), 0, 'вещь', { q, name: this.word(q) });
      for (const T of p.civ ? p.civ.towns : []) {
        if (near(T.c, dir, R) > T.half + 6) continue;
        if (T.awake && T.stocks) for (const s of T.stocks) if (s.have > 0 && !s.hide && ONE[s.what] && !(s instanceof KS.Craft.Hold) && s.role !== 'pot') see(T.at(s.x, s.z), 0, 'запас', { T, s, name: ONE[s.what] });
        if (T.port && T.port.pads) for (const sp of T.port.pads) if (sp.box && !sp.res && !sp.box.res) see(T.at(sp.x, sp.z), 0, 'груз', { T, sp, name: 'ящик' });
      }
      if (p.trunks) for (const t of p.trunks(dir, REACH)) if (t.rock && t.sc < 1.25) see(t.dir, 0.4 + t.sc * 0.3, 'камень', { t, name: 'камень' });
      return b;
    }
    light(a) { return a.hp > 0 && !a.s.giant && !a.air && !a.grip && a.state !== 'held' && a.state !== 'hatch' && !a.gone && a.s.st.height * a.size * UM < 2.4; }
    word(q) { return q.name || 'ящик'; }

    // --- луч взял
    grab(b) {
      const p = this.p, H = this.heap; let q = null;
      if (b.k === 'вещь') q = b.q; else if (b.k === 'зверь') {
        const a = b.a, s = UM * a.size, h = Math.max(0.12, a.s.st.height * s), r = Math.min(h, Math.max(0.08, a.s.st.length * s * 0.35)); q = H.add('зверь', { kind: { r, h, m: clamp(h * 1.6, 0.4, 3), e: 0.04, mu: 0.9 }, P: V.mul(a.dir, p.ground(a.dir) + (a.up || 0)), F: a.fwd, U: a.dir, own: this }); q.a = a; q.name = b.name; q.from = a.dir; a.air = q; a.was = a.state; a.state = 'air'; a.target = null; a.lift = 0; a.hops = 0;
      } else if (b.k === 'камень') q = this.pluck(b.t); else if (b.k === 'запас') {
        const { T, s } = b, k = KS.Craft.WHAT[s.what].k, z = this.size(k), [u, v, w] = s.seat(s.n - 1), d = T.at(s.x + Math.cos(s.h) * u + Math.sin(s.h) * v, s.z - Math.sin(s.h) * u + Math.cos(s.h) * v); s.n--; T.toll.left++; q = H.add(k, { kind: KS.Things.of(k, z), s: z, P: V.mul(d, p.solid.floor(d) + w + 0.02), F: T.vec(Math.sin(s.h), Math.cos(s.h), d), U: d, own: this }); q.what = s.what; q.name = b.name;
      } else if (b.k === 'груз') { const { T, sp } = b, x = sp.box, [P, F, U] = T.port.spot(sp); sp.box = null; T.port.sum.lost[x.dir]++; T.port.drop(x); q = H.add(x.k, { kind: KS.Things.of(x.k, x.s), s: x.s, P: V.mad(P, U, 0.02), F, U, own: this }); q.name = 'ящик'; }
      if (!q) return null; q.rest = false; this.held = q; this.stats.up++; return q;
    }
    size(k) { const f = this.p.folk, sk = f && f.sk; return UM * (sk ? KS.Moves.scale(sk, k) : 1); }
    // камень вынули из земли: роща его больше не рисует, стволы о нём не помнят
    pluck(t) {
      const p = this.p, key = t.slot * 65536 + t.id; let e = this.rocks.find(e => e.key === key); if (!e) { if (this.rocks.length >= ROCKS) return null; e = { key, t: { ...t }, q: null, at: null }; this.rocks.push(e); (p.gone || (p.gone = new Set())).add(key); if (p.grove && p.grove.hide) p.grove.hide(t.slot, t.dir, true); }
      const B = this.bulk(t.breed), s = t.sc, at = e.at; let q = e.q; e.at = null; this.stir(); if (q) return q; const a = V.norm(V.cross(t.dir, Math.abs(t.dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), b = V.cross(t.dir, a); void at;
      q = this.heap.add('камень', { kind: { r: B.r * s, h: B.h * s, m: clamp(s * 3, 0.7, 4), e: 0.16, mu: 0.55, round: 0.3, sink: 1 }, s, P: V.mul(t.dir, Math.max(p.ground(t.dir), p.sea_ || 0) - 0.06 + B.y * s), F: V.mad(V.mul(a, Math.cos(t.rot)), b, Math.sin(t.rot)), U: t.dir, own: this }); q.rock = e; q.name = 'камень'; e.q = q; return q;
    }
    // настоящие размеры валуна этой планеты: где у модели низ, высота и полуширина
    bulk(z) { if (z === undefined) z = KS.Mesh.breeds(this.p.e.body.seed)[0]; const X = this.box || (this.box = {}); if (X[z]) return X[z]; const p = this.p, a = KS.Mesh.boulder(p.e.body.seed, p.e.lo.srf, z, true, true).p; let y0 = 9, y1 = -9, r = 0; for (let i = 0; i < a.length; i += 3) { y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); r += Math.hypot(a[i], a[i + 2]); } return X[z] = { y: y0, h: y1 - y0, r: r / (a.length / 3) * 1.1 }; }
    // камни лежат по-новому: всем, кто помнит, где что стоит, пора посмотреть заново
    stir() { const p = this.p; p.shift = (p.shift || 0) + 1; p.moved = this.rocks.filter(e => e.at).map(e => e.at); }

    // --- кадр. on — луч держат; ship: { dir, alt, h, vel } или null; eye — откуда смотрят
    tick(t, on, ship, eye, busy) {
      const H = this.heap, p = this.p, was = this.held; this.on = on; if (!on) this.spent = false;
      if (this.held) { const q = this.held, b = q.body; if (!on || !ship || ship.h > 45 || V.dist(V.mul(ship.dir, V.len(b.C)), b.C) > 7) this.release(); else { const d = ship.dir, lo = Math.max(p.ground(d), p.sea_ || 0) + b.h / 2 + 0.7; b.pull(V.mul(d, Math.max(lo, ship.alt - 1.05 - b.h / 2))); } }
      else if (ship && ship.h < TOP && !busy) { if (t - this.seekT > 0.15 || t < this.seekT || on && !this.spent) { this.seekT = t; this.aim = this.seek(ship.dir); } if (on && this.aim && !this.spent) { const q = this.grab(this.aim); this.aim = null; this.spent = true; if (!q) return []; } } else this.aim = null;
      H.tick(t, null); for (const q of [...H.list]) this.after(q, t, eye); const N = H.news.filter(n => n.kind !== 'пинок'); for (const n of N) if (n.kind === 'стук' && n.v * Math.sqrt(n.m) > 1.1) this.slam(n); if (was && !this.held) N.push({ kind: 'отпустил', P: was.body.C, v: 0, m: was.body.m }); return N;
    }
    release() { const q = this.held; if (!q) return; this.held = null; this.spent = true; q.body.pull(null); this.stats.down++; }
    // что стало с вещью за кадр: зверь держится прямо, камень улёгся, ящик снова в хозяйстве
    after(q, t, eye) {
      const b = q.body, p = this.p, R = p.R, d = V.norm(b.C), far = eye ? V.dist(b.C, eye) : 0;
      if (q.a) { this.beast(q, d); return; }
      if (q.rock) { const e = q.rock; if (b.still && !e.at) { const B = this.bulk(e.t.breed); e.at = { dir: d, r: e.t.sc * 0.8, sc: e.t.sc, rot: 0, rock: true, breed: e.t.breed, slot: e.t.slot, id: e.t.id, seat: [V.mad(b.P, b.U, -B.y * q.s), b.F, b.U, q.s, false, V.cross(b.U, b.F)] }; this.stir(); } else if (!b.still && e.at) { e.at = null; this.stir(); } if (far > 320 && q !== this.held) this.back(e); return; }
      if (!b.still) return; if (!q.rest) { q.rest = true; q.life = t + 240; if (q.what) for (const T of p.civ ? p.civ.towns : []) { if (!T.awake || !T.stocks || near(T.c, d, R) > T.half + 4) continue; const [x, z] = T.loc(d); if (V.len(b.P) - T.civ.solid.floor(d) > 0.25) break; const s = KS.Craft.lay(T, q.what, x, z, Math.atan2(V.dot(b.F, T.vec(1, 0, d)), V.dot(b.F, T.vec(0, 1, d)))); if (s) { T.toll.came++; this.heap.lose(q); } break; } } else if (t > q.life && far > 60) this.heap.lose(q);
    }
    // зверь в луче перебирает ногами, а упав, встаёт и убегает
    beast(q, d) {
      const a = q.a, b = q.body, p = this.p, F = p.fauna; if (a.air !== q || a.gone || !F || !F.animals.includes(a)) { a.air = null; this.heap.lose(q); if (this.held === q) this.held = null; return; }
      const up = q === this.held, t = this.heap.t, dt = clamp(t - (q.t0 || t), 0, 0.1); q.t0 = t; b.w = null; b.U = d; let f = V.tangent(b.F, d); if (up) f = V.tangent(V.mad(f, V.cross(d, f), dt * 0.7), d); b.F = f; a.dir = d; a.fwd = f; const g = p.ground(d); a.lift = 0; a.up = V.len(b.C) - b.h / 2 - g; q.top = Math.max(q.top || 0, up ? 0 : -V.dot(b.V, d));
      if (up) return; const wet = p.sea_ && g < p.sea_ + 0.02; if (wet) { if (b.wet > 0.1) { const v = V.tangent(V.sub(q.from, d), d), n = V.dot(b.V, d); b.V = V.mad(V.mul(v, 1.1), d, n); b.F = v; b.quiet = 0; if (b.still) b.wake(); } return; } // упал в воду — плывёт туда, где его взяли
      if (!b.n && !b.still) return; if (a.up > 0.35 && a.hops < 5) { if (V.len(b.V) < 0.3) { a.hops++; const g1 = hash01(a.q, a.hops) * 6.283, x = V.anyTangent(d), z = V.cross(d, x); b.kick(V.mad(V.mad(V.mul(x, 1.5 * Math.sin(g1)), z, 1.5 * Math.cos(g1)), d, 1.1)); } return; } // спрыгивает с крыши
      if (V.len(b.V) > 0.6 && !b.still) return; a.air = null; a.up = 0; a.state = a.s.pred ? 'scared' : 'flee'; a.timer = 6; a.threat = d; a.debt = 0; if (q.top > 6) { a.hp = Math.max(0.4, a.hp - 0.3); a.stam = Math.min(a.stam === undefined ? 1 : a.stam, 0.5); } this.heap.lose(q);
    }
    // тяжёлое упало рядом: звери разбегаются, прохожий, которого задело, садится, остальные оборачиваются
    slam(n) {
      const p = this.p, R = p.R, d = V.norm(n.P), hard = n.v * Math.sqrt(n.m); if (p.fauna) for (const a of p.fauna.animals) if (a.hp > 0 && !a.air && !a.s.giant && !a.grip && a.state !== 'hatch' && near(a.dir, d, R) < 3 + hard) { a.state = a.s.pred ? 'scared' : 'flee'; a.timer = 4; a.threat = d; a.target = null; if (!a.s.pred) a.h.alarm = Math.max(a.h.alarm, 2); }
      const C = p.civ; if (!C) return; if (C.crowd) { for (const b of C.crowd.around(n.P, 1.2)) if (b.a && b.P && V.dist(b.P, n.P) < 0.55 && !b.a.hide) KS.Bodies.jolt(b.a, 3, [0.3, 1], 0, C.crowd.t); if (C.mind && C.towns.some(T => near(T.c, d, R) < T.half + 4)) C.mind.tell(hard > 2.5 ? 'беда' : 'падение', n.P, null); return; }
      for (const T of C.towns) if (T.awake && near(T.c, d, R) < T.half + 6) { const [x, z] = T.loc(d); for (const a of T.agents) if (!a.hide && !a.ride && Math.hypot(a.x - x, a.z - z) < 0.45) { KS.Bodies.jolt(a, 3, [0.3, 1], 0, C.t); C.hits[3]++; } KS.Duty.tell(T, 'грохот', x, z, null); }
    }
    // планету надолго потеряли из вида: камень снова на своём месте
    back(e) { const p = this.p; this.heap.lose(e.q); this.rocks.splice(this.rocks.indexOf(e), 1); p.gone.delete(e.key); if (p.grove && p.grove.hide) p.grove.hide(e.t.slot, e.t.dir, false); this.stir(); }
    // чем поделиться с подписью на экране
    label() { return this.held ? this.held.name || '' : this.aim ? this.aim.name : ''; }

    // --- рисование: камни, ящики и мешки — своими сетками, зверя рисует js/game.js
    batch(k) {
      if (this.m[k]) return this.m[k]; const p = this.p, c = p.civ, b = p.e.body, B = KS.Folk.Batch; if (k.startsWith('камень')) return this.m[k] = new B(KS.Mesh.boulder(b.seed, p.e.lo.srf, k[6] ? +k[6] : undefined, true, true)); if (KS.Town.TOOL[k]) return this.m[k] = new B(KS.Town.build(KS.Town.TOOL, k, c ? c.n : { seed: 1, pal: {} }));
      const i = PRE.indexOf(k[0]); return this.m[k] = i >= 0 && KS.Relics.WORKS[k] ? new B(KS.Relics.build(KS.Relics.WORKS, k, i, c ? c.n.seed : 1)) : null;
    }
    draw(cam, vals) {
      const L = this.heap.list, R = KS.R; if (!L.length) return; let any = false;
      for (const q of L) {
        const b = q.body, e = V.dist(b.C, cam.eye); if (e > 320 || V.dot(V.sub(b.C, cam.eye), cam.fwd) < -4) continue; const d = V.norm(b.C), g = Math.max(this.p.ground(d), this.p.sea_ || 0), h = V.len(b.C) - b.h / 2 - g;
        if (e < 90) R.blob(cam, V.mul(d, g + 0.03), d, V.tangent(b.F, d), b.r * 1.15, b.r * 1.15, 0.4 * (1 - smooth(2, 16, h))); if (q.a) continue; const z = q.rock && q.rock.t.breed, B = this.batch(z === undefined ? q.k : q.k + z); if (!B) continue; any = true; B.add(q.rock ? V.mad(b.P, b.U, -this.bulk(z).y * q.s) : V.mad(b.P, b.U, KS.Town.TOOL[q.k] ? q.s * (KS.Craft.LOW[q.k] || 0.2) : 0), q.s, b.F, b.U, 0, W1);
      }
      if (any) for (const k in this.m) if (this.m[k]) this.m[k].draw(vals);
    }
    free() { for (const k in this.m) if (this.m[k]) this.m[k].free(); this.m = {}; }
  }
  KS.Beam = Beam;
})(typeof window !== 'undefined' ? window : globalThis);
