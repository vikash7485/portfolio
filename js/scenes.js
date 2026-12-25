/* What the tiles build. Every scene uses all of them, never more and never fewer.
   build(name, box) lays a scene out inside a box on the page; go() in main.js then lets the tiles fly there. */
'use strict';
window.Scenes = function (T) {
  const N = T.count, TAU = Math.PI * 2;
  const COLOUR = { yellow: '#ffc21f', stone: '#d4d7d3', white: '#fbfbf9', cobalt: '#2057d6', ink: '#1a1c1d', grey: '#9ca2a5', red: '#e5291f' };
  const cache = {}, rgb = (h) => (cache[h] ||= [1, 3, 5].map((k) => parseInt((COLOUR[h] || h).slice(k, k + 2), 16) / 255));
  const rnd = (i, s = 1) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); }; // the same every visit
  const shade = (c, i, much = 0.1) => { const v = 1 + (rnd(i, 5) - 0.55) * much; return c.map((q) => Math.min(1, q * v)); };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- turning a drawing into tiles ---------- */
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const poly = (...p) => (c) => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.fill(); };
  const rect = (x, y, w, h, r = 0) => (c) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
  const bars = (...list) => (c) => { for (const [x, y, w, h = 1] of list) c.fillRect(x, y, w, h); };
  // Drawings that are not logos. Each works on the same 24 by 24 grid.
  const DRAW = {
    network(c) { // a small neural network
      const L = [[3.6, [6.4, 17.6]], [12.2, [3.3, 12, 20.7]], [20.6, [12]]]; c.lineWidth = 1; c.beginPath();
      for (let k = 0; k < 2; k++) for (const a of L[k][1]) for (const b of L[k + 1][1]) { c.moveTo(L[k][0], a); c.lineTo(L[k + 1][0], b); } c.stroke();
      for (const [x, ys] of L) for (const y of ys) { c.beginPath(); c.arc(x, y, 3.2, 0, TAU); c.fill(); }
    },
    database(c) { // three stacked discs
      for (const y of [4, 10.6, 17.2]) { c.beginPath(); c.ellipse(12, y, 9.4, 3.1, 0, Math.PI, 0); c.lineTo(21.4, y + 2.9); c.ellipse(12, y + 2.9, 9.4, 3.1, 0, 0, Math.PI); c.closePath(); c.fill(); }
      c.globalCompositeOperation = 'destination-out'; c.lineWidth = 0.95; for (const y of [6.9, 13.5]) { c.beginPath(); c.ellipse(12, y + 0.6, 9.9, 3.2, 0, 0, Math.PI); c.stroke(); }
      c.beginPath(); c.ellipse(12, 4.3, 9.4, 3.1, 0, 0.12, Math.PI - 0.12); c.lineWidth = 0.7; c.stroke();
    },
  };
  const paths = new Map();
  const drawOn = (c, art) => { c.fillStyle = c.strokeStyle = '#000'; c.lineCap = c.lineJoin = 'round'; if (typeof art === 'function') art(c); else if (DRAW[art]) DRAW[art](c); else { if (!paths.has(art)) paths.set(art, new Path2D(art)); c.fill(paths.get(art)); } };
  const raster = ({ box: [w, h], layers }, long) => {
    const k = long / Math.max(w, h), cw = Math.ceil(w * k), ch = Math.ceil(h * k), out = new Map(); pen.canvas.width = cw; pen.canvas.height = ch;
    for (const [colour, art, lift = 0] of layers) {
      pen.save(); pen.clearRect(0, 0, cw, ch); pen.translate((cw - w * k) / 2, (ch - h * k) / 2); pen.scale(k, k); drawOn(pen, art); pen.restore();
      const d = pen.getImageData(0, 0, cw, ch).data; for (let i = 0; i < cw * ch; i++) if (d[i * 4 + 3] > 122) out.set(i, { x: i % cw, y: Math.floor(i / cw), colour, lift });
    }
    return { w: cw, h: ch, list: [...out.values()] };
  };
  const packed = new Map();
  const pack = (key, art) => { // the finest grid that needs no more tiles than we have
    if (packed.has(key)) return packed.get(key);
    let low = 8, high = 140, best; for (let s = 0; s < 11; s++) { const m = (low + high) / 2, r = raster(art, m); if (r.list.length <= N) { best = r; low = m; } else high = m; }
    packed.set(key, best); return best;
  };

  /* ---------- putting a list of tiles into a box on the page ---------- */
  const home = new Float32Array(N * 3), part = new Int16Array(N); let unit = 1, extent = [1, 1];
  const lay = ({ w, h, list }, box, { thick = 0.3, float = 12, gap = 0.02, loose = 0.03, rough = 0.1, sort = true } = {}) => {
    const p = Math.min(box.w / w, box.h / h), all = sort ? [...list].sort((a, b) => a.x - b.x || a.y - b.y) : [...list], n = all.length; unit = p; extent = [w * p, h * p];
    for (let i = n; i < N; i++) { const on = all[Math.floor(rnd(i, 3) * n)]; all.push({ ...on, behind: true }); } // spare tiles sit behind others, so the face stays clean
    all.forEach((t, i) => {
      const tw = (t.w ?? 1) * p, th = (t.h ?? 1) * p, d = (t.thick ?? thick) * p, x = box.x + (t.x + (t.w ?? 1) / 2 - w / 2) * p, y = box.y - (t.y + (t.h ?? 1) / 2 - h / 2) * p, z = t.behind ? float - d : float + d + (t.lift || 0) * p + rnd(i, 8) * p * 0.09;
      home.set([x, y, z], i * 3); part[i] = t.part ?? 0;
      T.set(i, x, y, z, tw / 2 - gap * p, th / 2 - gap * p, d, shade(rgb(t.colour), i, rough), { turnX: (rnd(i, 6) - 0.5) * loose, turnZ: (rnd(i, 7) - 0.5) * loose * 0.6, print: t.print, u: t.u, v: t.v });
    });
  };
  const shift = (i, x, y, z) => T.move(i, home[i * 3] + x, home[i * 3 + 1] + y, home[i * 3 + 2] + z);

  /* ---------- the portrait ---------- */
  const columns = Math.round(Math.sqrt(N * 26 / 37)), rows = Math.floor(N / columns); let relief = null;
  const wall = (box) => {
    const spare = N > columns * rows ? 1 : 0, p = Math.min(box.w / (columns + spare), box.h / rows), list = []; unit = p; extent = [columns * p, rows * p];
    for (let i = 0; i < N; i++) {
      const x = Math.floor(i / rows), late = x >= columns, y = late ? rows - 1 - (i % rows) : i % rows, up = late || !relief ? 0 : relief[i];
      const t = p * (0.55 + up + (up ? 0 : rnd(i) * 0.16)), X = box.x + (x - (columns + spare) / 2 + 0.5) * p, Y = box.y - (y - rows / 2 + 0.5) * p;
      home.set([X, Y, t / 2 + 14], i * 3); part[i] = 0;
      T.set(i, X, Y, t / 2 + 14, p * 0.496, p * 0.496, t / 2, shade(rgb('yellow'), i, 0.12), { print: late ? 0 : 1, u: x, v: y });
    }
    return list;
  };
  const inflate = (image) => { // tiles nearer the middle of the person stand out more
    const c = document.createElement('canvas'); c.width = columns; c.height = rows; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0, columns, rows);
    const a = g.getImageData(0, 0, columns, rows).data, on = (x, y) => x >= 0 && x < columns && y >= 0 && (y >= rows || a[(y * columns + x) * 4 + 3] > 110); relief = new Float32Array(N);
    for (let i = 0; i < columns * rows; i++) {
      const x = Math.floor(i / rows), y = i % rows; if (!on(x, y)) continue; let far = 9;
      for (let X = -9; X <= 9; X++) for (let Y = -9; Y <= 9; Y++) if (!on(x + X, y + Y)) far = Math.min(far, Math.hypot(X, Y));
      relief[i] = 0.7 + Math.sqrt(far) * 0.6;
    }
  };

  /* ---------- numbers, stars and other drawings ---------- */
  const digits = (text, colour) => ({ box: [text.length * 34, 48], layers: [[colour, (c) => { c.font = '900 64px "Mona Sans", "Arial Black", Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText(text, text.length * 17, 47.4); }]] });
  const star = () => { // the north star, each point split into a light and a dark side
    const layers = [], C = 24;
    for (let k = 0; k < 8; k++) {
      const a = ((k < 4 ? k * 2 + 1 : (k - 4) * 2) * Math.PI) / 4, main = k >= 4, r = main ? 24 : 16, waist = main ? 9.2 : 8.6;
      const tip = [C + Math.sin(a) * r, C - Math.cos(a) * r];
      for (const s of [-1, 1]) { const b = a + s * Math.PI / 4, w = [C + Math.sin(b) * waist, C - Math.cos(b) * waist]; layers.push([main ? (s < 0 ? 'cobalt' : 'white') : (s < 0 ? 'yellow' : 'stone'), poly(C, C, ...w, ...tip), main ? 0.55 : 0]); }
    }
    return { box: [48, 48], layers };
  };
  const ART = {
    solved: () => digits(String(N), 'yellow'),
    star,
    play: () => ({ box: [24, 17], layers: [['red', rect(0, 0, 24, 17, 4.4)], ['white', poly(9.4, 4.7, 16.2, 8.5, 9.4, 12.3), 0.7]] }),
    house: () => ({ box: [31, 29], layers: [['ink', rect(0.5, 27.4, 30, 1.6)], ['cobalt', rect(22.4, 1.6, 3.4, 10), 0.6], ['white', rect(4, 11, 23, 16.4)], ['cobalt', rect(13, 18, 5, 9.4), 0.35], ['ink', rect(6.8, 16.4, 4, 4.6)], ['ink', rect(20.2, 16.4, 4, 4.6)], ['yellow', poly(15.5, 0, 31, 13.6, 0, 13.6), 0.9]] }),
    envelope: () => ({ box: [36, 25], layers: [['white', rect(0, 0, 36, 25, 1.6)], ['stone', poly(0.6, 0, 35.4, 0, 18, 14.6), 0.9], ['ink', (c) => { c.lineWidth = 1.2; c.beginPath(); c.moveTo(0.5, 0.9); c.lineTo(18, 15.6); c.lineTo(35.5, 0.9); c.moveTo(0.8, 24.2); c.lineTo(12.6, 11.8); c.moveTo(35.2, 24.2); c.lineTo(23.4, 11.8); c.stroke(); }, 0.25], ['cobalt', (c) => { c.beginPath(); c.arc(18, 14.4, 3.1, 0, TAU); c.fill(); }, 1.5]] }),
    // the resume: 26 by 37 tiles is 962, and almost exactly the shape of an A4 page
    resume: () => ({ box: [28, 41], layers: [['white', rect(1, 2, 26, 37)],
      ['ink', bars([4, 5, 12, 2], [4, 11, 6], [4, 18, 9], [4, 28, 6]), 0.45],
      ['#b0b4b1', bars([4, 8, 9], [4, 13, 20], [4, 15, 14], [6, 20, 18], [6, 22, 13], [6, 24, 16], [6, 30, 17], [6, 32, 12], [6, 34, 18]), 0.25],
      ['yellow', bars([18, 3, 7, 7], [4, 20, 1], [4, 22, 1], [4, 24, 1], [4, 30, 1], [4, 32, 1], [4, 34, 1]), 0.55],
      ['ink', bars([19, 4, 1, 2], [23, 4, 1, 2], [20, 6, 1, 2], [22, 6, 1, 2], [21, 8, 1]), 0.85]] }),
    tick: () => ({ box: [28, 22], layers: [['white', (c) => { c.lineWidth = 6.2; c.beginPath(); c.moveTo(3.6, 11.4); c.lineTo(10.6, 18.2); c.lineTo(24.4, 3.8); c.stroke(); }]] }),
  };

  /* ---------- scenes with something going on ---------- */
  const live = {
    // 16 merged pull requests: the number is cut into 16 layers, one for each
    sixteen: {
      count: 16, groups: [],
      build(box) {
        const s = pack('16', digits('16', 'white')), list = [...s.list].sort((a, b) => a.y - b.y || a.x - b.x), n = list.length; list.forEach((t, k) => { t.part = Math.min(this.count - 1, Math.floor(k * this.count / n)); });
        lay({ ...s, list }, box, { thick: 0.42 }); this.pick(this.at ?? -1, true);
      },
      pick(k, force) {
        if (k === this.at && !force) return; this.at = k; const g = this.groups[k];
        for (let i = 0; i < N; i++) { const me = part[i] === k, mate = k >= 0 && this.groups[part[i]] === g; shift(i, me ? unit * 0.9 : 0, 0, me ? unit * 3.6 : mate ? unit * 0.5 : 0); T.tint(i, shade(rgb(me ? 'yellow' : mate || k < 0 ? 'white' : 'grey'), i)); }
      },
    },

    // GroundPulse: a repair waits for the owner's approval
    house: {
      build(box) { lay(pack('house', ART.house()), box, { thick: 0.42 }); this.state = 'fine'; this.since = 0; this.box = box; this.on?.('fine'); },
      leak(i) { const x = (home[i * 3] - this.box.x) / unit, y = (home[i * 3 + 1] - this.box.y) / unit; return Math.hypot((x - 5) * 0.85, y - 8.2) < 2.9 + rnd(i, 4) * 0.7 && home[i * 3 + 2] > unit; },
      to(state) {
        this.state = state;
        for (let i = 0; i < N; i++) if (this.leak(i)) { const bad = state === 'leak'; shift(i, 0, 0, bad ? unit * (0.9 + rnd(i, 2) * 1.7) : 0); T.turn(i, bad ? (rnd(i, 3) - 0.5) * 1.3 : 0, bad ? (rnd(i, 4) - 0.5) * 1.1 : 0); T.tint(i, shade(rgb(bad ? 'ink' : 'yellow'), i)); }
        this.on?.(state);
      },
      tick(dt) { this.since += dt; if (this.state === 'fine' && this.since > 1.5) this.to('leak'); },
      approve() { this.to('fixed'); api.ripple(this.box.x + unit * 5, this.box.y + unit * 8); },
      again() { this.since = 0.6; this.to('fine'); },
    },

    // Agent memory: a long chat; asking brings the messages that matter to the front
    chat: {
      ink: (mine, text) => (mine ? (text ? '#94aeec' : 'cobalt') : text ? '#b9bdba' : 'white'),
      build(box) {
        const ratio = box.w / box.h, tall = 5, space = 1.1; let best;
        for (let k = 5; k < 14; k++) { const average = (N + 3 * k) / (tall * k), across = average / 0.72, down = k * (tall + space) - space, off = Math.abs(Math.log(across / down / ratio)); if (!best || off < best.off) best = { off, k, average, across: Math.ceil(across), down }; }
        const { k, average, across, down } = best, widths = Array.from({ length: k }, (_, j) => Math.round(clamp(average * (0.72 + rnd(j, 21) * 0.56), 7, across))); let rest = Math.floor((N + 3 * k) / tall) - widths.reduce((a, b) => a + b, 0);
        for (let j = 0; rest !== 0; j = (j + 1) % k) { const step = Math.sign(rest); if (widths[j] + step <= across && widths[j] + step >= 7) { widths[j] += step; rest -= step; } }
        const list = []; widths.forEach((w, j) => {
          const mine = j % 2 === 0, x0 = mine ? across - w : 0, second = 2 + Math.floor((w - 4) * (0.35 + rnd(j, 31) * 0.5));
          for (let x = 0; x < w; x++) for (let y = 0; y < tall; y++) {
            const side = x === 0 || x === w - 1, corner = side && (y === 0 || y === tall - 1), points = y === tall - 1 && x === (mine ? w - 1 : 0); if (corner && !points) continue;
            const text = (y === 1 && x > 1 && x < w - 2) || (y === 3 && x > 1 && x < 2 + second && x < w - 2); list.push({ x: x0 + x, y: j * (tall + space) + y, colour: this.ink(mine, text), part: j, text });
          }
        });
        this.many = k; this.found = []; list.sort((a, b) => a.x - b.x || a.y - b.y); this.text = list.map((t) => t.text); lay({ w: across, h: down, list }, box, { thick: 0.36, sort: false });
      },
      ask(q) { const older = this.many - 3, a = (q * 3 + 1) % older, b = (a + 2 + q) % older; this.found = a === b ? [a, (a + 3) % older] : [a, b]; this.show(); return this.found.length; },
      show() { const f = this.found, any = f.length > 0; for (let i = 0; i < N; i++) { const hit = f.includes(part[i]), mine = part[i] % 2 === 0; shift(i, hit ? (mine ? -1 : 1) * unit * 1.6 : 0, 0, hit ? unit * 4.4 : any ? -unit * 0.25 : 0); T.tint(i, shade(rgb(hit ? (this.text[i] ? 'white' : 'yellow') : this.ink(mine, this.text[i])), i)); } },
    },

    // MediaShift: a sound wave you can trim
    wave: {
      from: 0.16, to: 0.84,
      build(box) {
        const c = this.c = box.w / box.h > 1.1 ? 45 : 33, size = Array.from({ length: c }, (_, k) => { const x = k / (c - 1); return 0.16 + Math.pow(Math.sin(Math.PI * clamp(x * 1.04 - 0.02, 0, 1)), 0.7) * (0.36 + 0.64 * Math.abs(Math.sin(k * 0.9) * Math.cos(k * 0.37 + 1))); }), sum = size.reduce((a, b) => a + b, 0);
        const n = size.map((v) => Math.floor((v / sum) * N)); let rest = N - n.reduce((a, b) => a + b, 0); for (let k = Math.floor(c / 2); rest > 0; k = (k + 7) % c, rest--) n[k]++;
        const tall = Math.max(...n), list = []; n.forEach((m, k) => { for (let j = 0; j < m; j++) list.push({ x: k * 1.3, y: (tall - m) / 2 + j, colour: 'yellow', part: k, slot: j - (m - 1) / 2 }); });
        list.sort((a, b) => a.x - b.x || a.y - b.y); this.slot = list.map((t) => t.slot); this.beat = 0; this.box = box; lay({ w: c * 1.3 - 0.3, h: tall, list }, box, { thick: 0.5, sort: false }); this.trim(this.from, this.to);
      },
      trim(a, b) { this.from = a; this.to = b; for (let i = 0; i < N; i++) { const x = part[i] / (this.c - 1), keep = x >= a - 0.004 && x <= b + 0.004; T.tint(i, shade(rgb(keep ? 'yellow' : 'white'), i)); } },
      tick(dt) { // the part you keep plays, the rest lies flat
        this.beat += dt; const t = this.beat;
        for (let i = 0; i < N; i++) { const k = part[i], x = k / (this.c - 1), keep = x >= this.from - 0.004 && x <= this.to + 0.004, s = keep ? 0.66 + 0.34 * Math.sin(t * 3.1 + k * 0.55) * Math.sin(t * 1.7 + k * 1.31) : 0.3; T.move(i, home[i * 3], this.box.y - this.slot[i] * unit * s, home[i * 3 + 2] + (keep ? unit * 1.1 : 0)); T.stretch(i, unit * 0.48 * s); }
      },
    },

    // Startup CRM: deals move across the board
    board: {
      build(box) {
        const wide = box.w / box.h > 1.15, cw = wide ? 8 : 6, cols = 4, width = cw - 1, height = 3, plan = wide ? [4, 3, 2, 2] : [6, 5, 4, 3]; const cards = plan.reduce((a, b) => a + b, 0); let left = N - cards * width * height; const head = width; left -= head * cols;
        const deep = Math.floor(left / (cw * cols)), gap = 1.1, list = [];
        for (let c = 0; c < cols; c++) { for (let x = 0; x < cw; x++) for (let y = 0; y < deep; y++) list.push({ x: c * (cw + gap) + x, y: y + 2, colour: 'white', thick: 0.16, part: -1 }); for (let x = 0; x < head; x++) list.push({ x: c * (cw + gap) + x + (cw - head) / 2, y: 0.2, colour: ['cobalt', 'cobalt', 'cobalt', 'yellow'][c], thick: 0.36, part: -2 - c }); }
        this.cards = []; let id = 0; plan.forEach((m, c) => { for (let k = 0; k < m; k++) { this.cards.push({ c, k }); for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) list.push({ x: c * (cw + gap) + x + 0.5, y: 2.6 + k * (height + 0.75) + y, colour: c === 3 ? 'yellow' : 'cobalt', lift: 0.55, thick: 0.34, part: id }); id++; } });
        Object.assign(this, { cw, gap, height, cols, room: Math.floor((deep + 0.15) / (height + 0.75)), clock: 0, held: null, box, touched: false }); lay({ w: cols * cw + (cols - 1) * gap, h: deep + 2, list }, box, { thick: 0.3 });
        this.first = this.cards.map((card) => ({ ...card }));
      },
      place(id, extra = [0, 0, 0]) { const a = this.first[id], b = this.cards[id], dx = (b.c - a.c) * (this.cw + this.gap) * unit, dy = -(b.k - a.k) * (this.height + 0.75) * unit; for (let i = 0; i < N; i++) if (part[i] === id) { shift(i, dx + extra[0], dy + extra[1], extra[2]); T.tint(i, shade(rgb(b.c === this.cols - 1 ? 'yellow' : 'cobalt'), i)); } },
      drop(id, c) { const card = this.cards[id], old = card.c; if (c !== old) { this.cards.forEach((o, j) => { if (o.c === old && o.k > card.k) { o.k--; this.place(j); } }); card.k = this.cards.filter((o) => o.c === c).length; card.c = c; } this.place(id); this.on?.(this.won()); },
      inside(c) { return this.cards.filter((o) => o.c === c).length; },
      won() { return this.inside(this.cols - 1); },
      hop() { const open = this.cards.map((o, j) => [o, j]).filter(([o]) => o.c < this.cols - 1 && this.inside(o.c + 1) < this.room).sort((a, b) => b[0].c - a[0].c || a[0].k - b[0].k); if (!open.length || this.won() >= this.room) { this.cards = this.first.map((o) => ({ ...o })); this.cards.forEach((_, j) => this.place(j)); this.on?.(this.won()); return; } const [card, id] = open[0], to = card.c + 1; if (this.calm?.()) { this.drop(id, to); return; } this.place(id, [0, 0, unit * 4]); this.next = { id, to, at: 0.28 }; },
      tick(dt) { if (this.next && (this.next.at -= dt) < 0) { const { id, to } = this.next; this.next = null; this.drop(id, to); } if (!this.touched && !this.held) { this.clock += dt; if (this.clock > 2.4) { this.clock = 0; this.hop(); } } },
      find(x, y) { for (let i = 0; i < N; i++) if (part[i] >= 0 && Math.abs(T.now[i * 9] - x) < unit * 0.62 && Math.abs(T.now[i * 9 + 1] - y) < unit * 0.62) return part[i]; return -1; },
      grab(x, y) { const id = this.find(x, y); if (id < 0) return false; this.touched = true; this.held = { id, x, y }; this.place(id, [0, 0, unit * 4]); return true; },
      drag(x, y) { if (this.held) this.place(this.held.id, [x - this.held.x, y - this.held.y, unit * 4]); },
      release(x) { if (!this.held) return; const { id, x: from } = this.held, card = this.cards[id], c = clamp(Math.round(card.c + (x - from) / ((this.cw + this.gap) * unit)), 0, this.cols - 1); this.held = null; this.drop(id, c === card.c || this.inside(c) < this.room ? c : card.c); },
    },
  };

  /* ---------- the wall that shows a real website ---------- */
  const screen = (print) => (box) => { const w = rows, h = columns, list = []; for (let i = 0; i < N; i++) { const x = i % w, y = Math.floor(i / w); if (y < h) list.push({ x, y, colour: 'white', print, u: x, v: y }); } lay({ w, h, list }, box, { thick: 0.5, gap: 0.004, loose: 0.008 }); };

  const api = {
    COLOUR, live, home, columns, rows, inflate, rgb,
    get unit() { return unit; }, get extent() { return extent; },
    build(name, box) {
      if (name === 'portrait') return wall(box);
      if (name.startsWith('screen')) return screen(+name.slice(6))(box);
      if (live[name]) return live[name].build(box);
      const logo = name.startsWith('skill:') ? window.LOGOS[name.slice(6)] : name.startsWith('link:') ? window.LINK_LOGOS[name.slice(5)] : null;
      return lay(pack(name, logo ? { box: [24, 24], layers: logo } : ART[name]()), box, name === 'star' ? { thick: 0.4 } : undefined);
    },
    /* A ring that runs over the tiles from a point. */
    rings: [], ripple(x, y, power = 1) { this.rings.push({ x, y, t: 0, power }); if (this.rings.length > 4) this.rings.shift(); },
  };
  return api;
};
