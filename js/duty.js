/* Дела городов: то же дерево решений, что и на особых планетах (js/mind.js), но для народов эпох. Распорядок дня остаётся в js/civ.js,
   а здесь — события вокруг, поручения вождя, старосты и мэра, стража на стене, фонарщики, смены, торг и ноши, которые остаются там, куда их принесли.
   Живёт только рядом с камерой, в сохранение не пишется. */
(root => {
  'use strict';
  const KS = root.KS, { V, Rng, hash, hash01, clamp, lerp } = KS, { choose, play, NEWS } = KS.Mind, { WALL, ROAD, WALK, KEEP } = KS.Civ, { sin, cos, hypot } = Math, TAU = Math.PI * 2;
  const wrap = a => Math.atan2(sin(a), cos(a)), HEAD = { chief: 0, elder: 1, mayor: 2 }, REACT = { падение: ['laugh', 'point', 'think'], грохот: ['point', 'think', 'scare'], удар: ['look'], вспышка: ['point', 'look'], крик: ['look', 'point'], песня: ['clap', 'cheer'], радость: ['clap', 'cheer', 'laugh'], беда: ['scare', 'cower'] };
  const FEEL = { падение: 'wonder', грохот: 'wonder', удар: 'wonder', вспышка: 'wonder', крик: 'wonder', песня: 'joy', радость: 'joy', беда: 'fear' };

  // --- Дело, ради которого житель отложил распорядок: генератор, как в пьесах. Кончилось — возвращается к тому, что было в планах
  class Job {
    constructor(C, T, a, say, gen) { this.C = C; this.T = T; this.a = a; this.say = say; this.do = null; this.face = null; this.tool = null; this.plan = null; this.slide = false; this.run = play(gen(this)); }
    *to(x, z, sp, say) { const { C, T, a } = this; if (say) this.say = say; this.do = null; a.look = null; let ok; const e = C.t + 4; while (!(ok = T.send(a, x, z, sp || 0.6))) { if (ok === null || C.t > e) return false; yield 0.05; } let l = 0, u = a.x, w = a.z; for (const p of a.path || []) { l += hypot(p[0] - u, p[1] - w); [u, w] = p; } const end = C.t + Math.max(50, 12 + 1.7 * l / (sp || 0.6)); yield () => !a.path || C.t > end ? 1 : undefined; a.path = null; return hypot(a.x - x, a.z - z) < 0.7; }
    *act(name, secs, say, face) { this.do = name; if (say) this.say = say; if (face !== undefined) this.face = face; yield secs; }
    at(p) { this.a.look = p ? [p.x === undefined ? p[0] : p.x, p.z === undefined ? p[1] : p.z] : null; return this; }
    // поднять с земли и положить: рука доходит до вещи раньше, чем вещь трогается
    *pick(q) { const { C, T, a } = this, t0 = C.t; this.at(q); yield 0.3; this.do = () => ['take', null, clamp((C.t - t0 - 0.3) / 1.2, 0, 1)]; yield 0.55; const i = T.drops.indexOf(q); if (i < 0) return false; T.drops.splice(i, 1); a.carry = q.k; yield 0.6; this.do = null; return true; }
    *put(x, z, o) { const { C, T, a } = this, k = a.carry; if (!k) return null; this.at([x, z]); yield 0.35; const t0 = C.t; this.do = () => ['put', null, clamp((C.t - t0) / 1.1, 0, 1)]; yield 0.55; a.carry = null; const q = lay(T, k, x, z, a.h, o); yield 0.55; this.do = null; return q; }
    // вдоль готовой линии без поиска дороги: по стене и сквозь дверь башни
    *glide(L, v) { const { C, a } = this; this.slide = true; a.path = null; a.look = null; for (const [x, z] of L) { let t = C.t; yield n => { const dt = Math.min(0.1, Math.max(0, n - t)); t = n; const u = x - a.x, w = z - a.z, l = hypot(u, w); if (l < 0.02) return 1; const h = Math.atan2(u, w), d = wrap(h - a.h); a.h += clamp(d, -5 * dt, 5 * dt); if (Math.abs(d) > 0.7) return undefined; const s = Math.min(l, v * dt); a.x += u / l * s; a.z += w / l * s; return l - s < 0.02 ? 1 : undefined; }; } this.slide = false; }
  }
  const lay = (T, k, x, z, h, o) => { const q = { k, x, z, h: h || 0, up: 0, t: T.civ.t, fall: false, door: -1, heap: false, ...o }; T.drops.push(q); if (T.drops.length > 70) T.drops.shift(); return q; };
  // свободен ли житель для нового дела
  const idle = (T, a) => !a.hide && !a.ride && !a.trip && !a.talk && !a.duty && !a.line && !a.chair && !a.jolt && !a.dead0 && !a.gate && !(a.flee > T.civ.t) && a.act !== 'ball' && a.act !== 'queue' && hypot(a.x, a.z) < T.T + 1;
  function give(C, T, a, say, gen, force) { if (!force && !idle(T, a)) return null; C.free(a); a.started = false; a.path = null; a.until = 0; a.heed = null; a.act = 'duty'; return a.duty = new Job(C, T, a, say, gen); }
  const end = (C, a) => { const j = a.duty; a.duty = null; a.path = null; a.act = 'idle'; a.until = C.t + 0.1; a.look = null; a.deck = null; a.sill = false; if (j && j.plan) a.plan = j.plan; if (!a.plan.length || !a.plan[0].carry) a.carry = null; };
  const beside = (C, T, p, x, z, r) => { const g0 = Math.atan2(x - p[0], z - p[1]); for (const g of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, 3.1]) { const u = p[0] + sin(g0 + g) * r, w = p[1] + cos(g0 + g) * r, o = T.get(u, w); if (o !== WALL && o >= 0 && !(o === ROAD && T.era > 1) && C.clear(T, u, w, 0.12)) return [u, w]; } return null; };

  // --- порог: в дом входят, а не исчезают у стены
  const inner = b => [b.door[0] - b.fx * 0.62, b.door[1] - b.fz * 0.62];
  function enter(a, b) { const p = inner(b); a.gate = { x0: a.x, z0: a.z, x: p[0], z: p[1], k: 0, h: Math.atan2(-b.fx, -b.fz), into: true }; a.inB = b; a.sill = true; a.hide = false; }
  function leave(a) { const b = a.inB; a.hide = false; a.inB = null; if (!b || hypot(a.x - b.door[0], a.z - b.door[1]) > 1.4) return false; const p = inner(b); a.x = a.ox = p[0]; a.z = a.oz = p[1]; a.h = a.oh = Math.atan2(b.fx, b.fz); a.gate = { x0: p[0], z0: p[1], x: b.door[0], z: b.door[1], k: 0, h: a.h, into: false }; a.sill = true; return true; }
  function gate(a, dt) { const g = a.gate, d = wrap(g.h - a.h); a.look = null; a.h += clamp(d, -5 * dt, 5 * dt); if (g.into && Math.abs(d) > 0.6 && !g.k) return; const l = hypot(g.x - g.x0, g.z - g.z0) || 1; g.k = Math.min(1, g.k + 0.5 * dt / l); a.x = lerp(g.x0, g.x, g.k); a.z = lerp(g.z0, g.z, g.k); if (g.k >= 1) { a.gate = null; a.sill = false; if (g.into) { a.hide = true; a.carry = null; } } }

  // --- дерево жителя: верхнее прерывает нижнее
  const LIVE = [
    ['опасность: ранен', q => q.a.dead0, q => { drop(q); q.a.act = 'hurt'; q.a.v = 0; return 'опасность'; }],
    ['опасность: хищник', q => q.a.flee > q.C.t && q.out, q => { drop(q); q.a.act = 'flee'; q.C.runHome(q.T, q.a); q.C.step1(q.T, q.a, q.dt); return 'опасность'; }],
    ['порог', q => q.a.gate, q => { if (!KS.Bodies.held(q.a, q.C.t)) gate(q.a, q.dt); return 'дело'; }],
    ['дело: поход', q => q.a.trip, q => { q.C.step1(q.T, q.a, q.dt); return 'дело'; }],
    ['событие', q => q.a.duty, q => { const { C, T, a, dt } = q, j = a.duty; if (KS.Bodies.held(a, C.t)) { a.v = 0; return 'столкновение'; } a.act = 'duty'; KS.Mind.go(j.run, C.t); if (a.duty !== j) return 'событие'; if (j.run.over) { end(C, a); return 'событие'; } if (!j.slide) C.step1(T, a, dt); return 'событие'; }],
    ['отдых: беседа', q => q.a.talk, q => { q.C.chat(q.T, q.a, q.dt); return 'отдых'; }],
    ['дело: распорядок', () => true, q => { const { C, T, a, dt } = q; if (a.flee) { a.flee = 0; a.plan = []; a.path = null; a.until = 0; } C.day(T, a, dt); return 'дело'; }]
  ];
  const drop = q => { if (q.a.duty) { q.a.duty = null; q.a.deck = null; q.a.carry = null; } q.a.gate = null; q.a.sill = false; }, Q = {};
  const live = (C, T, a, dt, out) => { Q.C = C; Q.T = T; Q.a = a; Q.dt = dt; Q.out = out; return choose(LIVE, Q); };

  // --- вести
  function tell(T, kind, x, z, who, o) { if (!T.news || !T.awake) return; for (const q of T.news) if (q.kind === kind && hypot(q.x - x, q.z - z) < 2 && T.civ.t - q.t < 2.5) return; T.news.push({ kind, x, z, who: who || null, t: T.civ.t, done: false, ...o }); note(T, 'весть: ' + kind); }
  const note = (T, k) => { const n = T.tally || (T.tally = {}); n[k] = (n[k] || 0) + 1; };
  function hear(C, T) {
    const t = C.t; for (const q of T.news) { if (q.done || t < q.t + 0.12) continue; q.done = true; const N = NEWS[q.kind], L = []; for (const a of T.agents) { if (a === q.who || a.hide || a.ride || a.trip || a.gate || a.jolt && a.jolt.k > 1) continue; const d = hypot(a.x - q.x, a.z - q.z); if (d < N.r) L.push([d, a]); } L.sort((x, y) => x[0] - y[0]); const calls = q.who && (q.kind === 'падение' || q.kind === 'грохот'); if (calls) { const i = L.findIndex(e => !e[1].kid && !(e[1].calmT > t) && idle(T, e[1])); if (i > 0) L.unshift(L.splice(i, 1)[0]); } let n = 0;
      for (const [d, a] of L) { const w = hash01(a.q, Math.floor(t * 3)), t0 = t + 0.1 + d * 0.07 + 0.35 * w, A = REACT[q.kind], how = A[Math.floor(w * A.length)]; if (n < N.n && !(a.calmT > t)) { n++; a.calmT = t + 9 + 8 * w; note(T, 'отклик: ' + q.kind); if (n === 1 && calls && !a.kid && give(C, T, a, 'спешит на помощь', j => help(j, q))) continue; if (n < 3 && (q.kind === 'грохот' || q.kind === 'крик') && a.path && give(C, T, a, 'идёт посмотреть', j => gawk(j, q, how))) continue; a.heed = { t0, till: t0 + N.stay * (0.8 + 0.6 * w), x: q.x, z: q.z, face: q.kind === 'падение' && n === 2 ? 'joy' : FEEL[q.kind], do: how }; if (a.path && !a.trip) a.hold = Math.max(a.hold || 0, a.heed.till - 0.4); } else if (w < 0.62 && !(a.heed && a.heed.do)) a.heed = { t0, till: t0 + N.stay * (0.5 + 0.5 * w), x: q.x, z: q.z, face: FEEL[q.kind], do: null }; } }
    while (T.news.length && t - T.news[0].t > 4) T.news.shift();
  }
  function* help(j, q) { const { C, T, a } = j, v = q.who; j.at(q); j.face = 'wonder'; yield 0.35; const b = beside(C, T, [v ? v.x : q.x, v ? v.z : q.z], a.x, a.z, 0.55); if (!b || !(yield* j.to(b[0], b[1], 1.1, 'спешит на помощь'))) return; j.at(v || q); if (q.help) { q.help(a); yield* j.act('heft', 1.6, 'помогает поднять', null); } else { yield* j.act('reach', 1.1, 'помогает подняться', null); yield* j.act('give', 1); if (v && !v.hide) v.heed = { t0: C.t, till: C.t + 1.8, x: a.x, z: a.z, face: 'joy', do: 'bow' }; } yield* j.act('listen', 1.1, 'помог', 'joy'); note(T, 'помог'); }
  function* gawk(j, q, how) { const { C, T, a } = j, b = beside(C, T, [q.x, q.z], a.x, a.z, 1 + 0.6 * hash01(a.q, 3)); j.at(q); j.face = 'wonder'; yield 0.4; if (b && hypot(b[0] - a.x, b[1] - a.z) > 0.5) yield* j.to(b[0], b[1], 0.75, 'идёт посмотреть'); j.at(q); yield* j.act(how, 2 + 2.5 * hash01(a.q, 5), 'разглядывает, что случилось'); }

  // --- случайные встречи: раз в 20–40 секунд где-то на виду
  function meet(C, T) {
    const t = C.t, r = T.luck, L = T.agents.filter(a => a.path && !a.kid && idle(T, a) && !(a.calmT > t) && V.dist(a.dir, C.eye || T.c) * C.R < 40); if (!L.length) { T.meetT = t + 5; return; } const a = L[r.int(L.length)], k = r.next(), c = L.find(q => q.carry);
    if (c && k < 0.45) { note(T, 'встреча'); c.calmT = t + 40; give(C, T, c, 'выронил ношу', spill); return; }
    let b = null, m = 5; for (const q of L) if (q !== a) { const d = hypot(q.x - a.x, q.z - a.z); if (d < m) { m = d; b = q; } } if (b && k < 0.78) { note(T, 'встреча'); a.calmT = b.calmT = t + 45; argue(C, T, a, b, r.next() < 0.5); return; }
    note(T, 'встреча'); a.calmT = t + 60; KS.Bodies.jolt(a, 3, [0.3, 1], 0, t); C.hits[3]++; if (C.noise) C.noise(3, a, a.dir, a.bm); tell(T, 'падение', a.x, a.z, a);
  }
  function* spill(j) {
    const { C, T, a } = j, k = a.carry || (a.plan[0] && a.plan[0].carry); if (!k) return; a.carry = null; const g = a.h + 0.5, q = lay(T, k, a.x + sin(g) * 0.5, a.z + cos(g) * 0.5, a.h + 1, { fall: true }); let pal = null; tell(T, 'грохот', q.x, q.z, a, { help: h => { pal = h; } }); j.at(q); yield* j.act('scare', 0.9, 'выронил ношу', 'sad'); j.do = 'think'; const e = C.t + 5; yield () => pal || C.t > e ? 1 : undefined; j.face = null; if (pal) j.say = 'поднимает вдвоём'; yield* j.pick(q); note(T, pal ? 'помог с ношей' : 'поднял сам'); if (pal) { j.at(pal); yield* j.act(null, 0.8, 'благодарит', 'joy'); }
  }
  function argue(C, T, a, b, mad) {
    const S = { over: false, met: false }; if (!give(C, T, b, 'обернулся на оклик', function* (j) { j.at(a); j.do = 'listen'; const e = C.t + 30; yield () => S.over || C.t > e ? 1 : undefined; })) return; const J = b.duty;
    if (!give(C, T, a, 'окликнул соседа', function* (j) {
      const p = beside(C, T, [b.x, b.z], a.x, a.z, 0.62), W = mad ? 'спорит' : 'болтает'; if (p && (yield* j.to(p[0], p[1], 0.7))) { j.at(b); J.at(a); yield* j.act(mad ? 'point' : 'greet', 1.1, W, mad ? 'anger' : 'joy'); J.face = j.face; J.say = W; for (let n = 3 + T.luck.int(3); n--;) { const me = T.luck.next() < 0.5 ? j : J, he = me === j ? J : j, d = 1.4 + 1.6 * T.luck.next(); he.do = mad ? 'think' : T.luck.next() < 0.3 ? 'laugh' : 'listen'; yield* me.act(mad ? ['shout', 'point', 'talk'][T.luck.int(3)] : ['talk', 'point', 'speech'][T.luck.int(3)], d); }
        if (mad && T.luck.next() < 0.35) { yield* j.act('push', 0.35, 'толкнул соседа'); KS.Bodies.jolt(b, 2, [sin(a.h) * -cos(b.h) + cos(a.h) * sin(b.h), sin(a.h) * sin(b.h) + cos(a.h) * cos(b.h)], 0, C.t); tell(T, 'удар', b.x, b.z, b); yield 1.3; } else { J.do = 'bow'; yield* j.act(mad ? 'bow' : 'hail', 1.2, mad ? 'помирились' : 'прощается', 'joy'); } note(T, mad ? 'спор' : 'беседа'); } S.over = true;
    })) S.over = true;
  }

  // --- вещи остаются там, куда их принесли; потом их заносят в дом
  function deliver(C, T, a, p) {
    if (!T.drops || !p.carry || a.kid) return false; const rest = a.plan.slice(1); if (p.heap) { const L = T.drops.filter(q => q.heap), H = T.heap; if (!H || L.length > 8) return false; const s = SLOT[[0, 1, 2, 3, 4, 5, 6, 7, 8].find(i => !L.some(q => q.n === i))], n = SLOT.indexOf(s); const j = give(C, T, a, 'складывает припасы', function* (j) { a.carry = p.carry; yield* j.put(H.x + s[0], H.z + s[1], { heap: true, n, up: s[2] }); yield* j.act('dust', 0.9, 'отнёс в общую кучу'); note(T, 'в куче'); }, true); j.plan = rest; a.carry = p.carry; return true; }
    const b = p.b; if (!b || T.drops.filter(q => q.door === b.id).length > 2) return false; for (const [s, l] of [[0.62, -0.05], [-0.62, -0.05], [0.95, 0], [-0.95, 0]]) { const x = b.door[0] + b.fz * s + b.fx * l, z = b.door[1] - b.fx * s + b.fz * l, o = T.get(x, z); if (o === WALL || o < 0 || o === ROAD || T.drops.some(q => hypot(q.x - x, q.z - z) < 0.3) || !C.clear(T, x, z, 0.16)) continue; const j = give(C, T, a, 'складывает у порога', function* (j) { a.carry = p.carry; yield* j.put(x, z, { door: b.id }); yield* j.act('dust', 0.9); note(T, 'у порога'); }, true); j.plan = rest; a.carry = p.carry; return true; } return false;
  }
  const SLOT = [0, 1, 2, 3, 4].map(i => [sin(i * TAU / 5) * 0.3, cos(i * TAU / 5) * 0.3, 0]).concat([0, 1, 2].map(i => [sin(i * TAU / 3 + 0.5) * 0.16, cos(i * TAU / 3 + 0.5) * 0.16, 0.2]), [[0, 0, 0.38]]);
  // входит в дом, а у порога что-то лежит: занесёт. Готовит — возьмёт из кучи
  function fetch(C, T, a, p) {
    if (!T.drops || a.kid || a.carry || a.duty) return false; let q = null; if (p.act === 'cook') { if (!T.heap || hypot(T.heap.x - a.x, T.heap.z - a.z) > 6) return false; const L = T.drops.filter(q => q.heap); if (L.length < 3) return false; q = L.sort((x, y) => y.n - x.n)[0]; } else if (p.b) q = T.drops.find(q => q.door === p.b.id && C.t - q.t > 6 && !q.by); if (!q) return false; q.by = a; const plan = a.plan.map((e, i) => i ? e : { ...e, carry: q.k, got: true });
    const j = give(C, T, a, p.act === 'cook' ? 'берёт из общей кучи' : 'заносит в дом', function* (j) { const b = beside(C, T, [q.x, q.z], a.x, a.z, 0.45); if (!b || !(yield* j.to(b[0], b[1], 0.6)) || !(yield* j.pick(q))) { q.by = null; j.plan = plan.slice(1); return; } note(T, 'занесли'); }, true); j.plan = plan; return true;
  }

  // --- вождь, староста, мэр
  const WORK = new Set(['scrape', 'chop', 'dry', 'pick', 'hoe', 'cook', 'pot', 'forge', 'build', 'load', 'shovel', 'sell', 'hay', 'guard', 'fix', 'draw', 'drum']), TAKE = [['basket', 'meat', 'sack'], ['sack', 'basket'], ['sack', 'hammer'], ['sack', 'basket']];
  const SAY = [['обходит стойбище', 'расспрашивает о добыче', 'велит нести припасы', 'созывает племя к костру', 'говорит с племенем', 'слушает вождя'], ['обходит мастеров', 'расспрашивает о работе', 'даёт поручение', 'созывает горожан', 'объявляет указ', 'слушает старосту'], ['обходит рабочих', 'расспрашивает о работе', 'даёт поручение', 'созывает горожан', 'произносит речь', 'слушает мэра'], ['обходит город', 'расспрашивает о делах', 'даёт поручение', 'открывает собрание', 'выступает на площади', 'слушает мэра']];
  function* round(j) {
    const { C, T, a } = j, S = SAY[T.era], r = T.luck; for (let n = 0; n < 3; n++) {
      const L = T.agents.filter(q => q !== a && !q.kid && !q.hide && q.spot && !q.line && !q.duty && !q.chair && !(q.toldT > C.t) && WORK.has(q.act) && hypot(q.x, q.z) < T.T + 1).sort((p, q) => hypot(p.x - a.x, p.z - a.z) - hypot(q.x - a.x, q.z - a.z)), w = L.length && L[r.int(Math.min(4, L.length))]; if (!w) { const p = C.anywhere(T, r); if (p) { yield* j.to(p[0], p[1], 0.6, S[0]); yield* j.act('look', 2.5); } continue; }
      const p = beside(C, T, [w.x, w.z], a.x, a.z, 0.8); if (!p || !(yield* j.to(p[0], p[1], 0.62, S[0])) || hypot(w.x - a.x, w.z - a.z) > 1.5 || w.hide || w.path) continue; w.toldT = C.t + 60; j.at(w); w.heed = { t0: C.t, till: C.t + 5, x: a.x, z: a.z, face: 'joy', do: 'listen', force: true }; yield* j.act('talk', 2.2, S[1]); yield* j.act('listen', 1.2);
      if (r.next() < 0.65 && idle(T, w)) { yield* j.act('point', 1.6, S[2]); if (idle(T, w) && order(C, T, w, a)) note(T, 'поручение'); yield* j.act('listen', 0.8); } else yield* j.act('clap', 1.4, 'хвалит', 'joy'); j.face = null;
    }
  }
  function order(C, T, w, a) { const k = TAKE[T.era][T.luck.int(TAKE[T.era].length)], P = haul(T, k, T.luck, w.spot && w.spot.b); if (!P) return false; const j = give(C, T, w, 'понял поручение', function* (j) { j.at(a); yield* j.act('bow', 1.1); }); if (j) j.plan = [P]; return !!j; }
  // куда отнести: племя складывает в общую кучу, остальные — к порогам
  function haul(T, k, r, not) { if (T.heap && T.drops && T.drops.filter(q => q.heap).length < 9 && k !== 'log' && k !== 'hammer') { const H = T.heap; return { x: H.px, z: H.pz, fx: H.x - H.px, fz: H.z - H.pz, act: 'load', dur: 3, carry: k, heap: true }; } const l = T.b.filter(b => ['long', 'stall', 'barn', 'tavern', 'smithy', 'mill', 'factory', 'shop', 'mall', 'cafe', 'hut', 'tipi'].includes(b.k) && b !== not), b = l.length && l[r.int(l.length)]; return b ? { x: b.door[0], z: b.door[1], act: 'load', fx: b.x - b.door[0], fz: b.z - b.door[1], dur: 3, carry: k, b } : null; }
  function* speech(j) {
    const { C, T, a } = j, S = SAY[T.era], P = T.forum, r = T.luck; if (!P || !(yield* j.to(P.x, P.z, 0.65, S[3]))) return; j.at([P.x + P.fx, P.z + P.fz]); const over = { v: false }, L = T.agents.filter(q => q !== a && idle(T, q) && hypot(q.x - P.x, q.z - P.z) < 13).sort((p, q) => hypot(p.x - P.x, p.z - P.z) - hypot(q.x - P.x, q.z - P.z)).slice(0, 7), g0 = Math.atan2(P.fx, P.fz); let here = 0;
    L.forEach((q, i) => { const g = g0 + (i % 2 ? 1 : -1) * (0.2 + 0.36 * (i >> 1)), l = 1.35 + 0.55 * (i % 3 === 2 ? 1 : 0), x = P.x + sin(g) * l, z = P.z + cos(g) * l; if (T.get(x, z) === WALL || T.get(x, z) === ROAD && T.era > 0 || !C.clear(T, x, z, 0.12)) return; give(C, T, q, 'идёт на зов', function* (k) { yield i * 0.9; if (!(yield* k.to(x, z, 0.8))) return; here++; k.at(a); k.say = S[5]; const e = C.t + 60; while (!over.v && C.t < e) yield* k.act(['listen', 'listen', 'think', 'look'][r.int(4)], 1.5 + 1.5 * r.next()); yield* k.act(['clap', 'cheer', 'bow'][r.int(3)], 1.6, S[5], 'joy'); }); });
    yield* j.act('hail', 1.4); const e = C.t + 12; yield () => here >= Math.min(4, L.length) || C.t > e ? 1 : undefined; for (let n = 0; n < 4; n++) yield* j.act(['speech', 'point', 'talk', 'speech'][r.int(4)], 2.4, S[4]); over.v = true; tell(T, 'радость', P.x, P.z, a); if (T.era === 0 && T.day > 0.66) T.festT = C.t + 90; note(T, 'речь'); yield* j.act('bow', 1.4, S[4], 'joy');
  }

  // --- стража на стене: в башню у ворот, по стене до следующей башни и вниз
  function* rampart(j) {
    const { C, T, a } = j, W = T.walk1; if (!W) return; const S = W[T.luck.int(W.length)], A = S.tower[0], B = S.tower[1], foot = t => { const l = hypot(t.x, t.z) || 1; return [t.x - t.x / l * 1.05, t.z - t.z / l * 1.05]; }; T.onWall = (T.onWall || 0) + 1; j.tool = 'halberd';
    try { const p = foot(A); if (!(yield* j.to(p[0], p[1], 0.7, 'идёт на стену'))) return; a.sill = true; yield* j.glide([[A.x, A.z]], 0.5); a.hide = true; yield 2.6; a.deck = S.y[0]; a.hide = false; const n = S.pts.length, m = 1 + T.luck.int(Math.max(1, n - 2));
      for (let i = 0; i < n; i++) { const to = S.y[i]; yield* j.glide([S.pts[i]], 0.42); a.deck = to; a.sill = false; j.say = 'сторожит со стены'; if (i === m) { const l = hypot(a.x, a.z); j.at([a.x + a.x / l * 5, a.z + a.z / l * 5]); yield* j.act('look', 3, 'всматривается в даль'); if (T.luck.next() < 0.4) yield* j.act('point', 1.6); j.do = null; } }
      a.sill = true; yield* j.glide([[B.x, B.z]], 0.42); a.hide = true; yield 2.6; a.deck = null; a.hide = false; const q = foot(B); yield* j.glide([q], 0.5); a.sill = false; note(T, 'обход стены'); } finally { T.onWall--; }
  }
  // --- фонарщик: вечером зажигает, утром гасит, от фонаря к фонарю
  function* lamper(j, on) {
    const { C, T, a } = j; j.tool = 'torch'; for (let n = 0; n < 14; n++) { let l = null, m = 1e9; for (const q of T.posts) if (q.on !== on && !(q.by && q.by.duty)) { const d = hypot(q.x - a.x, q.z - a.z); if (d < m) { m = d; l = q; } } if (!l) return; l.by = a; const p = beside(C, T, [l.x, l.z], a.x, a.z, 0.36); if (!p || !(yield* j.to(p[0], p[1], 1.05, on ? 'идёт зажигать фонарь' : 'идёт гасить фонарь'))) { l.by = null; l.on = on; continue; } j.at(l); yield* j.act('raise', 1.3, on ? 'зажигает фонарь' : 'гасит фонарь'); l.on = on; l.by = null; note(T, 'фонарь'); }
  }
  // --- смена на фабрике: по гудку одни выходят, другие заходят
  function shift(C, T) { const h = T.day, n = h < 0.34 ? 0 : h < 0.5 ? 1 : h < 0.61 ? 2 : h < 0.72 ? 3 : 4; if (T.shiftN === undefined || n < T.shiftN) T.shiftN = n; if (n === T.shiftN) return; T.shiftN = n; const F = T.b.filter(b => b.k === 'factory'); if (!F.length) return; const r = T.luck; let out = 0, into = 0; for (const a of T.agents) if (a.act === 'inside' && F.includes(a.inB)) { a.until = C.t + 1 + 9 * r.next(); a.plan = a.plan.slice(0, 1); a.off = C.t + 40; out++; } if (n < 4) for (const a of T.agents) if (into < 9 && a.role === 'worker' && idle(T, a) && !(a.off > C.t)) { const b = F[r.int(F.length)]; C.free(a); a.started = false; a.path = null; a.act = 'idle'; a.until = C.t + 8 * r.next(); a.plan = [{ x: b.door[0], z: b.door[1], act: 'inside', dur: 26 + 14 * r.next(), b, sp: 0.95 }]; into++; } for (const b of F) tell(T, 'вспышка', b.door[0], b.door[1], null); note(T, 'смена'); T.moved = [out, into]; }

  // --- город проснулся: всё, что нужно делам, находится один раз
  const wake = (C, T) => { wake0(C, T); KS.Craft.wake(C, T); KS.Events.wake(C, T); };
  function wake0(C, T) {
    T.news = []; T.drops = []; T.meetT = C.t + 6; T.festT = 0; T.speechT = C.t + 25; T.onWall = 0; T.shiftN = undefined; T.luck = new Rng(hash(T.seed, 6100 + Math.floor(C.t))); for (const a of T.agents) { a.duty = a.gate = a.heed = a.deal = a.inB = null; a.deck = null; a.sill = false; a.calmT = 0; } if (T.set1) { heap(T); return; } T.set1 = true;
    const ok = (x, z, r) => { for (let i = 0; i < 8; i++) { const u = x + sin(i * TAU / 8) * r, w = z + cos(i * TAU / 8) * r, o = T.get(u, w); if (o === WALL || o < 0 || o === ROAD && T.era > 0) return false; } return C.clear(T, x, z, r * 0.7); }, spot = (x0, z0, l0, l1, r, far) => { for (let l = l0; l < l1; l += 0.4) for (let i = 0; i < 14; i++) { const g = i / 14 * TAU + l, x = x0 + sin(g) * l, z = z0 + cos(g) * l; if (ok(x, z, r) && !(T.offRail && !T.offRail(x, z)) && !T.spots.some(s => hypot(s.x - x, s.z - z) < far)) return [x, z, g]; } return null; };
    const rail = T.b.find(b => b.k === 'platform' || b.k === 'station'); /* за путями речей не говорят: туда не пройти, пока стоит поезд */ if (rail) T.offRail = (x, z) => (x - rail.x) * rail.fx + (z - rail.z) * rail.fz < 0.2; if (HEADS(T)) { const q = T.era > 1 && spot(0, 0, 2.2, T.T * 0.95, 2.4, 0.5) || spot(0, 0, T.era ? 2.2 : 2.6, T.T * 0.7, 1.5, 0.5) || spot(0, 0, 1.5, T.T * 0.95, 1, 0.3) || spot(0, 0, 1.5, T.T * 1.2, 0.6, 0.3); if (q) { const l = hypot(q[0], q[1]) || 1; T.forum = { x: q[0], z: q[1], fx: -q[0] / l, fz: -q[1] / l }; } }
    if (T.era === 0 && !T.kind) { const f = T.b.find(b => b.k === 'fire'), q = f && spot(f.x, f.z, 2, 6, 0.6, 0.75); if (q) { const p = beside(C, T, [q[0], q[1]], f.x, f.z, 0.85); if (p) { T.heap = { x: q[0], z: q[1], px: p[0], pz: p[1] }; const k = T.cell(q[0], q[1]); if (k >= 0 && T.occ[k] === 0) T.occ[k] = KEEP; } } heap(T); }
    if (T.era === 2) { T.posts = T.lamps.filter(l => T.b.some(b => b.k === 'gaslamp' && hypot(b.x - l.x, b.z - l.z) < 0.6)); const dark = T.day > 0.84 || T.day < 0.24 ? 1 : 0; for (const l of T.posts) { l.on = dark; l.glow = dark; } }
    if (T.era === 1 && !T.kind) walls(C, T);
  }
  const HEADS = T => T.agents.some(a => a.role in HEAD), heap = T => { if (T.heap) for (let i = 0; i < 5; i++) lay(T, TAKE[0][(i + T.seed) % 3], T.heap.x + SLOT[i][0], T.heap.z + SLOT[i][1], i * 1.3, { heap: true, n: i, up: 0 }); if (T.posts) for (const l of T.posts) l.on = l.glow = T.day > 0.84 || T.day < 0.24 ? 1 : 0; };
  function walls(C, T) {
    const G = b => (Math.atan2(b.x, b.z) + TAU) % TAU, W = T.b.filter(b => b.k === 'wall').sort((p, q) => G(p) - G(q)), S = T.b.filter(b => b.k === 'turret').sort((p, q) => G(p) - G(q)), out = []; for (let i = 0; i < S.length; i++) { const A = S[i], B = S[(i + 1) % S.length], a = G(A), l = (G(B) - a + TAU) % TAU, P = W.filter(w => { const g = (G(w) - a + TAU) % TAU; return g < l; }).sort((p, q) => (G(p) - a + TAU) % TAU - (G(q) - a + TAU) % TAU); if (P.length < 3) continue; let ok = true; for (let n = 1; n < P.length; n++) if (hypot(P[n].x - P[n - 1].x, P[n].z - P[n - 1].z) > 3.4) ok = false; if (!ok) continue; const k = 1 - 0.09 / 13.6; out.push({ tower: [A, B], pts: P.map(w => [w.x * k, w.z * k]), y: P.map(w => C.env.ground(T.at(w.x, w.z)) + 1.43 * w.s) }); } T.walk1 = out.length ? out : null;
  }
  // раз в кадр на город
  function town(C, T, dt) { if (!T.news) return; hear(C, T); KS.Events.town(C, T, dt); if (C.t > T.meetT && !T.alarm) { T.meetT = C.t + T.luck.range(20, 40); meet(C, T); } if (T.era === 2 && !T.kind) shift(C, T); if (T.posts) for (const l of T.posts) l.glow = lerp(l.glow, l.on, 1 - Math.exp(-dt * 2.5)); KS.Craft.town(C, T, dt); }
  // должность: чем занят тот, у кого она есть. → true, если дело нашлось
  function plan(C, T, a, h, r) {
    if (!T.news || a.duty || a.kid) return false; const night = h < 0.25 || h > 0.85;
    if (a.role === 'lamper' && T.posts) { const on = h > 0.685 || h < 0.22 ? 1 : 0; if ((h > 0.685 || h > 0.24 && h < 0.4) && T.posts.some(l => l.on !== on && !(l.by && l.by.duty))) return !!give(C, T, a, 'идёт к фонарям', j => lamper(j, on), true); return false; }
    if (a.role === 'guard' && T.walk1 && (T.onWall || 0) < 2 && r.next() < 0.5 && hypot(a.x, a.z) < T.T + 1) return !!give(C, T, a, 'идёт на стену', rampart, true);
    if (night || !(a.role in HEAD)) return false; if (C.t > T.speechT && T.forum) { T.speechT = C.t + 110 + 60 * r.next(); return !!give(C, T, a, SAY[T.era][3], speech, true); } if (r.next() < 0.8) return !!give(C, T, a, SAY[T.era][0], round, true); return false;
  }
  // торг: покупатель и продавец спорят о цене по очереди, потом бьют по рукам
  function deal(C, T, a, p) { const s = p.spot && T.agents.find(q => q.act === 'sell' && q.spot && q.spot.b === p.spot.b); if (s) a.deal = s.deal = { t0: C.t, dur: p.dur, buyer: a }; }
  function haggle(a, sell, at) { const d = a.deal, t = a.town.civ.t; if (!d || d.buyer.act !== 'buy' || d.buyer.deal !== d || t - d.t0 > d.dur) return null; const s = t - d.t0, L = d.dur - 2.2, n = Math.floor(s / 1.7), mine = (n % 2 === 0) !== sell, q = hash01(d.buyer.q, n); if (s > L) return ['give', at ? { at } : null]; if (s < 1.5) return sell ? 'greet' : ['buy', at ? { at } : null]; return mine ? ['point', 'talk', 'shout'][Math.floor(q * 3)] : q < 0.4 ? 'think' : q < 0.6 ? 'laugh' : 'listen'; }

  KS.Duty = { live, town, wake, tell, plan, deliver, fetch, enter, leave, deal, haggle, haul, give, end, idle, inner, beside, lay, SLOT, HEAD, WALK };
})(typeof window !== 'undefined' ? window : globalThis);
