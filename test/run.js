// node test/run.js — все проверки без браузера; группы независимы и идут параллельно
// node test/run.js universe|bodies|fauna|editor|nations|orders|models0..models2|hell|war|saga|roads|moves|life0..life3|solid|crowd0..crowd3|meet|mind0|mind1|wild0|wild1|things0..things5 — одна группа (life — сутки жизни поселения, по эпохам; solid, crowd и meet — пороги прибора test/clash.js; meet — встречи, очереди, заторы; mind — пьесы, вести, должности; wild — гнёзда, семьи, схватки, птицы, великаны)
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const GROUPS = ['universe', 'bodies', 'fauna', 'editor', 'nations', 'orders', 'models0', 'models1', 'models2', 'hell', 'war', 'saga', 'roads', 'moves', 'life0', 'life1', 'life2', 'life3', 'solid', 'crowd0', 'crowd1', 'crowd2', 'crowd3', 'meet', 'mind0', 'mind1', 'wild0', 'wild1', 'things0', 'things1', 'things2', 'things3', 'things4', 'things5'], only = process.argv[2];
if (!only) {
  const { spawn } = require('child_process');
  const cores = Math.max(2, require('os').cpus().length - 1), wait = GROUPS.slice().reverse(), codes = []; // не больше, чем ядер: иначе все ждут друг друга
  const one = async () => { while (wait.length) { const g = wait.shift(); codes.push(await new Promise(done => { let out = ''; const p = spawn(process.execPath, [__filename, g]); p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d); p.on('close', c => { console.log('--- ' + g + '\n' + out.trim()); done(c); }); })); } };
  Promise.all(Array.from({ length: cores }, one)).then(() => { const bad = codes.filter(Boolean).length; console.log(bad ? '\nУПАЛО групп: ' + bad : '\nвсё пройдено'); process.exit(bad ? 1 : 0); });
  return;
}
let group = 'universe';
const CLOCK = { now: () => performance.now() }; // часы игры: тест может подменить их, чтобы не зависеть от загрузки машины
const load = () => {
  const ctx = vm.createContext({ Math, btoa, atob, console, performance: CLOCK });
  for (const f of ['core', 'atlas', 'universe', 'delta', 'meshes', 'flora', 'ocean', 'birds', 'creature', 'moves', 'wild', 'ships', 'nests', 'habits', 'fauna', 'flocks', 'town', 'solid', 'things', 'civ', 'traffic', 'places', 'routes', 'sights', 'relics', 'inferno', 'spans', 'westland', 'gear', 'arena', 'paths', 'paving', 'bodies', 'mind', 'duty', 'craft', 'beam', 'orders', 'hell', 'ruins', 'wasteland', 'peoples', 'saga', 'greenwood', 'roads', 'tales', 'port']) vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', f + '.js'), 'utf8'), ctx);
  return ctx.KS;
};
const KS = load(), KS2 = load(), { U, D, V } = KS;
const J = x => JSON.stringify(x);
let n = 0;
const test = (name, fn) => { if (group !== only || process.argv[3] && !name.includes(process.argv[3])) return; // второе слово — выбрать проверки по названию
  fn(); n++; console.log('ok  ' + name); };

test('каждая система восстанавливается из seed байт в байт, в любом порядке', () => {
  const first = []; for (let i = 0; i < U.STARS; i++) first.push(J(U.system(i)));
  for (let i = U.STARS - 1; i >= 0; i -= 7) assert.equal(J(KS2.U.system(i)), first[i]);
});
test('поверхность и предметы детерминированы, кистей не больше лимита', () => {
  for (let i = 1; i < 600; i++) for (const b of U.system(i).bodies) {
    assert.equal(J(U.surface(b)), J(KS2.U.surface(b)));
    assert.equal(J(U.items(b)), J(KS2.U.items(b)));
    assert(U.surface(b).brushes.length <= U.MAX_BRUSH);
  }
});
test('облака по климату: без воздуха и в сухой пустыне их нет, у лавовых миров это пепел', () => {
  const seen = {}; let none = 0, all = 0;
  for (let i = 1; i < 1500; i++) for (const b of U.system(i).bodies) {
    if (b.gas) { assert.equal(U.clouds(b, b, U.surface(b)).cover, 0); continue; }
    const c = U.clouds(b, b, U.surface(b)); all++; if (!c.cover) none++;
    assert(c.cover >= 0 && c.cover <= 1 && c.dense >= 0 && c.tint.every(x => x >= 0 && x <= 1.01));
    if (b.atm < 0.2) assert.equal(c.cover, 0);
    assert(c.lo >= 1.12 && c.hi > c.lo + 0.03 && c.hi < 1.36); if (U.nation(b)) assert((c.lo - 1) * U.worldR(b) > 20, 'самолёты идут на высоте 17, тучи ниже 20'); if (c.ash > 0.9) assert(c.lo > 1.23);
    if (b.order === undefined && b.temp > 0.88 && b.atm > 0.4) { assert(c.ash > 0.9 && c.cover > 0.6 && c.tint[0] < 0.2); seen.ash = 1; }
    if (c.fall === 2) { assert(b.temp < 0.3); seen.snow = 1; } if (c.fall === 3) { assert(b.temp > 0.5 && b.water < 0.5); seen.dust = 1; }
  }
  assert(seen.ash && seen.snow && seen.dust); assert(none / all > 0.2 && none / all < 0.6); console.log('      планет без облаков: ' + Math.round(none / all * 100) + '%');
});
test('диковины есть на каждой мёртвой планете и только на них, повторяются из seed, найденное сохраняется', () => {
  const flat = { R: 150, height: () => 3 }, all = {};
  for (let i = 1; i < 900; i++) for (const b of U.system(i).bodies) {
    const srf = U.surface(b), k = KS.Sights.kinds(b, srf), some = Object.values(k).some(Boolean); assert.equal(some, !b.gas && !b.home && !b.life && !srf.nation && !srf.order); if (!some) continue;
    const a = new KS.Sights(b, srf, flat), c = new KS2.Sights(b, KS2.U.surface(b), flat); assert.equal(J(a.items.map(q => [q.kind, q.idx, q.dir])), J(c.items.map(q => [q.kind, q.idx, q.dir])));
    const ids = [...a.items, ...a.whirls, ...a.jets].map(q => q.idx).filter(q => q >= 0); assert.equal(new Set(ids).size, ids.length); assert(Math.max(0, ...ids) < 31);
    for (const q in k) if (k[q]) all[q] = (all[q] || 0) + 1;
    const s = D.baseline(b); assert.equal(D.encode(b, s), null); for (const q of ids) s.done |= 1 << q; if (ids.length) assert.equal(D.decode(b, D.encode(b, s), 5).done, s.done); a.rings.forEach(q => assert(a.whole(q, s)));
  }
  assert.equal(Object.keys(all).length, 5);
});
test('вихрь и фонтан подбрасывают корабль, камень падает раз в срок и оставляет осколок', () => {
  const flat = { R: 150, height: () => 3 }, find = k => { for (let i = 1; ; i++) for (const b of U.system(i).bodies) if (KS.Sights.kinds(b, U.surface(b))[k]) return b; };
  for (const k of ['whirl', 'jet']) { const b = find(k), S = new KS.Sights(b, U.surface(b), flat), v = (k === 'whirl' ? S.whirls : S.jets)[0]; let up = 0, first = 0; for (let t = 0; t < 30; t += 0.05) for (const e of S.step(0.05, t, D.baseline(b), { dir: v.dir, h: 4, fwd: V.anyTangent(v.dir) })) { up += e.lift || 0; first += e.first ? 1 : 0; } assert(up > 3 && first >= 1, k); }
  const b = find('fall'), S = new KS.Sights(b, U.surface(b), flat), d = [0, 1, 0]; let boom = 0; for (let t = 0; t < KS.Sights.SLOT * 4; t += 0.05) for (const e of S.step(0.05, t, D.baseline(b), { dir: d, h: 5, fwd: [1, 0, 0] })) { assert.equal(e.kind, 'boom'); assert(V.dist(S.shard.dir, d) * 150 < 60 && S.shard.on); boom++; } assert.equal(boom, 4);
});
test('ключи планет уникальны и тел не больше MAX_BODIES', () => {
  const s = new Set(); let c = 0;
  for (let i = 0; i < U.STARS; i++) for (const b of U.system(i).bodies) { assert(b.idx < U.MAX_BODIES); s.add(b.key); c++; }
  assert.equal(s.size, c); console.log('      тел в галактике: ' + c);
});
test('орбиты соседних планет не пересекаются', () => {
  for (let i = 1; i < U.STARS; i++) {
    const p = U.system(i).bodies.filter(b => b.parent < 0);
    for (let k = 1; k < p.length; k++) assert(p[k].orbitR - p[k - 1].orbitR > p[k].radius + p[k - 1].radius);
  }
});
test('нетронутая планета занимает 0 байт', () => {
  const b = U.system(U.home()).bodies[0];
  assert.equal(D.encode(b, D.decode(b, null, 1000)), null);
});
test('дельта: запись и чтение без потерь', () => {
  const r = new KS.Rng(1);
  for (let i = 1; i < 2000; i++) for (const b of U.system(i).bodies.slice(0, 2)) {
    const s = D.baseline(b), t = 5000 + r.int(1e6);
    s.taken = r.int(65536); s.takenT = t; s.pods = r.int(64); s.podsT = t; s.life = 1 + r.int(3); s.post = r.next() < .5; s.postT = s.post ? t : 0;
    s.temp = r.next(); s.atm = r.next(); s.envT = t; s.grain = r.next() < .5; s.kin = r.int(12);
    const e = D.encode(b, s), q = D.decode(b, e, t);
    assert(e.length <= 24, 'дельта ' + e.length);
    for (const k of ['taken', 'pods', 'life', 'post', 'postT', 'grain', 'kin']) assert.equal(q[k], s[k], k);
    assert(Math.abs(q.temp - s.temp) < 2e-4 && Math.abs(q.atm - s.atm) < 2e-4);
    const e2 = D.encode(b, q); assert.deepEqual([...e2], [...e]);
  }
});
test('один долгий пропуск = много коротких шагов', () => {
  const b = U.system(U.home()).bodies[0];
  const mk = () => Object.assign(D.baseline(b), { temp: 0.9, atm: 0.9, life: 0, envT: 0 });
  const a = D.advance(b, mk(), 700), c = mk(); for (let t = 1; t <= 700; t++) D.advance(b, c, t);
  assert(Math.abs(a.temp - c.temp) < 1e-9 && Math.abs(a.atm - c.atm) < 1e-9);
});
test('дельта исчезает, когда планета вернулась к исходному виду', () => {
  const b = U.system(U.home()).bodies[0];
  const s = Object.assign(D.baseline(b), { temp: 0.9, taken: 5, takenT: 0, life: 0 });
  const e = D.encode(b, s); assert(e.length > 0);
  if (b.life === 0) assert.equal(D.encode(b, D.decode(b, e, 1e5)), null);
});
test('сохранение: упаковка и распаковка', () => {
  const st = new D.Store();
  for (const i of [3, 700, 4000]) { st.visit(i); st.put(i * 16 + 2, Uint8Array.from([1, 5, 9])); }
  const q = D.Store.unpack(D.b64.dec(D.b64.enc(st.pack())));
  assert.equal(q.visitedCount, 3); assert.equal(q.map.size, 3); assert(q.isVisited(700)); assert.deepEqual([...q.get(64002)], [1, 5, 9]);
});
test('от дома можно дойти до всех первозёрен и центра на стартовом двигателе', () => {
  const P = [...Array(U.STARS)].map((_, i) => U.starPos(i)), seen = new Set([U.home()]), q = [U.home()];
  while (q.length) { const a = q.pop(); for (let i = 0; i < U.STARS; i++) if (!seen.has(i) && V.dist(P[a], P[i]) <= 8) { seen.add(i); q.push(i); } }
  for (const g of [...U.grainStars(), U.CORE]) assert(seen.has(g), 'недостижима ' + g);
  for (const g of U.grainStars()) assert(U.system(g).bodies.some(b => b.grain >= 0), 'нет зерна ' + g);
  const h = P[U.home()]; console.log('      соседей у дома: ' + P.filter(p => V.dist(p, h) <= 8).length + ', достижимо звёзд: ' + seen.size);
});
test('в галактике есть все виды кристаллов и живые планеты', () => {
  const c = [0, 0, 0, 0, 0], l = [0, 0, 0, 0];
  for (let i = 0; i < U.STARS; i++) for (const b of U.system(i).bodies) if (!b.gas) { c[b.crystal]++; l[b.life]++; }
  assert(c.every(x => x > 200)); assert(l.every(x => x > 50)); console.log('      кристаллы ' + c + ' | жизнь ' + l);
});
test('у каждой звезды есть своя система с планетами', () => { for (let i = 0; i < U.STARS; i++) assert(U.system(i).bodies.length >= 2, 'пусто у ' + i); });

// --- существа
group = 'bodies';
const { C, F, Rng } = KS;
const okSpine = g => { const s = g.spine, R = C.RULE;
  for (let i = 0; i + 1 < s.length; i++) { const l = Math.hypot(s[i][0] - s[i + 1][0], s[i][1] - s[i + 1][1]); assert(l >= R.seg[0] - 1e-6 && l <= R.seg[1] + 1e-6, 'длина звена ' + l); }
  for (let i = 1; i + 1 < s.length; i++) { const a = Math.atan2(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]), b = Math.atan2(s[i + 1][0] - s[i][0], s[i + 1][1] - s[i][1]), d = Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))); assert(d <= R.bend + 1e-6, 'изгиб ' + d); } };
