// Interaction-field explainer: 15 body keypoints + 24 FPS object samples from a generated clip,
// drawn on a 2D canvas with inverse-distance edges (L_t = V_t - W_t V_t).
window.COLM = window.COLM || {};
COLM.field = (async () => {
const { loadClip, loadRobot, fieldKeypoints, farthestPoints } = await COLM.viewer;

const CLIP = 'sub10_floorlamp_005', METHOD = 'ours';
const BONES = [[0, 1], [1, 2], [0, 3], [3, 4], [4, 5], [0, 9], [9, 10], [10, 11], [2, 6], [6, 7], [7, 8], [2, 12], [12, 13], [13, 14]];

function qrot(q, v) { // q = [w,x,y,z]
  const [w, x, y, z] = q, [vx, vy, vz] = v;
  const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}

async function initField(canvas) {
  const [robot, clip] = await Promise.all([loadRobot(), loadClip(CLIP, { methods: ['ours'] })]);
  const { info, motions, objGeos } = clip;
  const data = motions[METHOD], T = info.methods[METHOD].T, G = info.G;
  const kpIdx = fieldKeypoints(robot, clip.robotIdx);
  const og = info.objects[0].geom;
  const pos = objGeos[0].attributes.position.array;
  const samp = farthestPoints(pos, 24).map(i => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]]);
  console.log(`[field] ${kpIdx.length} keypoints, ${samp.length} object samples, T=${T}`);

  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const resize = () => {
    dpr = Math.min(devicePixelRatio, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
  };
  new ResizeObserver(() => { resize(); dirty = true; }).observe(canvas); resize();

  const get = (t, g) => { const o = (t * G + g) * 7; return [data[o] / 1000, data[o + 1] / 1000, data[o + 2] / 1000]; };
  const getQ = (t, g) => { const o = (t * G + g) * 7 + 3; return [data[o] / 32767, data[o + 1] / 32767, data[o + 2] / 32767, data[o + 3] / 32767]; };
  // center of the whole motion for the orbit pivot
  let cx = 0, cy = 0;
  for (let t = 0; t < T; t++) { const p = get(t, kpIdx[0]); cx += p[0] / T; cy += p[1] / T; }

  let visible = false, t = 0, elapsed = 0, dirty = true, last = performance.now();
  const button = document.createElement('button'); button.className = 'field-motion icon-btn';
  const sync = () => { button.textContent = COLM.motion.playing ? 'Pause background' : 'Play background'; button.setAttribute('aria-pressed', String(COLM.motion.playing)); dirty = true; };
  button.addEventListener('click', () => COLM.motion.set(!COLM.motion.playing));
  addEventListener('colm-motion', sync); sync(); canvas.parentElement.appendChild(button);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
  const draw = (now) => {
    requestAnimationFrame(draw);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!visible || !W || document.hidden) return;
    if (!COLM.motion.playing && !dirty) return;
    dirty = false;
    if (COLM.motion.playing) { t = (t + dt * 30) % (T + 30); elapsed += dt; }
    const f = Math.min(T - 1, Math.floor(t));
    const body = kpIdx.map(g => get(f, g));
    const oq = getQ(f, og), op = get(f, og);
    const obj = samp.map(s => { const r = qrot(oq, s); return [r[0] + op[0], r[1] + op[1], r[2] + op[2]]; });

    // camera: slow orbit, perspective projection
    const az = elapsed * 0.12 + 0.6, el = 0.18, dist = 3.6;
    const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
    const scale = Math.min(W, H) * 1.05;
    const proj = ([x, y, z]) => {
      const dx = x - cx, dy = y - cy, dz = z - 0.75;
      const xr = -sa * dx + ca * dy;                 // right
      const yf = ca * dx + sa * dy;                  // forward (away)
      const yc = ce * dz - se * yf, zc = ce * yf + se * dz + dist;
      return [W / 2 + scale * xr / zc, H * 0.52 - scale * yc / zc, zc];
    };
    const P = body.map(proj), Q = obj.map(proj);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // floor ellipse
    const fl = proj([cx, cy, 0]);
    const g0 = ctx.createRadialGradient(fl[0], fl[1], 0, fl[0], fl[1], W * 0.45);
    g0.addColorStop(0, 'rgba(15,23,42,0.08)'); g0.addColorStop(1, 'rgba(15,23,42,0)');
    ctx.fillStyle = g0; ctx.beginPath(); ctx.ellipse(fl[0], fl[1], W * 0.45, W * 0.11, 0, 0, Math.PI * 2); ctx.fill();

    // edges body<->object, strength exp(-(d - dmin)/0.3), top-3 from both sides
    const D = body.map(b => obj.map(o => Math.hypot(b[0] - o[0], b[1] - o[1], b[2] - o[2])));
    let dmin = Infinity; D.forEach(r => r.forEach(d => { dmin = Math.min(dmin, d); }));
    const keep = new Set();
    D.forEach((r, i) => r.map((d, j) => [d, j]).sort((a, b) => a[0] - b[0]).slice(0, 3).forEach(([, j]) => keep.add(i * 64 + j)));
    for (let j = 0; j < obj.length; j++) D.map((r, i) => [r[j], i]).sort((a, b) => a[0] - b[0]).slice(0, 2).forEach(([, i]) => keep.add(i * 64 + j));
    const edges = [...keep].map(k => { const i = k >> 6, j = k & 63; return [i, j, Math.exp(-(D[i][j] - dmin) / 0.3)]; }).sort((a, b) => a[2] - b[2]);
    ctx.lineCap = 'round';
    for (const [i, j, s] of edges) {
      const a = P[i], b = Q[j];
      const gr = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
      gr.addColorStop(0, `rgba(96,177,206,${0.06 + 0.8 * s})`); gr.addColorStop(1, `rgba(238,202,170,${0.06 + 0.8 * s})`);
      ctx.strokeStyle = gr; ctx.lineWidth = 0.5 + 2.6 * s;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    // skeleton
    ctx.strokeStyle = 'rgba(15,23,42,0.35)'; ctx.lineWidth = 2;
    for (const [a, b] of BONES) { ctx.beginPath(); ctx.moveTo(P[a][0], P[a][1]); ctx.lineTo(P[b][0], P[b][1]); ctx.stroke(); }
    // points
    const dot = (p, c, r) => {
      ctx.shadowColor = c; ctx.shadowBlur = 4; ctx.fillStyle = c;
      ctx.beginPath(); ctx.arc(p[0], p[1], r * 3.6 / p[2], 0, Math.PI * 2); ctx.fill();
    };
    Q.forEach(q => dot(q, '#eecaaa', 4.2));
    P.forEach(p => dot(p, '#60b1ce', 5.2));
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(61,71,87,0.8)'; ctx.font = '12px JetBrains Mono, monospace';
    ctx.fillText(`t = ${String(f).padStart(3, '0')} / ${T}   ·   K=15  M=24`, 16, 24);
  };
  requestAnimationFrame(draw);
}

return { initField };
})();
