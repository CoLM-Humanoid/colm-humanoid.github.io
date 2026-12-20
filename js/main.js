(async () => {
const CLIPS = [
  ['sub12_woodchair_000', 'Pull chair'], ['sub11_trashcan_006', 'Carry trash can'], ['sub10_floorlamp_005', 'Carry floor lamp'],
  ['sub15_largetable_000', 'Pull table'], ['sub12_largebox_054', 'Kick box'], ['sub12_plasticbox_000', 'Push crate'],
  ['sub4_whitechair_015', 'Chair overhead'], ['sub9_monitor_066', 'Rotate monitor'], ['sub1_tripod_118', 'Lay tripod down'],
  ['sub5_suitcase_042', 'Carry suitcase'], ['sub12_largebox_087', 'Push then pull'], ['sub6_largetable_048', 'Push & drag table'],
  ['sub7_smallbox_039', 'Kick small box'], ['sub16_clothesstand_010', 'Pull clothes stand'], ['sub12_smalltable_056', 'Push small table'],
  ['sub12_woodchair_024', 'Carry chair'], ['sub1_floorlamp_018', 'Carry lamp'], ['sub16_trashcan_005', 'Carry bin'],
];

// Preserve the original full motion wall and start its data requests before the CDN modules.
const HERO_SMALL = innerWidth < 800;
const HERO_IDS = (HERO_SMALL ? CLIPS.slice(0, 8) : CLIPS).map(c => c[0]);
{
  const { fetchJSON, fetchBin } = COLM.assets;
  Promise.all([
    fetchJSON('assets/g1/robot.json'), fetchBin('assets/g1/robot.bin'),
    ...HERO_IDS.map(id => fetchJSON(`assets/clips/${id}/clip.json`).then(info =>
      Promise.all([fetchBin(info.object_mesh), fetchBin(`assets/clips/${id}/${info.methods.ours.file}`)]))),
  ]).catch(() => {}); // The visible panel provides retry if a preload fails.
}

const { initTables, initChart } = COLM.data;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const log = (...a) => console.log('%c[colm]', 'color:#5ce1e6', ...a);

// ================================================================= chrome
function initChrome() {
  const syncMotion = () => {
    document.documentElement.classList.toggle('background-paused', !COLM.motion.playing);
  };
  addEventListener('colm-motion', syncMotion); syncMotion();
  const syncStates = () => {
    $$('.seg button, .gal-chips button, .rw-views button, .rw-item, #gal-field').forEach(button =>
      button.setAttribute('aria-pressed', String(button.classList.contains('on'))));
  };
  new MutationObserver(syncStates).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  syncStates();
  const nav = $('#nav'), prog = $('#progress');
  const links = $$('.nav-links a');
  const secs = links.map(a => $(a.getAttribute('href')));
  const onScroll = () => {
    const y = scrollY, h = document.documentElement.scrollHeight - innerHeight;
    nav.classList.toggle('solid', y > 40);
    prog.style.width = `${(100 * y / h).toFixed(2)}%`;
    let cur = -1;
    secs.forEach((s, i) => { if (s.getBoundingClientRect().top < innerHeight * 0.4) cur = i; });
    links.forEach((a, i) => a.classList.toggle('active', i === cur));
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // hero counters
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) $$('[data-count]').forEach(el => {
    const end = +el.dataset.count, dec = +(el.dataset.dec || 0), suf = el.dataset.suffix || '';
    const t0 = performance.now() + 500, dur = 1600;
    const step = (now) => {
      const k = Math.min(1, Math.max(0, (now - t0) / dur)), e = 1 - Math.pow(1 - k, 4);
      el.textContent = (end * e).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suf;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  $$('.pillar').forEach(p => p.addEventListener('pointermove', e => {
    const r = p.getBoundingClientRect();
    p.style.setProperty('--mx', `${e.clientX - r.left}px`); p.style.setProperty('--my', `${e.clientY - r.top}px`);
  }));

  const lb = $('#lightbox');
  let previousFocus;
  const close = () => { lb.classList.remove('on'); previousFocus?.focus(); };
  $$('.zoomable img').forEach(img => {
    img.tabIndex = 0;
    img.setAttribute('role', 'button');
    img.setAttribute('aria-label', `Enlarge: ${img.alt}`);
    const open = () => {
      previousFocus = img;
      Object.assign(lb.querySelector('img'), { src: img.src, alt: img.alt });
      lb.classList.add('on'); lb.querySelector('button').focus();
    };
    img.addEventListener('click', open);
    img.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  });
  lb.addEventListener('click', close);
  lb.addEventListener('keydown', e => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { e.preventDefault(); lb.querySelector('button').focus(); }
  });

  // Selection + execCommand: the async Clipboard API is not granted inside the sandboxed page.
  $('#copy-bib').addEventListener('click', (e) => {
    const range = document.createRange(); range.selectNodeContents($('#bib-text'));
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
    const ok = document.execCommand('copy');
    e.target.textContent = ok ? 'Copied' : 'Selected — press Ctrl+C';
    setTimeout(() => { e.target.textContent = 'Copy'; }, 2000);
  });
}

// ================================================================= real world
const RW = [
  // success rates: paper Fig. real-world deployment, 20 trials per task
  { id: 'carry_box_desk', title: 'Carry Box → Desk', sub: 'target pose on the desk', contact: 'two hands', sr: 100, views: ['v2', 'v1'] },
  { id: 'carry_box_cab', title: 'Carry Box → Cabinet', sub: 'target pose on the cabinet', contact: 'two hands', sr: 90, views: ['v2', 'v1'] },
  { id: 'carry_box_bed', title: 'Carry Box → Bed', sub: 'target pose on the bed', contact: 'two hands', sr: 90, views: ['v2', 'v1'] },
  { id: 'carry_tripod', title: 'Carry Tripod', sub: 'thin, tall object held upright', contact: 'hand grasp', sr: 100, views: ['v2', 'v1'] },
  { id: 'kick_box', title: 'Kick Box', sub: 'foot-mediated interaction', contact: 'foot', sr: 90, views: ['v2'] },
  { id: 'sit', title: 'Sit Down', sub: 'turn, approach and sit down', contact: 'pelvis', sr: 85, views: ['v2'] },
];
function initRealWorld() {
  const video = $('#rw-video'), list = $('#rw-list'), views = $('#rw-views'), title = $('#rw-title'), bar = $('#rw-bar');
  let cur = null, view = 'v2', visible = false;
  const loadVideo = () => {
    const src = `assets/video/${cur.id}_${view}.mp4?v=${COLM_V}`;
    if (video.getAttribute('src') !== src) video.src = src;
    if (COLM.motion.playing) video.play().catch(() => {});
  };
  const VIEWNAME = { v2: 'Front', v1: 'Overhead' };
  const play = (item, v) => {
    cur = item; view = item.views.includes(v) ? v : item.views[0];
    video.poster = `assets/img/poster_${item.id}.jpg?v=${COLM_V}`;
    if (visible) loadVideo();
    title.innerHTML = `${item.title}<small>${item.sub} · success ${item.sr}% over 20 trials</small>`;
    views.innerHTML = item.views.map(k => `<button data-v="${k}" class="${k === view ? 'on' : ''}">${VIEWNAME[k]}</button>`).join('');
    $$('.rw-item', list).forEach(b => b.classList.toggle('on', b.dataset.id === item.id));
    log('real-world', item.id, view);
  };
  list.innerHTML = RW.map(r => `<button class="rw-item" data-id="${r.id}">
      <img src="assets/img/poster_${r.id}.jpg?v=${COLM_V}" alt="" loading="lazy">
      <div><b>${r.title}</b><span>${r.sub}</span><i class="pill">${r.contact}</i><i class="pill sr">SR ${r.sr}%</i></div></button>`).join('');
  list.addEventListener('click', e => { const b = e.target.closest('.rw-item'); if (b) play(RW.find(r => r.id === b.dataset.id), view); });
  views.addEventListener('click', e => { const b = e.target.closest('button'); if (b) play(cur, b.dataset.v); });
  video.addEventListener('timeupdate', () => { bar.style.width = `${100 * video.currentTime / (video.duration || 1)}%`; });
  play(RW[0], 'v2');
  // pause offscreen
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) loadVideo(); else video.pause(); }).observe(video);
}

// reference-vs-reality before/after slider
function initAR() {
  const cmp = $('#ar-cmp'), a = $('.ar-a', cmp), b = $('.ar-b', cmp);
  let dragging = false, touched = false, visible = false, sweeping = false;
  const set = (x) => {
    const value = Math.round(Math.max(0, Math.min(100, x)));
    cmp.style.setProperty('--x', `${value}%`);
    cmp.setAttribute('aria-valuenow', value);
    cmp.setAttribute('aria-valuetext', `${value}% generated reference`);
  };
  cmp.addEventListener('keydown', e => {
    const value = +cmp.getAttribute('aria-valuenow');
    const next = { ArrowLeft: value - 5, ArrowRight: value + 5, Home: 0, End: 100 }[e.key];
    if (next !== undefined) { e.preventDefault(); touched = true; set(next); }
  });
  const at = (e) => { const r = cmp.getBoundingClientRect(); set(100 * (e.clientX - r.left) / r.width); };
  cmp.addEventListener('pointerdown', e => { dragging = touched = true; cmp.setPointerCapture(e.pointerId); at(e); });
  cmp.addEventListener('pointermove', e => { if (dragging) at(e); });
  cmp.addEventListener('pointerup', () => { dragging = false; });
  cmp.addEventListener('pointercancel', () => { dragging = false; });
  // idle sweep until the first interaction
  const t0 = performance.now();
  const sweep = (now) => {
    if (touched || !visible || !COLM.motion.playing || document.hidden) { sweeping = false; return; }
    set(50 + 28 * Math.sin((now - t0) / 1400)); requestAnimationFrame(sweep);
  };
  const startSweep = () => {
    if (!sweeping && !touched && visible && COLM.motion.playing && !document.hidden) { sweeping = true; requestAnimationFrame(sweep); }
  };
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; startSweep(); }).observe(cmp);
  addEventListener('colm-motion', startSweep); addEventListener('visibilitychange', startSweep);
  $('#ar-tabs').addEventListener('click', e => {
    const k = e.target.closest('button')?.dataset.k; if (!k) return;
    $$('#ar-tabs button').forEach(x => x.classList.toggle('on', x.dataset.k === k));
    a.src = `assets/img/ar/${k}_ref.webp?v=${COLM_V}`; b.src = `assets/img/ar/${k}_real.webp?v=${COLM_V}`;
  });
}

