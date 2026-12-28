// Жизнь на планете: виды, ареалы, стада и охота. Без DOM и WebGL.
// Кто где живёт — функция seed'а и времени, поэтому стада есть всегда, а хранить их не нужно.
(function (root) {
  'use strict';
  const KS = root.KS, { V, C, Rng, hash, hash01, clamp, lerp } = KS, H = KS.Habits, Ns = KS.Nests, { DO, begin } = H;
  const UM = 0.3;                 // единиц мира в метре: персонаж ~0.5, дерево ~4
  const HERD = 7, PACK = 2, HUNT = 42, SCARE = 7, NONE = [];
  const ROOM = 0.16; // ближе этого от тела до тела звери уже сторонятся
  const CELL = 34, WAKE = 104, SEEN = 82; // дикие стада: шаг сетки, где просыпаются и где уже видны

  const STAY = { guard: 1, drink: 1, brood: 1, birth: 1, greet: 1, call: 1, duel: 1, scratch: 1, fruit: 1, aside: 1, wall: 1, charge: 1, alert: 1 }; // эти дела не бросают, когда стадо пошло дальше
  const TALL = [2, 1.7, 2.9, 1.5, 2, 2.3, 1.7, 1.6]; // рост вида в метрах: от козы до небольшого слона, иначе с корабля их не разглядеть

  // Состав видов планеты: только seed и ступень жизни. released — вид, выпущенный игроком.
  function species(b, life, released) {
    if (b.gas || life < 1) return [];
    const r = new Rng(hash(b.seed, 21)), all = [...C.PRESETS, ...C.WILD], herb = all.filter(g => C.diet(g) === 'herb'), pred = all.filter(g => C.diet(g) === 'pred'), kin = C.kin(b.seed), out = [];
    const deal = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = r.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }, H = deal(herb), P = deal(pred); // виды на планете не повторяются
    const list = [H[0], P[0], H[1], H[2], P[1], H[3], H[4], P[2]];
    const need = [1, 2, 1, 2, 2, 3, 3, 3]; // с какой ступени жизни вид появляется
    list.forEach((g, i) => { if (life >= need[i]) out.push({ id: i, g: C.native(g, hash(b.seed, 60 + i), kin) }); });
    if (released) out.push({ id: 9, g: released, own: true });
    for (const s of out) { s.st = C.stats(s.g); s.pred = s.st.diet === 'pred'; s.seed = hash(b.seed, 80 + s.id); s.k = s.own ? 1 : clamp(Math.min(TALL[s.id] * lerp(0.85, 1.15, hash01(s.seed, 7)) / s.st.height, 5.5 / s.st.length), 1, 2.4); }
    return Ns.traits(out, b.seed);
  }
  // Кроме стад: мелочь, которая живёт под ногами у крупных, и на редкой планете — великан, один на всю планету
  function extras(b, life) {
    if (b.gas || life < 1) return []; const all = [...C.PRESETS, ...C.WILD].filter(g => C.diet(g) === 'herb'), kin = C.kin(b.seed), out = [], put = (id, g, tall, o) => { const s = { id, g, st: C.stats(g), pred: false, seed: hash(b.seed, 80 + id), eggs: 0, brood: 'live', brave: false, ...o }; s.k = tall / UM / s.st.height; s.len = s.st.length * s.k * UM; out.push(s); return s; };
    const small = [...Array(6)].map((_, i) => C.native(all[hash(b.seed, 170 + i) % all.length], hash(b.seed, 180 + i), kin)).sort((p, q) => C.stats(q).speed - C.stats(p).speed)[0]; put(21, small, 0.17, { mini: true });
    if (life > 1 && hash01(b.seed, 171) < 0.22) for (let i = 0; i < 12; i++) { const g = C.native(all[hash(b.seed, 190 + i) % all.length], hash(b.seed, 210 + i), kin), st = C.stats(g); if (st.legs < 2 || !st.stable || st.height < st.length * 0.55) continue; put(20, g, lerp(8.5, 11.5, hash01(b.seed, 172)), { giant: true }); break; }
    return out;
  }

  // env: { R, height(dir) — высота над уровнем моря в единицах мира, siteDir, onBite(урон, зверь) }
  class Fauna {
    constructor(env, list, t) {
      this.env = env; this.t = t; this.animals = []; this.herds = []; this.kills = this.births = this.drank = 0; this.nests = []; this.pools = []; this.bones = []; this.things = []; this.steps = []; this.swings = []; this.fresh = []; this.rel = {}; this.sun = null;
      this.mini = list.find(s => s.mini); const giant = list.find(s => s.giant); this.list = list = list.filter(s => !s.mini && !s.giant);
      this.folk = []; // жители за околицей: { dir, v, run, calm, hp, s, folk: true }
      list.forEach((s, i) => this.settle(s, i));
      // у каждого поселения есть своё стадо по соседству: охота, пастьба и всё остальное держатся на нём
      const herb = list.filter(s => !s.pred && !s.own), towns = env.towns || []; if (herb.length) towns.forEach((c, k) => { if (!this.herds.some(h => !h.s.pred && this.dist(h.home, c) < 62)) this.settle(herb[k % herb.length], 20 + k, c); });
      this.cells = new Map(); this.roots = this.herds.slice(); for (const h of this.roots) this.wake(h); if (giant) this.roam(giant); this.roots = this.herds.slice();
      const kin = list.filter(s => !s.own); this.herb = kin.filter(s => !s.pred); this.pred = kin.filter(s => s.pred); this.seed = kin.length ? kin[0].seed : 0; this.full = Math.min(0.85, 0.25 + this.herb.length * 0.15); // чем богаче жизнь, тем меньше пустых клеток
      this.lands = this.herb.map(s => { const r = new Rng(hash(s.seed, 500)); return [r.dir(), r.dir(), r.dir()]; }); // где какой вид обычен
    }
    // Дикие стада живут по всей суше: по одному на клетку сетки. Место, вид и путь стада считаются из seed и времени,
    // поэтому в памяти есть только те, что рядом с точкой обзора; остальные засыпают за горизонтом
    watch(eye) {
      if (!this.herb.length) return; const R = this.env.R, n = Math.round(4 * Math.PI * R * R / (CELL * CELL)), y0 = eye && eye[1], lim = (WAKE + 2) / R; // не больше одного стада за кадр
      if (eye) for (let i = Math.max(0, Math.floor((1 - y0 - lim) * n / 2)), born = 0; i < n && born < 1 && 1 - (i + 0.5) * 2 / n > y0 - lim; i++) {
        const y = 1 - (i + 0.5) * 2 / n, q = Math.sqrt(1 - y * y), a = i * 2.399963, d = [Math.cos(a) * q, y, Math.sin(a) * q]; if (this.dist(d, eye) > WAKE) continue;
        let h = this.cells.get(i); if (h === undefined) { this.cells.set(i, h = this.wild(i, d)); born++; } if (h && !h.on) { h.on = true; this.herds.push(h); this.wake(h); born++; }
      }
      for (const h of this.herds) if (h.on && !h.lead && !h.trek && (!eye || this.dist(h.home, eye) > WAKE + 24)) { h.on = false; h.full = h.chief = h.watch = h.relief = h.layer = h.wall = undefined; }
      if (this.herds.some(h => h.on === false)) { this.herds = this.herds.filter(h => h.on !== false); this.animals = this.animals.filter(a => a.h.on !== false); for (const a of this.animals) if (a.target && a.target.h && a.target.h.on === false) a.target = null; }
    }
    wild(i, c) {
      const r = new Rng(hash(this.seed, 7000 + i)), R = this.env.R, T = this.env.townR || 0, towns = this.env.towns || []; if (r.next() > this.full) return null;
      const pred = this.pred.length && r.next() < 0.24, free = pred ? 32 : 24; let s, best = null, bw = 1e9;
      if (pred) s = r.pick(this.pred); else { let bd = 9; this.lands.forEach((l, k) => { for (const p of l) { const d = V.dist(p, c) + r.next() * 0.35; if (d < bd) { bd = d; s = this.herb[k]; } } }); }
      for (let k = 0; k < 7; k++) {
        const d = k ? V.norm(V.mad(c, V.tangent(r.dir(), c), r.range(4, 16) / R)) : c, h = this.env.height(d); if (h < 0.4 || h > 9 || towns.some(t => this.dist(t, d) < T + free) || this.roots.some(q => this.dist(q.home, d) < 26)) continue;
        const x = V.anyTangent(d), z = V.cross(d, x); let wet = 0; for (let q = 0; q < 6; q++) { const a = q * 1.047; if (!this.dry(V.norm(V.add(d, V.add(V.mul(x, Math.cos(a) * 7 / R), V.mul(z, Math.sin(a) * 7 / R)))))) wet++; }
        if (wet > 2) continue; const wood = this.env.wood ? this.env.wood(d) : 0; if (wood < bw) { bw = wood; best = d; } if (wood < 4) break;
      }
      return best && { s, i: 50 + i, home: best, range: pred ? 24 : 15, goal: best, alarm: 0, next: 0, n: pred ? 1 + r.int(3) : 4 + r.int(5), seed: hash(s.seed, 9000 + i), on: false };
    }
    // Кто с кем вообще может встретиться: соседние стада целиком, чтобы не сравнивать каждого с каждым
    around() {
      const L = this.herds; for (const h of L) { h.all = []; h.mid = [0, 0, 0]; } for (const a of this.animals) { a.h.all.push(a); if (a.hp > 0) a.h.mid = V.add(a.h.mid, a.dir); a.calm = H.free(a); }
      for (const h of L) { h.mid = V.dot(h.mid, h.mid) > 0.01 ? V.norm(h.mid) : h.home; h.rad = h.s.giant ? h.s.len : 0; for (const a of h.all) if (a.hp > 0) h.rad = Math.max(h.rad, this.dist(a.dir, h.mid)); }
      for (const h of L) { h.near = []; for (const q of L) if (q === h || this.dist(q.mid, h.mid) < q.rad + h.rad + 11) for (const a of q.all) h.near.push(a); }
    }
    dist(a, b) { return V.dist(a, b) * this.env.R; }
    dry(d) { return this.env.height(d) > 0.12 && !(this.env.town && this.env.town(d)); } // в поселения звери не заходят
    // попали копьём, стрелой или пулей; by — кто
    strike(a, dmg, by) {
      if (a.hp <= 0) return true; if (a.s.giant) return false; a.hp -= dmg; a.threat = by.dir; if (a.hp <= 0) { a.hp = 0; a.state = 'dead'; a.eater = by; a.meat = 1; a.timer = 45; a.target = null; a.h.alarm = 3; return true; }
      a.state = a.s.pred ? 'scared' : 'flee'; a.timer = 6; a.target = null; if (!a.s.pred) a.h.alarm = 3; return false;
    }

    // Ареал: ровная суша, первый — рядом с точкой прибытия, хищники селятся у чужого стада
    settle(s, i, by) {
      const towns = this.env.towns || [], T = this.env.townR || 0; if (!by && !s.pred && towns.length && !s.own) by = towns[this.herds.filter(h => !h.s.pred).length % towns.length];
      const r = new Rng(i < 20 ? s.seed : hash(s.seed, i)), R = this.env.R, prey = this.herds.filter(h => !h.s.pred); let best = null, bs = -1e9;
      for (let k = 0; k < 60; k++) {
        let d; if (s.pred && prey.length) { const h = prey[i % prey.length]; d = V.norm(V.mad(h.home, V.tangent(r.dir(), h.home), r.range(24, 38) / R)); }
        else if (by && k < 50) d = V.norm(V.mad(by, V.tangent(r.dir(), by), r.range(T + 17, T + 33) / R));
        else if (i === 0 || s.own || k > 45) d = V.norm(V.mad(this.env.siteDir, V.tangent(r.dir(), this.env.siteDir), r.range(20, 60) / R)); else d = r.dir();
        const h = this.env.height(d); let wet = 0; for (let q = 0; q < 8; q++) { const a = q * 0.785, x = V.anyTangent(d), z = V.cross(d, x); if (!this.dry(V.norm(V.add(d, V.add(V.mul(x, Math.cos(a) * 11 / R), V.mul(z, Math.sin(a) * 11 / R)))))) wet++; }
        const near = this.herds.some(q => q.s.pred === s.pred && this.dist(q.home, d) < 40); let sc = (h > 0.4 ? 10 : -30) - wet * 3 - Math.max(0, h - 5) - (near ? 6 : 0) - k * 0.02 - (towns.some(c => this.dist(c, d) < T + 13) ? 25 : 0); if (sc > bs && this.env.wood) sc -= Math.min(20, this.env.wood(d)) * 0.4; // на поляне стадо видно, в чаще нет
        if (sc > bs) { bs = sc; best = d; }
      }
      if (this.env.height(best) < 0.12) return; // водный мир: жить негде
      this.herds.push({ s, i, home: best, range: s.pred ? 34 : 24, goal: best, alarm: 0, next: 0 });
    }
    // Стадо просыпается: гнездо, водопой, звери. Гнездо и водопой ищутся один раз и остаются на месте
    wake(h) {
      if (!h.nest) { h.nest = Ns.site(this, h); this.nests.push(h.nest); if (!h.s.pred) h.pool = this.pool(h); } this.spawn(h); if (h.on === undefined || h.s.pred || !this.mini) return;
      if (h.s.len * h.s.st.height * h.s.k > 1.6 && hash01(h.seed, 31) < 0.3) { const m = h.tail || (h.tail = { s: this.mini, i: h.i + 5000, host: h, home: h.home, range: h.range, goal: h.home, alarm: 0, next: 0, n: 4 + (h.seed & 1), seed: hash(h.seed, 32) }); m.on = true; this.herds.push(m); this.spawn(m); }
    }
    // Водопой: ближайшее к гнезду место, где земля спускается к воде. Соседние стада ходят на один и тот же
    pool(h) {
      const E = this.env, R = E.R, o = h.nest.dir, x = V.anyTangent(o), z = V.cross(o, x); let best = null, bd = 34; for (let i = 0; i < 12; i++) { const g = i * 0.5236, u = V.add(V.mul(x, Math.cos(g)), V.mul(z, Math.sin(g))), at = l => V.norm(V.mad(o, u, l / R)); for (let l = 4; l < bd; l += 3) if (E.height(at(l)) < 0.05) { let a = l - 3, b = l; for (let k = 0; k < 5; k++) { const m = (a + b) / 2; if (E.height(at(m)) < 0.13) b = m; else a = m; } const d = at(a - 0.35); if (this.dry(d)) { bd = l; best = { dir: d, out: V.tangent(V.sub(at(b + 2), d), d), t: 0 }; } break; } }
      if (!best) return null; const same = this.pools.find(p => this.dist(p.dir, best.dir) < 12); if (same) return same; this.pools.push(best); return best;
    }
    wetAhead(a, out) { return this.env.height(V.norm(V.mad(a.dir, out, (H.len(a) + 0.35) / this.env.R))) > 0.1; }
    // великан стоит неподалёку от точки прибытия, чтобы его было видно сразу
    roam(s) {
      const r = new Rng(hash(s.seed, 7)), R = this.env.R, c = this.env.siteDir; let best = null, bs = -1e9; for (let k = 0; k < 60; k++) { const d = V.norm(V.mad(c, V.tangent(r.dir(), c), r.range(34, 62) / R)), y = this.env.height(d); let sc = (y > 0.6 && y < 8 ? 20 : -20) - (this.env.wood ? Math.min(12, this.env.wood(d)) : 0); const x = V.anyTangent(d), z = V.cross(d, x); for (let i = 0; i < 6; i++) if (this.env.height(V.norm(V.add(d, V.add(V.mul(x, Math.cos(i) * 12 / R), V.mul(z, Math.sin(i) * 12 / R))))) < 0.4) sc -= 4; if (sc > bs) { bs = sc; best = d; } }
      if (bs < 0) return; const h = { s, i: 900, home: best, range: 60, goal: best, alarm: 0, next: 0, n: 1, seed: s.seed }; this.herds.push(h); this.spawn(h); if (this.mini) { const m = { s: this.mini, i: 901, host: h, home: best, range: 60, goal: best, alarm: 0, next: 0, n: 7, seed: hash(s.seed, 32) }; this.herds.push(m); this.spawn(m); }
    }
    spawn(h) {
      const n = h.n || (h.s.pred ? PACK : HERD), seed = h.seed || h.s.seed, L = []; this.steer(h);
      for (let k = 0; k < n; k++) {
        const q = hash(seed, 300 + k), x = V.anyTangent(h.goal), z = V.cross(h.goal, x), a = hash01(q, 1) * 6.283, l = h.s.giant ? 0 : Math.sqrt(hash01(q, 2)) * (h.s.pred ? 5 : 7);
        let d = V.norm(V.add(h.goal, V.add(V.mul(x, Math.cos(a) * l / this.env.R), V.mul(z, Math.sin(a) * l / this.env.R)))); if (!this.dry(d)) d = h.home; const kid = k && k % 4 === 3 && !h.s.mini; L.push(this.born(h, d, q, kid ? lerp(0.42, 0.62, hash01(q, 3)) : h.s.giant ? 1 : lerp(0.9, 1.08, hash01(q, 3)) * (k ? 1 : 1.1))); if (kid) { L[k].kid = true; L[k].mom = L[k - 1]; L[k].grown = 0.62 * h.s.k; }
      }
      if (h.s.pred && h.nest && hash01(seed, 77) < 0.5) for (let k = 0; k < 1 + (seed & 1); k++) { const q = hash(seed, 380 + k), c = this.born(h, Ns.at(h.nest, (k - 0.5) * 0.9, h.nest.r * 1.5 + 0.5, this.env.R), q, 0.45); c.kid = true; c.mom = L[0]; c.grown = 0.62 * h.s.k; L.push(c); }
      this.animals.push(...L);
    }
    born(h, d, q, size) { size *= h.s.k; return { h, s: h.s, dir: d, fwd: V.tangent(V.add(V.anyTangent(d), V.mul(V.cross(d, V.anyTangent(d)), hash01(q, 4) * 4 - 2)), d), v: 0, want: 0, state: h.s.pred ? 'rest' : 'graze', timer: hash01(q, 5) * 6, hp: 1, hunger: 0.25 + hash01(q, 6) * 0.45, stam: 1, size, grown: size, phase: hash01(q, 7), gait: 0, run: 0, graze: 0, yaw: 0, pitch: 0, bite: 0, dead: 0, cd: 0, target: null, q, legs: h.s.st.legs, po: { lie: 0, sit: 0, roll: 0, pitch: 0, wag: 0, shut: 0, tail: 0, lean: 0 }, wet: -99, kid: false, // все поля сразу: зверь, обраставший полями на ходу, считался втрое дольше
        n0: 0, debt: 0, calm: false, posed: false, march: false, shook: false, near: false, egged: false, dared: false, gone: false, nap: false, preen: false, P: null, mouth: null, maw: null, nib: 0, nip: 0, mw: 0, ahead: 0, up: 0, up2: 0, lift: 0, begun: 0, laid: 0, stuck: 0, sniff: 0, foot: 0, kick: -99, tight: 0, treeT: 0, meat: undefined, x: null, sk: null,
        mom: null, pal: null, foe: null, by: null, eater: null, grip: null, duel: null, game: null, food: null, meal: null, dish: 0, tree: null, rub: null, spot: null, sip: null, post: null, out: null, berth: null, bedAt: null, away: null, wander: null, carry: null, threat: null, giant: null, lure: null, glance: null, shun: null, nudge: null, fling: null, from: null, to: null, trees: null, hit: null }; }

    dark(h) { return !!this.sun && V.dot(h.mid || h.home, this.sun) < -0.05; }
    // Куда стадо бредёт сейчас и зачем: пасётся, идёт к водопою, лежит у гнезда. Новая точка каждые ~22 с, занятие — на три точки подряд, всё из seed и времени
    steer(h) {
      const t = this.t; if (h.s.giant) return; if (h.host) { h.goal = h.host.mid || h.host.goal; h.mode = h.host.mode; return; } const night = this.dark(h), nest = h.nest; if (h.trek) { h.goal = h.trek.goal; h.k = null; h.mode = 'graze'; return; } /* переселение: js/events.js */ if (h.lead) { h.goal = h.lead; h.k = null; h.mode = night ? 'night' : 'graze'; return; } // стадо ведёт пастух
      const k = Math.floor(t / 22 + h.i * 0.37) + (night ? 0.5 : 0); if (k === h.k) return; h.k = k; h.turnT = t; const S = h.seed || h.s.seed, R = this.env.R, r = new Rng(hash(S, 1000 + Math.floor(k))), x = V.anyTangent(h.home), z = V.cross(h.home, x), q = hash01(S, 3000 + Math.floor(k / 3)), by = (d, l, w) => { const e = V.norm(V.mad(d, V.tangent(w, d), l / R)); return this.dry(e) ? e : h.home; };
      h.mode = night ? 'night' : h.s.pred || !nest ? 'graze' : h.pool && q < 0.26 ? 'water' : q < 0.42 ? 'rest' : 'graze'; if (nest && (night || h.mode === 'rest')) { h.goal = by(nest.dir, nest.r + 2, V.sub(h.home, nest.dir)); return; } if (h.mode === 'water') { h.goal = by(h.pool.dir, 2.4, V.mul(h.pool.out, -1)); return; }
      if (!h.s.pred && !h.s.own && r.next() < 0.3) { const g = this.herds.find(g => g !== h && !g.s.pred && !g.host && !g.s.giant && g.s !== h.s && g.mode === 'graze' && this.dist(g.home, h.home) < h.range * 1.9 && this.dist(g.goal, h.home) < h.range * 1.4); if (g) { h.goal = by(g.goal, 5, V.sub(h.home, g.goal)); return; } } // мирные соседи пасутся рядом
      for (let i = 0; i < 6; i++) { const a = r.next() * 6.283, l = Math.sqrt(r.next()) * h.range * 0.7 / R, d = V.norm(V.add(h.home, V.add(V.mul(x, Math.cos(a) * l), V.mul(z, Math.sin(a) * l)))); if (this.dry(d)) { h.goal = d; return; } } h.goal = h.home;
    }

    // player: { dir, foot (пешком), run, alt (высота корабля), flash (вспышка) } | null
    update(dt, t, player) {
      this.t = t; this.dt = dt; this.eye = player ? player.dir : null; this.steps.length = 0; const A = this.animals; this.around(); this.dead = A.filter(a => a.hp <= 0);
      for (const h of this.herds) { this.steer(h); h.alarm = Math.max(0, h.alarm - dt); H.herd(this, h, dt); } H.meet(this);
      this.odd = 1 - (this.odd || 0); for (const a of A) this.live(a, dt, player);
      this.dt = dt; this.part(dt); this.props(dt); if (this.fresh.length) { this.animals = this.animals.concat(this.fresh); this.fresh = []; } if (this.lost) { this.animals = this.animals.filter(a => !a.gone); this.lost = false; }
    }
    // один зверь за один кадр
    live(a, real, player) {
        let dt = this.dt = real; const eye = this.eye; if (eye && !a.grip && a.state !== 'held' && a.state !== 'hatch' && !a.s.giant && this.dist(eye, a.dir) > 52) { if ((a.n0 + this.odd) & 1) { a.debt += real; return; } dt = this.dt = real + a.debt; } a.debt = 0; // далёкие — через кадр, за два сразу
        a.cd = Math.max(0, a.cd - dt); a.timer -= dt; a.bite = Math.max(0, a.bite - dt * 3); if (a.size < a.grown) a.size = Math.min(a.grown, a.size + dt * 0.006 * a.s.k); a.P = a.mouth = null; a.nib = 0; a.ahead = 0; a.lift += (a.up2 - a.lift) * Math.min(1, dt * 3); a.up2 = 0;
        if (a.hp <= 0) { this.corpse(a, dt); return; }
        if (a.air) { const u = this.t + a.q % 31, v = a.air.body; a.gait = Math.min(0.9, a.gait + dt * 3); a.run = 0.35; a.phase += dt * 1.5; a.graze = 0; a.v = 0; a.P = { roll: 0.16 * Math.sin(u * 3.1), pitch: v.goal ? -0.18 + 0.1 * Math.sin(u * 2.3) : 0.25, tail: 0.7 }; H.posture(this, a, dt); return; } // луч держит его над землёй: ноги бегут по воздуху (js/beam.js)
        const top = a.s.st.speed * UM * lerp(0.8, 1, Math.min(1, a.size)), c = { W: [0, 0, 0], sp: 0, look: null, turn: null, graze: false, free: false, yaw: 0, top, walk: Math.min(top * 0.33, 0.42) }, pd = player ? this.dist(player.dir, a.dir) : 1e9, was = a.dir;
        if (player && player.flash && pd < 10 && !a.s.giant) { if (a.grip) this.loose(a); a.state = 'scared'; a.timer = 6; a.target = null; if (!a.s.pred) a.h.alarm = 3; }
        if (a.s.giant) H.giant(this, a, c, dt); else if (a.s.pred) this.hunter(a, dt, c, player, pd); else this.grazer(a, dt, c, player, pd);
        if (a.shun && (a.state !== 'eat' || c.sp)) { // сосед рядом: идущий отворачивает и придерживает шаг, стоящий переступает от него
          const s = a.shun, f = V.dot(s, a.fwd), y = V.mad(s, a.fwd, -f), l = V.len(y); if (!c.sp) a.nudge = V.add(a.nudge || [0, 0, 0], V.mul(s, 0.1 * dt / Math.max(1, V.len(s)))); else { c.W = V.add(c.W, V.mul(y, 1.8 / Math.max(1, l))); if (f < -0.2) { if (l < 0.2) c.W = V.add(c.W, V.mul(V.cross(a.dir, a.fwd), 0.6)); c.sp *= Math.max(a.state === 'flee' ? 0.6 : 0.15, 1 + f); } }
        } a.shun = null;
        if (a.state === 'flee') for (const q of a.h.all) if (q !== a && q.hp > 0 && this.dist(q.dir, a.dir) < 6) c.W = V.add(c.W, V.mul(V.tangent(q.fwd, a.dir), 0.12)); // бегут вместе
        if (c.graze && a.v < c.walk * 0.5) a.graze = Math.min(1, a.graze + dt * 0.9); else a.graze = Math.max(0, a.graze - dt * (a.state === 'flee' ? 5 : 1.6));
        if (a.fling) { a.nudge = V.add(a.nudge || [0, 0, 0], V.mul(a.fling, dt)); a.fling = V.mul(a.fling, Math.exp(-dt * 6)); if (V.len(a.fling) < 0.05) a.fling = null; }
        H.posture(this, a, dt); if (c.free) this.carry(a, was, dt); else this.move(a, c.W, c.sp, dt, c.look, c);
    }
    note(kind, a, b) { const r = this.rel[kind] || (this.rel[kind] = { n: 0, t: -99 }); if (this.t - r.t > 5) r.n++; r.t = this.t; }

    // --- травоядный: сперва опасность, потом стадо, потом свои дела
    grazer(a, dt, c, player, pd) {
      const h = a.h, t = this.t, toward = (d, k) => { c.W = V.add(c.W, V.mul(V.tangent(V.sub(d, a.dir), a.dir), k)); }, act = () => { const f = DO[a.state]; if (!f || f(this, a, c)) H.pick(this, a); }; if (a.state === 'hatch') return act();
      if (a.state === 'held') { const b = a.by; if (!b || b.hp <= 0 || !b.grip || b.grip.T !== a) { a.state = 'flee'; a.timer = 4; a.threat = b ? b.dir : h.home; } else { const u = t * 5 + a.phase * 9, s = V.cross(a.dir, a.fwd); toward(b.dir, -1); c.W = V.add(c.W, V.mul(s, 0.9 * Math.sin(u * 0.7))); c.sp = c.walk * (0.5 + 1.5 * Math.max(0, Math.sin(u))); a.P = { roll: 0.2 * Math.sin(u * 1.3), pitch: -0.3, tail: 0.6 }; a.bite = Math.max(a.bite, 0.6); return; } }
      // угроза: хищник рядом, бегущий человек, низко летящий корабль. Дозорный замечает раньше, спящий — позже
      let danger = null, who = null, bd = SCARE; const wary = a.state === 'guard' ? 1.75 : a.state === 'sleep' ? 0.7 : 1, S = a.s.mini ? 0.35 : 1;
      if (!a.s.mini) for (const q of h.near) if (q.s.pred && !q.kid && q.hp > 0 && q.state !== 'eat' && q.state !== 'back' && q.state !== 'grip') { const d = this.dist(q.dir, a.dir) * (q.state === 'chase' ? 0.7 : q.state === 'stalk' ? 1.5 : q.state === 'rest' ? 2.2 : 1.8) / wary; if (d < bd) { bd = d; danger = q.dir; who = q; } }
      for (const q of this.folk) { const d = this.dist(q.dir, a.dir) * (q.calm ? (h.lead || h.trust > t ? 20 : 6) : q.run > 0.4 ? 1.1 : 1.9) / S; if (d < bd) { bd = d; danger = q.dir; who = null; } }
      if (player) { const d = (player.foot ? pd * (player.run ? 1.6 : 2.8) : pd + player.alt) / S; if (d < bd) { bd = d; danger = player.dir; who = null; } }
      if (danger && who && !h.wall && a.s.brave && who.state === 'chase' && who.target && who.target.h === h && who.target.kid && !(t < h.wallT)) { const L = h.all.filter(q => H.grown(q) && q.state !== 'held' && this.dist(q.dir, who.target.dir) < 11).sort((p, q) => this.dist(p.dir, who.target.dir) - this.dist(q.dir, who.target.dir)).slice(0, 4); h.wallT = t + 30; if (L.length > 2) { h.wall = { foe: who, kid: who.target, L, till: t + 9 }; for (const q of L) begin(q, 'wall', 9); } }
      if (h.wall && a.state === 'wall' && h.wall.L.includes(a)) return act(); if (a.state === 'charge') return act();
      if (danger) { if (a.state === 'guard' && who && who.state !== 'chase') { begin(a, 'cry', 1.1); a.threat = danger; } else if (a.state === 'cry' && a.timer > 0) { a.threat = danger; } else { if (a.state !== 'flee') h.alarm = Math.max(h.alarm, 2.5); a.state = 'flee'; a.timer = 3 + hash01(a.q, 9); a.threat = danger; h.threat = danger; } }
      else if (h.alarm > 0 && a.state !== 'flee' && a.state !== 'cry' && !a.s.mini) { const s = h.all.find(q => q.state === 'flee' && this.dist(q.dir, a.dir) < 9); if (s) { a.state = 'flee'; a.timer = 2.4; a.threat = s.threat; } else if (a.state !== 'alert' || a.timer <= 0) { a.state = 'alert'; a.timer = 1.5; a.threat = h.threat || a.threat; } }
      if (a.state === 'scared') { a.state = 'flee'; a.threat = player ? player.dir : h.home; }
      if (a.state === 'cry') { c.look = a.threat; if (Math.sin(t * 9) > 0) a.bite = Math.max(a.bite, 0.8); a.P = { pitch: -0.4, tail: 1 }; h.alarm = Math.max(h.alarm, 3); h.threat = a.threat; if (a.timer <= 0) { a.state = 'flee'; a.timer = 3; } return; }
      if (a.state === 'flee') { const near = h.wall && h.wall.kid === a; toward(a.threat, -1.4); const w = this.dist(a.dir, h.home); toward(h.home, clamp(w / h.range - 0.7, 0, 1.6)); a.stam = Math.max(0, a.stam - dt / 14); c.sp = c.top * (near ? 0.4 : 1) * (a.stam > 0 ? 1 : 0.8) * (a.hp < 1 ? lerp(0.45, 0.85, a.hp) : 1); if (a.hp < 1) a.P = { roll: 0.1 * Math.sin(t * 9) }; if (a.timer <= 0) { a.state = 'alert'; a.timer = 2; } return; }
      a.stam = Math.min(1, a.stam + dt / 10); a.hp = Math.min(1, a.hp + dt / 60);
      if (a.lure && t < a.lure.till) { const q = this.dist(a.lure.dir, a.dir); if (q > a.lure.r) { a.state = 'walk'; a.wander = null; toward(a.lure.dir, 1); c.sp = c.walk * 1.2; a.timer = 1; } else { a.state = 'graze'; c.graze = true; a.timer = 2; c.look = a.graze < 0.2 ? a.lure.dir : null; } return; } a.lure = null;
      if (a.state === 'alert') { c.look = a.threat; a.P = { pitch: -0.2 }; if (a.timer <= 0) H.pick(this, a); return; }
      if (a.s.mini) { if (a.state !== 'peck') begin(a, 'peck', 0); return act(); }
      // стадо пошло: первым вожак, остальные трогаются за ним, малыши держатся матери
      const hd = this.dist(a.dir, h.goal), lag = a === h.chief ? 0 : 0.8 + hash01(a.q, 12) * 3.6; if (!STAY[a.state] && !a.kid && hd > (a === h.chief ? 4 : 7) && (hd > 16 || t - (h.turnT || 0) > lag)) { a.state = 'walk'; a.wander = null; a.timer = 0.6; a.march = true; toward(h.goal, 1); c.sp = c.walk * (hd > 14 ? 1.7 : a === h.chief ? 1.25 : 1.1); return; } a.march = false;
      if (a.state === 'drink') a.ahead = 0.3; if ((a.state === 'sleep' || a.state === 'doze') && h.mode !== 'night' && hd > 11) return H.pick(this, a); act();
    }

    // --- хищник: голод, погоня, схватка, туша, логово
    hunter(a, dt, c, player, pd) {
      const t = this.t, h = a.h, toward = (d, k) => { c.W = V.add(c.W, V.mul(V.tangent(V.sub(d, a.dir), a.dir), k)); }, act = () => { const f = DO[a.state]; if (!f || f(this, a, c)) this.idle(a); }; if (a.state === 'hatch') return act(); a.hp = Math.min(1, a.hp + dt / 90);
      if (a.state === 'scared') { toward(a.threat || (player ? player.dir : h.home), -1); c.sp = c.top * (a.hp < 1 ? lerp(0.35, 0.9, a.hp) : 1); if (a.hp < 1) a.P = { roll: 0.12 * Math.sin(t * 8) }; if (a.timer <= 0) { begin(a, 'rest', 8, { nap: false, preen: true }); a.threat = null; } return; }
      if (a.kid) { if (player && player.foot && pd < 4) { a.state = 'scared'; a.timer = 3; a.threat = player.dir; return; } const n = h.nest, far = n ? this.dist(n.dir, a.dir) : 0; if (far > 8) { H.go(this, a, c, n.dir, n.r + 1.2, c.walk * 1.8); a.state = 'follow'; a.timer = 1; return; } if (a.state !== 'eat') { const q = this.things.find(q => q.k === 'chunk' && !q.gone && this.dist(q.dir, a.dir) < 9); if (q && (!q.by || q.by === a) && a.state !== 'fruit') begin(a, 'fruit', 20, { food: q }); } if (a.state === 'follow' && a.timer > 0) return; const f = DO[a.state]; if (!f || a.state === 'follow' || f(this, a, c)) H.pick(this, a); return; }
      a.hunger = Math.min(1, a.hunger + dt / (this.dark(h) ? 200 : 80)); if (a.state === 'grip') return this.hold(a, dt, c);
      if (a.state === 'eat') { const T = a.target; if (a.timer <= 0 || !T || T.hp > 0 || T.meat <= 0.03 || T.gone) { a.target = null; if (T && T.hp <= 0 && !h.fed && h.nest && h.all.some(q => q.kid && q.hp > 0) && this.dist(h.nest.dir, a.dir) < 70) { h.fed = true; begin(a, 'haul', 70, { carry: 'chunk' }); } else begin(a, 'rest', 10, { nap: true }); return; } const S = this.table(a, T); if (!S) { begin(a, 'rest', 6, { target: null, nap: false, preen: true }); return; } if (H.go(this, a, c, S, 0.22, c.walk * 1.6)) { H.face(a, c, T.dir); c.graze = true; a.nib = 0.4 + 0.3 * Math.sin(t * 7); a.P = { roll: 0.06 * Math.sin(t * 5) }; T.meat -= dt / 30; a.hunger = Math.max(0, a.hunger - dt / 6); } return; }
      // человек вплотную отвлекает даже от охоты
      if (player && player.foot && pd < 5 && a.stam > 0.3 && !(a.target && a.target.player)) { a.state = 'chase'; a.target = { player: true }; }
      if (a.state === 'chase' || a.state === 'stalk') {
        const T = a.target, lost = !T || (T.player ? !player || !player.foot || pd > 24 : T.folk ? T.safe : T.hp <= 0 || T.gone || T.by && T.by !== a && T.by.grip && T.by.h !== h) || this.dist(a.dir, h.home) > h.range * 2.4;
        if (lost) { if (T && T.hp <= 0 && T.eater && T.eater.h === h && !T.gone) begin(a, 'eat', 12, { target: T }); else begin(a, 'rest', 3, { target: null, nap: false, preen: false }); return; }
        const d = T.player ? player.dir : T.dir, q = this.dist(d, a.dir), hit = (a.s.st.length * 0.4 + 0.5) * UM * a.size + 0.22; c.look = d; if (T.h && T.h.fed) h.fed = false;
        if (a.state === 'stalk') { toward(d, 1); c.sp = c.walk * 1.5; a.P = { pitch: 0.2, lean: 0.25, tail: -0.3 }; if (q < 5.5 || q < 9 && (T.v || 0) > c.walk * 1.6) a.state = 'chase'; }
        else { // рывок: пока есть силы, хищник быстрее своей добычи, но хватает его ненадолго
          const prey = T.player ? 0 : T.s.st.speed * UM; toward(d, 1); c.sp = Math.max(c.top * 1.1, prey * 1.33) * (a.hp < 1 ? lerp(0.5, 1, a.hp) : 1); a.stam -= dt / 10; if (a.stam <= 0) { begin(a, 'rest', 14, { target: null, nap: true }); a.stam = -0.6; return; }
          const W = T.h && T.h.wall; if (W && W.foe === a) { const b = W.L.find(b => b.hp > 0 && b.state === 'wall' && this.dist(b.dir, a.dir) < 1.9 + H.len(b)); if (b) { this.note('защита', b, a); W.till = Math.min(W.till, t + 4); a.stam = 0.1; a.hunger = Math.max(0.2, a.hunger - 0.25); begin(a, 'back', 7, { foe: b, target: null }); const g = W.L.reduce((p, q) => !p || this.heft(q) > this.heft(p) ? q : p, null); if (hash01(a.q, Math.floor(t)) < 0.6) begin(g, 'charge', 2.6, { foe: a }); return; } } }
        const beast = !T.player && !T.folk, bite = beast ? q < 6 && this.jaw(a, T) < Math.max(0.12, 0.62 * this.build(a).r) : q < hit; if (beast ? bite : q < hit * 0.8) c.sp = Math.min(c.sp, T.player ? 0.1 : T.v); // вплотную держит скорость добычи
        if (bite && a.cd <= 0) { a.cd = 1.1; a.bite = 1; if (T.player) this.env.onBite(clamp(8 + a.s.st.mass * 0.06, 8, 22), a); else if (T.folk) { T.hit = a; a.state = 'rest'; a.target = null; a.timer = 5; a.hunger = 0.3; } else if (T.state === 'held' && T.by && T.by !== a) { T.by.grip.help++; T.hp = Math.max(0.1, T.hp - 0.1); } else this.grab(a, T); } return;
      }
      if (a.state === 'rest' || a.state === 'roam') {
        a.stam = Math.min(1, a.stam + dt / 9); if (player && player.foot && pd < (a.hunger > 0.45 ? 11 : 4.5) && a.timer < 5) { a.state = pd < 6 ? 'chase' : 'stalk'; a.target = { player: true }; a.stam = 1; return; }
        if (a.hunger > 0.3 && this.dead.length && !(t < a.sniff)) { a.sniff = t + 1 + a.phase; let b = null, bd = 44; for (const q of this.dead) if (q.meat > 0.15 && q.dead > 0.9) { const d = this.dist(q.dir, a.dir); if (d < bd) { bd = d; b = q; } } if (b) { h.fed = false; if (b.eater && b.eater.h === h) begin(a, 'eat', 14, { target: b }); else begin(a, 'wait', 34, { food: b, dared: false }); return; } }
        if (a.hunger > 0.55 && a.stam > 0.8 && a.hp > 0.6) { let b = null, bd = HUNT; for (const q of this.folk) if (!q.safe) { const d = this.dist(q.dir, a.dir) * 2.2; if (d < bd) { bd = d; b = q; } } for (const q of this.animals) if (!q.s.pred && !q.s.mini && !q.s.giant && q.hp > 0 && q.state !== 'hatch') { const d = this.dist(q.dir, a.dir) + q.size / q.s.k * 6; if (d < bd) { bd = d; b = q; } } if (b) { a.state = 'stalk'; a.target = b; h.fed = false; return; } }
      } a.stam = Math.min(1, a.stam + dt / 9); act();
    }
    idle(a) { const q = hash01(a.q, Math.floor(this.t)), w = hash01(a.q, Math.floor(this.t) + 7), night = this.dark(a.h); begin(a, night || a.state !== 'rest' ? 'rest' : 'roam', 5 + q * 8 + (night ? 12 : 0), { target: null, foe: null, nap: night || w < 0.45, preen: w > 0.7 }); }

    // Вцепился: дальше несколько секунд борьбы, и исход зависит от веса, помощи стаи, ран и соседей добычи
    grab(a, T) {
      const n = Math.floor(this.t * 5), r = hash01(a.q ^ T.q, n), w = hash01(a.q ^ T.q, n + 3), ratio = clamp(this.heft(T) / this.heft(a), 0.2, 3), pack = a.h.all.filter(q => q !== a && H.grown(q) && this.dist(q.dir, a.dir) < 6).length, own = T.h.all.filter(q => q !== T && H.grown(q) && this.dist(q.dir, T.dir) < 5).length;
      const kill = clamp(0.6 + 0.15 * pack - 0.14 * (ratio - 1) + (T.hp < 1 ? 0.3 : 0) + (T.kid ? 0.12 : 0) - (T.s.brave ? 0.05 * own : 0), 0.15, 0.93); a.grip = { T, t: 0, len: 1.5 + w * 1.9, help: 0, end: r < kill ? 'kill' : !T.kid && ratio > 0.4 && w < 0.5 ? 'kick' : 'free' }; a.state = 'grip'; a.target = T; T.state = 'held'; T.by = a; T.duel = T.game = null; T.lure = null; T.h.alarm = 3; T.h.threat = a.dir; this.note('охота', a, T);
    }
    loose(a) { const T = a.grip && a.grip.T; a.grip = null; if (T && T.by === a) { T.by = null; if (T.state === 'held') { T.state = 'flee'; T.timer = 5; T.threat = a.dir; } } }
    hold(a, dt, c) {
      const G = a.grip, T = G && G.T; if (!T || T.hp <= 0 || T.by !== a || this.dist(T.dir, a.dir) > 5) { this.loose(a); return this.idle(a); } G.t += dt * (1 + 0.4 * G.help); const u = this.t * 11, d = this.jaw(a, T); c.W = V.tangent(V.sub(T.dir, a.dir), a.dir); c.sp = d > 0.16 ? Math.max(T.v * 1.25, c.walk) : T.v * 0.9; c.look = T.dir; a.mouth = V.mul(T.dir, V.len(H.eye(this, T)) - this.build(T).r * 0.4); a.P = { roll: 0.16 * Math.sin(u), pitch: 0.12, lean: -0.25 }; a.nib = 0.35; T.hp = Math.max(0.25, T.hp - dt * 0.12); if (G.t < G.len) return;
      const t = this.t; a.grip = null; T.by = null; this.ends = this.ends || {}; this.ends[G.end] = (this.ends[G.end] || 0) + 1;
      if (G.end === 'kill') { this.kills++; T.hp = 0; T.eater = a; T.timer = 60; T.meat = 1; T.state = 'dead'; T.h.alarm = 3; for (const q of a.h.all) if (H.grown(q) && (q === a || q.target === T)) begin(q, 'eat', 15, { target: T }); a.stam = 1; a.h.fed = false; return; }
      T.state = 'flee'; T.timer = 6; T.threat = a.dir; T.stam = 1; const away = V.tangent(V.sub(a.dir, T.dir), a.dir);
      if (G.end === 'kick') { T.kick = t; a.hp = Math.max(0.25, a.hp - 0.4); a.fling = V.mul(away, 3.2); begin(a, 'scared', 9, { threat: T.dir, target: null }); a.stam = 0.2; } else { a.fling = V.mul(away, 1.2); a.stam -= 0.35; if (a.stam > 0.3) { a.state = 'chase'; a.cd = 1.4; } else begin(a, 'rest', 9, { target: null, nap: false, preen: true }); }
    }
    // поединок кончен: проигравший отходит, победивший в споре за стадо становится вожаком
    settle2(D) { const w = D.win, l = D.a === w ? D.b : D.a; if (D.why === 'вожак' && w.h.chief !== w) w.h.chief = w; begin(l, 'walk', 4, { wander: V.tangent(V.sub(l.dir, w.dir), l.dir), duel: null }); begin(w, 'groom', 4, { duel: null }); w.bite = 0.8; }
    // место у туши: каждый встаёт со своей стороны; кому не хватило, тот ждёт
    table(a, T) {
      const R = this.env.R, q = this.build(T), l = H.len(a) * 0.9, w = q.r + l, L = q.l * 0.75 + l, X = V.cross(T.dir, T.fwd), at = g => V.norm(V.add(T.dir, V.add(V.mul(T.fwd, Math.cos(g) * L / R), V.mul(X, Math.sin(g) * w / R)))); if (a.meal === T) return at(a.dish);
      const d = V.sub(a.dir, T.dir), g0 = Math.atan2(V.dot(d, X), V.dot(d, T.fwd)), me = this.build(a).r, others = this.eaters(T).filter(o => o !== a && o.meal === T); for (let i = 0; i < 25; i++) { const g = g0 + (i & 1 ? 1 : -1) * Math.ceil(i / 2) * 0.262, p = at(g); if (others.every(o => this.dist(this.table(o, T), p) > (me + this.build(o).r) * 1.15 + 0.12)) { a.meal = T; a.dish = g; return p; } } return null;
    }
    eaters(T) { return this.animals.filter(q => q.state === 'eat' && q.target === T); }

    // --- мир вокруг: плоды, куски, деревья, кости
    drop(k) { if (this.things.length > 24) return null; const h = (n) => hash01(hash(Math.floor(this.t * 9), n), Math.floor(k.dir[0] * 9999)), a = h(1) * 6.283, l = k.r + 0.25 + h(2) * 0.28 * k.sc, x = V.anyTangent(k.dir), z = V.cross(k.dir, x), d = V.norm(V.add(k.dir, V.add(V.mul(x, Math.cos(a) * l / this.env.R), V.mul(z, Math.sin(a) * l / this.env.R)))); if (!this.dry(d)) return null; const q = { k: 'fruit', dir: d, y: (k.top || 2.2) * k.sc * (0.55 + 0.2 * h(3)), v: 0, age: 0, eaten: 0, r: 0.13, rot: a, spin: 3 }; this.things.push(q); return q; }
    shed(h) { const L = (h.wood ? h.wood.l : NONE).filter(k => !k.rock && !k.den && k.sc > 0.9 && this.dist(k.dir, h.mid) < h.rad + 6); if (!L.length) return; const k = L[hash(h.i, Math.floor(this.t)) % L.length], q = this.drop(k); if (!q) return; h.all.filter(a => a.hp > 0 && H.free(a) && a !== h.watch && a.state !== 'sleep' && a.state !== 'brood' && this.dist(a.dir, q.dir) < 9).sort((a, b) => this.dist(a.dir, q.dir) - this.dist(b.dir, q.dir)).slice(0, 2).forEach(a => begin(a, 'fruit', 15, { food: q })); }
    sway(k, amp, w) { let e = this.swings.find(e => e.k === k); if (!e) { if (this.swings.length > 5) return; this.swings.push(e = { k, dir: k.dir, v: [0, 0, 0], to: [0, 0, 0] }); } e.to = V.mul(w, amp); e.t = this.t; }
    props(dt) {
      for (const q of this.things) { q.age += dt; if (q.y > 0 || q.v < 0) { q.v -= 3 * dt; q.y += q.v * dt; if (q.y < 0) { q.y = 0; q.v = q.v < -0.8 ? -q.v * 0.32 : 0; q.spin *= 0.4; } q.rot += (q.spin || 0) * dt; } if (q.age > 110) { q.sink = (q.sink || 0) + dt * 0.03; if (q.sink > 0.3) q.gone = true; } } if (this.things.some(q => q.gone)) this.things = this.things.filter(q => !q.gone);
      for (const e of this.swings) { const k = 1 - Math.exp(-dt * 7); e.v = V.lerp(e.v, this.t - e.t > 0.12 ? [0, 0, 0] : e.to, k); } this.swings = this.swings.filter(e => this.t - e.t < 0.2 || V.len(e.v) > 1e-3); for (const b of this.bones) b.t += dt; if (this.bones.length > 30 || this.bones.some(b => b.t > 330)) this.bones = this.bones.filter(b => b.t <= 330).slice(-30);
    }
    // Лес вокруг стада: один список на всех, живёт, пока стадо из него не вышло. Не больше одного нового списка за кадр
    woods(h) {
      const t = this.t, W = h.wood; if (!this.env.trunks) return NONE; if (W && (t < W.again || t < W.till && h.rad + this.dist(h.mid, W.c) + 2.8 < W.r) || this.hewn === t) return W ? W.l : NONE;
      this.hewn = t; const r = Math.min(24, h.rad + 7), l = this.env.trunks(h.mid, r).slice(); for (const N of this.nests) if (this.dist(N.dir, h.mid) < r + N.r && !(N.h === h && N.k === 'pit')) l.push({ dir: N.dir, r: N.r * 1.06, den: true, sc: 0, rock: true }); /* гнездо обходят, как валун */ h.wood = { c: h.mid, r, l, again: t + 1.5, till: t + (l.length ? 25 : 3) }; return l;
    }
    // Тела не проходят друг сквозь друга: каждое — толстая линия от хвоста до головы. Кто вошёл в соседа, расходится с ним поровну от ближайших точек двух спин.
    // Сдвиг войдёт в следующий шаг, и ноги его отработают
    part(dt) {
      const R = this.env.R, A = this.animals, z = Math.min(1, dt * 12), far = this.eye; A.forEach((a, i) => { a.n0 = i; });
      for (const a of A) {
        if (a.hp <= 0 || a.state === 'hatch' || far && this.dist(far, a.dir) > 80) continue; const p = this.build(a);
        for (const b of a.h.near) {
          if (b.n0 <= a.n0 || b.hp <= 0 || b.state === 'hatch' || a.s.giant !== b.s.giant && (a.s.mini || b.s.mini)) continue; const kin = a.duel && a.duel === b.duel || a.game && a.game === b.game || a.pal === b || b.pal === a || a.mom === b && a.state === 'nurse' || b.mom === a && b.state === 'nurse', hunt = kin || a.target === b || b.target === a, q = this.build(b), d = V.sub(V.mad(V.mul(V.sub(a.dir, b.dir), R), a.fwd, p.c), V.mul(b.fwd, q.c)), l = V.len(d), m = (p.r + q.r) * (kin ? 1.02 : hunt ? 0.98 : 1.1), M = hunt ? m : m + ROOM; if (l > p.l + q.l + M) continue;
          const e = V.dot(a.fwd, b.fwd), u = V.dot(a.fwd, d), v = V.dot(b.fwd, d), k = 1 - e * e, h = clamp(e * (k > 0.01 ? clamp((e * v - u) / k, -p.l, p.l) : 0) + v, -q.l, q.l), s = clamp(e * h - u, -p.l, p.l), near = V.sub(V.mad(d, a.fwd, s), V.mul(b.fwd, h)), g = V.len(near); if (g >= M) continue;
          const f = Math.min(1, g / (0.35 * m)), D = V.add(V.mul(near, g > 1e-4 ? f / g : 0), l > 0.02 ? V.mul(d, (1 - f) / l) : V.mul(V.cross(a.dir, a.fwd), 1 - f)), o = V.mul(D, 1 / Math.max(0.2, V.len(D))); /* спины скрестились — расходятся от середины к середине */
          if (!hunt) { const y = V.mul(o, Math.min(1.5, (M - g) / ROOM)); a.shun = V.add(a.shun || [0, 0, 0], y); b.shun = V.sub(b.shun || [0, 0, 0], y); if (g < m + ROOM * 0.5) a.tight = b.tight = this.t + 0.2; } /* бок о бок длинное тело поворачивает осторожно, чтобы не ударить соседа крупом */ if (g >= m) continue;  const w = this.heft(b) / (this.heft(a) + this.heft(b)), X = V.mul(o, (m - g) * z); a.nudge = V.add(a.nudge || [0, 0, 0], V.mul(X, w)); b.nudge = V.sub(b.nudge || [0, 0, 0], V.mul(X, 1 - w)); /* отступает тот, кто легче */
        }
      }
    }
    // Игрок упёрся в зверя: d — где он хочет встать на высоте y
    bar(d, y, r, tall) { let D = d; for (const a of this.animals) { if (a.hp <= 0 || a.target && a.target.player || this.dist(a.dir, d) > (a.s.giant ? 12 : 4)) continue; const q = this.build(a); if (a.s.giant) { D = this.shins(a, D, y, r); continue; } D = KS.Bodies.block(D, y, r, tall, V.mul(a.dir, this.env.ground ? this.env.ground(a.dir) : y), V.tangent(a.fwd, a.dir), a.dir, q.r * 0.9, q.l, q.c, 2 * q.r + 0.4 * a.size, false); } return D; }
    // под брюхом великана можно пройти, в ноги — упрёшься
    shins(a, d, y, r) { const R = this.env.R, sk = a.s.sk, k = UM * a.size, x = V.cross(a.dir, a.fwd); for (const l of sk.legs) for (const s of [1, -1]) { const j = l.j[3], p = V.norm(V.add(a.dir, V.add(V.mul(x, s * j[0] * k / R), V.mul(a.fwd, (j[2] + sk.lean) * k / R)))), m = l.r[2] * k + r, v = V.sub(d, p), g = V.len(v) * R; if (g < m) d = V.norm(V.mad(p, g > 1e-4 ? V.tangent(v, p) : x, m / R)); } return d; }
    // сколько от морды охотника до тела добычи
    jaw(a, T) { const R = this.env.R, p = this.build(a), q = this.build(T), d = V.sub(V.mad(V.mul(V.sub(a.dir, T.dir), R), a.fwd, p.c + p.l), V.mul(T.fwd, q.c)); return V.len(V.mad(d, T.fwd, -clamp(V.dot(T.fwd, d), -q.l, q.l))) - q.r - p.r * 0.5; }
    // толщина, полдлины и середина тела в мире: у длинной шеи она далеко впереди ног
    build(a) { const s = a.s; if (!s.trim) { const sk = s.sk || (s.sk = C.skeleton(s.g)), z = sk.S.map(p => p[2]); s.trim = [0.86 * Math.max(...sk.r, ...sk.limbs.map(l => 0.9 * Math.max(...l.j.slice(0, 3).map(j => Math.abs(j[0]) + l.r[1] * 0.5)))), (Math.max(...z) - Math.min(...z)) / 2, (Math.max(...z) + Math.min(...z)) / 2]; } const k = UM * a.size; return { r: s.trim[0] * k, l: s.trim[1] * k, c: s.trim[2] * k }; }
    // вес тела: как у жителей, по объёму скелета (взрослый житель — около 0,014)
    heft(a) { const s = a.s; if (!s.bulk) s.bulk = KS.Bodies.box(s.sk || (s.sk = C.skeleton(s.g))).m; return s.bulk * a.size ** 3; }
    // стволы и камни вплотную к зверю; список обновляется несколько раз в секунду, а не каждый кадр
    trees(a) { if (!(a.treeT > this.t)) { a.treeT = this.t + 0.3 + a.q % 7 * 0.02; a.trees = this.woods(a.h).filter(k => this.dist(k.dir, a.dir) < k.r + 2.8); } return a.trees; }
    move(a, W, sp, dt, look, c) {
      const R = this.env.R, l = V.len(W), low = Math.max(a.po.lie || 0, (a.po.sit || 0) * 0.7), ahead = a.ahead || 0.9; if (low > 0.3) sp = 0; /* сперва встать, потом идти */ const sk = a.s.sk || (a.s.sk = C.skeleton(a.s.g)), wide = a.s.wide || (a.s.wide = Math.max(...sk.r, 0.3 * (sk.S[sk.n - 1][2] - sk.S[0][2]) / 2)), room = Math.max(0.07, wide * UM * a.size), L = a.s.giant || this.eye && this.dist(this.eye, a.dir) > 80 ? NONE : this.trees(a); // вдали, где не разглядеть, лес не считается
      if (l > 1e-4 && sp > 0) {
        let w = V.tangent(W, a.dir); const ok = u => this.dry(V.norm(V.mad(a.dir, u, ahead / R)));
        if (!ok(w)) { const s = V.cross(a.dir, w), turn = k => V.norm(V.add(V.mul(w, Math.cos(k)), V.mul(s, Math.sin(k)))); w = [0.7, -0.7, 1.4, -1.4, 2.2, -2.2].map(turn).find(ok) || V.tangent(V.sub(a.h.home, a.dir), a.dir); }
        for (const k of L) { const d = V.sub(k.dir, a.dir), q = V.len(d) * R, m = k.r + room, f = V.dot(d, w) * R / (q || 1); if (q > m + 1.2 || f < 0.2 || q * Math.sqrt(1 - f * f) > m + 0.06) continue; /* впереди ствол: обойти с той стороны, что ближе */ const X = V.cross(a.dir, V.norm(d)), s = V.dot(X, w) < 0 ? -1 : 1, z = clamp((m + 1.2 - q) / 0.9, 0, 1); w = V.tangent(V.add(V.mul(w, 1 - z), V.mul(X, s * z)), a.dir); }
        const c = clamp(V.dot(a.fwd, w), -1, 1), side = V.dot(V.cross(a.fwd, w), a.dir), ang = Math.acos(c), m = Math.min(ang, dt * (a.s.giant ? 0.35 : a.run > 0.4 ? 4.2 : a.tight > this.t ? 0.9 : 2.4)) * Math.sign(side || 1), s = V.cross(a.dir, a.fwd);
        a.fwd = V.norm(V.add(V.mul(a.fwd, Math.cos(m)), V.mul(s, Math.sin(m)))); if (ang > 1.2) sp *= 0.45; a.yaw = lerp(a.yaw, clamp(ang * Math.sign(side), -0.7, 0.7), dt * 4);
      } else { sp = 0; if (c && c.turn && low < 0.3 && a.v < 0.1) { const y = Math.atan2(V.dot(V.cross(a.fwd, c.turn), a.dir), V.dot(a.fwd, c.turn)), m = clamp(y, -1, 1) * Math.min(1, dt * (a.s.giant ? 0.5 : 3)); if (Math.abs(y) > 0.06) a.fwd = V.norm(V.add(V.mul(a.fwd, Math.cos(m)), V.mul(V.cross(a.dir, a.fwd), Math.sin(m)))); } } /* повернуться на месте */
      if (c && c.yaw) a.yaw = lerp(a.yaw, c.yaw, dt * 4); else if (look) { const w = V.tangent(V.sub(look, a.dir), a.dir), y = Math.atan2(V.dot(V.cross(a.fwd, w), a.dir), V.dot(a.fwd, w)); a.yaw = lerp(a.yaw, clamp(y, -1.1, 1.1), dt * 5); } else if (!sp) a.yaw = lerp(a.yaw, low > 0.5 ? 0 : Math.sin(this.t * 0.4 + a.phase * 9) * 0.35, dt);
      a.v = lerp(a.v, sp, 1 - Math.exp(-dt * (sp > a.v ? 3 : 5))); if (a.v < 0.004) a.v = 0;
      let nd = V.norm(V.mad(a.dir, a.fwd, a.v * dt / R)); if (a.nudge) { const q = V.norm(V.mad(nd, a.nudge, 1 / R)); if (this.dry(q)) nd = q; a.nudge = null; } if (!this.dry(nd) && this.dry(a.dir)) { nd = a.dir; a.v *= 0.5; }
      { let q = nd; for (const k of L) { const d = V.sub(q, k.dir), l = V.len(d) * R, m = k.r + room; if (l < m) q = V.norm(V.mad(k.dir, l > 1e-4 ? V.tangent(d, k.dir) : V.anyTangent(k.dir), m / R)); } if (this.env.push && L !== NONE) q = this.env.push(q, room); if (q !== nd && this.dry(q)) nd = q; } // не вышло обойти — упёрся
      const go = V.sub(nd, a.dir), f0 = a.fwd, k = R / (UM * a.size * dt); a.dir = nd; a.fwd = V.tangent(a.fwd, nd); const X = V.cross(nd, a.fwd), q = V.len(go) * k > 25 ? 0 : k;
      C.trot(a, sk, V.dot(go, X) * q, V.dot(go, a.fwd) * q, dt, V.dot(X, f0) / dt); // ноги идут за телом
    }
    // вылезает из гнезда или из-под матери: место уже задано, ноги идут за ним
    carry(a, was, dt) { const R = this.env.R, k = R / (UM * a.size * Math.max(dt, 1e-3)), go = V.sub(a.dir, was), f = V.tangent(a.fwd, a.dir); if (V.len(go) * R > 1e-3) { const w = V.tangent(go, a.dir); a.fwd = V.tangent(V.lerp(f, w, Math.min(1, dt * 3)), a.dir); } else a.fwd = f; a.v = 0; C.trot(a, a.s.sk || (a.s.sk = C.skeleton(a.s.g)), V.dot(go, V.cross(a.dir, a.fwd)) * k, V.dot(go, a.fwd) * k, dt, 0); }
    corpse(a, dt) {
      a.dead = Math.min(1, a.dead + dt * 1.8); a.v = 0; a.graze = 0; if (a.meat === undefined) a.meat = 1; a.grip = null; const by = a.eater; // тушу съедают, и на её месте остаётся скелет. Новый зверь появится только в гнезде
      if (a.timer <= 0) a.meat -= dt / 80; if (by && !by.s && a.timer <= 2) a.meat -= dt / 2; /* люди разделали и унесли */ if (a.meat <= 0) { a.gone = this.lost = true; this.bones.push({ dir: a.dir, fwd: a.fwd, s: a.s, size: a.size, t: 0, q: a.q, id: a.q }); }
    }
    label(a) { if (a.say) return a.say; if (a.h && a.h.visit) return a.h.visit.eat ? 'угощается' : a.h.visit.here ? 'пришёл в гости' : 'идёт к городу'; if (a.lure && this.t < a.lure.till && a.hp > 0) return a.state === 'graze' ? 'ест из рук' : 'идёт за угощением'; const w = H.SAY; if (a.hp > 0) { if (a.target && a.target.player) return a.state === 'stalk' ? 'следит за тобой' : 'нападает!'; if (a.state === 'walk' && a.march && a === a.h.chief) return w.lead; if (a.state === 'fruit' && a.food && a.food.k === 'chunk') return 'грызёт кусок добычи'; if (a.state === 'scratch' && a.tree && a.tree.rock) return 'чешется о камень'; if (a.state === 'sleep' && a.v > 0.05) return 'идёт спать'; if (a.state === 'drink' && !a.begun) return 'идёт к воде'; if (a.state === 'brood') return !a.laid ? 'идёт к гнезду' : a.h.nest && a.h.nest.k !== 'pit' ? 'стережёт кладку' : w.brood; if (a.state === 'birth' && !a.laid) return 'ищет укромное место'; if (a.s.giant && a.state === 'walk') return a.v > 0.1 ? 'бредёт, и земля дрожит' : 'осматривается'; if (a.state === 'flee' && a.hp < 0.8) return 'ранен, спасается'; if (a.state === 'rest') return a.nap ? 'дремлет' : a.preen ? a.hp < 0.8 ? 'зализывает раны' : 'чистится' : w.rest; if (a.state === 'scared' && a.hp < 0.8) return 'получил копытом, уходит'; } return a.hp <= 0 ? w.dead : w[a.state]; }
  }
  KS.F = { Fauna, species, extras, UM, HERD, PACK, SEEN };
})(typeof window !== 'undefined' ? window : globalThis);
