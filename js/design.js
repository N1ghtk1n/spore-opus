// Чертёж игрока: список деталей, у каждой своё место, поворот, размер и правки формы. Из него получается обычный чертёж библиотеки, и дальше он ничем не отличается от готовых.
// Деталь: { p: фигуры, at: место, r: повороты, s: размер, o: опора, k: сужение, b: изгиб, w: скручивание, q: скругление, n: сколько копий, ax: куда ряд (0 вбок, 1 вверх, 2 вперёд, 3 по кругу), gap: шаг, m: есть ли отражение, part: из какой детали палитры }
(function (root) {
  'use strict';
  const KS = root.KS, { V, clamp } = KS, Kit = KS.Kit, Lib = KS.Library, PARTS = KS.Parts.ALL, TAU = 6.28318531;
  const LIMIT = { items: 160, tris: 24000, mats: 48, name: 28, n: 12 }, KINDS = ['дом', 'здание', 'сооружение', 'наземный', 'водный', 'воздушный'], HOUSE = ['дом', 'здание'], RIDE = ['наземный', 'водный', 'воздушный'];
  const r3 = v => Math.round(v * 1000) / 1000, copy = x => JSON.parse(JSON.stringify(x));
  let uid = 0; const fresh = kind => ({ v: 1, id: 'c' + Date.now().toString(36) + (uid++).toString(36), name: 'Без названия', kind: kind || 'дом', eras: [1], mats: [], items: [] });

  // номер материала в чертеже: такой же не повторяется
  function mat(d, m) { const j = JSON.stringify(m), i = d.mats.findIndex(q => JSON.stringify(q) === j); return i >= 0 ? i : d.mats.push(m) - 1; }
  const paint = (L, map) => { const go = q => { if (q[0] === 'g') return ['g', q[1], q[2].map(go)]; if (q[0] === 'n') { if (q[2]) return ['n', q[1], 1, q[3], q[4].map(go)]; const L = []; Kit.each(q, x => L.push(go(x))); return ['g', {}, L]; } /* в ряду числа копий идут с шагом, и номера материалов тоже: раскладываем его */ const o = q.slice(); Kit.SPEC[q[0]].forEach((t, i) => { const v = o[i + 1]; if ((t === 'C' || t === 'c') && v !== undefined && v !== null) o[i + 1] = Array.isArray(v) ? [map(v[0]), v[1]] : map(v); }); return o; }; return L.map(go); };
  // какими материалами покрыта деталь
  const used = L => { const S = new Set(); paint(L, i => { S.add(i); return i; }); return [...S]; };
  const flatten = L => L.flatMap(q => q[0] === 'g' ? flatten(q[2]) : q[0] === 'n' ? flatten(q[4]) : [q]);
  // деталь из палитры
  function item(d, id, at) { const P = PARTS[id], map = P.mats.map(m => mat(d, m.length === 1 ? [m[0]] : m)); return { part: id, p: paint(copy(P.parts), i => map[i]), at: at || [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] }; }
  const partOf = q => q.part && PARTS[q.part] || {};

  // правки одной копии; j — номер копии, flip — отражение
  function moves(q, j, flip) {
    const t = { r: q.r, s: q.s, at: q.at }; if (q.o) t.o = q.o; if (!partOf(q).move) for (const k of ['k', 'b', 'w', 'q']) if (q[k]) t[k] = q[k]; const out = [t], n = q.n || 1;
    if (q.o) t.at = V.sub(q.at, q.o); if (j) { if (q.ax === 3) out.push({ r: [0, TAU * j / n, 0] }); else { const g = (q.gap === undefined ? 0.6 : q.gap) * j; out.push({ at: [q.ax === 1 || q.ax === 2 ? 0 : g, q.ax === 1 ? g : 0, q.ax === 2 ? g : 0] }); } } if (flip) out.push({ s: [-1, 1, 1] }); return out;
  }
  const wrap = (q, T) => T.reduce((L, t) => [['g', t, L]], q.p);
  const copies = q => { const L = []; for (let f = 0; f < (q.m ? 2 : 1); f++) for (let j = 0; j < (q.n || 1); j++) L.push(moves(q, j, f)); return L; };
  const figures = q => copies(q).flatMap(T => wrap(q, T));
  // точка детали там, где она оказалась в чертеже
  const place = (T, p) => { const b = { p: p.slice(), n: [0, 0, 0], c: [0, 0, 0, 0] }; for (const t of T) Kit.bend(b, 0, { o: t.o, s: t.s, r: t.r, at: t.at }); return b.p; };

  // геометрия одной детали; запоминается, пока деталь не изменилась
  const cache = new WeakMap(), PAINT = Kit.DAY;
  function geom(d, q) { const key = JSON.stringify([q.p, q.at, q.r, q.s, q.o, q.k, q.b, q.w, q.q, q.n, q.ax, q.gap, q.m, used(q.p).map(i => d.mats[i]), d.ink]); let g = cache.get(q); if (g && g.key === key) return g; g = Kit.maker(1); g.key = key; Kit.make(g, { mats: d.mats, ink: d.ink, parts: figures(q) }, d.pal || PAINT); const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < g.p.length; i++) { const k = i % 3; if (g.p[i] < lo[k]) lo[k] = g.p[i]; if (g.p[i] > hi[k]) hi[k] = g.p[i]; } g.lo = lo; g.hi = hi; cache.set(q, g); return g; }
  const box = d => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const q of d.items) { const g = geom(d, q); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], g.lo[k]); hi[k] = Math.max(hi[k], g.hi[k]); } } return d.items.length ? { lo, hi } : { lo: [0, 0, 0], hi: [0, 0, 0] }; };

  // --- проверка: ничего не висит, дом стоит на земле, в дверь можно войти
  const { sub, dot } = V, cr = V.cross;
  function ptri(p, a, b, c) { const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return V.dist(p, a); const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return V.dist(p, b); const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return V.dist(p, V.mad(a, ab, d1 / (d1 - d3 || 1))); const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return V.dist(p, c); const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return V.dist(p, V.mad(a, ac, d2 / (d2 - d6 || 1))); const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return V.dist(p, V.mad(b, sub(c, b), (d4 - d3) / (d4 - d3 + d5 - d6 || 1))); const den = 1 / (va + vb + vc); return V.dist(p, V.add(a, V.add(V.mul(ab, vb * den), V.mul(ac, vc * den)))); }
  function cross(o, e, a, b, c) { const d = sub(e, o), e1 = sub(b, a), e2 = sub(c, a), h = cr(d, e2), q = dot(e1, h); if (Math.abs(q) < 1e-10) return false; const s = sub(o, a), u = dot(s, h) / q; if (u < 0 || u > 1) return false; const x = cr(s, e1), v = dot(d, x) / q; if (v < 0 || u + v > 1) return false; const t = dot(e2, x) / q; return t >= 0 && t <= 1; }
  // грани копии вокруг точки, не дальше полки
  const tris = g => g.T || (g.T = Array.from({ length: g.p.length / 9 }, (_, i) => { const p = k => [g.p[i * 9 + k * 3], g.p[i * 9 + k * 3 + 1], g.p[i * 9 + k * 3 + 2]], t = [p(0), p(1), p(2)]; t.lo = [0, 1, 2].map(k => Math.min(t[0][k], t[1][k], t[2][k])); t.hi = [0, 1, 2].map(k => Math.max(t[0][k], t[1][k], t[2][k])); return t; }).filter(t => V.dist(t[0], t[1]) > 1e-6 && V.dist(t[1], t[2]) > 1e-6));
  const apart = (a, b, e) => { for (let k = 0; k < 3; k++) if (a.lo[k] > b.hi[k] + e || b.lo[k] > a.hi[k] + e) return true; return false; };
  const NEAR = 0.09;
  function inside(p, g) { let n = 0; const e = V.add(p, [31.7, 17.3, 23.9]); for (const t of tris(g)) if (cross(p, e, ...t)) n++; return n % 2 === 1; }
  function touch(a, b) {
    if (apart(a, b, NEAR)) return false; const A = tris(a).filter(t => !apart(t, b, NEAR)), B = tris(b).filter(t => !apart(t, a, NEAR));
    for (const t of A) for (const u of B) { if (apart(t, u, NEAR)) continue; for (let i = 0; i < 3; i++) if (ptri(t[i], ...u) < NEAR || ptri(u[i], ...t) < NEAR || cross(t[i], t[(i + 1) % 3], ...u) || cross(u[i], u[(i + 1) % 3], ...t)) return true; }
    return !!(A.length && inside(tris(a)[0][0], b)) || !!(B.length && inside(tris(b)[0][0], a)) || false;
  }
  // двери чертежа: [место порога, куда смотрит]. У чужих чертежей дверь — фигура door
  function doors(d) {
    const out = []; for (const q of d.items) { if (partOf(q).door) for (const T of copies(q)) { const a = place(T, [0, 0, 0.3]), b = place(T, [0, 0, 1.3]); out.push({ q, at: a, to: V.norm(V.sub(b, a)) }); } else if (flatten(q.p).some(f => f[0] === 'door')) { const g = geom(d, q); out.push({ q, at: [(g.lo[0] + g.hi[0]) / 2, 0, g.hi[2]], to: [0, 0, 1] }); } }
    if (!out.length && d.front) out.push({ q: null, at: d.front.slice(), to: [0, 0, 1] }); /* у готовой постройки вход уже есть, хотя дверь слита со стеной */ return out;
  }
  // что не так: [[деталь, почему, мешает ли сохранить], …]
  function check(d) {
    const out = [], n = d.items.length; if (!n) return [[null, 'Поставь хотя бы одну деталь', 1]]; const G = d.items.map(q => geom(d, q)), tr = G.reduce((a, g) => a + g.p.length / 9, 0); if (tr > LIMIT.tris && !d.big) out.push([null, 'Слишком много мелких деталей', 1]);
    // от земли вверх по касаниям; копии и отражения проверяются каждая сама
    const P = []; d.items.forEach((q, i) => { const C = copies(q); if (C.length < 2) { P.push({ i, g: G[i] }); return; } const m = G[i].p.length / C.length; for (let c = 0; c < C.length; c++) { const g = { p: G[i].p.slice(m * c, m * (c + 1)), lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }; for (let k = 0; k < g.p.length; k++) { g.lo[k % 3] = Math.min(g.lo[k % 3], g.p[k]); g.hi[k % 3] = Math.max(g.hi[k % 3], g.p[k]); } P.push({ i, g }); } });
    const ride = RIDE.includes(d.kind), low = Math.min(...P.map(o => o.g.lo[1])), ok = P.map(() => false), Q = []; if (d.big) return out; if (ride) { let b = 0; P.forEach((o, j) => { const v = q => V.dist(q.g.lo, q.g.hi); if (v(o) > v(P[b])) b = j; }); ok[b] = true; Q.push(b); } else P.forEach((o, j) => { if (o.g.lo[1] < 0.05) { ok[j] = true; Q.push(j); } });
    while (Q.length) { const a = P[Q.pop()]; P.forEach((o, j) => { if (!ok[j] && touch(a.g, o.g)) { ok[j] = true; Q.push(j); } }); }
    const bad = new Set(P.filter((_, j) => !ok[j]).map(o => o.i).filter(i => d.items[i].was !== d.items[i].at.join())); /* в готовом чертеже деталь может держаться на том, что видно только в мире */ for (const i of bad) out.push([d.items[i], ride ? 'Деталь ни к чему не прикреплена' : 'Деталь висит в воздухе', 1]);
    if (HOUSE.includes(d.kind) && !d.free) {
      if (!G.some((g, i) => partOf(d.items[i]).on !== 'wall' && g.lo[1] < -0.25 && g.hi[0] - g.lo[0] > 0.5)) out.push([null, 'Нужен фундамент: корпус должен уходить в землю', 1]); const D = doors(d); if (!D.length) out.push([null, 'Нужна дверь, иначе жителям не войти', 1]);
      let free = 0; for (const o of D) { if (Math.abs(o.at[1]) > 0.35) { out.push([o.q, 'До двери не дотянуться: она должна быть у земли', 1]); continue; } let shut = false; for (const e of [-0.12, 0, 0.12]) { const a = [o.at[0] - o.to[0] * 0.16 + o.to[2] * e, 0.3, o.at[2] - o.to[2] * 0.16 - o.to[0] * e], b = [a[0] + o.to[0] * 0.8, 0.3, a[2] + o.to[2] * 0.8]; d.items.forEach((q, i) => { if (q === o.q || shut || !o.q || !partOf(o.q).door) return; for (const t of tris(G[i])) if (cross(a, b, ...t)) { shut = true; break; } }); } if (shut) out.push([o.q, 'Место перед дверью занято', 1]); else free++; }
      if (D.length && !free && !out.length) out.push([null, 'Ни в одну дверь нельзя войти', 1]);
    }
    if (d.kind === 'наземный' && !d.from && !d.items.some(q => partOf(q).move || partOf(q).cat === 'Ход' || flatten(q.p).some(f => f[0] === 'wheel' || f[0] === 'lathe'))) out.push([null, 'На чём оно поедет? Поставь колёса или полозья', 1]);
    if (d.kind === 'водный' && low > -0.02) out.push([null, 'Корпус должен сидеть в воде: опусти его ниже нуля', 0]); return out;
  }

  // --- чертёж игрока → чертёж библиотеки. fit — под какое место подгоняется: { w, d } дома или { l, w } повозки
  function compile(d) { const B = box(d); return { id: 'my:' + d.id, key: d.id, set: 'MY', name: d.name, kind: d.kind, eras: d.eras, world: -1, my: true, mode: 1, ink: d.ink, mats: d.mats, parts: d.items.flatMap(figures), w: B.hi[0] - B.lo[0], d: B.hi[2] - B.lo[2], h: B.hi[1] }; }
  // ширина судна — по корпусу у воды: паруса и реи шире борта, но причалу не мешают
  const beam = (d, B) => { const top = B.lo[1] + (B.hi[1] - B.lo[1]) * 0.18; let w = 0.05; for (const q of d.items) { const p = geom(d, q).p; for (let i = 0; i < p.length; i += 3) if (p[i + 1] <= top) w = Math.max(w, Math.abs(p[i] - (B.lo[0] + B.hi[0]) / 2) * 2); } return w; };
  function fit(d, K, ride) {
    const B = box(d), W = ride && K.boat ? beam(d, B) : B.hi[0] - B.lo[0], D = B.hi[2] - B.lo[2], D0 = ride ? null : doors(d)[0], turn = D0 ? Math.atan2(D0.to[0], D0.to[2]) : 0, side = Math.abs(Math.sin(turn)) > 0.7, w = side ? D : W, l = side ? W : D, L = ride ? K.l : K.d, s = Math.min(K.w / Math.max(0.1, w), L / Math.max(0.1, l), ride ? 9 : 1.6), T = { s, r: [0, -turn, 0] };
    // дверь — на середине лица: туда жители и подходят
    const c = [(B.lo[0] + B.hi[0]) / 2, 0, (B.lo[2] + B.hi[2]) / 2], q = p => place([T], p), m = q(c); let x = -m[0], z = -m[2]; if (D0) { const e = q(D0.at), half = w * s / 2; x = clamp(-e[0], half - K.w / 2 - m[0] - 0.12, K.w / 2 + 0.12 - half - m[0]); if (x > K.w / 2 + 0.12 - half - m[0]) x = -m[0]; z = L / 2 - l * s / 2 - m[2]; } T.at = [x, 0, z]; return T;
  }
  // повозка игрока: где на ней сидит возница, куда ложится груз и за что держатся оглобли. Место — ровный верх, над которым хватает высоты; под тентом возницы и груза не видно
  const B0 = b => { let z = -1e9, y = 0; for (let i = 0; i < b.p.length; i += 3) if (b.p[i + 2] > z + 1e-4) { z = b.p[i + 2]; y = b.p[i + 1]; } return [z, y]; };
  function places(b, K, [front, fy]) {
    const at = (x, z, room, cap) => { const L = []; for (let i = 0; i < b.p.length; i += 9) { const p = b.p, x0 = p[i], z0 = p[i + 2], x1 = p[i + 3], z1 = p[i + 5], x2 = p[i + 6], z2 = p[i + 8], q = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2); if (Math.abs(q) < 1e-9) continue; const u = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / q, v = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / q; if (u < 0 || v < 0 || u + v > 1) continue; const n = [i, i + 3, i + 6].reduce((a, j) => a + b.n[j + 1], 0) / 3; L.push([p[i + 1] * u + p[i + 4] * v + p[i + 7] * (1 - u - v), n]); } L.sort((a, c) => a[0] - c[0]); for (let i = L.length - 1; i >= 0; i--) if (L[i][0] < cap && Math.abs(L[i][1]) > 0.7 && !L.some(q => q[0] > L[i][0] + 0.03 && q[0] < L[i][0] + room)) return L[i][0]; return null; };
    let seat = null, bed = null, a = 1e9, e = -1e9; for (let i = 2; i < b.p.length; i += 3) { a = Math.min(a, b.p[i]); e = Math.max(e, b.p[i]); } const S = K.seat || !K.boat && !K.air && [0, 0.4, 0], top = b.p.reduce((m, v, i) => i % 3 === 1 && v > m ? v : m, 0), H = (z, y, k) => { for (let i = 0; i < b.p.length; i += 9) { const p = b.p, q = (p[i + 4] - p[i + 7]) * (p[i + 2] - p[i + 8]) + (p[i + 8] - p[i + 5]) * (p[i + 1] - p[i + 7]); if (Math.abs(q) < 1e-9) continue; const u = ((p[i + 4] - p[i + 7]) * (z - p[i + 8]) + (p[i + 8] - p[i + 5]) * (y - p[i + 7])) / q, v = ((p[i + 7] - p[i + 1]) * (z - p[i + 8]) + (p[i + 2] - p[i + 8]) * (y - p[i + 7])) / q; if (u >= 0 && v >= 0 && u + v <= 1 && (p[i] * u + p[i + 3] * v + p[i + 6] * (1 - u - v)) * k > 0.03) return true; } return false; };
    /* на этом месте водителя могло и не быть (седан, автобус), но открытый чертёж пустым не поедет. Закрытую кабину видно по стенам с обеих сторон, крышу — по высоте */ const auto = !K.boat && !K.hitch, sit = (y, z) => !auto || y < top * 0.72 && !(H(z, y + 0.28, 1) && H(z, y + 0.28, -1)); const Z = S && S[2] * Math.min(1, (e - a) / K.l); /* машина короче места — и сидеть ближе к середине */ if (S) for (let i = 0; i < (auto ? 5 : 12) && !seat; i++) { const z = clamp(Z, a + 0.22, e - 0.12) + (i & 1 ? 1 : -1) * ((i + 1) >> 1) * 0.06, y = at(0.013, z, auto ? 0.4 : 0.5, auto ? S[1] + 0.2 : 9); if (y !== null && y > (K.boat ? -0.3 : 0.04) && y < S[1] + 0.2 && sit(y, z)) seat = [0, y, z]; }
    const Y = [[0.011, -0.2], [0.15, -0.2], [-0.15, -0.2], [0.011, -0.34], [0.011, -0.06]].map(q => at(q[0], q[1], 0.35, 9)); if (Y.every(y => y !== null) && Math.max(...Y) - Math.min(...Y) < 0.05 && Math.max(...Y) < 0.62) bed = { y: Math.max(...Y) }; return { seat, bed, hitch: K.hitch && [Math.min(K.hitch[0], K.w * 0.4), clamp(fy, 0.15, 0.5), front - 0.06] };
  }
  // готовая к миру модель: { body, spins: [{ b, o, a, kind }], smoke: [[x, y, z]], door }
  function build(d, P, K, ride, o) {
    const b = Kit.maker(1, o), T = K ? fit(d, K, ride) : { s: 1, at: [0, 0, 0] }; b.spins = []; Kit.make(b, { mats: d.mats, ink: d.ink, eras: d.eras, my: !ride, parts: [['g', T, d.items.flatMap(figures)]] }, P && P.wall ? P : PAINT);
    const spins = [], cut = b.spins.sort((u, v) => v[0] - u[0]); for (const [s, e, kind] of cut) { const o = b.p.slice(e, e + 3), a = V.norm(V.sub(b.p.slice(e + 3, e + 6), o)), q = new Kit.B(); q.p = b.p.slice(s, e); q.n = b.n.slice(s, e); q.c = b.c.slice(s / 3 * 4, e / 3 * 4); if (b.k) { q.k = b.k.slice(s / 3 * 4, e / 3 * 4); b.k.splice(s / 3 * 4, (e + 9 - s) / 3 * 4); } let r = 0; for (let i = 0; i < q.p.length; i += 3) { const v = [q.p[i] - o[0], q.p[i + 1] - o[1], q.p[i + 2] - o[2]], h = V.len(V.mad(v, a, -V.dot(v, a))); r = Math.max(r, h); q.p[i] = v[0]; q.p[i + 1] = v[1]; q.p[i + 2] = v[2]; } b.p.splice(s, e + 9 - s); b.n.splice(s, e + 9 - s); b.c.splice(s / 3 * 4, (e + 9 - s) / 3 * 4); if (kind === 'x' && a[0] < 0) for (let i = 0; i < 3; i++) a[i] = -a[i]; spins.push({ b: q, o, a, r, kind }); }
    delete b.spins; const smoke = [], sits = ride && K ? places(b, K, B0(b)) : null; for (const q of d.items) { const y = partOf(q).smoke; if (y) for (const t of copies(q)) smoke.push(place([...t, T], [0, y, partOf(q).sz || 0])); } if (!o) { b.redo = function* (o) { return build(d, P, K, ride, o).body; }; spins.forEach((q, i) => { q.b.redo = function* (o) { return build(d, P, K, ride, o).spins[i].b; }; }); }
    return { body: o ? b : KS.Town.layers(b), spins, smoke, T, sits: sits && { ...sits, funnel: smoke[0] || null } };
  }
  // поворот вокруг оси: куда смотрят верх и перёд детали
  const roll = (a, g) => { const c = Math.cos(g), s = Math.sin(g), f = v => V.add(V.add(V.mul(v, c), V.mul(V.cross(a, v), s)), V.mul(a, V.dot(a, v) * (1 - c))); return [f([0, 0, 1]), f([0, 1, 0])]; };

  // --- готовый чертёж библиотеки → чертёж для мастерской: каждая деталь отдельно
  function take(bp) {
    if (bp.my) { const d = copy(Lib.mine.find(q => q.id === bp.key)); return d; } const d = fresh(KINDS.includes(bp.kind) ? bp.kind : bp.kind === 'мост' ? 'сооружение' : 'сооружение'), M = Lib.meta(bp); d.mats = copy(bp.mats); if (bp.world === 4) for (const m of d.mats) if (m[2] >= 1 && m[2] < 2) m[2] = 2.13; /* в Аду огонь горит и днём, под чужим солнцем он тоже не погаснет */ if (bp.ink !== undefined) d.ink = bp.ink; d.name = bp.name.slice(0, LIMIT.name); d.eras = bp.eras.length ? bp.eras.slice() : [0, 1, 2, 3]; d.from = bp.id; d.mode = bp.mode;
    const L = typeof bp.parts === 'string' ? JSON.parse(bp.parts) : copy(bp.parts); if (L.length > LIMIT.items) { const n = Math.ceil(L.length / LIMIT.items); for (let i = 0; i < L.length; i += n) d.items.push({ p: L.slice(i, i + n) }); } else d.items = L.map(q => ({ p: [q] }));
    for (const q of d.items) { q.at = [0, 0, 0]; q.r = [0, 0, 0]; q.s = [1, 1, 1]; if (bp.mode === 2) q.p = [['g', { m: 1 }, q.p]]; const g = geom(d, q); q.o = [r3((g.lo[0] + g.hi[0]) / 2), r3(g.lo[1]), r3((g.lo[2] + g.hi[2]) / 2)]; q.at = q.o.slice(); }
    d.items = d.items.filter(q => geom(d, q).p.length); let tr = 0; for (const q of d.items) tr += geom(d, q).p.length / 9; if (tr > LIMIT.tris) d.big = 1; if (HOUSE.includes(d.kind)) d.front = [0, 0, (M.d || 2) / 2]; if (!d.big) { for (const e of check(d)) if (e[0]) e[0].was = e[0].at.join(); if (HOUSE.includes(d.kind) && check(d).some(e => e[2])) d.free = 1; } return d;
  }
  // разобрать деталь на части
  function split(d, q) {
    if (partOf(q).move || copies(q).length > 1 || q.k || q.b || q.w || q.q) return null; const L = q.p.length > 1 ? q.p.map(x => [x]) : q.p[0][0] === 'g' && !q.p[0][1].spin && !['k', 'b', 'w', 'q'].some(k => q.p[0][1][k]) ? q.p[0][2].map(x => [['g', q.p[0][1], [x]]]) : q.p[0][0] === 'n' ? (() => { const o = []; Kit.each(q.p[0], x => o.push([x])); return o; })() : null; if (!L || L.length < 2 || d.items.length + L.length > LIMIT.items) return null;
    return L.map(p => { const o = { ...copy(q), p, part: undefined }; delete o.part; const c = { ...o, at: q.o || [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] }, g = geom(d, c), piv = [(g.lo[0] + g.hi[0]) / 2, g.lo[1], (g.lo[2] + g.hi[2]) / 2].map(r3); if (!g.p.length) return null; o.at = place(moves(q, 0, 0), piv).map(r3); o.o = piv; return o; }).filter(Boolean);
  }

  // --- обмен. Чужой файл — это данные: лишнее выбрасывается, числа и имена проверяются
  const wrapFile = d => JSON.stringify({ космосев: 'чертёж', v: 1, d: { ...d, id: undefined } });
  function clean(o) {
    if (!o || typeof o !== 'object' || !Array.isArray(o.items) || !Array.isArray(o.mats) || !o.items.length || o.items.length > LIMIT.items || !o.mats.length || o.mats.length > 400) return null; let leaves = 0;
    const num = (v, a, b, z) => typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : z, vec = (v, a, b, z) => Array.isArray(v) && v.length === 3 ? v.map((x, i) => num(x, a, b, z[i])) : z.slice(), text = (s, n) => String(s === undefined || s === null ? '' : s).replace(/[<>&"'`\u0000-\u001f]/g, '').trim().slice(0, n);
    const mats = []; for (const m of o.mats) { if (!Array.isArray(m)) return null; const n = m[0]; if (Array.isArray(n)) { if (n.length !== 3) return null; mats.push([n.map(v => num(v, 0, 4, 0.5)), num(m[1], 0, 8, 1), num(m[2], -3, 6, 0)]); } else { if (typeof n !== 'string') return null; const okay = Object.prototype.hasOwnProperty.call(Kit.MAT, n) || /^p\.(wall[0-4]|cloth[0-3]|roof2?|flag2?)$/.test(n) || /^c\.(stone|dark|metal|trim|glow)$/.test(n); if (!okay) return null; mats.push([n, num(m[1], 0, 8, 1), num(m[2], -3, 6, 0)]); } }
    const args = (v, deep) => { if (v === null || v === undefined) return null; if (typeof v === 'boolean') return v; if (typeof v === 'number') { if (!isFinite(v) || Math.abs(v) > 400) throw 0; return v; } if (Array.isArray(v)) { if (deep > 6 || v.length > 6000) throw 0; return v.map(x => args(x, deep + 1)); } throw 0; };
    const SEG = new Set(['seg', 'st', 'n', 'nx', 'nz', 'floors']);
    const fig = (q, deep) => {
      if (!Array.isArray(q) || deep > 8) throw 0; if (q[0] === 'g') { const t = q[1] || {}, r = {}; for (const k of ['k', 'b', 'w', 'q', 'm', 'soot', 'soft', 'met']) if (t[k] !== undefined) r[k] = num(t[k], -9, 9, 0); for (const k of ['o', 'r', 'at']) if (t[k]) r[k] = vec(t[k], -200, 200, [0, 0, 0]); if (t.s !== undefined && t.s !== null) r.s = typeof t.s === 'number' ? num(t.s, -40, 40, 1) : vec(t.s, -40, 40, [1, 1, 1]); if (['x', 'y', 'z', 'oar'].includes(t.spin) && r.o) r.spin = t.spin; if (!Array.isArray(q[2])) throw 0; return ['g', r, q[2].map(x => fig(x, deep + 1))]; }
      if (q[0] === 'n') { const n = Math.floor(num(q[1], 1, 200, 1)); if (!Array.isArray(q[3]) || !Array.isArray(q[4])) throw 0; leaves += n * q[4].length; if (leaves > 9000) throw 0; const D = q[2] ? args(q[3], 0) : q[3].map(e => { if (!Array.isArray(e) || !Number.isInteger(e[0]) || e[0] < 0 || e[0] > 1e5 || typeof e[1] !== 'number' || !(Math.abs(e[1]) < 400)) throw 0; return [e[0], e[1]]; }); return ['n', n, q[2] ? 1 : 0, D, q[4].map(x => fig(x, deep + 1))]; }
      if (typeof q[0] !== 'string' || !Object.prototype.hasOwnProperty.call(Kit.F, q[0]) || ++leaves > 9000) throw 0; const sp = Kit.SPEC[q[0]], a = [q[0]]; if (q.length - 1 > sp.length) throw 0; for (let i = 0; i < q.length - 1; i++) { let v = q[i + 1]; const t = sp[i]; if (t === 'C' || t === 'c') { if (v !== null && v !== undefined) { const m = Array.isArray(v) ? v[0] : v; if (!Number.isInteger(m) || m < 0 || m >= mats.length) throw 0; v = Array.isArray(v) ? [m, num(v[1], -3, 6, 0)] : m; } else v = null; } else { v = q[0] === 'sign' && t === 'k' ? num(v, 0, 6, 0) : typeof v === 'string' && t === 'sides' && /^[0-3]{1,4}$/.test(v) ? v : args(v, 0); if (SEG.has(t) && typeof v === 'number') v = clamp(v, 0, 64); } a.push(v); } return a;
    };
    try {
      const d = fresh(KINDS.includes(o.kind) ? o.kind : 'сооружение'); d.name = text(o.name, LIMIT.name) || 'Без названия'; d.by = text(o.by, 24); d.eras = Array.isArray(o.eras) ? [0, 1, 2, 3].filter(e => o.eras.includes(e)) : [1]; if (!d.eras.length) d.eras = [1]; d.mats = mats; if (Number.isInteger(o.ink) && o.ink >= 0 && o.ink < 7) d.ink = o.ink; if (o.front) d.front = vec(o.front, -40, 40, [0, 0, 1]); if (typeof o.from === 'string' && Lib.ALL.has(o.from)) d.from = o.from; if (o.big && d.from) d.big = 1;
      d.items = o.items.map(q => { if (!q || !Array.isArray(q.p) || q.p.length > 600) throw 0; const r = { p: q.p.map(x => fig(x, 0)), at: vec(q.at, -60, 60, [0, 0, 0]), r: vec(q.r, -7, 7, [0, 0, 0]), s: vec(q.s, -8, 8, [1, 1, 1]).map(v => Math.abs(v) < 0.05 ? 0.05 : v) }; if (typeof q.part === 'string' && Object.prototype.hasOwnProperty.call(PARTS, q.part)) r.part = q.part; if (q.o) r.o = vec(q.o, -60, 60, [0, 0, 0]); for (const k of ['k', 'b', 'w', 'q']) if (q[k]) r[k] = num(q[k], -3, 3, 0); if (q.n) r.n = Math.floor(num(q.n, 1, LIMIT.n, 1)); if (q.ax) r.ax = Math.floor(num(q.ax, 0, 3, 0)); if (q.gap !== undefined) r.gap = num(q.gap, -10, 10, 0.6); if (q.m) r.m = 1; if (typeof q.was === 'string' && d.from) r.was = q.was.slice(0, 80); return r; }); if (o.free && d.from) d.free = 1;
      const b = Kit.maker(1); for (const q of d.items) { const g = geom(d, q); if (!g.p.every(isFinite) || !g.p.length || (b.t = (b.t || 0) + g.p.length / 9) > (d.big ? 90000 : LIMIT.tris * 1.5)) return null; } return d;
    } catch (e) { if (KS.debug) console.log(e); return null; }
  }
  // существо и корабль из файла: те же строгости
  const finite = (v, n, lim) => Array.isArray(v) && v.length === n && v.every(x => typeof x === 'number' && isFinite(x) && Math.abs(x) <= lim), word = (s, z) => String(typeof s === 'string' ? s : z).replace(/[<>&"'`\u0000-\u001f]/g, '').trim().slice(0, 24) || z, has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  function cleanBeast(o) {
    const C = KS.C; try {
      if (!o || !Array.isArray(o.spine) || o.spine.length < 3 || o.spine.length > C.RULE.nodes[1] || !o.spine.every(p => finite(p, 3, 9)) || !Array.isArray(o.limbs) || o.limbs.length > C.RULE.limbs || !Array.isArray(o.parts) || o.parts.length > C.RULE.parts || !Array.isArray(o.col) || o.col.length !== 3 || !o.col.every(c => finite(c, 3, 2))) return null; const n = o.spine.length;
      const g = { name: word(o.name, 'Безымянный'), spine: o.spine.map(p => p.slice()), col: o.col.map(c => c.slice()), pat: clamp(Math.floor(+o.pat || 0), 0, 3) };
      g.limbs = o.limbs.map(l => { if (!has(C.TIPS, l.tip) || !l.a || !finite([l.a.t], 1, n) || l.a.t < 0 || l.a.t > n - 1 || !finite(l.a.d, 3, 2) || !finite(l.r, 4, 2) || !Array.isArray(l.j) || l.j.length !== 3 || !l.j.every(p => finite(p, 3, 5))) throw 0; return { k: C.TIPS[l.tip].k, tip: l.tip, a: { t: l.a.t, d: l.a.d.slice() }, r: l.r.slice(), j: l.j.map(p => p.slice()) }; });
      g.parts = o.parts.map(p => { if (!has(C.PARTS, p.k) || !p.a || !Number.isInteger(p.a.c) || p.a.c < -1 || p.a.c >= g.limbs.length || !finite([p.a.t], 1, n) || p.a.t < 0 || p.a.t > (p.a.c < 0 ? n - 1 : 3) || !finite(p.a.d, 3, 2) || !finite(p.s, 3, 9) || !finite(p.q, 4, 2)) throw 0; return { k: p.k, a: { c: p.a.c, t: p.a.t, d: p.a.d.slice() }, s: p.s.slice(), q: p.q.slice(), m: [2, 1, 0, -1].includes(p.m) ? p.m : 2 }; });
      return C.problem(g) ? (C.problem(C.fix(g)) ? null : g) : g;
    } catch (e) { return null; }
  }
  function cleanShip(o) {
    const S = KS.Ship; try { if (!S.valid(o) || !Number.isInteger(o.hull) || !finite(o.s, 3, 4) || !o.s.every(v => v > 0.2) || !Array.isArray(o.col) || !o.col.every(c => finite(c, 3, 2)) || o.col.length !== 3) return null; const d = { hull: o.hull, s: o.s.slice(), col: o.col.map(c => c.slice()), parts: o.parts.map(p => { if (!has(S.PARTS, p.k) || !finite(p.a, 3, 4) || !finite(p.s, 3, 6) || !finite(p.q, 4, 2)) throw 0; return { k: p.k, a: p.a.slice(), s: p.s.slice(), q: p.q.slice(), m: [2, 1, 0, -1].includes(p.m) ? p.m : 2 }; }) }; if (typeof o.name === 'string') d.name = word(o.name, 'Корабль'); return S.build(d) && d; } catch (e) { return null; }
  }
  const wrapOther = (kind, d) => JSON.stringify({ космосев: kind, v: 1, d });
  function unwrap(text) { if (text.length > 3e6) return null; let o; try { o = JSON.parse(text); } catch (e) { return null; } return o && o['космосев'] === 'чертёж' ? clean(o.d) : null; }
  // файл любого вида: { kind, d } или null
  function open(text) { const d = unwrap(text); if (d) return { kind: 'чертёж', d }; if (text.length > 3e5) return null; let o; try { o = JSON.parse(text); } catch (e) { return null; } const kind = o && o['космосев'], q = kind === 'существо' ? cleanBeast(o.d) : kind === 'корабль' ? cleanShip(o.d) : null; return q && { kind, d: q }; }

  KS.Design = { LIMIT, KINDS, HOUSE, RIDE, fresh, mat, paint, used, flatten, item, partOf, moves, copies, figures, place, geom, box, touch, doors, check, compile, fit, build, roll, take, split, wrapFile, wrapOther, unwrap, open, clean, cleanBeast, cleanShip, copy };
})(typeof window !== 'undefined' ? window : globalThis);