// ================================================================= player widget
function makePlayer(host, { onToggle, onSeek, extra = '' }) {
  host.innerHTML = `<button class="play" aria-label="play/pause"></button>
    <input type="range" aria-label="Motion playback position" min="0" max="1000" value="0">
    <span class="time">0.0 / 0.0 s</span>${extra}`;
  const btn = $('.play', host), rng = $('input', host), time = $('.time', host);
  const ICON = { play: '<svg viewBox="0 0 16 16"><path d="M4 2l10 6-10 6z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 16 16"><path d="M3 2h4v12H3zM9 2h4v12H9z" fill="currentColor"/></svg>' };
  let dragging = false;
  btn.addEventListener('click', onToggle);
  rng.addEventListener('input', () => { dragging = true; onSeek(rng.value / 1000); });
  rng.addEventListener('change', () => { dragging = false; });
  return {
    setPlaying(p) { btn.innerHTML = p ? ICON.pause : ICON.play; btn.setAttribute('aria-label', p ? 'Pause motion' : 'Play motion'); },
    update(t, dur) {
      if (!dragging) rng.value = Math.round(1000 * t / dur);
      rng.style.setProperty('--p', `${(100 * t / dur).toFixed(2)}%`);
      time.textContent = `${t.toFixed(1)} / ${dur.toFixed(1)} s`;
    },
  };
}

