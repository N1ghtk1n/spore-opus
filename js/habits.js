// Повадки зверей: кто в стаде кто, чем занят и как относится к соседям. Как двигаться и от кого бежать, решает js/fauna.js, а здесь — всё остальное.
// Каждое дело — функция по имени состояния: c — куда идти (W), с какой скоростью (sp), куда смотреть (look), поза (P). Вернула true — дело закончено
(function (root) {
  'use strict';
  const KS = root.KS, { V, C, Rng, hash, hash01, clamp, lerp } = KS, N = KS.Nests, UM = 0.3, TAU = 6.28318531;
  const POSE = ['lie', 'sit', 'roll', 'pitch', 'wag', 'shut', 'tail', 'lean']; // что сглаживается от кадра к кадру
  const SAY = { graze: 'пасётся', walk: 'бредёт со стадом', lead: 'ведёт стадо', alert: 'насторожился', cry: 'поднимает тревогу', flee: 'убегает', guard: 'стоит на страже', sleep: 'спит', doze: 'дремлет', groom: 'чистится', nuzzle: 'трётся о соседа', drink: 'пьёт', scratch: 'чешется о дерево', fruit: 'ест упавший плод', duel: 'бодается', brood: 'сидит на кладке', birth: 'рожает', greet: 'обнюхивает малыша', call: 'зовёт малыша', wall: 'заслоняет малыша', charge: 'гонит хищника', held: 'вырывается', hatch: 'вылупляется', play: 'играет в догонялки', tumble: 'кувыркается', follow: 'догоняет мать', stray: 'отстал от матери', nurse: 'сосёт молоко', aside: 'уступает дорогу великану', browse: 'объедает крону', peck: 'ищет жуков под ногами',
    rest: 'отдыхает', roam: 'обходит владения', stalk: 'крадётся к добыче', chase: 'гонит добычу', eat: 'ест', scared: 'напуган', grip: 'вцепился в добычу', haul: 'несёт кусок в логово', wait: 'ждёт своей очереди у туши', snarl: 'рычит на чужих', back: 'отступает перед стадом', dead: 'погиб' };
  const REL = { охота: 'хищник и добыча', защита: 'стадо против хищника', падаль: 'падальщики у чужой добычи', водопой: 'соперники у воды', соседи: 'мирные соседи', мелочь: 'мелочь под ногами у крупных', птицы: 'птицы на спинах', мать: 'мать и детёныш', игра: 'игры малышей', вожак: 'спор за место вожака', великан: 'стада расступаются перед великаном', туша: 'драка за тушу', выводок: 'еда для детёнышей', хищники: 'чужие стаи рычат друг на друга', вылупление: 'птенец вылез из яйца', рождение: 'детёныш родился' }; // отношения, которые видно со стороны

  const grown = a => a.hp > 0 && !a.kid, busy = { flee: 1, held: 1, grip: 1, chase: 1, stalk: 1, wall: 1, charge: 1, hatch: 1, birth: 1, scared: 1, alert: 1, cry: 1, eat: 1 };
  const free = a => a.hp > 0 && !busy[a.state] && !a.lure;

  // --- стадо целиком, раз в кадр
  function herd(F, h, dt) {
    const t = F.t, s = h.s; h.count = 0; let top = null; for (const a of h.all) if (a.hp > 0) { h.count++; if (!a.kid && (!top || a.size > top.size)) top = a; }
    if (h.full === undefined) h.full = h.count; if (!h.count) return; if (!h.chief || h.chief.hp <= 0 || h.chief.h !== h) h.chief = top || h.all.find(a => a.hp > 0);
    for (const a of h.all) if (a.kid && a.hp > 0 && !(a.mom && a.mom.hp > 0 && a.mom.h === h)) a.mom = nearest(F, a, h.all.filter(grown)) || h.chief;
    if (s.giant || s.mini) return; h.quiet = h.alarm <= 0; N.brood(F, h, dt);
    if (h.wall && (t > h.wall.till || h.wall.foe.hp <= 0 || h.wall.kid.hp <= 0)) h.wall = null;
    // смена караула: новый приходит на пост, только потом уходит прежний
    if (!s.pred && !(t < h.watchT)) { const L = h.all.filter(a => grown(a) && a !== h.chief && a !== h.watch && free(a)), a = L.length > 1 ? L[hash(h.i, Math.floor(t)) % L.length] : null; h.watchT = t + 30 + hash01(h.i, Math.floor(t)) * 25; if (a) { h.relief = h.watch; h.watch = a; a.state = 'guard'; a.timer = 99; a.post = null; h.side = hash01(h.i, Math.floor(t) + 5) * TAU; } }
    if (h.relief && (!h.watch || h.watch.hp <= 0 || h.watch.post && F.dist(h.watch.dir, h.watch.post) < 1)) { if (h.relief.state === 'guard') h.relief.timer = 0; h.relief = null; }
    if (!s.pred && h.quiet && !(t < h.fruitT)) { h.fruitT = t + 14 + hash01(h.i, Math.floor(t) + 9) * 22; if (h.mid && F.eye && F.dist(h.mid, F.eye) < 90) F.shed(h); }
  }
  const nearest = (F, a, L, lim) => { let b = null, bd = lim || 1e9; for (const q of L) if (q !== a && q.hp > 0) { const d = F.dist(q.dir, a.dir); if (d < bd) { bd = d; b = q; } } return b; };

  // --- простые ходы
  const off = (F, d, x, z, w) => { const f = V.tangent(w, d), r = V.cross(d, f); return V.norm(V.add(d, V.add(V.mul(r, x / F.env.R), V.mul(f, z / F.env.R)))); };
  const go = (F, a, c, at, r, sp) => { if (F.dist(at, a.dir) <= r) return true; c.W = V.add(c.W, V.tangent(V.sub(at, a.dir), a.dir)); c.sp = sp || c.walk * 1.15; return false; };
  const face = (a, c, at) => { c.turn = V.tangent(V.sub(at, a.dir), a.dir); return V.dot(c.turn, a.fwd) > 0.9; };
  const len = a => a.s.st.length * 0.5 * a.size * UM, eye = (F, a) => V.mul(a.dir, (F.env.ground ? F.env.ground(a.dir) : F.env.R + F.env.height(a.dir)) + a.s.st.height * a.size * UM * 0.7);
  const down = a => { a.P = a.s.st.legs === 1 ? { sit: 1, pitch: 0.25 } : a.s.st.legs ? { lie: 1 } : {}; return a.P; }; // лёг: двуногий садится на корточки, безногий просто замирает
  const begin = (a, state, sec, more) => { a.state = state; a.timer = sec; a.begun = 0; Object.assign(a, more || null); };
  const rnd = (F, a, k) => hash01(a.q, Math.floor(F.t * 3) * 7 + k);

  // --- дела
  const DO = {
    graze(F, a, c) { c.graze = true; if (a.timer <= 0) return true; },
    walk(F, a, c) { if (a.timer <= 0) return true; if (a.wander) { c.W = V.add(c.W, a.wander); c.sp = c.walk * 0.7; } },
    // дозорный стоит с краю, голова поднята, поворачивается во все стороны
    guard(F, a, c) {
      const h = a.h; if (a.timer <= 0) { if (h.watch === a) h.watch = null; a.post = null; return true; }
      const mid = h.mode === 'night' && h.nest ? h.nest.dir : h.mid; if (!a.post || F.dist(a.post, mid) > h.rad + 6) { let p = null; for (let i = 0; i < 6 && !p; i++) { const g = h.side + i * 1.1, d = off(F, mid, Math.sin(g) * clamp(h.rad + 0.8, 2.2, 6), Math.cos(g) * clamp(h.rad + 0.8, 2.2, 6), V.anyTangent(mid)); if (F.dry(d)) p = d; } a.post = p || a.dir; a.out = V.tangent(V.sub(a.post, mid), a.dir); }
      if (!go(F, a, c, a.post, 0.7)) return; const k = Math.floor(F.t / 5 + a.phase * 5), g = (hash01(a.q, k) - 0.5) * 3.4, r = V.cross(a.dir, a.out); c.look = V.norm(V.mad(a.dir, V.add(V.mul(a.out, Math.cos(g)), V.mul(r, Math.sin(g))), 0.1)); if (Math.abs(g) > 1) c.turn = V.add(V.mul(a.out, Math.cos(g * 0.6)), V.mul(r, Math.sin(g * 0.6))); a.P = { pitch: -0.32, tail: 0.5 };
    },
    sleep(F, a, c) { if (a.h.mode !== 'night' && a.timer <= 0) return true; if (a.bedAt && !go(F, a, c, a.bedAt, 0.5)) return; down(a).shut = 1; if (a.s.st.legs === 1) a.P.pitch = 0.6; },
    doze(F, a, c) { if (a.timer <= 0) return true; down(a).shut = Math.sin(F.t * 0.35 + a.phase * 9) > -0.2 ? 1 : 0.4; },
    groom(F, a, c) { if (a.timer <= 0) return true; const s = a.q & 1 ? 1 : -1, k = Math.floor(F.t * 0.4 + a.phase) % 3; c.yaw = (k === 1 ? 0.2 : 1.35) * s; a.P = { pitch: (k === 1 ? 0.7 : 0.35) + 0.12 * Math.sin(F.t * 11), roll: 0.08 * s, wag: 0.3 }; a.nib = 0.25 + 0.25 * Math.sin(F.t * 11); },
    nuzzle(F, a, c) { const b = a.pal; if (a.timer <= 0 || !b || b.hp <= 0 || !free(b)) return true; if (!go(F, a, c, b.dir, len(a) + len(b) * 0.6 + 0.12)) return; face(a, c, b.dir); c.look = b.dir; a.mouth = eye(F, b); a.P = { roll: 0.1 * Math.sin(F.t * 3), wag: 0.7 }; if (free(b) && b.state !== 'sleep' && b.state !== 'guard' && b.v < 0.05) b.glance = a.dir; },
    // пьёт из водопоя: место на берегу известно, морда к воде
    drink(F, a, c) {
      const p = a.h.pool; if (a.timer <= 0 || !p) { a.sip = null; return true; } if (!a.sip) a.sip = off(F, p.dir, (hash01(a.q, 71) - 0.5) * 5, 0, p.out); a.ahead = 0.3; const r = F.dist(a.sip, a.dir); if (r > 1.3 || !a.begun) { if (!go(F, a, c, a.sip, 0.45, c.walk * 1.3)) { if (r > 30) return true; if (r < 2.5 && (a.stuck = (a.stuck || 0) + F.dt) > 4) { a.begun = F.t; a.stuck = 0; } return; } a.begun = F.t; a.stuck = 0; a.timer = 9 + hash01(a.q, 3) * 6; }
      if (F.wetAhead(a, p.out) && !a.near) { c.W = V.tangent(p.out, a.dir); c.sp = 0.1; } else a.near = true; if (!face(a, c, V.norm(V.mad(a.dir, p.out, 0.1)))) return; c.graze = true; a.nib = 0.1; F.drank++;
    },
    // чешется боком о ствол: дерево качается и может уронить плод
    scratch(F, a, c) {
      const k = a.tree; if (a.timer <= 0 || !k) { a.tree = null; return true; } const w = F.build(a).r, s = a.q & 1 ? 1 : -1, o = V.tangent(V.sub(a.dir, k.dir), k.dir); if (!a.rub) a.rub = V.norm(V.mad(k.dir, o, (k.r + w + 0.05) / F.env.R)); if (!a.begun) { if (!go(F, a, c, a.rub, 0.22, c.walk) && F.dist(k.dir, a.dir) > k.r + w + 0.3) return; a.begun = F.t; a.timer = 6; }
      const side = V.mul(V.cross(a.dir, o), s); if (!face(a, c, V.norm(V.mad(a.dir, side, 0.1)))) return; const b = Math.sin(F.t * 6.5); a.P = { roll: 0.16 * b, pitch: 0.12, shut: 0.6, wag: 0.5 }; if (!k.rock) { F.sway(k, 0.035 * Math.min(1, a.size), V.mul(o, -b)); if (!a.shook && F.t - a.begun > 2.5) { a.shook = true; if (rnd(F, a, 3) < 0.6) F.drop(k); } }
    },
    // к упавшему плоду бегут двое: ест тот, кто успел
    fruit(F, a, c) { const q = a.food; if (a.timer <= 0 || !q || q.gone || q.y > 0.05 && a.timer < 6) { a.food = null; return true; } if (!go(F, a, c, q.dir, len(a) * 0.8 + 0.1, c.walk * 1.7)) return; if (q.by && q.by !== a) { a.food = null; begin(a, 'groom', 3); return; } q.by = a; face(a, c, q.dir); c.graze = true; if ((q.eaten += F.dt / 3.5) > 1) { q.gone = true; a.food = null; return true; } },
    // двое меряются силой: лоб в лоб, теснят друг друга, проигравший отходит
    duel(F, a, c) {
      const D = a.duel; if (!D || D.done) { a.duel = null; return true; } const b = D.a === a ? D.b : D.a; if (b.hp <= 0 || b.duel !== D) { a.duel = null; return true; } if (D.a === a) D.t += F.dt; const g = F.dist(a.dir, b.dir), A = F.build(a), B = F.build(b), near = A.l + A.c + B.l + B.c + 0.86 * (A.r + B.r); c.look = b.dir; /* лоб в лоб, а не сквозь */
      if (D.t > 14 || g > 14) { D.done = true; return true; } if (!D.on) { if (g > near + 0.12) go(F, a, c, b.dir, near, c.walk * (g < near + 1.2 ? 2.2 : 1.2)); else { D.on = D.t; a.bite = b.bite = 0.6; } face(a, c, b.dir); a.P = { pitch: 0.35 }; return; }
      const u = D.t - D.on, w = (D.a === a ? 1 : -1) * Math.sin(u * 1.6) * (D.win === a ? 1 : 0.8); face(a, c, b.dir); a.nudge = V.add(a.nudge || [0, 0, 0], V.mul(V.tangent(V.sub(b.dir, a.dir), a.dir), (w * 0.16 + clamp((g - near) * 3, -0.45, 0.25)) * F.dt)); a.P = { pitch: 0.5 + 0.12 * Math.sin(u * 9), lean: 0.4, roll: 0.07 * Math.sin(u * 5), tail: 0.6 }; if (u > D.len) { D.done = true; F.settle2(D); }
    },
    brood(F, a, c) { const n = a.h.nest; if (!n || a.laid > 16) { a.h.layer = null; return true; } if (n.k !== 'pit' ? !go(F, a, c, a.berth || (a.berth = off(F, n.dir, 0, n.r * 1.08 + F.build(a).r + 0.08, V.sub(a.dir, n.dir))), 0.35) : !go(F, a, c, n.dir, 0.16, c.walk)) { if (a.timer < 25) return true; return; } a.laid += F.dt; a.up2 = n.k === 'pit' ? 0.12 * n.r : 0; if (n.k !== 'pit') c.look = n.dir; down(a); a.P.wag = 0.2; if (a.laid > 11 && !a.egged) { a.egged = true; N.lay(n, 0.05); } },
    birth(F, a, c) { const n = a.h.nest; if (a.laid > 15) { a.h.layer = null; return true; } if (!a.laid && n && !go(F, a, c, a.berth || (a.berth = off(F, n.dir, 0, n.r * 1.2 + F.build(a).r + 0.3, V.sub(a.dir, n.dir))), 0.5)) { if (a.timer < 25) return true; return; } a.laid += F.dt; down(a); a.P.roll = 0.05 * Math.sin(F.t * 5); if (a.laid > 6 && !a.egged) { a.egged = true; const k = N.calf(F, a.h, V.norm(V.mad(a.dir, a.fwd, -len(a) * 0.55 / F.env.R)), a, 0.3); k.fwd = V.mul(a.fwd, -1); k.from = k.dir; k.to = V.norm(V.mad(a.dir, a.fwd, -(len(a) + len(k) + 0.2) / F.env.R)); k.po.lie = k.s.st.legs ? 1 : 0; begin(k, 'hatch', 6); k.up = 0; F.note('рождение', k, a); } if (a.egged) { const k = a.h.all.find(q => q.mom === a && q.state === 'hatch'); if (k) c.look = k.dir; } },
    greet(F, a, c) { const b = a.pal; if (a.timer <= 0 || !b || b.hp <= 0) return true; if (!go(F, a, c, b.dir, len(a) + 0.18)) return; face(a, c, b.dir); c.look = b.dir; a.mouth = V.mul(b.dir, V.len(eye(F, b))); a.P = { wag: 1 }; F.note('мать', a, b); },
    call(F, a, c) { const k = a.pal; if (a.timer <= 0 || !k || k.hp <= 0) return true; c.look = k.dir; face(a, c, k.dir); a.P = { pitch: -0.25 }; const u = F.t * 1.4 % 1; if (u < 0.45) a.bite = Math.max(a.bite, 0.7 * Math.sin(u / 0.45 * 3.14)); F.note('мать', a, k); if (a.timer < 3.5 && k.state === 'stray') begin(k, 'follow', 12); if (F.dist(k.dir, a.dir) < len(a) + 0.8) begin(a, 'greet', 3, { pal: k }); },
    // стена: взрослые между хищником и детёнышем, морды к врагу
    wall(F, a, c) { const w = a.h.wall; if (!w) return true; const n = w.L.length, i = w.L.indexOf(a), at = off(F, w.kid.dir, (i - (n - 1) / 2) * 0.85, 1.1, V.sub(w.foe.dir, w.kid.dir)); go(F, a, c, at, 0.35, c.top * 0.8); if (!c.sp) face(a, c, w.foe.dir); c.look = w.foe.dir; a.P = { pitch: 0.28 + 0.1 * Math.sin(F.t * 7 + i), tail: 0.7 }; if (Math.sin(F.t * 3 + i * 2) > 0.7) a.bite = Math.max(a.bite, 0.5); if (F.dist(w.foe.dir, w.kid.dir) < 5) F.note('защита', a, w.foe); },
    charge(F, a, c) { const b = a.foe; if (a.timer <= 0 || !b || b.hp <= 0 || F.dist(a.dir, a.h.mid) > 14) return true; c.look = b.dir; go(F, a, c, b.dir, len(a) + len(b), c.top); a.P = { pitch: 0.4 }; },
    aside(F, a, c) { const g = a.giant; if (a.timer <= 0 || !g) return true; const d = V.tangent(V.sub(a.dir, g.dir), a.dir), f = V.dot(d, g.fwd); c.W = V.add(d, V.mul(g.fwd, -f * 0.6)); c.sp = c.top * 0.55; F.note('великан', a, g); },
    // --- малыши
    hatch(F, a, c) { const k = clamp(1 - (a.timer - 0.6) / 3, 0, 1), n = a.h.nest; if (a.timer > 3.6) { a.P = { lie: a.s.st.legs ? 1 : 0, roll: 0.1 * Math.sin(F.t * 14) }; c.free = true; return; } const u = KS.smooth(0, 1, k); a.dir = V.norm(V.lerp(a.from, a.to, u)); a.up = n && a.s.brood === 'egg' ? n.y * (1 - KS.smooth(0.45, 0.95, u)) + Math.sin(u * 3.14) * 0.06 : 0; a.P = { wag: 1 }; c.free = true; if (a.timer <= 0) { a.up = 0; return true; } },
    follow(F, a, c) { const m = a.mom; if (!m || a.timer <= 0) return true; if (!go(F, a, c, m.dir, len(m) + 0.5, Math.min(c.top, F.dist(m.dir, a.dir) > 4 ? c.top : m.v + c.walk * 1.4))) return; return true; },
    stray(F, a, c) { if (a.timer <= 0 || !a.mom) { begin(a, 'follow', 12); return; } if (!a.away) a.away = off(F, a.mom.dir, 0, 8.5, V.tangent(new Rng(hash(a.q, Math.floor(F.t))).dir(), a.dir)); if (go(F, a, c, a.away, 0.8, c.walk * 1.5)) { c.graze = Math.sin(F.t * 0.8 + a.phase * 9) > 0; a.P = { wag: 0.8 }; } const m = a.mom; if (F.dist(m.dir, a.dir) > 6 && free(m) && m.state !== 'call' && m !== a.h.watch && m.state !== 'sleep') begin(m, 'call', 6, { pal: a }); },
    nurse(F, a, c) { const m = a.mom; if (a.timer <= 0 || !m || !free(m) || m.v > 0.12) return true; const s = a.q & 1 ? 1 : -1, b = F.build(m), at = off(F, m.dir, s * (b.r + F.build(a).l * 0.7 + 0.06), -b.l * 0.35, m.fwd); if (!go(F, a, c, at, 0.14, c.walk)) return; face(a, c, m.dir); a.mouth = V.mul(m.dir, V.len(eye(F, a))); a.nib = 0.15 + 0.12 * Math.sin(F.t * 8); a.P = { wag: 0.9 }; F.note('мать', m, a); },
    play(F, a, c) {
      const G = a.game; if (!G || G.over) { a.game = null; return true; } const b = G.a === a ? G.b : G.a; if (b.hp <= 0 || b.game !== G) { a.game = null; return true; } if (G.a === a) { G.t += F.dt; if (G.t > G.till) { G.over = true; for (const q of [a, b]) begin(q, 'tumble', 2.6 + q.phase); return; } } F.note('игра', a, b); a.P = { wag: 1, tail: 0.6 }; const d = F.dist(a.dir, b.dir), m = G.c, snug = (len(a) + len(b)) * 0.8; if (d < snug) a.nudge = V.add(a.nudge || [0, 0, 0], V.mul(V.tangent(V.sub(a.dir, b.dir), a.dir), 0.5 * F.dt * (1 - d / snug) * 2)); /* толкаются боками, но не проходят насквозь */ const sp = Math.min(c.top, 1.1) * (0.75 + 0.25 * Math.sin(G.t * 1.7 + a.phase * 6));
      if (G.it === a) { go(F, a, c, b.dir, F.build(b).r + len(a) * 1.05, sp * 1.12); c.look = b.dir; if (d < len(a) + len(b) + 0.1 && G.t - G.tag > 1.3) { G.it = b; G.tag = G.t; a.bite = 0.8; } } else { const x = V.tangent(V.sub(a.dir, m), a.dir), y = V.cross(a.dir, x), l = F.dist(a.dir, m), w = V.add(V.mul(y, G.way), V.mul(x, clamp((2.6 - l) * 0.8, -1, 1))); c.W = V.add(w, V.mul(V.tangent(V.sub(a.dir, b.dir), a.dir), 0.5)); c.sp = G.t - G.tag < 0.5 ? sp * 1.1 : sp; }
    },
    tumble(F, a, c) { if (a.timer <= 0) return true; if (a.s.st.legs) a.P = { lie: a.s.st.legs > 1 ? 1 : 0, sit: a.s.st.legs > 1 ? 0 : 1, roll: 0.7 * Math.sin(F.t * 4 + a.phase * 9), wag: 1 }; },
    // --- мелочь под ногами: перебегает от одного крупного зверя к другому и клюёт жуков
    peck(F, a, c) { if (a.timer <= 0) { const L = a.h.host.all.filter(q => q.hp > 0), b = L.length ? L[hash(a.q, Math.floor(F.t)) % L.length] : null; if (!b) return true; const w = F.build(b), g = rnd(F, a, 1) * TAU, l = b.s.giant ? w.r * 1.3 : w.r + 0.35; a.spot = [b, Math.sin(g) * l, Math.cos(g) * (w.l + 0.3)]; a.timer = 3 + rnd(F, a, 2) * 5; } const q = a.spot; if (!q || q[0].hp <= 0) { a.timer = 0; return; } const at = off(F, q[0].dir, q[1], q[2], q[0].fwd); if (go(F, a, c, at, 0.18, Math.min(c.top, F.dist(at, a.dir) > 2 ? c.top : 0.8))) { a.P = { pitch: 0.2 }; c.graze = Math.sin(F.t * 5 + a.phase * 20) > -0.3; } F.note('мелочь', a, q[0]); },
    // --- хищники
    rest(F, a, c) { if (a.timer <= 0) return true; if (a.nap) { down(a).shut = F.dark(a.h) ? 1 : 0.55; } else if (a.preen) DO.groom(F, a, c); },
    roam(F, a, c) { if (a.timer <= 0) return true; go(F, a, c, a.h.goal, 3, c.walk); },
    snarl(F, a, c) { const b = a.foe; if (a.timer <= 0 || !b || b.hp <= 0) return true; face(a, c, b.dir); c.look = b.dir; a.P = { pitch: 0.15, tail: 0.6, lean: 0.2 }; a.bite = Math.max(a.bite, 0.45 + 0.35 * Math.sin(F.t * 9)); },
    back(F, a, c) { const b = a.foe; if (a.timer <= 0 || !b) return true; if (a.timer > 4) { DO.snarl(F, a, c); a.nudge = V.add(a.nudge || [0, 0, 0], V.mul(V.tangent(V.sub(a.dir, b.dir), a.dir), 0.3 * F.dt)); } else { c.W = V.tangent(V.sub(a.dir, b.dir), a.dir); c.sp = c.walk * 1.8; } },
    // кусок добычи — детёнышам в логово
    haul(F, a, c) { const n = a.h.nest; if (a.timer <= 0 || !n) { a.carry = null; return true; } if (!go(F, a, c, off(F, n.dir, 0, n.r * 1.5 + 0.2, V.sub(a.dir, n.dir)), 0.5, c.walk * 1.9)) return; const p = V.norm(V.mad(a.dir, a.fwd, (len(a) + 0.1) / F.env.R)); F.things.push({ k: 'chunk', dir: F.dry(p) ? p : a.dir, y: 0, v: 0, age: 0, eaten: 0, r: 0.16, rot: a.phase * 6, own: a.h }); a.carry = null; for (const k of a.h.all) if (k.kid) F.note('выводок', a, k); return true; },
    // у туши: своё едят, у чужой ждут очереди или прогоняют хозяина
    wait(F, a, c) {
      const T = a.food; if (a.timer <= 0 || !T || T.meat <= 0.05) { a.food = null; return true; } const own = F.eaters(T).filter(q => q.h !== a.h && !q.s.mini), d = F.dist(T.dir, a.dir); c.look = T.dir; if (!own.length) { if (go(F, a, c, T.dir, F.build(T).r + len(a) + 0.05, c.walk * 1.4)) { begin(a, 'eat', 10, { target: T }); F.note('падаль', a, T); } return; }
      if (d > 5.5) go(F, a, c, T.dir, 5, c.walk * 1.3); else { const s = V.cross(a.dir, V.tangent(V.sub(T.dir, a.dir), a.dir)); if (Math.sin(F.t * 0.5 + a.phase * 6) > 0.2) { c.W = V.mul(s, a.q & 1 ? 1 : -1); c.sp = c.walk * 0.7; } else face(a, c, T.dir); a.P = { pitch: 0.2 }; F.note('падаль', a, own[0]); }
      if (a.timer < 14 && !a.dared) { a.dared = true; const us = a.h.all.filter(q => q.hp > 0 && !q.kid && F.dist(q.dir, a.dir) < 9).reduce((s, q) => s + F.heft(q), 0), them = own.reduce((s, q) => s + F.heft(q), 0), win = rnd(F, a, 5) < clamp(us / (us + them), 0.15, 0.85), b = own[0]; F.note('туша', a, b); if (win) for (const q of own) begin(q, 'back', 6, { foe: a, target: null }); else begin(a, 'back', 7, { foe: b, food: null }); if (win) begin(a, 'snarl', 1.6, { foe: b }); a.food = win ? T : null; }
    },
  };

  // --- выбор: чем заняться, когда ничто не гонит
  function pick(F, a) {
    const h = a.h, s = a.s, t = F.t, q = rnd(F, a, 1), w = rnd(F, a, 2), n = h.nest; a.wander = a.tree = a.rub = a.bedAt = a.away = a.berth = a.sip = null; a.shook = a.near = a.egged = false; a.stuck = 0;
    if (a.kid) return kid(F, a, q, w);
    if (h.watch === a) return begin(a, 'guard', 99, { post: null });
    if (h.mode === 'night') { const g = hash01(a.q, 61) * TAU, l = (n ? n.r : 0.5) + 0.9 + hash01(a.q, 62) * 2.6; return begin(a, 'sleep', 20, { bedAt: n ? off(F, n.dir, Math.sin(g) * l, Math.cos(g) * l, n.x) : null }); }
    if (h.mode === 'water' && h.pool && F.dist(h.pool.dir, a.dir) < 13 && !(t - a.wet < 40)) { a.wet = t; return begin(a, 'drink', 40); }
    if (h.mode === 'rest' && q < 0.6) return w < 0.5 ? begin(a, 'doze', 12 + w * 14) : begin(a, 'groom', 5 + w * 5);
    if (q < 0.1) { const L = F.trees(a).filter(k => !k.den && k.r < 0.9); if (L.length) return begin(a, 'scratch', 14, { tree: nearest2(F, a, L) }); }
    if (q < 0.17) { const b = nearest(F, a, h.all, 4); if (b && free(b) && !b.kid) return begin(a, 'nuzzle', 5, { pal: b }); }
    if (q < 0.25) return begin(a, 'groom', 4 + w * 5); if (q < 0.29 && h.mode !== 'water') return begin(a, 'doze', 9 + w * 9);
    if (a.state === 'graze' && w < 0.45) return begin(a, 'walk', 1.5, { wander: V.tangent(new Rng(hash(a.q, Math.floor(t))).dir(), a.dir) }); begin(a, 'graze', 6 + w * 7);
  }
  const nearest2 = (F, a, L) => L.reduce((b, k) => !b || F.dist(k.dir, a.dir) - k.r < F.dist(b.dir, a.dir) - b.r ? k : b, null);
  function kid(F, a, q, w) {
    const h = a.h, m = a.mom; if (!m) return begin(a, 'graze', 5); const d = F.dist(m.dir, a.dir); if (d > (a.s.pred ? 9 : 3.4) && !a.s.pred) return begin(a, 'follow', 14);
    if (h.mode === 'night') return begin(a, 'sleep', 20, { bedAt: off(F, (a.s.pred && h.nest || m).dir, 0.9, -0.6, V.anyTangent(m.dir)) }); if (m.state === 'doze' && q < 0.4) return begin(a, 'doze', 8 + w * 6);
    if (q < 0.45) { const b = nearest(F, a, h.all.filter(k => k.kid && free(k) && k.state !== 'play'), 9); if (b) { const G = { a, b, it: w < 0.5 ? a : b, t: 0, tag: 0, till: 8 + w * 8, way: w < 0.5 ? 1 : -1, c: a.s.pred && h.nest ? off(F, h.nest.dir, 0, h.nest.r + 2.6, V.sub(a.dir, h.nest.dir)) : off(F, m.dir, 0, len(m) + 1.6, V.sub(a.dir, m.dir)) }; for (const k of [a, b]) begin(k, 'play', 30, { game: G }); return; } }
    if (a.s.brood === 'live' && !a.s.pred && q < 0.65 && m.v < 0.1) return begin(a, 'nurse', 9); if (q > 0.84 && !a.s.pred && h.quiet) return begin(a, 'stray', 16); if (q > 0.7) return begin(a, 'tumble', 2.5 + w * 2); if (a.s.pred) return begin(a, w < 0.5 ? 'doze' : 'groom', 6 + w * 6); begin(a, 'graze', 3 + w * 4);
  }

  // что происходит между стадами: спор у воды, спор за место вожака, свара за тушу. Проверка раз в пару секунд
  function meet(F) {
    const t = F.t; if (t < F.meetT) return; F.meetT = t + 1.7; const L = F.herds; for (const h of L) { if (!h.mid || !h.count || h.s.giant || h.s.mini) continue;
      if (!h.s.pred && h.quiet && h.mode !== 'night' && !(t < h.duelT)) { h.duelT = t + 60 + hash01(h.i, Math.floor(t)) * 120; const A = h.all.filter(a => grown(a) && free(a) && a.state !== 'sleep' && a.state !== 'brood' && a !== h.watch), b = A.filter(a => a !== h.chief).sort((p, q) => q.size - p.size)[0]; if (b && A.includes(h.chief) && F.dist(b.dir, h.chief.dir) < 8) duel(F, h.chief, b, 'вожак'); }
      for (const g of L) { if (g.i <= h.i || !g.mid || !g.count || g.s.giant || g.s.mini) continue; const d = F.dist(g.mid, h.mid); if (d > 22) continue;
        if (!h.s.pred && !g.s.pred) { if (d < 11 && h.quiet && g.quiet && h.mode === 'graze' && g.mode === 'graze') F.note('соседи', h.chief, g.chief); if (h.mode === 'water' && g.mode === 'water' && h.pool && g.pool && h.pool === g.pool && !(t < h.pool.t)) { const a = h.all.find(q => grown(q) && q.state === 'drink'), b = a && nearest(F, a, g.all.filter(q => grown(q) && q.state === 'drink'), 5); if (b) { h.pool.t = t + 40; duel(F, a, b, 'водопой'); } } }
        else if (h.s.pred && g.s.pred && d < 11 && !(t < h.growlT)) { const a = h.all.find(q => grown(q) && (q.state === 'rest' || q.state === 'roam')), b = a && nearest(F, a, g.all.filter(q => grown(q) && (q.state === 'rest' || q.state === 'roam')), 9); if (b) { h.growlT = t + 60; begin(a, 'snarl', 5, { foe: b }); begin(b, F.heft(b) > F.heft(a) ? 'snarl' : 'back', 6, { foe: a }); F.note('хищники', a, b); } } } }
  }
  function duel(F, a, b, why) { const k = hash01(a.q ^ b.q, Math.floor(F.t)), win = k < clamp(F.heft(a) / (F.heft(a) + F.heft(b)), 0.25, 0.75) ? a : b, D = { a, b, t: 0, on: 0, win, why, len: 4 + k * 4, done: false }; for (const q of [a, b]) begin(q, 'duel', 20, { duel: D }); F.note(why, a, b); }

  // --- великан: бредёт по планете, объедает кроны, стада расступаются
  function giant(F, a, c, dt) {
    const h = a.h, t = F.t, R = F.env.R; c.walk = 0.75; c.sp = 0; if (h.path === undefined) { h.path = 0; h.goal = a.dir; h.stop = t + 4; }
    if (a.state === 'browse') { const k = a.tree; if (a.timer <= 0 || !k) { a.tree = null; a.state = 'walk'; h.stop = t; } else { const reach = F.build(a).l * 0.95; if (F.dist(k.dir, a.dir) > reach + 0.8 && !a.begun) { go(F, a, c, k.dir, reach, 0.6); if (a.timer < 14) a.timer = 0; } else { if (!a.begun) { a.begun = t; a.timer = 14; } face(a, c, k.dir); const top = (k.top || 2.4) * k.sc * 0.8, u = Math.sin(t * 0.9); a.mouth = V.mul(k.dir, (F.env.ground ? F.env.ground(k.dir) : R) + top); a.nib = 0.3 + 0.25 * Math.sin(t * 2.4); F.sway(k, 0.05 + 0.03 * u, V.tangent(V.sub(a.dir, k.dir), k.dir)); if (!a.shook && t - a.begun > 5) { a.shook = true; F.drop(k); F.drop(k); } } } }
    else if (h.visit) { const v = h.visit; a.state = 'walk'; v.here = F.dist(a.dir, v.dir) < 1.6 || v.here; if (!v.here) go(F, a, c, v.dir, 1.2, 1.1); else { if (!face(a, c, v.look)) a.P = { tail: 0.3 }; if (v.eat) { a.mouth = V.mul(v.eat, (F.env.ground ? F.env.ground(v.eat) : R) + 0.15); a.nib = 0.3 + 0.3 * Math.sin(t * 3); a.P = { pitch: 0.55, tail: 0.3 }; } } } // пришёл к городу: js/events.js
    else { a.state = 'walk'; if (F.dist(a.dir, h.goal) < 3 && !h.stop) h.stop = t + 5; if (h.stop && t > h.stop) { h.stop = 0; const r = new Rng(hash(a.q, h.path++)), L = F.env.trunks ? F.env.trunks(a.dir, 16).filter(k => !k.rock && k.sc > 1 && !(F.env.town && F.env.town(k.dir, 7))) : []; if (L.length && r.next() < 0.7 && h.path > 1) { a.tree = nearest2(F, a, L); a.shook = false; a.begun = 0; a.state = 'browse'; a.timer = 34; } else for (let i = 0; i < 24; i++) { const g = r.next() * TAU, l = r.range(24, 46), d = off(F, h.path > 9 && i < 8 ? h.home : a.dir, Math.sin(g) * l, Math.cos(g) * l, a.fwd); let ok = true; for (let k = 1; k <= 8 && ok; k++) { const p = V.norm(V.lerp(a.dir, d, k / 8)); if (F.env.height(p) < 0.5 || F.env.height(p) > 9 || F.env.town && F.env.town(p, 5) /* сквозь поселения не ходит */) ok = false; } if (ok) { h.goal = d; break; } } } if (!h.stop) go(F, a, c, h.goal, 2.5, c.walk); a.P = { tail: 0.2 }; }
    // деревья, между которыми он протискивается, отгибаются в стороны
    if (F.env.trunks && !(t < h.brush)) { h.brush = t + 0.6; const b = F.build(a), r = b.r * 0.9 + 1; h.bent = F.env.trunks(a.dir, b.l + 3).filter(k => !k.rock).map(k => { const v = V.sub(k.dir, a.dir), f = V.dot(v, a.fwd) * R, s = V.dot(v, V.cross(a.dir, a.fwd)) * R; return { k, g: Math.abs(s) / r + Math.max(0, Math.abs(f) - b.l) / 2, s: Math.sign(s) || 1 }; }).filter(q => q.g < 1.2 && q.k !== a.tree).sort((p, q) => p.g - q.g).slice(0, 5); }
    if (h.bent) { const w = V.cross(a.dir, a.fwd); for (const q of h.bent) F.sway(q.k, 0.75 * Math.max(0, 1.2 - q.g) * (1 + 0.08 * Math.sin(t * 3 + q.k.rot)), V.mul(w, q.s)); }
    // шаг: ступня опустилась — земля дрогнула, стада рядом отходят
    if (a.v > 0.15) { const n = a.s.st.legs * 2, k = Math.floor(a.phase * n); if (k !== a.foot) { a.foot = k; F.steps.push({ dir: V.norm(V.mad(a.dir, V.cross(a.dir, a.fwd), (k & 1 ? 1 : -1) * F.build(a).r * 0.8 / R)), t, big: a.size * a.s.st.height * UM }); } }
    if (!(t < h.shoo)) { h.shoo = t + 0.5; const b = F.build(a), r = b.l + b.r + 5; for (const q of F.animals) if (q.hp > 0 && !q.s.giant && !q.s.mini && free(q) && F.dist(q.dir, a.dir) < r && V.dot(V.sub(q.dir, a.dir), a.fwd) > -b.l / R) begin(q, 'aside', 2.2, { giant: a }); }
  }

  // поза плавно идёт к тому, что задало дело
  function posture(F, a, dt) { const P = a.P, p = a.po; if (P || a.posed) { a.posed = false; for (const k of POSE) { const to = P && P[k] || 0, v = p[k] || 0; p[k] = Math.abs(to - v) < 0.002 ? to : v + (to - v) * (1 - Math.exp(-dt * (k === 'lie' || k === 'sit' ? (to > v ? 2 : a.state === 'flee' ? 9 : 3.4) : k === 'roll' || k === 'pitch' ? 9 : 5))); if (p[k]) a.posed = true; } } a.nip = lerp(a.nip || 0, a.nib || 0, Math.min(1, dt * 14)); a.mw = clamp((a.mw || 0) + (a.mouth ? 2 : -3) * dt, 0, 1); if (a.mouth) a.maw = a.mouth; }

  KS.Habits = { DO, SAY, REL, POSE, herd, pick, meet, giant, posture, begin, free, grown, nearest, off, go, face, len, eye };
})(typeof window !== 'undefined' ? window : globalThis);
