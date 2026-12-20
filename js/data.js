// Numbers transcribed from the paper's tables/figures.
window.COLM = window.COLM || {};
COLM.data = (() => {
const $ = (s, r = document) => r.querySelector(s);

// ---------------------------------------------------------------- generation table
const MAIN_COLS = [
  { k: 'fid', h: 'FID', d: -1, g: 0 }, { k: 'r3', h: 'R@3', d: 1, g: 0 }, { k: 'mm', h: 'MM Dist', d: -1, g: 0 }, { k: 'div', h: 'Diversity', d: 0, g: 0 },
  { k: 'f1', h: 'Contact F1', d: 1, g: 1 }, { k: 'fs', h: 'Foot Skate', d: -1, g: 1 }, { k: 'jit', h: 'Jitter', d: -1, g: 1 },
  { k: 'jl', h: 'Joint Limit', d: -1, g: 2 }, { k: 'sr', h: 'Tracking SR', d: 1, g: 2 },
];
const MAIN_ROWS = [
  { n: 'Ground Truth', cls: 'gt', v: [0.10, 0.709, 0.690, 1.40, 100.0, 3.45, 0.45, 0.70, 91.4] },
  { sep: true },
  { n: 'DreamControl', v: [4.89, 0.545, 0.760, 1.27, 28.5, 8.98, 1.58, 1.69, 35.8] },
  { n: 'Kimodo', v: [3.79, 0.661, 0.756, 1.33, 55.9, 5.81, 0.43, 2.59, 68.5] },
  { n: 'CHOIS + Retarget', v: [3.56, 0.583, 0.775, 1.34, 51.2, 7.52, 0.29, 0.28, 64.3] },
  { n: 'CHOIS (G1)', v: [3.14, 0.659, 0.734, 1.37, 49.3, 8.21, 0.57, 0.95, 59.3] },
  { sep: true },
  { n: 'Ours (Human) + Retarget', v: [2.83, 0.667, 0.703, 1.37, 68.7, 4.13, 0.17, 0.33, 84.3] },
  { n: 'w/o IF', cls: 'abl', v: [2.92, 0.676, 0.715, 1.38, 63.2, 4.42, 0.40, 0.84, 75.3] },
  { n: 'w/o L<sub>cons</sub>', cls: 'abl', v: [2.76, 0.680, 0.705, 1.36, 62.0, 4.31, 0.39, 0.81, 76.4] },
  { n: 'w/o IF & L<sub>cons</sub>', cls: 'abl', v: [3.24, 0.665, 0.726, 1.37, 56.0, 4.49, 0.42, 0.91, 71.1] },
  { n: 'CoLM (Ours)', cls: 'ours', v: [1.80, 0.687, 0.697, 1.39, 71.2, 4.34, 0.41, 0.82, 89.9] },
];
// best/second as highlighted in the paper (excluding GT); diversity is closest-to-GT
const MAIN_MARK = {
  best: { 'CoLM (Ours)': [0, 1, 2, 3, 4, 8], 'Ours (Human) + Retarget': [5, 6], 'CHOIS + Retarget': [7] },
  second: { 'w/o L<sub>cons</sub>': [0, 1, 5], 'Ours (Human) + Retarget': [2, 4, 7, 8], 'w/o IF': [3], 'CHOIS + Retarget': [6] },
};
const DEC = [2, 3, 3, 2, 1, 2, 2, 2, 1];

function renderMain() {
  const t = $('#tbl-main'), abl = $('#show-abl').checked;
  const mark = (n, i) => MAIN_MARK.best[n]?.includes(i) ? 'best' : MAIN_MARK.second[n]?.includes(i) ? 'second' : '';
  const arrow = d => d > 0 ? ' ↑' : d < 0 ? ' ↓' : ' →';
  t.innerHTML = `<thead>
    <tr class="grp"><th></th><th colspan="4">Semantic fidelity</th><th colspan="3">Kinematic quality</th><th colspan="2">Dynamic executability</th></tr>
    <tr><th>Method</th>${MAIN_COLS.map(c => `<th>${c.h}${arrow(c.d)}</th>`).join('')}</tr></thead><tbody>
    ${MAIN_ROWS.filter(r => abl || r.cls !== 'abl').map(r => r.sep ? '<tr class="sep"><td colspan="10"></td></tr>' :
    `<tr class="${r.cls || ''}"><td>${r.n.replace(/L<sub>/g, '𝓛<sub>')}</td>${r.v.map((x, i) => `<td class="${mark(r.n, i)}">${x.toFixed(DEC[i])}</td>`).join('')}</tr>`).join('')}
  </tbody>`;
}

// ---------------------------------------------------------------- control table
const CTRL = [
  { n: 'Ground Truth', m: '—', cls: 'gt', v: ['0', '0', '0', '0', '100.0', '3.45', '0.45'] },
  { sep: true },
  { n: 'CHOIS + Retarget', m: 'waypoints', v: ['17.37', '46.70', '20.80', '41.23', '51.2', '7.52', '0.29'] },
  { n: 'CHOIS (G1)', m: 'waypoints', v: ['8.12', '12.15', '19.45', '21.57', '46.3', '9.93', '0.56'], s: [0] },
  { sep: true },
  { n: 'Ours (Human) + Retarget', m: 'target', v: ['20.90', '1.59', '28.88', '35.49', '67.5', '3.29', '0.19'], b: [5, 6] },
  { n: '', m: 'waypoints', v: ['20.70', '1.59', '25.34', '28.83', '69.1', '3.32', '0.20'], s: [5, 6] },
  { n: '', m: 'full trajectory', v: ['13.23', '1.56', '11.02', '1.56', '68.8', '3.43', '0.20'], s: [1, 2, 3, 6] },
  { sep: true },
  { n: 'CoLM (Ours)', m: 'target', cls: 'ours', v: ['0.00', '0.00', '24.07', '32.00', '72.3', '4.21', '0.45'], b: [0, 1, 4] },
  { n: '', m: 'waypoints', cls: 'ours', v: ['0.00', '0.00', '19.39', '24.98', '70.1', '4.28', '0.41'], b: [0, 1] },
  { n: '', m: 'full trajectory', cls: 'ours', v: ['0.00', '0.00', '0.00', '0.00', '71.8', '4.41', '0.48'], b: [0, 1, 2, 3], s: [4] },
];
function renderControl() {
  $('#tbl-control').innerHTML = `<thead>
    <tr class="grp"><th></th><th></th><th colspan="4">Control accuracy</th><th colspan="3">Kinematic quality</th></tr>
    <tr><th>Method</th><th>Mode</th><th>T<sup>end</sup> ↓</th><th>O<sup>end</sup> ↓</th><th>T ↓</th><th>O ↓</th><th>Contact F1 ↑</th><th>Foot Skate ↓</th><th>Jitter ↓</th></tr></thead><tbody>
    ${CTRL.map(r => r.sep ? '<tr class="sep"><td colspan="9"></td></tr>' :
    `<tr class="${r.cls || ''}"><td>${r.n}</td><td style="text-align:left;color:var(--text2)">${r.m}</td>${r.v.map((x, i) =>
      `<td class="${r.b?.includes(i) ? 'best' : r.s?.includes(i) ? 'second' : ''}">${x}</td>`).join('')}</tr>`).join('')}
  </tbody>`;
}

function renderSmall() {
  $('#tbl-retarget').innerHTML = `<thead><tr><th>Method</th><th>Jitter ↓</th><th>Contact F1 (%) ↑</th><th>Gap (cm) ↓</th></tr></thead><tbody>
    <tr><td>OmniRetarget</td><td>2.45</td><td>43.1</td><td>6.60</td></tr>
    <tr><td>GMR</td><td>0.85</td><td>28.8</td><td>10.26</td></tr>
    <tr class="ours"><td>Ours</td><td class="best">0.47</td><td class="best">82.5</td><td class="best">4.42</td></tr></tbody>`;
  const y = '<span class="yes">✓</span>', n = '<span class="no">✗</span>';
  $('#tbl-cap').innerHTML = `<thead><tr><th>Method</th><th>Embodiment</th><th>Object</th><th>Text</th><th>Object control</th><th>Constraint</th></tr></thead><tbody>
    <tr><td>CHOIS</td><td>Human</td><td>${y}</td><td>${y}</td><td>${y}</td><td>Soft</td></tr>
    <tr><td>DreamControl</td><td>Human</td><td>${n}</td><td>${y}</td><td>${n}</td><td>${n}</td></tr>
    <tr><td>Kimodo</td><td>Robot</td><td>${n}</td><td>${y}</td><td>${n}</td><td>${n}</td></tr>
    <tr><td>OMG</td><td>Robot</td><td>${n}</td><td>${y}</td><td>${n}</td><td>${n}</td></tr>
    <tr><td>GRAIL</td><td>Robot</td><td>${y}</td><td>${y}</td><td>${n}</td><td>${n}</td></tr>
    <tr><td>VLK</td><td>Robot</td><td>${y}</td><td>${y}</td><td>${n}</td><td>${n}</td></tr>
    <tr class="ours"><td>CoLM</td><td><b>Robot</b></td><td>${y}</td><td>${y}</td><td>${y}</td><td><b>Hard</b></td></tr></tbody>`;
}

function initTables() {
  renderMain(); renderControl(); renderSmall();
  $('#show-abl').addEventListener('change', renderMain);
}

// ---------------------------------------------------------------- tracker chart
const CATS = ['Carry', 'Push', 'Pull', 'Kick', 'Sit', 'Avg.'];
const TRK = [
  { k: 'omni', n: 'OmniRetarget', c: '#e3a857', sr: [48.9, 62.3, 51.0, 35.9, 32.1, 46.0], t: [37.5, 34.3, 36.1, 39.7, 28.9, 35.3], o: [32.2, 31.3, 30.4, 35.2, 17.4, 29.3] },
  { k: 'hdmi', n: 'HDMI', c: '#d9687c', sr: [81.8, 87.4, 80.7, 82.7, 81.1, 82.7], t: [12.4, 12.1, 19.6, 20.3, 8.4, 14.6], o: [14.3, 10.3, 16.1, 18.2, 9.0, 13.6] },
  { k: 'noif', n: 'Ours w/o interaction reward', c: '#9d8fe0', sr: [80.3, 85.6, 83.1, 84.4, 82.6, 83.2], t: [11.6, 13.2, 18.1, 19.7, 7.3, 14.0], o: [14.6, 14.5, 14.7, 21.3, 10.2, 15.1] },
  { k: 'ours', n: 'CoLM-Tracker (Ours)', c: '#1683a8', sr: [90.5, 91.0, 88.7, 90.3, 89.0, 89.9], t: [10.2, 9.3, 11.2, 10.6, 4.5, 9.2], o: [9.4, 8.7, 10.7, 9.6, 3.9, 8.5] },
];
const UNIT = { sr: '%', t: ' cm', o: '°' };

function initChart(host, legend, seg) {
  const on = Object.fromEntries(TRK.map(m => [m.k, true]));
  let metric = 'sr', shown = false;
  const W = 1100, H = 380, pl = 50, pr = 10, pt = 20, pb = 40;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  host.appendChild(svg);
  const el = (tag, attrs, parent = svg) => { const e = document.createElementNS(ns, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
  const gGrid = el('g', {}), gBars = el('g', {}), gAxis = el('g', {});
  const gw = (W - pl - pr) / CATS.length;
  el('rect', { x: pl + 5 * gw + 4, y: pt - 8, width: gw - 8, height: H - pt - pb + 8, rx: 10, fill: 'rgba(22,131,168,0.06)' }, gGrid);
  CATS.forEach((c, i) => { const t = el('text', { x: pl + gw * (i + .5), y: H - 12, 'text-anchor': 'middle', class: 'axis' }, gAxis); t.textContent = c; });
  const bars = {}, vals = {};
  TRK.forEach(m => {
    bars[m.k] = CATS.map(() => el('rect', { class: 'bar', rx: 4, fill: m.c, y: H - pb, height: 0 }, gBars));
    vals[m.k] = CATS.map(() => el('text', { class: 'val', 'text-anchor': 'middle', y: H - pb }, gBars));
  });

  const draw = () => {
    const act = TRK.filter(m => on[m.k]);
    const all = act.flatMap(m => m[metric]);
    const lo = metric === 'sr' ? 0 : 0, hi = metric === 'sr' ? 100 : Math.ceil(Math.max(...all, 1) / 10) * 10;
    const y = v => H - pb - (H - pt - pb) * (v - lo) / (hi - lo);
    gGrid.querySelectorAll('.gridl,.gridt').forEach(e => e.remove());
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      el('line', { class: 'gridl', x1: pl, x2: W - pr, y1: y(v), y2: y(v) }, gGrid);
      const t = el('text', { class: 'gridt', x: pl - 10, y: y(v) + 4, 'text-anchor': 'end' }, gGrid); t.textContent = v.toFixed(0);
    }
    const bw = Math.min(34, (gw - 26) / Math.max(1, act.length));
    TRK.forEach(m => {
      const idx = act.indexOf(m);
      CATS.forEach((c, i) => {
        const b = bars[m.k][i], tx = vals[m.k][i];
        if (idx < 0) { b.style.opacity = 0; tx.style.opacity = 0; b.setAttribute('height', 0); b.setAttribute('y', H - pb); return; }
        const x = pl + gw * i + (gw - bw * act.length) / 2 + idx * bw;
        const v = shown ? m[metric][i] : lo;
        b.setAttribute('x', x + 2); b.setAttribute('width', bw - 4);
        b.setAttribute('y', y(v)); b.setAttribute('height', Math.max(0, H - pb - y(v)));
        b.style.opacity = m.k === 'ours' ? 1 : 0.8;
        tx.setAttribute('x', x + bw / 2); tx.setAttribute('y', y(v) - 6); tx.textContent = m[metric][i].toFixed(1);
        tx.style.opacity = shown ? 1 : 0;
        tx.style.fill = m.k === 'ours' ? 'var(--text)' : '';
      });
    });
  };
  legend.innerHTML = TRK.map(m => `<button data-k="${m.k}" aria-pressed="true"><i style="background:${m.c}"></i>${m.n}</button>`).join('');
  legend.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    on[b.dataset.k] = !on[b.dataset.k]; b.classList.toggle('off', !on[b.dataset.k]); b.setAttribute('aria-pressed', String(on[b.dataset.k])); draw();
  });
  seg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    metric = b.dataset.m; seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); draw();
  });
  draw();
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !shown) { shown = true; draw(); } }, { threshold: 0.3 }).observe(host);
}

return { initTables, initChart };
})();