// camera azimuth for a motion: look across the pelvis travel, from the side the robot faces at t=0
function autoAzimuth(data, G, T) {
  const a = rootAt(data, G, 0), b = rootAt(data, G, T - 1);
  const yaw0 = yawAt(data, G, 0);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (Math.hypot(dx, dy) < 0.5) return yaw0 + 0.85;
  const t = Math.atan2(dy, dx);
  const c1 = t + Math.PI / 2, c2 = t - Math.PI / 2;
  const pick = Math.cos(c1 - yaw0) > Math.cos(c2 - yaw0) ? c1 : c2;
  const f = yaw0 + 0.6;  // blend as unit vectors (angles wrap)
  return Math.atan2(0.75 * Math.sin(pick) + 0.25 * Math.sin(f), 0.75 * Math.cos(pick) + 0.25 * Math.cos(f));
}

function framePoints(data, G, T, objIdx, objR = 0.3) {
  const pts = [];
  for (let t = 0; t < T; t = t === T - 1 ? T : Math.min(t + 6, T - 1)) {
    pts.push(rootAt(data, G, t));
    objIdx.forEach(g => {
      const o = (t * G + g) * 7, x = data[o] / 1000, y = data[o + 1] / 1000, z = data[o + 2] / 1000;
      pts.push([x, y, z], [x + objR, y, z], [x - objR, y, z], [x, y + objR, z], [x, y - objR, z]);
    });
  }
  return pts;
}

