// Игра: три уровня (галактика, система, планета), полёт, посадка, ходьба, инструменты.
(function () {
  'use strict';
  const KS = window.KS, { U, D, V, M, M3, Qt, R, C, G, F, Ship, clamp, lerp, smooth } = KS;
  const SAVE = 'kosmosev.save.1', UM = F.UM, SHIP = 1;

  const DRIVE = [[6, 3, 0, 0, 0], [8, 8, 3, 0, 0], [6, 10, 8, 3, 0], [0, 8, 12, 8, 3], [0, 0, 12, 12, 8]];
  const BATTERY = [[6, 0, 2, 0, 0], [0, 8, 4, 2, 0], [0, 0, 8, 6, 3]];
  const HOLD = [[8, 2, 0, 0, 0], [6, 8, 0, 3, 0], [0, 8, 8, 4, 2]];
  const FALLOUT = [0.86, 1.05, 0.6]; // тон зелёного светофильтра Безмолвия
  const POST = [8, 4, 0, 0, 0];

  const g = {
    level: 'planet', t: 0, star: 0, body: 1, energy: 100, cargo: [0, 0, 0, 0, 0], samples: 1, grains: 0, won: false, hp: 100, hurtAt: -99,
    up: { drive: 0, battery: 0, hold: 0 }, seen: false, ship: Ship.DEFAULT, pilot: C.PILOT, mine: [], designs: [],
    sel: -1, hover: -1, route: null, auto: null, jump: null, travel: null, lock: 0,
    out: false, dive: null, slow: false, zv: 0, grow: 1, blend: null, glide: null, show: 1, shipAt: [0, 0, 0], // out и dive — плавный путь наружу и внутрь, blend и glide — остаток прежнего вида камеры и корабля
    gal: { yaw: 0.6, pitch: 0.75, dist: 34, to: 34, off: [0, 0, 0] }, gp: [0, 0, 0], docked: true,
    sc: { yaw: 0.5, pitch: 0.42, dist: 60, to: 60, min: 2, max: 100 }, sp: [0, 0, 0], sv: [0, 0, 0], dock: 0, wantDown: false,
    pl: { mode: 'fly', dir: [0, 1, 0], vel: [0, 0, 0], h: 9, hT: 9, alt: 100, cf: [1, 0, 0], cp: 0.4, cd: 15, cdT: 15, nose: [1, 0, 0], roll: 0, off: [0, 0, 0], beam: 0, target: null, goal: null, foot: null, ship: null, call: null, sun: [0, 1, 0], flash: 0 },
    keys: {}, mouse: { x: 0, y: 0, down: false, moved: 0 }, shipFwd: [1, 0, 0], shipPos: [0, 0, 0], thrust: 0
  };
  let canvas, stream, store, cam = null, UI, craft = null, pilot = null;

  const grainCount = () => { let n = 0; for (let i = 0; i < 5; i++) n += g.grains >> i & 1; return n; };
  const maxEnergy = () => 100 + g.up.battery * 60;
  const holdCap = () => 15 + g.up.hold * 15;
  const range = () => 8 + g.up.drive * 3.5 + grainCount();
  const starP = i => [R.starPos[i * 3], R.starPos[i * 3 + 1], R.starPos[i * 3 + 2]];
  const jumpCost = d => Math.ceil(d * 2.2);
  const nextGrain = () => { for (let i = 0; i < 5; i++) if (!(g.grains >> i & 1)) return i; return -1; };
  const canPay = c => c.every((n, i) => g.cargo[i] >= n);
  const pay = c => c.forEach((n, i) => { g.cargo[i] -= n; });
  const cur = () => stream.bodies && stream.bodies[g.body];
  const toast = (s, k) => UI.toast(s, k);
  const inSea = () => g.level === 'planet' && g.pl.mode === 'sea';
  const onFoot = () => g.level === 'planet' && g.pl.mode === 'foot';

  // --- сохранение: корабль + дельты. Галактика в файл не попадает.
  function save() {
    if (g.noSave) return;
    stream.commit(g.t);
    const o = { v: 1, at: Date.now(), t: Math.round(g.t), star: g.star, body: g.body, e: Math.round(g.energy), c: g.cargo, s: g.samples, gr: g.grains, up: g.up, won: g.won, d: D.b64.enc(store.pack()) };
    if (g.ship !== Ship.DEFAULT) o.sh = g.ship; if (g.pilot !== C.PILOT) o.pi = g.pilot; if (g.mine.length) o.my = g.mine; if (g.designs.length) o.de = g.designs;
    const s = JSON.stringify(o);
    try { localStorage.setItem(SAVE, s); } catch (e) { /* приватный режим: играем без сохранения */ }
    g.saveBytes = s.length;
  }
  const sane = d => { try { return !!d && !C.problem(d); } catch (e) { return false; } };
  function load() {
    try {
      const o = JSON.parse(localStorage.getItem(SAVE)); if (!o || o.v !== 1) return false;
      store = D.Store.unpack(D.b64.dec(o.d));
      // время шло и пока игра была закрыта: орбиты и оранжереи досчитаются формулой
      g.t = o.t + clamp((Date.now() - o.at) / 1000, 0, 8 * 3600);
      Object.assign(g, { star: o.star, body: o.body, energy: o.e, cargo: o.c, samples: o.s, grains: o.gr, up: o.up, won: o.won, seen: true });
      if (Ship.valid(o.sh)) g.ship = o.sh; if (sane(o.pi)) g.pilot = o.pi; g.mine = (o.my || []).filter(sane); g.designs = (o.de || []).map(d => sane(d) ? d : C.PRESETS[0]);
      return true;
    } catch (e) { return false; }
  }
  function reset() { localStorage.removeItem(SAVE); g.noSave = true; location.reload(); }

  // --- модели корабля и персонажа собираются из чертежей один раз
  function buildShip() { if (craft) craft.mesh.free(); const m = Ship.build(g.ship); craft = { m, mesh: G.mesh(m.attrs), speed: Ship.speed(g.ship) }; }
  function buildPilot() { if (pilot) pilot.mesh.free(); const m = C.mesh(g.pilot, 0.045), st = C.stats(g.pilot); pilot = { sk: m.sk, mesh: G.mesh(m.attrs, m.idx), st, tall: st.height * UM, bones: new Float32Array(C.RULE.bones * 12) }; }

  // --- Планета вложена в систему, система — в галактику. Это один мир в трёх масштабах:
  // при смене уровня камера и корабль пересчитываются в новые координаты, и картинка не прерывается.
  const NEST = () => 0.4 / stream.sys.extent; // сколько единиц галактики в единице системы
  const place = () => g.bodyPos = stream.bodies.map(e => U.bodyPos(stream.sys, e.body, g.t));
  const axes = c => [...c.right, ...c.up, ...V.mul(c.fwd, -1)];
  // поворот планеты в системе: солнце на её небе стоит там же, где звезда на самом деле
  function spinOf(e, pos) {
    const fr = u => { const y = V.tangent([0, 1, 0], u); return [...u, ...y, ...V.cross(u, y)]; }, a = fr(sunDir(e.body, e.lo.srf)), b = fr(V.norm(V.mul(pos, -1)));
    return M3.mul(b, [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]]);
  }
  function go(level) {
    g.level = level; g.hover = -1; g.sel = -1; g.route = null; g.show = 0; g.pl.beam = 0; g.pl.target = null; g.pl.goal = null;
    g.under = false; g.canDive = false; KS.A.level(level); UI.level();
  }
  function lens() { const c = g.sc; c.max = stream.sys.extent * 2.3; c.min = cur() ? cur().body.radius * 2.8 : stream.sys.radius * 2; return c; }
  // из галактики в систему
  function toSystem() {
    if (!stream.sys || stream.sys.i !== g.star) stream.expandSystem(g.star, g.t); if (g.body >= stream.bodies.length) g.body = 0;
    const c = lens(), k = NEST(), o = starP(g.star), old = R.inner(cam, M3.id(), k, o); place();
    c.yaw = g.gal.yaw; c.pitch = g.gal.pitch; c.dist = g.gal.dist / k; c.to = g.dive ? stream.sys.extent * 1.15 : g.gal.to / k; c.at = V.mul(g.gal.off, 1 / k);
    g.glide = { p: 0, rel: V.mul(V.sub(g.shipAt, o), 1 / k), up: [0, 1, 0], fwd: g.shipFwd, sun: true };
    Object.assign(g, { dive: null, travel: null, wantDown: false, auto: null, jump: null, dock: stream.bodies.length ? g.body : -1, sv: [0, 0, 0], blend: null }); if (g.dock < 0) g.sp = [stream.sys.radius * 2.5, 1, 0];
    cam = old; go('system'); const gb = stream.bodies.find(e => e.body.grain >= 0 && !(g.grains >> e.body.grain & 1));
    if (gb) toast(`Здесь первозерно. Оно на планете ${gb.body.name}`, 'gold');
  }
  // с планеты в систему; сама планета свернётся позже, когда станет маленькой
  function leavePlanet() {
    const p = stream.planet, e = p.e, L = g.pl, ps = place()[g.body], Q = spinOf(e, ps), k = e.body.radius / p.R, old = R.outer(cam, Q, k, ps), v = V.sub(old.eye, ps), l = V.len(v), c = lens();
    c.at = ps; c.dist = l; c.yaw = Math.atan2(v[2], v[0]); c.pitch = clamp(Math.asin(v[1] / l), -1.2, 1.45); c.to = Math.max(18, e.body.radius * 9);
    g.glide = { p: 0, rel: V.mul(M3.v(Q, g.shipAt), k), up: M3.v(Q, L.dir), fwd: M3.v(Q, L.nose) }; g.shipFwd = V.tangent(g.glide.fwd, [0, 1, 0]);
    g.blend = { p: 0, q: Qt.from(axes(old)), eye: old.eye }; Object.assign(g, { travel: null, wantDown: false, dive: null, dock: g.body, sv: [0, 0, 0] }); if (g.out === 'system') g.out = false;
    cam = old; go('system');
  }
  // из системы в галактику; система свернётся позже, когда станет точкой
  function toGalaxy() {
    const c = g.gal, k = NEST(), o = starP(g.star), old = R.outer(cam, M3.id(), k, o); if (stream.planet) stream.collapsePlanet();
    g.gp = o; g.docked = true; c.yaw = g.sc.yaw; c.pitch = g.sc.pitch; c.dist = g.sc.dist * k; c.to = g.out === 'all' ? 225 : g.out ? 30 : clamp(g.sc.to * k, 1, 230); if (g.out !== 'all') g.out = false; c.off = V.mul(g.sc.at, k); // взгляд доводится до звезды плавно
    g.glide = { p: 0, rel: V.mul(g.shipAt, k), up: [0, 1, 0], fwd: g.shipFwd }; g.dive = g.blend = g.travel = null; g.wantDown = false; cam = old; go('galaxy'); save();
  }
  function sunDir(b, srf) {
    const s = (srf || U.surface(b)).siteDir, a = Math.atan2(s[2], s[0]) - 0.5 + g.t * b.spin;
    return V.norm([Math.cos(a), 0.28, Math.sin(a)]);
  }
  // из системы (или сразу после загрузки) к поверхности: туда, куда смотрит камера
  function enterPlanet() {
    const e = cur(); if (!e) return; const p = ready(), b = e.body, L = g.pl, site = e.lo.srf.siteDir; L.sun = sunDir(b, e.lo.srf); let old = null;
    if (cam) { const ps = place()[g.body], Q = spinOf(e, ps), k = b.radius / p.R; old = R.inner(cam, Q, k, ps); g.blend = { p: 0, q: Qt.from(axes(old)), eye: old.eye }; g.glide = { p: 0, rel: V.mul(M3.tv(Q, V.sub(g.shipAt, ps)), 1 / k), up: M3.tv(Q, [0, 1, 0]), fwd: M3.tv(Q, g.shipFwd) }; }
    const from = old ? V.norm(old.eye) : site; let d = V.norm(V.mad(site, V.anyTangent(site), 0.09)), aim = site; e.live.lifeV = e.live.life; if (!b.gas) p.populate(g.t, bite);
    // садимся у травоядных на дневной стороне; если рядом их нет — там, где светло
    const lit = d => V.dot(d, L.sun), town = p.civ && p.civ.cities.filter(q => lit(q.c) > 0.2).sort((x, y) => V.dist(x.c, from) - V.dist(y.c, from))[0];
    const herd = !town && p.fauna && p.fauna.herds.filter(h => !h.s.pred && !h.host && V.dot(h.home, L.sun) > 0.25 && V.dist(h.home, from) < 1.5).sort((x, y) => V.dist(x.home, from) - V.dist(y.home, from))[0];
    if (town) { aim = town.c; const back = V.tangent(V.add(V.tangent(V.sub(from, aim), aim), V.mul(L.sun, 0.7)), aim); d = V.norm(V.mad(aim, back, (town.T + 13) / p.R)); }
    else if (herd) { aim = herd.goal; const back = V.tangent(V.add(V.tangent(V.sub(site, aim), aim), V.mul(L.sun, 0.7)), aim); d = V.norm(V.mad(aim, back, 17 / p.R)); }
    else if (old) { d = V.dot(from, L.sun) > 0.25 ? from : V.norm(V.mad(L.sun, from, 0.6)); aim = V.norm(V.mad(d, old.up, 0.3)); } else if (V.dot(d, L.sun) < 0.15) d = V.norm(V.mad(L.sun, site, 0.4));
    const f = V.tangent(V.dist(aim, d) > 0.02 ? V.sub(aim, d) : V.anyTangent(d), d);
    Object.assign(L, { mode: 'fly', dir: d, vel: [0, 0, 0], cf: f, nose: f, roll: 0, cp: 0.95, cpT: 0.42, cd: p.R * 1.9, cdT: b.gas ? 70 : 15, h: p.R * 0.2, hT: b.gas ? 40 : 8, alt: p.R * 1.2, off: [0, 0, 0], offFrom: null, foot: null, ship: null, call: null, an: null, goal: null, trunkAt: null });
    Object.assign(g, { dive: null, out: false, travel: null, wantDown: false, dock: g.body, slow: true, lock: performance.now() + 1500 }); if (old) cam = old; go('planet');
    if (e.live.post) { const s = D.stock(e.live, g.t); if (s) toast(`Оранжерея вырастила ${s} крист. Забери их у куполов`, 'gold'); }
  }
  // подробная планета под кораблём: разворачивается ещё на подлёте
  function ready() { const p = stream.planet; return p && p.e === cur() ? p : stream.expandPlanet(g.body); }
  // Esc: уровнем выше. Повторное нажатие в пути — ещё выше
  function up() {
    if (inSea()) return surface(up);
    g.dive = null; if (g.level === 'galaxy') return halt();
    g.slow = true; if (g.level === 'planet' && g.pl.mode !== 'fly') board(true); g.out = g.out === 'all' ? 'all' : g.level === 'planet' && !g.out ? 'system' : 'galaxy';
  }
  // прервать маршрут: корабль долетит до ближайшей звезды на пути и останется у неё
  function halt() { if (!g.auto) return; g.auto = null; g.waiting = false; toast(g.jump ? `Остановимся у звезды ${U.star(g.jump.to).name}` : 'Маршрут отменён'); UI.card(); }
  function down() {
    if (g.level === 'galaxy') { if (!g.jump) { g.auto = null; g.out = false; g.dive = 'system'; g.slow = true; } }
    else if (g.level === 'system' && !g.travel) descend();
  }
  // ближайшее тело к кораблю; skip — не считать его
  function nearBody(skip) { let b = -1, bd = 1e9; stream.bodies.forEach((e, i) => { if (i === skip) return; const d = V.dist(U.bodyPos(stream.sys, e.body, g.t), g.shipPos) - e.body.radius; if (d < bd) { bd = d; b = i; } }); return b; }
  function descend() { const i = g.sel >= 0 ? g.sel : g.dock >= 0 ? g.dock : nearBody(); if (i < 0) return toast('Садиться некуда: планет нет'); g.slow = true; if (i === g.dock) g.dive = 'planet'; else { flyTo(i); g.wantDown = true; } }

  // --- кнопки R, F, G, Esc
  function keyR() {
    g.out = false; g.dive = null;
    if (g.level === 'galaxy') { if (g.jump) return; const o = g.gp; let b = -1, bd = 1e9; for (let i = 0; i < U.STARS; i++) if (!store.isVisited(i) && !(g.docked && i === g.star)) { const d = V.dist(starP(i), o); if (d < bd) { bd = d; b = i; } } if (b < 0) return toast('Все звёзды уже посещены'); g.sel = -1; g.route = null; g.auto = plan(b) || [b]; toast(`Курс на звезду ${U.star(b).name}`); }
    else if (g.level === 'system') { if (g.travel) return; const i = nearBody(g.dock); if (i >= 0) { flyTo(i); toast(`Курс на ${stream.bodies[i].body.name}`); } }
    else if (g.pl.mode === 'foot') { g.pl.goal = { dir: g.pl.ship.dir, ship: true }; toast('Идём к кораблю'); }
    else if (g.pl.mode === 'fly') {
      const p = stream.planet, L = g.pl; let b = null, bd = 1e9; if (g.beamOn) return;
      for (const it of p.items) if (alive(it)) { const d = V.dist(it.dir, L.dir) * (it.kind === 'grain' ? 0.4 : 1); if (d * p.R > 3.5 && d < bd) { bd = d; b = it; } }
      if (!b) return toast('Здесь больше нечего собирать'); L.goal = { dir: b.dir, it: b }; toast(b.kind === 'crystal' ? `Летим к кристаллу: ${U.CRYSTALS[p.e.body.crystal].name}` : ({ pod: 'Летим к стручку', spire: 'Летим к поющей друзе', ember: 'Летим к раскалённому слитку', shard: 'Летим к упавшему камню' })[b.kind] || 'Летим к первозерну');
    }
  }
  // T: к ближайшему поселению. Если ты уже над ним — к следующему
  function keyT() {
    const L = g.pl, p = stream.planet; if (g.level !== 'planet') return; if (!p.civ) return toast('На этой планете никто не построил ни дома'); if (inSea()) return surface(keyT); if (L.mode !== 'fly') return toast('Сначала взлети: F'); if (g.beamOn) return;
    const S = g.seenTowns && g.seenTowns.civ === p.civ ? g.seenTowns : g.seenTowns = { civ: p.civ, l: [] }, C = p.civ.towns, dist = t => V.dist(t.c, L.dir) * p.R - t.T; for (const t of C) if (dist(t) < 14 && !S.l.includes(t)) S.l.push(t); let b = null, bd = 1e9; if (S.l.length >= C.length) S.l = C.filter(t => dist(t) < 14); for (const t of C) { const d = dist(t); if (!S.l.includes(t) && d < bd) { bd = d; b = t; } } if (!b) return toast('Ты уже на месте'); // уже виденные места по второму разу не предлагаем, пока не обойдём все
    g.out = false; g.dive = null; L.goal = { dir: V.norm(V.mad(b.c, V.tangent(V.sub(L.dir, b.c), b.c), (b.T + 7) / p.R)), town: b }; toast('Летим к ' + KS.Places.title(b)[1] + `: ${p.civ.n.people}`);
  }
  function keyF() {
    if (inSea()) return toast('Под водой не выйти. Сначала всплыви: V');
    g.out = false;
    if (g.level === 'galaxy') down(); else if (g.level === 'system') { if (!g.travel) descend(); }
    else if (g.pl.mode === 'fly') land(); else if (g.pl.mode === 'foot') { const L = g.pl, d = V.dist(L.foot.dir, L.ship.dir) * stream.planet.R; if (L.call) return; if (d < 2.6) board(); else callShip(); }
  }
  function keyG() { if (inSea()) return surface(keyG); if (g.level === 'planet' && g.pl.mode !== 'fly') board(true); g.dive = null; g.out = 'all'; g.slow = true; }
  function stepOut(dt) { // плавный путь через все уровни
    const near = (c, p) => { c.pitch = lerp(c.pitch, p, 1 - Math.exp(-dt * 1.4)); };
    if (g.level === 'planet') { if (g.out) { const L = g.pl, Rp = stream.planet.R; L.cdT = Rp * 5; L.hT = Rp * 0.7; L.cpT = 0.9; } }
    else if (g.level === 'system') { const c = g.sc; if (g.out) c.to = c.max * 8; if (g.dive) { if (g.dock < 0 || g.travel) g.dive = null; else c.to = c.min * 0.2; } if (g.slow && !g.mouse.down) near(c, 0.42); }
    else { const c = g.gal; if (g.out) { c.to = 225; if (c.dist > 210) g.out = false; } if (g.dive) c.to = 0.1; if (g.slow && !g.mouse.down) near(c, g.out ? 1.1 : 0.75); }
  }
  // Масштаб меняется с ограниченной скоростью, и она переходит с уровня на уровень вместе с камерой
  function scaleTo(dist, to, dt) {
    const d = Math.log(to / dist), top = g.slow ? 2.6 : 7; g.zv = lerp(g.zv, clamp(d * (g.slow ? 3 : 6), -top, top), 1 - Math.exp(-dt * (g.slow ? 7 : 14)));
    if (g.slow && !g.out && !g.dive && Math.abs(d) < 0.03) g.slow = false; return dist * Math.exp(g.zv * dt);
  }
  // Камера уровня с остатком прежнего вида. F — точка, вокруг которой идёт переход: центр планеты
  function look(eye, at, up, near, far, F, dt, low) {
    if (g.quake > 0.003) { const j = V.mul(up, Math.sin(g.t * 41) * g.quake * 0.07); eye = V.add(eye, j); at = V.add(at, V.mul(j, 0.4)); g.quake *= Math.exp(-dt * 7); } // великан ступил рядом
    cam = R.camera(eye, at, up, near, far); const B = g.blend; if (!B) return; if ((B.p += dt / 1.6) >= 1) { g.blend = null; return; }
    const rel = (m, e) => M3.tv(m, V.sub(F, e)), m1 = axes(cam), f1 = rel(m1, eye), l1 = V.len(f1); if (!B.dir) { const f = rel(M3.quat(B.q), B.eye), l = V.len(f); B.dir = V.mul(f, 1 / l); B.k = l / l1 * Math.exp(g.zv * dt); }
    const k = ease(B.p), m = M3.quat(Qt.slerp(B.q, Qt.from(m1), k)), d = V.norm(V.lerp(B.dir, V.mul(f1, 1 / l1), k)); let e = V.sub(F, V.mul(M3.v(m, d), l1 * Math.pow(B.k, 1 - k)));
    if (low) { const n = V.norm(e), h = low(n); if (V.len(e) < h) e = V.mul(n, h); }
    cam = R.camera(e, V.sub(e, [m[6], m[7], m[8]]), [m[3], m[4], m[5]], near, far);
  }
  // Корабль на экране: после смены уровня доплывает до своего нового места, огибая планету или звезду (точку C)
  function glide(pos, up, fwd, C, dt) {
    const S = g.glide; if (!S || (S.p += dt / 1.5) >= 1) { g.glide = null; g.shipAt = pos; return [pos, up, fwd]; }
    const k = ease(S.p), b = V.sub(pos, C), la = V.len(S.rel), lb = V.len(b), dir = turn(la > 1e-9 ? V.mul(S.rel, 1 / la) : [0, 1, 0], lb > 1e-9 ? V.mul(b, 1 / lb) : [0, 1, 0], k);
    g.shipAt = V.mad(C, dir, lerp(la, lb, k)); return [g.shipAt, turn(S.up, up, k), turn(S.fwd, fwd, k)];
  }
  // размер корабля на экране постоянен, пока он не подлетит к камере вплотную
  const shipSize = p => V.dist(p, cam.eye) * 0.018;

  // --- маршрут: Дейкстра по звёздам в радиусе прыжка
  function plan(to) {
    const r = range(), P = R.starPos, n = U.STARS, dist = new Float32Array(n).fill(1e9), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    dist[g.star] = 0;
    for (; ;) {
      let a = -1, bd = 1e9; for (let i = 0; i < n; i++) if (!done[i] && dist[i] < bd) { bd = dist[i]; a = i; }
      if (a < 0) return null; if (a === to) break; done[a] = 1;
      for (let i = 0; i < n; i++) {
        if (done[i]) continue; const x = P[i * 3] - P[a * 3], y = P[i * 3 + 1] - P[a * 3 + 1], z = P[i * 3 + 2] - P[a * 3 + 2], q = Math.sqrt(x * x + y * y + z * z);
        if (q <= r && bd + q + 1.5 < dist[i]) { dist[i] = bd + q + 1.5; prev[i] = a; } // +1.5 — штраф за лишний прыжок
      }
    }
    const path = []; for (let i = to; i !== g.star; i = prev[i]) path.unshift(i); return path;
  }
  function select(i) { g.sel = i; g.route = g.level === 'galaxy' && i >= 0 && i !== g.star ? plan(i) : null; UI.card(); }
  function launch() {
    if (g.sel < 0) return;
    if (g.level === 'galaxy') { if (g.sel === g.star && g.docked) return down(); g.dive = null; g.auto = g.route && g.route.length ? g.route.slice() : [g.sel]; g.sel = -1; g.route = null; UI.card(); return; }
    if (g.level === 'system') { if (g.sel === g.dock && !g.travel) descend(); else flyTo(g.sel); }
  }
  function flyTo(i) {
    if (g.travel && g.travel.to === i) return; const d = V.dist(g.shipPos, U.bodyPos(stream.sys, stream.bodies[i].body, g.t));
    g.travel = { p: 0, to: i, from: g.shipPos.slice(), dur: clamp(d / (22 * craft.speed), 0.7, 3.2) }; g.dock = -1; g.body = i; g.sel = -1; g.wantDown = false; g.dive = null; g.sc.to = Math.min(g.sc.to, Math.max(18, stream.bodies[i].body.radius * 9)); UI.card(); KS.A.blip([220, 330]);
  }
  function arrive(i) { // корабль встал у звезды
    g.star = i; g.body = 0; g.docked = true; store.visit(i); UI.level(); KS.A.blip([330, 440]);
    if (i === U.CORE) { if (grainCount() === 5 && !g.won) { g.won = true; UI.finale(); } else if (!g.won) toast('Сердцевина спит. Ей нужны пять первозёрен'); }
    save();
  }
  function stepJump(dt) {
    if (!g.jump && g.auto && g.auto.length) {
      const to = g.auto[0], d = V.dist(g.gp, starP(to)), far = d > range() + 0.5, c = far || d < 0.6 ? 0 : jumpCost(d);
      if (g.energy >= c) { g.energy -= c; g.jump = { to, from: g.gp.slice(), p: 0, dur: far ? d / (4.5 * craft.speed) : 0.5 + d * 0.06 }; g.docked = false; g.auto.shift(); g.waiting = false; if (far) toast('Дальше предела прыжка: летим к звезде медленно'); KS.A.blip([165, 247, 330], 0.4); }
      else if (!g.waiting) { g.waiting = true; toast('Мало энергии: корабль копит свет звезды и продолжит сам'); }
    }
    if (!g.jump) return;
    g.jump.p += dt / g.jump.dur; const q = starP(g.jump.to); g.shipFwd = V.dist(q, g.jump.from) > 0.01 ? V.norm(V.sub(q, g.jump.from)) : g.shipFwd; g.gp = V.lerp(g.jump.from, q, ease(clamp(g.jump.p, 0, 1)));
    if (g.jump.p >= 1) { const to = g.jump.to; g.jump = null; g.star = to; store.visit(to); if (!g.auto || !g.auto.length) { g.auto = null; arrive(to); } else g.docked = true; }
  }

  // --- инструменты на планете
  const TOOLS = [
    { id: 'heat', label: 'Нагреть', d: [0.06, 0] }, { id: 'cool', label: 'Остудить', d: [-0.06, 0] },
    { id: 'thick', label: 'Сгустить воздух', d: [0, 0.06] }, { id: 'thin', label: 'Разредить воздух', d: [0, -0.06] },
    { id: 'sow', label: 'Посеять жизнь' }, { id: 'post', label: 'Вырастить оранжерею' }
  ];
  function setLife(s, n) { const k = D.stock(s, g.t); s.life = n; if (s.post) s.postT = g.t - k * D.YIELD / Math.max(1, n); }
  function tool(i) {
    if (g.level !== 'planet') return; const e = cur(), b = e.body, s = e.live, T = TOOLS[i]; if (!T) return; if (inSea()) return toast('Из-под воды инструменты не работают. Всплыви: V');
    if (b.gas) return toast('У газового гиганта нет поверхности. Зато здесь быстро копится энергия');
    if (T.d) {
      if (g.energy < 6) return toast('Не хватает энергии: нужно 6');
      g.energy -= 6; D.advance(b, s, g.t);
      s.temp = clamp(s.temp + T.d[0], 0, 1); s.atm = clamp(s.atm + T.d[1], 0, 1); s.envT = g.t;
      const h = U.habit(s.temp, s.atm); if (s.life > h) { setLife(s, h); toast('Климат стал хуже: часть растений погибла', 'bad'); }
      KS.A.blip([T.d[0] + T.d[1] > 0 ? 392 : 294]);
    } else if (T.id === 'sow') {
      const h = U.habit(s.temp, s.atm);
      if (g.samples < 1) return toast('Нет образцов. Собери стручки лучом на живой планете');
      if (s.life >= 3) return toast('Здесь уже полный расцвет');
      if (s.life >= h) return toast(h ? 'Для следующей ступени климат нужно приблизить к середине шкал' : 'Растения не приживутся: сначала исправь климат');
      g.samples--; setLife(s, s.life + 1); toast(['', 'Первые ростки прижились. Климат теперь удерживается сам', 'Появились рощи', 'Полный расцвет!'][s.life], 'good'); KS.A.blip([392, 494, 587, 784]);
    } else {
      if (s.post) return toast('Оранжерея здесь уже есть');
      if (s.life < 1) return toast('Оранжерее нужна живая планета: сначала посей жизнь');
      if (!canPay(POST)) return toast('Не хватает кристаллов: ' + UI.cost(POST));
      pay(POST); s.post = true; s.postT = g.t; toast('Оранжерея проросла. Она работает и без тебя', 'good'); KS.A.blip([262, 330, 392, 523]);
    }
    save(); UI.card();
  }
  function harvest() {
    const e = cur(), s = e.live, k = D.stock(s, g.t), c = e.body.crystal, n = Math.min(k, holdCap() - g.cargo[c]);
    if (n <= 0) return toast(k ? 'Трюм для этого кристалла полон' : 'Урожай ещё не созрел');
    g.cargo[c] += n; s.postT = k >= D.STORE_CAP ? g.t - (k - n) * D.YIELD / Math.max(1, s.life) : s.postT + n * D.YIELD / Math.max(1, s.life);
    toast(`+${n} ${U.CRYSTALS[c].name}`, 'good'); KS.A.blip([523, 659]); save();
  }
  // Кристаллы от диковин. false — трюм полон
  function gift(n) { const b = cur().body, k = Math.min(n, holdCap() - g.cargo[b.crystal]); if (k <= 0) return 0; g.cargo[b.crystal] += k; return k; }
  const plus = k => `+${k} ${U.CRYSTALS[cur().body.crystal].name}`;
  function collectSight(it) {
    const s = cur().live, S = stream.planet.sights, c = cur().body.crystal, full = g.cargo[c] >= holdCap(); g.pl.beam = 0; g.pl.target = null;
    const last = it.kind !== 'spire' || S.whole(it.ring, { done: s.done | 1 << it.idx }); if (full && last) { g.pl.full = true; return toast('Трюм полон. Потрать кристаллы на рост корабля (U)'); }
    if (it.kind === 'shard') { it.on = false; toast(plus(gift(1)) + ' из упавшего камня', 'good'); KS.A.blip([392, 587, 784]); return save(); }
    s.done |= 1 << it.idx; it.flash = 1;
    if (it.kind === 'ember') { toast(plus(gift(2)) + ': корка лопнула', 'good'); KS.A.boom(0.35); KS.A.blip([523, 784]); }
    else if (last) { toast(plus(gift(5)) + ': все друзы поют вместе', 'gold'); KS.A.blip(KS.Sights.TUNE, 0.9); it.ring.sing = -2; }
    else { const n = it.ring.list.filter(q => !alive(q)).length; toast(`Друза запела: ${n} из ${it.ring.list.length}`); KS.A.blip([KS.Sights.TUNE[it.note]], 1.1); }
    save();
  }
  function collect(it) {
    const e = cur(), s = e.live, b = e.body; if (it.ring || it.kind === 'ember' || it.kind === 'shard') return collectSight(it);
    if (it.kind === 'crystal') {
      if (g.cargo[b.crystal] >= holdCap()) { g.pl.beam = 0; g.pl.full = true; return toast('Трюм полон. Потрать кристаллы на рост корабля (U)'); }
      g.cargo[b.crystal]++; s.taken |= 1 << it.idx; s.takenT = g.t; KS.A.blip([523 + b.crystal * 60, 784]);
    } else if (it.kind === 'pod') {
      if (g.samples >= 9) { g.pl.full = true; return toast('Больше девяти образцов не унести'); }
      g.samples++; s.pods |= 1 << it.idx; s.podsT = g.t; toast('+1 образец жизни', 'good'); KS.A.blip([440, 554, 659]);
    } else {
      g.grains |= 1 << it.idx; s.grain = true; const n = grainCount();
      toast(n < 5 ? `Первозерно ${n} из 5. Дальность прыжка выросла` : 'Все пять первозёрен собраны. Лети к Сердцевине!', 'gold'); KS.A.blip([262, 330, 392, 523, 659], 0.7);
    }
    g.pl.beam = 0; g.pl.target = null; save();
  }
  const alive = it => {
    const s = cur().live; if (it.kind === 'spire' || it.kind === 'ember' || it.kind === 'shard') return KS.Sights.alive(it, s);
    return it.kind === 'crystal' ? !(s.taken >> it.idx & 1) : it.kind === 'pod' ? s.life > 0 && it.idx < s.life * 2 && !(s.pods >> it.idx & 1) : !s.grain && !(g.grains >> it.idx & 1);
  };
  function buy(kind) {
    const L = { drive: DRIVE, battery: BATTERY, hold: HOLD }[kind], c = L[g.up[kind]];
    if (!c || !canPay(c)) return; pay(c); g.up[kind]++; toast('Корабль вырос', 'good'); KS.A.blip([330, 415, 494, 659]); save(); UI.shop();
  }

  // --- редакторы
  const canRelease = () => g.level === 'planet' && !cur().body.gas && cur().live.life > 0;
  function openShip(d0) { if (KS.E.active) return; g.keys = {}; KS.E.open('ship', d0 && d0.parts ? d0 : g.ship, d => { g.ship = d; buildShip(); if (g.pl && g.pl.mode === 'foot' && !g.pl.call) moor(); save(); toast('Корабль пересобран', 'good'); }); }
  function openBeast(d0) {
    if (KS.E.active) return; g.keys = {};
    KS.E.open('beast', d0 && d0.spine ? d0 : g.mine[g.mine.length - 1] || C.PRESETS[0], (d, act) => {
      if (act === 'pilot') { g.pilot = d; buildPilot(); toast(`Теперь ты — ${d.name}`, 'good'); }
      else {
        const i = g.mine.findIndex(q => q.name === d.name); if (i >= 0) g.mine.splice(i, 1); g.mine.push(d); if (g.mine.length > 12) g.mine.shift();
        if (act === 'release') { const j = JSON.stringify(d); let di = g.designs.findIndex(q => JSON.stringify(q) === j); if (di < 0) di = g.designs.push(d) - 1; const s = cur().live; s.kin = di + 1; stream.planet.populate(g.t, bite); const near = stream.planet.fauna.animals.filter(a => a.s.g.name === d.name).map(a => V.dist(a.dir, g.pl.dir) * stream.planet.R / UM); toast(`${d.name}: стадо выпущено${near.length ? `, до него ${Math.round(Math.min(...near) / 10) * 10} м` : ''}`, 'good'); } else toast(`${d.name}: чертёж сохранён`, 'good');
      }
      save();
    });
  }

  // --- посадка, выход, взлёт
  function shipFits(p, d) {
    if (p.height(d) < 0.3 || V.dot(p.normal(d), d) < 0.93 || p.trunks(d, 1.9, true).length || p.solid.push(d, p.ground(d), 1.4, 1.6) !== d) return false;
    if (p.civ) { const x = V.anyTangent(d), z = V.cross(d, x); for (let i = 0; i < 9; i++) { const q = i ? V.norm(V.add(d, V.add(V.mul(x, Math.cos(i * 0.785) * 1.5 / p.R), V.mul(z, Math.sin(i * 0.785) * 1.5 / p.R)))) : d; if (p.civ.paved(q)) return false; } } // не на крыши, не на грядки и не на дорогу
    if (p.e.live.post && V.dist(d, p.siteDir) * p.R < 4) return false; return !p.vents.some(v => V.dist(v.dir, d) * p.R < (v.kind === 'volcano' ? v.rad * p.R * 0.4 : 2));
  }
  function findSpot(d0, r0, r1) { const p = stream.planet, x = V.anyTangent(d0), z = V.cross(d0, x); for (let r = r0; r <= r1; r += 1.3) { const n = r < 0.1 ? 1 : Math.ceil(r * 4); for (let i = 0; i < n; i++) { const a = i / n * 6.2832 + r, d = V.norm(V.add(d0, V.add(V.mul(x, Math.cos(a) * r / p.R), V.mul(z, Math.sin(a) * r / p.R)))); if (shipFits(p, d)) return d; } } return null; }
  function land() {
    const p = stream.planet, L = g.pl; if (p.e.body.gas) return toast('У газового гиганта нет поверхности: садиться некуда');
    const to = findSpot(L.dir, 0, 26); if (!to) return toast('Здесь не сесть: внизу вода или крутой склон', 'bad');
    L.mode = 'land'; L.goal = null; L.an = { p: 0, from: L.dir, alt: L.alt, to, dur: clamp(1 + (L.alt - p.ground(to)) * 0.03, 1.1, 2.6) }; L.vel = [0, 0, 0]; L.beam = 0; KS.A.blip([330, 247, 196], 0.3); UI.level();
  }
  const restR = d => stream.planet.ground(d) - craft.m.bottom * SHIP - 0.03;
  // Корабль на стоянке — такое же твёрдое тело, как дом: пешком его обходят, а не проходят насквозь
  function moor() {
    const p = stream.planet, S = g.pl.ship; if (!S) { p.solid.extra = []; return; } if (!craft.hull) { const P = Array.from(craft.m.pos); for (let i = 1; i < P.length; i += 3) P[i] -= craft.m.bottom; craft.hull = new KS.Solid.Thing(KS.Solid.now(KS.Solid.cut(P, {}))); }
    const up = p.normal(S.dir); p.solid.extra = [craft.hull.set(V.mad(V.mul(S.dir, restR(S.dir)), up, craft.m.bottom * SHIP), V.tangent(S.fwd, up), up, SHIP)];
  }
  function disembark() {
    const p = stream.planet, L = g.pl, d = L.an.to, side = V.cross(d, L.nose); L.ship = { dir: d, fwd: V.tangent(L.nose, d) }; L.an = null;
    const e = [1.5, -1.5, 2.1, -2.1].map(k => V.norm(V.mad(d, side, k / p.R))).find(q => p.height(q) > 0.05 && p.solid.push(q, p.ground(q), 0.16, pilot.tall) === q) || V.norm(V.mad(d, side, 1.5 / p.R)), before = L.at;
    L.foot = { dir: e, fwd: V.tangent(V.sub(e, d), e), v: [0, 0, 0], r: p.solid.floor(e, p.ground(e), true), vy: 0, onG: true, swim: false, phase: 0, gait: 0, run: 0, yaw: 0 }; moor();
    { // камера встаёт туда, где её не заслонит крыло или стена: поворачивается как можно меньше
      const at = V.mul(e, L.foot.r + pilot.tall * 0.72), f = V.tangent(L.cf, e), x = V.cross(e, f), way = a => V.add(V.mul(f, Math.cos(a)), V.mul(x, Math.sin(a))); let m = -1, a0 = 0; L.face = null;
      for (const a of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2, -2]) { const k = p.solid.ray(at, V.mad(V.mad(at, e, 0.72), way(a), -2.5), 0.25); if (k > m + 0.05) { m = k; a0 = a; } if (m > 0.98) break; } if (a0) L.face = way(a0);
    }
    L.mode = 'foot'; L.dir = e; L.cdT = 2.6; L.cpT = 0.28; g.hp = Math.max(g.hp, 60); if (before) { L.offFrom = before; } KS.A.blip([262, 392], 0.2); UI.level();
  }
  function board(quiet) {
    const p = stream.planet, L = g.pl; if (L.mode === 'fly') return; const d = L.ship ? L.ship.dir : L.an.to;
    L.offFrom = L.at; L.mode = 'fly'; L.dir = d; L.alt = restR(d); L.h = 1; L.hT = 7; L.cdT = 13; L.cpT = 0.38; L.nose = L.ship ? V.tangent(L.ship.fwd, d) : L.nose; L.cf = V.tangent(L.cf, d); L.vel = [0, 0, 0]; L.foot = L.ship = L.call = L.an = L.goal = null; moor(); if (!quiet) KS.A.blip([196, 262, 392], 0.3); UI.level();
  }
  function callShip() {
    const L = g.pl, to = findSpot(L.foot.dir, 2, 14); if (!to) return toast('Кораблю негде сесть рядом. Отойди на ровное место', 'bad');
    L.call = { p: 0, from: L.ship.dir, to, dur: clamp(V.dist(L.ship.dir, to) * stream.planet.R / 22, 1.2, 6) }; stream.planet.solid.extra = []; toast('Корабль летит к тебе'); KS.A.blip([392, 494, 392], 0.2);
  }
  function hurt(n) { g.hp -= n; g.hurtAt = g.t; if (g.hp > 0) return; g.hp = 60; g.energy = Math.max(0, g.energy - 20); board(true); toast('Корабль подхватил тебя без сознания. Потрачено 20 энергии', 'bad'); KS.A.blip([196, 147, 110], 0.5); }
  function bite(n, a) {
    const L = g.pl, F1 = L.foot; if (!F1) return; F1.v = V.add(F1.v, V.mul(V.tangent(V.sub(F1.dir, a.dir), F1.dir), 2)); F1.goal = null; KS.A.blip([147, 110], 0.18);
    if (g.t - (g.biteSay || -9) > 4) { g.biteSay = g.t; toast(`${a.s.g.name} нападает! X — вспышка, Shift — бежать`, 'bad'); } hurt(n);
  }
  function flash() {
    const L = g.pl; if (!onFoot()) return; if (L.flash > -3) return; if (g.energy < 8) return toast('Не хватает энергии: нужно 8'); g.energy -= 8; L.flash = 1; L.flashNow = true; KS.A.blip([988, 1319], 0.15);
  }
  function useNear() { // E пешком: взять предмет или урожай
    const L = g.pl; if (L.pick) collect(L.pick); else if (g.nearSite && cur().live.post) harvest();
  }

  // --- обновление и отрисовка уровней
  function regen(dt) {
    let k = g.level === 'galaxy' ? 1.2 : 1.6;
    if (g.level === 'planet') { const e = cur(); if (e.body.gas) k = 12; else if (e.live.post) k = 6; }
    g.energy = Math.min(maxEnergy(), g.energy + dt * k); if (g.t - g.hurtAt > 6) g.hp = Math.min(100, g.hp + dt * 5);
  }
  const orbitEye = (at, c, dist) => [at[0] + Math.cos(c.yaw) * Math.cos(c.pitch) * dist, at[1] + Math.sin(c.pitch) * dist, at[2] + Math.sin(c.yaw) * Math.cos(c.pitch) * dist];
  const ease = p => p * p * (3 - 2 * p);
  const axis = (a, b) => (g.keys[a] ? 1 : 0) - (g.keys[b] ? 1 : 0), fast = () => g.keys.ShiftLeft || g.keys.ShiftRight;
  // Движение по нажатию (галочка внизу экрана): зажал верхнюю половину — вперёд, нижнюю — назад, ведёшь вбок — поворот. Короткое нажатие остаётся выбором.
  // На устройстве без мыши галочка сначала стоит: иначе там не сдвинуться с места
  const PRESS = 'kosmosev.press', recall = () => { try { const q = localStorage.getItem(PRESS); if (q) return q === '1'; } catch (e) { /* приватный режим */ } return matchMedia('(hover: none) and (pointer: coarse)').matches; };
  function setPress(on) { g.press = !!on; g.mouse.go = 0; try { localStorage.setItem(PRESS, on ? '1' : '0'); } catch (e) { /* приватный режим */ } if (g.level !== 'galaxy' || !on) toast(on ? 'Зажми верхнюю половину экрана — вперёд, нижнюю — назад. Веди в сторону, чтобы повернуть' : 'Движение по нажатию выключено'); else toast('Работает в системе и на планете. Между звёздами летают нажатием на звезду'); UI.level(); }
  const held = () => { const m = g.mouse; return g.press && m.down && m.go && g.level !== 'galaxy' && performance.now() - m.t0 > (g.level === 'planet' ? 130 : 260) ? m.go : 0; };
  const inY = () => clamp(axis('KeyW', 'KeyS') + axis('ArrowUp', 'ArrowDown') + held(), -1, 1), inX = () => clamp(axis('KeyD', 'KeyA') + axis('ArrowRight', 'ArrowLeft'), -1, 1), inZ = () => axis('KeyE', 'KeyQ');
  function free(yaw) { // WASD + Q/E внутри системы, относительно камеры
    const v = V.add(V.add(V.mul([-Math.cos(yaw), 0, -Math.sin(yaw)], inY()), V.mul([Math.sin(yaw), 0, -Math.cos(yaw)], inX())), [0, inZ(), 0]), l = V.len(v); return l > 1 ? V.mul(v, 1 / l) : v;
  }
  function attitude(f, ref, roll) { let r = V.cross(ref, f); r = V.len(r) < 0.05 ? V.anyTangent(f) : V.norm(r); const u = V.cross(f, r); return roll ? V.norm(V.add(V.mul(u, Math.cos(roll)), V.mul(r, Math.sin(roll)))) : u; }
  const turn = (a, b, k) => { const v = V.lerp(a, b, k); return V.len(v) < 0.05 ? b : V.norm(v); };
  function drawShip(pos, fwd, up, size, sun, sky3, atm, flat, beam, upV) {
    const sh = { mesh: craft.mesh, pos, up, fwd, size, beam: beam || 0, upV: upV || up }; R.ship(cam, sh, sun, sky3, atm, flat); g.again = () => R.ship(cam, { ...sh, beam: 0 }, sun, sky3, atm, flat);
    const m = R.shipMatrix(sh), at = q => [0, 1, 2].map(k => m[k] * q[0] + m[4 + k] * q[1] + m[8 + k] * q[2] + m[12 + k]), to = q => V.norm([0, 1, 2].map(k => m[k] * q[0] + m[4 + k] * q[1] + m[8 + k] * q[2]));
    // двигатели тихо светятся, пока корабль не стоит на земле
    const rest = g.level === 'planet' && g.pl.mode === 'foot' && !g.pl.call, power = rest ? 0 : Math.max(0.12, g.thrust), jets = craft.m.nozzles.map(n => ({ p: at(n.p), d: to(n.d), r: n.r, ion: n.ion }));
    g.jets = jets; g.fx = () => { for (const j of jets) if (power > 0.02) R.glow(cam, j.p, size * j.r * (1.6 + power * 3.4 + 0.3 * Math.sin(g.t * 31)), V.mul(j.ion ? [0.15, 0.7, 1] : [1, 0.55, 0.2], power), 0.8, true);
    wake.draw(cam, g.level + (g.level === 'planet' ? g.body : g.star * (g.level === 'system' ? 1 : 0)), jets, craft.m.tips.map(at), size, power, g.t, !!g.under); }; // рисуется последним, поверх моря и облаков
  }
  const wake = new KS.FX.Wake();
  const thrust = (v, dt) => { g.thrust = lerp(g.thrust, clamp(v, 0, 1), 1 - Math.exp(-dt * 6)); };

  function frameGalaxy(dt) {
    const c = g.gal; stepJump(dt); // свободного полёта здесь нет: корабль либо у звезды, либо летит к следующей
    c.dist = scaleTo(c.dist, c.to, dt); thrust(g.jump ? 1 : 0, dt);
    c.off = V.mul(c.off, Math.exp(-dt * 7)); const at = V.add(g.gp, c.off), eye = orbitEye(at, c, c.dist); g.blend = null;
    cam = R.camera(eye, at, [0, 1, 0], Math.min(0.05, c.dist * 0.01), 900); g.bloom = lerp(g.bloom || 0, g.won ? 1 : 0, 1 - Math.exp(-dt));
    // звезда вблизи — уже развёрнутая система, издали она сворачивается в 4 байта
    if (g.docked && c.dist < 5.2 && (!stream.sys || stream.sys.i !== g.star)) { stream.expandSystem(g.star, g.t); g.grow = c.dist < 4 ? 0 : 1; }
    g.grow = Math.min(1, g.grow + dt * 1.6); // прилетели вплотную — система вырастает из звезды
    let k = 0, far = 0; if (stream.sys) { far = V.dist(eye, starP(stream.sys.i)); k = (1 - smooth(2, 5, far)) * ease(g.grow); if (far > 5.5) { const name = stream.sys.name; stream.collapseSystem(g.t); save(); toast(`Система ${name} свёрнута`, 'dim'); } }
    R.begin(); R.galaxy(cam, g.t, g.bloom, c.dist, 1);
    if (k > 0.01) { place(); drawSystem(R.inner(cam, M3.id(), NEST() * k, starP(stream.sys.i)), { k: 1, lines: k, sun: 1 }); }
    const size = V.dist(at, eye) * 0.018, S = glide(V.add(g.gp, [0, g.docked ? size * 1.7 : 0, 0]), attitude(g.shipFwd, [0, 1, 0]), g.shipFwd, g.gp, dt); g.shipPos = S[0];
    drawShip(S[0], S[2], S[1], shipSize(S[0]), V.norm([0.4, 0.8, 0.3]), null, 0, true);
    g.hover = !g.mouse.down && g.mouse.over ? aim(16) : -1; // наведение
    if (g.docked && !g.jump && c.to < 0.9 && c.dist < 0.91 && g.grow >= 1) toSystem();
  }

  // звезда или планета под указателем; rad — допуск в пикселях. Клик вызывает её сам, не дожидаясь кадра
  function aim(rad) {
    const m = g.mouse; let b = -1, bd = rad; if (!cam) return b;
    if (g.level === 'galaxy') for (let i = 0; i < U.STARS; i++) { const q = screen(starP(i)); if (!q) continue; const d = Math.hypot(q[0] - m.x, q[1] - m.y) + q[2] * 0.02; if (d < bd) { bd = d; b = i; } }
    else if (g.level === 'system' && g.bodyPos) { bd = 1e9; g.bodyPos.forEach((p, i) => { const e = stream.bodies[i], q = e && screen(p); if (!q) return; const r = Math.max(rad, e.body.radius * R.view.px / R.view.dpr / q[2] + 5), d = Math.hypot(q[0] - m.x, q[1] - m.y); if (d < r && q[2] < bd) { bd = q[2]; b = i; } }); }
    return b;
  }
  function screen(p) {
    const q = M.project(cam.vp, p); if (q[2] <= 0) return null;
    return [(q[0] * 0.5 + 0.5) * canvas.clientWidth, (0.5 - q[1] * 0.5) * canvas.clientHeight, q[2]];
  }

  // Все тела системы. o.k — их размер (у далёкой системы уходит в ноль), o.lines — яркость орбит, o.sun — размер солнца,
  // o.skip — планета, которую рисует сам уровень планеты, o.ship — нарисовать корабль между твёрдым и воздухом
  // o.near — насколько мы у поверхности: там соседние тела сходят до размера луны на небе, а из космоса они обычные
  function drawSystem(camS, o) {
    const size = i => { const b = es[i].body, r = b.radius * o.k; return o.near ? r * lerp(1, Math.min(1, (b.gas ? 0.085 : 0.034) * V.dist(pos[i], camS.eye) / r), o.near) : r; };
    const sys = stream.sys, es = stream.bodies, pos = g.bodyPos, P = stream.planet, near = g.level !== 'galaxy';
    R.sun(camS, sys, g.t, o.k * o.sun); if (sys.belt) R.belt(camS, sys, g.t, o.k);
    if (o.lines > 0.01) es.forEach((e, i) => { const b = e.body, own = b.parent < 0; R.orbit(camS, b.orbitR, b.incl, own ? [0, 0, 0] : pos[b.parent], [0.62, 0.7, 0.5, o.lines * (!own ? 0.22 : near && (i === g.dock || i === g.hover) ? 0.95 : 0.5)], own ? b.phase + g.t / b.period * 6.2832 : 0); });
    const list = es.map((e, i) => i).filter(i => i !== o.skip).sort((a, b) => V.dist(pos[b], camS.eye) - V.dist(pos[a], camS.eye)).map(i => {
      const e = es[i], full = P && P.e === e, r = full ? P.R : 1, Q = spinOf(e, pos[i]), c = R.inner(camS, Q, size(i) / r, pos[i]);
      return { e, gfx: full ? stream.gfx : e.lo, c, m: [0, 0, 0, r], sun: sunDir(e.body, e.lo.srf), o: { t: g.t, Q, full, nodes: full ? R.selectNodes(c, r) : 0 } };
    });
    for (const q of list) { R.drawPlanetOpaque(q.e, q.gfx, q.c, q.m, q.sun, q.o); if (q.e.body.order !== undefined && q.gfx.ready) KS.OrderView.halo(q.c, q.e, q.gfx, q.m[3], q.e.body.water > 0.3 ? q.m[3] * (1 + q.e.lo.srf.sea * R.AMP) : 0, g.t, 1 - 0.6 * (o.near || 0)); }
    if (o.ship) o.ship();
    for (const q of list) { R.drawPlanetSea(q.e, q.gfx, q.c, q.m, q.sun, q.o); R.drawPlanetAir(q.e, q.gfx, q.c, q.m, q.sun, q.o); }
  }

  function frameSystem(dt) {
    const c = g.sc, sys = stream.sys, es = stream.bodies, pos = place();
    const home = i => V.add(pos[i], [0, es[i].body.radius * 1.35 + 0.15, 0]), mv = free(c.yaw), on = V.len(mv) > 0;
    if (on) { g.out = false; g.dive = null; g.slow = false; g.wantDown = false; c.to = clamp(c.to, c.min, c.max * 0.97); if (g.travel || g.dock >= 0) { g.sp = g.shipPos.slice(); g.sv = [0, 0, 0]; g.travel = null; g.dock = -1; g.sel = -1; g.glide = null; UI.card(); } }
    if (g.travel) {
      const T = g.travel, h = home(T.to); T.p += dt / T.dur; g.sp = V.lerp(T.from, h, ease(clamp(T.p, 0, 1))); if (V.dist(h, T.from) > 0.05) g.shipFwd = turn(g.shipFwd, V.norm(V.sub(h, T.from)), 1 - Math.exp(-dt * 7)); thrust(1, dt);
      if (T.p >= 1) { g.travel = null; g.dock = g.body = T.to; g.sv = [0, 0, 0]; KS.A.blip([330]); UI.level(); if (g.wantDown) { g.wantDown = false; g.dive = 'planet'; g.slow = true; } }
    } else if (g.dock >= 0) { g.sp = home(g.dock); thrust(0, dt); }
    else {
      const sp = 13 * craft.speed * (fast() ? 2.6 : 1) * clamp(c.dist / 34, 0.25, 2.5); g.sv = V.lerp(g.sv, V.mul(mv, sp), 1 - Math.exp(-dt * 4)); g.sp = V.mad(g.sp, g.sv, dt); const l = V.len(g.sp), lim = sys.extent * 1.5; if (l > lim) g.sp = V.mul(g.sp, lim / l);
      const push = (q, r) => { const d = V.sub(g.sp, q), k = V.len(d); if (k < r) { g.sp = V.mad(q, k > 1e-4 ? V.mul(d, 1 / k) : [0, 1, 0], r); } }; push([0, 0, 0], sys.radius * 1.35); pos.forEach((q, i) => push(q, es[i].body.radius * 1.2 + 0.1));
      if (on) g.shipFwd = turn(g.shipFwd, V.norm(mv), 1 - Math.exp(-dt * 6)); thrust(V.len(g.sv) / 9, dt);
      if (!on && V.len(g.sv) < 1.2) { const i = nearBody(); if (i >= 0 && V.dist(pos[i], g.sp) < es[i].body.radius * 2.6 + 0.9) flyTo(i); }
    }
    const sp = g.shipPos = g.sp, k = g.dock; c.min = k >= 0 ? es[k].body.radius * 2.8 : 1.4;
    c.dist = Math.max(scaleTo(c.dist, c.to, dt), c.min * 0.97);
    const want = V.lerp(k >= 0 ? pos[k] : sp, [0, 0, 0], es.length ? smooth(c.max * 0.14, c.max * 0.42, c.dist) : 1); c.at = c.at ? V.lerp(c.at, want, 1 - Math.exp(-dt * 7)) : want; const at = c.at;
    look(orbitEye(at, c, c.dist), at, [0, 1, 0], Math.min(0.05, c.dist * 0.01), 1e6, k >= 0 ? pos[k] : at, dt);
    // подробная планета есть только под кораблём и только вблизи
    const p = stream.planet, r = k >= 0 ? c.dist / es[k].body.radius : 1e9; if (p && (k < 0 || p.e !== es[k] || r > 12)) stream.collapsePlanet(); if (k >= 0 && r < 10) ready();
    const w = smooth(c.max * 0.5, c.max * 0.97, c.dist), S = glide(sp, attitude(g.shipFwd, [0, 1, 0]), g.shipFwd, g.glide && g.glide.sun || k < 0 ? [0, 0, 0] : pos[k], dt); // w — насколько уже видна галактика
    R.begin(); R.sky(cam, sys, 1 - w); if (w > 0.001) R.galaxy(R.outer(cam, M3.id(), NEST(), starP(g.star)), g.t, g.bloom || 0, c.dist * NEST(), w);
    drawSystem(cam, { k: 1, lines: 1, sun: 1, ship: () => drawShip(S[0], S[2], S[1], shipSize(S[0]), V.norm(V.mul(S[0], -1)), null, 0, true) });
    g.hover = !g.mouse.down && g.mouse.over ? aim(16) : -1;
    if (c.to > c.max && c.dist > c.max) toGalaxy(); else if (k >= 0 && !g.travel && c.to < c.min && c.dist < c.min * 1.02) enterPlanet();
  }

  // --- планета: полёт
  const back = L => (stream.planet.e.body.gas ? 42 : 10) + L.hT * 0.7; // чем выше корабль, тем дальше камера
  // Потолок перелёта между поселениями: и корабль, и камера за ним остаются под облаками — землю видно всю дорогу
  const roofed = (p, L) => { const c = p.climate(); return c.uCover < 0.12 ? 30 : clamp(((c.lo - 0.008) * p.R - (L.alt - L.h) - 4.1) / 1.29, 8, 30); };
  function flyStep(dt, p, L) {
    const Rp = p.R, f = L.cf, r = V.cross(f, L.dir), y = inY(), x = inX(), lift = inZ(); let w = V.add(V.mul(f, y), V.mul(r, x)); const l = V.len(w); if (l > 1) w = V.mul(w, 1 / l);
    if (l || lift) { L.goal = null; if (g.out) { g.out = false; L.cdT = back(L); L.hT = Math.min(L.hT, L.h); L.cpT = 0.42; } }
    let boost = fast() ? 2.4 : 1, pace = 0; // pace — с какой высоты брать скорость: под низким небом корабль идёт ниже, но не медленнее
    if (L.goal) { const d = V.sub(L.goal.dir, L.dir), q = V.len(d) * Rp; const T = L.goal.town, c = T && V.tangent(V.sub(T.c, L.dir), L.dir); if (q < 1.2 && (!T || g.mouse.down || V.dot(L.cf, c) > 0.98) || L.goal.it && !alive(L.goal.it)) { L.goal = null; if (T) { L.hT = 7; L.cdT = back(L); } } else { w = V.mul(V.tangent(d, L.dir), clamp(q / 9, 0.12, 1)); boost = 2.4; L.hT = lerp(L.hT, T ? clamp(q * 0.3, 7, roofed(p, L)) : clamp(q * 0.4, 4.5, 14), Math.min(1, dt * 2));
      if (T) { L.cdT = back(L); pace = clamp(q * 0.3, 7, 30); if (!g.mouse.down) L.cf = V.tangent(turn(L.cf, c, 1 - Math.exp(-dt * 1.8)), L.dir); } } } // к городу корабль подлетает лицом
    L.hT = clamp(L.hT + lift * dt * (3 + L.hT * 0.9) * (fast() ? 1.8 : 1), 1.8, Rp * 1.15);
    L.h = lerp(L.h, L.hT, 1 - Math.exp(-dt * 3));
    const speed = lerp(11, 78, smooth(3, Rp * 0.8, Math.max(L.h, pace))) * boost * craft.speed * (g.beamOn && L.target ? 0.3 : p.beam && p.beam.held ? 0.5 : 1);
    L.vel = V.lerp(L.vel, V.mul(w, speed), 1 - Math.exp(-dt * 3.5)); let nd = V.norm(V.mad(L.dir, L.vel, dt / Rp));
    // Низкие крыши корабль мягко переваливает, а в башни упирается и скользит вдоль них. Сам, к цели, он идёт поверх всего
    const over = q => { const r = roof(p, q), low = gnd(p, q); return L.goal || r - low < 0.3 || r + 1.3 - L.alt < 1.7 ? r : low; }, d0 = L.dir, was = L.alt; let h = 0, hr = 0; for (const q of [0, 0.25, 0.55]) { const e = V.norm(V.mad(nd, L.vel, q / Rp)); h = Math.max(h, gnd(p, e)); hr = Math.max(hr, over(e)); } // запас высоты вперёд по курсу
    L.alt = Math.max(lerp(L.alt, Math.max(h + L.h, hr + Math.min(L.h, 2.2)), 1 - Math.exp(-dt * 4)), over(nd) + 1.3);
    if (!L.goal && p.solid && L.h < 40) { const go = V.len(L.vel) * dt, n = Math.min(8, Math.max(1, Math.ceil(go / 0.6))); if (p.solid.list(nd, go + 1.5, false, true).length) for (let i = 1; i <= n; i++) { const P = V.mul(V.norm(V.lerp(d0, nd, i / n)), lerp(was, L.alt, i / n)), B = p.solid.bump(P, 0.85); if (!B) continue; const Q = V.add(P, B); nd = V.norm(Q); L.alt = Math.max(V.len(Q), gnd(p, nd) + 1.3); const wall = V.mad(B, nd, -V.dot(B, nd)); if (V.len(wall) > 1e-4) { const u = V.norm(wall), hit = -V.dot(L.vel, u); if (hit > 0) L.vel = V.mad(L.vel, u, hit); if (hit > 3 && g.t - (L.knock || -9) > 0.5) { L.knock = g.t; KS.A.blip([98, 73], clamp(hit / 60, 0.05, 0.25)); } } break; } }
    L.vel = V.mad(L.vel, nd, -V.dot(L.vel, nd)); L.cf = V.tangent(L.cf, nd); L.dir = nd;
    const v = V.len(L.vel); let nose = V.tangent(L.nose, nd); if (v > 0.8) { const to = V.mul(L.vel, 1 / v), side = V.dot(V.cross(nose, to), nd); L.roll = lerp(L.roll, clamp(-side * 1.1, -0.7, 0.7), 1 - Math.exp(-dt * 4)); nose = V.tangent(turn(nose, to, 1 - Math.exp(-dt * 4.5)), nd); } else L.roll = lerp(L.roll, 0, 1 - Math.exp(-dt * 3)); L.nose = nose;
    thrust(v / 16 + Math.max(0, lift) * 0.4, dt); return true;
  }
  // --- погружение. Кнопка есть только там, где корабль поместится под водой
  const DEEP = 2.9;
  function canDive() {
    const L = g.pl, p = stream.planet; if (g.level !== 'planet' || L.mode !== 'fly' || g.out || !p || !p.map || p.e.body.gas || !p.sea_ || L.h > 34) return false; const s = p.e.live;
    return p.sea_ - p.ground(L.dir) > DEEP && s.temp < 0.78 && s.temp - Math.pow(Math.abs(L.dir[1]), 2.5) * 0.3 > 0.2;
  }
  function submerge() {
    const L = g.pl, p = stream.planet; if (!canDive()) return; const dep = p.sea_ - p.ground(L.dir);
    Object.assign(L, { mode: 'sea', sink: 1, im: 0, top: L.alt, dur: clamp(1.7 + L.h * 0.06, 2, 3.6), eye0: Math.max(3, V.len(cam.eye) - p.sea_ + 0.3), sr: p.sea_ - clamp(dep * 0.45, 1.5, 6), goal: null, then: null, cdT: 10, cpT: 0.22, wet: false }); L.srT = L.sr; L.beam = 0; L.target = null; KS.A.blip([330, 262, 196, 131], 0.5); UI.level();
  }
  // then — что сделать после всплытия: Esc и G сначала поднимают корабль на поверхность
  function surface(then) { const L = g.pl; L.then = typeof then === 'function' ? then : null; if (L.sink < 0) return; Object.assign(L, { sink: -1, dur: clamp(1.5 + (stream.planet.sea_ - L.sr) * 0.12, 1.7, 3), top: stream.planet.sea_ + 5.5, eye0: 14, cdT: 13, cpT: 0.38 }); KS.A.blip([131, 196, 262, 330], 0.5); UI.level(); }
  function keyV() { if (inSea()) surface(); else if (canDive()) submerge(); else if (g.level === 'planet' && g.pl.mode === 'fly') toast(stream.planet.sea_ ? 'Погрузиться можно над глубокой водой' : 'На этой планете нет моря'); }
  function seaStep(dt, p, L) {
    const Rp = p.R, sea = p.sea_, r0 = L.alt; if (!sea) { L.mode = 'fly'; L.h = Math.max(2, L.alt - p.ground(L.dir)); L.hT = 7; UI.level(); return; }
    if (L.sink > 0 && p.reef && !g.under) p.reef.refresh(L.dir, p.map); // пока корабль опускается, риф под ним уже готовится
    L.im = clamp(L.im + (L.sink || 0) * dt / L.dur, 0, 1); if (L.sink > 0 && L.im >= 1) { L.sink = 0; UI.level(); }
    const f = L.cf, r = V.cross(f, L.dir), free = L.sink === 0 || L.sink > 0 && L.im > 0.7, lift = free ? inZ() : 0; let w = free ? V.add(V.mul(f, inY()), V.mul(r, inX())) : [0, 0, 0]; const l = V.len(w); if (l > 1) w = V.mul(w, 1 / l);
    L.vel = V.lerp(L.vel, V.mul(w, 5.4 * Math.sqrt(craft.speed) * (fast() ? 2.1 : 1)), 1 - Math.exp(-dt * 2)); // вода вязкая: корабль разгоняется и тормозит плавно
    let nd = V.norm(V.mad(L.dir, L.vel, dt / Rp)); const deep = d => sea - p.ground(d);
    if (deep(nd) < 2.15 && deep(nd) < deep(L.dir)) { // мель: ищем ближайшее к курсу направление, где глубже, и скользим вдоль берега
      const v0 = L.vel, sd = L.side || 1, sv = V.cross(L.dir, v0); let ok = false;
      for (const a of [0.35, 0.7, 1.05, 1.4, 1.7]) { for (const k of [sd, -sd]) { const v = V.mad(V.mul(v0, Math.cos(a * k)), sv, Math.sin(a * k)), t = V.norm(V.mad(L.dir, v, dt / Rp)); if (deep(t) >= Math.min(2.15, deep(L.dir))) { L.vel = V.mul(v, 1 - a * 0.012); L.side = k; nd = t; ok = true; break; } } if (ok) break; }
      if (!ok) { nd = L.dir; L.vel = V.mul(L.vel, 0.6); }
      if (l && g.t - (g.shoalSay || -9) > 7) { g.shoalSay = g.t; toast('Мелко: дальше только по воздуху. V — всплыть'); }
    }
    L.vel = V.mad(L.vel, nd, -V.dot(L.vel, nd)); L.cf = V.tangent(L.cf, nd); L.dir = nd;
    let low = 0; for (const q of [0, 0.35, 0.8]) low = Math.max(low, p.ground(V.norm(V.mad(nd, L.vel, q / Rp)))); for (const q of [L.nose, V.cross(L.nose, nd)]) for (const k of [-1.5, 1.5]) low = Math.max(low, p.ground(V.norm(V.mad(nd, q, k / Rp))) - 0.35); /* у обрыва: нос и крылья не входят в стену */ const hi = sea - 1.05; low = Math.min(low + 1.05, hi);
    L.srT = clamp(L.srT + lift * dt * (fast() ? 6 : 3.4), low, hi); L.sr = Math.max(lerp(L.sr, L.srT, 1 - Math.exp(-dt * (L.sr < low - 0.5 ? 6 : 2.2))), Math.min(p.ground(nd) + 0.8, hi)); L.alt = lerp(L.top, L.sr, ease(L.im));
    const v = V.len(L.vel), rise = clamp((L.alt - r0) / Math.max(dt, 1e-3) / 7, -0.55, 0.55); L.pitch = lerp(L.pitch || 0, rise, 1 - Math.exp(-dt * 3)); let nose = V.tangent(L.nose, nd);
    if (v > 0.4) { const to = V.mul(L.vel, 1 / v), s = V.dot(V.cross(nose, to), nd); L.roll = lerp(L.roll, clamp(-s * 0.8, -0.5, 0.5), 1 - Math.exp(-dt * 3)); nose = V.tangent(turn(nose, to, 1 - Math.exp(-dt * 2.8)), nd); } else L.roll = lerp(L.roll, Math.sin(g.t * 0.9) * 0.05, 1 - Math.exp(-dt * 2)); L.nose = nose;
    thrust(v / 8 + Math.abs(L.sink || 0) * 0.5 + Math.abs(lift) * 0.3, dt);
    const inside = L.alt < sea; if (inside !== !!L.wet) { L.wet = inside; const at = V.mul(nd, sea); if (inside) foam.emit(V.mul(nd, sea - 1), 90, 3, V.mul(nd, -1.6), 0.13); foam.splash(at, nd, 80); KS.A.splash(); }
    if (inside && g.jets) { L.bub = (L.bub || 0) + dt * (3 + g.thrust * 34); while (L.bub > 1) { L.bub--; const j = g.jets[Math.floor(Math.random() * g.jets.length)]; if (j) foam.emit(j.p, 1, 0.22, V.mul(j.d, 1.5 + g.thrust * 2.5), 0.07); } }
    if (L.sink < 0 && L.im <= 0) { L.mode = 'fly'; L.sink = 0; L.h = Math.max(1.8, L.alt - gnd(p, nd)); L.hT = 6; L.cdT = back(L); const next = L.then; L.then = null; UI.level(); if (next) next(); }
  }
  const foam = new KS.FX.Bubbles();
  const gnd = (p, d) => p.map ? Math.max(p.ground(d), p.sea_) : p.R, roof = (p, d) => gnd(p, d) + (p.civ ? p.civ.roof(d) : 0);

  // --- планета: пешком
  // Стоит на судне — плывёт вместе с ним: место и взгляд запомнены в осях судна (f.on), а оно с тех пор сдвинулось и повернулось
  function ride(p, L) {
    const f = L.foot, W = p.solid, N = p.civ && p.civ.net, q = f.on; W.live = N && N.hulls ? N.hulls(g.t, f.dir) : null; f.on = null; const o = q && W.live && W.live.find(o => o.key === q.key); if (!o) return;
    const P = o.out(q.at), d = V.norm(P), turn = v => V.tangent(V.add(V.add(V.mul(o.r, V.dot(v, q.r)), V.mul(o.u, V.dot(v, q.u))), V.mul(o.f, V.dot(v, q.f))), d); f.dir = L.dir = d; f.r = V.len(P); f.fwd = turn(f.fwd); L.cf = turn(L.cf); f.v = V.mad(f.v, d, -V.dot(f.v, d));
  }
  function walkStep(dt, p, L) {
    ride(p, L);
    const f = L.foot, Rp = p.R, d0 = f.dir, f0 = f.fwd, cf = V.tangent(L.cf, f.dir), r = V.cross(cf, f.dir); let w = V.add(V.mul(cf, inY()), V.mul(r, inX())), l = V.len(w); if (l > 1) w = V.mul(w, 1 / l); let run = fast();
    if (l) L.goal = null; else if (L.goal) { const d = V.sub(L.goal.dir, f.dir), q = V.len(d) * Rp; if (q < 1.9) L.goal = null; else { w = V.tangent(d, f.dir); run = q > 5; } }
    const top = clamp(pilot.st.speed * UM * 1.15, 1.7, 3), sp = f.swim ? (run ? 1.1 : 0.7) : run ? top : 0.95; f.v = V.lerp(f.v, V.mul(w, sp), 1 - Math.exp(-dt * (f.onG || f.swim ? 9 : 1.5)));
    // Всё, что нарисовано твёрдым, твёрдо и под ногами (js/solid.js)
    const W = p.solid, step = V.len(f.v) * dt; let [nd, y, held] = W.walk(f.dir, f.r, f.v, dt, 0.13, pilot.tall, f.onG && !f.swim);
    { const y0 = Math.max(f.r, y), N = p.civ, B = N && (N.crowd || N); let q = B && B.bar ? B.bar(nd, y0, 0.13, pilot.tall) : nd; if (p.fauna) q = p.fauna.bar(q, y0, 0.13, pilot.tall); if (q !== nd) { const e = W.push(q, y0, 0.13, pilot.tall); if (e !== q) q = f.dir; nd = q; held = held || 1; } } // сквозь жителя, повозку и зверя не пройти; прижали к стене — остаётся на месте
    if (held === 2) f.v = V.mul(f.v, 0.4); else if (held) { const got = V.mul(V.sub(nd, f.dir), Rp / Math.max(dt, 1e-3)); if (V.len(got) < V.len(f.v)) f.v = got; } // круче 60° не залезть; у стены — скользит вдоль
    if (L.goal) { L.stuck = V.len(V.sub(nd, f.dir)) * Rp < sp * dt * 0.25 ? (L.stuck || 0) + dt : 0; if (L.stuck > 1) { L.goal = null; L.stuck = 0; } }
    f.dir = nd; f.v = V.mad(f.v, nd, -V.dot(f.v, nd)); L.cf = V.tangent(L.cf, nd); L.dir = nd;
    const floor = f.low = W.floor(nd, Math.max(f.r, y), true, true), sea = p.sea_ && !W.dug ? p.sea_ + KS.wave(V.mul(nd, Rp), g.t) * R.WAVE : 0; f.swim = sea - floor > pilot.tall * 0.62; const lev = f.swim ? sea - pilot.tall * 0.62 : floor;
    if (f.jump && (f.onG || f.swim)) { f.vy = f.swim ? 1.3 : 2.15; f.onG = false; } f.jump = false;
    if (f.onG || f.swim && f.vy <= 0) { if (f.r - lev > 0.16 && !f.swim) f.onG = false; else { if (!f.swim) { const u = lev - f.r, k = Math.abs(u) - step * 1.7 - 0.02; if (k > 0) f.up = clamp((f.up || 0) - Math.sign(u) * k, -0.2, 0.2); } /* ступень берётся плавно */ f.r = f.swim ? lerp(f.r, lev, 1 - Math.exp(-dt * 6)) : lev; f.vy = 0; f.onG = !f.swim; } }
    if (!f.onG && !(f.swim && f.vy <= 0)) { f.vy -= 6 * dt; { const r1 = f.r + f.vy * dt; if (f.vy > 0 && W.push(nd, r1, 0.05, pilot.tall) !== nd) f.vy = 0; /* головой в потолок */ else f.r = r1; } if (f.r <= lev) { f.r = lev; f.vy = 0; f.onG = true; } }
    f.up = (f.up || 0) * Math.exp(-dt * 13);
    const v = V.len(f.v), aim = held && V.len(w) > 0.1 ? V.norm(w) : v > 0.08 ? V.mul(f.v, 1 / v) : null; if (aim) f.fwd = V.tangent(turn(V.tangent(f.fwd, nd), aim, 1 - Math.exp(-dt * 11)), nd); else f.fwd = V.tangent(f.fwd, nd);
    { const o = !f.swim && W.under(nd, f.r, floor); if (o) f.on = { key: o.key, at: o.loc(V.mul(nd, f.r)), r: o.r, u: o.u, f: o.f }; }
    { const go = V.sub(nd, d0), X = V.cross(nd, f.fwd), k = Rp / (UM * Math.max(dt, 1e-3)), g0 = f.gait; C.trot(f, pilot.sk, V.dot(go, X) * k, V.dot(go, f.fwd) * k, Math.max(dt, 1e-3), V.dot(X, f0) / Math.max(dt, 1e-3)); if (!f.onG && !f.swim) f.gait = lerp(g0, 0.15, 1 - Math.exp(-dt * 9)); } // ноги идут за телом; в прыжке почти не перебирают
    // жар
    if (p.e.live.temp > U.HOT) for (const q of p.vents) { const d = V.dist(q.dir, nd) * Rp; if (q.kind === 'geyser' ? d < 1 && U.ventPower(q, g.t) > 0.25 : d < q.rad * Rp * 0.15) { hurt(22 * dt); if (g.t - (g.hotSay || -9) > 4) { g.hotSay = g.t; toast('Лава жжётся: отойди!', 'bad'); } if (L.mode !== 'foot') return; } }
    let b = null, bd = 1.25; for (const it of p.items) if (alive(it)) { const d = V.dist(it.dir, nd) * Rp; if (d < bd) { bd = d; b = it; } } L.pick = b; thrust(0, dt);
  }

  // Звери: поза и матрица для каждого видимого
  const bones = new Float32Array(C.RULE.bones * 12);
  // у гнезда трава вытоптана
  const worn = (p, d) => { for (const n of p.fauna ? p.fauna.nests : []) if (V.dist(n.dir, d) * p.R < n.r * 1.3) return true; return false; };
  function drawFauna(p, sky3, atm, sunk) {
    if (!p.fauna) return; const eye = cam.eye, ed = V.norm(eye), tn = R.view.h * 0.5 / R.view.px * 1.05, shades = [], hz = R.horizon(V.len(eye), p.R); p.seen = [];
    for (const a of p.fauna.animals) {
      const k = p.kinds.find(q => q.s === a.s); if (!k || !k.hi) continue; const big = a.s.giant, dead = a.hp <= 0, eaten = dead ? clamp((a.meat - 0.1) / 0.9, 0, 1) : 1, gr = p.ground(a.dir) + a.up + a.lift, pos = V.mul(a.dir, gr), to = V.sub(pos, eye), d = V.len(to), near1 = big ? 0.12 : 1, s = UM * a.size * (big ? 1 : 1 - smooth(125, 170, d)) * (a.h.on ? 1 - smooth(KS.F.SEEN - 22, KS.F.SEEN, V.dist(a.dir, ed) * p.R) : 1); if (s <= 0 || eaten <= 0 || d > (big ? 420 : a.s.mini ? 50 : 169) || V.dot(to, cam.fwd) < (big ? -12 : -1.5)) continue; a.wp = pos; a.far = d;
      if (V.dot(a.dir, eye) < (big ? R.horizon(V.len(eye), p.R - 9) - 0.2 * V.len(eye) : hz)) continue; // за горизонтом
      const vx = Math.abs(V.dot(to, cam.right)), vy = Math.abs(V.dot(to, cam.up)), vz = Math.max(0, V.dot(to, cam.fwd)); if (vy > vz * tn + (big ? 14 : 2) || vx > vz * tn * R.view.asp + (big ? 14 : 2)) continue; // за краем экрана
      const up = d < 40 ? V.norm(V.lerp(a.dir, p.normal(a.dir), 0.45)) : a.dir, fw = V.tangent(a.fwd, up), rt = V.cross(up, fw), near = d < 13 || big && d < 90, Q = a.po, m = KS.Moves, pt = p.fauna;
      const o = C.pose(k.sk, { w: a, lie: Q.lie, sit: Q.sit, roll: Q.roll, wag: Q.wag, tail: Q.tail, lean: Q.lean, phase: a.phase, gait: a.gait, run: a.run, step: a.step, yaw: a.yaw, pitch: a.pitch + Q.pitch, graze: a.graze, bite: Math.max(a.bite, a.nip || 0), snout: a.mw > 0.02 && a.maw ? snout(a, pos, rt, up, fw, s) : undefined, dead: a.dead, t: g.t + a.q % 97, ground: near && !a.air ? (x, z) => { const q = V.add(pos, V.add(V.mul(rt, x * s), V.mul(fw, z * s))), l = V.len(q), n = V.mul(q, 1 / l); return (p.ground(n) - V.dot(q, n)) / s; } : undefined }, bones);
      const M = R.shipMatrix({ up, fwd: fw, pos, size: s }); if (eaten < 1) { const q = 0.12 + 0.88 * eaten; M[4] *= q; M[5] *= q; M[6] *= q; } /* тушу объедают: она опадает, и видны кости */
      R.creature(cam, d * near1 < 26 ? k.hi : k.lo, o, M, a.dir, L0(), sky3, atm, false, undefined, undefined, d < 6 ? 1 - R.close(cam, pos, up, fw, k.sk, s) : 0, KS.Moves.mask(a.dead > 0.02 ? null : MOOD[a.state] && (a.run > 0.3 || a.state !== 'flee' && a.state !== 'chase') ? MOOD[a.state] : null, a.dead > 0.5 ? 1 : Math.max(C.blink(a.q, g.t), Q.shut))); if (!a.air) shades.push([pos, up, fw, k, s, d]); /* тень поднятого лучом лежит на земле: её рисует js/beam.js */ p.seen.push(a); if (d < 14 && !big) { const w = Math.max(0.12, k.sk.box[1][0] * s * 0.9) + 0.06, b = KS.Bodies.box(k.sk), l = b.l * s / UM; /* длинный зверь раздвигает кусты всем телом, а не серединой */ if (l > w * 0.8) for (const e of [1, -1]) R.tread(V.mad(pos, fw, (b.c * s / UM) + e * l * 0.8), w); else R.tread(pos, w); }
    }
    for (const [pos, up, fw, k, s, d] of shades) if (d < 70) R.blob(cam, V.mad(pos, up, 0.035), up, fw, Math.max(0.35, k.sk.box[1][0] * 1.1) * s, k.s.st.length * 0.55 * s, 0.42 * (1 - smooth(45, 70, d)));
  }
  // куда тянется морда: точка мира → место в осях зверя
  const snout = (a, pos, rt, up, fw, s) => { const v = V.sub(a.maw, pos); return { p: [V.dot(v, rt) / s, V.dot(v, up) / s, V.dot(v, fw) / s], w: a.mw * 0.8 }; };
  const L0 = () => g.pl.sun, MOOD = { flee: ['fear', 1], held: ['fear', 1], air: ['fear', 1], cry: ['fear', 1], chase: ['anger', 1], fight: ['anger', 1], grip: ['anger', 1], snarl: ['anger', 1], wall: ['anger', 1], charge: ['anger', 1], duel: ['anger', 0.8] }; /* лицо зверя: спасается или нападает */
  // упряжные и верховые звери: те же сетки, что у диких
  function drawBeast(p, sky3, atm, s, a) {
    const k = p.kinds.find(q => q.s === s); if (!k || !k.hi) return null; const fw = V.tangent(a.fwd, a.dir); R.creature(cam, a.far < 26 ? k.hi : k.lo, C.pose(k.sk, { w: a, phase: a.phase, gait: a.gait, run: a.run, t: g.t + a.q % 97 }, bones), R.shipMatrix({ up: a.dir, fwd: fw, pos: a.pos, size: a.size }), a.dir, L0(), sky3, atm); return k.sk;
  }

  function framePlanet(dt) {
    const p = stream.planet, e = p.e, b = e.body, s = e.live, L = g.pl, Rp = p.R, gfx = stream.gfx;
    D.advance(b, s, g.t); s.lifeV = lerp(s.lifeV, s.life, 1 - Math.exp(-dt * 0.9)); if (Math.abs(s.lifeV - s.life) < 0.01) s.lifeV = s.life;
    L.sun = sunDir(b, e.lo.srf); if (!b.gas) { p.sea_ = p.sea(); p.populate(g.t, bite); }
    if (L.yawV) { const r = V.cross(L.cf, L.dir), a = L.yawV; L.cf = V.tangent(V.add(V.mul(L.cf, Math.cos(a)), V.mul(r, Math.sin(a))), L.dir); L.yawV = 0; }
    L.pick = null; L.flash -= dt;

    // движение
    let pos, up, nose, focus;
    if (L.mode === 'fly') { if (!flyStep(dt, p, L)) return; pos = V.mul(L.dir, L.alt); nose = L.nose; up = attitude(V.norm(V.mad(nose, L.dir, -0.004 * V.dot(L.vel, nose))), L.dir, L.roll); focus = pos; }
    else if (L.mode === 'land') {
      const A = L.an; A.p += dt / A.dur; const k = ease(clamp(A.p, 0, 1)); L.dir = V.norm(V.lerp(A.from, A.to, ease(clamp(A.p * 1.3, 0, 1)))); L.cf = V.tangent(L.cf, L.dir); L.nose = V.tangent(L.nose, L.dir); L.alt = lerp(A.alt, restR(A.to), k); pos = V.mul(L.dir, L.alt); nose = L.nose; up = V.norm(V.lerp(L.dir, p.normal(A.to), k * k)); focus = pos; thrust(0.8 * (1 - k), dt);
      if (A.p >= 1) { L.at = pos; disembark(); }
    }
    else if (L.mode === 'sea') { seaStep(dt, p, L); pos = V.mul(L.dir, L.alt); nose = L.nose; up = attitude(V.norm(V.mad(nose, L.dir, L.pitch || 0)), L.dir, L.roll); focus = pos; }
    if (L.mode === 'foot') {
      walkStep(dt, p, L);
      if (L.mode === 'foot') {
        const sh = L.ship; let d = sh.dir, rr = restR(d), n = p.normal(d);
        if (L.call) { const q = L.call; q.p += dt / q.dur; const k = ease(clamp(q.p, 0, 1)); d = V.norm(V.lerp(q.from, q.to, k)); rr = Math.max(lerp(restR(q.from), restR(q.to), k), gnd(p, d) + 0.5 * Math.sin(k * 3.1416)) + Math.sin(k * 3.1416) * 5; n = d; sh.fwd = V.tangent(V.dist(q.to, q.from) > 1e-3 && k < 0.95 ? V.sub(q.to, d) : sh.fwd, d); thrust(1, dt); if (q.p >= 1) { sh.dir = q.to; L.call = null; moor(); toast('Корабль рядом. F — взлететь', 'good'); } }
        pos = V.mul(d, rr); up = n; nose = V.tangent(sh.fwd, up); focus = V.mul(L.foot.dir, L.foot.r + (L.foot.up || 0) + pilot.tall * 0.72);
      }
    }
    if (!pos) { pos = V.mul(L.dir, L.alt); up = L.dir; nose = L.nose; focus = pos; }
    g.shipPos = pos; const foot = L.mode === 'foot' ? L.foot : null, me = foot ? foot.dir : L.dir;

    // камера: смотрит на корабль или персонажа, левая кнопка вращает, колесо приближает
    if (L.offFrom) { L.off = V.sub(L.offFrom, focus); L.offFrom = null; } L.off = V.mul(L.off, Math.exp(-dt * 4.5)); const at0 = L.at = V.add(focus, L.off);
    if (L.cpT !== null && L.cpT !== undefined) { L.cp = lerp(L.cp, L.cpT, 1 - Math.exp(-dt * 2.2)); if (Math.abs(L.cp - L.cpT) < 0.01) L.cpT = null; }
    if (L.face) { if (!foot || g.mouse.down) L.face = null; else { L.cf = V.tangent(turn(L.cf, L.face, 1 - Math.exp(-dt * 3)), me); if (V.dot(L.cf, L.face) > 0.998) L.face = null; } }
    L.cd = scaleTo(L.cd, L.cdT, dt); const cu = me; let cs = Math.sin(L.cp), cc = Math.cos(L.cp); const wide = smooth(Rp * 0.7, Rp * 2.3, L.cd); L.wide = wide;
    let far = L.cd, ahead = 0; const spot = (s, c) => V.add(V.mad(at0, cu, s * far), V.mul(L.cf, -c * far)); let eye = spot(cs, cc);
    if (L.mode === 'sea') { let k = 1; for (let i = 1; i <= 10; i++) { const q = V.lerp(at0, eye, i / 10); if (V.len(q) < p.ground(V.norm(q)) + 0.4) { k = Math.max(0.3, (i - 1) / 10); break; } } L.occ = lerp(L.occ || 1, k, 1 - Math.exp(-dt * (k < (L.occ || 1) ? 10 : 2))); eye = V.lerp(at0, eye, L.occ); } // дно заслонило корабль: камера придвигается
    if (foot) { // дом за спиной: камера поднимается над плечом, а если и там тесно — придвигается
      const see = c => p.solid.ray(at0, spot(Math.sin(c), Math.cos(c)), 0.07), k0 = see(L.cp); let k = k0, want = 0, best = k0; if (k0 * L.cd < 0.9) for (const c of [0.75, 1.05, 1.3, 1.45]) { if (c <= L.cp) continue; const q = see(c); if (q > best + 0.12) { best = q; want = c - L.cp; } if (q * L.cd > 1.1) break; }
      L.hike = lerp(L.hike || 0, want, 1 - Math.exp(-dt * (want > (L.hike || 0) ? 7 : 2.5))); if (L.hike > 0.01) { const c = Math.min(1.5, L.cp + L.hike), q = smooth(0, 0.8, L.hike); far = lerp(L.cd, Math.min(L.cd, 1.9), q); ahead = 0.2 * q; cs = Math.sin(c); cc = Math.cos(c); eye = spot(cs, cc); k = see(c); } /* и смотрит чуть вперёд, а не в макушку */ L.wall = k < 1 ? Math.max(0.16, k - 0.06) : lerp(L.wall || 1, 1, 1 - Math.exp(-dt * 3)); if (L.wall < 0.995) eye = V.lerp(at0, eye, L.wall); } else L.hike = 0;
    const ed = V.norm(eye), wetCam = L.mode === 'sea', low = wetCam ? p.ground(ed) + 0.9 : gnd(p, ed) + (foot ? 0.13 : 0.5); if (V.len(eye) < low) eye = V.mul(ed, low);
    if (wetCam) for (const k of [0.75, 0.5, 0.25]) { const q = V.lerp(at0, eye, k), miss = p.ground(V.norm(q)) + 0.55 - V.len(q); if (miss > 0) eye = V.mul(ed, V.len(eye) + miss / k); } // холм между камерой и кораблём
    if (wetCam) { const hi = p.sea_ + lerp(L.eye0, -0.42, smooth(0.35, 0.85, L.im)); if (V.len(eye) > hi) eye = V.mul(ed, Math.max(hi, Math.min(low, p.sea_ - 0.3))); }
    const at = V.mad(V.lerp(at0, [0, 0, 0], wide * 0.85), L.cf, ahead && ahead * V.dist(eye, at0)); look(eye, at, V.norm(V.add(V.mul(L.cf, cs), V.mul(cu, cc))), foot ? 0.05 : clamp(L.cd * 0.04, 0.12, 1), 1e7, [0, 0, 0], dt, d => wetCam ? Math.min(p.ground(d) + 0.9, p.sea_ - 0.3) : gnd(p, d) + 0.5); eye = cam.eye;
    const under = wetCam && V.len(eye) < p.sea_ + KS.wave(V.mul(V.norm(eye), Rp), g.t) * R.WAVE; if (under !== !!g.under) { g.under = under; g.cross = g.t; KS.A.level(under ? 'sea' : 'planet'); }

    // звери живут на планете всё время, пока ты здесь
    if (p.fauna) { const E = cam ? cam.eye : L.dir; p.fauna.sun = L.sun; p.fauna.watch(cam && V.len(E) - p.R > 165 ? null : V.norm(E)); p.fauna.update(dt, g.t, L.mode === 'land' || wetCam ? null : { dir: me, foot: !!foot, run: foot && foot.run > 0.4, alt: foot ? 0 : L.h, flash: L.flashNow }); if (p.wild && p.wild.birds && cam && V.len(E) - p.R < 165) p.wild.birds.update(Math.min(dt, 0.1), g.t, V.norm(E), p.fauna, L.mode === 'land' || wetCam ? null : { dir: me, foot: !!foot, run: foot && foot.run > 0.4, alt: foot ? 0 : L.h }); for (const q of p.fauna.steps) { const k = 1 - V.dist(q.dir, me) * p.R / 30 - (foot ? 0 : L.h / 24); if (k > 0) { g.quake = Math.max(g.quake || 0, k * k * (foot ? 1 : 0.4)); KS.A.boom(0.1 * k * k); } } L.flashNow = false; if (g.level !== 'planet') return; }
    if (p.civ) { const ed2 = V.norm(eye); p.civ.hero = foot ? { P: V.mul(foot.dir, foot.r), F: foot.fwd, v: foot.v, r: 0.13, h: pilot.tall } : null; if (!p.civ.cry) { p.civ.cry = true; const cry = (k, dir, y, m, q) => { const d = V.dist(V.mul(dir, y || p.ground(dir)), cam.eye); if (d < 13) KS.A.grunt(k, Math.pow(1 - d / 13, 1.6), Math.max(0.1, m / 0.014), q); }; if (p.civ.crowd) p.civ.crowd.noise = (k, b) => cry(k, V.norm(b.P), V.len(b.P), b.m, b.id); else p.civ.noise = (k, a) => cry(k, a.dir, 0, a.bm, a.q); } p.civ.update(dt, g.t, L.sun, ed2, V.len(eye) - gnd(p, ed2)); if (p.civ.land && p.civ.land.rad) KS.A.geiger(p.civ.land.rad(p.civ, ed2, V.len(eye) - gnd(p, ed2)), dt); }

    // события природы: js/events.js
    if (p.events && p.map) { const N = p.events, ed3 = V.norm(eye), was = N.shake; N.step(dt, g.t, ed3, V.len(eye) - gnd(p, ed3)); if (N.shake > was) for (const q of N.rocks) if (q.at === g.t) g.quake = Math.max(g.quake || 0, 1.6 * Math.max(0, 1 - V.dist(V.mul(q.to, p.ground(q.to)), eye) / 90)); }
    // диковины мёртвых планет
    if (p.sights && p.map) for (const ev of p.sights.step(dt, g.t, p.e.live, L.mode === 'fly' && !g.out || foot ? { dir: me, h: foot ? 99 : L.h, fwd: cam ? cam.fwd : L.cf } : null)) {
      if (ev.kind === 'boom') { KS.A.boom(0.5); continue; }
      L.goal = null; L.hT = Math.min(L.hT + ev.lift, Rp * 0.5); if (ev.spin) { L.roll = Math.sin(g.t * 7) * 0.8; L.vel = V.mad(L.vel, V.tangent(V.sub(ev.at.dir, L.dir), L.dir), ev.spin * 20); L.cf = V.tangent(turn(L.cf, V.cross(L.cf, L.dir), dt * 0.8), L.dir); }
      if (!ev.first) continue; const v = ev.at, s1 = p.e.live, k = s1.done >> v.idx & 1 ? 0 : gift(1); if (k) { s1.done |= 1 << v.idx; save(); }
      const what = ev.kind === 'jet' ? 'Фонтан подбросил корабль' : 'Вихрь закрутил корабль'; toast(k ? `${what}: ${plus(k)}` : what, k ? 'good' : undefined); KS.A.blip(ev.kind === 'jet' ? [196, 294, 440, 587] : [220, 247, 196, 262], 0.4);
    }

    // луч корабля
    let best = null, on = false;
    if (L.mode === 'fly') {
      let bd = 5; if (L.h < 26) for (const it of p.items) if (alive(it)) { const d = V.dist(it.dir, L.dir) * Rp; if (d < bd) { bd = d; best = it; } }
      if (!best) L.full = false; if (best !== L.target) { L.target = best; L.beam = 0; } on = !!(g.keys.Space || g.beamBtn);
      if (on && best && !L.full) { L.beam += dt / (best.kind === 'grain' ? 2.2 : 0.75); if (L.beam >= 1) collect(best); } else L.beam = Math.max(0, L.beam - dt * 2); if (!on) L.full = false;
    } else { L.target = null; L.beam = 0; } g.beamOn = on;
    // тем же лучом поднимают камни, ящики и зверей: js/beam.js
    const lift = !b.gas && p.solid && (p.beam || (p.beam = new KS.Beam(p))); if (lift) for (const n of lift.tick(g.t, on, L.mode === 'fly' ? { dir: L.dir, alt: L.alt, h: L.h } : null, eye, !!best)) { const d = V.dist(n.P, eye), v = 1 - d / 60; if (v <= 0) continue; if (n.kind === 'плеск') KS.A.plop(v); else if (n.kind === 'стук') KS.A.thud(v * clamp(n.v / 4, 0.15, 1), n.m); }
    if (p.civ && p.civ.solid && p.civ.solid.heap) for (const n of p.civ.solid.heap.news) { const v = 1 - V.dist(n.P, eye) / 16; if (v > 0) KS.A.thud(v * clamp(n.v / 3, 0.1, 0.6), n.m); }

    const c = R.climate(b, s, p.e.lo.srf), sea = c.uWet > 0.3 ? c.uSea : -9, sky3 = V.mul(c.uSky, 1), model = [0, 0, 0, Rp], nodes = R.selectNodes(cam, Rp), sd = V.norm(pos);
    // rc — расстояние до центра в радиусах; kd — доля подробностей: выше 2,7 радиуса планета рисуется так же, как в системе
    const rc = V.len(eye) / Rp, kd = 1 - smooth(1.6, 2.7, rc), ps = place()[g.body], Q = spinOf(e, ps), ks = b.radius / Rp, camS = R.outer(cam, Q, ks, ps), hot = M3.tv(Q, V.mul(ps, -1 / ks)), col1 = stream.sys.cls.col;
    const o = { t: g.t, nodes, detail: kd, full: true, inside: rc < 1.6, surf: 1 - kd, Q, towns: p.civ && p.civ.towns, pits: kd > 0.01 && p.folk && p.folk.pits ? p.folk.pits(eye) : null, ship: kd > 0.01 ? [...sd, (1.25 + Math.max(0, V.len(pos) - gnd(p, sd)) * 0.04) / Rp * kd] : null, focus: pos, clear: foot ? 0 : Math.max(SHIP, shipSize(pos) * smooth(30, 90, V.dist(pos, eye))) * kd };
    const life = { uSun: L.sun, uSky: c.uSky, uAtm: s.atm, uTime: g.t, stamp: p.map };
    if (under) { // мир под водой: свой свет, своя даль; неба, облаков и леса отсюда не видно
      const day = smooth(-0.15, 0.3, V.dot(sd, L.sun)), beam = V.norm(V.mad(V.mad(nose, sd, L.pitch || 0), sd, -0.3)), wl = { ...life, uSky: V.lerp(c.uSky, gfx.srf.water, 0.5), uAtm: 0.6 };
      R.begin(); if (b.order === 5) R.grade(FALLOUT, 0.92); R.haze(Rp, 1 + c.uSea * R.AMP, 1, c.hi); R.dive(gfx.srf.water, g.t, [...V.mad(pos, nose, 0.8), 0.25 + 0.75 * (1 - day * Math.exp(-(p.sea_ - V.len(eye)) * 0.12))], beam);
      R.deep(cam, L.sun); R.drawPlanetOpaque(e, gfx, cam, model, L.sun, o); if (p.reef) p.reef.draw(cam, wl, V.norm(eye)); if (p.fish) { p.fish.rocks = p.reef && p.reef.stones; p.fish.update(g.t, eye, pos, cam.fwd); p.fish.draw(cam, wl); }
      drawShip(pos, nose, up, SHIP, L.sun, wl.uSky, 0.6, false, 0, sd); R.drawPlanetSea(e, gfx, cam, model, L.sun, { ...o, ship: null }); R.shafts(cam, L.sun);
      const ctx = { uTime: g.t % 3000, uR: Rp, uAmp: R.AMP, uSeaR: p.sea_, uHeight: gfx.height.tex }; R.motes(cam, 0, [0.55, 0.85, 0.9], 0.1 + 0.3 * day, 0.028, 15, ctx); if (s.life > 0) R.motes(cam, 0, gfx.srf.flower, 0.5 * (1.15 - day), 0.045, 27, ctx);
      foam.draw(cam, dt, p.sea_, g.t, 0.35 + 0.65 * day); g.nearSite = false; return;
    }
    let veil = 1; /* солнце за тучами */ R.begin(); { const f = b.order === 5 ? 0.92 * (1 - smooth(1.12, 2.1, rc)) : 0, W = p.weather && gfx.ready ? p.weather.look(rc, c, sd, L.sun) : null; if (W) R.grade(f ? V.mul(FALLOUT, V.dot(W[0], [0.33, 0.33, 0.33])) : W[0], Math.max(f, W[1])); else if (f) R.grade(FALLOUT, f); if (W) veil = 1 - 0.94 * p.weather.k; } R.sky(camS, stream.sys, 1); drawSystem(camS, { k: 1, lines: 1 - kd, sun: lerp(0.3, 1, 1 - kd) * veil, near: 1 - smooth(1.95, 2.95, rc), skip: g.body });
    if (kd > 0.01) R.glow(cam, hot, V.dist(hot, eye) * 0.35, V.mul(V.lerp(col1, [1, 1, 1], 0.3), kd * veil), 1.4);
    if (o.inside) R.split(); if (!b.gas) R.haze(Rp, 1 + c.uSea * R.AMP, kd, c.hi);
    R.drawPlanetOpaque(e, gfx, cam, model, L.sun, o); if (b.order !== undefined && gfx.ready) KS.OrderView.halo(cam, e, gfx, Rp, p.sea_, g.t, 1);
    if (p.props && gfx.ready && kd > 0.01) {
      const ctx = { uHeight: gfx.height.tex, uNormal: gfx.normal.tex, uR: Rp, uAmp: R.AMP, uTime: g.t, uSun: L.sun, uSky: c.uSky, uAtm: s.atm, uSea: c.uSea, uSeaH: sea, uWet: c.uWet, uLife: s.lifeV, uTemp: s.temp };
      const col = U.CRYSTALS[b.crystal].col, srf = gfx.srf, pr = p.props;
      for (const it of p.items) {
        if (it.kind === 'spire' || it.kind === 'ember' || it.kind === 'shard') { drawSight(p, it, pr, col, kd, dt); continue; }
        const mine = it === L.target && L.beam > 0, k = mine ? ease(clamp(L.beam, 0, 1)) : 0, lift = k * Math.max(0, L.alt - gnd(p, L.dir) - 0.6), dir = mine ? V.norm(V.lerp(it.dir, L.dir, k)) : it.dir, sz = alive(it) ? it.scale * (1 - 0.6 * k) * kd : 0;
        if (it.kind === 'crystal') pr.crystal.set(it.idx, dir, lift, col, 1, sz * 0.45, it.rot, lift ? 3 : 0); else if (it.kind === 'pod') pr.pod.set(it.idx, dir, lift, srf.flower, 1, sz * 0.4, it.rot, 0); else pr.grain.set(0, dir, lift, [1, 1, 1], 1, sz * 0.9, 0, 0.3);
      }
      s.postV = lerp(s.postV === undefined ? (s.post ? 1 : 0) : s.postV, s.post ? 1 : 0, 1 - Math.exp(-dt * 1.5)); pr.post.set(0, srf.siteDir, 0, [1, 1, 1], 1, s.postV * 1.1 * kd, 0.6, 0);
      for (const q in pr) pr[q].draw(cam, ctx);
      R.part(cam); R.sway(p.fauna ? p.fauna.swings : []); p.grove.draw(cam, ctx, kd); const eh0 = V.len(eye) - gnd(p, V.norm(eye)); if (eh0 < 24) R.cover(cam, V.norm(eye), ctx, srf, b.seed, p.civ && p.civ.ready && (p.civ.net || p.civ.near(V.norm(eye))[1] < p.civ.n.size + 40) ? d => p.civ.paved(d) || worn(p, d) : p.fauna && p.fauna.nests.length ? d => worn(p, d) : null, eh0, gfx.tint);
      drawFauna(p, sky3, s.atm); if (p.wild) p.wild.draw(cam, { ...R.lit(cam), ...ctx, uSeaR: p.sea_, uRight: cam.right, uUp: cam.up }, { t: g.t, hz: R.horizon(V.len(eye), p.R), sky: life }); if (p.beam) p.beam.draw(cam, { ...R.lit(cam), ...ctx, uSeaR: p.sea_ }); if (p.weather) p.weather.draw(cam, p.weather.vals = { ...R.lit(cam), ...ctx, uSeaR: p.sea_ }); if (p.folk) p.folk.draw(cam, { ...R.lit(cam), ...ctx, uSeaR: p.sea_ }, { t: g.t, dt, sun: L.sun, sky: sky3, atm: s.atm, pull: kd, beast: (q, a) => drawBeast(p, sky3, s.atm, q, a) });
      if (p.birds) { p.birds.update(g.t, eye, foot ? null : pos, cam.fwd); p.birds.draw(cam, life); }
    }
    const hAbove = V.len(pos) - gnd(p, sd); if (!b.gas && hAbove < 2.2) R.tread(V.mul(sd, gnd(p, sd)), 1.2 * (1 - hAbove / 2.4)); /* под дюзами трава стелется */ if (!b.gas && hAbove < 14) R.blob(cam, V.mad(V.mul(sd, gnd(p, sd)), sd, 0.05), sd, nose, 1.15, 1.25, 0.4 * (1 - hAbove / 14));
    const S = glide(pos, up, nose, [0, 0, 0], dt); drawShip(S[0], S[2], S[1], Math.max(SHIP, shipSize(S[0]) * smooth(30, 90, V.dist(S[0], eye))), L.sun, sky3, s.atm, false, on ? hAbove + 0.5 : 0, sd);
    if (foot) {
      const fp = V.mul(foot.dir, foot.r + (foot.up || 0)), rt = V.cross(foot.dir, foot.fwd), swim = foot.swim; const st = { w: foot, phase: foot.phase, gait: foot.gait, run: foot.run, step: foot.step, yaw: Math.sin(g.t * 0.6) * 0.15 * (1 - foot.gait), t: g.t, ground: foot.onG ? (x, z) => { const q = V.add(fp, V.add(V.mul(rt, x * UM), V.mul(foot.fwd, z * UM))), l = V.len(q), n = V.mul(q, 1 / l); return (p.solid.floor(n, foot.r, true, true) - V.dot(q, n)) / UM; } : undefined };
      if (!swim) R.blob(cam, V.mad(V.mul(foot.dir, foot.low || p.ground(foot.dir)), foot.dir, 0.03), foot.low > p.ground(foot.dir) + 0.02 ? foot.dir : p.normal(foot.dir), foot.fwd, 0.17, 0.2, 0.5);
      R.tread(fp, 0.24); R.creature(cam, pilot.mesh, C.pose(pilot.sk, st, pilot.bones), R.shipMatrix({ up: foot.dir, fwd: foot.fwd, pos: fp, size: UM }), foot.dir, L.sun, sky3, s.atm, false, undefined, undefined, 1 - R.close(cam, fp, foot.dir, foot.fwd, pilot.sk, UM), KS.Moves.mask(null, C.blink(7, g.t)));
      if (L.flash > 0) R.glow(cam, V.mad(fp, foot.dir, pilot.tall), 2 + (1 - L.flash) * 14, V.mul([1, 0.95, 0.75], L.flash), 1, false);
    }
    // риф и рыбы видны и сверху, сквозь воду: до моря помечаются точки, где их не заслоняет берег, а после моря они рисуются
    const wl = p.sea_ && gfx.ready && kd > 0.5 && c.uWet > 0.3 && s.temp < 0.78 && V.len(eye) - p.sea_ < 75 && { ...life, uSeaR: p.sea_, uTemp: s.temp }, reef = mark => { if (p.reef) p.reef.draw(cam, wl, V.norm(eye), true, mark); if (p.fish) { if (mark) p.fish.update(g.t, eye, null, cam.fwd); p.fish.draw(cam, wl, true, mark); } };
    if (wl) reef(true); R.drawPlanetSea(e, gfx, cam, model, L.sun, o); if (wl) reef(false);
    // дым, огонь и сияния прозрачны и глубины не оставляют: из-под туч сначала рисуется небо, иначе оно их закрашивает; сверху — наоборот, тучи поверх
    const below = !under && rc < c.lo, haze = () => { if (p.folk && kd > 0.01) p.folk.after(); };
    // извержения и вихри: сплошные тучи закрывают их от того, кто смотрит сверху; над редкими облаками столб пепла стоит как стоял
    const heavy = c.uCover > 0.55, plumes = () => {
      if (p.vents && gfx.ready && kd > 0.15 && (s.temp > U.HOT || p.e.body.order === 6)) for (const v of p.vents) {
        const q = V.mul(v.dir, p.ground(v.dir) + 0.05), d = V.dist(q, eye), volcano = v.kind === 'volcano';
        if (volcano) { const el = V.len(eye); if (Math.acos(clamp(V.dot(v.dir, eye) / el, -1, 1)) > Math.acos(clamp(p.R * 0.97 / el, -1, 1)) + Math.acos(p.R / (p.R + v.tall * 1.15))) continue; if (d < 90) { const w = U.ventPower(v, g.t); if (w > 0.5 && !v.loud) KS.A.boom(1 - d / 90); v.loud = w > 0.5; } } // столб пепла видно из-за горизонта, пока не скрылась его вершина
        else if (V.dot(v.dir, eye) < p.R * 0.8 || d > 190 || p.sea_ && V.len(q) < p.sea_) continue;
        R.erupt(cam, v, q, g.t, (volcano ? 1 : 1 - smooth(133, 190, d)) * smooth(0.15, 0.4, kd), { sun: L.sun, sky: c.uSky, atm: s.atm, lid: heavy ? c.lo : 0 });
      }
      if (p.sights && gfx.ready && kd > 0.15) drawSky(p, eye, c, s, kd); if (p.weather && p.weather.vals && gfx.ready && kd > 0.15) p.weather.after(cam, p.weather.vals, { sun: L.sun, sky: c.uSky, atm: s.atm, pull: smooth(0.15, 0.5, kd), lo: c.lo });
    };
    if (!below) { haze(); if (heavy) plumes(); } R.drawPlanetAir(e, gfx, cam, model, L.sun, o); if (below) haze();
    if (!foot && !b.gas && rc > c.lo - 0.022 && kd > 0) g.again(); // облако рисуется целым столбом: то, что позади корабля, ложилось и на него
    if (kd > 0.5 && !b.gas) {
      foam.draw(cam, dt, p.sea_, g.t, 0.3 + 0.7 * smooth(-0.15, 0.3, V.dot(sd, L.sun))); const night = 1 - smooth(-0.2, 0.08, V.dot(sd, L.sun));
      if (s.life > 0 && night > 0.02 && V.len(eye) - gnd(p, V.norm(eye)) < 20) R.motes(cam, 1, gfx.srf.flower, night * 1.3 * (1 - smooth(9, 20, V.len(eye) - gnd(p, V.norm(eye)))), 0.055, 30, { uTime: g.t % 3000, uR: Rp, uAmp: R.AMP, uSeaR: p.sea_, uHeight: gfx.height.tex }); // светляки
    }
    if (below || !heavy) plumes();
    if (kd > 0.5 && !b.gas && !under) { fallout(p, c, eye, dt, sd); if (p.weather) p.weather.blow(cam, dt, V.norm(eye), { uTime: g.t % 3000 }); }
    if (b.order !== undefined && gfx.ready && rc < c.hi) { const q = KS.Relics.INK[b.order].glow, up1 = b.order === 2 || b.order === 4 ? 1.1 : 0.35; R.motes(cam, 2, q, (b.order === 3 ? 0.35 : b.order === 5 ? 0.28 : b.order === 6 ? 0.16 : 0.6) * (1 - smooth(c.lo - 0.042, c.hi, rc)), 0.04, 24, { uTime: g.t % 3000, uSolid: 0, uFall: V.mul(V.norm(eye), -(g.t * up1 / 24) % 1) }); } // искры ордена висят в воздухе
    g.nearSite = !b.gas && V.dist(gfx.srf.siteDir, me) * Rp < (foot ? 3 : 9);
    const cd = canDive(); if (cd !== g.canDive) { g.canDive = cd; UI.level(); }
    if (g.out && L.mode === 'fly' && rc > 3) leavePlanet();
  }

  // Друзы, слитки и осколки: сами предметы и их свет
  function drawSight(p, it, pr, col, kd, dt) {
    const L = g.pl, on = alive(it), k = it === L.target && L.beam > 0 ? clamp(L.beam, 0, 1) : 0, pos = V.mul(it.dir, gnd(p, it.dir)), far = V.dist(pos, cam.eye), seen = V.dot(it.dir, cam.eye) > p.R * 0.93 && far < 260; it.flash = Math.max(0, (it.flash || 0) - dt * 0.9);
    if (it.kind === 'spire') {
      it.lit = lerp(it.lit, on ? k * 0.6 : 1, 1 - Math.exp(-dt * 4)); const tint = V.lerp(V.lerp(col, [0.7, 0.72, 0.8], 0.72), col, it.lit); pr.spire.set(it.slot, it.dir, 0, tint, 0.05 + it.lit * 0.6 + it.flash * 0.7, it.scale * 0.6 * kd, it.rot, 0);
      if (seen && it.lit > 0.05) R.glow(cam, V.mad(pos, it.dir, it.scale), 2.2 + it.flash * 5, V.mul(col, (0.35 * it.lit + it.flash * 0.9) * kd), 0, true);
      if (it.note || !p.sights.whole(it.ring, p.e.live)) return; const q = it.ring, d = V.dist(V.mul(q.c, gnd(p, q.c)), cam.eye); // кольцо зажжено: столб света и мелодия по кругу
      R.pillar(cam, V.mul(q.c, gnd(p, q.c) - 0.3), q.c, 60, 1.5, V.mul(col, 0.7 * kd)); q.sing += dt; const n = Math.floor(q.sing / 0.42); if (n !== q.n) { q.n = n; if (n > 16) q.sing = -1; else if (n >= 0 && n < 5) { q.list[n].flash = 1; if (d < 34) KS.A.blip([KS.Sights.TUNE[n]], 0.9); } } return;
    }
    const hot = it.kind === 'ember'; pr.ember.set(it.slot, it.dir, 0, hot ? [1, 1, 1] : V.lerp([1, 1, 1], col, 0.6), 1 + k, on ? it.scale * (hot ? 1.15 : 0.6) * kd * (1 + 0.12 * k * Math.sin(g.t * 40)) : 0, it.rot, 0);
    if (seen && (on || it.flash > 0)) R.glow(cam, V.mad(pos, it.dir, 0.6), (hot ? 3 : 2.4) + it.flash * 7, V.mul(hot ? [1, 0.36, 0.08] : [1, 0.75, 0.4], ((on ? 0.4 + 0.1 * Math.sin(g.t * 3 + it.rot) + k : 0) + it.flash * 1.4) * kd), 0, true);
  }
  // Вихри, ледяные фонтаны и падающие камни
  function drawSky(p, eye, c, s, kd) {
    const S = p.sights, sun = g.pl.sun, base = { sun, sky: c.uSky, atm: s.atm, hot: 0 }, sand = V.lerp(p.e.lo.srf.sand, [1, 1, 1], 0.12), a = smooth(0.15, 0.5, kd);
    for (const [list, tint, lim] of [[S.whirls, sand, 200], [S.jets, [0.75, 0.9, 1], 190]]) for (const v of list) { if (!(v.on > 0.02) || V.dot(v.dir, eye) < p.R * 0.86) continue; const q = V.mul(v.dir, gnd(p, v.dir)), d = V.dist(q, eye); if (d < lim) R.erupt(cam, v, q, g.t, v.on * a * (1 - smooth(lim * 0.7, lim, d)), { ...base, tint }); }
    const m = S.sky; if (!m || m.boom > 6) return; const at = V.mul(m.to, gnd(p, m.to) + 0.3);
    if (m.k < 1) { const h = V.mad(at, m.from, 120 * (1 - m.k)); for (let i = 15; i >= 0; i--) { const u = i / 16; R.glow(cam, V.mad(h, m.from, u * u * 26), (1.5 - u * 1.1) * (i ? 1 : 1.6), V.mul(V.lerp([1.6, 1.3, 0.9], [0.9, 0.25, 0.05], u), (1 - u) * a), i ? 0 : 1, true); } return; }
    const f = Math.max(0, 1 - m.boom / 0.9); if (f > 0) R.glow(cam, V.mad(at, m.to, 1), 6 + (1 - f) * 16, V.mul([1.5, 1.1, 0.7], f * f * a), 1, true);
    R.erupt(cam, { kind: 'geyser', dir: m.to, seed: m.seed, tall: 17, period: 10, phase: ((5.75 + m.boom - g.t) % 10 + 10) % 10 }, at, g.t, a * (1 - smooth(4, 6, m.boom)), { ...base, tint: V.mul(sand, 0.8) });
  }

  // Осадки вокруг камеры: пепел с искрами, снег или пыль. Под облаками гуще, выше них пропадают
  function fallout(p, c, eye, dt, up) {
    const f = c.fall; if (!f) return; const h = V.len(eye) / p.R, k = 1 - smooth(c.lo - 0.022, c.lo + 0.018, h), day = smooth(-0.18, 0.25, V.dot(up, g.pl.sun)); if (k <= 0) return;
    const wind = V.anyTangent(up), box = f === 3 ? 34 : 26, mv = V.mad(V.mul(up, [0, -0.7, -1.1, -0.15][f]), wind, [0, 0.8, 0.9, 6][f]); g.fall = V.mad(g.fall || [0, 0, 0], mv, dt / box).map(x => x % 1);
    const ctx = { uTime: g.t % 3000, uFall: g.fall, uSolid: 1 }, tone = V.mul([null, p.e.body.order === 5 ? [0.34, 0.35, 0.27] : [0.3, 0.27, 0.26], [0.95, 0.97, 1], V.lerp(p.e.lo.srf.sand, [1, 1, 1], 0.25)][f], 0.25 + 0.75 * day);
    R.motes(cam, 2, tone, k * [0, 0.85, 0.8, 0.4][f], p.e.body.order === 5 ? 0.032 : [0, 0.06, 0.042, 0.05][f], box, ctx, 'alpha'); if (f === 1 && p.e.body.order !== 5) R.motes(cam, 2, [1.6, 0.5, 0.1], k * 0.55 * (0.6 + 0.4 * Math.sin(g.t * 3)), 0.03, 40, { ...ctx, uFall: V.mul(g.fall, -1), uSolid: 0 });
  }

  // --- колесо: в галактике и системе — масштаб через все уровни, до самой планеты; над планетой — высота, пешком — камера
  function zoom(dy) {
    dy = clamp(dy, -240, 240); const f = Math.exp(dy * (g.level === 'planet' ? 0.0017 : 0.003));
    if (g.level === 'planet') {
      const L = g.pl; if (L.mode === 'sea') { L.srT -= dy * 0.012; return; } if (g.out || L.mode === 'land' || performance.now() < g.lock) return; g.slow = false;
      if (L.mode === 'foot') L.cdT = clamp(L.cdT * f, 1.1, 28); else { L.goal = null; L.hT = clamp(L.hT * f, 1.8, stream.planet.R * 1.15); L.cdT = back(L); } return;
    }
    g.out = false; g.dive = null; g.slow = false;
    if (g.level === 'galaxy') { const c = g.gal; c.to = clamp(c.to * f, g.jump || g.auto ? 1.2 : 0.5, 230); return; }
    const c = g.sc, v = c.to * f; c.to = clamp(v, c.min * 0.8, 230 / NEST());
    if (dy < 0 && v < c.min && !g.travel && (g.dock < 0 || g.sel >= 0 && g.sel !== g.dock)) descend();
  }
  const nudge = k => { for (let i = 0; i < 4; i++) zoom(k * 110); };

  function input() {
    const m = g.mouse, E = KS.E, fingers = new Map(), gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }; let spread = 0;
    const lift = e => { fingers.delete(e.pointerId); const [q] = fingers.values(); if (q) { m.x = q[0]; m.y = q[1]; } }; // остался один палец: он только осматривается
    addEventListener('keydown', e => {
      if (E.active) { if (!UI.modal()) E.key(e); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'Escape' && UI.closeModal()) return; if (UI.modal()) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (e.repeat) return; g.keys[e.code] = true; KS.A.start(); const k = e.code;
      if (k === 'Escape') up(); else if (k === 'Enter' && e.target.tagName !== 'BUTTON') { if (g.sel >= 0) launch(); else if (g.level !== 'planet') down(); }
      else if (g.level === 'galaxy' && /^(Key[WASDQE]|Arrow)/.test(k)) toast('Между звёздами летают только от звезды к звезде: нажми на звезду, затем ещё раз');
      else if (k === 'KeyR') keyR(); else if (k === 'KeyF') keyF(); else if (k === 'KeyG') keyG(); else if (k === 'KeyX') flash(); else if (k === 'KeyV') keyV(); else if (k === 'KeyT') keyT();
      else if (k === 'KeyB') openShip(); else if (k === 'KeyN') openBeast(); else if (k === 'KeyL') KS.W.open(); else if (k === 'KeyM') UI.toggleMem(); else if (k === 'KeyU') UI.openShop(); else if (k === 'KeyH') UI.help();
      else if (k === 'KeyE' && onFoot()) useNear(); else if (k === 'Space' && onFoot()) g.pl.foot.jump = true;
      else if (k === 'Space' && g.level === 'planet' && !g.pl.target && !(stream.planet.beam && stream.planet.beam.label()) && g.nearSite && cur().live.post) harvest();
      else if (/^Digit[1-6]$/.test(k)) tool(+k[5] - 1);
    });
    addEventListener('keyup', e => { g.keys[e.code] = false; });
    addEventListener('blur', () => { g.keys = {}; fingers.clear(); m.down = false; g.beamBtn = false; });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => { KS.A.start(); if (E.active) { E.down(e.clientX, e.clientY, e.button); return; } canvas.setPointerCapture(e.pointerId); if (document.activeElement) document.activeElement.blur(); fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size > 1) { m.go = 0; m.moved = 99; spread = gap(); return; } /* второй палец: щипок вместо колеса */ Object.assign(m, { down: true, moved: 0, x: e.clientX, y: e.clientY, t0: performance.now(), go: e.button ? 0 : e.clientY < canvas.clientHeight / 2 ? 1 : -1 }); m.pick = aim(e.pointerType === 'touch' ? 28 : 16); });
    canvas.addEventListener('pointermove', e => {
      if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size > 1 && !E.active) { const q = gap(); zoom((spread - q) * 2.4); spread = q; return; }
      const dx = e.clientX - m.x, dy = e.clientY - m.y; m.x = e.clientX; m.y = e.clientY; m.over = true; if (!m.down || E.active) return; m.moved += Math.abs(dx) + Math.abs(dy);
      if (g.level === 'planet') { const L = g.pl; L.yawV = (L.yawV || 0) + dx * 0.0055; L.cpT = null; L.cp = clamp(L.cp + dy * 0.0045, L.mode === 'foot' ? -0.35 : L.mode === 'sea' ? -0.95 : -0.2, 1.5); } else { const c = g.level === 'galaxy' ? g.gal : g.sc; c.yaw += dx * 0.005; c.pitch = clamp(c.pitch + dy * 0.004, -1.2, 1.45); }
    });
    canvas.addEventListener('pointerleave', () => { m.over = false; });
    const end = e => { lift(e); if (fingers.size) return; if (m.down && m.moved < 6 && !held() && g.level !== 'planet' && !E.active) { const i = m.pick; if (i >= 0 && i === g.sel) launch(); else if (i >= 0 && !(g.level === 'galaxy' && (g.jump || g.auto))) { select(i); KS.A.blip([440], 0.12); } else select(-1); } m.down = false; };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', e => { lift(e); if (!fingers.size) m.down = false; });
    canvas.addEventListener('wheel', e => { e.preventDefault(); const dy = e.deltaMode ? e.deltaY * 30 : e.deltaY; if (E.active) E.wheel(dy, e.clientX, e.clientY); else zoom(dy); }, { passive: false });
    addEventListener('pagehide', () => { if (!g.noSave) save(); });
  }

  // Автоподстройка резкости. Медленно две секунды подряд — картинка чуть мягче; когда нагрузка прошла, резкость возвращается.
  // Если возврат снова всё замедлил, следующая попытка будет позже. Если снижение не помогло, дело не в пикселях
  // (например, браузер сам держит 30 кадров/с): возвращаем резкость и минуту не трогаем.
  const STEPS = [1, 0.85, 0.7, 0.56], tn = { i: 0, l: [], t: 0, first: 0, calm: 0, wait: 12, hold: 0, up: false };
  function tune(real) {
    if (g.blend || real > 0.2 || (tn.hold -= real) > 0) return; tn.l.push(real); if ((tn.t += real) < 2) return;
    const mid = tn.l.sort((a, b) => a - b)[tn.l.length >> 1]; tn.l = []; tn.t = 0; // середина, а не среднее: одиночный рывок резкость не меняет
    const set = i => { tn.i = i; tn.calm = 0; R.view.scale = STEPS[i]; };
    if (mid > 0.0205) {
      if (tn.up) { tn.up = false; tn.wait = Math.min(120, tn.wait * 2); } if (!tn.i) tn.first = mid;
      if (tn.i < STEPS.length - 1) set(tn.i + 1); else if (mid > tn.first * 0.93) { set(0); tn.hold = 60; }
    } else if (tn.i) { tn.up = false; if ((tn.calm += 2) >= tn.wait) { set(tn.i - 1); tn.up = true; } } else { tn.up = false; if ((tn.calm += 2) > 60) tn.wait = 12; }
  }
  let last = 0, saveT = 0, lookT = 0;
  // что сейчас на глазах, то и попало в библиотеку: постройки, машины, местные звери
  function notice() {
    const p = stream.planet, e = cur(); if (g.level !== 'planet' || !p || !e || !g.pl || g.blend || g.pl.h > 45) return; const keys = [], name = e.body.name, F = p.folk; if (F && F.b) for (const k in F.b) if (F.b[k].hit) { F.b[k].hit = false; if (!k.includes('my:')) keys.push(k); } if (p.civ && p.civ.k !== undefined && keys.length) keys.push('cast:' + p.civ.k); if (keys.length) KS.Library.meet(keys, name);
    if (p.fauna) { const S = new Set(); for (const a of p.fauna.animals) if (!S.has(a.s) && V.dist(a.dir, g.pl.dir) * p.R < 24) { S.add(a.s); KS.Library.spot(a.s.g, name); } }
  }
  function frame(now) {
    const real = clamp((now - last) / 1000 || 0.016, 0, 0.5), dt = Math.min(real, 0.05); last = now;
    tune(real); R.resize(canvas); g.t += real; regen(real);
    if (KS.E.active) KS.E.frame(dt);
    else {
      stream.tick(); stepOut(dt); g.show = Math.min(1, g.show + dt * 2.2);
      if (g.level === 'galaxy') frameGalaxy(dt); else if (g.level === 'system') frameSystem(dt); else framePlanet(dt);
    }
    if (g.fx && !KS.E.active) g.fx(); g.fx = null; KS.A.engine(KS.E.active ? 0 : g.thrust, !!g.under, dt); R.end(); UI.frame(dt); if ((lookT += real) > 1.5) { lookT = 0; if (!KS.E.active) notice(); } if ((saveT += real) > 6) { saveT = 0; save(); }
  }
  // сразу к нужной планете: только для замеров (test/perf.js)
  function visit(star, body) { if (stream.sys) stream.collapseSystem(g.t); g.star = star; g.body = body; g.gp = starP(star); stream.expandSystem(star, g.t); cam = null; g.blend = g.glide = g.jump = g.travel = null; enterPlanet(); }
  // сразу ко всей системе: для ссылки #звезда
  function arrive(star) {
    if (stream.sys) stream.collapseSystem(g.t); g.star = star; g.body = 0; g.gp = starP(star); stream.expandSystem(star, g.t); while (stream.bodies.some(e => !e.lo.ready)) for (const e of stream.bodies) if (!e.lo.ready) e.lo.bake();
    const c = lens(); place(); cam = null; Object.assign(c, { yaw: 0.6, pitch: 0.62, dist: c.max * 0.62, to: c.max * 0.5, at: [0, 0, 0] }); Object.assign(g, { dive: null, travel: null, wantDown: false, auto: null, jump: null, glide: null, blend: null, dock: stream.bodies.length ? 0 : -1, sel: -1, sv: [0, 0, 0] }); if (g.dock < 0) g.sp = [stream.sys.radius * 2.5, 1, 0]; go('system');
  }
  const loop = now => { frame(now); requestAnimationFrame(loop); };

  KS.game = { g, frame, visit, up, down, zoom, nudge, select, launch, flyTo, tool, harvest, buy, reset, save, screen, range, maxEnergy, holdCap, jumpCost, grainCount, nextGrain, canPay, starP, cur, alive, onFoot, keyR, keyF, keyG, keyT, land, board, flash, keyV, inSea, canDive, useNear, findSpot, openShip, openBeast, canRelease, setPress, held, UM, TOOLS, DRIVE, BATTERY, HOLD, POST,
    get stream() { return stream; }, get store() { return store; }, get cam() { return cam; }, get canvas() { return canvas; }, get pilot() { return pilot; }, get craft() { return craft; } };

  addEventListener('DOMContentLoaded', () => {
    UI = KS.UI; canvas = document.getElementById('view');
    try { R.init(canvas); } catch (e) { UI.fatal(e.message); return; }
    canvas.addEventListener('webglcontextlost', () => { g.noSave || save(); UI.fatal('Видеокарта сбросила контекст. Обнови страницу: прогресс сохранён.'); });
    store = new D.Store(); g.star = U.home(); const had = load(); buildShip(); buildPilot(); g.gp = starP(g.star);
    stream = new KS.Stream(store, g.designs); stream.alive = alive; stream.expandSystem(g.star, g.t); R.resize(canvas); g.press = recall(); UI.init(); KS.E.init(); KS.Library.load(); input();
    if (g.body >= stream.bodies.length) g.body = 0;
    if (cur()) enterPlanet(); else { stream.collapseSystem(g.t); go('galaxy'); }
    // Адрес вида #звезда:тело открывает планету для просмотра, #звезда — всю систему. Сохранение игрока при этом не меняется
    const q = /^#(\d+)(?::(\d+))?$/.exec(location.hash), sys = q && +q[1] < U.STARS && U.system(+q[1]); addEventListener('hashchange', () => location.reload());
    if (sys && (q[2] === undefined || sys.bodies[+q[2]])) { save(); g.noSave = true; if (q[2] === undefined) arrive(+q[1]); else visit(+q[1], +q[2]); toast('Просмотр по ссылке: полёт отсюда не сохраняется', 'gold'); } else if (!had) UI.help();
    requestAnimationFrame(loop);
  });
})();