test('позвоночник: как ни тяни, звенья и изгибы остаются в пределах', () => {
  const r = new Rng(5);
  for (const p of C.PRESETS) for (let k = 0; k < 400; k++) { const g = C.clone(p), i = r.int(g.spine.length); g.spine[i][0] += r.range(-3, 3); g.spine[i][1] += r.range(-3, 3); g.spine[i][2] = r.range(-1, 2); C.relax(g.spine, i); okSpine(g); for (const q of g.spine) assert(q[2] <= C.RULE.r[1] && q[2] >= C.RULE.r[0] - 1e-9 || q[2] > 0); }
});
test('гиганта собрать нельзя', () => {
  const g = C.clone(C.PRESETS[1]); for (const q of g.spine) q[2] = 0.46; assert(C.problem(g)); const h = C.clone(C.PRESETS[0]); for (let i = 0; i < 9; i++) h.spine.push([2 + i * .4, 1.2, .1]); assert(C.problem(h));
});
test('пресеты и 300 местных видов годны, без NaN, веса костей в сумме 1', () => {
  const r = new Rng(9), o = new Float32Array(C.RULE.bones * 12);
  for (let k = 0; k < 300; k++) { const g = C.variant(C.PRESETS[k % C.PRESETS.length], r.int(1e9)); assert.equal(C.problem(g), null); okSpine(g); if (k % 10) continue; const m = C.mesh(g, .1); assert(m.sk.bones.length < C.RULE.bones); const w = m.attrs[4][2]; for (let i = 0; i < w.length; i += 4) assert(Math.abs(w[i] + w[i + 1] + w[i + 2] + w[i + 3] - 1) < 1e-4); assert(!m.pos.some(isNaN)); for (const d of [0, 1]) { C.pose(m.sk, { phase: k * .13, gait: 1, run: .7, graze: .5, bite: .4, dead: d, t: k }, o); assert(!o.some(isNaN)); } }
});
test('порода планеты: 60 видов целы, ступни стоят, тонкие ноги не рвутся и на грубой сетке', () => {
  const o = new Float32Array(C.RULE.bones * 12);
  for (let k = 0; k < 60; k++) { const all = [...C.PRESETS, ...C.WILD], g = C.native(all[k % all.length], k * 7919, C.kin(k * 31)); assert.equal(C.problem(g), null); okSpine(g); const m = C.mesh(g, .13); assert(m.sk.bones.length < C.RULE.bones && !m.pos.some(isNaN));
    for (const d of [0, 1]) { C.pose(m.sk, { phase: k * .13, gait: 1, run: .7, graze: .5, bite: .4, dead: d, t: k }, o); assert(!o.some(isNaN)); }
    for (const l of m.sk.legs) { const p = V.lerp(l.j[1], l.j[2], .5); let near = 9; for (let i = 0; i < m.skinTris * 3; i++) { const q = m.idx[i] * 3; near = Math.min(near, Math.hypot(m.pos[q] - p[0], m.pos[q + 1] - p[1], m.pos[q + 2] - p[2])); } assert(near < .2, 'нога оборвана: ' + near.toFixed(2)); } }
});
test('кожа замкнута и симметрична', () => {
  for (const g of [...C.PRESETS, ...C.WILD]) { const m = C.mesh(g, .08), e = new Map(); for (let i = 0; i < m.skinTris * 3; i += 3) for (let k = 0; k < 3; k++) { const a = m.idx[i + k], b = m.idx[i + (k + 1) % 3], q = a < b ? a * 65536 + b : b * 65536 + a; e.set(q, (e.get(q) || 0) + 1); } let bad = 0; for (const n of e.values()) if (n % 2) bad++; assert.equal(bad, 0, g.name); let s = 0; const nv = m.attrs[0][2]; for (let i = 0; i < m.skinTris * 3; i++) s += nv[m.idx[i] * 3]; assert(Math.abs(s / m.skinTris) < .01); }
});
test('ступня стоит на земле, кости не растягиваются', () => {
  for (const g of C.PRESETS.filter(g => g.limbs.length)) { const sk = C.skeleton(g), o = new Float32Array(C.RULE.bones * 12); C.pose(sk, { t: 1 }, o); for (const l of sk.legs) { const b = l.base[0], at = (k, p) => { const i = k * 12; return [0, 1, 2].map(r => o[i + r * 4] * p[0] + o[i + r * 4 + 1] * p[1] + o[i + r * 4 + 2] * p[2] + o[i + r * 4 + 3]); }; const foot = at(b + 3, l.j[3]), ank = at(b + 2, l.j[2]), end = at(b + 2, l.j[3]); assert(Math.abs(foot[1] - C.footH(l)) < .06, g.name + ' ступня ' + foot[1]); assert(Math.abs(V.dist(ank, end) - V.dist(l.j[2], l.j[3])) < 1e-3); assert(V.dist(foot, end) < .02, g.name); } }
});
test('деталь ложится на кожу и после изменения тела', () => {
  const g = C.clone(C.PRESETS[1]); let sk = C.skeleton(g), f = C.field(sk); const a = C.anchorFrom(sk, C.anchorPos(sk, f, { c: -1, t: 2.4, d: [.7, .7, 0] }).p); g.spine[2][2] *= .7; g.spine[3][2] *= .7; C.relax(g.spine, 2); sk = C.skeleton(g); f = C.field(sk); const q = C.anchorPos(sk, f, a); assert(Math.abs(f(...q.p)) < .01);
});
group = 'universe';
test('растения: у каждой планеты 7 разных форм, сетки без NaN, проверка столкновений читает ту же таблицу', () => {
  const srf = U.surface(U.system(U.home()).bodies[1]);
  for (let s = 1; s < 60; s++) { const f = KS.Flora.forms(s * 77); assert.equal(new Set(f.slice(0, 5)).size, 5); assert.notEqual(f[5], f[6]); for (let k = 0; k < 7; k++) { const b = KS.Mesh.plant(s * 77, k, srf); assert(b.p.length && b.c.length / 4 === b.p.length / 3 && ![...b.p, ...b.n, ...b.c].some(isNaN)); } }
});
test('планеты не похожи: леса, звери и птицы разного строения, медузы в небе редки и не бывают над народом', () => {
  const O = KS.O, F = KS.F, same = (a, b) => a.filter(x => b.includes(x)).length, U2 = KS.U; let wood = 0, sky = 0, drift = 0, rich = 0, pairs = 0;
  for (let s = 1; s < 300; s++) {
    const a = KS.Flora.forms(s * 977).slice(0, 5), b = KS.Flora.forms(s * 977 + 1).slice(0, 5); wood += same(a, b); pairs++;
    const A = O.shoalSpecies(s * 977, 3, true).map(q => q.name), B = O.shoalSpecies(s * 977 + 1, 3, true).map(q => q.name); sky += same(A, B) / A.length; rich++; if (O.shoalSpecies(s * 977, 3, true).some(q => q.mode === 2)) drift++;
    assert(!O.shoalSpecies(s * 977, 3, true, true).some(q => q.mode === 2), 'медузы над народом');
    for (const q of O.shoalSpecies(s * 977, 3, true)) { if (s > 40) break; const m = new KS.Builder(); q.make(m, q.col); assert(m.p.length && ![...m.p, ...m.n, ...m.c].some(x => !isFinite(x)), q.name); }
  }
  assert(wood / pairs < 1.6, 'одинаковых деревьев у соседей: ' + wood / pairs); assert(sky / pairs < 0.6, 'одинаковых птиц: ' + sky / pairs); assert(drift > rich * 0.1 && drift < rich * 0.45, 'медузы: ' + drift + ' из ' + rich);
  const C2 = KS.C, bodies = new Set(); for (const g of C2.WILD) { assert.equal(C2.problem(g), null, g.name); assert(C2.stats(g).stable, g.name); }
  for (let s = 1; s < 60; s++) { const l = F.species({ seed: s * 977 }, 3); for (const q of l) { assert.equal(C2.problem(q.g), null, q.g.name); bodies.add([q.g.spine.length, q.st.legs, q.st.diet, q.g.limbs.length].join()); } assert.equal(JSON.stringify(l.map(q => q.g)), JSON.stringify(F.species({ seed: s * 977 }, 3).map(q => q.g))); }
  assert(bodies.size > 45, 'строений тела: ' + bodies.size); console.log(`      медузы в небе у ${drift} из ${rich} пышных планет, строений тела ${bodies.size}`);
});
test('море: рыбы держатся между дном и поверхностью и повторяются из seed, на мёртвой планете их нет', () => {
  const K0 = KS, env = { R: 150, sea: () => 150, ground: () => 142 }, at = K => { const f = new K.O.Shoals(12345, 3, env, false); let c = 0; for (const t of [0, 40, 400]) { c += f.update(t, [0, 148, 0], [0, 147, 2]); for (const s of f.species) for (let i = 0; i < s.count; i++) { const r = Math.hypot(s.buf[0][i * 4], s.buf[0][i * 4 + 1], s.buf[0][i * 4 + 2]); assert(r > 142 && r < 150, s.name + ' ' + r); } } return [c, J(f.species.map(s => [s.name, s.count]))]; };
  // в полёте никто не возникает рывком: видимый размер каждой особи меняется от кадра к кадру плавно
  for (const sky of [true, false]) {
    const f = new K0.O.Shoals(777, 3, sky ? { R: 150, sea: () => 0, ground: () => 150 } : env, sky), seen = [new Map()], sizes = new Map(); let worst = 0, n = 0;
    for (let i = 0; i < 260; i++) { // полёт со скоростью 30 единиц в секунду, время стоит: двигается только камера
      const r = sky ? 162 : 147, w = i * 0.5 / r, eye = [Math.sin(w) * r, Math.cos(w) * r, 0], now = new Map(); f.update(5, eye, null, [Math.cos(w), -Math.sin(w), 0]);
      for (const s of f.species) { assert(s.count < s.max, s.name + ': не хватило места'); for (let k = 0; k < s.count; k++) { const b = s.buf[0].subarray(k * 4, k * 4 + 4), l = [0, 1, 2].map(j => b[j] - eye[j]); L = Math.hypot(...l), m = -(eye[0] * l[0] + eye[1] * l[1]) / L, hid = sky && m > 0 && m < L && r * r - m * m < 150 * 150; /* за горизонтом не видно */ now.set(s.name + [0, 1, 2].map(j => b[j].toFixed(2)), hid || l[0] * Math.cos(w) - l[1] * Math.sin(w) < 0 ? 0 : b[3] / L * (sky ? 1 : 1 - KS.smooth(s.far * 0.7, s.far, L))); /* в воде дальние не мельчают, а тают */ const id = s.name + [0, 1, 2].map(j => b[j].toFixed(2)); if (!sky) { if (sizes.has(id)) assert(Math.abs(sizes.get(id) - b[3]) < 1e-6, 'рыба растёт на глазах'); sizes.set(id, b[3]); } } }
      if (i) for (const [k, v] of now) { n++; if (!seen[0].has(k)) worst = Math.max(worst, v); } seen[0] = now;
    }
    assert(n > 1000 && worst * 900 < 1.5, `${sky ? 'небо' : 'море'}: рывок ${(worst * 900).toFixed(2)} пикселя, особей ${n}`);
  }
  // в заливах и озёрах стая плавает там, где ей хватает глубины, и не уходит в берег
  { const pond = { R: 150, sea: () => 150, ground: d => 148.5 - K0.gn(d[0] * 9 + 3, d[1] * 9, d[2] * 9) * 14 }, f = new K0.O.Shoals(777, 3, pond, false); let n = 0, shy = 0; for (let i = 0; i < 260; i++) { f.update(50 + i / 4, [0, 151, 0]); if (i > 40) for (const s of f.species) for (let k = 0; k < s.count; k++) { const p = [...s.buf[0].subarray(k * 4, k * 4 + 3)], dep = 150 - pond.ground(K0.V.norm(p)); n++; assert(dep > s.need * 0.7, s.name + ' ушёл в берег'); if (dep < s.need) shy++; } } assert(n > 10000 && shy < n * 0.001, `рыб ${n}, на мелководье ${shy}`); }
  const a = at(KS); assert(a[0] > 100, 'рыб ' + a[0]); assert.deepEqual(a, at(KS2)); assert.equal(new KS.O.Shoals(12345, 0, env, false).species.length, 0);
});
test('море: кораллы гаснут только там, где их уже закрыла муть, и не мельтешат на границе', () => {
  const env = { R: 150, sea: () => 150, ground: () => 142 }, murk = l => 1 - Math.exp(-Math.pow(l * 0.036, 1.45)), got = []; // murk — та же формула, что в шейдере воды
  const reef = new KS.O.Reef(4242, { rockA: [.4, .4, .4], rockB: [.3, .3, .3], vegA: [.2, .5, .2] }, env, 3); reef.build = (k, thin) => { k[thin ? 'thin' : 'mesh'] = { thin }; };
  KS.R = { lit: () => ({}), add: (prog, m, u, blend, flags, n, data) => got.push([prog, m.thin, n, data.map(q => q.slice())]) };
  let far = 0, near = 0, soon = 1; const eye = [0, 146, 0];
  reef.draw({ eye, fwd: [1, 0, 0] }, {}, [0, 1, 0]); for (const k of reef.kinds) assert(k.n < 3000, k.c.name + ': не хватило места');
  for (const [prog, thin, n, d] of got) for (let i = 0; i < n; i++) { const l = Math.hypot(...[0, 1, 2].map(j => d[0][i * 4 + j] - eye[j])), k = d[2][i * 4 + 3]; assert(prog === 'coral' && thin === l > 24); if (l > 45) far++; else near++; if (k < 1) soon = Math.min(soon, murk(l)); }
  assert(near > 100 && far > 100, `вблизи ${near}, вдали ${far}`); assert(soon > 0.74, 'коралл тает при мути ' + soon.toFixed(2));
  // с воздуха: сначала разметка, где кораллы видны, потом они сами, и ровно те же
  got.length = 0; const above = mark => reef.draw({ eye: [0, 165, 0], fwd: [0, -1, 0] }, { uSeaR: 150 }, [0, 1, 0], true, mark); above(true); above(false); const cnt = n => got.filter(q => q[0] === n).reduce((a, q) => a + q[2], 0); assert(cnt('coraltop') > 100, 'с воздуха рифа не видно'); assert.equal(cnt('coralmark'), cnt('coraltop')); assert.equal(cnt('coraltop') + cnt('coralmark'), cnt('coraltop') * 2);
  // размер коралла не зависит от того, откуда на него смотрят, а список сменяется незаметно: всё новое ещё за границей видимости
  // часы здесь условные: список собирается порциями по времени, и на занятой машине порции выходили бы меньше
  { const clock = CLOCK.now; let tick = 0; CLOCK.now = () => tick += 0.3; const size = new Map(); let worst = 0, before = null; for (let i = 0; i < 400; i++) { const w = i * 0.5 / 160, eye = [Math.sin(w) * 160, Math.cos(w) * 160, 0], dir = [Math.sin(w), Math.cos(w), 0], now = new Map(); got.length = 0; reef.draw({ eye, fwd: [Math.cos(w) * 0.8, -Math.sin(w) * 0.8 - 0.1, 0] }, { uSeaR: 150 }, dir, true, true); for (const [, , n, d] of got) for (let j = 0; j < n; j++) { const id = [0, 1, 2].map(q => d[0][j * 4 + q].toFixed(2)).join(), s = d[0][j * 4 + 3]; if (size.has(id)) assert(size.get(id) === s, 'коралл растёт на глазах'); size.set(id, s); now.set(id, [d[2][j * 4 + 3], d[0][j * 4] * dir[0] + d[0][j * 4 + 1] * dir[1]]); } if (before) for (const [id, [a]] of now) if (!before.has(id) && !size.seen?.has(id)) worst = Math.max(worst, a); size.seen = size.seen || new Set(); for (const id of now.keys()) size.seen.add(id); before = now; } CLOCK.now = clock; assert(worst < 0.35, 'коралл выскакивает: ' + worst.toFixed(2)); }
  delete KS.R;
  for (const c of KS.O.CORAL) { const size = lod => { const b = new KS.Builder(lod); c.make(b, new KS.Rng(5)); assert(b.p.length && ![...b.p, ...b.n].some(x => !isFinite(x)), c.name); return b.p.length; }; assert(size(0.42) <= size(1), c.name); }
});
test('кадр из двух слоёв: планета не затирает буферы солнца и лун, нарисованных до неё', () => {
  class Obj { constructor() { this.children = []; this.attributes = {}; } setAttribute(n, a) { this.attributes[n] = a; } setDrawRange() {} } class Attr { constructor(a) { this.array = a; } setUsage() {} clearUpdateRanges() {} addUpdateRange() {} }
  const three = { Scene: Obj, BufferGeometry: Obj, InstancedBufferGeometry: Obj, BufferAttribute: Attr, InstancedBufferAttribute: Attr, RawShaderMaterial: class { constructor(o) { Object.assign(this, o); } }, Mesh: class { constructor(g, m) { this.geometry = g; this.material = m; } } };
  const ctx = vm.createContext({ console }); ctx.window = { KS: {}, THREE: three }; vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/gl.js'), 'utf8'), ctx); const G = ctx.window.KS.G;
  const patch = G.mesh([['aP', 3, new Float32Array(9)]], null, { inst: [['iNode', 4, 8]] }), sun = G.program('', '', 'sun'), land = G.program('', '', 'land'), main = new G.Pass(), front = new G.Pass(), nodes = (n, v) => [new Float32Array(n * 4).fill(v)];
  for (let i = 0; i < 3; i++) {
    main.begin(); main.add(sun, patch, {}, 'off', 'tw', 6, nodes(6, 1)); front.begin(main); front.add(land, patch, {}, 'off', 'tw', 2, nodes(2, 9));
    const g = main.scene.children[0].geometry; assert.equal(g.instanceCount, 6, 'у солнца осталось заплаток: ' + g.instanceCount); assert.equal(g.attributes.iNode.array[0], 1); assert.equal(front.scene.children[0].geometry.instanceCount, 2);
  }
  assert(/front\.begin\(main\)/.test(fs.readFileSync(path.join(__dirname, '../js/render.js'), 'utf8')), 'второй слой кадра должен продолжать счёт первого');
});
group = 'fauna';
test('жизнь: стада держатся ареала, ареалы малы, хищники охотятся, добыча убегает', () => {
  const b = U.system(U.home()).bodies[1], R = 150, srf = U.surface(b), env = { R, siteDir: srf.siteDir, height: d => 1.5 + KS.gn(d[0] * 5, d[1] * 5, d[2] * 5) * 5, onBite() { env.bites = (env.bites || 0) + 1; } };
  const list = F.species(b, 3), fa = new F.Fauna(env, list, 100); assert(list.length === 8 && list.some(s => s.pred) && new Set(list.map(s => s.id)).size === 8); let fled = 0, far = 0, n = 0, area = 0;
  for (const h of fa.herds) area += (h.range / R) ** 2 / 4; assert(area < .15, 'доля планеты ' + area);
  const st = new Set(); for (let i = 0; i < 30 * 600; i++) { fa.update(1 / 30, 100 + i / 30, null); if (i % 30) continue; for (const a of fa.animals) { st.add(a.state); assert(!isNaN(a.dir[0]) && Math.abs(V.len(a.dir) - 1) < 1e-6); n++; if (fa.dist(a.dir, a.h.home) > a.h.range * 2.5) far++; if (a.state === 'flee') fled++; assert(env.height(a.dir) > -.05, 'в воде'); } }
  assert(fa.kills > 0, 'охоты не было'); assert(fled > 0); assert(far / n < .02, 'вне ареала ' + far / n); console.log('      зверей ' + fa.animals.length + ', охот за 10 мин: ' + fa.kills + ', ареалы ' + (area * 100).toFixed(1) + '% планеты, состояния: ' + [...st]);
  const p = fa.animals.find(a => a.s.pred && a.hp > 0), at = V.norm(V.mad(p.dir, p.fwd, .02)); for (let i = 0; i < 900; i++) fa.update(1 / 30, 800 + i / 30, { dir: at, foot: true, run: false, alt: 0 }); assert(env.bites > 0, 'не напал на игрока');
  const q = new F.Fauna(env, F.species(b, 3), 100), z = new F.Fauna(env, F.species(b, 3), 100); assert.equal(J(q.animals.map(a => a.dir)), J(z.animals.map(a => a.dir)));
});

test('дикие стада есть по всей суше, а в памяти только ближние', () => {
  const b = U.system(U.home()).bodies[1], R = 150, srf = U.surface(b), env = { R, siteDir: srf.siteDir, height: d => 1.5 + KS.gn(d[0] * 5, d[1] * 5, d[2] * 5) * 5, onBite() { } }, mk = () => new F.Fauna(env, F.species(b, 2), 100), fa = mk(), base = fa.animals.length, r = new KS.Rng(3), go = (f, d) => { for (let i = 0; i < 90; i++) { f.watch(d); f.update(1 / 30, 100, null); } };
  let n = 0, empty = 0, most = 0, prey = 0, pred = 0; while (n < 40) { const d = r.dir(); if (env.height(d) < 0.5) continue; n++; go(fa, d); const near = fa.animals.filter(a => fa.dist(a.dir, d) < 60); if (!near.length) empty++; prey += near.filter(a => !a.s.pred).length; pred += near.filter(a => a.s.pred).length; most = Math.max(most, fa.animals.length); for (const h of fa.herds) assert(!h.on || fa.dist(h.home, d) < 135, 'далёкое стадо не уснуло'); }
  assert(empty <= 2, 'пустых мест ' + empty); assert(prey / n > 5 && pred / n > 0.5, `травоядных ${prey / n}, хищников ${pred / n}`); assert(most < 320, 'в памяти ' + most);
  const at = V.norm([1, 0.2, 0.3]), away = V.mul(at, -1), // сначала улететь: у границы стадо засыпает позже, чем просыпается
    list = f => J(f.herds.filter(h => h.on).map(h => [h.s.id, h.home, h.n]).sort()); go(fa, away); go(fa, at); const was = list(fa); go(fa, away); go(fa, at); assert.equal(list(fa), was); const q = mk(); go(q, at); assert.equal(list(q), was); fa.watch(null); assert(Math.abs(fa.animals.length - base) < 4 && fa.herds.every(h => h.s.mini || fa.roots.includes(h)), 'после сна зверей ' + fa.animals.length + ' против ' + base);
  console.log(`      вокруг точки: травоядных ${(prey / n).toFixed(1)}, хищников ${(pred / n).toFixed(1)}, пустых мест ${empty} из ${n}, в памяти до ${most}`);
});

