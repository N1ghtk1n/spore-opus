// Звук целиком синтезируется: тихий аккорд уровня, гул двигателей, вода и короткие сигналы.
(function () {
  'use strict';
  let ac, master, tone, hum, humTone, voices = [], muted = false, now = 'planet', bub = 2;
  const CH = { galaxy: [55, 82.4, 164.8, 246.9], system: [65.4, 98, 196, 293.7], planet: [73.4, 110, 220, 329.6], sea: [49, 73.4, 146.8, 185] };
  function start() {
    if (ac) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC(); master = ac.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ac.destination);
    tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = now === 'sea' ? 230 : 520; tone.connect(master);
    voices = CH[now].map((hz, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain();
      o.type = i ? 'triangle' : 'sine'; o.frequency.value = hz; g.gain.value = 0.05 / (1 + i * 0.6); l.frequency.value = 0.05 + i * 0.037; lg.gain.value = 0.022 / (1 + i * 0.6);
      l.connect(lg); lg.connect(g.gain); o.connect(g); g.connect(tone); o.start(); l.start(); return o;
    });
    // двигатели: шум через фильтр, громкость следует за тягой
    const s = noise(true); humTone = ac.createBiquadFilter(); humTone.type = 'bandpass'; humTone.Q.value = 0.8; humTone.frequency.value = 180; hum = ac.createGain(); hum.gain.value = 0; s.connect(humTone); humTone.connect(hum); hum.connect(master); s.start();
  }
  let grain; // две секунды шума на всё
  function noise(loop) { if (!grain) { grain = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = grain.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.96 + (Math.random() * 2 - 1) * 0.28; d[i] = b; } const n = 2000; for (let i = 0; i < n; i++) d[i] = d[i] * i / n + d[d.length - n + i] * (1 - i / n); } const s = ac.createBufferSource(); s.buffer = grain; s.loop = !!loop; if (loop) s.loopEnd = 2 - 2000 / ac.sampleRate; return s; }
  function level(n) { now = n; if (!ac) return; const t = ac.currentTime; voices.forEach((o, i) => o.frequency.setTargetAtTime(CH[n][i], t, n === 'sea' ? 0.5 : 1.2)); tone.frequency.setTargetAtTime(n === 'sea' ? 230 : 520, t, 0.25); }
  // каждый кадр: тяга 0..1; под водой гул глуше и слышны пузырьки
  function engine(v, sea, dt) {
    if (!ac || muted) return; const t = ac.currentTime; hum.gain.setTargetAtTime(v * (sea ? 0.2 : 0.11), t, 0.12); humTone.frequency.setTargetAtTime((sea ? 75 : 170) + v * (sea ? 70 : 330), t, 0.15);
    if (sea && (bub -= dt) < 0) { bub = 0.25 + Math.random() * (2.4 - v * 1.7); bubble(260 + Math.random() * 500, 0.03 + Math.random() * 0.035); }
  }
  function bubble(hz, vol) { const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(), l = 0.06 + Math.random() * 0.08; o.type = 'sine'; o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(hz * 2.1, t + l); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + l); o.connect(g); g.connect(master); o.start(t); o.stop(t + l + 0.02); }
  function splash() {
    if (!ac || muted) return; const t = ac.currentTime, s = noise(), f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(160, t + 1.1); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 1.3); s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + 1.4);
    for (let i = 0; i < 9; i++) setTimeout(() => !muted && bubble(220 + Math.random() * 700, 0.05), 150 + i * 90);
  }
  // упало что-то тяжёлое: v — громкость 0..1, m — вес: чем тяжелее, тем глуше
  let thudT = 0;
  function thud(v, m) { if (!ac || muted || v < 0.04) return; const t = ac.currentTime; if (t - thudT < 0.05) return; thudT = t; const s = noise(), f = ac.createBiquadFilter(), g = ac.createGain(), o = ac.createOscillator(), hz = 210 / (0.7 + Math.min(4, m)); f.type = 'lowpass'; f.frequency.setValueAtTime(400 + 1400 / (0.5 + m), t); f.frequency.exponentialRampToValueAtTime(90, t + 0.18); o.type = 'sine'; o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(hz * 0.45, t + 0.16); g.gain.setValueAtTime(0.55 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24); s.connect(f); f.connect(g); o.connect(g); g.connect(master); s.start(t); s.stop(t + 0.26); o.start(t); o.stop(t + 0.26); }
  // шлёпнулось в воду
  function plop(v) { if (!ac || muted || v < 0.04) return; const t = ac.currentTime, s = noise(), f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(240, t + 0.4); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.4 * v, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5); s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + 0.55); for (let i = 0; i < 4; i++) setTimeout(() => !muted && bubble(260 + Math.random() * 500, 0.04 * v), 90 + i * 70); }
  // далёкий грохот: v — громкость 0..1
  function boom(v) { if (!ac || muted) return; const t = ac.currentTime, s = noise(), f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(190, t); f.frequency.exponentialRampToValueAtTime(45, t + 1.8); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.9 * v, t + 0.06); g.gain.exponentialRampToValueAtTime(0.001, t + 1.9); s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + 1.95); }
  // счётчик радиации: v — насколько фонит, 0..1. Щелчки приходят вразнобой, как у настоящего
  function geiger(v, dt) {
    if (!ac || muted || v < 0.02) return; let n = Math.random() < (0.35 + 26 * v * v) * dt ? 1 : 0; if (n && v > 0.6 && Math.random() < 0.3) n = 2;
    for (let i = 0; i < n; i++) { const t = ac.currentTime + i * 0.018, o = ac.createOscillator(), g = ac.createGain(); o.type = 'square'; o.frequency.setValueAtTime(1500 + Math.random() * 900, t); o.frequency.exponentialRampToValueAtTime(500, t + 0.006); g.gain.setValueAtTime(0.045 + 0.03 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.011); o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.015); }
  }
  // Недовольный возглас того, кого задели: k — 1 буркнул, 2 вскрикнул, 3 охнул и упал; v — громкость, big — во сколько раз он крупнее обычного жителя, q — у каждого свой голос
  let cried = 0;
  function grunt(k, v, big, q) {
    if (!ac || muted || v < 0.02 || ac.currentTime < cried) return; const t = ac.currentTime, L = [0, 0.16, 0.26, 0.42][k], hz = Math.max(48, Math.min(520, (150 + (q % 90)) * Math.pow(big, -0.5))), o = ac.createOscillator(), out = ac.createGain(); cried = t + 0.22; o.type = 'sawtooth'; o.frequency.setValueAtTime(hz * (k === 2 ? 1.5 : 1.05), t); o.frequency.exponentialRampToValueAtTime(hz * (k === 3 ? 0.55 : k === 2 ? 1.15 : 0.8), t + L);
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime([0, 0.16, 0.3, 0.34][k] * v, t + 0.02); out.gain.exponentialRampToValueAtTime(0.001, t + L); const s = Math.pow(big, -0.25); /* два резонанса гортани: «м», «эй», «ох» */ for (const [f, g] of [[0], [[320, 1], [900, 0.3]], [[560, 1], [1750, 0.7]], [[480, 1], [860, 0.7]]][k]) { const b = ac.createBiquadFilter(), w = ac.createGain(); b.type = 'bandpass'; b.Q.value = 6; b.frequency.value = f * s; w.gain.value = g * 2.2; o.connect(b); b.connect(w); w.connect(out); } out.connect(master); o.start(t); o.stop(t + L + 0.05);
  }
  function blip(notes, len) {
    if (!ac || muted) return;
    notes.forEach((hz, i) => { const t = ac.currentTime + i * 0.07, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + (len || 0.25)); o.connect(g); g.connect(master); o.start(t); o.stop(t + (len || 0.25) + 0.05); });
  }
  window.KS.A = { start, level, blip, engine, splash, boom, thud, plop, geiger, grunt, toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; } };
})();
