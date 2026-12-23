// Диковины мёртвых планет: чем заняться там, где никто не живёт. Всё это явления природы, а не живое и не чьё-то.
// choir  — кольцо поющих друз: луч зажигает каждую, вместе они играют мелодию и отдают кристаллы
// whirl  — пыльный вихрь в сухом воздухе: подбрасывает корабль
// jet    — ледяной фонтан, бьёт по часам и тоже подбрасывает
// ember  — слиток, застывший вокруг кристалла: луч остужает корку, и она лопается
// shard  — осколок упавшего камня там, где нет воздуха; камни падают всё время, пока ты рядом
// Без DOM и без рисования, поэтому проверяется в test/run.js.
(function (root) {
  'use strict';
  const KS = root.KS, { V, U, Rng, hash, hash01, smooth } = KS;
  const TUNE = [262, 330, 392, 440, 523], SLOT = 26, FALL = 2.4, AT = 9; // раз в SLOT секунд падает камень: летит FALL секунд, начиная с AT
  const PER = 5; // друз в кольце

  // Что бывает на планете — функция её климата
  function kinds(b, srf) {
    if (b.gas || b.home || b.life > 0 || srf.nation || srf.order) return {}; const k = U.clime(b), h = hash01(b.seed, 61), dry = b.water < 0.45 && b.atm > 0.22;
    return { choir: k === 'lava' ? 0 : k === 'bare' || k === 'ice' ? 1 + (h > 0.6 ? 1 : 0) : 1, whirl: k === 'desert' && b.atm > 0.22 && b.water < 0.65 ? 5 : k === 'harsh' && dry ? 3 : 0, jet: k === 'ice' ? 8 : 0, ember: k === 'lava' ? 7 : 0, fall: b.atm < 0.15 && k !== 'lava' };
  }

  class Sights {
    // w: {R, height(d) — над водой или льдом}
    constructor(b, srf, w) {
      const r = new Rng(hash(b.seed, 60)), n = this.n = kinds(b, srf), near = (lo, hi) => V.norm(V.mad(srf.siteDir, r.dir(), r.range(lo, hi)));
      const land = (lo, hi, dry) => { let d; for (let i = 0; i < 24; i++) { d = i % 24 < 14 ? near(lo, hi) : r.dir(); if (!dry || w.height(d) > 0.6) break; } return d; };
      Object.assign(this, { b, w, items: [], rings: [], whirls: [], jets: [], shard: null, sky: null }); let bit = 0;
      for (let i = 0; i < (n.choir || 0); i++) {
        const c = land(0.12, 0.5, true), x = V.anyTangent(c), z = V.cross(c, x), turn = r.next() * 6.28, ring = { c, mask: 0, list: [], sing: 0 }; this.rings.push(ring);
        for (let k = 0; k < PER; k++) { const a = turn + k / PER * 6.2832, d = V.norm(V.mad(V.mad(c, x, Math.cos(a) * 5.2 / w.R), z, Math.sin(a) * 5.2 / w.R)), it = { kind: 'spire', idx: bit, slot: this.items.length, note: k, ring, dir: d, scale: r.range(1.9, 2.7), rot: r.next() * 6.28, lit: 0 }; ring.mask |= 1 << bit++; ring.list.push(it); this.items.push(it); }
      }
      for (let i = 0; i < (n.ember || 0); i++) this.items.push({ kind: 'ember', idx: bit++, slot: i, dir: land(0.1, 0.55, true), scale: r.range(0.8, 1.35), rot: r.next() * 6.28 });
      for (let i = 0; i < (n.whirl || 0); i++) { const c = land(0.1, 0.55, true), x = V.anyTangent(c); this.whirls.push({ kind: 'whirl', idx: bit++, c, x, z: V.cross(c, x), dir: c, way: r.range(10, 24) / w.R, pace: r.range(0.05, 0.11) * (r.next() < 0.5 ? -1 : 1), ph: r.next() * 6.28, tall: r.range(11, 22), phase: 0, period: 40, seed: r.int(9999), hit: -99, on: 0 }); }
      for (let i = 0; i < (n.jet || 0); i++) this.jets.push({ kind: 'geyser', idx: bit++, dir: land(0.08, 0.5, false), tall: r.range(13, 24), phase: r.next() * 12, period: r.range(9, 15), seed: r.int(9999), hit: -99 });
      if (n.fall) this.items.push(this.shard = { kind: 'shard', idx: -1, slot: 0, dir: srf.siteDir, scale: 1, rot: 0, on: false });
    }
    // Поднять или зажечь ещё можно?
    static alive(it, s) { return it.kind === 'shard' ? it.on : !(s.done >> it.idx & 1); }
    // Вихри бродят по кругу, над водой стихают
    whirlAt(v, t) { const a = v.ph + t * v.pace; return V.norm(V.mad(V.mad(v.c, v.x, Math.cos(a) * v.way), v.z, Math.sin(a * 1.7) * v.way)); }
    // ship: {dir, h, fwd} или null. Возвращает события: {kick, spin, gift, ...}
    step(dt, t, s, ship) {
      const R = this.w.R, out = [];
      for (const v of this.whirls) {
        v.dir = this.whirlAt(v, t); v.on = smooth(0.1, 1.2, this.w.height(v.dir)) * smooth(0.18, 0.24, s.atm) * (1 - smooth(0, 1, s.life)); if (!ship || v.on < 0.4) continue;
        const d = V.dist(v.dir, ship.dir) * R; if (d < 3.2 + ship.h * 0.15 && ship.h < v.tall) { out.push({ kind: 'whirl', lift: 16 * dt, spin: dt, at: v, first: t - v.hit > 8 }); v.hit = t; }
      }
      const cold = 1 - smooth(0.24, 0.3, s.temp);
      for (const v of this.jets) { v.on = cold; if (!ship || cold < 0.5) continue; const p = U.ventPower(v, t); if (p > 0.3 && V.dist(v.dir, ship.dir) * R < 2.6 && ship.h < v.tall) { out.push({ kind: 'jet', lift: 30 * p * dt, spin: 0, at: v, first: t - v.hit > 5 }); v.hit = t; } }
      this.sky = null;
      if (this.shard && s.atm < 0.15) {
        const n = Math.floor(t / SLOT), x = t - n * SLOT;
        if (ship && this.slot !== n && x < AT) { // место выбирается впереди корабля, чтобы падение было видно
          this.slot = n; const h = k => hash01(hash(this.b.seed, n), k), f = V.tangent(ship.fwd, ship.dir), q = V.cross(ship.dir, f), a = (h(1) - 0.5) * 1.3, far = (24 + 26 * h(2)) / R, to = V.norm(V.mad(V.mad(ship.dir, f, Math.cos(a) * far), q, Math.sin(a) * far));
          const lean = (h(3) < 0.5 ? -1 : 1) * (0.2 + 0.35 * h(4)); this.next = { to, from: V.norm(V.mad(V.mad(V.mul(to, 0.36), q, lean), f, 0.6)), seed: n % 9999, hit: false };
        }
        const m = this.slot === n && this.next;
        if (m && x >= AT) {
          const k = (x - AT) / FALL; if (k < 1) this.sky = { ...m, k, boom: 0 };
          else { if (!m.hit) { m.hit = true; Object.assign(this.shard, { dir: m.to, on: true, rot: m.seed }); out.push({ kind: 'boom', at: m }); } this.sky = { ...m, k: 1, boom: x - AT - FALL }; }
        }
      }
      return out;
    }
    // Все ли друзы кольца зажжены
    whole(ring, s) { return (s.done & ring.mask) === ring.mask; }
  }
  KS.Sights = Sights; Sights.kinds = kinds; Sights.TUNE = TUNE; Sights.SLOT = SLOT; Sights.FALL = FALL; Sights.AT = AT;
})(typeof window !== 'undefined' ? window : globalThis);