// --- дикая природа: гнёзда, семьи, схватки, отношения (js/nests.js, js/habits.js, js/flocks.js)
{ const forest = (R, n) => { const r = new KS.Rng(5), W = [], G = new Map(), key = d => d.map(x => Math.floor(x * 12)).join(); for (let k = 0; k < n; k++) { const d = r.dir(), a = r.next(), w = { dir: d, r: a * 0.2 + 0.1, sc: 1 + a, rot: a * 6, top: 2, rock: k % 9 === 0, perch: [[0, 1.9, 0], [0.4, 1.7, 0], [-0.4, 1.7, 0.1], [0, 1.6, 0.45], [0, 1.6, -0.45]] }, q = key(d); W.push(w); G.set(q, [...(G.get(q) || []), w]); }
    return (d, l) => { const o = [], q = Math.ceil(l / R * 12), [a, b, c] = d.map(x => Math.floor(x * 12)); for (let x = -q; x <= q; x++) for (let y = -q; y <= q; y++) for (let z = -q; z <= q; z++) for (const w of G.get([a + x, b + y, c + z].join()) || []) if (V.dist(w.dir, d) * R < l) o.push(w); return o; }; };
  const world = (star, i, wet) => { const b = U.system(star).bodies[i], R = U.worldR(b), srf = U.surface(b), height = d => KS.gn(d[0] * 2.2 + 9, d[1] * 2.2, d[2] * 2.2) * 9 + (wet ? 0.8 : 2.2), trunks = forest(R, 5000), list = [...F.species(b, 3), ...F.extras(b, 3)], env = { R, siteDir: srf.siteDir, height, onBite() { }, wood: d => trunks(d, 8).length, trunks }; return { b, R, list, env, fa: new F.Fauna(env, list, 1000), eye: srf.siteDir, trunks }; };
  const G30 = [30, 2], HOME = [U.home(), 1];
  group = 'wild0';
  test('у каждого стада своё гнездо: на суше, не в стволах, поодаль от чужих; модели гнёзд целые', () => {
    let nests = 0; for (const [s, i] of [G30, HOME, [24, 1], [0, 3]]) { const w = world(s, i, true), { fa, R } = w; for (let k = 0; k < 60; k++) { fa.watch(w.eye); fa.update(1 / 30, 1000 + k / 30, null); } const dens = new Set(); for (const h of fa.herds) { if (h.s.giant || h.s.mini) continue; assert(h.nest && h.nest.h === h, 'стадо без гнезда: ' + h.s.g.name); const N = h.nest; nests++; dens.add(N.k); assert(w.env.height(N.dir) > 0, 'гнездо в воде'); assert(h.s.pred ? N.k === 'lair' : N.k !== 'lair'); for (const t of w.trunks(N.dir, 4)) assert(V.dist(t.dir, N.dir) * R > t.r + N.r * 0.95, 'дерево в гнезде'); for (const o of fa.nests) if (o !== N) assert(V.dist(o.dir, N.dir) * R > (o.r + N.r) * 1.1, 'гнездо в гнезде'); assert(h.s.brood !== 'egg' || N.eggs.length === h.s.eggs); } assert(dens.size >= 5, 'жильё однообразное: ' + [...dens]); }
    const srf = U.surface(U.system(30).bodies[2]); for (const k in KS.Nests.MODEL) { const b = KS.Nests.build(k, 7, srf); assert(b.p.length > 20 && b.p.length === b.n.length && b.c.length === b.p.length / 3 * 4 && b.p.every(isFinite) && b.n.every(isFinite) && b.c.every(isFinite), 'модель ' + k); assert(b.p.length / 9 < 9000, k + ' тяжёлая: ' + b.p.length / 9); } for (const g of [...KS.C.PRESETS, ...KS.C.WILD]) for (const b of [KS.Nests.bones(KS.C.skeleton(g), true), KS.Nests.skull(KS.C.skeleton(g))]) assert(b.p.every(isFinite) && b.p.length > 300, 'кости ' + g.name); console.log('      гнёзд ' + nests);
  });
  test('десять минут на одном месте: пять и больше отношений рядом, погони кончаются по-разному, детёныши только из яиц и у матери', () => {
    const w = world(...G30, true), { fa, R, eye } = w, seen = {}, note = fa.note.bind(fa), was = new Map(), born = new Set(), made = KS.Nests.calf; let bones = 0, jump = 0, wild = 0, pits = 0, n = 0, kids0 = fa.animals.filter(a => a.kid).length, dry = 0, cost = 0;
    fa.note = (k, a, b) => { note(k, a, b); if (V.dist(a.dir, eye) * R < 55) seen[k] = (seen[k] || 0) + 1; };
    for (let f = 0; f < 18000; f++) { const t = 1000 + f / 30, N0 = fa.births, H0 = fa.herds.filter(h => h.on !== undefined || true).length, L0 = fa.animals; fa.watch(eye); const herds = new Set(fa.herds), before = new Set(fa.animals), c = process.cpuUsage(); fa.update(1 / 30, t, null); cost += process.cpuUsage(c).user; bones = Math.max(bones, fa.bones.length);
      for (const a of fa.animals) { if (!before.has(a)) { assert(a.kid && a.mom && (a.state === 'hatch' || a.state === 'brood'), 'зверь из ниоткуда: ' + a.state); assert(a.h.nest && V.dist(a.dir, a.h.nest.dir) * R < a.h.nest.r + 0.3 || V.dist(a.dir, a.mom.dir) * R < 3, 'родился не в гнезде и не у матери'); born.add(a); } const p = was.get(a); if (p && V.dist(p, a.dir) * R > 0.45 && !a.s.giant) jump++; was.set(a, a.dir); n++; if (w.env.height(a.dir) < -0.05) dry++; } }
    const E = fa.ends || {}, R5 = Object.keys(seen); console.log('      рядом видно: ' + R5.map(k => k + ' ' + (seen[k] > 99 ? '99+' : seen[k])).join(', ') + '\n      погони: погибла ' + (E.kill || 0) + ', вырвалась ' + (E.free || 0) + ', отбилась копытом ' + (E.kick || 0) + '; родилось ' + born.size + ', скелетов до ' + bones + ', ' + (cost / 18000 / 1000).toFixed(2) + ' мс на кадр');
    assert(R5.filter(k => k !== 'вылупление' && k !== 'рождение').length >= 5, 'отношений мало: ' + R5); assert(E.kill > 0 && E.free > 0 && E.kick > 0, 'погони кончаются одинаково: ' + J(E)); assert(born.size > 0 && born.size === fa.births); assert(bones > 0, 'костей не осталось'); assert(dry === 0, 'в воде'); assert(jump / n < 1e-4, 'скачков ' + jump); assert(cost / 18000 / 1000 < 7, 'дорого: ' + cost / 18000 / 1000);
    const live = fa.herds.filter(h => !h.s.giant && !h.s.mini); assert(live.reduce((s, h) => s + h.count, 0) > 0.7 * live.reduce((s, h) => s + h.full, 0), 'стада тают');
  });
  group = 'wild1';
  test('в стаде есть вожак и дозорный, ночью почти все спят, утром встают', () => {
    const w = world(...HOME, true), { fa, eye } = w; let t = 1000; const go = s => { for (let f = 0; f < 30 * s; f++) { t += 1 / 30; fa.watch(eye); fa.update(1 / 30, t, null); } }, part = f => { const L = fa.animals.filter(a => a.hp > 0 && !a.s.giant && !a.s.mini && !a.s.pred); return L.filter(f).length / L.length; }; fa.sun = eye; go(50);
    const H = fa.herds.filter(h => !h.s.pred && !h.s.mini && !h.s.giant && h.count > 3); assert(H.every(h => h.chief && h.chief.hp > 0), 'нет вожака'); const g = H.filter(h => h.watch && h.watch.hp > 0).length / H.length, day = part(a => a.state === 'sleep'); assert(g > 0.7, 'без стражи: ' + g); fa.sun = V.mul(eye, -1); go(60); const night = part(a => a.state === 'sleep'), up = part(a => a.state === 'guard'); fa.sun = eye; go(45); const dawn = part(a => a.state === 'sleep'); console.log('      со стражей ' + (g * 100 | 0) + '% стад; спят днём ' + (day * 100 | 0) + '%, ночью ' + (night * 100 | 0) + '%, утром ' + (dawn * 100 | 0) + '%; ночью на страже ' + (up * 100 | 0) + '%'); assert(day < 0.12 && night > 0.5 && dawn < 0.12 && up > 0.02, J([day, night, dawn, up]));
  });
  test('великан крупнее прочих в десять раз, бродит по суше, стада расступаются, под брюхом можно пройти', () => {
    let have = 0, all = 0; for (let s = 0; s < 400; s++) for (const b of U.system(s).bodies) if (!b.gas && b.life > 1) { all++; if (F.extras(b, b.life).some(q => q.giant)) have++; } assert(have > 2 && have < all * 0.4, 'великанов ' + have + ' на ' + all);
    const w = world(...HOME), { fa, R } = w, g = fa.animals.find(a => a.s.giant); assert(g, 'на родной планете нет великана'); const tall = a => a.s.st.height * a.size * F.UM, rest = fa.animals.filter(a => a.s !== g.s && !a.s.mini && !a.kid).map(tall).sort((a, b) => a - b); assert(tall(g) > 8 && tall(g) > 7 * rest[rest.length >> 1], 'великан мал: ' + tall(g) + ' против ' + rest[rest.length >> 1]); let way = 0, was = g.dir, steps = 0, ate = 0; for (let f = 0; f < 30 * 240; f++) { fa.watch(g.dir); fa.update(1 / 30, 1000 + f / 30, null); way += V.dist(was, g.dir) * R; was = g.dir; steps += fa.steps.length; if (g.state === 'browse') ate++; assert(w.env.height(g.dir) > 0, 'зашёл в воду'); }
    console.log('      великан на ' + have + ' из ' + all + ' живых планет; рост ' + (tall(g) * 3.3).toFixed(0) + ' м, прошёл ' + (way * 3.3).toFixed(0) + ' м, шагов ' + steps + ', объедал крону ' + (ate / 30).toFixed(0) + ' с'); assert(way > 40 && steps > 10 && fa.rel.великан, 'стоит на месте'); assert.equal(fa.bar(g.dir, R + w.env.height(g.dir), 0.13, 0.5).length, 3); const x = V.cross(g.dir, g.fwd); let hit = 0; for (let i = -40; i <= 40; i++) for (let j = -40; j <= 40; j++) { const d = V.norm(V.add(g.dir, V.add(V.mul(x, i * 0.1 / R), V.mul(g.fwd, j * 0.1 / R)))), q = fa.bar(d, R + w.env.height(d), 0.13, 0.5); if (V.dist(q, d) * R > 0.01) hit++; } assert(hit > 5 && hit < 6561 * 0.45, 'ноги не держат или держит всё тело: ' + hit);
  });
  test('птицы садятся на ветки, спины и землю, не друг на друга, и взлетают разом', () => {
    const w = world(...HOME), { fa, R, eye } = w, B = new KS.Flocks(w.b.seed, 3, { R, ground: d => R + w.env.height(d), sea: () => R, trees: (d, r) => w.trunks(d, r).filter(k => !k.rock), towns: () => [{ c: eye, T: 14 }], roof: d => { const X = V.norm(V.cross(eye, [0, 1, 0])), q = V.sub(d, eye), x = Math.abs(((V.dot(q, X) * R % 5) + 5) % 5 - 2.5), z = Math.abs(((V.dot(q, V.cross(eye, X)) * R % 6) + 6) % 6 - 3); return V.len(q) * R > 14 || x > 1.6 || z > 2 ? 0 : 2.6 - x * 0.45; } /* двускатные крыши рядами */ }), burst = []; let t = 1000, sat = 0, low = 0, near = 0, fast = 0, frames = 0; for (let f = 0; f < 30 * 300; f++) { t += 1 / 30; fa.watch(eye); fa.update(1 / 30, t, null); const was = B.list.map(F => [F, F.state, F.birds.map(b => b.p)]); B.update(1 / 30, t, eye, fa, null); for (const [F, st, P] of was) { F.birds.forEach((b, i) => { const v = V.dist(b.p, P[i]) * 30; if (v > F.s.v * 4.5 && !(F.host && F.host.a)) fast++; if (V.len(b.p) < R + w.env.height(V.norm(b.p)) - 0.02) low++; frames++; }); if (st === 'sit' && F.state === 'fly') burst.push([F, t]); if (F.state === 'sit') { sat++; for (const a of F.birds) for (const b of F.birds) if (a.k < b.k && a.sit > 0.9 && b.sit > 0.9 && V.dist(a.p, b.p) < 0.08) near++; } } for (const q of burst) if (t - q[1] > 0.7 && !q[2]) { q[2] = true; assert(q[0].birds.every(b => !b.sit), 'кто-то остался сидеть'); } }
    console.log('      птичьих стай ' + B.n + ', взлётов ' + B.rises + ', сидели: ' + Object.entries(B.seats).map(([k, v]) => k + ' ' + v).join(', ')); assert(sat > 0 && B.rises > 3 && Object.keys(B.seats).length >= 4 && B.seats.roof > 0 && fa.rel.птицы, J(B.seats)); assert(low / frames < 1e-3, 'в земле ' + low / frames); assert(near === 0, 'сидят друг в друге'); assert(fast / frames < 1e-3, 'рывки ' + fast / frames);
    const F0 = B.list.find(F => F.state === 'sit' && !F.host.a) || (() => { for (let f = 0; f < 3000; f++) { t += 1 / 30; B.update(1 / 30, t, eye, fa, null); const F = B.list.find(F => F.state === 'sit' && !F.host.a); if (F) return F; } })(); assert(F0); B.update(1 / 30, t += 1 / 30, eye, fa, { dir: F0.dir, foot: true, alt: 0 }); assert.equal(F0.state, 'fly', 'человек вплотную не вспугнул');
  });
  test('хищная рыба гонит косяк, но из воды и в берег никто не уходит', () => {
    const R = 150, ground = d => R - 7 + KS.gn(d[0] * 3 + 4, d[1] * 3, d[2] * 3) * 9; let fled = 0, top = 0; for (const seed of [77, 5]) { const S = new KS.O.Shoals(seed, 3, { R, ground, sea: () => R, map: () => 1, folk: false, deep: 0 }, false), big = S.home.filter(o => o.s.size >= 5), eye = V.mul((big.find(o => R - ground(o.d) > 7) || big[0]).d, R - 1); S.rocks = [[...V.mul(V.norm(eye), R - 3), 1]]; const last = new Map(); for (let f = 0; f < 600; f++) { const t = 100 + f / 30; S.update(t, eye, null, null); if (S.fled === t) fled++; for (const o of big) if (o.was) { const p = last.get(o); if (p) top = Math.max(top, V.dist(p, o.was) * 30); last.set(o, o.was); } if (f % 20 === 0) for (const s of S.species) for (let i = 0; i < s.count; i++) { const p = [...s.buf[0].subarray(i * 4, i * 4 + 3)], l = V.len(p); assert(l < R + 0.05 && l > ground(V.norm(p)), s.name + ' не в воде'); } } } console.log('      косяк шарахался ' + fled + ' кадров, хищник не быстрее ' + top.toFixed(1)); assert(fled > 30 && top < 7);
  });
}
// --- движения: общий словарь, руки на точках хвата, ноги под поворотом (js/moves.js)
group = 'moves';
{ const Mv = KS.Moves, KIN = [...KS.C.PRESETS, KS.C.PILOT, ...KS.C.FOLK].map(g => [g.name || 'пилот', g]); KS.Orders.CAST.forEach((L, k) => L.forEach(w => KIN.push([k + ' ' + w.name, w.g()])));
  const NEED = 'take put carry give push strike dodge recoil fall rise sit lie eat drink dig chop forge row talk laugh shout dance greet scare sleep wash'.split(' '), frames = (n, k) => { const E = Mv.M[n], N = Math.max(24, Math.round(E[0] * k)); return [N, E[2] ? N : N * 2]; };
  test('словарь движений: все виды выполняют всё, кисть приходит в точку хвата, рука не дёргается', () => {
    for (const n of NEED) assert(Mv.M[n], 'в словаре нет движения ' + n); const o = new Float32Array(48 * 12); let miss = [0], jerk = [0], held = 0; assert(KIN.length >= 27);
    for (const [name, g] of KIN) { const sk = KS.C.skeleton(g), D = Mv.dims(sk); for (const n in Mv.M) { const [N, all] = frames(n, 30); let was = null; for (let i = 0; i <= all; i++) { const st = { t: 3 + i / 30 }; Mv.play(sk, st, n, i / N, 1); if (i % 4 === 0) { KS.C.pose(sk, st, o); for (let j = 0; j < (sk.n - 1) * 12; j++) assert(Math.abs(o[j]) < 99, name + ' ломается: ' + n); }
      if (!sk.arm) continue; const p = [KS.C.palm(sk, st, 0), KS.C.palm(sk, st, 1)]; for (let q = 0; q < 2; q++) { const e = st.grab && st.grab[q]; if (e && e.w > 0.99) { held++; const d = V.dist(p[q], KS.C.goal(sk, st, q)) * 0.3; if (d > miss[0]) miss = [d, name + ', ' + n]; } if (was) { const d = V.dist(p[q], was[q]) / D.A; if (d > jerk[0]) jerk = [d, name + ', ' + n]; } } was = p; } } }
    console.log('      видов ' + KIN.length + ', движений ' + Object.keys(Mv.M).length + '; кисть от точки хвата не дальше ' + miss[0].toFixed(4) + ' (' + miss[1] + '), за кадр проходит не больше ' + jerk[0].toFixed(2) + ' длины руки (' + jerk[1] + ')'); assert(held > 10000); assert(miss[0] < 0.02, miss.join(' ')); assert(jerk[0] < 0.75, 'рывок: ' + jerk.join(' '));
  });
  test('поворот на месте — это шаги, а расчёт сотни поз укладывается в отведённое', () => {
    for (const [name, g] of KIN) { const sk = KS.C.skeleton(g); if (!sk.legs.length) continue; const w = {}; for (let i = 0; i < 6; i++) KS.C.trot(w, sk, 0, 0, 1 / 30, 0); assert(w.gait < 0.02, name + ' топчется стоя'); let p0 = 0; for (let i = 0; i < 9; i++) { if (i === 3) p0 = w.phase; KS.C.trot(w, sk, 0, 0, 1 / 30, 2); } assert(w.gait > 0.1 && w.phase !== p0, name + ' поворачивается, не переступая'); KS.C.trot(w, sk, NaN, NaN, 0, NaN); assert(isFinite(w.gait + w.phase + w.spr.z + w.step[0]), name + ': кадр без времени ломает шаг'); }
    const L = KIN.map(k => KS.C.skeleton(k[1])), o = new Float32Array(48 * 12), run = N => { const t = process.cpuUsage(); /* время процессора, а не часов: машина бывает занята */ for (let i = 0; i < N; i++) KS.C.pose(L[i % L.length], { phase: i * 0.013 % 1, gait: 1, run: 0.2, t: i * 0.01, step: [0, 0.6, 0] }, o); return process.cpuUsage(t).user / N; }; run(6000); const us = Math.min(run(4000), run(4000), run(4000)); console.log('      ' + us.toFixed(1) + ' мкс на позу'); assert(us < 90, 'поза считается ' + us + ' мкс');
  });
  test('сцены зовут движения по имени, углов рук в них не осталось', () => {
    for (const f of ['orders', 'hell', 'saga', 'wasteland', 'roads', 'town', 'civ', 'folk', 'game']) { const s = fs.readFileSync(path.join(__dirname, '../js', f + '.js'), 'utf8'), m = s.match(/[^\w.]arm: ?\[[^\]]*|\barmK\b/g) || []; assert.deepEqual(m, [], f + '.js: ' + m[0]); for (const q of s.matchAll(/\bdo: '(\w+)'/g)) assert(Mv.M[q[1]] || f === 'roads' && /^(turn|pull|wait)$/.test(q[1]) /* шаги грузчика, не движения */, f + '.js зовёт движение ' + q[1] + ', а его нет в словаре'); }
  });
}
group = 'editor';
{
  const { C, Ship } = KS, near = (a, b, e) => V.dist(a, b) < e;
  test('деталь корабля садится ровно на корпус, а луч мимо корпуса не попадает никуда', () => {
    const r = new KS.Rng(7);
    for (let hull = 0; hull < Ship.HULLS.length; hull++) {
      const H = Ship.hull({ ...Ship.DEFAULT, hull }), tris = H.b.p.length / 9;
      for (let i = 0; i < 60; i++) {
        const dir = r.dir(), o = V.mul(dir, -9), h = Ship.hit(H.b.p, null, o, dir, 0, tris); assert(h, 'луч через центр обязан попасть');
        const p = V.mad(o, dir, h.t), q = Ship.seat(H, Ship.toAnchor(H, p)); assert(q, 'место не найдено'); q.p[0] = Math.abs(q.p[0]);
        assert(near(q.p, [Math.abs(p[0]), p[1], p[2]], 0.02), `корпус ${hull}: деталь ушла на ${V.dist(q.p, [Math.abs(p[0]), p[1], p[2]])}`);
        assert.equal(Ship.hit(H.b.p, null, V.mad(o, V.anyTangent(dir), 6), dir, 0, tris), null);
      }
    }
  });
  test('треугольники деталей и кожи не путаются: щелчок по боку берёт тело, а не глаз', () => {
    for (const g of C.PRESETS) {
      const m = C.mesh(g, 0.08), total = m.idx.length / 3, own = new Int8Array(total);
      for (const q of m.ranges) { assert(Number.isInteger(q.from) && q.from >= m.skinTris && q.to <= total, g.name); for (let t = q.from; t < q.to; t++) { assert.equal(own[t], 0, g.name + ': диапазоны перекрылись'); own[t] = 1; } }
      for (let t = m.skinTris; t < total; t++) assert.equal(own[t], 1, g.name + ': ничья деталь');
    }
    const s = Ship.build(Ship.DEFAULT), n = s.pos.length / 9; let c = s.hullTris; for (const q of s.ranges) { assert.equal(q.from, c); c = q.to; } assert.equal(c, n);
  });
  test('сломанные чертежи из сохранения не принимаются', () => {
    assert(Ship.valid(Ship.DEFAULT)); for (const bad of [null, {}, { ...Ship.DEFAULT, hull: 99 }, { ...Ship.DEFAULT, parts: [{ k: 'нет такой', a: [0, 1, 0], s: [1, 1, 1], q: [0, 0, 0, 1], m: 0 }] }]) assert(!Ship.valid(bad), J(bad));
  });
}