// ================================================================= hero: live grid of generated motions
// Original full motion wall: desktop 32 cells / 18 clips, mobile 8 cells / 8 clips.
async function initHero(R, robot) {
  // wait for every clip, then place all of them at once and fade the cover away
  const t0 = performance.now();
  const cap = $('#hero-cap'), capText = cap.textContent;
  let nDone = 0;
  cap.textContent = `Loading generated motions · 0 / ${HERO_IDS.length}`;
  const loaded = new Map(await Promise.all(HERO_IDS.map(async id => {
    const clip = await loadClip(id, { methods: ['ours'] });
    cap.textContent = `Loading generated motions · ${++nDone} / ${HERO_IDS.length}`;
    return [id, clip];
  })));
  cap.textContent = capText;
  const host = $('#hero-view');
  const stage = makeStage({ radius: 60 });
  stage.scene.fog = new THREE.Fog(0xeef1f5, 14, 34);
  stage.key.shadow.mapSize.set(2048, 2048);
  const view = R.addView(host, stage, { fov: 30, zoom: false });
  view.controls.enablePan = false;
  view.animating = () => COLM.motion.playing;
  // Reuse loaded clips at different phases without additional downloads.
  const small = HERO_SMALL;
  const cols = small ? 4 : 8, nCells = small ? 8 : 32, SP = 3.1;
  const ids = Array.from({ length: nCells }, (_, i) => HERO_IDS[i % HERO_IDS.length]);
  const rows = Math.ceil(ids.length / cols), framedRows = small ? rows : 3;
  // grid centre sits right of the page centre, so the left third stays calm behind the title
  const cell = (i) => [((i % cols) - (cols - 1) / 2) * SP, (Math.floor(i / cols) - (rows - 1) / 2) * SP * 0.95];
  // Restore the original framing on the right six desktop columns.
  const framed = small ? cols : 6;
  // ...and on the 3 front rows; the extra back row fills the top of the screen
  const pts = ids.map((_, i) => [...cell(i), 0.4]).filter((_, i) => i % cols >= cols - framed && Math.floor(i / cols) < framedRows);
  const az = -Math.PI / 2 - 0.55;
  frameCamera(view, pts, az, { elev: 0.5, margin: 0.78, head: 0.9 });
  const home = { pos: view.camera.position.clone(), target: view.controls.target.clone() };
  const fwd = home.target.clone().sub(home.pos).normalize();
  const shift = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(-SP * 0.9);
  view.camera.position.copy(home.pos).add(shift); view.controls.target.copy(home.target).add(shift);
  view.home = { pos: view.camera.position.clone(), target: view.controls.target.clone() };
  const key = stage.key, s = SP * cols * 0.7;
  Object.assign(key.shadow.camera, { left: -s, right: s, top: s, bottom: -s }); key.shadow.camera.updateProjectionMatrix();

  const cells = [];
  let visible = true, t = 0, userMoved = false;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(host);
  view.controls.addEventListener('start', () => { userMoved = true; });
  R.tickers.add(dt => {
    if (!visible || !COLM.motion.playing || document.hidden) return;
    t += dt;
    cells.forEach(c => {
      const f = Math.floor((t + c.phase) * c.fps) % (c.T + 20);  // short hold at the end of each loop
      c.rig.setFrame(c.data, c.G, Math.min(c.T - 1, f));
    });
    if (!userMoved) {  // slow drift until the viewer takes over
      const o = view.home.pos.clone().sub(view.home.target);
      o.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.12 * Math.sin(t * 0.07));
      view.camera.position.copy(view.home.target).add(o);
    }
  });
  log('hero', `${loaded.size} clips loaded in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  for (let i = 0; i < ids.length; i++) {
    const clip = loaded.get(ids[i]);
    const { info, objGeos, motions, robotIdx } = clip;
    const data = motions.ours, T = info.methods.ours.T, G = info.G;
    const objIdx = info.objects.map(o => o.geom);
    // recentre the motion on its own footprint, then drop it into its cell
    let cx = 0, cy = 0;
    for (let f = 0; f < T; f++) { const r = rootAt(data, G, f); cx += r[0] / T; cy += r[1] / T; }
    const rig = new Rig(robot, stage.world, { objGeos, objGeomIdx: objIdx, robotIdx });
    const [gx, gy] = cell(i);
    rig.group.position.set(gx - cx, gy - cy, 0);
    rig.setFrame(data, G, 0);
    cells.push({ rig, data, T, G, fps: info.fps, phase: Math.random() * T / info.fps });
  }
  t = 0;
  requestAnimationFrame(() => $('#hero-cover').classList.add('gone'));
  log('hero', `${cells.length} live clips`);
}

// ================================================================= generation gallery
const METHODS = [
  { k: 'ours', name: 'CoLM (Ours)', ours: true },
  { k: 'ours_human', name: 'Ours (Human) + Retarget' },
  { k: 'chois', name: 'CHOIS + Retarget' },
  { k: 'kimodo', name: 'Kimodo' },
  { k: 'dreamcontrol', name: 'DreamControl' },
  { k: 'gt', name: 'Ground Truth' },
];
const pretty = s => s.replace(/woodchair/g, 'wooden chair').replace(/whitechair/g, 'white chair').replace(/trashcan/g, 'trash can')
  .replace(/floorlamp/g, 'floor lamp').replace(/largebox/g, 'large box').replace(/smallbox/g, 'small box')
  .replace(/plasticbox/g, 'plastic box').replace(/largetable/g, 'large table').replace(/smalltable/g, 'small table')
  .replace(/clothesstand/g, 'clothes stand');

// A synchronized group of views that replay several motions of one clip.
class ClipGroup {
  constructor(R, robot, host, specs, { loop = true } = {}) {
    this.R = R; this.robot = robot; this.specs = specs;
    this.views = specs.map(s => {
      const el = document.createElement('div');
      el.className = 'view' + (s.ours ? ' ours' : '');
      el.innerHTML = `<div class="view-label">${s.name}</div>${s.sub ? `<div class="view-sub">${s.sub}</div>` : ''}`;
      host.appendChild(el);
      const stage = makeStage();
      return { spec: s, el, stage, view: R.addView(el, stage) };
    });
    syncControls(this.views.map(v => v.view));
    this.views.forEach(v => { v.view.animating = () => this.playing; });
    this.t = 0; this.playing = COLM.motion.playing; this.speed = 1; this.loop = loop; this.dur = 1; this.clip = null;
    this.visible = false;
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; }).observe(host);
    R.tickers.add(dt => this.tick(dt));
  }
  setField(on) {
    this.showField = on;
    this.views.forEach(v => { if (v.field) v.field.visible = on; });
  }
  async setClip(id, prepared) {
    const request = this.request = (this.request || 0) + 1;
    const clip = prepared || await loadClip(id);
    if (request !== this.request) return null;
    this.clip = clip;
    const { info, objGeos, motions, robotIdx } = clip;
    const objIdx = info.objects.map(o => o.geom);
    const objR = Math.max(...objGeos.map(g => { g.computeBoundingSphere(); return g.boundingSphere.radius; })) * 0.8;
    this.objR = objR;
    let Tmax = 0;
    this.views.forEach(v => {
      if (v.rig) v.stage.world.remove(v.rig.group);
      v.extras?.forEach(o => v.stage.world.remove(o));
      v.extras = [];
      const data = motions[v.spec.k];
      const T = info.methods[v.spec.k].T;
      v.data = data; v.T = T; Tmax = Math.max(Tmax, T);
      v.rig = new Rig(this.robot, v.stage.world, { objGeos, objGeomIdx: objIdx, robotIdx });
      v.rig.setFrame(data, info.G, 0);
      if (v.field) v.stage.world.remove(v.field.group);
      v.field = new FieldOverlay(v.stage.world, fieldKeypoints(this.robot, robotIdx), objIdx[0], objGeos[0]);
      v.field.visible = !!this.showField;
      const ref = motions.gt ? { d: motions.gt, T: info.methods.gt.T } : { d: data, T };
      const rel = autoAzimuth(ref.d, info.G, ref.T) - yawAt(ref.d, info.G, 0);
      frameCamera(v.view, framePoints(data, info.G, T, objIdx, objR), yawAt(data, info.G, 0) + rel);
    });
    this.fps = info.fps; this.G = info.G;
    this.dur = Tmax / info.fps;
    this.t = 0;
    this.R.requestFrame();
    log('clip', id, `${Tmax} frames`);
    return clip;
  }
  tick(dt) {
    if (!this.clip || !this.visible) return;
    if (this.playing) {
      this.t += dt * this.speed;
      if (this.t > this.dur + 0.8) this.t = 0;   // short hold on the last frame, then loop
    }
    const tt = Math.min(this.t, this.dur);
    this.views.forEach(v => {
      const f = Math.min(v.T - 1, Math.floor(tt * this.fps));
      v.rig.setFrame(v.data, this.G, f);
      v.field?.update(v.data, this.G, f);
      v.onFrame?.(f);
    });
    this.onTick?.(tt, this.dur);
  }
}

async function initGallery(R, robot) {
  const chips = $('#gal-chips'), grid = $('#gal-grid'), text = $('#gal-text');
  const group = new ClipGroup(R, robot, grid, METHODS);
  const player = makePlayer($('#gal-player'), {
    onToggle: () => { group.playing = !group.playing; player.setPlaying(group.playing); R.requestFrame(); },
    onSeek: (k) => { group.t = k * group.dur; R.requestFrame(); },
    extra: `<div class="seg" id="gal-speed"><button data-s="0.5">0.5×</button><button data-s="1" class="on">1×</button><button data-s="2">2×</button></div>
            <button class="icon-btn" id="gal-field" title="Overlay the interaction field (15 body keypoints, 24 object samples)">Interaction field</button>
            <button class="icon-btn" id="gal-reset">Reset view</button>`,
  });
  player.setPlaying(group.playing);
  group.onTick = (t, d) => player.update(t, d);
  $('#gal-speed').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    group.speed = +b.dataset.s; $$('#gal-speed button').forEach(x => x.classList.toggle('on', x === b));
  });
  $('#gal-reset').addEventListener('click', () => group.views.forEach(v => resetCamera(v.view)));
  $('#gal-field').addEventListener('click', e => {
    const on = !group.showField; group.setField(on); e.target.classList.toggle('on', on);
    R.requestFrame();
    log('interaction field overlay', on);
  });
  chips.innerHTML = CLIPS.map(([id, name], i) => `<button data-id="${id}" class="${i ? '' : 'on'}">${name}</button>`).join('');
  let selection = 0;
  const status = document.createElement('div'); status.className = 'load-status'; status.setAttribute('role', 'status');
  chips.after(status);
  const select = async (id) => {
    const current = ++selection;
    $$('button', chips).forEach(b => b.classList.toggle('on', b.dataset.id === id));
    grid.setAttribute('aria-busy', 'true'); grid.style.visibility = 'hidden';
    status.textContent = 'Loading selected motion…'; text.style.opacity = .6;
    try {
      const clip = await group.setClip(id);
      if (current !== selection || !clip) return;
      text.textContent = `“${pretty(clip.info.text)}”`; status.textContent = '';
      grid.style.visibility = ''; text.style.opacity = 1;
    } catch (error) {
      if (current !== selection) return;
      text.textContent = 'This motion could not load.'; text.style.opacity = 1;
      showRetry(status, 'Check your connection and retry this motion.', () => select(id));
    } finally { if (current === selection) grid.setAttribute('aria-busy', 'false'); }
  };
  chips.addEventListener('click', e => { const b = e.target.closest('button'); if (b) select(b.dataset.id); });
  await select(CLIPS[0][0]);
}

// ================================================================= control modes
function objectTarget(geo) {
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x1683a8,
    transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide,
    roughness: 1, metalness: 0 }));
}
function poseFrom(data, G, g, t, obj3d) {
  const o = (t * G + g) * 7;
  obj3d.position.set(data[o] / 1000, data[o + 1] / 1000, data[o + 2] / 1000);
  obj3d.quaternion.set(data[o + 4] / 32767, data[o + 5] / 32767, data[o + 6] / 32767, data[o + 3] / 32767).normalize();
}
function pathLine(raw, color = 0x1683a8) {
  // drop near-duplicate samples (a resting object) or the spline tangents go NaN
  const pts = [raw[0]];
  raw.forEach(p => { const q = pts[pts.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 0.02) pts.push(p); });
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, Math.max(16, pts.length), 0.012, 6, false);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }));
}

async function initModes(R, robot) {
  const initialClip = await loadClip('control_modes');
  const grid = $('#modes-grid');
  const specs = [
    { k: 'none', name: 'No spatial control' },
    { k: 'endpoints', name: 'Target pose' },
    { k: 'full', name: 'Full trajectory' },
  ];
  const group = new ClipGroup(R, robot, grid, specs);
  const player = makePlayer($('#modes-player'), {
    onToggle: () => { group.playing = !group.playing; player.setPlaying(group.playing); R.requestFrame(); },
    onSeek: (k) => { group.t = k * group.dur; R.requestFrame(); },
    extra: `<button class="icon-btn" id="modes-reset">Reset view</button>`,
  });
  player.setPlaying(group.playing);
  group.onTick = (t, d) => player.update(t, d);
  $('#modes-reset').addEventListener('click', () => group.views.forEach(v => resetCamera(v.view)));
  const clip = await group.setClip('control_modes', initialClip);
  const { info, motions, objGeos } = clip;
  const g = info.objects[0].geom, G = info.G;
  // commands, recovered from the outputs themselves (constraints hold exactly by construction)
  const target = objectTarget(objGeos[0]);
  poseFrom(motions.endpoints, G, g, info.methods.endpoints.T - 1, target);
  const Tf = info.methods.full.T, path = [];
  for (let t = 0; t < Tf; t += 2) { const o = (t * G + g) * 7; path.push([motions.full[o] / 1000, motions.full[o + 1] / 1000, motions.full[o + 2] / 1000]); }
  const fullTarget = objectTarget(objGeos[0]);
  poseFrom(motions.full, G, g, Tf - 1, fullTarget);
  group.views[1].stage.world.add(target);
  group.views[2].stage.world.add(pathLine(path), fullTarget);
  // Same camera for all three rows: frame on the union so displacement reads as displacement.
  const pts = [];
  specs.forEach(s => pts.push(...framePoints(motions[s.k], G, info.methods[s.k].T, [g], group.objR)));
  const az = autoAzimuth(motions.full, G, Tf);
  group.views.forEach(v => frameCamera(v.view, pts, az, { elev: 0.38, margin: 1.35 }));
}

// ================================================================= letters showcase
async function initLetters(R, robot) {
  const host = $('#letters-view');
  const [info, rbuf, obuf] = await Promise.all([
    fetchJSON('assets/letters/letters.json'), fetchBin('assets/letters/robot.bin'), fetchBin('assets/letters/object.bin'),
  ]);
  $('.loading', host)?.remove();
  const data = new Int16Array(rbuf);
  const { S, T, G, fps } = info;
  const geos = {};
  info.meshes.forEach(m => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(obuf, m.v_off, m.v_n * 3), 3));
    geo.setIndex(new THREE.BufferAttribute(new (m.i16 ? Uint16Array : Uint32Array)(obuf, m.i_off, m.i_n), 1));
    geo.computeVertexNormals(); geo.computeBoundingBox();
    geos[m.name] = geo;
  });
  const stage = makeStage({ radius: 60 });
  const view = R.addView(host, stage, { fov: 30 });
  const hud = document.createElement('div');
  hud.className = 'letters-hud';
  hud.innerHTML = `<span>placed <b id="lt-n">0</b> / ${S}</span><span>speed <b id="lt-s">4×</b></span>`;
  host.appendChild(hud);

  // per-letter segment schedules
  const letters = info.letters.map(l => {
    const segs = info.segments.map((s, i) => ({ ...s, i })).filter(s => s.letter === l.letter).sort((a, b) => a.order - b.order);
    let acc = 0;
    segs.forEach(s => { s.t0 = acc; acc += s.len / fps; });
    return { ...l, segs, dur: acc };
  });
  const DUR = Math.max(...letters.map(l => l.dur));
  const robotRigs = letters.map(() => new Rig(robot, stage.world));
  const tint = { smalltable: 0xe0b27a, suitcase: 0xc98f5e, largebox: 0xd8a66a, plasticbox: 0xdcb88c };
  // Reuse each object's actual mesh at its target pose, including table legs and crate openings.
  const goalFill = new THREE.MeshStandardMaterial({ color: 0x1683a8, transparent: true,
    opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
  const objs = info.segments.map(s => {
    const m = new THREE.Mesh(geos[s.object], material('object', { color: tint[s.object] }));
    m.castShadow = true; m.receiveShadow = true; m.visible = false;
    stage.world.add(m);
    const cage = new THREE.Group();
    cage.add(new THREE.Mesh(geos[s.object], goalFill));
    cage.position.set(s.goal[0], s.goal[1], s.goal[2]);
    cage.quaternion.set(s.goal[4], s.goal[5], s.goal[6], s.goal[3]);
    stage.world.add(cage);
    return { m, cage };
  });
  const setObj = (m, p) => { m.position.set(p[0], p[1], p[2]); m.quaternion.set(p[4], p[5], p[6], p[3]); };

  // camera presets on the whole word
  const pts = info.segments.flatMap(s => [s.goal.slice(0, 3), s.obj[0].slice(0, 3)]);
  // word runs along -y with glyph 'up' = +x, so read it from the -x side
  const cams = { persp: { az: Math.PI + 0.3, elev: 0.75, margin: 1.02 },
    top: { az: Math.PI, elev: 1.5, margin: 1.02 }, low: { az: Math.PI + 0.55, elev: 0.25, margin: 1.0 } };
  const setCam = (k) => frameCamera(view, pts, cams[k].az, { elev: cams[k].elev, margin: cams[k].margin, head: 0.3 });
  setCam('persp');
  stage.key.shadow.mapSize.set(2048, 2048);
  $('#letters-cam').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    $$('#letters-cam button').forEach(x => x.classList.toggle('on', x === b)); setCam(b.dataset.cam);
  });

  let t = 0, playing = COLM.motion.playing, speed = 4, visible = false;
  view.animating = () => playing;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(host);
  const player = makePlayer($('#letters-player'), {
    onToggle: () => { playing = !playing; player.setPlaying(playing); R.requestFrame(); },
    onSeek: (k) => { t = k * DUR; R.requestFrame(); },
    extra: `<div class="seg" id="lt-speed"><button data-s="1">1×</button><button data-s="4" class="on">4×</button><button data-s="8">8×</button><button data-s="16">16×</button></div>`,
  });
  player.setPlaying(playing);
  $('#lt-speed').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    speed = +b.dataset.s; $('#lt-s').textContent = `${speed}×`;
    $$('#lt-speed button').forEach(x => x.classList.toggle('on', x === b));
  });
  const nEl = $('#lt-n');
  R.tickers.add(dt => {
    if (!visible) return;
    if (playing) { t += dt * speed; if (t > DUR + 4) t = 0; }
    const tt = Math.min(t, DUR);
    let placed = 0;
    letters.forEach((L, li) => {
      let cur = L.segs.findIndex(s => tt < s.t0 + s.len / fps);
      if (cur < 0) cur = L.segs.length - 1;
      L.segs.forEach((s, k) => {
        const o = objs[s.i];
        if (k < cur || (k === cur && tt >= s.t0 + s.len / fps)) {
          o.m.visible = true; setObj(o.m, s.obj[s.len - 1]); o.cage.visible = false; placed++;
        } else if (k === cur) {
          const f = Math.min(s.len - 1, Math.floor((tt - s.t0) * fps));
          o.m.visible = true; setObj(o.m, s.obj[f]); o.cage.visible = true;
        } else { o.m.visible = false; o.cage.visible = true; }
      });
      const s = L.segs[cur];
      const f = Math.min(s.len - 1, Math.max(0, Math.floor((tt - s.t0) * fps)));
      const sub = data.subarray((s.i * T) * G * 7, (s.i + 1) * T * G * 7);
      robotRigs[li].setFrame(sub, G, f);
    });
    nEl.textContent = placed;
    player.update(tt, DUR);
  });
  log('letters', `${S} segments, ${DUR.toFixed(0)} s`);
}

function showRetry(host, message, retry) {
  host.replaceChildren();
  const text = document.createElement('span'); text.textContent = message;
  const button = document.createElement('button'); button.className = 'icon-btn'; button.textContent = 'Retry';
  button.addEventListener('click', retry); host.append(text, button);
}
async function loadPanel(host, start) {
  let status = host.querySelector(':scope > .panel-status');
  if (!status) { status = document.createElement('div'); status.className = 'panel-status'; status.setAttribute('role', 'status'); host.appendChild(status); }
  host.querySelector('.loading')?.remove();
  status.textContent = 'Loading interactive motion…'; host.setAttribute('aria-busy', 'true');
  try { await start(); status.remove(); host.setAttribute('aria-busy', 'false'); R.requestFrame(); }
  catch (error) { host.setAttribute('aria-busy', 'false'); showRetry(status, 'Interactive motion could not load.', () => loadPanel(host, start)); }
}

// ================================================================= boot
function initMath() {
  $$('.eq').forEach(el => katex.render(el.dataset.tex, el, { displayMode: true, throwOnError: true }));
  $$('.math').forEach(el => katex.render(el.textContent, el, { throwOnError: true }));
}

// Each section starts in its own task: a failure (e.g. a CDN script that did not load) is still
// reported, re-thrown as an unhandled rejection, but no longer stops the unrelated sections.
const isolate = (name, fn) => Promise.resolve().then(fn).catch(e => { console.error(`[colm] ${name} failed`); throw e; });
isolate('chrome', initChrome);
isolate('math', initMath);
isolate('real world', initRealWorld);
isolate('AR slider', initAR);

isolate('tables', initTables);
isolate('chart', () => initChart($('#chart'), $('#chart-legend'), $('#chart-metric')));

const { THREE, ViewRenderer, makeStage, loadRobot, loadClip, Rig, rootAt, yawAt, frameCamera,
  resetCamera, syncControls, material, FieldOverlay, fieldKeypoints, fetchJSON, fetchBin } = await COLM.viewer;

const R = new ViewRenderer($('#gl'));
window.__colm = { R };
const robot = await loadRobot();
loadPanel($('#top'), () => initHero(R, robot));
// build the 3D panels lazily, as they approach the viewport
const lazy = (el, fn) => {
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); fn(); } }, { rootMargin: '600px' });
  io.observe(el);
};
lazy($('#gal'), () => loadPanel($('#gal'), () => initGallery(R, robot)));
lazy($('#modes'), () => loadPanel($('#modes'), () => initModes(R, robot)));
lazy($('#letters'), () => loadPanel($('#letters-view'), () => initLetters(R, robot)));
lazy($('#field-canvas'), () => loadPanel($('.field-viz'), async () => { const { initField } = await COLM.field; await initField($('#field-canvas')); }));
})().catch(e => {
  console.error('[colm] 3D initialization failed', e);
  document.querySelector('#hero-cap').textContent = 'Interactive 3D unavailable. Figures and real-world videos remain available below.';
  document.querySelector('#gal-text').textContent = 'Interactive 3D could not load. See the qualitative figures in More Results.';
  const status = document.createElement('div'); status.className = 'panel-status'; status.setAttribute('role', 'status');
  document.querySelector('#top').appendChild(status);
  status.textContent = '3D dependencies could not load. Check your connection. ';
  const retry = document.createElement('button'); retry.className = 'icon-btn'; retry.textContent = 'Reload page';
  retry.addEventListener('click', () => location.reload()); status.appendChild(retry);
});
