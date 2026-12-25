/* The tile engine: draws every tile in 3D with real light and shadow, and moves them on springs.
   It is plain WebGL 2 with no library. One unit is one CSS pixel on the page, with (0, 0) in the middle of
   the screen and y pointing up, so a scene can be measured straight from the page.

   What each scene does lives in scenes.js. This file only knows about boxes. */
'use strict';
window.Tiles = function (canvas, count) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  if (!gl) return null;

  const EYE = 1500;                      // how far the camera is from the page
  const LOW = -140, HIGH = 640;          // the space tiles may use, behind and in front of the page
  const LIGHT = [0.46, 0.74, 1.08];      // the lamp is up and to the right
  const PRINTS = 3, PRINT_W = 1110, PRINT_H = 982;   // pictures that can be printed on the tiles
  const F = 9;                           // values on springs: x y z, turn x y z, half width height depth
  const small = Math.min(screen.width, screen.height) < 700;
  const MAP = small ? 1024 : 2048;
  const lean = `vec2(${(LIGHT[0] / LIGHT[2]).toFixed(5)},${(LIGHT[1] / LIGHT[2]).toFixed(5)})`;
  const lamp = LIGHT.map((v) => (v / Math.hypot(...LIGHT)).toFixed(5)).join();

  /* ---------- shaders ---------- */
  const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DShadow;precision highp sampler2DArray;\n';
  const BOX = `layout(location=0) in vec3 aCorner;layout(location=1) in vec3 aNormal;
    layout(location=2) in vec4 aPos;layout(location=3) in vec4 aTurn;layout(location=4) in vec4 aHalf;
    layout(location=5) in vec4 aFront;layout(location=6) in vec4 aBack;layout(location=7) in vec4 aCells;
    uniform mat3 uTilt;uniform vec3 uHub;
    mat3 turn(vec3 a){vec3 s=sin(a),c=cos(a);return mat3(c.z,s.z,0.,-s.z,c.z,0.,0.,0.,1.)*mat3(c.y,0.,-s.y,0.,1.,0.,s.y,0.,c.y)*mat3(1.,0.,0.,0.,c.x,s.x,0.,-s.x,c.x);}
    vec3 inBox(){float b=min(min(aHalf.x,aHalf.y)*.13,aHalf.z*.5);return aCorner*(aHalf.xyz-b)+aNormal*b;}
    vec3 middle(){return uHub+uTilt*(aPos.xyz-uHub);}`;
  const SEE = `uniform vec2 uView;vec4 see(vec3 p){float d=${EYE}.-p.z;const float n=300.,f=2400.;return vec4(p.xy*2./uView,((f+n)*d-2.*f*n)/(f-n)/${EYE}.,d/${EYE}.);}`;
  // Soft shadows: look for what blocks the lamp, then blur more the further away it is.
  const SHADE = `uniform sampler2DShadow uShade;uniform sampler2D uDepth;uniform vec4 uArea;uniform float uTop;uniform int uTaps,uLook;
    vec2 ring(int i,int n,float a){float r=sqrt((float(i)+.5)/float(n)),t=float(i)*2.39996+a;return r*vec2(cos(t),sin(t));}
    float lit(vec3 p){
      vec2 uv=(p.xy-p.z*${lean}-uArea.xy)*uArea.zw;float d=1.-(p.z-(${LOW}.))/${HIGH - LOW}.;
      float a=6.2832*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
      float wide=clamp((uTop-p.z)*.3,3.,54.),sum=0.,hits=0.;
      for(int i=0;i<uLook;i++){float z=texture(uDepth,uv+ring(i,uLook,a)*wide*uArea.zw).r;if(z<d-.004){sum+=z;hits++;}}
      if(hits<.5)return 1.;
      float r=clamp((d-sum/hits)*${HIGH - LOW}.*.3,.9,54.),s=0.;
      for(int i=0;i<uTaps;i++)s+=texture(uShade,vec3(uv+ring(i,uTaps,a+1.)*r*uArea.zw,d-.0025));
      return s/float(uTaps);}`;
  const SOURCE = {
    shadow: [`${HEAD}${BOX}uniform vec4 uArea;void main(){vec3 p=middle()+uTilt*turn(aTurn.xyz)*inBox();vec2 q=(p.xy-p.z*${lean}-uArea.xy)*uArea.zw;
        gl_Position=vec4(q*2.-1.,(1.-(p.z-(${LOW}.))/${HIGH - LOW}.)*2.-1.,1.);}`, `${HEAD}void main(){}`],
    // The page itself: only the shadow is drawn, so the real page shows through.
    page: [`${HEAD}${BOX}${SEE}out vec3 vP;void main(){vec3 c=middle();float r=length(aHalf.xyz)*1.9+clamp(c.z,0.,420.)*.34+4.;
        vP=vec3(c.xy-c.z*${lean}+aCorner.xy*r,0.);gl_Position=see(vP);}`,
      `${HEAD}${SHADE}uniform vec4 uGloom;in vec3 vP;out vec4 o;void main(){float a=uGloom.a*(1.-lit(vP));o=vec4(uGloom.rgb*a,a);}`],
    // aPos.w says which side faces you; the edges of the tile share that side's paint.
    tile: [`${HEAD}${BOX}${SEE}uniform vec4 uSheet[${PRINTS}];out vec3 vP,vN,vL;flat out vec4 vFront,vBack;out vec4 vUv;flat out float vUp;
        vec2 on(vec2 cell,vec2 q,float print){vec4 s=uSheet[int(max(print-1.,0.))];return (cell+q+.5)/s.xy*s.zw;}
        void main(){vec3 l=inBox();mat3 r=uTilt*turn(aTurn.xyz);vP=middle()+r*l;vN=r*aNormal;vL=aNormal;vFront=aFront;vBack=aBack;vUp=aPos.w;
          vec2 q=vec2(l.x/aHalf.x,-l.y/aHalf.y)*.5;vUv=vec4(on(aCells.xy,q,aFront.a),on(aCells.zw,q*vec2(-1.,1.),aBack.a));gl_Position=see(vP);}`,
      `${HEAD}${SHADE}uniform sampler2DArray uPrints;in vec3 vP,vN,vL;flat in vec4 vFront,vBack;in vec4 vUv;flat in float vUp;out vec4 o;
        const vec3 L=vec3(${lamp});
        void main(){
          float z=normalize(vL).z;bool f=z>.3?true:z<-.3?false:vUp<.5;
          vec4 t=f?vFront:vBack,p=texture(uPrints,vec3(f?vUv.xy:vUv.zw,max(t.a-1.,0.)))*step(.5,t.a);
          vec3 c=pow(t.rgb*(1.-p.a)+p.rgb,vec3(2.2)),n=normalize(vN),v=normalize(vec3(0.,0.,${EYE}.)-vP);
          float s=max(dot(n,L),0.),k=s>0.?lit(vP+n*1.4):0.;
          c=c*(.42+.10*n.y+.06*n.z+.71*s*k)+pow(max(dot(n,normalize(L+v)),0.),60.)*.10*k;
          o=vec4(pow(c,vec3(1./2.2)),1.);}`],
  };
  const build = (pair) => {
    const p = gl.createProgram();
    pair.forEach((code, k) => { const s = gl.createShader(k ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(p, s); });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) + gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join(' '));
    const u = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const name = gl.getActiveUniform(p, i).name; u[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
    return { p, u };
  };

  /* ---------- one box with softened edges, drawn once for every tile ---------- */
  const verts = [], at = {}, index = [];
  for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const c = [0, 0, 0], n = [0, 0, 0]; c[axis] = s; c[(axis + 1) % 3] = a; c[(axis + 2) % 3] = b; n[axis] = s;
    at[axis + ':' + c] = verts.length / 6; verts.push(...c, ...n);
  }
  const face = (...k) => { // keep every triangle facing outwards
    const [a, b, c] = k.map((i) => [0, 1, 2].map((j) => verts[i * 6 + j] * 0.8 + verts[i * 6 + 3 + j] * 0.2));
    const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    const out = (u[1] * w[2] - u[2] * w[1]) * a[0] + (u[2] * w[0] - u[0] * w[2]) * a[1] + (u[0] * w[1] - u[1] * w[0]) * a[2];
    index.push(...(out > 0 ? k : [k[0], k[2], k[1]]));
  };
  for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
    const b = (axis + 1) % 3, c = (axis + 2) % 3;
    const v = (side, i, j) => { const k = [0, 0, 0]; k[axis] = s; k[b] = i; k[c] = j; return at[side + ':' + k]; };
    face(v(axis, -1, -1), v(axis, 1, -1), v(axis, 1, 1)); face(v(axis, -1, -1), v(axis, 1, 1), v(axis, -1, 1));
    for (const t of [-1, 1]) { face(v(axis, t, -1), v(axis, t, 1), v(b, t, 1)); face(v(axis, t, -1), v(b, t, 1), v(b, t, -1)); }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) face(...[0, 1, 2].map((axis) => at[axis + ':' + [x, y, z]]));

  /* ---------- state ---------- */
  const G = 24, inst = new Float32Array(count * G);
  const now = new Float32Array(count * F), speed = new Float32Array(count * F), aim = new Float32Array(count * F), next = new Float32Array(count * F);
  const paint = new Float32Array(count * 12);   // for each side: red green blue, print, cell across, cell down
  const coat = new Float32Array(count * 6);     // the paint waiting for the next turn
  const want = new Float32Array(count * 3);     // the colour the facing side is fading to
  const wait = new Float32Array(count).fill(-1), kick = new Float32Array(count * 6), nudge = new Float32Array(count * 3), wave = new Float32Array(count * 3), side = new Uint8Array(count);
  const PULL = [62, 62, 62, 42, 42, 42, 90, 90, 90], DRAG = [12.4, 12.4, 12.4, 10.2, 10.2, 10.2, 17, 17, 17];

  const me = { count, small, aim, now, nudge, wave, want, dirty: true, hub: [0, 0, 0], tilt: [0, 0], gloom: [0.05, 0.055, 0.06, 0.52], view: [1, 1] };

  /* Say where tile i goes next. It keeps doing what it was doing until fly() or place(). */
  me.set = (i, x, y, z, w, h, d, colour, { turnX = 0, turnZ = 0, print = 0, u = 0, v = 0 } = {}) => {
    const o = i * F, c = i * 6;
    next[o] = x; next[o + 1] = y; next[o + 2] = z; next[o + 3] = turnX; next[o + 5] = turnZ; next[o + 6] = w; next[o + 7] = h; next[o + 8] = d;
    coat[c] = colour[0]; coat[c + 1] = colour[1]; coat[c + 2] = colour[2]; coat[c + 3] = print; coat[c + 4] = u; coat[c + 5] = v;
  };
  // Small changes in place, without turning the tile over. They also hold for a tile that has not left yet.
  const both = (i, k, value) => { next[i * F + k] = value; if (wait[i] < 0) aim[i * F + k] = value; };
  me.move = (i, x, y, z) => { both(i, 0, x); both(i, 1, y); both(i, 2, z); };
  me.turn = (i, x, z) => { both(i, 3, x); both(i, 5, z); };
  me.stretch = (i, h) => both(i, 7, h);
  me.tint = (i, colour) => { for (let k = 0; k < 3; k++) { coat[i * 6 + k] = colour[k]; if (wait[i] < 0) want[i * 3 + k] = colour[k]; } };
  // Turning over: the hidden side gets the new paint and becomes the side that faces you.
  const turnOver = (i) => {
    side[i] ^= 1; const p = (i * 2 + side[i]) * 6, c = i * 6, o = i * F;
    for (let k = 0; k < 6; k++) paint[p + k] = coat[c + k];
    for (let k = 0; k < 3; k++) want[i * 3 + k] = coat[c + k];
    next[o + 4] = aim[o + 4] + (Math.round(aim[o + 4] / Math.PI) % 2 === side[i] ? 0 : Math.PI * (i & 1 ? 1 : -1));
    for (let k = 0; k < F; k++) aim[o + k] = next[o + k];
  };
  /* Send every tile to its next place. plan(i, push) returns the delay in seconds and fills in a starting push. */
  me.fly = (plan) => { const push = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < count; i++) { wait[i] = Math.max(0.001, plan(i, push)); kick.set(push, i * 6); } };
  me.place = () => { for (let i = 0; i < count; i++) turnOver(i); now.set(aim); speed.fill(0); wait.fill(-1); me.dirty = true; };

  me.step = (dt) => { // returns true while anything still moves
    const n = Math.max(1, Math.ceil(Math.min(dt, 0.05) / 0.009)), h = Math.min(dt, 0.05) / n, fade = 1 - Math.exp(-dt * 9); let busy = false;
    for (let i = 0; i < count; i++) {
      const o = i * F;
      if (wait[i] >= 0) { busy = true; wait[i] -= dt; if (wait[i] < 0) { wait[i] = -1; turnOver(i); for (let k = 0; k < 6; k++) speed[o + k] += kick[i * 6 + k]; } }
      for (let k = 0; k < F; k++) {
        // nudge: a push towards you, then how far to lean about x and y (a turned tile leans the other way about x).
        // wave is the same, but drawn at once instead of through the spring.
        const goal = k === 2 ? aim[o + 2] + nudge[i * 3] : k === 3 ? aim[o + 3] + (side[i] ? -nudge[i * 3 + 1] : nudge[i * 3 + 1]) : k === 4 ? aim[o + 4] + nudge[i * 3 + 2] : aim[o + k]; let x = now[o + k], v = speed[o + k];
        if (x === goal && v === 0) continue;
        for (let s = 0; s < n; s++) { v += ((goal - x) * PULL[k] - v * DRAG[k]) * h; x += v * h; }
        if (Math.abs(goal - x) < 0.004 && Math.abs(v) < 0.02) { x = goal; v = 0; } else busy = true;
        now[o + k] = x; speed[o + k] = v;
      }
      for (let k = 0, p = (i * 2 + side[i]) * 6; k < 3; k++) { const gap = want[i * 3 + k] - paint[p + k]; if (gap) { if (Math.abs(gap) < 0.004) paint[p + k] += gap; else { paint[p + k] += gap * fade; busy = true; } } }
    }
    return busy;
  };

  /* ---------- everything that lives on the graphics card, made again if the browser takes it away ---------- */
  let prog, map, frame, prints, boxes, quads, instBuffer, soft, plain; const pictures = [];
  const sheets = new Float32Array(PRINTS * 4).fill(1);
  const buffer = (data, use = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use); return b; };
  const setup = () => {
    prog = { shadow: build(SOURCE.shadow), page: build(SOURCE.page), tile: build(SOURCE.tile) };
    instBuffer = buffer(inst, gl.DYNAMIC_DRAW);
    const shape = (data) => {
      const vao = gl.createVertexArray(), b = buffer(data); gl.bindVertexArray(vao);
      const field = (buf, loc, size, stride, off, each) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(loc, each); };
      field(b, 0, 3, 6, 0, 0); field(b, 1, 3, 6, 3, 0); for (let k = 0; k < 6; k++) field(instBuffer, 2 + k, 4, G, k * 4, 1);
      return vao;
    };
    quads = shape(new Float32Array([-1, -1, 0, 0, 0, 1, 1, -1, 0, 0, 0, 1, -1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1]));
    boxes = shape(new Float32Array(verts)); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(index), gl.STATIC_DRAW); gl.bindVertexArray(null);
    map = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, map); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, MAP, MAP);
    frame = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const sampler = (filter, compare) => {
      const s = gl.createSampler(); gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, filter); gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, filter); gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (compare) { gl.samplerParameteri(s, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.samplerParameteri(s, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); }
      return s;
    };
    soft = sampler(gl.LINEAR, true); plain = sampler(gl.NEAREST, false);
    prints = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, prints); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 4, gl.RGBA8, PRINT_W, PRINT_H, PRINTS);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    pictures.forEach((p, k) => p && load(k, p)); me.dirty = true;
  };
  const load = (k, { image }) => { gl.bindTexture(gl.TEXTURE_2D_ARRAY, prints); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, image.width, image.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); me.dirty = true; };
  /* Print a picture on the tiles. It is cut into columns by rows pieces, one for each tile. */
  me.print = (number, image, columns, rows) => { pictures[number - 1] = { image }; sheets.set([columns, rows, image.width / PRINT_W, image.height / PRINT_H], (number - 1) * 4); load(number - 1, pictures[number - 1]); };

  let lost = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { setup(); lost = false; });

  me.size = (w, h, density) => { me.view = [w, h]; me.density = density; canvas.width = Math.round(w * density); canvas.height = Math.round(h * density); me.dirty = true; };
  /* Draw one picture. A still one gets many more shadow samples than a moving one. */
  me.draw = (still) => {
    if (lost) return;
    const lx = LIGHT[0] / LIGHT[2], ly = LIGHT[1] / LIGHT[2], [W, H] = me.view, pad = 90; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, top = 1;
    for (let i = 0; i < count; i++) {
      const o = i * F, g = i * G, a = i * 12, x = now[o], y = now[o + 1], z = now[o + 2] + wave[i * 3], r = now[o + 6] + now[o + 7] + now[o + 8];
      inst[g] = x; inst[g + 1] = y; inst[g + 2] = z; inst[g + 3] = side[i]; inst[g + 4] = now[o + 3] + (side[i] ? -wave[i * 3 + 1] : wave[i * 3 + 1]); inst[g + 5] = now[o + 4] + wave[i * 3 + 2]; inst[g + 6] = now[o + 5]; inst[g + 8] = now[o + 6]; inst[g + 9] = now[o + 7]; inst[g + 10] = now[o + 8];
      for (let k = 0; k < 4; k++) { inst[g + 12 + k] = paint[a + k]; inst[g + 16 + k] = paint[a + 6 + k]; }
      inst[g + 20] = paint[a + 4]; inst[g + 21] = paint[a + 5]; inst[g + 22] = paint[a + 10]; inst[g + 23] = paint[a + 11];
      const sx = x - z * lx, sy = y - z * ly;
      if (sx - r < x0) x0 = sx - r; if (sx + r > x1) x1 = sx + r; if (sy - r < y0) y0 = sy - r; if (sy + r > y1) y1 = sy + r; if (z + r > top) top = z + r;
    }
    x0 = Math.max(x0 - pad, -W * 0.75); x1 = Math.max(x0 + 1, Math.min(x1 + pad, W * 0.75)); y0 = Math.max(y0 - pad, -H * 0.85); y1 = Math.max(y0 + 1, Math.min(y1 + pad, H * 0.75));
    const [tx, ty] = me.tilt, sx = Math.sin(tx), cx = Math.cos(tx), sy = Math.sin(ty), cy = Math.cos(ty), tilt = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy], area = [x0, y0, 1 / (x1 - x0), 1 / (y1 - y0)];
    const use = ({ p, u }) => {
      gl.useProgram(p); gl.uniformMatrix3fv(u.uTilt, false, tilt); gl.uniform3fv(u.uHub, me.hub); gl.uniform4fv(u.uArea, area);
      if (u.uView) gl.uniform2fv(u.uView, me.view); if (u.uGloom) gl.uniform4fv(u.uGloom, me.gloom); if (u.uSheet) gl.uniform4fv(u.uSheet, sheets);
      if (u.uTop) { gl.uniform1f(u.uTop, Math.min(top, HIGH)); gl.uniform1i(u.uTaps, still ? 52 : small ? 8 : 14); gl.uniform1i(u.uLook, still ? 26 : small ? 6 : 9); gl.uniform1i(u.uShade, 0); gl.uniform1i(u.uDepth, 1); }
      if (u.uPrints) gl.uniform1i(u.uPrints, 2);
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.depthFunc(gl.LEQUAL);
    const all = () => gl.drawElementsInstanced(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0, count);
    for (let k = 0; k < 3; k++) { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, MAP, MAP); gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(boxes); use(prog.shadow); all();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, map); gl.bindSampler(0, soft); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, map); gl.bindSampler(1, plain); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D_ARRAY, prints); gl.bindSampler(2, null);
    gl.disable(gl.CULL_FACE); gl.depthFunc(gl.LESS); gl.bindVertexArray(quads); use(prog.page); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.CULL_FACE); gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(boxes); use(prog.tile); all();
    gl.bindVertexArray(null); me.dirty = false;
  };
  setup();
  return me;
};