// --- народы
{
  const { C, F, Civ, Town, gn, smooth } = KS, WORLDS = [[1111, 1], [3214, 1], [402, 1], [1221, 0]];
  const world = (star, body) => { // планета без видеокарты: холмы из шума, города на выровненных площадках
    const b = U.system(star).bodies[body], srf = U.surface(b), R = U.worldR(b), n = srf.nation, flat = d => { let k = 0; for (const q of srf.brushes) if (q.type === 4) k = Math.max(k, 1 - smooth(0.5, 1, V.dist(d, q.dir) / q.rad)); return k; };
    const height = d => { const k = flat(d); return (gn(d[0] * 2.2 + 9, d[1] * 2.2, d[2] * 2.2) * 9 + 2.2) * (1 - k) + 1.3 * k; }, wood = [], r = new KS.Rng(5); for (let i = 0; i < 2600; i++) wood.push({ dir: r.dir(), r: r.range(0.15, 0.9) });
    const civ = new Civ.Civ(n, srf, { R, height, sea: () => R, ground: d => R + height(d), trunks: (d, q) => wood.filter(k => !k.off && V.dist(k.dir, d) * R < q + k.r) }); while (civ.step() || civ.late()); for (const k of wood) k.off = civ.bare(k.dir);
    const fauna = new F.Fauna({ R, siteDir: srf.siteDir, height, onBite() { }, towns: civ.cities.map(t => t.c), townR: n.size, town: d => !!civ.town(d, 0.6) }, F.species(b, b.life, null), 1000); civ.fauna = fauna; return { b, srf, R, n, civ, fauna, height, wood };
  };
  const sunAt = (t0, a0, t) => { const a = a0 + (t - t0) * 0.018; return V.norm([Math.cos(a), 0.28, Math.sin(a)]); };
  group = 'nations';
  test('народы есть не везде, все четыре эпохи встречаются, космоса нет ни у кого', () => {
    const era = [0, 0, 0, 0]; let sys = 0; for (let i = 0; i < U.STARS; i++) { let k = 0; for (const b of U.system(i).bodies) { const n = U.nation(b); if (!n) continue; assert(!b.gas && b.life >= 2, b.name); era[n.era]++; k = 1; } sys += k; }
    assert(sys > U.STARS * 0.05 && sys < U.STARS * 0.3, 'систем с народами: ' + sys); for (const e of era) assert(e > 40, J(era)); assert.equal(U.ERAS.length, 4); for (const b of U.system(U.home()).bodies) assert(!U.nation(b), 'дома чужих нет'); console.log(`      систем ${sys} из ${U.STARS}, по эпохам ${era.join(' / ')}`);
  });
  test('города не налезают друг на друга, а план восстанавливается из seed', () => {
    const A = world(...WORLDS[1]), B = world(...WORLDS[1]), plan = w => J(w.civ.towns.map(t => [t.b.map(b => [b.k, b.x, b.z]), t.agents.map(a => [a.name, a.role, a.size])])); assert.equal(plan(A), plan(B));
    let c = 0; for (let i = 1; i < 900; i++) for (const b of U.system(i).bodies) { const n = U.nation(b); if (!n) continue; const s = U.surface(b), R = U.worldR(b); const main = s.towns.filter(t => !t.kind), T = t => t.T || n.size; assert(main.length >= 4, 'мало городов: ' + b.name); assert(main.some(t => t.link >= 0), 'города ничем не связаны: ' + b.name); assert(s.towns.length > main.length, 'нет деревень: ' + b.name); if (n.era === 3) assert.equal(s.towns.filter(t => t.kind === 'airport').length, 2, 'рейсу некуда лететь: ' + b.name); c++; for (let p = 0; p < s.towns.length; p++) for (let q = p + 1; q < s.towns.length; q++) assert(V.dist(s.towns[p].dir, s.towns[q].dir) * R > T(s.towns[p]) + T(s.towns[q]) + 6, b.name); } assert(c > 50);
  });
  test('у каждой эпохи свои дома и машины, все модели целые', () => {
    const own = WORLDS.map(w => { const c = world(...w).civ; return [new Set(c.towns.flatMap(t => t.b.map(b => b.k))), new Set(c.cars.map(q => q.k).concat(c.trains.flatMap(q => q.cars.map(x => x[0]))))]; });
    own.forEach(([h, m], e) => { assert(h.size >= 10, 'мало построек: ' + e); assert(m.size >= 1, 'нет машин: ' + e); const other = new Set(own.filter((x, i) => i !== e).flatMap(x => [...x[0]])); assert([...h].filter(k => !other.has(k)).length >= 6, 'эпоха ' + e + ' похожа на другие'); });
    const n = U.nation(U.system(1221).bodies[0]); for (const set of ['KIND', 'SPIN', 'WHEELS', 'TOOL']) for (const k in Town[set]) for (const [name, , a] of Town.build(Town[set], k, n).attrs()) for (const v of a) assert(isFinite(v), k + ' ' + name);
  });
  test('на дорогах нет тупиков, повороты не задевают домов, лодки не пересекаются', () => {
    const { shape, hit, solid } = KS.Traffic; for (const w of [...WORLDS, [3076, 3], [671, 3], [1685, 0]]) { const { civ, R } = world(...w), name = w.join(':'); assert(civ.cars.length >= 3, 'мало машин: ' + name);
      for (const [k, N] of Object.entries(civ.net)) { assert(N.size >= civ.graph.lanes.length * 0.5, k + ' почти некуда ехать: ' + name + ' ' + N.size + ' из ' + civ.graph.lanes.length); for (const l of N.values()) for (const t of l) { assert(N.has(t.to.id), 'тупик: ' + name + ' ' + k); assert(t.from.e !== t.to.e, 'разворот на месте'); } }
      for (const n of civ.graph.nodes) if (n.in.length) assert(n.out.length, 'въезд без выезда: ' + name);
      civ.boats.forEach((p, i) => civ.boats.slice(i + 1).forEach(q => { const d = V.dist(p.t.at(p.x, p.z), q.t.at(q.x, q.z)) * R; assert(Math.max(d - p.rad - q.rad, Math.abs(p.rad - q.rad) - d) > (Town.WHEELS[p.k].l + Town.WHEELS[q.k].l) / 2, 'лодки столкнутся: ' + name); })); }
  });
  // острова среди моря: здесь есть порты и мосты
  const isles = (star, body) => { const b = U.system(star).bodies[body], srf = U.surface(b), R = U.worldR(b), flat = d => { let k = 0; for (const q of srf.brushes) if (q.type === 4) k = Math.max(k, 1 - smooth(0.5, 1, V.dist(d, q.dir) / q.rad)); return k; }, height = d => { const k = flat(d); return (gn(d[0] * 1.5 + 9, d[1] * 1.5, d[2] * 1.5) * 18 - 4) * (1 - k) + 1.3 * k; }; const civ = new Civ.Civ(srf.nation, srf, { R, height, sea: () => R, ground: d => R + height(d), trunks: () => [] }); while (civ.step() || civ.late()); return { civ, R, height, srf }; };
  test('каждая дорога куда-то ведёт: к соседу или на площадь, где есть чем заняться', () => {
    for (const w of [...WORLDS, [2940, 1], [1398, 2], [1232, 0]]) { const { civ, R } = world(...w); let ends = 0;
      for (const T of civ.towns) { const goal = (x, z) => T.discs.some(q => Math.hypot(q.x - x, q.z - z) < q.r + 1.3) || T.b.some(b => Math.hypot(b.x - x, b.z - z) < Math.max(b.w, b.d) / 2 + 2.6);
        for (const q of T.roads) if (q.car && !q.ring) for (const [i, j] of [[0, 1], [q.pts.length - 1, q.pts.length - 2]]) { const [x, z] = q.pts[i], p = T.at(x, z); if (T.roads.some(o => o !== q && (o.from && Math.hypot(o.from[0] - x, o.from[1] - z) < 0.6 || o.pts.some((a, k) => { if (!k) return false; const b = o.pts[k - 1], l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, u = Math.max(0, Math.min(1, ((x - b[0]) * (a[0] - b[0]) + (z - b[1]) * (a[1] - b[1])) / l / l)); return Math.hypot(b[0] + (a[0] - b[0]) * u - x, b[1] + (a[1] - b[1]) * u - z) < o.w / 2 + 0.6; })))) continue; ends++; assert(civ.roads.some(o => o.pts.some(a => V.dist(a, p) * R < 1.6)) || goal(x, z), 'дорога в никуда: ' + w + ' ' + (T.kind || 'город') + ' №' + T.i + ' ' + [x.toFixed(1), z.toFixed(1)]); } }
      assert(ends > 8, 'нечего проверять'); for (const s of civ.spurs) { const near = (T, d) => V.dist(T.c, d) * R < T.T + 14; assert(near(s.a, s.pts[0]) && near(s.b, s.pts[s.pts.length - 1]), 'дорога не дошла: ' + w); } }
  });
  test('рельсы: уклон пологий, полотно над землёй и водой, мосты только где нужны, дороги не пересекают', () => {
    let far = 0, bridge = 0; for (const [make, w] of [[world, [1221, 0]], [world, [402, 1]], [world, [2940, 1]], [isles, [1221, 0]], [isles, [402, 1]], [isles, [1232, 0]]]) { const { civ, R, height } = make(...w); assert(civ.tracks.length && civ.trains.length, 'нет поездов: ' + w); const base = d => R + Math.max(height(d), 0.32) + 0.035;
      for (const L of civ.tracks) { for (const _ of civ.grade(L, base, R)); // ни одного угла: на окне в пять единиц рельсы не поворачивают круче, чем по дуге радиуса 3,6
        { const p = L.pts, m = p.length - 1, S = [0]; for (let i = 1; i <= m; i++) S.push(S[i - 1] + V.dist(p[i], p[i - 1]) * R); const f = i => { const a = p[(i % m + m) % m], b = p[((i + 1) % m + m) % m]; return V.norm(V.sub(b, a)); }; for (let i = 0; i < m; i++) { let k = i + 1, l = 0; while (l < 5) { l += V.dist(p[k % m], p[(k + 1) % m]) * R || 0.01; k++; } assert(Math.acos(Math.min(1, V.dot(f(i), f(k - 1)))) < l / 3.6 + 0.12, 'угол на рельсах: ' + w); if (V.dist(p[i], p[i + 1]) * R > 0.05 && V.dist(p[(i + 1) % m], p[(i + 1) % m + 1]) * R > 0.05) assert(V.dot(f(i), f(i + 1)) > 0.86, 'излом рельсов: ' + w); } } if (L.stops.length > 2) far++; const n = L.pts.length; assert(V.dist(L.pts[0], L.pts[n - 1]) * R < 0.01, 'кольцо разорвано'); for (let i = 0; i < n; i++) { const up = L.Y[i] - base(L.pts[i]); assert(up > -0.06, 'полотно в земле: ' + up); if (!L.bank[i]) bridge++; if (i) assert(Math.abs(L.Y[i] - L.Y[i - 1]) <= 0.14 * (L.cum[i] - L.cum[i - 1]) + 1e-6, 'слишком круто: ' + w); }
        for (const s of civ.spurs) for (const a of L.pts) for (const b of s.pts) assert(V.dist(a, b) * R > 1.1, 'поезд едет через дорогу: ' + w); for (const T of civ.towns) for (const d of L.pts) if (V.dist(T.c, d) * R < T.half * 1.4) { const [x, z] = T.loc(d); for (const b of T.b) if (!Town.KIND[b.k].flat) assert(Math.max(Math.abs(b.x - x), Math.abs(b.z - z)) > 0.55, 'рельсы сквозь ' + b.k + ': ' + w); } } }
    assert(far, 'нет ни одной дальней линии'); assert(bridge, 'мосты не проверены');
  });
  test('порты и корабли: рейсы идут по воде, у причала останавливаются, друг друга не задевают', () => {
    const kinds = new Set(); let lines = 0; for (const w of [[1111, 1], [1500, 2], [3214, 1], [1398, 2], [402, 1], [1232, 0], [1221, 0], [2940, 1]]) { const { civ, R, height } = isles(...w), again = isles(...w).civ, sum = c => J(c.lines.map(l => [l.len, l.T, l.n, l.kinds])); assert.equal(sum(civ), sum(again), 'рейсы не повторяются');
      for (const L of civ.lines.filter(l => l.sea)) { lines++; const stops = L.stops.filter(Boolean); assert(new Set(stops.map(q => q.t.i)).size >= 2, 'плывёт никуда'); for (const q of stops) assert.equal(q.t.kind, 'port'); L.kinds.forEach(k => { kinds.add(k); assert(Town.WHEELS[k].boat, k); });
        for (let t = 0; t < L.T; t += 2) for (let k = 0; k < L.n; k++) { const q = L.pose(k, t, 1); assert(isFinite(q.d[0]) && height(q.d) < -0.2, 'корабль на суше: ' + w + ' ' + height(q.d).toFixed(2)); for (let j = k + 1; j < L.n; j++) assert(V.dist(q.d, L.pose(j, t, 1).d) * R > 5, 'корабли столкнулись: ' + w); } } }
    { const { civ, R } = isles(1111, 1), T = civ.towns.find(t => t.kind === 'port'); for (let z = -1.2; z > T.quay + 0.3; z -= 0.2) assert(civ.deck(T.at(0, z)) > R, 'по причалу нельзя пройти: ' + z); for (const t of civ.towns.filter(t => t.kind === 'port')) for (let z = t.root + 0.6; z > t.root - 1; z -= 0.1) { const c = t.get(0, z); assert(z > t.root ? c === 2 || c === 5 : c === 5 || z > t.root - 0.3, 'между улицей и причалом разрыв: ' + z); } }
    assert(lines >= 4, 'мало рейсов: ' + lines); assert(kinds.size >= 4, 'корабли одинаковые: ' + [...kinds]);
  });
  test('небо: самолёты летают между двумя аэропортами, дирижабли — между мачтами, никто не задевает домов и друг друга', () => {
    for (const w of [[1221, 0], [2940, 1], [3797, 3], [402, 1], [1232, 0], [3619, 1]]) { const { civ, R, height } = world(...w), jet = civ.n.era === 3, L = civ.lines.find(l => l.sky); assert(L, 'пустое небо: ' + w); assert(new Set(L.stops.filter(Boolean).map(q => q.t.i)).size >= 2, 'летит никуда'); assert.equal(L.kinds[0], jet ? 'jet' : 'airship'); const B = civ.towns.flatMap(T => T.b.filter(b => !b.soft && b.up === undefined && b.k !== 'mooring' && b.k !== 'terminal').map(b => ({ d: T.at(b.x, b.z), r: Math.min(b.w, b.d) / 2 + 0.6, h: b.h, k: b.k }))), P = [];
      for (let t = 0; t < L.T; t++) { const q = L.pose(0, t, 2), g = Math.max(0, height(q.d)); P.push(V.mul(q.d, R + q.h)); assert(q.h > g - 0.35, 'в земле: ' + w + ' ' + (q.h - g)); for (const b of B) if (V.dist(b.d, q.d) * R < b.r) assert(q.h > g + b.h, L.kinds[0] + ' задел ' + b.k + ': ' + w); }
      for (let k = 1; k < L.n; k++) for (let t = 0; t < P.length; t++) assert(V.dist(P[t], P[Math.floor(t + k * L.T / L.n) % P.length]) > 5, 'столкнулись в воздухе: ' + w); for (const b of civ.balloons) for (let a = 0; a < 48; a++) { const p = V.mul(b.t.at(Math.sin(a * 0.131) * b.rad, Math.cos(a * 0.131) * b.rad), R + b.h); assert(P.every(q => V.dist(p, q) > 3.4), 'шар на пути: ' + w); } }
  });
  // две грани разного цвета в одной плоскости мерцают, если не разведены по слоям (слой — длина нормали, см. layers в town.js)
  test('у моделей нет граней, которые спорят за одно место', () => {
    const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - a[1] * b[0]; } return s / 2; };
    const common = (o, Q) => { if (area(Q) < 0) Q = Q.slice().reverse(); for (let i = 0; i < Q.length && o.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length], side = p => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), n = []; for (let j = 0; j < o.length; j++) { const p = o[j], q = o[(j + 1) % o.length], u = side(p), v = side(q); if (u >= 0) n.push(p); if (u * v < 0) n.push([p[0] + (q[0] - p[0]) * u / (u - v), p[1] + (q[1] - p[1]) * u / (u - v)]); } o = n; } return o.length > 2 ? Math.abs(area(o)) : 0; };
    const n = U.nation(U.system(1221).bodies[0]), bad = []; for (const set of ['KIND', 'SPIN', 'WHEELS']) for (const k in Town[set]) { const [[, , P], [, , N], [, , c]] = Town.build(Town[set], k, n).attrs(), planes = new Map();
      for (let i = 0; i < P.length / 9; i++) { const a = [0, 3, 6].map(j => [...P.subarray(i * 9 + j, i * 9 + j + 3)]), x = V.cross(V.sub(a[1], a[0]), V.sub(a[2], a[0])); if (V.len(x) < 1e-5) continue; const f = V.norm(x), key = f.map(v => Math.round(v * 40)).join(); if (!planes.has(key)) planes.set(key, []); planes.get(key).push({ a, f, d: V.dot(f, a[0]), lay: V.len(N.subarray(i * 9, i * 9 + 3)), c: c.subarray(i * 12, i * 12 + 4) }); }
      for (const l of planes.values()) { l.sort((p, q) => p.d - q.d); for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length && l[j].d - l[i].d < 0.0015; j++) { const p = l[i], q = l[j]; if (Math.abs(p.lay - q.lay) > 1e-3 || p.c.every((v, t) => Math.abs(v - q.c[t]) < 0.012)) continue; const u = V.norm(V.cross(p.f, Math.abs(p.f[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = V.cross(p.f, u), flat = t => t.a.map(v => [V.dot(v, u), V.dot(v, w)]); if (common(flat(p), flat(q)) > 0.004) { bad.push(set + '.' + k); i = l.length; break; } } } }
    assert.equal(bad.length, 0, 'мерцают: ' + [...new Set(bad)].join(', '));
  });
  test('жители — не люди: пять телосложений, у всех есть руки, тела проходят правила', () => { for (let k = 0; k < C.FOLK.length; k++) for (let i = 0; i < 12; i++) { const g = C.folk(1000 + i * 77, k); assert(!C.problem(g), C.FOLK[k] + ': ' + C.problem(g)); assert(C.skeleton(g).limbs.some(l => l.k === 'arm')); } assert.equal(C.FOLK.length, 5); });
  test('лица жителей смотрят вперёд: рот и глаза не на макушке', () => { for (let k = 0; k < C.FOLK.length; k++) for (let i = 0; i < 6; i++) { const g = C.folk(500 + i * 91, k), m = C.mesh(g, 0.12); g.parts.forEach((p, j) => { const c = C.PARTS[p.k].cat, n = m.sk.parts[j].n; if (c === 'mouth') assert(n[2] > 0.5, C.FOLK[k].name + ': рот смотрит не вперёд'); if (c === 'eye') assert(n[2] > 0.2 || Math.abs(n[0]) > 0.7, C.FOLK[k].name + ': глаза смотрят не вперёд'); }); } });
  test('от взгляда игрока жизнь не меняется: откуда ни смотри, всё идёт одинаково', () => {
    const run = (x, z, alt) => { const w = world(...WORLDS[1]), T = w.civ.towns[0], a0 = Math.atan2(T.c[2], T.c[0]) - 0.7; for (let f = 1; f <= 900; f++) { const t = 1000 + f / 30; w.fauna.update(1 / 30, t, null); w.civ.update(1 / 30, t, sunAt(1000, a0, t), T.at(x, z), alt); } return J(T.agents.map(a => [a.act, a.x, a.z, a.h])); };
    assert.equal(run(0, 0, 3), run(3, 4, 60));
  });
  WORLDS.forEach(([s, b], e) => { group = 'life' + e; test(['племя', 'средневековье', 'промышленная революция', 'современность'][e] + ': сутки жизни', () => {
    const { civ, fauna, height, n, R, wood } = world(s, b), T = civ.towns[0], a0 = Math.atan2(T.c[2], T.c[0]) - 1.5, acts = new Set(), roads = new Map(), seen = { wild: 0, wood: 0, wall: 0, all: 0, met: 0, run: 0, jeep: [0, 0], night: [0, 0], day: [0, 0] }; assert.equal(n.era, e); let t = 1000, stop = 0; const spot = new Map(); let jam = [0, ''];
    for (let f = 0; f < 6.2832 / 0.018 * 30; f++) {
      t += 1 / 30; fauna.update(1 / 30, t, null); civ.update(1 / 30, t, sunAt(1000, a0, t), T.c, 20); if (f % 15) continue; for (const a of T.agents) { const s = spot.get(a), go = !a.hide && !a.ride && !a.talk && (a.path || a.trip && a.trip.state === 'home'); if (!s || !go || Math.hypot(s[0] - a.x, s[1] - a.z) > 0.25) spot.set(a, [a.x, a.z, 0]); else if ((s[2] += 0.5) > jam[0]) jam = [s[2], a.name + ' ' + a.act + ' ' + a.x.toFixed(1) + ',' + a.z.toFixed(1)]; } const h = T.day, q = h < 0.2 || h > 0.96 ? seen.night : h > 0.35 && h < 0.7 ? seen.day : null;
      for (const a of T.agents) { assert(isFinite(a.x + a.z + a.h + a.phase + a.sit + a.want + a.near), a.name + ' сломался'); assert(civ.label(a).length > 4 || a.hide, a.act); seen.all++; acts.add(a.act); if (q) { q[1]++; if (a.act === 'sleep') q[0]++; } if (a.hide) continue; assert(height(a.dir) > -0.1, a.name + ' в воде'); if (a.path && T.get(a.x, a.z) === Civ.WALL) seen.wall++; if (Math.hypot(a.x, a.z) > T.T + 3) { seen.wild++; if (!a.ride && wood.some(k => !k.off && V.dist(k.dir, a.dir) * R < k.r)) seen.wood++; } }
      { const box = q => ({ d: [...T.loc(q.d), 0], f: V.norm([V.dot(q.f, T.X), V.dot(q.f, T.Z), 0]), w: q.w - 0.08, l: q.l - 0.08 }), near = civ.cars.filter(c => V.dist(c.d, T.c) * R < T.half + 6).map(c => [c, c.box.map(box)]), what = c => c.k + ' на ' + T.loc(c.d).map(v => v.toFixed(1)) + ' в ' + t.toFixed(0);
        near.forEach(([c, b], i) => { for (const q of b) { for (const o of KS.Traffic.solid(T)) assert(!KS.Traffic.hit(q, o), what(c) + ' задевает постройку'); for (const a of T.agents) if (!a.hide && !a.ride) { seen.met++; if (KS.Traffic.hit(q, { d: [a.x, a.z, 0], f: [1, 0, 0], w: 0.1, l: 0.1 })) seen.run++; } } for (const [d, k] of near.slice(i + 1)) assert(!b.some(q => k.some(o => KS.Traffic.hit(q, o))), what(c) + ' сквозь ' + what(d)); });
        const j = T.trips.map(q => q.car).find(Boolean); if (j && j.v > 0.1) { seen.jeep[1]++; if (KS.Traffic.solid(T).some(o => KS.Traffic.hit({ d: [j.x, j.z, 0], f: [Math.sin(j.h), Math.cos(j.h), 0], w: 0.6, l: 1.2 }, o))) seen.jeep[0]++; } }
      civ.cars.forEach((c, i) => { assert(isFinite(c.d[0] + c.f[0] + c.s)); if (V.dist(c.d, T.c) * civ.R < 150) roads.set(i, (roads.get(i) || 0) + (c.v > 0.1 ? 1 : 0)); }); // дальние машины ждут, пока к ним прилетят
      for (const c of civ.cars) { const o = c.old, l = o ? V.dist(o[0], c.d) * R : 9; if (l < 2) { const a = Math.acos(Math.min(1, V.dot(o[1], c.f))); assert(a < l / 0.3 + 0.06, c.k + ' крутится на месте: ' + (a * 57).toFixed(0) + '° на ' + l.toFixed(2)); } c.old = [c.d, c.f]; }
      for (const q of civ.trains) { if (q.stop > 0) stop |= q.at === q.L.a ? 1 : 2; const go = ((q.s - (q.was === undefined ? q.s : q.was)) % q.L.len + q.L.len) % q.L.len; assert(go < 4, 'поезд пятится: ' + go); q.was = q.s; for (const o of civ.trains) if (o !== q && o.L === q.L) assert(((o.s - q.s) % q.L.len + q.L.len) % q.L.len > 13, 'поезда столкнулись'); }
    }
    const near = ['feed', 'heal', 'pat', 'lure', 'butcher', 'throw', 'sketch', 'photo', 'tend', 'watch', 'drive'].filter(k => acts.has(k)); assert(near.length >= 3, 'со зверями почти не имеют дела: ' + near); assert(jam[0] < 20, 'идёт и не двигается с места ' + jam.join(' с, ')); assert(seen.wild > 200, 'никто не выходит за околицу'); assert(seen.wood < seen.wild * 0.01, 'ходят сквозь деревья: ' + seen.wood + ' из ' + seen.wild);
    assert(seen.run < seen.met * 2e-5, 'жители проходят сквозь машины: ' + seen.run + ' из ' + seen.met); assert(seen.jeep[0] <= seen.jeep[1] * 0.02, 'джип сквозь дома: ' + seen.jeep);
    assert(acts.size >= 18, 'мало дел: ' + acts.size); assert(seen.wall < seen.all * 0.03, 'ходят сквозь стены: ' + seen.wall); assert(seen.night[0] / seen.night[1] > 0.6, 'ночью не спят'); assert(seen.day[0] / seen.day[1] < 0.05, 'днём спят');
    assert(roads.size && [...roads.values()].filter(v => v > 20).length >= roads.size * 0.6, 'машины стоят: ' + [...roads.values()]); if (e === 2) assert.equal(stop, 3, 'поезд не ходит между городами'); console.log(`      дел ${acts.size}, со зверями: ${near.join(', ')}`);
  }); });
}
group = 'orders';
// Рисовальщик-заглушка: считает и проверяет всё, что сцены просят показать
const stage = (k, seen) => { const ok = (w, ...v) => assert(v.flat().every(isFinite), 'не число: ' + w); return { k, t: 0, eye: [0, 0, 0], ref: u => V.anyTangent(u), /* поза тела считается так же, как в игре: из неё сцены берут, где кисть */ near: () => true, see: () => 1, dark: () => 1, wake(l, s, pw) { ok('след судна', s, pw); },
  man(a, P, F, u, st, act) { seen.man++; a.P = P; a.up = u; ok(act, P, F, u, (st && st.arm) || 0, ...['phase', 'gait', 'run', 'yaw', 'pitch', 'bite', 'sit', 'z'].map(q => st && st[q] || 0)); assert(Math.abs(V.dot(F, u)) < 0.06, 'кривая ось: ' + act); KS.Orders.ready(a, k, P, F, u, st || {}, this.t); a.act = act; seen.acts.add(act); seen.at.push([a, P, !!(st && st.fly), act]); },
  light(n, P, s, F, u, pw, st) { seen.light++; if (!['egg', 'drop', 'hoop'].includes(n)) assert(Math.abs(V.dot(V.norm(F), V.norm(u))) < 0.1, 'фигура перекошена: ' + n); if (['fist', 'ram', 'bird'].includes(n)) for (const [a, Q, , act] of seen.at) if (/бьёт светом/.test(act) && V.dist(P, Q) < 8) { const b = V.mad(P, F, -{ fist: 1.02, ram: 1.62, bird: 2.2 }[n] * s); assert(V.dot(V.sub(b, Q), F) > 0.1 * a.size, 'фигура сквозь нападающего: ' + n); } assert(KS.Relics.LIGHT[n], 'нет фигуры ' + n); ok(n, P, s, F, u, pw, st || 1); seen.shapes.add(n); }, line(A, B, a, b, c, d) { seen.line++; ok('луч', A, B, a, b, c, d); }, glow(P, s, p) { seen.glow++; ok('сияние', P, s, p); }, puddle(P, s, p) { ok('пятно', P, s, p); }, puff(P, s, kind, n) { seen.puff += n; ok('клуб', P, s); }, prop(q, P, s) { ok(q, P, s); },
  aura(a, pw, k) { seen.light++; assert(a.P && a.up, 'сияние раньше тела'); ok('сияние тела', a.P, a.up, a.F, pw, k || 1); }, wave(P, r, w, pw) { seen.wave = (seen.wave || 0) + 1; assert(r > 0 && w > 0); ok('волна', P, r, w, pw); }, chain(A, B, sag, pw, w) { seen.shapes.add('link'); ok('цепь', A, B, sag, pw, w); } }; };
