// Народы: планы поселений, жители с делами и распорядком, машины, походы к зверям. Без DOM и WebGL.
// Планировка — функция seed'а, жизнь идёт от времени суток. Игрока здесь нет вообще: жители о нём не знают.
(function (root) {
  'use strict';
  const KS = root.KS, { V, C, U, Rng, hash, hash01, clamp, lerp, smooth } = KS, Tw = KS.Town, KIND = Tw.KIND, WHEELS = Tw.WHEELS;
  const UM = 0.3, CELL = 0.4, TAU = 6.28318531, PATH = 0.55; // PATH — ширина тротуара
  const FREE = 0, ROAD = 1, WALK = 2, WALL = 3, KEEP = 4, DECK = 5; // что в клетке: трава, проезжая часть, тротуар или площадь, стена, занято, но пройти можно, причал
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  // Разворотная петля без единого угла: дорога расходится вправо дугой радиуса f, касается круга радиуса q, обходит его и такой же дугой возвращается.
  // [u — вперёд, v — вправо]; s — на сколько от оси начинается и кончается линия, step — шаг точек. D(…) — где середина круга
  const bulbAt = (s, f, q) => Math.sqrt((f + q) ** 2 - (s + f) ** 2);
  const bulb = (s, f, q, step) => { const D = bulbAt(s, f, q), c = Math.acos((s + f) / (f + q)), w = Math.PI / 2 + c, n = Math.max(3, Math.ceil(c * f / step)), m = Math.max(8, Math.ceil(2 * w * q / step)), side = [], o = []; for (let i = 0; i < n; i++) { const a = c * i / n; side.push([f * Math.sin(a), s + f - f * Math.cos(a)]); } o.push(...side); for (let i = 0; i <= m; i++) { const a = w - 2 * w * i / m; o.push([D + q * Math.cos(a), q * Math.sin(a)]); } return o.concat(side.reverse().map(p => [p[0], -p[1]])); };
  const LOOP = { y: 11.5, f: 5, q: 4.6 }; // петля поездов за городом: где начинается и какими дугами идёт

  // --- поселение: своя плоская система координат (x, z) вокруг центра; ось z смотрит на соседний город
  class Settlement {
    // o: { side — с какой стороны рельсы; kind, T, Z — для деревень, портов и прочих малых мест }
    constructor(civ, i, dir, link, o) {
      const n = civ.n; this.civ = civ; this.i = i; this.c = dir; this.R = civ.env.R; this.kind = o.kind || ''; this.T = o.T || n.size; this.side = o.side || 1; this.next = []; /* next[g] — куда ведёт выезд g */ this.era = n.era; this.link = link; this.seed = hash(n.seed, 500 + i); this.r = new Rng(this.seed);
      this.Z = o.Z || U.axis(n, i, dir, link); this.X = V.cross(this.Z, dir); this.turns = this.kind ? [0, Math.PI] : U.gates(n, i, this.side);
      this.half = this.T + 7; this.n = Math.ceil(this.half * 2 / CELL); this.occ = new Uint8Array(this.n * this.n); this.top = new Uint8Array(this.n * this.n); // top — высота крыш, в десятых
      this.b = []; this.paint = []; this.marks = []; this.roads = []; this.flares = []; this.discs = []; this.spots = []; this.gates = []; this.lamps = []; this.fires = []; this.smokes = []; this.homes = []; this.agents = []; this.trips = []; this.shots = []; this.awake = false; this.ready = false; this.tripT = 0;
    }
    // выезд g: место, где кончаются городские дороги, и куда оттуда смотреть
    exit(g) { const l = this.T + (this.era ? 6 : 5.6), a = this.turns[g]; if (!this.kind && this.era === 2 && g === 2) return { x: -this.side * l, z: 4.2, fx: -this.side, fz: 0 }; return { x: Math.sin(a) * l, z: Math.cos(a) * l, fx: Math.sin(a), fz: Math.cos(a) }; }
    at(x, z) { const c = this.c, X = this.X, Z = this.Z, R = this.R; return V.norm([c[0] * R + X[0] * x + Z[0] * z, c[1] * R + X[1] * x + Z[1] * z, c[2] * R + X[2] * x + Z[2] * z]); }
    loc(d) { const k = Math.max(0.2, V.dot(d, this.c)) / this.R; return [V.dot(d, this.X) / k, V.dot(d, this.Z) / k]; }
    vec(fx, fz, d) { return V.tangent(V.add(V.mul(this.X, fx), V.mul(this.Z, fz)), d); }
    cell(x, z) { const i = Math.floor((x + this.half) / CELL), j = Math.floor((z + this.half) / CELL); return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i; }
    get(x, z) { const k = this.cell(x, z); return k < 0 ? FREE : this.occ[k]; }
    // пройтись по клеткам повёрнутого прямоугольника; вперёд — (fx, fz)
    rect(x, z, fx, fz, w, d, f) {
      const q = Math.hypot(w, d) / 2 + CELL, i0 = Math.max(0, Math.floor((x - q + this.half) / CELL)), i1 = Math.min(this.n - 1, Math.floor((x + q + this.half) / CELL)), j0 = Math.max(0, Math.floor((z - q + this.half) / CELL)), j1 = Math.min(this.n - 1, Math.floor((z + q + this.half) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = (i + 0.5) * CELL - this.half - x, b = (j + 0.5) * CELL - this.half - z; if (Math.abs(a * fz - b * fx) <= w / 2 && Math.abs(a * fx + b * fz) <= d / 2 && f(j * this.n + i) === false) return false; } return true;
    }
    disc(x, z, r, kind, val) { this.discs.push({ x, z, r, kind }); this.rect(x, z, 0, 1, r * 2, r * 2, k => { const a = (k % this.n + 0.5) * CELL - this.half - x, b = (Math.floor(k / this.n) + 0.5) * CELL - this.half - z; if (a * a + b * b < r * r) this.occ[k] = val === undefined ? WALK : val; }); }
    road(pts, w, kind, o) {
      o = o || {}; const side = o.walk ? PATH : 0; this.roads.push({ pts, w, kind, walk: side, car: !!o.car, foot: !!o.foot, one: !!o.one, ring: !!o.ring, from: o.from, lane: o.lane });
      for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, fx = (b[0] - a[0]) / L, fz = (b[1] - a[1]) / L, x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; if (side) this.rect(x, z, fx, fz, w + side * 2, L + side * 2, k => { if (this.occ[k] !== ROAD) this.occ[k] = WALK; }); this.rect(x, z, fx, fz, w, L + w * 0.5, k => { if (this.occ[k] !== DECK) this.occ[k] = o.foot ? WALK : ROAD; }); }
    }
    // Раструб: дорога шириной W идёт от (x, z) в сторону (gx, gz) и плавно вливается в круг радиуса R, до середины которого D (D < 0 — середина позади, и круг встречают изнутри).
    // fo — радиус скруглений; без него раструб начинается ровно в (x, z). rows — ряды [край вбок, край вперёд, середина вперёд] для рисования в pave
    flare(x, z, gx, gz, W, kind, D, R, fo, band) {
      const h = W / 2, out = D > 0, rows = [], n = 9; if (!fo) fo = (D * D - R * R + h * h) / (2 * (R - h)); const m = out ? fo + R : R - fo, k = Math.sqrt(Math.max(0, m * m - (h + fo) ** 2)), u0 = out ? D - k : D + k, a1 = out ? Math.asin(Math.min(1, k / m)) : Math.PI - Math.asin(Math.min(1, k / m)), end = out ? D - R + band : D + R + band;
      for (let i = 0; i <= n; i++) { const a = a1 * i / n; rows.push([h + fo - fo * Math.cos(a), u0 + fo * Math.sin(a), lerp(u0, end, i / n)]); } rows.unshift([h, u0 - 0.35, u0 - 0.35]); this.flares.push({ x, z, gx, gz, kind, rows }); const l = Math.abs(end - u0) || 0.1, c = (u0 + end) / 2; this.rect(x + gx * c, z + gz * c, gx, gz, W + fo * 0.5, l, q => { if (this.occ[q] === FREE) this.occ[q] = kind === 4 ? WALK : KEEP; });
    }
    // Кольцо в конце дороги: от (x, z) в сторону (gx, gz), справа туда, слева обратно — разворачиваться на месте никому не нужно.
    // W — ширина дороги, что сюда пришла, f — насколько плавно она расходится. Возвращает расстояние до середины кольца
    loop(x, z, gx, gz, rad, w, kind, W, f) {
      const D = bulbAt(0, f || rad, rad), s = W * 0.3, g = (D * D - rad * rad + s * s) / (2 * (rad - s)), to = (u, v) => [x + gx * u + gz * v, z + gz * u - gx * v], n = Math.max(24, Math.ceil(rad * 14)), p = []; for (let i = 0; i <= n; i++) { const a = Math.PI - i / n * TAU; p.push(to(D + rad * Math.cos(a), rad * Math.sin(a))); }
      this.road(p, w, kind, { car: true, one: true, ring: true, from: [x, z], lane: bulb(s, g, rad, 0.35).map(q => to(...q)) }); this.flare(x, z, gx, gz, W, kind, D, rad + w / 2, 0, w * 0.4); return D;
    }
    // Объезд вокруг всего поселения, в одну сторону; gs — углы ворот, on(g) — подходит ли к ним дорога извне
    around(gs, rad, w, W, kind, on) {
      const A = gs.map(a => (a % TAU + TAU) % TAU).sort((p, q) => q - p); A.forEach((a, i) => { const b = i + 1 < A.length ? A[i + 1] : A[0] - TAU, n = Math.max(6, Math.ceil((a - b) * rad / 0.8)), p = []; for (let k = 0; k <= n; k++) { const c = lerp(a, b, k / n); p.push([Math.sin(c) * rad, Math.cos(c) * rad]); } this.road(p, w, kind, { car: true, one: true }); });
      gs.forEach((a, g) => { if (!on(g)) return; const e = this.exit(g), l = Math.hypot(e.x, e.z), s = Math.sin(a), c = Math.cos(a); this.road([[s * l, c * l], [s * rad, c * rad]], W, kind, { car: true }); this.flare(s * l, c * l, -s, -c, W, kind, l, rad + w / 2, 1.5, w * 0.4); });
    }
    // поставить здание, если место свободно
    put(k, x, z, fx, fz, o) {
      o = o || {}; const K = KIND[k], s = o.s || 1, w = K.w * s, d = K.d * s, far = Math.hypot(x, z) + Math.max(w, d) * 0.4; if (!o.force) { if (far > (o.lim || this.T + 0.5)) return null; if (!this.rect(x, z, fx, fz, w + (o.gap === undefined ? 0.35 : o.gap), d + (o.gap === undefined ? 0.35 : o.gap), q => this.occ[q] === FREE || !!o.on && this.occ[q] === o.on)) return null; }
      const tiny = Math.max(w, d) < 0.45, val = o.deck ? DECK : K.flat || o.soft ? KEEP : WALL; if (!tiny) this.rect(x, z, fx, fz, w + 0.12, d + 0.12, q => { if (val === WALL || val === DECK || this.occ[q] !== WALL) this.occ[q] = val; });
      if (K.h * s > 1.2 && !tiny) this.rect(x, z, fx, fz, w + 2.4, d + 2.4, q => { this.top[q] = Math.max(this.top[q], Math.min(255, Math.ceil(K.h * s * 10))); });
      const P = this.civ.pal, b = { k, x, z, fx, fz, s, w, d, h: K.h * s, tint: o.tint || (k === 'tree' ? V.lerp(this.civ.leaf[0], this.civ.leaf[1], this.r.next()) : P.wall[this.r.int(P.wall.length)]), id: this.b.length, q: this.r.next(), soft: tiny || val === KEEP || val === DECK, up: o.up, use: 0 }; this.b.push(b);
      if (!o.mute) for (const [u, v, face, act] of SPOT[k] || []) { const p = this.rel(b, u, v), f = face ? [x - p[0], z - p[1]] : [fx, fz], l = Math.hypot(...f) || 1; this.spots.push({ x: p[0], z: p[1], fx: f[0] / l, fz: f[1] / l, act, b, by: null }); }
      b.door = this.rel(b, 0, K.d / 2 + 0.3); if (K.lamp) this.lamps.push({ x, z, h: K.lamp * s }); if (K.smoke) for (const p of K.smoke) { const q = this.rel(b, p[0], p[2]); this.smokes.push({ x: q[0], z: q[1], h: p[1] * s, big: true }); }
      if (K.lamp && K.beam) b.beam = K.lamp; if (HOME[k]) for (let i = 0; i < HOME[k]; i++) this.homes.push(b); if (k === 'church') { const q = this.rel(b, 0.6, -1.2); this.smokes.push({ x: q[0], z: q[1], h: 2.3 * s }); } if (k === 'cottage') { const q = this.rel(b, 0.55, -0.3); this.smokes.push({ x: q[0], z: q[1], h: 2.2 * s }); } if (k === 'house') { const q = this.rel(b, -0.6, -0.3); this.smokes.push({ x: q[0], z: q[1], h: 3 * s }); } if (k === 'smithy') { const q = this.rel(b, -0.55, -0.3); this.smokes.push({ x: q[0], z: q[1], h: 2.3 * s, big: true }); } if (k === 'row') { const q = this.rel(b, 0.7, -0.4); this.smokes.push({ x: q[0], z: q[1], h: 3.7 * s }); }
      return b;
    }
    rel(b, u, v) { return [b.x + (-b.fz * u + b.fx * v) * b.s, b.z + (b.fx * u + b.fz * v) * b.s]; } // u — вправо, v — вперёд от двери
    // застроить обе стороны улицы; pick(x, z, доля пути) — список подходящих зданий по порядку
    row(a, b, w, pick, o) {
      o = o || {}; const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
      for (const sd of o.sides || [1, -1]) { let s = 0.3; while (s < L - 0.5) { let ok = null; const list = pick(a[0] + ux * s, a[1] + uz * s, s / L, sd); for (const k of list) { const K = KIND[k], off = w / 2 + (o.walk || 0.15) + K.d / 2 + (o.set || 0.12), m = s + K.w / 2; if (m + K.w / 2 > L + 0.4) continue; ok = this.put(k, a[0] + ux * m - uz * sd * off, a[1] + uz * m + ux * sd * off, uz * sd, -ux * sd, { lim: o.lim, gap: o.gap }); if (ok) { s = m + K.w / 2 + (o.space === undefined ? 0.35 : o.space); break; } } if (!ok) s += 0.6; } }
    }
    scatter(k, n, r0, r1, o) { let c = 0; for (let i = 0; i < n * 14 && c < n; i++) { const a = this.r.next() * TAU, l = lerp(r0, r1, Math.sqrt(this.r.next())), f = o && o.free ? this.r.next() * TAU : Math.atan2(-Math.sin(a), -Math.cos(a)); if (this.put(k, Math.sin(a) * l, Math.cos(a) * l, Math.sin(f), Math.cos(f), { lim: this.half - 0.8, ...o })) c++; } return c; }

    // --- планы четырёх эпох. Каждый yield — место, где работу можно отложить до следующего кадра
    *plan() {
      for (const d of this.civ.env.keep || []) { const [x, z] = this.loc(d); if (V.dot(d, this.c) > 0.5 && Math.hypot(x, z) < this.half) this.rect(x, z, 0, 1, 1.6, 1.6, k => { this.occ[k] = KEEP; }); } // кристаллы игрока не застраиваем
      if (this.kind) for (const L of this.civ.tracks) for (const d of L.pts) if (V.dist(d, this.c) * this.civ.R < this.half * 1.45) { const [x, z] = this.loc(d); this.rect(x, z, 0, 1, 2.7, 2.7, k => { this.occ[k] = WALL; }); } // рельсы рядом: ни огородов, ни сараев
      yield* (this.kind ? this[this.kind] : [this.tribe, this.medieval, this.industry, this.modern][this.era]).call(this); yield;
      this.people(); this.ready = true;
    }
    gate(a, r) { this.gates.push([Math.sin(a) * r, Math.cos(a) * r]); }
    // За воротами пути либо идут к соседям, либо кончаются местом, ради которого туда ходят: тропа — каирном, дорога — святыней, улица — сквером с беседкой
    // W, kind — какая тропа сюда приходит: она вливается в круг раструбом и кончается там, где круг уже сплошной
    glade(g, W, kind) {
      const e = this.exit(g), E = this.era, k0 = E ? 2.2 : 0.4, x = e.x - e.fx * k0, z = e.z - e.fz * k0, a0 = Math.atan2(e.fx, e.fz), rad = E ? 2.3 : 1.7, D = rad + 1.6; this.flare(x - e.fx * D, z - e.fz * D, e.fx, e.fz, W, kind, D, rad, 0.7, 0.6); const ring = (k, l, a, o) => this.put(k, x + Math.sin(a0 + a) * l, z + Math.cos(a0 + a) * l, -Math.sin(a0 + a), -Math.cos(a0 + a), { force: true, soft: true, ...o });
      if (E === 0) { this.disc(x, z, rad, 0); this.put('cairn', x, z, -e.fx, -e.fz, { force: true }); for (const a of [-1.5, 1.5, 0]) ring('log', 1.35, a); for (const a of [-1.7, -1.3, 1.3, 1.7]) this.spots.push({ x: x + Math.sin(a0 + a) * 1.28, z: z + Math.cos(a0 + a) * 1.28, fx: -Math.sin(a0 + a), fz: -Math.cos(a0 + a), act: 'bench', by: null }); return; }
      this.disc(x, z, rad, 4); this.put('gazebo', x, z, -e.fx, -e.fz, { force: true }); for (const a of [-1.25, 1.25, 0]) ring('bench', 1.75, a); ring('map', 1.8, 2.45); ring(E === 2 ? 'gaslamp' : 'lamp', 1.95, -2.45); for (let i = 0; i < 9; i++) { const a = a0 + (i - 4) * 0.52, l = 3 + (i % 2) * 0.5; this.put('tree', x + Math.sin(a) * l, z + Math.cos(a) * l, 0, 1, { gap: 0.1, s: 0.8 + (i % 3) * 0.12, lim: this.half - 0.4 }); }
    }
    // Разворот у выезда: петля внутрь, а в её середине — веха, чтобы было что объезжать
    turn(g, rad, w, kind, k) { const e = this.exit(g), D = this.loop(e.x, e.z, -e.fx, -e.fz, rad, w, kind, [1.3, 1.8, 1.8, 1.5][this.era]); this.put(k, e.x - e.fx * D, e.z - e.fz * D, e.fx, e.fz, { force: true, s: 0.9 }); }
    *tribe() {
      const r = this.r, T = this.T, ga = [0, 2.1 + r.range(-0.25, 0.25), 4.2 + r.range(-0.25, 0.25)]; this.disc(0, 0, 3.1, 0); this.around(ga, T + 2.2, 0.9, 1.3, 0, g => !!this.next[g]);
      ga.forEach((a, g) => { const s = Math.sin(a), c = Math.cos(a), on = !!this.next[g], l = T + (on ? 2.2 : 4.4); this.road([[s * 2.6, c * 2.6], [s * l, c * l]], 0.9, 0, { foot: true }); this.flare(0, 0, s, c, 0.9, 0, -0.001, T + 1.75, 0.9, 0.35); this.gate(a, T + 0.6); if (!on) this.glade(g, 0.9, 0); });
      this.put('fire', 0, 0, 0, 1, { force: true }); this.fires.push({ x: 0, z: 0, s: 1 }); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.5, s = Math.sin(a), c = Math.cos(a); this.put('log', s * 1.75, c * 1.75, -s, -c, { force: true, soft: true }); for (const q of [-0.25, 0.25]) this.spots.push({ x: s * 1.68 + c * q, z: c * 1.68 - s * q, fx: -s, fz: -c, act: 'warm', by: null }); }
      for (let i = 0; i < 2; i++) { const a = 1.1 + i * 2.7; this.spots.push({ x: Math.sin(a) * 0.85, z: Math.cos(a) * 0.85, fx: -Math.sin(a), fz: -Math.cos(a), act: 'cook', by: null }); }
      for (let i = 0; i < 7; i++) { const a = i * TAU / 7; this.spots.push({ x: Math.sin(a) * 2.5, z: Math.cos(a) * 2.5, fx: -Math.sin(a), fz: -Math.cos(a), act: i ? 'dance' : 'drum', by: null }); }
      const tA = ga[1] / 2; this.put('totem', Math.sin(tA) * 3.9, Math.cos(tA) * 3.9, -Math.sin(tA), -Math.cos(tA), { force: true });
      const lA = (ga[2] + TAU) / 2; for (const l of [6.4, 6.9, 7.3]) if (this.put('long', Math.sin(lA) * l, Math.cos(lA) * l, -Math.sin(lA), -Math.cos(lA))) break;
      const st = r.next() < 0.5 ? ['tipi', 'hut'] : ['hut', 'tipi']; for (let i = 0; i < 26; i++) { const a = i * 0.483 + r.range(-0.1, 0.1), l = i < 13 ? r.range(5.9, 6.7) : r.range(4.7, 8), s = Math.sin(a), c = Math.cos(a), b = this.put(r.next() < 0.75 ? st[0] : st[1], s * l, c * l, -s, -c, { s: r.range(0.9, 1.1) }); this.path(b, 0.4, 0); } yield;
      for (const [k, m] of [['rack', 3], ['skins', 2], ['pots', 2], ['wood', 2], ['garden', 2]]) this.scatter(k, m, 3.9, 8.4); this.fence('pal', 9.45, 2.3, 0.95); for (const g of this.gates) for (const q of [0.7, -0.7]) { const l = Math.hypot(...g), k = 9.5 / l; this.put('torch', g[0] * k + g[1] / l * q, g[1] * k - g[0] / l * q, 0, 1, { force: true }); }
      this.scatter('garden', 2, T + 2.5, T + 5.5);
    }
    // стена между воротами: целое число кусков, поэтому нет ни щелей, ни углов поперёк дороги. gap — половина проёма
    fence(k, rad, w, gap) { const g = this.gates.map(q => (Math.atan2(q[0], q[1]) + TAU) % TAU).sort((a, b) => a - b); g.forEach((a0, i) => { const a = a0 + gap / rad, b = (i + 1 < g.length ? g[i + 1] : g[0] + TAU) - gap / rad, n = Math.max(1, Math.round((b - a) * rad / w)), s = (b - a) * rad / n / KIND[k].w; for (let j = 0; j < n; j++) { const c = lerp(a, b, (j + 0.5) / n), x = Math.sin(c), z = Math.cos(c); this.put(k, x * rad, z * rad, x, z, { force: true, s }); } }); }
    *medieval() {
      const r = this.r, T = this.T, ga = [0, 1.65 + r.range(-0.15, 0.15), 3.3 + r.range(-0.15, 0.15), 4.8 + r.range(-0.12, 0.12)], RG = 8.4, W = 1.8; this.disc(0, 0, 3.7, 1); const circle = n => Array.from({ length: n + 1 }, (_, i) => [Math.sin(i / n * TAU) * RG, Math.cos(i / n * TAU) * RG]), ring = circle(28);
      for (const a of ga) { const s = Math.sin(a), c = Math.cos(a); this.road([[s * 3.2, c * 3.2], [s * RG, c * RG]], 1.2, 1); this.flare(0, 0, s, c, 1.2, 1, -0.001, RG - W / 2, 0.8, 0.5); this.flare(s * RG, c * RG, -s, -c, 1.2, 1, RG, 3.7, 0.7, 0.3); } this.road(circle(84), W, 1, { car: true });
      for (const [g, a] of ga.entries()) { const s = Math.sin(a), c = Math.cos(a), on = !!this.next[g], l = T + (on ? 6 : 2), m = T + 3.9; this.road([[s * (RG - 0.12), c * (RG - 0.12)], [s * l, c * l]], on ? W : 1.4, 1, on ? { car: true } : { foot: true }); this.flare(s * (T + 1), c * (T + 1), -s, -c, on ? W : 1.4, 1, T + 1, RG + W / 2, on ? 1.3 : 0.9, 0.7);
        // за воротами, от которых никуда не едут, — площадка со святыней
        if (!on) { this.disc(s * m, c * m, 2.4, 1); this.flare(s * (T - 2), c * (T - 2), s, c, 1.4, 1, 5.9, 2.4, 0.8, 0.35); this.put('shrine', s * m, c * m, -s, -c, { force: true, s: 0.85 }); for (const q of [1.15, -1.15, 0]) this.put('bench', s * (m + Math.cos(q) * 1.85) + c * Math.sin(q) * 1.85, c * (m + Math.cos(q) * 1.85) - s * Math.sin(q) * 1.85, -s * Math.cos(q) - c * Math.sin(q), -c * Math.cos(q) + s * Math.sin(q), { force: true, soft: true }); for (const q of [0.5, -0.5]) this.spots.push({ x: s * (m - 1.4) + c * q, z: c * (m - 1.4) - s * q, fx: s, fz: c, act: 'pray', by: null }); } this.gate(a, T + 0.4); this.rect(s * (RG + 1.35), c * (RG + 1.35), s, c, W + 1.9, 1.3, k => { if (this.occ[k] === FREE) this.occ[k] = KEEP; }); } // на углах просторно: повозке надо повернуть
      this.put('well', 0, 0, 0, 1, { force: true }); for (let i = 0; i < 4; i++) { const a = (ga[i] + (ga[i + 1] || TAU)) / 2; for (const q of [-0.3, 0.3]) this.put('stall', Math.sin(a + q) * 2.75, Math.cos(a + q) * 2.75, -Math.sin(a + q), -Math.cos(a + q), { on: WALK, gap: 0, tint: this.civ.pal.cloth[(i + (q > 0 ? 2 : 0)) % 4] }); }
      const mid = i => (ga[i] + (ga[i + 1] || TAU)) / 2, face = (k, i, l, q) => { for (const e of [0, 0.12, -0.12, 0.24, -0.24, 0.4, -0.4]) for (const m of [0, 0.25, -0.25, 0.5]) { const a = mid(i) + (q || 0) + e, b = this.put(k, Math.sin(a) * (l + m), Math.cos(a) * (l + m), -Math.sin(a), -Math.cos(a), { gap: 0.1 }); if (b) return b; } return null; };
      face('temple', 0, 5.6); face('tavern', 1, 5.3); face('smithy', 2, 5.2, 0.3); face('keep', 3, 11.3); face('scaffold', 2, 5.4, -0.35); face('house', 3, 5.4); yield;
      const pick = () => r.next() < 0.45 ? ['house', 'cottage'] : ['cottage', 'house']; for (let i = 0; i < 28; i += 1) this.row(ring[i], ring[i + 1], W, pick, { gap: 0.2, sides: [-1] }); yield;
      for (const a of ga) for (const [l0, l1, w] of [[3.6, 7.4, 1.2], [9.3, 12.6, W]]) this.row([Math.sin(a) * l0, Math.cos(a) * l0], [Math.sin(a) * l1, Math.cos(a) * l1], w, pick, { gap: 0.15 }); for (let i = 0; i < 28; i++) this.row(ring[i], ring[i + 1], W, pick, { gap: 0.2, sides: [1] }); yield;
      this.fence('wall', 13.6, 2.62, 1.9); for (const g of this.gates) for (const q of [1.65, -1.65]) { const l = Math.hypot(...g), k = 13.6 / l; this.put('turret', g[0] * k + g[1] / l * q, g[1] * k - g[0] / l * q, g[0] / l, g[1] / l, { force: true }); this.spots.push({ x: g[0] / l * 14.7 + g[1] / l * q, z: g[1] / l * 14.7 - g[0] / l * q, fx: g[0] / l, fz: g[1] / l, act: 'guard', by: null }); this.put('torch', g[0] / l * 14.35 + g[1] / l * q * 0.75, g[1] / l * 14.35 - g[0] / l * q * 0.75, 0, 1, { force: true }); }
      for (const [k, m, a, b] of [['wood', 3, 4, 12], ['hay', 2, 9, 12.4], ['bench', 4, 3.9, 12], ['garden', 2, 9, 12]]) this.scatter(k, m, a, b); yield;
      this.scatter('mill', 1, T + 3, T + 4.6); this.scatter('barn', 1, T + 2.4, T + 4.2); this.scatter('field', 5, T + 2.4, T + 5); this.scatter('hay', 4, T + 1.8, T + 5.4); this.scatter('fence', 5, T + 2, T + 5.6);
    }
    grid(xs, zs, w, kind, o) { const x0 = xs[0], x1 = xs[xs.length - 1], z0 = zs[0], z1 = zs[zs.length - 1]; for (const x of xs) this.road([[x, z0], [x, z1]], w(x, 0), kind, { car: true, walk: true, ...o }); for (const z of zs) this.road([[x0, z], [x1, z]], w(z, 1), kind, { car: true, walk: true, ...o }); }
    alleys(xs, zs, w, k, step, off) { // фонари вдоль улиц через одного
      let q = 0; const corner = (x, z) => xs.some(v => Math.abs(x - v) < w(v, 0) / 2 + 0.95) && zs.some(v => Math.abs(z - v) < w(v, 1) / 2 + 0.95), run = (a, b, wd) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L; for (let s = step / 2; s < L; s += step) { const sd = q++ % 2 ? 1 : -1, x = a[0] + ux * s - uz * sd * (wd / 2 + off), z = a[1] + uz * s + ux * sd * (wd / 2 + off); if (this.get(x, z) === WALK && !corner(x, z)) { const t = k(q); this.put(t, x, z, uz * sd, -ux * sd, { force: true, soft: true, s: t === 'tree' ? 0.7 : 1 }); } } };
      for (const x of xs) run([x, zs[0]], [x, zs[zs.length - 1]], w(x, 0)); for (const z of zs) run([xs[0], z], [xs[xs.length - 1], z], w(z, 1));
    }
    *industry() {
      const r = this.r, T = this.T, sd = this.side, xs = [-8.6, 0, 8.6], zs = [-12.4, -4.2, 4.2, 12.4], w = (v, h) => !h && v === 0 ? 1.8 : 1.6, P = this.civ.pal;
      this.railway();
      this.grid(xs, zs, w, 2); this.road([[0, 12.4], [0, this.link ? T + 6 : T + 0.8]], 1.8, 2, { car: true }); if (!this.link) { const D = this.loop(0, T + 0.8, 0, 1, 1.75, 1.2, 2, 1.8); this.put('statue', 0, T + 0.8 + D, 0, -1, { force: true, s: 0.7 }); } const [e1, e2] = [this.exit(1), this.exit(2)]; if (this.next[1]) this.road([[0, -12.4], [e1.x, e1.z]], 1.8, 2, { car: true }); else { this.road([[0, -12.4], [0, -T - 2]], 1.1, 2, { foot: true }); this.glade(1, 1.1, 2); } this.gates.push([0, T + 0.5], [0, -T - 0.5], [-sd * (T + 0.5), 4.2]); if (this.next[2]) this.road([[-sd * 8.6, 4.2], [e2.x, e2.z]], 1.8, 2, { car: true }); else { this.road([[-sd * 8.6, 4.2], [-sd * (T + 2), 4.2]], 0.9, 2, { foot: true }); this.glade(2, 0.9, 2); } this.road([[sd * 8.6, 0], [sd * 12.6, 0]], 1.4, 2, { foot: true });
      if (this.link) { this.put('station', sd * 11.7, 0, sd, 0, { force: true, tint: P.wall[1] }); this.put('platform', sd * 13.15, 0, sd, 0, { force: true }); this.put('platform', sd * 13.15, 4.6, sd, 0, { force: true }); this.put('platform', sd * 13.15, -4.6, sd, 0, { force: true }); }
      // площадь
      const px = 4.3 * sd; this.disc(px, 0, 2.7, 4); this.put('clock', px - sd * 0.2, 0, 0, 1, { on: WALK, tint: P.wall[2] }); for (const [a, b] of [[1.9, 1.9], [-1.9, 1.9], [1.9, -1.9], [-1.9, -1.9]]) this.put('bench', px + a, b, -Math.sign(a) * 0.7071, -Math.sign(b) * 0.7071, { force: true, soft: true }); this.put('statue', px, 2.5, 0, -1, { on: WALK }); for (const z of [-2.6, 2.6]) for (const x of [-2.7, 2.7]) this.put('tree', px + x, z, 0, 1, { on: WALK, s: 0.9 }); yield;
      // заводской край
      const fx = -sd * 12.4; for (const z of [-8.3, -0.2, 8.6]) this.put('factory', fx, z, sd, 0, { lim: T + 2, gap: 0 }) || this.put('factory', fx - sd * 0.4, z + 0.5, sd, 0, { lim: T + 2, gap: 0 }); this.scatter('coal', 3, 10, T, {}); this.scatter('crates', 5, 9, T); this.scatter('water', 2, 10, T); yield;
      const shops = (x, z) => Math.abs(x) < 1 ? r.next() < 0.5 ? ['shop', 'tenement', 'row'] : ['tenement', 'shop', 'row'] : r.next() < 0.22 ? ['tenement', 'row'] : ['row', 'shop'];
      for (const x of [0, 8.6, -8.6]) { for (let i = 0; i < 3; i++) this.row([x, zs[i]], [x, zs[i + 1]], w(x, 0), shops, { walk: PATH, space: 0.02, gap: 0, lim: T + 1 }); yield; } for (const z of zs) { this.row([-8.6, z], [0, z], w(z, 1), shops, { walk: PATH, space: 0.02, gap: 0, lim: T + 1 }); this.row([0, z], [8.6, z], w(z, 1), shops, { walk: PATH, space: 0.02, gap: 0, lim: T + 1 }); yield; }
      this.alleys(xs, zs, w, () => 'gaslamp', 3.4, 0.32); this.put('scaffold', -sd * 3, 14.6, 0, -1, { lim: T + 3 }); this.scatter('scaffold', 1, 12, T); this.mast = null; for (let i = 0; i < 40 && !this.mast; i++) { const a = r.next() * TAU, l = r.range(T + 1.5, T + 5), x = Math.sin(a) * l, z = Math.cos(a) * l; this.mast = this.put('mooring', x, z, x / l, z / l, { lim: this.half, gap: 1.2 }); } this.scatter('crates', 4, 4, T); this.scatter('tree', 16, 9, T + 1); this.scatter('wood', 3, 8, T); this.scatter('field', 3, T + 1.6, T + 5); this.scatter('barn', 1, T + 1.5, T + 5); this.scatter('fence', 4, T + 1, T + 5.5);
    }
    // Место под железную дорогу: два пути сбоку от города, ближний у платформы. Дальше за город либо петля, либо дорога к другим городам
    railway() {
      if (!this.link) return; const sd = this.side, c = this.rc = this.era === 2 ? 15.2 : 22.35, keep = k => { this.occ[k] = KEEP; }, end = this.through ? -this.half : -LOOP.y; this.rail = (c - 0.9) * sd; this.rect(c * sd, (this.half + end) / 2, 0, 1, 3.4, this.half - end, keep); if (this.through) return;
      const p = this.turnback(); for (let i = 0; i + 1 < p.length; i++) { const x = p[i + 1][0] - p[i][0], z = p[i + 1][1] - p[i][1], l = Math.hypot(x, z) || 1; this.rect(p[i][0], p[i][1], x / l, z / l, 1.9, 1.2, keep); }
    }
    // петля за городом: с ближнего пути поезд, не меняя направления, выходит на дальний
    turnback() {
      return bulb(0.9, LOOP.f, LOOP.q, 0.5).map(([u, v]) => [this.side * (this.rc - v), -LOOP.y - u]);
    }
    *modern() {
      const r = this.r, T = this.T, sd = this.side, xs = [-16.6, -8.8, 0, 8.8, 16.6], zs = xs, w = v => v === 0 ? 2.3 : 1.5; this.railway(); this.grid(xs, zs, w, 3); this.road([[0, 16.6], [0, this.link ? T + 6 : T + 0.6]], 2.3, 3, { car: true }); if (!this.link) { const D = this.loop(0, T + 0.6, 0, 1, 1.85, 1.2, 3, 2.3); this.put('statue', 0, T + 0.6 + D, 0, -1, { force: true, s: 0.75 }); }
      this.park = [3.4, -T - 2.4]; this.road([[this.next[1] ? 0.2 : 1.8, -T - 2.4], [4.4, -T - 2.4]], 1.3, 3, { foot: true }); this.rect(5, -T - 4, 0, 1, 2.6, 5, k => { if (this.occ[k] === FREE) this.occ[k] = KEEP; }); // стоянка джипа сбоку от дороги
      // выезды: к соседу — настоящая улица, без соседа — дорожка в сквер
      for (const g of [1, 2]) { const e = this.exit(g), a = 16.6 / (T + 6); if (this.next[g]) this.road([[e.x * a, e.z * a], [e.x, e.z]], 1.5, 3, { car: true }); else { const k = (T + 2) / (T + 6); this.road([[e.x * a, e.z * a], [e.x * k, e.z * k]], 0.9, 4, { foot: true }); this.glade(g, 0.9, 4); } } this.gates.push([0, T + 0.5], [0, -T - 0.5], [-sd * (T + 0.5), 0]);
      if (this.link) { this.road([[sd * 16.6, 0], [sd * 18.3, 0]], 1.4, 4, { foot: true }); this.put('railhall', sd * 18.95, 0, -sd, 0, { force: true }); for (const z of [0, 4.6, -4.6]) this.put('platform', sd * 20.4, z, sd, 0, { force: true }); this.rect(sd * 19, 0, 1, 0, 9, 3.2, k => { if (this.occ[k] === FREE) this.occ[k] = WALK; }); } else { this.road([[sd * 16.6, 0], [sd * (T + 2), 0]], 0.9, 4, { foot: true }); this.gates.push([sd * (T + 0.5), 0]); this.put('board', sd * (T + 2.4), 0, -sd, 0, { force: true }); }
      const P = this.civ.pal, qx = r.next() < 0.5 ? 1 : -1, qz = r.next() < 0.5 ? 1 : -1, cx = 4.6 * qx, cz = 4.6 * qz; // парк — один из четырёх центральных кварталов
      this.disc(cx, cz, 1.7, 4); this.put('fountain', cx, cz, 0, 1, { force: true }); for (const [a, b] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) { this.road([[cx + a * 1.2, cz + b * 1.2], [cx + a * 2.6, cz + b * 2.6]], 0.6, 4, { foot: true }); this.put('bench', cx + a * 1.95, cz + b * 0.75, -a, 0, { force: true, soft: true }); }
      this.put('swing', cx - 2.05 * qx, cz + 2.3 * qz, 0, -qz, { gap: 0 }); this.put('cafe', cx + 2.1 * qx, cz + 2.4 * qz, 0, -qz, { gap: 0 }); for (let i = 0; i < 3; i++) this.put('table', cx + (0.4 + i * 0.95) * qx, cz + 0.95 * qz * (i ? 1 : -2.1), 0, 1, { gap: 0, on: WALK }); for (let i = 0; i < 40; i++) { const x = cx + r.range(-2.9, 2.9), z = cz + r.range(-2.9, 2.9); this.put('tree', x, z, 0, 1, { gap: 0.3, s: r.range(0.75, 1.1) }); } yield;
      const lot = (k, x, z, fx, fz) => this.put(k, x, z, fx, fz, { gap: 0, lim: T + 5 }); const tw = ['glass', 'round', 'steps'];
      for (const a of [1, -1]) for (const b of [1, -1]) { if (a === qx && b === qz) continue; const k0 = r.int(3); lot(tw[k0], a * 3.55, b * 3.55, 0, -b); lot(tw[(k0 + 1) % 3], a * 6.1, b * 6.2, a, 0) || lot('round', a * 6.2, b * 6.2, a, 0); yield; }
      lot('mall', 0 + 4.6 * qx, -12.7 * qz, 0, qz); lot('gas', -12.7 * qx, 1.5 * qz + 2.4 * qz, 0, -qz); yield;
      const city = (x, z) => { const l = Math.max(Math.abs(x), Math.abs(z)); return l < 9 ? r.next() < 0.6 ? ['flats', 'cafe', 'villa'] : ['steps', 'flats', 'cafe'] : l < 14 && r.next() < 0.45 ? ['flats', 'villa', 'cafe'] : ['villa', 'cafe']; };
      for (const x of xs) { for (let i = 0; i < 4; i++) this.row([x, zs[i]], [x, zs[i + 1]], w(x), city, { walk: PATH, space: 0.4, gap: 0.1, lim: T + 4.5 }); yield; } for (const z of zs) { for (let i = 0; i < 4; i++) this.row([xs[i], z], [xs[i + 1], z], w(z), city, { walk: PATH, space: 0.4, gap: 0.1, lim: T + 4.5 }); yield; }
      this.alleys(xs, zs, w, q => q % 3 === 0 ? 'tree' : 'lamp', 2.7, 0.45); for (const x of [-8.8, 0, 8.8]) for (const z of [-8.8, 0, 8.8]) for (const [a, b] of [[1, 1], [-1, -1]]) this.put('signal', x + a * (w(x) / 2 + 0.42), z + b * (w(z) / 2 + 0.42), 0, b, { force: true, soft: true });
      for (const [k, n, a, b] of [['scaffold', 2, 9, T], ['board', 3, 10, T + 2], ['bench', 6, 3, T], ['tree', 26, 5, T + 3], ['turbine', 3, T + 3, T + 5.8], ['solar', 6, T + 2, T + 5.8], ['mast', 1, T + 2, T + 5.6], ['glasshouse', 3, T + 1.6, T + 5.6]]) this.scatter(k, n, a, b, { s: 1 }); yield;
      // остановки автобуса
      for (const [x, z] of [[1.75, 5], [-1.75, -5]]) for (let i = 0; i < 2; i++) this.spots.push({ x: x, z: z + i * 0.4, fx: -Math.sign(x), fz: 0, act: 'bus', by: null });
    }

    // --- жители
    people() {
      const r = new Rng(hash(this.seed, 9)), e = this.era, S = this.kind ? CREW[this.kind][e] || CREW[this.kind][0] : CAST[e]; let id = 0; const all = this.homes.length ? this.homes : this.b.filter(b => !b.soft), close = all.filter(b => Math.hypot(b.x, b.z) < this.T * 0.62), homes = close.length > 7 ? close : all; // живут ближе к середине: с окраины полночи идти
      for (const [role, n] of S) for (let i = 0; i < n; i++) {
        const q = hash(this.seed, 900 + id), kid = role === 'kid', c = this.civ.pal.cloth, h = homes[(id * 7 + r.int(3)) % homes.length], a = { id, q, town: this, role, kid, kind: kid ? (e % 3 ? 0 : 1) : e === 3 && role === 'worker' ? 3 : KINDOF[role], name: NAMES[0][q % NAMES[0].length] + NAMES[1][(q >>> 8) % NAMES[1].length], size: kid ? r.range(0.56, 0.7) : r.range(0.9, 1.08), dye: V.lerp(c[r.int(4)], c[r.int(4)], r.next() * 0.5), tone: r.range(0.82, 1.15), shift: r.range(-0.025, 0.025), home: h,
          x: h.door[0], z: h.door[1], h: r.next() * TAU, v: 0, sp: 0, dir: this.c, path: null, plan: [], act: 'idle', until: 0, spot: null, trip: null, hide: false, carry: null, talk: null, talkT: -99, tool: null, phase: r.next(), gait: 0, run: 0, yaw: 0, pitch: 0, graze: 0, sit: 0, bite: 0, arm: [0, 0], armK: 0, dead: 0, folk: true, safe: true, calm: true, hp: 1, hit: null, cool: 0, flee: 0, s: { st: { speed: 5 } } };
        a.dir = this.at(a.x, a.z); this.agents.push(a); id++;
      }
    }
    // время суток здесь: 0.5 — полдень, 0 — полночь
    hour(sun) { return ((0.5 + wrap(Math.atan2(sun[2], sun[0]) - Math.atan2(this.c[2], this.c[0])) / TAU) % 1 + 1) % 1; }

    // --- дорога пешком: поиск по клеткам, тротуар дешевле травы, проезжая часть дороже
    cost(k) { const o = this.occ[k]; return o === WALL ? 0 : o === WALK || o === DECK ? 1 : o === ROAD ? this.era > 1 ? 2.4 : 1 : 1.5; }
    openCell(x, z) { let k = this.cell(x, z); if (k >= 0 && this.occ[k] !== WALL) return k; for (let r = 1; r < 9; r++) { let b = -1, bd = 1e9; for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; k = this.cell(x + i * CELL, z + j * CELL); if (k >= 0 && this.occ[k] !== WALL && i * i + j * j < bd) { bd = i * i + j * j; b = k; } } if (b >= 0) return b; } return -1; }
    mid(k) { return [(k % this.n + 0.5) * CELL - this.half, (Math.floor(k / this.n) + 0.5) * CELL - this.half]; }
    route(x0, z0, x1, z1) {
      const n = this.n, a = this.openCell(x0, z0), b = this.openCell(x1, z1); if (a < 0 || b < 0) return null; if (a === b) return [[x1, z1]]; const W = work(n * n), g = W.g, from = W.from, seen = W.seen, st = ++W.stamp, H = W.heap; H.length = 0; const bx = b % n, bz = Math.floor(b / n), h = k => { const u = Math.abs(k % n - bx), v = Math.abs(Math.floor(k / n) - bz); return Math.max(u, v) + 0.414 * Math.min(u, v); };
      const push = (k, f) => { let i = H.length; H.push([f, k]); while (i) { const p = i - 1 >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } }, pop = () => { const o = H[0], l = H.pop(); if (H.length) { H[0] = l; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[i][0] <= H[c][0]) break; [H[c], H[i]] = [H[i], H[c]]; i = c; } } return o[1]; };
      g[a] = 0; seen[a] = st; from[a] = -1; push(a, h(a)); const D = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]; let ok = false;
      while (H.length) { const k = pop(); if (k === b) { ok = true; break; } if (W.done[k] === st) continue; W.done[k] = st; const x = k % n, z = Math.floor(k / n); for (const [i, j] of D) { const u = x + i, v = z + j; if (u < 0 || v < 0 || u >= n || v >= n) continue; const q = v * n + u, c = this.cost(q); if (!c || i && j && (!this.cost(z * n + u) || !this.cost(v * n + x))) continue; const w = g[k] + c * (i && j ? 1.414 : 1); if (seen[q] === st && g[q] <= w) continue; seen[q] = st; g[q] = w; from[q] = k; push(q, w + h(q)); } }
      if (!ok) return null; const P = []; for (let k = b; k >= 0; k = from[k]) P.push(k); P.reverse(); const out = []; let i = 0; while (i < P.length - 1) { let j = Math.min(P.length - 1, i + 26); while (j > i + 1 && !this.clear(P[i], P[j])) j = j - i > 6 ? j - 3 : j - 1; out.push(this.mid(P[j])); i = j; } out.push([x1, z1]); return out;
    }
    clear(a, b) { const A = this.mid(a), B = this.mid(b), l = Math.hypot(B[0] - A[0], B[1] - A[1]), m = Math.max(this.cost(a), this.cost(b)) + 0.01, n = Math.ceil(l / 0.18); for (let i = 1; i < n; i++) { const c = this.cost(this.cell(lerp(A[0], B[0], i / n), lerp(A[1], B[1], i / n))); if (!c || c > m) return false; } return true; }
    // отправить жителя к точке. Внутри города — по улицам, наружу — через ворота
    send(a, x, z, sp) {
      a.sp = sp || (a.kid ? 0.62 : 0.55) * (0.9 + (a.q % 97) / 480); if (a.to && a.path && Math.hypot(a.to[0] - x, a.to[1] - z) < 0.3) return true; if (this.budget <= 0) { a.wait = true; return false; }
      const T = this.T, r0 = Math.hypot(a.x, a.z), r1 = Math.hypot(x, z), out = v => v > T + 0.35 && !(Math.hypot(x, z) < T + 6 && r0 < T + 6); let p; a.wait = false;
      const gate = (u, v) => { let b = this.gates[0], bd = 1e9; for (const g of this.gates) { const d = Math.hypot(g[0] - a.x, g[1] - a.z) + Math.hypot(g[0] - x, g[1] - z); if (d < bd) { bd = d; b = g; } } return b; };
      if (!out(r0) && !out(r1)) { this.budget--; p = this.route(a.x, a.z, x, z); } else if (out(r0) && out(r1)) { p = this.round(a.x, a.z, x, z); } else if (out(r1)) { const g = gate(); this.budget--; p = this.route(a.x, a.z, g[0], g[1]); if (p) p.push(...this.round(g[0], g[1], x, z)); } else { const g = gate(); this.budget--; const q = this.route(g[0], g[1], x, z); p = q && this.round(a.x, a.z, g[0], g[1]).concat(q); }
      if (!p) return null; a.path = p; a.to = [x, z]; a.stuck = 0; return true;
    }
    round(x0, z0, x1, z1, by) { // снаружи город обходят, а не идут сквозь стены
      const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1, k = clamp(-(x0 * dx + z0 * dz) / l2, 0, 1), px = x0 + dx * k, pz = z0 + dz * k, T = this.T + (by || 3.5); if (Math.hypot(px, pz) > T - 1.2 || k < 0.03 || k > 0.97) return [[x1, z1]];
      const a0 = Math.atan2(x0, z0), da = wrap(Math.atan2(x1, z1) - a0), n = Math.max(1, Math.round(Math.abs(da) / 0.45)), out = []; for (let i = 1; i < n; i++) { const a = a0 + da * i / n; out.push([Math.sin(a) * T, Math.cos(a) * T]); } out.push([x1, z1]); return out;
    }
  }
  let _w = null; const work = n => { if (!_w || _w.g.length < n) _w = { g: new Float32Array(n), from: new Int32Array(n), seen: new Int32Array(n), done: new Int32Array(n), stamp: 0, heap: [] }; return _w; };

  // Рабочие места у построек: [вправо, вперёд, лицом к постройке, дело]
  const SPOT = {
    totem: [[0, 0.95, 1, 'pray'], [0.6, 1.1, 1, 'pray']], rack: [[-0.3, 0.6, 1, 'dry'], [0.4, 0.6, 1, 'dry']], skins: [[0, 0.5, 1, 'scrape']], pots: [[0.1, 0.65, 1, 'pot']], wood: [[0, 0.75, 1, 'chop']], garden: [[-0.7, 0.3, 0, 'hoe'], [0.6, -0.2, 0, 'pick'], [0, 0.4, 0, 'hoe']],
    stall: [[0, -0.75, 0, 'sell'], [-0.3, 0.85, 1, 'buy'], [0.3, 0.85, 1, 'buy']], well: [[0.75, 0, 1, 'draw'], [-0.75, 0.1, 1, 'draw']], smithy: [[0.45, 0.8, 1, 'forge'], [-0.5, 0.75, 1, 'forge']], scaffold: [[-0.5, 1.1, 1, 'build'], [0.55, 1.1, 1, 'build']], field: [[-1.1, 0.5, 0, 'hoe'], [0, -0.4, 0, 'hoe'], [1, 0.3, 0, 'pick']], barn: [[0, 1.4, 1, 'hay']], hay: [[0.2, 0.75, 1, 'hay']], bench: [[-0.2, 0.06, 0, 'bench'], [0.2, 0.06, 0, 'bench']],
    keep: [[-0.7, 2.1, 0, 'guard'], [0.7, 2.1, 0, 'guard']], temple: [[-0.4, 2.3, 1, 'pray'], [0.5, 2.4, 1, 'pray']], coal: [[0, 0.9, 1, 'shovel']], crates: [[0, 0.75, 1, 'load']], platform: [[-1.2, 0, 0, 'train'], [0.3, 0, 0, 'train'], [1.4, -0.1, 0, 'train']], statue: [[0, 1.15, 1, 'look'], [0.9, 0.7, 1, 'look']], clock: [[0, 1.3, 1, 'look']], fountain: [[0, 1.35, 1, 'look'], [1.35, 0, 1, 'look'], [0, -1.35, 1, 'look']], table: [[0.38, 0, 1, 'cup'], [-0.38, 0, 1, 'cup']], swing: [[-0.3, 0.1, 0, 'swing'], [0.3, 0.1, 0, 'swing']], glasshouse: [[0, 1.1, 1, 'hoe']], solar: [[0, 0.95, 1, 'fix']], mast: [[0, 0.9, 1, 'fix']], board: [[0, 1.1, 1, 'look']], gas: [[0.45, 0.75, 1, 'fix']], mill: [[0, 1.1, 1, 'load']],
    church: [[-0.4, 2.3, 1, 'pray'], [0.4, 2.4, 1, 'pray']], chapel: [[-0.35, 1.8, 1, 'pray'], [0.4, 1.9, 1, 'pray']], shrine: [[0, 0.8, 1, 'pray']], altar: [[-0.4, 0.9, 1, 'pray'], [0.4, 0.9, 1, 'pray'], [0, -0.9, 1, 'pray']], menhir: [[0, 0.8, 1, 'look']], map: [[0, 0.7, 1, 'look']], gazebo: [[0, 1.35, 1, 'look']], arcade: [[-0.6, 0.9, 1, 'copy'], [0.6, 0.9, 1, 'copy']], slag: [[0, 2, 1, 'shovel']], minecart: [[0, 0.55, 1, 'shovel']], headframe: [[0.6, 2.1, 1, 'load']], depot: [[-0.9, 1.75, 1, 'load'], [0.9, 1.75, 1, 'load']], store: [[0, 1.4, 1, 'load']], boxes: [[0, 1.2, 1, 'load']], treadcrane: [[-0.9, 0.4, 1, 'load']], portcrane: [[-1, 0, 1, 'load']], tractor: [[0.75, 0, 1, 'fix']], silo: [[0, 0.95, 1, 'load']], radar: [[0, 0.8, 1, 'fix']], carpark: [[-0.6, 1.35, 1, 'look']], hangar: [[1.4, 2.6, 1, 'fix'], [-1, 2.7, 1, 'fix']]
  };
  const HOME = { stilt: 2, leanto: 1, terminal: 9, tipi: 2, hut: 2, long: 2, cottage: 2, house: 2, row: 2, tenement: 4, flats: 3, villa: 1, steps: 2, keep: 1 };
  // Куда заходят внутрь на работу и отдых
  const INDOOR = { work: { factory: 6, shop: 2, tavern: 1, glass: 5, steps: 3, round: 3, mall: 3, cafe: 1, station: 1, temple: 1, keep: 1, railhall: 1, church: 1, chapel: 1, store: 1, depot: 2, headframe: 6, terminal: 5, atc: 1, hangar: 3 }, rest: { church: 1, chapel: 1, terminal: 6, long: 5, tavern: 6, temple: 3, shop: 2, mall: 4, cafe: 2 } };
  const CAST = [
    [['hunter', 5], ['gatherer', 4], ['crafter', 4], ['shaman', 1], ['kid', 4]],
    [['farmer', 6], ['crafter', 5], ['trader', 5], ['guard', 5], ['shepherd', 2], ['noble', 3], ['hunter', 3], ['kid', 5]],
    [['worker', 13], ['trader', 4], ['guard', 3], ['noble', 6], ['farmer', 4], ['hunter', 2], ['scholar', 2], ['kid', 5]],
    [['worker', 13], ['builder', 4], ['trader', 4], ['guard', 3], ['tourist', 6], ['ranger', 3], ['farmer', 2], ['kid', 6]]
  ];
  // Малые места: кто там живёт. Одна запись — на все эпохи, несколько — по эпохам
  const CREW = {
    hunters: [[['hunter', 4], ['gatherer', 2], ['kid', 1]]], stones: [[['shaman', 3], ['gatherer', 2], ['kid', 1]]], abbey: [[['monk', 7], ['farmer', 1]]], mine: [[['worker', 7], ['trader', 1], ['kid', 2]]], farm: [[['farmer', 5], ['ranger', 1], ['kid', 1]]], airport: [[['worker', 4], ['tourist', 8], ['guard', 2]]],
    village: [null, [['farmer', 4], ['crafter', 1], ['shepherd', 1], ['trader', 1], ['kid', 2]], [['farmer', 4], ['worker', 2], ['noble', 1], ['kid', 2]], [['farmer', 3], ['worker', 1], ['trader', 1], ['tourist', 1], ['kid', 2]]],
    port: [[['sailor', 4], ['crafter', 1], ['kid', 1]], [['sailor', 5], ['trader', 2], ['noble', 1]], [['sailor', 5], ['worker', 2], ['noble', 2]], [['sailor', 4], ['worker', 2], ['tourist', 3]]]
  };
  const KINDOF = { sailor: 0, monk: 3, hunter: 0, gatherer: 1, crafter: 0, shaman: 3, farmer: 1, trader: 1, guard: 2, shepherd: 1, noble: 3, worker: 0, scholar: 3, builder: 0, tourist: 1, ranger: 2, kid: 0 };
  const NAMES = [['Ту', 'Ми', 'Ра', 'Ке', 'Ло', 'Си', 'Ба', 'Ну', 'Йе', 'Во', 'Ли', 'Ша'], ['ри', 'ко', 'та', 'лу', 'не', 'ми', 'ша', 'бо', 'ви', 'ян']];
  // Что делает роль в рабочее время
  const DUTY = { sailor: ['angle', 'load', 'net', 'angle'], monk: ['pray', 'copy', 'hoe', 'copy', 'pray', 'in'], hunter: ['scrape', 'chop', 'dry'], gatherer: ['pick', 'hoe', 'dry', 'cook'], crafter: ['pot', 'forge', 'build', 'chop', 'scrape', 'load'], shaman: ['pray', 'cook'], farmer: ['hoe', 'pick', 'hay', 'hoe'], trader: ['sell', 'sell', 'load'], guard: ['guard'], shepherd: ['hay', 'draw'], noble: ['look', 'bench', 'buy', 'train', 'ferry', 'pray'], worker: ['shovel', 'load', 'build', 'in', 'in', 'in'], scholar: ['look', 'bench', 'in'], builder: ['build', 'fix', 'build'], tourist: ['look', 'cup', 'bench', 'bus', 'train', 'fly', 'ferry', 'fly'], ranger: ['fix', 'cup'] };
  const FUN = [['warm', 'warm', 'warm', 'dance', 'dance', 'drum', 'pray'], ['buy', 'bench', 'pray', 'draw', 'in', 'in', 'buy'], ['bench', 'look', 'buy', 'train', 'in', 'look'], ['cup', 'cup', 'bench', 'look', 'bus', 'in']];

  // --- дела: поза, вещь в руках и подпись. arm(t) — подъём правой и левой руки в радианах
  const sn = (t, k, p) => Math.sin(t * k + (p || 0));
  const ACT = {
    angle: { say: 'рыбачит с причала', tool: 'fish', sit: 0.8, arm: t => [1 + 0.15 * smooth(0.8, 1, sn(t, 0.7)), 0.7] }, net: { say: 'чинит сеть', sit: 0.9, arm: t => [1.05 + 0.2 * sn(t, 4), 1.05 - 0.2 * sn(t, 3.3)], graze: 0.1 }, copy: { say: 'переписывает книгу', tool: 'book', arm: t => [1.2, 1.2 + 0.08 * sn(t, 7)] }, ferry: { say: 'ждёт корабль', tool: 'bag', arm: () => [0.05, 0], look: 0.8 }, fly: { say: 'ждёт самолёт', tool: 'bag', arm: () => [0.05, 0], look: 1 },
    idle: { say: 'осматривается' }, walk: { say: 'идёт по делам' },
    warm: { say: 'греется у костра', sit: 1, arm: t => [1.05 + 0.1 * sn(t, 1.3), 1.05 + 0.1 * sn(t, 1.1)] }, cook: { say: 'готовит ужин', sit: 0.45, arm: t => [1.2 + 0.3 * sn(t, 3), 0.7] }, dance: { say: 'танцует у костра', arm: t => [2.1 + 0.6 * sn(t, 5), 2.1 - 0.6 * sn(t, 5)], dance: true }, drum: { say: 'бьёт в барабан', tool: 'drum', arm: t => [1.2 + 0.5 * sn(t, 10), 1.2 - 0.5 * sn(t, 10)] },
    pray: { say: ['говорит с духами', 'молится', 'молится', 'задумался'], arm: t => [2.3 + 0.2 * sn(t, 0.9), 2.3 + 0.2 * sn(t, 0.9)], graze: 0.05 }, dry: { say: 'вялит рыбу и мясо', arm: t => [1.7 + 0.25 * sn(t, 2.3), 1.7 + 0.25 * sn(t, 1.9, 1)] }, scrape: { say: 'выделывает шкуру', arm: t => [1.3 + 0.4 * sn(t, 4), 1.3 + 0.4 * sn(t, 4)] }, pot: { say: 'лепит горшок', sit: 0.8, arm: t => [0.95 + 0.15 * sn(t, 5), 0.95 - 0.15 * sn(t, 5)] },
    chop: { say: 'рубит дрова', tool: 'axe', arm: t => { const a = 1.7 + 1.1 * sn(t, 4.4); return [a, a]; } }, fell: { say: 'валит дерево', tool: 'axe', arm: t => [1.3 + 0.7 * sn(t, 4.6), 1.1 + 0.6 * sn(t, 4.6)] }, hoe: { say: 'возделывает поле', tool: 'hoe', arm: t => [1.15 + 0.45 * sn(t, 2.7), 0.95 + 0.4 * sn(t, 2.7)], graze: 0.12 }, pick: { say: ['собирает урожай', 'собирает урожай', 'собирает урожай', 'собирает урожай'], tool: 'basket', graze: 0.45, arm: t => [0.35, 1.2 + 0.35 * sn(t, 3.1)] }, berries: { say: 'собирает ягоды', tool: 'basket', graze: 0.35, arm: t => [0.35, 1.3 + 0.35 * sn(t, 3.3)] },
    draw: { say: 'набирает воду', tool: 'bucket', arm: t => [1.1 + 0.4 * sn(t, 2.4), 1.1 - 0.4 * sn(t, 2.4)] }, forge: { say: 'куёт железо', tool: 'hammer', arm: t => [1.5 + 1 * Math.max(-0.7, sn(t, 5.2)), 0.95] }, sell: { say: 'зовёт покупателей', arm: t => [1.1 + 0.6 * Math.max(0, sn(t, 1.7)), 0.8 + 0.4 * sn(t, 1.2)] }, buy: { say: 'выбирает товар', arm: t => [0.9 + 0.35 * Math.max(0, sn(t, 1.4)), 0.25], tool: ['basket', 'basket', 'bag', 'bag'] }, build: { say: 'строит дом', tool: 'hammer', arm: t => [1.6 + 0.7 * sn(t, 6), 1.4] }, hay: { say: 'складывает сено', arm: t => [1.2 + 0.6 * sn(t, 2.2), 1.2 + 0.6 * sn(t, 2.2)], graze: 0.1 },
    guard: { say: 'стоит на страже', tool: ['spear', 'halberd', 'rifle', null], arm: () => [0.75, 0], look: 0.7 }, patrol: { say: 'обходит улицы', tool: ['torch', 'torch', 'torch', 'torch'], arm: () => [1.35, 0] }, bench: { say: ['отдыхает', 'отдыхает на лавке', 'читает газету', 'читает новости'], sit: 1, tool: ['cup', 'cup', 'paper', 'phone'], arm: t => [1.15, 1.15] }, look: { say: 'разглядывает', arm: t => [0.2 + 1.4 * smooth(0.6, 0.9, sn(t, 0.5)), 0] },
    shovel: { say: 'грузит уголь', tool: 'hoe', arm: t => [1.1 + 0.5 * sn(t, 3.2), 0.9 + 0.5 * sn(t, 3.2)], graze: 0.12 }, load: { say: 'разбирает груз', arm: t => [1.1 + 0.4 * sn(t, 1.8), 1.1 + 0.4 * sn(t, 1.8)], graze: 0.08 }, train: { say: 'ждёт поезд', tool: 'bag', arm: () => [0.05, 0], look: 1 }, bus: { say: 'ждёт автобус', tool: 'phone', arm: () => [1.2, 0], look: 0.4 }, cup: { say: 'пьёт что-то горячее', sit: 0.9, tool: 'cup', arm: t => [1.15 + 0.75 * smooth(0.5, 0.9, sn(t, 0.8)), 0.6] }, fix: { say: 'чинит', tool: 'hammer', arm: t => [1.5 + 0.3 * sn(t, 5), 1.4] }, swing: { say: 'качается на качелях', sit: 1, arm: () => [2, 2], swing: true }, sweep: { say: 'подметает улицу', tool: 'broom', arm: t => [1 + 0.35 * sn(t, 3), 0.8 + 0.35 * sn(t, 3)] },
    talk: { say: 'болтает', arm: (t, a) => a.speak ? [0.9 + 0.55 * sn(t, 3.1), 0.7 + 0.5 * sn(t, 2.3, 2)] : [0.1, 0.1], look: 0.1 }, tag: { say: 'играет в догонялки', arm: t => [1.6 + 0.5 * sn(t, 6), 1.6 - 0.5 * sn(t, 6)] }, ball: { say: 'играет в мяч', arm: (t, a) => [a.throwT > 0 ? 2.4 : 1.2, a.throwT > 0 ? 2.4 : 1.2] }, jog: { say: 'бегает для здоровья' }, carry: { say: 'несёт груз', arm: () => [1.5, 1.5] }, haul: { say: 'несёт', arm: () => [0.12, 0] },
    // за околицей
    stalk: { say: 'крадётся к добыче', tool: ['spear', 'bow', 'rifle', 'rifle'], sit: 0.35, arm: () => [0.9, 0.5] }, throw: { say: ['бросает копьё', 'стреляет из лука', 'стреляет', 'стреляет'], tool: ['spear', 'bow', 'rifle', 'rifle'], arm: (t, a) => a.town.era === 0 ? [a.throwT > 0.3 ? 2.9 : 1.1, 0.8] : [1.45, 1.45] }, chase: { say: 'гонит добычу', tool: ['spear', 'bow', 'rifle', 'rifle'], arm: () => [1.4, 0.3] }, butcher: { say: 'разделывает добычу', sit: 0.8, graze: 0.2, arm: t => [1 + 0.3 * sn(t, 5), 1 - 0.3 * sn(t, 5)] }, bring: { say: 'несёт добычу домой', arm: () => [1.5, 1.5] },
    lure: { say: ['подманивает зверя', 'подзывает зверя', 'подманивает зверя', 'подманивает зверя'], sit: 0.3, arm: t => [1.35 + 0.12 * sn(t, 2.2), 0.2] }, feed: { say: ['приручает зверя', 'доит', 'кормит зверя', 'кормит зверя с руки'], sit: 0.45, arm: t => [1.25 + 0.06 * sn(t, 4), 0.4] }, pat: { say: 'гладит зверя', arm: t => [1.35 + 0.3 * sn(t, 3), 0.2] }, heal: { say: ['лечит зверя', 'лечит зверя', 'лечит зверя', 'лечит зверя'], sit: 0.5, arm: t => [1.2 + 0.2 * sn(t, 4), 1.2] }, watch: { say: 'наблюдает за стадом', arm: () => [0.1, 0.1], look: 0.3 }, sketch: { say: 'зарисовывает зверей', tool: 'book', arm: t => [1.2, 1.2 + 0.08 * sn(t, 7)] }, photo: { say: 'фотографирует зверей', tool: 'camera', arm: () => [1.75, 1.7] },
    tend: { say: 'пасёт стадо', tool: 'staff', arm: () => [0.8, 0], look: 0.6 }, rest: { say: 'присматривает за стадом', tool: 'staff', sit: 1, arm: () => [0.8, 0.3], look: 0.5 }, fish: { say: 'рыбачит', tool: 'fish', sit: 0.7, arm: t => [1 + 0.15 * smooth(0.8, 1, sn(t, 0.7)), 0.7] }, drive: { say: 'отгоняет хищника', tool: ['torch', 'torch', 'rifle', 'torch'], arm: t => [2 + 0.7 * sn(t, 8), 1.5] }, flee: { say: 'убегает от хищника', arm: t => [1.7 + 0.5 * sn(t, 9), 1.7 - 0.5 * sn(t, 9)] }, hurt: { say: 'ранен', sit: 0.9, graze: 0.3 }, trek: { say: ['идёт к стаду', 'идёт к стаду', 'идёт к стаду', 'идёт к стаду'], arm: null }, ride: { say: 'едет', sit: 1.15, arm: () => [1.05, 1.05] }, inside: { say: '' }, sleep: { say: '' }
  };

  // --- весь народ планеты
  class Civ {
    // env: { R, ground(d), height(d) — над морем, sea(), keep — где не строить, trunks(d, r) }
    constructor(n, srf, env) {
      this.n = n; this.env = env; this.R = env.R; this.pal = n.pal || (n.pal = Tw.palette(n)); this.leaf = [srf.vegA, srf.vegB]; this.towns = []; this.links = []; this.cars = []; this.trains = []; this.boats = []; this.graph = { nodes: [], edges: [] }; this.fauna = null; this.t = 0; this.sun = [0, 1, 0];
      const main = srf.towns.filter(t => !t.kind); this.web = new Map(); this.spurs = []; this.roads = []; this.tracks = []; this.lines = []; this.balloons = []; this.siteDir = srf.siteDir;
      main.forEach((t, i) => { const m = t.link >= 0 ? t.link : main.findIndex(o => o.link === i); this.towns.push(new Settlement(this, i, t.dir, m >= 0 ? main[m].dir : null, { side: t.link >= 0 ? -1 : 1 })); if (t.link >= 0) { this.links.push([t.link, i]); this.towns[i].next[0] = this.towns[t.link]; this.towns[t.link].next[0] = this.towns[i]; } }); // у соседних городов оси смотрят друг на друга, поэтому рельсы — зеркально
      this.cities = this.towns.slice(); for (const t of srf.towns) if (t.kind) this.found(t.kind, t.dir, this.towns[t.of], t.gate); this.job = this.make(); this.ready = false;
    }
    // малое место у выезда g города of; без города — само по себе, лицом по Z
    found(kind, dir, of, g, Z, o) {
      if (of) { const e = of.exit(g); Z = V.tangent(V.sub(of.at(e.x, e.z), dir), dir); } const T = new Settlement(this, this.towns.length, dir, null, { kind, T: U.PLACE[kind], Z }); Object.assign(T, o); if (of) { of.next[g] = T; T.next[0] = of; T.of = of; this.spurs.push({ a: of, g, b: T }); } this.towns.push(T); return T;
    }
    step() { if (this.ready) return false; if (this.job.next().done) { this.ready = true; this.job = null; } return true; }
    *make() { yield* this.survey(); for (const t of this.towns) yield* t.plan(); yield* this.ways(); yield; this.engines(); this.water(); yield; yield* this.air(); }
    // машины — после всего остального: примерка поворотов долгая, а дома и деревья ждать не должны
    late() { if (!this.ready || this.moving) return false; if (!this.job) this.job = this.plans(); if (this.job.next().done) { this.job = null; this.traffic(); this.moving = true; } return true; }
    town(d, more) { for (const t of this.towns) if (V.dist(t.c, d) * this.R < t.T + (more || 0)) return t; return null; }
    near(d) { let b = null, bd = 1e9; for (const t of this.towns) { const q = V.dist(t.c, d) * this.R; if (q < bd) { bd = q; b = t; } } return [b, bd]; }
    // нельзя расти деревьям: город, поля и дороги между городами
    bare(d) { for (const t of this.towns) { const q = V.dist(t.c, d) * this.R; if (q < t.T + 1.2) return true; if (q < t.half * 1.3) { if (!t.ready) return true; const [x, z] = t.loc(d); for (const [i, j] of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) if (t.get(x + i, z + j)) return true; } } return this.onLink(d, 0.9) || !!this.airway && this.onLink(d, 0, this.airway); }
    // дороги между местами: точки разложены по кубикам, поэтому проверка мгновенная. more — запас от края полотна
    lay(pts, w, web = this.web) { const R = this.R, S = 4, r = w / 2 + 1.2; for (const d of pts) { const q = [d, w / 2], p = V.mul(d, R / S), lo = p.map(v => Math.floor(v - r / S)), hi = p.map(v => Math.floor(v + r / S)); for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = (x + 64) * 16384 + (y + 64) * 128 + z + 64, l = web.get(k); if (l) l.push(q); else web.set(k, [q]); } } }
    onLink(d, more, web = this.web) { const s = this.R / 4, l = web.get((Math.floor(d[0] * s) + 64) * 16384 + (Math.floor(d[1] * s) + 64) * 128 + Math.floor(d[2] * s) + 64); if (l) for (const [p, w] of l) { const q = V.dist(p, d) * this.R, m = w + more; if (q * q < m * m + 0.36) return true; } return false; }
    // настил над водой: причал или мост; 0 — его здесь нет
    deck(d) { const sea = this.env.sea && this.env.sea(); if (!sea) return 0; for (const t of this.towns) if (t.kind === 'port' && V.dist(t.c, d) * this.R < t.half) { const [x, z] = t.loc(d); if (t.get(x, z) === DECK) return sea + 0.43; } return this.onLink(d, 0) ? sea + 0.36 : 0; }
    // трава и камни не лезут на мостовую и в дома
    paved(d) { for (const t of this.towns) if (V.dist(t.c, d) * this.R < t.half * 1.35) { const [x, z] = t.loc(d), o = t.get(x, z); if (o) return true; } return this.onLink(d, 0.05); }
    roof(d) { for (const t of this.towns) if (V.dist(t.c, d) * this.R < t.half * 1.3) { const [x, z] = t.loc(d), k = t.cell(x, z); return k < 0 ? 0 : t.top[k] / 10; } return 0; }
    // вытолкнуть точку из стен
    push(d, rad) { for (const t of this.towns) if (V.dist(t.c, d) * this.R < t.half * 1.3) { let [x, z] = t.loc(d), hit = false; for (const b of t.b) { if (b.soft) continue; const a = x - b.x, c = z - b.z; if (a * a + c * c > 16) continue; const u = -a * b.fz + c * b.fx, v = a * b.fx + c * b.fz, U1 = b.w / 2 + rad - 0.06, V1 = b.d / 2 + rad - 0.06; if (Math.abs(u) < U1 && Math.abs(v) < V1) { let p = u, q = v; if (U1 - Math.abs(u) < V1 - Math.abs(v)) p = Math.sign(u || 1) * U1; else q = Math.sign(v || 1) * V1; x = b.x - b.fz * p + b.fx * q; z = b.z + b.fx * p + b.fz * q; hit = true; } } return hit ? t.at(x, z) : d; } return d; }
    // доля отрезка от a до b (точки мира), пройденная до первой стены
    ray(a, b) { const d = V.norm(a), t = this.towns.find(q => V.dist(q.c, d) * this.R < q.half); if (!t) return 1; const [x0, z0] = t.loc(d), [x1, z1] = t.loc(V.norm(b)), g = this.env.ground(t.c), h0 = V.len(a) - g, h1 = V.len(b) - g; let best = 1; for (const q of t.b) { if (q.soft || Math.hypot(q.x - x0, q.z - z0) > 9) continue; const L = (x, z) => [-(x - q.x) * q.fz + (z - q.z) * q.fx, (x - q.x) * q.fx + (z - q.z) * q.fz], A = L(x0, z0), B = L(x1, z1); let lo = 0, hi = 1, ok = true; [[q.w / 2 + 0.1, 0], [q.d / 2 + 0.1, 1]].forEach(([s, i]) => { const e = B[i] - A[i]; if (Math.abs(e) < 1e-6) { if (Math.abs(A[i]) > s) ok = false; return; } let p = (-s - A[i]) / e, r = (s - A[i]) / e; if (p > r) [p, r] = [r, p]; lo = Math.max(lo, p); hi = Math.min(hi, r); }); if (ok && lo < hi && lo > 0 && lerp(h0, h1, lo) < q.h * 0.85) best = Math.min(best, lo); } return best; }

    along(L, s) { const c = L.cum; let i = 0, j = c.length - 1; s = clamp(s, 0, L.len); while (j - i > 1) { const m = i + j >> 1; if (c[m] <= s) i = m; else j = m; } const k = (s - c[i]) / (c[i + 1] - c[i] || 1), d = V.norm(V.lerp(L.pts[i], L.pts[i + 1], k)); return { d, f: V.tangent(V.sub(L.pts[i + 1], L.pts[i]), d) }; }
    // лодки ходят кругами в ближайшей бухте
    water() {
      const e = this.n.era, h = d => this.env.height(d), R = this.R, lanes = this.lines.filter(L => L.sea).flatMap(L => L.d.filter((d, i) => i % 3 === 0)), big = lanes.length > 0;
      this.towns.forEach((t, i) => { const r = new Rng(hash(t.seed, 31)); t.shore = null; for (let k = 0; k < 16 && !t.shore; k++) { const a = k / 16 * TAU + 0.2; for (let l = t.T + 4; l < 62; l += 1) if (h(t.at(Math.sin(a) * l, Math.cos(a) * l)) < 0.1) { if (l > t.T + 5 && l < 60) t.shore = { x: Math.sin(a) * (l - 1.2), z: Math.cos(a) * (l - 1.2), fx: Math.sin(a), fz: Math.cos(a), l }; break; } }
        for (let k = 0, c = 0; k < 160 && c < (t.kind ? t.kind === 'port' ? 1 : 0 : 2); k++) { const a = r.next() * TAU, l = r.range(t.T + 12, 95), x = Math.sin(a) * l, z = Math.cos(a) * l, kind = (big ? [['canoe', 'canoe'], ['sail', 'canoe'], ['sail', 'canoe'], ['motor', 'sail']] : [['canoe', 'canoe'], ['sail', 'canoe'], ['steamer', 'sail'], ['freighter', 'motor']])[e][c], rad = r.range(k < 90 ? 5 : 3.5, 11) + (kind === 'freighter' || kind === 'steamer' ? 1 : 0);
          let ok = h(t.at(x, z)) < -0.9 && !this.boats.some(b => { const d = V.dist(b.t.at(b.x, b.z), t.at(x, z)) * R; return Math.max(d - b.rad - rad, Math.abs(b.rad - rad) - d) < (WHEELS[b.k].l + WHEELS[kind].l) / 2 + 0.5; }); /* круги лодок не пересекаются */ if (ok && big) { const m = t.at(x, z); ok = !lanes.some(d => { const l = V.dist(d, m) * R; return Math.abs(l - rad) < 7; }); } for (let q = 0; ok && q < 12; q++) ok = h(t.at(x + Math.sin(q * TAU / 12) * rad, z + Math.cos(q * TAU / 12) * rad)) < -0.8; if (!ok) continue; c++; this.boats.push({ k: kind, t, x, z, rad, a: r.next() * TAU, way: r.next() < 0.5 ? 1 : -1, v: { canoe: 0.8, sail: 1, steamer: 1.4, freighter: 1.1, motor: 2.6 }[kind], tint: this.pal.flag, q: hash(t.seed, 40 + c), kind: r.int(4) }); } });
    }

    // --- ход жизни. eye — откуда смотрят (направление от центра планеты), alt — высота камеры
    update(dt, t, sun, eye, alt) {
      if (!this.ready) return; this.t = t; this.sun = sun; const F = this.fauna, R = this.R; if (F) F.folk.length = 0; dt = Math.min(dt, 0.1);
      const wide = alt < 160; if (wide) { this.drive(dt, eye); for (const b of this.boats) if (b.rad) { b.a += b.way * b.v / b.rad * dt; } for (const q of this.trains) this.rail(q, dt); this.sail(t); }
      for (const T of this.towns) { const d = V.dist(T.c, eye) * R, on = alt < 75 && d < T.T + (T.kind ? 52 : 74); if (!on) { T.awake = false; continue; } T.day = T.hour(sun); T.budget = 2; T.light = smooth(-0.12, 0.12, V.dot(T.c, sun)); if (!T.awake) this.wake(T); this.live(T, dt); }
    }
    // Город просыпается, когда к нему подлетают: все уже при деле, как если бы жили здесь всегда
    wake(T) {
      T.awake = true; T.trips = []; T.shots = []; T.tripT = 0; for (const s of T.spots) s.by = null; T.budget = 0; for (const a of T.agents) { Object.assign(a, { plan: [], path: null, to: null, trip: null, talk: null, hide: false, carry: null, act: 'idle', until: 0, spot: null, flee: 0, hit: null, dead: 0, ride: null, wait: false }); this.decide(T, a); const p = a.plan[0]; if (p) { a.x = p.x; a.z = p.z; this.begin(T, a, p); a.until = this.t + (a.until - this.t) * hash01(a.q, Math.floor(this.t)); } }
      for (let i = 0; i < 3; i++) this.muster(T, true); for (const a of T.agents) if (hash01(a.q, 71 + Math.floor(this.t)) < 0.4 && !a.trip && !a.hide) a.until = 0; for (const a of T.agents) a.dir = T.at(a.x, a.z);
    }
    live(T, dt) {
      const F = this.fauna, t = this.t; this.watch(T); T.tripT -= dt; if (T.tripT <= 0) { T.tripT = 7; this.muster(T, false); } for (const q of T.trips) q.update(dt); T.trips = T.trips.filter(q => !q.over);
      for (const a of T.agents) {
        a.cool -= dt; a.throwT = Math.max(0, (a.throwT || 0) - dt); const r = Math.hypot(a.x, a.z), out = r > T.T + 1; a.safe = !out || a.hide || !!a.ride;
        if (a.hit) { if (!a.dead0) { a.dead0 = t; a.hurt = t + 2.5; a.flee = t + 14; } a.hit = null; } if (a.dead0 && t > a.hurt) a.dead0 = 0;
        const danger = out && F && !a.hide && !a.ride && this.danger(a); if (danger) this.brave(T, a, danger);
        if (a.dead0) { a.act = 'hurt'; a.v = 0; } else if (a.flee > t && out) { a.act = 'flee'; this.runHome(T, a); this.step1(T, a, dt); } else if (a.trip) this.step1(T, a, dt); else if (a.talk) this.chat(T, a, dt); else { if (a.flee) { a.flee = 0; a.plan = []; a.path = null; a.until = 0; } this.day(T, a, dt); }
        if (!a.hide && !a.ride) this.aside(T, a, dt); this.body(T, a, dt); if (F && out && !a.hide && !a.ride) F.folk.push(a);
      }
      for (const q of T.trips) if (q.car && q.car.v > 0.3 && F) F.folk.push({ dir: q.car.dir, run: 1, v: q.car.v, safe: true, calm: false });
      for (const s of T.shots) { s.p += dt / s.dur; if (s.p >= 1 && !s.done) { s.done = true; if (s.hit) s.hit(); } } T.shots = T.shots.filter(s => s.p < 1);
    }
    danger(a) { let b = null, bd = 8; for (const q of this.fauna.animals) if (q.s.pred && q.hp > 0 && q.state !== 'eat' && q.state !== 'scared' && q.state !== 'rest') { const d = V.dist(q.dir, a.dir) * this.R * (q.target === a ? 0.6 : 1); if (d < bd) { bd = d; b = q; } } return b; }
    // хищник рядом: вооружённые отгоняют, остальные бегут в город
    brave(T, a, q) {
      const armed = a.role === 'hunter' || a.role === 'guard' || a.role === 'shepherd' || a.role === 'ranger', d = V.dist(q.dir, a.dir) * this.R; if (!armed) { a.flee = this.t + 5; return; }
      if (d < 5.5 && a.cool <= 0) { a.cool = 2.5; a.act = 'drive'; a.hold = this.t + 1.6; const p = T.loc(q.dir); a.look = p; if (a.role === 'hunter' && T.era < 3) this.fauna.strike(q, 0.34, a); else { q.state = 'scared'; q.threat = a.dir; q.timer = 8; q.target = null; } q.stam = Math.min(q.stam, 0.6); }
    }
    runHome(T, a) { if (a.homing !== T.i || !a.path) { a.path = null; a.to = null; let b = T.gates[0], bd = 1e9; for (const g of T.gates) { const d = Math.hypot(g[0] - a.x, g[1] - a.z); if (d < bd) { bd = d; b = g; } } a.path = [[b[0], b[1]], [b[0] * 0.8, b[1] * 0.8]]; a.to = b; a.homing = T.i; a.trip = null; this.free(a); a.carry = null; } a.sp = a.kid ? 1.3 : 1.55; }
    free(a) { if (a.spot) { a.spot.by = null; a.spot = null; } }

    // обычный день: один шаг плана за другим
    day(T, a, dt) {
      const t = this.t; if (a.hold > t) { a.v = 0; return; } if (a.path) { this.step1(T, a, dt); if (!a.path && a.plan[0]) this.begin(T, a, a.plan[0]); else if (a.path && !a.kid) this.greet(T, a); return; }
      if (a.until > t) { this.during(T, a, dt); return; } if (a.act !== 'walk') { this.free(a); a.hide = false; if (a.started) { a.plan.shift(); a.started = false; } }
      if (!a.plan.length) this.decide(T, a); const p = a.plan[0]; if (!p) { a.act = 'idle'; a.until = t + 2; return; }
      if (p.spot) { if (p.spot.by && p.spot.by !== a) { a.plan = []; a.act = 'idle'; a.until = t + 0.6; return; } p.spot.by = a; a.spot = p.spot; } const ok = T.send(a, p.x, p.z, p.sp); if (ok) { a.act = 'walk'; a.carry = p.carry || null; a.by = p.by || null; } else if (ok === null) { this.free(a); a.plan = []; a.act = 'idle'; a.until = t + 1.5; }
    }
    begin(T, a, p) { a.act = p.act; a.started = true; a.until = this.t + p.dur; a.path = null; a.to = null; a.hide = p.act === 'inside' || p.act === 'sleep'; a.carry = null; a.by = null; if (p.spot) { p.spot.by = a; a.spot = p.spot; a.look = [a.x + p.fx, a.z + p.fz]; a.x = p.x; a.z = p.z; } else a.look = p.fx === undefined ? null : [a.x + p.fx, a.z + p.fz]; if (p.done) p.done(); }
    during(T, a, dt) {
      a.v = 0; if (a.act === 'train') { const q = this.trains.find(k => k.at === T && k.stop > 0 && k.stop < 7); if (q) { a.hide = true; a.act = 'inside'; a.until = this.t + 26 + (a.q % 17); } } else if ((a.act === 'fly' || a.act === 'ferry') && T.call > 3) { a.hide = true; a.act = 'inside'; a.until = this.t + 30 + (a.q % 23); }
      if (a.act === 'ball' && a.mate && a.cool <= 0 && !T.shots.some(s => s.pair === a.pair)) { const b = a.mate; if (b.act === 'ball' && b.mate === a && !b.path) { a.throwT = 0.4; a.cool = 1.6; b.cool = 1.3; T.shots.push({ k: 'ball', pair: a.pair, a: [a.x, a.z, 0.3], b: [b.x, b.z, 0.3], arc: 0.9, p: 0, dur: 0.95 }); } }
      if (a.kid && a.act === 'tag') a.until = 0; if (a.act === 'patrol') a.until = 0;
    }
    // встретились знакомые — поболтают
    greet(T, a) {
      if (this.t - a.talkT < 45 || a.carry === 'log' || a.sp > 0.9) return; const h = T.day; if (h < 0.26 || h > 0.9) return;
      for (const b of T.agents) { if (b === a || b.trip || b.talk || b.hide || !b.path || b.kid || this.t - b.talkT < 30 || b.sp > 0.9) continue; const d = Math.hypot(a.x - b.x, a.z - b.z); if (d > 0.9 || d < 0.25 || T.get(a.x, a.z) === ROAD && T.era > 1 || T.get(b.x, b.z) === ROAD && T.era > 1) continue; a.talkT = b.talkT = this.t; if (hash01(a.q ^ b.q, Math.floor(this.t)) > 0.6) return; const till = this.t + 5 + hash01(a.q, Math.floor(this.t)) * 8; a.talk = { b, till }; b.talk = { b: a, till }; return; }
    }
    chat(T, a) { const c = a.talk; a.v = 0; a.act = 'talk'; a.speak = Math.floor(this.t / 2.1 + (a.id < c.b.id ? 1 : 0)) % 2 === 0; a.look = [c.b.x, c.b.z]; if (this.t > c.till || c.b.talk === null) { a.talk = null; a.act = 'walk'; a.look = null; } }

    // чем заняться дальше
    decide(T, a) {
      const t = this.t, e = T.era, r = new Rng(hash(a.q, Math.floor(t * 3))), h = ((T.day + a.shift) % 1 + 1) % 1, late = [0.85, 0.83, 0.86, 0.89][e] - (a.kid ? 0.05 : 0) - (a.home ? Math.min(0.1, Math.hypot(a.x - a.home.door[0], a.z - a.home.door[1]) * 0.0036) : 0) /* кто далеко, раньше идёт домой */, spot = (acts, n) => { for (const k of acts) { const l = T.spots.filter(s => s.act === k && !s.by); if (l.length) { l.sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z)); return l[r.int(Math.min(l.length, n || 5))]; } } return null; };
      const go = (s, dur, o) => a.plan.push({ x: s.x, z: s.z, fx: s.fx, fz: s.fz, act: s.act, dur, spot: s, ...o }), shuffle = l => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = r.int(i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; };
      const enter = (b, dur, act) => a.plan.push({ x: b.door[0], z: b.door[1], act: act || 'inside', dur }), indoor = k => { const l = T.b.filter(b => INDOOR[k][b.k]); if (!l.length) return null; return l[r.int(l.length)]; }, stroll = (dur, act, sp) => { const l = this.anywhere(T, r); if (l) a.plan.push({ x: l[0], z: l[1], act: act || 'idle', dur, sp }); };
      a.plan = []; const night = h < 0.25 || h > late;
      if (night) { if (a.role === 'guard' && a.id % 2 === 0) return stroll(0.5, 'patrol'); if (e === 3 && a.role === 'worker' && a.id % 4 === 0 && h > 0.5) return stroll(3, 'idle'); enter(a.home, clamp(((0.27 + a.shift * 2 - h + 1) % 1) * TAU / 0.018, 8, 60), 'sleep'); a.plan[0].sp = a.kid ? 1 : 1.05; return; }
      if (a.kid) { const k = r.next(); if (e === 3 && k < 0.3) { const s = spot(['swing'], 2); if (s) return go(s, r.range(9, 16)); } if (k < 0.55) { const b = T.agents.find(q => q.kid && q !== a && !q.trip && !q.hide && !(q.plan[0] && q.plan[0].act === 'ball')); const p = b && this.anywhere(T, r, true); if (p) { const dx = p[0] + 1.5, z = p[1]; if (T.get(dx, z) !== WALL && T.get(dx, z) !== ROAD) { a.pair = b.pair = hash(a.q, Math.floor(t)); a.mate = b; b.mate = a; const d = r.range(14, 24); a.plan.push({ x: p[0], z, fx: 1, fz: 0, act: 'ball', dur: d, sp: 1.1 }); if (!b.spot) { b.path = null; b.until = 0; b.started = false; b.act = 'idle'; b.plan = [{ x: dx, z, fx: -1, fz: 0, act: 'ball', dur: d, sp: 1.1 }]; } return; } } } for (let i = 0; i < 3; i++) stroll(0.3, 'tag', 1.25); return; }
      if (h < 0.32) { const s = spot([['cook', 'warm'], ['draw', 'buy'], ['bench', 'look'], ['cup', 'bench']][e].concat('bench')); if (s && r.next() < 0.7) return go(s, r.range(6, 13)); return stroll(3); }
      const work = h < 0.5 || h > 0.56 && h < 0.72;
      if (work) {
        if (a.role === 'guard') { const s = spot(['guard'], 2); if (s && r.next() < 0.6) return go(s, r.range(20, 34)); return stroll(4, 'idle'); } if (e > 1 && a.role === 'worker' && a.id % 7 === 0) { for (let i = 0; i < 3; i++) stroll(r.range(6, 10), 'sweep'); return; } if (e === 3 && a.role === 'tourist' && a.id % 3 === 0) { for (let i = 0; i < 3; i++) stroll(0.4, 'idle', 1.15); a.plan.forEach(p => { p.by = 'jog'; }); return; }
        for (const k of shuffle(DUTY[a.role])) { if (k === 'in') { const b = indoor('work'); if (b) return enter(b, r.range(14, 30)); continue; } const s = spot([k]); if (!s) continue; go(s, r.range(12, 24));
          // готовое отнести: сырьё, товар, воду
          if (!['noble', 'tourist', 'scholar'].includes(a.role) && r.next() < 0.5) { const what = { hoe: 'sack', pick: 'basket', hay: 'sack', chop: 'log', load: 'sack', draw: 'bucket', forge: 'hammer', dry: 'basket', pot: 'basket', shovel: 'sack', build: 'log', scrape: 'sack' }[k], l = T.b.filter(b => ['long', 'stall', 'barn', 'tavern', 'smithy', 'mill', 'factory', 'shop', 'mall', 'cafe', 'hut', 'tipi'].includes(b.k) && b !== s.b), b = l.length && l[r.int(l.length)]; if (what && b) a.plan.push({ x: b.door[0], z: b.door[1], act: 'load', fx: b.x - b.door[0], fz: b.z - b.door[1], dur: 3, carry: what }); } return; }
        return stroll(4);
      }
      if (h < 0.56) { const s = spot([['cook', 'warm'], ['buy', 'bench'], ['bench', 'buy'], ['cup', 'bench']][e], 6), b = indoor('rest'); if (s && r.next() < 0.6) return go(s, r.range(9, 15)); if (b) return enter(b, r.range(9, 16)); return stroll(4); }
      for (const k of shuffle(FUN[e])) { if (k === 'in') { const b = indoor('rest'); if (b) return enter(b, r.range(12, 24)); continue; } if (e === 0 && (k === 'dance' || k === 'drum') && T.light > 0.75) continue; const s = spot([k], 7); if (s) return go(s, r.range(12, 24)); } stroll(4);
    }
    anywhere(T, r, park) { for (let i = 0; i < 24; i++) { const a = r.next() * TAU, l = Math.sqrt(r.next()) * T.T * (park ? 0.5 : 0.9), x = Math.sin(a) * l, z = Math.cos(a) * l, o = T.get(x, z); if (o === WALK || i > 10 && (o === FREE || o === KEEP)) return [x, z]; } return null; }

    // стволы и камни рядом; список обновляется несколько раз в секунду, а не каждый кадр
    trees(T, a, rad) { if (!this.env.trunks) return []; if (!(a.treeT > this.t)) { a.treeT = this.t + 0.3 + (a.q % 7) * 0.02; a.trees = this.env.trunks(T.at(a.x, a.z), rad).map(k => { const p = T.loc(k.dir); return [p[0], p[1], k.r]; }); if (a.k === 'jeep') a.trees.push(...KS.Traffic.posts(T).filter(p => Math.hypot(p[0] - a.x, p[1] - a.z) < rad + p[2])); } return a.trees; } // джипу мешают ещё и дома на окраине
    // не дать пройти сквозь ствол: сдвинуть к его краю; вернуть, куда при этом ведёт обход
    clearOf(T, a, rad, room, ux, uz) { let k = null; for (const q of this.trees(T, a, rad)) { const x = a.x - q[0], z = a.z - q[1], l = Math.hypot(x, z) || 1e-3, m = q[2] + room; if (l < m) { a.x = q[0] + x / l * m; a.z = q[1] + z / l * m; } if (l < m + 0.5 && x * ux + z * uz < 0) { const s = z * ux - x * uz > 0 ? 1 : -1; k = [z / l * s, -x / l * s]; } } return k; }
    // --- шаг по пути
    step1(T, a, dt) {
      if (a.hold > this.t) { a.v = lerp(a.v, 0, Math.min(1, dt * 8)); return; } if (!a.path) { if (a.v > 0.1) { const s = a.v * dt, x = a.x + Math.sin(a.h) * s, z = a.z + Math.cos(a.h) * s, o = T.get(x, z); a.v *= Math.exp(-dt * 9); if (o !== WALL && o >= 0) { a.x = x; a.z = z; } } else a.v = 0; return; } /* с бега не встают как вкопанные */ let p = a.path[0], dx = p[0] - a.x, dz = p[1] - a.z, l = Math.hypot(dx, dz); const last = a.path.length === 1;
      if (l < (last ? 0.07 : 0.22)) { a.path.shift(); if (!a.path.length) { a.path = null; a.v = 0; return; } p = a.path[0]; dx = p[0] - a.x; dz = p[1] - a.z; l = Math.hypot(dx, dz) || 1; }
      let ux = dx / l, uz = dz / l; const r = Math.hypot(a.x, a.z), wild = r > T.T + 5; if (wild) { const dry = (x, z) => this.env.height(T.at(a.x + x * 0.9, a.z + z * 0.9)) > 0.1; if (!dry(ux, uz)) { let ok = false; for (const k of a.turn < 0 ? [-0.7, 0.7, -1.4, 1.4, -2.2, 2.2] : [0.7, -0.7, 1.4, -1.4, 2.2, -2.2]) { const c = Math.cos(k), s = Math.sin(k), x = ux * c + uz * s, z = uz * c - ux * s; if (dry(x, z)) { ux = x; uz = z; a.turn = k; ok = true; break; } } a.stuck += dt * (ok ? 1 : 3); if (a.stuck > 9) { a.path = null; a.lost = true; return; } } }
      if (r > T.T + 1.5) { const k = this.clearOf(T, a, 1.8, 0.16, ux, uz); if (k) { ux = ux * 0.25 + k[0]; uz = uz * 0.25 + k[1]; const q = Math.hypot(ux, uz) || 1; ux /= q; uz /= q; } } // в лесу обходят стволы и камни
      // разойтись со встречными
      for (const b of T.agents) if (b !== a && !b.hide && !b.ride) { const x = a.x - b.x, z = a.z - b.z, q = x * x + z * z; if (q < 0.07 && q > 1e-6) { const k = (0.27 - Math.sqrt(q)) * 5; ux += (x / Math.sqrt(q) + uz * 0.6) * k; uz += (z / Math.sqrt(q) - ux * 0.6) * k; } }
      const way = this.heed(T, a, ux, uz, dt); if (way === 0) { a.v = lerp(a.v, 0, Math.min(1, dt * 10)); return; } if (way) [ux, uz] = way; // машину пропускают, стоящую обходят сзади
      const w = Math.atan2(ux, uz), dh = wrap(w - a.h); a.h += clamp(dh, -dt * 6, dt * 6); const sp = a.sp * (Math.abs(dh) > 1.2 ? 0.3 : 1) * (last && l < 0.4 ? 0.6 : 1); a.v = lerp(a.v, sp, 1 - Math.exp(-dt * 5)); const st = Math.min(a.v * dt, l); a.x += (Math.abs(dh) < 0.6 ? ux : Math.sin(a.h)) * st; a.z += (Math.abs(dh) < 0.6 ? uz : Math.cos(a.h)) * st;
    }
    // тело: поворот, шаг, руки
    body(T, a, dt) {
      const A = ACT[a.act] || ACT.idle, t = this.t + a.q % 53, k = 1 - Math.exp(-dt * 6), still = !a.path || a.v < 0.02; a.dir = T.at(a.x, a.z);
      if (still && a.look) { const w = Math.atan2(a.look[0] - a.x, a.look[1] - a.z); a.h += clamp(wrap(w - a.h), -dt * 5, dt * 5); } if (A.dance && still) a.h += Math.sin(t * 2.5) * dt * 2.2;
      // ноги идут за телом: шаг считается по тому, куда житель сдвинулся на самом деле
      const c = Math.cos(a.h), s = Math.sin(a.h), q = 1 / (dt * UM * a.size), dx = (a.x - (a.ox === undefined ? a.x : a.ox)) * q, dz = (a.z - (a.oz === undefined ? a.z : a.oz)) * q, far = dx * dx + dz * dz > 400 || a.ride; C.trot(a, this.sk || (this.sk = C.skeleton(C.folk(this.n.seed, this.n.body))), far ? 0 : dz * s - dx * c, far ? 0 : dx * s + dz * c, dt, a.oh === undefined ? 0 : -wrap(a.h - a.oh) / dt); a.ox = a.x; a.oz = a.z; a.oh = a.h; if (A.dance && still) { a.gait = Math.max(a.gait, 0.55); a.phase = (a.phase + 1.1 * dt) % 1000; }
      const mv = !still && a.act === 'walk'; let arm = null; if (a.carry) arm = { log: [1.5, 1.5], sack: [1.55, 1.55], meat: [1.4, 1.4], basket: [0.4, 0], bucket: [0.12, 0], hammer: [0.3, 0] }[a.carry] || [1.2, 0]; else if (A.arm && !(mv && !A.keep)) arm = A.arm(t, a);
      a.armK = lerp(a.armK, arm ? 1 : 0, k); if (arm) for (let i = 0; i < 2; i++) a.arm[i] = lerp(a.arm[i], arm[i], 1 - Math.exp(-dt * 14)); const pose = still || a.trip; a.sit = lerp(a.sit, pose ? A.sit || 0 : 0, k * 0.7); a.graze = lerp(a.graze, pose ? A.graze || 0 : 0, k * 0.7); a.yaw = lerp(a.yaw, (A.look || 0.25) * Math.sin(t * 0.5) * (still ? 1 : 0.3), k * 0.4); a.bite = a.act === 'talk' && a.speak ? Math.max(0, Math.sin(t * 9)) * 0.25 : 0;
      a.tool = a.carry || (mv ? a.by === 'jog' ? null : a.role === 'guard' && T.era < 3 ? ['spear', 'halberd', 'rifle'][T.era] : null : Array.isArray(A.tool) ? A.tool[T.era] : A.tool || null); a.swing = A.swing && still ? Math.sin(t * 2.4) * 0.35 : 0;
    }
    label(a) { const e = a.town.era, A = ACT[a.act] || ACT.idle; let s = Array.isArray(A.say) ? A.say[e] : A.say; if (a.act === 'walk') { if (a.carry) s = { log: 'несёт бревно', sack: 'несёт мешок', basket: 'несёт корзину', bucket: 'несёт воду', meat: 'несёт добычу', hammer: 'несёт инструмент' }[a.carry] || 'несёт груз'; else if (a.by === 'jog') s = 'бегает для здоровья'; else if (a.kid) s = a.sp > 1 ? 'носится по улицам' : 'идёт играть'; else if (a.plan[0]) s = { sleep: 'идёт домой', inside: 'идёт под крышу', warm: 'идёт к костру', buy: 'идёт на рынок', guard: 'идёт на пост', patrol: 'обходит улицы', train: 'спешит на поезд', bus: 'идёт на остановку', hoe: 'идёт в поле', cup: 'идёт в кафе', ferry: 'идёт на причал', angle: 'идёт рыбачить', fly: 'спешит на самолёт', pray: 'идёт молиться' }[a.plan[0].act] || 'идёт по делам'; } if (a.trip && a.path && a.act === 'trek') s = a.trip.label(a); return a.name + ': ' + s; }

    // --- походы к зверям и за околицу
    herd(T, max) { let b = null, bd = max || 62; if (this.fauna) for (const h of this.fauna.herds) if (!h.s.pred) { const d = V.dist(h.goal, T.c) * this.R; if (d < bd && this.fauna.animals.some(a => a.h === h && a.hp > 0)) { bd = d; b = h; } } return b; }
    muster(T, now) {
      const h = T.day, e = T.era; if (h < 0.29 || h > 0.71) return; const r = new Rng(hash(T.seed, Math.floor(this.t * 7) + T.trips.length)), idle = (roles, n) => { const l = T.agents.filter(a => roles.includes(a.role) && !a.trip && !a.talk && !a.dead0 && a.flee < this.t && (now || !a.hide || a.act === 'inside')); return l.length < 1 ? null : l.slice(0, n); }, has = k => T.trips.some(q => q.type === k), herd = this.herd(T); if (T.trips.length >= 4) return;
      if (T.kind && r.next() < 0.5) return; const L = [['hunt', ['hunter'], 3], ['tame', ['shaman', 'gatherer', 'kid'], 2], ['berries', ['gatherer'], 2], ['fish', ['crafter'], 1]]; const by = [L, [['tend', ['shepherd'], 2], ['hunt', ['hunter'], 2], ['fell', ['crafter'], 1], ['fish', ['trader'], 1], ['berries', ['farmer'], 1]], [['sketch', ['scholar'], 2], ['tend', ['farmer'], 1], ['hunt', ['hunter'], 2], ['fell', ['worker'], 2], ['fish', ['noble'], 1]], [['photo', ['tourist'], 4], ['heal', ['ranger'], 2], ['tame', ['kid', 'farmer'], 2], ['fish', ['trader'], 1]]][e];
      for (const [k, roles, n] of by) { if (k === 'photo' && (T.kind || !T.park)) continue; if (has(k) || T.done && T.done[k] > this.t) continue; if (['hunt', 'tame', 'tend', 'sketch', 'photo', 'heal'].includes(k) && !herd) continue; if (k === 'fish' && !T.shore) continue; const m = idle(roles, n); if (!m) continue; for (const a of m) { this.free(a); if (a.mate) { a.mate.mate = null; a.mate = null; } a.plan = []; a.started = false; a.path = null; a.to = null; a.hide = false; a.until = 0; a.hold = 0; a.carry = null; } T.trips.push(new Trip(this, T, k, m, herd, now, r)); return; }
    }

    // --- машины
    rail(q, dt) { // поезд идёт по кольцу только вперёд: стоит у платформ и не догоняет соседа
      const L = q.L, ahead = s => ((s - q.s) % L.len + L.len) % L.len; if (q.stop > 0) { q.stop -= dt; q.v = 0; if (q.stop > 0) return; q.left = q.at; q.at = null; }
      let left = 1e9, to = null; for (const p of L.stops) { const d = ahead(p.s); if (p.t === q.left && (d < 0.5 || d > L.len - 0.5)) continue; if (d < left) { left = d; to = p; } } let want = Math.min(L.v, 0.25 + left * 0.55); for (const o of this.trains) if (o !== q && o.L === L) want = Math.min(want, Math.max(0, ahead(o.s) - 17) * 0.5);
      q.v = want < q.v ? want : Math.min(want, q.v + dt * (L.v > 5 ? 1.1 : 0.7)); const go = Math.min(q.v * dt, left); q.s = (q.s + go) % L.len; if (left - go < 0.02) { q.s = to.s; q.stop = 11; q.at = to.t; }
    }
  }

  // Поход: группа жителей выходит за околицу и имеет дело со зверями, лесом или рекой
  class Trip {
    constructor(civ, T, type, m, herd, now, r) {
      Object.assign(this, { civ, T, type, m, herd, state: 'go', t0: civ.t, r, over: false, target: null, time: 0, work: 0, n: 0, ang: r.next() * TAU }); for (const a of m) { a.trip = this; a.act = 'trek'; a.look = null; } if (herd && type === 'tend') herd.lead = null;
      if (type === 'photo') { const g = T.park; this.car = { k: 'jeep', x: g[0], z: g[1], h: Math.PI / 2, v: 0, q: hash(T.seed, 88), dir: T.c, tint: [1, 1, 1] }; this.car.home = [this.car.x, this.car.z]; }
      const p = this.meet(); if (now && p) { const k = 0.45 + r.next() * 0.5, l = Math.hypot(p[0], p[1]) || 1; m.forEach((a, i) => { const q = Math.max(T.T + 4, l * k); a.x = p[0] / l * q + (i % 2) * 0.5; a.z = p[1] / l * q + i * 0.3; a.path = null; }); if (this.car) { const q = Math.max(T.T + 4, l * k); this.car.x = p[0] / l * q; this.car.z = p[1] / l * q; for (const a of m) a.ride = this.car; } }
    }
    label(a) { return this.state === 'home' ? a.carry === 'meat' ? 'несёт добычу домой' : 'возвращается домой' : { hunt: 'идёт на охоту', tame: 'идёт к зверям', berries: 'идёт за ягодами', fish: 'идёт рыбачить', tend: 'гонит стадо', fell: 'идёт в лес', sketch: 'идёт изучать зверей', photo: 'идёт к зверям', heal: 'идёт осмотреть стадо', drive: 'спешит на помощь' }[this.type]; }
    mid() { const l = this.civ.fauna.animals.filter(a => a.h === this.herd && a.hp > 0); if (!l.length) return null; let s = [0, 0, 0]; for (const a of l) s = V.add(s, a.dir); return this.T.loc(V.norm(s)); }
    meet() { // куда идти
      const T = this.T; if (this.type === 'fish') return [T.shore.x, T.shore.z]; if (this.type === 'berries' || this.type === 'fell') { if (!this.wild) { for (let i = 0; i < 30 && !this.wild; i++) { const a = this.r.next() * TAU, l = T.half + this.r.range(2, 13), x = Math.sin(a) * l, z = Math.cos(a) * l; if (this.civ.env.height(T.at(x, z)) < 0.3) continue; if (this.type === 'fell' && this.civ.env.trunks) { const q = this.civ.env.trunks(T.at(x, z), 7).filter(k => k.r < 0.6)[0]; if (!q && i < 24) continue; if (q) { const p = T.loc(q.dir); this.tree = p; const w = Math.hypot(...p); this.wild = [p[0] - p[0] / w * (q.r + 0.42), p[1] - p[1] / w * (q.r + 0.42)]; continue; } } this.wild = [x, z]; } if (!this.wild) this.wild = [0, T.half + 3]; } return this.wild; }
      const c = this.mid(); if (!c) return null; const l = Math.hypot(...c) || 1, k = this.type === 'photo' ? 11 : 9; return l < k + T.T ? [c[0] / l * Math.max(T.T + 3, l - k), c[1] / l * Math.max(T.T + 3, l - k)] : [c[0] - c[0] / l * k, c[1] - c[1] / l * k];
    }
    home() { this.state = 'home'; this.time = 0; if (this.type === 'tend' && this.herd) this.herd.lead = null; for (const a of this.m) { a.act = 'trek'; a.look = null; a.path = null; a.to = null; a.calm = true; } }
    end() { this.over = true; const T = this.T; (T.done = T.done || {})[this.type] = this.civ.t + 25; for (const a of this.m) if (a.trip === this) { a.trip = null; a.ride = null; a.path = null; a.to = null; a.act = 'idle'; a.until = 0; a.plan = []; a.started = false; if (a.carry) { const b = T.b.find(q => ['fire', 'tavern', 'long', 'barn', 'factory', 'mall'].includes(q.k)); if (b) a.plan.push({ x: b.door[0], z: b.door[1], act: 'load', fx: b.x - b.door[0], fz: b.z - b.door[1], dur: 4, carry: a.carry }); } } }
    walk(a, p, sp, act) { a.act = act || 'trek'; a.look = null; const ok = this.T.send(a, p[0], p[1], sp); return ok; }
    near(a, p) { return Math.hypot(a.x - p[0], a.z - p[1]); }
    update(dt) {
      this.time += dt; const T = this.T, t = this.civ.t; this.m = this.m.filter(a => a.trip === this); if (!this.m.length) { this.over = true; if (this.herd) this.herd.lead = null; return; } if (this.m.some(a => a.lost)) { for (const a of this.m) a.lost = false; if (this.state !== 'home') return this.home(); }
      if (this.car) return this.byCar(dt); if (this.state === 'go') { const p = this.meet(); if (!p) return this.home(); let ok = true; this.m.forEach((a, i) => { const q = [p[0] + (i % 2 ? 0.6 : -0.6) * (i ? 1 : 0), p[1] + i * 0.45]; if (this.near(a, q) > 1.6) { ok = false; if (!a.path || !a.to || Math.hypot(a.to[0] - q[0], a.to[1] - q[1]) > 3) { a.to = null; a.aimT = t; this.walk(a, q, Math.hypot(a.x, a.z) > T.T ? 0.95 : 0.7); } } else { a.path = null; a.v = 0; } }); this.aim = p; if (ok) { this.state = 'do'; this.time = 0; } else if (this.time > 130) this.home(); return; }
      if (this.state === 'home') { let ok = true; for (const a of this.m) { const g = T.gates[a.id % T.gates.length]; if (Math.hypot(a.x, a.z) > T.T - 0.5) { ok = false; if (!a.path) this.walk(a, [g[0] * 0.75, g[1] * 0.75], a.carry ? 0.7 : 0.9); } } if (ok || this.time > 160) this.end(); return; }
      this[this.type](dt, t);
    }
    // --- охота: подкрасться, метнуть, догнать, разделать
    hunt(dt, t) {
      const T = this.T, F = this.civ.fauna, R = this.civ.R, range = [4.2, 7, 11, 11][T.era]; if (this.time > 85) return this.home(); let q = this.target; if (!q || q.hp <= 0 && q.eater !== this.m[0] && !this.m.includes(q.eater)) { q = null; let bd = 1e9; for (const a of F.animals) if (a.h === this.herd && a.hp > 0) { const d = V.dist(a.dir, this.m[0].dir); if (d < bd) { bd = d; q = a; } } this.target = q; if (!q) return this.home(); } const p = T.loc(q.dir);
      if (q.hp <= 0) { let on = 0; this.m.forEach((a, i) => { const w = [p[0] + Math.sin(i * 2.4) * 0.55, p[1] + Math.cos(i * 2.4) * 0.55]; if (this.near(a, w) > 0.25) this.walk(a, w, 1.1, 'chase'); else { a.path = null; a.act = 'butcher'; a.look = p; on++; } }); if (on) this.work += dt; if (this.work > 7) { this.m.forEach((a, i) => { a.carry = i < 2 ? 'meat' : null; }); q.timer = Math.min(q.timer, 2); this.home(); } return; }
      this.m.forEach((a, i) => { const d = this.near(a, p); a.calm = false; if (d > range) { const s = (i - (this.m.length - 1) / 2) * 1.5, l = d || 1, w = [p[0] - (p[1] - a.z) / l * s, p[1] + (p[0] - a.x) / l * s]; if (!a.path || t - (a.aimT || 0) > 0.7) { a.to = null; a.aimT = t; this.walk(a, w, q.hp < 1 ? 1.85 : d < range + 5 ? 0.6 : 0.9, q.hp < 1 ? 'chase' : d < range + 7 ? 'stalk' : 'trek'); } }
        else { a.path = null; a.look = p; if (a.act !== 'throw') { a.act = 'throw'; a.throwT = 0.7; a.shot = false; if (a.cool < 0.4) a.cool = 0.5 + i * 0.25; } if (a.cool <= 0) { a.cool = 2.6; a.throwT = 0.35; const e = T.era, hit = hash01(a.q, Math.floor(t * 9)) < [0.7, 0.65, 0.75, 0.75][e], w = [p[0] + (hit ? 0 : 0.7), p[1] + (hit ? 0 : 0.5)]; T.shots.push({ k: e === 0 ? 'spear' : e === 1 ? 'arrow' : 'shot', a: [a.x, a.z, 0.5], b: [w[0], w[1], hit ? 0.3 : 0.02], arc: e === 0 ? 0.55 : 0.25, p: 0, dur: e > 1 ? 0.18 : clamp(d / (e ? 14 : 9), 0.15, 0.7), hit: () => { if (hit) F.strike(q, [0.55, 0.45, 1, 1][e], a); else if (q.hp > 0) { q.state = 'flee'; q.timer = 4; q.threat = a.dir; q.h.alarm = 3; } } }); } } });
    }
    // --- подманить и накормить; в средневековье — подоить, в современности — полечить
    tame(dt, t, act) {
      const T = this.T, F = this.civ.fauna, a = this.m[0], R = this.civ.R; act = act || 'feed'; if (this.time > 95 || this.n >= 2) return this.home(); let q = this.target; if (!q || q.hp <= 0) { let bd = 1e9; q = null; for (const b of F.animals) if (b.h === this.herd && b.hp > 0 && b !== this.last) { const d = V.dist(b.dir, a.dir) * R - (act === 'heal' && b.hp < 1 ? 50 : 0); if (d < bd) { bd = d; q = b; } } if (!q) return this.home(); this.target = q; this.work = 0; }
      const p = T.loc(q.dir), d = this.near(a, p), reach = (q.s.st.length * q.size * 0.5 + 0.55) * UM + 0.12; for (const b of this.m) b.calm = true; if (d < 9) this.herd.trust = t + 2; // спокойных гостей стадо подпускает
      if (d > 3.4) { if (!a.path || t - (a.aimT || 0) > 1.2) { a.to = null; a.aimT = t; this.walk(a, p, d > 8 ? 0.9 : 0.5, 'trek'); } } else { a.path = null; a.look = p; if (q.state !== 'flee') { q.lure = { dir: a.dir, r: reach, till: t + 1.5 }; } if (d < reach + 0.12) { this.work += dt; a.act = this.work > 9 ? 'pat' : act; q.say = act === 'heal' ? 'терпит осмотр' : T.era === 1 ? 'даёт себя доить' : null; if (act === 'heal' && this.work > 7) q.hp = 1; if (this.work > 14) { q.lure = null; q.say = null; this.last = q; this.target = null; this.n++; } } else a.act = 'lure'; }
      this.m.slice(1).forEach((b, i) => { const w = [a.x + (a.x - p[0]) / (d || 1) * 1 + (i ? 0.7 : -0.5), a.z + (a.z - p[1]) / (d || 1) * 1 + 0.4]; if (this.near(b, w) > 0.7) { if (!b.path || t - (b.aimT || 0) > 1) { b.to = null; b.aimT = t; this.walk(b, w, 0.8); } } else if (!b.path || this.near(b, w) < 0.3) { b.path = null; b.act = 'watch'; b.look = p; } });
    }
    heal(dt, t) { this.tame(dt, t, 'heal'); }
    // --- смотреть и рисовать, фотографировать
    sketch(dt, t, act) {
      const c = this.mid(); if (!c || this.time > 75) return this.home(); act = act || 'sketch'; this.m.forEach((a, i) => { a.calm = true; const g = this.ang + i * 0.5 + this.n * 0.8, L = Math.hypot(...c), w = [c[0] + Math.sin(g) * 6, c[1] + Math.cos(g) * 6]; if (Math.hypot(...w) < this.T.T + 2 || this.civ.env.height(this.T.at(...w)) < 0.2) { w[0] = c[0] - c[0] / L * 6 + i * 0.8; w[1] = c[1] - c[1] / L * 6 + i * 0.5; } if (this.near(a, w) > 1.8) { if (!a.path || t - (a.aimT || 0) > 2.5) { a.to = null; a.aimT = t; this.walk(a, w, 0.6); } } else { a.path = null; a.look = c; a.act = i % 2 && Math.floor(t / 6 + i) % 2 ? 'watch' : act; if (act === 'photo' && a.act === 'photo' && a.cool <= 0) { a.cool = 3 + (a.q % 5); a.flashT = t; } } }); if (Math.floor(this.time / 22) > this.n) this.n++;
    }
    photo(dt, t) { this.sketch(dt, t, 'photo'); }
    // --- пастух: ведёт стадо на луг, вечером пригоняет к околице
    tend(dt, t) {
      const T = this.T, h = this.herd, c = this.mid(), D = T.day; if (!c) return this.home(); const l = Math.hypot(...c) || 1, k = Math.floor(t / 40), r = new Rng(hash(T.seed, k)); if (D > 0.76 || D < 0.27) { h.lead = T.at(c[0] / l * (T.T + 9), c[1] / l * (T.T + 9)); if (l < T.T + 13 || D < 0.27) { this.home(); h.lead = null; return; } } else if (k !== this.k) { this.k = k; const b = T.loc(h.home); for (let i = 0; i < 8; i++) { const p = [b[0] + r.range(-11, 11), b[1] + r.range(-11, 11)]; if (Math.hypot(...p) > T.T + 9 && this.civ.env.height(T.at(...p)) > 0.4) { h.lead = T.at(...p); break; } } }
      if (h.lead) h.goal = h.lead; const g = T.loc(h.goal), gx = c[0] - g[0], gz = c[1] - g[1], gl = Math.hypot(gx, gz) || 1;
      this.m.forEach((a, i) => { a.calm = true; if (i === 0 && this.milk) return; const s = i ? 1 : -1, f = gl > 5 ? 4.6 : 5.2, w = [c[0] + gx / gl * f - gz / gl * s * 1.8, c[1] + gz / gl * f + gx / gl * s * 1.8]; if (this.near(a, w) > (a.path ? 0.5 : 2.6)) { if (!a.path || t - (a.aimT || 0) > 2) { a.to = null; a.aimT = t; this.walk(a, w, gl > 5 ? 0.7 : 0.55, 'tend'); } } else { a.path = null; a.look = c; a.act = i % 2 === Math.floor(t / 15) % 2 ? 'rest' : 'tend'; } });
      if (!this.milk && Math.floor(this.time / 34) > this.n) { this.n++; this.milk = true; this.target = null; this.last = null; this.milkT = t; } if (this.milk) { const n = this.n, m = this.m, tm = this.time; this.m = [m[0]]; this.n = 0; this.time = 0; this.tame(dt, t); const done = this.n > 0 || this.state === 'home' || t - this.milkT > 32; this.m = m; this.n = n; this.time = tm; this.state = 'do'; if (done) { this.milk = false; if (this.target) { this.target.say = null; this.target.lure = null; } this.target = null; m[0].path = null; } }
    }
    berries(dt, t) { if (this.n > 3) { this.m.forEach(a => { a.carry = 'basket'; }); return this.home(); } this.m.forEach((a, i) => { const g = this.ang + this.n * 1.6 + i * 2, w = [this.wild[0] + Math.sin(g) * 1.8, this.wild[1] + Math.cos(g) * 1.8]; if (this.near(a, w) > 0.5) this.walk(a, w, 0.55); else { a.path = null; a.act = 'berries'; a.look = [a.x + Math.sin(g), a.z + Math.cos(g)]; } }); if (Math.floor(this.time / 9) > this.n) this.n++; }
    fell(dt, t) { const q = this.tree || [this.wild[0], this.wild[1] + 1]; if (this.time > 24) { this.m.forEach(a => { a.carry = 'log'; }); return this.home(); } this.m.forEach((a, i) => { const w = i ? [this.wild[0] + 0.7, this.wild[1] + 0.3] : this.wild; if (this.near(a, w) > 0.2) this.walk(a, w, 0.55); else { a.path = null; a.act = 'fell'; a.look = q; } }); }
    fish(dt, t) { const s = this.T.shore; if (this.time > 60) { this.m[0].carry = 'basket'; return this.home(); } this.m.forEach((a, i) => { const w = [s.x + s.fz * i * 0.8, s.z - s.fx * i * 0.8]; if (this.near(a, w) > 0.2) this.walk(a, w, 0.55); else { a.path = null; a.act = 'fish'; a.look = [a.x + s.fx, a.z + s.fz]; } }); }
    // --- сафари: подъехать, выйти, снимать, уехать
    byCar(dt) {
      const far = this.T.T + 7.5, route = p => { // окраина застроена, поэтому джип выезжает от ворот прямо и едет вокруг подальше
        const c = this.car, r = Math.hypot(c.x, c.z), turn = Math.abs(wrap(Math.atan2(p[0], p[1]) - Math.atan2(c.x, c.z))); if (turn * r < 1.6) return p; if (r < far - 0.9) return [c.x / r * far, c.z / r * far];
        const l = Math.hypot(...p), q = l < far ? [p[0] / l * far, p[1] / l * far] : p, w = this.T.round(c.x, c.z, q[0], q[1], 7.5)[0]; return w[0] === p[0] && w[1] === p[1] ? p : w; };
      const c = this.car, T = this.T, t = this.civ.t; c.dir = T.at(c.x, c.z); const steer = (p, stop) => { const dx = p[0] - c.x, dz = p[1] - c.z, l = Math.hypot(dx, dz); let w = Math.atan2(dx, dz); const dry = h => this.civ.env.height(T.at(c.x + Math.sin(h) * 2, c.z + Math.cos(h) * 2)) > 0.15; if (!dry(w)) w = [0.6, -0.6, 1.2, -1.2, 1.9, -1.9].map(k => w + k).find(dry) || w + 2.6; const k = this.civ.clearOf(T, c, 3.2, 0.62, Math.sin(w), Math.cos(w)); if (k) w = Math.atan2(Math.sin(w) * 0.3 + k[0], Math.cos(w) * 0.3 + k[1]); const dh = wrap(w - c.h); c.h += clamp(dh, -dt * 1.5, dt * 1.5) * Math.min(1, c.v); const want = l < stop ? 0 : Math.min(3.1, 0.5 + (l - stop) * 0.8) * (Math.abs(dh) > 1 ? 0.45 : 1); c.v = want < c.v ? Math.max(want, c.v - dt * 3) : Math.min(want, c.v + dt * 1.3); c.x += Math.sin(c.h) * c.v * dt; c.z += Math.cos(c.h) * c.v * dt; return l < stop + 0.2 && c.v < 0.1; };
      const seat = () => { let ok = true; this.m.forEach((a, i) => { if (a.ride) return; const w = [c.x + Math.cos(c.h) * (i % 2 ? 0.55 : -0.55), c.z - Math.sin(c.h) * (i % 2 ? 0.55 : -0.55)]; if (this.near(a, w) < 0.5) { a.ride = c; a.path = null; } else { ok = false; if (!a.path || t - (a.aimT || 0) > 4) { a.to = null; a.aimT = t; this.walk(a, w, 0.75); } } }); return ok; };
      for (const a of this.m) if (a.ride) { a.x = c.x; a.z = c.z; a.act = 'ride'; a.path = null; a.v = 0; a.look = null; a.h = c.h; }
      if (this.state === 'go') { if (!seat()) { if (this.time > 80) this.quit(); return; } const p = this.meet(), way = p && route(p); if (!p) { this.state = 'home'; return; } if (steer(way, way === p ? 1.5 : 0.5) && way === p) { this.state = 'do'; this.time = 0; this.n = 0; this.m.forEach((a, i) => { a.ride = null; a.x = c.x + Math.cos(c.h) * (i % 2 ? 0.6 : -0.6) + Math.sin(c.h) * (i > 1 ? -0.4 : 0.2); a.z = c.z - Math.sin(c.h) * (i % 2 ? 0.6 : -0.6) + Math.cos(c.h) * (i > 1 ? -0.4 : 0.2); }); } else if (this.time > 90) { this.state = 'home'; this.time = 0; } return; }
      if (this.state === 'do') { c.v = 0; this.photo(dt, t); return; }
      if (this.time > 150) return this.quit(); if (!seat()) { c.v = 0; return; } const w = route(c.home); if (steer(w, w === c.home ? 0.4 : 0.5) && w === c.home) this.quit();
    }
    quit() { for (const a of this.m) { if (a.ride) { a.ride = null; a.x = this.car.x + 0.6; a.z = this.car.z; } } this.T.parked = this.car; this.end(); }
  }

  KS.Civ = { Civ, Settlement, Trip, ACT, CAST, CREW, SPOT, HOME, FREE, ROAD, WALK, WALL, KEEP, DECK, PATH, LOOP, bulb, bulbAt };
})(typeof window !== 'undefined' ? window : globalThis);
