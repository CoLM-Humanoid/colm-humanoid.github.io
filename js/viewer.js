// Multi-view motion viewer: one fixed WebGL canvas, many scissored views bound to DOM elements.
// Classic script (not a module): the Anonymous GitHub page sandbox has an opaque origin and no CORS,
// so only no-cors loads work. three.js comes from the CDN through dynamic import() (CDN sends CORS).
window.COLM = window.COLM || {};
// Background motion is independent of the explicit gallery playback controls.
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
COLM.motion = {
  playing: !motionPreference.matches && !navigator.connection?.saveData,
  set(playing) { this.playing = playing; dispatchEvent(new Event('colm-motion')); },
};
motionPreference.addEventListener('change', e => COLM.motion.set(!e.matches));
COLM.viewer = (async () => {
// ---------------------------------------------------------------- assets
// Defined before the three.js import so data requests can start while the CDN modules load.

// Data files ship as `<path>.js` calling COLM_ASSET(path, payload); see tools/pack_assets.py.
const waiters = new Map(), raw = new Map(), bins = new Map();
window.COLM_ASSET = (key, payload) => waiters.get(key)?.(payload);
function loadAsset(path) {
  if (!raw.has(path)) {
    const request = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const done = (error, payload) => {
        clearTimeout(timer); waiters.delete(path); script.remove();
        if (error) { raw.delete(path); reject(error); } else resolve(payload);
      };
      const timer = setTimeout(() => done(new Error(`Timed out loading ${path}`)), 30000);
      waiters.set(path, payload => done(null, payload));
      script.src = `${path}.js?v=${window.COLM_V}`; script.async = true;
      script.onerror = () => done(new Error(`Could not load ${path}`));
      document.head.appendChild(script);
    });
    raw.set(path, request);
  }
  return raw.get(path);
}
function fetchJSON(path) { return loadAsset(path); }
// {n, z, d}: zlib stream, base32 over a letter-free alphabet (see tools/pack_assets.py)
const B32 = '0123456789!#$%&()*+,-./:;<=>?@[]';
const B32_VAL = new Int8Array(128).fill(-1);
for (let i = 0; i < 32; i++) B32_VAL[B32.charCodeAt(i)] = i;
const meshopt = import('three/addons/libs/meshopt_decoder.module.js')
  .then(async ({ MeshoptDecoder }) => { await MeshoptDecoder.ready; return MeshoptDecoder; });