const lands = new Map(), land = K => { if (!lands.has(K)) lands.set(K, require('./land.js')(K)); return lands.get(K); }; // рельеф Лукоречья
const world = (K, b) => { const srf = K.U.surface(b), R = K.U.worldR(b), L = srf.order.sites, h = b.order === 6 ? land(K).height : d => b.order === 4 ? L.some(t => t.kind === 'lake' && V.dist(t.dir, d) * R < 6) ? -0.8 : 1 : b.order === 2 && [[L[0], 8.8, 17], [L[3], 0, 5]].some(([s, r0, r1]) => { const l = V.dist(s.dir, d) * R; return l > r0 && l < r1; }) ? -0.8 : 1; const o = new K.Orders.Order(b, srf, { R, ground: d => R + h(d), height: h, sea: () => b.order === 2 || b.order === 4 || b.order === 6 ? R : 0, keep: [] }); while (o.step()); return o; };
test('четыре светоча у одной звезды, Ад, Безмолвие и Лукоречье — у своих; больше орденов нигде нет', () => {
  const s = U.system(U.FOUR); assert.equal(J(s.bodies.map(b => b.order)), '[0,1,2,3]'); assert.equal(new Set(s.bodies.map(b => b.name)).size, 4); let n1 = 0; for (let i = 0; i < U.STARS; i++) for (const b of U.system(i).bodies) if (b.order !== undefined) n1++; assert.equal(n1, 7); const B = U.system(U.BOOK).bodies; assert.equal(B[0].order, 6); assert(B.slice(1).every(b => b.order === undefined)); const Q = U.system(U.WAR).bodies; assert.equal(Q[0].order, 5); assert(Q.slice(1).every(b => b.order === undefined)); const H = U.system(U.HELL).bodies; assert.equal(H[0].order, 4); assert(H.slice(1).every(b => b.order === undefined));
  for (const b of s.bodies) { assert(!U.nation(b) && !b.life && !b.gas); const srf = U.surface(b); assert.equal(srf.order.sites.length, 4); assert(srf.brushes.length <= U.MAX_BRUSH); assert.equal(D.encode(b, D.baseline(b)), null); assert(KS.Relics.svg(b.order).startsWith('<svg')); }
});
test('миры орденов повторяются из seed до последнего камня', () => { for (let i = 0; i < 4; i++) { const f = o => J([o.people, o.towns.map(t => [t.title, t.b.map(b => [b.k, b.x, b.z, b.s]), t.play.length]), o.ways]); assert.equal(f(world(KS, U.system(U.FOUR).bodies[i])), f(world(KS2, KS2.U.system(U.FOUR).bodies[i]))); } });
test('постройки и фигуры из света собираются без дыр в числах', () => { const R = KS.Relics; for (const set of [R.TOWERS, R.LIGHT, R.ARMS]) for (const q in set) { const k = set === R.LIGHT ? 0 : set === R.ARMS ? q[0] === 'w' ? 5 : q[0] === 'm' && q !== 'maw' ? 6 : 4 : 'gyrkhwm'.indexOf(q[0]); for (const a of R.build(set, q, k, 7).attrs()) assert(a[2].every(isFinite), q); } });
for (const part of [0, 1, 2]) { group = 'models' + part; test('у построек и фигур ничего не висит в воздухе, нет дыр вместо торцов, знаки не заслонены: часть ' + (part + 1), () => {
  const R = KS.Relics, { check } = require('./parts.js')(KS), OK = { globe: /ВИСИТ/, link: /ТОРЕЦ tube/, maw: /ТОРЕЦ lathe r=1.25/, jaw: /ТОРЕЦ lathe r=1.25/, kbeacon: /у 0.00 2.23 0.00/, ybeacon: /ЗАСЛОНЁН pane .*: [1-4]\/20/, yforge: /: 1\/20/, hforge: /ЗАСЛОНЁН pane .*: 4\/20/, rpillar: /ЗАСЛОНЁН quad .*: 4\/20/, hspring: /ЗАСЛОНЁН quad/, wcases: /ТОРЕЦ lathe r=0.20/, mnet: /ТОРЕЦ lathe r=0.18/, mcity: /ЗАСЛОНЁН quad .*: [1-5]\/20/, mnest: /ЗАСЛОНЁН quad .*: [13]\/20/ }, bad = []; // так задумано: кольца вокруг шара, раскрытая пасть, стык звена, пояс под ступенью, лава между стенками лотка, капюшон коляски, горловина сачка
  for (const set of [R.TOWERS, R.LIGHT, R.ARMS]) for (const [i, q] of Object.keys(set).entries()) if (i % 3 === part) for (const m of check(set, q, set === R.LIGHT ? 0 : set === R.ARMS ? q[0] === 'w' ? 5 : q[0] === 'm' && q !== 'maw' ? 6 : 4 : 'gyrkhwm'.indexOf(q[0]))[1]) if (!(OK[q] && OK[q].test(m))) bad.push(q + m); assert.deepEqual(bad, []);
}); }
group = 'orders';
test('в поединке щит стоит на месте до самого удара, фигура не проходит сквозь него, а удар отбрасывает', () => {
  const o = world(KS, U.system(U.FOUR).bodies[0]), { between } = require('./parts.js')(KS), T = o.towns.find(t => t.kind === 'drill'), F = { молот: 'hammer', кулак: 'fist', таран: 'ram', клинок: 'sword', птица: 'bird' }, seen = { man: 0, light: 0, line: 0, glow: 0, puff: 0, acts: new Set(), shapes: new Set(), at: [] }, E = stage(0, seen), f0 = E.light; let L = [], cur = null; const all = []; E.near = q => q === T; E.eye = V.mul(T.c, o.R + 8); E.light = (...a) => { L.push(a); f0(...a); };
  for (let t = 20, last = 0; t < 420 && all.length < 17; t += last ? 1 / 30 : 0.15) {
    L = []; seen.at = []; E.t = t; o.act(E, t); const a = seen.at.find(m => /бьёт светом: /.test(m[3])), b = seen.at.find(m => /закрывается щитом/.test(m[3])); if (!a || !b) { last = 0; cur = null; continue; } last = 1; const w = F[a[3].slice(13)], one = n => L.find(l => l[0] === n && V.dist(l[1], a[1]) < 9 && l[2] > 0.45), hoop = L.some(l => l[0] === 'hoop' && V.dist(l[1], b[1]) < 1.6 && l[2] < 1.6 && l[2] > 0.25);
    if (!cur || cur.a !== a[0] || cur.w !== w || cur.hit && t > cur.hit + 1.5 && !hoop && one(w) && !cur.shut) { cur = { a: a[0], w, t0: t, d0: 0, hit: 0, gap: 9, far: 0, d: [] }; all.push(cur); } const d = V.dist(a[1], b[1]);
    if (!cur.hit) { if (hoop) { cur.hit = t; if (cur.was) { cur.gap = Math.min(cur.gap, between(...cur.was, 0)); assert(cur.gap > 0, w + ' сквозь щит в миг удара'); } continue; } if (t > cur.t0 + 1) { cur.d.push(d); const sh = one('shield'), it = one(w); cur.was = sh && it ? [it, sh] : null; if (sh && it && cur.d.length % 8 === 0) { cur.gap = Math.min(cur.gap, between(it, sh, 0)); assert(cur.gap > 0, w + ' сквозь щит до удара'); } } } else if (t < cur.hit + 0.6) cur.far = Math.max(cur.far, d); else cur.shut = true;
  }
  const good = all.filter(q => q.hit && q.d.length > 20); for (const q of good) { assert(Math.max(...q.d) - Math.min(...q.d) < 0.25, q.w + ': щит отлетел раньше удара, ' + (Math.max(...q.d) - Math.min(...q.d))); assert(q.gap < 0.45, q.w + ' не достаёт до щита: ' + q.gap); } console.log('      ударов ' + good.length + ', отброшено ' + good.filter(q => q.far > q.d[q.d.length - 1] + 0.3).length + ', фигур ' + new Set(good.map(q => q.w)).size); assert(good.length >= 12, 'мало ударов: ' + good.length); assert(good.filter(q => q.far > q.d[q.d.length - 1] + 0.3).length > good.length * 0.7, 'удары не отбрасывают'); assert(new Set(good.map(q => q.w)).size >= 4);
});
test('существа орденов проходят правила тел, а форма и кольцо ложатся на каждого', () => { KS.Orders.CAST.forEach((L, k) => { assert(L.length >= 5); for (const w of L) { const g = w.g(); assert(!KS.C.problem(g), w.name + ': ' + KS.C.problem(g)); const m = KS.C.mesh(g, 0.12); assert(m.sk.bones.length <= KS.C.RULE.bones); for (const a of KS.Orders.outfit(m, g, k, w).attrs) assert(a[2].every(isFinite), w.name); } }); });
const twoMinutes = L => {
  for (const b of L) {
    const o = world(KS, b), seen = { man: 0, light: 0, line: 0, glow: 0, puff: 0, acts: new Set(), shapes: new Set(), at: [] }, E = stage(b.order, seen), top = {}; let bad = {}, all = 0;
    for (let t = 0, i = 0; t < 120; t += 0.41, i++) { E.t = t; seen.at = []; E.eye = V.mul(o.towns[i % o.towns.length].c, o.R + 9); /* обозы и суда считаются только рядом с тем, кто смотрит */ const was = { ...seen }; o.act(E, t); for (const q of ['light', 'line', 'glow', 'puff']) top[q] = Math.max(top[q] || 0, seen[q] - was[q]);
      for (const [a, P, fly] of seen.at) { if (fly) continue; all++; const q = o.solid.touch(P, 0.1, 0.4 * a.size); if (q && q[0] > 0.07 && !/^(ygrate|kcap|kclod)$/.test(q[1].k)) bad[q[1].k + ': ' + a.act] = (bad[q[1].k + ': ' + a.act] || 0) + 1; } }
    console.log('      ' + b.name + ': дел ' + seen.acts.size + ', фигур из света ' + seen.shapes.size); assert(all > 3000); for (const q in bad) if (bad[q] < 3) delete bad[q]; assert.deepEqual(bad, {}, 'стоят в стене'); assert(top.line < 1900 && top.glow < 700 && top.puff < (b.order > 3 ? 2600 : 1300), 'буферы малы: ' + J(top)); assert(seen.acts.size >= 9, 'мало дел: ' + seen.acts.size);
  }
};
test('две минуты жизни орденов: сцены идут без сбоев, никто не стоит в стене, буферов хватает', () => twoMinutes(U.system(U.FOUR).bodies));
test('у светочей нет кругов с дорожками в никуда: у каждой планеты свои четыре рисунка земли', () => {
  for (const b of U.system(U.FOUR).bodies) { const o = world(KS, b), k = b.order, kinds = new Set(); for (const T of o.towns) { assert.equal(T.discs.length + T.roads.length + T.paint.length, 0, T.title[0] + ': нарисована площадка или дорожка'); assert(T.soil.length > 3, T.title[0] + ': голая земля'); for (const q of T.soil) { assert(q.rx > 0.2 && q.ry > 0.2 && q.rx < 30 && Number.isFinite(q.x + q.z + q.fx + q.fz), J(q)); assert(q.kind >= k * 4 && q.kind < k * 4 + 4, 'чужой рисунок ' + q.kind); kinds.add(q.kind); } } assert.equal(kinds.size, 4, b.name); }
});
test('рисунок земли не дрожит: номера округлены до того, как попадут в случайное число', () => {
  const src = fs.readFileSync(path.join(__dirname, '../js/shaders.js'), 'utf8'); assert(!/=\s*vK\.[xy]\b/.test(src), 'номер узора взят из интерполяции без округления'); assert.equal(src.match(/float hs\(float x\)\{/g).length, 1); assert.equal(src.match(/\+ HASH \+/g).length, 5); assert(/float hs\(float x\)\{ return floor\(fract\(sin\(floor\(/.test(src) && /float h2\(vec2 p\)\{ return floor\(fract\(sin\(dot\(floor\(/.test(src));
});
test('в драках струя плазмы бьёт в тело соперника, а не в землю', () => {
  const o = world(KS, U.system(U.FOUR).bodies[2]), hit = new Map(), ids = new Map(), seen = { man: 0, light: 0, line: 0, glow: 0, puff: 0, acts: new Set(), shapes: new Set(), at: [] }, E = stage(2, seen); let L = []; E.line = (A, B, w0, w1, p0, p1, kind) => { if (kind === 2) L.push(A, B); };
  for (let t = 0; t < 24; t += 0.08) { E.t = t; L = []; seen.at = []; o.act(E, t); const of = q => seen.at.filter(m => m[3] === q); for (const [s, P] of of('извергает жгучую плазму')) { const [v, Q] = of('закрывается от плазмы').reduce((a, b) => V.dist(a[1], P) < V.dist(b[1], P) ? a : b), body = V.mad(Q, V.norm(Q), 0.29 * v.size), id = [s, v].map(q => ids.get(q) || (ids.set(q, ids.size + 1), ids.size)).sort().join(), jet = L.filter(p => V.dist(p, P) < 4 && V.dist(p, V.lerp(P, Q, 0.5)) < 2.4), d = Math.min(...jet.map(p => V.dist(p, body))) / v.size; hit.set(id, Math.min(hit.get(id) === undefined ? 9 : hit.get(id), d)); for (const p of jet) assert(V.len(p) > V.len(P) - 0.02, 'струя уходит в землю'); } }
  console.log('      пар: ' + hit.size); assert(hit.size >= 6); for (const [id, d] of hit) assert(d < 0.2, 'струя не достаёт до соперника: ' + id + ' ' + d);
});
test('зодчий складывает замысел до конца: кубики не проходят друг сквозь друга, не выскакивают, улица и дома свободны', () => {
  const o = world(KS, U.system(U.FOUR).bodies[0]), T = o.towns[0], C = [7.4, -13.3], c = T.at(...C), seen = { man: 0, light: 0, line: 0, glow: 0, puff: 0, acts: new Set(), shapes: new Set(), at: [] }, E = stage(0, seen); let B = [], prev = null, far = 0, lo = 99, hi = 0; E.light = (n, P, s) => { if (n === 'block') B.push([P, s]); };
  for (let t = 0; t < 180; t += 0.06) { E.t = t; B = []; o.act(E, t); lo = Math.min(lo, B.length); hi = Math.max(hi, B.length); const big = B.filter(q => q[1] > 0.2); if (prev !== null) assert(Math.abs(big.length - prev) <= 1, 'макет пропал разом'); prev = big.length; for (const q of B) { const v = V.sub(q[0], V.mul(c, V.dot(q[0], c))); far = Math.max(far, V.len(v) + q[1] * 0.71); for (const w of B) if (q !== w && q[1] > 0.66 && w[1] > 0.66) assert(V.dist(q[0], w[0]) > 0.6, 'кубик в кубике'); } }
  assert(lo === 0 && hi >= 13); for (const a of ['складывает замысел из света', 'показывает готовый замысел', 'возвращает свет в кольцо', 'одобряет замысел']) assert(seen.acts.has(a), a); for (const b of T.b) assert(Math.hypot(b.x - C[0], b.z - C[1]) - Math.max(b.w, b.d) / 2 > far, 'макет задевает ' + b.k);
  for (let i = 0; i <= 60; i++) { const a = -2.45 + 4.9 * i / 60; assert(Math.hypot(Math.sin(a) * 19.2 - C[0], Math.cos(a) * 19.2 - C[1]) > far + 1, 'макет на улице'); }
});
test('на всех особых планетах крыши ниже дна туч', () => {
  for (const b of [...U.system(U.FOUR).bodies, U.system(U.HELL).bodies[0], U.system(U.WAR).bodies[0], U.system(U.BOOK).bodies[0]]) { const o = world(KS, b), lid = (U.clouds(b, b, U.surface(b)).lo - 1) * KS.U.worldR(b); let low = 99, who = ''; for (const T of o.towns) for (const q of T.b) { const gap = lid - o.env.height(T.at(q.x, q.z)) - ((KS.Relics.TOWERS[q.k] || {}).h || 0) * q.s; if (gap < low) { low = gap; who = q.k; } } console.log('      ' + b.name + ': до туч ' + low.toFixed(0) + ' от ' + who); assert(low > 5, b.name + ': ' + who + ' упирается в тучи'); }
});
group = 'hell';
test('кости Ада свои и одного цвета', () => {
  const { TOWERS, INK, build } = KS.Relics, trim = INK[4].trim, key = (k, i) => { const b = build(TOWERS, k, i); return b.p.length + ':' + b.p.slice(0, 90).map(v => v.toFixed(2)).join(); }, others = new Set(['rskull', 'kskull', 'rribs', 'kribs'].map((k, i) => key(k, i % 2 ? 3 : 2)));
  for (const k of ['hskull', 'hram', 'hbones', 'hcoil']) { assert(!others.has(key(k, 4)), k + ' взят с другой планеты'); const b = build(TOWERS, k, 4); let bone = 0, all = 0; for (let i = 0; i < b.c.length; i += 4) { if (b.c[i + 3] > 0) continue; all++; const q = b.c[i] / trim[0]; if (Math.abs(b.c[i + 1] / trim[1] - q) < 0.02 && Math.abs(b.c[i + 2] / trim[2] - q) < 0.02) bone++; } assert(bone > all * 0.85, k + ': другой цвет кости ' + bone + '/' + all); }
});
test('глаза черепов горят всегда, а не стеклом окна; у ноздрей нет чёрных кругов', () => {
  const { TOWERS, build } = KS.Relics; for (const [k, n] of [['hskull', 2], ['hram', 4]]) { const b = build(TOWERS, k, 4); let lit = 0, black = 0; for (let i = 0; i < b.c.length; i += 4) { const g = b.c[i + 3]; assert(g < 0.3 || g >= 2, k + ': свечение ' + g + ' шейдер примет за окно'); if (g >= 2) lit++; else if (b.c[i] < 0.007 && b.p[i / 4 * 3 + 1] > 1.5) black++; } assert(lit >= n * 14 * 9 && black === 0, J([k, lit, black])); }
});
test('за горизонтом прячется только то, чего правда не видно', () => {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/folk.js'), 'utf8'), vm.createContext({ window: { KS }, Math })); const { horizon, sunk } = KS.Folk, S = { p: { sea_: 100, map: {} } }, r = new KS.Rng(5); let hid = 0, saw = 0;
  for (let i = 0; i < 6000; i++) { // луч от глаза к верхушке пересекает шар моря — значит, предмет закрыт планетой
    const eye = [0, 100 + r.range(1, 150), 0], a = r.range(0, 3), l = r.range(99, 112), H = r.range(1, 14), q = { p: [Math.sin(a) * l, Math.cos(a) * l, 0] }, top = [Math.sin(a) * (l + H), Math.cos(a) * (l + H), 0], v = V.sub(top, eye), t = Math.max(0, Math.min(1, -V.dot(eye, v) / V.dot(v, v)));
    horizon(S, eye, 100); const gone = V.len(V.mad(eye, v, t)) < 100 - 1e-6; if (sunk(S, q, H)) { hid++; assert(gone, J([a, l, H, eye[1]])); } else if (l >= 100) assert(!gone, 'лишнее: ' + J([a, l, H, eye[1]])); else saw++;
  }
  assert(hid > 1000); horizon(S, [0, 95, 0], 100); assert(!sunk(S, { p: [0, -90, 0] }, 2), 'из-под воды не прячем');
});
test('в Аду нет площадок с дорожками: у каждого места своя земля, пятна сходят на нет', () => {
  const o = world(KS, U.system(U.HELL).bodies[0]), sets = new Map(); for (const T of o.towns) { assert.equal(T.discs.length + T.roads.length + T.paint.length, 0, T.title[0] + ': нарисована площадка или дорожка'); assert(T.soil.length > 5, T.title[0] + ': голая земля'); for (const q of T.soil) assert(q.rx > 0.1 && q.ry > 0.1 && Number.isFinite(q.x + q.z + q.fx + q.fz) && q.kind >= 0 && q.kind < 12, J(q)); sets.set(T.kind, T.soil.length); }
  assert(new Set(o.towns.flatMap(T => T.soil.map(q => q.kind))).size === 12); for (const T of o.towns) assert(Math.max(...T.soil.map(q => q.rx)) < 26);
});
test('Ад: повторяется из seed, места по всему шару, нигде нет пустого края', () => {
  const b = U.system(U.HELL).bodies[0], o = world(KS, b), R = KS.U.worldR(b), f = o => J([o.towns.map(t => [t.title, t.b.map(b => [b.k, b.x, b.z, b.s]), t.play.length]), o.bands.map(q => [q.what, q.c]), o.ways]); assert.equal(f(o), f(world(KS2, KS2.U.system(U.HELL).bodies[0])));
  assert(U.surface(b).order.sites.length >= 20 && o.bands.length > 70 && new Set(o.towns.map(t => t.kind)).size >= 12); assert(U.surface(b).brushes.length <= U.MAX_BRUSH); assert.equal(D.encode(b, D.baseline(b)), null);
  const near = P => { let worst = 0; for (let i = 0; i < 1500; i++) { const y = 1 - (i + 0.5) / 750, a = i * 2.39996, m = Math.sqrt(1 - y * y), d = V.norm([Math.cos(a) * m, y, Math.sin(a) * m]); let q = 9; for (const p of P) q = Math.min(q, V.dist(p, d)); worst = Math.max(worst, q * R); } return worst; }, things = [], folk = o.bands.map(q => q.c); for (const T of o.towns) { folk.push(T.c); for (const q of T.b) things.push(T.at(q.x, q.z)); } for (const c of o.wild.cells) for (const q of c.L) things.push(q.d);
  const a = near(things), c = near(folk); console.log('      дальше всего до постройки ' + a.toFixed(0) + ', до обитателей ' + c.toFixed(0)); assert(a < 22 && c < 60, J([a, c]));
  const s = U.clouds(b, b, U.surface(b)); assert(s.cover >= 0.85 && s.cover < 1, 'сера не закрывает небо'); assert(s.tint[0] > s.tint[1] && s.tint[1] > s.tint[2] * 1.5, 'тучи не серные');
});
test('в Аду трещины не лезут в города и не идут прямыми лучами', () => {
  const b = U.system(U.HELL).bodies[0], o = world(KS, b), R = KS.U.worldR(b), L = U.surface(b).order.sites; assert(o.ways.length > 60); let bent = 0, long = 0; for (const [P] of o.ways) { for (const p of P) assert(!L.some(t => V.dist(t.dir, p) * R < t.T + 1.4)); if (P.length < 9) continue; long++; let len = 0; for (let i = 1; i < P.length; i++) len += V.dist(P[i], P[i - 1]); if (len > 1.05 * V.dist(P[0], P[P.length - 1])) bent++; } assert(bent > long * 0.8, 'прямые трещины: ' + (long - bent) + ' из ' + long);
});
test('две минуты в Аду: сцены идут без сбоев, никто не стоит в стене, буферов хватает', () => twoMinutes(U.system(U.HELL).bodies.slice(0, 1)));
group = 'war';
const WAR = () => U.system(U.WAR).bodies[0];
test('Безмолвие: повторяется из seed, места и железо по всему шару', () => {
  const b = WAR(), o = world(KS, b), R = U.worldR(b), f = o => J([o.towns.map(t => [t.title, t.b.map(b => [b.k, b.x, b.z, b.s, b.tint]), t.play.length]), o.bands.map(q => [q.what, q.c]), o.wild.cells.map(c => c.L.length), o.hot]); assert.equal(f(o), f(world(KS2, KS2.U.system(U.WAR).bodies[0]))); assert.equal(D.encode(b, D.baseline(b)), null); assert(KS.Relics.svg(5).startsWith('<svg'));
  assert(U.surface(b).order.sites.length === 22 && new Set(o.towns.map(t => t.kind)).size === 15 && U.surface(b).brushes.length <= U.MAX_BRUSH); assert(o.towns.every(t => t.title[0] && t.title[1]));
  const things = []; for (const T of o.towns) for (const q of T.b) things.push(T.at(q.x, q.z)); for (const c of o.wild.cells) for (const q of c.L) things.push(q.d); let worst = 0; for (let i = 0; i < 1500; i++) { const y = 1 - (i + 0.5) / 750, a = i * 2.39996, m = Math.sqrt(1 - y * y), d = V.norm([Math.cos(a) * m, y, Math.sin(a) * m]); if (o.pits.some(p => V.dist(p.d, d) < p.r * 1.12)) continue; /* в воронках ничего не осталось */ let q = 9; for (const p of things) q = Math.min(q, V.dist(p, d)); worst = Math.max(worst, q * R); } console.log('      вещей ' + things.length + ', дальше всего до ближайшей ' + worst.toFixed(0)); assert(worst < 24, 'пустой край: ' + worst);
});
test('на Безмолвии нет выживших: только пять видов мутантов, и их немного', () => {
  const b = WAR(), o = world(KS, b), names = KS.Orders.CAST[5].map(w => w.name); assert(!U.nation(b) && !b.life); assert.equal(names.length, 5); assert.equal(o.ways.length + KS.Waste.sky(o).length, 0); const seen = { man: 0, light: 0, line: 0, glow: 0, puff: 0, acts: new Set(), shapes: new Set(), at: [] }, E = stage(5, seen), who = new Set(), all = new Set(); for (let t = 0; t < 40; t += 2.1) { E.t = t; seen.at = []; o.act(E, t); for (const [a] of seen.at) { who.add(a.name); all.add(a); } } assert(J([...who].sort()) === J([...names].sort()), J([...who])); assert.equal(seen.light, 0); console.log('      мутантов на всю планету ' + all.size); assert(all.size > 150 && all.size < 700);
  assert.equal(KS.Orders.PEOPLE[5], 'здесь не осталось никого');
});
test('земля и постройки Безмолвия свои: четырнадцать новых рисунков, ни площадок, ни дорожек, ни чужих моделей', () => {
  const o = world(KS, WAR()), { TOWERS, build } = KS.Relics, kinds = new Set(), used = new Set(), key = (k, i) => { const b = build(TOWERS, k, i, 1); return b.p.length + ':' + b.p.slice(0, 90).map(v => v.toFixed(2)).join(); };
  for (const T of o.towns) { assert.equal(T.discs.length + T.roads.length + T.paint.length, 0, T.title[0]); assert(T.soil.length > 5, T.title[0] + ': голая земля'); for (const q of T.soil) { assert(q.rx > 0.1 && q.ry > 0.1 && q.rx < 32 && Number.isFinite(q.x + q.z + q.fx + q.fz) && q.kind >= 0 && q.kind < 14, J(q)); kinds.add(q.kind); } for (const q of T.b) used.add(q.k); } for (const k of o.wildKinds) used.add(k); assert.equal(kinds.size, 14, J([...kinds]));
  for (const k of used) assert(k[0] === 'w', 'чужая модель ' + k); const others = new Set(Object.keys(TOWERS).filter(k => k[0] !== 'w').map(k => key(k, 'gyrkhwm'.indexOf(k[0])))); for (const k of used) assert(!others.has(key(k, 5)), k + ' взят с другой планеты'); const idle = Object.keys(TOWERS).filter(k => k[0] === 'w' && !used.has(k) && k !== 'wdeck'); assert.deepEqual(idle, [], 'модели нигде не стоят'); console.log('      моделей в деле ' + used.size);
});
test('на Безмолвии руины не проходят друг сквозь друга, сценкам ничего не мешает', () => {
  const hit = (p, q, g) => { for (const a of [p, q]) for (const [u, v] of [[-a.fz, a.fx], [a.fx, a.fz]]) { const e = b => Math.abs(-b.fz * u + b.fx * v) * b.w / 2 + Math.abs(b.fx * u + b.fz * v) * b.d / 2; if (Math.abs((p.x - q.x) * u + (p.z - q.z) * v) > e(p) + e(q) - g) return false; } return true; }, OK = /wdeck2|wrails|wbomber.*wjet|wjet.*wbomber/, bad = []; // пролёт стоит на опоре, вагоны лежат на рельсах, у бомбардировщика обломано крыло
  for (const T of world(KS, WAR()).towns) for (let i = 0; i < T.b.length; i++) for (let j = i + 1; j < T.b.length; j++) { const p = T.b[i], q = T.b[j], n = p.k + ' × ' + q.k; if (!p.lift && !q.lift && !OK.test(n) && hit(p, q, 0.25)) bad.push(T.title[0] + ': ' + n); } assert.deepEqual(bad, []);
});
test('эпицентр сухой, радиация у воронок сильная, а у дороги и на высоте слабая', () => {
  const b = WAR(), s = U.surface(b), o = world(KS, b), W = KS.Waste; for (const t of s.order.sites.filter(t => t.kind === 'zero')) { const c = s.brushes.find(q => q.hot && V.dist(q.dir, t.dir) < 1e-6), l = s.brushes.find(q => !q.hot && V.dist(q.dir, t.dir) < 1e-6); assert(l.str - 0.75 * c.str > s.sea + 0.02, 'дно под водой'); assert(W.rad(o, t.dir, 1) > 0.9); assert(W.rad(o, t.dir, 40) < 0.05); } assert(s.brushes.filter(q => q.hot).length >= 12); const road = o.towns.find(t => t.kind === 'road'); assert(W.rad(o, road.at(0, 13), 1) < 0.2); for (let i = 0; i < 400; i++) { const v = W.rad(o, V.norm([Math.sin(i), Math.cos(i * 1.7), Math.sin(i * 2.3)]), 1); assert(v >= 0 && v <= 1.0001); }
});
test('две минуты на Безмолвии: сцены идут без сбоев, никто не стоит в стене, буферов хватает', () => twoMinutes([WAR()]));
group = 'saga';
const TALE = () => U.system(U.BOOK).bodies[0];
let story = null; const book = () => story || (story = world(KS, TALE()));
test('Лукоречье: повторяется из seed, двадцать семь разных мест, и стоят они там, где на карте', () => {
  const b = TALE(), o = book(), A = KS.Atlas, f = o => J([o.towns.map(t => [t.title, t.b.map(b => [b.k, b.x, b.z, b.s]), t.play.length]), o.bands.map(q => [q.what, q.c]), o.wild.cells.map(c => c.L.length)]); assert.equal(f(o), f(world(KS2, KS2.U.system(U.BOOK).bodies[0]))); assert.equal(D.encode(b, D.baseline(b)), null); assert(KS.Relics.svg(6).startsWith('<svg'));
  const own = o.towns.filter(t => t.kind !== 'haven'); assert.equal(own.length, 27); assert.equal(new Set(own.map(t => t.kind)).size, 27); assert(o.towns.every(t => t.title[0] && t.title[1])); assert(U.surface(b).brushes.length <= U.MAX_BRUSH); for (const [kind, , x, y] of A.SITES) assert(own.some(t => t.kind === kind && V.dist(t.c, A.dir(x, y)) < 1e-6), kind + ' не на своём месте');
  for (const t of o.towns) if (t.kind === 'haven') assert(A.realm(t.c, 'dark') < 0.06, 'гавань за Мглой'); assert(o.wild.cells.reduce((n, c) => n + c.L.length, 0) > 700);
});
test('земля и постройки Лукоречья свои: пятнадцать рисунков, ни площадок, ни дорожек в никуда, ни чужих моделей', () => {
  const o = book(), { TOWERS, WORKS, build } = KS.Relics, kinds = new Set(), used = new Set(), key = (k, i) => { const b = build(TOWERS, k, i, 1); return b.p.length + ':' + b.p.slice(0, 90).map(v => v.toFixed(2)).join(); };
  for (const T of o.towns) { assert.equal(T.discs.length + T.roads.length + T.paint.length, 0, T.title[0]); for (const q of T.soil) { assert(q.rx > 0.1 && q.ry > 0.1 && q.rx < 32 && Number.isFinite(q.x + q.z + q.fx + q.fz) && q.kind >= 0 && q.kind < 15, J(q)); kinds.add(q.kind); } for (const q of T.b) used.add(q.k); } for (const c of o.wild.cells) for (const q of c.L) if (q.k) used.add(q.k); else kinds.add(q.kind); assert(kinds.size >= 13, J([...kinds]));
  for (const k of used) assert(k[0] === 'm' && (TOWERS[k] || WORKS[k]), 'чужая модель ' + k); const others = new Set(Object.keys(TOWERS).filter(k => k[0] !== 'm').map(k => key(k, 'gyrkhw'.indexOf(k[0])))); for (const k of used) if (TOWERS[k]) assert(!others.has(key(k, 6)), k + ' взят с другой планеты'); const idle = Object.keys(TOWERS).filter(k => k[0] === 'm' && !used.has(k)); assert.deepEqual(idle, [], 'модели нигде не стоят'); console.log('      моделей в деле ' + used.size + ', рисунков ' + kinds.size);
});
// Сколько столбиков 0,1 одной постройки попало внутрь другой: по настоящим формам, а не по коробкам
const crossing = o => {
  const W = o.solid, out = []; for (const T of o.towns) { const L = T.b.map(b => ({ b, s: W.book.get(b.k) })).filter(q => q.s && q.s.r), put = q => { if (q.t) return q.t; const D = T.at(q.b.x, q.b.z); return q.t = new KS.Solid.Thing(q.s).set(V.mul(D, q.b.sea !== undefined ? o.R + q.b.sea : o.env.ground(D)), T.vec(q.b.fx, q.b.fz, D), D, q.b.s); };
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { let p = L[i], q = L[j]; if (Math.hypot(p.b.x - q.b.x, p.b.z - q.b.z) > p.s.r * p.b.s + q.s.r * q.b.s) continue; if (p.s.X * p.s.Z > q.s.X * q.s.Z) [p, q] = [q, p]; const A = put(p), B = put(q), a = p.s; let n = 0;
      for (let c = 0; c < a.X * a.Z; c++) for (let e = a.at[c]; e < a.at[c + 1]; e++) for (let y = Math.max(a.lo[e], -0.1) + 0.05; y < a.hi[e] - 0.04; y += 0.1) { const l = B.loc(A.out([a.x0 + (c % a.X + 0.5) * a.g, y, a.z0 + (Math.floor(c / a.X) + 0.5) * a.g])), g = q.s.col(l[0], l[2]); if (g >= 0) for (let m = q.s.at[g]; m < q.s.at[g + 1]; m++) if (l[1] > q.s.lo[m] + 0.05 && l[1] < q.s.hi[m] - 0.05) { n++; break; } }
      if (n > 3) out.push([T.title[0], [p.b.k, q.b.k].sort().join(' × '), n]); } } return out; };
test('дома особых миров не проходят друг сквозь друга, сценкам ничего не мешает', () => {
  const OK = /ywall × ywall|htower × hw(all|gate)|hwall × hwall|hcrust × h(crust|spike)|hspike × hspike|wcar × wdeck2|wrails × w(rails|tankc)|mdwall × m(gorge|lock)|mpal × mpalw|mcrane × mquay/, bad = new Set(); // звенья одной стены, плиты корки на лаве, плотина в утёсе; кран на причале; машина проломила эстакаду, вагон сошёл с рельсов
  for (const b of [...U.system(U.FOUR).bodies, U.system(U.HELL).bodies[0], WAR()]) for (const [t, n, v] of crossing(world(KS, b))) if (!OK.test(n)) bad.add(t + ': ' + n + ' ' + v); for (const [t, n, v] of crossing(book())) if (!OK.test(n)) bad.add(t + ': ' + n + ' ' + v); assert.deepEqual([...bad], []);
});
test('леса Лукоречья растут по своим странам: берёзы в берёзовом краю, вершины голые, в воде и на дорогах пусто', () => {
  const G = KS.Greenwood, A = KS.Atlas, R = land(KS).R, o = book(), seed = TALE().seed; let all = 0; const top = A.RANGES.map(([L, w]) => [A.cut(L), A.chord(w * 1.5) * 0.3]); G.KINDS.forEach((f, k) => { if (!f.make) return; for (const low of [false, true]) for (const a of G.mesh(f.make, low).attrs()) assert(a[2].every(isFinite), f.make); let n = 0; for (let i = 0; i < f.n; i++) { const y = 1 - (i + 0.5) * 2 / f.n, a = (Math.imul(i, 2654435769 | 0) >>> 0) * 6.2831853 / 4294967296, q = Math.sqrt(Math.max(0, 1 - y * y)), h = KS.hv(i, (seed & 0xffff) + k * 911), q7 = 7 / Math.sqrt(f.n), d = V.norm([Math.cos(a) * q + (h[0] - 0.5) * q7, y + (h[1] - 0.5) * q7, Math.sin(a) * q + (h[2] - 0.5) * q7]); if (land(KS).height(d) < 0.1 || !f.where(d, h) || o.bare(d, 0)) continue; n++; if (f.make === 'birch') assert(A.realm(d, 'birch') > 0.35, 'берёза в чужом краю'); if (f.make === 'dead') assert(A.realm(d, 'dark') > 0.3); if (/oak|fir/.test(f.make)) assert(!top.some(([L, w]) => L.some(([a, b]) => { const e = V.sub(b, a), t = Math.max(0, Math.min(1, V.dot(V.sub(d, a), e) / V.dot(e, e))); return V.dist(d, V.norm(V.mad(a, e, t))) < w; })), f.make + ' на снежной вершине'); } assert(n > 60 && n < 3500, f.make + ': ' + n); all += n; }); console.log('      деревьев и кустов ' + all); assert(all < 9000);
});
test('две минуты в Лукоречье: сцены идут без сбоев, никто не стоит в стене, буферов хватает', () => twoMinutes([TALE()]));
group = 'roads';
// Придуманный рельеф с настоящими морями: сеть дорог, мостов и портов считается на нём так же, как в игре на карте высот
const isles = {}, isle = (k, K = KS) => { if (K === KS && isles[k]) return isles[k]; const b = k < 4 ? K.U.system(U.FOUR).bodies[k] : K.U.system(k === 4 ? U.HELL : k === 5 ? U.WAR : U.BOOK).bodies[0], srf = K.U.surface(b), R = K.U.worldR(b), sin = Math.sin, h = k === 6 ? land(K).height : ([x, y, z]) => { let v = 3.4 * Math.tanh(1.5 * (2.6 * sin(2.3 * x + 1.2 * sin(1.9 * y + k * 1.7 + 1)) + 2.4 * sin(2.7 * z - 1.3 * sin(2.1 * x + 1) + 1) + 0.5 * sin(7 * y + 4 * z) - 0.2)); for (const t of srf.order.sites) { const l = V.dist(t.dir, [x, y, z]) * R - t.T; if (l < 11) { const q = Math.max(0, Math.min(1, (l - 5) / 6)); v = 1 + (v - 1) * q * q * (3 - 2 * q); } } return v; };
  const o = new K.Orders.Order(b, srf, { R, ground: d => R + h(d), height: h, sea: () => k !== 5 ? R : 0, keep: [] }); while (o.step()); if (K === KS) isles[k] = o; return o; }, ALL = [0, 1, 2, 3, 4, 5, 6];
test('до каждого места особых планет от столицы можно дойти по дороге, и сеть повторяется из seed', () => {
  for (const k of ALL) { const o = isle(k), N = o.net, near = new Map(N.strokes.map(s => [s, new Set()])), at = new Map(), tie = (s, t) => { near.get(s).add(t); near.get(t).add(s); }; for (const s of N.strokes) { for (const f of ['head', 'tail']) if (s[f]) tie(s, s[f][0]); for (const g of [s.g0, s.g1]) if (g) { if (!at.has(g.t)) at.set(g.t, []); at.get(g.t).push(s); } } for (const L of at.values()) for (const s of L) if (s !== L[0]) tie(L[0], s);
    const seen = new Set(at.get(o.towns[0])), Q = [...seen]; while (Q.length) for (const s of near.get(Q.pop())) if (!seen.has(s)) { seen.add(s); Q.push(s); } const lost = o.towns.filter(t => !(at.get(t) || N.strokes.filter(s => s.p.some(d => V.dist(d, t.c) * o.R < t.T * 0.5))).some(s => seen.has(s))) /* через поле боя дорога проходит насквозь */.map(t => t.title[0]); assert.deepEqual(lost, [], o.b.name + ': без дороги');
    assert(o.towns.length >= [6, 6, 6, 6, 24, 22, 27][k]); assert.equal(seen.size, N.strokes.length, o.b.name + ': дорога в никуда'); for (const s of N.strokes) assert(s.g0 || s.head, 'ветка ни от чего') || assert(s.g1 || s.tail, 'ветка ни к чему'); }
  const f = o => J([o.net.strokes.map(s => s.p.map(d => d.map(v => +v.toFixed(9)))), o.net.ports.map(t => t.c), o.net.rings.map(r => r.len)]); for (const k of [1, 5, 6]) assert.equal(f(isle(k)), f(isle(k, KS2)));
});
test('дороги не идут сквозь постройки: ни у въезда, ни мимо чужого двора', () => {
  const bad = new Set(); let n = 0; for (const k of ALL) { const o = isle(k), N = o.net, R = o.R; for (const r of N.rings) r.d.forEach((d, i) => { for (const T of o.towns) { if (V.dist(d, T.c) * R > T.T + 8) continue; const [px, pz] = T.loc(d); for (const q of T.b) { if (q.soft || q.w < 0.3 || q.lift || ['hwgate', 'mhgate', 'mpal', 'mclock', 'mabyss', 'mwalk', 'mgang'].includes(q.k)) continue; /* в ворота входят, по мосту и мосткам ходят */ n++; const x = Math.abs((px - q.x) * q.fz - (pz - q.z) * q.fx), z = Math.abs((px - q.x) * q.fx + (pz - q.z) * q.fz); if (q.round ? x * x + z * z > q.w * q.w / 4 * 0.9 : x > q.w / 2 || z > q.d / 2) continue; if (q.k === 'wramp') { if (x > 1.35) continue; const up = (z * ((px - q.x) * q.fx + (pz - q.z) * q.fz > 0 ? 1 : -1) + 3.1) * 0.403; assert(r.y[i] - o.env.ground(d) > up - 0.12, 'идут сквозь въезд на эстакаду: ' + J([up, r.y[i] - o.env.ground(d)])); continue; } bad.add(T.title[0] + ': ' + q.k + ' ' + px.toFixed(1) + ' ' + pz.toFixed(1)); } } }); }
  assert(n > 5000); assert.deepEqual([...bad], []);
});
test('мосты выше воды и лавы, над ходом судов ещё выше; порты у берега, суда на глубине и порознь', () => {
  for (const k of ALL) { const o = isle(k), N = o.net, sea = N.sea, g = d => o.env.ground(d); if (!sea) { assert.equal(N.ports.length, 0); continue; } let wet = 0, high = 0;
    for (const q of N.spans) for (let i = 0; i <= 8; i++) { const P = V.lerp(q.A, q.B, i / 8), d = V.norm(P); assert(V.len(P) > g(d) - 0.2, o.b.name + ': мост в земле'); if (g(d) > sea - 0.1) continue; wet++; assert(V.len(P) > sea + 0.3, o.b.name + ': мост у самой воды'); if (N.lane(d, 1.5)) { high++; assert(V.len(P) > sea + N.look.sail - 1.2, o.b.name + ': судно не пройдёт под мостом, ' + (V.len(P) - sea).toFixed(1)); } } assert(wet > 20);
    for (const s of N.strokes) for (const d of s.p) if (g(d) < sea - 0.05) assert(N.deck(d) > sea + 0.2, o.b.name + ': дорога уходит в воду');
    assert(N.ports.length >= 2 && N.lines.length >= 1, o.b.name + ': нет портов'); for (const t of N.ports) { assert(g(t.at(0, 3)) > sea && g(t.at(0, t.quay - 2)) < sea - 0.5, 'порт не у берега'); assert(t.b.some(b => b.k.endsWith('dock')) && t.title[0]); for (const q of N.spans) for (let i = 0; i <= 4; i++) { const [x, z] = t.loc(V.norm(V.lerp(q.A, q.B, i / 4))); assert(Math.abs(x) > 9 || z > 1.5 || z < -9, o.b.name + ': мост над причалом ' + x.toFixed(1) + ' ' + z.toFixed(1)); }
      const M = KS.Relics.WORKS['gyrkhwm'[k] + 'portal']; for (const q of N.piers) { if (!q.end || q.q.n < 3 || V.dist(q.d, t.c) * o.R > t.T + 8) continue; const [x, z] = t.loc(q.d), e = t.loc(V.norm(V.mad(q.d, q.F, 1 / o.R))), l = Math.hypot(e[0] - x, e[1] - z), P = { d: [x, z], f: [(e[0] - x) / l, (e[1] - z) / l], w: M.w, l: M.d }; for (const b of t.b) if (/light$|store$/.test(b.k)) assert(!KS.Traffic.hit(P, { d: [b.x, b.z], f: [b.fx, b.fz], w: b.w, l: b.d }), o.b.name + ': ворота моста задевают ' + b.k); } }
    for (const l of N.lines) { let stop = 0; for (let t = 0; t < l.T; t += l.T / 90) { const L = Array.from({ length: l.n }, (_, i) => l.pose(i, t, 2.2)); for (const q of L) { for (const e of [q.a.d, q.d, q.b.d]) assert(g(e) < sea - 0.25, o.b.name + ': судно на мели'); if (q.stop) stop++; } for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) assert(V.dist(L[i].d, L[j].d) * o.R > 5, 'суда столкнулись'); } assert(stop > 0, 'суда нигде не стоят'); const W = o.wild ? o.wild.cells.flatMap(c => c.L).filter(q => q.k) : []; for (let i = 0; i < l.d.length; i += 2) { const d = l.d[i]; assert(o.bare(d, 0.6), o.b.name + ': на пути судна вырастет камень'); for (const q of W) assert(V.dist(q.d, d) * o.R > q.rad + 1, o.b.name + ': судно идёт сквозь ' + q.k); } } console.log('      ' + o.b.name + ': мостов над водой ' + wet + ', высоких ' + high + ', портов ' + N.ports.length); }
});
test('обозы держатся дороги, не проваливаются и расходятся со встречными', () => {
  for (const k of ALL) { const o = isle(k), N = o.net, R = o.R; N.act({ eye: [0, 0, 0], see: () => 0 }, 0); assert(N.troops.length >= 4, o.b.name + ': дороги пустые'); let least = 9, all = 0, air = 0;
    for (const r of N.rings) { if (r.len < 26) continue; r.d.forEach((d, i) => { const g = o.env.ground(d); const up = r.y[i] - Math.max(g, N.level(d)); all++; assert(r.y[i] > g - 0.02 && up > -0.05 && up < 1.4, 'обоз под землёй или в воздухе: ' + up); if (up > 0.3) air++; const j = (i + 1) % r.d.length; assert(Math.abs(r.y[j] - r.y[i]) < V.dist(d, r.d[j]) * R * 1.1 + 0.25, o.b.name + ': ступенька на дороге ' + (r.y[j] - r.y[i]).toFixed(2)); assert(N.find(d, N.w / 2 + 0.9) || N.cross.some(c => V.dist(c.d, d) * R < 4) /* на развилке полотно шире */ || o.towns.some(t => V.dist(t.c, d) * R < t.T + 0.5), 'обоз сошёл с дороги'); }); }
    for (let t = 0; t < 400; t += 23) { const P = N.troops.map(g => Array.from({ length: Math.ceil((g.q.len || 4) / 0.8) }, (_, i) => N.on(g.ring, g.s + t * g.v - i * 0.8)[0])); for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { if (V.dist(P[i][0], P[j][0]) * R > 14) continue; for (const a of P[i]) for (const b of P[j]) least = Math.min(least, V.dist(a, b) * R); } } assert(least > 0.7, o.b.name + ': обозы сталкиваются, ' + least.toFixed(2)); assert(air < all * 0.003, o.b.name + ': обозы идут по воздуху, ' + air + ' из ' + all);
    if (o.wild) { const M = KS.Relics.TOWERS, D = N.rings.flatMap(r => r.d); for (const q of o.wild.cells.flatMap(c => c.L)) { if (!q.k || !q.solid) continue; const X = V.cross(q.F, q.d), w = M[q.k].w * q.s / 2, l = M[q.k].d * q.s / 2, far = (w + l) / R; for (const d of D) { if (Math.abs(d[0] - q.d[0]) > far || Math.abs(d[1] - q.d[1]) > far || Math.abs(d[2] - q.d[2]) > far) continue; const u = V.sub(d, q.d); assert(Math.abs(V.dot(u, X)) * R > w + 0.1 || Math.abs(V.dot(u, q.F)) * R > l + 0.1, o.b.name + ': дорога идёт сквозь ' + q.k); } } } }
});
const paved = {}, floor = k => { if (paved[k]) return paved[k]; const g = KS.Paving.pave(isle(k).net); for (;;) { const r = g.next(); if (r.done) return paved[k] = r.value; } };
test('полотно дорог одно: кромка на развилках общая, плитка подогнана к мостам, на въездах нет ступенек', () => {
  const { STEP, SILL, DECK, PIER, union } = KS.Paving; assert(Math.abs(union(1, 1, 0) - 1) < 1e-9 && union(0.5, 0.5, 1.3) < 0.3 && Math.abs(union(-1, 5, 1.3) + 1) < 1e-9);
  for (const k of ALL) { const o = isle(k), N = o.net, R = o.R, g = d => o.env.ground(d), F = floor(k), part = v => Math.abs(v / STEP[k] - Math.round(v / STEP[k])); let seams = 0, forks = 0, steep = 0, joints = 0, exact = 0;
    for (const q of F.pieces) { const n = q.H.length; assert(q.P.length === n * 3 && q.C.length === n * 4 && q.E.length === n * 4 && n < 65536 && q.I.every(i => i < n), 'сетка'); for (const A of [q.P, q.C, q.E, q.H]) assert(A.every(isFinite), 'дыра в полотне'); }
    for (const q of F.roads) {
      for (let i = 1; i < q.v.length; i++) { const dv = q.v[i] - q.v[i - 1], a = Math.max(g(q.d[i - 1]), N.sea, q.H[i - 1]), b = Math.max(g(q.d[i]), N.sea, q.H[i]); assert(dv > -1e-6, 'полотно идёт назад'); if (Math.abs(b - a) > dv * 1.1 + 0.12) steep++; assert(q.Y(q.v[i]) >= q.Y(q.v[i - 1]) - 1e-6, 'плитка идёт назад'); }
      if (!q.s) continue; const at = q.Y, K = q.ends.map((e, i) => e ? at(i ? q.L - q.sill[1] - SILL[k] : q.sill[0] + SILL[k]) : null).filter(v => v !== null); for (const r of q.s.runs) { K.push(at(q.l0 + r.s0), at(q.l0 + r.s1)); if (r.n > 1 && q.sill[0] < q.l0 + r.s0 && q.L - q.sill[1] > q.l0 + r.s1) { seams++; assert(Math.abs(at(q.l0 + r.s1) - at(q.l0 + r.s0) - r.n * 5) < r.n * 0.1, 'на мосту плитка растянута'); } } for (const v of K) { joints++; if (part(v - K[0]) < 1e-3) exact++; }
    }
    assert.equal(steep, 0, o.b.name + ': ступенька на полотне'); assert(exact > joints * 0.85, o.b.name + ': швы плитки мимо стыков, ' + exact + ' из ' + joints); for (const j of F.forks) { forks++; const u = j.u(j.to), w = j.b.mix(j.b.w, u); for (const x of [-1, -0.5, 0, 0.5, 1]) { const p = j.b.at(u, x * w), [a, v] = j.m.local(p, j.vm, 22); let e = Math.abs(a) - j.m.mix(j.m.w, v); if (j.to < Math.min(17.5, j.b.L * 0.4)) assert(a * j.sd > 0 && e > 0, o.b.name + ': порог ветки лежит на чужой дороге'); } }
    assert(forks === N.strokes.reduce((n, s) => n + [s.head, s.tail, s.g0 && s.g0.t.quay !== undefined, s.g1 && s.g1.t.quay !== undefined].filter(Boolean).length, 0), 'развилка без устья'); if (N.spans.length > 20 && k !== 5) assert(seams > 0, o.b.name);
    // перила не перегораживают ветку, но и не пропали; ворота не стоят поперёк развилки
    const { spans, rails } = F.works; assert.equal(spans.length, N.spans.length); assert(rails.reduce((n, q) => n + q.T[2] * 5, 0) > spans.length * 10 * 0.8, o.b.name + ': мосты без перил'); for (const r of rails) for (const z of [-0.45, 0, 0.45]) { const X = V.cross(r.U, r.F), p = V.norm(V.mad(V.mad(r.P, r.F, z * r.T[2] * 5), X, [1.1, 1.12, 1.3, 1.05, 1.13, 1.4][k])), n = F.roads.filter(s => s.d.some((d, i) => V.dist(d, p) * R < s.w[i] - 0.25)); assert(!n.length, o.b.name + ': перила поперёк дороги'); }
    for (const p of N.piers) if (p.end) for (const s of N.strokes) if (s !== p.q.s) for (const d of s.p) assert(V.dist(d, p.d) * R > 3, o.b.name + ': ворота моста на развилке'); assert(PIER[k] > 1); }
  // настилы гладкие: рисунок на них один — у полотна
  for (const [k, c] of [...'gyrkhwm'].entries()) for (const n of k !== 5 ? ['deck', 'dock', 'quay'] : ['deck3']) { const p = KS.Relics.build(KS.Relics.WORKS, c + n, k, 3).p; let top = -9; for (let i = 0; i < p.length; i += 3) if (n.startsWith('deck') || Math.abs(p[i]) < 0.95) top = Math.max(top, p[i + 1]); assert(top <= 1e-6 && (top > -0.05 || !n.startsWith('deck')), c + n + ': на настиле что-то торчит, ' + top); }
});
test('мосты, порты, суда и повозки у каждого мира свои и собраны без дыр', () => { // сани из света парят, бочка висит на крюке — так задумано
  const R = KS.Relics, { check } = require('./parts.js')(KS), OK = { gcart: /ВИСИТ/, hcask: /ВИСИТ/, gwain: /ВИСИТ/, ystore: /ЗАСЛОНЁН quad .*: 13\/20/ /* торцы знака над воротами */ }, bad = [], keys = new Map(); assert(Object.keys(R.WORKS).length > 40); for (const q in R.WORKS) { const k = 'gyrkhwm'.indexOf(q[0]); assert(!R.TOWERS[q] && k >= 0, q); const b = R.build(R.WORKS, q, k, 3); for (const a of b.attrs()) assert(a[2].every(isFinite), q); const id = b.p.length + ':' + b.p.slice(0, 120).map(v => v.toFixed(2)).join(); assert(!keys.has(id), q + ' повторяет ' + keys.get(id)); keys.set(id, q); const mast = q.endsWith('boom') && R.WORKS[q[0] + 'crane'], set = mast ? { [q]: { ...R.WORKS[q], make(...a) { mast.make(...a); R.WORKS[q].make(...a); } } } : R.WORKS; /* стрела стоит на своём кране */ for (const m of check(set, q, k)[1]) if (!(OK[q] && OK[q].test(m))) bad.push(q + m); } assert.deepEqual(bad, []);
});
test('на стрельбищах стрелок, след на земле и мишень на одной прямой; у огненного озера нет гребёнок', () => {
  const on = (m, x, z) => { const l = Math.hypot(m.fx, m.fz); return Math.abs((x - m.x) * m.fz - (z - m.z) * m.fx) / l; }, hell = isle(4), LICK = 9, BLAST = 5, CLAW = 2, RAKE = 8, MELT = 6, CRACK = 1; for (const T of hell.towns.filter(t => t.kind === 'range')) { const M = T.b.filter(b => b.k === 'htarget'), B = T.b.filter(b => b.k === 'hbar'), L = T.soil.filter(q => q.kind === LICK); assert(M.length === 4 && B.length === 4 && L.length === 4); for (const m of M) { assert(L.some(q => on(q, m.x, m.z) < 0.1 && B.some(b => on(q, b.x, b.z) < 0.1)), 'полоса копоти мимо мишени'); assert(T.soil.some(q => q.kind === BLAST && Math.hypot(q.x - m.x, q.z - m.z) < 0.3), 'нет следа под мишенью'); } for (const q of T.soil.filter(q => q.kind === BLAST)) assert(M.some(m => Math.abs(m.x - q.x) < 0.1), 'взрыв в стороне от мишеней'); assert(!T.soil.some(q => q.kind === CLAW || q.kind === RAKE), 'гребёнки под мишенями'); }
  for (const T of hell.towns.filter(t => t.kind === 'lake')) { assert(!T.soil.some(q => q.kind === CLAW || q.kind === RAKE)); const w = T.b.find(b => b.k === 'hspring'), r = T.soil.find(q => q.kind === MELT && q.ex > 0); assert(w && r && on(r, w.x, w.z) < 0.1 && Math.abs(Math.hypot(r.x - w.x, r.z - w.z) - r.ry) < 2.2, 'река начинается не у жерла'); for (const q of T.soil.filter(q => q.kind === CRACK)) assert(q.ex > 0 && q.rx < 4, 'трещины лучами'); }
  for (const T of isle(1).towns.filter(t => t.kind === 'watch')) for (const m of T.b.filter(b => b.k === 'yidol')) assert.equal(T.soil.filter(q => q.kind === 7 && on(q, m.x, m.z) < 0.1).length, 2, 'молнии мимо идола');
});
test('жилы света у светочей обходят места стороной и не обрываются обрубком', () => {
  for (const k of [0, 1, 2, 3]) { const o = isle(k), S = U.surface(o.b).order.sites; assert(o.ways.length > 5); for (const [P, w, sh, f0, f1] of o.ways) { for (const p of P) assert(!S.some(t => V.dist(t.dir, p) * o.R < t.T + 1.4), o.b.name + ': жила под домами'); for (const [q, f] of [[P[0], f0], [P[P.length - 1], f1]]) if (S.some(t => V.dist(t.dir, q) * o.R < t.T + 3.4)) assert(f, 'обрубок'); } }
});
test('хлыст: длина не меняется, конец быстрее всего в миг щелчка, под землю не уходит и бьёт вперёд', () => {
  const { lashAt, SNAP, LASH } = KS.Orders.kit, up = [0, 1, 0], f = [0, 0, 1], P = [0, 100, 0], a = { kind: 0, q: 0.5, size: 1.2, ph: 0 }, L = 2.4, dt = 0.01; KS.Orders.ready(a, 1, P, f, up, {}, 0); let was = null, top = 0, when = 0, body = 9; for (let s = -0.4; s <= LASH + 0.1; s += dt) { const Q = lashAt(a, P, up, f, L, s); assert.equal(Q.length, 19); for (let i = 1; i < 19; i++) { const l = V.dist(Q[i], Q[i - 1]); assert(Math.abs(l - L / 18) < L * 0.004, 'звено тянется: ' + J([s, i, l])); assert(Q[i][1] > 100 - 0.001, 'хлыст под землёй: ' + J([s, i])); } if (was) { const v = V.dist(Q[18], was[18]) / dt; if (v > top) { top = v; when = s; } assert(V.dist(Q[0], was[0]) / dt < 12, 'рука дёрнулась'); } was = Q; if (Math.abs(s - SNAP) < dt / 2) { assert(Q[18][2] - Q[0][2] > L * 0.75, 'щёлкает не впереди'); body = Q[18][1]; } }
  assert(Math.abs(when - SNAP) < 0.13, 'быстрее всего в ' + when.toFixed(2)); const hand = (() => { let m = 0; for (let s = 0; s < SNAP; s += dt) m = Math.max(m, V.dist(lashAt(a, P, up, f, L, s)[0], lashAt(a, P, up, f, L, s + dt)[0]) / dt); return m; })(); assert(top > hand * 4, 'конец не быстрее руки: ' + top.toFixed(1) + ' и ' + hand.toFixed(1)); assert(body > 100.2);
});
// --- твёрдый мир: числа прибора test/clash.js не хуже тех, до которых мы дошли
const meter = w => JSON.parse(require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'clash.js'), w, 'json'], { maxBuffer: 1 << 26 }).toString());
group = 'solid';
test('в яме нет ни земли, ни моря: в адскую дыру спускаются пешком ниже уровня лавы, а рядом с ней земля на месте', () => {
  const b = U.system(U.HELL).bodies[0], o = world(KS, b), W = o.solid, T = o.towns.find(t => t.b.some(q => q.k === 'hpit')); let y = W.floor(T.at(0, 4.7), undefined, true, true), low = y; assert(!W.dug);
  for (let i = 0; i <= 600; i++) { const u = 0.02 + 2.4 * i / 600, a = u * Math.PI * 2, l = 3.97 - u, d = T.at(-Math.sin(a) * l, Math.cos(a) * l), h = W.floor(d, y, true, true); assert(Math.abs(h - y) < 0.16, 'уступ обрывается на ' + u.toFixed(2) + ': ' + (h - y).toFixed(2)); y = h; low = Math.min(low, y); if (u > 0.1) assert(W.dug, 'не яма на ' + u); }
  assert(low < o.env.sea() - 1.5, 'дыра мелкая: ' + low); W.floor(T.at(0, 7), undefined, true, true); assert(!W.dug);
});
test('сквозь постройки не пройти, стен из воздуха нет, на каждую площадку ведёт лестница', () => {
  for (const w of ['v0', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6', 've0', 've1', 've2', 've3']) for (const [name, q] of Object.entries(meter(w))) { console.log('      ' + name + ': насквозь ' + q.насквозь.toFixed(1) + '%, из воздуха ' + q.воздух.toFixed(1) + '%'); assert(q.насквозь < 1, name + ': пройдёшь насквозь ' + q.насквозь); assert(q.воздух < 3, name + ': стена из воздуха ' + q.воздух); assert.deepEqual(q.площадки, [], name); }
});
[['6'], ['4', 'e3'], ['0', '1', '2', 'e2'], ['3', '5', 'e0', 'e1', 'w']].forEach((L, i) => { group = 'crowd' + i; test('жители и звери не входят в стены и друг в друга, ступни не скользят: ' + L.join(', '), () => {
  for (const w of L) for (const [name, q] of Object.entries(meter(w))) { console.log('      ' + name + ': ' + Object.entries(q).map(([k, v]) => k + ' ' + (Number.isInteger(v) ? v : v.toFixed(2))).join(', ')); assert(q.тел > 500, name + ': никого нет'); for (const [k, lim] of [['втеле', 0.6], ['вдоме', 0.5], ['встволе', 0.6], ['безшага', 1.5], ['боком', 9], ['кружит', 3], ...(/^[0-6]$/.test(w) ? [['мимо', 1]] : []), ['скачков', 0.5], ['стопа', 1.5]]) assert(q[k] < lim, name + ', ' + k + ': ' + q[k]); }
}); });
// --- тела: расходятся, уступают, толкаются, стоят в очереди (js/bodies.js)
group = 'meet';
test('встречи: на мосту, в воротах, в роще и в толпе никто никого не проходит насквозь и не застревает', () => {
  const M = meter('m'); assert.equal(Object.keys(M).length, 7); for (const [name, q] of Object.entries(M)) { console.log('      ' + name + ': ' + Object.entries(q).map(([k, v]) => k + ' ' + (Number.isInteger(v) ? v : v.toFixed(2))).join(', ')); assert(q.тел > 1000, name); for (const [k, lim] of [['втеле', 0.3], ['руки', 1], ['встволе', 0.3], ['вдоме', 0.3], ['скачков', 0.5], ['стоял', 9], ['безшага', 1], ['кружит', 3], ['стопа', 1.5]]) assert(q[k] < lim, name + ', ' + k + ': ' + q[k]); }
  assert(M['Бегуны в толпе'].задели > 3, 'с разбега никого не задели');
});
{ const era = e => { const [star, i] = [[1111, 1], [3214, 1], [402, 1], [1221, 0]][e], b = U.system(star).bodies[i], srf = U.surface(b), R = U.worldR(b), civ = new KS.Civ.Civ(srf.nation, srf, { R, height: () => 1.3, sea: () => R, ground: () => R + 1.3, trunks: () => [] }); while (civ.step() || civ.late()); return civ; };
  const live = (civ, t0, s, f) => { const T = civ.towns[0], c = Math.atan2(T.c[2], T.c[0]); for (let i = 0; i < s * 30; i++) { const t = t0 + i / 30, a = c - 0.9 + i / 30 * 0.008; civ.update(1 / 30, t, V.norm([Math.cos(a), 0.28, Math.sin(a)]), T.c, 20); f(T, t, i); } };
  test('очередь в городе: встают в хвост, доходят до прилавка, двое в одно место не встают', () => {
    const civ = era(1); let joined = 0, served = 0; const was = new Map(), long = new Map(); live(civ, 1000, 200, (T, t) => { for (const a of T.agents) { const w = was.get(a), l = a.line; if (l && !w) { joined++; long.set(a, t); } if (!l && w && a.spot === w) served++; if (l) { assert(t - long.get(a) < 90, a.name + ' стоит в очереди слишком долго'); assert(l.line.includes(a) || a.act !== 'queue', 'в очереди его нет'); } was.set(a, l); } for (const s of T.spots) if (s.line) { assert(s.line.length <= 3); assert.equal(new Set(s.line).size, s.line.length); for (const a of s.line) assert(a.line === s && !a.hide, 'ушёл, а место держит'); } });
    console.log('      встали ' + joined + ', дождались ' + served); assert(joined > 3 && served > joined * 0.5, 'очередь не движется: ' + joined + ' и ' + served);
  });
  test('на улице машины не въезжают друг в друга и в жителей, а пешеход не мечется между стоящими', () => {
    const civ = era(3), R = civ.R, still = new Map(); live(civ, 3200, 130, (T, t, i) => { if (i % 6) return; const L = civ.cars.filter(c => V.dist(c.d, T.c) * R < 40); for (const c of L) { const w = c.v < 0.03 ? (still.get(c) || 0) + 0.2 : 0; still.set(c, w); assert(w < 40, c.k + ' стоит уже 40 с'); for (const m of c.box) { if (m.k === 'вожатый') continue; const X = V.norm(V.cross(m.d, m.f)), on = (d, k) => { const p = V.mul(V.sub(d, m.d), R); return Math.abs(V.dot(p, m.f)) < m.l / 2 * k && Math.abs(V.dot(p, X)) < m.w / 2 * k; }; for (const q of L) if (q !== c) for (const o of q.box) assert(!on(o.d, 1), c.k + ' в ' + q.k); for (const a of T.agents) if (!a.hide && !a.ride) assert(!on(T.at(a.x, a.z), 0.8), a.name + ' под колёсами: ' + c.k); } } });
  });
  test('игрок и житель: сквозь него не пройти, а он обходит игрока и не застревает', () => {
    const civ = era(0); let met = 0, near = 9; live(civ, 1000, 60, (T, t, i) => { if (i === 300) { const a = T.agents.find(q => q.path && !q.trip && q.path.length > 1) || T.agents.find(q => !q.hide), d = T.at(a.x + Math.sin(a.h) * 1.2, a.z + Math.cos(a.h) * 1.2); civ.hero = { P: V.mul(d, civ.R + 1.3), F: T.X, v: [0, 0, 0], r: 0.13, h: 0.5 }; } if (i > 330 && civ.hero) { const h = T.loc(V.norm(civ.hero.P)); for (const a of T.agents) if (!a.hide && !a.ride && a.path) { const l = Math.hypot(a.x - h[0], a.z - h[1]); if (l < 1.5) met++; near = Math.min(near, l - a.br - 0.13); } } });
    assert(met > 0, 'никто не прошёл мимо'); assert(near > -0.06, 'прошёл сквозь игрока: ' + near); const T = civ.towns[0], a = T.agents.find(q => !q.hide && !q.ride), d = T.at(a.x, a.z), y = civ.R + 1.3; civ.hero = null; civ.mesh(T); for (const s of [0.02, 0.05, 0.09]) { const p = T.at(a.x + s, a.z), q = civ.bar(p, y, 0.13, 0.5), l = T.loc(q); assert(Math.hypot(l[0] - a.x, l[1] - a.z) > a.br + 0.1, 'игрок вошёл в жителя'); } assert.equal(civ.bar(T.at(a.x + 3, a.z + 40), y, 0.13, 0.5)[0], T.at(a.x + 3, a.z + 40)[0]);
  }); }
test('очереди на особых планетах: каждого обслужили, все подвинулись, никто не прыгает', () => {
  for (const [k, kind, word] of [[0, 'forge', 'протягивает руку кольцу'], [1, 'forge', 'подставляет кольцо'], [2, 'altar', 'окунает'], [4, 'forge', 'отдаёт клинок'], [6, 'fair', 'берёт горячую']]) {
    const o = world(KS, k < 4 ? U.system(U.FOUR).bodies[k] : U.system(k === 4 ? U.HELL : U.BOOK).bodies[0]), T = o.towns.find(q => q.kind === kind), who = new Map(), last = new Map(), no = () => { }; let f = 0, top = 0;
    const E = { k: o.k, t: 0, eye: [0, 0, 0], ref: u => V.anyTangent(u), near: () => true, see: () => 1, dark: () => 1, man(a, P, F, u, st, act) { if (/очеред|кольц|руку|духом|снова|озер|пьян|захлёб|клин|кузнеца|лепёш|добавк/.test(act)) { const w = last.get(a); if (w && w[1] === f - 1) top = Math.max(top, V.dist(w[0], P) * 20); last.set(a, [P.slice(), f]); if (act.includes(word) || k === 2 && act.includes('захлёб')) who.set(a, 1); } a.act = act; a.st = st || {}; return o.man(a, P, F, u, a.st, E.t); }, ...Object.fromEntries('wake light line glow puddle puff prop aura wave chain burn shine'.split(' ').map(n => [n, no])) };
    E.eye = V.mul(T.c, o.R + 5); for (; f < 20 * 130; f++) { E.t = 500 + f / 20; o.crowd.begin(E.t, E.eye, null); for (const c of T.play) c.f(E, E.t); } console.log('      ' + o.b.name + ', ' + kind + ': обслужили ' + who.size + ', быстрее всего ' + top.toFixed(2)); assert(who.size >= 5, o.b.name + ': обслужили ' + who.size); assert(top < 3.2, o.b.name + ': прыжок ' + top); }
});

// --- разум: житель сам решает, пьесы идут по-разному, соседи отзываются (js/mind.js, js/tales.js, js/duty.js)
const PLAYS = [[0, 'citadel', 'дозор'], [1, 'forge', 'кольцо'], [2, 'bones', 'кость'], [3, 'graves', 'строй мёртвых'], [4, 'pots', 'пёс на цепи'], [5, 'dump', 'отбросы'], [6, 'inn', 'караван']];
// прожить место: E считает, что камера рядом; f(o, T, t) — раз в шаг
const steady = L => { const n = Math.floor(L.length / 10), m = Array.from({ length: 10 }, (_, i) => L.slice(i * n, i * n + n).reduce((a, b) => a + b, 0) / n).sort((a, b) => a - b); return (m[4] + m[5]) / 2; }; // средняя цена кадра; медиана по десяти отрезкам, чтобы чужая нагрузка на компьютер не портила замер
const dwell = (k, kind, secs, f) => {
  const o = world(KS, k < 4 ? U.system(U.FOUR).bodies[k] : U.system([U.HELL, U.WAR, U.BOOK][k - 4]).bodies[0]), T = o.towns.find(q => q.kind === kind), no = () => { }, ok = P => assert(P.every(isFinite), 'не число'), L = [];
  const E = { k, t: 0, eye: V.mul(T.c, o.R + 9), ref: u => V.anyTangent(u), near: t => t === T, see: P => V.dist(P, E.eye) < 60 ? 1 : 0, dark: () => 1, man(a, P, F, u, st, act) { a.act = act; a.st = st || {}; P = o.man(a, P, F, u, a.st, E.t); ok(P); return P; }, prop(n, P) { ok(P); }, ...Object.fromEntries('wake light line glow puddle puff aura wave chain fog'.split(' ').map(n => [n, no])) };
  for (let i = 0; i < secs * 20; i++) { E.t = 100 + i / 20; const m = o.mind.ms; o.act(E, E.t); if (i > 100) L.push(o.mind.ms - m); if (f) f(o, T, E.t, E); } const mean = steady(L); L.sort((a, b) => a - b); return { o, T, mean, p99: L[Math.floor(L.length * 0.99)] };
};
for (const part of [0, 1]) { group = 'mind' + part;
  PLAYS.forEach(([k, kind, name], n) => { if (n % 2 !== part) return; test('пьеса «' + name + '»: доходит до конца, второй раз идёт иначе, никто не застревает', () => {
    const runs = [[]], acts = new Set(), was = new Map(); let q = null, times = 0; const secs = k === 6 ? 330 : 260, r = dwell(k, kind, secs, (o, T, t) => { q = q || o.mind.tales.get(T).find(e => e.name === name); if (q.times !== times) { times = q.times; runs.push([]); } q.L.forEach((s, i) => { if (!s.hide && was.get(s) !== s.act) { was.set(s, s.act); acts.add(s.act); runs[times].push(i + ' ' + s.act + ' ' + s.x.toFixed(1) + ' ' + s.z.toFixed(1)); } }); });
    console.log('      сыграна ' + times + ' раз, дел ' + acts.size + ', решения ' + r.mean.toFixed(3) + ' мс, 99% кадров до ' + r.p99.toFixed(2) + ', застревали ' + r.o.mind.stuck); assert(times >= 1, 'не доиграна'); assert(acts.size >= 6); assert(r.mean < 0.5, 'долго решают: ' + r.mean); assert(r.o.mind.lost < 6, 'бросили дорогу: ' + r.o.mind.lost);
    for (let i = 0; i + 2 < runs.length; i++) for (let j = i + 1; j + 1 < runs.length; j++) assert.notEqual(runs[i].join(), runs[j].join(), 'повторилась в точности'); // кто, что и где
  }); });
}
group = 'mind0';
test('упавший ящик: отзываются двое-трое ближайших, остальные разве что оглянутся', () => {
  let told = 0, sum = 0; const hit = [], r = dwell(0, 'citadel', 120, (o, T, t) => { const M = o.mind; if (told < 5 && t > 110 + told * 20) { const a = M.seen.find(q => M.roam(q) && M.calm(q) && M.seen.filter(p => p !== q && V.dist(p.P, q.P) < 5 && M.calm(p)).length > 3); if (a) { M.news.length = 0; M.tell('грохот', a.P, a); hit.push([t, M.news[0]]); told++; } } });
  for (const [, q] of hit) { assert(q.heard >= 2 && q.heard <= 3, 'отозвались ' + q.heard); sum += q.heard; } console.log('      ящиков ' + hit.length + ', отозвались ' + sum); assert(hit.length >= 3, 'некому ронять'); assert(r.o.mind.count['отклик: грохот'] >= sum);
});
group = 'mind1';
test('дерево решений: берут верхнюю подходящую ступень, опасность прерывает нужду, а не наоборот', () => {
  const M = KS.Mind, T = [['опасность', q => q.bear, () => 'бежит'], ['нужда', q => q.hungry, () => 'ест'], ['отдых', () => true, () => 'гуляет']]; assert.equal(M.choose(T, { bear: 1, hungry: 1 }), 'бежит'); assert.equal(M.choose(T, { hungry: 1 }), 'ест'); assert.equal(M.choose(T, {}), 'гуляет');
  let log = ''; const j = M.play((function* () { log += 'а'; yield 1; log += 'б'; const v = yield t => t > 5 ? 'в' : undefined; log += v; yield [0.5, 1]; log += 'г'; })()); for (let t = 0; t < 8; t += 0.1) M.go(j, t); assert.equal(log, 'абвг'); assert(j.over); assert(M.RANK.опасность < M.RANK.нужда && M.RANK.нужда < M.RANK.отдых);
  let done = false; dwell(6, 'citadel', 60, (o, T, t) => { const M = o.mind; if (done || t < 110) return; const a = M.seen.find(q => M.roam(q) && M.calm(q)); if (!a) return; done = true; const s = M.take(a, M.constructor && KS.Mind.RANK.отдых, function* (s) { yield s.play('look', 30, 'глазеет'); }); assert(M.urge(a, KS.Mind.RANK.опасность, s => M.flee(s, a.P)), 'опасность не прервала отдых'); assert.equal(M.urge(a, KS.Mind.RANK.отдых, s => M.flee(s, a.P)), null, 'отдых прервал бегство'); assert.equal(a.soul, s); }); assert(done);
});
['вождь и общая куча', 'староста и стража на стене', 'мэр, смены и фонарщики', 'мэр и прохожие'].forEach((name, e) => { group = 'mind' + e % 2; test('эпоха: ' + name, () => {
  const [star, i] = [[1111, 1], [3214, 1], [402, 1], [1221, 0]][e], b = U.system(star).bodies[i], srf = U.surface(b), R = U.worldR(b), civ = new KS.Civ.Civ(srf.nation, srf, { R, height: () => 1.3, sea: () => R, ground: () => R + 1.3, trunks: () => [] }); while (civ.step()); const T = civ.towns[0], role = ['chief', 'elder', 'mayor', 'mayor'][e], a = T.agents.filter(q => q.role === role); assert.equal(a.length, 1);
  let g = 0, bd = 9, near = 0; const S = g => V.norm([Math.cos(g), 0.28, Math.sin(g)]); for (let n = 0; n < 720; n++) { const d = Math.abs(((T.hour(S(n / 720 * Math.PI * 2)) - 0.33 + 1.5) % 1) - 0.5); if (d < bd) { bd = d; g = n / 720 * Math.PI * 2; } } const dir = ((T.hour(S(g + 0.01)) - T.hour(S(g)) + 1.5) % 1) - 0.5 > 0 ? 1 : -1; let top = 0, f = 0; const ms = [];
  for (; f < 30 * 250; f++) { g += dir * 0.018 / 30; civ.update(1 / 30, 1000 + f / 30, S(g), T.c, 20); ms.push(civ.ms || 0); for (const q of T.agents) { assert(isFinite(q.x + q.z + q.h), q.name); if (q.deck && q.duty && q.duty.tool === 'halberd') { /* на лесах стоят и каменщики */ top++; assert(Math.abs(Math.hypot(q.x, q.z) - 13.6) < 0.6, 'идёт мимо стены'); assert(q.deck > R + 2.4, 'не на стене'); } } if (T.drops) for (const q of T.drops) assert(isFinite(q.x + q.z)); }
  const n = T.tally; console.log('      ' + JSON.stringify(n).replace(/"/g, '')); assert(n['речь'] >= 1, 'никто не говорил'); assert((n['встреча'] || 0) >= 3, 'встреч нет'); assert(n['отклик: падение'] || n['отклик: грохот'] || n['отклик: удар'], 'соседи не отзываются'); assert(steady(ms) < 0.5, 'долго решают: ' + steady(ms)); if (e === 0) assert(T.heap && T.drops.some(q => q.heap) && n['в куче'], 'куча пуста'); if (e === 1) assert(top > 300 && n['обход стены'], 'на стене никого'); if (e === 2) assert(n['смена'] >= 2 && n['фонарь'] > 8, 'фонари не зажгли'); if (e < 3) assert(n['у порога'] || e === 0 && n['в куче'] > 3 /* у племени всё съестное несут в общую кучу */, 'ничего не принесли'); void near;
}); });
// ================= этап 6: предметы участвуют в жизни
group = 'things0';
test('вещь падает, отскакивает, катится под уклон и ложится: камень тонет, бревно плывёт', () => {
  const R = 100, sky = sl => ({ R, ground: d => R + sl * Math.asin(d[0]) * R, sea: () => 0 }), run = (kind, sl, V0, env) => { env = env || sky(sl); const W = new KS.Solid.World(env, () => null), b = new KS.Things.Body(W, { kind, P: V.mul([0, 1, 0], R + 2), V: V0, w: [0, 0, 2] }); let t = 0, low = 9, top = 0, hit = 0; while (t < 25 && !b.still) { b.step(1 / 60, t); t += 1 / 60; const d = V.norm(b.C), h = V.len(b.C) - env.ground(d); assert(b.C.every(isFinite), kind); low = Math.min(low, h); if (b.hits && !hit) { hit = b.hits; top = 0; } if (hit) top = Math.max(top, h - b.h / 2); } const d = V.norm(b.C); return { t, still: b.still, x: Math.asin(d[0]) * R, h: V.len(b.C) - env.ground(d), low, top, b, U: V.dot(b.U, d) }; };
  for (const kind in KS.Things.KIND) { const q = run(kind, 0, [0.8, 0, 0]); assert(q.still, kind + ' не успокоился'); assert(q.low > -0.05, kind + ' провалился: ' + q.low); assert(q.h < 0.6, kind + ' повис: ' + q.h); }
  const box = run('ящик', 0, [0.5, 0, 0]), ball = run('мяч', 0, [0.5, 0, 0]); assert(ball.top > box.top * 1.5, 'мяч скачет не выше ящика'); assert(Math.abs(box.U) > 0.97 || Math.abs(box.U) < 0.2, 'ящик лёг на ребро: ' + box.U);
  const a = run('мяч', -0.18, [0, 0, 0]), c = run('ящик', -0.05, [0, 0, 0]); assert(a.x > 3, 'мяч не скатился: ' + a.x); assert(Math.abs(c.x) < 1.5, 'ящик поехал по ровному: ' + c.x);
  const wet = { R, ground: () => R - 3, sea: () => R }, st = run({ ...KS.Things.KIND.камень, sink: 1 }, 0, [0, 0, 0], wet), lg = run('бревно', 0, [0, 0, 0], wet); assert(st.h < 1, 'камень не утонул: ' + st.h); assert(lg.h > 2.6, 'бревно утонуло: ' + lg.h);
});
test('луч: камень, ящик и зверь поднимаются, падают и остаются в мире; жителей не берёт', () => {
  const srf = U.surface(U.system(3214).bodies[1]), b = U.system(3214).bodies[1], R = U.worldR(b), civ = new KS.Civ.Civ(srf.nation, srf, { R, height: () => 1.3, sea: () => R, ground: () => R + 1.3, trunks: () => [] }); while (civ.step()); const T = civ.towns[0], sun = V.norm(V.mad(T.c, V.anyTangent(T.c), 0.8)), cd = T.at(T.half + 12, 0), X = V.anyTangent(cd), rocks = [0.4, 0.7].map((sc, i) => ({ dir: V.norm(V.mad(cd, X, i * 6 / R)), r: 0.5, sc, rot: i, rock: true, slot: 4, id: i }));
  const p = { R, e: { body: b, lo: { srf }, live: { life: 3 } }, ground: () => R + 1.3, sea_: R, civ, solid: civ.solid, trunks: (d, r) => rocks.filter(t => !(p.gone && p.gone.has(t.slot * 65536 + t.id))).concat(p.moved || []).filter(t => V.dist(t.dir, d) * R < r) }; p.fauna = new KS.F.Fauna({ R, siteDir: srf.siteDir, ground: p.ground, height: () => 1.3, onBite() {}, towns: [], townR: 1, town: null }, KS.F.species(b, 3), 1000);
  const B = new KS.Beam(p); let t = 1000; const fly = (d, h, up, down) => { const news = []; let q = null, top = 0; for (let i = 0; i < (up + down) * 30; i++) { t += 1 / 30; civ.update(1 / 30, t, sun, d, 20); p.fauna.update(1 / 30, t, { dir: d, foot: false, run: false, alt: h, flash: 0 }); news.push(...B.tick(t, i < up * 30, { dir: d, alt: R + 1.3 + h, h }, V.mul(d, R + h + 6)).map(n => n.kind)); if (B.held) { q = B.held; top = Math.max(top, V.len(q.body.C) - R - 1.3); } assert(B.heap.list.every(e => e.body.C.every(isFinite))); } return { q, news, top }; }; fly(T.at(0, 0), 20, 0, 3);
  const r = fly(rocks[1].dir, 8, 4, 5); assert(r.q && r.q.name === 'камень' && r.top > 4, 'камень не поднялся: ' + r.top); assert(r.news.includes('стук') && r.news.includes('отпустил'), 'упал беззвучно'); assert.equal(p.gone.size, 1); assert.equal(p.moved.length, 1, 'камень не лёг'); assert(p.trunks(rocks[1].dir, 4).some(q => q.seat), 'камень на новом месте не виден');
  const s = T.stocks.find(s => s.have > 0 && ['yard', 'out', 'in'].includes(s.role)), c0 = KS.Craft.count(T), w = fly(T.at(s.x, s.z), 7, 3, 6), c1 = KS.Craft.count(T); assert(w.q && w.top > 3, 'запас не поднялся'); assert.equal(c0[0] - c0[1], c1[0] - c1[1], 'ящик из воздуха или в никуда');
  let up = 0, ran = 0; for (const h of [6, 14]) { const a = p.fauna.animals.find(a => B.light(a) && p.trunks(a.dir, 5).length === 0 && a.state !== 'dead'); const hp = a.hp, z = fly(a.dir, h, 3, 6); if (!z.q || z.q.a !== a) continue; up++; assert(!a.air, 'зверь завис'); assert(a.hp > 0, 'зверь погиб'); if (h > 7) assert(a.hp < hp, 'упал с высоты и не ушибся'); if (['flee', 'scared'].includes(a.state) || a.hp <= hp) ran++; } assert(up > 0 && ran === up, 'зверей не поднял');
  for (const a of T.agents.slice(0, 6)) { const q = B.seek(T.at(a.x, a.z)); assert(!q || !q.a || p.fauna.animals.includes(q.a), 'луч схватил жителя'); }
});
[[0, 1, 2], [3, 4, 6]].forEach((L, n) => { group = 'things' + (n + 1); for (const k of L) test('порт ' + ['Веридана', 'Кхарата', 'Гематра', 'Нихеля', 'Ада', '', 'Лукоречья'][k] + ': кран, носильщики и обоз, ни один ящик не пропал', () => {
  const o = isle(k), T = o.net.ports.find(T => T.port.ok && T.port.route) || o.net.ports.find(T => T.port.ok), p = T.port, eye = T.pos(3, T.quay - 6, 3), nop = () => [[0, 0, 0], [0, 0, 1], [0, 1, 0]], bad = new Set(), acts = new Set(), was = new Map(); let t = 1000, off = 0, swing = 0, g0 = null, jump = 0;
  const E = new Proxy({ k, eye, hero: null, b: null, low: -9, ref: u => V.anyTangent(u), dark: () => 0, see: (q, l) => V.dist(q, eye) < l ? 1 : 0, near: (T1, s) => V.dist(V.mul(s.dir, T1.base), eye) < 70 + s.r + s.far, prop: (n, P, s, F, U1) => { if (![...P, ...F, ...U1].every(isFinite)) bad.add(n); }, man: (a, P, F, U1, st, act) => { a.act = act || ''; const Q = o.man(a, P, F, U1, st, t); if (Q && V.dist(Q, eye) < 12) { acts.add(a.act); const w = was.get(a); if (w && w[1] > t - 0.06 && V.dist(w[0], Q) > 0.5 && !(st && st.fly)) jump++; was.set(a, [Q, t]); } return Q; } }, { get: (q, n) => n in q ? q[n] : nop });
  for (; t < 1190; t += 1 / 24) { o.update(1 / 24, t); o.act(E, t); if (!p.count().ok) off++; if (p.C && p.C.box) swing++; if (g0 === null) g0 = p.C.g; } const q = p.count(); console.log('      снято ' + q.taken + ', дано ' + q.given + ', увезли ' + q.sent + ', пришло ' + q.came + ', дел ' + acts.size + ', рывков ' + jump);
  assert.deepEqual([...bad], []); assert.equal(off, 0, 'счёт ящиков не сходится'); assert(q.taken + q.given >= 3, 'порт стоит: ' + q.taken + ' и ' + q.given); assert(swing > 60, 'кран не носит груз'); assert([...acts].some(a => /несёт/.test(a)), 'груз никто не носит'); assert(jump < 8, 'рывки: ' + jump); assert(o.mind.lost < 8, 'бросили дорогу: ' + o.mind.lost);
}); });
group = 'things3';
[[0, 'drill', 110, ['вызывает на бой', 'кланяется сопернику', 'закрывается щитом', 'повержен', 'помогает подняться', 'поднимается', 'благодарит за бой', 'хлопает обоим']], [0, 'citadel', 120, ['ждёт начала совета', 'докладывает совету', 'спорит: надо лететь', 'спорит: рано', 'считает поднятые руки', 'решение принято']], [1, 'pits', 150, ['ставит на храброго', 'спускается в яму', 'боится до дрожи', 'убегает от страха', 'смеётся над трусом', 'побеждает страх', 'славит храброго']], [2, 'bones', 60, ['рычит на соперника', 'сбит с ног', 'помогает подняться', 'поднимается', 'удирает с костью']], [6, 'snails', 110, ['спешит занять место', 'даёт старт', 'болеет за свою улитку', 'объявляет победителя', 'его улитка первая!']], [6, 'fair', 150, ['везёт товар на ярмарку', 'снимает тюк', 'раскладывает товар', 'торгуется', 'забирает покупку', 'уезжает с пустой тележкой']]].forEach(([k, kind, secs, need]) => test('действие с началом и концом: ' + ['Веридан', 'Кхарат', 'Гематр', '', '', '', 'Лукоречье'][k] + ', ' + kind, () => {
  const acts = new Map(), down = new Map(), was = new Map(); let jump = 0; dwell(k, kind, secs, (o, T, t, E) => { if (E.tap) return; E.tap = 1; const man = E.man; E.man = (a, P, F, u, st, act) => { const Q = man(a, P, F, u, st, act); if (!acts.has(act)) acts.set(act, E.t); if (/^(повержен|сбит с ног)$/.test(act)) down.set(a, E.t); else if (down.has(a) && /поднимается|благодарит/.test(act)) down.delete(a); const w = was.get(a); if (w && w[1] > E.t - 0.08 && !(st && st.fly) && V.dist(w[0], Q) > 0.6 && V.dist(Q, V.mul(T.c, o.R)) < 14) jump++; was.set(a, [Q, E.t]); return Q; }; });
  const no = need.filter(q => !acts.has(q)); assert.deepEqual(no, [], 'не было'); const last = Math.max(...acts.values()); for (const [, t] of down) assert(t > 100 + secs - 12, 'упал и не встал'); assert(jump < 10, 'рывки: ' + jump); void last; console.log('      дел ' + acts.size + ', рывков ' + jump);
}));
[0, 1, 2, 3].forEach(e => { group = 'things' + (4 + (e >> 1)); test('хозяйство эпохи ' + e + ': всё принесённое сходится до штуки, дом растёт, судно разгружают', () => {
  const [star, i] = [[1111, 1], [3214, 1], [402, 1], [1221, 0]][e], b = U.system(star).bodies[i], srf = U.surface(b), R = U.worldR(b), sea = R, flat = d => { let k = 0; for (const q of srf.brushes) if (q.type === 4) k = Math.max(k, 1 - KS.smooth(0.5, 1, V.dist(d, q.dir) / q.rad)); return k; }, height = d => { const k = flat(d); const [x, y, z] = [d[0] * 1.5 + 9, d[1] * 1.5, d[2] * 1.5]; return (Math.sin(x * 1.7 + y * 2.3) * Math.sin(z * 1.9 - x) * 9 - 4) * (1 - k) + 1.3 * k; }, civ = new KS.Civ.Civ(srf.nation, srf, { R, height, sea: () => sea, ground: d => R + height(d), trunks: () => [] }); while (civ.step() || civ.late());
  const live = (T, secs, t0, f) => { const say = new Set(); let bal = null, off = 0, neg = 0, jump = 0, nan = 0; for (let t = t0; t < t0 + secs; t += 1 / 30) { const a = Math.atan2(T.c[2], T.c[0]) - (0.36 + (t - t0) * 0.0029 - 0.5) * 2 * Math.PI; civ.update(1 / 30, t, V.norm([Math.cos(a), 0.28, Math.sin(a)]), T.c, 20); if (!T.stocks) continue; const [n, d] = KS.Craft.count(T); if (bal === null) bal = n - d; if (n - d !== bal) { off++; bal = n - d; } for (const s of T.stocks) if (s.n < 0 || s.res < 0 || s.due < 0 || s.n > s.max + 0.5 || s.res > s.n) neg++; for (const a of T.agents) { if (!isFinite(a.x + a.z + a.h)) nan++; if (a.ex !== undefined && !a.hide && !a.wasH && !a.ride && Math.hypot(a.x - a.ex, a.z - a.ez) > 0.7) jump++; a.ex = a.x; a.ez = a.z; a.wasH = a.hide || a.ride; if (a.duty) say.add(a.duty.say); } if (f) f(T, t); } assert.equal(nan, 0); assert.equal(neg, 0, 'отрицательный запас'); assert.equal(off, 0, 'счёт не сходится'); assert(jump < 3, 'рывки: ' + jump); return say; };
  const T = civ.towns[0], n0 = T.b.filter(b => b.build).length, say = live(T, 75, 1000); assert(n0 > 0, 'нет стройки'); assert(T.toll.built > 0, 'дом не растёт'); assert(T.toll.made > 0, 'мастерские стоят'); assert([...say].some(s => /^несёт/.test(s)), 'никто ничего не носит'); if (!e) assert([...say].some(s => /обще|кучи|куче/.test(s)), 'общей еды нет'); if (e === 3) assert([...say].some(s => /заказ/.test(s)), 'в кафе не подают');
  const P = civ.towns.find(q => q.kind === 'port' && civ.lines.some(l => l.sea && l.stops.some(s => s && s.t === q))); assert(P, 'нет порта'); const L = civ.lines.find(l => l.sea && l.stops.some(s => s && s.t === P)), at = t => { for (let k = 0; k < L.n; k++) { const q = L.at(t + k * L.T / L.n); if (q.stop && q.stop.t === P) return true; } return false; }; let t0 = 2000; while (at(t0)) t0++; while (!at(t0 + 12)) t0++; let ship = 0, lift = 0, aboard = 0; const say2 = live(P, 62, t0, q => { const D = q.wharf; if (D && D.ship) ship++; if (q.aboard.length) aboard++; lift = Math.max(lift, q.toll.lift || 0); });
  console.log('      город ' + JSON.stringify(T.toll).replace(/"/g, '') + ', порт ' + JSON.stringify(P.toll).replace(/"/g, '')); assert(ship > 300, 'судна не было'); assert(aboard > 20, 'на борт никто не поднимался'); assert([...say2].some(s => /несёт/.test(s)), 'груз не носят'); if (P.wharf.b) assert(lift >= 2, 'кран не разгрузил: ' + lift);
}); });


console.log('\nпройдено: ' + n);
