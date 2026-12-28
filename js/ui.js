// Интерфейс: DOM-панели и 2D-разметка поверх сцены.
(function () {
  'use strict';
  const KS = window.KS, { U, D, V, clamp, css } = KS, $ = id => document.getElementById(id);
  let X, g, ov, c2, modal = null, hudT = 0;
  const INK = '#f3ecd9', GOLD = '#f4c34f', LEAF = '#a9d36a', CORAL = '#ef8468', DIM = 'rgba(243,236,217,.55)';
  const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return n + ' ' + (m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c); };
  const chip = i => `<i class="gem" style="background:${css(U.CRYSTALS[i].col)}"></i>`;
  const cost = c => c.map((n, i) => n ? `${n} ${U.CRYSTALS[i].name}` : '').filter(Boolean).join(', ');
  const costHtml = c => c.map((n, i) => n ? `<span class="${g.cargo[i] >= n ? '' : 'lack'}" title="${U.CRYSTALS[i].name}">${chip(i)}${n}</span>` : '').join('');

  function init() {
    X = KS.game; g = X.g; ov = $('overlay'); c2 = ov.getContext('2d');
    $('zin').onclick = () => X.nudge(-1); $('zout').onclick = () => X.nudge(1);
    $('acts').onclick = e => { const b = e.target.closest('[data-k]'); if (b) { b.blur(); ({ F: X.keyF, R: X.keyR, T: X.keyT, G: X.keyG, X: X.flash, V: X.keyV, E: X.useNear, 'Пробел': () => { g.pl.foot.jump = true; }, Esc: X.up })[b.dataset.k](); } };
    $('shopBtn').onclick = openShop; $('shipBtn').onclick = X.openShip; $('beastBtn').onclick = X.openBeast; $('libBtn').onclick = () => { $('libBtn').blur(); KS.W.open(); }; $('helpBtn').onclick = help; $('memBtn').onclick = toggleMem;
    $('sndBtn').onclick = () => { $('sndBtn').textContent = KS.A.toggle() ? 'Звук выкл.' : 'Звук вкл.'; };
    $('tools').innerHTML = `<button class="tag beam" id="beamBtn"><kbd>Пробел</kbd><b>Луч сбора</b><small>держать</small></button>` + X.TOOLS.map((t, i) => `<button class="tag" data-i="${i}"><kbd>${i + 1}</kbd><b>${t.label}</b><small>${t.d ? '6 энергии' : t.id === 'sow' ? '1 образец' : costHtml(X.POST)}</small></button>`).join('');
    $('tools').onclick = e => { const b = e.target.closest('[data-i]'); if (b) X.tool(+b.dataset.i); };
    const bb = $('beamBtn'); bb.onpointerdown = () => { g.beamBtn = true; }; for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) bb.addEventListener(ev, () => { g.beamBtn = false; });
    $('harvest').onclick = X.harvest; $('pressOpt').checked = g.press; $('pressOpt').onchange = e => { X.setPress(e.target.checked); e.target.blur(); };
    $('modal').onclick = e => { if (e.target === $('modal') || e.target.closest('[data-close]')) closeModal(); const b = e.target.closest('[data-buy]'); if (b) X.buy(b.dataset.buy); if (e.target.closest('[data-reset]')) { const r = e.target; if (r.dataset.sure) X.reset(); else { r.dataset.sure = 1; r.textContent = 'Точно стереть всё?'; } } };
    if (innerWidth > 900) $('mem').hidden = false;
  }

  function level() {
    document.body.dataset.level = g.level; const s = X.stream.sys, st = s || U.star(g.star), e = g.level === 'planet' && X.cur();
    const crumb = (n, l, cur) => cur ? `<b>${n}</b>` : `<button data-l="${l}">${n}</button>`;
    $('crumbs').innerHTML = [crumb('Галактика', 'galaxy', g.level === 'galaxy'), g.level !== 'galaxy' ? crumb(st.name, 'system', g.level === 'system') : '', e ? crumb(e.body.name, 'planet', true) : ''].filter(Boolean).join('<span>/</span>');
    $('crumbs').onclick = ev => { const b = ev.target.closest('[data-l]'); if (!b) return; X.up(); if (b.dataset.l === 'galaxy') g.out = 'galaxy'; };
    const foot = X.onFoot(), sea = X.inSea(), gas = e && e.body.gas, civ = e && X.stream.planet && X.stream.planet.civ; document.body.dataset.foot = foot ? 1 : ''; document.body.dataset.sea = sea ? 1 : '';
    $('acts').innerHTML = (g.level === 'galaxy' ? [['F', 'Войти в систему'], ['R', 'К ближайшей новой звезде'], ['G', 'Вся галактика']] : g.level === 'system' ? [['F', 'Спуститься'], ['R', 'К ближайшей планете'], ['G', 'Вся галактика']] : sea ? [['V', g.pl.sink < 0 ? 'Всплываем' : 'Всплыть']] : foot ? [['F', 'Взлёт'], ['R', 'К кораблю'], ['X', 'Вспышка'], ...(g.press ? [['E', 'Взять'], ['Пробел', 'Прыжок']] : []), ['Esc', 'В космос']] : [g.canDive ? ['V', 'Погрузиться'] : null, gas ? null : ['F', 'Сесть и выйти'], gas ? null : ['R', 'К ближайшей находке'], civ ? ['T', civ.k === 5 ? 'К ближайшим руинам' : 'К ближайшему поселению'] : null, ['G', 'Вся галактика'], ['Esc', 'В космос']].filter(Boolean)).map(q => `<button data-k="${q[0]}"${q[0] === 'V' ? ' class="sea"' : ''}><kbd>${q[0]}</kbd>${q[1]}</button>`).join('');
    $('hint').textContent = { galaxy: 'Нажми на звезду, чтобы выбрать её, и ещё раз, чтобы полететь. Esc в пути — остановиться у ближайшей звезды.', system: 'WASD — полёт, Q и E — ниже и выше, Shift — быстрее. Клик по планете выбирает её, второй клик — полёт.', planet: sea ? 'WASD — плыть, колесо или Q и E — глубже и выше, Shift — быстрее. V — всплыть.' : foot ? 'WASD — идти, Shift — бежать, пробел — прыжок. E — взять. Зажми левую кнопку, чтобы осмотреться.' : 'WASD — полёт, колесо или Q и E — ниже и выше, Shift — быстрее. Esc — плавно подняться в космос.' }[g.level];
    card();
  }

  const bar = (v, lo, hi) => `<div class="scale"><i style="left:${lo * 100}%;width:${(hi - lo) * 100}%"></i><u style="left:${clamp(v, 0, 1) * 100}%"></u></div>`;
  function planetCard(e) {
    const b = e.body, s = e.live; let h = `<h2>${b.name}</h2><p class="kind">${U.kindLabel(b, s)}</p>`;
    if (b.gas) return h + `<p>Поверхности нет. У гиганта энергия копится в семь раз быстрее.</p>`;
    const hb = U.habit(s.temp, s.atm);
    h += `<dl><dt>Тепло</dt><dd>${bar(s.temp, 0.39, 0.61)}</dd><dt>Воздух</dt><dd>${bar(s.atm, 0.39, 0.61)}</dd><dt>Жизнь</dt><dd class="life">${[1, 2, 3].map(i => `<i class="${i <= s.life ? 'on' : i <= hb ? 'can' : ''}"></i>`).join('')}<span>${!s.life && b.order !== undefined ? ['только орден', 'только орден', 'только орден', 'одни мёртвые', 'демоны и грешники', 'одни мутанты'][b.order] : ['нет', 'ростки', 'рощи', 'расцвет'][s.life]}</span></dd>`;
    const left = b.deposits - (() => { let n = 0; for (let x = s.taken; x; x >>= 1) n += x & 1; return n; })();
    h += `<dt>Залежи</dt><dd>${chip(b.crystal)}${U.CRYSTALS[b.crystal].name}, ${left} из ${b.deposits}</dd>`;
    if (s.post) h += `<dt>Оранжерея</dt><dd>${D.stock(s, g.t)} из ${D.STORE_CAP} готово</dd>`;
    const na = U.nation(b); if (na) h += `<dt>Народ</dt><dd class="nation">${na.people}, ${U.ERAS[na.era]}</dd>`; if (b.order !== undefined) { const q = U.ORDERS[b.order]; h += `<dt>${['Орден', 'Орден', 'Орден', 'Орден', 'Владыки', 'Народ', 'Народы'][b.order]}</dt><dd class="nation order">${KS.Relics.svg(b.order)}${q.order}${b.order === 5 ? '' : `, сила — ${q.power}`}</dd>`; }
    const pl = g.level === 'planet' && X.stream.planet; if (pl && pl.fish && X.inSea()) { const n = pl.fish.species.map(q => q.name); if (n.length) h += `<dt class="kinds">В море</dt><dd class="kinds">${n.join(', ')}</dd>`; }
    else if (g.level === 'planet' && X.stream.planet.kinds.length) h += `<dt class="kinds">Звери</dt><dd class="kinds">${X.stream.planet.kinds.map(k => `<span class="${k.s.pred ? 'pred' : ''}">${k.s.g.name}</span>`).join(' ')}</dd>`;
    h += '</dl>'; if (b.grain >= 0 && !(g.grains >> b.grain & 1)) h += `<p class="goldnote">Здесь лежит первозерно</p>`;
    if (!s.life && (s.temp !== b.temp || s.atm !== b.atm)) h += `<p class="note">Климат сползает к исходному. Его удержит только жизнь.</p>`;
    return h;
  }
  function card() {
    const el = $('card'); let h = '';
    if (g.level === 'planet') h = planetCard(X.cur());
    else if (g.level === 'system') {
      const i = g.sel >= 0 ? g.sel : g.hover, e = X.stream.bodies[i];
      if (e) { h = planetCard(e); if (g.sel === i) h += `<button class="go" id="goBtn">${i === g.dock ? 'Спуститься' : 'Лететь сюда'}</button>`; }
      else { const s = X.stream.sys; h = `<h2>${s.name}</h2><p class="kind">${s.cls.label}</p><p>${s.bodies.length ? 'Небесных тел: ' + s.bodies.length : 'Планет нет'}${s.belt ? ', есть пояс астероидов' : ''}.</p>${s.four ? '<p>Четыре мира четырёх светочей: воли, страха, ярости и смерти.</p>' : s.hell ? '<p>Здесь горит Ад: планета демонов под серными тучами.</p>' : s.book ? '<p>Первая планета — Лукоречье: сказочный мир, от домов-раковин норников до замка за Мглой.</p>' : s.war ? '<p>На первой планете была ядерная война. Её никто не пережил.</p>' : ''}`; }
    } else {
      const i = g.sel >= 0 ? g.sel : g.hover >= 0 ? g.hover : g.star, s = U.star(i), d = V.dist(g.gp, X.starP(i));
      h = `<h2>${s.name}</h2><p class="kind">${s.cls.label}</p><dl><dt>Статус</dt><dd>${i === g.star && g.docked ? 'ты здесь' : X.store.isVisited(i) ? 'посещена' : 'не посещена'}</dd>`;
      if (i !== g.star) h += `<dt>Расстояние</dt><dd>${d.toFixed(1)} пк</dd>`;
      if (g.sel === i && g.route) { let c = 0, a = g.star; for (const q of g.route) { c += X.jumpCost(V.dist(X.starP(a), X.starP(q))); a = q; } h += `<dt>Путь</dt><dd>${plural(g.route.length, 'прыжок', 'прыжка', 'прыжков')}, ${c} энергии</dd>`; }
      h += '</dl>'; if (i === U.CORE) h += `<p class="goldnote">${g.won ? 'Галактика цветёт' : 'Проснётся, когда соберёшь пять первозёрен'}</p>`;
      if (i === g.star && g.docked && !g.jump) h += `<button class="go" id="goBtn">Войти в систему</button>`; else if (g.sel === i) h += g.route ? `<button class="go" id="goBtn">Лететь</button>` : `<p class="note">Прыжками не достать: предел ${X.range().toFixed(1)} пк. Долетим напрямую: медленно, но без затрат энергии.</p><button class="go" id="goBtn">Лететь</button>`;
    }
    if (el._h !== h) { el._h = h; el.innerHTML = h; const b = $('goBtn'); if (b) b.onclick = () => { if (g.level === 'galaxy' && g.sel < 0) X.down(); else X.launch(); }; }
  }

  function hud() {
    const m = X.maxEnergy(), cap = X.holdCap();
    $('energy').style.width = g.energy / m * 100 + '%'; $('energyT').textContent = `${Math.floor(g.energy)} / ${m}`;
    const html = g.cargo.map((n, i) => `<span title="${U.CRYSTALS[i].name}: ${n} из ${cap}" class="${n >= cap ? 'full' : ''}">${chip(i)}${n}</span>`).join('') + `<span class="smp" title="Образцы жизни">❦ ${g.samples}</span>`;
    if ($('cargo')._h !== html) $('cargo').innerHTML = $('cargo')._h = html;
    const gr = [0, 1, 2, 3, 4].map(i => `<i class="${g.grains >> i & 1 ? 'on' : ''}"></i>`).join(''); if ($('grains')._h !== gr) $('grains').innerHTML = $('grains')._h = gr;
    const fh = X.onFoot(); $('health').hidden = !fh; if (fh) $('hp').style.width = clamp(g.hp, 0, 100) + '%';
    const hv = g.level === 'planet' && !fh && g.nearSite && X.cur().live.post; $('harvest').hidden = !hv; if (hv) $('harvest').textContent = `Собрать урожай: ${D.stock(X.cur().live, g.t)} (пробел)`;
    card();
    if (!$('mem').hidden) {
      const s = X.stream, st = X.store, f = KS.fmtSize, n = s.bodies ? s.bodies.length : 0;
      $('memBody').innerHTML = `<dl><dt>Развёрнуто</dt><dd>${s.sys ? s.sys.name + ', ' + plural(n, 'тело', 'тела', 'тел') : 'ни одной системы'}</dd><dt>Видеопамять</dt><dd>${f(KS.G.mem.gpu)}, ${plural(KS.G.mem.objects, 'объект', 'объекта', 'объектов')}</dd><dt>Посещено систем</dt><dd>${st.visitedCount} из ${U.STARS}</dd><dt>Изменено планет</dt><dd>${st.map.size}</dd><dt>Вся память о них</dt><dd class="hot">${f(st.bytes)}</dd><dt>Без сжатия было бы</dt><dd>≈ ${f(KS.naiveBytes())}</dd></dl><ol>${s.log.map(x => `<li>${x}</li>`).join('')}</ol>`;
    }
  }

  // --- разметка поверх сцены
  function text(s, x, y, col, size, al) { c2.font = `${size || 13}px "Avenir Next","Segoe UI",sans-serif`; c2.textAlign = al || 'center'; c2.lineWidth = 3; c2.strokeStyle = 'rgba(8,16,14,.75)'; c2.strokeText(s, x, y); c2.fillStyle = col; c2.fillText(s, x, y); }
  function ring(x, y, r, col, w, dash) { c2.beginPath(); c2.setLineDash(dash || []); c2.arc(x, y, r, 0, 7); c2.strokeStyle = col; c2.lineWidth = w || 1.5; c2.stroke(); c2.setLineDash([]); }
  function edge(p, col, label, W, H) { // стрелка у края для целей вне кадра
    const cam = X.cam, d = V.sub(p, cam.eye); let x = V.dot(d, cam.right), y = -V.dot(d, cam.up); const l = Math.hypot(x, y) || 1; x /= l; y /= l;
    const k = Math.min((W / 2 - 60) / Math.abs(x || 1e-6), (H / 2 - 130) / Math.abs(y || 1e-6)), cx = W / 2 + x * k, a = Math.atan2(y, x); let cy = H / 2 + y * k; for (const q of edges) if (Math.abs(q[0] - cx) < 170 && Math.abs(q[1] - cy) < 19) cy = q[1] - 20; edges.push([cx, cy]);
    c2.save(); c2.translate(cx, cy); c2.rotate(a); c2.beginPath(); c2.moveTo(11, 0); c2.lineTo(-6, -7); c2.lineTo(-2, 0); c2.lineTo(-6, 7); c2.closePath(); c2.fillStyle = col; c2.fill(); c2.restore(); text(label, cx - x * 18, cy - y * 22 + 4, col, 12, x > 0.35 ? 'right' : x < -0.35 ? 'left' : 'center');
  }
  let edges = []; // занятые места стрелок, чтобы подписи не слипались
  // куда ведёт зажатый палец или кнопка: две стрелки у самого указателя
  function thumb(H) { const k = X.held(), m = g.mouse; if (!k) return; for (let i = 0; i < 2; i++) { const y = clamp(m.y - k * (46 + i * 13), 20, H - 20), a = 0.95 - 0.35 * i; c2.beginPath(); c2.moveTo(m.x - 13, y + k * 8); c2.lineTo(m.x, y); c2.lineTo(m.x + 13, y + k * 8); c2.lineJoin = c2.lineCap = 'round'; c2.strokeStyle = 'rgba(8,16,14,.55)'; c2.lineWidth = 7; c2.stroke(); c2.strokeStyle = `rgba(244,195,79,${a})`; c2.lineWidth = 3.5; c2.stroke(); } }
  // Значок над головой вместо слов: еда, испуг, радость, спор, удивление, любовь. s — размер, a — видимость
  const MARK = {
    еда: s => { c2.fillStyle = '#b5652a'; c2.beginPath(); c2.ellipse(-s * 0.12, -s * 0.12, s * 0.42, s * 0.33, -0.7, 0, 7); c2.fill(); c2.strokeStyle = '#f7efdc'; c2.lineWidth = s * 0.17; c2.lineCap = 'round'; c2.beginPath(); c2.moveTo(s * 0.16, s * 0.18); c2.lineTo(s * 0.42, s * 0.44); c2.stroke(); c2.strokeStyle = '#8d7d5c'; c2.lineWidth = s * 0.05; c2.beginPath(); c2.arc(s * 0.46, s * 0.4, s * 0.11, 0, 7); c2.stroke(); c2.strokeStyle = 'rgba(255,225,170,.8)'; c2.lineWidth = s * 0.08; c2.beginPath(); c2.arc(-s * 0.16, -s * 0.16, s * 0.24, 3.3, 4.6); c2.stroke(); },
    испуг: s => { c2.fillStyle = '#c9402c'; c2.beginPath(); c2.moveTo(-s * 0.15, -s * 0.5); c2.lineTo(s * 0.15, -s * 0.5); c2.lineTo(s * 0.07, s * 0.14); c2.lineTo(-s * 0.07, s * 0.14); c2.fill(); c2.beginPath(); c2.arc(0, s * 0.38, s * 0.12, 0, 7); c2.fill(); },
    радость: s => { c2.fillStyle = '#efb42c'; c2.beginPath(); c2.arc(0, 0, s * 0.5, 0, 7); c2.fill(); c2.fillStyle = '#4a3310'; for (const x of [-0.18, 0.18]) { c2.beginPath(); c2.ellipse(x * s, -s * 0.12, s * 0.06, s * 0.1, 0, 0, 7); c2.fill(); } c2.strokeStyle = '#4a3310'; c2.lineWidth = s * 0.09; c2.lineCap = 'round'; c2.beginPath(); c2.arc(0, s * 0.03, s * 0.27, 0.35, 2.8); c2.stroke(); },
    спор: s => { c2.fillStyle = '#b9362a'; c2.beginPath(); [[0.14, -0.56], [-0.34, 0.08], [-0.04, 0.08], [-0.16, 0.56], [0.36, -0.14], [0.05, -0.14]].forEach(([x, y], i) => i ? c2.lineTo(x * s, y * s) : c2.moveTo(x * s, y * s)); c2.closePath(); c2.fill(); },
    удивление: s => { c2.strokeStyle = '#2b6f86'; c2.fillStyle = '#2b6f86'; c2.lineWidth = s * 0.16; c2.lineCap = 'round'; c2.beginPath(); c2.arc(0, -s * 0.24, s * 0.23, 3.3, 7.3); c2.quadraticCurveTo(0, s * 0.02, 0, s * 0.14); c2.stroke(); c2.beginPath(); c2.arc(0, s * 0.42, s * 0.11, 0, 7); c2.fill(); },
    любовь: s => { c2.fillStyle = '#d8456a'; c2.beginPath(); c2.moveTo(0, s * 0.46); c2.bezierCurveTo(-s * 0.75, -s * 0.05, -s * 0.38, -s * 0.62, 0, -s * 0.2); c2.bezierCurveTo(s * 0.38, -s * 0.62, s * 0.75, -s * 0.05, 0, s * 0.46); c2.fill(); }
  };
  function badge(k, x, y, s, a) { c2.save(); c2.globalAlpha *= a; c2.translate(x, y - (1 - a) * -s * 0.6 - s * 1.35); c2.fillStyle = 'rgba(244,238,220,.94)'; c2.strokeStyle = 'rgba(35,48,43,.28)'; c2.lineWidth = 1; c2.beginPath(); c2.arc(0, 0, s, 1.9, 7.5); c2.lineTo(0, s * 1.35); c2.closePath(); c2.fill(); c2.stroke(); MARK[k](s * 1.12); c2.restore(); }
  function overlay() { edges = []; let marks = 0; const icon = (a, p, lim) => { if (a.far > lim || marks > 14) return 0; const q = KS.Events.icon(a, g.t); if (!q || !on2(p)) return 0; marks++; badge(q[0], p[0], p[1], clamp(52 / a.far, 7.5, 12), q[1] * clamp((lim - a.far) / 2, 0, 1)); return q[1]; }, on2 = p => p && p[0] > 0 && p[0] < ov.clientWidth && p[1] > 0 && p[1] < ov.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2), W = ov.clientWidth, H = ov.clientHeight; if (ov.width !== Math.round(W * dpr) || ov.height !== Math.round(H * dpr)) { ov.width = Math.round(W * dpr); ov.height = Math.round(H * dpr); }
    c2.setTransform(dpr, 0, 0, dpr, 0, 0); c2.clearRect(0, 0, W, H); if (!X.cam) return; c2.globalAlpha = 1; thumb(H); c2.globalAlpha = g.show;
    const S = X.screen, on = p => p && p[0] > 0 && p[0] < W && p[1] > 0 && p[1] < H, pulse = 1 + 0.18 * Math.sin(g.t * 3);
    if (g.level === 'galaxy') {
      const o = X.starP(g.star), r = X.range();
      if (!g.jump) { c2.beginPath(); let pen = false; for (let i = 0; i <= 72; i++) { const a = i / 72 * 6.2832, p = S([o[0] + Math.cos(a) * r, o[1], o[2] + Math.sin(a) * r]); if (!p) { pen = false; continue; } pen ? c2.lineTo(p[0], p[1]) : c2.moveTo(p[0], p[1]); pen = true; } c2.strokeStyle = 'rgba(169,211,106,.55)'; c2.lineWidth = 1.3; c2.setLineDash([5, 6]); c2.stroke(); c2.setLineDash([]); }
      const path = g.auto || g.route; if (path) { c2.beginPath(); let p = S(g.shipAt); if (p) c2.moveTo(p[0], p[1]); for (const i of (g.jump ? [g.jump.to, ...path] : path)) { p = S(X.starP(i)); if (p) c2.lineTo(p[0], p[1]); } c2.strokeStyle = GOLD; c2.lineWidth = 1.6; c2.stroke(); for (const i of path) { p = S(X.starP(i)); if (p) ring(p[0], p[1], 5, GOLD); } }
      const near = g.gal.dist < 75; for (let i = 0; i < U.STARS; i++) if (X.store.isVisited(i) && i !== g.star) { const p = S(X.starP(i)); if (on(p)) ring(p[0], p[1], 6, 'rgba(169,211,106,.7)', 1); }
      if (near) for (let i = 1; i < U.STARS; i++) if (i !== g.star && V.dist(X.starP(i), o) <= r) { const p = S(X.starP(i)); if (on(p)) text(names(i), p[0], p[1] + 20, DIM, 12); }
      const k = X.nextGrain(), goal = k >= 0 ? U.grainStars()[k] : g.won ? -1 : U.CORE;
      if (goal >= 0) { const q = X.starP(goal), p = S(q); if (on(p)) { ring(p[0], p[1], 13 * pulse, GOLD, 2); text(k >= 0 ? 'Первозерно' : 'Сердцевина ждёт', p[0], p[1] - 22, GOLD, 13); } else edge(q, GOLD, 'Первозерно', W, H); }
      for (const i of [g.sel, g.hover]) if (i >= 0) { const p = S(X.starP(i)); if (p) { ring(p[0], p[1], 11, INK, 1.6); text(names(i), p[0], p[1] + 28, INK, 14); } }
    } else if (g.level === 'system') {
      X.stream.bodies.forEach((e, i) => {
        const p = g.bodyPos && S(g.bodyPos[i]); if (!on(p)) return; const r = e.body.radius * KS.R.view.px / KS.R.view.dpr / p[2], hot = i === g.hover || i === g.sel, gr = e.body.grain >= 0 && !(g.grains >> e.body.grain & 1);
        if (r > H * 0.3) return; if (hot) ring(p[0], p[1], r + 8, INK, 1.6); if (gr) ring(p[0], p[1], r + 13 * pulse, GOLD, 2);
        if (e.body.parent < 0 || hot || g.sc.dist < 30) text(e.body.name, p[0], p[1] + r + 22, gr ? GOLD : hot ? INK : DIM, hot ? 14 : 12);
      });
      const p = S(g.shipAt); if (p && g.sc.dist > 25) ring(p[0], p[1], 15, 'rgba(244,195,79,.8)', 1.3, [3, 4]);
    } else {
      const wash = 1 - (g.t - (g.cross === undefined ? -9 : g.cross)) / 0.7; if (wash > 0) { const q = c2.createRadialGradient(W / 2, H / 2, H * 0.1, W / 2, H / 2, H * 0.75), a = wash * wash * 0.75; q.addColorStop(0, `rgba(190,232,238,${a * 0.35})`); q.addColorStop(1, `rgba(120,200,215,${a})`); c2.fillStyle = q; c2.fillRect(0, 0, W, H); } // вода на стекле
      if (X.inSea()) return;
      const pl = X.stream.planet, L = g.pl; if (!pl.map || L.wide > 0.6 || g.out) return; const foot = L.mode === 'foot', me = foot ? L.foot.dir : L.dir, far = d => V.dist(d, me) * pl.R, met = u => Math.round(u / X.UM) + ' м';
      const mark = (dir, col, label, near) => { // метка предмета: точка в кадре или стрелка у края
        const u = far(dir), w = V.mul(dir, pl.ground(dir) + 0.55), vis = V.dot(dir, X.cam.eye) > pl.R * 0.9, p = vis && S(w); label += ' ' + met(u);
        if (on(p)) { if (u > (near || 0)) { ring(p[0], p[1], 5, col, 2); text(label, p[0], p[1] - 14, col, 12); } } else edge(w, col, label, W, H); };
      const kinds = {};
      for (const it of pl.items) if (X.alive(it)) { if (it.kind === 'grain') { mark(it.dir, GOLD, 'Первозерно', 3); continue; } const d = far(it.dir); if (!kinds[it.kind] || d < kinds[it.kind].d) kinds[it.kind] = { it, d }; }
      const cr = pl.e.body.gas ? '' : css(U.CRYSTALS[pl.e.body.crystal].col); if (kinds.crystal && (!foot || kinds.crystal.d < 40)) mark(kinds.crystal.it.dir, cr, U.CRYSTALS[pl.e.body.crystal].name, 1.5); if (kinds.pod && (!foot || kinds.pod.d < 40)) mark(kinds.pod.it.dir, LEAF, 'Стручок', 1.5); if (pl.e.live.post) mark(pl.siteDir, INK, 'Оранжерея', 5);
      for (const [k, col, label] of [['spire', '#c9b6ff', 'Поющая друза'], ['ember', '#ff9a5c', 'Раскалённый слиток'], ['shard', '#ffd9a0', 'Упавший камень']]) if (kinds[k] && (!foot || kinds[k].d < 40)) mark(kinds[k].it.dir, col, label, 1.5);
      if (pl.sights && !foot) for (const [list, col, label] of [[pl.sights.whirls, '#e8c48e', 'Вихрь'], [pl.sights.jets, '#a9e4f5', 'Ледяной фонтан']]) { let b = null, bd = 80; for (const v of list) { const d = far(v.dir); if (v.on > 0.5 && d < bd) { bd = d; b = v; } } if (b) mark(b.dir, col, label, 5); }
      if (foot && !L.call) mark(L.ship.dir, INK, 'Корабль', 6);
      if (pl.fauna) { let h = null, hd = 1e9; for (const q of pl.fauna.herds) { const u = far(q.goal); if (q.s.giant && u > 14 && !foot) mark(q.all && q.all[0] ? q.all[0].dir : q.home, '#f0c8a0', 'Великан: ' + q.s.g.name, 10); if (!q.s.pred && !q.host && !q.s.giant && u < hd) { hd = u; h = q; } } if (h && hd > 26) mark(h.goal, '#e9b7d0', 'Стадо: ' + h.s.g.name, 26); }
      // подписи ближайших зверей
      if (pl.fauna && pl.seen) for (const a of pl.seen) { a.mk = 0; if (a.s.mini || a.s.giant || a.far > 16) continue; const p = S(V.mul(a.dir, V.len(a.wp) + a.s.st.height * a.size * X.UM + 0.12)); if (p) a.mk = icon(a, [p[0], p[1] - (a.far < (foot ? 16 : 24) ? 26 : 0)], foot ? 13 : 16); }
      if (pl.fauna && pl.seen) pl.seen.filter(a => a.far < (a.s.giant ? 60 : a.s.mini ? 5 : foot ? 16 : 24)).sort((q, r) => q.far - r.far).slice(0, 3).forEach(a => { const p = S(V.mul(a.dir, V.len(a.wp) + a.s.st.height * a.size * X.UM + 0.12)), hot = a.s.pred && a.target && a.target.player; if (on(p)) { text(a.s.g.name, p[0], p[1] - 14, hot ? CORAL : INK, 13); if (!(a.mk > 0.5) || hot) text(pl.fauna.label(a), p[0], p[1], hot ? CORAL : DIM, 11); } });
      // народ: метка ближайшего поселения, имена и дела тех, кто рядом, и пузыри над беседующими
      if (pl.civ) {
        let t = null, td = 1e9; for (const q of pl.civ.towns) { const u = far(q.c); if (u < td) { td = u; t = q; } } if (t && td > t.T + 7) mark(t.c, '#f3cf8a', KS.Places.title(t)[0], 1);
        const head = a => S(V.mad(a.wp, a.dir, X.UM * a.size * 1.75 + 0.08)); const L4 = pl.folk.seen.filter(a => a.far < (foot ? 12 : 17)).sort((a, b) => a.far - b.far).slice(0, 4); for (const a of pl.folk.seen.filter(a => a.far < 14 && a.wp).sort((a, b) => a.far - b.far)) { const p = head(a); a.mk = p ? icon(a, [p[0], p[1] - (L4.includes(a) ? 24 : 0)], 14) : 0; } for (const a of pl.folk.said) { const p = head(a); if (on(p) && !(a.mk > 0.3)) { const k = clamp(5 / a.far, 0.35, 1.3), x = p[0] + 15 * k, y = p[1] - 13 * k; c2.fillStyle = 'rgba(240,233,214,.92)'; c2.beginPath(); c2.ellipse(x, y, 13 * k, 8.5 * k, 0, 0, 7); c2.moveTo(x - 9 * k, y + 4 * k); c2.lineTo(p[0], p[1]); c2.lineTo(x - 2 * k, y + 7 * k); c2.fill(); c2.fillStyle = '#23302b'; for (let i = -1; i < 2; i++) { c2.beginPath(); c2.arc(x + i * 5.5 * k, y + Math.sin(g.t * 9 + i) * 1.3 * k, 1.5 * k, 0, 7); c2.fill(); } } }
        L4.forEach(a => { const p = head(a), q = pl.civ.label(a).split(': '); if (on(p)) { text(q[0], p[0], p[1] - 14, '#f3cf8a', 13); if (!(a.mk > 0.5)) text(q[1], p[0], p[1], DIM, 11); } });
      }
      const s = S(g.shipAt); if (s && L.target) { if (L.beam > 0) { c2.beginPath(); c2.arc(s[0], s[1], 34, -1.57, -1.57 + L.beam * 6.283); c2.strokeStyle = GOLD; c2.lineWidth = 4; c2.stroke(); } else if (!L.full) text(g.press ? 'Держи «Луч сбора»' : 'Держи пробел', s[0], s[1] - 46, GOLD, 14); }
      else if (s && pl.beam && L.mode === 'fly') { const B = pl.beam, w = B.label(); if (B.held) text(w + ' в луче · отпусти — упадёт', s[0], s[1] - 46, GOLD, 13); else if (w && !B.spent) text((g.press ? 'Держи «Луч»' : 'Держи пробел') + ' — поднять: ' + w, s[0], s[1] - 46, DIM, 13); }
      if (foot) { const m = S(V.mul(me, L.foot.r + X.pilot.tall + 0.15)); if (m) { const d = far(L.ship.dir), say = L.pick ? L.pick.kind === 'spire' ? 'E — зажечь' : L.pick.kind === 'ember' ? 'E — расколоть' : 'E — взять' : g.nearSite && pl.e.live.post ? 'E — собрать урожай' : d < 2.6 && !L.call ? 'F — взлететь' : ''; if (say) text(say, m[0], m[1] - 10, GOLD, 14); }
        const k = clamp(1 - (g.t - g.hurtAt) / 0.7, 0, 1); if (k > 0) { const q = c2.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.8); q.addColorStop(0, 'rgba(196,60,40,0)'); q.addColorStop(1, `rgba(196,60,40,${k * 0.6})`); c2.fillStyle = q; c2.fillRect(0, 0, W, H); } }
    }
  }
  const nm = new Map(); const names = i => { if (!nm.has(i)) { if (nm.size > 300) nm.clear(); nm.set(i, U.star(i).name); } return nm.get(i); };

  function toast(s, k) { for (const q of [...$('toasts').children]) if (q.textContent === s) q.remove(); const e = document.createElement('div'); e.className = 'toast ' + (k || ''); e.textContent = s; $('toasts').prepend(e); while ($('toasts').children.length > 3) $('toasts').lastChild.remove(); setTimeout(() => e.classList.add('out'), 3800); setTimeout(() => e.remove(), 4300); }
  const open = (n, h) => { modal = n; $('sheet').innerHTML = h; $('modal').hidden = false; g.keys = {}; const b = $('sheet').querySelector('button'); if (b) b.focus({ preventScroll: true }); $('sheet').scrollTop = 0; };
  function closeModal() { if (!modal) return false; modal = null; $('modal').hidden = true; g.seen = true; return true; }
  function help() {
    open('help', `<h1>Космосев</h1><p>Ты — единственный, кто летает в этой галактике. Кораблик «Крылатка» прыгает между звёздами и сеет жизнь на пустых планетах.</p>
<table class="keys"><tr><td><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></td><td>Свободный полёт в системе и над планетой, а на земле — ходьба</td></tr><tr><td><kbd>Q</kbd><kbd>E</kbd></td><td>Снижение и подъём</td></tr><tr><td><kbd>Shift</kbd></td><td>Ускорение</td></tr><tr><td>Клик по звезде</td><td>В галактике летают только от звезды к звезде: первый клик выбирает, второй отправляет</td></tr><tr><td>Зажатая левая кнопка</td><td>Вращение камеры</td></tr><tr><td>Галочка «Движение по нажатию»</td><td>Для телефона и мыши: зажми верхнюю половину экрана — вперёд, нижнюю — назад, веди в сторону — поворот. Два пальца работают как колесо. Осмотреться без движения можно правой кнопкой</td></tr><tr><td>Колесо мыши</td><td>В космосе — плавно от галактики до планеты и обратно, над планетой — высота корабля, пешком — камера</td></tr><tr><td><kbd>R</kbd></td><td>Полёт к ближайшей цели</td></tr><tr><td><kbd>T</kbd></td><td>Полёт к ближайшему поселению, если на планете живёт народ. Ещё раз — к следующему</td></tr><tr><td><kbd>F</kbd></td><td>Спуск на планету или взлёт</td></tr><tr><td><kbd>V</kbd></td><td>Погрузиться и всплыть. Кнопка появляется, когда под кораблём глубокая вода</td></tr><tr><td><kbd>G</kbd></td><td>Плавное отдаление до всей галактики</td></tr><tr><td><kbd>Esc</kbd></td><td>Плавно подняться в космос, а в галактике — прервать маршрут</td></tr></table>
<ul><li><b>Собирай.</b> Подлети к кристаллу и держи пробел. Кристаллы идут на рост корабля. На мёртвых планетах ищи поющие друзы, вихри, ледяные фонтаны, слитки и упавшие камни: они тоже отдают кристаллы.</li><li><b>Сей.</b> Доведи тепло и воздух планеты до зелёной зоны, затем посей образец. Без жизни климат откатится назад.</li><li><b>Ищи.</b> Пять первозёрен ведут от твоего дома к центру галактики. С ними Сердцевина проснётся.</li>
<li><b>Выходи.</b> Пешком: пробел — прыжок, E — взять, X — вспышка от хищников. Они могут напасть.</li></ul>
<p class="keys"><kbd>B</kbd> корабль <kbd>N</kbd> существа <kbd>L</kbd> библиотека <kbd>U</kbd> рост <kbd>M</kbd> память <kbd>H</kbd> помощь</p>
<div class="row"><button class="go" data-close>${g.seen ? 'Продолжить' : 'Взлететь'}</button><button class="plain" data-reset>Начать заново</button></div>`);
  }
  function shop() {
    if (modal !== 'shop') return; const row = (k, t, L, now, next) => { const l = g.up[k], c = L[l]; return `<li><div><b>${t}</b><small>${now}${c ? ' → ' + next : ', предел'}</small></div>${c ? `<div class="price">${costHtml(c)}</div><button class="go" data-buy="${k}" ${X.canPay(c) ? '' : 'disabled'}>Нарастить</button>` : ''}</li>`; };
    $('sheet').innerHTML = `<h1>Рост корабля</h1><p>Кристаллы разных видов лежат на разных планетах. Редкие встречаются ближе к центру.</p><ul class="shop">${row('drive', 'Дальность прыжка', X.DRIVE, X.range().toFixed(1) + ' пк', (X.range() + 3.5).toFixed(1) + ' пк')}${row('battery', 'Запас энергии', X.BATTERY, X.maxEnergy(), X.maxEnergy() + 60)}${row('hold', 'Трюм на каждый вид', X.HOLD, X.holdCap(), X.holdCap() + 15)}</ul><div class="row"><button class="plain" data-close>Закрыть</button></div>`;
  }
  function openShop() { open('shop', ''); shop(); }
  function finale() { open('end', `<h1>Галактика цветёт</h1><p>Пять первозёрен проросли в Сердцевине. По спиральным рукавам пошла зелёная волна.</p><p>Посещено систем: ${X.store.visitedCount}. Вся память о путешествии заняла ${KS.fmtSize(X.store.bytes)}.</p><div class="row"><button class="go" data-close>Лететь дальше</button></div>`); }
  function toggleMem() { $('mem').hidden = !$('mem').hidden; hudT = 0; }
  function fatal(s) { document.body.dataset.level = 'fatal'; $('modal').hidden = false; $('sheet').innerHTML = '<h1>Не запустилось</h1><p></p>'; $('sheet').querySelector('p').textContent = s; }
  function studio() { const dpr = Math.min(devicePixelRatio || 1, 2), W = ov.clientWidth, H = ov.clientHeight; if (ov.width !== Math.round(W * dpr) || ov.height !== Math.round(H * dpr)) { ov.width = Math.round(W * dpr); ov.height = Math.round(H * dpr); } c2.setTransform(dpr, 0, 0, dpr, 0, 0); c2.clearRect(0, 0, W, H); KS.E.overlay(c2, text); }
  function frame(dt) { if (KS.E.active) return studio(); overlay(); if ((hudT -= dt) <= 0) { hudT = 0.12; hud(); } }

  KS.UI = { init, level, card, toast, help, openShop, shop, finale, toggleMem, closeModal, fatal, frame, cost, modal: () => modal };
})();
