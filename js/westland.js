/* Лукоречье: план города Ступеней. По нему расставлены дома чертежа mcity, и по нему же жители находят улицы, дворики, лестницы и скамьи. */
(root => {
  'use strict';
  const KS = root.KS, { lerp, clamp } = KS, TAU = 6.28318531, PI = Math.PI, S = Math.sin, K = Math.cos;
  // Город Ступеней: пять террас, каждая сдвинута к склону. И модель, и жители берут места отсюда: середины и радиусы ярусов, пол F, лестницы, дома, дворики, кадки и скамьи. a — куда смотрит дверь
  const CITY = (() => {
    const R = [19.4, 15.6, 12.2, 8.8, 5.4], Z = [0, -1.8, -3.6, -5.4, -7.2], H = 2.65, F = i => 0.05 + H * i, N = 32, RUN = 0.118, GAP = 2.59, foot = i => Z[i + 1] + R[i + 1] + N * RUN, homes = [], yards = [], trees = [], seats = []; let n = 0; const rnd = () => KS.hash01(++n * 131, 77);
    // сколько места от стены верхней террасы до края своей, если смотреть под углом a от середины верхней; street — где середина улицы, угол от середины своей террасы
    const wide = (i, a) => { const e = Z[i + 1] - Z[i], B = K(a) * e; return Math.sqrt(B * B - e * e + R[i] * R[i]) - B - R[i + 1]; }, street = (i, a) => { const w = i < 4 ? wide(i, a) - 2.05 : 1.6, l = R[i] - lerp(0.62, 0.3 + w / 2, clamp((Math.abs(S(a)) * R[i] - 2.9) / 1.6, 0, 1)); return [S(a) * l, Z[i] + K(a) * l]; };
    for (let i = 0; i < 4; i++) { const far = []; for (const s of [1, -1]) { let a = 0, was = 0; for (let j = 0; j < 40; j++) {
      const q = 0.62 + 0.2 * rnd(), l = R[i + 1] + 0.14 + q, yard = j % 6 === 3 || i > 1 && j === 1; a = j ? a + (was + (yard ? 0.75 : q) + 0.14) / l : Math.asin((2.86 + q) / l); was = yard ? 0.75 : q; if (wide(i, a) < 2 * q + 1.45) break; const A = a * s, o = { i, a: A, x: S(A) * l, z: Z[i + 1] + K(A) * l, y: F(i), r: rnd() };
      if (yard) { yards.push({ ...o, line: j % 4 === 3 || i > 1 }); if (!yards[yards.length - 1].line) trees.push(o); continue; } const tall = rnd() < 0.17 && j > 0; homes.push({ ...o, q, h: tall ? 1.9 + 0.4 * rnd() : 0.95 + 0.6 * rnd(), tall, c: Math.floor(rnd() * 3), sun: rnd() < 0.3 ? 1 + Math.floor(rnd() * 3) : 0, jar: rnd() < 0.3 ? 1 + Math.floor(rnd() * 2) : 0, pipe: j === 4 && (i + (s > 0 ? 1 : 0)) % 2 === 0 });
    } far.push(a * s); }
      // вдоль парапета: кадка, скамья, кадка
      for (const s of [1, -1]) for (const [k, u] of [5.2, 7, 8.8, 12.4].entries()) { const l = R[i] - 0.3, a = s * u / l; if (Math.abs(u / l) > 1.35 || i > 2 && k > 1) continue; if (k === 1) { const q = l - 0.17; seats.push({ i, a: a + PI, x: S(a) * q, z: Z[i] + K(a) * q, y: F(i) }); } else { const q = l - 0.24; trees.push({ i, a, x: S(a) * q, z: Z[i] + K(a) * q, y: F(i), r: rnd() }); } } }
    return { R, Z, H, F, N, RUN, GAP, foot, homes, yards, trees, seats, street, wide, X: 1.87 };
  })();
  KS.Library.SETS.TOWERS.mcity.plan = CITY; KS.Westland = { CITY };
})(typeof window !== 'undefined' ? window : globalThis);
