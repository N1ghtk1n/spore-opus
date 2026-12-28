// Библиотека построек: всё, что стоит, ездит, плавает и летает на планетах, берётся отсюда. Готовые чертежи — в library/, чертежи игрока — в памяти браузера.
// Любой чертёж можно собрать на любой планете: краски ордена он несёт с собой, краски народа получает от того, кто строит.
(function (root) {
  'use strict';
  const KS = root.KS, Kit = KS.Kit, WORLD = ['Веридан', 'Кхарат', 'Гематр', 'Нихель', 'Ад', 'Безмолвие', 'Лукоречье'], ERA = ['Племена', 'Средневековье', 'Промышленный век', 'Современность'];
  const SETS = { KIND: {}, WHEELS: {}, SPIN: {}, TOOL: {}, TOWERS: {}, WORKS: {}, ARMS: {}, LIGHT: {} }, ALL = new Map();
  // where: строка цифр — эпохи, число от 4 — особая планета. Вокруг чертежа лежат его размеры: w, d — место на земле, h — высота
  function put(set, key, name, kind, where, meta, mode, mats, parts) {
    const own = typeof where === 'number' ? where - 4 : -1, bp = { id: set + ':' + key, set, key, name, kind, eras: typeof where === 'string' ? [...where].map(Number) : [], world: own, mode, mats, parts }; if (own >= 0) bp.ink = own;
    SETS[set][key] = { ...meta, bp }; ALL.set(bp.id, bp); return bp;
  }
  // чертёж по ключу, из какого бы набора он ни был
  const find = key => { if (ALL.has(key)) return ALL.get(key); for (const s in SETS) if (SETS[s][key]) return SETS[s][key].bp; return null; };
  const meta = bp => bp.set && SETS[bp.set] && SETS[bp.set][bp.key] || bp;
  const where = bp => bp.world >= 0 ? WORLD[bp.world] : bp.eras.map(e => ERA[e]).join(', ');
  // --- чертежи игрока: лежат в памяти браузера отдельно от сохранения игры
  const KEY = 'kosmosev.mine', SEEN = 'kosmosev.seen', WILD = 'kosmosev.wild', store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); return true; } catch (e) { return v === undefined ? null : false; } };
  const mine = [], wild = []; let on = false, met = {};
  const keep = () => store(KEY, JSON.stringify({ v: 1, on, list: mine }));
  function load() { try { const o = JSON.parse(store(KEY) || 'null'); if (o && Array.isArray(o.list)) { mine.length = 0; for (const q of o.list) { const d = KS.Design.clean(q); if (d) { if (/^c[0-9a-z]{3,24}$/.test(q.id)) d.id = q.id; mine.push(d); } } on = !!o.on; } } catch (e) { /* испорченная запись: начинаем с пустой полки */ } try { const o = JSON.parse(store(SEEN) || 'null'); if (o && typeof o === 'object') for (const k in o) if ((ALL.has(k) || /^cast:\d$/.test(k)) && typeof o[k] === 'string') met[k] = o[k].slice(0, 40); } catch (e) { met = {}; } try { const o = JSON.parse(store(WILD) || 'null'); wild.length = 0; if (Array.isArray(o)) for (const q of o.slice(-60)) { const g = q && KS.Design.cleanBeast(q.g); if (g) wild.push({ g, at: String(q.at || '').slice(0, 40) }); } } catch (e) { wild.length = 0; } }
  function save(d) { const i = mine.findIndex(q => q.id === d.id); if (i >= 0) mine[i] = d; else mine.push(d); return keep(); }
  function drop(id) { const i = mine.findIndex(q => q.id === id); if (i >= 0) mine.splice(i, 1); return keep(); }
  // встреченное на планете: чертёж запоминает, где его увидели впервые
  const meet = (keys, planet) => { let n = 0; for (const key of keys) { const q = /^(go|tool):(.*)$/.exec(key), k = q ? q[2] : key; if (/^cast:/.test(key)) { if (!met[key]) { met[key] = planet; n++; } continue; } for (const s of q ? [q[1] === 'go' ? 'WHEELS' : 'TOOL'] : ['KIND', 'TOWERS', 'WORKS', 'ARMS']) { const e = SETS[s][k]; if (!e) continue; if (!met[e.bp.id]) { met[e.bp.id] = planet; n++; } break; } } if (n) { store(SEEN, JSON.stringify(met)); } return n; };

  // местный зверь: попадает на полку вместе с планетой, где встречен. Хранятся последние шестьдесят
  const spot = (g, planet) => { if (wild.some(q => q.g.name === g.name && q.at === planet)) return false; const c = KS.Design.cleanBeast(g); if (!c) return false; wild.push({ g: c, at: planet }); if (wild.length > 60) wild.shift(); store(WILD, KS.C.pack(wild)); return true; };

  // --- постройки игрока в городах. Что чем заменить: роль чертежа и эпоха → готовые постройки, на место которых он встаёт. Планировка, двери и дела жителей остаются прежними
  const SWAP = {
    'дом': [['hut', 'tipi', 'leanto', 'stilt', 'long'], ['cottage', 'house'], ['row', 'tenement'], ['villa', 'flats']], 'здание': [['long'], ['tavern', 'smithy', 'barn', 'store'], ['shop', 'store'], ['cafe', 'mall', 'store']], 'сооружение': [['totem', 'menhir'], ['shrine'], ['statue'], ['statue']],
    'наземный': [[], ['cart', 'wagon'], ['steamcar'], ['sedan', 'van', 'jeep', 'bus', 'truck']], 'водный': [['canoe', 'outrigger'], ['sail', 'cog'], ['steamer', 'clipper'], ['motor', 'freighter', 'ferry']], 'воздушный': [[], [], ['balloon', 'airship'], ['prop', 'jet', 'balloon']]
  };
  const fits = (d, era, k) => d.eras.includes(era) && SWAP[d.kind] && SWAP[d.kind][era].includes(k), ready = () => mine.filter(d => !d.off && !KS.Design.check(d).some(q => q[2]));
  // раздать постройкам города чертежи игрока; без переключателя ничего не делает. Каждое третье место, но первое подходящее — всегда
  function dress(C) {
    for (const T of C.towns) if (T.plain) { T.smokes = T.plain; T.plain = null; T.solids = null; for (const b of T.b) b.m = null; } if (!on) return; const L = ready(), n = C.n; if (!L.length) return;
    for (const T of C.towns) { const first = new Set(); for (const b of T.b) { if (b.build || b.show || b.m) continue; const can = L.filter(d => fits(d, T.era, b.k)); if (!can.length) continue; const q = KS.hash01(n.seed + T.i * 91, b.id * 7 + 3); let d = can.find(d => !first.has(d.id) && !d.wait); if (!d && q < 0.36) d = can[Math.floor(q / 0.36 * can.length)]; if (!d) continue; first.add(d.id); b.m = 'my:' + d.id + ':' + b.k; } if (first.size) { T.solids = null; T.plain = T.smokes; T.smokes = T.smokes.filter(s => !(s.b && s.b.m)); for (const b of T.b) if (b.m) for (const s of model(b.m, n.pal).smoke) { const p = T.rel(b, s[0], s[2]); T.smokes.push({ x: p[0], z: p[1], h: s[1] * b.s, b }); } } }
  }
  // модель «чертёж на месте постройки k»: размер подогнан, вход там же, где был
  const built = new Map(); let stamp = 0;
  function model(m, P) { const [, id, k] = m.split(':'), d = mine.find(q => q.id === id); if (!d) return null; const key = m + '|' + stamp; let q = built.get(key); if (q && q.P === P) return q; q = KS.Design.build(d, P, SETS.KIND[k] || SETS.WHEELS[k], !!SETS.WHEELS[k]); q.P = P; if (built.size > 40) built.clear(); built.set(key, q); return q; }
  const ride = (era, k, q) => { if (!on) return null; const can = ready().filter(d => fits(d, era, k)); return can.length && q < 0.5 ? 'my:' + can[Math.floor(q * 2 * can.length)].id + ':' + k : null; };
  const fleet = era => { const out = []; if (on) for (const d of ready()) if (KS.Design.RIDE.includes(d.kind) && d.eras.includes(era)) for (const k of SWAP[d.kind][era]) out.push([k, 'my:' + d.id + ':' + k]); return out; };
  const change = () => { stamp++; built.clear(); };

  KS.Library = { SETS, ALL, WORLD, ERA, put, find, meta, where, mine, wild, spot, load, save, drop, meet, dress, model, ride, fleet, change, get version() { return on ? stamp * 2 + 1 : 0; }, SWAP, get met() { return met; }, get on() { return on; }, set on(v) { on = !!v; stamp++; keep(); }, build: (key, P) => { const bp = typeof key === 'string' ? find(key) : key; return bp && KS.Town.layers(Kit.raw(bp, P)); } };
})(typeof window !== 'undefined' ? window : globalThis);
