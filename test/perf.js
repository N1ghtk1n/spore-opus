// Замер скорости на планетах всех типов. Подключить в консоли открытой игры:
//   await new Promise(r => { const s = document.createElement('script'); s.src = 'test/perf.js'; s.onload = r; document.head.append(s); });
//   const rows = await PERF.all(); console.table(rows)
// Время кадра считается целиком: работа процессора плюс видеокарта (кадр дожидается конца рисования через readPixels),
// поэтому частота экрана его не ограничивает. Сохранение игрока не трогается: g.noSave = true.
(function () {
  const G = KS.game, g = G.g, U = KS.U, R = KS.R, V = KS.V, px = new Uint8Array(4), rest = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); // не таймер: у свёрнутого окна таймеры ждут по секунде
  let T = performance.now();
  const one = () => { const gl = KS.G.renderer.getContext(), a = performance.now(); G.frame(T += 16.67); const b = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return [b - a, performance.now() - a]; };
  const sync = () => { const gl = KS.G.renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; // игра между порциями рисует и сама: дождаться её кадра, чтобы он не попал в замер
  const stat = l => { const s = l.map(x => x[1]).sort((a, b) => a - b), c = l.map(x => x[0]).sort((a, b) => a - b), q = (a, k) => +a[Math.min(a.length - 1, Math.floor(a.length * k))].toFixed(1); return { mid: q(s, 0.5), p95: q(s, 0.95), max: q(s, 1), cpu: q(c, 0.5) }; };
  async function run(n, keys) { const l = []; for (let i = 0; i < n; i++) { g.keys = { ...keys }; if (i % 20 === 0) { await rest(0); sync(); } l.push(one()); } g.keys = {}; return l; }
  // по одной планете на каждое сочетание: тип, жизнь, кольцо, вулканы
  function types() { const o = {}; for (let i = 1; i < U.STARS; i++) for (const b of U.system(i).bodies) { const k = U.kindLabel(b) + ' ж' + b.life + (b.ring ? ' кольцо' : '') + (b.temp > U.HOT && !b.gas ? ' вулк' : ''); if (!o[k]) o[k] = [i, b.idx]; } return Object.entries(o).sort((a, b) => a[0] < b[0] ? -1 : 1); }
  const day = () => { const p = G.stream.planet, L = g.pl; let best = L.dir, s = -9; const r = new KS.Rng(3); for (let i = 0; i < 400; i++) { const d = r.dir(); if (V.dot(d, L.sun) < 0.5) continue; const w = p.trunks ? p.trunks(d, 9, true).length : 0; if (w > s) { s = w; best = d; } } put(best); };
  const put = d => { const L = g.pl; L.dir = d; L.nose = L.cf = V.tangent(Math.abs(V.dot(L.nose, d)) < 0.95 ? L.nose : V.anyTangent(d), d); L.vel = [0, 0, 0]; };
  async function planet(name, i, b) {
    g.noSave = true; KS.UI.closeModal(); const row = { name, id: i + ':' + b }; let t = performance.now(); G.visit(i, b); row.open = +(performance.now() - t).toFixed(0);
    const inn = await run(70, {}); row.enter = stat(inn).max; row.enter30 = inn.filter(x => x[1] > 30).length; // вход: самый долгий кадр и сколько кадров дольше 30 мс
    const gas = G.stream.planet.e.body.gas; if (!gas) { day(); g.pl.hT = 6; } await run(110, {});
    row.low = stat(await run(150, { KeyW: true, ShiftLeft: true }));
    if (!gas) { g.pl.hT = 45; g.pl.cpT = 0.25; await run(90, {}); row.high = stat(await run(60, { KeyW: true })); }
    const p = G.stream.planet; if (!gas && p.sea_) { const r = new KS.Rng(5); for (let k = 0; k < 3000; k++) { const d = r.dir(), h = p.sea_ - p.ground(d); if (h > 6 && h < 12 && V.dot(d, g.pl.sun) > 0.3) { put(d); g.pl.hT = 6; await run(3, {}); if (G.canDive()) break; } } if (G.canDive()) { await run(60, {}); G.keyV(); row.dive = stat(await run(230, {})).max; row.sea = stat(await run(150, { KeyW: true })); } }
    return row;
  }
  const list = [];
  async function all(from, to) { const t = types().slice(from || 0, to || 99); for (const [n, [i, b]] of t) { list.push(await planet(n, i, b)); await rest(30); } PERF.done = true; return list; }
  // цена частей кадра: выключаем по одной и смотрим, насколько быстрее
  async function parts(n = 40) {
    const base = stat(await run(n, {})).mid, out = { base }, off = async (k, o, f) => { const old = o[f]; o[f] = () => {}; out[k] = +(base - stat(await run(n, {})).mid).toFixed(1); o[f] = old; };
    const p = G.stream.planet; await off('море', R, 'drawPlanetSea'); await off('воздух+облака', R, 'drawPlanetAir'); await off('земля', R, 'drawPlanetOpaque'); if (p.grove) await off('лес', p.grove, 'draw'); await off('трава', R, 'cover'); await off('звери', R, 'creature'); if (p.reef) await off('риф', p.reef, 'draw'); if (p.fish) await off('рыбы', p.fish, 'draw'); await off('лучи', R, 'shafts'); await off('небо', R, 'sky'); await off('подписи', KS.UI, 'frame'); await off('вулканы', R, 'erupt'); return out;
  }
  // быстрый разбор нескольких планет: низкий полёт и цена частей; результат в PERF.look
  async function look(ids, cost = true) { PERF.look = []; g.noSave = true; KS.UI.closeModal(); for (const [i, b] of ids) { G.visit(i, b); const inn = await run(70, {}); day(); g.pl.hT = 6; await run(80, {}); PERF.look.push({ id: i + ':' + b, enter: inn.map((x, k) => [k, +x[0].toFixed(0), +x[1].toFixed(0)]).filter(x => x[2] > 25), low: stat(await run(120, { KeyW: true, ShiftLeft: true })), cost: cost && await parts(20) }); } PERF.looked = true; }
  window.PERF = { one, look, run, stat, types, planet, all, parts, list, put, day };
})();
