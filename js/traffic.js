/* Движение по дорогам. Машина едет по непрерывной линии, как поезд по рельсам: впереди зверь, за ним повозка, и ничего не заносит вбок.
   Разворотов на месте нет: в тупиках стоят петли. Каждый поворот заранее примеряется к домам и столбам для каждого вида машин,
   а перекрёсток занимает лишь тот, кто сможет его освободить. */
(root => {
  const KS = root.KS, { V, Rng, hash, clamp, lerp } = KS, Tw = KS.Town, { KIND, WHEELS } = Tw, { Civ, ROAD } = KS.Civ;
  const FLEET = [['travois'], ['cart', 'wagon', 'rider'], ['steamcar', 'tram', 'wagon'], ['sedan', 'van', 'bus', 'truck']];
  const NONE = [], UM = 0.3, LANE = [0.3, 0.27, 0.3, 0.3], PULL = 1.02, HITCH = 0.1; // LANE — на какой доле ширины от середины едет полоса, по эпохам, PULL — предельная длина зверя в упряжке

  // ломаная с длинами; работает и на планете (направления), и в плоскости города
  const poly = (pts, k) => { const p = [pts[0]], cum = [0]; for (let i = 1; i < pts.length; i++) { const l = V.dist(pts[i], p[p.length - 1]) * k; if (l > 1e-3) { p.push(pts[i]); cum.push(cum[cum.length - 1] + l); } } return { p, cum, len: cum[cum.length - 1] }; };
  const at = (L, s) => { const c = L.cum; let i = 0, j = c.length - 1; if (j < 1) return L.p[0]; s = clamp(s, c[0], c[j]); while (j - i > 1) { const m = i + j >> 1; if (c[m] <= s) i = m; else j = m; } return V.lerp(L.p[i], L.p[j], (s - c[i]) / (c[j] - c[i])); };
  const cut = (L, a, b) => { const o = [at(L, a)]; for (let i = 0; i < L.p.length; i++) if (L.cum[i] > a + 1e-3 && L.cum[i] < b - 1e-3) o.push(L.p[i]); o.push(at(L, b)); return o; };
  const dirAt = (L, s) => V.norm(V.sub(at(L, s + 0.15), at(L, s - 0.15)));
  const soft = p => { if (p.length < 3) return p; const o = [p[0]]; for (let i = 1; i + 1 < p.length; i++) o.push(V.lerp(p[i], p[i - 1], 0.25), V.lerp(p[i], p[i + 1], 0.25)); o.push(p[p.length - 1]); return o; }; // скруглить изломы

  // Из чего состоит машина, от носа к хвосту: P и Q — точки опоры на линии, c — от Q до середины
  function shape(k, pull) {
    const K = WHEELS[k], o = []; let s = 0; if (k === 'travois') { o.push({ k: 'вожатый', P: 0, Q: 0.24, c: 0.12, w: 0.3, l: 0.24 }); s = 0.45; }
    if (pull) { o.push({ k: 'зверь', P: s + pull * 0.2, Q: s + pull * 0.8, c: pull * 0.3, w: 0.34, l: pull }); if (k === 'rider') return { o, len: s + pull }; const a = s + pull / 2; s += pull + HITCH; o.push({ k, P: a, Q: s + K.l * 0.6, c: K.l * 0.1, w: K.w, l: K.l }); } // оглобли всегда смотрят на зверя
    else if (K) o.push({ k, P: s + K.l * 0.18, Q: s + K.l * 0.82, c: K.l * 0.32, w: K.w, l: K.l }); return { o, len: s + (K ? K.l : 0) };
  }
  const pose = (S, L, s, k) => S.o.map(q => { const a = at(L, s - q.P), b = at(L, s - q.Q), f = V.norm(V.sub(a, b)); return { k: q.k, d: V.mad(b, f, q.c * k), f, w: q.w, l: q.l }; });
  const hit = (a, b) => { const x = b.d[0] - a.d[0], y = b.d[1] - a.d[1], r = (a.w + a.l + b.w + b.l) / 2; if (x * x + y * y > r * r) return false; for (const [u, v] of [a.f, [a.f[1], -a.f[0]], b.f, [b.f[1], -b.f[0]]]) { const h = o => Math.abs(o.f[0] * u + o.f[1] * v) * o.l + Math.abs(o.f[1] * u - o.f[0] * v) * o.w; if ((h(a) + h(b)) / 2 < Math.abs(x * u + y * v)) return false; } return true; };
  // То же самое, но для тысяч примерок подряд: линия разложена в числа через каждую пятую, предметы — в плоский массив
  const lay = L => { const n = Math.max(1, Math.ceil(L.len * 5)), o = new Float64Array(n * 2 + 4); let i = 0; for (let k = 0; k <= n + 1; k++) { const s = Math.min(L.len, k / 5); while (i < L.cum.length - 2 && L.cum[i + 1] < s) i++; const a = L.p[i], b = L.p[i + 1] || a, m = L.cum.length > 1 ? (s - L.cum[i]) / (L.cum[i + 1] - L.cum[i]) : 0; o[k * 2] = a[0] + (b[0] - a[0]) * m; o[k * 2 + 1] = a[1] + (b[1] - a[1]) * m; } return { o, n }; };
  const flatten = obs => { const o = new Float64Array(obs.length * 6); obs.forEach((q, i) => o.set([q.d[0], q.d[1], q.f[0], q.f[1], q.w / 2, q.l / 2], i * 6)); return o; };
  function clear(S, G, a, b, B, step) {
    const o = G.o, n = G.n; if (!B.length) return true; for (let g = 0; g < 4; g++) for (let s = a + step * [2, 0, 1, 3][g]; s <= b; s += step * 4) for (const q of S.o) { // сначала редко, потом гуще: задевание находится сразу
      let k = (s - q.P) * 5; k = k < 0 ? 0 : k > n ? n : k; let i = Math.floor(k), m = k - i; const ax = o[i * 2] + (o[i * 2 + 2] - o[i * 2]) * m, ay = o[i * 2 + 1] + (o[i * 2 + 3] - o[i * 2 + 1]) * m; k = (s - q.Q) * 5; k = k < 0 ? 0 : k > n ? n : k; i = Math.floor(k); m = k - i;
      const bx = o[i * 2] + (o[i * 2 + 2] - o[i * 2]) * m, by = o[i * 2 + 1] + (o[i * 2 + 3] - o[i * 2 + 1]) * m; let fx = ax - bx, fy = ay - by; const l = Math.sqrt(fx * fx + fy * fy) || 1; fx /= l; fy /= l; const x = bx + fx * q.c, y = by + fy * q.c, w = q.w / 2, h = q.l / 2;
      for (let j = 0; j < B.length; j += 6) { const X = B[j] - x, Y = B[j + 1] - y, W = B[j + 4], H = B[j + 5], r = w + h + W + H; if (X * X + Y * Y > r * r) continue; const gx = B[j + 2], gy = B[j + 3], c = Math.abs(fx * gx + fy * gy), d = Math.abs(fx * gy - fy * gx);
        if (Math.abs(X * fx + Y * fy) < h + c * H + d * W && Math.abs(X * fy - Y * fx) < w + d * H + c * W && Math.abs(X * gx + Y * gy) < H + c * h + d * w && Math.abs(X * gy - Y * gx) < W + d * h + c * w) return false; } }
    return true;
  }
  const solid = T => T.solid || (T.solid = T.b.filter(b => !KIND[b.k].flat).map(b => { const w = b.k === 'tree' ? b.s : b.w, l = b.k === 'tree' ? b.s : b.d; return { d: [b.x, b.z, 0], f: [b.fx, b.fz, 0], w: w - 0.04, l: l - 0.04 }; })); // у дерева мешает крона, а не ствол

  Object.assign(Civ.prototype, {
    // общий граф для обоих соседних городов
    *ways() {
      const G = this.graph, R = this.R, era = this.n.era, node = d => { let k = G.nodes.find(q => V.dist(q.d, d) * R < 0.33); if (!k) G.nodes.push(k = { d, out: [], hold: [] }); return k; };
      const edge = (pts, w, o) => { const len = poly(pts, R).len; if (len < 0.2) return; const a = node(pts[0]), b = node(pts[pts.length - 1]); if (a !== b || pts.length > 2) join({ a, b, pts, w, len, link: !!o.link, one: !!o.one }); }, join = e => { G.edges.push(e); e.a.out.push([e, 1]); e.b.out.push([e, -1]); };
      for (const t of this.towns) { // разрезать улицы в местах пересечений
        const seg = []; for (const q of t.roads) if (q.lane) { const n = node(t.at(...q.from)), pts = q.lane.map(p => t.at(...p)); join({ a: n, b: n, pts, w: q.w, len: poly(pts, R).len, link: false, one: true }); } else if (q.car) for (let i = 0; i + 1 < q.pts.length; i++) seg.push({ a: q.pts[i], b: q.pts[i + 1], w: q.w, one: q.one, cut: [0, 1] });
        for (let i = 0; i < seg.length; i++) for (let j = i + 1; j < seg.length; j++) { const p = seg[i], q = seg[j], rx = p.b[0] - p.a[0], rz = p.b[1] - p.a[1], sx = q.b[0] - q.a[0], sz = q.b[1] - q.a[1], D = rx * sz - rz * sx; if (Math.abs(D) < 1e-6) continue; const ux = q.a[0] - p.a[0], uz = q.a[1] - p.a[1], u = (ux * sz - uz * sx) / D, v = (ux * rz - uz * rx) / D; if (u > -0.001 && u < 1.001 && v > -0.001 && v < 1.001) { p.cut.push(clamp(u, 0, 1)); q.cut.push(clamp(v, 0, 1)); } }
        for (const s of seg) { s.cut.sort((a, b) => a - b); for (let i = 0; i + 1 < s.cut.length; i++) { const [u, v] = [s.cut[i], s.cut[i + 1]]; if (v - u < 1e-3) continue; const p = k => t.at(lerp(s.a[0], s.b[0], k), lerp(s.a[1], s.b[1], k)); edge([p(u), p(v)], s.w, s); } }
      }
      yield; const W = [1.3, 1.8, 1.8, 2.3][era];
      for (const s of this.spurs) { edge(s.pts, s.w, { link: true }); this.roads.push({ pts: s.pts, w: s.w, kind: s.kind }); } // дороги к деревням, портам и рудникам
      for (const [a, b] of this.links) { const A = this.towns[a], B = this.towns[b], z = A.T + (era ? 6 : 5.6), arc = (p, q) => { const n = Math.max(2, Math.ceil(V.dist(p, q) * R / 1.2)), o = []; for (let i = 0; i <= n; i++) o.push(V.norm(V.lerp(p, q, i / n))); return o; }; edge(arc(A.at(0, z), B.at(0, z)), W, { link: true }); this.roads.push({ pts: arc(A.at(0, z - 0.3), B.at(0, z - 0.3)), w: W, kind: era }); }
      // куски одной улицы срастить: перекрёсток там, где есть выбор или крутой угол
      for (const n of G.nodes) if (n.out.length === 2) {
        let [[p, i], [q, j]] = n.out; if (p === q || p.link !== q.link || p.one !== q.one || Math.abs(p.w - q.w) > 0.01) continue; if (p.one && i > 0) [p, i, q, j] = [q, j, p, i];
        const x = i > 0 ? p.pts.slice().reverse() : p.pts, y = j > 0 ? q.pts : q.pts.slice().reverse(); if (V.dot(V.norm(V.sub(x[x.length - 1], x[x.length - 2])), V.norm(V.sub(y[1], y[0]))) < 0.9) continue;
        const e = { a: i > 0 ? p.b : p.a, b: j > 0 ? q.b : q.a, pts: x.concat(y.slice(1)), w: p.w, len: p.len + q.len, link: p.link, one: p.one }; for (const k of [p, q]) { k.gone = true; for (const m of [k.a, k.b]) m.out = m.out.filter(o => o[0] !== k); } n.out = []; join(e);
      }
      G.edges = G.edges.filter(e => !e.gone); for (const n of G.nodes) n.out = n.out.filter(o => !(o[0].one && o[1] < 0)); yield;
      // полосы: каждая улица в каждую сторону
      G.lanes = []; for (const e of G.edges) for (const way of e.one ? [1] : [1, -1]) {
        const p = way > 0 ? e.pts : e.pts.slice().reverse(), off = e.one ? 0 : e.w * LANE[era], L = poly(soft(p.map((d, i) => { const f = V.tangent(V.sub(p[Math.min(p.length - 1, i + 1)], p[Math.max(0, i - 1)]), d); return V.norm(V.mad(d, V.cross(f, d), off / R)); })), R);
        L.e = e; L.id = G.lanes.length; L.from = way > 0 ? e.a : e.b; L.to = way > 0 ? e.b : e.a; e[way > 0 ? 'fwd' : 'back'] = L; G.lanes.push(L); }
      for (const n of G.nodes) n.in = G.lanes.filter(l => l.to === n);
    },
    // какие повороты годятся каждому виду машин
    *plans() {
      const G = this.graph, R = this.R, era = this.n.era, kinds = FLEET[era], pulled = k => era < 2 || k === 'wagon'; this.net = {}; this.wide = Math.max(...kinds.map(k => WHEELS[k] ? WHEELS[k].w : 0.4)); let id = 0;
      const PAIRS = [[0.35, 0.35], [0.35, 0], [0, 0], [0, 0.35], [0.8, 1.3], [0.8, 1.9], [1.3, 1.9], [0, 1.9]]; // за сколько до угла начать поворот и через сколько закончить; широкие нужны длинным машинам
      const flat = (T, pts) => poly(pts.map(d => [...T.loc(d), 0]), 1);
      const SH = kinds.map(k => { const S = shape(k, pulled(k) ? PULL : 0); S.big = S.len * Math.max(...S.o.map(q => q.w)); return S; }), ok = kinds.map(() => new Set(G.lanes.map(l => l.id))), next = kinds.map(() => new Map()); let c = 0;
      for (const l of G.lanes) for (const T of this.towns) { // проезжает ли машина саму улицу
        const p = l.p.filter(d => Math.abs(d[0] - T.c[0]) * R < T.half + 2 && V.dist(d, T.c) * R < T.half + 2); if (p.length < 2) continue; const F = flat(T, p), obs = solid(T).filter(o => F.p.some((q, i) => { const n = F.p[i + 1] || q, u = V.sub(n, q), k = clamp(V.dot(V.sub(o.d, q), u) / (V.dot(u, u) || 1), 0, 1); return V.dist(V.mad(q, u, k), o.d) < 1 + (o.w + o.l) / 2; })); if (!obs.length) continue; const G2 = lay(F), B2 = flatten(obs); SH.forEach((S, i) => { if (F.len > S.len && !clear(S, G2, S.len, F.len, B2, 0.35)) ok[i].delete(l.id); }); if (++c % 6 === 0) yield; }
      yield;
      for (const n of G.nodes) if (n.in.length) {
        const T = this.near(n.d)[0], O = T.loc(n.d), near = V.dist(T.c, n.d) * R < T.half + 6 ? solid(T).filter(o => Math.hypot(o.d[0] - O[0], o.d[1] - O[1]) < 5 + (o.w + o.l) / 2) : [], line = l => Math.max(0.35, ...n.out.concat(n.in.map(q => [q.e])).filter(o => o[0] !== l.e).map(o => o[0].w / 2)) + 0.15;
        const wait = n.in.map(l => { const F = flat(T, cut(l, Math.max(0, l.len - 4), l.len)), s = F.len - line(l); return { l, d: at(F, s - 0.6), f: dirAt(F, s - 0.6), w: this.wide - 0.04, l1: 1.2 }; }).map(q => ({ lane: q.l, d: q.d, f: q.f, w: q.w, l: q.l1 })); // место тех, кто ждёт у перекрёстка
        const REACH = 7.2, tail = new Map(n.in.map(l => [l, flat(T, cut(l, Math.max(0, l.len - REACH), l.len))])), head = new Map(n.out.map(([e, way]) => { const l = way > 0 ? e.fwd : e.back; return [l, flat(T, cut(l, 0, Math.min(l.len, REACH)))]; }));
        for (const A of n.in) { const FA = tail.get(A), ds = line(A), all = near.concat(wait.filter(q => q.lane !== A)), a0 = at(FA, FA.len - 5), a1 = at(FA, FA.len), off = (o, p, q) => { const u = V.sub(q, p), k = clamp(V.dot(V.sub(o.d, p), u) / (V.dot(u, u) || 1), 0, 1); return V.dist(V.mad(p, u, k), o.d) < 1.5 + Math.hypot(o.w, o.l) / 2; };
          for (const [B, FB] of head) { if (B.e === A.e) continue; const turn = Math.acos(clamp(V.dot(dirAt(FA, FA.len - 0.4), dirAt(FB, 0.4)), -1, 1)); if (turn > 2.2) continue; const left = new Set(kinds.map((k, i) => i).filter(i => ok[i].has(A.id) && ok[i].has(B.id))), b0 = at(FB, 0), b1 = at(FB, 5), obs = flatten(all.filter(o => off(o, a0, a1) || off(o, a1, b0) || off(o, b0, b1)));
            for (const [x, y] of PAIRS) { if (!left.size) break; const qi = Math.min(ds + x, A.len * 0.45), qo = Math.min(ds + y, B.len * 0.45), sa = FA.len - qi, a = at(FA, sa), b = at(FB, qo), h = V.dist(a, b) * (0.33 + 0.06 * Math.min(1.6, turn / 1.57)), p1 = V.mad(a, dirAt(FA, sa - 0.15), h), p2 = V.mad(b, dirAt(FB, qo + 0.15), -h), pts = []; for (let i = 0; i <= 14; i++) { const k = i / 14, m = 1 - k; pts.push([0, 1].map(j => a[j] * m * m * m + 3 * p1[j] * m * m * k + 3 * p2[j] * m * k * k + b[j] * k * k * k).concat(0)); }
              const t0 = Math.min(4.6, sa), F = poly([...cut(FA, sa - t0, sa), ...pts.slice(1), ...cut(FB, qo, Math.min(FB.len, qo + 4.6)).slice(1)], 1), G2 = lay(F), len = poly(pts, 1).len; let tr = null;
              for (const i of [...left]) { const S = SH[i]; if (!clear(S, G2, Math.min(t0, Math.max(S.len, t0 - 0.6)), Math.min(F.len, t0 + len + S.len), obs, 0.3)) continue; if (!tr) { const p = pts.map(q => T.at(q[0], q[1])); p[0] = V.norm(at(A, A.len - qi)); p[14] = V.norm(at(B, qo)); tr = { id: id++, n, from: A, to: B, qi, qo, pts: p, stop: Math.max(ds, qi), F, a: t0 - 0.3, b: t0 + len, S }; } if (S.big > tr.S.big) tr.S = S; if (!next[i].has(A.id)) next[i].set(A.id, []); next[i].get(A.id).push(tr); left.delete(i); } } }
          if (++c % 3 === 0) yield; } }
      // выкинуть пути, которые кончаются ничем
      kinds.forEach((k, i) => { const N = next[i]; for (let go = true; go;) { go = false; for (const [a, l] of N) { const m = l.filter(t => N.has(t.to.id)); if (m.length < l.length) go = true; if (m.length) N.set(a, m); else N.delete(a); } } this.net[k] = N; });
    },
    // выбрать тягловое животное: местный травоядный вид подходящего роста
    beast() { if (this._b !== undefined || !this.fauna) return this._b || null; const l = this.fauna.list.filter(s => !s.pred && s.st.legs > 0 && s.st.height > 0.45 && !s.own).sort((a, b) => b.st.mass * (b.st.legs > 1 ? 2 : 1) - a.st.mass * (a.st.legs > 1 ? 2 : 1)); return this._b = l[0] || null; },
    beastSize(s) { return Math.min(clamp(2.3 / s.st.height, 0.7, 2.2), PULL / UM / s.st.length); },
    traffic() {
      const r = new Rng(hash(this.n.seed, 77)), e = this.n.era, P = this.pal, G = this.graph, busy = new Map(); const add = (k, n, E, o) => { for (let i = 0; i < n; i++) {
        const K = WHEELS[k] || { l: 0.9, w: 0.5 }, len = shape(k, o.beast ? PULL : 0).len, N = this.net[k], S = G.lanes.filter(l => N.has(l.id) && E.has(l.e) && l.len > len + 2.6), c = { k, v: 0, len: K.l, wd: K.w, top: 2.1, tint: r.pick([P.flag, P.flag2, ...P.cloth, P.wall[0], [0.6, 0.6, 0.62], [0.05, 0.05, 0.06]]), wait: 0, q: hash(this.n.seed, 7000 + this.cars.length + busy.size * 64), kind: r.int(4), phase: 0, gait: 0, run: 0, ...o };
        for (let j = 0; j < 40 && S.length; j++) { const l = S[r.int(S.length)], s = r.range(len + 0.9, Math.max(len + 0.9, l.len * 0.55)), b = busy.get(l) || []; if (s > l.len - 1.6 || b.some(([x, y]) => s > x - 0.5 && s - len < y + 0.5)) continue; busy.set(l, [...b, [s - len, s]]); Object.assign(c, { cum: [], p: [], s, todo: [], last: l, from: 0, e: l.e, turns: 0 }); this.extend(c); this.seat(c); this.cars.push(c); break; } } };
      const near = (a, b) => { const o = this.towns.filter((t, i) => i === a || i === b), by = q => o.some(t => V.dist(t.c, q.pts[0]) * this.R < t.half + 2); return new Set(G.edges.filter(q => q.link ? (o.length > 1 || o[0].kind) && q.len < 90 && by(q) : by(q))); }, groups = this.links.slice(); this.cities.forEach((t, i) => { if (!groups.some(l => l.includes(i))) groups.push([i, i]); });
      for (const [a, b] of groups) { const E = near(a, b); if (!E.size) continue;
        if (e === 0) add('travois', 2, E, { top: 0.75, beast: 1, walk: 1 }); else if (e === 1) { add('cart', 4, E, { top: 0.85, beast: 1, drive: 1 }); add('wagon', 2, E, { top: 0.8, beast: 1, drive: 1 }); add('rider', 3, E, { top: 1.25, beast: 2, drive: 1, kind: 2 }); } else if (e === 2) { add('steamcar', 6, E, { top: 1.7, drive: 1, kind: 3 }); add('tram', 2, E, { top: 1.5 }); add('wagon', 3, E, { top: 0.9, beast: 1, drive: 1, kind: 0 }); } else { add('sedan', 15, E, { top: 2.6 }); add('van', 5, E, { top: 2.4 }); add('bus', 3, E, { top: 2.1 }); add('truck', 4, E, { top: 2.1 }); } }
      // деревни, порты, рудники — по машине-другой; на долгом тракте — караван
      for (const t of this.towns) if (t.kind) { const E = near(t.i, t.i); if (E.size) for (const [k, n, o] of [[['travois', 1, { top: 0.75, beast: 1, walk: 1 }]], [['wagon', 1, { top: 0.8, beast: 1, drive: 1 }], ['rider', 1, { top: 1.25, beast: 2, drive: 1, kind: 2 }]], [['wagon', 1, { top: 0.9, beast: 1, drive: 1, kind: 0 }], ['steamcar', 1, { top: 1.7, drive: 1, kind: 3 }]], t.kind === 'airport' ? [['bus', 1, { top: 2.1 }], ['sedan', 2, { top: 2.6 }]] : [['truck', 1, { top: 2.1 }], ['van', 1, { top: 2.4 }]]][e]) add(k, n, E, o); }
      for (const s of this.spurs) if (s.tract) { const E = new Set(G.edges.filter(q => q.link && q.len > 60)); if (E.size) for (const [k, n, o] of [[['travois', 3, { top: 0.75, beast: 1, walk: 1 }]], [['wagon', 4, { top: 0.8, beast: 1, drive: 1 }], ['rider', 2, { top: 1.25, beast: 2, drive: 1, kind: 2 }]]][e] || []) add(k, n, E, o); }
    },
    // продлить путь машины: остаток улицы и следующий поворот
    extend(c, not, room) { // not — куда не вышло, room — сколько осталось до перекрёстка
      const add = pts => { for (const d of pts) { const n = c.p.length; if (!n) { c.p.push(d); c.cum.push(0); continue; } const l = V.dist(d, c.p[n - 1]) * this.R; if (l > 1e-3) { c.p.push(d); c.cum.push(c.cum[n - 1] + l); } } };
      while (!c.cum.length || c.cum[c.cum.length - 1] - c.s < 10 || c.todo.every(q => q.held)) { let l = this.net[c.k].get(c.last.id); if (not) { const m = l.filter(t => t !== not && t.qi <= room); if (m.length) l = m; not = null; } const t = l[hash(c.q, ++c.turns) % l.length]; add(cut(c.last, c.from, c.last.len - t.qi)); const s0 = c.cum[c.cum.length - 1]; add(t.pts); c.todo.push({ t, c, s0, stop: s0 - (t.stop - t.qi), s1: c.cum[c.cum.length - 1], held: false }); c.last = t.to; c.from = t.qo; }
      const k = c.cum.findIndex(s => s > c.s - 6) - 1; if (k > 40) { c.p.splice(0, k); c.cum.splice(0, k); }
    },
    // где сейчас каждая часть машины
    seat(c) { const b = c.beast && this.beast(), pull = b ? b.st.length * UM * this.beastSize(b) : 0; if (!c.S || c.pull !== pull) { c.pull = pull; c.S = shape(c.k, pull || (c.k === 'rider' ? 0.9 : 0)); } c.box = pose(c.S, c, c.s, 1 / this.R); for (const q of c.box) { q.d = V.norm(q.d); q.f = V.tangent(q.f, q.d); } const m = c.box[c.box.length - 1]; c.d = m.d; c.f = m.f; },
    parts(c) { return c.box.map(q => [q.d, q.f, q.w, q.l, q.k]); },
    // пересекаются ли два проезда через перекрёсток: сравниваем всё, что заметут самые большие из машин, которым они годятся
    cross(a, b) { if (a.from === b.from) return false; const m = this.met || (this.met = new Map()), k = a.id < b.id ? a.id * 65536 + b.id : b.id * 65536 + a.id; let v = m.get(k); if (v === undefined) { const sweep = t => { if (!t.area) { t.area = []; for (let s = t.a; s < t.b + t.S.len; s += 0.4) for (const q of pose(t.S, t.F, s, 1)) if (s >= q.l) t.area.push({ ...q, w: q.w + 0.08, l: q.l + 0.1 }); } return t.area; }, B = sweep(b); v = sweep(a).some(p => B.some(q => hit(p, q))); m.set(k, v); } return v; },
    // машины и поезда рядом с городом — в его плоскости, чтобы жители смотрели по сторонам
    watch(T) {
      const near = T.half + 8, S = 4, n = Math.ceil(near * 2 / S), W = T.wheels || (T.wheels = Array.from({ length: n * n }, () => [])), cell = v => clamp(Math.floor((v + near) / S), 0, n - 1); for (const l of W) l.length = 0; T.guides = T.guides || []; T.guides.length = 0; // клетки по 4: каждый смотрит только на тех, кто рядом
      const add = (d, f, w, l, v) => { const [x, z] = T.loc(d), fx = V.dot(f, T.X), fz = V.dot(f, T.Z), k = Math.hypot(fx, fz) || 1, q = { x, z, fx: fx / k, fz: fz / k, w: w / 2, l: l / 2, v }, e = l / 2 + 0.85, g = v > 0.12 ? v * 1.3 : 0, x1 = x + q.fx * g, z1 = z + q.fz * g; i0 = cell(Math.min(x, x1) - e), i1 = cell(Math.max(x, x1) + e), j1 = cell(Math.max(z, z1) + e); for (let j = cell(Math.min(z, z1) - e); j <= j1; j++) for (let i = i0; i <= i1; i++) W[j * n + i].push(q); };
      for (const c of this.cars) if (V.dist(c.d, T.c) * this.R < near) for (const q of c.box) if (q.k !== 'вожатый') add(q.d, q.f, q.w, q.l, c.v); else T.guides.push([c, q]); /* возчик — такое же тело, как прохожий */ for (const t of this.trains) for (const [k, off] of t.cars) { const p = this.along(t.L, (t.s - off + t.L.len) % t.L.len), K = WHEELS[k]; if (V.dist(p.d, T.c) * this.R < near) add(p.d, p.f, K.w, K.l, t.v); }
    },
    wheels(T, a) { const near = T.half + 8, n = Math.ceil(near * 2 / 4), i = Math.floor((a.x + near) / 4), j = Math.floor((a.z + near) / 4); return i < 0 || j < 0 || i >= n || j >= n ? NONE : T.wheels[j * n + i]; },
    // 0 — подождать у дороги, [x, z] — куда свернуть, null — путь свободен
    heed(T, a, ux, uz, dt) {
      const D = a.dev && a.dev[2] > this.t ? a.dev : null, late = D && this.t - D[3] > 6; /* с выбранной стороны не сворачивает; за 6 секунд не вышло — пробует другую */ let wait = false, way = null; const gap = a.slim > this.t ? 0.05 : 0.16; for (const q of this.wheels(T, a)) { const x = a.x - q.x, z = a.z - q.z, at = k => [(x + ux * k) * q.fx + (z + uz * k) * q.fz, (x + ux * k) * q.fz - (z + uz * k) * q.fx], [u, v] = at(0), [u1, v1] = at(0.22), w = q.w + gap, l = q.l + gap;
        if (Math.abs(u1) < l && Math.abs(v1) < w) { const go = ux * q.fx + uz * q.fz, on = D ? (D[0] * q.fx + D[1] * q.fz) * (late ? -1 : 1) : 0, side = D ? (D[0] * q.fz - D[1] * q.fx) * (late ? -1 : 1) : 0, keep = Math.abs(side) > 0.3, k = q.v < 0.1 && Math.abs(on) > 0.3 ? Math.sign(on) : go > 0.6 && q.v < 0.1 ? 1 : -1, s = Math.sign(keep ? side : v || 1), m = Math.abs(v) < w ? 0.6 : 0; if (Math.abs(u) < l) way = [q.fx * k + q.fz * s * m, q.fz * k - q.fx * s * m]; else { const e = ux * q.fz - uz * q.fx, s1 = !keep && Math.abs(e) > 0.2 ? Math.sign(e) : s; way = [q.fz * s1, -q.fx * s1]; } }
        else if (q.v > 0.12) { const n = q.l + 0.3 + q.v * 1.3, on = (u, v) => u > 0 && u < n && Math.abs(v) < w; if (!on(u, v) && [0.2, 0.4, 0.6].some(k => on(...at(k)))) wait = true; } }
      if (way) { if (this.t - a.at > 2.5) a.slim = this.t + 5; /* две стоящие машины гонят навстречу друг другу — протискивается между ними боком */ const k = Math.hypot(...way); way[0] /= k; way[1] /= k; a.dev = [way[0], way[1], this.t + 1.4, D && !late ? D[3] : this.t]; return way; } /* между двумя стоящими машинами не мечется: какую сторону выбрал, той и держится */ if (wait && !(a.bold > this.t)) { a.at = this.t; a.shy = (a.shy || 0) + dt; if (a.shy > 6) { a.shy = 0; a.bold = this.t + 2; } return 0; } if (!wait) a.shy = 0; return null;
    },
    // задели стоящего — он отступает в сторону
    aside(T, a, dt) { for (const q of this.wheels(T, a)) { const x = a.x - q.x, z = a.z - q.z, u = x * q.fx + z * q.fz, v = x * q.fz - z * q.fx, gap = a.slim > this.t ? 0.05 : 0.12, U = q.l + gap - Math.abs(u), W = q.w + gap - Math.abs(v); if (U <= 0 || W <= 0) continue; const st = Math.min(Math.min(U, W), dt * (1.5 + q.v)), s = Math.sign((U < W ? u : v) || 1) * st; if (U < W) { a.x += q.fx * s; a.z += q.fz * s; } else { a.x += q.fz * s; a.z -= q.fx * s; } } },
    drive(dt, eye) {
      const R = this.R, L = this.cars.filter(c => V.dist(c.d, eye) * R < 190), F = this.fauna, folk = []; for (const T of this.towns) if (T.awake) for (const a of T.agents) if (!a.hide && !a.ride && T.get(a.x, a.z) === ROAD) folk.push(a.dir);
      const inBox = (p, q, w, f) => { const x = (p[0] - q.d[0]) * R, y = (p[1] - q.d[1]) * R, z = (p[2] - q.d[2]) * R, u = x * q.f[0] + y * q.f[1] + z * q.f[2], e = f ? Math.max(0.1, w * Math.sqrt(Math.max(0, 1 - V.dot(q.f, f) ** 2))) : 0.1; return Math.abs(u) < q.l / 2 + e && x * x + y * y + z * z - u * u < (q.w / 2 + w) ** 2; }; // f — куда едем: того, кто свернул и стоит поперёк, можно задеть и за край
      for (const c of L) {
        const wd = Math.max(...c.S.o.map(q => q.w)) / 2 + 0.05, pts = [], others = L.filter(b => b !== c && Math.abs(b.d[0] - c.d[0]) * R < 9 && V.dist(b.d, c.d) * R < 9); let want = c.halt > this.t ? 0 : c.top * (c.e.link ? c.beast ? 1.1 : 1.5 : 1); /* halt — встала у мастерской: снимают груз (js/craft.js) */
        const far = Math.min(5, 0.9 + c.v * 1.7); for (let u = 0.12; u < far; u += 0.3) pts.push([u, at(c, c.s + u)]);
        // не врезаться: в попутных, в прохожих и в зверей на дороге
        const stop = (test, k) => { for (const [u, p] of pts) if (test(p)) { want = Math.min(want, Math.max(0, (u - 0.4) * k)); return; } }, f = c.box[0].f;
        for (const b of others) if (V.dot(b.f, f) > -0.5) stop(p => b.box.some(q => inBox(p, q, wd, f)), 1.4); const pass = (d, r) => { if (Math.abs(d[0] - c.box[0].d[0]) * R < 5.5) stop(p => V.dist(p, d) * R < r + wd, 1.1); }; for (const d of folk) pass(d, 0.14); if (F && c.e.link) for (const a of F.animals) if (a.hp > 0) pass(a.dir, 0.35);
        // в поворот — медленнее
        const bend = V.dot(V.norm(V.sub(at(c, c.s + 0.5), at(c, c.s))), V.norm(V.sub(at(c, c.s + 1.1), at(c, c.s + 0.6)))); if (bend < 0.985) want = Math.min(want, c.beast ? 0.7 : 1.15);
        // перекрёсток занимают, только если путь через него свободен, а за ним хватит места на всю машину
        const i = c.todo.findIndex(q => !q.held), q = c.todo[i], left = q.stop - c.s;
        if (left < 0.9 + c.v * c.v * 0.2) { const take = [q]; for (let j = i + 1; j < c.todo.length && c.todo[j].stop - take[take.length - 1].s1 < c.S.len + 0.2; j++) take.push(c.todo[j]); const end = take[take.length - 1].s1; let free = take.every(m => !m.t.n.hold.some(h => h.c !== c && this.cross(h.t, m.t)));
          for (let u = 0.2; free && u < c.S.len + 0.5; u += 0.4) { const p = at(c, end + u); if (others.some(b => b.v < 0.4 && V.dot(b.f, f) > -0.9 && b.box.some(m => inBox(p, m, wd)))) free = false; }
          if (free) { for (const m of take) { m.held = true; m.t.n.hold.push(m); } c.wait = 0; } else { want = Math.min(want, Math.max(0, (left - 0.06) * 1.6)); c.wait += dt; if (c.wait > 7 && c.s < q.stop + 0.1) { c.wait = 0; const j = c.cum.findIndex(s => s > c.s); c.p.length = c.cum.length = j; c.todo.length = i; c.last = q.t.from; c.from = c.last.len - q.t.qi - (q.s0 - c.cum[j - 1]); this.extend(c, q.t, q.t.qi + q.s0 - c.s - 0.05); } } } // долго ждём — поедем другой дорогой
        c.v = want < c.v ? Math.max(want, c.v - dt * 4.5) : Math.min(want, c.v + dt * (c.beast ? 0.7 : 1.5)); c.s += c.v * dt;
        for (const m of c.todo) if (m.held && !m.in && c.s > m.s1) { m.in = true; c.e = m.t.to.e; } while (c.todo[0].in && c.s - c.S.len > c.todo[0].s1 + 0.1) { const m = c.todo.shift(); m.t.n.hold = m.t.n.hold.filter(h => h !== m); }
        this.extend(c); this.seat(c); const b = c.beast && this.beast();
        if (b) { const s = b.st, z = this.beastSize(b), vm = c.v / (UM * z), leg = Math.max(0.25, s.height * 0.45); c.gait = lerp(c.gait, clamp(vm / 0.5, 0, 1), dt * 6); c.run = lerp(c.run, clamp(vm / s.speed * 1.5 - 0.45, 0, 1), dt * 4); c.phase = (c.phase + vm * dt / (leg * lerp(1.2, 3.1, c.run))) % 1000; }
      }
    }
  });
  // постройки кружками, для объезда: длинные — цепочкой
  const posts = T => T.posts || (T.posts = solid(T).flatMap(q => { const r = Math.min(q.w, q.l) / 2, n = Math.max(1, Math.ceil(Math.max(q.w, q.l) / r / 2)), long = q.l > q.w, L = Math.max(q.w, q.l) - r * 2; return Array.from({ length: n }, (_, i) => { const s = n > 1 ? (i / (n - 1) - 0.5) * L : 0; return [q.d[0] + (long ? q.f[0] : q.f[1]) * s, q.d[1] + (long ? q.f[1] : -q.f[0]) * s, r]; }); }));
  KS.Traffic = { FLEET, shape, pose, poly, at, hit, solid, posts };
})(typeof window === 'undefined' ? globalThis : window);
