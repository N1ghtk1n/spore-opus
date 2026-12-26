// Рельеф Лукоречья без видеокарты: те же берега, хребты, реки и озёра, что в шейдере sagahigh, только без мелкого шума. Нужен тестам
module.exports = KS => {
  const { V, Atlas: A, gn } = KS, R = KS.U.worldR({ radius: 1.35 }), AMP = 0.11 * R, W = 768, H = 384, C = A.COAST, mix = (a, b, k) => a + (b - a) * k, sm = KS.smooth;
  // отрезок с шаром вокруг него: далёкие точки отсеиваются одним сравнением
  const cut = L => A.cut(L).map(([a, b]) => ({ a, d: V.sub(b, a), n: V.dot(V.sub(b, a), V.sub(b, a)), c: V.mul(V.add(a, b), 0.5), r: V.dist(a, b) / 2 + 0.01 }));
  const near = (L, p, lim) => { let m = lim; for (const s of L) { if (V.dist(p, s.c) > s.r + m) continue; const t = Math.max(0, Math.min(1, V.dot(V.sub(p, s.a), s.d) / s.n)); m = Math.min(m, V.dist(p, V.norm(V.mad(s.a, s.d, t)))); } return m; };
  const RV = A.RIVERS.map(([L, w]) => [cut(L), w]), RG = A.RANGES.map(([L, w, h]) => [cut(L), A.chord(w * 1.5), h]), LK = A.LAKES.map(([x, y, r]) => [A.dir(x, y), A.chord(r)]), ST = A.SITES.map(q => ({ k: q[0], T: q[1], d: A.dir(q[2], q[3]) })), hump = (k, r) => { const s = ST.find(q => q.k === k); return p => 1 - V.dist(p, s.d) / (r / R); }, kites = hump('kites', 21), marsh = hump('marsh', 34), bell = hump('bell', 17);
  const shore = (x, y, c) => { let d = 1e9, s = 1; for (let i = 0; i < C.length; i++) { const a = C[i], b = C[(i + C.length - 1) % C.length], ex = b[0] - a[0], ey = b[1] - a[1], wx = x - a[0], wy = y - a[1], t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey))), zx = (wx - ex * t) * c, zy = wy - ey * t; d = Math.min(d, zx * zx + zy * zy); const k = [y >= a[1], y < b[1], ex * wy > ey * wx]; if (k.every(q => q) || !k.some(q => q)) s = -s; } return -s * Math.sqrt(d); };
  const exact = p => {
    const [lo, la] = A.lonlat(p), sd = shore(lo, la, Math.max(Math.hypot(p[0], p[2]), 0.02)); let h = -0.42 + (0.51 + gn(p[0] * 6, p[1] * 6, p[2] * 6) * 0.08) * sm(-5, 2, sd), pk = 0, k; for (const [L, w, q] of RG) { const d = 1 - near(L, p, w) / w; pk = Math.max(pk, q * d * d * (3 - 2 * d)); } h += pk * 0.7 * sm(-2, 3, sd);
    for (const s of ST) { const r = 1.6 * (s.T + 5) / R, d = V.dist(p, s.d) / r; if (d < 1) h = mix(h, 0.08, 1 - sm(0.62, 1, d)); }
    if ((k = kites(p)) > 0) h += 0.23 * sm(0, 0.6, k); if ((k = marsh(p)) > 0) h = mix(h, -0.008, sm(0, 0.45, k)); if ((k = bell(p)) > 0) h += 0.78 * Math.pow(k, 1.35) - 0.24 * (1 - sm(0.11, 0.17, 1 - k));
    const bank = (d, a, b, c, w, deep, e) => { if (d >= a) return; h = mix(h, Math.min(h, -0.01 + c * sm(0, b, d)), 1 - sm(0, a, d)); h = mix(h, deep, 1 - sm(-w, 0.6, d)); };
    for (const [L, w] of RV) bank(near(L, p, (w + 11) / R) * R - w, 11, 9, 0.05, 1.8, -0.105); for (const [c, r] of LK) bank((V.dist(p, c) - r) * R, 8, 7, 0.045, 5, -0.19);
    return (h + 0.02) * AMP;
  };
  let G = null; const grid = () => { G = new Float32Array(W * (H + 1)); for (let j = 0; j <= H; j++) for (let i = 0; i < W; i++) G[j * W + i] = exact(A.dir(i / W * 360 - 180, j / H * 180 - 90)); };
  const height = d => { if (!G) grid(); const [lo, la] = A.lonlat(d), x = (lo + 180) / 360 * W, y = Math.min(H - 1e-4, (la + 90) / 180 * H), i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = (i + W) % W, b = (i + 1) % W; return (G[j * W + a] * (1 - u) + G[j * W + b] * u) * (1 - v) + (G[(j + 1) * W + a] * (1 - u) + G[(j + 1) * W + b] * u) * v; };
  return { height, exact, R };
};
