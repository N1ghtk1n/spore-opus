// Прослойка над Three.js r160. Работает на первом WebGL: WebGL2 не нужен и не используется.
// Кадр — обычная THREE.Scene, которая каждый раз собирается заново из готовых объектов.
(function () {
  'use strict';
  const KS = window.KS, T = window.THREE;
  const mem = { gpu: 0, objects: 0 };
  const count = (n, sign) => { mem.gpu += n * sign; mem.objects += sign; };
  let renderer, serial = 0, floatType, floatFilter;

  function init(canvas) {
    if (!T) throw new Error('Не загрузился vendor/three.r160.min.js. Папка игры должна лежать целиком.');
    T.ColorManagement.enabled = false; // цвета считают сами шейдеры
    // сначала сами берём контекст: у Three.js сообщение об ошибке непонятное
    const o = { antialias: true, alpha: false, depth: true, stencil: true, powerPreference: 'high-performance' };
    let why = ''; canvas.addEventListener('webglcontextcreationerror', e => { why = e.statusMessage || why; });
    const gl = canvas.getContext('webgl', o) || canvas.getContext('experimental-webgl', o);
    if (!gl) throw new Error(window.WebGLRenderingContext
      ? 'Браузер умеет WebGL, но сейчас его отключил. Так бывает, если в нём сбоил процесс видеокарты: WebGL пропадает на всех сайтах до перезапуска. Закрой браузер полностью (на Mac — ⌘Q, просто закрыть окно мало) и открой снова. В Chrome можно ввести в адресной строке chrome://restart, вкладки вернутся. Если не помогло, включи в настройках браузера аппаратное ускорение.' + (why ? ' Ответ браузера: ' + why : '')
      : 'Этот браузер не поддерживает WebGL. Открой игру в свежем Chrome, Safari, Firefox или Edge.');
    const need = (ok, what) => { if (!ok) throw new Error('Видеокарта или браузер не умеют ' + what + '. Без этого игра не запустится.'); };
    need(gl.getExtension('ANGLE_instanced_arrays'), 'рисовать много копий сразу (ANGLE_instanced_arrays)');
    need(gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) >= 3, 'читать карту высот при построении рельефа (vertex textures)');
    need(gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS) >= KS.C.RULE.bones * 3 + 12, 'двигать такие большие скелеты (vertex uniforms)');
    renderer = G.renderer = new T.WebGL1Renderer({ canvas, context: gl });
    renderer.outputColorSpace = T.LinearSRGBColorSpace; renderer.toneMapping = T.NoToneMapping;
    renderer.sortObjects = false; // порядок задаёт игра: небо, земля, предметы, вода, воздух
    renderer.debug.onShaderError = (g, p, vs, fs) => { throw new Error('Шейдер: ' + [g.getProgramInfoLog(p), g.getShaderInfoLog(vs), g.getShaderInfoLog(fs)].filter(Boolean).join(' | ')); };
    pickFloat(gl);
    // 256x256 случайных чисел: основа всего шума. Ту же таблицу читает процессор (KS.gn).
    G.noise = new T.DataTexture(KS.NOISE, 256, 256, T.RGBAFormat, T.UnsignedByteType);
    G.noise.wrapS = G.noise.wrapT = T.RepeatWrapping; G.noise.minFilter = G.noise.magFilter = T.LinearFilter; G.noise.generateMipmaps = false; G.noise.needsUpdate = true;
    G.stones = new T.DataTexture(KS.stones(), 512, 512, T.RGBAFormat, T.UnsignedByteType); G.stones.wrapS = G.stones.wrapT = T.RepeatWrapping; G.stones.minFilter = G.stones.magFilter = T.LinearFilter; G.stones.generateMipmaps = false; G.stones.needsUpdate = true;
    G.camera = new T.PerspectiveCamera();
    // Общие заготовки: номер вершины вместо gl_VertexID, которого в WebGL1 нет
    const ids = n => Float32Array.from({ length: n }, (_, i) => i);
    G.tri = mesh([['aV', 1, ids(3)]]); G.quad = mesh([['aV', 1, ids(4)]], new Uint16Array([0, 1, 2, 2, 1, 3]));
    G.ring = mesh([['aV', 1, ids(193)]], null, { mode: 'line' });
  }

  // Высоты хранятся в текстуре с дробными числами: 16 бит, а если видеокарта не умеет в неё рисовать — 32 бита
  function pickFloat(gl) {
    const E = renderer.extensions;
    for (const [type, ext, lin] of [[T.HalfFloatType, ['OES_texture_half_float', 'EXT_color_buffer_half_float'], 'OES_texture_half_float_linear'], [T.FloatType, ['OES_texture_float', 'WEBGL_color_buffer_float'], 'OES_texture_float_linear']]) {
      ext.forEach(e => gl.getExtension(e)); if (!gl.getExtension(ext[0])) continue;
      const rt = new T.WebGLRenderTarget(4, 4, { type, depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
      renderer.setRenderTarget(rt); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; renderer.setRenderTarget(null); rt.dispose();
      if (ok) { floatType = type; floatFilter = E.has(lin) ? T.LinearFilter : T.NearestFilter; return; }
    }
    throw new Error('Видеокарта не умеет рисовать в текстуры с дробными числами. Без этого рельеф планет не построить.');
  }

  // --- программа: исходники + список её uniform-переменных с нулями по умолчанию
  const HEAD = 'precision highp float;precision highp int;precision highp sampler2D;precision highp samplerCube;\n';
  const SIZE = { vec2: 2, vec3: 3, vec4: 4, mat4: 16 };
  function program(vs, fs, name) {
    const u = {}; [vs, fs] = [vs, fs].map(x => x.replace(/\/\/.*$/gm, '')); // первый WebGL не принимает русские буквы даже в комментариях
    for (const src of [vs, fs]) for (const m of src.matchAll(/\buniform\s+(?:highp\s+)?(\w+)\s+([^;]+);/g)) for (const d of m[2].split(',')) {
      const [, key, arr] = d.trim().match(/^(\w+)(?:\[(\d+)\])?$/); u[key] = { size: (SIZE[m[1]] || 1) * (arr ? +arr : 1), tex: m[1].startsWith('sampler') };
    }
    return { name, vs: HEAD + vs, fs: HEAD + fs, u };
  }
  function material(prog) {
    const uniforms = {};
    for (const k in prog.u) { const d = prog.u[k]; uniforms[k] = { value: d.tex ? null : d.size > 1 ? new Float32Array(d.size) : 0 }; }
    if (uniforms.uNoise) uniforms.uNoise.value = G.noise; if (uniforms.uStones) uniforms.uStones.value = G.stones;
    return new T.RawShaderMaterial({ name: prog.name, vertexShader: prog.vs, fragmentShader: prog.fs, uniforms, side: T.DoubleSide, transparent: true });
  }

  // --- сетка. attrs = [[имя, компонент, Float32Array]]; inst = [[имя, компонент, наибольшее число копий]]
  const NAMES = ['aP', 'aN', 'aC', 'aB', 'aW'];
  function mesh(attrs, index, o) {
    o = o || {}; if (!index && !o.mode && (attrs[0][0] === 0 || attrs[0][0] === 'aP')) { const n = attrs[0][2].length / 3; if (n >= 150 && n <= 400000 && attrs.every(a => a[2] instanceof Float32Array)) { const r = KS.weld(attrs.map(a => a[2]), attrs.map(a => a[1]), attrs.map(() => 16384)); if (r.index.length) { index = r.index; attrs = attrs.map((a, i) => [a[0], a[1], r.data[i]]); } } }
    const base = attrs.map(([n, k, data]) => [typeof n === 'number' ? NAMES[n] : n, new T.BufferAttribute(data, k)]), idx = index ? new T.BufferAttribute(index, 1) : null;
    let bytes = 0; attrs.forEach(a => { bytes += a[2].byteLength; }); if (index) bytes += index.byteLength; count(bytes, 1);
    const slots = [], cnt = index ? index.length : attrs[0][2].length / attrs[0][1];
    const m = {
      mode: o.mode || 'mesh', dead: false, stamp: -1, used: 0, base, get bytes() { return bytes; },
      // Одну и ту же сетку за кадр рисуют несколько раз с разными копиями: у каждого раза своя геометрия
      slot(k) {
        if (slots[k]) return slots[k]; const g = o.inst ? new T.InstancedBufferGeometry() : new T.BufferGeometry();
        base.forEach(([n, a]) => g.setAttribute(n, a)); if (idx) g.setIndex(idx); g.setDrawRange(0, cnt);
        if (o.inst) for (const [n, size, max] of o.inst) { const a = new T.InstancedBufferAttribute(new Float32Array(size * max), size); a.setUsage(T.DynamicDrawUsage); g.setAttribute(n, a); bytes += a.array.byteLength; mem.gpu += a.array.byteLength; }
        return slots[k] = g;
      },
      geometry(stamp, n, data) {
        if (!o.inst) return this.slot(0);
        if (this.stamp !== stamp) { this.stamp = stamp; this.used = 0; }
        const g = this.slot(this.used++); g.instanceCount = n;
        o.inst.forEach(([name], i) => { const a = g.attributes[name], d = data[i]; a.array.set(d); a.clearUpdateRanges(); a.addUpdateRange(0, d.length); a.needsUpdate = true; });
        return g;
      },
      // заменить содержимое обычных вершин (например, звёзды неба при смене системы)
      refill(i, data) { base[i][1].array.set(data); base[i][1].needsUpdate = true; },
      free() { if (this.dead) return; this.dead = true; slots.forEach(g => g.dispose()); count(bytes, -1); }
    };
    return m;
  }

  // --- проход: сцена, куда за кадр складываются объекты
  const BLEND = { off: [T && T.NoBlending], alpha: [T && T.CustomBlending, T && T.SrcAlphaFactor, T && T.OneMinusSrcAlphaFactor], add: [T && T.CustomBlending, T && T.OneFactor, T && T.OneFactor], pre: [T && T.CustomBlending, T && T.OneFactor, T && T.OneMinusSrcAlphaFactor] };
  class Pass {
    constructor() { this.scene = new T.Scene(); this.scene.matrixAutoUpdate = this.scene.matrixWorldAutoUpdate = false; this.pool = new Map(); this.stamp = 0; }
    // same — проход того же кадра: буферы экземпляров у них общие, и второй не должен занимать те, что первый ещё не нарисовал
    begin(same) { this.stamp = same ? same.stamp : ++serial; this.scene.children.length = 0; for (const p of this.pool.values()) p.n = 0; }
    get empty() { return !this.scene.children.length; }
    // blend: off | alpha | add | pre; flags: 'w' — писать глубину, 't' — проверять глубину, 's' — только пометить видимые точки в трафарете, 'm' — рисовать лишь по этим пометкам, 'd' — только глубина, 'h' — рисовать и пометить как дом, 'o' — рисовать везде, кроме домов
    add(prog, m, vals, blend, flags, n, data) {
      let p = this.pool.get(prog); if (!p) this.pool.set(prog, p = { n: 0, list: [] });
      let it = p.list[p.n++];
      if (!it) { it = new T[m.mode === 'points' ? 'Points' : m.mode === 'line' ? 'Line' : 'Mesh'](undefined, material(prog)); it.frustumCulled = false; it.matrixAutoUpdate = it.matrixWorldAutoUpdate = false; p.list.push(it); }
      it.geometry = m.geometry(this.stamp, n, data); it.userData = m;
      const mt = it.material, b = BLEND[blend]; mt.blending = b[0]; if (b.length > 1) { mt.blendSrc = b[1]; mt.blendDst = b[2]; }
      mt.depthTest = flags.includes('t'); mt.depthWrite = flags.includes('w');
      const mark = flags.includes('s'); mt.colorWrite = !mark && !flags.includes('d'); if (mt.stencilWrite = mark || flags.includes('m')) { mt.stencilRef = 1; mt.stencilFunc = mark ? T.AlwaysStencilFunc : T.EqualStencilFunc; mt.stencilZPass = mark ? T.ReplaceStencilOp : T.KeepStencilOp; }
      const home = flags.includes('h'); if (home || flags.includes('o')) { mt.stencilWrite = true; mt.stencilRef = 2; mt.stencilFunc = home ? T.AlwaysStencilFunc : T.NotEqualStencilFunc; mt.stencilZPass = home ? T.ReplaceStencilOp : T.KeepStencilOp; }
      for (const k in prog.u) {
        if (k === 'uNoise' || k === 'uStones') continue; const d = prog.u[k], u = mt.uniforms[k], v = vals[k] === undefined ? G.glob[k] : vals[k];
        if (d.tex) u.value = v || null; else if (d.size > 1) { if (v === undefined) u.value.fill(0); else u.value.set(v.length > d.size ? v.slice(0, d.size) : v); } else u.value = v === undefined ? 0 : +v;
      }
      this.scene.children.push(it);
    }
    render(target, face, color, alpha) {
      const c = this.scene.children; if (c.some(x => x.userData.dead)) this.scene.children = c.filter(x => !x.userData.dead);
      renderer.setRenderTarget(target || null, face || 0); if (color) renderer.setClearColor(new T.Color(...color), alpha);
      renderer.render(this.scene, G.camera);
    }
  }

  // --- текстуры, в которые рисуем
  function cube(size, float, mips) {
    const rt = new T.WebGLCubeRenderTarget(size, { type: float ? floatType : T.UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: mips ? T.LinearMipmapLinearFilter : float ? floatFilter : T.LinearFilter, magFilter: float ? floatFilter : T.LinearFilter });
    const bpp = float ? (floatType === T.HalfFloatType ? 8 : 16) : 4; let bytes = 0;
    for (let s = size; s >= 1; s >>= 1) { bytes += s * s * 6 * bpp; if (!mips) break; }
    count(bytes, 1);
    return { rt, tex: rt.texture, size, bytes, free() { rt.dispose(); count(bytes, -1); } };
  }
  const target = (w, h, depth) => new T.WebGLRenderTarget(w, h, { depthBuffer: depth, minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false });
  const read = (rt, n, out) => { renderer.readRenderTargetPixels(rt, 0, 0, n, n, out); return out; };

  // Собрать все программы заранее, чтобы первый вход на планету не дёргался
  function warm(progs) {
    const p = new Pass(), rt = target(4, 4, true); p.begin();
    for (const k in progs) p.add(progs[k], k === 'orbit' ? G.ring : G.tri, {}, 'off', 'tw');
    p.render(rt, 0, [0, 0, 0], 1); renderer.setRenderTarget(null); rt.dispose();
    for (const q of p.pool.values()) q.list.forEach(it => { G.keep.push(it.material); }); // пока жив хоть один материал, программа не удаляется
  }
  const G = KS.G = { init, program, mesh, cube, target, read, warm, Pass, mem, keep: [], renderer: null, glob: {} }; // glob — значения, общие для всех программ кадра
})();
