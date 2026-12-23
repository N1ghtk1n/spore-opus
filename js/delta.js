// «Сжатие» систем. При выходе система не сохраняется целиком: записывается только то,
// чем она отличается от сгенерированной (дельта), остальное забывается.
// Если отличий нет — не записывается ничего.
(function (root) {
  'use strict';
  const KS = root.KS, { clamp } = KS, U = KS.U;

  const REGROW = 900;       // с: залежи отрастают
  const DRIFT = 420;        // с: постоянная времени, с которой климат без жизни уползает обратно
  const YIELD = 45;         // с на один кристалл при жизни 1
  const STORE_CAP = 24;     // предел склада оранжереи
  const Q = 4095;           // шаг квантования климата
  const F = { TAKEN: 1, ENV: 2, LIFE: 4, POST: 8, GRAIN: 16, PODS: 32, KIN: 64, DONE: 128 };

  // --- варинты: малые числа занимают 1 байт
  class Writer {
    constructor() { this.a = []; }
    u(n) { n = Math.max(0, Math.floor(n)); while (n > 127) { this.a.push((n % 128) | 128); n = Math.floor(n / 128); } this.a.push(n); }
    bytes(b) { for (const x of b) this.a.push(x); }
    done() { return Uint8Array.from(this.a); }
  }
  class Reader {
    constructor(b) { this.b = b; this.p = 0; }
    u() { let n = 0, m = 1, x; do { x = this.b[this.p++]; if (x === undefined) throw new Error('дельта обрезана'); n += (x & 127) * m; m *= 128; } while (x & 128); return n; }
    take(n) { const r = this.b.slice(this.p, this.p + n); this.p += n; if (r.length !== n) throw new Error('дельта обрезана'); return r; }
    get end() { return this.p >= this.b.length; }
  }

  // Состояние планеты сразу после генерации
  const baseline = b => ({ taken: 0, takenT: 0, pods: 0, podsT: 0, temp: b.temp, atm: b.atm, envT: 0, life: b.life, post: false, postT: 0, grain: false, kin: 0, done: 0 });

  // Досчитать состояние до момента now. Формулы замкнутые: сутки отсутствия стоят столько же, сколько секунда.
  function advance(b, s, now) {
    if (s.taken && now - s.takenT > REGROW) s.taken = 0;
    if (s.pods && now - s.podsT > REGROW) s.pods = 0;
    if (s.life < 1 && (s.temp !== b.temp || s.atm !== b.atm)) {
      const k = Math.exp(-Math.max(0, now - s.envT) / DRIFT);
      s.temp = b.temp + (s.temp - b.temp) * k;
      s.atm = b.atm + (s.atm - b.atm) * k;
      if (Math.abs(s.temp - b.temp) < 0.004 && Math.abs(s.atm - b.atm) < 0.004) { s.temp = b.temp; s.atm = b.atm; }
    }
    s.envT = now;
    return s;
  }

  const stock = (s, now) => s.post ? Math.min(STORE_CAP, Math.floor((now - s.postT) * Math.max(1, s.life) / YIELD)) : 0;

  // живое состояние -> байты (null = планета не отличается от сгенерированной)
  function encode(b, s) {
    const w = new Writer();
    let f = 0;
    if (s.taken) f |= F.TAKEN;
    if (s.pods) f |= F.PODS;
    if (s.temp !== b.temp || s.atm !== b.atm) f |= F.ENV;
    if (s.life !== b.life) f |= F.LIFE;
    if (s.post) f |= F.POST;
    if (s.grain) f |= F.GRAIN;
    if (s.kin) f |= F.KIN;
    if (s.done) f |= F.DONE;
    if (!f) return null;
    w.u(f);
    if (f & F.TAKEN) { w.u(s.taken); w.u(s.takenT); }
    if (f & F.PODS) { w.u(s.pods); w.u(s.podsT); }
    if (f & F.ENV) { w.u(Math.round(clamp(s.temp, 0, 1) * Q)); w.u(Math.round(clamp(s.atm, 0, 1) * Q)); w.u(s.envT); }
    if (f & F.LIFE) w.u(s.life);
    if (f & F.POST) w.u(s.postT);
    if (f & F.KIN) w.u(s.kin); // номер выпущенного игроком вида
    if (f & F.DONE) w.u(s.done); // какие диковины уже найдены
    return w.done();
  }

  // байты + seed -> живое состояние на момент now
  function decode(b, bytes, now) {
    const s = baseline(b);
    s.envT = now;
    if (!bytes) return s;
    const r = new Reader(bytes), f = r.u();
    if (f & F.TAKEN) { s.taken = r.u(); s.takenT = r.u(); }
    if (f & F.PODS) { s.pods = r.u(); s.podsT = r.u(); }
    if (f & F.ENV) { s.temp = r.u() / Q; s.atm = r.u() / Q; s.envT = r.u(); }
    if (f & F.LIFE) s.life = r.u();
    if (f & F.POST) { s.post = true; s.postT = r.u(); }
    if (f & F.GRAIN) s.grain = true;
    if (f & F.KIN) s.kin = r.u();
    if (f & F.DONE) s.done = r.u();
    return advance(b, s, now);
  }

  // Всё, что игра помнит о галактике
  class Store {
    constructor() { this.map = new Map(); this.visited = new Uint8Array(U.STARS / 8); }
    visit(i) { this.visited[i >> 3] |= 1 << (i & 7); }
    isVisited(i) { return !!(this.visited[i >> 3] & (1 << (i & 7))); }
    get visitedCount() { let n = 0; for (let x of this.visited) while (x) { n += x & 1; x >>= 1; } return n; }
    put(key, bytes) { if (bytes) this.map.set(key, bytes); else this.map.delete(key); }
    get(key) { return this.map.get(key); }
    get bytes() { let n = this.visited.length; for (const [k, v] of this.map) n += v.length + (k > 16383 ? 3 : k > 127 ? 2 : 1) + 1; return n; }
    pack() {
      const w = new Writer(); let prev = 0;
      w.bytes(this.visited);
      for (const k of [...this.map.keys()].sort((a, b) => a - b)) {
        const v = this.map.get(k);
        w.u(k - prev); prev = k; w.u(v.length); w.bytes(v);
      }
      return w.done();
    }
    static unpack(bytes) {
      const s = new Store(), r = new Reader(bytes); let k = 0;
      s.visited = r.take(U.STARS / 8);
      while (!r.end) { k += r.u(); const n = r.u(); s.map.set(k, r.take(n)); }
      return s;
    }
  }
  const b64 = { enc: u8 => { let s = ''; for (const x of u8) s += String.fromCharCode(x); return btoa(s); }, dec: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)) };

  KS.D = { baseline, advance, encode, decode, stock, Store, b64, REGROW, DRIFT, YIELD, STORE_CAP };
})(typeof window !== 'undefined' ? window : globalThis);
