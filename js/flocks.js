// Птицы, которые живут рядом со всеми: садятся на кроны, крыши, спины крупных зверей и к туше, а от тревоги взлетают разом. Без DOM и WebGL.
// Высоко в небе по-прежнему кружат стаи js/ocean.js; здесь те же виды, но каждая птица сама выбирает, где ей сидеть
(function (root) {
  'use strict';
  const KS = root.KS, { V, hash, hash01, clamp, lerp, Rng } = KS, UM = 0.3, TAU = 6.28318531, REACH = 72;
  const SEAT = { tree: 'на ветках', roof: 'на крыше', back: 'на спине', carcass: 'у туши', ground: 'на земле' };

  // env: { R, ground(d), sea(), trees(d, r) → стволы с точками веток perch, roof(d) → высота крыши над землёй или 0, towns() → поселения }
  class Flocks {
    constructor(seed, life, env, folk) {
      this.env = env; this.seed = seed; this.kinds = KS.Birds.flock(seed, life, folk).filter(s => s.mode === 3 && s.size >= 0.3 && s.size <= 1.2).sort((a, b) => a.size - b.size).slice(0, 2); this.list = []; this.n = 0; this.max = life < 1 ? 0 : 2 + life; this.rises = 0; this.seats = {}; this.taken = new Set();
      for (const s of this.kinds) { const d = s.make && s.d; s.sit = 0.62 * (d && d.girth || 0.13); }
    }
    near(d, x, z, w) { const f = V.tangent(w || V.anyTangent(d), d), r = V.cross(d, f); return V.norm(V.add(d, V.add(V.mul(r, x / this.env.R), V.mul(f, z / this.env.R)))); }
    dist(a, b) { return V.dist(a, b) * this.env.R; }
    low(d) { return Math.max(this.env.ground(d), this.env.sea() || 0); }
    // новая стая прилетает издалека
    come(t, eye) {
      const i = this.n++, r = new Rng(hash(this.seed, 4000 + i)), s = this.kinds[i % this.kinds.length], first = i < this.max, a = r.next() * TAU, l = first ? r.range(10, 45) : REACH * 0.92, d = this.near(eye, Math.sin(a) * l, Math.cos(a) * l), n = clamp(Math.round(9 - s.size * 5) + r.int(3), 4, 10), y = this.low(d) + r.range(6, 9), F = { s, i, state: 'fly', till: t + (first ? r.next() : r.range(3, 7)), dir: first ? d : this.near(eye, Math.sin(a) * 24, Math.cos(a) * 24), birds: [], host: null, turn: r.next() < 0.5 ? 1 : -1, ph: r.next() * TAU, last: '' };
      for (let k = 0; k < n; k++) F.birds.push({ k, p: V.mul(this.near(d, r.range(-2, 2), r.range(-2, 2)), y + r.range(-1, 1)), v: V.mul(V.tangent(V.sub(F.dir, d), d), s.v), f: V.anyTangent(d), h: r.next(), size: s.size * r.range(0.85, 1.15), ph: r.next() * 6, sit: 0, go: 0, seat: null, peck: 0 }); return F;
    }
    // места, где можно сесть: каждое — функция, которая говорит, где оно сейчас
    place(F, kind, fauna, t) {
      const E = this.env, R = E.R, r = new Rng(hash(F.i * 31 + Math.floor(t), 71)), out = [], fixed = (p, f) => ({ at: () => p, f }), H = { kind, seats: out, dir: F.dir, a: null };
      if (kind === 'tree') {
        const L = E.trees(F.dir, 15).filter(k => k.perch && k.perch.length && k.sc > 0.8 && !this.taken.has(k.dir)); if (!L.length) return null; const c = L[r.int(L.length)]; H.dir = c.dir; H.tree = c.dir;
        for (const k of L.filter(k => this.dist(k.dir, c.dir) < 5).sort((a, b) => this.dist(a.dir, c.dir) - this.dist(b.dir, c.dir))) { if (out.length > F.birds.length) break; const d = k.dir, a = V.norm(V.cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), b = V.cross(d, a), co = Math.cos(k.rot), si = Math.sin(k.rot), X = V.add(V.mul(a, co), V.mul(b, si)), Z = V.sub(V.mul(b, co), V.mul(a, si)), o = V.mul(d, E.ground(d) - 0.06); for (const q of k.perch) out.push(fixed(V.add(o, V.add(V.add(V.mul(X, q[0] * k.sc), V.mul(d, q[1] * k.sc)), V.mul(Z, q[2] * k.sc))), V.tangent(r.dir(), d))); }
      } else if (kind === 'roof') {
        if (!E.roof) return null; const T = E.towns().filter(q => this.dist(q.c, F.dir) < 55).sort((a, b) => this.dist(a.c, F.dir) - this.dist(b.c, F.dir))[0]; if (!T) return null; const l = Math.min(16, T.T), L = 0.34 + F.s.size * 0.38, at = (d, f, l) => { const q = V.norm(V.mad(d, f, l / R)); return E.ground(q) + E.roof(q); };
        // на скате птица сидит поперёк уклона: вдоль тела крыша ровная, иначе клюв или хвост уйдут в кровлю
        const sit = d => { const y = E.roof(d); if (y < 0.8 || y > 9) return; const h = E.ground(d) + y, x = V.anyTangent(d), z = V.cross(d, x); const gx = at(d, x, 0.07) - at(d, x, -0.07), gz = at(d, z, 0.07) - at(d, z, -0.07), g = Math.hypot(gx, gz), f = g > 0.004 ? V.norm(V.add(V.mul(x, -gz / g), V.mul(z, gx / g))) : x; if (g > 0.3 || Math.abs(at(d, f, L) - h) > 0.09 || Math.abs(at(d, f, -L) - h) > 0.09) return; const s = V.cross(d, f), w = 0.05 + F.s.size * 0.05, p = V.mul(d, Math.max(h, at(d, s, w), at(d, s, -w))); if (V.len(p) - h < 0.3 && !out.some(q => V.dist(q.at(), p) < 0.35 + F.s.size * 0.4)) out.push(fixed(p, r.next() < 0.5 ? f : V.mul(f, -1))); };
        for (let n = 0; n < 6 && out.length < 3; n++) { let c = null; out.length = 0; for (let i = 0; i < 12 && !c; i++) { const d = this.near(T.c, r.range(-l, l), r.range(-l, l)); if (E.roof(d) > 0.9) c = d; } if (!c) break; H.dir = c; for (let i = 0; i < 45 && out.length < F.birds.length; i++) sit(this.near(c, r.range(-1.4, 1.4), r.range(-1.4, 1.4))); }
      } else if (kind === 'ground') { H.dir = F.dir; this.round(H, F, r, 0.4, 3); }
      else {
        if (!fauna) return null; const dead = kind === 'carcass', L = fauna.animals.filter(a => (dead ? a.hp <= 0 && a.meat > 0.2 && a.dead > 0.95 && !fauna.eaters(a).length : a.hp > 0 && (a.s.giant || a.s.len * a.size / a.s.k > 1.1 && !a.s.pred && !a.kid) && fauna.constructor && KS.Habits.free(a) && !(a.po.lie > 0.1)) && this.dist(a.dir, F.dir) < 45 && !this.taken.has(a)); if (!L.length) return null;
        const a = L.find(q => q.s.giant) && r.next() < 0.7 ? L.find(q => q.s.giant) : L[r.int(L.length)], sk = a.sk || a.s.sk || (a.s.sk = KS.C.skeleton(a.s.g)), n = a.s.giant ? 7 : dead ? 1 : 2; H.a = a; H.dir = a.dir;
        for (let i = 0; i < n; i++) { const j = clamp(1 + i * (sk.n - 3) / Math.max(1, n - 1) + (n === 2 ? 0.4 : 0), 0.6, sk.n - 2.4), q = Math.floor(j), f = j - q, S = V.lerp(sk.S[q], sk.S[q + 1], f), rr = lerp(sk.r[q], sk.r[q + 1], f); out.push({ at: () => { const s = UM * a.size, u = a.dir, w = V.tangent(a.fwd, u), y = dead ? rr * 1.5 * a.meat : S[1] + rr * 0.96; return V.add(V.mul(u, E.ground(u) + y * s), V.mul(w, S[2] * s)); }, f: null }); }
        this.round(H, F, r, a.s.giant ? 2.5 : 0.5 + a.s.len * 0.5, a.s.giant ? 6 : 1.4 + a.s.len * 0.5, a.dir);
      }
      return out.length >= Math.min(3, F.birds.length) ? H : null;
    }
    round(H, F, r, l0, l1, c) { for (let i = 0; i < 40 && H.seats.length < F.birds.length; i++) { const a = r.next() * TAU, l = lerp(l0, l1, Math.sqrt(r.next())), d = this.near(c || F.dir, Math.sin(a) * l, Math.cos(a) * l), y = this.env.ground(d); if (y < (this.env.sea() || 0) + 0.06) continue; const p = V.mul(d, y); if (H.seats.some(q => V.dist(q.at(), p) < 0.4 + F.s.size * 0.3)) continue; H.seats.push({ at: () => p, f: V.tangent(r.dir(), d), low: true }); } }
    rise(F, t, from) { if (F.state !== 'sit' && F.state !== 'land') return; if (F.state === 'sit') this.rises++; F.state = 'fly'; F.till = t + 9 + 9 * hash01(F.i, Math.floor(t)); this.free(F); for (const b of F.birds) { b.go = b.sit > 0.5 ? t + b.h * 0.38 : 0; b.seat = null; } if (from) F.dir = this.near(F.dir, 0, 14, V.sub(F.dir, from)); }
    free(F) { if (F.host) { this.taken.delete(F.host.a || F.host.tree); F.last = F.host.kind; } F.host = null; }
    // чего боятся: человека вплотную, низкого корабля, хищника рядом, рывка того, на ком сидят
    scare(F, fauna, player) {
      const H = F.host, d = H.a ? H.a.dir : H.dir; if (player) { const l = this.dist(player.dir, d); if (player.foot ? l < (player.run ? 9 : 5) : l + player.alt < 15) return player.dir; } if (!fauna) return null;
      if (H.a) { const a = H.a; if (H.kind === 'back' && (a.hp <= 0 || a.gone || !a.h.on && a.h.on !== undefined || a.state === 'flee' || a.state === 'held' || a.v > 1.1 || a.po.lie > 0.3) || H.kind === 'carcass' && (a.gone || a.meat < 0.08)) return a.dir; }
      for (const h of fauna.herds) if (h.s.pred && h.mid && this.dist(h.mid, d) < h.rad + 9) for (const a of h.all) if (a.hp > 0 && (a.v > 0.3 || H.kind === 'carcass') && this.dist(a.dir, d) < (H.kind === 'tree' || H.kind === 'roof' ? 1.6 : 3.4) && a !== H.a) return a.dir; if (H.kind === 'ground') for (const h of fauna.herds) if (h.mid && !h.s.mini && this.dist(h.mid, d) < h.rad + 3) for (const a of h.all) if (a.v > 0.9 && this.dist(a.dir, d) < 2.6) return a.dir; return null;
    }
    update(dt, t, eye, fauna, player) {
      const E = this.env, R = E.R; if (!this.kinds.length || !eye) return; this.list = this.list.filter(F => { const ok = this.dist(F.birds[0].p.map(x => x / V.len(F.birds[0].p)), eye) < REACH + 26; if (!ok) this.free(F); return ok; }); if (this.list.length < this.max && !(t < this.next)) { this.next = t + (this.n < this.max ? 0 : 5); this.list.push(this.come(t, eye)); }
      for (const F of this.list) {
        const s = F.s; if (F.state === 'fly' && t > F.till) { const q = hash01(F.i, Math.floor(t) + 3), O = fauna && fauna.dead && fauna.dead.length && q < 0.5 ? ['carcass'] : []; O.push(...(q < 0.4 ? ['back', 'tree', 'roof', 'ground'] : q < 0.75 ? ['tree', 'roof', 'back', 'ground'] : ['roof', 'ground', 'tree', 'back'])); let H = null; for (const k of O) if (k !== F.last || k === 'tree') { H = this.place(F, k, fauna, t); if (H) break; } if (H) { F.host = H; F.state = 'land'; F.dir = H.dir; F.till = t + 14; this.taken.add(H.a || H.tree); this.seats[H.kind] = (this.seats[H.kind] || 0) + 1; F.birds.forEach((b, i) => { b.seat = H.seats[i % H.seats.length]; if (i >= H.seats.length) b.seat = null; }); } else { F.till = t + 5; F.last = ''; F.dir = this.near(eye, (q - 0.5) * 50, (hash01(F.i, Math.floor(t) + 4) - 0.5) * 50); } }
        if (F.host) { const from = this.scare(F, fauna, player); if (from || F.state === 'sit' && t > F.till) this.rise(F, t, from); else if (F.host.a) F.dir = F.host.a.dir; } if (F.state === 'land' && (F.birds.every(b => !b.seat || b.sit > 0.5) || t > F.till)) { F.state = 'sit'; F.till = t + 22 + 40 * hash01(F.i, Math.floor(t)); }
        if (F.state === 'sit' && fauna && F.host.a) fauna.note(F.host.kind === 'back' ? 'птицы' : 'падаль', F.host.a, F.host.a); const gy = this.low(F.dir), g = t * s.v / 7 * F.turn + F.ph, c = V.mul(this.near(F.dir, Math.cos(g) * 7, Math.sin(g) * 7, V.anyTangent(F.dir)), gy + clamp(s.lvl[0], 4, 8) + Math.sin(g * 0.7)); let hold = false;
        for (const b of F.birds) {
          b.ph = (b.ph + dt * s.hz * (0.9 + b.h * 0.2)) % (TAU * 100); const S = b.seat; if (S && !b.sit && t < b.go) hold = true;
          if (S && F.host) { const at = S.at(), u = V.norm(at), to = V.mad(at, u, s.sit * b.size), v = V.sub(to, b.p), l = V.len(v);
            if (b.sit > 0) { b.sit = Math.min(1, b.sit + dt * 3); b.p = to; const w = S.f || (F.host.a ? V.tangent(V.add(F.host.a.fwd, V.mul(V.cross(u, F.host.a.fwd), b.h - 0.5)), u) : b.f); if (S.low) { if (t > b.peck) { b.peck = t + 0.7 + 2.6 * hash01(b.k + F.i * 9, Math.floor(t * 2)); b.hop = 1; b.nod = !b.nod; } } b.hop = Math.max(0, (b.hop || 0) - dt * 4); b.f = V.tangent(V.lerp(b.f, w, Math.min(1, dt * 2)), u); if (b.nod && S.low) b.dip = Math.min(1, (b.dip || 0) + dt * 6); else b.dip = Math.max(0, (b.dip || 0) - dt * 6); continue; }
            const sp = clamp(l * 1.3, 0.6, s.v * 1.5), aim = l > 3 ? V.mad(v, u, 0.12 * l) : v, w = V.mul(aim, sp / Math.max(1e-3, V.len(aim))); b.v = V.lerp(b.v, w, Math.min(1, dt * (l < 3 ? 6 : 2.4))); if (l < 0.14 || l < sp * dt * 1.5) { b.sit = 0.02; b.v = [0, 0, 0]; b.p = to; continue; } }
          else { if (b.sit > 0) { if (t < b.go) continue; b.sit = Math.max(0, b.sit - dt * 9); if (b.sit <= 0) { const u = V.norm(b.p); b.v = V.add(V.mul(u, s.v * 0.9), V.mul(V.tangent(V.sub(F.dir, u), u), s.v * 0.7)); } else continue; }
            const u = V.norm(b.p), a = b.h * TAU + t * 0.2, o = V.add(V.mul(V.anyTangent(u), Math.cos(a + b.k) * s.spread * 0.35), V.mul(u, Math.sin(a * 1.7 + b.k) * 0.8)), v = V.sub(V.add(c, o), b.p), l = V.len(v), w = V.mul(v, clamp(l * 0.6, s.v * 0.75, s.v * 1.5) / Math.max(1e-3, l)); b.v = V.lerp(b.v, w, Math.min(1, dt * 1.6)); const y = V.len(b.p) - this.low(u); if (y < 1.6) b.v = V.mad(b.v, u, dt * 6); }
          b.p = V.mad(b.p, b.v, dt); const u = V.norm(b.p); if (V.len(b.v) > 0.05) { const f = V.lerp(b.f, V.norm(b.v), Math.min(1, dt * 6)); b.f = V.norm(V.mad(f, u, -V.dot(f, u) * 0.55)); }
        }
      }
    }
    // что сидит или летит рядом: подписи и проверки
    label(F) { return F.host && F.state === 'sit' ? SEAT[F.host.kind] : 'в полёте'; }
  }
  KS.Flocks = Flocks;
})(typeof window !== 'undefined' ? window : globalThis);
