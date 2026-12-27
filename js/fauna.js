// Жизнь на планете: виды, ареалы, стада и охота. Без DOM и WebGL.
// Кто где живёт — функция seed'а и времени, поэтому стада есть всегда, а хранить их не нужно.
(function (root) {
  'use strict';
  const KS = root.KS, { V, C, Rng, hash, hash01, clamp, lerp } = KS;
  const UM = 0.3;                 // единиц мира в метре: персонаж ~0.5, дерево ~4
  const HERD = 7, PACK = 2, HUNT = 42, SCARE = 7, NONE = [];
  const ROOM = 0.16; // ближе этого от тела до тела звери уже сторонятся
  const CELL = 34, WAKE = 104, SEEN = 82; // дикие стада: шаг сетки, где просыпаются и где уже видны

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
    return out;
  }

  // env: { R, height(dir) — высота над уровнем моря в единицах мира, siteDir, onBite(урон, зверь) }
  class Fauna {
    constructor(env, list, t) {
      this.env = env; this.t = t; this.animals = []; this.herds = []; this.list = list; this.kills = 0;
      this.folk = []; // жители за околицей: { dir, v, run, calm, hp, s, folk: true }
      list.forEach((s, i) => this.settle(s, i));
      // у каждого поселения есть своё стадо по соседству: охота, пастьба и всё остальное держатся на нём
      const herb = list.filter(s => !s.pred && !s.own), towns = env.towns || []; if (herb.length) towns.forEach((c, k) => { if (!this.herds.some(h => !h.s.pred && this.dist(h.home, c) < 62)) this.settle(herb[k % herb.length], 20 + k, c); });
      for (const h of this.herds) this.spawn(h);
      this.roots = this.herds.slice(); this.cells = new Map();
      const kin = list.filter(s => !s.own); this.herb = kin.filter(s => !s.pred); this.pred = kin.filter(s => s.pred); this.seed = kin.length ? kin[0].seed : 0; this.full = Math.min(0.85, 0.25 + this.herb.length * 0.15); // чем богаче жизнь, тем меньше пустых клеток
      this.lands = this.herb.map(s => { const r = new Rng(hash(s.seed, 500)); return [r.dir(), r.dir(), r.dir()]; }); // где какой вид обычен
    }
    // Дикие стада живут по всей суше: по одному на клетку сетки. Место, вид и путь стада считаются из seed и времени,
    // поэтому в памяти есть только те, что рядом с точкой обзора; остальные засыпают за горизонтом
    watch(eye) {
      if (!this.herb.length) return; const R = this.env.R, n = Math.round(4 * Math.PI * R * R / (CELL * CELL)), y0 = eye && eye[1], lim = (WAKE + 2) / R; // не больше одного стада за кадр
      if (eye) for (let i = Math.max(0, Math.floor((1 - y0 - lim) * n / 2)), born = 0; i < n && born < 1 && 1 - (i + 0.5) * 2 / n > y0 - lim; i++) {
        const y = 1 - (i + 0.5) * 2 / n, q = Math.sqrt(1 - y * y), a = i * 2.399963, d = [Math.cos(a) * q, y, Math.sin(a) * q]; if (this.dist(d, eye) > WAKE) continue;
        let h = this.cells.get(i); if (h === undefined) { this.cells.set(i, h = this.wild(i, d)); born++; } if (h && !h.on) { h.on = true; this.herds.push(h); this.spawn(h); born++; }
      }
      for (const h of this.herds) if (h.on && !h.lead && (!eye || this.dist(h.home, eye) > WAKE + 24)) h.on = false;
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
      const L = this.herds; for (const h of L) { h.all = []; h.mid = [0, 0, 0]; } for (const a of this.animals) { a.h.all.push(a); a.h.mid = V.add(a.h.mid, a.dir); }
      for (const h of L) { h.mid = V.norm(h.mid); h.rad = 0; for (const a of h.all) h.rad = Math.max(h.rad, this.dist(a.dir, h.mid)); }
      for (const h of L) { h.near = []; for (const q of L) if (q === h || this.dist(q.mid, h.mid) < q.rad + h.rad + 11) for (const a of q.all) h.near.push(a); }
    }
    dist(a, b) { return V.dist(a, b) * this.env.R; }
    dry(d) { return this.env.height(d) > 0.12 && !(this.env.town && this.env.town(d)); } // в поселения звери не заходят
    // попали копьём, стрелой или пулей; by — кто
    strike(a, dmg, by) {
      if (a.hp <= 0) return true; a.hp -= dmg; a.threat = by.dir; if (a.hp <= 0) { a.hp = 0; a.state = 'dead'; a.eater = by; a.timer = 45; a.target = null; a.h.alarm = 3; return true; }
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
    spawn(h) {
      const n = h.n || (h.s.pred ? PACK : HERD), seed = h.seed || h.s.seed; this.steer(h);
      for (let k = 0; k < n; k++) {
        const q = hash(seed, 300 + k), x = V.anyTangent(h.goal), z = V.cross(h.goal, x), a = hash01(q, 1) * 6.283, l = Math.sqrt(hash01(q, 2)) * (h.s.pred ? 5 : 7);
        let d = V.norm(V.add(h.goal, V.add(V.mul(x, Math.cos(a) * l / this.env.R), V.mul(z, Math.sin(a) * l / this.env.R)))); if (!this.dry(d)) d = h.home;
        this.animals.push(this.born(h, d, q, k && k % 4 === 3 ? 0.62 : lerp(0.9, 1.08, hash01(q, 3))));
      }
    }
    born(h, d, q, size) { size *= h.s.k; return { h, s: h.s, dir: d, fwd: V.tangent(V.add(V.anyTangent(d), V.mul(V.cross(d, V.anyTangent(d)), hash01(q, 4) * 4 - 2)), d), v: 0, want: 0, state: h.s.pred ? 'rest' : 'graze', timer: hash01(q, 5) * 6, hp: 1, hunger: 0.25 + hash01(q, 6) * 0.45, stam: 1, size, grown: size, phase: hash01(q, 7), gait: 0, run: 0, graze: 0, yaw: 0, pitch: 0, bite: 0, dead: 0, cd: 0, target: null, q }; }

    // Куда стадо бредёт сейчас: точка внутри ареала, новая каждые ~22 с, вычислена из времени
    steer(h) {
      if (h.lead) { h.goal = h.lead; h.k = null; return; } // стадо ведёт пастух
      const k = Math.floor(this.t / 22 + h.i * 0.37); if (k === h.k) return; h.k = k; const r = new Rng(hash(h.seed || h.s.seed, 1000 + k)), x = V.anyTangent(h.home), z = V.cross(h.home, x);
      for (let i = 0; i < 6; i++) { const a = r.next() * 6.283, l = Math.sqrt(r.next()) * h.range * 0.7 / this.env.R, d = V.norm(V.add(h.home, V.add(V.mul(x, Math.cos(a) * l), V.mul(z, Math.sin(a) * l)))); if (this.dry(d)) { h.goal = d; return; } } h.goal = h.home;
    }

    // player: { dir, foot (пешком), run, alt (высота корабля), flash (вспышка) } | null
    update(dt, t, player) {
      this.t = t; this.eye = player ? player.dir : null; const A = this.animals, R = this.env.R; this.around();
      for (const h of this.herds) { this.steer(h); h.alarm = Math.max(0, h.alarm - dt); }
      for (const a of A) {
        a.cd = Math.max(0, a.cd - dt); a.timer -= dt; a.bite = Math.max(0, a.bite - dt * 3); if (a.size < a.grown) a.size = Math.min(a.grown, a.size + dt * 0.012 * a.s.k);
        if (a.hp <= 0) { this.corpse(a, dt); continue; }
        let W = [0, 0, 0], sp = 0, look = null; const top = a.s.st.speed * UM * lerp(0.8, 1, Math.min(1, a.size)), walk = Math.min(top * 0.33, 0.42);
        const toward = (d, k) => { W = V.add(W, V.mul(V.tangent(V.sub(d, a.dir), a.dir), k)); }, pd = player ? this.dist(player.dir, a.dir) : 1e9;
        if (player && player.flash && pd < 10) { a.state = 'scared'; a.timer = 6; a.target = null; if (!a.s.pred) a.h.alarm = 3; }
        if (a.s.pred) {
          a.hunger = Math.min(1, a.hunger + dt / 80);
          if (a.state === 'scared') { toward(a.threat || (player ? player.dir : a.h.home), -1); sp = top; if (a.timer <= 0) { a.state = 'rest'; a.threat = null; } }
          else if (a.state === 'eat') { a.graze = lerp(a.graze, 1, dt * 3); if (a.timer <= 0 || !a.target || a.target.dead < 0.5) { a.state = 'rest'; a.timer = 8; a.target = null; } }
          else {
            // человек вплотную отвлекает даже от охоты
            if (player && player.foot && pd < 5 && a.stam > 0.3 && !(a.target && a.target.player)) { a.state = 'chase'; a.target = { player: true }; }
            if (a.state === 'chase' || a.state === 'stalk') {
              const T = a.target, lost = !T || (T.player ? !player || !player.foot || pd > 24 : T.folk ? T.safe : T.hp <= 0 && T.eater !== a) || this.dist(a.dir, a.h.home) > a.h.range * 2.4;
              if (lost) { a.state = 'rest'; a.target = null; a.timer = 3; }
              else {
                const d = T.player ? player.dir : T.dir, q = this.dist(d, a.dir), hit = (a.s.st.length * 0.4 + 0.5) * UM * a.size + 0.22; look = d;
                if (a.state === 'stalk') { toward(d, 1); sp = walk * 1.5; if (q < 5.5 || q < 9 && (T.v || 0) > walk * 1.6) a.state = 'chase'; }
                else { // рывок: пока есть силы, хищник быстрее своей добычи, но хватает его ненадолго
                  const prey = T.player ? 0 : T.s.st.speed * UM; toward(d, 1); sp = Math.max(top * 1.1, prey * 1.33); a.stam -= dt / 10; if (a.stam <= 0) { a.state = 'rest'; a.timer = 14; a.stam = -0.6; a.target = null; } }
                const beast = !T.player && !T.folk, bite = beast ? q < 6 && this.jaw(a, T) < Math.max(0.12, 0.62 * this.build(a).r) : q < hit; if (beast ? bite : q < hit * 0.8) sp = Math.min(sp, T.player ? 0.1 : T.v); // вплотную держит скорость добычи
                if (bite && a.cd <= 0 && a.target) { a.cd = 1.1; a.bite = 1; if (T.player) this.env.onBite(clamp(8 + a.s.st.mass * 0.06, 8, 22), a); else if (T.folk) { T.hit = a; a.state = 'rest'; a.target = null; a.timer = 5; a.hunger = 0.3; } else { T.hp -= 0.5; T.cd = 0; if (T.hp <= 0) { this.kills++; T.eater = a; T.timer = 26; T.state = 'dead'; a.state = 'eat'; a.timer = 13; a.hunger = 0; a.stam = 1; } } }
              }
            }
            if (a.state === 'rest' || a.state === 'roam') {
              a.stam = Math.min(1, a.stam + dt / 9);
              if (player && player.foot && pd < (a.hunger > 0.45 ? 11 : 4.5) && a.timer < 5) { a.state = pd < 6 ? 'chase' : 'stalk'; a.target = { player: true }; a.stam = 1; }
              else if (a.hunger > 0.55 && a.stam > 0.8) { let b = null, bd = HUNT; for (const q of this.folk) if (!q.safe) { const d = this.dist(q.dir, a.dir) * 2.2; if (d < bd) { bd = d; b = q; } } for (const q of A) if (!q.s.pred && q.hp > 0) { const d = this.dist(q.dir, a.dir) + q.size / q.s.k * 6; if (d < bd) { bd = d; b = q; } } if (b) { a.state = 'stalk'; a.target = b; } }
              else if (a.timer <= 0) { a.state = a.state === 'rest' ? 'roam' : 'rest'; a.timer = 5 + hash01(a.q, Math.floor(t)) * 8; }
              if (a.state === 'roam') { toward(a.h.goal, 1); sp = this.dist(a.dir, a.h.goal) > 3 ? walk : 0; }
            }
          }
        } else {
          // угроза: хищник рядом, бегущий человек, низко летящий корабль
          let danger = null, bd = SCARE; for (const q of a.h.near) if (q.s.pred && q.hp > 0 && q.state !== 'eat') { const d = this.dist(q.dir, a.dir) * (q.state === 'chase' ? 0.7 : q.state === 'stalk' ? 1.5 : 1.8); if (d < bd) { bd = d; danger = q.dir; } }
          for (const q of this.folk) { const d = this.dist(q.dir, a.dir) * (q.calm ? (a.h.lead || a.h.trust > this.t ? 20 : 6) : q.run > 0.4 ? 1.1 : 1.9); if (d < bd) { bd = d; danger = q.dir; } }
          if (player) { const d = player.foot ? pd * (player.run ? 1.6 : 2.8) : pd + player.alt; if (d < bd) { bd = d; danger = player.dir; } }
          if (danger) { if (a.state !== 'flee') a.h.alarm = Math.max(a.h.alarm, 2.5); a.state = 'flee'; a.timer = 3 + hash01(a.q, 9); a.threat = danger; }
          else if (a.h.alarm > 0 && a.state !== 'flee') { const s = a.h.all.find(q => q.state === 'flee' && this.dist(q.dir, a.dir) < 9); if (s) { a.state = 'flee'; a.timer = 2.4; a.threat = s.threat; } else { a.state = 'alert'; a.timer = 1.5; } }
          if (a.state === 'scared') { a.state = 'flee'; a.threat = player ? player.dir : a.h.home; }
          if (a.state === 'flee') { toward(a.threat, -1.4); const off = this.dist(a.dir, a.h.home); toward(a.h.home, clamp(off / a.h.range - 0.7, 0, 1.6)); a.stam = Math.max(0, a.stam - dt / 14); sp = top * (a.stam > 0 ? 1 : 0.8) * (a.hp < 1 ? lerp(0.45, 0.85, a.hp) : 1); if (a.timer <= 0) { a.state = 'alert'; a.timer = 2; } }
          else {
            a.stam = Math.min(1, a.stam + dt / 10); a.hp = Math.min(1, a.hp + dt / 60); const hd = this.dist(a.dir, a.h.goal);
            if (a.lure && this.t < a.lure.till) { const q = this.dist(a.lure.dir, a.dir); if (q > a.lure.r) { a.state = 'walk'; toward(a.lure.dir, 1); sp = walk * 1.2; a.timer = 1; } else { a.state = 'graze'; a.timer = 2; look = a.graze < 0.2 ? a.lure.dir : null; } }
            else if (a.state === 'alert') { look = a.threat; if (a.timer <= 0) a.state = 'walk'; }
            else if (hd > 7) { a.state = 'walk'; toward(a.h.goal, 1); sp = walk * (hd > 14 ? 1.7 : 1); }
            else if (a.timer <= 0) { a.state = a.state === 'graze' ? 'walk' : 'graze'; a.timer = a.state === 'graze' ? 6 + hash01(a.q, Math.floor(t)) * 7 : 1.5; if (a.state === 'walk') a.wander = V.tangent(new Rng(hash(a.q, Math.floor(t))).dir(), a.dir); }
            else if (a.state === 'walk' && a.wander) { W = V.add(W, a.wander); sp = walk * 0.7; }
          }
        }
        if (a.shun && a.state !== 'eat') { // сосед рядом: идущий отворачивает и придерживает шаг, стоящий переступает от него
          const s = a.shun, f = V.dot(s, a.fwd), y = V.mad(s, a.fwd, -f), l = V.len(y); if (!sp) a.nudge = V.add(a.nudge || [0, 0, 0], V.mul(s, 0.1 * dt / Math.max(1, V.len(s)))); else { W = V.add(W, V.mul(y, 1.8 / Math.max(1, l))); if (f < -0.2) { if (l < 0.2) W = V.add(W, V.mul(V.cross(a.dir, a.fwd), 0.6)); sp *= Math.max(a.state === 'flee' ? 0.6 : 0.15, 1 + f); } }
        } a.shun = null;
        if (a.state === 'flee') for (const q of a.h.all) if (q !== a && q.hp > 0 && this.dist(q.dir, a.dir) < 6) W = V.add(W, V.mul(V.tangent(q.fwd, a.dir), 0.12)); // бегут вместе
        if (a.state !== 'graze' && a.state !== 'eat') a.graze = Math.max(0, a.graze - dt * (a.state === 'flee' ? 5 : 1.6)); else if (a.state === 'graze' && a.v < walk * 0.5) a.graze = Math.min(1, a.graze + dt * 0.9);
        this.move(a, W, sp, dt, look);
      } this.part(dt);
    }
    // Лес вокруг стада: один список на всех, живёт, пока стадо из него не вышло. Не больше одного нового списка за кадр
    woods(h) {
      const t = this.t, W = h.wood; if (!this.env.trunks) return NONE; if (W && (t < W.again || t < W.till && h.rad + this.dist(h.mid, W.c) + 2.8 < W.r) || this.hewn === t) return W ? W.l : NONE;
      this.hewn = t; const r = Math.min(24, h.rad + 7), l = this.env.trunks(h.mid, r); h.wood = { c: h.mid, r, l, again: t + 1.5, till: t + (l.length ? 25 : 3) }; return l;
    }
    // Тела не проходят друг сквозь друга: каждое — толстая линия от хвоста до головы. Кто вошёл в соседа, расходится с ним поровну от ближайших точек двух спин.
    // Сдвиг войдёт в следующий шаг, и ноги его отработают
    part(dt) {
      const R = this.env.R, A = this.animals, z = Math.min(1, dt * 12), far = this.eye; A.forEach((a, i) => { a.n0 = i; });
      for (const a of A) {
        if (a.hp <= 0 || far && this.dist(far, a.dir) > 80) continue; const p = this.build(a);
        for (const b of a.h.near) {
          if (b.n0 <= a.n0 || b.hp <= 0) continue; const hunt = a.target === b || b.target === a, q = this.build(b), d = V.sub(V.mad(V.mul(V.sub(a.dir, b.dir), R), a.fwd, p.c), V.mul(b.fwd, q.c)), l = V.len(d), m = (p.r + q.r) * (hunt ? 0.95 : 1.1), M = hunt ? m : m + ROOM; if (l > p.l + q.l + M) continue;
          const e = V.dot(a.fwd, b.fwd), u = V.dot(a.fwd, d), v = V.dot(b.fwd, d), k = 1 - e * e, h = clamp(e * (k > 0.01 ? clamp((e * v - u) / k, -p.l, p.l) : 0) + v, -q.l, q.l), s = clamp(e * h - u, -p.l, p.l), near = V.sub(V.mad(d, a.fwd, s), V.mul(b.fwd, h)), g = V.len(near); if (g >= M) continue;
          const f = Math.min(1, g / (0.35 * m)), D = V.add(V.mul(near, g > 1e-4 ? f / g : 0), l > 0.02 ? V.mul(d, (1 - f) / l) : V.mul(V.cross(a.dir, a.fwd), 1 - f)), o = V.mul(D, 1 / Math.max(0.2, V.len(D))); /* спины скрестились — расходятся от середины к середине */
          if (!hunt) { const y = V.mul(o, Math.min(1.5, (M - g) / ROOM)); a.shun = V.add(a.shun || [0, 0, 0], y); b.shun = V.sub(b.shun || [0, 0, 0], y); if (g < m + ROOM * 0.5) a.tight = b.tight = this.t + 0.2; } /* бок о бок длинное тело поворачивает осторожно, чтобы не ударить соседа крупом */ if (g >= m) continue;  const w = this.heft(b) / (this.heft(a) + this.heft(b)), X = V.mul(o, (m - g) * z); a.nudge = V.add(a.nudge || [0, 0, 0], V.mul(X, w)); b.nudge = V.sub(b.nudge || [0, 0, 0], V.mul(X, 1 - w)); /* отступает тот, кто легче */
        }
      }
    }
    // Игрок упёрся в зверя: d — где он хочет встать на высоте y
    bar(d, y, r, tall) { let D = d; for (const a of this.animals) { if (a.hp <= 0 || a.target && a.target.player || this.dist(a.dir, d) > 4) continue; const q = this.build(a); D = KS.Bodies.block(D, y, r, tall, V.mul(a.dir, this.env.ground ? this.env.ground(a.dir) : y), V.tangent(a.fwd, a.dir), a.dir, q.r * 0.9, q.l, q.c, 2 * q.r + 0.4 * a.size, false); } return D; }
    // сколько от морды охотника до тела добычи
    jaw(a, T) { const R = this.env.R, p = this.build(a), q = this.build(T), d = V.sub(V.mad(V.mul(V.sub(a.dir, T.dir), R), a.fwd, p.c + p.l), V.mul(T.fwd, q.c)); return V.len(V.mad(d, T.fwd, -clamp(V.dot(T.fwd, d), -q.l, q.l))) - q.r - p.r * 0.5; }
    // толщина, полдлины и середина тела в мире: у длинной шеи она далеко впереди ног
    build(a) { const s = a.s; if (!s.trim) { const sk = s.sk || (s.sk = C.skeleton(s.g)), z = sk.S.map(p => p[2]); s.trim = [0.86 * Math.max(...sk.r, ...sk.limbs.map(l => 0.9 * Math.max(...l.j.slice(0, 3).map(j => Math.abs(j[0]) + l.r[1] * 0.5)))), (Math.max(...z) - Math.min(...z)) / 2, (Math.max(...z) + Math.min(...z)) / 2]; } const k = UM * a.size; return { r: s.trim[0] * k, l: s.trim[1] * k, c: s.trim[2] * k }; }
    // вес тела: как у жителей, по объёму скелета (взрослый житель — около 0,014)
    heft(a) { const s = a.s; if (!s.bulk) s.bulk = KS.Bodies.box(s.sk || (s.sk = C.skeleton(s.g))).m; return s.bulk * a.size ** 3; }
    // стволы и камни вплотную к зверю; список обновляется несколько раз в секунду, а не каждый кадр
    trees(a) { if (!(a.treeT > this.t)) { a.treeT = this.t + 0.3 + a.q % 7 * 0.02; a.trees = this.woods(a.h).filter(k => this.dist(k.dir, a.dir) < k.r + 2.8); } return a.trees; }
    move(a, W, sp, dt, look) {
      const R = this.env.R, l = V.len(W), sk = a.s.sk || (a.s.sk = C.skeleton(a.s.g)), wide = a.s.wide || (a.s.wide = Math.max(...sk.r, 0.3 * (sk.S[sk.n - 1][2] - sk.S[0][2]) / 2)), room = Math.max(0.07, wide * UM * a.size), L = this.eye && this.dist(this.eye, a.dir) > 80 ? NONE : this.trees(a); // вдали, где не разглядеть, лес не считается
      if (l > 1e-4 && sp > 0) {
        let w = V.tangent(W, a.dir); const ok = u => this.dry(V.norm(V.mad(a.dir, u, 0.9 / R)));
        if (!ok(w)) { const s = V.cross(a.dir, w), turn = k => V.norm(V.add(V.mul(w, Math.cos(k)), V.mul(s, Math.sin(k)))); w = [0.7, -0.7, 1.4, -1.4, 2.2, -2.2].map(turn).find(ok) || V.tangent(V.sub(a.h.home, a.dir), a.dir); }
        for (const k of L) { const d = V.sub(k.dir, a.dir), q = V.len(d) * R, m = k.r + room, f = V.dot(d, w) * R / (q || 1); if (q > m + 1.2 || f < 0.2 || q * Math.sqrt(1 - f * f) > m + 0.06) continue; /* впереди ствол: обойти с той стороны, что ближе */ const X = V.cross(a.dir, V.norm(d)), s = V.dot(X, w) < 0 ? -1 : 1, z = clamp((m + 1.2 - q) / 0.9, 0, 1); w = V.tangent(V.add(V.mul(w, 1 - z), V.mul(X, s * z)), a.dir); }
        const c = clamp(V.dot(a.fwd, w), -1, 1), side = V.dot(V.cross(a.fwd, w), a.dir), ang = Math.acos(c), m = Math.min(ang, dt * (a.run > 0.4 ? 4.2 : a.tight > this.t ? 0.9 : 2.4)) * Math.sign(side || 1), s = V.cross(a.dir, a.fwd);
        a.fwd = V.norm(V.add(V.mul(a.fwd, Math.cos(m)), V.mul(s, Math.sin(m)))); if (ang > 1.2) sp *= 0.45; a.yaw = lerp(a.yaw, clamp(ang * Math.sign(side), -0.7, 0.7), dt * 4);
      } else sp = 0;
      if (look) { const w = V.tangent(V.sub(look, a.dir), a.dir), y = Math.atan2(V.dot(V.cross(a.fwd, w), a.dir), V.dot(a.fwd, w)); a.yaw = lerp(a.yaw, clamp(y, -1.1, 1.1), dt * 5); } else if (!sp) a.yaw = lerp(a.yaw, Math.sin(this.t * 0.4 + a.phase * 9) * 0.35, dt);
      a.v = lerp(a.v, sp, 1 - Math.exp(-dt * (sp > a.v ? 3 : 5))); if (a.v < 0.004) a.v = 0;
      let nd = V.norm(V.mad(a.dir, a.fwd, a.v * dt / R)); if (a.nudge) { const q = V.norm(V.mad(nd, a.nudge, 1 / R)); if (this.dry(q)) nd = q; a.nudge = null; } if (!this.dry(nd) && this.dry(a.dir)) { nd = a.dir; a.v *= 0.5; }
      { let q = nd; for (const k of L) { const d = V.sub(q, k.dir), l = V.len(d) * R, m = k.r + room; if (l < m) q = V.norm(V.mad(k.dir, l > 1e-4 ? V.tangent(d, k.dir) : V.anyTangent(k.dir), m / R)); } if (this.env.push && L !== NONE) q = this.env.push(q, room); if (q !== nd && this.dry(q)) nd = q; } // не вышло обойти — упёрся
      const go = V.sub(nd, a.dir), f0 = a.fwd, k = R / (UM * a.size * dt); a.dir = nd; a.fwd = V.tangent(a.fwd, nd); const X = V.cross(nd, a.fwd), q = V.len(go) * k > 25 ? 0 : k;
      C.trot(a, sk, V.dot(go, X) * q, V.dot(go, a.fwd) * q, dt, V.dot(X, f0) / dt); // ноги идут за телом
    }
    corpse(a, dt) {
      a.dead = Math.min(1, a.dead + dt * 1.8); a.v = 0; a.graze = 0;
      if (a.timer <= 0) { // место погибшего занимает детёныш того же стада
        const m = this.animals.find(q => q.h === a.h && q.hp > 0), q = hash(a.q, Math.floor(this.t)), d = m ? m.dir : a.h.goal; const n = this.born(a.h, V.norm(V.mad(d, V.tangent(new Rng(q).dir(), d), 0.8 / this.env.R)), q, 0.4); n.grown = a.s.k; Object.assign(a, n, { target: null, eater: null, dead: 0 });
      }
    }
    label(a) { if (a.say) return a.say; if (a.lure && this.t < a.lure.till && a.hp > 0) return a.state === 'graze' ? 'ест из рук' : 'идёт за угощением'; const w = { graze: 'пасётся', walk: 'бредёт со стадом', alert: 'насторожился', flee: 'убегает', rest: 'отдыхает', roam: 'обходит владения', stalk: a.target && a.target.player ? 'следит за тобой' : 'крадётся к добыче', chase: a.target && a.target.player ? 'нападает!' : 'гонит добычу', eat: 'ест', scared: 'напуган', dead: 'погиб' }; return a.hp <= 0 ? w.dead : w[a.state]; }
  }
  KS.F = { Fauna, species, UM, HERD, PACK, SEEN };
})(typeof window !== 'undefined' ? window : globalThis);
