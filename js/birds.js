// Летающая живность. У каждой планеты свой набор: строение тела, крылья, клюв, хвост и манера полёта берутся из seed'а.
(function (root) {
  'use strict';
  const KS = root.KS, { V, Rng, hash, hash01, hsl, lerp } = KS, Z = [0, 0, 1], TAU = 6.28318531, DARK = [0.03, 0.03, 0.035];

  // Крыло от корня до кончика. o: span размах, chord ширина, tip сужение, sweep скос назад, fwd вынос локтя вперёд, notch вырезы кромки, fingers маховые перья
  function wings(K, b, o, col, mark) {
    K.sides(b, s => K.put(b, K.flat(s), [0.02 * s, o.y === undefined ? 0.025 : o.y, o.z || 0], q => {
      const N = o.notch ? 10 : 6, S = []; let zt = 0, ct = 0;
      for (let i = 0; i <= N; i++) { const k = i / N, c = o.chord * lerp(1, o.tip, k * k * (o.round ? k : 1)) * (o.round && i === N ? 0.45 : 1), z = o.fwd * Math.sin(k * 2.4) - o.sweep * k * k, n = o.notch ? o.notch * o.chord * Math.abs(Math.sin(k * Math.PI * 3)) : 0; S.push([o.span * k, z + c * 0.42, z - c * 0.58 + n, lerp(0.02, 0.003, k)]); zt = z; ct = c; }
      q.fin(S, { col, glow: o.glow || 0 });
      q.fin(S.slice(-3).map(p => [p[0] + 0.004, p[1] + 0.004, lerp(p[1], p[2], 0.8), p[3] + 0.003]), { col: mark, glow: o.glow || 0 });
      if (o.notch) for (let j = 1; j <= 3; j++) { const e = S[Math.round(j * N / 3)]; q.tube([[0, S[2][0], S[2][1] - 0.02], [0, lerp(S[2][0], e[0], 0.6), lerp(S[2][1], e[2], 0.45)], [0, e[0], e[2]]], [0.016, 0.011, 0.003], { col: mark, seg: 4 }); }
      for (let j = 0; j < (o.fingers || 0); j++) { const f = j / (o.fingers - 1), a = lerp(-0.12, 0.95, f), l = o.span * lerp(0.3, 0.2, f), y0 = o.span * lerp(0.98, 0.84, f), z0 = zt + ct * lerp(0.3, -0.45, f), w = o.chord * 0.09; q.fin([[y0 - 0.03, z0 + w, z0 - w, 0.006], [y0 + Math.cos(a) * l * 0.6, z0 + w - Math.sin(a) * l * 0.6, z0 - w - Math.sin(a) * l * 0.6, 0.005], [y0 + Math.cos(a) * l, z0 - Math.sin(a) * l, z0 - w - Math.sin(a) * l, 0.001]], { col: mark }); }
    }));
  }
  function tail(K, b, d, z, col, mark) {
    const l = d.tl, w = d.tw, F = f => K.put(b, K.flat(1), [0, 0, 0], f);
    if (d.tail === 'fan') F(q => q.fin([[-w, z - l * 0.75, z - l * 0.95, 0.002], [-w * 0.5, z - l * 0.3, z - l * 1.05, 0.006], [0, z + 0.04, z - l * 1.1, 0.012], [w * 0.5, z - l * 0.3, z - l * 1.05, 0.006], [w, z - l * 0.75, z - l * 0.95, 0.002]], { col: mark }));
    else if (d.tail === 'fork') F(q => q.fin([[-w, z - l, z - l * 1.08, 0.001], [-w * 0.45, z - l * 0.38, z - l * 0.66, 0.006], [0, z + 0.04, z - l * 0.3, 0.012], [w * 0.45, z - l * 0.38, z - l * 0.66, 0.006], [w, z - l, z - l * 1.08, 0.001]], { col: mark }));
    else if (d.tail === 'wedge') F(q => q.fin([[-w * 0.5, z - l * 0.2, z - l * 0.5, 0.004], [0, z + 0.04, z - l * 1.3, 0.012], [w * 0.5, z - l * 0.2, z - l * 0.5, 0.004]], { col: mark }));
    else if (d.tail === 'ribbon') for (let i = 0; i < d.tn; i++) { const x = (i - (d.tn - 1) / 2) * 0.07, P = []; for (let k = 0; k <= 7; k++) P.push([x * (1 + k * 0.5), Math.sin(k * 0.9 + i) * 0.045 * k / 3, z + 0.04 - l * k / 7]); b.tube(P, [0.02, 0.018, 0.016, 0.014, 0.013, 0.012, 0.01, 0.006], { col, seg: 4 }); b.lathe([[0, -0.1], [0.055, 0], [0.04, 0.06], [0, 0.09]], { at: P[7], dir: Z, scale: [0.25, 1, 1], col: mark, glow: 0.4, seg: 7 }); }
    else { b.tube([[0, 0, z + 0.05], [0, 0.015, z - l * 0.4], [0, 0, z - l * 0.75], [0, -0.01, z - l]], [0.04, 0.026, 0.014, 0.006], { col, seg: 6 }); F(q => q.fin([[-w * 0.6, z - l * 1.02, z - l * 1.1, 0.002], [0, z - l * 0.85, z - l * 1.22, 0.01], [w * 0.6, z - l * 1.02, z - l * 1.1, 0.002]], { col: mark })); }
  }
  function head(K, b, d, H, c) {
    const h = d.head; b.ball(h, { at: H, scale: [1, 1, 1], col: d.hood ? c[1] : c[0], seg: 9, st: 6 }); K.eyes(b, h * 0.72, H[1] + h * 0.25, H[2] + h * 0.45, h * d.eye);
    const z = H[2] + h * 0.75, y = H[1] - h * 0.1, l = d.bl, col = d.bcol; // клюв: крюк, шило, ложка или совсем короткий
    if (d.beak === 'hook') b.tube([[0, y, z], [0, y + 0.012, z + l * 0.6], [0, y - 0.01, z + l], [0, y - l * 0.45, z + l * 1.02]], [h * 0.5, h * 0.38, h * 0.2, 0.002], { col, seg: 6 });
    else if (d.beak === 'spoon') { b.tube([[0, y, z], [0, y - 0.01, z + l * 0.6], [0, y - 0.02, z + l]], [h * 0.35, h * 0.2, h * 0.22], { col, seg: 6 }); b.ball(h * 0.6, { at: [0, y - 0.02, z + l], scale: [1, 0.3, 1.2], col, seg: 8, st: 4 }); }
    else if (d.beak === 'big') { b.lathe([[h * 0.75, 0], [h * 0.8, l * 0.35], [h * 0.45, l * 0.8], [0, l]], { at: [0, y, z - h * 0.2], dir: [0, -0.16, 1], scale: [0.6, 1, 1], col, seg: 8 }); b.lathe([[h * 0.5, l * 0.72], [0, l * 1.02]], { at: [0, y, z - h * 0.2], dir: [0, -0.16, 1], scale: [0.62, 1, 1], col: DARK, seg: 8 }); }
    else b.lathe([[h * 0.42, 0], [h * 0.2, l * 0.5], [0, l]], { at: [0, y, z - h * 0.1], dir: [0, d.bend, 1], col, seg: 6 });
    if (d.crest === 'fan') for (let i = 0; i < 4; i++) { const a = 0.35 + i * 0.38; b.lathe([[0.008, 0], [0.026, h * 1.3], [0, h * 2.1]], { at: [0, H[1] + h * 0.6, H[2]], dir: [0, Math.sin(a) + 0.3, -Math.cos(a)], scale: [0.4, 1, 1], col: c[2], seg: 5 }); }
    else if (d.crest === 'horn') b.tube([[0, H[1] + h * 0.5, H[2]], [0, H[1] + h * 1.1, H[2] - h * 1.2], [0, H[1] + h * 1.2, H[2] - h * 3]], [h * 0.45, h * 0.3, 0.003], { col: c[2], seg: 6 });
    else if (d.crest === 'ears') K.sides(b, s => b.lathe([[0.01, 0], [h * 0.45, h * 0.7], [0, h * 1.9]], { at: [h * 0.55 * s, H[1] + h * 0.5, H[2] - h * 0.2], dir: [0.5 * s, 1, -0.35], scale: [1, 1, 0.4], col: c[1], seg: 6 }));
  }
  function bird(K, b, c, d) {
    const L = d.len, G = d.girth, from = b.p.length / 3; K.body(b, [[0, -0.5 * L], [G * 0.35, -0.4 * L], [G * 0.85, -0.14 * L], [G, 0.08 * L], [G * 0.75, 0.3 * L], [G * 0.35, 0.45 * L], [0, 0.5 * L]], 0.95, 1, c[0], { seg: 10 }); K.paint(b, from, c[0], d.belly, c[1], d.pat);
    const H = [0, d.up, 0.4 * L + d.neck]; if (d.neck > 0.12) b.tube([[0, 0, 0.32 * L], [0, d.up * 0.15 - d.dip, 0.4 * L + d.neck * 0.45], H], [G * 0.55, G * 0.32, d.head * 0.6], { col: d.hood ? c[1] : c[0], seg: 7 });
    head(K, b, d, H, c); wings(K, b, { ...d.wing, z: d.wing.z + 0.04 * L }, d.wcol === 1 ? c[1] : c[0], d.wcol === 1 ? c[0] : c[1]); if (d.wing2) wings(K, b, { ...d.wing2, z: d.wing2.z - 0.2 * L }, c[1], c[2]);
    tail(K, b, d, -0.42 * L, c[0], d.wcol === 2 ? c[2] : c[1]); if (d.legs) K.sides(b, s => b.tube([[0.03 * s, -G * 0.6, -0.2 * L], [0.03 * s, -G * 0.55, -0.5 * L], [0.03 * s, -G * 0.4, -0.5 * L - d.legs]], [0.016, 0.009, 0.007], { col: d.bcol, seg: 4 }));
  }
  function ray(K, b, c, d) { // парящий скат: тело и есть крыло
    const from = b.p.length / 3; K.body(b, [[0, -0.36], [0.07, -0.28], [d.girth, 0], [d.girth * 0.8, 0.24], [0, 0.4]], 0.5, 1, c[0], { seg: 10 }); wings(K, b, d.wing, c[0], c[1]); K.paint(b, from, c[0], d.belly, c[2], d.pat);
    for (let i = 0; i < d.tn; i++) { const x = (i - (d.tn - 1) / 2) * 0.09; b.tube([[x, 0, -0.26], [x * 1.4, 0.03, -0.26 - d.tl * 0.5], [x * 1.8, 0, -0.26 - d.tl]], [0.022, 0.012, 0.002], { col: c[1], seg: 4 }); }
    K.sides(b, s => { b.tube([[0.06 * s, 0, 0.3], [0.09 * s, -0.01, 0.4], [0.07 * s, -0.02, 0.48]], [0.03, 0.022, 0.006], { col: c[1], seg: 5 }); for (let i = 0; i < d.lamps; i++) b.ball(0.02, { at: [(0.16 + i * 0.13) * s, 0.03, 0.02 - i * 0.05], col: c[2], glow: 1.6, seg: 5, st: 3 }); }); K.eyes(b, 0.08, 0.05, 0.27, 0.024);
  }
  function moth(K, b, c, d) { // бабочка: верхняя и нижняя пара крыльев своей выкройки, иногда с хвостиками
    b.tube([[0, 0, 0.3], [0, 0.01, 0.12], [0, 0, -0.1], [0, -0.02, -0.42]], [0.03, d.fat, d.fat * 0.8, 0.012], { col: DARK, seg: 6 }); b.ball(0.05, { at: [0, 0.01, 0.33], col: DARK, seg: 7, st: 4 }); K.sides(b, s => { b.tube([[0.02 * s, 0.03, 0.36], [0.08 * s, 0.09, 0.5], [0.16 * s, 0.1, 0.58]], [0.007, 0.006, 0.012], { col: c[2], seg: 3 }); });
    K.sides(b, s => K.put(b, K.flat(s), [0, 0.02, 0], q => { const [a, t, l, g] = d.cut; q.fin([[0.02, 0.2, 0, 0.01], [0.32 * a, 0.42 * t, 0.02, 0.006], [0.6 * a, 0.55 * t, 0.08, 0.005], [0.78 * a, 0.5 * t, 0.2 * t, 0.002]], { col: c[2], glow: g }); q.fin([[0.5 * a, 0.5 * t, 0.12, 0.008], [0.8 * a, 0.52 * t, 0.2 * t, 0.003]], { col: DARK }); q.fin([[0.02, 0.02, -0.2, 0.01], [0.3, 0.03, -0.4 * l, 0.006], [0.5, -0.15, -0.44 * l, 0.002]], { col: c[1], glow: g }); if (d.tails) q.fin([[0.26, -0.34 * l, -0.42 * l, 0.004], [0.34, -0.7 * l, -0.8 * l, 0.004], [0.4, -0.95 * l, -1.05 * l, 0.001]], { col: c[1], glow: g }); }));
  }
  function dragonfly(K, b, c, d) {
    const n = 7; for (let i = 0; i < n; i++) b.lathe([[0.02, -0.06], [0.036 - i * 0.002, 0], [0.02, 0.06]], { at: [0, 0, 0.02 - i * 0.1 * d.long], dir: Z, col: i % 2 ? c[1] : c[0], glow: i === n - 1 ? 1.2 : 0, seg: 6 }); b.ball(0.085, { at: [0, 0.01, 0.16], scale: [0.8, 0.9, 1.2], col: c[0], seg: 8, st: 5 }); b.ball(0.06, { at: [0, 0.01, 0.29], col: c[0], seg: 7, st: 4 }); K.sides(b, s => b.ball(0.05, { at: [0.045 * s, 0.03, 0.31], col: c[2], glow: 0.3, seg: 7, st: 4 }));
    for (const [z, sw, l] of [[0.16, -0.12, 1], [0.05, 0.14, d.back]]) wings(K, b, { span: 0.72 * l, chord: d.chord, tip: 0.6, sweep: sw, fwd: 0, z, y: 0.05, round: true, glow: 0.2 }, V.lerp(c[2], [1, 1, 1], 0.55), c[1]);
  }
  function beetle(K, b, c, d) {
    const from = b.p.length / 3; b.ball(0.2, { at: [0, 0, 0], scale: [1, 0.85, 1.3], col: DARK, seg: 10, st: 6 }); b.ball(0.11, { at: [0, 0, 0.28], col: c[0], seg: 8, st: 5 }); K.sides(b, s => b.ball(0.2, { at: [0.13 * s, 0.17, -0.02], scale: [0.5, 0.75, 1.35], col: c[0], seg: 9, st: 5 })); if (d.spots) K.paint(b, from, c[0], DARK, c[1], 2);
    wings(K, b, { span: 0.62, chord: 0.24, tip: 0.8, sweep: 0.12, fwd: 0, round: true, y: 0.08, glow: 0.2 }, V.lerp(c[2], [1, 1, 1], 0.5), c[2]); b.ball(0.1, { at: [0, -0.04, -0.27], col: c[2], glow: d.lamp, seg: 8, st: 5 }); if (d.horn) b.tube([[0, 0.05, 0.36], [0, 0.12, 0.48], [0, 0.24, 0.52]], [0.035, 0.025, 0.004], { col: c[1], seg: 5 }); K.sides(b, s => b.tube([[0.04 * s, 0.05, 0.36], [0.1 * s, 0.1, 0.47], [0.17 * s, 0.09, 0.52]], [0.01, 0.008, 0.012], { col: c[1], seg: 3 }));
  }
  const BEAK = [[0.85, 0.5, 0.08], [0.75, 0.2, 0.1], [0.08, 0.08, 0.09], [0.85, 0.75, 0.55], [0.3, 0.45, 0.5]], base = (r, o) => ({ len: 0.8, girth: 0.1, neck: 0.08, up: 0.03, dip: 0, head: 0.07, eye: 0.3, beak: 'pin', bl: 0.12, bend: -0.05, bcol: r.pick(BEAK), crest: r.pick(['', '', 'fan', 'horn', 'ears']), pat: r.int(5), hood: r.next() < 0.4, wcol: r.int(3), tail: r.pick(['fan', 'fork', 'wedge']), tl: 0.22, tw: 0.15, tn: 2, legs: 0, belly: V.lerp([0.85, 0.82, 0.75], [0.35, 0.33, 0.36], r.next() < 0.3 ? 1 : 0), ...o });
  // Строения тела. Каждое выдаёт повадку и размеры; mode — как машет (см. ocean.js)
  const PLANS = [
    ['певун', r => ({ n: 12 + r.int(6), size: r.range(0.3, 0.42), v: r.range(2, 2.7), lvl: [2.5, 8], amp: 0.8, hz: r.range(11, 14), spread: 4, make: bird, d: base(r, { len: 0.72, girth: r.range(0.14, 0.2), neck: 0.02, up: 0.09, head: r.range(0.11, 0.14), beak: r.pick(['pin', 'big']), bl: r.range(0.09, 0.24), tl: r.range(0.2, 0.5), wing: { span: r.range(0.5, 0.68), chord: r.range(0.3, 0.38), tip: 0.55, sweep: 0.12, fwd: 0.06, z: 0.02, round: true } }) })],
    ['парильщик', r => ({ n: 2, size: r.range(1, 1.45), v: r.range(1.5, 2), lvl: [10, 19], amp: 0.22, hz: r.range(1.6, 2.4), spread: 7, make: bird, d: base(r, { girth: 0.12, neck: 0.05, head: 0.085, beak: 'hook', bl: r.range(0.09, 0.14), tail: r.pick(['fan', 'wedge']), tl: r.range(0.26, 0.38), tw: r.range(0.18, 0.28), wing: { span: r.range(0.95, 1.2), chord: r.range(0.32, 0.42), tip: 0.7, sweep: r.range(0, 0.15), fwd: 0.12, z: 0, fingers: 4 + r.int(3) } }) })],
    ['цаплекрыл', r => ({ n: 7, size: r.range(0.75, 1.1), v: r.range(1.7, 2.3), lvl: [8, 15], amp: 0.5, hz: r.range(3.4, 4.6), spread: 6, make: bird, d: base(r, { len: 0.7, girth: 0.1, neck: r.range(0.36, 0.6), up: r.range(-0.02, 0.16), dip: r.range(0, 0.12), head: 0.055, beak: r.pick(['pin', 'pin', 'spoon', 'hook']), bl: r.range(0.18, 0.34), tl: 0.14, tw: 0.09, legs: r.range(0.3, 0.55), wing: { span: r.range(0.85, 1.1), chord: 0.28, tip: 0.6, sweep: 0.08, fwd: 0.12, z: -0.02, fingers: 4 } }) })],
    ['стриж', r => ({ n: 11, size: r.range(0.42, 0.6), v: r.range(3.2, 4.2), lvl: [4, 14], amp: 0.6, hz: r.range(7, 10), spread: 6, make: bird, d: base(r, { len: 0.75, girth: 0.085, head: 0.075, bl: 0.07, tail: r.pick(['fork', 'ribbon']), tl: r.range(0.3, 0.55), tw: 0.17, wing: { span: r.range(0.85, 1.05), chord: 0.2, tip: 0.12, sweep: r.range(0.45, 0.7), fwd: 0.16, z: 0.08 } }) })],
    ['перепончатник', r => ({ n: 6, size: r.range(0.6, 1.15), v: r.range(1.8, 2.5), lvl: [5, 13], amp: 0.7, hz: r.range(3.5, 6), spread: 5, make: bird, d: base(r, { len: 0.6, girth: 0.1, neck: r.range(0.05, 0.3), head: 0.08, up: 0.06, beak: r.pick(['big', 'pin', 'hook']), bl: r.range(0.08, 0.36), crest: r.pick(['ears', 'horn', 'horn']), tail: 'spade', tl: r.range(0.25, 0.7), tw: 0.14, wing: { span: r.range(0.9, 1.1), chord: r.range(0.45, 0.6), tip: 0.3, sweep: 0.25, fwd: 0.2, z: 0.04, notch: r.range(0.28, 0.45) } }) })],
    ['лентохвост', r => ({ n: 4, size: r.range(0.55, 0.85), v: r.range(1.2, 1.7), lvl: [3, 9], amp: 0.65, hz: r.range(4.5, 6.5), spread: 4.5, make: bird, d: base(r, { len: 0.66, girth: 0.12, neck: 0.12, up: 0.12, head: 0.08, crest: r.pick(['fan', 'fan', 'horn']), beak: r.pick(['pin', 'big', 'hook']), bl: r.range(0.1, 0.2), tail: 'ribbon', tl: r.range(0.9, 1.6), tn: 2 + r.int(3), wing: { span: r.range(0.62, 0.8), chord: 0.36, tip: 0.6, sweep: 0.12, fwd: 0.08, z: 0, round: true } }) })],
    ['четверокрыл', r => ({ n: 5, size: r.range(0.7, 1.05), v: r.range(1.8, 2.6), lvl: [5, 13], amp: 0.6, hz: r.range(4.5, 7), spread: 5, make: bird, d: base(r, { len: 1, girth: 0.09, neck: r.range(0.08, 0.3), up: 0.05, tail: r.pick(['spade', 'fork', 'ribbon']), tl: r.range(0.3, 0.7), bl: 0.13, wing: { span: r.range(0.75, 0.95), chord: 0.26, tip: 0.35, sweep: 0.1, fwd: 0.16, z: 0.14 }, wing2: { span: r.range(0.5, 0.7), chord: 0.24, tip: 0.3, sweep: 0.3, fwd: 0, z: 0 } }) })],
    ['небесный скат', r => ({ mode: 1, n: 3, size: r.range(1.3, 2.1), v: r.range(1, 1.4), lvl: [8, 17], amp: 0.42, hz: r.range(1.5, 2.2), spread: 7, make: ray, d: { girth: r.range(0.14, 0.2), belly: [0.8, 0.8, 0.78], pat: r.int(4), tl: r.range(0.5, 1.1), tn: 1 + r.int(3), lamps: 1 + r.int(4), wing: { span: r.range(0.75, 1), chord: r.range(0.55, 0.75), tip: 0.12, sweep: r.range(0.1, 0.4), fwd: r.range(0, 0.12), z: 0, y: 0 } } })]
  ];
  const BUGS = [
    ['листокрылка', r => ({ n: 7, size: r.range(0.14, 0.22), v: 0.5, lvl: [0.35, 1.4], amp: 1.1, hz: r.range(11, 16), spread: 2.6, make: moth, d: { fat: r.range(0.035, 0.07), tails: r.next() < 0.45, cut: [r.range(0.8, 1.25), r.range(0.7, 1.25), r.range(0.75, 1.35), r.range(0.1, 0.45)] } })],
    ['стрекотун', r => ({ n: 6, size: r.range(0.18, 0.28), v: 1.1, lvl: [0.5, 1.8], amp: 0.5, hz: 26, spread: 3, make: dragonfly, d: { long: r.range(0.8, 1.35), back: r.range(0.7, 1.1), chord: r.range(0.11, 0.18) } })],
    ['жужелень', r => ({ n: 6, size: r.range(0.13, 0.2), v: 0.7, lvl: [0.4, 1.5], amp: 0.6, hz: 28, spread: 2.4, make: beetle, d: { spots: r.next() < 0.6, horn: r.next() < 0.5, lamp: r.range(0.4, 2) } })]
  ];
  // Парящие медузы — редкость: только в пышных мирах, где никто не живёт, и то не во всех
  const DRIFT = [
    ['небесный парус', r => ({ mode: 2, n: 4, size: r.range(1.1, 1.7), v: 0.35, lvl: [5, 11], amp: 0.12, hz: 1.2, spread: 6, make: (K, b, c) => KS.O.FISH[5].make(b, c), d: {} })],
    ['пузырник', r => ({ mode: 2, n: 5, size: r.range(0.7, 1.2), v: 0.25, lvl: [3, 9], amp: 0.06, hz: 0.9, spread: 6, make: (K, b, c, d) => { b.ball(0.4, { at: [0, 0.35, 0], scale: [1, d.tall, 1], col: c[2], glow: 0.25, seg: 14, st: 9 }); for (let i = 0; i < d.ribs; i++) { const a = i / d.ribs * TAU, P = []; for (let k = 0; k <= 6; k++) { const e = -1.3 + k * 0.43; P.push([Math.cos(a) * Math.cos(e) * 0.405, 0.35 + Math.sin(e) * 0.405 * d.tall, Math.sin(a) * Math.cos(e) * 0.405]); } b.tube(P, P.map(() => 0.014), { col: c[1], glow: 0.5, seg: 3 }); } b.lathe([[0.02, -0.16], [0.13, -0.08], [0.1, 0.02]], { col: c[0], seg: 8 }); for (let i = 0; i < 5; i++) { const a = i * 1.257; b.tube([[Math.cos(a) * 0.08, -0.1, Math.sin(a) * 0.08], [Math.cos(a) * 0.14, -0.4, Math.sin(a) * 0.14], [Math.cos(a) * 0.08, -0.7, Math.sin(a) * 0.08]], [0.016, 0.012, 0.003], { col: c[0], seg: 3 }); } }, d: { tall: r.range(0.75, 1.3), ribs: 5 + r.int(5) } })]
  ];
  // Кто летает на планете. folk — есть народ: над его домами медуз не бывает
  function flock(seed, life, folk) {
    if (life < 1) return []; const r = new Rng(hash(seed, 31)), deal = (a, n) => { a = a.slice(); const o = []; while (o.length < n && a.length) o.push(a.splice(r.int(a.length), 1)[0]); return o; };
    const list = [...deal(PLANS, life + 1), ...deal(BUGS, life > 2 ? 2 : 1), ...(!folk && life > 1 && hash01(seed, 32) < 0.3 ? deal(DRIFT, 1) : [])];
    return list.map(([name, f], i) => { const h = new Rng(hash(seed, 700 + i)), a = h.next(), e = h.range(0.12, 0.5), muted = h.next() < 0.45, q = f(h), s = { name, mode: 3, life: 1, ...q, col: [hsl(a, muted ? h.range(0.08, 0.3) : h.range(0.5, 0.85), h.range(0.25, 0.62)), hsl(a + e, muted ? 0.4 : 0.8, h.range(0.3, 0.62)), hsl(a + e * 1.6 + 0.2, 0.85, 0.62)], seed: h.int(1e9) }; s.make = (b, c) => q.make(KS.O.kit, b, c, q.d); return s; });
  }
  KS.Birds = { PLANS, BUGS, DRIFT, flock };
})(typeof window === 'undefined' ? globalThis : window);
