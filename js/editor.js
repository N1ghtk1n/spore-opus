// Два редактора на одной сцене: сборка корабля и лепка существ.
// Мышь работает прямо по 3D-модели: луч ищет кожу, ручки ставятся на позвонки и суставы.
(function () {
  'use strict';
  const KS = window.KS, { V, M, M3, Qt, C, Ship, G, R, clamp, lerp } = KS, $ = id => document.getElementById(id);
  const INK = '#f3ecd9', GOLD = '#f4c34f', LEAF = '#a9d36a', CORAL = '#ef8468', SEA = '#6fc7d6', AX = [CORAL, LEAF, SEA];
  const copy = x => JSON.parse(JSON.stringify(x));
  const E = { active: false, mode: 'ship', d: null, sel: null, hover: null, drag: null, sym: true, walk: false, undo: [], cam: { yaw: 0.8, pitch: 0.25, dist: 5, to: 5 }, mouse: { x: 0, y: 0 }, tab: 0 };
  let X, model = null, gpu = null, cam = null, dirty = 0, shift = null, t = 0, ped = null, ghost = null, bones = null, lastWhy = 0, onSave = null, thumbs = {};

  const beast = () => E.mode === 'beast', defOf = k => beast() ? C.PARTS[k] : Ship.PARTS[k], canvas = () => X.canvas;
  const say = (s, k) => { const n = performance.now(); if (n - lastWhy > 1200) { lastWhy = n; KS.UI.toast(s, k); } };

  // --- открыть и закрыть
  function open(mode, design, save) {
    X = KS.game; Object.assign(E, { active: true, mode, d: copy(design), sel: null, hover: null, drag: null, walk: false, undo: [], sym: true, tab: 0 }); onSave = save;
    E.cam = mode === 'ship' ? { yaw: 0.7, pitch: 0.4, dist: 8, to: 5.6 } : { yaw: 1.05, pitch: 0.16, dist: 8, to: 4.9 };
    if (!ped) { const b = new KS.Builder(); b.lathe([[0, 0], [1.9, 0], [2.05, -0.05], [2.05, -0.13], [1.8, -0.2], [0, -0.2]], { col: KS.hsl(0.11, 0.3, 0.62), seg: 48 }); b.lathe([[1.72, 0.003], [1.78, 0.003]], { col: KS.hsl(0.12, 0.8, 0.5), glow: 0.4, seg: 48 }); ped = G.mesh(b.attrs()); }
    bones = new Float32Array(C.RULE.bones * 12); shift = null; dirty = 2; document.body.classList.add('editing'); $('editor').hidden = false; $('editor').dataset.mode = mode; build(); panel(); palette(); KS.A.level('system');
  }
  function close(keep) {
    if (!E.active || E.guest) return; if (keep) { if (beast()) { E.d.name = ($('edName') ? $('edName').value : E.d.name).trim().slice(0, 24) || 'Безымянный'; } onSave(copy(E.d), E.act || 'save'); }
    E.active = false; E.drag = null; E.act = null; if (gpu) { gpu.free(); gpu = null; } if (ghost) { ghost.free(); ghost = null; } model = null; $('editor').hidden = true; document.body.classList.remove('editing'); KS.A.level(X.g.level);
  }

  // --- модель
  function build() {
    if (gpu) gpu.free(); const fast = E.drag && dirty < 2;
    if (beast()) { if (!E.drag) shift = null; model = C.mesh(E.d, fast ? 0.085 : 0.05, shift || undefined); if (E.drag && !shift) shift = model.sk.shift; }
    else model = Ship.build(E.d);
    gpu = G.mesh(model.attrs, model.idx); dirty = 0;
  }
  const lift = () => beast() ? 0 : 0.35 - model.bottom;                       // корабль висит над подставкой
  const toWorld = p => [p[0], p[1] + lift(), p[2]], fromWorld = p => [p[0], p[1] - lift(), p[2]];
  function change(fn, quiet) { // применить правку, только если тело после неё годится
    const g = copy(E.d); if (fn(g) === false) return false; const why = beast() ? C.problem(g) : g.parts.length > Ship.RULE.parts ? 'Больше деталей корпус не удержит' : null;
    if (why) { if (!quiet) say(why, 'bad'); return false; } E.d = g; dirty = Math.max(dirty, 1); return true;
  }
  const remember = s => { E.undo.push(s || JSON.stringify(E.d)); if (E.undo.length > 60) E.undo.shift(); };
  const step = fn => { const s = JSON.stringify(E.d); if (change(fn)) { remember(s); dirty = 2; panel(); return true; } return false; };
  function undo() { const s = E.undo.pop(); if (!s) return; E.d = JSON.parse(s); E.sel = null; dirty = 2; panel(); KS.A.blip([330, 262], 0.12); }

  // --- геометрия мыши
  function ray(x, y) {
    const c = canvas(), nx = x / c.clientWidth * 2 - 1, ny = 1 - y / c.clientHeight * 2;
    return { o: cam.eye, d: V.norm(V.add(cam.uRayZ, V.add(V.mul(cam.uRayX, nx), V.mul(cam.uRayY, ny)))) };
  }
  function scr(p) { const q = M.project(cam.vp, p); return q[2] <= 0 ? null : [(q[0] * 0.5 + 0.5) * canvas().clientWidth, (0.5 - q[1] * 0.5) * canvas().clientHeight, q[2]]; }
  const plane = (r, p, n) => { const k = V.dot(r.d, n); return Math.abs(k) < 1e-4 ? null : V.mad(r.o, r.d, V.dot(V.sub(p, r.o), n) / k); };
  const near = (x, y, p, r) => { const q = scr(p); return q ? Math.hypot(q[0] - x, q[1] - y) < r : false; };
  // куда попал луч: { p, part, limb } в координатах модели; body — только тело или корпус
  function cast(x, y, body) {
    const r = ray(x, y), n = body ? (beast() ? model.skinTris : model.hullTris) : (model.idx ? model.idx.length : model.pos.length / 3) / 3, h = Ship.hit(model.pos, model.idx, fromWorld(r.o), r.d, 0, n); if (!h) return null;
    const out = { p: V.mad(fromWorld(r.o), r.d, h.t), part: -1, limb: -1, side: 1 }; for (const q of model.ranges) if (h.tri >= q.from && h.tri < q.to) { if (q.part !== undefined) { out.part = q.part; out.side = q.side; } else { out.limb = q.limb; out.side = q.side; } } return out;
  }
  // ручки скелета
  function handles() {
    if (!beast() || E.walk || !model) return []; const sk = model.sk, n = sk.n, out = [];
    sk.S.forEach((p, i) => out.push({ k: 'node', i, p, r: 8 }));
    out.push({ k: 'end', i: 1, p: V.mad(sk.S[n - 1], V.norm(V.sub(sk.S[n - 1], sk.S[n - 2])), sk.r[n - 1] + 0.2), r: 10 }, { k: 'end', i: 0, p: V.mad(sk.S[0], V.norm(V.sub(sk.S[0], sk.S[1])), sk.r[0] + 0.2), r: 10 });
    sk.limbs.forEach((l, li) => { for (const s of [1, -1]) l.j.forEach((p, ji) => out.push({ k: 'joint', l: li, j: ji, s, p: [p[0] * s, p[1], p[2]], r: ji ? 8 : 7 })); }); return out;
  }
  function gizmo() { // кольца вращения и стрелки растяжения выбранной детали
    if (!E.sel || E.sel.part === undefined || !model || E.drag && !['ring', 'pull'].includes(E.drag.k)) return null; const i = E.sel.part, q = E.d.parts[i]; if (!q) return null;
    const a = beast() ? model.sk.parts[i] : model.seats[i]; if (!a) return null; const s = q.m === -1 ? -1 : q.m === 0 ? 1 : E.sel.side || 1, p = toWorld([a.p[0] * s, a.p[1], a.p[2]]), ax = [0, 1, 2].map(k => [a.R[k * 3] * s, a.R[k * 3 + 1], a.R[k * 3 + 2]]), z = scr(p); if (!z) return null;
    return { q, p, ax, rad: z[2] * 0.115 };
  }
  const ringAt = (z, k, f) => V.add(z.p, V.add(V.mul(z.ax[(k + 1) % 3], Math.cos(f) * z.rad), V.mul(z.ax[(k + 2) % 3], Math.sin(f) * z.rad)));
  function pickGizmo(x, y) {
    const z = gizmo(); if (!z) return null; for (let k = 0; k < 3; k++) if (near(x, y, V.mad(z.p, z.ax[k], z.rad * 1.45), 12)) return { k: 'pull', ax: k };
    let b = null, bd = 8; for (let k = 0; k < 3; k++) for (let i = 0; i < 48; i++) { const f = i / 48 * 6.2832, q = scr(ringAt(z, k, f)); if (!q) continue; const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; b = { k: 'ring', ax: k, f }; } } return b;
  }
  function pickHandle(x, y) { let b = null, bd = 1e9; for (const h of handles()) { const q = scr(h.p); if (!q) continue; const d = Math.hypot(q[0] - x, q[1] - y); if (d < h.r + 5 && d + q[2] * 0.4 < bd) { bd = d + q[2] * 0.4; b = h; } } return b; }

  // --- правки существа
  const toGenome = p => V.sub(p, model.sk.shift);
  function moveNode(i, p) { const q = toGenome(p); change(g => { g.spine[i][0] = q[1]; g.spine[i][1] = q[2]; C.relax(g.spine, i); }); }
  function pullEnd(end, p) { // тянешь за кончик — вырастает новый позвонок, толкаешь внутрь — убирается
    const q = toGenome(p), sp = E.d.spine, n = sp.length, last = end ? sp[n - 1] : sp[0], prev = end ? sp[n - 2] : sp[1], d = Math.hypot(q[1] - last[0], q[2] - last[1]), out = (q[1] - last[0]) * (last[0] - prev[0]) + (q[2] - last[1]) * (last[1] - prev[1]) > 0;
    const remap = (g, k) => { for (const o of [...g.limbs, ...g.parts]) if (o.a.c === undefined || o.a.c < 0) o.a.t = clamp(o.a.t + k, 0, g.spine.length - 1); };
    if (out && d > 0.36 + last[2]) change(g => { const nn = [q[1], q[2], Math.max(C.RULE.r[0], last[2] * 0.94)], head = g.parts.filter(o => (o.a.c === undefined || o.a.c < 0) && (end ? o.a.t > n - 1.7 : o.a.t < 0.7)); if (end) { g.spine.push(nn); for (const o of head) o.a.t += 1; C.relax(g.spine, n - 1); } else { g.spine.unshift(nn); remap(g, 1); for (const o of head) o.a.t = Math.max(0, o.a.t - 1); C.relax(g.spine, 1); } });
    else if (!out && n > C.RULE.nodes[0] && Math.hypot(q[1] - prev[0], q[2] - prev[1]) < 0.16 + last[2] * 0.6) change(g => { if (end) { g.spine.pop(); remap(g, 0); } else { g.spine.shift(); remap(g, -1); } });
    else if (d > 0.02) change(g => { const s = end ? g.spine[n - 1] : g.spine[0], k = Math.min(1, d) * 0.25, a = [q[1] - last[0], q[2] - last[1]]; s[0] += a[0] * k * 0.5; s[1] += a[1] * k * 0.5; C.relax(g.spine, end ? n - 2 : 1); }, true);
  }
  function moveJoint(li, ji, p) {
    const sk = model.sk, hip = sk.limbs[li].j[0], o = V.sub([Math.max(0.02, p[0]), p[1], p[2]], hip), B = C.RULE.bone;
    change(g => {
      const j = g.limbs[li].j, k = ji - 1, lim = (a, b) => { const d = V.sub(a, b), l = V.len(d) || 1e-6; return V.mad(b, d, clamp(l, B[0], B[1]) / l); };
      j[k] = o; for (let i = k - 1; i >= 0; i--) j[i] = lim(j[i], j[i + 1]); let prev = [0, 0, 0]; for (let i = 0; i < 3; i++) { j[i] = lim(j[i], prev); prev = j[i]; }
    });
  }
  function moveHip(li, x, y) { const h = cast(x, y, true); if (!h) return; const a = C.anchorFrom(model.sk, h.p); if (a.c >= 0) return; if (Math.abs(a.d[0]) < 0.25) a.d = V.norm([0.35, a.d[1], a.d[2]]); change(g => { g.limbs[li].a = { t: a.t, d: a.d }; }); }
  // После правки все ноги дотягиваются до земли
  function settle() { const sk = C.skeleton(E.d); if (!sk.legs.length) return; change(g => { sk.limbs.forEach((l, i) => { if (l.k !== 'leg') return; const foot = l.j[3][1] - C.footH(l), hip = l.j[0][1]; if (foot < 0.012) return; const k = hip / Math.max(0.05, hip - foot); if (k < 1.7) g.limbs[i].j = g.limbs[i].j.map(p => [p[0], p[1] * k, p[2]]); }); C.fix(g); }, true); }
  function newLimb(tip, a) {
    const T = C.TIPS[tip], r = 0.05, d = Math.abs(a.d[0]) < 0.25 ? V.norm([0.45, a.d[1], a.d[2]]) : a.d;
    const f = C.frameAt(model.sk.S, a.t), y = Math.max(0.18, f.p[1]), j = T.k === 'leg' ? [[0.07, -y * 0.42, 0.07], [0.07, -y * 0.78, -0.05], [0.09, -y + 0.07, 0.02]] : [[0.13, -0.12, 0.06], [0.16, -0.2, 0.24], [0.13, -0.22, 0.38]];
    return { k: T.k, tip, a: { t: a.t, d }, r: [r * 1.5, r * 1.1, r * 0.8, r * 0.85], j };
  }

  // --- нажатие, движение, отпускание
  function down(x, y, btn) {
    if (E.guest) { E.guest.down(x, y, btn); return; }
    E.mouse = { x, y }; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); if (btn === 2 || E.walk) { E.drag = { k: 'orbit' }; return; }
    const before = JSON.stringify(E.d), gz = pickGizmo(x, y); if (gz) { E.drag = { ...gz, before }; return; }
    const h = pickHandle(x, y), hit = cast(x, y), onPart = hit && hit.part >= 0;
    if (h && !(onPart && h.k === 'node')) { E.sel = h.k === 'joint' ? { limb: h.l } : null; E.drag = { ...h, before }; shift = model.sk.shift; panel(); return; }
    if (onPart) { E.sel = { part: hit.part, side: hit.side }; E.drag = { k: 'maybe', part: hit.part, side: hit.side, x, y, before }; panel(); KS.A.blip([440], 0.08); return; }
    if (hit && hit.limb >= 0) { E.sel = { limb: hit.limb }; panel(); } else if (E.sel) { E.sel = null; panel(); }
    E.drag = { k: 'orbit' };
  }
  function pickUp(q, index, before) { // деталь снята с тела и следует за курсором
    E.drag = { k: 'carry', q, index, before, spot: null }; if (index >= 0) { const g = copy(E.d); g.parts.splice(index, 1); E.d = g; } E.sel = null; if (beast()) shift = model.sk.shift; dirty = 1;
  }
  function takeNew(kind, x, y, limb) { if (E.walk) toggleWalk(); E.mouse = { x, y }; if (limb) { E.drag = { k: 'limb', tip: kind, before: JSON.stringify(E.d), spot: null }; if (beast()) shift = model.sk.shift; } else { const c = beast() ? C.PARTS[kind].cat : ''; pickUp({ k: kind, a: null, s: [1, 1, 1], q: [0, 0, 0, 1], m: c === 'mouth' || !E.sym ? 0 : 2 }, -1, JSON.stringify(E.d)); } }

  function move(x, y) {
    const dx = x - E.mouse.x, dy = y - E.mouse.y; E.mouse = { x, y }; const D = E.drag; if (!cam) return;
    if (!D) { E.hover = pickGizmo(x, y) || pickHandle(x, y); if (!E.hover) { const h = !E.walk && cast(x, y); E.hover = h && h.part >= 0 ? { k: 'part', part: h.part } : null; } return; }
    if (D.k === 'orbit') { E.cam.yaw += dx * 0.007; E.cam.pitch = clamp(E.cam.pitch + dy * 0.006, -0.5, 1.45); return; }
    if (D.k === 'maybe') { if (Math.hypot(x - D.x, y - D.y) > 5) { const q = copy(E.d.parts[D.part]); if (q.m !== 0 && D.side < 0 && q.m !== 2) q.m = -1; pickUp(q, D.part, D.before); } return; }
    const r = ray(x, y);
    if (D.k === 'node' || D.k === 'end') { // позвоночник живёт в плоскости симметрии
      const p0 = D.k === 'node' ? model.sk.S[D.i] : D.i ? model.sk.S[model.sk.n - 1] : model.sk.S[0]; let p = Math.abs(r.d[0]) > 0.22 ? plane(r, [0, 0, 0], [1, 0, 0]) : null; if (!p) { p = plane(r, p0, cam.fwd); if (p) p = [0, p[1], p0[2]]; }
      if (p) { if (V.dist(p, p0) > 1.2) p = V.mad(p0, V.norm(V.sub(p, p0)), 1.2); D.k === 'node' ? moveNode(D.i, p) : pullEnd(D.i, p); }
    } else if (D.k === 'joint') { if (D.j === 0) moveHip(D.l, x, y); else { const p0 = model.sk.limbs[D.l].j[D.j], w = [p0[0] * D.s, p0[1], p0[2]], p = plane(r, w, cam.fwd); if (p) moveJoint(D.l, D.j, [p[0] * D.s, p[1], p[2]]); } }
    else if (D.k === 'carry') {
      const h = cast(x, y, true); D.spot = null; D.at = null;
      if (h) {
        const a = beast() ? C.anchorFrom(model.sk, h.p) : Ship.toAnchor(model.H, h.p), side = h.p[0] < 0 ? -1 : 1, mid = Math.abs(h.p[0]) < (beast() ? 0.045 : 0.09) && (!beast() || a.c < 0); if (D.q.m !== 0 || E.sym) D.q.pair = 1;
        const st = beast() ? C.anchorPos(model.sk, model.f, mid ? { ...a, d: [0, a.d[1], a.d[2]] } : a) : Ship.seat(model.H, mid ? V.norm([0, a[1], a[2]]) : a);
        if (st) { D.at = { ...st, fr: st.fr || C.surfFrame(st.n) }; D.side = mid ? 1 : side; D.spot = { a: mid ? (beast() ? { ...a, d: V.norm([0, a.d[1], a.d[2]]) } : V.norm([0, a[1], a[2]])) : a, m: mid ? 0 : E.sym ? 2 : side }; }
      }
      if (!D.at) { const p = plane(r, [0, beast() ? 0.8 : 1, 0], cam.fwd); D.free = p || [0, 1, 0]; }
      dirtyGhost(D);
    } else if (D.k === 'limb') { const h = cast(x, y), a = h && C.anchorFrom(model.sk, h.p); D.spot = a && h.part < 0 ? { a, limb: a.c >= 0 ? a.c : -1 } : null; D.free = h ? toWorld(h.p) : plane(r, [0, 0.8, 0], cam.fwd); }
    else if (D.k === 'ring') {
      const z = gizmo(); if (!z) return; const a = scr(ringAt(z, D.ax, D.f)), b = scr(ringAt(z, D.ax, D.f + 0.05)); if (!a || !b) return; const T = [(b[0] - a[0]) / 0.05, (b[1] - a[1]) / 0.05], k = clamp((dx * T[0] + dy * T[1]) / Math.max(900, T[0] * T[0] + T[1] * T[1]), -0.5, 0.5);
      change(g => { const q = g.parts[E.sel.part]; q.q = Qt.norm(Qt.mul(q.q, Qt.axis(D.ax, k))).map(v => +v.toFixed(4)); });
    } else if (D.k === 'pull') { const z = gizmo(); if (!z) return; const a = scr(z.p), b = scr(V.mad(z.p, z.ax[D.ax], z.rad)); if (!a || !b) return; const T = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...T); const k = l > 8 ? (dx * T[0] + dy * T[1]) / l : -dy; const lim = beast() ? C.RULE.scale : Ship.RULE.scale; change(g => { const q = g.parts[E.sel.part]; q.s[D.ax] = +clamp(q.s[D.ax] * Math.exp(k * 0.008), ...lim).toFixed(3); }); }
  }
  function up(x, y) {
    const D = E.drag; E.drag = null; if (!D) return; const overUI = document.elementFromPoint(x, y), trash = overUI && overUI.closest && overUI.closest('#edPal');
    if (ghost) { ghost.free(); ghost = null; }
    if (D.k === 'orbit') return; if (D.k === 'maybe') { return; }
    if (D.k === 'carry') {
      const q = { k: D.q.k, a: D.spot && D.spot.a, s: D.q.s, q: D.q.q, m: D.spot ? D.spot.m : 0 };
      if (D.spot && change(g => { g.parts.push(q); })) { remember(D.before); E.sel = { part: E.d.parts.length - 1, side: D.side }; KS.A.blip([392, 523], 0.15); }
      else if (trash && D.index >= 0) { remember(D.before); KS.A.blip([262, 196], 0.15); }
      else { E.d = JSON.parse(D.before); if (!D.spot && !trash) say(beast() ? 'Мимо тела ставить нельзя' : 'Мимо корпуса ставить нельзя', 'bad'); }
    } else if (D.k === 'limb') {
      if (D.spot) { const T = C.TIPS[D.tip]; let ok; if (D.spot.limb >= 0) ok = change(g => { const l = g.limbs[D.spot.limb]; if (l.k !== T.k) { say('На ногу встают только ступни, на руку — только кисти'); return false; } l.tip = D.tip; }); else ok = change(g => { g.limbs.push(newLimb(D.tip, D.spot.a)); }); if (ok) { remember(D.before); E.sel = { limb: D.spot.limb >= 0 ? D.spot.limb : E.d.limbs.length - 1 }; KS.A.blip([392, 523], 0.15); } }
      else if (!trash) say('Конечность растёт только из тела', 'bad');
    } else if (JSON.stringify(E.d) !== D.before) remember(D.before);
    if (beast() && ['node', 'end', 'joint', 'limb'].includes(D.k)) settle();
    shift = null; dirty = 2; panel();
  }
  function wheel(dy, x, y) {
    if (E.guest) { E.guest.wheel(dy, x, y); return; }
    const h = E.drag ? null : pickHandle(x, y), k = Math.exp(-clamp(dy, -80, 80) * 0.0022), s = JSON.stringify(E.d);
    const grew = f => { if (change(f)) { if (!E.wheelAt || performance.now() - E.wheelAt > 600) remember(s); E.wheelAt = performance.now(); shift = null; panel(true); } };
    if (h && h.k === 'node') return grew(g => { g.spine[h.i][2] *= k; C.relax(g.spine, h.i); });
    if (h && h.k === 'joint') return grew(g => { const l = g.limbs[h.l]; l.r[h.j] = clamp(l.r[h.j] * k, ...C.RULE.limbR); });
    const D = E.drag; if (D && D.k === 'carry') { const lim = beast() ? C.RULE.scale : Ship.RULE.scale; D.q.s = D.q.s.map(v => clamp(v * k, ...lim)); dirtyGhost(D); return; }
    const c = cast(x, y); if (c && c.part >= 0 && E.sel && E.sel.part === c.part) { const lim = beast() ? C.RULE.scale : Ship.RULE.scale; return grew(g => { const q = g.parts[c.part]; q.s = q.s.map(v => +clamp(v * k, ...lim).toFixed(3)); }); }
    E.cam.to = clamp(E.cam.to * Math.exp(clamp(dy, -120, 120) * 0.0014), 1.6, 11);
  }
  function key(e) {
    if (E.guest) { E.guest.key(e); return; }
    if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ') { e.preventDefault(); undo(); return; } if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Delete' || e.code === 'Backspace') { e.preventDefault(); remove(); } else if (e.code === 'KeyX') { E.sym = !E.sym; panel(); } else if (e.code === 'Escape') { if (E.drag) { const D = E.drag; E.drag = null; if (D.before) E.d = JSON.parse(D.before); if (ghost) { ghost.free(); ghost = null; } dirty = 2; } else close(false); }
  }
  function remove() { const s = E.sel; if (!s) return; const ok = step(g => { if (s.part !== undefined) g.parts.splice(s.part, 1); else { g.limbs.splice(s.limb, 1); g.parts = g.parts.filter(p => p.a.c !== s.limb); for (const p of g.parts) if (p.a.c > s.limb) p.a.c--; } }); if (ok) { E.sel = null; panel(); KS.A.blip([262, 196], 0.15); } }
  function toggleWalk() { E.walk = !E.walk; E.sel = E.hover = null; E.phase = 0; panel(); }

  function dirtyGhost(D) {
    const P = defOf(D.q.k), out = C.newOut(), cols = beast() ? C.colors(E.d) : Ship.colors(E.d), R0 = M3.quat(D.q.q);
    if (D.at) { const Q = M3.mul(D.at.fr, R0); for (const s of D.spot.m === 2 ? [1, -1] : [D.spot.m === 0 ? 1 : D.spot.m]) C.place(out, P.make, [cols], Q, D.at.p, D.q.s, s, 0, -1); }
    else C.place(out, P.make, [cols], M3.mul(C.surfFrame([0, 1, 0]), R0), fromWorld(D.free), D.q.s, 1, 0, -1);
    if (ghost) ghost.free(); ghost = G.mesh([[0, 3, new Float32Array(out.p)], [1, 3, new Float32Array(out.n)], [2, 4, new Float32Array(out.c)]]);
  }

  // --- кадр
  const LIGHT = V.norm([0.55, 0.8, 0.5]), SKY3 = [0.42, 0.48, 0.46];
  function frame(dt) {
    if (E.guest) { E.guest.frame(dt); return; }
    t += dt; if (dirty) { if (E.drag || dirty > 1 || !E.wheelAt || performance.now() - E.wheelAt > 30) build(); }
    const c = E.cam; c.dist *= Math.pow(c.to / c.dist, 1 - Math.exp(-dt * 7)); const mid = beast() ? (model.sk.box[0][1] + model.sk.box[1][1]) * 0.5 : 0.35 - model.bottom; c.y = lerp(c.y === undefined ? mid : c.y, mid, 1 - Math.exp(-dt * 6));
    // узкое окно: панели сверху и снизу, поэтому камера дальше, а модель чуть ниже центра
    const w = canvas().clientWidth, slim = w < 720, D = c.dist * (slim ? clamp(1.05 * canvas().clientHeight / w, 1, 2.3) : 1), y0 = c.y + (slim ? D * 0.07 : 0), at = [0, y0, 0], eye = [Math.sin(c.yaw) * Math.cos(c.pitch) * D, y0 + Math.sin(c.pitch) * D, Math.cos(c.yaw) * Math.cos(c.pitch) * D]; if (eye[1] < 0.05) eye[1] = 0.05;
    cam = R.camera(eye, at, [0, 1, 0], 0.05, 60); R.begin();
    R.glow(cam, [-eye[0] * 1.6, 1.4, -eye[2] * 1.6], 11, [0.1, 0.2, 0.16], 0);
    R.ship(cam, { mesh: ped, pos: [0, 0, 0], up: [0, 1, 0], fwd: [0, 0, 1], size: 1 }, LIGHT, SKY3, 1, true);
    if (beast()) {
      const sk = model.sk, st = C.stats(E.d); let o = C.IDENT;
      if (E.walk) { const run = (Math.sin(t * 0.5) > 0.2) ? 1 : 0; E.run = lerp(E.run || 0, run, dt * 2); E.phase = (E.phase || 0) + dt * lerp(0.8, 1.7, E.run); o = C.pose(sk, { w: E.body || (E.body = {}), phase: E.phase, gait: 1, run: E.run, t, yaw: Math.sin(t * 0.7) * 0.3, bite: Math.max(0, Math.sin(t * 1.3) - 0.8) * 4 }, bones); }
      R.blob(cam, [0, 0.012, 0], [0, 1, 0], [0, 0, 1], Math.max(0.3, sk.box[1][0] * 1.2), st.length * 0.62, 0.5);
      R.creature(cam, gpu, o, M.basis([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0], 1), [0, 1, 0], LIGHT, SKY3, 1, true);
    } else {
      R.blob(cam, [0, 0.012, 0], [0, 1, 0], [0, 0, 1], 1.3, 1.3, 0.4);
      R.ship(cam, { mesh: gpu, pos: [0, lift(), 0], up: [0, 1, 0], fwd: [0, 0, 1], size: 1 }, LIGHT, SKY3, 1, true);
    }
    if (ghost && E.drag) R.ship(cam, { mesh: ghost, pos: [0, lift(), 0], up: [0, 1, 0], fwd: [0, 0, 1], size: 1, bad: !E.drag.at }, LIGHT, SKY3, 1, true);
  }
  function overlay(c2, text) {
    if (E.guest) { E.guest.overlay(c2, text); return; }
    if (!cam || !model) return; const dot = (p, r, fill, line) => { c2.beginPath(); c2.arc(p[0], p[1], r, 0, 7); if (fill) { c2.fillStyle = fill; c2.fill(); } if (line) { c2.strokeStyle = line; c2.lineWidth = 2; c2.stroke(); } };
    const same = (a, b) => a && b && a.k === b.k && a.i === b.i && a.l === b.l && a.j === b.j && a.s === b.s, act = E.drag || E.hover;
    if (beast() && !E.walk && !(E.drag && E.drag.k === 'carry')) {
      const H = handles(), S2 = H.filter(h => h.k === 'node').map(h => scr(h.p)); c2.beginPath(); S2.forEach((p, i) => p && (i ? c2.lineTo(p[0], p[1]) : c2.moveTo(p[0], p[1]))); c2.strokeStyle = 'rgba(244,195,79,.65)'; c2.lineWidth = 2; c2.stroke();
      model.sk.limbs.forEach((l, i) => { for (const s of [1, -1]) { c2.beginPath(); l.j.forEach((p, k) => { const q = scr([p[0] * s, p[1], p[2]]); if (q) k ? c2.lineTo(q[0], q[1]) : c2.moveTo(q[0], q[1]); }); c2.strokeStyle = E.sel && E.sel.limb === i ? 'rgba(111,199,214,1)' : 'rgba(111,199,214,.45)'; c2.stroke(); } });
      for (const h of H) { const p = scr(h.p); if (!p) continue; const hot = same(h, act); if (h.k === 'end') { dot(p, hot ? 11 : 9, hot ? GOLD : 'rgba(20,32,27,.85)', GOLD); text('+', p[0], p[1] + 5, hot ? '#22302a' : GOLD, 16); } else dot(p, hot ? 9 : h.k === 'node' ? 6 : 5, h.k === 'node' ? GOLD : SEA, hot ? INK : 'rgba(10,20,16,.8)'); }
    }
    const z = gizmo(); if (z) {
      for (let k = 0; k < 3; k++) { c2.beginPath(); let pen = 0; for (let i = 0; i <= 48; i++) { const q = scr(ringAt(z, k, i / 48 * 6.2832)); if (q) { pen ? c2.lineTo(q[0], q[1]) : c2.moveTo(q[0], q[1]); pen = 1; } } const hot = act && act.k === 'ring' && act.ax === k; c2.strokeStyle = AX[k]; c2.globalAlpha = hot ? 1 : 0.75; c2.lineWidth = hot ? 5 : 2.5; c2.stroke(); c2.globalAlpha = 1; }
      const o = scr(z.p); for (let k = 0; k < 3; k++) { const q = scr(V.mad(z.p, z.ax[k], z.rad * 1.45)); if (!q || !o) continue; const hot = act && act.k === 'pull' && act.ax === k; c2.beginPath(); c2.moveTo(o[0], o[1]); c2.lineTo(q[0], q[1]); c2.strokeStyle = AX[k]; c2.lineWidth = 1.5; c2.stroke(); const r = hot ? 9 : 7; c2.fillStyle = AX[k]; c2.fillRect(q[0] - r, q[1] - r, r * 2, r * 2); }
    }
    const D = E.drag; if (D && D.k === 'limb') { const m = E.mouse; dot([m.x, m.y], 13, D.spot ? 'rgba(169,211,106,.9)' : 'rgba(239,132,104,.9)', INK); text(C.TIPS[D.tip].name, m.x, m.y - 22, INK, 14); }
    if (D && D.k === 'carry' && !D.at) text(beast() ? 'Наведи на тело' : 'Наведи на корпус', E.mouse.x, E.mouse.y - 40, CORAL, 15);
    if (!D && E.hover) { const s = { node: 'Позвонок: тяни, колесо — толщина', end: 'Тяни наружу — новый позвонок, внутрь — убрать', joint: E.hover.j ? 'Сустав: тяни, колесо — толщина' : 'Основание: перетащи по телу', ring: 'Поворот', pull: 'Растянуть', part: 'Деталь: тащи или нажми для настройки' }[E.hover.k]; if (s) text(s, E.mouse.x, E.mouse.y - 26, INK, 13); }
  }

  // --- панели
  function thumb(kind, isLimb) {
    const id = E.mode + kind + isLimb; if (thumbs[id]) return thumbs[id]; const out = C.newOut(), cols = beast() ? C.colors(C.PRESETS[0]) : Ship.colors(Ship.DEFAULT);
    if (isLimb) { const T = C.TIPS[kind], r = 0.06; if (T.k === 'leg') { C.place(out, (b, c, q, h) => { b.tube([[0, 0.5, -0.02], [0, 0.26, 0.05], [0, 0.0, 0]], [0.085, 0.065, 0.055], { col: c[0], seg: 10 }); T.make(b, c, q, h); }, [cols, r, 0.08], M3.id(), [0, 0, 0], [1, 1, 1], 1, 0, -1); } else C.place(out, (b, c, q) => { b.tube([[0, -0.4, 0], [0, -0.18, -0.04], [0, 0, 0]], [0.08, 0.06, 0.055], { col: c[0], seg: 10 }); T.make(b, c, q); }, [cols, r], M3.id(), [0, 0, 0], [1, 1, 1], 1, 0, -1); }
    else C.place(out, defOf(kind).make, [cols], M3.id(), [0, 0, 0], [1, 1, 1], 1, 0, -1);
    const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (let i = 0; i < out.p.length; i++) { a[i % 3] = Math.min(a[i % 3], out.p[i]); b[i % 3] = Math.max(b[i % 3], out.p[i]); }
    return thumbs[id] = R.thumb([[0, 3, new Float32Array(out.p)], [1, 3, new Float32Array(out.n)], [2, 4, new Float32Array(out.c.map((v, i) => (i & 3) === 3 && v >= 8 ? 0 : v))]], V.lerp(a, b, 0.5), V.dist(a, b) * 0.5, beast() && defOf(kind) && defOf(kind).cat === 'eye' ? [0.35, 1, 0.45] : [0.9, 0.55, 0.8]).toDataURL();
  }
  const TABS = [['Ноги и руки', () => Object.keys(C.TIPS), 1], ['Глаза', () => Object.keys(C.PARTS).filter(k => C.PARTS[k].cat === 'eye')], ['Рты', () => Object.keys(C.PARTS).filter(k => C.PARTS[k].cat === 'mouth')], ...['Уши', 'Рога', 'Крылья', 'Хвосты', 'Панцири', 'Украшения'].map(t => [t, () => Object.keys(C.PARTS).filter(k => C.PARTS[k].cat === 'deco' && (C.PARTS[k].tab || 'Украшения') === t)])];
  function palette() {
    const T = beast() ? TABS[E.tab] : ['Детали', () => Object.keys(Ship.PARTS)], limb = !!T[2];
    $('edPal').innerHTML = (beast() ? `<nav>${TABS.map((q, i) => `<button data-tab="${i}" class="${i === E.tab ? 'on' : ''}">${q[0]}</button>`).join('')}</nav>` : '<h3>Детали корабля</h3>') + `<div class="grid">${T[1]().map(k => { const d = limb ? C.TIPS[k] : defOf(k); return `<div class="tile" data-k="${k}" data-l="${limb ? 1 : ''}"><img alt="" draggable="false" src="${thumb(k, limb)}"><span>${d.name}${d.diet ? `<small>${d.diet === 'pred' ? 'хищник' : 'травоядное'}</small>` : ''}</span></div>`; }).join('')}</div><p>Перетащи деталь на ${beast() ? 'тело' : 'корпус'}. Чтобы убрать, верни её сюда или нажми Delete.</p>`;
  }
  const bar = (v, max, bad) => `<div class="meter ${bad ? 'bad' : ''}"><i style="width:${clamp(v / max, 0, 1) * 100}%"></i></div>`;
  const shelf = () => [...C.PRESETS, C.PILOT, ...X.g.mine]; // готовые существа и свои чертежи
  function panel(light) {
    if (!E.active) return; const d = E.d, el = $('edSide'); if (light && el.contains(document.activeElement)) return; const cn = beast() ? ['Спина', 'Живот', 'Узор'] : ['Корпус', 'Детали', 'Металл'], cols = (beast() ? C : Ship).colors(d); E.ci = E.ci || 0; let h = '<button class="x" data-act="close" title="Закрыть (Esc)" aria-label="Закрыть">×</button>';
    if (beast()) {
      const s = C.stats(d); h += `<input id="edName" maxlength="24" value="${d.name.replace(/[&<>"]/g, '')}" aria-label="Имя существа"><div class="presets">${shelf().map((p, i) => `<button data-preset="${i}" class="${i > C.PRESETS.length ? 'mine' : ''}">${p.name}</button>`).join('')}</div>`;
      h += `<dl><dt>Масса</dt><dd>${bar(s.mass, C.RULE.mass, s.mass > C.RULE.mass * 0.92)}<span>${Math.round(s.mass)} из ${C.RULE.mass} кг</span></dd><dt>Рост и длина</dt><dd>${s.height.toFixed(1)} × ${s.length.toFixed(1)} м</dd><dt>Скорость</dt><dd>${bar(s.speed, 8.5)}</dd><dt>Позвонки</dt><dd>${d.spine.length} из ${C.RULE.nodes[1]}</dd><dt>Питание</dt><dd>${s.diet === 'pred' ? 'хищник' : 'травоядное'}</dd><dt>Равновесие</dt><dd class="${s.stable ? '' : 'warn'}">${s.stable ? 'устойчиво' : 'заваливается'}</dd></dl>`;
    } else h += `<h2>Мастерская формы</h2><div class="presets">${Ship.HULLS.map((q, i) => `<button data-hull="${i}" class="${d.hull === i ? 'on' : ''}">${q.name}</button>`).join('')}</div>${['Ширина', 'Высота', 'Длина'].map((n, i) => `<label>${n}<input type="range" data-hs="${i}" min="${Ship.RULE.hull[0]}" max="${Ship.RULE.hull[1]}" step="0.01" value="${d.s[i]}"></label>`).join('')}<dl><dt>Деталей</dt><dd>${d.parts.length} из ${Ship.RULE.parts}</dd><dt>Скорость от дюз</dt><dd>+${Math.round((Ship.speed(d) - 1) * 100)}%</dd></dl>`;
    h += `<div class="colors">${cn.map((n, i) => `<button data-ci="${i}" class="${i === E.ci ? 'on' : ''}"><i style="background:${KS.css(cols[i])}"></i>${n}</button>`).join('')}</div>${['Тон', 'Сочность', 'Светлота'].map((n, i) => `<label>${n}<input type="range" data-hsl="${i}" min="${i ? 0.05 : 0}" max="${i === 2 ? 0.85 : 1}" step="0.01" value="${d.col[E.ci][i]}"></label>`).join('')}`;
    if (beast()) h += `<div class="presets">${['Без узора', 'Полосы', 'Пятна', 'Седло'].map((n, i) => `<button data-pat="${i}" class="${(d.pat || 0) === i ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    h += `<div class="row2"><button data-act="sym" class="${E.sym ? 'on' : ''}">Симметрия (X)</button><button data-act="undo" ${E.undo.length ? '' : 'disabled'}>Отменить шаг</button>${beast() ? `<button data-act="walk" class="${E.walk ? 'on' : ''}">${E.walk ? 'Лепить' : 'Пройтись'}</button>` : ''}${E.sel ? '<button data-act="del">Удалить</button>' : ''}</div>`;
    h += `<div class="row2 main"><button class="go" data-act="save">Сохранить</button>${beast() ? `<button class="go alt" data-act="pilot">Играть за него</button>${X.canRelease() ? '<button class="go alt" data-act="release">Выпустить здесь</button>' : ''}` : '<button data-act="reset">Исходный вид</button>'}</div>`;
    el.innerHTML = h;
  }
  function init() {
    X = KS.game; const side = $('edSide'), pal = $('edPal');
    pal.addEventListener('pointerdown', e => { const q = e.target.closest('[data-tab]'); if (q) { E.tab = +q.dataset.tab; palette(); return; } const k = e.target.closest('.tile'); if (k) { e.preventDefault(); takeNew(k.dataset.k, e.clientX, e.clientY, !!k.dataset.l); } });
    pal.addEventListener('wheel', e => { const q = pal.querySelector('.grid'); if (q && q.scrollWidth > q.clientWidth + 4) { q.scrollLeft += e.deltaY || e.deltaX; e.preventDefault(); } }, { passive: false });
    side.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const q = b.dataset;
      if (q.preset !== undefined) { remember(); E.d = copy(shelf()[+q.preset]); E.sel = null; dirty = 2; shift = null; panel(); }
      else if (q.hull !== undefined) step(g => { g.hull = +q.hull; }); else if (q.pat !== undefined) step(g => { g.pat = +q.pat; }); else if (q.ci !== undefined) { E.ci = +q.ci; panel(); }
      else if (q.act === 'sym') { E.sym = !E.sym; const s = E.sel; if (s && s.part !== undefined && E.d.parts[s.part].m !== 0) step(g => { g.parts[s.part].m = E.sym ? 2 : s.side || 1; }); panel(); }
      else if (q.act === 'undo') undo(); else if (q.act === 'walk') toggleWalk(); else if (q.act === 'del') remove(); else if (q.act === 'reset') { remember(); E.d = copy(Ship.DEFAULT); E.sel = null; dirty = 2; panel(); }
      else if (q.act === 'close') close(false); else if (q.act) { E.act = q.act; close(true); }
    });
    side.addEventListener('pointerdown', e => { if (e.target.type === 'range') remember(); });
    side.addEventListener('input', e => { const q = e.target.dataset, v = +e.target.value; if (q.hsl !== undefined) { change(g => { g.col[E.ci][+q.hsl] = v; }); const i = side.querySelectorAll('.colors i')[E.ci]; if (i) i.style.background = KS.css((beast() ? C : Ship).colors(E.d)[E.ci]); } else if (q.hs !== undefined) change(g => { g.s[+q.hs] = v; }); else if (e.target.id === 'edName') E.d.name = e.target.value.replace(/[&<>"]/g, '').trim() || 'Безымянный'; });
    side.addEventListener('change', e => { if (e.target.type === 'range') { dirty = 2; panel(); } });
    addEventListener('pointermove', e => { if (E.active && !E.guest && (E.drag || e.target === canvas())) move(e.clientX, e.clientY); });
    addEventListener('pointerup', e => { if (E.active && !E.guest && E.drag) up(e.clientX, e.clientY); });
    addEventListener('pointercancel', () => { if (E.active && !E.guest && E.drag) { const D = E.drag; E.drag = null; if (D.before) E.d = JSON.parse(D.before); dirty = 2; } });
  }
  Object.assign(E, { open, close, frame, overlay, down, wheel, key, init, handles, scr, model: () => model, cast, gizmo });
  KS.E = E;
})();