// f='mesh': meshopt-coded uint16 positions + indices -> the exporter's float32/index layout
async function unpackMesh(src, { L, m }) {
  const dec = await meshopt, out = new ArrayBuffer(L);
  let at = 0;
  for (const e of m) {
    const q = new Uint16Array(e.vn * 4), idx = new Uint32Array(e.i);
    dec.decodeVertexBuffer(new Uint8Array(q.buffer), e.vn, 8, src.subarray(at, at + e.ev)); at += e.ev;
    dec.decodeIndexBuffer(new Uint8Array(idx.buffer), e.i, 4, src.subarray(at, at + e.ei)); at += e.ei;
    const v = new Float32Array(out, e.vo, e.vn * 3);
    for (let i = 0; i < e.vn; i++)
      for (let c = 0; c < 3; c++) v[i * 3 + c] = e.lo[c] + q[i * 4 + c] / 65535 * e.s[c];
    (e.i16 ? new Uint16Array(out, e.io, e.i) : new Uint32Array(out, e.io, e.i)).set(idx);
  }
  if (at !== src.length) throw new Error(`mesh stream ${at} != ${src.length}`);
  return out;
}
// f='dt': int16 deltas along time stored [A, C, T] -> int16 [A, T, C]
function unpackDelta(src, { L, s: [A, T, C] }) {
  const d = new Int16Array(src.buffer, src.byteOffset, A * C * T), x = new Int16Array(L / 2);
  if (x.length !== A * T * C) throw new Error(`motion size ${x.length} != ${A}x${T}x${C}`);
  for (let a = 0; a < A; a++)
    for (let c = 0; c < C; c++) {
      let acc = 0;
      const di = (a * C + c) * T, xi = a * T * C + c;
      for (let t = 0; t < T; t++) { acc = (acc + d[di + t]) << 16 >> 16; x[xi + t * C] = acc; }
    }
  return x.buffer;
}
async function decodeBin(p) {
  const { n, z, d } = p;
  const out = new Uint8Array(z);
  let acc = 0, bits = 0, k = 0;
  for (let i = 0; i < d.length && k < z; i++) {
    const v = B32_VAL[d.charCodeAt(i)];
    if (v < 0) throw new Error(`bad asset char ${d[i]}`);
    acc = (acc << 5) | v; bits += 5;
    if (bits >= 8) { bits -= 8; out[k++] = (acc >> bits) & 255; }
  }
  const buf = await new Response(new Blob([out]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
  if (buf.byteLength !== n) throw new Error(`asset size ${buf.byteLength} != ${n}`);
  if (p.f === 'mesh') return unpackMesh(new Uint8Array(buf), p);
  if (p.f === 'dt') return unpackDelta(new Uint8Array(buf), p);
  throw new Error(`unknown asset encoding ${p.f}`);
}
function fetchBin(path) {
  if (!bins.has(path)) bins.set(path, loadAsset(path).then(decodeBin).catch(error => { bins.delete(path); raw.delete(path); throw error; }));
  return bins.get(path);
}

COLM.assets = { fetchJSON, fetchBin };

const THREE = await import('three');
const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');

const COLORS = { shell: 0xe8eaef, mid: 0x9ea1a8, joint: 0x2f3238, object: 0xd9a86c, accent: 0x1683a8 };
const Z_UP = new THREE.Matrix4().makeRotationX(-Math.PI / 2); // MuJoCo z-up -> three y-up

function packGeometries(buf, index) {
  return index.map(m => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, m.v_off, m.v_n * 3), 3));
    g.setIndex(new THREE.BufferAttribute(new (m.i16 ? Uint16Array : Uint32Array)(buf, m.i_off, m.i_n), 1));
    g.computeVertexNormals();
    g.computeBoundingBox();
    return g;
  });
}

let robotAsset = null;
async function loadRobot(base = 'assets/g1') {
  if (!robotAsset) robotAsset = (async () => {
    const [info, buf] = await Promise.all([fetchJSON(`${base}/robot.json`), fetchBin(`${base}/robot.bin`)]);
    const geos = packGeometries(buf, info.meshes);
    const sphere = new THREE.SphereGeometry(1, 20, 12);
    console.log(`[viewer] robot: ${info.geoms.length} geoms, ${geos.length} meshes`);
    return { info, geos, sphere };
  })().catch(error => { robotAsset = null; throw error; });
  return robotAsset;
}

async function loadClip(id, { methods = null, base = 'assets/clips' } = {}) {
  const info = await fetchJSON(`${base}/${id}/clip.json`);
  const objBuf = await fetchBin(info.object_mesh);  // full-resolution dataset mesh, shared across clips
  const objGeos = packGeometries(objBuf, info.meshes);
  const motions = {};
  await Promise.all(Object.entries(info.methods).filter(([k]) => !methods || methods.includes(k)).map(async ([k, m]) => {
    motions[k] = new Int16Array(await fetchBin(`${base}/${id}/${m.file}`));
  }));
  const objGeoms = new Set(info.objects.map(o => o.geom));
  const robotIdx = [];
  for (let g = 0; g < info.G; g++) if (!objGeoms.has(g)) robotIdx.push(g);
  console.log(`[viewer] clip ${id}: methods ${Object.keys(motions).join(',')}`);
  return { info, objGeos, motions, robotIdx };
}

// ---------------------------------------------------------------- materials

