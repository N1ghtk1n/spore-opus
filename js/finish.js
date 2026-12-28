// Отделка моделей: по чертежу собирается вторая, нарядная копия для близкого взгляда. Рёбра скруглены, в стыках лежит тень, у каждого материала свой рисунок.
// Столкновения, двери и ступени считаются по прежней модели, поэтому отделка ничего не меняет в жизни — только вид.
// Тяжёлый счёт идёт в фоновом потоке. Пока он не готов, видна обычная модель.
(function (root) {
  'use strict';
  const KS = root.KS, { V, hash01 } = KS, TAU = 6.28318531, UP = [0, 1, 0];

  // ================= из чего сделано: имя материала → вид рисунка в шейдере
  // 0 гладкое, 1 бутовый камень, 2 кирпич, 3 дерево, 4 штукатурка, 5 железо, 6 солома, 7 черепица, 8 ткань, 9 кость, 10 бетон, 12 цельный камень, 13 краска, 14 окно (переплёт), 20..26 — кладка своей особой планеты
  const WORDS = [[/кирпич/, 2], [/дерев|доска|дуб|берест/, 3], [/белил|штукатур|охра/, 4], [/бетон|панель|плитка/, 10], [/желез|сталь|ржавч|золот|серебр|медь|броня/, 5], [/солом|дёрн|пеньк/, 6], [/терракот|изразец/, 7], [/ткань|холст|войлок|брезент|шкура/, 8], [/рог|кость/, 9], [/жёлтая краска|сурик/, 13], [/мох|листва|зелень/, 0]];
  const SOLID = /^KIND:(stone|cairn|trilith|altar|menhir)$|^TOWERS:(m(stones|men2?|heron[lr])|ghero|yidol|hspike)$/, BONES = /^TOWERS:k(skull|ribs|arm.)$/, SMALL = /^(WHEELS|TOOL|ARMS)$/;
  const kindOf = (q, bp) => {
    const k = kind(q, bp), wall = k === 1 || k === 2 || k === 4 || k === 7 || k === 10 || k >= 20; if (SMALL.test(bp.set) && wall && bp.id !== 'ARMS:mblock') return k === 7 ? 7.5 : 13; /* у телег и щитов кирпичный цвет — это краска */ if (wall && SOLID.test(bp.id)) return 12; return k === 5 && BONES.test(bp.id) ? 9 : k;
  }, kind = (q, bp) => {
    const n = q[0], e = bp.eras && bp.eras.length === 1 ? bp.eras[0] : bp.eras && bp.eras.length ? Math.min(...bp.eras) : 1, still = bp.set === 'KIND' || bp.my; if (typeof n !== 'string' || (q[2] || 0) > 0) return n && typeof n !== 'string' && !(q[2] > 0) ? -1 : 0;
    if (n === 'краска' || n.startsWith('p.wall')) return still ? [4, 4, 2, 10][e] : 13; if (n.startsWith('p.roof')) return still ? [6, 7, 7, 5][e] : 13; if (n[0] === 'p') return 8;
    if (n[0] === 'c') { const i = bp.ink || 0, k = n.slice(2); return k === 'stone' || k === 'dark' ? 20 + i : k === 'metal' ? 5 : k === 'trim' ? (i === 2 || i === 4 ? 9 : 5) : 0; }
    if (/камень|известняк|сланец|кладка/.test(n)) return n.startsWith('край') ? 26 : 1; for (const [r, k] of WORDS) if (r.test(n)) return k; return 0;
  };
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  const ROUND = new Set(['cyl', 'cone', 'lathe', 'ball', 'keg', 'sector', 'flight', 'wheel']), LINE = new Set(['pole', 'tube', 'limb', 'rope', 'rail', 'bone']), RAW = new Set(['rock', 'crag', 'gem', 'skin', 'glare', 'crown', 'bone', 'limb', 'fin', 'keg']), SHEET = new Set(['quad', 'tri', 'skin', 'loft', 'slab', 'gable', 'gableZ', 'hip', 'cone', 'tube', 'lathe']);
  const chroma = (p, i, c) => { const a = p[i] + p[i + 1] + p[i + 2] + 1e-6, b = c[0] + c[1] + c[2] + 1e-6; return Math.abs(p[i] / a - c[0] / b) + Math.abs(p[i + 1] / a - c[1] / b) + Math.abs(p[i + 2] / a - c[2] / b) + 0.15 * Math.abs(Math.log(a / b)); };
  // Пометить только что собранную фигуру: у каждой вершины — вид материала, место на развёртке (в единицах мира) и запас: у ступеней — полуширина
  function mark(b, s, q, sp, T) {
    const p = b.p, e = p.length, K = b.k, name = q[0], M = []; sp.forEach((t, i) => { const v = q[i + 1]; if ((t === 'C' || t === 'c') && v !== undefined && v !== null) M.push(T[Array.isArray(v) ? v[0] : v]); }); b.fig = (b.fig || 0) + 1; const seed = hash01(b.fig, 5) * 7.3; if (e === s) return;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = s; i < e; i++) { const j = (i - s) % 3; if (p[i] < lo[j]) lo[j] = p[i]; if (p[i] > hi[j]) hi[j] = p[i]; } const S = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], sort = S.slice().sort((x, y) => y - x), small = sort[0] < 0.5 || sort[1] < 0.2;
    // вдоль чего идут волокна
    let ax = [0, 0, 0]; if (name === 'turnbox') { const a = q[4]; ax = S[1] > Math.max(q[5], q[7]) ? UP : q[5] > q[7] ? [Math.cos(a), 0, -Math.sin(a)] : [Math.sin(a), 0, Math.cos(a)]; } else if (name === 'block') { const f = q[3]; ax = S[1] > Math.max(q[4], q[5]) ? UP : q[5] >= q[4] ? [f[0], 0, f[1]] : [f[1], 0, -f[0]]; } else ax[S.indexOf(sort[0])] = 1;
    let O = null, A = UP; if (ROUND.has(name)) { O = [(lo[0] + hi[0]) / 2, 0, (lo[2] + hi[2]) / 2]; if (name === 'lathe') { O = q[2] || [0, 0, 0]; A = V.norm(q[3] || UP); } else if (name === 'ball') O = q[2] || [0, 0, 0]; else if (name === 'cyl' || name === 'cone') O = [q[1], q[2], q[3]]; else if (name === 'wheel') { O = [q[1], q[2], q[3]]; A = [1, 0, 0]; } else if (name === 'sector') { const c = q[9] || [0, 0]; O = [c[0], 0, c[1]]; } else if (name === 'flight') { const c = q[10] || [0, 0]; O = [c[0], 0, c[1]]; } }
    const X1 = O && V.anyTangent(A), X2 = O && V.cross(X1, A); let Rm = 0; if (O) for (let i = s; i < e; i += 3) { const r = V.sub([p[i], p[i + 1], p[i + 2]], O); Rm = Math.max(Rm, V.len(V.mad(r, A, -V.dot(r, A)))); }
    const flat = name === 'lathe' && q[8], step = name === 'stairs' ? q[4] / 2 : 0, sf = step && V.norm([q[3][0], 0, q[3][1]]);
    for (let i = s; i < e; i += 9) {
      const P = [0, 3, 6].map(j => [p[i + j], p[i + j + 1], p[i + j + 2]]), ci = i / 3 * 4, g = b.c[ci + 3], U = V.cross(V.sub(P[1], P[0]), V.sub(P[2], P[0])), l = V.len(U), n = l > 1e-9 ? V.mul(U, 1 / l) : UP; let k = 0, w = 0, uv;
      if (g < 0.3 && M.length) { let m = M[0]; if (M.length > 1) { let d = 1e9; for (const x of M) { const v = chroma(b.c, ci, x.c); if (v < d) { d = v; m = x; } } } k = m.k || 0; if (k < 0) k = name === 'bone' || name === 'limb' ? 9 : 0; }
      if (k === 7 || k === 7.5) k = (name === 'quad' || name === 'tri') && Math.abs(n[1]) < 0.3 ? 8 : k === 7 ? 7 : 13; /* отвесный лист цвета черепицы — знамя */ if (k === 8 && !SHEET.has(name)) k = 13; if ((k === 1 || k >= 20) && (RAW.has(name) || flat || small || LINE.has(name))) k = 12; if ((k === 2 || k === 7 || k === 10) && (small || LINE.has(name) || name === 'pane')) k = 12;
      if (k === 3 || LINE.has(name)) { let a = ax; if (LINE.has(name)) { const d = (i - s) / 9 % 2 ? V.sub(P[1], P[2]) : V.sub(P[1], P[0]); a = V.len(d) > 1e-6 ? V.norm(d) : ax; } else if (O) a = A; if (Math.abs(V.dot(a, n)) > 0.8) { const x = V.anyTangent(n), y = V.cross(n, x); uv = P.map(v => [V.dot(v, y) * 0.25, V.dot(v, x)]); } else { const x = V.norm(V.cross(n, a)); if (O && Rm) { let a0 = null; uv = P.map(v => { const r = V.sub(v, O); let t = Math.atan2(V.dot(r, X2), V.dot(r, X1)); if (a0 === null) a0 = t; t -= Math.round((t - a0) / TAU) * TAU; return [V.dot(r, A), t * Rm]; }); } else uv = P.map(v => [V.dot(v, a), V.dot(v, x)]); } }
      else if (O && Math.abs(V.dot(n, A)) < 0.93) { let a0 = null; const T1 = P.map(v => { const r = V.sub(v, O), h = V.dot(r, A), z = V.len(V.mad(r, A, -h)); return { t: Math.atan2(V.dot(r, X2), V.dot(r, X1)), h, z }; }); const lean = Math.sqrt(Math.max(0.05, 1 - V.dot(n, A) ** 2)), ref = T1.reduce((x, y) => y.z > x.z ? y : x); a0 = ref.t; uv = T1.map(v => { const t = v.z < 1e-5 ? a0 : v.t - Math.round((v.t - a0) / TAU) * TAU; return [t * Rm, v.h / (name === 'ball' ? 1 : lean)]; }); }
      else if (Math.abs(n[1]) > 0.97) uv = P.map(v => [v[0], v[2]]); else { const x = V.norm(V.cross(UP, n)), y = V.cross(n, x); uv = P.map(v => [V.dot(v, x), V.dot(v, y)]); }
      if (step && n[1] > 0.9 && k) { w = 10 + step; uv = P.map(v => [(v[0] - q[1]) * sf[2] - (v[2] - q[2]) * sf[0], (v[0] - q[1]) * sf[0] + (v[2] - q[2]) * sf[2]]); }
      else if (k === 3 || k === 12 || k === 5 || k === 9 || k === 8) uv = uv.map(v => [v[0] + seed, v[1] + seed * 3.1]);
      if (g >= 0.9 && g < 2 && (name === 'win' || name === 'grid' || name === 'pane')) { const o = (i - s) / 9 % 2, W = V.dist(P[1], P[o ? 2 : 0]), H = V.dist(P[o ? 0 : 1], P[2]); k = 14; uv = o ? [[0, 0], [1, 1], [0, 1]] : [[0, 0], [1, 0], [1, 1]]; w = clampN(Math.round(W / 0.17), 1, 9) + 0.1 * clampN(Math.round(H / 0.24), 1, 9); }
      for (const v of uv) K.push(k, v[0], v[1], w);
    }
  }

  // ================= тяжёлый счёт. Функция ни на что снаружи не опирается: её же текстом получает фоновый поток
  // d: { p, n, c, k } — вершины; o: near — для взгляда в упор, stand — стоит на земле, max — предел граней. Возвращает то же с тенью и лишними вершинами там, где тени есть где лечь
  function bake(d, o) {
    const N0 = d.p.length / 3; let P = Float32Array.from(d.p), N = Float32Array.from(d.n), Cc = Float32Array.from(d.c), Kk = d.k && d.k.length === N0 * 4 ? Float32Array.from(d.k) : new Float32Array(N0 * 4); const min = Math.min, max = Math.max, sqrt = Math.sqrt, floor = Math.floor;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++) { const j = i % 3; if (P[i] < lo[j]) lo[j] = P[i]; if (P[i] > hi[j]) hi[j] = P[i]; } const size = max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-3), stand = o.stand !== false && lo[1] < 0.06, D = min(1.5, max(0.22, size * 0.28)), eps = min(0.045, size * 0.02);
    // сетка: в каждой клетке — какие грани через неё проходят
    const g = max(size / 56, 0.05), nx = floor((hi[0] - lo[0]) / g) + 3, ny = floor((hi[1] - lo[1]) / g) + 3, nz = floor((hi[2] - lo[2]) / g) + 3, X0 = lo[0] - g, Y0 = lo[1] - g, Z0 = lo[2] - g, start = new Int32Array(nx * ny * nz + 1), B = Float32Array.from(P), T0 = N0 / 3, solid = new Uint8Array(T0); let items = null;
    for (let i = 0; i < T0; i++) solid[i] = Cc[i * 12 + 3] < 1.99 ? 1 : 0;
    const sweep = f => { for (let i = 0; i < T0; i++) { if (!solid[i]) continue; const a = i * 9, x0 = floor((min(B[a], B[a + 3], B[a + 6]) - X0) / g), x1 = floor((max(B[a], B[a + 3], B[a + 6]) - X0) / g), y0 = floor((min(B[a + 1], B[a + 4], B[a + 7]) - Y0) / g), y1 = floor((max(B[a + 1], B[a + 4], B[a + 7]) - Y0) / g), z0 = floor((min(B[a + 2], B[a + 5], B[a + 8]) - Z0) / g), z1 = floor((max(B[a + 2], B[a + 5], B[a + 8]) - Z0) / g);
      const ux = B[a + 3] - B[a], uy = B[a + 4] - B[a + 1], uz = B[a + 5] - B[a + 2], vx = B[a + 6] - B[a], vy = B[a + 7] - B[a + 1], vz = B[a + 8] - B[a + 2], mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx, r = (Math.abs(mx) + Math.abs(my) + Math.abs(mz)) * g * 0.505, w = mx * B[a] + my * B[a + 1] + mz * B[a + 2];
      for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (Math.abs(mx * (X0 + (x + 0.5) * g) + my * (Y0 + (y + 0.5) * g) + mz * (Z0 + (z + 0.5) * g) - w) <= r) f((z * ny + y) * nx + x, i); } };
    sweep(c => { start[c + 1]++; }); for (let i = 0; i < start.length - 1; i++) start[i + 1] += start[i]; items = new Int32Array(start[start.length - 1]); { const at = start.slice(); sweep((c, i) => { items[at[c]++] = i; }); }
    const seen = new Int32Array(T0); let stamp = 0;
    const ray = (ox, oy, oz, dx, dy, dz) => { let best = D; stamp++; let x = floor((ox - X0) / g), y = floor((oy - Y0) / g), z = floor((oz - Z0) / g); const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ax = Math.abs(1 / (dx || 1e-9)) * g, ay = Math.abs(1 / (dy || 1e-9)) * g, az = Math.abs(1 / (dz || 1e-9)) * g; let tx = Math.abs((X0 + (x + (dx > 0 ? 1 : 0)) * g - ox) / (dx || 1e-9)), ty = Math.abs((Y0 + (y + (dy > 0 ? 1 : 0)) * g - oy) / (dy || 1e-9)), tz = Math.abs((Z0 + (z + (dz > 0 ? 1 : 0)) * g - oz) / (dz || 1e-9)), t = 0;
      while (t < best) {
        if (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz) { const c = (z * ny + y) * nx + x; for (let i = start[c], e = start[c + 1]; i < e; i++) { const q = items[i]; if (seen[q] === stamp) continue; seen[q] = stamp; const a = q * 9, e1x = B[a + 3] - B[a], e1y = B[a + 4] - B[a + 1], e1z = B[a + 5] - B[a + 2], e2x = B[a + 6] - B[a], e2y = B[a + 7] - B[a + 1], e2z = B[a + 8] - B[a + 2], hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, k = e1x * hx + e1y * hy + e1z * hz; if (k > -1e-9 && k < 1e-9) continue; const f = 1 / k, px = ox - B[a], py = oy - B[a + 1], pz = oz - B[a + 2], u = (px * hx + py * hy + pz * hz) * f; if (u < 0 || u > 1) continue; const qx = py * e1z - pz * e1y, qy = pz * e1x - px * e1z, qz = px * e1y - py * e1x, v = (dx * qx + dy * qy + dz * qz) * f; if (v < 0 || u + v > 1) continue; const s = (e2x * qx + e2y * qy + e2z * qz) * f; if (s > 1e-4 && s < best) best = s; } }
        if (tx < ty && tx < tz) { t = tx; tx += ax; x += sx; } else if (ty < tz) { t = ty; ty += ay; y += sy; } else { t = tz; tz += az; z += sz; }
      } return best; };
    // лучи: ровно по полусфере, чаще вверх
    const RAYS = o.near ? 18 : 11, DIR = []; for (let i = 0; i < RAYS; i++) { const r = sqrt((i + 0.5) / RAYS), a = i * 2.39996; DIR.push([r * Math.cos(a), r * Math.sin(a), sqrt(1 - r * r)]); }
    const memo = new Map(), q = 4000 / size, code = (x, y, z) => Math.round((x - lo[0]) * q) + 4096 * (Math.round((y - lo[1]) * q) + 4096 * Math.round((z - lo[2]) * q));
    const shade = (x, y, z, ax, ay, az) => {
      const l = sqrt(ax * ax + ay * ay + az * az) || 1; ax /= l; ay /= l; az /= l; const key = code(x, y, z) * 16384 + Math.round((ax + 1) * 12) + 25 * (Math.round((ay + 1) * 12) + 25 * Math.round((az + 1) * 12)), got = memo.get(key); if (got !== undefined) return got;
      let tx, ty, tz; if (Math.abs(ay) < 0.9) { const m = sqrt(ax * ax + az * az); tx = az / m; ty = 0; tz = -ax / m; } else { const m = sqrt(ay * ay + az * az); tx = 0; ty = az / m; tz = -ay / m; } const bx = ay * tz - az * ty, by = az * tx - ax * tz, bz = ax * ty - ay * tx, ox = x + ax * eps, oy = y + ay * eps, oz = z + az * eps; let s = 0;
      for (const r of DIR) { const dx = tx * r[0] + bx * r[1] + ax * r[2], dy = ty * r[0] + by * r[1] + ay * r[2], dz = tz * r[0] + bz * r[1] + az * r[2]; let t = ray(ox, oy, oz, dx, dy, dz); if (stand && dy < 0) { const u = max(0, oy) / -dy * 1.25; if (u < t) t = u; } s += 1 - t / D; }
      const a = max(0.26, 1 - 1.12 * s / RAYS); memo.set(key, a); return a;
    };
    const lit = i => Cc[i * 4 + 3] > 0.29; let A = new Float32Array(N0).fill(1); for (let i = 0; i < N0; i++) if (!lit(i)) A[i] = shade(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
    // деление: ребро режется, если посередине тень не такая, как между концами. Соседи по ребру режутся одинаково, поэтому щелей нет
    const least = o.near ? 0.1 : 0.4, gap = o.near ? 0.055 : 0.11, long = o.near ? max(0.8, size / 14) : 1e9, top = o.max || 1e9, E = [[0, 1], [1, 2], [2, 0]];
    for (let pass = 0; pass < (o.near ? 4 : 2); pass++) {
      const n = P.length / 9, cut = new Set(), mid = new Float64Array(n * 3).fill(-1), am = new Float32Array(n * 3); if (n >= top) break;
      for (let i = 0; i < n; i++) { const glow = lit(i * 3), cloth = Kk[i * 12] === 8; for (let j = 0; j < 3; j++) { const a = i * 3 + E[j][0], b = i * 3 + E[j][1], dx = P[a * 3] - P[b * 3], dy = P[a * 3 + 1] - P[b * 3 + 1], dz = P[a * 3 + 2] - P[b * 3 + 2], l = sqrt(dx * dx + dy * dy + dz * dz), x = (P[a * 3] + P[b * 3]) / 2, y = (P[a * 3 + 1] + P[b * 3 + 1]) / 2, z = (P[a * 3 + 2] + P[b * 3 + 2]) / 2; if (l < least * 1.2) continue; const key = code(x, y, z); mid[i * 3 + j] = key; const u = 1 / (sqrt(N[a * 3] ** 2 + N[a * 3 + 1] ** 2 + N[a * 3 + 2] ** 2) || 1), v = 1 / (sqrt(N[b * 3] ** 2 + N[b * 3 + 1] ** 2 + N[b * 3 + 2] ** 2) || 1); const s = glow ? 1 : shade(x, y, z, N[a * 3] * u + N[b * 3] * v, N[a * 3 + 1] * u + N[b * 3 + 1] * v, N[a * 3 + 2] * u + N[b * 3 + 2] * v); am[i * 3 + j] = s; if (glow) continue; if (Math.abs(s - (A[a] + A[b]) / 2) > gap || l > long || cloth && l > max(0.14, size * 0.12)) cut.add(key); } }
      if (!cut.size) break; const q3 = [], q4 = [], q5 = [], q6 = [], qa = [], put = v => { q3.push(v[0], v[1], v[2]); q4.push(v[3], v[4], v[5]); q5.push(v[6], v[7], v[8], v[9]); q6.push(v[10], v[11], v[12], v[13]); qa.push(v[14]); };
      const get = i => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], Cc[i * 4], Cc[i * 4 + 1], Cc[i * 4 + 2], Cc[i * 4 + 3], Kk[i * 4], Kk[i * 4 + 1], Kk[i * 4 + 2], Kk[i * 4 + 3], A[i]], half = (a, b, s) => { const v = a.map((x, i) => (x + b[i]) / 2), l = sqrt(a[3] ** 2 + a[4] ** 2 + a[5] ** 2) || 1, m = sqrt(b[3] ** 2 + b[4] ** 2 + b[5] ** 2) || 1, u = [a[3] / l + b[3] / m, a[4] / l + b[4] / m, a[5] / l + b[5] / m], w = l / (sqrt(u[0] ** 2 + u[1] ** 2 + u[2] ** 2) || 1); v[3] = u[0] * w; v[4] = u[1] * w; v[5] = u[2] * w; v[9] = a[9]; v[10] = a[10]; v[14] = s; return v; };
      const old = n; let made = 0; for (let i = 0; i < n; i++) { const V3 = [get(i * 3), get(i * 3 + 1), get(i * 3 + 2)], M = [0, 1, 2].map(j => mid[i * 3 + j] >= 0 && cut.has(mid[i * 3 + j]) ? half(V3[E[j][0]], V3[E[j][1]], am[i * 3 + j]) : null), k = (M[0] ? 1 : 0) + (M[1] ? 1 : 0) + (M[2] ? 1 : 0), tri = (a, b, c) => { put(a); put(b); put(c); }; if (!k) tri(...V3); else if (k === 3) { tri(V3[0], M[0], M[2]); tri(M[0], V3[1], M[1]); tri(M[2], M[1], V3[2]); tri(M[0], M[1], M[2]); } else if (k === 1) { const j = M[0] ? 0 : M[1] ? 1 : 2, a = V3[j], b = V3[(j + 1) % 3], c = V3[(j + 2) % 3]; tri(a, M[j], c); tri(M[j], b, c); } else { const j = !M[0] ? 0 : !M[1] ? 1 : 2, a = V3[j], b = V3[(j + 1) % 3], c = V3[(j + 2) % 3], x = M[(j + 1) % 3], y = M[(j + 2) % 3]; tri(x, c, y); tri(a, b, x); tri(a, x, y); } made += k; }
      P = Float32Array.from(q3); N = Float32Array.from(q4); Cc = Float32Array.from(q5); Kk = Float32Array.from(q6); A = Float32Array.from(qa); if (made > old * 6) break;
    }
    const n = P.length / 3;
    // копоть: над огнём темнеет всё, до чего достаёт дым
    const fire = []; for (let i = 0; i < T0; i++) { const a = i * 12; if (d.c[a + 3] >= 1.9 && d.c[a] > 0.6 && d.c[a + 1] < 0.5 && d.c[a + 2] < 0.12) fire.push((B[i * 9] + B[i * 9 + 3] + B[i * 9 + 6]) / 3, (B[i * 9 + 1] + B[i * 9 + 4] + B[i * 9 + 7]) / 3, (B[i * 9 + 2] + B[i * 9 + 5] + B[i * 9 + 8]) / 3); } const every = max(1, Math.ceil(fire.length / 3 / 40));
    if (fire.length) for (let i = 0; i < n; i++) { if (lit(i)) continue; let s = 0; for (let j = 0; j < fire.length; j += 3 * every) { const h = P[i * 3 + 1] - fire[j + 1]; if (h < 0.02 || h > 1.5) continue; const r = sqrt((P[i * 3] - fire[j]) ** 2 + (P[i * 3 + 2] - fire[j + 2]) ** 2) / (0.16 + 0.35 * h); if (r < 1) s = max(s, (1 - r * r) * (1 - h / 1.5)); } A[i] *= 1 - 0.6 * s; }
    // ткань: насколько свободна вершина — далеко ли до древка, верёвки или стены, к которым она пришита
    { const L = []; let any = false; for (let i = 0; i < n; i++) if (Kk[i * 4] === 8) { any = true; break; } if (any) { for (let i = 0; i < T0; i++) if (!(d.k && d.k[i * 12] === 8)) L.push(i); const near = new Map(); for (let i = 0; i < n; i++) { if (Kk[i * 4] !== 8) continue; const key = code(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); let w = near.get(key); if (w === undefined) { w = stand ? max(0, P[i * 3 + 1]) : 1e9; for (const t of L) { const a = t * 9; /* расстояние до грани: до трёх её рёбер и до плоскости, если точка над ней */ const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (min(B[a], B[a + 3], B[a + 6]) - w > x || max(B[a], B[a + 3], B[a + 6]) + w < x || min(B[a + 1], B[a + 4], B[a + 7]) - w > y || max(B[a + 1], B[a + 4], B[a + 7]) + w < y) continue;
        const ux = B[a + 3] - B[a], uy = B[a + 4] - B[a + 1], uz = B[a + 5] - B[a + 2], vx = B[a + 6] - B[a], vy = B[a + 7] - B[a + 1], vz = B[a + 8] - B[a + 2], mx = uy * vz - uz * vy, my = uz * vx - ux * vz, mz = ux * vy - uy * vx, ml = sqrt(mx * mx + my * my + mz * mz); let over = ml > 1e-9;
        for (const [f, g] of [[0, 3], [3, 6], [6, 0]]) { const ex = B[a + g] - B[a + f], ey = B[a + g + 1] - B[a + f + 1], ez = B[a + g + 2] - B[a + f + 2], px = x - B[a + f], py = y - B[a + f + 1], pz = z - B[a + f + 2], k = max(0, min(1, (px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez + 1e-12))), r = sqrt((px - ex * k) ** 2 + (py - ey * k) ** 2 + (pz - ez * k) ** 2); if (r < w) w = r; if ((ey * pz - ez * py) * mx + (ez * px - ex * pz) * my + (ex * py - ey * px) * mz < 0) over = false; }
        if (over) { const r = Math.abs((x - B[a]) * mx + (y - B[a + 1]) * my + (z - B[a + 2]) * mz) / ml; if (r < w) w = r; } if (w < 0.03) break; } near.set(key, w = min(1, max(0, w - 0.05))); } Kk[i * 4 + 3] = w; } } }
    for (let i = 0; i < n; i++) if (!lit(i)) for (let j = 0; j < 3; j++) Cc[i * 4 + j] *= A[i];
    return { p: P, n: N, c: Cc, k: Kk };
  }

  const weld = m => { const names = ['p', 'n', 'c', 'k'], W = [3, 3, 4, 4], src = names.map(a => m[a] instanceof Float32Array ? m[a] : Float32Array.from(m[a])), r = KS.weld(src, W, [8192, 200, 400, 1024]), out = { i: r.index }; names.forEach((a, j) => { out[a] = r.data[j]; }); return out; };

  // ================= фоновый поток. Не запустился (старый браузер) — тот же счёт идёт на месте, по одной модели
  const jobs = new Map(); let hand = null, serial = 0, broken = typeof Worker === 'undefined' || typeof Blob === 'undefined';
  const work = d => { const out = {}; for (const [name, m, o] of d.list) { const b = { p: Array.from(m.p), n: Array.from(m.n), c: Array.from(m.c) }; if (o.lay) KS.Town.layers(b); out[name] = bake({ p: b.p, n: b.n, c: b.c, k: m.k }, o); } if (d.thin) { const t = KS.Folk ? KS.Folk.thin(out.mid, d.thin) : null; if (t) out.far = { p: t.p, n: t.n, c: t.c, k: t.k }; } return out; };
  function boot() {
    const src = `'use strict'; const V = { cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: a => Math.hypot(a[0], a[1], a[2]), mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } }, SKIN = 0.05, KS = { Town: {}, Folk: {} };
${KS.Town.layers.toString()}
${KS.Folk.thin.toString()}
KS.Town.layers = layers; KS.Folk.thin = thin; const bake = ${bake.toString()}; const work = ${work.toString()}; KS.weld = ${KS.weld.toString()}; const weld = ${weld.toString()};
onmessage = e => { let r; try { r = work(e.data); } catch (x) { postMessage({ id: e.data.id, bad: String(x) }); return; } const out = { id: e.data.id }, T = []; for (const k in r) { out[k] = weld(r[k]); for (const a in out[k]) T.push(out[k][a].buffer); } postMessage(out, T); };`;
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); hand = new Worker(url); hand.onmessage = e => { const f = jobs.get(e.data.id); jobs.delete(e.data.id); if (f) f(e.data.bad ? null : e.data, e.data.bad); }; hand.onerror = e => { broken = true; e.preventDefault(); for (const f of jobs.values()) f(null, 'поток не запустился'); jobs.clear(); };
  }
  function send(d, done) { if (!broken && !hand) try { boot(); } catch (e) { broken = true; } if (broken) { const r = work(d); for (const k in r) r[k] = weld(r[k]); done(r); return; } d.id = ++serial; jobs.set(d.id, done); hand.postMessage(d); }

  // ================= очередь: первыми отделываются те, что ближе к глазу
  const queue = new Set(); let now = null, job = null, on = true; const bad = [];
  const want = b => { if (on && !b.dead) queue.add(b); }, forget = b => { queue.delete(b); if (now === b) { now = null; job = null; } };
  function* prepare(b) {
    const s = b.src, list = []; let m = s, n = null; if (s.redo) { m = yield* s.redo({ tag: true }); yield; n = yield* s.redo({ tag: true, fine: true }); yield; }
    const T = (n || m).p.length / 9, o = { stand: b.stand, lay: !!s.redo }, arr = x => ({ p: Float32Array.from(x.p), n: Float32Array.from(x.n), c: Float32Array.from(x.c), k: x.k ? Float32Array.from(x.k) : null });
    list.push(['near', arr(n || m), { ...o, near: true, max: Math.max(3000, Math.min(18000, T * 1.7)) }]); yield; list.push(['mid', arr(m), { ...o, max: Math.max(300, m.p.length / 9 * 1.4) }]); return { list, thin: b.size > 0.8 ? KS.clamp(b.size * 0.03, 0.05, 0.26) : 0 };
  }
  const waiting = new Set();
  // порция на кадр: собрать исходную модель или отдать готовую видеокарте
  function pump(ms) {
    if (!on) return false; const end = performance.now() + (ms || 2);
    if (!job && waiting.size < 2 && queue.size) { let best = null; for (const b of queue) if (!best || b.rank < best.rank) best = b; queue.delete(best); if (best.dead) return true; now = best; job = prepare(best); }
    if (!job) return waiting.size > 0; for (;;) { let r; try { r = job.next(); } catch (e) { bad.push(String(e)); job = null; now = null; return true; } if (r.done) { const b = now; job = null; now = null; waiting.add(b); send(r.value, (d, why) => { waiting.delete(b); if (why) bad.push(why); if (d && !b.dead) b.dress(d); }); return true; } if (performance.now() > end) return true; }
  }
  KS.Finish = { kindOf, mark, bake, weld, want, forget, pump, prepare, work, bad, get idle() { return !queue.size && !job && !waiting.size; }, get on() { return on; }, set on(v) { on = !!v; } };
})(typeof window !== 'undefined' ? window : globalThis);
