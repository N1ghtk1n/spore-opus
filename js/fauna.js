// Жизнь на планете: виды, ареалы, стада и охота. Без DOM и WebGL.
// Кто где живёт — функция seed'а и времени, поэтому стада есть всегда, а хранить их не нужно.
(function (root) {
  'use strict';
  const KS = root.KS, { V, C, Rng, hash, hash01, clamp, lerp } = KS;
  const UM = 0.3;                 // единиц мира в метре: персонаж ~0.5, дерево ~4
  const HERD = 7, PACK = 2, HUNT = 42, SCARE = 7;

  // Состав видов планеты: только seed и ступень жизни. released — вид, выпущенный игроком.
  function species(b, life, released) {
    if (b.gas || life < 1) return [];
    const r = new Rng(hash(b.seed, 21)), all = [...C.PRESETS, ...C.WILD], herb = all.filter(g => C.diet(g) === 'herb'), pred = all.filter(g => C.diet(g) === 'pred'), kin = C.kin(b.seed), out = [];
    const deal = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = r.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }, H = deal(herb), P = deal(pred); // виды на планете не повторяются
    const list = [H[0], P[0], H[1], H[2], P[1], H[3], H[4], P[2]];
    const need = [1, 2, 1, 2, 3, 3, 3, 3]; // с какой ступени жизни вид появляется
    list.forEach((g, i) => { if (life >= need[i]) out.push({ id: i, g: C.native(g, hash(b.seed, 60 + i), kin) }); });
    if (released) out.push({ id: 9, g: released, own: true });
    for (const s of out) { s.st = C.stats(s.g); s.pred = s.st.diet === 'pred'; s.seed = hash(b.seed, 80 + s.id); }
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
        const near = this.herds.some(q => q.s.pred === s.pred && this.dist(q.home, d) < 40); const sc = (h > 0.4 ? 10 : -30) - wet * 3 - Math.max(0, h - 5) - (near ? 6 : 0) - k * 0.02 - (towns.some(c => this.dist(c, d) < T + 13) ? 25 : 0);
        if (sc > bs) { bs = sc; best = d; }
      }
      if (this.env.height(best) < 0.12) return; // водный мир: жить негде
      this.herds.push({ s, i, home: best, range: s.pred ? 34 : 24, goal: best, alarm: 0, next: 0 });
    }
    spawn(h) {
      const n = h.s.pred ? PACK : HERD; this.steer(h);
      for (let k = 0; k < n; k++) {
        const q = hash(h.s.seed, 300 + k), x = V.anyTangent(h.goal), z = V.cross(h.goal, x), a = hash01(q, 1) * 6.283, l = Math.sqrt(hash01(q, 2)) * (h.s.pred ? 5 : 7);
        let d = V.norm(V.add(h.goal, V.add(V.mul(x, Math.cos(a) * l / this.env.R), V.mul(z, Math.sin(a) * l / this.env.R)))); if (!this.dry(d)) d = h.home;
        this.animals.push(this.born(h, d, q, k && k % 4 === 3 ? 0.62 : lerp(0.9, 1.08, hash01(q, 3))));
      }
    }
    born(h, d, q, size) { return { h, s: h.s, dir: d, fwd: V.tangent(V.add(V.anyTangent(d), V.mul(V.cross(d, V.anyTangent(d)), hash01(q, 4) * 4 - 2)), d), v: 0, want: 0, state: h.s.pred ? 'rest' : 'graze', timer: hash01(q, 5) * 6, hp: 1, hunger: 0.25 + hash01(q, 6) * 0.45, stam: 1, size, grown: size, phase: hash01(q, 7), gait: 0, run: 0, graze: 0, yaw: 0, pitch: 0, bite: 0, dead: 0, cd: 0, target: null, q }; }

    // Куда стадо бредёт сейчас: точка внутри ареала, новая каждые ~22 с, вычислена из времени
    steer(h) {
      if (h.lead) { h.goal = h.lead; h.k = null; return; } // стадо ведёт пастух
      const k = Math.floor(this.t / 22 + h.i * 0.37); if (k === h.k) return; h.k = k; const r = new Rng(hash(h.s.seed, 1000 + k)), x = V.anyTangent(h.home), z = V.cross(h.home, x);
      for (let i = 0; i < 6; i++) { const a = r.next() * 6.283, l = Math.sqrt(r.next()) * h.range * 0.7 / this.env.R, d = V.norm(V.add(h.home, V.add(V.mul(x, Math.cos(a) * l), V.mul(z, Math.sin(a) * l)))); if (this.dry(d)) { h.goal = d; return; } } h.goal = h.home;
    }

    // player: { dir, foot (пешком), run, alt (высота корабля), flash (вспышка) } | null
    update(dt, t, player) {
      this.t = t; const A = this.animals, R = this.env.R;
      for (const h of this.herds) { this.steer(h); h.alarm = Math.max(0, h.alarm - dt); }
      for (const a of A) {
        a.cd = Math.max(0, a.cd - dt); a.timer -= dt; a.bite = Math.max(0, a.bite - dt * 3); if (a.size < a.grown) a.size = Math.min(a.grown, a.size + dt * 0.012);
        if (a.hp <= 0) { this.corpse(a, dt); continue; }
        let W = [0, 0, 0], sp = 0, look = null; const top = a.s.st.speed * UM * lerp(0.8, 1, a.size), walk = Math.min(top * 0.33, 0.42);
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
                if (q < hit * 0.8) sp = Math.min(sp, T.player ? 0.1 : T.v); // вплотную держит скорость добычи
                if (q < hit && a.cd <= 0 && a.target) { a.cd = 1.1; a.bite = 1; if (T.player) this.env.onBite(clamp(8 + a.s.st.mass * 0.06, 8, 22), a); else if (T.folk) { T.hit = a; a.state = 'rest'; a.target = null; a.timer = 5; a.hunger = 0.3; } else { T.hp -= 0.5; T.cd = 0; if (T.hp <= 0) { this.kills++; T.eater = a; T.timer = 26; T.state = 'dead'; a.state = 'eat'; a.timer = 13; a.hunger = 0; a.stam = 1; } } }
              }
            }
            if (a.state === 'rest' || a.state === 'roam') {
              a.stam = Math.min(1, a.stam + dt / 9);
              if (player && player.foot && pd < (a.hunger > 0.45 ? 11 : 4.5) && a.timer < 5) { a.state = pd < 6 ? 'chase' : 'stalk'; a.target = { player: true }; a.stam = 1; }
              else if (a.hunger > 0.55 && a.stam > 0.8) { let b = null, bd = HUNT; for (const q of this.folk) if (!q.safe) { const d = this.dist(q.dir, a.dir) * 2.2; if (d < bd) { bd = d; b = q; } } for (const q of A) if (!q.s.pred && q.hp > 0) { const d = this.dist(q.dir, a.dir) + q.size * 6; if (d < bd) { bd = d; b = q; } } if (b) { a.state = 'stalk'; a.target = b; } }
              else if (a.timer <= 0) { a.state = a.state === 'rest' ? 'roam' : 'rest'; a.timer = 5 + hash01(a.q, Math.floor(t)) * 8; }
              if (a.state === 'roam') { toward(a.h.goal, 1); sp = this.dist(a.dir, a.h.goal) > 3 ? walk : 0; }
            }
          }
        } else {
          // угроза: хищник рядом, бегущий человек, низко летящий корабль
          let danger = null, bd = SCARE; for (const q of A) if (q.s.pred && q.hp > 0 && q.state !== 'eat') { const d = this.dist(q.dir, a.dir) * (q.state === 'chase' ? 0.7 : q.state === 'stalk' ? 1.5 : 1.8); if (d < bd) { bd = d; danger = q.dir; } }
          for (const q of this.folk) { const d = this.dist(q.dir, a.dir) * (q.calm ? (a.h.lead || a.h.trust > this.t ? 20 : 6) : q.run > 0.4 ? 1.1 : 1.9); if (d < bd) { bd = d; danger = q.dir; } }
          if (player) { const d = player.foot ? pd * (player.run ? 1.6 : 2.8) : pd + player.alt; if (d < bd) { bd = d; danger = player.dir; } }
          if (danger) { if (a.state !== 'flee') a.h.alarm = Math.max(a.h.alarm, 2.5); a.state = 'flee'; a.timer = 3 + hash01(a.q, 9); a.threat = danger; }
          else if (a.h.alarm > 0 && a.state !== 'flee') { const s = A.find(q => q.h === a.h && q.state === 'flee' && this.dist(q.dir, a.dir) < 9); if (s) { a.state = 'flee'; a.timer = 2.4; a.threat = s.threat; } else { a.state = 'alert'; a.timer = 1.5; } }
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
        // не толкаться: расталкивание и общий курс
        if (a.state !== 'eat') for (const q of A) if (q !== a && q.hp > 0 && a.target !== q) { const d = this.dist(q.dir, a.dir), m = (a.s.st.length * a.size + q.s.st.length * q.size) * 0.5 * UM + 0.12; if (d < m) { toward(q.dir, -(1 - d / m) * 2.2); if (sp < walk * 0.4) sp = walk * 0.4; } else if (q.h === a.h && a.state === 'flee' && d < 6) W = V.add(W, V.mul(V.tangent(q.fwd, a.dir), 0.12)); }
        if (a.state !== 'graze' && a.state !== 'eat') a.graze = Math.max(0, a.graze - dt * (a.state === 'flee' ? 5 : 1.6)); else if (a.state === 'graze' && a.v < walk * 0.5) a.graze = Math.min(1, a.graze + dt * 0.9);
        this.move(a, W, sp, dt, look);
      }
    }
    move(a, W, sp, dt, look) {
      const R = this.env.R, l = V.len(W);
      if (l > 1e-4 && sp > 0) {
        let w = V.tangent(W, a.dir); const ok = u => this.dry(V.norm(V.mad(a.dir, u, 0.9 / R)));
        if (!ok(w)) { const s = V.cross(a.dir, w), turn = k => V.norm(V.add(V.mul(w, Math.cos(k)), V.mul(s, Math.sin(k)))); w = [0.7, -0.7, 1.4, -1.4, 2.2, -2.2].map(turn).find(ok) || V.tangent(V.sub(a.h.home, a.dir), a.dir); }
        const c = clamp(V.dot(a.fwd, w), -1, 1), side = V.dot(V.cross(a.fwd, w), a.dir), ang = Math.acos(c), m = Math.min(ang, dt * (a.run > 0.4 ? 4.2 : 2.4)) * Math.sign(side || 1), s = V.cross(a.dir, a.fwd);
        a.fwd = V.norm(V.add(V.mul(a.fwd, Math.cos(m)), V.mul(s, Math.sin(m)))); if (ang > 1.2) sp *= 0.45; a.yaw = lerp(a.yaw, clamp(ang * Math.sign(side), -0.7, 0.7), dt * 4);
      } else sp = 0;
      if (look) { const w = V.tangent(V.sub(look, a.dir), a.dir), y = Math.atan2(V.dot(V.cross(a.fwd, w), a.dir), V.dot(a.fwd, w)); a.yaw = lerp(a.yaw, clamp(y, -1.1, 1.1), dt * 5); } else if (!sp) a.yaw = lerp(a.yaw, Math.sin(this.t * 0.4 + a.phase * 9) * 0.35, dt);
      a.v = lerp(a.v, sp, 1 - Math.exp(-dt * (sp > a.v ? 3 : 5))); if (a.v < 0.004) a.v = 0;
      let nd = V.norm(V.mad(a.dir, a.fwd, a.v * dt / R)); if (!this.dry(nd) && this.dry(a.dir)) { nd = a.dir; a.v *= 0.5; }
      a.dir = nd; a.fwd = V.tangent(a.fwd, nd);
      const vm = a.v / (UM * a.size), leg = Math.max(0.25, a.s.st.legs ? a.s.st.height * 0.45 : 0.35); a.run = lerp(a.run, clamp(vm / a.s.st.speed * 1.5 - 0.45, 0, 1), dt * 5); a.gait = lerp(a.gait, clamp(vm / 0.5, 0, 1), dt * 8);
      a.phase = (a.phase + vm * dt / (leg * lerp(1.2, 3.1, a.run))) % 1000;
    }
    corpse(a, dt) {
      a.dead = Math.min(1, a.dead + dt * 1.8); a.v = 0; a.graze = 0;
      if (a.timer <= 0) { // место погибшего занимает детёныш того же стада
        const m = this.animals.find(q => q.h === a.h && q.hp > 0), q = hash(a.q, Math.floor(this.t)), d = m ? m.dir : a.h.goal; const n = this.born(a.h, V.norm(V.mad(d, V.tangent(new Rng(q).dir(), d), 0.8 / this.env.R)), q, 0.4); n.grown = 1; Object.assign(a, n, { target: null, eater: null, dead: 0 });
      }
    }
    label(a) { if (a.say) return a.say; if (a.lure && this.t < a.lure.till && a.hp > 0) return a.state === 'graze' ? 'ест из рук' : 'идёт за угощением'; const w = { graze: 'пасётся', walk: 'бредёт со стадом', alert: 'насторожился', flee: 'убегает', rest: 'отдыхает', roam: 'обходит владения', stalk: a.target && a.target.player ? 'следит за тобой' : 'крадётся к добыче', chase: a.target && a.target.player ? 'нападает!' : 'гонит добычу', eat: 'ест', scared: 'напуган', dead: 'погиб' }; return a.hp <= 0 ? w.dead : w[a.state]; }
  }
  KS.F = { Fauna, species, UM, HERD, PACK };
})(typeof window !== 'undefined' ? window : globalThis);