const matCache = {};
function material(kind, opts = {}) {
  const key = kind + JSON.stringify(opts);
  if (matCache[key]) return matCache[key];
  const base = {
    shell: { color: COLORS.shell, roughness: 0.38, metalness: 0.05, clearcoat: 0.5, clearcoatRoughness: 0.3 },
    mid: { color: COLORS.mid, roughness: 0.45, metalness: 0.2 },
    joint: { color: COLORS.joint, roughness: 0.5, metalness: 0.3 },
    // double-sided: open objects (crates, bins) show their inside faces
    object: { color: COLORS.object, roughness: 0.85, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.6 },
  }[kind];
  const m = new THREE.MeshPhysicalMaterial({ ...base, ...opts });
  matCache[key] = m;
  return m;
}

// ---------------------------------------------------------------- scene building

function makeStage({ groundColor = 0x14171d, radius = 30 } = {}) {
  const scene = new THREE.Scene();
  const world = new THREE.Group();
  world.matrixAutoUpdate = false;
  world.matrix.copy(Z_UP);
  scene.add(world);

  scene.add(new THREE.HemisphereLight(0xf2f6ff, 0xb9c2ce, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(3, 6, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 0.5; key.shadow.camera.far = 30;
  const s = 4; Object.assign(key.shadow.camera, { left: -s, right: s, top: s, bottom: -s });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x8fdcff, 1.1);
  rim.position.set(-4, 3, -5);
  scene.add(rim);

  // ground: shadow catcher + fading grid
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.ShadowMaterial({ opacity: 0.22 }));
  shadow.rotation.x = -Math.PI / 2; shadow.receiveShadow = true;
  scene.add(shadow);
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), gridMaterial());
  grid.rotation.x = -Math.PI / 2; grid.position.y = -0.001;
  scene.add(grid);
  return { scene, world, key, grid };
}

function gridMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uCenter: { value: new THREE.Vector2() }, uFade: { value: 7.0 } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vW; uniform vec2 uCenter; uniform float uFade;
      float line(float x, float w){ float d = abs(fract(x-0.5)-0.5)/fwidth(x); return 1.-min(d/w,1.); }
      void main(){
        vec2 p = vW.xz;
        float g1 = max(line(p.x*2.,1.), line(p.y*2.,1.))*0.07;
        float g2 = max(line(p.x*0.5,1.2), line(p.y*0.5,1.2))*0.14;
        float r = length(p-uCenter);
        float fade = 1.-smoothstep(uFade*0.35, uFade, r);
        float disc = 0.;
        vec3 col = vec3(0.24,0.29,0.36);
        gl_FragColor = vec4(col, (max(g1,g2)+disc)*fade);
      }`,
  });
}

// A posed rig: meshes for every geom of a scene layout, updated from int16 frames.
class Rig {
  constructor(robot, world, { objGeos = [], objGeomIdx = [], robotIdx = null, objectColor = null, opacity = 1 } = {}) {
    this.meshes = [];
    this.robotIdx = robotIdx ?? robot.info.geoms.map((_, i) => i);
    this.group = new THREE.Group();
    world.add(this.group);
    const tr = opacity < 1 ? { transparent: true, opacity, depthWrite: true } : {};
    robot.info.geoms.forEach((g) => {
      const geo = g.type === 'mesh' ? robot.geos[g.mesh] : robot.sphere;
      const m = new THREE.Mesh(geo, material(g.mat, tr));
      if (g.type === 'sphere') m.scale.setScalar(g.radius);
      m.castShadow = true;
      this.group.add(m); this.meshes.push(m);
    });
    this.objMeshes = objGeos.map((geo) => {
      const m = new THREE.Mesh(geo, material('object', objectColor ? { color: objectColor, ...tr } : tr));
      m.castShadow = true; m.receiveShadow = true;
      this.group.add(m); return m;
    });
    this.objGeomIdx = objGeomIdx;
  }
  // data: Int16Array [T, G, 7]
  setFrame(data, G, t) {
    const base = t * G * 7;
    const put = (m, g) => {
      const o = base + g * 7;
      m.position.set(data[o] / 1000, data[o + 1] / 1000, data[o + 2] / 1000);
      m.quaternion.set(data[o + 4] / 32767, data[o + 5] / 32767, data[o + 6] / 32767, data[o + 3] / 32767).normalize();
    };
    for (let k = 0; k < this.meshes.length; k++) put(this.meshes[k], this.robotIdx[k]);
    for (let k = 0; k < this.objMeshes.length; k++) put(this.objMeshes[k], this.objGeomIdx[k]);
  }
  set visible(v) { this.group.visible = v; }
}

// pelvis (geom 0) position of frame t, MuJoCo coords
function rootAt(data, G, t) {
  const o = t * G * 7;
  return [data[o] / 1000, data[o + 1] / 1000, data[o + 2] / 1000];
}
function yawAt(data, G, t) {
  const o = t * G * 7;
  const w = data[o + 3], x = data[o + 4], y = data[o + 5], z = data[o + 6];
  return Math.atan2(2 * (w * z + x * y), w * w + x * x - y * y - z * z);
}
const toThree = ([x, y, z]) => new THREE.Vector3(x, z, -y);

// ---------------------------------------------------------------- renderer

class ViewRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.views = [];
    this.tickers = new Set();
    this.clock = new THREE.Clock();
    this.pending = 0;
    this.requestFrame = () => {
      if (this.pending || document.hidden) return;
      this.pending = requestAnimationFrame(() => {
        this.pending = 0; this.frame();
        if (this.views.some(v => v.visible && v.animating?.())) this.requestFrame();
      });
    };
    for (const event of ['scroll', 'resize', 'colm-motion', 'visibilitychange'])
      addEventListener(event, this.requestFrame, { passive: true });
    this.requestFrame();
  }

  addView(el, stage, { fov = 35, zoom = true } = {}) {
    stage.scene.environment = this.env;
    stage.scene.environmentIntensity = 0.55;
    const camera = new THREE.PerspectiveCamera(fov, 1, 0.05, 200);
    const controls = new OrbitControls(camera, el);
    controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.enableZoom = false; controls.maxPolarAngle = Math.PI * 0.495;
    // A plain wheel always scrolls the page; zoom needs Ctrl/Cmd (a trackpad pinch sends ctrlKey).
    // Capture phase so this runs before OrbitControls' own wheel handler on the same element.
    if (zoom) el.addEventListener('wheel', (e) => { controls.enableZoom = e.ctrlKey || e.metaKey; }, { capture: true, passive: true });
    const v = { el, stage, camera, controls, visible: false };
    const orbit = (angle, elevation = 0, scale = 1) => {
      controls.dispatchEvent({ type: 'start' });
      const offset = camera.position.clone().sub(controls.target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      spherical.theta += angle; spherical.phi = Math.max(.08, Math.min(Math.PI / 2, spherical.phi + elevation));
      spherical.radius *= scale;
      camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
      controls.update(); this.requestFrame();
    };
    // Native vertical page gestures win; only horizontal touch drags orbit the camera.
    el.style.touchAction = 'pan-y pinch-zoom';
    let touch;
    el.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch' || e.target.closest('button')) return;
      e.stopImmediatePropagation(); touch = { id: e.pointerId, x: e.clientX, y: e.clientY, orbiting: false };
    }, true);
    el.addEventListener('pointermove', e => {
      if (!touch || e.pointerId !== touch.id) return;
      const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
      if (!touch.orbiting && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        touch.orbiting = true; el.setPointerCapture(e.pointerId);
      }
      if (touch.orbiting) { orbit(-dx * .008); touch.x = e.clientX; touch.y = e.clientY; }
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(event, () => { touch = null; });
    if (el.getAttribute('aria-hidden') !== 'true') {
      el.tabIndex = 0; el.setAttribute('role', 'group');
      el.setAttribute('aria-label', `${el.querySelector('.view-label')?.textContent || 'Motion'} 3D view. Arrow keys rotate; plus and minus zoom. Swipe sideways to rotate, vertically to scroll.`);
      el.addEventListener('keydown', e => {
        if (e.target !== el) return;
        const action = { ArrowLeft: [-.15], ArrowRight: [.15], ArrowUp: [0, -.1], ArrowDown: [0, .1], '+': [0, 0, .9], '=': [0, 0, .9], '-': [0, 0, 1.1] }[e.key];
        if (action) { e.preventDefault(); orbit(...action); }
      });
      const tools = document.createElement('div'); tools.className = 'camera-tools';
      for (const [label, scale] of [['Zoom in', .85], ['Zoom out', 1.15]]) {
        const button = document.createElement('button'); button.textContent = label;
        button.addEventListener('pointerdown', e => e.stopPropagation());
        button.addEventListener('click', () => orbit(0, 0, scale)); tools.appendChild(button);
      }
      el.appendChild(tools);
    }
    controls.addEventListener('change', this.requestFrame);
    new IntersectionObserver(([e]) => { v.visible = e.isIntersecting; this.requestFrame(); }, { rootMargin: '100px' }).observe(el);
    this.views.push(v);
    return v;
  }

  removeView(v) {
    v.controls.dispose();
    this.views = this.views.filter(x => x !== v);
  }

  frame() {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    for (const f of this.tickers) f(dt);
    const r = this.renderer, c = this.canvas;
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.floor(w * r.getPixelRatio()) || c.height !== Math.floor(h * r.getPixelRatio())) r.setSize(w, h, false);
    r.setScissorTest(false); r.clear(); r.setScissorTest(true);
    const cr = c.getBoundingClientRect();
    for (const v of this.views) {
      if (!v.visible) continue;
      const rect = v.el.getBoundingClientRect();
      if (rect.bottom < cr.top || rect.top > cr.bottom || rect.right < cr.left || rect.left > cr.right) continue;
      const width = rect.width, height = rect.height;
      if (width < 2 || height < 2) continue;
      const left = rect.left - cr.left, bottom = cr.bottom - rect.bottom;
      r.setViewport(left, bottom, width, height);
      r.setScissor(left, bottom, width, height);
      v.camera.aspect = width / height; v.camera.updateProjectionMatrix();
      v.controls.update();
      r.render(v.stage.scene, v.camera);
    }
  }
}

// Frame a camera on a set of MuJoCo-space points, looking from azimuth `az` (rad, MuJoCo yaw).
// Frame a camera on MuJoCo-space points seen from azimuth `az` (rad): the tightest distance that
// keeps every point (extended down to the floor and up by `head`) inside the frustum.
function frameCamera(v, pts, az, { elev = 0.30, margin = 1.12, head = 0.6 } = {}) {
  const q = [];
  pts.forEach(p => { q.push(toThree([p[0], p[1], 0]), toThree([p[0], p[1], p[2] + head])); });
  const box = new THREE.Box3().setFromPoints(q);
  const c = box.getCenter(new THREE.Vector3());
  const rect = v.el.getBoundingClientRect();
  const aspect = rect.width > 2 ? rect.width / rect.height : 4 / 3;
  const tanV = Math.tan(THREE.MathUtils.degToRad(v.camera.fov) / 2), tanH = tanV * aspect;
  const dir = toThree([Math.cos(az) * Math.cos(elev), Math.sin(az) * Math.cos(elev), Math.sin(elev)]).normalize();
  const f = dir.clone().negate();
  const r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
  const u = new THREE.Vector3().crossVectors(r, f);
  let dist = 1.5;
  q.forEach(p => {
    const d = p.clone().sub(c);
    const z = d.dot(f);
    dist = Math.max(dist, z + Math.abs(d.dot(r)) * margin / tanH, z + Math.abs(d.dot(u)) * margin / tanV);
  });
  v.camera.position.copy(c).addScaledVector(dir, dist);
  v.controls.target.copy(c);
  // home first: update() fires 'change', and synced views read the new home, not a stale one
  v.home = { pos: v.camera.position.clone(), target: c.clone() };
  v.controls.update();
  const size = box.getSize(new THREE.Vector3());
  const rad = Math.max(1.1, 0.5 * Math.hypot(size.x, size.z) + 0.5);
  const key = v.stage.key;
  key.target.position.copy(c); key.position.copy(c).add(new THREE.Vector3(2.5, 6, 3));
  const s = Math.max(3, rad * 1.4);
  Object.assign(key.shadow.camera, { left: -s, right: s, top: s, bottom: -s });
  key.shadow.camera.updateProjectionMatrix();
  v.stage.grid.material.uniforms.uCenter.value.set(c.x, c.z);
  v.stage.grid.material.uniforms.uFade.value = Math.max(4.5, rad * 2.2);
  console.log(`[viewer] frame: ${pts.length} pts, dist ${dist.toFixed(2)} m, az ${(az * 57.3).toFixed(0)} deg`);
}

function resetCamera(v) {
  if (!v.home) return;
  v.camera.position.copy(v.home.pos); v.controls.target.copy(v.home.target); v.controls.update();
}

// Keep orbit of several views in lock-step (relative to each view's home framing).
function syncControls(views) {
  let busy = false;
  const rel = (v) => {
    const off = v.camera.position.clone().sub(v.controls.target);
    const home = v.home.pos.clone().sub(v.home.target);
    const s = new THREE.Spherical().setFromVector3(off), h = new THREE.Spherical().setFromVector3(home);
    return { dth: s.theta - h.theta, phi: s.phi, k: s.radius / h.radius };
  };
  views.forEach(src => src.controls.addEventListener('change', () => {
    if (busy || !src.home) return;
    busy = true;
    const r = rel(src);
    views.forEach(dst => {
      if (dst === src || !dst.home) return;
      const h = new THREE.Spherical().setFromVector3(dst.home.pos.clone().sub(dst.home.target));
      const s = new THREE.Spherical(h.radius * r.k, r.phi, h.theta + r.dth);
      dst.camera.position.copy(dst.controls.target).add(new THREE.Vector3().setFromSpherical(s));
      dst.camera.lookAt(dst.controls.target);
    });
    busy = false;
  }));
}


// ---------------------------------------------------------------- interaction-field overlay

const FIELD_KP = ['pelvis', 'waist_yaw', 'torso_link_g54',
  'left_hip_pitch', 'left_knee', 'left_ankle_roll_link', 'left_shoulder_pitch', 'left_elbow', 'left_rubber_hand',
  'right_hip_pitch', 'right_knee', 'right_ankle_roll_link', 'right_shoulder_pitch', 'right_elbow', 'right_rubber_hand'];

// farthest-point sampling over a flat xyz array; returns vertex indices
function farthestPoints(xyz, k) {
  const n = xyz.length / 3, pick = [0], d = new Float32Array(n).fill(Infinity);
  for (let it = 1; it < k; it++) {
    const l = pick[pick.length - 1];
    let best = -1, bi = 0;
    for (let i = 0; i < n; i++) {
      const dx = xyz[3 * i] - xyz[3 * l], dy = xyz[3 * i + 1] - xyz[3 * l + 1], dz = xyz[3 * i + 2] - xyz[3 * l + 2];
      d[i] = Math.min(d[i], dx * dx + dy * dy + dz * dz);
      if (d[i] > best) { best = d[i]; bi = i; }
    }
    pick.push(bi);
  }
  return pick;
}

function fieldKeypoints(robot, robotIdx) {
  const names = robot.info.geoms.map(g => g.name);
  return FIELD_KP.map(k => {
    const i = names.findIndex(n => n.startsWith(k));
    if (i < 0) throw new Error(`field: no geom for keypoint ${k}`);
    return robotIdx[i];
  });
}

// K body keypoints x M object samples; each keypoint keeps its `topk` nearest samples,
// edge brightness = exp(-(d - d_min) / falloff).
class FieldOverlay {
  constructor(world, kpIdx, objGeomIdx, objGeo, { M = 24, topk = 3, falloff = 0.3 } = {}) {
    const pos = objGeo.attributes.position.array;
    this.samples = farthestPoints(pos, M).map(i => new THREE.Vector3(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]));
    Object.assign(this, { kpIdx, objGeomIdx, topk, falloff });
    const nE = kpIdx.length * topk;
    this.ePos = new Float32Array(nE * 6); this.eCol = new Float32Array(nE * 6);
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(this.ePos, 3));
    eg.setAttribute('color', new THREE.BufferAttribute(this.eCol, 3));
    this.edges = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }));
    const nP = kpIdx.length + M;
    this.pPos = new Float32Array(nP * 3);
    const pCol = new Float32Array(nP * 3);
    const cyan = new THREE.Color(0x60b1ce), amber = new THREE.Color(0xeecaaa);
    this.bodyColor = cyan; this.objectColor = amber;
    for (let i = 0; i < nP; i++) (i < kpIdx.length ? cyan : amber).toArray(pCol, 3 * i);
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    pg.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
    this.points = new THREE.Points(pg, new THREE.PointsMaterial({
      size: 0.045, vertexColors: true, depthTest: false, transparent: true, sizeAttenuation: true }));
    this.group = new THREE.Group();
    this.group.add(this.edges, this.points);
    this.group.renderOrder = 10; this.edges.renderOrder = 10; this.points.renderOrder = 11;
    this.group.visible = false;
    world.add(this.group);
    this._q = new THREE.Quaternion(); this._v = new THREE.Vector3();
  }
  update(data, G, t) {
    if (!this.group.visible) return;
    const base = t * G * 7, K = this.kpIdx.length, M = this.samples.length;
    const P = this.pPos;
    this.kpIdx.forEach((g, i) => { const o = base + g * 7; P[3 * i] = data[o] / 1000; P[3 * i + 1] = data[o + 1] / 1000; P[3 * i + 2] = data[o + 2] / 1000; });
    const o = base + this.objGeomIdx * 7;
    this._q.set(data[o + 4] / 32767, data[o + 5] / 32767, data[o + 6] / 32767, data[o + 3] / 32767).normalize();
    this.samples.forEach((s, j) => {
      this._v.copy(s).applyQuaternion(this._q);
      P[3 * (K + j)] = this._v.x + data[o] / 1000; P[3 * (K + j) + 1] = this._v.y + data[o + 1] / 1000; P[3 * (K + j) + 2] = this._v.z + data[o + 2] / 1000;
    });
    const D = [];
    let dmin = Infinity;
    for (let i = 0; i < K; i++) {
      const row = [];
      for (let j = 0; j < M; j++) {
        const d = Math.hypot(P[3 * i] - P[3 * (K + j)], P[3 * i + 1] - P[3 * (K + j) + 1], P[3 * i + 2] - P[3 * (K + j) + 2]);
        row.push([d, j]); dmin = Math.min(dmin, d);
      }
      row.sort((a, b) => a[0] - b[0]);
      D.push(row);
    }
    let e = 0;
    for (let i = 0; i < K; i++) for (let k = 0; k < this.topk; k++, e++) {
      const [d, j] = D[i][k];
      const s = Math.exp(-(d - dmin) / this.falloff);
      for (let c = 0; c < 3; c++) { this.ePos[6 * e + c] = P[3 * i + c]; this.ePos[6 * e + 3 + c] = P[3 * (K + j) + c]; }
      // light background: fade toward the backdrop grey instead of toward black
      const bg = 0.91, m = (c) => bg + (c - bg) * s;
      const a = this.bodyColor, b = this.objectColor;
      this.eCol.set([m(a.r), m(a.g), m(a.b), m(b.r), m(b.g), m(b.b)], 6 * e);
    }
    this.edges.geometry.attributes.position.needsUpdate = true;
    this.edges.geometry.attributes.color.needsUpdate = true;
    this.points.geometry.attributes.position.needsUpdate = true;
    this.edges.geometry.computeBoundingSphere(); this.points.geometry.computeBoundingSphere();
  }
  set visible(v) { this.group.visible = v; }
}

return { THREE, fetchJSON, fetchBin, loadRobot, loadClip, material, makeStage, Rig, rootAt, yawAt, toThree, ViewRenderer, frameCamera, resetCamera, syncControls, FIELD_KP, farthestPoints, fieldKeypoints, FieldOverlay };
})();
