/* Ties the page to the tiles: which scene to build as you scroll, and what the buttons do. */
'use strict';
{
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 599px), (max-width: 899px) and (orientation: portrait)');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), solved = root.dataset.tiles;
  $$('.count').forEach((c) => { c.textContent = solved; });

  /* ---------- menu ---------- */
  const nav = $('#nav'), menu = $('.menu');
  const openMenu = (open) => { nav.classList.toggle('open', open); menu.setAttribute('aria-expanded', open); menu.textContent = open ? 'Close' : 'Menu'; };
  menu.addEventListener('click', () => openMenu(!nav.classList.contains('open')));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) openMenu(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { openMenu(false); menu.focus(); } });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('header')) openMenu(false); });

  /* ---------- the tiles ---------- */
  const canvas = $('#tiles'); let T = null, S = null;
  try { T = window.Tiles(canvas, +root.dataset.tiles); if (T) S = window.Scenes(T); } catch (problem) { console.warn('The tiles need WebGL 2, so the page shows pictures instead.', problem); T = null; }
  root.classList.toggle('tiles', !!T); if (!T) canvas.remove();

  const cues = $$('[data-scene]').filter((c) => T || !c.matches('.real')), rows = $$('.repo li'), names = $$('.names li'), sections = $$('main > section');
  let run = 0, W = 1, H = 1, view = 1, tops = [], spots = [], rowTops = [], current = null, scene = '', box = null, skill = 0, started = false;
  const focusLine = () => (narrow.matches ? view * 0.68 : view * 0.56);

  const measure = () => {
    const y = scrollY, up = (el) => el.getBoundingClientRect().top + y; view = innerHeight;
    // A section's first scene starts with the section itself. spots: where to scroll to see a scene, tops: where it begins.
    const first = cues.map((c) => { const s = c.closest('section[id]'); return $('[data-scene]', s) === c ? up(s) : null; });
    spots = cues.map((c, k) => first[k] ?? up(c) - (narrow.matches ? view * 0.4 : 0)); tops = cues.map((c, k) => (first[k] === null ? up(c) : first[k] + (narrow.matches ? view * 0.18 : 0)));
    rowTops = rows.map(up);
    if (!T) return; const w = canvas.clientWidth, h = canvas.clientHeight, sharp = Math.min(devicePixelRatio || 1, 2) * detail;
    if (w !== W || h !== H || Math.abs(sharp - T.density) > 0.01) { W = w; H = h; T.size(W, H, sharp); if (box) T.draw(false); wake(); } // changing the size empties the canvas
  };
  const frameOf = (cue) => { // the box on the stage a scene may fill, in the tiles' own coordinates
    const stage = $('.stage', cue.closest('.band')), r = stage.getBoundingClientRect(), phone = narrow.matches, low = view < 560 && !phone, top = phone ? 60 : low ? 64 : 108, bottom = phone ? 18 : low ? 20 : 44, side = phone ? 0.09 : 0.1;
    return { x: r.left + r.width / 2 - W / 2, y: H / 2 - (top + (r.height - top - bottom) / 2), w: r.width * (1 - side * 2), h: r.height - top - bottom, side: r.left + r.width / 2 > W * 0.55 ? 1 : r.left + r.width / 2 < W * 0.45 ? -1 : 0 };
  };

  let detail = 1, raf = 0, last = 0, moving = true, wasMoving = false, pointer = null, lean = [0, 0], idle = 0; const hub = [0, 0, 0], goal = [0, 0, 0];
  const wake = () => { if (T && box && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };

  /* Fly to a new scene. Tiles on the side they are heading to leave first, so the shape peels away. */
  const go = (name, cue, instantly) => { // instantly: no flight, for a new window size
    if (!T || (name === scene && !instantly)) return;
    const old = box, from = scene; box = frameOf(cue); scene = name; S.rings.length = 0; T.nudge.fill(0); T.wave.fill(0); S.build(name, box); goal[0] = box.x; goal[1] = box.y; $('.projects .stage').classList.toggle('grab', name === 'board');
    if (instantly || calm.matches) { if (calm.matches && name === 'house') S.live.house.to('leak'); T.place(); hub.splice(0, 2, box.x, box.y); lean = tiltFor(); wake(); return; }
    const dx = box.x - (old ? old.x : 0), across = Math.abs(dx) > 80, big = Math.max(box.w, box.h) * 0.55, quick = from.startsWith('skill:') && name.startsWith('skill:');
    T.fly((i, push) => {
      const o = i * 9, x = T.now[o] - (old ? old.x : 0), y = T.now[o + 1] - (old ? old.y : 0), a = Math.random(), b = Math.random(), k = quick ? 0.6 : 1;
      push[0] = (across ? Math.sign(dx) * 260 : -y * 1.5) + (a - 0.5) * 320 * k; push[1] = (across ? 220 : x * 1.5) + (b - 0.5) * 320 * k; push[2] = (500 + Math.random() * 1100) * k;
      push[3] = (Math.random() - 0.5) * 12 * k; push[4] = 0; push[5] = (Math.random() - 0.5) * 12 * k;
      const order = across ? 0.5 - (Math.sign(dx) * x) / (2 * big) : Math.hypot(x, y) / (1.5 * big);
      return clamp(order, 0, 1) * (quick ? 0.16 : 0.34) + a * 0.07;
    });
    wake();
  };
  // The wall goes up row by row the first time.
  const raise = () => {
    box = frameOf(cues[0]); scene = 'portrait'; S.build('portrait', box); hub.splice(0, 2, box.x, box.y); goal.splice(0, 2, box.x, box.y); lean = tiltFor();
    if (calm.matches) { T.place(); wake(); return; }
    for (let i = 0; i < T.count; i++) { const o = i * 9; T.now[o] = T.aim[o] = box.x + (Math.random() - 0.5) * W * 0.8; T.now[o + 1] = T.aim[o + 1] = H / 2 + 240 + Math.random() * H * 0.5; T.now[o + 2] = T.aim[o + 2] = 60 + Math.random() * 160; T.now[o + 3] = T.aim[o + 3] = (Math.random() - 0.5) * 8; T.now[o + 5] = T.aim[o + 5] = (Math.random() - 0.5) * 8; for (let k = 6; k < 9; k++) T.now[o + k] = T.aim[o + k] = S.unit * 0.45; }
    T.fly((i, push) => { push.fill(0); return ((S.home[i * 3 + 1] - box.y) / box.h + 0.5) * 1.15 + Math.random() * 0.16; });
    wake();
  };
  const tiltFor = () => { const flat = scene.startsWith('screen'), s = box.side || 0.45, p = pointer && !calm.matches ? pointer : null; return [-0.09 + (p ? ((p.y / view) - 0.5) * 0.16 : 0), -s * (flat ? 0.16 : narrow.matches ? 0.26 : 0.21) + (p ? ((p.x / W) - 0.5) * 0.2 : 0)]; };

  // On weak graphics the moving frames get fewer pixels. If that does not help, the screen itself is slow, so go back.
  const times = []; let before = 0, tuned = false;
  const watch = (ms) => {
    if (tuned || ms > 200) return; times.push(ms); if (times.length < 16) return; const mid = times.sort((a, b) => a - b)[8]; times.length = 0;
    if (before && mid > before * 0.9) { detail = Math.min(1, detail / 0.72); tuned = true; } else if (mid > 22 && detail > 0.5) { before = mid; detail *= 0.72; } else before = 0;
  };
  const draw = (still) => { const full = Math.min(devicePixelRatio || 1, 2), sharp = full * (still ? Math.max(detail, 0.72) : detail); if (sharp !== T.density) T.size(W, H, sharp); T.draw(still); };
  const loop = (t) => {
    const ms = t - last, dt = clamp(ms / 1000, 0.001, 0.05); last = t; raf = 0; const pull = 1 - Math.exp(-dt * 6);
    let busy = false; const want = tiltFor();
    for (let k = 0; k < 2; k++) { const d = want[k] - lean[k]; if (Math.abs(d) > 0.0004) { lean[k] += d * pull; busy = true; } const h = goal[k] - hub[k]; if (Math.abs(h) > 0.3) { hub[k] += h * pull; busy = true; } else hub[k] = goal[k]; }
    T.tilt = lean; T.hub = hub;
    const demo = S.live[scene]; if (demo?.tick && !calm.matches) demo.tick(dt);

    // The pointer lifts a small hill of tiles and a ring is a wave that runs outwards. Each tile also leans with the slope.
    const u = S.unit, rings = S.rings, on = pointer && !calm.matches, px = on ? pointer.x - W / 2 : 0, py = on ? H / 2 - pointer.y : 0, wide = 5.6 * u * u, thick = 3.2 * u;
    for (const r of rings) r.t += dt; while (rings[0] && rings[0].t > 1.7) rings.shift();
    const press = (to, o, z, sx, sy) => { if (z < 0.05) to[o] = to[o + 1] = to[o + 2] = 0; else { to[o] = z; to[o + 1] = Math.atan(sy); to[o + 2] = -Math.atan(sx); } };
    for (let i = 0, o = 0; i < T.count; i++, o += 3) {
      const X = S.home[o] - px, Y = S.home[o + 1] - py, h = on ? 2.3 * u * Math.exp(-(X * X + Y * Y) / (2 * wide)) : 0; press(T.nudge, o, h, (-h * X) / wide, (-h * Y) / wide);
      let z = 0, sx = 0, sy = 0;
      for (const r of rings) { const X = S.home[o] - r.x, Y = S.home[o + 1] - r.y, far = Math.hypot(X, Y) || 1, d = far - r.t * 760, h = 2.4 * u * r.power * Math.exp(-(d * d) / (thick * thick) - r.t * 1.5), slope = (-2 * d * h) / (thick * thick); z += h; sx += (slope * X) / far; sy += (slope * Y) / far; }
      press(T.wave, o, z, sx, sy);
    }
    if (rings.length) busy = true;
    if (T.step(dt)) busy = true;

    if (busy || T.dirty) { draw(false); wasMoving = true; idle = 0; watch(ms); }
    else if (wasMoving) { draw(true); wasMoving = false; }
    else idle += dt;
    if (idle > 7 && !calm.matches && !demo) { idle = 0; S.ripple(box.x - box.w / 2, box.y + box.h / 2, 0.45); }
    moving = busy; raf = requestAnimationFrame(loop);
    if (calm.matches && !busy && !wasMoving) { cancelAnimationFrame(raf); raf = 0; }
  };

  // Pages also report a "hover" when they scroll under a mouse that is standing still. Only a real movement counts.
  const hover = (el, act) => el.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !run && !(pointer && pointer.x === e.clientX && pointer.y === e.clientY)) act(); });

  /* ---------- skills ---------- */
  const usual = names.map((n) => $('button', n).dataset.skill);
  const pickSkill = (k, cue = $('[data-scene="skills"]')) => {
    if (k === skill && scene === 'skill:' + usual[k]) return; skill = k; names.forEach((n, j) => { n.classList.toggle('on', j === k); if (T) $('button', n).setAttribute('aria-pressed', j === k); });
    if (T && started && current === cue) go('skill:' + usual[k], cue);
  };
  names.forEach((n, k) => {
    const [r, g, b] = S ? S.rgb(window.LOGOS[usual[k]][0][0]) : [0.09, 0.1, 0.1], bright = r * 0.3 + g * 0.59 + b * 0.11 > 0.49; n.style.setProperty('--c', `rgb(${r * 255} ${g * 255} ${b * 255})`); if (bright) n.style.setProperty('--t', 'var(--ink)');
    const button = $('button', n); hover(button, () => pickSkill(k)); button.addEventListener('focus', () => pickSkill(k)); button.addEventListener('click', () => pickSkill(k));
  });

  /* ---------- open source ---------- */
  const groups = rows.map((r) => $$('.repo').indexOf(r.closest('.repo'))); if (S) S.live.sixteen.groups = groups;
  const pickRow = (k) => { rows.forEach((r, j) => r.classList.toggle('on', j === k)); if (S && scene === 'sixteen') { S.live.sixteen.pick(k); wake(); } else if (S) S.live.sixteen.at = k; };
  rows.forEach((r, k) => { const a = $('a', r); hover(a, () => pickRow(k)); a.addEventListener('focus', () => pickRow(k)); });

  /* ---------- scrolling chooses the scene ---------- */
  let settle = 0, lastRow = -2, lastStep = -1;
  const choose = () => {
    const y = scrollY + focusLine(); let k = 0; tops.forEach((t, j) => { if (y >= t) k = j; }); const cue = cues[k];
    const here = cue.closest('section[id]'), link = $(`nav a[href="#${here.id}"]`); $$('nav a').forEach((a) => (a === link ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    current = cue; const top = sections.filter((s) => s.offsetTop <= scrollY + 8).pop() || sections[0];
    const ground = getComputedStyle(top).getPropertyValue('--ground').trim().slice(1).match(/../g).map((c) => Math.round(parseInt(c, 16) * 0.917)); // the cement darkens it by this much
    $('meta[name="theme-color"]').content = `rgb(${ground})`; // a phone's address bar takes the section's colour
    if (cue.dataset.scene === 'skills') {
      const s = cue.closest('.skills'), step = clamp(Math.floor(((scrollY - spots[k]) / Math.max(1, s.offsetHeight - view)) * usual.length), 0, usual.length - 1);
      if (step !== lastStep || !scene.startsWith('skill:')) { lastStep = step; pickSkill(step); }
      return;
    }
    if (cue.dataset.scene === 'sixteen') { let r = -1; rowTops.forEach((t, j) => { if (y >= t) r = j; }); if (r !== lastRow) { lastRow = r; pickRow(r); } }
    go(cue.dataset.scene, cue);
  };
  const onScroll = () => { clearTimeout(settle); settle = setTimeout(choose, 60); const t = performance.now(); if (t - onScroll.at > 160) { onScroll.at = t; const speed = Math.abs(scrollY - onScroll.y) / 160; onScroll.y = scrollY; if (speed < 4) choose(); } };
  onScroll.at = 0; onScroll.y = 0;

  /* ---------- the four small demos ---------- */
  const trial = (name) => { const el = $(`[data-try="${name}"]`); return { say: (t) => { $('p', el).textContent = t; }, buttons: $$('button', el), el }; };
  if (S) {
    const { house, chat, wave, board } = S.live;
    const h = trial('house'), approve = h.buttons[0];
    board.calm = () => calm.matches;
    house.on = (state) => {
      h.say({ fine: 'You are the owner. An inspection is under way.', leak: 'The inspector found a leak in the roof. The repair waits for you.', fixed: 'You approved it, so the roof is repaired.' }[state]);
      approve.disabled = state === 'fine'; approve.textContent = state === 'fixed' ? 'Inspect again' : 'Approve repair'; wake();
    };
    approve.addEventListener('click', () => { if (scene !== 'house') return; if (house.state === 'leak') house.approve(); else house.again(); if (calm.matches && house.state === 'fine') house.to('leak'); wake(); });
    const c = trial('chat'); c.buttons.forEach((b, k) => b.addEventListener('click', () => { if (scene !== 'chat') return; const n = chat.ask(k); c.say(`${n} of ${chat.many} messages match, so only those go back to the model.`); wake(); }));
    const w = trial('wave'), [a, z] = $$('input', w.el), trim = () => { wave.from = a.value / 100; wave.to = z.value / 100; w.say(`Trim this clip: you are keeping ${z.value - a.value}% of it.`); if (scene === 'wave') wave.trim(wave.from, wave.to); wake(); }; [a, z].forEach((i) => i.addEventListener('input', trim)); trim();
    const d = trial('board'), stage = $('.projects .stage'); board.on = (n) => { d.say(`${n} deals won. Drag a deal towards the yellow column to win it.`); wake(); };
    d.buttons[0].addEventListener('click', () => { if (scene !== 'board') return; board.touched = true; board.hop(); wake(); });
    const at = (e) => { const x = e.clientX - W / 2, y = H / 2 - e.clientY; return [x, y]; };
    stage.addEventListener('pointerdown', (e) => { if (scene === 'board' && board.grab(...at(e))) { stage.setPointerCapture(e.pointerId); stage.classList.add('held'); wake(); } });
    stage.addEventListener('pointermove', (e) => { if (board.held) { board.drag(...at(e)); wake(); } });
    for (const end of ['pointerup', 'pointercancel']) stage.addEventListener(end, (e) => { if (board.held) { board.release(at(e)[0]); stage.classList.remove('held'); wake(); } });
  }

  /* ---------- pointer ---------- */
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { pointer = { x: e.clientX, y: e.clientY }; wake(); } }, { passive: true });
  document.addEventListener('pointerleave', () => { pointer = null; });
  addEventListener('click', (e) => { if (T && box && e.target.closest('.stage') && !S.live.board.held && !calm.matches) { S.ripple(e.clientX - W / 2, H / 2 - e.clientY); wake(); } });

  /* ---------- contact ---------- */
  const contact = $('#contact .words');
  const show = (name) => () => { if (current === contact) go(name, contact); }, calmDown = show('envelope');
  $$('.contact [data-link]').forEach((a) => { const see = show(a.dataset.link === 'resume' ? 'resume' : 'link:' + a.dataset.link); hover(a, see); a.addEventListener('focus', see); a.addEventListener('blur', calmDown); });
  for (const el of [$('.links'), $('.resume')]) el.addEventListener('pointerleave', calmDown);
  const copy = $('.copy'); let back = 0;
  copy.addEventListener('click', async () => {
    const mail = $('.mail').textContent.trim(); let ok = true;
    try { await navigator.clipboard.writeText(mail); } catch { const r = document.createRange(); r.selectNodeContents($('.mail a')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); ok = document.execCommand('copy'); if (ok) s.removeAllRanges(); }
    copy.textContent = ok ? 'Copied' : 'Press Ctrl+C'; if (ok && current === contact) go('tick', contact);
    clearTimeout(back); back = setTimeout(() => { copy.textContent = 'Copy the address'; if (current === contact && scene === 'tick') go('envelope', contact); }, 2600);
  });

  /* ---------- the 40-second version ---------- */
  const tour = $('.tour'), play = $('.play'), bar = $('i', tour);
  const top = (k) => spots[k];
  const stops = [
    [3.4, 'I’m Vikash Kumar, a student developer in Bangalore.', () => 0],
    [4.2, 'I study at Polaris School of Technology.', () => top(1)],
    [4.2, `I’ve solved ${solved} problems on CodeChef. Each tile is one of them.`, () => top(2)],
    [3.4, 'I tell true stories on YouTube, as Foundrill.', () => top(3)],
    [6.4, 'I work with 17 languages and tools.', (p) => top(4) + ($('.skills').offsetHeight - view) * (0.02 + Math.floor(p * 6) / 6 * 0.98)],
    [5.4, '16 of my pull requests are merged into open source.', (p) => rowTops[Math.floor(p * 3) * 5] - focusLine() + 20],
    [3.2, 'GroundPulse looks after a home when its owner lives far away.', () => top(6)],
    [3.0, 'Agent memory helps an AI remember long conversations.', () => top(8)],
    [3.0, 'MediaShift converts and trims audio and video.', () => top(9)],
    [3.0, 'Startup CRM keeps a small team’s deals moving.', () => top(11)],
    [3.0, 'I’m open to internships. Write to me!', () => top(12)],
  ];
  const whole = stops.reduce((a, s) => a + s[0], 0), LENGTH = 40;
  const stopTour = () => { if (!run) return; cancelAnimationFrame(run); run = 0; tour.hidden = true; root.style.scrollBehavior = ''; };
  const startTour = () => {
    stopTour(); tour.hidden = false; root.style.scrollBehavior = 'auto'; const t0 = performance.now(); let said = -1, y = scrollY, before = t0;
    const tick = (t) => {
      const s = ((t - t0) / 1000) * (whole / LENGTH), dt = Math.min(0.05, (t - before) / 1000); before = t; let sum = 0, k = 0; while (k < stops.length && s >= sum + stops[k][0]) sum += stops[k++][0];
      if (k >= stops.length) { stopTour(); return; }
      if (k !== said) { said = k; $('p', tour).textContent = stops[k][1]; }
      const aim = clamp(stops[k][2]((s - sum) / stops[k][0]), 0, document.body.scrollHeight - view); y = calm.matches ? aim : y + (aim - y) * (1 - Math.exp(-dt * 5.5)); if (Math.abs(aim - y) < 0.6) y = aim; scrollTo(0, y);
      bar.style.transform = `scaleX(${(t - t0) / 1000 / LENGTH})`; run = requestAnimationFrame(tick);
    };
    run = requestAnimationFrame(tick);
  };
  play.addEventListener('click', startTour); $('button', tour).addEventListener('click', stopTour);
  for (const e of ['wheel', 'touchmove']) addEventListener(e, stopTour, { passive: true });
  addEventListener('keydown', (e) => { if (['Escape', 'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key) && run && !e.target.closest?.('.tour')) stopTour(); if (e.key === 'Escape') stopTour(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopTour(); });

  /* ---------- start ---------- */
  const picture = (src) => new Promise((done) => { const im = new Image(); im.onload = () => done(im); im.onerror = () => done(null); im.src = src; });
  let size = '';
  const refit = () => { const key = innerWidth + 'x' + Math.round(innerHeight / 130) + narrow.matches; measure(); if (key !== size && T && started && current) { size = key; go(scene, current, true); } size = key; choose(); };
  new ResizeObserver(() => refit()).observe(document.body); addEventListener('resize', refit); addEventListener('scroll', onScroll, { passive: true });
  if (!S) { measure(); choose(); pickSkill(0); addEventListener('load', () => { measure(); choose(); }); }
  else {
    measure(); pickSkill(0);
    const font = Promise.race([document.fonts.load('900 64px "Mona Sans"').catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    Promise.all([picture(window.PICTURES.portrait), font]).then(([me]) => {
      if (me) { T.print(1, me, S.columns, S.rows); S.inflate(me); }
      measure(); started = true; if (scrollY + focusLine() < tops[1]) { current = cues[0]; raise(); } choose();
      // the pictures of the live sites can wait
      const s = document.createElement('script'); s.src = 'js/screens.js'; s.onload = async () => { const [a, b] = await Promise.all([picture(window.SCREENS.groundpulse), picture(window.SCREENS.mediashift)]); if (a) T.print(2, a, S.rows, S.columns); if (b) T.print(3, b, S.rows, S.columns); wake(); }; document.body.append(s);
    });
  }
  window.page = { get scene() { return scene; }, get moving() { return moving || wasMoving; }, get tiles() { return T; }, get scenes() { return S; }, startTour, stopTour };
}
