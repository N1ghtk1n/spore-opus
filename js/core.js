// Ядро: целочисленные хеши, ГПСЧ, математика. Без DOM и WebGL — работает и в Node.
(function (root) {
  'use strict';
  const KS = root.KS = root.KS || {};

  // Хеш (seed, n) -> uint32. На нём держится вся вселенная:
  // seed любого объекта = hash(seed родителя, номер объекта).
  function hash(a, b) {
    let h = Math.imul((a ^ 0x9E3779B9) | 0, 0x85EBCA6B);
    h ^= h >>> 13;
    h = Math.imul((h + (b | 0)) | 0, 0xC2B2AE35);
    h ^= h >>> 16;
    h = Math.imul(h, 0x27D4EB2F);
    h ^= h >>> 15;
    return h >>> 0;
  }
  const hash01 = (a, b) => hash(a, b) / 4294967296;

  // mulberry32: состояние — одно 32-битное число
  class Rng {
    constructor(seed) { this.s = seed >>> 0; }
    next() {
      this.s = (this.s + 0x6D2B79F5) | 0;
      let t = this.s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(a, b) { return a + (b - a) * this.next(); }
    int(n) { return Math.floor(this.next() * n); }
    pick(arr) { return arr[this.int(arr.length)]; }
    dir() {
      const y = this.next() * 2 - 1, a = this.next() * Math.PI * 2, r = Math.sqrt(1 - y * y);
      return [r * Math.cos(a), y, r * Math.sin(a)];
    }
  }

  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    len: a => Math.hypot(a[0], a[1], a[2]),
    dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
    norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    lerp: (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
    // проекция вектора a на касательную плоскость с нормалью n
    tangent: (a, n) => V.norm(V.mad(a, n, -V.dot(a, n))),
    anyTangent: n => V.tangent(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n)
  };

  // Матрицы 4x4, порядок по столбцам (как в WebGL)
  const M = {
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      return o;
    },
    persp(fovy, asp, n, f) {
      const t = 1 / Math.tan(fovy / 2), o = new Float32Array(16);
      o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
      return o;
    },
    look(eye, at, up) {
      const z = V.norm(V.sub(eye, at)), x = V.norm(V.cross(up, z)), y = V.cross(z, x);
      return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
        -V.dot(x, eye), -V.dot(y, eye), -V.dot(z, eye), 1]);
    },
    basis(x, y, z, p, s) {
      return new Float32Array([x[0] * s, x[1] * s, x[2] * s, 0, y[0] * s, y[1] * s, y[2] * s, 0,
        z[0] * s, z[1] * s, z[2] * s, 0, p[0], p[1], p[2], 1]);
    },
    inv(m) {
      const o = new Float32Array(16);
      const b00 = m[0] * m[5] - m[1] * m[4], b01 = m[0] * m[6] - m[2] * m[4], b02 = m[0] * m[7] - m[3] * m[4],
        b03 = m[1] * m[6] - m[2] * m[5], b04 = m[1] * m[7] - m[3] * m[5], b05 = m[2] * m[7] - m[3] * m[6],
        b06 = m[8] * m[13] - m[9] * m[12], b07 = m[8] * m[14] - m[10] * m[12], b08 = m[8] * m[15] - m[11] * m[12],
        b09 = m[9] * m[14] - m[10] * m[13], b10 = m[9] * m[15] - m[11] * m[13], b11 = m[10] * m[15] - m[11] * m[14];
      const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
      o[0] = (m[5] * b11 - m[6] * b10 + m[7] * b09) * d; o[1] = (m[2] * b10 - m[1] * b11 - m[3] * b09) * d;
      o[2] = (m[13] * b05 - m[14] * b04 + m[15] * b03) * d; o[3] = (m[10] * b04 - m[9] * b05 - m[11] * b03) * d;
      o[4] = (m[6] * b08 - m[4] * b11 - m[7] * b07) * d; o[5] = (m[0] * b11 - m[2] * b08 + m[3] * b07) * d;
      o[6] = (m[14] * b02 - m[12] * b05 - m[15] * b01) * d; o[7] = (m[8] * b05 - m[10] * b02 + m[11] * b01) * d;
      o[8] = (m[4] * b10 - m[5] * b08 + m[7] * b06) * d; o[9] = (m[1] * b08 - m[0] * b10 - m[3] * b06) * d;
      o[10] = (m[12] * b04 - m[13] * b02 + m[15] * b00) * d; o[11] = (m[9] * b02 - m[8] * b04 - m[11] * b00) * d;
      o[12] = (m[5] * b07 - m[4] * b09 - m[6] * b06) * d; o[13] = (m[0] * b09 - m[1] * b07 + m[2] * b06) * d;
      o[14] = (m[13] * b01 - m[12] * b03 - m[14] * b00) * d; o[15] = (m[8] * b03 - m[9] * b01 + m[10] * b00) * d;
      return o;
    },
    // -> [ndcX, ndcY, w]
    project(m, p) {
      const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w,
        (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w, w];
    }
  };

  // hsl -> линейный rgb для шейдеров
  function hsl(h, s, l) {
    h = ((h % 1) + 1) % 1;
    const f = n => {
      const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
      return Math.pow(l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)), 2.2);
    };
    return [f(0), f(8), f(4)];
  }
  const css = c => 'rgb(' + c.map(x => Math.round(255 * Math.pow(clamp(x, 0, 1), 1 / 2.2))).join(',') + ')';

  const _h = [0, 0, 0];
  function h3(x, y, z) {
    x = (Math.imul(x + 32768, 1664525) + 1013904223) | 0; y = (Math.imul(y + 32768, 1664525) + 1013904223) | 0; z = (Math.imul(z + 32768, 1664525) + 1013904223) | 0;
    x = (x + Math.imul(y, z)) | 0; y = (y + Math.imul(z, x)) | 0; z = (z + Math.imul(x, y)) | 0;
    x ^= x >>> 16; y ^= y >>> 16; z ^= z >>> 16;
    x = (x + Math.imul(y, z)) | 0; y = (y + Math.imul(z, x)) | 0; z = (z + Math.imul(x, y)) | 0;
    _h[0] = (x >>> 0) / 4294967295; _h[1] = (y >>> 0) / 4294967295; _h[2] = (z >>> 0) / 4294967295; return _h;
  }
  const hv = (i, s) => h3(i, s, i >> 8).slice();
  // Таблица случайных чисел 256x256 для шума. Она же лежит в текстуре uNoise, и формула та же, что в шейдерах:
  // ноги персонажа и камни стоят ровно на земле, которую рисует видеокарта.
  const NOISE = new Uint8Array(262144); for (let i = 0; i < 65536; i++) { const h = hash(i, 77), k = i * 4; NOISE[k] = h; NOISE[k + 1] = h >>> 8; NOISE[k + 2] = h >>> 16; NOISE[k + 3] = h >>> 24; }
  function gn(x, y, z) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k;
    const u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10), w = c * c * c * (c * (c * 6 - 15) + 10);
    const g = (p, q, r) => {
      const t = ((j + q & 255) << 8 | i + p & 255) << 2, n = (NOISE[t + 1] << 8 | NOISE[t] + k + r & 255) << 2;
      return (NOISE[n] / 127.5 - 1) * (a - p) + (NOISE[n + 1] / 127.5 - 1) * (b - q) + (NOISE[n + 2] / 127.5 - 1) * (c - r);
    };
    return lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v), lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v), w);
  }
  // мелкий рельеф под ногами и морская волна (в единицах мира)
  const det = p => gn(p[0] * 0.8, p[1] * 0.8, p[2] * 0.8) * 0.11 + gn(p[0] * 2.1, p[1] * 2.1, p[2] * 2.1) * 0.04;
  const wave = (p, t) => 0.5 * Math.sin(p[0] * 0.62 + p[1] * 0.21 + p[2] * 0.35 + t * 1.1) + 0.35 * Math.sin(-p[0] * 0.35 + p[1] * 0.5 + p[2] * 0.83 + t * 1.45 + 1)
    + 0.2 * Math.sin(p[0] * 1.3 - p[1] * 0.9 + p[2] * 0.6 + t * 1.9 + 2) + 0.12 * Math.sin(-p[0] * 1.7 + p[1] * 0.4 - p[2] * 1.9 - t * 2.4);

  // Матрицы 3x3 (по столбцам) и кватернионы [x,y,z,w]
  const M3 = {
    id: () => [1, 0, 0, 0, 1, 0, 0, 0, 1],
    mul: (a, b) => { const o = new Array(9); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2]; return o; },
    v: (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]],
    tv: (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]],
    rx: a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, s, 0, -s, c]; },
    ry: a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 1, 0, s, 0, c]; },
    rz: a => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, -s, c, 0, 0, 0, 1]; },
    // кратчайший поворот единичного u в единичный v
    between(u, v) {
      const c = V.dot(u, v), k = V.cross(u, v);
      if (c < -0.9999) { const a = V.anyTangent(u); return [2 * a[0] * a[0] - 1, 2 * a[0] * a[1], 2 * a[0] * a[2], 2 * a[0] * a[1], 2 * a[1] * a[1] - 1, 2 * a[1] * a[2], 2 * a[0] * a[2], 2 * a[1] * a[2], 2 * a[2] * a[2] - 1]; }
      const q = 1 / (1 + c);
      return [k[0] * k[0] * q + c, k[0] * k[1] * q + k[2], k[0] * k[2] * q - k[1], k[0] * k[1] * q - k[2], k[1] * k[1] * q + c, k[1] * k[2] * q + k[0], k[0] * k[2] * q + k[1], k[1] * k[2] * q - k[0], k[2] * k[2] * q + c];
    },
    quat(q) { const [x, y, z, w] = q; return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]; }
  };
  const Qt = {
    mul: (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]],
    axis: (k, a) => { const q = [0, 0, 0, Math.cos(a / 2)]; q[k] = Math.sin(a / 2); return q; },
    norm: q => { const l = Math.hypot(...q) || 1; return q.map(x => x / l); },
    // из матрицы 3x3 и обратно к плавному повороту между двумя кватернионами
    from(m) {
      const t = m[0] + m[4] + m[8]; if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(m[5] - m[7]) / s, (m[6] - m[2]) / s, (m[1] - m[3]) / s, s / 4]; }
      if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; return [s / 4, (m[3] + m[1]) / s, (m[6] + m[2]) / s, (m[5] - m[7]) / s]; }
      if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; return [(m[3] + m[1]) / s, s / 4, (m[7] + m[5]) / s, (m[6] - m[2]) / s]; }
      const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; return [(m[6] + m[2]) / s, (m[7] + m[5]) / s, s / 4, (m[1] - m[3]) / s];
    },
    slerp(a, b, k) {
      let c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], n = 1; if (c < 0) { c = -c; n = -1; }
      let u = 1 - k, v = k; if (c < 0.9995) { const w = Math.acos(c), s = Math.sin(w); u = Math.sin(u * w) / s; v = Math.sin(v * w) / s; } v *= n; return Qt.norm(a.map((x, i) => x * u + b[i] * v));
    }
  };

  Object.assign(KS, { NOISE, h3, hv, gn, det, wave, M3, Qt, hash, hash01, Rng, clamp, lerp, smooth, V, M, hsl, css });

  // Склеить одинаковые вершины соседних граней: видеокарта считает каждую один раз, а вид не меняется. Q — точность: сколько делений в единице
  function weld(src, W, Q) {
    const { round, imul } = Math, n = src[0].length / W[0], w0 = W.reduce((a, b) => a + b, 0), all = new Int32Array(n * w0), H = new Int32Array(n), cap = 1 << Math.ceil(Math.log2(n * 2 + 2)), T = new Int32Array(cap).fill(-1), at = new Int32Array(n), idx = new Int32Array(n), I = []; let u = 0, o = 0;
    for (let a = 0; a < src.length; a++) { const S = src[a], w = W[a], z = Q[a]; for (let i = 0; i < n; i++) { let h = H[i]; for (let j = 0; j < w; j++) { const v = round(S[i * w + j] * z) | 0; all[i * w0 + o + j] = v; h = imul(h ^ v, 0x5bd1e995); h ^= h >>> 15; } H[i] = h; } o += w; }
    for (let i = 0; i < n; i++) { let s = H[i] & (cap - 1); for (;;) { const e = T[s]; if (e < 0) { T[s] = u; at[u] = i; idx[i] = u++; break; } const x = at[e] * w0, y = i * w0; let j = 0; while (j < w0 && all[x + j] === all[y + j]) j++; if (j === w0) { idx[i] = e; break; } s = (s + 1) & (cap - 1); } }
    for (let i = 0; i < n; i += 3) { const a = idx[i], b = idx[i + 1], c = idx[i + 2]; if (a !== b && b !== c && a !== c) I.push(a, b, c); }
    return { index: u > 65535 ? Uint32Array.from(I) : Uint16Array.from(I), data: src.map((S, a) => { const w = W[a], d = new Float32Array(u * w); for (let i = 0; i < u; i++) for (let j = 0; j < w; j++) d[i * w + j] = S[at[i] * w + j]; return d; }) };
  }
  KS.weld = weld;
  // Раскладка неровных камней для шейдеров: 16 на 16 камней, края сходятся. Красный — свой оттенок камня, зелёный — далеко ли до шва
  KS.stones = () => {
    const N = 512, C = 16, d = new Uint8Array(N * N * 4), X = new Float32Array(C * C), Y = new Float32Array(C * C), Z = new Float32Array(C * C); for (let i = 0; i < C * C; i++) { X[i] = 0.12 + 0.76 * KS.hash01(i, 301); Y[i] = 0.12 + 0.76 * KS.hash01(i, 302); Z[i] = KS.hash01(i, 303); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x + 0.5) * C / N, v = (y + 0.5) * C / N, a = Math.floor(u), b = Math.floor(v); let p = 9, q = 9, id = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const k = (b + j & 15) * C + (a + i & 15), e = a + i + X[k] - u, f = b + j + Y[k] - v, r = e * e + f * f; if (r < p) { q = p; p = r; id = Z[k]; } else if (r < q) q = r; } const t = (y * N + x) * 4; d[t] = id * 255; d[t + 1] = Math.min(1, Math.sqrt(q) - Math.sqrt(p)) * 255; d[t + 3] = 255; }
    return d;
  };
})(typeof window !== 'undefined' ? window : globalThis);
