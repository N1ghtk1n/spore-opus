// Вселенная как чистая функция: номер звезды -> описание системы.
// Здесь ничего не хранится: любой объект можно выбросить и получить заново байт в байт.
(function (root) {
  'use strict';
  const KS = root.KS, { hash, hash01, Rng, clamp, lerp, V, hsl } = KS, At = KS.Atlas;

  const SEED = 0x5EED2026;     // единственное число, из которого растёт вся галактика
  const STARS = 4096;
  const CORE = 0;              // звезда в центре
  const R_GAL = 100;
  const ARMS = 3, TWIST = 3.1; // те же константы использует шейдер галактического диска
  const MAX_BODIES = 16;
  const FOUR = 3746;           // Четырёхсвет: система четырёх орденов, соседняя с домом
  const HELL = 666;            // Геенна: её первая планета — Ад
  const WAR = 2077;            // Полынь: её первая планета — Безмолвие, мир после ядерной войны

  const BOOK = At.STAR;        // Вечерница: её первая планета — Лукоречье, сказочный мир (карта — в js/atlas.js)

  // --- имена
  const A = ['ка', 'ме', 'ли', 'то', 'ру', 'ве', 'но', 'са', 'ди', 'ха', 'ор', 'эль', 'ми', 'ту', 'ар', 'зе', 'фи', 'ло', 'ир', 'ба', 'кси', 'му', 'та', 'не'];
  const B = ['рис', 'лон', 'мея', 'дар', 'вис', 'тея', 'нор', 'кар', 'лия', 'мус', 'рон', 'фа', 'сель', 'ния', 'тор', 'ган', 'рея', 'вос'];
  function name(seed) {
    const r = new Rng(hash(seed, 77));
    let s = r.pick(A) + (r.next() < 0.45 ? r.pick(A) : '') + r.pick(B);
    return s[0].toUpperCase() + s.slice(1);
  }

  // --- звёзды
  const CLASSES = [
    { id: 'M', label: 'красный карлик', w: 0.34, lum: 0.45, size: 2.6, col: [1, 0.36, 0.16] },
    { id: 'K', label: 'оранжевая звезда', w: 0.26, lum: 0.75, size: 3.1, col: [1, 0.6, 0.27] },
    { id: 'G', label: 'жёлтая звезда', w: 0.19, lum: 1, size: 3.5, col: [1, 0.86, 0.5] },
    { id: 'F', label: 'белая звезда', w: 0.13, lum: 1.5, size: 3.9, col: [0.95, 0.95, 0.92] },
    { id: 'B', label: 'голубой гигант', w: 0.08, lum: 2.6, size: 5, col: [0.45, 0.68, 1] }
  ];
  const starSeed = i => hash(SEED, i);

  function starPos(i) {
    if (i === CORE) return [0, 0, 0];
    const r = new Rng(hash(starSeed(i), 1));
    const rad = 7 + (R_GAL - 7) * Math.pow(r.next(), 0.62);
    let a = r.next() * Math.PI * 2;
    if (r.next() < 0.74) {
      const arm = r.int(ARMS), spread = (r.next() + r.next() + r.next() - 1.5) * 0.62;
      a = arm / ARMS * Math.PI * 2 + Math.log(rad / 7) * TWIST + spread;
    }
    const h = (r.next() + r.next() - 1) * lerp(6, 1.6, rad / R_GAL);
    return [Math.cos(a) * rad, h, Math.sin(a) * rad];
  }

  function starClass(i) {
    if (i === CORE || i === BOOK) return CLASSES[2];
    if (i === home()) return CLASSES[2];
    let x = hash01(starSeed(i), 2);
    for (const c of CLASSES) { if (x < c.w) return c; x -= c.w; }
    return CLASSES[0];
  }

  function star(i) {
    const seed = starSeed(i);
    return { i, seed, pos: starPos(i), cls: starClass(i), name: i === CORE ? 'Сердцевина' : i === FOUR ? 'Четырёхсвет' : i === HELL ? 'Геенна' : i === WAR ? 'Полынь' : i === BOOK ? 'Вечерница' : name(seed) };
  }

  function nearestStar(p, skip) {
    let best = -1, bd = 1e9;
    for (let i = 1; i < STARS; i++) {
      if (skip && skip.includes(i)) continue;
      const d = V.dist(starPos(i), p);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  // Дом и цепочка из пяти первозёрен, ведущая к центру. Тоже вычисляется, а не хранится в файле.
  let _home = 0, _grains = null;
  function home() { return _home || (_home = nearestStar([72, 0, 0])); }
  function grainStars() {
    if (_grains) return _grains;
    const out = [home()];
    for (let k = 1; k <= 5; k++) {
      const rad = 72 * (1 - k / 6.3), a = k * 0.62;
      out.push(nearestStar([Math.cos(a) * rad, 0, Math.sin(a) * rad], out));
    }
    return _grains = out.slice(1);
  }

  // --- системы
  const CRYSTALS = [
    { name: 'Янтарит', col: hsl(0.1, 0.95, 0.58) },
    { name: 'Мохрит', col: hsl(0.3, 0.7, 0.52) },
    { name: 'Коралин', col: hsl(0.02, 0.85, 0.62) },
    { name: 'Глубинит', col: hsl(0.52, 0.8, 0.55) },
    { name: 'Фиалит', col: hsl(0.78, 0.65, 0.64) }
  ];

  function system(i) {
    if (i === FOUR) return four(star(i));
    const st = star(i), r = new Rng(hash(st.seed, 3)), bodies = [];
    const isHome = i === home(), grain = grainStars().indexOf(i);
    st.radius = 2.6 + st.cls.lum * 1.5;
    st.belt = r.next() < 0.4 ? { r: 0, w: r.range(2, 4) } : null;
    const n = i === CORE ? 5 : isHome ? 5 : 2 + r.int(6);
    const beltAt = 1 + r.int(Math.max(1, n - 1));
    let orbit = 11 + st.cls.lum * 2 + r.range(0, 4);
    for (let k = 0; k < n; k++) {
      if (st.belt && k === beltAt) { st.belt.r = orbit; orbit += st.belt.w * 2 + 3; }
      const gas = !(isHome && k < 3) && k > 0 && r.next() < clamp((orbit - 24) / 60, 0, 0.65);
      const b = body(st, bodies.length, null, orbit, gas, isHome && k === 1);
      bodies.push(b);
      if (gas || r.next() < 0.22) {
        const moons = gas ? 1 + r.int(2) : 1;
        let mr = b.radius * (b.ring ? 2.9 : 2.1);
        for (let m = 0; m < moons && bodies.length < MAX_BODIES - (n - k); m++) {
          bodies.push(body(st, bodies.length, b, mr, false, false));
          mr += b.radius * 0.7 + 0.7;
        }
        orbit += mr * 0.8;
      }
      orbit += r.range(6, 10.5);
    }
    if (st.belt && !st.belt.r) st.belt = null;
    if (grain >= 0) { const t = bodies.find(b => !b.gas); if (t) { t.grain = grain; } }
    st.bodies = bodies; if (i === HELL) damn(st); if (i === WAR) mourn(st); if (i === BOOK) tale(st);
    st.extent = orbit;
    return st;
  }

  function body(st, idx, parent, orbitR, gas, homeworld) {
    const seed = hash(st.seed, 100 + idx), r = new Rng(seed);
    const solarR = parent ? parent.orbitR : orbitR;
    const b = {
      idx, seed, star: st.i, key: st.i * MAX_BODIES + idx, parent: parent ? parent.idx : -1,
      orbitR, gas, name: homeworld ? 'Колыбель' : name(seed), grain: -1, home: !!homeworld,
      radius: gas ? r.range(2, 3.1) : parent ? r.range(0.42, 0.62) : r.range(0.8, 1.35),
      phase: r.next() * Math.PI * 2, incl: r.range(-0.05, 0.05),
      spin: r.range(0.012, 0.024), tilt: r.range(-0.4, 0.4)
    };
    b.period = parent ? 40 * Math.pow(orbitR / 3, 1.5) : 260 * Math.pow(orbitR / 14, 1.5);
    const hz = 25 * Math.sqrt(st.cls.lum);
    b.temp = homeworld ? 0.5 : clamp(0.5 + 0.42 * Math.log2(hz / solarR) + r.range(-0.12, 0.12), 0.02, 0.98);
    b.atm = homeworld ? 0.52 : clamp((parent ? 0.05 : 0.12) + r.next() * 0.85, 0, 1);
    b.water = homeworld ? 0.52 : r.next();
    b.ring = gas ? r.next() < 0.55 : !parent && r.next() < 0.08;
    b.crystal = gas ? -1 : homeworld ? 0 : pickCrystal(r, V.len(st.pos));
    b.deposits = gas ? 0 : 10 + r.int(7);
    b.life = gas ? 0 : homeworld ? 3 : (r.next() < 0.45 ? habit(b.temp, b.atm) : 0);
    return b;
  }

  // --- Четырёхсвет. Единственная система, собранная вручную: четыре мира четырёх орденов, и каждый живёт своим светочем.
  // order: 0 воля, 1 страх, 2 ярость, 3 смерть. 4–6 — не ордены, но миры устроены так же: Ад (js/hell.js), Безмолвие, где никого не осталось (js/wasteland.js), и Лукоречье (js/saga.js). col — свет ордена
  const ORDERS = [
    { world: 'Веридан', order: 'Изумрудный дозор', power: 'воля', kind: 'мир зелёного светоча', col: [0.1, 1, 0.36] },
    { world: 'Кхарат', order: 'Янтарный легион', power: 'страх', kind: 'мир жёлтого светоча', col: [1, 0.72, 0.06] },
    { world: 'Гематр', order: 'Багровый гнев', power: 'ярость', kind: 'мир красного светоча', col: [1, 0.07, 0.03] },
    { world: 'Нихель', order: 'Угасшие', power: 'смерть', kind: 'мир чёрного светоча', col: [0.62, 0.66, 0.95] },
    { world: 'Ад', order: 'Легионы Преисподней', power: 'пламя', kind: 'преисподняя', col: [1, 0.3, 0.05] },
    { world: 'Безмолвие', order: 'погиб в ядерной войне', power: 'радиация', kind: 'мир после ядерной войны', col: [0.45, 1, 0.16] },
    { world: 'Лукоречье', order: 'Вольные народы на краю Мглы', power: 'надежда', kind: 'сказочный мир', col: [1, 0.76, 0.3] }
  ];
  function four(st) {
    const W = [[14.5, 1.12, 0.55, 0.5, 0, 1, 0.4], [23, 1.2, 0.6, 0.62, 0, 0, 2.3], [32.5, 1.08, 0.52, 0.55, 0.55, 2, 4.1], [45, 1.02, 0.4, 0.34, 0, 4, 5.4]]; // орбита, радиус, тепло, воздух, вода, кристалл, место на орбите
    st.radius = 2.6 + st.cls.lum * 1.5; st.belt = { r: 38.6, w: 1.6 };
    st.bodies = W.map(([orbitR, radius, temp, atm, water, crystal, phase], idx) => ({ idx, seed: hash(st.seed, 100 + idx), star: st.i, key: st.i * MAX_BODIES + idx, parent: -1, orbitR, gas: false, name: ORDERS[idx].world, grain: -1, home: false, order: idx, radius, phase, incl: [0.02, -0.03, 0.035, -0.05][idx], spin: 0.014, tilt: [0.2, -0.25, 0.1, 0.5][idx], period: 260 * Math.pow(orbitR / 14, 1.5), temp, atm, water, ring: idx === 3, crystal, deposits: 12, life: 0 }));
    st.extent = 56; st.four = true; return st;
  }
  // Ад занимает место первой планеты Геенны, остальная система — такая, какой выросла из seed
  function damn(st) { Object.assign(st.bodies[0], { name: ORDERS[4].world, order: 4, radius: 0.86, temp: 0.94, atm: 0.7, water: 0.5, life: 0, ring: false, gas: false, deposits: 12 }); st.hell = true; }
  // Безмолвие: здесь жили и воевали. Остались воронки, руины, железо и радиация
  function mourn(st) { Object.assign(st.bodies[0], { name: ORDERS[5].world, order: 5, radius: 1, temp: 0.57, atm: 0.66, water: 0.4, life: 0, ring: false, gas: false, deposits: 12 }); st.war = true; }
  // Лукоречье: живой мир, где у каждого края свой народ, а за хребтом на северо-западе — Мгла
  function tale(st) { Object.assign(st.bodies[0], { name: ORDERS[6].world, order: 6, radius: 1.35, temp: 0.55, atm: 0.6, water: 0.5, life: 3, ring: false, gas: false, deposits: 14, tilt: 0.2 }); st.book = true; }
  // Места ордена: главный город у площадки корабля и три места поодаль — [вид, размер, расстояние от города]
  const SEATS = [
    [['citadel', 30, 0], ['drill', 14, 88], ['forge', 13, 96], ['watch', 11, 120]],
    [['citadel', 30, 0], ['forge', 14, 88], ['pits', 13, 96], ['watch', 11, 120]],
    [['citadel', 30, 0], ['prison', 13, 88], ['bones', 13, 96], ['altar', 11, 120]],
    [['citadel', 30, 0], ['graves', 13, 88], ['giants', 14, 96], ['graves', 12, 120]]
  ];
  // Ад: столица у площадки корабля, остальные места разложены по всему шару поровну — где ни сядь, до ближайшего рукой подать
  const PITS = [['kennel', 12], ['pots', 12], ['drill', 13], ['lake', 13], ['gate', 12], ['forge', 12], ['gallows', 12], ['pit', 12], ['mine', 12], ['palace', 13], ['range', 12], ['rite', 11]], SEATS4 = 22;
  // Безмолвие: мёртвая столица и то, что осталось от страны вокруг неё
  const GRAVES = [['suburb', 13], ['battle', 14], ['zero', 15], ['road', 14], ['airbase', 15], ['silo', 12], ['plant', 14], ['park', 13], ['bunker', 11], ['port', 14], ['dump', 11], ['rail', 14], ['camp', 12], ['radar', 12]], BLAST = [-9.5, -17, 11.5]; // BLAST — воронка в столице: вбок, вперёд, радиус
  // главное место у площадки корабля, остальные — по спирали на весь шар, а корабль садится в стороне от всех
  function spread(r, s, Rw, LIST, far) {
    const c = V.norm(V.mad(s.siteDir, V.tangent(r.dir(), s.siteDir), Math.tan(far / Rw))), x = V.tangent(V.sub(c, s.siteDir), c), z = V.cross(c, x), at = (i, a0) => { const y = 1 - 2 * i / (SEATS4 - 1) * 0.985, q = Math.sqrt(1 - y * y), a = i * 2.39996323 + a0; return V.add(V.mul(c, y), V.add(V.mul(x, Math.cos(a) * q), V.mul(z, Math.sin(a) * q))); };
    let turn = 0, best = -1; for (let k = 0; k < 72; k++) { let m = 9; for (let i = 1; i < SEATS4; i++) m = Math.min(m, V.dist(at(i, k / 72 * 6.2832), s.siteDir)); if (m > best) { best = m; turn = k / 72 * 6.2832; } }
    return [{ kind: 'citadel', T: 30, dir: c }, ...Array.from({ length: SEATS4 - 1 }, (_, i) => { const [kind, T] = LIST[i % LIST.length]; return { kind, T, dir: V.norm(at(i + 1, turn)) }; })];
  }
  function hellLand(b, s) {
    const r = new Rng(hash(b.seed, 43)), Rw = worldR(b), B = s.brushes = [], put = (type, dir, rad, str, hot) => B.push({ type, dir, rad, str, hot }); [s.freq, s.warp, s.cont, s.ridge, s.terrace, s.sea] = [1.5, 0.5, 0.5, 0.9, 0, -0.02];
    const sites = spread(r, s, Rw, PITS, 71); // hot у озера — насколько рваный у него берег
    const free = (d, q) => sites.every(t => V.dist(t.dir, d) > q * 0.8 + (t.T + 6) / Rw) && V.dist(d, s.siteDir) > q + 0.16 && B.every(o => V.dist(o.dir, d) > (o.rad + q) * 0.8), wild = (n, type, a, w, e, f) => { for (let i = 0, j = 0; i < 400 && j < n; i++) { const d = r.dir(), q = r.range(a, w); if (free(d, q)) { put(type, d, q, r.range(e, f)); j++; } } };
    wild(10, BRUSH.VOLCANO, 0.11, 0.2, 0.6, 1); wild(4, BRUSH.MESA, 0.05, 0.12, 0.2, 0.4); const lev = s.sea + 0.12; for (const t of sites) put(BRUSH.SITE, t.dir, 2 * (t.T + 7) / Rw, lev); for (const t of sites) if (t.kind === 'lake') put(BRUSH.SITE, t.dir, 12.4 / Rw, s.sea - 0.06, 0.85);
    s.order = { k: 4, sites };
  }
  // Безмолвие: холмы, мелкие ядовитые озёра и воронки. hot у воронки — насколько горячо её дно: шейдер высот пишет эту гарь в карту, и её видно с орбиты
  function warLand(b, s) {
    const r = new Rng(hash(b.seed, 43)), Rw = worldR(b), B = s.brushes = [], put = (type, dir, rad, str, hot) => B.push({ type, dir, rad, str, hot }); [s.freq, s.warp, s.cont, s.ridge, s.terrace, s.sea] = [1.35, 0.4, 0.42, 0.55, 0, -0.12];
    const sites = spread(r, s, Rw, GRAVES, 73), lev = 0.03, C = sites[0], Z = V.tangent(V.sub(s.siteDir, C.dir), C.dir), X = V.cross(Z, C.dir), free = (d, q) => sites.every(t => V.dist(t.dir, d) > q * 1.1 + (t.T + 5) / Rw) && V.dist(d, s.siteDir) > q + 0.17 && B.every(o => V.dist(o.dir, d) > (o.rad + q) * 0.9);
    const wild = (n, type, a, w, e, f, hot) => { for (let i = 0, j = 0; i < 500 && j < n; i++) { const d = r.dir(), q = r.range(a, w); if (free(d, q)) { put(type, d, q, r.range(e, f), hot ? r.range(0.75, 1) : 0); j++; } } }; wild(3, BRUSH.CRATER, 0.15, 0.2, 0.5, 0.7, 1); wild(7, BRUSH.CRATER, 0.06, 0.11, 0.26, 0.42, 1); wild(2, BRUSH.MESA, 0.06, 0.12, 0.2, 0.36);
    for (const t of sites) put(BRUSH.SITE, t.dir, 2 * (t.T + 7) / Rw, t.kind === 'zero' ? 0.16 : lev); for (const t of sites) if (t.kind === 'zero') put(BRUSH.CRATER, t.dir, 11 / Rw, 0.32, 1); // эпицентр стоит выше: его дно остаётся сухим, а воронку в столице залила вода
    put(BRUSH.CRATER, V.norm(V.mad(V.mad(C.dir, X, BLAST[0] / Rw), Z, BLAST[1] / Rw)), BLAST[2] / Rw, 0.4, 1); s.order = { k: 5, sites };
  }
  // Лукоречье: места стоят там, где на своей карте. Хребты, реки и берега рисует свой шейдер высот (S.sagahigh), кисти только ровняют землю под местами
  function bookLand(b, s) {
    const Rw = worldR(b); [s.freq, s.warp, s.cont, s.ridge, s.terrace, s.sea] = [1.3, 0.3, 0.45, 0.6, 0, -0.02]; s.siteDir = At.dir(...At.PAD);
    const sites = At.SITES.map(([kind, T, x, y, fx, fy]) => { const dir = At.dir(x, y), q = { kind, T, dir }; if (fx !== undefined) q.face = V.tangent(V.sub(At.dir(fx, fy), dir), dir); return q; });
    s.brushes = sites.map(t => ({ type: BRUSH.SITE, dir: t.dir, rad: 1.6 * (t.T + 5) / Rw, str: s.sea + 0.1 })); s.order = { k: 6, sites };
  }
  // Рельеф: природа своя, под местами ровно, а у алых посреди города ещё и озеро с островом
  function orderLand(b, s) {
    if (b.order === 4) return hellLand(b, s); if (b.order === 5) return warLand(b, s); if (b.order === 6) return bookLand(b, s);
    const r = new Rng(hash(b.seed, 43)), Rw = worldR(b), k = b.order, B = s.brushes = [], sites = [], put = (type, dir, rad, str) => B.push({ type, dir, rad, str });
    [s.freq, s.warp, s.cont, s.ridge, s.terrace, s.sea] = [[1.3, 0.3, 0.46, 0.55, 7, -0.075], [1.7, 0.45, 0.4, 0.95, 0, -0.06], [1.5, 0.5, 0.5, 0.8, 6, 0.01], [1.2, 0.2, 0.36, 0.35, 0, -0.07]][k];
    const T0 = SEATS[k][0][1], c = V.norm(V.mad(s.siteDir, V.tangent(r.dir(), s.siteDir), Math.tan((T0 + 41) / Rw))), x = V.tangent(V.sub(c, s.siteDir), c), z = V.cross(c, x), a0 = r.range(-0.3, 0.3);
    SEATS[k].forEach(([kind, T, l], i) => { const a = a0 + [0, 0.75, -0.8, 0.02][i] * 1.9; sites.push({ kind, T, dir: i ? V.norm(V.add(V.mul(c, Math.cos(l / Rw)), V.mul(V.add(V.mul(x, Math.cos(a)), V.mul(z, Math.sin(a))), Math.sin(l / Rw)))) : c }); });
    const free = (d, q) => sites.every(t => V.dist(t.dir, d) > q + (t.T + 10) / Rw) && V.dist(d, s.siteDir) > q + 0.2, wild = (n, type, a, w, e, f) => { for (let i = 0, j = 0; i < 90 && j < n; i++) { const d = r.dir(), q = r.range(a, w); if (free(d, q)) { put(type, d, q, r.range(e, f)); j++; } } };
    if (k === 0) { wild(9, BRUSH.MESA, 0.1, 0.24, 0.18, 0.34); wild(2, BRUSH.CANYON, 0.02, 0.04, 0.16, 0.3); } else if (k === 1) { wild(7, BRUSH.MESA, 0.06, 0.16, 0.25, 0.5); wild(9, BRUSH.CRATER, 0.08, 0.24, 0.15, 0.3); } else if (k === 2) { wild(6, BRUSH.CRATER, 0.07, 0.2, 0.16, 0.3); wild(5, BRUSH.MESA, 0.05, 0.12, 0.2, 0.4); } else wild(20, BRUSH.CRATER, 0.05, 0.3, 0.12, 0.34);
    const lev = Math.max(s.sea + 0.1, 0.05); for (const t of sites) put(BRUSH.SITE, t.dir, 2 * (t.T + 7) / Rw, lev);
    if (k === 2) { put(BRUSH.SITE, c, 25 / Rw, s.sea - 0.07); put(BRUSH.SITE, c, 13.5 / Rw, s.sea + 0.07); put(BRUSH.SITE, V.norm(V.mad(c, x, -14 / Rw)), 6.5 / Rw, s.sea + 0.05); const t = sites[3]; put(BRUSH.SITE, t.dir, 11 / Rw, s.sea - 0.06); }
    s.order = { k, sites };
  }
  // скалы, обрывы, песок, прослойки, небо, вода
  const HUES = [[[0.42, 0.1, 0.27], [0.45, 0.2, 0.1], [0.4, 0.16, 0.34], [0.39, 0.5, 0.26], [0.4, 0.55, 0.5], [0.41, 0.85, 0.26]], [[0.09, 0.3, 0.27], [0.06, 0.32, 0.1], [0.115, 0.5, 0.42], [0.125, 0.7, 0.38], [0.115, 0.7, 0.55], [0.49, 0.25, 0.13]], [[0.01, 0.34, 0.22], [0.985, 0.4, 0.08], [0.015, 0.42, 0.3], [0.99, 0.75, 0.26], [0.005, 0.62, 0.42], [0.985, 0.95, 0.17]], [[0.65, 0.05, 0.25], [0.68, 0.09, 0.09], [0.62, 0.05, 0.34], [0.7, 0.07, 0.15], [0.66, 0.16, 0.36], [0.68, 0.3, 0.05]], [[0.015, 0.24, 0.13], [0.99, 0.32, 0.055], [0.045, 0.16, 0.15], [0.005, 0.62, 0.2], [0.1, 0.42, 0.42], [0.04, 0.9, 0.2]], [[0.15, 0.16, 0.2], [0.13, 0.2, 0.08], [0.14, 0.24, 0.27], [0.2, 0.26, 0.14], [0.19, 0.5, 0.42], [0.24, 0.8, 0.14]], [[0.1, 0.09, 0.52], [0.09, 0.07, 0.36], [0.11, 0.36, 0.5], [0.07, 0.1, 0.3], [0.565, 0.62, 0.6], [0.54, 0.6, 0.2]]];
  function orderPaint(b, s) { [s.rockA, s.rockB, s.sand, s.acc, s.sky, s.water] = HUES[b.order].map(q => hsl(q[0], q[1], q[2])); s.strata = [0.7, 0.9, 0.8, 0.35, 0.8, 0.6, 0.45][b.order]; s.dune = [0.25, 0.7, 0.2, 0.55, 0, 0.4, 0][b.order]; if (b.order === 6) { s.vegA = [0.24, 0.38, 0.07]; s.vegB = [0.07, 0.17, 0.025]; s.flower = [0.95, 0.9, 0.72]; } }

  // Редкие кристаллы — ближе к центру
  function pickCrystal(r, rad) {
    const c = clamp(1 - rad / 85, 0, 1), x = r.next();
    const w = [0.42 - 0.25 * c, 0.3 - 0.1 * c, 0.16 + 0.04 * c, 0.09 + 0.13 * c, 0.03 + 0.18 * c];
    let s = x * w.reduce((a, q) => a + q, 0);
    for (let k = 0; k < 5; k++) { if (s < w[k]) return k; s -= w[k]; }
    return 0;
  }

  // Обитаемость 0..3: расстояние до «золотой середины» климата
  function habit(temp, atm) {
    const d = Math.hypot(temp - 0.5, atm - 0.5);
    return d < 0.11 ? 3 : d < 0.21 ? 2 : d < 0.32 ? 1 : 0;
  }

  // Положение на орбите — функция времени, поэтому его не надо ни обновлять, ни сохранять
  function bodyPos(sys, b, t) {
    const a = b.phase + t / b.period * Math.PI * 2;
    const p = [Math.cos(a) * b.orbitR, Math.sin(a) * b.orbitR * Math.sin(b.incl), Math.sin(a) * b.orbitR * Math.cos(b.incl)];
    return b.parent >= 0 ? V.add(p, bodyPos(sys, sys.bodies[b.parent], t)) : p;
  }

  // Радиус планеты в единицах мира (1 единица = 3,3 м)
  const worldR = b => b.gas ? 220 : 90 + b.radius * 70;

  // Народы. Живут не везде: примерно на каждой второй обитаемой планете, это одна звезда из семи. В космос не летает никто.
  const ERAS = ['племена', 'средневековье', 'промышленная революция', 'современность'], TOWN_R = [10, 14.5, 18, 20], PEOPLE = [['Ари', 'Ово', 'Кета', 'Мури', 'Сала', 'Тоно', 'Вели', 'Нуру', 'Йоло', 'Гила', 'Эви', 'Рама'], ['ны', 'ки', 'ры', 'ты', 'ши', 'лы']];
  const settled = b => !(b.gas || b.home || b.order !== undefined || b.life < 2 || hash01(b.seed, 41) >= 0.46);
  function nation(b) {
    if (!settled(b)) return null;
    const r = new Rng(hash(b.seed, 42)), era = r.int(4);
    return { era, size: TOWN_R[era], towns: [5, 4, 4, 4][era], people: r.pick(PEOPLE[0]) + r.pick(PEOPLE[1]), hue: r.next(), body: r.int(5), seed: r.int(1e9) };
  }
  // Ось z поселения (к соседу) и углы его выездов: 0 — к соседу, дальше по кругу. Нужны и планировке, и тому, что стоит за воротами.
  // side — с какой стороны железная дорога: у соседних городов оси смотрят друг на друга, поэтому стороны зеркальны
  const axis = (n, i, dir, link) => { if (link) return V.tangent(V.sub(link, dir), dir); const h = hash(n.seed, 500 + i); return V.tangent(V.norm([hash01(h, 1) - 0.5, hash01(h, 2) - 0.5, hash01(h, 3) - 0.5]), dir); };
  const gates = (n, i, side) => { const r = new Rng(hash(n.seed, 500 + i)), g = (a, w) => a + r.range(-w, w), P = Math.PI; return n.era === 0 ? [0, g(2.1, 0.25), g(4.2, 0.25)] : n.era === 1 ? [0, g(1.65, 0.15), g(3.3, 0.15), g(4.8, 0.12)] : n.era === 2 ? [0, P, Math.atan2(-side * (n.size + 6), 4.2)] : [0, P, -side * P / 2]; };
  // Малые поселения за воротами городов: размер и кто где стоит — [вид, номер города, номер выезда], важные вперёд
  const PLACE = { hunters: 6.5, stones: 6.5, village: 9, abbey: 8.5, mine: 10, farm: 9.5, airport: 23, port: 9 };
  const AROUND = [
    [['stones', 0, 1], ['hunters', 1, 1], ['hunters', 2, 2], ['stones', 3, 1], ['hunters', 4, 1]],
    [['village', 0, 1], ['abbey', 1, 2], ['village', 2, 1], ['village', 1, 1], ['abbey', 3, 2], ['village', 3, 1]],
    [['mine', 0, 1], ['village', 1, 1], ['village', 2, 1], ['mine', 3, 1]],
    [['airport', 0, 2], ['airport', 2, 2], ['village', 1, 1], ['farm', 1, 2], ['village', 0, 1], ['farm', 3, 2], ['village', 2, 1], ['village', 3, 1]]
  ];

  // --- поверхность: параметры шума и список «кистей» для GPU
  const BRUSH = { CRATER: 0, VOLCANO: 1, MESA: 2, CANYON: 3, SITE: 4 };
  const MAX_BRUSH = 40, WILD = 30; // WILD — сколько кистей может занять сама природа

  function surface(b) {
    const r = new Rng(hash(b.seed, 5));
    const s = {
      seed: [r.range(-60, 60), r.range(-60, 60), r.range(-60, 60)],
      freq: r.range(1.1, 2), warp: r.range(0.1, 0.5),
      cont: r.range(0.35, 0.65), ridge: r.range(0.3, 0.95),
      terrace: r.next() < 0.28 ? r.range(5, 9) : 0,
      sea: lerp(-0.24, 0.2, b.water), brushes: [], siteDir: r.dir(), grainDir: r.dir()
    };
    const add = (type, dir, rad, str) => { if (s.brushes.length < WILD) s.brushes.push({ type, dir, rad, str }); };
    const thin = b.atm < 0.35;
    for (let i = 0, n = thin ? 12 + r.int(10) : r.int(3); i < n; i++) {
      const rad = 0.05 + 0.3 * Math.pow(r.next(), 3);
      add(BRUSH.CRATER, r.dir(), rad, 0.12 + rad * 0.9);
    }
    for (let i = 0, n = b.temp > 0.6 ? 3 + r.int(5) : r.int(3); i < n; i++) add(BRUSH.VOLCANO, r.dir(), r.range(0.12, 0.26), r.range(0.5, 1));
    for (let i = 0, n = r.next() < 0.45 ? 3 + r.int(6) : 0; i < n; i++) add(BRUSH.MESA, r.dir(), r.range(0.08, 0.24), r.range(0.16, 0.34));
    for (let i = 0, n = r.int(4); i < n; i++) add(BRUSH.CANYON, r.dir(), r.range(0.02, 0.05), r.range(0.16, 0.34));
    // Земля под поселениями ровная, а между связанными соседями всегда есть сухой путь
    s.nation = nation(b); s.towns = [];
    if (s.nation) {
      const q = new Rng(hash(b.seed, 43)), Rw = worldR(b), T = s.nation.size, flat = 2 * (T + 7) / Rw, bad = s.brushes.filter(x => x.type === BRUSH.VOLCANO || x.type === BRUSH.CRATER && x.rad > 0.12);
      const free = d => Math.abs(d[1]) < 0.8 && V.dist(d, s.siteDir) * Rw > T + 24 && (b.grain < 0 || V.dist(d, s.grainDir) * Rw > T + 20) && s.towns.every(t => V.dist(t.dir, d) * Rw > T * 2 + 20) && bad.every(x => V.dist(x.dir, d) > x.rad + (T + 4) / Rw);
      const near = (c, l) => { for (let i = 0; i < 60; i++) { const d = V.norm(V.mad(c, V.tangent(q.dir(), c), Math.tan((l + i * 0.3) / Rw))); if (free(d)) return d; } return null; }, wild = () => { for (let i = 0; i < 80; i++) { const d = q.dir(); if (free(d)) return d; } return null; };
      for (let i = 0; i < s.nation.towns; i++) { const pair = i % 2 === 1 && s.towns.length === i, d = i === 0 ? near(s.siteDir, T + 27) || wild() : pair ? near(s.towns[i - 1].dir, T * 2 + 24) : wild(); if (d) s.towns.push({ dir: d, link: pair ? i - 1 : -1 }); }
      for (const t of s.towns) { const o = t.link >= 0 ? s.towns[t.link].dir : null; if (o) s.brushes.push({ type: BRUSH.SITE, dir: V.norm(V.add(t.dir, o)), rad: 24 / Rw, str: s.sea + 0.08 }); }
      for (const t of s.towns) s.brushes.push({ type: BRUSH.SITE, dir: t.dir, rad: flat, str: s.sea + 0.08 });
      const main = s.towns.slice(), gap = (d, l) => V.dist(d, s.siteDir) * Rw > l && (b.grain < 0 || V.dist(d, s.grainDir) * Rw > l) && Math.abs(d[1]) < 0.9;
      const busy = {}, tries = AROUND[s.nation.era].flatMap(([kind, i, g], n) => kind === 'airport' ? [[i, g], [i + 1, g], [i, 1], [i + 1, 1]].map(([i, g]) => [kind, i, g, n]) : [[kind, i, g, n]]); // аэропорту нужно много места: не вышло у этого города — пробуем у соседнего
      for (const [kind, i, g, n] of tries) {
        const t = main[i], Ts = PLACE[kind]; if (!t || busy[n] || busy[i + '/' + g] || s.brushes.length >= MAX_BRUSH - 2) continue; const mate = main.find((o, j) => o.link === i || t.link === j), side = t.link >= 0 ? -1 : 1, Z = axis(s.nation, i, t.dir, mate && mate.dir), X = V.cross(Z, t.dir), a0 = gates(s.nation, i, side)[g], D0 = T + Ts + 13;
        for (const q of [0, 0.22, -0.22, 0.44, -0.44]) { const D = (D0 + Math.abs(q) * 34) / Rw /* сбоку от ворот — дальше: дороге нужно место на поворот */, d = V.norm(V.mad(V.mad(t.dir, X, Math.sin(a0 + q) * D), Z, Math.cos(a0 + q) * D)); if (!gap(d, Ts + 15) || !s.towns.every(o => o === t || V.dist(o.dir, d) * Rw > (o.T || T) + Ts + 10) || !bad.every(x => V.dist(x.dir, d) > x.rad * 0.8 + Ts / Rw)) continue; busy[n] = busy[i + '/' + g] = 1; s.towns.push({ dir: d, link: -1, kind, T: Ts, of: i, gate: g }); s.brushes.push({ type: BRUSH.SITE, dir: d, rad: 2 * (Ts + 7) / Rw, str: s.sea + 0.08 }); break; }
      }
    }
    if (b.order !== undefined) orderLand(b, s);
    // Две последние кисти выравнивают площадки, чтобы оранжерея и первозерно всегда стояли на суше
    s.brushes.push({ type: BRUSH.SITE, dir: s.siteDir, rad: 0.17, str: s.sea + 0.07 });
    if (b.grain >= 0) s.brushes.push({ type: BRUSH.SITE, dir: s.grainDir, rad: 0.13, str: s.sea + 0.09 });

    const hue = r.next(), warm = b.temp;
    s.rockA = hsl(lerp(0.62, 0.05, warm) + r.range(-0.07, 0.07), r.range(0.15, 0.42), r.range(0.4, 0.55));
    s.rockB = hsl(lerp(0.7, 0.02, warm) + r.range(-0.08, 0.08), r.range(0.18, 0.4), r.range(0.2, 0.3));
    s.sand = hsl(0.11 + r.range(-0.05, 0.04), r.range(0.3, 0.6), r.range(0.62, 0.74));
    const vh = b.home ? 0.27 : r.next() < 0.6 ? r.range(0.2, 0.42) : hue;
    s.vegA = hsl(vh, r.range(0.36, 0.55), r.range(0.36, 0.46));
    s.vegB = hsl(vh + r.range(-0.09, 0.09), r.range(0.34, 0.52), r.range(0.2, 0.28));
    s.flower = hsl(vh + r.range(0.38, 0.62), 0.78, 0.62);
    const wh = b.home ? 0.53 : r.next() < 0.75 ? r.range(0.46, 0.6) : hue;
    s.water = hsl(wh, 0.7, 0.34);
    s.sky = hsl(b.home ? 0.55 : r.next() < 0.55 ? r.range(0.5, 0.6) : hue + 0.3, 0.7, 0.62);
    s.gas = [hsl(hue, 0.5, 0.62), hsl(hue + r.range(0.04, 0.12), 0.55, 0.42), hsl(hue - r.range(0.05, 0.14), 0.4, 0.8)];
    s.strata = 0.3; s.dune = 0; s.acc = V.lerp(s.rockA, s.sand, 0.5);
    if (b.order !== undefined) orderPaint(b, s); else if (!b.gas && !b.life && !b.home) minerals(b, s);
    return s;
  }

  // Мёртвые миры красит камень, а не растения. Породы подобраны наборами: [скалы, обрывы, песок, прослойки, небо]
  const ROCKS = {
    lava: [[[0.03, 0.14, 0.2], [0, 0.16, 0.08], [0.05, 0.12, 0.15], [0.03, 0.45, 0.2], [0.05, 0.7, 0.4]], [[0.75, 0.1, 0.2], [0.7, 0.15, 0.09], [0.04, 0.1, 0.14], [0.98, 0.4, 0.2], [0.98, 0.5, 0.4]], [[0.1, 0.12, 0.22], [0.06, 0.15, 0.09], [0.1, 0.15, 0.16], [0.13, 0.6, 0.35], [0.09, 0.6, 0.42]]],
    ice: [[[0.58, 0.2, 0.4], [0.61, 0.3, 0.17], [0.57, 0.22, 0.6], [0.54, 0.45, 0.45], [0.56, 0.6, 0.66]], [[0.72, 0.14, 0.38], [0.7, 0.24, 0.17], [0.62, 0.18, 0.62], [0.8, 0.3, 0.45], [0.7, 0.45, 0.68]], [[0.5, 0.14, 0.36], [0.53, 0.3, 0.14], [0.5, 0.15, 0.6], [0.07, 0.35, 0.4], [0.47, 0.5, 0.62]], [[0.04, 0.18, 0.36], [0.02, 0.25, 0.16], [0.03, 0.15, 0.6], [0.98, 0.35, 0.45], [0.95, 0.5, 0.72]]],
    desert: [[[0.05, 0.6, 0.36], [0.02, 0.55, 0.17], [0.075, 0.66, 0.46], [0.1, 0.45, 0.62], [0.08, 0.6, 0.6]], [[0.03, 0.4, 0.44], [0.96, 0.36, 0.2], [0.06, 0.42, 0.62], [0.99, 0.5, 0.34], [0.02, 0.5, 0.66]], [[0.08, 0.2, 0.2], [0.05, 0.25, 0.09], [0.11, 0.7, 0.42], [0.075, 0.75, 0.36], [0.12, 0.55, 0.55]], [[0.8, 0.24, 0.32], [0.76, 0.3, 0.15], [0.06, 0.62, 0.48], [0.02, 0.6, 0.4], [0.85, 0.4, 0.6]], [[0.045, 0.42, 0.36], [0.03, 0.5, 0.16], [0.085, 0.5, 0.5], [0.46, 0.3, 0.4], [0.5, 0.42, 0.56]]],
    harsh: [[[0.6, 0.14, 0.36], [0.63, 0.2, 0.16], [0.09, 0.3, 0.46], [0.05, 0.45, 0.36], [0.57, 0.45, 0.6]], [[0.12, 0.32, 0.34], [0.07, 0.2, 0.13], [0.13, 0.36, 0.48], [0.15, 0.65, 0.42], [0.13, 0.5, 0.56]], [[0.93, 0.2, 0.36], [0.9, 0.24, 0.16], [0.05, 0.3, 0.52], [0.08, 0.4, 0.55], [0.9, 0.35, 0.62]], [[0.48, 0.2, 0.32], [0.55, 0.28, 0.14], [0.11, 0.25, 0.52], [0.04, 0.5, 0.36], [0.5, 0.5, 0.58]]],
    bare: [[[0.09, 0.07, 0.4], [0.65, 0.08, 0.16], [0.1, 0.1, 0.5], [0.08, 0.2, 0.28], [0.6, 0.3, 0.5]], [[0.06, 0.18, 0.34], [0.02, 0.2, 0.14], [0.08, 0.2, 0.46], [0.6, 0.12, 0.42], [0.06, 0.4, 0.5]], [[0.62, 0.12, 0.34], [0.68, 0.16, 0.14], [0.6, 0.1, 0.46], [0.1, 0.25, 0.46], [0.62, 0.4, 0.5]]]
  };
  const clime = b => b.temp > 0.78 ? 'lava' : b.atm < 0.15 ? 'bare' : b.temp < 0.24 ? 'ice' : b.temp > 0.58 ? 'desert' : 'harsh';
  function minerals(b, s) {
    const r = new Rng(hash(b.seed, 45)), k = clime(b), turn = r.range(-0.018, 0.018), c = r.pick(ROCKS[k]).map(q => hsl(q[0] + turn, clamp(q[1] * r.range(0.85, 1.15), 0, 0.8), q[2] * r.range(0.92, 1.08)));
    [s.rockA, s.rockB, s.sand, s.acc, s.sky] = c; s.strata = { lava: 0.45, ice: 0.5, desert: 1, harsh: 0.8, bare: 0.5 }[k]; s.dune = k === 'desert' ? 1 - KS.smooth(0.35, 0.75, b.water) * 0.6 : 0;
  }

  // Облака по климату. Без воздуха их нет; в сухой пустыне нет воды — или висит пыль; на морозе они редкие и тонкие;
  // под плотным ядовитым воздухом сплошные; у лавовых миров небо закрывает вулканический пепел.
  // cover — доля неба, dense — густота, tint — цвет, ash — сколько в них пепла, fall — что сыплется: 1 пепел, 2 снег, 3 пыль
  // lo и hi — дно и верх слоя в радиусах планеты. На диких планетах небо низкое; где есть города, башни или вулканы — выше: под тучами остаётся место и постройкам, и кораблю
  const ROOF = { wild: 1.122, town: 1.175, thick: 1.2, ash: 1.25, order: [1.215, 1.215, 1.215, 1.215, 1.3, 1.28, 1.26] };
  function clouds(b, s, srf) {
    const k = cloudy(b, s, srf), H = b.order !== undefined ? ROOF.order[b.order] : settled(b) ? ROOF.town : ROOF.wild;
    k.lo = Math.max(H, lerp(ROOF.wild, ROOF.ash, k.ash), lerp(ROOF.wild, ROOF.thick, KS.smooth(0.45, 0.6, k.cover))); k.hi = k.lo + 0.032 + k.lo * 0.0053; return k;
  }
  function cloudy(b, s, srf) {
    const { smooth } = KS, t = s.temp, a = s.atm, w = s.life > 0 ? Math.max(b.water, 0.35) : b.water, none = { cover: 0, dense: 0, tint: [1, 1, 1], ash: 0, fall: 0 }; if (b.gas || a < 0.2) return none;
    if (b.order !== undefined) return [{ cover: 0.3, dense: 0.55, tint: [0.72, 1, 0.82], ash: 0, fall: 0 }, { cover: 0.42, dense: 0.7, tint: [0.95, 0.78, 0.42], ash: 0, fall: 3 }, { cover: 0.46, dense: 0.9, tint: [0.62, 0.2, 0.18], ash: 0, fall: 0 }, { cover: 0.5, dense: 0.9, tint: [0.3, 0.3, 0.34], ash: 0.4, fall: 1 }, { cover: 0.9, dense: 2.4, tint: [0.5, 0.36, 0.17], ash: 0.7, fall: 1 }, { cover: 0.62, dense: 1.7, tint: [0.37, 0.45, 0.2], ash: 0.35, fall: 1 }, { cover: 0.36, dense: 0.9, tint: [1, 0.98, 0.95], ash: 0, fall: 0 }][b.order];
    const thin = smooth(0.2, 0.32, a), ash = smooth(0.76, 0.86, t), cold = 1 - smooth(0.12, 0.28, t), dry = 1 - smooth(0.16, 0.34, w - smooth(0.55, 0.72, t) * 0.18), thick = s.life > 0 ? 0 : smooth(0.74, 0.88, a) * (1 - ash) * (1 - cold * 0.6) * (1 - dry * 0.5);
    const dusty = dry > 0.5 && t > 0.5 && a > 0.32 && hash01(b.seed, 46) < 0.55 ? 1 : 0;
    let cover = lerp(0.05, 0.68, a * (0.35 + 0.65 * w)) * (1 - dry), dense = lerp(1, 0.5, cold), tint = V.lerp([1, 1, 1], V.lerp(srf.sky, [0.9, 0.95, 1], 0.55), cold * 0.8);
    if (dusty) { cover = Math.max(cover, 0.16 + 0.2 * hash01(b.seed, 47)); dense = 0.45; tint = V.lerp(srf.sand, [1, 1, 1], 0.3); }
    cover = lerp(cover * lerp(1, 0.75, cold), 0.8, thick); dense = lerp(dense, 1.5, thick); tint = V.lerp(tint, V.lerp(srf.sky, [1, 1, 1], 0.15), thick * 0.92);
    cover = lerp(cover, lerp(0.72, 1, a), ash) * thin; dense = lerp(dense, 2.2, ash); tint = V.lerp(tint, [0.13, 0.108, 0.1], ash);
    if (cover < 0.045) return none; return { cover, dense, tint, ash, fall: ash > 0.5 ? 1 : cold > 0.5 && w > 0.25 ? 2 : dusty ? 3 : 0 };
  }

  // Места ордена заняты: там не лежат находки и не бьют гейзеры
  const taken = (b, srf, more) => { const R = worldR(b); return d => !!srf.order && srf.order.sites.some(t => V.dist(t.dir, d) * R < t.T + more); };
  // Предметы: их координаты тоже не хранятся — только битовая маска собранных
  function items(b) {
    const out = [], r = new Rng(hash(b.seed, 6)), srf = surface(b), built = taken(b, srf, 5);
    for (let i = 0; i < b.deposits; i++) {
      // половина залежей — россыпью вокруг площадки, чтобы их было легко найти
      let d = i % 2 ? r.dir() : V.norm(V.mad(srf.siteDir, r.dir(), r.range(0.25, 0.6))); while (built(d)) d = r.dir();
      out.push({ kind: 'crystal', idx: i, dir: d, scale: r.range(0.8, 1.3), rot: r.next() * 6.28 });
    }
    if (b.grain >= 0) out.push({ kind: 'grain', idx: b.grain, dir: srf.grainDir, scale: 1, rot: 0 });
    for (let i = 0; i < 6; i++) { let d = V.norm(V.mad(srf.siteDir, r.dir(), r.range(0.15, 0.7))); while (built(d)) d = r.dir(); out.push({ kind: 'pod', idx: i, dir: d, scale: 1, rot: r.next() * 6.28 }); }
    return out;
  }

  // Вулканы и лавовые гейзеры. Кратеры берутся из тех же «кистей», которыми нарисован рельеф.
  function vents(b) {
    if (b.gas) return []; if (b.order === 6) return [{ kind: 'volcano', dir: At.DOOM, rad: 0.09, phase: 7, period: 38, seed: 1954, tall: 46 }]; const srf = surface(b), r = new Rng(hash(b.seed, 8)), out = [];
    for (const q of srf.brushes) if (q.type === BRUSH.VOLCANO) out.push({ kind: 'volcano', dir: q.dir, rad: q.rad, phase: r.next() * 40, period: r.range(26, 44), seed: r.int(9999), tall: lerp(42, 74, KS.smooth(0.1, 0.26, q.rad)) });
    const built = taken(b, srf, 4); for (let i = 0; i < (b.order === 4 ? 30 : 16); i++) out.push({ kind: 'geyser', dir: (() => { let d = i % 2 || b.order === 4 ? r.dir() : V.norm(V.mad(srf.siteDir, r.dir(), r.range(0.12, 0.6))); while (built(d)) d = r.dir(); return d; })(), rad: 0, phase: r.next() * 12, period: r.range(7, 13), seed: r.int(9999) });
    return out;
  }
  const HOT = 0.68; // с этой температуры планета вулканически активна
  // Сила извержения 0..1 в момент t: замкнутая формула, та же, что в шейдере частиц
  function ventPower(v, t) {
    const x = ((t + v.phase) % v.period) / v.period;
    return v.kind === 'geyser' ? KS.smooth(0.55, 0.6, x) * (1 - KS.smooth(0.8, 0.95, x)) : 0.25 + 0.75 * KS.smooth(0.35, 0.45, x) * (1 - KS.smooth(0.8, 0.98, x));
  }

  function kindLabel(b, live) {
    if (b.gas) return 'газовый гигант'; if (b.order !== undefined) return ORDERS[b.order].kind;
    const t = live ? live.temp : b.temp, a = live ? live.atm : b.atm, m = b.parent >= 0;
    if (t > 0.82) return m ? 'лавовая луна' : 'лавовый мир';
    if (a < 0.15) return m ? 'голая луна' : 'безвоздушный мир';
    if (t < 0.2) return m ? 'ледяная луна' : 'ледяной мир';
    if (habit(t, a) >= 2) return b.water > 0.75 ? 'мир-океан' : 'умеренный мир';
    return b.water > 0.75 ? 'водный мир' : t > 0.6 ? 'пустыня' : 'суровый мир';
  }

  KS.U = { SEED, STARS, CORE, FOUR, HELL, WAR, BOOK, BLAST, ORDERS, R_GAL, ARMS, TWIST, MAX_BODIES, MAX_BRUSH, BRUSH, CRYSTALS, CLASSES,
    star, starPos, starClass, system, bodyPos, surface, items, vents, clouds, clime, ventPower, HOT, habit, nation, axis, gates, PLACE, ERAS, worldR, home, grainStars, kindLabel };
})(typeof window !== 'undefined' ? window : globalThis);
