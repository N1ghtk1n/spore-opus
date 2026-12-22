// След корабля: светящиеся ленты за дюзами, тонкие нити с концов крыльев и пузырьки под водой.
(function () {
  'use strict';
  const KS = window.KS, { V, G, clamp, lerp } = KS, S = KS.S;
  const LONG = 26, MAX = 640, BUB = 260; // длина следа в размерах корабля, запас отрезков и пузырьков

  // Отрезок ленты: два конца, у каждого вектор вбок и яркость. Лента всегда повёрнута к камере.
  S.trail = [`attribute float aV; attribute vec4 iA,iB,iS,iE,iC; uniform mat4 uVP; varying vec3 vQ; varying vec4 vC;
void main(){ float k=floor(aV*.5),s=mod(aV,2.)*2.-1.; vec4 a=mix(iA,iB,k),b=mix(iS,iE,k); vQ=vec3(s,b.w,a.w); vC=iC; gl_Position=uVP*vec4(a.xyz+b.xyz*s,1); }`,
    `varying vec3 vQ; varying vec4 vC; uniform float uTime; void main(){ float v=vQ.x*vQ.x,h=(1.-v)*(1.-v),core=exp(-v*16.)*vC.w; float f=.9+.1*sin(vQ.y*5.-uTime*38.); gl_FragColor=vec4((vC.rgb*h*.6+mix(vC.rgb,vec3(1.),.75)*core*vQ.z)*vQ.z*f,min(h*vQ.z*(.06+.69*min(vC.w,1.)),1.)); }`];
  S.bubble = [`attribute float aV; attribute vec4 iA; attribute vec4 iC; uniform mat4 uVP; uniform vec3 uRight,uUp; varying vec2 vQ; varying vec4 vC; void main(){ vQ=vec2(mod(aV,2.),floor(aV*.5))*2.-1.; vC=iC; gl_Position=uVP*vec4(iA.xyz+(uRight*vQ.x+uUp*vQ.y)*iA.w,1); }`,
    `varying vec2 vQ; varying vec4 vC; void main(){ float r=length(vQ); if(r>1.) discard; float rim=smoothstep(.55,.92,r)*(1.-smoothstep(.92,1.,r)),sp=1.-smoothstep(.0,.3,length(vQ-vec2(-.35,.4))); gl_FragColor=vec4(vC.rgb*(rim*.75+sp*.9+.07)*vC.a,0.); }`];

  let strip, dots; const buf = [0, 1, 2, 3, 4].map(() => new Float32Array(MAX * 4)), bb = [new Float32Array(BUB * 4), new Float32Array(BUB * 4)];
  const quad = inst => G.mesh([['aV', 1, new Float32Array([0, 1, 2, 3])]], new Uint16Array([0, 1, 2, 2, 1, 3]), { inst });
  const ION = [0.1, 0.62, 1], FIRE = [1, 0.42, 0.12], AIR = [0.42, 0.62, 0.75];

  // Помнит, где побывали дюзы за последнюю секунду. Координаты — того уровня, где сейчас корабль.
  class Wake {
    constructor() { this.key = ''; this.pts = []; }
    // jets: [{p, d, r, ion}] — дюзы в координатах уровня; tips — концы крыльев; size — размер корабля, power — тяга 0..1
    draw(cam, key, jets, tips, size, power, t, sea) {
      if (key !== this.key) { this.key = key; this.pts = []; }
      if (!strip) strip = quad(['iA', 'iB', 'iS', 'iE', 'iC'].map(n => [n, 4, MAX]));
      const P = this.pts, life = sea ? 0.35 : 1.15, now = { t, a: power, p: [...jets.map(j => j.p), ...tips] }, last = P[0];
      if (last && (V.dist(last.p[0] || tips[0] || [0, 0, 0], now.p[0] || [0, 0, 0]) > size * 60 || last.p.length !== now.p.length)) P.length = 0;
      while (P.length && t - P[P.length - 1].t > life) P.pop();
      let n = 0;
      const put = (a, b, sa, sb, ua, ub, aa, ab, c, core) => { if (n >= MAX) return; const k = n++ * 4; buf[0].set([a[0], a[1], a[2], aa], k); buf[1].set([b[0], b[1], b[2], ab], k); buf[2].set([sa[0], sa[1], sa[2], ua], k); buf[3].set([sb[0], sb[1], sb[2], ub], k); buf[4].set([c[0], c[1], c[2], core], k); };
      const side = (p, d, w) => { const s = V.cross(d, V.sub(cam.eye, p)), l = V.len(s); return l < 1e-9 ? [0, 0, 0] : V.mul(s, w / l); };
      now.p.forEach((head, i) => {
        const jet = jets[i], w0 = (jet ? jet.r * 0.95 : 0.018) * size, col = jet ? (jet.ion ? ION : FIRE) : AIR, gain = jet ? 1 : 0.5;
        if (jet && power > 0.02) { // факел у самой дюзы
          const L = jet.r * size * (sea ? 1.6 : 2 + 6 * power) * (1 + 0.07 * Math.sin(t * 47 + i * 2)), e = V.mad(jet.p, jet.d, L), a = 0.35 + 0.65 * power; put(V.mad(jet.p, jet.d, -0.05 * size), e, side(jet.p, jet.d, w0 * 1.15), side(e, jet.d, w0 * 0.25), 0, L / size, a, 0, col, 1.4);
        }
        let a = head, len = 0, aa = now.a * gain, sa = null;
        for (const q of P) {
          const b = q.p[i], d = V.sub(a, b), l = V.len(d); if (l < size * 1e-3) continue; len += l / size; const age = (t - q.t) / life, f = Math.max(0, 1 - age) * Math.max(0, 1 - len / LONG), ab = q.a * f * f * gain, dir = V.mul(d, 1 / l), sb = side(b, dir, w0 * lerp(0.35, 1, f));
          put(a, b, sa || side(a, dir, w0), sb, len - l / size, len, aa, ab, col, jet ? 1 : 0); a = b; aa = ab; sa = sb; if (len > LONG) break;
        }
      });
      if (!last || t - last.t > 0.045 || V.dist(last.p[0] || now.p[0] || [0, 0, 0], now.p[0] || [0, 0, 0]) > size * 1.2) P.unshift(now);
      if (n) KS.R.add('trail', strip, { uVP: cam.vp, uTime: t % 900 }, 'pre', 't', n, buf.map(q => q.subarray(0, n * 4)));
    }
  }

  // Пузырьки: всплывают, покачиваясь, и лопаются у поверхности
  class Bubbles {
    constructor() { this.l = []; }
    emit(p, n, spread, vel, size) { for (let i = 0; i < n; i++) { if (this.l.length >= BUB) this.l.shift(); const r = [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]; this.l.push({ p: V.mad(p, r, spread), v: V.add(vel || [0, 0, 0], V.mul(r, 0.9)), s: size * (0.35 + Math.random() ** 2), a: 0, h: Math.random() * 6 }); } }
    // брызги: взлетают над водой и падают обратно
    splash(p, up, n) { for (let i = 0; i < n; i++) { const r = V.tangent([Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5], up), k = Math.random(); if (this.l.length >= BUB) this.l.shift(); this.l.push({ p: V.mad(p, r, 0.6 + k * 0.8), v: V.mad(V.mul(up, 2.5 + Math.random() * 4.5), r, 0.6 + k * 2.2), s: 0.05 + Math.random() ** 3 * 0.22, a: 0, h: 0, drop: true }); } }
    draw(cam, dt, seaR, t, light) {
      const L = this.l; if (!L.length) return; if (!dots) dots = quad([['iA', 4, BUB], ['iC', 4, BUB]]); let n = 0;
      for (const b of L) {
        b.a += dt; const u = V.norm(b.p), x = V.anyTangent(u); b.v = b.drop ? V.mad(b.v, u, -7 * dt) : V.lerp(b.v, V.mad(V.mul(u, 0.9 + b.s * 5), x, Math.sin(t * 4 + b.h) * 0.5), 1 - Math.exp(-dt * 2.4)); b.p = V.mad(b.p, b.v, dt);
        b.dead = b.a > 6 || (b.drop ? b.a > 0.2 && V.len(b.p) < seaR : V.len(b.p) > seaR - 0.05); if (b.dead) continue; const k = n++ * 4; bb[0].set([...b.p, b.s * Math.min(1, b.a * 6)], k); const f = Math.min(1, (6 - b.a)) * light; bb[1].set([0.6 * f, 0.9 * f, f, 0.8], k);
      }
      this.l = L.filter(b => !b.dead); if (n) KS.R.add('bubble', dots, { uVP: cam.vp, uRight: cam.right, uUp: cam.up }, 'add', 't', n, bb.map(q => q.subarray(0, n * 4)));
    }
  }
  KS.FX = { Wake, Bubbles, ION, FIRE };
})();
