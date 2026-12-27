// Рисует то, что звери оставляют вокруг себя: гнёзда, яйца, следы, кости, плоды, птиц на ветках. Кто где — решают js/fauna.js, js/nests.js и js/flocks.js
(function (root) {
  'use strict';
  const KS = root.KS, { V, C, clamp, lerp, smooth, hash01 } = KS, N = KS.Nests, UM = 0.3, TAU = 6.28318531, W1 = [1, 1, 1], SMALL = ['egg', 'shell', 'bone', 'feather', 'twig', 'tuft', 'stub', 'print', 'fruit', 'chunk'];
  class WildView {
    constructor(p, seed, srf) { this.p = p; this.seed = seed; this.srf = srf; this.m = {}; this.pal = N.palette(srf); this.spoor = []; this.birds = null; }
    batch(k) { let b = this.m[k]; if (!b) b = this.m[k] = new KS.Folk.Batch(N.build(k, this.seed, this.srf)); return b; }
    remains(s, skull) { const k = (skull ? 'skull' : 'rest') + s.id + s.g.name, sk = s.sk || (s.sk = C.skeleton(s.g)); return this.m[k] || (this.m[k] = new KS.Folk.Batch(skull ? N.skull(sk) : N.bones(sk, s.pred))); }
    // по одной модели за шаг, чтобы прилёт не дёргался
    step() { const F = this.p.fauna; if (!F) return false; for (const k of [...new Set(F.list.map(s => s.den)), ...SMALL]) if (!this.m[k]) { this.batch(k); return true; } if (this.birds) for (const s of this.birds.kinds) if (!s.mesh) { this.wing(s); return true; } for (const s of F.list) if (!s.pred && !this.m['rest' + s.id + s.g.name]) { this.remains(s); return true; } return false; }
    wing(s) { const b = new KS.Builder(); s.make(b, s.col); s.mesh = KS.G.mesh(b.attrs(), null, { inst: [['iP', 4, 64], ['iF', 4, 64]] }); s.buf = [new Float32Array(256), new Float32Array(256)]; }
    draw(cam, vals, o) { // o: { t, hz, ground(d), normal(d), bones(зверь) }
      const { R } = KS, F = this.p.fauna, eye = cam.eye, G = d => this.p.ground(d), see = (d, lim) => { if (V.dot(d, eye) * G(d) < o.hz * G(d)) return 0; const q = V.sub(V.mul(d, G(d)), eye), l = V.len(q); return l < lim && V.dot(q, cam.fwd) > -4 ? l : 0; }; if (!F) return; const tilt = (d, k) => V.norm(V.lerp(d, this.p.normal(d), k)), shade = [];
      for (const n of F.nests) {
        const l = see(n.dir, 150); if (!l) continue; const f = V.add(V.mul(n.x, Math.sin(n.rot)), V.mul(n.z, Math.cos(n.rot))), up = tilt(n.dir, 0.7); const soft = n.k === 'pit'; if (n.map !== this.p.map) { n.map = this.p.map; n.lift = 0; if (!soft) for (let i = 0; i < 8; i++) { const a = i * TAU / 8, d = N.at(n, Math.cos(a) * n.r * 0.6, Math.sin(a) * n.r * 0.6, F.env.R), at = V.mul(n.dir, G(n.dir)); n.lift = Math.max(n.lift, Math.min(0.35, V.dot(V.sub(V.mul(d, G(d)), at), up))); } } /* бугор под жильём: оно стоит на нём, а не протыкается им; земляное гнездо ложится по рельефу */ if (soft) this.batch(n.k).add(n.dir, n.r, V.tangent(f, up), up, 0, W1, false, true); else this.batch(n.k).add(n.lift ? V.mad(V.mul(n.dir, G(n.dir)), up, n.lift) : n.dir, n.r, V.tangent(f, up), up, 0, W1); if (l < 70) shade.push([n.dir, up, f, n.r * 1.35, l]); if (l > 46) continue; const y0 = G(n.dir), high = d => soft ? G(d) : y0 + n.lift;
        for (const e of n.eggs) { const q = e.shake ? 0.22 * Math.sin(o.t * 17) * Math.max(0, Math.sin(o.t * 2.6)) : 0, d = N.at(n, e.x, e.z, F.env.R), g = N.eggSize(n.s), w = V.tangent(V.anyTangent(d), d); this.batch('egg').add(V.mul(d, high(d) + n.y - (1 - Math.min(1, e.was ? 1 : e.ripe * 12)) * g * 0.6), g, w, V.norm(V.add(d, V.mul(V.cross(d, w), q))), 0, n.s.shell); }
        for (const e of n.shells) { const d = N.at(n, e.x, e.z, F.env.R); this.batch('shell').add(V.mul(d, high(d) + n.y), N.eggSize(n.s) * 0.9, V.tangent(V.anyTangent(d), d), d, 0, n.s.shell); }
        for (const q of n.mess) { const w = V.tangent(V.add(V.mul(n.x, Math.sin(q.rot + n.rot)), V.mul(n.z, Math.cos(q.rot + n.rot))), q.dir); if (q.k === 'skull') { const s = F.list.filter(s => !s.pred)[(n.seed + (q.s * 1000 | 0)) % Math.max(1, F.list.filter(s => !s.pred).length)]; if (s) this.remains(s, true).add(q.dir, UM * s.k * 0.95, w, tilt(q.dir, 0.8), 0, W1); continue; } this.batch(q.k).add(q.dir, q.s, w, tilt(q.dir, 0.9), 0, q.k === 'feather' || q.k === 'tuft' ? n.s.shell : W1, false, q.k === 'print'); }
      }
      for (const q of F.steps) this.spoor.push(q); if (this.spoor.length > 40) this.spoor.splice(0, this.spoor.length - 40); for (const q of this.spoor) { const l = see(q.dir, 80); if (l) this.batch('print').add(q.dir, q.big * 0.075, V.anyTangent(q.dir), q.dir, 0, W1, false, true); } // великан вдавливает землю
      for (const b of F.bones) { const l = see(b.dir, 90); if (l) { const up = tilt(b.dir, 0.6), k = smooth(230, 325, b.t); this.remains(b.s).add(V.mul(b.dir, G(b.dir) - k * b.s.sk.r[1] * 2.4 * b.size * UM), UM * b.size, V.tangent(b.fwd, up), up, 0, W1); } }
      for (const a of F.dead) if (a.dead > 0.95 && a.meat < 0.85) { const l = see(a.dir, 90); if (l) { const up = l < 40 ? V.norm(V.lerp(a.dir, this.p.normal(a.dir), 0.45)) : a.dir; this.remains(a.s).add(V.mul(a.dir, G(a.dir)), UM * a.size, V.tangent(a.fwd, up), up, 0, W1); } }
      for (const q of F.things) { const l = see(q.dir, 60); if (!l) continue; const k = 1 - 0.75 * q.eaten, f = V.anyTangent(q.dir), g = V.cross(q.dir, f); this.batch(q.k).add(V.mul(q.dir, G(q.dir) + q.y - (q.sink || 0) * 0.5), (q.k === 'chunk' ? 0.5 : 0.2) * k, V.add(V.mul(f, Math.cos(q.rot)), V.mul(g, Math.sin(q.rot))), q.y > 0.05 ? V.norm(V.add(q.dir, V.mul(f, 0.4 * Math.sin(q.rot * 2)))) : q.dir, 0, W1); }
      for (const a of F.animals) if (a.carry && a.state === 'haul' && see(a.dir, 60)) { const u = a.dir, f = V.tangent(a.fwd, u), s = UM * a.size, sk = a.s.sk; if (sk) { const h = sk.S[sk.n - 1]; this.batch('chunk').add(V.add(V.mul(u, G(u) + (h[1] - sk.r[sk.n - 1] * 0.5) * s), V.mul(f, (h[2] + sk.r[sk.n - 1] * 1.1) * s)), 0.45, V.cross(u, f), u, 0, W1); } }
      for (const k in this.m) this.m[k].draw(vals); for (const [d, up, f, r, l] of shade) R.blob(cam, V.mul(d, G(d) + 0.03), up, V.tangent(f, up), r, r, 0.3 * (1 - smooth(50, 70, l)));
      if (this.birds) this.fly(cam, vals, o);
    }
    fly(cam, vals, o) {
      const { R } = KS, B = this.birds, eye = cam.eye; for (const s of B.kinds) s.count = 0;
      for (const F of B.list) { const s = F.s; if (!s.mesh) continue; for (const b of F.birds) { const q = V.sub(b.p, eye), l = V.len(q); if (l > 96 || V.dot(q, cam.fwd) < -2 || V.dot(b.p, eye) / V.len(b.p) < o.hz || s.count > 62) continue; const j = s.count++ * 4, u = V.norm(b.p), hop = (b.hop || 0) * 0.1 * b.size, f = b.dip ? V.norm(V.mad(b.f, u, -0.7 * b.dip)) : b.sit ? V.norm(V.mad(b.f, u, 0.32 * b.sit)) : b.f; s.buf[0].set([b.p[0] + u[0] * hop, b.p[1] + u[1] * hop, b.p[2] + u[2] * hop, b.size], j); s.buf[1].set([f[0], f[1], f[2], b.sit > 0 ? -b.sit : b.ph], j); if (b.sit && l < 30) R.blob(cam, V.mad(b.p, u, 0.03 - s.sit * b.size), u, b.f, 0.16 * b.size, 0.3 * b.size, 0.25); } }
      for (const s of B.kinds) if (s.count) R.add('fish', s.mesh, { ...R.lit(cam), ...o.sky, uMode: 3, uAmp: s.amp, uFar: 0 }, 'off', 'tw', s.count, s.buf.map(q => q.subarray(0, s.count * 4)));
    }
    free() { for (const k in this.m) this.m[k].free(); this.m = {}; if (this.birds) for (const s of this.birds.kinds) if (s.mesh) { s.mesh.free(); s.mesh = null; } }
  }
  KS.WildView = WildView;
})(typeof window !== 'undefined' ? window : globalThis);
