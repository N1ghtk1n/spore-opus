// Рендер на Three.js: запекание планет на GPU, квадродерево LOD, сцены трёх уровней.
(function () {
  'use strict';
  const KS = window.KS, { G, U, V, M, clamp, lerp, smooth, hsl } = KS;
  const AMP = 0.11, WAVE = 0.17, GRID = 32, MAX_NODES = 700, FOV = 0.85;
  const CLO = 1.122, CHI = 1.16, AIR = 0.01; // слой облаков у планеты издалека, в радиусах; вблизи дно и верх у каждой планеты свои (U.clouds). AIR — сколько воздуха над облаками
  let P = {}, patch, nodeBuf = new Float32Array(MAX_NODES * 4), beamMesh, COVER, thumbT, air = [0, 0, 0, 0], starMesh, skyMesh, beltMesh, sparks, packT, packBuf, main, front, side, cur;
  const ROOTS = new Float32Array([0, 1, 2, 3, 4, 5].flatMap(f => [f, 0, 0, 1]));
  const view = { w: 1, h: 1, px: 1, asp: 1, scale: 1 };

  function init(canvas) {
    G.init(canvas);
    for (const k in KS.S) P[k] = G.program(KS.S[k][0], KS.S[k][1], k);
    G.warm(P); main = cur = new G.Pass(); side = new G.Pass(); front = new G.Pass();
    // Одна сетка 32x32 с «юбкой» на все заплатки всех планет
    const v = [], id = [], n = GRID + 1, at = (i, j) => j * n + i;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v.push(i / GRID, j / GRID, 0);
    const quad = (a, b, c, d) => id.push(a, b, c, b, d, c);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) quad(at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1));
    for (let e = 0; e < 4; e++) {
      const base = v.length / 3, top = k => e === 0 ? at(k, 0) : e === 1 ? at(k, GRID) : e === 2 ? at(0, k) : at(GRID, k);
      for (let k = 0; k < n; k++) { const t = top(k) * 3; v.push(v[t], v[t + 1], 1); }
      for (let k = 0; k < GRID; k++) quad(top(k), top(k + 1), base + k, base + k + 1);
    }
    patch = G.mesh([['aGrid', 3, new Float32Array(v)]], new Uint16Array(id), { inst: [['iNode', 4, MAX_NODES]] });
    beamMesh = G.mesh(KS.Mesh.beam().attrs());
    COVER = [{ stone: 0, cell: 0.3, n: 56, max: 16, scale: 0.17, m: KS.Mesh.tuft() }, { stone: 1, cell: 0.8, n: 30, max: 24, scale: 0.2, m: KS.Mesh.stone(7) }];
    for (const c of COVER) { const max = (c.n * 2 + 1) ** 2; c.buf = new Float32Array(max * 4); c.rnd = new Float32Array(max * 4); c.mesh = G.mesh(c.m.attrs(), null, { inst: [['aCell', 4, max], ['aRnd', 4, max]] }); }
    const pts = n => G.mesh([['aH', 3, new Float32Array(n * 3)], ['aG', 3, new Float32Array(n * 3)]], null, { mode: 'points' }); skyMesh = pts(2600); beltMesh = pts(1800);
    sparks = G.mesh([['aV', 1, new Float32Array([0, 1, 2, 2, 1, 3])]], null, { inst: [['aH', 3, 190], ['aG', 3, 190]] }); sparks.h = randoms(190, 1, 5);
    // Звёзды галактики: 28 байт на звезду, системы вокруг них не создаются
    const pos = new Float32Array(U.STARS * 3), col = new Float32Array(U.STARS * 4);
    for (let i = 0; i < U.STARS; i++) { const c = U.starClass(i); pos.set(U.starPos(i), i * 3); col.set([...c.col, i === U.CORE ? 3 : 0.24 + c.size * 0.1], i * 4); }
    starMesh = G.mesh([['aP', 3, pos], ['aC', 4, col]], null, { mode: 'points' });
    R.starPos = pos;
  }
  // по два случайных вектора на точку: из тех же хешей, что и вся вселенная
  function randoms(n, seed, step) { const h = new Float32Array(n * 3), g = new Float32Array(n * 3); for (let i = 0; i < n; i++) { h.set(KS.hv(i, seed), i * 3); g.set(KS.hv(i, seed + step), i * 3); } return [h, g]; }
  function seedPoints(m, n, seed, step) { if (m.seed === seed) return; m.seed = seed; randoms(n, seed, step).forEach((d, i) => m.refill(i, d)); }

  function resize(canvas) {
    const d = Math.min(window.devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(2.6e6 / Math.max(1, canvas.clientWidth * canvas.clientHeight)))) * view.scale, w = Math.max(1, Math.round(canvas.clientWidth * d)), h = Math.max(1, Math.round(canvas.clientHeight * d));
    if (canvas.width !== w || canvas.height !== h || view.w !== w || view.h !== h) G.renderer.setSize(w, h, false);
    view.w = w; view.h = h; view.asp = w / h; view.px = h * 0.5 / Math.tan(FOV / 2); view.dpr = d;
  }

  // Камера Three.js плюс готовые массивы: ими пользуются отбор заплаток, прицел и шейдеры
  function camera(eye, at, up, near, far) {
    const c = G.camera; c.fov = FOV * 57.29577951308232; c.aspect = view.asp; c.near = near; c.far = far; c.updateProjectionMatrix();
    c.up.set(...up); c.position.set(...eye); c.lookAt(...at); c.updateMatrixWorld(true);
    const el = m => new Float32Array(m.elements), pr = c.projectionMatrix, vm = c.matrixWorldInverse.elements, sky = c.matrixWorldInverse.clone(); sky.setPosition(0, 0, 0);
    return rays({ eye, vp: el(pr.clone().multiply(c.matrixWorldInverse)), vpSky: el(pr.clone().multiply(sky)), right: [vm[0], vm[4], vm[8]], up: [vm[1], vm[5], vm[9]], fwd: [-vm[2], -vm[6], -vm[10]] });
  }
  function rays(c) { const t = Math.tan(FOV / 2); c.uRayX = V.mul(c.right, t * view.asp); c.uRayY = V.mul(c.up, t); c.uRayZ = c.fwd; return c; }
  // Та же камера в координатах вложенного мира: точка p там — это T + s·Q·p здесь. Картинка совпадает до пикселя,
  // поэтому планету, систему и галактику можно рисовать в одном кадре, каждую в своём масштабе.
  function inner(cam, Q, s, T) {
    const x = Q.slice(0, 3), y = Q.slice(3, 6), z = Q.slice(6, 9), b = v => [V.dot(x, v), V.dot(y, v), V.dot(z, v)], vp = M.mul(cam.vp, M.basis(x, y, z, T, s)); for (let i = 0; i < 16; i++) vp[i] /= s;
    return rays({ eye: V.mul(b(V.sub(cam.eye, T)), 1 / s), vp, vpSky: M.mul(cam.vpSky, M.basis(x, y, z, [0, 0, 0], 1)), right: b(cam.right), up: b(cam.up), fwd: b(cam.fwd) });
  }
  // обратно: из вложенного мира во внешний
  function outer(cam, Q, s, T) { const q = [Q[0], Q[3], Q[6], Q[1], Q[4], Q[7], Q[2], Q[5], Q[8]]; return inner(cam, q, 1 / s, V.mul(KS.M3.tv(Q, T), -1 / s)); }
  // нарисовать один объект прямо в текстуру, минуя сцену кадра
  function bakeTo(rt, face, prog, vals) { side.begin(); side.add(prog, G.tri, vals, 'off', ''); side.render(rt, face, [0, 0, 0], 1); }

  // --- планета на GPU
  class PlanetGfx {
    constructor(body, res) {
      this.body = body; this.srf = U.surface(body); this.res = res; this.step = 0;
      this.steps = body.gas ? 0 : body.order === 6 ? 24 : 18; if (body.order === 6) this.tint = G.cube(res >> 1, false, false); // у Лукоречья ещё карта красок: какая страна какого цвета
      if (!body.gas) { this.height = G.cube(res, true, false); this.normal = G.cube(res, false, true); this.weather = G.cube(res >> 1, false, false); }
      const s = this.srf, a = new Float32Array(U.MAX_BRUSH * 4), b = new Float32Array(U.MAX_BRUSH * 4);
      s.brushes.forEach((q, i) => { a.set([...q.dir, q.rad], i * 4); b.set([q.type, q.str, q.hot || 0, 0], i * 4); });
      this.bA = a; this.bB = b;
    }
    get ready() { return this.step >= this.steps; }
    get bytes() { return this.body.gas ? 0 : this.height.bytes + this.normal.bytes + this.weather.bytes + (this.tint ? this.tint.bytes : 0); }
    // Одна грань за шаг: запекание размазывается по кадрам и не даёт рывка
    bake() {
      if (this.ready) return;
      const k = this.step++, s = this.srf;
      if (k < 6 && this.tint) bakeTo(this.height.rt, k, P.sagahigh, { uFace: k, uNB: s.brushes.length, uSeed: s.seed, uSeaH: s.sea, uBA: this.bA, uBB: this.bB }); else if (k > 17) bakeTo(this.tint.rt, k - 18, P.sagapaint, { uFace: k - 18, uVegA: s.vegA, uVegB: s.vegB });
      else if (k < 6) bakeTo(this.height.rt, k, P.height, { uFace: k, uNB: s.brushes.length, uSeed: s.seed, uShape: [s.freq, s.warp, s.cont, s.ridge], uTerrace: s.terrace, uSeaH: s.sea, uBA: this.bA, uBB: this.bB });
      else if (k > 11) bakeTo(this.weather.rt, k - 12, P.weather, { uFace: k - 12, uSeed: s.seed });
      else {
        this.normal.tex.generateMipmaps = k === 11; // уменьшенные копии нужны один раз, после последней грани
        bakeTo(this.normal.rt, k - 6, P.normal, { uFace: k - 6, uHeight: this.height.tex, uEps: 1.6 / this.res, uAmp: AMP });
      }
    }
    // Копия высот и влажности на CPU: по ней ходят персонаж и звери. Можно читать по одной грани за кадр.
    // Дробные текстуры WebGL1 читать не обязан, поэтому высота сначала раскладывается по трём байтам цвета.
    packFace(f) { const n = this.res; if (!packT || packT.width !== n) { if (packT) packT.dispose(); packT = G.target(n, n, false); packBuf = new Uint8Array(n * n * 4); } bakeTo(packT, 0, P.pack, { uFace: f, uHeight: this.height.tex }); }
    readHeights(into, only, packed) {
      const n = this.res, out = into ? into.data : new Float32Array(n * n * 6), wet = into ? into.wet : new Uint8Array(n * n * 6);
      for (let f = 0; f < 6; f++) {
        if (only !== undefined && f !== only) continue;
        if (!packed) this.packFace(f); const buf = G.read(packT, n, packBuf);
        for (let i = 0, j = 0, o = f * n * n; i < n * n; i++, j += 4, o++) { out[o] = (buf[j] * 65536 + buf[j + 1] * 256 + buf[j + 2]) / 16777215 * 8 - 4; wet[o] = buf[j + 3]; }
      }
      return into || { n, data: out, wet, bytes: out.byteLength + wet.byteLength };
    }
    free() { if (!this.body.gas) { this.height.free(); this.normal.free(); this.weather.free(); if (this.tint) this.tint.free(); } }
  }

  function faceUV(d) {
    const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]);
    if (x >= y && x >= z) return d[0] > 0 ? [0, -d[2] / x, -d[1] / x] : [1, d[2] / x, -d[1] / x];
    if (y >= z) return d[1] > 0 ? [2, d[0] / y, d[2] / y] : [3, d[0] / y, -d[2] / y];
    return d[2] > 0 ? [4, d[0] / z, -d[1] / z] : [5, -d[0] / z, -d[1] / z];
  }
  const sampleWet = (map, d) => { const [f, s, t] = faceUV(d), n = map.n, i = clamp(Math.floor((s * 0.5 + 0.5) * n), 0, n - 1), j = clamp(Math.floor((t * 0.5 + 0.5) * n), 0, n - 1); return map.wet[f * n * n + j * n + i] / 255; };
  function sampleHeight(map, d) {
    const x = Math.abs(d[0]), y = Math.abs(d[1]), z = Math.abs(d[2]); let f, s, t, m;
    if (x >= y && x >= z) { m = x; t = -d[1]; if (d[0] > 0) { f = 0; s = -d[2]; } else { f = 1; s = d[2]; } }
    else if (y >= z) { m = y; s = d[0]; if (d[1] > 0) { f = 2; t = d[2]; } else { f = 3; t = -d[2]; } }
    else { m = z; t = -d[1]; if (d[2] > 0) { f = 4; s = d[0]; } else { f = 5; s = -d[0]; } }
    const n = map.n, u = clamp((s / m * 0.5 + 0.5) * n - 0.5, 0, n - 1.001), v = clamp((t / m * 0.5 + 0.5) * n - 0.5, 0, n - 1.001);
    const i = u | 0, j = v | 0, a = u - i, b = v - j, o = f * n * n + j * n + i, q = map.data;
    return lerp(lerp(q[o], q[o + 1], a), lerp(q[o + n], q[o + n + 1], a), b);
  }

  const FACE = (f, x, y) => V.norm([[1, -y, -x], [-1, -y, x], [x, 1, y], [x, -1, -y], [x, -y, 1], [-x, -y, -1]][f]);

  // Квадродерево: ближе к камере — мельче заплатки; за горизонтом и вне кадра — пропуск
  function selectNodes(cam, Rp) {
    const c = cam.eye, cl = V.len(c), cd = V.mul(c, 1 / cl), m = cam.vp; let n = 0;
    const hor = Math.acos(clamp(Rp * 0.97 / cl, -1, 1)) + 0.42;
    const pl = [];
    for (const [i, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
      const q = [0, 1, 2, 3].map(k => m[k * 4 + 3] + s * m[k * 4 + i]), l = Math.hypot(q[0], q[1], q[2]); pl.push(q.map(x => x / l));
    }
    const rec = (f, u, v, s, dep) => {
      const d = FACE(f, (u + s / 2) * 2 - 1, (v + s / 2) * 2 - 1), rad = s * 1.25;
      if (Math.acos(clamp(V.dot(d, cd), -1, 1)) - rad > hor) return;
      const p = V.mul(d, Rp), br = rad * Rp + Rp * 0.12;
      for (const q of pl) if (q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] < -br) return;
      const dist = Math.max(0.1, V.dist(p, c) - rad * Rp * 0.6);
      if (dep < 7 && dist < s * Rp * 2.3) { const h = s / 2; rec(f, u, v, h, dep + 1); rec(f, u + h, v, h, dep + 1); rec(f, u, v + h, h, dep + 1); rec(f, u + h, v + h, h, dep + 1); return; }
      if (n < MAX_NODES) { nodeBuf[n * 4] = f; nodeBuf[n * 4 + 1] = u; nodeBuf[n * 4 + 2] = v; nodeBuf[n * 4 + 3] = s; n++; }
    };
    for (let f = 0; f < 6; f++) rec(f, 0, 0, 1, 0);
    return n;
  }

  // Климат -> параметры шейдеров. Терраформирование меняет только эти числа, карта высот остаётся той же.
  function climate(body, live, srf) {
    const wet = Math.max(smooth(0.1, 0.24, live.atm), smooth(0.78, 0.86, live.temp)), k = U.clouds(body, live, srf);
    const hot = smooth(0.8, 0.9, live.temp);
    return {
      uTemp: live.temp, uAtm: live.atm, uWet: wet, uSea: srf.sea - (1 - wet) * 0.5, uLife: live.lifeV === undefined ? live.life : live.lifeV,
      uCover: lerp(k.cover, Math.max(k.cover, 0.86), front1), uDense: lerp(k.dense, Math.max(k.dense, 1), front1), uTint: gloom1 ? V.lerp(k.tint, V.mul(murk1, 1.7), 0.75 * gloom1) : k.tint, uAsh: k.ash, fall: k.fall, lo: k.lo, hi: k.hi, uSky: V.lerp(V.lerp(srf.sky, [0.27, 0.095, 0.05], hot * 0.85), murk1, 0.85 * gloom1)
    };
  }
  const planet = (prog, vals, o, blend, flags) => cur.add(prog, patch, vals, blend, flags, o.nodes || 6, [o.nodes ? nodeBuf.subarray(0, o.nodes * 4) : ROOTS]);
  const SOLID = 'tw'; // проверять глубину и писать её
  // Ямы (L: [направление, радиус]) прорезаны в самой земле. Заплатки, которых они касаются, уходят в конец списка: их рисует своя программа. → сколько таких
  const PITS = new Float32Array(16), dug = (L, n, Rp) => { PITS.fill(0); L.forEach(([d, r], i) => { if (i < 4) PITS.set([d[0], d[1], d[2], r / Rp], i * 4); }); let k = n; for (let i = 0; i < k;) { const j = i * 4, s = nodeBuf[j + 3], c = FACE(nodeBuf[j], (nodeBuf[j + 1] + s / 2) * 2 - 1, (nodeBuf[j + 2] + s / 2) * 2 - 1); if (!L.some(([d, r]) => V.dist(c, d) < s * 1.25 + r / Rp)) { i++; continue; } k--; for (let q = 0; q < 4; q++) { const t = nodeBuf[j + q]; nodeBuf[j + q] = nodeBuf[k * 4 + q]; nodeBuf[k * 4 + q] = t; } } return n - k; };

  // Ад: у восьми ближайших к камере мест лава не пробивается где попало — шейдеру нужны их середины и радиусы
  const CALM = new Float32Array(32), calm = (s, L, e, m, b) => { CALM.fill(0); if (!s.order || s.order.k !== 4) return CALM; const v = [e[0] - m[0], e[1] - m[1], e[2] - m[2]], Rw = U.worldR(b); (L || s.order.sites).map(t => [t.c || t.dir, t.kind === 'lake' ? 20 : t.T]).sort((a, b) => V.dot(b[0], v) - V.dot(a[0], v)).slice(0, 8).forEach(([d, T], i) => CALM.set([d[0], d[1], d[2], T * 0.95 / Rw], i * 4)); return CALM; };
  // o: {t, nodes, detail, ship:[dir,r], focus, clear, towns}
  function drawPlanetOpaque(e, gfx, cam, model, sun, o) {
    const s = gfx.srf;
    const base = { uCalm: calm(s, o.towns, cam.eye, model, e.body), uVP: cam.vp, uModel: model, uCam: cam.eye, uSun: sun, uTime: o.t, uDetail: o.detail || 0, uShip: o.ship || [0, 0, 0, 0], uR: o.full ? model[3] : 0, uAir: air };
    if (e.body.gas) { planet(P.gas, { ...base, uAmp: 0, uLevel: 0, uGA: s.gas[0], uGB: s.gas[1], uGC: s.gas[2], uSeed: s.seed }, o, 'off', SOLID); return; }
    if (!gfx.ready) { planet(P.sun, { ...base, uAmp: 0, uLevel: 0, uCol: V.mul(s.rockB, 0.5) }, o, 'off', SOLID); return; }
    const c = climate(e.body, e.live, s);
    const land = { ...base, ...(gfx.tint ? { uLand: gfx.tint.tex } : null), ...c, uAmp: AMP, uLevel: -10, uHeight: gfx.height.tex, uNormal: gfx.normal.tex, uRockA: s.rockA, uRockB: s.rockB, uSand: s.sand, uAcc: s.acc, uStrata: s.strata, uDune: s.dune, uScar: e.body.order === 5 ? 1 : 0, uVegA: s.vegA, uVegB: s.vegB, uFlower: s.flower, uWaterCol: s.water }, h = o.pits && o.pits.length && o.nodes && !gfx.tint ? dug(o.pits, o.nodes, model[3]) : 0;
    if (h) cur.add(P.terrapit, patch, { ...land, uPit: PITS }, 'off', SOLID, h, [nodeBuf.subarray((o.nodes - h) * 4, o.nodes * 4)]);
    if (!h || h < o.nodes) planet(gfx.tint ? P.sagaland : P.terrain, land, h ? { nodes: o.nodes - h } : o, 'off', SOLID);
  }
  function drawPlanetSea(e, gfx, cam, model, sun, o) {
    if (e.body.gas || !gfx.ready) return;
    const s = gfx.srf, c = climate(e.body, e.live, s); if (c.uWet < 0.02) return;
    planet(P.sea, { uVP: cam.vp, uModel: model, uCam: cam.eye, uSun: sun, uTime: o.t, uDetail: o.detail || 0, uShip: o.ship || [0, 0, 0, 0], uR: o.full ? model[3] : 60, uWave: o.full ? WAVE : 0, uAir: air, ...c, uAmp: AMP, uLevel: c.uSea, uHeight: gfx.height.tex, uWaterCol: s.water, uSand: s.sand }, o, 'alpha', SOLID);
  }
  function drawPlanetAir(e, gfx, cam, model, sun, o) {
    const s = gfx.srf;
    if (e.body.ring) {
      const tl = e.body.tilt, q = o.Q || KS.M3.id(), ax = KS.M3.tv(q, [Math.cos(tl), Math.sin(tl), 0]), az = KS.M3.tv(q, [0, 0, 1]); // кольцо не крутится вместе с планетой
      cur.add(P.ring, G.quad, { uVP: cam.vp, uModel: model, uAx: ax, uAz: az, uRad: [1.4, 2.35], uCol: V.lerp(s.gas[2], [0.6, 0.55, 0.45], 0.4), uSun: sun, uSeedF: s.seed[0] }, 'alpha', 't');
    }
    const c = e.body.gas ? { uAtm: 0.35, uSky: s.gas[0], uSea: 0, lo: CLO, hi: CHI } : climate(e.body, e.live, s), far = o.surf === undefined ? 1 : o.surf, lo = lerp(c.lo, CLO, far), hi = lerp(c.hi, CHI, far); // издалека высокое небо опускается к планете: иначе тучи висели бы вокруг неё скорлупой
    if (c.uAtm > 0.03) cur.add(P.atmo, G.quad, { uRayX: cam.uRayX, uRayY: cam.uRayY, uRayZ: cam.uRayZ, uVP: cam.vp, uModel: model, uCam: cam.eye, uRight: cam.right, uUp: cam.up, uFullscreen: o.inside ? 1 : 0, uSurf: far, uSun: sun, uSky: c.uSky, uAtm: c.uAtm, uTop: hi + AIR, uSeaR: 1 + c.uSea * (e.body.gas ? 0 : AMP) }, 'pre', 't');
    // облака после воздуха: дымку перед собой они учитывают сами
    if (!e.body.gas && gfx.ready && c.uCover > 0) {
      const r = V.dist(cam.eye, model) / model[3], fine = o.detail || 0, close = !!o.full && fine > 0, fade = close ? 1 : smooth(28, 80, view.px / r); if (fade <= 0) return; // у крошечного шарика на небе облака только рябят
     
      const look = { uVP: cam.vp, uModel: model, uCam: cam.eye, uSun: sun, uTime: o.t, ...c, uAmp: 1, uLo: lo, uHi: hi, uSteps: close ? 30 : 16, uDetail: fine, uWeather: gfx.weather.tex, uAir: air, uFocus: o.focus, uClear: o.clear, uFade: fade };
      if (close) {
        const w = Math.max(1, view.w >> 1), h = Math.max(1, view.h >> 1); if (!cloudT || cloudT[0].width !== w || cloudT[0].height !== h) { if (cloudT) cloudT.forEach(q => q.dispose()); cloudT = [0, 1].map(() => G.target(w, h, false)); }
        for (const [i, top] of r < lo ? [[0, 2]] : [[0, 2], [1, 3]]) {
          side.begin(); side.add(P.cloudlow, G.tri, { ...look, uTop: top, uRayX: cam.uRayX, uRayY: cam.uRayY, uRayZ: cam.uRayZ }, 'off', ''); side.render(cloudT[i], 0, [0, 0, 0], 0);
          cur.add(P.sheet, G.tri, { uTex: cloudT[i].texture, uTexel: [1 / w, 1 / h] }, 'pre', i ? '' : 't');
        }
      } else planet(P.clouds, { ...look, uLevel: hi - 1, uTop: 1 }, {}, 'alpha', 't');
    }
  }

  let two = false, dust, cloudT;
  const DRY = [0, 0, 0, 0], K = G.glob;
  // Кто стоит на земле рядом с камерой: восемь ближайших тел, вокруг них трава и кусты расступаются на следующем кадре
  const FEET = G.glob.uFoot = new Float32Array(32), RING = G.glob.uTread = new Float32Array(4), stood = []; // uTread — шар вокруг всех восьми: травинке за ним проверять нечего
  const tread = (p, r) => { stood.push([0, p, r]); };
  function part(cam) { for (const q of stood) q[0] = V.dist(q[1], cam.eye); stood.sort((a, b) => a[0] - b[0]); FEET.fill(0); let n = 0, c = [0, 0, 0], w = -1; for (; n < 8 && n < stood.length && stood[n][0] < 16; n++) { const [, p, r] = stood[n]; FEET.set([p[0], p[1], p[2], r], n * 4); c = V.add(c, p); } if (n) c = V.mul(c, 1 / n); for (let i = 0; i < n; i++) w = Math.max(w, V.dist(c, stood[i][1]) + stood[i][2] + 1.2); RING.set([c[0], c[1], c[2], w]); stood.length = 0; }
  function begin() { air = [0, 0, 0, 0]; K.uWat = K.uLamp = K.uGrade = DRY; cur = main; two = false; main.begin(); }
  // дальше всё рисуется поверх космоса с чистой глубиной: так небо планеты ложится и на солнце, и на луны
  function split() { two = true; cur = front; front.begin(main); }
  // дымка между камерой и предметами на планете; k — её сила
  function haze(Rp, seaR, k, top) { air = [Rp, (top || CHI) + AIR, seaR, k]; }
  // светофильтр на весь кадр: тон и сила
  // непогода над камерой: тучи сходятся. 0 — обычное небо
  let front1 = 0, gloom1 = 0, murk1 = [0.2, 0.24, 0.29]; const storm = (v, k, c) => { front1 = v; gloom1 = k || 0; if (c) murk1 = c; }; // тучи сходятся на v, небо и облака уходят в цвет c на k
  const grade = (tone, k) => { K.uGrade = [...tone, k]; };
  // камера под водой: туман, каустика и фара сразу у всех программ
  function dive(col, t, lamp, dir) { K.uWat = [...col, 1]; K.uWT = t % 900; K.uLamp = lamp || DRY; K.uLampD = dir || DRY; }
  const motes = (cam, kind, col, al, size, box, ctx, blend) => { if (!dust) { dust = G.mesh([['aV', 1, new Float32Array([0, 1, 2, 2, 1, 3])]], null, { inst: [['aH', 3, 420], ['aG', 3, 420]] }); dust.h = randoms(420, 11, 6); }
    cur.add(P.motes, dust, { ...ctx, uVP: cam.vp, uCam: cam.eye, uRight: cam.right, uUp: cam.up, uCol: col, uAl: al, uSize: size, uBox: box, uKind: kind }, blend || 'add', 't', 420, dust.h); };
  const deep = (cam, sun) => cur.add(P.deep, G.tri, { ...rayU(cam), uSun: sun }, 'off', '');
  const shafts = (cam, sun) => cur.add(P.shafts, G.tri, { ...rayU(cam), uSun: sun }, 'add', '');
  const rayU = cam => ({ uRayX: cam.uRayX, uRayY: cam.uRayY, uRayZ: cam.uRayZ, uCam: cam.eye, uAir: air });
  const add = (k, mesh, vals, blend, flags, n, data) => cur.add(P[k], mesh, vals, blend, flags, n, data);
  // освещение предметов на планете: общие значения для LITFS
  const lit = cam => ({ uVP: cam.vp, uCam: cam.eye, uGlow: 0, uFlat: 0, uShade: 0, uAir: air, uTintBad: DRY });
  // показать собранный кадр
  function end() { main.render(null, 0, [0.012, 0.02, 0.02], 1); if (two) { G.renderer.autoClearColor = false; front.render(null, 0); G.renderer.autoClearColor = true; } }
  function sky(cam, st, fade) {
    const r = new KS.Rng(KS.hash(st.seed, 9)), h = r.next(); seedPoints(skyMesh, 2600, st.i, 3);
    cur.add(P.nebula, G.tri, { uRayX: cam.uRayX, uRayY: cam.uRayY, uRayZ: cam.uRayZ, uFade: fade, uSeed: [r.range(-9, 9), r.range(-9, 9), r.range(-9, 9)], uNA: hsl(h, 0.6, 0.5), uNB: hsl(h + r.range(0.15, 0.4), 0.65, 0.5) }, 'off', '');
    cur.add(P.sky, skyMesh, { uVP: cam.vpSky, uPx: view.dpr, uFade: fade }, 'add', '');
  }
  function glow(cam, p, size, col, core, depth) { cur.add(P.glow, G.quad, { uVP: cam.vp, uC: p, uRight: cam.right, uUp: cam.up, uS: size, uCol: col, uCore: core }, 'add', depth ? 't' : ''); }
  // sh: {mesh, pos, up, fwd, size, beam (длина луча), upV}
  function shipMatrix(sh) { const f = V.tangent(sh.fwd, sh.up); return M.basis(V.cross(sh.up, f), sh.up, f, sh.pos, sh.size); }
  function ship(cam, sh, sun, sky3, atm, flat) {
    cur.add(P.mesh, sh.mesh, { uVP: cam.vp, uM: shipMatrix(sh), uUpV: sh.upV || sh.up, uSun: sun, uSky: sky3 || [0.2, 0.25, 0.3], uCam: cam.eye, uAtm: atm || 0, uGlow: 0, uAlpha: 1, uFlat: flat ? 1 : 0, uShade: 0, uGloss: 0.85, uAir: air, uTintBad: sh.bad ? [0.8, 0.05, 0.03] : [0, 0, 0] }, 'off', SOLID);
    if (sh.beam > 0) {
      const u = sh.upV, b = V.anyTangent(u), m = M.basis(b, u, V.cross(b, u), V.mad(sh.pos, u, -sh.size * 0.3), 1), w = 0.9;
      for (let i = 0; i < 3; i++) { m[i] *= w; m[4 + i] *= sh.beam; m[8 + i] *= w; }
      cur.add(P.mesh, beamMesh, { uVP: cam.vp, uM: m, uUpV: u, uSun: sun, uCam: cam.eye, uGlow: 1, uShade: 0, uAlpha: 0.22 }, 'add', 't');
    }
  }
  // Столб света от земли вверх
  function pillar(cam, pos, up, len, rad, col) {
    cur.add(P.ray, G.quad, { uVP: cam.vp, uO: pos, uUpD: up, uCam: cam.eye, uLen: len, uRad: rad, uCol: col }, 'add', 't');
  }
  // Насколько видно тело рядом с камерой: 1 — целиком, 0 — камера уже в нём. Проходящий мимо тает, а не закрывает собой весь экран
  function close(cam, pos, up, fwd, sk, s) {
    const [a, b] = sk.box, h = b[1] * s, tall = h > (b[2] - a[2]) * s, r = Math.max(b[0] * s, tall ? (b[2] - a[2]) * s * 0.4 : h * 0.4), A = tall ? pos : V.mad(V.mad(pos, up, h * 0.6), fwd, a[2] * s), B = tall ? V.mad(pos, up, h) : V.mad(V.mad(pos, up, h * 0.6), fwd, b[2] * s), l = V.sub(B, A), k = clamp(V.dot(V.sub(cam.eye, A), l) / Math.max(1e-6, V.dot(l, l)), 0, 1);
    return smooth(r + 0.02, r * 1.6 + 0.22, V.dist(cam.eye, V.mad(A, l, k)));
  }
  const PLAIN = [0, 0, 0], NORIM = [0, 0, 0, 0];
  function creature(cam, mesh, bones, mat, up, sun, sky3, atm, flat, dye, tone, veil, face, rim) { // rim — цвет и сила каймы по силуэту, минус — чёрная; face — лицо от KS.Moves.mask или просто насколько закрыты глаза; чуть-чуть веко видно всегда
    const F = face && face.look ? [face.up, face.tilt, face.smile, face.blink] : [0, 0, 0.12, Math.max(0.2, face || 0)];
    cur.add(P.skin, mesh, { uVP: cam.vp, uM: mat, uB: bones, uUpV: up, uSun: sun, uSky: sky3, uCam: cam.eye, uAtm: atm, uGlow: 0, uFlat: flat ? 1 : 0, uShade: 0, uAir: air, uTintBad: [0, 0, 0], uDye: dye, uTone: tone, uVeil: veil || 0, uRim: rim || NORIM, uFace: F, uLook: face && face.look || PLAIN }, 'off', SOLID);
  }
  function blob(cam, pos, n, f, sx, sz, al) { cur.add(P.blob, G.quad, { uVP: cam.vp, uC: pos, uN: n, uF: f, uS: [sx, sz], uAl: al }, 'alpha', 't'); }
  // look: {sun, sky, atm, tint, hot} — свет планеты и цвет пепла; lid — дно сплошных туч в радиусах планеты, выше него дыма нет; size — от 0 до 1, для вихрей и молний ещё и яркость
  const SMOKE = [0.2, 0.17, 0.16]; let trail;
  function erupt(cam, v, pos, t, size, look) {
    const d = V.dist(pos, cam.eye), tall = look.lid ? Math.min(v.tall || 40, Math.max(12, look.lid * air[0] - V.len(pos))) : v.tall || 40, /* сплошные тучи: столб упирается в них и расходится под ними */ base = { uVP: cam.vp, uO: pos, uUpD: v.dir, uRight: cam.right, uUp: cam.up, uCam: cam.eye, uSun: look.sun, uSky: look.sky, uAtm: look.atm, uAir: air, uTint: look.tint || SMOKE, uHot: look.hot === undefined ? 1 : look.hot, uTall: tall, uLid: look.lid ? look.lid * air[0] : 1e6, uTime: t % 5000, uPhase: v.phase + Math.floor(t / 5000) * 5000 % v.period, uPeriod: v.period, uSh: [1, 2, 3].map(k => KS.hash01(v.seed, k)) };
    const burst = (kind, scale, n, blend, h) => cur.add(P.erupt, sparks, { ...base, uKind: kind, uScale: scale * size }, blend, 't', n, (h || sparks.h).map(a => a.subarray(0, n * 3)));
    if (v.kind === 'whirl') return burst(6, 1, d < 60 ? 150 : 70, 'pre');
    if (v.kind !== 'volcano') { if (v.tall) burst(7, 1, d < 70 ? 80 : 40, 'pre'); return burst(2, v.tall ? v.tall / 9 : 1, 130, 'add'); }
    const pow = U.ventPower(v, t); burst(1, 1, d < 40 ? 100 : d < 160 ? 84 : 56, 'pre'); if (d > 260) return;
    const up = k => V.mad(pos, v.dir, k); glow(cam, up(1), 7 + 9 * pow, V.mul([1, 0.3, 0.06], size * (0.35 + 0.65 * pow)), 0, true); burst(0, 1.5, 190, 'add');
    if (!trail) { const n = 16; trail = [0, 1].map(() => new Float32Array(190 * 3)); for (let i = 0; i < 190; i++) { const q = i % n, k = Math.floor(i / n) / 11.9; trail[0].set(sparks.h[0].subarray(q * 3, q * 3 + 3), i * 3); trail[1].set([k, sparks.h[1][q * 3 + 1], sparks.h[1][q * 3 + 2]], i * 3); } }
    if (d < 170) { burst(4, 1.25, 190, 'pre', trail); burst(3, 1.25, 16, 'alpha'); }
    const slot = Math.floor(t * 1.4 + v.phase), z = KS.hash01(v.seed, slot), f = (t * 1.4 + v.phase) % 1; // молнии: короткая двойная вспышка
    if (pow > 0.55 && z < 0.4 && f < 0.3) { const k = f < 0.09 || f > 0.14 ? 1 - f * 2.6 : 0.25, sh = base.uSh; base.uSh = [sh[0], KS.hash01(slot, v.seed), KS.hash01(slot, 7)]; burst(5, k, 14, 'add', bolt); glow(cam, up(tall * (0.35 + 0.3 * z)), tall * 0.5, V.mul([0.3, 0.34, 0.6], k * size), 0, true); }
  }
  // молния от туч до земли: ломаная начинается под землёй, чтобы конец всегда стоял на ней
  function strike(cam, pos, up, h, seed, k) { const T = h / 0.3; cur.add(P.erupt, sparks, { uVP: cam.vp, uO: V.mad(pos, up, -T * 0.42), uUpD: up, uRight: cam.right, uUp: cam.up, uCam: cam.eye, uSun: up, uSky: DRY, uAtm: 0, uAir: air, uTint: SMOKE, uHot: 1, uTall: T, uLid: 1e6, uTime: 0, uPhase: 0, uPeriod: 1, uSh: [1, 2, 3].map(i => KS.hash01(seed, i)), uKind: 5, uScale: k * 1.4 }, 'add', 't', 14, bolt); }
  const bolt = [new Float32Array(14 * 3).map((_, i) => i % 3 ? 0 : (i / 3 + 0.5) / 14), new Float32Array(14 * 3)];
  // Порог горизонта: направление d видно, если dot(d, глаз) не меньше. Цель сама стоит на возвышенности, поэтому видна из-за изгиба планеты раньше ровного места
  const horizon = (el, Rp) => Math.cos(Math.min(3, Math.acos(Math.min(1, Rp * 0.975 / el)) + 0.4)) * el;
  // Трава и камни: только клетки перед камерой, ближе предела видимости
  function cover(cam, d, ctx, srf, seed, bare, eh, tint) { // bare(направление) — где травы нет; eh — высота камеры над землёй
    let left = 900; // мощёные клетки помним: проверка дорогая, а за кадр новых немного
    const [f, s, t] = faceUV(d), e = cam.eye, Rg = V.len(e), hs = f + (seed & 0xffff);
    for (const L of COVER) {
      if (!L.stone && ctx.uLife < 0.05) continue; const cells = Math.round(2 * ctx.uR / L.cell), ci = Math.floor((s * 0.5 + 0.5) * cells), cj = Math.floor((t * 0.5 + 0.5) * cells), at = (i, j) => V.mul(FACE(f, (i + 0.5) / cells * 2 - 1, (j + 0.5) / cells * 2 - 1), Rg);
      const o = V.mad(V.sub(at(ci, cj), e), d, -eh), du = V.sub(at(ci + 1, cj), at(ci, cj)), dv = V.sub(at(ci, cj + 1), at(ci, cj)), F = cam.fwd, cs = view.asp > 1 ? 0.62 : 0.75, m2 = L.max * L.max, S = 256, stamp = hs + cells * 7; let n = 0;
      if (bare && L.stamp !== stamp) { L.stamp = stamp; L.key = L.key || new Float64Array(S * S); L.key.fill(-1); L.off = L.off || new Uint8Array(S * S); }
      for (let j = -L.n; j <= L.n; j++) for (let i = -L.n; i <= L.n; i++) {
        const x = o[0] + du[0] * i + dv[0] * j, y = o[1] + du[1] * i + dv[1] * j, z = o[2] + du[2] * i + dv[2] * j, q = x * x + y * y + z * z; if (q > m2) continue;
        if (q > 4 && x * F[0] + y * F[1] + z * F[2] < cs * Math.sqrt(q) - 1.4) continue; const a = ci + i, b = cj + j;
        if (bare) { const c = (a & 255) * S + (b & 255), id = a * 65536 + b; if (L.key[c] !== id) { if (!left--) { left = 0; continue; } L.key[c] = id; L.off[c] = bare(V.norm([e[0] + x, e[1] + y, e[2] + z])) ? 1 : 0; } if (L.off[c]) continue; }
        const k = n++ * 4; let h = KS.h3(a, b, hs);
        L.buf[k] = a; L.buf[k + 1] = b; L.buf[k + 2] = h[0]; L.buf[k + 3] = h[1]; L.rnd[k] = h[2]; h = KS.h3(b, a, hs + 77); L.rnd[k + 1] = h[0]; L.rnd[k + 2] = h[1]; L.rnd[k + 3] = h[2];
      }
      if (!n) continue;
      cur.add(tint ? P.sagacover : P.cover, L.mesh, { ...ctx, ...(tint ? { uLand: tint.tex } : null), uVP: cam.vp, uCam: e, uCamP: e, uGlow: 0, uFlat: 0, uShade: 0, uAir: air, uTintBad: [0, 0, 0], uFaceI: f, uCells: cells, uMax: L.max, uScale: L.scale, uStone: L.stone, uVegA: srf.vegA, uVegB: srf.vegB, uFlower: srf.flower, uRockA: srf.rockA, uRockB: srf.rockB }, 'off', SOLID, n, [L.buf.subarray(0, n * 4), L.rnd.subarray(0, n * 4)]);
    }
  }

  function orbit(cam, r, incl, center, col, phase) {
    cur.add(P.orbit, G.ring, { uVP: cam.vp, uC: center, uO: [r, incl], uCol: col, uPh: phase }, 'alpha', 't');
  }
  function belt(cam, st, t, k) {
    seedPoints(beltMesh, 1800, st.i, 7); cur.add(P.belt, beltMesh, { uVP: cam.vp, uB: [st.belt.r, st.belt.w, 0, 0], uTime: t, uPx: view.px * k }, 'off', SOLID);
  }
  function sun(cam, st, t, k) {
    const c = st.cls.col, r = st.radius * k; planet(P.sun, { uVP: cam.vp, uModel: [0, 0, 0, r], uAmp: 0, uLevel: 0, uCol: c, uCam: cam.eye, uTime: t }, {}, 'off', SOLID);
    glow(cam, [0, 0, 0], r * 5.5, V.mul(c, smooth(0, r * 7, -V.dot(cam.eye, cam.fwd))), 0, true); // солнце сбоку и сзади не вспыхивает рывком
  }
  function galaxy(cam, t, bloom, dist, fade) {
    const dim = clamp(dist / 70, 0.3, 1) * fade;
    for (let i = 0; i < 3; i++) cur.add(P.disk, G.quad, { uVP: cam.vp, uR: 120, uY: (i - 1) * 1.3, uBloom: bloom, uDim: dim, uLayer: i }, 'add', '');
    cur.add(P.stars, starMesh, { uVP: cam.vp, uPx: view.px, uTime: t, uBloom: bloom, uFade: fade }, 'add', '');
    glow(cam, [0, 0, 0], 16, V.mul(bloom > 0 ? [0.35, 0.9, 0.3] : [0.9, 0.6, 0.3], fade), 0.4);
  }

  // Наборы предметов с инстансингом
  class Props {
    constructor(builder, max) {
      this.max = max; this.d = new Float32Array(max * 4); this.t = new Float32Array(max * 4); this.s = new Float32Array(max * 4);
      this.m = G.mesh(builder.attrs(), null, { inst: [['iD', 4, max], ['iT', 4, max], ['iS', 4, max]] });
    }
    set(i, dir, lift, tint, gl_, scale, rot, spin) { this.d.set([...dir, lift], i * 4); this.t.set([...tint, gl_], i * 4); this.s.set([scale, rot, spin || 0, 0], i * 4); }
    draw(cam, ctx) {
      cur.add(P.props, this.m, { ...ctx, uVP: cam.vp, uCam: cam.eye, uGlow: 0, uFlat: 0, uShade: 0, uAir: air, uTintBad: [0, 0, 0] }, 'off', SOLID, this.max, [this.d, this.t, this.s]);
    }
    free() { this.m.free(); }
  }
  // Виды растительности. type: 0 дерево, 1 куст, 2 валун, 3 мелочь. lo..hi — где вид растёт: полосы шума, поэтому рощи разные.
  // Те же числа использует проверка столкновений (Planet.trunks).
  const FLORA = [{ type: 0, n: 4600, scale: 2.1, lo: -1, hi: 0.1 }, { type: 0, n: 4600, scale: 1.9, lo: -0.02, hi: 1 }, { type: 0, n: 2200, scale: 2.5, lo: 0.04, hi: 1, life: 2 },
    { type: 1, n: 4600, scale: 0.62, lo: -1, hi: 0.12 }, { type: 1, n: 4600, scale: 0.7, lo: -0.05, hi: 1 }, { type: 3, n: 9000, scale: 0.42, lo: -0.04, hi: 1 }, { type: 3, n: 9000, scale: 0.4, lo: -1, hi: 0.04 }, { type: 2, n: 1500, scale: 1, lo: -1, hi: 1 }];
  const hulk = (f, h) => f.type === 2 ? (0.65 + 0.75 * h[1]) * (h[0] * h[0] * 1.6 + 0.25) * f.scale * 1.15 : f.type ? 0 : (0.65 + 0.75 * h[1]) * f.scale * 0.12; // радиус твёрдого: валуна, ствола
  const flora = srf => srf.order && srf.order.k === 6 ? KS.Greenwood.KINDS : FLORA; // у Лукоречья свои леса (js/greenwood.js)
  // Куда сесть птице: самые высокие точки кроны с разных сторон; top — высота дерева
  function crown(p) { const S = [], top = p.reduce((m, y, i) => i % 3 === 1 && y > m ? y : m, 0); for (let i = 0; i < p.length; i += 3) { const y = p[i + 1]; if (y < top * 0.55) continue; const l = Math.hypot(p[i], p[i + 2]), k = l < 0.12 * top ? 0 : 1 + Math.floor((Math.atan2(p[i + 2], p[i]) + 3.1416) / 1.0473); if (!S[k] || y + l * 0.2 > S[k][3]) S[k] = [p[i], y, p[i + 2], y + l * 0.2]; } return { top, perch: S.filter(q => q) }; }
  const PUSH = new Float32Array(24), LEAN = new Float32Array(24); let pushN = 0; // деревья, которые сейчас качаются
  const sway = L => { pushN = Math.min(6, L.length); for (let i = 0; i < pushN; i++) { PUSH.set(L[i].dir, i * 4); LEAN.set(L[i].v, i * 4); } };
  // Роща планеты. Место каждого растения — функция номера; за кадр рисуются только видимые, дальние — упрощённой моделью.
  class Grove {
    constructor(seed, srf, Rp, bare) { // bare(направление, радиус валуна) — где расти нельзя
      this.bare = bare; this.seed = seed; this.R = Rp; this.k = []; this.job = this.grow(seed, srf, Rp);
    }
    // Рощи готовятся порциями, по виду за раз: сборка всех сразу давала рывок на подлёте
    step() { if (!this.job) return false; if (this.job.next().done) this.job = null; return true; }
    *grow(seed, srf, Rp) {
      const list = flora(srf); for (let k = 0; k < list.length; k++) { const f = list[k], plant = low => f.make ? KS.Greenwood.mesh(f.make, low) : KS.Mesh.plant(seed, k, srf, low);
        const gm = (b, m) => G.mesh(b.attrs(), null, { inst: [['aDir', 3, m || N], ['aRnd', 3, m || N]] }), rnd = new Float32Array(f.n * 3), rock = f.type === 2;
        const dir = new Float32Array(f.n * 3), q7 = 7 / Math.sqrt(f.n);
        let cnt = 0, tried = 0; const sort = rock && [];  for (let i = 0; i < f.n; i++) { if (f.where ? i % 3000 === 2999 : this.bare && i % 400 === 399) yield; /* у дорог и домов проверка места долгая */ const y = 1 - (i + 0.5) * 2 / f.n, a = (Math.imul(i, 2654435769 | 0) >>> 0) * 6.2831853 / 4294967296, q = Math.sqrt(Math.max(0, 1 - y * y)), h = KS.hv(i, (seed & 0xffff) + k * 911), d = V.norm([Math.cos(a) * q + (h[0] - 0.5) * q7, y + (h[1] - 0.5) * q7, Math.sin(a) * q + (h[2] - 0.5) * q7]); if (f.where) { if (!f.where(d, h)) continue; if (++tried % 300 === 0) yield; } if (this.bare && this.bare(d, rock ? hulk(f, h) : 0, hulk(f, h))) continue; if (sort) sort.push(KS.Mesh.breed(seed, h[2])); rnd.set(h, cnt * 3); dir.set(d, cnt++ * 3); }
        if (rock) { /* каждая порода — свой набор копий */ for (const z of KS.Mesh.breeds(seed)) { const L = []; sort.forEach((q, i) => { if (q === z) L.push(i); }); const M = Math.max(1, L.length), pick = a => { const o = new Float32Array(M * 3); L.forEach((i, j) => o.set(a.subarray(i * 3, i * 3 + 3), j * 3)); return o; }, nb = () => new Float32Array(M * 3), d = pick(dir); yield; const g = { ...f, n: L.length, slot: k, dir: d, rnd: pick(rnd), pos: d.slice(), bd: nb(), br: nb(), fd: nb(), fr: nb(), sd: nb(), sr: nb(), near: gm(KS.Mesh.boulder(seed, srf, z, true), M), far: gm(KS.Mesh.boulder(seed, srf, z), M), shade: gm(KS.Mesh.shade(), M) }; this.lift(g); this.k.push(g); yield; } continue; }
        yield; const N = Math.max(1, cnt), buf = () => new Float32Array(N * 3), full = plant(); yield; const low = f.type < 2 ? plant(true) : null; yield;
        const g = { ...f, n: cnt, slot: k, dir: dir.slice(0, N * 3), rnd: rnd.slice(0, N * 3), pos: dir.slice(0, N * 3), bd: buf(), br: buf(), fd: buf(), fr: buf(), sd: buf(), sr: buf(), near: gm(full), ...(f.type === 0 ? crown(full.p) : null), far: low ? gm(low) : null, shade: f.type % 2 ? null : gm(KS.Mesh.shade()) };
        this.lift(g); this.k.push(g); yield;
      }
    }
    seat(map) { // поднять точки на рельеф: нужно для верного выбора детализации
      if (this.map === map) return; this.map = map; for (const g of this.k) this.lift(g);
    }
    lift(g) {
      const map = this.map; for (let i = 0; i < g.n; i++) { const d = [g.dir[i * 3], g.dir[i * 3 + 1], g.dir[i * 3 + 2]], r = this.R * (1 + sampleHeight(map, d) * AMP); g.pos[i * 3] = d[0] * r; g.pos[i * 3 + 1] = d[1] * r; g.pos[i * 3 + 2] = d[2] * r; }
    }
    // луч унёс камень или вернул его на место
    hide(slot, dir, on) { for (const g of this.k) { if (g.slot !== slot) continue; let b = -1, bd = 1e-9; for (let i = 0; i < g.n; i++) { const x = g.dir[i * 3] - dir[0], y = g.dir[i * 3 + 1] - dir[1], z = g.dir[i * 3 + 2] - dir[2], q = x * x + y * y + z * z; if (q < bd) { bd = q; b = i * 3; } } if (b < 0) continue; if (!g.skip) g.skip = new Set(); if (on) g.skip.add(b); else g.skip.delete(b); return; } }
    draw(cam, ctx, grow) { // grow — рост деревьев: издалека они плавно уходят в ноль
      const e = cam.eye, el = V.len(e), hor = this.R / el - 0.3, m = cam.vp, pl = [];
      for (const [i, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) { const q = [0, 1, 2, 3].map(k => m[k * 4 + 3] + s * m[k * 4 + i]), l = Math.hypot(q[0], q[1], q[2]); pl.push(q.map(x => x / l)); }
      const base = { ...ctx, uMoss: Math.min(1, Math.max(0, (ctx.uLife || 0) / 3)), uPushN: pushN, uPush: PUSH, uLean: LEAN, uVP: cam.vp, uCam: e, uCamP: e, uGlow: 0, uFlat: 0, uAir: air, uTintBad: [0, 0, 0] }, pass = (g, mesh, cnt, shade, d, r) => { if (cnt) cur.add(g.type === 2 && !shade ? P.rock : P.flora, mesh, { ...base, uShade: shade, uScale: g.scale * grow, uFar: g.type === 3 ? 36 : g.type === 1 ? 90 : 0, uKind: g.type, uZone: [g.slot * 3.7, g.lo, g.hi] }, shade ? 'alpha' : 'off', shade ? 't' : SOLID, cnt, [d.subarray(0, cnt * 3), r.subarray(0, cnt * 3)]); };
      const absent = g => g.type !== 2 && ctx.uLife < (g.life ? g.life - 0.98 : 0.02), ex = e[0], ey = e[1], ez = e[2], hl = hor * el, [A, B, C, D] = pl;
      // Один проход по точкам: каждая попадает к ближним или дальним, а ближе 90 — ещё и в тени
      for (const g of this.k) {
        if (absent(g)) continue; const p = g.pos, d = g.dir, q = g.rnd, lim = g.type === 1 ? 14 : g.type === 2 ? 42 : 30, n2 = g.type === 3 ? 1296 : g.far ? lim * lim : 1e8, f2 = g.far ? g.type === 1 ? 8100 : 1e8 : 0, s2 = g.shade ? 8100 : 0; let n = 0, f = 0, s = 0;
        const put = (a, b, o, j) => { a[o] = d[j]; a[o + 1] = d[j + 1]; a[o + 2] = d[j + 2]; b[o] = q[j]; b[o + 1] = q[j + 1]; b[o + 2] = q[j + 2]; };
        for (let j = 0, m = g.n * 3; j < m; j += 3) {
          if (d[j] * ex + d[j + 1] * ey + d[j + 2] * ez < hl || g.skip && g.skip.has(j)) continue; const x = p[j], y = p[j + 1], z = p[j + 2], u = x - ex, v = y - ey, w = z - ez, r = u * u + v * v + w * w; if (r >= n2 && r >= f2) continue;
          if (A[0] * x + A[1] * y + A[2] * z + A[3] < -6 || B[0] * x + B[1] * y + B[2] * z + B[3] < -6 || C[0] * x + C[1] * y + C[2] * z + C[3] < -6 || D[0] * x + D[1] * y + D[2] * z + D[3] < -6) continue;
          if (r < n2) put(g.bd, g.br, n++ * 3, j); else put(g.fd, g.fr, f++ * 3, j); if (r < s2) put(g.sd, g.sr, s++ * 3, j);
        }
        pass(g, g.near, n, 0, g.bd, g.br); if (g.far) pass(g, g.far, f, 0, g.fd, g.fr); g.sn = s;
      }
      for (const g of this.k) if (g.shade && !absent(g)) pass(g, g.shade, g.sn, 1, g.sd, g.sr);
    }
    free() { for (const g of this.k) { g.near.free(); if (g.far) g.far.free(); if (g.shade) g.shade.free(); } }
  }

  // Картинка детали для палитры редактора
  function thumb(attrs, center, r, dir) {
    const n = 112; if (!thumbT) thumbT = G.target(n, n, true);
    const m = G.mesh(attrs), asp = view.asp, keep = [cur, air]; view.asp = 1; const cam = camera(V.mad(center, V.norm(dir), r * 2.75), center, [0, 1, 0], r * 0.1, r * 9); view.asp = asp;
    cur = side; air = [0, 0, 0, 0]; side.begin(); ship(cam, { mesh: m, pos: [0, 0, 0], up: [0, 1, 0], fwd: [0, 0, 1], size: 1 }, V.norm([0.5, 0.9, 0.6]), [0.5, 0.5, 0.45], 1, true);
    side.render(thumbT, 0, [0, 0, 0], 0); const px = G.read(thumbT, n, new Uint8Array(n * n * 4)); m.free(); [cur, air] = keep;
    const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n); for (let y = 0; y < n; y++) im.data.set(px.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4); x.putImageData(im, 0, 0); return c;
  }

  const R = KS.R = { add, lit, dive, grade, storm, bolt: strike, motes, deep, shafts, AMP, WAVE, FLORA, flora, creature, close, blob, tread, part, erupt, horizon, pillar, cover, thumb, sampleWet, hulk, faceUV, shipMatrix, view, init, resize, camera, PlanetGfx, Props, sampleHeight, selectNodes, climate, begin, split, end, haze, inner, outer, sky, glow, ship, orbit, belt, sun, galaxy, Grove, sway, crown,
    drawPlanetOpaque, drawPlanetSea, drawPlanetAir, starPos: null };
})();
