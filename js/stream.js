// Жизненный цикл: seed + дельта -> живая система -> дельта.
// В памяти всегда не больше одной системы и одной детальной планеты.
(function () {
  'use strict';
  const KS = window.KS, { U, D, G, V, R, C, F, clamp, det, hv } = KS;
  const LOW = 128, HIGH = 512;
  const size = n => n < 1024 ? n + ' Б' : n < 1048576 ? (n / 1024).toFixed(1) + ' КБ' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' МБ' : (n / 1073741824).toFixed(0) + ' ГБ';
  // Масштаб: 1 единица = 3,3 м. Радиус планеты 120–185 единиц, дерево ~4, человек ~0,5.
  const radius = U.worldR;

  // Детальная планета: рельеф, растения, предметы, звери
  class Planet {
    constructor(e, siteDir, designs) { this.e = e; this.R = radius(e.body); this.siteDir = siteDir; this.designs = designs; this.items = []; this.kinds = []; this.fauna = null; this.hi = null; this.map = null; this.face = 0; }
    climate() { return R.climate(this.e.body, this.e.live, this.e.lo.srf); }
    // высота твёрдой земли и уровень моря, в единицах от центра планеты
    ground(d) { const r = this.R; return r * (1 + R.sampleHeight(this.map, d) * R.AMP) + det([d[0] * r, d[1] * r, d[2] * r]); }
    sea() { const c = this.climate(); return c.uWet > 0.3 ? this.R * (1 + c.uSea * R.AMP) : 0; }
    height(d) { return this.ground(d) - Math.max(this.sea_, this.R * 0.965); }
    normal(d) { const e = 0.25 / this.R, a = V.anyTangent(d), b = V.cross(d, a), h = this.ground(d); return V.norm(V.sub(d, V.add(V.mul(a, (this.ground(V.norm(V.mad(d, a, e))) - h) / 0.25), V.mul(b, (this.ground(V.norm(V.mad(d, b, e))) - h) / 0.25)))); }

    // Живность пересобирается, только если изменился состав видов
    populate(t, onBite) {
      const s = this.e.live, key = s.life + ':' + s.kin; this.sea_ = this.sea(); if (key === this.faunaKey) return; this.faunaKey = key;
      const kin = s.kin ? this.designs[s.kin - 1] : null, list = [...F.species(this.e.body, s.life, kin), ...(this.e.body.order === 6 ? [] : F.extras(this.e.body, s.life))].filter(q => this.e.body.order !== 6 || kin && q.g.name === kin.name), old = this.kinds; /* в Лукоречье свои звери (js/peoples.js), чужие — только те, кого выпустил игрок */
      this.kinds = list.map(q => { const o = old.find(k => k.s.id === q.id && k.s.g.name === q.g.name); if (o) { q.st = o.s.st; o.s = q; return o; } return { s: q, hi: null, lo: null, sk: null }; });
      for (const k of old) if (!this.kinds.includes(k)) this.drop(k);
      if (s.life !== this.seaLife) this.settle(s.life);
      this.fauna = list.length ? new F.Fauna({ R: this.R, ground: d => this.ground(d), siteDir: this.siteDir, height: d => this.height(d), onBite, towns: this.civ && this.civ.cities.map(q => q.c), townR: this.civ && this.civ.n.size, town: this.civ && ((d, r) => !!this.civ.town(d, r || 0.6)), wood: d => this.trunks(d, 8, true).length, trunks: (d, r, b) => this.trunks(d, r, b), bare: this.civ && ((d, r) => this.civ.bare(d, r, r)), push: this.civ && ((d, r) => this.civ.push(d, r)) }, list, t) : null; if (this.civ) { this.civ.fauna = this.fauna; this.civ._b = undefined; }
      if (this.wild) { const W = this.wild; this.wild = null; W.free(); } if (this.fauna) { const W = this.wild = new KS.WildView(this, this.e.body.seed, this.e.lo.srf); W.birds = new KS.Flocks(this.e.body.seed, s.life, { R: this.R, ground: d => this.ground(d), sea: () => this.sea_, trees: (d, r) => this.trunks(d, r).filter(k => !k.rock), towns: () => this.civ.towns, roof: this.civ && this.solid && (d => this.civ.town(d, 0.4) ? this.solid.floor(d, this.ground(d) + 30, true, true) - this.ground(d) : 0) }, !!this.civ); }
    }
    // Море и небо: стаи и кораллы. Сами сетки строятся, только когда их впервые видно
    settle(life) {
      this.unsettle(); this.seaLife = life; const b = this.e.body, env = { R: this.R, ground: d => this.ground(d), sea: () => this.sea_, map: () => this.map, folk: !!this.e.lo.srf.nation, deep: b.order === 6 ? 4.6 : 0 };
      this.fish = new KS.O.Shoals(b.seed, life, env, false); this.birds = b.order === 6 ? null : new KS.O.Shoals(b.seed, life, env, true); /* там летают орлы */ this.reef = new KS.O.Reef(b.seed, this.e.lo.srf, env, life);
    }
    unsettle() { for (const k of ['fish', 'birds', 'reef']) if (this[k]) { this[k].free(); this[k] = null; } }
    drop(k) { if (k.hi) { k.hi.free(); k.lo.free(); } }
    // по одному виду за кадр, чтобы вход на планету не дёргался
    // Один шажок долгой работы: рощи, потом кожа зверей
    step() { return this.civ && this.civ.step() || this.hardStep() || this.grove && this.grove.step() || this.meshStep() || this.wild && this.wild.step() || this.folk && this.folk.step() || !!this.sea_ && (this.birds && this.birds.step() || this.fish && this.fish.step() || this.reef && this.reef.step()) || !!this.civ && this.civ.late(); }
    meshStep() {
      const k = this.kinds.find(q => !q.hi); if (!k) return false; if (!k.job) { k.job = C.meshSteps(k.s.g, 0.055); k.m = null; }
      const r = k.job.next(); if (!r.done) return true; if (!k.m) { k.m = r.value; k.job = C.meshSteps(k.s.g, 0.13); return true; }
      const m = k.m, l = r.value; k.job = k.m = null; k.sk = m.sk; k.hi = G.mesh(m.attrs, m.idx); k.lo = G.mesh(l.attrs, l.idx); return true;
    }

    // высота дерева и ветки, куда сядет птица, — по видам; рощи дорастают порциями
    crowns() { const K = this.grove ? this.grove.k : []; if (!this.tall || this.tallN !== K.length) { this.tall = []; this.tallN = K.length; for (const g of K) if (g.perch) this.tall[g.slot] = g; } return this.tall; }
    // Стволы и валуны рядом с точкой: та же формула, что в шейдере леса
    trunks(d, rad, bushes) {
      const s = this.e.live, c = this.climate(), out = [], seed = this.e.body.seed & 0xffff, lim = rad / this.R, tall = this.crowns(); if (!this.map.wet) return out;
      R.flora(this.e.lo.srf).forEach((fl, slot) => {
        const kind = fl.type; if (kind === 3 || kind === 1 && !bushes || kind < 2 && s.life < (fl.life || 0.05)) return; const n = fl.n, k7 = 7 / Math.sqrt(n);
        const y0 = d[1] - lim - k7, y1 = d[1] + lim + k7, i0 = clamp(Math.floor((1 - y1) * n / 2), 0, n), i1 = clamp(Math.ceil((1 - y0) * n / 2), 0, n);
        for (let id = i0; id < i1; id++) {
          if (kind === 2 && this.gone && this.gone.has(slot * 65536 + id)) continue; /* унёс луч */ const y = 1 - (id + 0.5) * 2 / n, a = (Math.imul(id, 2654435769 | 0) >>> 0) * 6.2831853 / 4294967296, q = Math.sqrt(Math.max(0, 1 - y * y)), x = Math.cos(a) * q, z = Math.sin(a) * q;
          if (Math.abs(x - d[0]) > lim + k7 || Math.abs(z - d[2]) > lim + k7) continue; const h = hv(id, seed + slot * 911), p = V.norm([x + (h[0] - 0.5) * k7, y + (h[1] - 0.5) * k7, z + (h[2] - 0.5) * k7]); if (V.dist(p, d) > lim || fl.where && !fl.where(p, h) || this.civ && this.civ.bare(p, kind === 2 ? R.hulk(fl, h) : 0, R.hulk(fl, h))) continue; // тот же вопрос, что у рощи: чего не нарисовано, то и не держит
          const alt = R.sampleHeight(this.map, p) - c.uSea; if (c.uWet > 0.5 && alt < 0.03 || kind < 2 && alt > 0.6) continue;
          if (kind < 2) { const z = KS.gn(p[0] * 5 + slot * 3.7, p[1] * 5 + slot * 3.7, p[2] * 5 + slot * 3.7); if (z < fl.lo || z > fl.hi) continue; if (s.life / 3 * 1.25 - 0.12 - (1 - KS.smooth(0.1, 0.75, R.sampleWet(this.map, p))) * 0.75 < 0.03 + h[0] * 0.25) continue; if (c.uTemp - Math.max(alt, 0) * 0.42 - Math.pow(Math.abs(p[1]), 2.5) * 0.3 < 0.2) continue; }
          let sc = KS.lerp(0.65, 1.4, h[1]) * fl.scale; if (kind === 2) sc *= h[0] * h[0] * 1.6 + 0.25; out.push({ dir: p, r: kind === 2 ? sc * 0.8 : sc * 0.12, sc, rot: h[2] * 6.283, rock: kind === 2, breed: kind === 2 ? KS.Mesh.breed(this.e.body.seed, h[2]) : undefined, bush: kind === 1, slot, id, top: tall[slot] && tall[slot].top, perch: tall[slot] && tall[slot].perch });
        }
      });
      if (this.moved) for (const e of this.moved) if (V.dist(e.dir, d) <= lim) out.push(e); // камни, которые принёс луч (js/beam.js)
      return out;
    }
    // Твёрдый мир планеты (js/solid.js): всё, что стоит у поселений, и ещё валуны, стволы, обелиски, кристаллы, оранжерея.
    // Предметы посажены той же формулой, что в шейдере (place), поэтому твёрдое совпадает с нарисованным
    harden() {
      const W = this.solid = new KS.Solid.World({ R: this.R, ground: d => this.ground(d), sea: () => this.sea_, map: () => this.map }), T = this.civ && this.civ.solid, R0 = this.R, SIZE = { crystal: 0.45, spire: 0.6, ember: 1.15 };
      if (T) { W.src.push((d, r, out, walk, fly) => { for (const f of T.src) if (!fly || !f.low) f(d, r, out, walk); }); W.road = T.road; } /* список поселений живой: перила и фонари дорог добавятся позже */ W.book.m.set('bole', new KS.Solid.Pole(11));
      const sit = (d, rot, s, lift) => { const a = V.norm(V.cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), b = V.cross(d, a), c = Math.cos(rot), q = Math.sin(rot); return [V.mul(d, Math.max(this.ground(d), lift ? 0 : this.sea_ || 0) + (lift || 0)), V.mad(V.mul(b, c), a, -q), d, s, false, V.mad(V.mul(a, c), b, q)]; };
      const near = []; // рощи рядом: пересчитываются, только когда отошли далеко
      const wood = (d, r) => { const life = Math.round(this.e.live.life * 4); let q = near.find(q => q.map === this.map && q.shift === this.shift && q.life === life && V.dist(q.c, d) * R0 + r + 2.8 < q.r); if (!q) { const w = Math.max(16, r + 7); near.unshift(q = { c: d, r: w, map: this.map, shift: this.shift, life, l: this.trunks(d, w) }); near.length = Math.min(near.length, 3); } return q.l; };
      const trees = (d, r, out, walk) => { for (const t of wood(d, r)) { if (walk && !t.rock || V.dist(t.dir, d) * R0 > (t.rock ? t.sc * 1.3 : t.r) + r) continue; const q = t.rock ? W.thing(t, 'rock' + (t.breed === undefined ? KS.Mesh.breeds(this.e.body.seed)[0] : t.breed), () => t.seat || sit(t.dir, t.rot, t.sc, -0.06)) : W.thing(t, 'bole', () => [V.mul(t.dir, this.ground(t.dir)), V.anyTangent(t.dir), t.dir, t.r]); if (q) out.push(q); } }; trees.low = true; W.src.push(trees);
      W.src.push((d, r, out) => { for (const it of this.items) { const s = SIZE[it.kind]; if (!s || V.dist(it.dir, d) * R0 > 1.6 * s * it.scale + r || this.alive && !this.alive(it)) continue; const t = W.thing(it, it.kind, () => sit(it.dir, it.rot, s * it.scale)); if (t) out.push(t); } if (this.e.live.post && V.dist(this.siteDir, d) * R0 < 7 + r) { const t = W.thing(W, 'post', () => sit(this.siteDir, 0.6, 1.1)); if (t) out.push(t); } });
      W.src.push((d, r, out) => { if (this.fauna) for (const n of this.fauna.nests) if (V.dist(n.dir, d) * R0 < n.r * 1.5 + r) { const t = W.thing(n, 'den-' + n.k, () => { const u = V.norm(V.lerp(n.dir, this.normal(n.dir), 0.7)); return [V.mul(n.dir, this.ground(n.dir)), V.tangent(V.add(V.mul(n.x, Math.sin(n.rot)), V.mul(n.z, Math.cos(n.rot))), u), u, n.r]; }); if (t) out.push(t); } });
      this.forms = this.shapes();
    }
    *shapes() { const M = KS.Mesh, K = this.solid.book, b = this.e.body; for (const [k, make] of [...M.breeds(b.seed).map(z => ['rock' + z, () => M.boulder(b.seed, this.e.lo.srf, z)]), ['crystal', M.crystal], ['spire', M.spire], ['ember', M.ember], ['post', () => M.post([1, 1, 1])], ...(b.order === undefined ? [...KS.Nests.DENS, 'lair'].map(k => ['den-' + k, () => KS.Nests.build(k, b.seed, this.e.lo.srf)]) : [])]) { yield; yield* K.add(k, make().p, {}); } K.done = true; }
    hardStep() { if (!this.forms) return false; if (this.forms.next().done) this.forms = null; return true; }
  }

  class Stream {
    constructor(store, designs) { this.store = store; this.designs = designs; this.sys = null; this.planet = null; this.log = []; }
    note(s) { this.log.unshift(s); this.log.length = Math.min(this.log.length, 5); }

    expandSystem(i, now) {
      if (this.sys) this.collapseSystem(now);
      const t0 = performance.now(), sys = U.system(i);
      this.sys = sys; this.store.visit(i); let found = 0;
      this.bodies = sys.bodies.map(body => {
        const d = this.store.get(body.key); if (d) found += d.length;
        return { body, live: D.decode(body, d, now), lo: new R.PlanetGfx(body, LOW) };
      });
      this.note(`▸ ${sys.name}: seed 4 Б + дельта ${found} Б → ${size(this.gfxBytes())} за ${(performance.now() - t0).toFixed(1)} мс`);
    }
    gfxBytes() { let n = 0; for (const e of this.bodies) n += e.lo.bytes; return n + (this.planet && this.planet.hi ? this.planet.hi.bytes : 0); }

    // Записать дельты, ничего не выгружая (для сохранения)
    commit(now) {
      if (!this.sys) return 0; let n = 0;
      for (const e of this.bodies) { D.advance(e.body, e.live, now); const d = D.encode(e.body, e.live); this.store.put(e.body.key, d); n += d ? d.length : 0; }
      return n;
    }
    collapseSystem(now) {
      if (!this.sys) return;
      if (this.planet) this.collapsePlanet();
      const before = this.gfxBytes(), kept = this.commit(now);
      for (const e of this.bodies) { e.lo.free(); if (e.ways) e.ways.free(); }
      this.note(`◂ ${this.sys.name}: ${size(before)} → ${kept ? kept + ' Б' : '0 Б, отличий нет'}`);
      this.sys = null; this.bodies = [];
    }

    expandPlanet(idx) {
      if (this.planet) this.collapsePlanet();
      const e = this.bodies[idx], b = e.body, srf = e.lo.srf, p = this.planet = new Planet(e, srf.siteDir, this.designs);
      while (!e.lo.ready) e.lo.bake();
      if (b.gas) return p;
      p.hi = new R.PlanetGfx(b, HIGH);
      p.map = e.lo.readHeights(); p.sea_ = p.sea();
      p.items = U.items(b); p.vents = U.vents(b);
      if (srf.nation) { p.civ = new KS.Civ.Civ(srf.nation, srf, { R: p.R, ground: d => p.ground(d), height: d => p.height(d), sea: () => p.sea_, map: () => p.map, trunks: (d, r) => p.trunks(d, r), keep: p.items.map(q => q.dir) }); p.folk = new KS.Folk(p.civ, p); }
      else if (srf.order) { p.civ = new KS.Orders.Order(b, srf, { R: p.R, ground: d => p.ground(d), height: d => p.height(d), sea: () => p.sea_, map: () => p.map, keep: p.items.map(q => q.dir) }); p.folk = new KS.OrderView(p.civ, p); } // мир одного из четырёх светочей
      const cr = U.CRYSTALS[b.crystal].col, P = R.Props, Mh = KS.Mesh;
      p.sights = new KS.Sights(b, srf, { R: p.R, height: d => p.height(d) }); p.items.push(...p.sights.items); p.alive = this.alive; p.harden(); const cnt = k => p.sights.items.filter(q => q.kind === k).length;
      p.props = { crystal: new P(Mh.crystal(), Math.max(1, b.deposits)), pod: new P(Mh.pod(), 6), post: new P(Mh.post(cr), 1) };
      if (cnt('spire')) p.props.spire = new P(Mh.spire(), cnt('spire')); if (cnt('ember') || p.sights.shard) p.props.ember = new P(Mh.ember(), Math.max(1, cnt('ember')));
      if (b.grain >= 0) p.props.grain = new P(Mh.grain(), 1);
      p.events = new KS.Events.Nature({ body: b, srf, R: p.R, height: d => p.height(d), ground: d => p.ground(d), live: () => e.live, fauna: () => p.fauna, civ: p.civ || null, trunks: (d, r) => p.trunks(d, r) }); if (p.civ) p.civ.nature = p.events; p.weather = new KS.Weather(p);
      p.grove = new R.Grove(b.seed, srf, p.R, p.civ && ((d, r, hard) => p.civ.bare(d, r, hard))); p.grove.seat(p.map);
      return p;
    }
    get gfx() { const p = this.planet; return p.hi && p.hi.ready ? p.hi : p.e.lo; }
    collapsePlanet() {
      const p = this.planet; if (!p) return;
      const d = D.encode(p.e.body, p.e.live);
      if (p.hi) this.note(`◂ ${p.e.body.name}: ${size(p.hi.bytes + p.map.bytes)} → ${d ? d.length + ' Б' : '0 Б, отличий нет'}`);
      if (p.hi) p.hi.free();
      if (p.props) for (const k in p.props) p.props[k].free();
      if (p.beam) p.beam.free(); if (p.weather) { p.weather.free(); R.storm(0); } if (p.grove) p.grove.free(); if (p.wild) p.wild.free(); if (p.folk) p.folk.free();
      p.kinds.forEach(k => p.drop(k)); p.unsettle();
      this.planet = null;
    }
    // Порция работы на кадр: сначала звери, затем рельеф, затем точная карта высот для ходьбы
    tick() {
      const p = this.planet;
      if (p && p.hi) {
        const end = performance.now() + 4; let busy = false; while (p.step()) { busy = true; if (performance.now() > end) return; } if (busy) return;
        if (!p.hi.ready) { p.hi.bake(); return; }
        if (p.face < 6) { if (!p.next) p.next = { n: HIGH, data: new Float32Array(HIGH * HIGH * 6), wet: new Uint8Array(HIGH * HIGH * 6), bytes: HIGH * HIGH * 30 }; if (!p.packed) { p.hi.packFace(p.face); p.packed = true; return; } p.packed = false; // видеокарта рисует грань в одном кадре, читаем её в следующем: так никто никого не ждёт
          p.hi.readHeights(p.next, p.face++, true); if (p.face === 6) { p.map = p.next; p.next = null; p.grove.seat(p.map); } return; }
        if (KS.Finish.pump(2)) return; // отделка моделей — когда земля уже готова
      }
      for (const e of this.bodies || []) if (!e.lo.ready) { for (let i = 0; i < 25; i++) e.lo.bake(); return; }
    }
  }
  // Сколько заняла бы галактика, если хранить планеты развёрнутыми (оценка по выборке)
  let _naive = 0;
  function naive() {
    if (_naive) return _naive; let n = 0;
    for (let i = 1; i <= 128; i++) n += U.system(i * 31).bodies.filter(b => !b.gas).length;
    return _naive = n / 128 * U.STARS * HIGH * HIGH * 6 * (8 + 4 * 4 / 3);
  }
  KS.Stream = Stream; KS.fmtSize = size; KS.naiveBytes = naive;
})();
