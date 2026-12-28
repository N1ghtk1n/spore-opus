// Библиотека и мастерская: карточки всех построек, существ, машин и кораблей игры и редактор, где дом, повозку, лодку или самолёт складывают из фигур.
// Работает на сцене редактора (js/editor.js): пока гость открыт, тот отдаёт ему мышь, клавиши и кадр.
(function () {
  'use strict';
  const KS = window.KS, { V, M, C, Ship, G, R, clamp, lerp } = KS, E = KS.E, Kit = KS.Kit, Lib = KS.Library, D = KS.Design, PARTS = KS.Parts.ALL, $ = id => document.getElementById(id);
  const INK = '#f3ecd9', GOLD = '#f4c34f', LEAF = '#a9d36a', CORAL = '#ef8468', SEA = '#6fc7d6', AX = [CORAL, LEAF, SEA], TAU = 6.28318531, LIGHT = V.norm([0.55, 0.8, 0.5]), SKY3 = [0.42, 0.48, 0.46];
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), r3 = v => Math.round(v * 1000) / 1000, plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return n + ' ' + (m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c); };
  const W = { active: false, mode: 'lib', d: null, sel: -1, hover: null, drag: null, undo: [], redo: [], cam: { yaw: 0.7, pitch: 0.28, dist: 9, to: 6, y: 0.8 }, tab: 0, group: 0, find: '', pick: null, issues: [], go: false };
  let X, el, pal, side, cam = null, t = 0, ground = null, rest = null, hot = null, spins = [], view = null, dirty = 0, lastSay = 0, saved = '', back = null, spinT = 0;
  const canvas = () => X.canvas, say = (s, k) => { const n = performance.now(); if (n - lastSay > 900) { lastSay = n; KS.UI.toast(s, k); } };

  // --- геометрия на показ: четвёртое число цвета у построек значит не то же, что у корабля
  function show(b, out) {
    const o = out || { p: [], n: [], c: [] }; for (let i = 0; i < b.p.length; i++) { o.p.push(b.p[i]); o.n.push(b.n[i]); } const w = Kit.DAY.wall[0];
    for (let i = 0; i < b.c.length; i += 4) { const a = b.c[i + 3], k = a > -1.5 && a < -0.5; o.c.push(k ? b.c[i] * w[0] * 1.5 : b.c[i], k ? b.c[i + 1] * w[1] * 1.5 : b.c[i + 1], k ? b.c[i + 2] * w[2] * 1.5 : b.c[i + 2], a >= 2 ? 0.95 : a >= 1 ? 0.45 : a > 0 ? a : 0); } return o;
  }
  const attrs = o => [[0, 3, new Float32Array(o.p)], [1, 3, new Float32Array(o.n)], [2, 4, new Float32Array(o.c)]];
  const bounds = p => { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i] < a[k]) a[k] = p[i]; if (p[i] > b[k]) b[k] = p[i]; } return { a, b, c: V.lerp(a, b, 0.5), r: V.dist(a, b) / 2 }; };
  // модель существа без скелета: для карточки и подставки
  function beastGeo(g, cell, q) { let m = C.mesh(g, cell); if (q && q.who) m = KS.Orders.outfit(m, g, q.k, q.who); /* жители особых планет — в своей одежде */ const A = m.attrs, o = { p: [], n: [], c: [] }; for (const i of m.idx) { for (let k = 0; k < 3; k++) { o.p.push(A[0][2][i * 3 + k]); o.n.push(A[1][2][i * 3 + k]); } for (let k = 0; k < 3; k++) o.c.push(A[2][2][i * 4 + k]); const h = A[2][2][i * 4 + 3]; o.c.push(h >= 8 ? 0 : h); /* от 8 — метки век, зрачков и губ, а не свет */ } return o; }

  // --- карточки
  const GROUPS = [['Здания', ['дом', 'здание']], ['Сооружения', ['сооружение', 'мост']], ['Наземный транспорт', ['наземный']], ['Водный транспорт', ['водный']], ['Воздушный транспорт', ['воздушный']], ['Существа', ['существо']], ['Корабли', ['корабль']], ['Вещи и свет', ['вещь', 'часть', 'свет']], ['Мои', []]];
  let base = null;
  function cards() {
    if (!base) {
      base = [...Lib.ALL.values()].map(bp => ({ id: bp.id, name: bp.name, kind: bp.kind, where: bp.set === 'LIGHT' ? 'Веридан, Кхарат, Гематр и другие миры орденов' : Lib.where(bp), bp }));
      const add = (g, name, where, i) => base.push({ id: 'beast:' + i, name: name[0].toUpperCase() + name.slice(1), kind: 'существо', where, beast: g }); let i = 0;
      for (const g of C.PRESETS) add(g, g.name, 'Дикие планеты', i++); for (const g of C.WILD) add(g, g.name, 'Дикие планеты', i++); for (const g of C.FOLK) add(g, g.name, 'Народы четырёх эпох', i++); KS.Orders.CAST.forEach((L, k) => { for (const q of L || []) if (q && q.g) { add(q.g(), q.name, Lib.WORLD[k], i++); Object.assign(base[base.length - 1], { met: 'cast:' + k, who: q, k }); } });
      base.push({ id: 'ship:0', name: 'Крылатка', kind: 'корабль', where: 'Твой ангар', ship: Ship.DEFAULT });
    }
    const my = Lib.mine.map(d => ({ id: 'my:' + d.id, name: d.name, kind: d.kind, where: D.RIDE.includes(d.kind) || Lib.SWAP[d.kind] ? d.eras.map(e => Lib.ERA[e]).join(', ') : '', my: d })), be = X.g.mine.map((g, i) => ({ id: 'mybeast:' + i, name: g.name, kind: 'существо', where: 'Где выпустишь', beast: g, own: i }));
    const sh = X.g.ship !== Ship.DEFAULT ? [{ id: 'ship:1', name: 'Твой корабль', kind: 'корабль', where: 'Твой ангар', ship: X.g.ship, own: 0 }] : []; const wild = Lib.wild.map((q, i) => ({ id: 'wild:' + q.g.name + ':' + q.at, name: q.g.name, kind: 'существо', where: q.at, at: q.at, beast: q.g })).reverse(); return [...my, ...be, ...sh, ...wild, ...base];
  }
  const metAt = q => q.at || Lib.met[q.met || q.id];
  const mineCard = q => !!q.my || q.own !== undefined;
  function shelf() {
    const f = W.find.trim().toLowerCase().replace(/ё/g, 'е'), K = GROUPS[W.group], all = cards(); return all.filter(q => { if (f) return (q.name + ' ' + q.kind + ' ' + q.where + ' ' + (metAt(q) || '')).toLowerCase().replace(/ё/g, 'е').split(' ').some(w => w.startsWith(f)) || q.name.toLowerCase().replace(/ё/g, 'е').includes(f); return K[1].length ? K[1].includes(q.kind) : mineCard(q); });
  }
  function geo(q, small) { if (q.bp) return show(Kit.raw(q.bp, null)); if (q.my) { const o = { p: [], n: [], c: [] }; for (const x of q.my.items) show(D.geom(q.my, x), o); return o; } if (q.beast) return beastGeo(q.beast, small ? 0.11 : 0.05, q); const m = Ship.build(q.ship), o = { p: [], n: [], c: [] }, A = m.attrs, I = m.idx || Array.from({ length: A[0][2].length / 3 }, (_, i) => i); for (const i of I) { for (let k = 0; k < 3; k++) { o.p.push(A[0][2][i * 3 + k]); o.n.push(A[1][2][i * 3 + k]); } for (let k = 0; k < 4; k++) o.c.push(A[2][2][i * 4 + k]); } return o; }
  // картинки делаются по одной за кадр и только для тех карточек, что видны
  const pics = new Map(); let line = [];
  const picKey = q => q.my ? q.id + JSON.stringify(q.my).length + ':' + KS.hash(JSON.stringify(q.my).split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7) >>> 0, 1) : q.own !== undefined ? q.id + JSON.stringify(q.beast || q.ship).length : q.id;
  function picture(q) { const o = geo(q, true); if (!o.p.length) return ''; if (q.kind === 'дом' || q.kind === 'здание') for (let i = 1; i < o.p.length; i += 3) o.p[i] = Math.max(-0.03, o.p[i]); /* то, что уходит в землю, на карточке не нужно */ const b = bounds(o.p); return R.thumb(attrs(o), b.c, Math.max(0.05, b.r * 0.92), [0.75, 0.5, 0.95]).toDataURL(); }
  function feed() {
    const t0 = performance.now(); while (line.length && performance.now() - t0 < 7) { const { img, q, key } = line.shift(); if (!img.isConnected) continue; const box = img.getBoundingClientRect(), P = pal.getBoundingClientRect(); if (box.bottom < P.top - 120 || box.top > P.bottom + 240) { late.push({ img, q, key }); continue; } let u = pics.get(key); if (u === undefined) { try { u = picture(q); } catch (e) { u = ''; } pics.set(key, u); } if (u) img.src = u; else img.style.visibility = 'hidden'; }
  }
  let late = []; const wake = () => { if (late.length) { line = line.concat(late); late = []; } };

  // --- открыть и закрыть
  function dom() {
    if (el) return; el = document.createElement('div'); el.id = 'works'; el.hidden = true; el.innerHTML = '<section id="wkPal" aria-label="Библиотека"></section><section id="wkSide" aria-label="Свойства"></section><input type="file" id="wkFile" accept=".json,application/json" hidden>'; document.body.insertBefore(el, $('modal')); pal = $('wkPal'); side = $('wkSide'); wire();
  }
  function open(opt) {
    X = KS.game; dom(); if (E.active && !W.active) return; X.g.keys = {}; if (!W.active) { W.active = true; E.active = true; E.guest = W; document.body.classList.add('editing'); el.hidden = false; KS.A.level('system'); }
    if (!ground) { const b = new Kit.B(); b.lathe([[0, -0.7], [7.1, -0.7], [7.15, -0.06], [7, 0], [0, 0]], { col: KS.hsl(0.24, 0.24, 0.17), seg: 64 }); const g = 0.004; for (let i = -6; i <= 6; i++) { const L = Math.sqrt(46 - i * i), w = i ? 0.008 : 0.018; b.quad([i - w, g, L], [i + w, g, L], [i + w, g, -L], [i - w, g, -L], KS.hsl(0.2, 0.22, 0.26)); b.quad([-L, g, i + w], [L, g, i + w], [L, g, i - w], [-L, g, i - w], KS.hsl(0.2, 0.22, 0.26)); } b.tri([0.22, g * 2, 6.2], [-0.22, g * 2, 6.2], [0, g * 2, 6.75], KS.hsl(0.12, 0.8, 0.5)); ground = G.mesh(b.attrs()); }
    if (opt && opt.d) edit(opt.d); else library(opt && opt.pick);
  }
  function close() { if (!W.active) return; if (W.mode === 'edit') { leave(); return; } W.active = false; E.active = false; E.guest = null; drop(); el.hidden = true; document.body.classList.remove('editing'); KS.A.level(X.g.level); }
  const drop = () => { for (const m of [rest, hot, view && view.m]) if (m) m.free(); for (const s of spins) s.m.free(); rest = hot = view = null; spins = []; };
  function leave(force) { if (!force && JSON.stringify(W.d) !== saved && !W.sure) { W.sure = true; say('Чертёж не сохранён. Закрой ещё раз, если он не нужен', 'bad'); return; } W.sure = false; drop(); library(back); }

  // --- библиотека
  function library(pick) { W.mode = 'lib'; el.dataset.mode = 'lib'; W.drag = null; W.sel = -1; drop(); const L = cards(); W.cam.pitch = 0.26; choose(L.find(q => q.id === (pick || W.pick)) || shelf()[0] || L[0]); shelves(); }
  function shelves(keepScroll) {
    const L = shelf(), y = keepScroll ? pal.scrollTop : 0, typed = document.activeElement && document.activeElement.id === 'wkFind';
    if (!$('wkFind')) pal.innerHTML = '<h3>Библиотека</h3><input id="wkFind" type="search" placeholder="Поиск: имя, планета, эпоха" aria-label="Поиск"><nav></nav><p class="count"></p><div class="grid"></div>';
    pal.querySelector('nav').innerHTML = GROUPS.map((g, i) => `<button data-group="${i}" class="${!W.find && i === W.group ? 'on' : ''}">${g[0]}</button>`).join(''); pal.querySelector('.count').textContent = L.length ? plural(L.length, 'карточка', 'карточки', 'карточек') : W.find ? 'Ничего не нашлось' : 'Здесь появятся твои чертежи';
    const grid = pal.querySelector('.grid'); grid.innerHTML = L.map(q => `<div class="tile ${q.id === W.pick ? 'on' : ''}" data-id="${esc(q.id)}" role="button" tabindex="0"><img alt="" draggable="false"><span>${esc(q.name)}</span>${mineCard(q) ? '<small class="mine">твоё</small>' : metAt(q) ? '<small class="met">встречено</small>' : ''}</div>`).join(''); line = []; late = [];
    [...grid.children].forEach((n, i) => { const q = L[i], key = picKey(q), u = pics.get(key), img = n.firstChild; if (u) img.src = u; else line.push({ img, q, key }); }); pal.scrollTop = y; if (typed) $('wkFind').focus();
  }
  function choose(q) {
    if (!q) return; W.pick = q.id; W.card = q; if (view) view.m.free(); view = null; const o = geo(q); if (!o.p.length) { info(); return; } const b = bounds(o.p), k = 2.5 / Math.max(0.01, Math.max(b.b[1] - b.a[1], (b.b[0] - b.a[0]) * 0.95, (b.b[2] - b.a[2]) * 0.95)), low = q.kind === 'дом' || q.kind === 'здание' ? 0 : b.a[1];
    view = { m: G.mesh(attrs(o)), k, off: [-b.c[0] * k, -low * k, -b.c[2] * k], h: (b.b[1] - low) * k, size: V.sub(b.b, b.a), tris: o.p.length / 9 }; W.cam.to = 6.4; W.cam.y = view.h * 0.5; info(); for (const n of pal.querySelectorAll('.tile')) n.classList.toggle('on', n.dataset.id === q.id);
  }
  const figs = L => (typeof L === 'string' ? JSON.parse(L) : L).reduce((a, q) => a + (q[0] === 'n' ? q[1] * figs(q[4]) : q[0] === 'g' ? figs(q[2]) : 1), 0);
  function info() {
    const q = W.card, my = mineCard(q), met = metAt(q), s = view ? view.size : [0, 0, 0], n = q.bp ? figs(q.bp.parts) : q.my ? q.my.items.reduce((a, x) => a + figs(x.p) * (x.n || 1) * (x.m ? 2 : 1), 0) : 0, m = q.beast ? 1 : 3.3;
    let h = `<button class="x" data-act="close" title="Закрыть (Esc)" aria-label="Закрыть">×</button><h2>${esc(q.name)}</h2><dl><dt>Что это</dt><dd>${esc(q.kind)}</dd><dt>Где встречается</dt><dd>${esc(q.where) || '—'}</dd><dt>Встречено</dt><dd>${met ? esc(met) : my ? '—' : 'ещё нет'}</dd><dt>Кто сделал</dt><dd>${my ? q.my && q.my.by ? esc(q.my.by) : 'ты' : q.at || q.beast ? 'сама природа' : 'мастера Космосева'}</dd><dt>Размеры</dt><dd>${s.map(v => (v * m).toFixed(1).replace('.', ',')).join(' × ')} м</dd>${n ? `<dt>Состав</dt><dd>${plural(n, 'фигура', 'фигуры', 'фигур')}</dd>` : ''}</dl>`;
    if (q.my) { const bad = D.check(q.my).filter(e => e[2]); if (bad.length) h += `<p class="warn">${esc(bad[0][1])}</p>`; h += `<label class="tick"><input type="checkbox" data-off ${q.my.off ? '' : 'checked'}>Можно строить в городах</label>`; }
    h += `<div class="row2"><button class="go" data-act="${my ? 'edit' : 'copy'}">${my ? 'Изменить' : 'Изменить копию'}</button>${q.my ? '<button data-act="dup">Сделать копию</button>' : ''}${my || q.beast ? '<button data-act="file">В файл</button>' : ''}${my && !q.ship ? '<button data-act="kill">Удалить</button>' : ''}</div>`;
    h += `<h3>Собрать новое</h3><div class="presets"><button data-new="дом">Дом</button><button data-new="здание">Здание</button><button data-new="наземный">Повозка или машина</button><button data-new="водный">Лодка</button><button data-new="воздушный">Летающая машина</button><button data-new="существо">Существо</button></div><div class="row2"><button data-act="load">Загрузить из файла</button></div>`;
    h += `<div class="world"><label class="tick"><input type="checkbox" data-world ${Lib.on ? 'checked' : ''}>Мои постройки в мире</label><p>${Lib.on ? 'Твои дома и машины встречаются в городах подходящей эпохи.' : 'Выключено: города такие, какими были всегда.'}</p></div>`; side.innerHTML = h; side.scrollTop = 0;
  }
  function start(kind) {
    if (kind === 'существо') { close(); X.openBeast(); return; } const d = D.fresh(kind), put = (k, at, o) => { const q = D.item(d, k, at); Object.assign(q, o || {}); d.items.push(q); return q; }; d.name = { 'дом': 'Мой дом', 'здание': 'Моё здание', 'наземный': 'Моя машина', 'водный': 'Моя лодка', 'воздушный': 'Мой летун' }[kind];
    if (kind === 'дом') { put('room', [0, 0, 0]); put('door', [0, 0, 0.6]); put('gable', [0, 1.03, 0]); } else if (kind === 'здание') { put('hall', [0, 0, 0]); put('door2', [0, 0, 0.75]); put('flat', [0, 1.23, 0], { s: [1.75, 1, 1.2] }); d.eras = [1, 2, 3]; }
    else if (kind === 'наземный') { put('carbody', [0, 0, 0]); put('tyre', [0.27, 0, 0.42], { m: 1 }); put('tyre', [0.27, 0, -0.42], { m: 1 }); d.eras = [3]; } else if (kind === 'водный') { put('hull', [0, 0, 0]); d.eras = [0, 1, 2, 3]; } else { put('fuselage', [0, 0, 0]); put('wing', [0, 0.3, 0.15]); put('tailfin', [0, 0.42, -0.95]); put('prop', [0, 0.3, 1.18]); d.eras = [3]; }
    edit(d);
  }

  // --- мастерская: открыть чертёж
  function edit(d) { back = W.pick; if (view) { view.m.free(); view = null; } W.mode = 'edit'; el.dataset.mode = 'edit'; W.d = D.copy(d); saved = JSON.stringify(W.d); W.sel = -1; W.undo = []; W.redo = []; W.go = false; W.sure = false; W.tab = D.RIDE.includes(d.kind) ? KS.Parts.CATS.indexOf('Ход') : 0; const B = D.box(W.d), h = Math.max(B.hi[1], (B.hi[0] - B.lo[0]) * 0.8, (B.hi[2] - B.lo[2]) * 0.8, 1); W.cam.to = clamp(h * 2.7, 2.8, 60); W.cam.y = B.hi[1] * 0.5; W.cam.pitch = 0.3; dirty = 2; palette(); test(); panel(); }
  const cur = () => W.d.items[W.sel], remember = s => { W.undo.push(s || JSON.stringify(W.d)); if (W.undo.length > 80) W.undo.shift(); W.redo.length = 0; W.sure = false; };
  const touchd = () => { dirty = 2; test(); panel(); }, step = fn => { const s = JSON.stringify(W.d); if (fn() === false) return; remember(s); touchd(); };
  function travel(a, b) { const s = a.pop(); if (!s) return; b.push(JSON.stringify(W.d)); W.d = JSON.parse(s); W.sel = Math.min(W.sel, W.d.items.length - 1); touchd(); KS.A.blip([330, 262], 0.12); }
  const undo = () => travel(W.undo, W.redo), redo = () => travel(W.redo, W.undo);
  function test() { W.issues = D.check(W.d); }
  function build() { // всё неподвижное — одной моделью, выбранное — отдельной, крутящееся — каждое своей
    for (const s of spins) s.m.free(); spins = []; const a = { p: [], n: [], c: [] }, h = { p: [], n: [], c: [] };
    if (W.go) { const q = D.build(W.d, null); show(q.body, a); spins = q.spins.map(s => ({ ...s, m: G.mesh(attrs(show(s.b))) })); } else W.d.items.forEach((q, i) => show(D.geom(W.d, q), i === W.sel ? h : a));
    if (rest) rest.free(); if (hot) hot.free(); rest = a.p.length ? G.mesh(attrs(a)) : null; hot = h.p.length ? G.mesh(attrs(h)) : null; dirty = 0;
  }

  // --- мышь
  function ray(x, y) { const c = canvas(), nx = x / c.clientWidth * 2 - 1, ny = 1 - y / c.clientHeight * 2; return { o: cam.eye, d: V.norm(V.add(cam.uRayZ, V.add(V.mul(cam.uRayX, nx), V.mul(cam.uRayY, ny)))) }; }
  function scr(p) { const q = M.project(cam.vp, p); return q[2] <= 0 ? null : [(q[0] * 0.5 + 0.5) * canvas().clientWidth, (0.5 - q[1] * 0.5) * canvas().clientHeight, q[2]]; }
  function hit(x, y, skip) { // ближайшая деталь под лучом: { i, p, n }
    const r = ray(x, y); let b = null; W.d.items.forEach((q, i) => { if (i === skip) return; const g = D.geom(W.d, q), n = g.p.length / 9; if (!n) return; let a = 0, z = b ? b.t : 1e9; for (let k = 0; k < 3; k++) { if (Math.abs(r.d[k]) < 1e-9) { if (r.o[k] < g.lo[k] || r.o[k] > g.hi[k]) return; continue; } const u = (g.lo[k] - r.o[k]) / r.d[k], v = (g.hi[k] - r.o[k]) / r.d[k]; a = Math.max(a, Math.min(u, v)); z = Math.min(z, Math.max(u, v)); } if (a > z + 1e-6) return; const h = Ship.hit(g.p, null, r.o, r.d, 0, n); if (h && (!b || h.t < b.t)) { const j = h.tri * 9, P = k => [g.p[j + k * 3], g.p[j + k * 3 + 1], g.p[j + k * 3 + 2]]; let N = V.norm(V.cross(V.sub(P(1), P(0)), V.sub(P(2), P(0)))); if (V.dot(N, r.d) > 0) N = V.mul(N, -1); b = { i, t: h.t, n: N }; } });
    if (b) b.p = V.mad(r.o, r.d, b.t); return b;
  }
  const floor = (x, y, h) => { const r = ray(x, y), k = (h - r.o[1]) / r.d[1]; return k > 0 && k < 80 ? V.mad(r.o, r.d, k) : null; };
  // ручки выбранной детали: вверх-вниз, три размера, три кольца поворота
  function gizmo() {
    const q = cur(); if (!q || W.go || W.drag && ['move', 'carry'].includes(W.drag.k)) return null; const g = D.geom(W.d, { p: q.p, at: q.at, r: q.r, s: q.s, o: q.o, k: q.k, b: q.b, w: q.w, q: q.q, part: q.part }), c = V.lerp(g.lo, g.hi, 0.5), z = scr(c); if (!z || !g.p.length) return null; const T = D.moves({ ...q, n: 1 }, 0, 0)[0], b = { p: [1, 0, 0, 0, 1, 0, 0, 0, 1], n: [0, 0, 0, 0, 0, 0, 0, 0, 0], c: Array(12).fill(0) }; Kit.bend(b, 0, { r: T.r }); const ax = [b.p.slice(0, 3), b.p.slice(3, 6), b.p.slice(6, 9)], rad = clamp(z[2] * 0.125, 0.12, 9); return { q, c, ax, rad, top: [c[0], g.hi[1], c[2]] };
  }
  const ringAt = (z, k, f) => { const a = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], u = a[(k + 1) % 3], v = a[(k + 2) % 3]; return V.add(z.c, V.add(V.mul(u, Math.cos(f) * z.rad), V.mul(v, Math.sin(f) * z.rad))); }, lift = z => [z.c[0], Math.max(z.top[1], z.c[1] + z.rad * 1.42) + z.rad * 0.5, z.c[2]], grip = (z, k) => V.mad(z.c, z.ax[k], z.rad * 1.42);
  function pickGizmo(x, y) {
    const z = gizmo(); if (!z) return null; const near = (p, r) => { const q = scr(p); return q && Math.hypot(q[0] - x, q[1] - y) < r; }; if (near(lift(z), 15)) return { k: 'lift' }; for (let k = 0; k < 3; k++) if (near(grip(z, k), 12)) return { k: 'pull', ax: k };
    let b = null, bd = 7; for (let k = 0; k < 3; k++) for (let i = 0; i < 48; i++) { const f = i / 48 * TAU, q = scr(ringAt(z, k, f)); if (!q) continue; const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; b = { k: 'ring', ax: k, f }; } } return b;
  }
  // куда встанет деталь: окна и двери — на стену лицом наружу, крыши — сверху, остальное — на землю или на то, что под ней
  function seat(q, x, y, grab, skip) {
    const P = D.partOf(q), h = hit(x + grab[0], y + grab[1], skip), snap = v => Math.abs(v) < 0.07 ? 0 : Math.round(v * 20) / 20; if (P.on === 'wall') {
      if (h) { const flat = Math.hypot(h.n[0], h.n[2]); if (flat > 0.35) { const a = Math.atan2(h.n[0], h.n[2]), n = [h.n[0] / flat, 0, h.n[2] / flat], along = V.dot(h.p, [n[2], 0, -n[0]]), dep = V.dot(h.p, n), u = snap(along); q.r = [0, r3(a), 0]; q.at = [r3(n[2] * u + n[0] * dep), P.door ? 0 : r3(Math.round(h.p[1] * 20) / 20 - (P.id === 'steps' || P.id === 'ramp' || P.id === 'ladder' || P.id === 'buttress' ? h.p[1] : 0)), r3(-n[0] * u + n[2] * dep)]; return true; } if (!P.door) { q.at = [snap(h.p[0]), r3(h.p[1]), snap(h.p[2])]; return true; } }
      const f = floor(x + grab[0], y + grab[1], 0); if (f) { q.at = [snap(f[0]), P.door ? 0 : 0.4, snap(f[2])]; return true; } return false;
    }
    if (h) { q.at = [snap(h.p[0]), h.n[1] > 0.3 || P.on === 'top' ? r3(h.n[1] > 0.3 ? h.p[1] : D.geom(W.d, W.d.items[h.i]).hi[1]) : 0, snap(h.p[2])]; if (h.n[1] > 0.3 && (P.on === 'top' || !P.on)) { const g = D.geom(W.d, W.d.items[h.i]), c = V.lerp(g.lo, g.hi, 0.5); if (Math.abs(q.at[0] - c[0]) < 0.12) q.at[0] = r3(c[0]); if (Math.abs(q.at[2] - c[2]) < 0.12) q.at[2] = r3(c[2]); if (g.hi[1] - q.at[1] < 0.35 && h.n[1] < 0.95) q.at[1] = r3(q.at[1] - 0.06); } return true; }
    const f = floor(x + grab[0], y + grab[1], 0); if (!f) return false; q.at = [snap(f[0]), 0, snap(f[2])]; return true;
  }
  function down(x, y, btn) {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); W.mouse = { x, y }; if (W.mode === 'lib' || btn === 2 || W.go) { W.drag = { k: 'orbit' }; return; } const before = JSON.stringify(W.d), z = pickGizmo(x, y); if (z) { W.drag = { ...z, before }; return; }
    const h = hit(x, y); if (!h) { W.drag = { k: 'orbit', tap: [x, y] }; return; } if (W.sel !== h.i) { W.sel = h.i; dirty = 2; panel(); KS.A.blip([440], 0.08); } const q = cur(), a = scr(q.at); W.drag = { k: 'maybe', x, y, before, grab: a ? [a[0] - x, a[1] - y] : [0, 0] };
  }
  function move(x, y) {
    const m = W.mouse || { x, y }, dx = x - m.x, dy = y - m.y, dr = W.drag; W.mouse = { x, y }; if (!cam) return; if (!dr) { if (W.mode === 'edit') { W.hover = pickGizmo(x, y); if (!W.hover) { const h = !W.go && hit(x, y); W.hover = h ? { k: 'part', i: h.i } : null; } } return; }
    if (dr.k === 'orbit') { W.cam.yaw -= dx * 0.007; W.cam.pitch = clamp(W.cam.pitch + dy * 0.006, -0.12, 1.45); if (Math.abs(dx) + Math.abs(dy) > 2) spinT = 4; return; }
    if (dr.k === 'maybe') { if (Math.hypot(x - dr.x, y - dr.y) < 5) return; dr.k = 'move'; if (D.partOf(cur()).on === 'wall') dr.grab = [0, 0]; }
    if (dr.k === 'move') { if (seat(cur(), x, y, dr.grab, W.sel)) dirty = 1; return; }
    if (dr.k === 'carry') { const over = overPal(x, y); if (over) { if (W.sel >= 0) { W.d.items.splice(W.sel, 1); W.sel = -1; dirty = 1; } return; } if (W.sel < 0) { W.d.items.push(dr.q); W.sel = W.d.items.length - 1; } if (seat(dr.q, x, y, [0, 0], W.sel)) dirty = 1; return; }
    const z = gizmo(), q = cur(); if (!z) return; dirty = 1;
    if (dr.k === 'lift') { const a = scr(z.c), b = scr(V.add(z.c, [0, 0.2, 0])); if (a && b) { const k = Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2; dr.acc = (dr.acc === undefined ? q.at[1] : dr.acc) - dy / Math.max(20, k); q.at[1] = r3(Math.abs(dr.acc) < 0.03 ? 0 : clamp(dr.acc, -20, 40)); } }
    else if (dr.k === 'ring') { const a = scr(ringAt(z, dr.ax, dr.f)), b = scr(ringAt(z, dr.ax, dr.f + 0.05)); if (!a || !b) return; const T = [(b[0] - a[0]) / 0.05, (b[1] - a[1]) / 0.05], k = clamp((dx * T[0] + dy * T[1]) / Math.max(900, T[0] * T[0] + T[1] * T[1]), -0.5, 0.5); dr.acc = (dr.acc === undefined ? q.r[dr.ax] : dr.acc) + k; const s = Math.PI / 12, n = Math.round(dr.acc / s) * s; q.r[dr.ax] = r3(Math.abs(dr.acc - n) < 0.06 ? n : dr.acc); }
    else if (dr.k === 'pull') { const a = scr(z.c), b = scr(grip(z, dr.ax)); if (!a || !b) return; const T = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...T), k = l > 8 ? (dx * T[0] + dy * T[1]) / l : -dy; q.s[dr.ax] = r3(clamp(q.s[dr.ax] * Math.exp(k * 0.007), 0.1, 8)); }
  }
  const overPal = (x, y) => { const r = pal.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
  function up(x, y) {
    const dr = W.drag; W.drag = null; if (!dr || W.mode === 'lib') return; if (dr.k === 'orbit') { if (dr.tap && Math.hypot(x - dr.tap[0], y - dr.tap[1]) < 5 && W.sel >= 0) { W.sel = -1; dirty = 2; panel(); } return; } if (dr.k === 'maybe') return;
    if (dr.k === 'move' && overPal(x, y)) { W.d.items.splice(W.sel, 1); W.sel = -1; KS.A.blip([262, 196], 0.15); } else if (dr.k === 'carry') { if (W.sel < 0) { W.d = JSON.parse(dr.before); touchd(); return; } KS.A.blip([392, 523], 0.15); }
    if (JSON.stringify(W.d) !== dr.before) remember(dr.before); touchd();
  }
  function take(id, x, y) { if (W.go) { W.go = false; } if (W.d.items.length >= D.LIMIT.items) { say('Больше деталей чертёж не вместит', 'bad'); return; } const before = JSON.stringify(W.d), q = D.item(W.d, id); W.sel = -1; W.mouse = { x, y }; W.drag = { k: 'carry', q, before }; dirty = 2; }
  // нажали на деталь и не потащили: ставим её туда, где она уместна
  function drop1(id) { step(() => { const q = D.item(W.d, id), P = PARTS[id], B = D.box(W.d); if (P.on === 'wall') q.at = [0, P.door ? 0 : Math.max(0.4, r3(B.hi[1] * 0.4)), r3(B.hi[2])]; else if (P.on === 'top') q.at = [0, r3(B.hi[1]), 0]; else q.at = W.d.items.length ? [r3(B.hi[0] + 0.6), 0, 0] : [0, 0, 0]; W.d.items.push(q); W.sel = W.d.items.length - 1; }); }
  function wheel(dy, x, y) {
    if (W.mode === 'edit' && W.sel >= 0 && !W.go && !W.drag) { const h = hit(x, y); if (h && h.i === W.sel) { const s = JSON.stringify(W.d), k = Math.exp(-clamp(dy, -80, 80) * 0.002), q = cur(); q.s = q.s.map(v => r3(clamp(Math.abs(v) * k, 0.1, 8) * Math.sign(v))); if (!W.wheelAt || performance.now() - W.wheelAt > 600) remember(s); W.wheelAt = performance.now(); dirty = 1; W.late = 0.25; return; } }
    W.cam.to = clamp(W.cam.to * Math.exp(clamp(dy, -120, 120) * 0.0014), 1.6, 70);
  }
  function key(e) {
    if (e.target && e.target.id === 'wkFind' && e.code === 'Escape' && W.find) { W.find = ''; e.target.value = ''; shelves(); return; } const typing = e.target.tagName === 'INPUT' && !['range', 'checkbox', 'color'].includes(e.target.type), cmd = e.metaKey || e.ctrlKey; if (e.code === 'Escape') { if (W.drag && W.drag.before) { W.d = JSON.parse(W.drag.before); W.drag = null; W.sel = -1; touchd(); } else if (W.mode === 'edit' && W.sel >= 0) { W.sel = -1; dirty = 2; panel(); } else close(); return; } if (typing) return;
    if (W.mode === 'lib') { if ((e.code === 'Enter' || e.code === 'Space') && e.target.dataset && e.target.dataset.id) { e.preventDefault(); choose(cards().find(q => q.id === e.target.dataset.id)); } return; }
    if (cmd && e.code === 'KeyZ') { e.preventDefault(); e.shiftKey ? redo() : undo(); } else if (cmd && e.code === 'KeyD') { e.preventDefault(); clone(); } else if (e.code === 'Delete' || e.code === 'Backspace') { e.preventDefault(); remove(); } else if (e.code === 'KeyX' && cur()) step(() => { mirror(cur()); });
    else if (cur() && /^Arrow/.test(e.code)) { e.preventDefault(); step(() => { const q = cur(), v = { ArrowLeft: [0, -0.05], ArrowRight: [0, 0.05], ArrowUp: e.shiftKey ? [1, 0.05] : [2, -0.05], ArrowDown: e.shiftKey ? [1, -0.05] : [2, 0.05] }[e.code]; q.at[v[0]] = r3(q.at[v[0]] + v[1]); }); }
  }
  const mirror = q => { if (q.m) delete q.m; else q.m = 1; };
  const remove = () => { if (W.sel >= 0) { step(() => { W.d.items.splice(W.sel, 1); W.sel = -1; }); KS.A.blip([262, 196], 0.15); } }, clone = () => { if (cur() && W.d.items.length < D.LIMIT.items) step(() => { const q = D.copy(cur()); q.at[0] = r3(q.at[0] + 0.4); delete q.was; W.d.items.push(q); W.sel = W.d.items.length - 1; }); };

  // --- кадр
  function frame(dt) {
    t += dt; if (W.mode === 'lib') { wake(); feed(); } else { if (dirty) build(); if (W.late > 0 && (W.late -= dt) <= 0) { test(); panel(); } }
    const c = W.cam; spinT = Math.max(0, spinT - dt); if (W.mode === 'lib' && !W.drag && !spinT) c.yaw += dt * 0.4; c.dist *= Math.pow(c.to / c.dist, 1 - Math.exp(-dt * 7)); const mid = W.mode === 'lib' ? (view ? view.h * 0.5 : 0.8) : D.box(W.d).hi[1] * 0.45; c.mid = lerp(c.mid === undefined ? mid : c.mid, mid, 1 - Math.exp(-dt * 5));
    const w = canvas().clientWidth, H = canvas().clientHeight, slim = w < 720, d = c.dist * (slim ? clamp(1.05 * H / w, 1, 2.3) : clamp(1.15 * H / w + 0.12, 1, 1.6)), at = [0, c.mid, 0]; if (!slim) { const pw = pal.offsetWidth, sw = side.offsetWidth, k = (pw - sw) / w * d * 0.42; at[0] -= Math.cos(c.yaw) * k; at[2] += Math.sin(c.yaw) * k; } const eye = [at[0] + Math.sin(c.yaw) * Math.cos(c.pitch) * d, at[1] + Math.sin(c.pitch) * d, at[2] + Math.cos(c.yaw) * Math.cos(c.pitch) * d]; if (eye[1] < 0.06) eye[1] = 0.06;
    cam = R.camera(eye, at, [0, 1, 0], 0.05, 160); R.begin(); R.glow(cam, [-eye[0] * 1.6, 1.4, -eye[2] * 1.6], 11 + d, [0.1, 0.2, 0.16], 0); const ship = (mesh, pos, o) => R.ship(cam, { mesh, pos, up: [0, 1, 0], fwd: [0, 0, 1], size: 1, ...o }, LIGHT, SKY3, 1, true);
    if (W.mode === 'lib') { ship(ground, [0, 0, 0], { size: 0.42 }); if (view) { R.blob(cam, [0, 0.012, 0], [0, 1, 0], [0, 0, 1], Math.max(0.3, view.size[0] * view.k * 0.55), Math.max(0.3, view.size[2] * view.k * 0.55), 0.4); ship(view.m, view.off, { size: view.k }); } return; }
    const boat = W.d.kind === 'водный', B = D.box(W.d), big = Math.max(1, Math.max(Math.abs(B.lo[0]), B.hi[0], Math.abs(B.lo[2]), B.hi[2]) / 5.2); ship(ground, [0, boat ? -0.32 : 0, 0], { size: big });
    if (rest) ship(rest, [0, 0, 0]); if (hot) ship(hot, [0, 0, 0], { bad: W.drag && W.drag.k === 'carry' && false }); for (const s of spins) { const g = s.kind === 'x' ? t * 3 : s.kind === 'oar' ? Math.sin(t * 2.6) * 0.5 : t * (s.r > 1 ? 1.6 : 13), [f, u] = D.roll(s.a, g % TAU); R.ship(cam, { mesh: s.m, pos: s.o, up: u, fwd: f, size: 1 }, LIGHT, SKY3, 1, true); }
  }
  function overlay(c2, text) {
    if (!cam || W.mode !== 'edit') return; const act = W.drag || W.hover, z = gizmo();
    for (const e of W.issues) if (e[0]) { const i = W.d.items.indexOf(e[0]); if (i < 0) continue; const g = D.geom(W.d, e[0]), p = scr([(g.lo[0] + g.hi[0]) / 2, g.hi[1], (g.lo[2] + g.hi[2]) / 2]); if (p) { c2.beginPath(); c2.arc(p[0], p[1] - 14, 10, 0, 7); c2.fillStyle = CORAL; c2.fill(); text('!', p[0], p[1] - 9, INK, 15); } }
    if (z) {
      for (let k = 0; k < 3; k++) { c2.beginPath(); let pen = 0; for (let i = 0; i <= 48; i++) { const q = scr(ringAt(z, k, i / 48 * TAU)); if (q) { pen ? c2.lineTo(q[0], q[1]) : c2.moveTo(q[0], q[1]); pen = 1; } } const h = act && act.k === 'ring' && act.ax === k; c2.strokeStyle = AX[k]; c2.globalAlpha = h ? 1 : 0.7; c2.lineWidth = h ? 5 : 2.5; c2.stroke(); c2.globalAlpha = 1; }
      const o = scr(z.c); for (let k = 0; k < 3; k++) { const q = scr(grip(z, k)); if (!q || !o) continue; const h = act && act.k === 'pull' && act.ax === k, r = h ? 9 : 7; c2.beginPath(); c2.moveTo(o[0], o[1]); c2.lineTo(q[0], q[1]); c2.strokeStyle = AX[k]; c2.lineWidth = 1.5; c2.stroke(); c2.fillStyle = AX[k]; c2.fillRect(q[0] - r, q[1] - r, r * 2, r * 2); }
      const l = scr(lift(z)); if (l) { const h = act && act.k === 'lift', r = h ? 14 : 11; c2.beginPath(); c2.moveTo(l[0], l[1] - r); c2.lineTo(l[0] + r * 0.8, l[1]); c2.lineTo(l[0] - r * 0.8, l[1]); c2.closePath(); c2.moveTo(l[0], l[1] + r * 1.3); c2.lineTo(l[0] + r * 0.8, l[1] + r * 0.3); c2.lineTo(l[0] - r * 0.8, l[1] + r * 0.3); c2.closePath(); c2.fillStyle = h ? INK : GOLD; c2.fill(); }
    }
    if (!W.drag && W.hover) { const s = { lift: 'Выше и ниже', pull: 'Растянуть', ring: 'Повернуть', part: W.hover.i === W.sel ? 'Тащи. Колесо — размер' : 'Выбрать' }[W.hover.k]; if (s && W.mouse) text(s, W.mouse.x, W.mouse.y - 20, INK, 13); }
  }

  // --- панели мастерской
  const tiles = {}; function thumb(id) { if (tiles[id]) return tiles[id]; const P = PARTS[id], o = show(Kit.raw({ mode: 1, mats: P.mats, parts: P.parts }, null)), b = bounds(o.p); return tiles[id] = R.thumb(attrs(o), b.c, b.r * 0.9, P.on === 'wall' ? [0.5, 0.35, 1] : [0.75, 0.5, 0.95]).toDataURL(); }
  function palette() { const L = Object.values(PARTS).filter(p => p.cat === KS.Parts.CATS[W.tab]); pal.innerHTML = `<h3>Детали</h3><nav>${KS.Parts.CATS.map((c, i) => `<button data-tab="${i}" class="${i === W.tab ? 'on' : ''}">${c}</button>`).join('')}</nav><div class="grid">${L.map(p => `<div class="tile" data-k="${p.id}"><img alt="" draggable="false" src="${thumb(p.id)}"><span>${p.name}</span></div>`).join('')}</div><p>Тащи деталь на сцену. Окна и двери встают на стену сами. Чтобы убрать деталь, перетащи её обратно сюда.</p>`; }
  const MATS = ['p.wall0', 'p.wall1', 'p.wall2', 'p.roof', 'p.roof2', 'p.flag', 'p.flag2', 'p.cloth0', 'p.cloth1', 'p.cloth2', 'краска', 'город.дерево', 'город.доска', 'город.камень', 'город.кирпич', 'город.белила', 'город.бетон', 'город.стекло', 'город.железо', 'город.солома', 'город.чернота', 'край.белый камень', 'край.сланец', 'край.медь', 'край.золото', 'край.дёрн', 'край.зелень', 'край.войлок', 'край.холст', 'край.рог', 'край.свет', 'край.огонь', 'ад.огонь', 'ад.железо', 'ад.шкура', 'пепел.ржавчина', 'пепел.бетон'];
  const label = n => typeof n !== 'string' ? 'свой цвет' : n[0] === 'p' && n[1] === '.' ? 'народ: ' + (Kit.PAL[n.slice(2).replace(/\d/, '')] || n) : n[0] === 'c' && n[1] === '.' ? 'орден: ' + (Kit.INKS[n.slice(2)] || n) : n.replace(/^.*\./, ''), rgb = m => { const q = Kit.tone(m, W.d, null).c; return KS.css(q.slice(0, 3).map(v => clamp(v, 0, 1))); }, hex = m => { const q = Kit.tone(m, W.d, null).c; return '#' + q.slice(0, 3).map(v => Math.round(Math.pow(clamp(v, 0, 1), 1 / 2.2) * 255).toString(16).padStart(2, '0')).join(''); };
  const RANGE = [['k', 'Сужение', -0.6, 0.95, 0.05], ['b', 'Изгиб', -1.5, 1.5, 0.05], ['w', 'Скрутка', -3.1, 3.1, 0.1], ['q', 'Скругление', 0, 1, 0.1]];
  function panel() {
    if (!W.active || W.mode !== 'edit') return; const d = W.d, q = cur(), bad = W.issues.filter(e => e[2]), y = side.scrollTop; let h = `<button class="x" data-act="close" title="Закрыть (Esc)" aria-label="Закрыть">×</button><input id="wkName" maxlength="${D.LIMIT.name}" value="${esc(d.name)}" aria-label="Название"><div class="presets">${D.KINDS.map(k => `<button data-kind="${k}" class="${d.kind === k ? 'on' : ''}">${k}</button>`).join('')}</div><div class="presets">${Lib.ERA.map((e, i) => `<button data-era="${i}" class="${d.eras.includes(i) ? 'on' : ''}">${e}</button>`).join('')}</div>`;
    h += W.issues.length ? `<ul class="issues">${[...new Set(W.issues.map(e => e[1]))].map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : `<p class="fine">Всё держится${D.HOUSE.includes(d.kind) ? ', в дверь можно войти' : ''}</p>`;
    if (q) {
      const P = D.partOf(q); h += `<h3>${esc(P.name || 'Деталь')}</h3>`; if (!P.move) h += RANGE.map(([k, n, a, b, s]) => `<label>${n}<input type="range" data-r="${k}" min="${a}" max="${b}" step="${s}" value="${q[k] || 0}"></label>`).join('');
      h += ['Ширина', 'Высота', 'Глубина'].map((n, i) => `<label>${n}<input type="range" data-s="${i}" min="0.1" max="4" step="0.05" value="${Math.abs(q.s[i])}"></label>`).join('') + `<label>Копий<input type="range" data-n min="1" max="${D.LIMIT.n}" step="1" value="${q.n || 1}"></label>`; if (q.n > 1) h += (q.ax === 3 ? '' : `<label>Шаг<input type="range" data-gap min="-3" max="3" step="0.05" value="${q.gap === undefined ? 0.6 : q.gap}"></label>`) + `<div class="presets">${['В ряд', 'Вверх', 'В глубину', 'По кругу'].map((n, i) => `<button data-ax="${i}" class="${(q.ax || 0) === i ? 'on' : ''}">${n}</button>`).join('')}</div>`;
      const U = D.used(q.p); if (!U.includes(W.mat)) W.mat = U[0]; h += `<div class="colors">${U.slice(0, 12).map(i => `<button data-mat="${i}" class="${i === W.mat ? 'on' : ''}"><i style="background:${rgb(d.mats[i])}"></i>${esc(label(d.mats[i][0]))}</button>`).join('')}</div>`;
      if (U.length) h += `<div class="mats">${MATS.map(n => `<button data-to="${n}" title="${esc(label(n))}" aria-label="${esc(label(n))}" style="background:${rgb([n])}"></button>`).join('')}<input type="color" data-own value="${hex(d.mats[W.mat])}" title="Свой цвет" aria-label="Свой цвет"></div><label class="tick"><input type="checkbox" data-all ${W.all ? 'checked' : ''}>Красить этот материал везде</label>`;
      h += `<div class="row2"><button data-act="mirror" class="${q.m ? 'on' : ''}">Отражение (X)</button><button data-act="clone">Копия</button><button data-act="split">Разобрать</button><button data-act="del">Удалить</button></div>`;
    } else h += '<p class="soft">Нажми на деталь, чтобы изменить её форму и материал.</p>';
    h += `<div class="row2"><button data-act="undo" ${W.undo.length ? '' : 'disabled'}>Отменить</button><button data-act="redo" ${W.redo.length ? '' : 'disabled'}>Вернуть</button>${D.RIDE.includes(d.kind) || d.items.some(x => /"spin"/.test(JSON.stringify(x.p))) ? `<button data-act="go" class="${W.go ? 'on' : ''}">${W.go ? 'Остановить' : 'Запустить ход'}</button>` : ''}</div><div class="row2 main"><button class="go" data-act="save" ${bad.length ? 'disabled' : ''}>Сохранить</button><button data-act="close">К библиотеке</button></div>`; side.innerHTML = h; side.scrollTop = y;
  }
  // сменить материал: у детали или во всём чертеже
  function repaint(m) { const from = W.mat; step(() => { const to = D.mat(W.d, m); if (to === from) return false; for (const q of W.all ? W.d.items : [cur()]) if (D.used(q.p).includes(from)) q.p = D.paint(q.p, i => i === from ? to : i); W.mat = to; }); }
  function save() {
    const d = W.d; d.name = D.clean(d) ? D.clean(d).name : 'Без названия'; test(); const bad = W.issues.find(e => e[2]); if (bad) { say(bad[1], 'bad'); return; } const S = new Set(d.items.flatMap(q => D.used(q.p))), map = new Map(); const mats = []; d.mats.forEach((m, i) => { if (S.has(i)) { map.set(i, mats.length); mats.push(m); } }); if (mats.length < d.mats.length) { for (const q of d.items) q.p = D.paint(q.p, i => map.get(i)); d.mats = mats; }
    if (d.off) delete d.off; const ok = Lib.save(D.copy(d)); Lib.change(); saved = JSON.stringify(d); W.undo = []; back = 'my:' + d.id; W.group = GROUPS.length - 1; W.find = ''; KS.UI.toast(ok ? `${d.name}: чертёж в библиотеке` : 'Браузер не дал сохранить: места нет или режим приватный', ok ? 'good' : 'bad'); KS.A.blip([392, 494, 587], 0.15); drop(); library(back);
  }
  function toFile(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 40).replace(/ /g, '_') + '.kosmosev.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  async function fromFile(f) { const s = f.size < 3e6 ? await f.text() : '', o = D.open(s); if (!o) { KS.UI.toast('Это не чертёж Космосева или файл повреждён', 'bad'); return; } const d = o.d; if (o.kind === 'существо') { const L = X.g.mine, i = L.findIndex(q => q.name === d.name); if (i >= 0) d.name = (d.name + ' (из файла)').slice(0, 24); L.push(d); if (L.length > 12) L.shift(); X.save(); W.group = GROUPS.length - 1; W.find = ''; library('mybeast:' + L.indexOf(d)); KS.UI.toast(`${d.name}: загружено`, 'good'); return; } if (o.kind === 'корабль') { close(); X.openShip(d); return; } if (!d.by) d.by = 'из файла'; Lib.save(d); Lib.change(); W.group = GROUPS.length - 1; W.find = ''; library('my:' + d.id); KS.UI.toast(`${d.name}: загружено`, 'good'); }

  // --- кнопки
  function act(a) {
    const q = W.card; if (a === 'close') { close(); return; } if (a === 'load') { $('wkFile').click(); return; }
    if (W.mode === 'lib') {
      if (a === 'copy' || a === 'edit') { if (q.beast) { const g = D.cleanBeast(q.beast) || JSON.parse(JSON.stringify(q.beast)); if (a === 'copy') g.name = (q.name + ' (копия)').slice(0, 24); close(); X.openBeast(g); return; } if (q.ship) { close(); X.openShip(); return; } const d = q.my ? D.copy(q.my) : D.take(q.bp); if (!q.my) d.name = (d.name + ' (копия)').slice(0, D.LIMIT.name); edit(d); if (!q.my) saved = ''; if (d.big) say('Постройка очень большая: проверка опоры для неё выключена'); }
      else if (a === 'dup') { const d = D.copy(q.my); d.id = D.fresh().id; d.name = (d.name + ' (копия)').slice(0, D.LIMIT.name); Lib.save(d); Lib.change(); library('my:' + d.id); } else if (a === 'file') toFile(q.name, q.my ? D.wrapFile(q.my) : D.wrapOther(q.beast ? 'существо' : 'корабль', q.beast ? JSON.parse(C.pack(q.beast)) : q.ship));
      else if (a === 'kill') { const b = side.querySelector('[data-act=kill]'); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Точно удалить?'; return; } if (q.my) { Lib.drop(q.my.id); Lib.change(); } else { X.g.mine.splice(q.own, 1); X.save(); } W.pick = null; library(); } return;
    }
    if (a === 'save') save(); else if (a === 'undo') undo(); else if (a === 'redo') redo(); else if (a === 'del') remove(); else if (a === 'clone') clone(); else if (a === 'mirror') step(() => mirror(cur())); else if (a === 'go') { W.go = !W.go; W.sel = -1; dirty = 2; panel(); }
    else if (a === 'split') { const L = D.split(W.d, cur()); if (!L) { say('Эту деталь дальше не разобрать', 'bad'); return; } step(() => { W.d.items.splice(W.sel, 1, ...L); W.sel = -1; }); }
  }
  function wire() {
    pal.addEventListener('click', e => { const g = e.target.closest('[data-group]'), c = e.target.closest('[data-id]'), b = e.target.closest('[data-tab]'); if (g) { W.group = +g.dataset.group; W.find = ''; $('wkFind').value = ''; shelves(); choose(shelf()[0]); } else if (c) { choose(cards().find(q => q.id === c.dataset.id)); KS.A.blip([440], 0.08); } else if (b) { W.tab = +b.dataset.tab; palette(); } });
    pal.addEventListener('dblclick', e => { if (W.mode === 'lib' && e.target.closest('[data-id]')) act(mineCard(W.card) ? 'edit' : 'copy'); });
    pal.addEventListener('pointerdown', e => { const k = e.target.closest('[data-k]'); if (!k) return; e.preventDefault(); const x0 = e.clientX, y0 = e.clientY, id = k.dataset.k; W.tap = { id, x: x0, y: y0 }; });
    pal.addEventListener('input', e => { if (e.target.id === 'wkFind') { W.find = e.target.value; shelves(); } });
    side.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const q = b.dataset; if (q.act) act(q.act); else if (q.new) start(q.new); else if (q.kind) step(() => { W.d.kind = q.kind; if (W.d.from) delete W.d.free; }); else if (q.era !== undefined) step(() => { const i = +q.era, L = W.d.eras; if (L.includes(i)) { if (L.length < 2) return false; L.splice(L.indexOf(i), 1); } else L.push(i); L.sort(); }); else if (q.ax !== undefined) step(() => { cur().ax = +q.ax; }); else if (q.mat !== undefined) { W.mat = +q.mat; panel(); } else if (q.to) repaint([q.to]); });
    let held = null; const live = e => { const q = e.target.dataset, v = +e.target.value, c = cur(); if (!c || q.own !== undefined) return false; if (held === null) held = JSON.stringify(W.d); if (q.r) { if (v) c[q.r] = v; else delete c[q.r]; } else if (q.s !== undefined) c.s[+q.s] = v * (Math.sign(c.s[+q.s]) || 1); else if (q.n !== undefined) { c.n = v; if (v < 2) delete c.n; } else if (q.gap !== undefined) c.gap = v; else return false; dirty = 1; return true; };
    side.addEventListener('input', e => { if (e.target.id === 'wkName') { W.d.name = e.target.value; W.sure = false; } else if (e.target.type === 'range') live(e); });
    side.addEventListener('change', e => { const q = e.target.dataset; if (e.target.type === 'range') { if (held && held !== JSON.stringify(W.d)) remember(held); held = null; touchd(); } else if (q.all !== undefined) W.all = e.target.checked; else if (q.own !== undefined) { const v = e.target.value, f = i => r3(Math.pow(parseInt(v.slice(i, i + 2), 16) / 255, 2.2)); repaint([[f(1), f(3), f(5)]]); } else if (q.off !== undefined) { const d = D.copy(W.card.my); if (e.target.checked) delete d.off; else d.off = 1; Lib.save(d); Lib.change(); W.card.my = d; } else if (q.world !== undefined) { Lib.on = e.target.checked; info(); KS.UI.toast(Lib.on ? 'Твои чертежи появятся в городах подходящей эпохи' : 'Города снова такие, какими были', 'good'); } });
    $('wkFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) fromFile(f); });
    addEventListener('pointermove', e => { if (!W.active) return; if (W.tap) { if (Math.hypot(e.clientX - W.tap.x, e.clientY - W.tap.y) > 6) { const q = W.tap; W.tap = null; take(q.id, e.clientX, e.clientY); } return; } if (W.drag || e.target === canvas()) move(e.clientX, e.clientY); });
    addEventListener('pointerup', e => { if (!W.active) return; if (W.tap) { const q = W.tap; W.tap = null; drop1(q.id); return; } if (W.drag) up(e.clientX, e.clientY); }); addEventListener('pointercancel', () => { if (!W.active) return; W.tap = null; if (W.drag) { if (W.drag.before) { W.d = JSON.parse(W.drag.before); W.sel = -1; touchd(); } W.drag = null; } });
  }
  Object.assign(W, { open, close, frame, overlay, down, wheel, key, cards, choose, start, edit, save, scr, act, gizmo, lift, grip });
  KS.W = W;
})();
