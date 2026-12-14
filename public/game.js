// Screamliner: the 3D park, the builder, the ride and the screens. Rules and physics live in core.js.
import * as THREE from './three.min.js';
import * as C from './core.js';
const { U, H, BASE, GAP, NCARS, S0, MPH } = C;   // the plot size (C.GX, C.GZ) changes with the park, so it is always read live

const qs = new URLSearchParams(location.search), TEST = qs.has('test'), DEBUG = TEST || qs.has('debug');
const $ = s => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- saves ----------
const PFX = TEST ? 'screamliner.test.' : 'screamliner.';
const store = {
  get(k, d) { try { const v = localStorage.getItem(PFX + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(PFX + k, JSON.stringify(v)); } catch { } },
  del(k) { try { localStorage.removeItem(PFX + k); } catch { } },
};
let players = store.get('players', []), me = null, save = null;
const blank = () => ({ stars: {}, drafts: {}, free: [], crew: ['biscuit', 'crooner', 'bolt'], paint: 'slime', train: 'coaster', best: { mph: 0, ft: 0, flop: 0, screams: 0 } });
const persist = () => { if (me) store.set('v1.' + me.id, save); };
function pickPlayer(p) { me = p; save = { ...blank(), ...store.get('v1.' + p.id, {}) }; store.set('last', p.id); applyCrew(); }
const starsOf = id => { const s = save.stars[id]; return s ? (s.done ? 1 : 0) + (s.bonus ? 1 : 0) + (s.called ? 1 : 0) : 0; };
const totalStars = () => C.JOBS.reduce((a, j) => a + starsOf(j.id), 0);
const jobOpen = job => { const need = C.jobNeeds(job); return !need || !!(save.stars[need] || {}).done; };
let musicOn = store.get('music', true);

// ---------- sound (all synth, no files) ----------
const AU = {
  ctx: null, out: null, wind: null, rumble: null, musicT: null, step: 0,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext; this.ctx = new AC();
      this.out = this.ctx.createGain(); this.out.gain.value = 0.7; this.out.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
      const mk = (type, f) => { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; const fl = this.ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; const g = this.ctx.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.out); s.start(); return { fl, g }; };
      this.wind = mk('bandpass', 500); this.rumble = mk('lowpass', 110);
      this.music(musicOn);
    } catch { this.ctx = null; }
  },
  tone(f, dur, type = 'triangle', vol = 0.2, f2 = null, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + dur + 0.05);
  },
  burst(dur, freq, vol = 0.3, type = 'lowpass') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = this.ctx.createBufferSource(), fl = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise; fl.type = type; fl.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  },
  place(i = 0) { this.tone(330 + i * 40, 0.09, 'square', 0.08); this.burst(0.05, 2500, 0.12, 'highpass'); },
  buzz() { this.tone(110, 0.22, 'sawtooth', 0.12, 80); },
  undo() { this.tone(300, 0.1, 'triangle', 0.12, 180); },
  click() { this.tone(520, 0.05, 'triangle', 0.1); },
  clack() { this.tone(95, 0.04, 'square', 0.07); this.burst(0.03, 1800, 0.1, 'highpass'); },
  thud() { this.burst(0.18, 160, 0.5); this.tone(180, 0.2, 'sine', 0.2, 60); },
  boing() { this.tone(220, 0.3, 'sine', 0.2, 520); },
  whoosh() { this.burst(0.7, 900, 0.35, 'bandpass'); this.tone(200, 0.6, 'sawtooth', 0.08, 900); },
  uhoh() { this.tone(330, 0.25, 'triangle', 0.2); this.tone(247, 0.4, 'triangle', 0.2, null, 0.28); },
  horn() {
    if (train.type === 'steam') { this.tone(622, 0.75, 'square', 0.05); this.tone(740, 0.75, 'square', 0.05); this.tone(932, 0.75, 'triangle', 0.09); this.burst(0.5, 3000, 0.05); }
    else if (train.type === 'xmas') for (const w of [0, 0.3]) { this.tone(1568, 0.7, 'sine', 0.16, null, w); this.tone(2349, 0.5, 'sine', 0.07, null, w); this.tone(3136, 0.25, 'triangle', 0.04, null, w); }   // a bell: ding-ding
    else { this.tone(233, 0.5, 'sawtooth', 0.1); this.tone(311, 0.5, 'sawtooth', 0.1); }
  },
  star(i) { this.tone([660, 880, 1175][i] || 880, 0.35, 'triangle', 0.22); },
  fanfare() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.2, null, i * 0.11)); },
  joined() { [523, 784, 1047].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.16, null, i * 0.08)); },
  growl() { this.tone(64, 1.2, 'sawtooth', 0.24, 36); this.burst(1, 240, 0.3); },
  chomp() { [0, 0.17, 0.34, 0.51].forEach(w => this.tone(150, 0.12, 'square', 0.2, 55, w)); this.burst(0.6, 300, 0.4); this.tone(120, 0.6, 'sawtooth', 0.2, 50, 0.9); },
  heart(vol) { this.tone(58, 0.13, 'sine', vol); this.tone(50, 0.16, 'sine', vol * 0.8, null, 0.15); },
  thunder() { this.burst(2.4, 110, 0.5); this.burst(0.35, 900, 0.18, 'bandpass'); },
  // the ride tune: a gallop whose beat is driven by the train's speed
  rideNote(i) {
    const prog = [[110, 220, 261.6, 329.6], [87.3, 174.6, 220, 261.6], [130.8, 196, 261.6, 329.6], [98, 196, 246.9, 293.7]], ch = prog[(i >> 3) % 4], k = i % 8;
    if (k % 4 === 0) this.tone(ch[0], 0.24, 'triangle', 0.12);
    this.tone(ch[1 + [0, 1, 2, 1, 0, 2, 1, 2][k]] * (k > 3 ? 2 : 1), 0.11, 'square', 0.022);
  },
  boo() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain(), fl = this.ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.8);
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(1400, t); fl.frequency.exponentialRampToValueAtTime(300, t + 0.8);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.35, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(fl).connect(g).connect(this.out); o.start(t); o.stop(t + 1);
  },
  scream(len = 1.3, pitch = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, g = this.ctx.createGain(), fl = this.ctx.createBiquadFilter(), lfo = this.ctx.createOscillator(), lg = this.ctx.createGain();
    fl.type = 'bandpass'; fl.frequency.value = 1300; fl.Q.value = 1.4;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.11, t + 0.08); g.gain.setValueAtTime(0.11, t + len * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    lfo.frequency.value = 9; lg.gain.value = 22; lfo.connect(lg); lfo.start(t); lfo.stop(t + len + 0.1);
    for (const f of [620, 790, 985]) {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.75 * pitch, t); o.frequency.exponentialRampToValueAtTime(f * 1.25 * pitch, t + len * 0.25); o.frequency.exponentialRampToValueAtTime(f * 0.9 * pitch, t + len);
      lg.connect(o.frequency); o.connect(fl); o.start(t); o.stop(t + len + 0.1);
    }
    fl.connect(g).connect(this.out);
  },
  ride(v, on) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = on ? clamp(Math.abs(v) / 24, 0, 1) : 0;
    this.wind.g.gain.setTargetAtTime(k * k * 0.5, t, 0.1); this.wind.fl.frequency.setTargetAtTime(350 + k * 1500, t, 0.1);
    this.rumble.g.gain.setTargetAtTime(on ? 0.12 + k * 0.5 : 0, t, 0.1);
  },
  // a slow spooky waltz for the office and the builder
  music(on) {
    clearInterval(this.musicT); this.musicT = null;
    if (!on || !this.ctx) return;
    const bass = [110, 110, 87.3, 87.3, 98, 98, 82.4, 82.4], chord = [[220, 261.6, 329.6], [220, 261.6, 329.6], [174.6, 220, 261.6], [174.6, 220, 261.6], [196, 246.9, 293.7], [196, 246.9, 293.7], [164.8, 207.7, 246.9], [164.8, 207.7, 246.9]];
    const tune = [659, 0, 587, 523, 0, 494, 440, 523, 659, 587, 0, 523, 494, 0, 415, 440, 0, 0, 523, 0, 587, 659, 0, 523];
    this.musicT = setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running' || this.quiet) return;
      const b = this.step % 3, bar = Math.floor(this.step / 3) % 8, n = tune[this.step % tune.length];
      if (b === 0) this.tone(bass[bar], 0.5, 'triangle', 0.1); else chord[bar].forEach(f => this.tone(f, 0.16, 'triangle', 0.028));
      if (n) this.tone(n, 0.3, 'sine', 0.05);
      this.step++;
    }, 300);
  },
};
addEventListener('pointerdown', () => AU.init(), { capture: true });
addEventListener('keydown', () => AU.init(), { capture: true });

// ---------- renderer and world ----------
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x1a1040, 0.0034);
const camera = new THREE.PerspectiveCamera(60, 1, 0.15, 2600);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const lam = (c, o) => new THREE.MeshLambertMaterial({ color: c, ...o });
const bas = (c, o) => new THREE.MeshBasicMaterial({ color: c, ...o });
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };
const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
const ball = (r, mat, x, y, z, ws = 10, hs = 8) => mesh(new THREE.SphereGeometry(r, ws, hs), mat, x, y, z);
const cyl = (r1, r2, h, mat, x, y, z, seg = 8) => mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat, x, y, z);
const cone = (r, h, mat, x, y, z, seg = 8) => mesh(new THREE.ConeGeometry(r, h, seg), mat, x, y, z);

function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
const GLOW = glowTex();
function label(text, { size = 3, color = '#fff', bg = 'rgba(11,6,32,.85)', edge = '#5dff8f' } = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); g.font = 'bold 64px "Trebuchet MS", sans-serif';
  const w = Math.ceil(g.measureText(text).width) + 48; c.width = w; c.height = 96;
  g.font = 'bold 64px "Trebuchet MS", sans-serif'; g.fillStyle = bg; g.strokeStyle = edge; g.lineWidth = 6;
  g.beginPath(); g.roundRect(3, 3, w - 6, 90, 22); g.fill(); g.stroke();
  g.fillStyle = color; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(text, w / 2, 50);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, fog: false }));
  sp.scale.set(size * w / 96, size, 1); sp.renderOrder = 10; return sp;
}

// The build plot, its grid lines, and the fence with party lights. Rebuilt when the park's plot size changes.
function buildPlot() {
  const GX = C.GX, GZ = C.GZ, g = world.plotG, k = LOOK[world.park] || LOOK.haunt;
  clearGroup(g); g.userData.size = GX + 'x' + GZ;
  const plot = mesh(new THREE.PlaneGeometry(GX * U + 6, GZ * U + 6), lam(k.plot)); plot.rotation.x = -Math.PI / 2; plot.position.y = 0.03; world.plot = plot; g.add(plot);
  const gp = [];
  for (let i = 0; i <= GX; i++) { const x = (i - GX / 2) * U; gp.push(x, 0.08, -GZ * U / 2, x, 0.08, GZ * U / 2); }
  for (let i = 0; i <= GZ; i++) { const z = (i - GZ / 2) * U; gp.push(-GX * U / 2, 0.08, z, GX * U / 2, 0.08, z); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  world.grid = new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: k.line || 0x5dff8f, transparent: true, opacity: k.lineA || 0.22 })); g.add(world.grid);
  const hx = GX * U / 2 + 4, hz = GZ * U / 2 + 4, posts = [], bulbs = [], bcol = [], cols = [[0.36, 1, 0.56], [1, 0.6, 0.18], [0.75, 0.4, 1], [1, 0.35, 0.6]];
  const edge = (x0, z0, x1, z1, n) => { for (let i = 0; i < n; i++) { const k = i / n; posts.push([x0 + (x1 - x0) * k, z0 + (z1 - z0) * k]); for (let j = 0; j < 5; j++) { const kk = k + (j / 5) / n, sag = Math.sin(j / 5 * Math.PI) * 1.1; bulbs.push(x0 + (x1 - x0) * kk, 4.4 - sag, z0 + (z1 - z0) * kk); const c = cols[(bulbs.length / 3 | 0) % 4]; bcol.push(c[0], c[1], c[2]); } } };
  const nx = Math.round(GX * 6 / 7), nz = Math.round(GZ * 0.9);
  edge(-hx, -hz, hx, -hz, nx); edge(hx, -hz, hx, hz, nz); edge(hx, hz, -hx, hz, nx); edge(-hx, hz, -hx, -hz, nz);
  const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.2, 4.6, 6), lam(0x2a1d4d), posts.length), m4 = new THREE.Matrix4();
  posts.forEach((p, i) => pm.setMatrixAt(i, m4.makeTranslation(p[0], 2.3, p[1]))); g.add(pm);
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bulbs, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(bcol, 3));
  g.add(new THREE.Points(bg, new THREE.PointsMaterial({ size: 2.6, map: GLOW, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
}

const world = { ghosts: [], bats: [], grid: null, fw: [], inst: [], trees: [], haunt: [], moonG: null, park: 'haunt', boltT: 7, flash: 0, bolt: null };
function buildWorld() {
  const hs = o => { world.haunt.push(o); scene.add(o); return o; };
  // sky
  const sky = mesh(new THREE.SphereGeometry(1800, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x060316) }, mid: { value: new THREE.Color(0x2c1362) }, bot: { value: new THREE.Color(0x2c8a63) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot; void main(){ float h = normalize(vP).y; vec3 c = mix(mid, top, smoothstep(0.0, 0.55, h)); c = mix(bot, c, smoothstep(-0.04, 0.16, h)); gl_FragColor = vec4(c, 1.0); }',
  }));
  world.sky = sky; scene.add(sky);
  const sp = [], sc = [];
  for (let i = 0; i < 900; i++) { const a = Math.random() * 6.283, e = Math.asin(0.08 + Math.random() * 0.92), r = 1700; sp.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); const b = 0.5 + Math.random() * 0.5; sc.push(b, b, b * (0.8 + Math.random() * 0.2)); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  world.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false })); scene.add(world.stars);
  const moon = ball(95, bas(0xfff2c2, { fog: false }), -520, 520, -1250, 24, 16); hs(moon);
  for (const [x, y, r] of [[-30, 20, 18], [25, -25, 12], [35, 30, 9], [-15, -40, 8]]) moon.add(mesh(new THREE.CircleGeometry(r, 16), bas(0xe2cf96, { fog: false }), x, y, 96));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xfff0b0, blending: THREE.AdditiveBlending, fog: false, depthWrite: false, opacity: 0.55 })); halo.scale.set(620, 620, 1); halo.position.copy(moon.position); hs(halo);
  world.moon = [moon, halo, sky, world.stars];

  world.hemi = new THREE.HemisphereLight(0x9c94ff, 0x1c3324, 1.25); scene.add(world.hemi);
  const sun = new THREE.DirectionalLight(0xc9d6ff, 1.5); sun.position.set(-0.5, 0.8, -0.6); scene.add(sun);
  const warm = new THREE.DirectionalLight(0xff9a4a, 0.5); warm.position.set(0.6, 0.3, 0.8); scene.add(warm);

  // ground and the build plot
  const ground = mesh(new THREE.CircleGeometry(1500, 48), lam(0x14251c)); ground.rotation.x = -Math.PI / 2; scene.add(ground); world.ground = ground;
  world.plotG = new THREE.Group(); scene.add(world.plotG); buildPlot();
  const m4 = new THREE.Matrix4(), hx = 14 * U / 2 + 4, hz = 10 * U / 2 + 4, cols = [[0.36, 1, 0.56], [1, 0.6, 0.18], [0.75, 0.4, 1], [1, 0.35, 0.6]];   // the fairground's fence, for placing scenery

  // woods, pumpkins and gravestones outside the fence
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const outside = (rmin, rmax) => { for (; ;) { const a = rnd() * 6.283, r = rmin + rnd() * (rmax - rmin), x = Math.cos(a) * r, z = Math.sin(a) * r * 0.85; if (Math.abs(x) > hx + 5 || Math.abs(z) > hz + 5) return [x, z]; } };
  const pines = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), lam(0x10301f), 230), q = new THREE.Quaternion();
  for (let i = 0; i < 230; i++) { const [x, z] = outside(62, 420), s = 5 + rnd() * 9; pines.setMatrixAt(i, m4.compose(V3(x, s * 1.4, z), q, V3(s * 0.7, s * 2.8, s * 0.7))); }
  hs(pines); world.inst.push(pines);
  const pk = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), lam(0xff7a1a, { emissive: 0x7a2a00 }), 46), pglow = [];
  for (let i = 0; i < 46; i++) { const [x, z] = outside(58, 130), s = 0.7 + rnd() * 1.1; pk.setMatrixAt(i, m4.compose(V3(x, s * 0.75, z), q, V3(s, s * 0.8, s))); pglow.push(x, s * 0.9, z); }
  hs(pk); world.inst.push(pk);
  const pgg = new THREE.BufferGeometry(); pgg.setAttribute('position', new THREE.Float32BufferAttribute(pglow, 3));
  hs(new THREE.Points(pgg, new THREE.PointsMaterial({ size: 7, map: GLOW, color: 0xffa23a, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })));
  const gs = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 2.4, 0.4), lam(0x6f6a86), 28);
  for (let i = 0; i < 28; i++) { const x = -hx - 14 - (i % 7) * 5 - rnd() * 2, z = 6 + Math.floor(i / 7) * 6 + rnd() * 2; gs.setMatrixAt(i, m4.compose(V3(x, 1.1, z), q.setFromEuler(new THREE.Euler(0, rnd() * 0.5 - 0.25, rnd() * 0.24 - 0.12)), V3(1, 0.8 + rnd() * 0.5, 1))); }
  hs(gs); world.inst.push(gs);
  for (let i = 0; i < 9; i++) {   // bare trees
    const [x, z] = outside(60, 110), t = new THREE.Group(), m = lam(0x1d1430);
    t.add(cyl(0.5, 0.9, 9, m, 0, 4.5, 0, 6));
    for (let k = 0; k < 4; k++) { const b = cyl(0.14, 0.34, 5.5, m, 0, 0, 0, 5); b.position.set(Math.cos(k * 1.7) * 1.6, 8.2 + k * 0.6, Math.sin(k * 1.7) * 1.6); b.rotation.set(Math.sin(k * 1.7) * 0.8, 0, -Math.cos(k * 1.7) * 0.8); t.add(b); }
    t.position.set(x, 0, z); t.scale.setScalar(0.9 + rnd() * 0.7); hs(t); world.trees.push(t);
  }

  // the haunted house on the hill
  const house = new THREE.Group(), dark = lam(0x1a1232), win = bas(0xffd75e), roof = lam(0x0e0a20);
  house.add(mesh(new THREE.SphereGeometry(60, 20, 10, 0, 6.283, 0, 1.2), lam(0x12261b), 0, -38, 0));
  house.add(box(30, 26, 22, dark, 0, 32, 0), box(12, 44, 12, dark, -16, 41, 2), box(10, 34, 10, dark, 17, 36, -2));
  const r1 = cone(24, 16, roof, 0, 53, 0, 4); r1.rotation.y = Math.PI / 4; house.add(r1);
  const r2 = cone(10, 18, roof, -16, 72, 2, 4); r2.rotation.y = Math.PI / 4; house.add(r2);
  const r3 = cone(8.5, 14, roof, 17, 60, -2, 4); r3.rotation.y = Math.PI / 4; house.add(r3);
  for (const [x, y] of [[-8, 36], [0, 36], [8, 36], [-8, 27], [8, 27], [-16, 52], [-16, 42], [17, 44]]) house.add(box(3, 4.6, 0.3, win, x, y, x === -16 ? 8.2 : x === 17 ? 3.2 : 11.2));
  house.add(box(5, 8, 0.3, bas(0x5dff8f), 0, 23, 11.2));
  house.position.set(-150, 0, -230); house.rotation.y = 0.45; hs(house);

  // the ghost wheel
  const wheel = new THREE.Group(), rim = bas(0x8a4dff), R = 34;
  wheel.add(mesh(new THREE.TorusGeometry(R, 0.7, 6, 44), rim), mesh(new THREE.TorusGeometry(R * 0.55, 0.4, 6, 36), bas(0x5dff8f)));
  const wb = [], wc = [];
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * 6.283, sp2 = cyl(0.3, 0.3, R, rim, Math.cos(a) * R / 2, Math.sin(a) * R / 2, 0, 5); sp2.rotation.z = a - Math.PI / 2; wheel.add(sp2);
    const cab = box(4.5, 4, 4, lam([0xff7a1a, 0x35d46a, 0xe8314a, 0x4fd6ff][i % 4], { emissive: 0x221133 }), Math.cos(a) * R, Math.sin(a) * R, 0); cab.userData.cab = 1; wheel.add(cab);
    for (let j = 0; j < 4; j++) { const b = a + j / 4 * (6.283 / 12); wb.push(Math.cos(b) * R, Math.sin(b) * R, 1); const c = cols[(i + j) % 4]; wc.push(c[0], c[1], c[2]); }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wb, 3)); wg.setAttribute('color', new THREE.Float32BufferAttribute(wc, 3));
  wheel.add(new THREE.Points(wg, new THREE.PointsMaterial({ size: 6, map: GLOW, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
  wheel.position.set(105, R + 8, -125); hs(wheel); world.wheel = wheel;
  for (const s of [-1, 1]) { const leg = cyl(0.8, 1.2, R + 12, lam(0x2a1d4d), 105 + s * 9, (R + 8) / 2, -125 + 3, 6); leg.rotation.z = s * 0.24; hs(leg); }

  // the big top
  const tc = document.createElement('canvas'); tc.width = 256; tc.height = 4; const tg = tc.getContext('2d');
  for (let i = 0; i < 16; i++) { tg.fillStyle = i % 2 ? '#ff7a1a' : '#5a2ca0'; tg.fillRect(i * 16, 0, 16, 4); }
  const tt = new THREE.CanvasTexture(tc); tt.colorSpace = THREE.SRGBColorSpace;
  const tent = new THREE.Group(), tm = new THREE.MeshLambertMaterial({ map: tt, emissive: 0x1a0a22 });
  tent.add(cyl(22, 22, 12, tm, 0, 6, 0, 24), cone(25, 18, tm, 0, 21, 0, 24), cyl(0.3, 0.3, 8, lam(0x2a1d4d), 0, 33, 0, 5), box(4, 2.4, 0.2, bas(0x5dff8f), 2, 35.5, 0));
  tent.position.set(140, 0, 92); hs(tent);

  // drifting ghosts and circling bats
  for (let i = 0; i < 6; i++) { const g = makeGhost(); g.scale.setScalar(3 + (i % 3)); g.userData = { a: i * 1.05, r: 78 + (i % 3) * 22, h: 14 + i * 5, sp: 0.05 + (i % 2) * 0.03 }; hs(g); world.ghosts.push(g); }
  const wingG = new THREE.BufferGeometry(); wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.5, 0, 0, -0.5, 1.6, 0.2, 0], 3));
  for (let i = 0; i < 10; i++) {
    const b = new THREE.Group(), m = bas(0x05030c, { side: THREE.DoubleSide, fog: false }), l = mesh(wingG, m), r = mesh(wingG, m); r.scale.x = -1;
    b.add(l, r, ball(0.3, m, 0, 0, 0, 6, 5)); b.userData = { a: i * 0.9, r: 40 + i * 9, h: 32 + (i % 4) * 9, sp: 0.35 + (i % 3) * 0.12, l, r }; b.scale.setScalar(1.6);
    hs(b); world.bats.push(b);
  }

  // the station
  const st = new THREE.Group(), c0 = C.cellCenter(C.START.x, C.START.z, 0), wood = lam(0x3a2866), trim = bas(0x5dff8f);
  st.add(box(U + 2, BASE - 0.35, 2.6, wood, 0, (BASE - 0.35) / 2, 2.6), box(U + 2, BASE - 0.35, 2.6, wood, 0, (BASE - 0.35) / 2, -2.6));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) st.add(cyl(0.16, 0.16, 5, lam(0x1f1440), sx * (U / 2 + 0.6), BASE + 2.2, sz * 3.5, 6));
  const rf = box(U + 3.4, 0.4, 8.6, lam(0x241650), 0, BASE + 4.8, 0); st.add(rf, box(U + 3.6, 0.22, 0.22, trim, 0, BASE + 4.55, 4.3), box(U + 3.6, 0.22, 0.22, trim, 0, BASE + 4.55, -4.3));
  const sign = label('SCREAMLINER', { size: 1.7, color: '#5dff8f', edge: '#ff9a2e' }); sign.position.set(0, BASE + 6.4, 0); st.add(sign);
  st.position.set(c0.x, 0, c0.z); scene.add(st);

  // the Moon park: craters, rocks, a flag and the Earth in the sky
  const mg = new THREE.Group(), rock = lam(0x55556a);
  const cr = new THREE.InstancedMesh(new THREE.RingGeometry(0.72, 1, 20), lam(0x4a4a5c), 70), cf = new THREE.InstancedMesh(new THREE.CircleGeometry(0.74, 20), lam(0x62627a), 70), flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  for (let i = 0; i < 70; i++) { const a = rnd() * 6.283, r = 20 + rnd() * 520, sc = 3 + rnd() * 16, x = Math.cos(a) * r, z = Math.sin(a) * r; cr.setMatrixAt(i, m4.compose(V3(x, 0.07, z), flat, V3(sc, sc, 1))); cf.setMatrixAt(i, m4.compose(V3(x, 0.05, z), flat, V3(sc, sc, 1))); }
  const rk = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), rock, 90);
  for (let i = 0; i < 90; i++) { const [x, z] = outside(62, 480), sc = 0.6 + rnd() * 3.4; rk.setMatrixAt(i, m4.compose(V3(x, sc * 0.4, z), q.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3)), V3(sc, sc * 0.7, sc))); }
  mg.add(cr, cf, rk); world.inst.push(rk);
  const earth = ball(150, bas(0x2f7fe0, { fog: false }), 420, 560, -1250, 28, 20);
  for (const [x, y, zz, sc] of [[-40, 50, 132, 60], [50, -20, 138, 46], [-70, -60, 118, 38], [80, 70, 102, 34], [10, 100, 108, 30]]) { const land = ball(1, bas(0x3fae5a, { fog: false }), x, y, zz, 10, 8); land.scale.set(sc, sc * 0.7, 10); earth.add(land); }
  const eh = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0x7fb8ff, blending: THREE.AdditiveBlending, fog: false, depthWrite: false, opacity: 0.5 })); eh.scale.set(760, 760, 1); eh.position.copy(earth.position);
  mg.add(earth, eh, cyl(0.08, 0.08, 7, lam(0xd7dde3), c0.x - 9, 3.5, c0.z + 9, 6), box(3, 1.8, 0.06, bas(0x5dff8f), c0.x - 7.45, 6, c0.z + 9));
  mg.visible = false; scene.add(mg); world.moonG = mg;
  // the Deep Sea park: sand, seaweed, coral, a wreck, fish, jellyfish, bubbles and one whale
  const seaGrp = new THREE.Group();
  const weed = new THREE.InstancedMesh(new THREE.ConeGeometry(0.5, 1, 5), lam(0x1fae62, { emissive: 0x06381c }), 170), coral = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), lam(0xff6f91, { emissive: 0x5a1830 }), 60), srock = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), lam(0x3f5a66), 40);
  for (let i = 0; i < 170; i++) { const [x, z] = outside(62, 420), hh = 3 + rnd() * 9; weed.setMatrixAt(i, m4.compose(V3(x, hh / 2, z), q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.3, rnd() * 6, (rnd() - 0.5) * 0.3)), V3(0.7 + rnd(), hh, 0.7 + rnd()))); }
  for (let i = 0; i < 60; i++) { const [x, z] = outside(62, 380), sc = 0.8 + rnd() * 2.4; coral.setMatrixAt(i, m4.compose(V3(x, sc * 0.6, z), q.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3)), V3(sc, sc * 1.3, sc))); coral.setColorAt(i, new THREE.Color([0xff6f91, 0xffa94d, 0xc77dff, 0x4fd6ff][i % 4])); }
  for (let i = 0; i < 40; i++) { const [x, z] = outside(62, 460), sc = 1 + rnd() * 5; srock.setMatrixAt(i, m4.compose(V3(x, sc * 0.3, z), q.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3)), V3(sc, sc * 0.6, sc))); }
  seaGrp.add(weed, coral, srock); world.inst.push(weed, coral, srock);
  const ship = new THREE.Group(), plank = lam(0x5a3a22);
  ship.add(box(30, 7, 9, plank, 0, 3.5, 0), box(9, 5, 8, plank, -12, 9, 0), cyl(0.5, 0.6, 22, plank, 2, 16, 0, 6), cyl(0.3, 0.3, 12, plank, 2, 20, 0, 6).rotateZ(Math.PI / 2), box(0.1, 8, 9, lam(0xd8d2b8, { transparent: true, opacity: 0.8, side: THREE.DoubleSide }), 2.5, 15, 0), cone(4.5, 9, plank, 19, 3.5, 0, 4).rotateZ(-Math.PI / 2));
  ship.position.set(-98, -1, -62); ship.rotation.set(0.12, 0.5, 0.28); seaGrp.add(ship);
  world.fish = [];
  for (let i = 0; i < 18; i++) {
    const f = new THREE.Group(), m = lam([0xffa94d, 0x4fd6ff, 0xffe23e, 0xff6f91][i % 4], { emissive: 0x222222 });
    f.add(ball(0.9, m, 0, 0, 0, 8, 6), cone(0.6, 1, m, 0, 0, -1.1, 4).rotateX(-Math.PI / 2), ball(0.14, bas(0x0b0620), 0.35, 0.2, 0.6, 5, 4), ball(0.14, bas(0x0b0620), -0.35, 0.2, 0.6, 5, 4));
    f.children[0].scale.set(0.45, 0.8, 1.3); f.scale.setScalar(0.8 + (i % 5) * 0.35); f.userData = { a: i * 1.3, r: 78 + (i * 37) % 110, h: 6 + (i * 11) % 40, sp: (i % 2 ? 1 : -1) * (0.12 + (i % 4) * 0.05) };
    seaGrp.add(f); world.fish.push(f);
  }
  const whale = new THREE.Group(), wm = lam(0x16405c);
  whale.add(ball(1, wm, 0, 0, 0, 14, 10), cone(0.5, 1.2, wm, 0, 0.05, -1.25, 6).rotateX(-Math.PI / 2), box(1.3, 0.08, 0.5, wm, 0, 0.05, -1.9), box(0.5, 0.06, 0.3, wm, 0.55, -0.2, 0.3), box(0.5, 0.06, 0.3, wm, -0.55, -0.2, 0.3));
  whale.children[0].scale.set(0.5, 0.45, 1.3); whale.scale.setScalar(26); whale.userData = { a: 2, r: 250, h: 70, sp: 0.035 }; seaGrp.add(whale); world.fish.push(whale);
  world.jelly = [];
  for (let i = 0; i < 7; i++) { const j = makeGhost(); j.traverse(o => { if (o.material && o.material.isMeshLambertMaterial) { o.material.color.setHex(0xff9ae0); o.material.emissive.setHex(0xa23a8c); } }); j.scale.setScalar(3 + (i % 3) * 1.5); j.userData = { x: Math.cos(i * 0.9) * (80 + i * 14), z: Math.sin(i * 0.9) * (70 + i * 12), h: 22 + i * 6, ph: i }; seaGrp.add(j); world.jelly.push(j); }
  const bp = new Float32Array(260 * 3); for (let i = 0; i < 260; i++) { bp[i * 3] = (rnd() - 0.5) * 260; bp[i * 3 + 1] = rnd() * 70; bp[i * 3 + 2] = (rnd() - 0.5) * 220; }
  const bubG = new THREE.BufferGeometry(); bubG.setAttribute('position', new THREE.BufferAttribute(bp, 3));
  world.bubbles = new THREE.Points(bubG, new THREE.PointsMaterial({ map: GLOW, color: 0xc8f4ff, size: 1.6, transparent: true, opacity: 0.6, depthWrite: false })); seaGrp.add(world.bubbles);
  seaGrp.visible = false; scene.add(seaGrp); world.seaG = seaGrp;

  // the North Pole: snowy pines, igloos, candy-cane posts, snowmen, a toy workshop, the northern lights, falling snow and one bright star
  const pg = new THREE.Group(), bx = C.GRIDS.big.gx * U / 2 + 4, bz = C.GRIDS.big.gz * U / 2 + 4, snow = lam(0xf4f8ff, { emissive: 0x1a2030 });
  const outBig = (rmin, rmax) => { for (; ;) { const a = rnd() * 6.283, r = rmin + rnd() * (rmax - rmin), x = Math.cos(a) * r, z = Math.sin(a) * r * 0.85; if (Math.abs(x) > bx + 6 || Math.abs(z) > bz + 6) return [x, z]; } };
  const spine = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), lam(0x1d5a3c), 200), scap = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), snow, 200);
  for (let i = 0; i < 200; i++) { const [x, z] = outBig(110, 460), s = 5 + rnd() * 9; spine.setMatrixAt(i, m4.compose(V3(x, s * 1.4, z), q.identity(), V3(s * 0.7, s * 2.8, s * 0.7))); scap.setMatrixAt(i, m4.compose(V3(x, s * 2.2, z), q, V3(s * 0.42, s * 1.3, s * 0.42))); }
  pg.add(spine, scap); world.inst.push(spine, scap);
  const drift = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 6, 0, 6.283, 0, Math.PI / 2), snow, 60);
  for (let i = 0; i < 60; i++) { const [x, z] = outBig(104, 420), s = 3 + rnd() * 9; drift.setMatrixAt(i, m4.compose(V3(x, 0, z), q.identity(), V3(s * 1.6, s * 0.45, s))); }
  pg.add(drift); world.inst.push(drift);
  for (let i = 0; i < 5; i++) {   // igloos
    const ig = new THREE.Group(), ice = lam(0xe6f2ff, { emissive: 0x16304a });
    ig.add(mesh(new THREE.SphereGeometry(5, 16, 8, 0, 6.283, 0, Math.PI / 2), ice), mesh(new THREE.CylinderGeometry(1.8, 1.8, 4, 10, 1, false, 0, Math.PI), ice, 0, 0, 5).rotateX(Math.PI / 2).rotateY(Math.PI / 2), box(1.6, 2, 0.2, bas(0xffc65a), 0, 1, 7));
    const a = -0.5 - i * 0.55; ig.position.set(Math.cos(a) * 150, 0, Math.sin(a) * 125); ig.rotation.y = -a - Math.PI / 2; pg.add(ig);
  }
  const ccTex = (() => { const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g2 = c.getContext('2d'); for (let i = 0; i < 8; i++) { g2.fillStyle = i % 2 ? '#ffffff' : '#e8314a'; g2.fillRect(0, i * 8, 4, 8); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const ccm = new THREE.MeshLambertMaterial({ map: ccTex, emissive: 0x220808 });
  for (let i = 0; i < 12; i++) {   // candy-cane posts just outside the fence
    const cc = new THREE.Group(), x = i < 6 ? -bx + (i + 0.5) * (2 * bx / 6) : -bx - 8 + (i % 2) * (2 * bx + 16), z = i < 6 ? -bz - 8 : -bz + ((i - 6) >> 1) * bz;
    cc.add(cyl(0.6, 0.6, 12, ccm, 0, 6, 0, 10)); const hook = mesh(new THREE.TorusGeometry(1.8, 0.6, 8, 14, Math.PI), ccm, 1.8, 12, 0); cc.add(hook);
    cc.position.set(x, 0, z); cc.rotation.y = i * 1.3; pg.add(cc);
  }
  for (let i = 0; i < 6; i++) {   // big snowmen
    const sm = new THREE.Group(), coal = bas(0x15151c);
    sm.add(ball(3, snow, 0, 2.6, 0, 14, 10), ball(2.2, snow, 0, 6.6, 0, 14, 10), ball(1.6, snow, 0, 9.6, 0, 12, 8), cone(0.35, 1.8, lam(0xff8a1a), 0, 9.6, 1.9, 6).rotateX(Math.PI / 2), ball(0.22, coal, -0.55, 10.1, 1.4, 6, 5), ball(0.22, coal, 0.55, 10.1, 1.4, 6, 5), cyl(1.15, 1.15, 0.15, coal, 0, 10.95, 0, 12), cyl(0.85, 0.85, 1.6, coal, 0, 11.8, 0, 12), cyl(1.75, 1.95, 0.6, lam(0x2f9a5a), 0, 8.3, 0, 12));
    const [x, z] = outBig(108, 200); sm.position.set(x, 0, z); sm.rotation.y = Math.atan2(-x, -z); pg.add(sm);
  }
  { // the toy workshop
    const ws = new THREE.Group(), wall = lam(0xb0453a), roof = lam(0xf4f8ff, { emissive: 0x1a2030 }), lit = bas(0xffd56a);
    ws.add(box(46, 18, 26, wall, 0, 9, 0), box(16, 30, 16, wall, -18, 15, 0));
    const r1 = cone(32, 14, roof, 0, 25, 0, 4); r1.rotation.y = Math.PI / 4; r1.scale.z = 0.6; ws.add(r1); const r2 = cone(12, 14, roof, -18, 37, 0, 4); r2.rotation.y = Math.PI / 4; ws.add(r2);
    for (const x of [-12, -4, 4, 12, 20]) ws.add(box(3.6, 4.4, 0.3, lit, x, 9, 13.2));
    ws.add(box(6, 9, 0.3, bas(0x2f9a5a), 2, 4.5, 13.2), box(2.4, 9, 2.4, lam(0x6a4a3a), 14, 26, -4));
    const sign = label('TOY WORKSHOP', { size: 4, color: '#ffd56a', edge: '#e8314a' }); sign.position.set(0, 21, 14); ws.add(sign);
    ws.position.set(30, 0, -175); pg.add(ws);
  }
  const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xfff6c8, blending: THREE.AdditiveBlending, fog: false, depthWrite: false })); star.scale.set(160, 160, 1); star.position.set(-200, 620, -1250); pg.add(star);
  const sx4 = new THREE.Shape(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 9 : 34; i ? sx4.lineTo(Math.sin(a) * r, Math.cos(a) * r) : sx4.moveTo(0, r); }
  const starM = mesh(new THREE.ShapeGeometry(sx4), bas(0xfffbe6, { fog: false })); starM.position.copy(star.position); starM.lookAt(0, 0, 0); pg.add(starM);
  world.aurora = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } },
    vertexShader: 'uniform float t; varying vec2 vU; void main(){ vU = uv; vec3 p = position; p.z += sin(p.x * 0.006 + t * 0.35) * 90.0 + sin(p.x * 0.017 - t * 0.6) * 30.0; p.y += sin(p.x * 0.01 + t * 0.2) * 25.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    fragmentShader: 'uniform float t; varying vec2 vU; void main(){ float band = smoothstep(0.0, 0.25, vU.y) * (1.0 - smoothstep(0.35, 1.0, vU.y)); float flick = 0.6 + 0.4 * sin(vU.x * 40.0 + t * 1.5) * sin(vU.x * 13.0 - t); vec3 c = mix(vec3(0.15, 1.0, 0.55), vec3(0.6, 0.3, 1.0), smoothstep(0.3, 1.0, vU.y)); gl_FragColor = vec4(c * band * flick * 0.7, 1.0); }',
  });
  for (const [z, y, rot] of [[-1000, 360, 0.15], [-800, 300, -0.35], [-1150, 430, 0.5]]) { const a = mesh(new THREE.PlaneGeometry(1800, 280, 90, 1), world.aurora, 0, y, z); a.rotation.y = rot; a.rotation.x = 0.25; pg.add(a); }
  const fp = new Float32Array(1400 * 3); for (let i = 0; i < 1400; i++) { fp[i * 3] = (rnd() - 0.5) * 420; fp[i * 3 + 1] = rnd() * 120; fp[i * 3 + 2] = (rnd() - 0.5) * 360; }
  const flG = new THREE.BufferGeometry(); flG.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  world.flakes = new THREE.Points(flG, new THREE.PointsMaterial({ map: GLOW, color: 0xffffff, size: 1.3, transparent: true, opacity: 0.85, depthWrite: false })); pg.add(world.flakes);
  pg.visible = false; scene.add(pg); world.poleG = pg;
}
// Three parks on the same plot: the haunted fairground, the Moon and the bottom of the sea (the physics for each is PARKS in core.js).
const LOOK = {
  haunt: { top: 0x060316, mid: 0x2c1362, bot: 0x2c8a63, fog: 0x1a1040, dens: 0.0034, ground: 0x14251c, plot: 0x1c3528, hemi: 0x9c94ff, hemiG: 0x1c3324 },
  moon: { top: 0x000000, mid: 0x02020a, bot: 0x14142a, fog: 0x06060f, dens: 0.0011, ground: 0x6f6f84, plot: 0x5c5c72, hemi: 0xdfe6ff, hemiG: 0x30303c },
  sea: { top: 0x0a6a9a, mid: 0x075780, bot: 0x064a6e, fog: 0x064a6e, dens: 0.0062, ground: 0xb89c62, plot: 0xa48a55, hemi: 0xa8ecff, hemiG: 0x2a6a70 },
  pole: { top: 0x030716, mid: 0x0d2a55, bot: 0x7fa6d6, fog: 0x6f8fbf, dens: 0.0018, ground: 0xdfe9f6, plot: 0xc6d6ea, hemi: 0xd8e8ff, hemiG: 0x7088aa, line: 0x2a5fa8, lineA: 0.4 },
};
function setPark(name) {
  if (world.park === name) return;
  world.park = name; const k = LOOK[name], u = world.sky.material.uniforms;
  for (const o of world.haunt) o.visible = name === 'haunt';
  world.moonG.visible = name === 'moon'; world.seaG.visible = name === 'sea'; world.poleG.visible = name === 'pole'; world.stars.visible = name !== 'sea';
  C.useGrid(name); if (world.plotG.userData.size !== C.GX + 'x' + C.GZ) buildPlot();
  world.grid.material.color.setHex(k.line || 0x5dff8f); world.grid.material.opacity = k.lineA || 0.22;
  u.top.value.setHex(k.top); u.mid.value.setHex(k.mid); u.bot.value.setHex(k.bot);
  scene.fog.color.setHex(k.fog); scene.fog.density = k.dens;
  world.ground.material.color.setHex(k.ground); world.plot.material.color.setHex(k.plot);
  world.hemi.color.setHex(k.hemi); world.hemi.groundColor.setHex(k.hemiG);
}

function makeGhost() {
  const g = new THREE.Group(), m = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x9fb5c9, transparent: true, opacity: 0.88 }), k = bas(0x0b0620);
  g.add(mesh(new THREE.SphereGeometry(0.5, 12, 8, 0, 6.283, 0, 1.57), m, 0, 0.3, 0), mesh(new THREE.CylinderGeometry(0.5, 0.62, 0.7, 12, 1, true), m, 0, -0.05, 0));
  for (let i = 0; i < 6; i++) g.add(cone(0.2, 0.34, m, Math.cos(i * 1.047) * 0.42, -0.52, Math.sin(i * 1.047) * 0.42, 5).rotateX(Math.PI));
  g.add(ball(0.09, k, 0.44, 0.38, -0.17, 6, 5), ball(0.09, k, 0.44, 0.38, 0.17, 6, 5), ball(0.12, k, 0.5, 0.14, 0, 6, 5));
  return g;
}

// ---------- the riders: low-poly versions of characters from the other games ----------
// Local frame: +X forward, +Y up, +Z right. Seated, about 1.1 m tall. userData.arms are the two shoulder pivots.
function makeRider(id) {
  const g = new THREE.Group(), arms = [];
  const eyes = (x, y, dz, r = 0.07, white = 0xffffff, pupil = 0x12091f) => { for (const s of [-1, 1]) { g.add(ball(r, bas(white), x, y, s * dz, 8, 6)); g.add(ball(r * 0.55, bas(pupil), x + r * 0.62, y, s * dz, 6, 5)); } };
  const arm = (mat, hand, y = 0.52, z = 0.3, len = 0.42, th = 0.075) => {
    for (const s of [-1, 1]) { const p = new THREE.Group(); p.position.set(0.04, y, s * z); const a = cyl(th, th, len, mat, len / 2, 0, 0, 6); a.rotation.z = Math.PI / 2; p.add(a); const h = hand(s); h.position.x = len; p.add(h); p.rotation.z = 0.15; g.add(p); arms.push(p); }
  };
  const torso = (mat, w = 0.26, h = 0.5) => { const t = mesh(new THREE.CapsuleGeometry(w, h - w, 4, 10), mat, 0, 0.32, 0); g.add(t); return t; };
  const bear = (fur, light, inner) => { g.add(ball(0.29, lam(fur), 0, 0.92, 0, 12, 10)); for (const s of [-1, 1]) { g.add(ball(0.11, lam(fur), -0.02, 1.16, s * 0.2, 8, 6)); g.add(ball(0.06, lam(inner), 0.04, 1.16, s * 0.2, 6, 5)); } g.add(ball(0.13, lam(light), 0.22, 0.86, 0, 8, 6), ball(0.045, bas(0x12091f), 0.34, 0.9, 0, 6, 5)); };
  if (id === 'crooner') {
    torso(lam(0xb9c6d6)); bear(0x5fb4e8, 0xc6ecff, 0x2b3a5c); eyes(0.25, 0.99, 0.11);
    const hair = ball(0.2, lam(0x2b3a5c), 0.03, 1.17, 0, 8, 6); hair.scale.set(1.25, 0.55, 0.8); g.add(hair, box(0.05, 0.3, 0.2, lam(0xc6ecff), 0.25, 0.42, 0));
    arm(lam(0x5fb4e8), () => ball(0.09, lam(0xc6ecff)));
  } else if (id === 'bolt') {
    torso(lam(0x6b5a8e)); bear(0x6b5a8e, 0xa796c7, 0xa796c7); eyes(0.25, 0.98, 0.11, 0.08, 0x0b0710, 0xffffff);
    g.add(cyl(0.015, 0.015, 0.22, lam(0x8f8f9c), 0, 1.3, 0, 4), ball(0.05, bas(0xff4d5e), 0, 1.42, 0, 6, 5), ball(0.17, lam(0xa796c7), 0.16, 0.36, 0, 8, 6));
    for (const s of [-1, 1]) g.add(cone(0.08, 0.14, lam(0xc0263a), 0.27, 0.62, s * 0.08, 5).rotateX(s * Math.PI / 2));
    arm(lam(0x3d3254), () => ball(0.09, lam(0x6b5a8e)));
  } else if (id === 'biscuit') {
    torso(lam(0x2b4fa8)); g.add(ball(0.28, lam(0xe9b872), 0, 0.92, 0, 12, 10)); eyes(0.24, 0.99, 0.11);
    g.add(box(0.26, 0.17, 0.2, lam(0xfbe7c6), 0.3, 0.86, 0), ball(0.05, bas(0x12091f), 0.43, 0.92, 0, 6, 5), box(0.03, 0.03, 0.03, bas(0xffd23e), 0.26, 0.5, 0.1));
    for (const s of [-1, 1]) g.add(box(0.12, 0.3, 0.07, lam(0x9a5b2c), 0, 0.86, s * 0.3));
    g.add(cyl(0.24, 0.26, 0.12, lam(0x1c2f66), 0, 1.2, 0, 12), box(0.2, 0.03, 0.34, lam(0x10193a), 0.24, 1.15, 0), ball(0.04, bas(0xffd23e), 0.25, 1.22, 0, 6, 5));
    arm(lam(0x2b4fa8), () => ball(0.09, lam(0xe9b872)));
  } else if (id === 'boo') {
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x9fb5c9 }), t = mesh(new THREE.CapsuleGeometry(0.3, 0.55, 4, 12), m, 0, 0.62, 0); g.add(t);
    eyes(0.26, 0.92, 0.11, 0.075, 0x12091f, 0x12091f); g.add(ball(0.09, bas(0x12091f), 0.29, 0.72, 0, 6, 5));
    arm(m, () => ball(0.08, m), 0.56, 0.3, 0.3, 0.07);
  } else if (id === 'rummage') {
    torso(lam(0x71737f)); g.add(ball(0.28, lam(0x9a9ca6), 0, 0.92, 0, 12, 10), box(0.1, 0.11, 0.5, lam(0x25262e), 0.2, 0.98, 0)); eyes(0.26, 0.98, 0.11, 0.06);
    g.add(cone(0.12, 0.2, lam(0xf2efe6), 0.33, 0.86, 0, 6).rotateZ(-Math.PI / 2), ball(0.045, bas(0x12091f), 0.44, 0.86, 0, 6, 5));
    for (const s of [-1, 1]) g.add(cone(0.09, 0.18, lam(0x71737f), -0.02, 1.2, s * 0.18, 4));
    arm(lam(0x9a9ca6), () => ball(0.085, lam(0x25262e)));
  } else if (id === 'clonk') {
    const red = lam(0xd6352b); g.add(box(0.5, 0.5, 0.56, red, 0, 0.3, 0), box(0.46, 0.4, 0.5, red, 0, 0.84, 0), box(0.02, 0.05, 0.26, bas(0x3a0b08), 0.24, 0.74, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(0.07, 0.07, 0.07, red, sx * 0.11, 1.07, sz * 0.13, 8));
    arm(red, () => { const h = new THREE.Group(); h.add(box(0.2, 0.16, 0.2, red), cyl(0.045, 0.045, 0.05, red, 0, 0.1, 0, 6)); return h; }, 0.5, 0.36, 0.36, 0.09);
  } else if (id === 'clanky') {
    torso(lam(0xf4f1ea)); for (let i = 0; i < 3; i++) g.add(box(0.03, 0.09, 0.4, lam(0xd6453b), 0.24, 0.24 + i * 0.16, 0));
    g.add(ball(0.27, lam(0xe2d6bf), 0, 0.92, 0, 10, 8), box(0.2, 0.12, 0.3, lam(0xcfc2a8), 0.16, 0.74, 0)); eyes(0.22, 0.97, 0.11, 0.085, 0x140c10, 0xfff7a1);
    g.add(cyl(0.2, 0.2, 0.14, lam(0xffffff), 0, 1.2, 0, 10), ball(0.22, lam(0xffffff), 0, 1.36, 0, 8, 6));
    arm(lam(0x8e8a80), () => ball(0.09, lam(0xd7dde3)));
  } else if (id === 'snipper') {
    const cr = lam(0xef6a3e), b = ball(0.36, cr, 0, 0.5, 0, 12, 8); b.scale.set(0.85, 0.75, 1.25); g.add(b);
    for (const s of [-1, 1]) { g.add(cyl(0.03, 0.03, 0.28, lam(0xc9472a), 0.14, 0.86, s * 0.13, 5), ball(0.085, bas(0xffffff), 0.14, 1.02, s * 0.13, 8, 6), ball(0.045, bas(0x12091f), 0.2, 1.02, s * 0.13, 6, 5)); }
    g.add(box(0.02, 0.04, 0.22, bas(0x5a1808), 0.3, 0.44, 0));
    arm(lam(0xc9472a), () => { const h = new THREE.Group(); const a = box(0.3, 0.08, 0.12, cr, 0.1, 0.07, 0), c = box(0.3, 0.08, 0.12, cr, 0.1, -0.07, 0); a.rotation.z = 0.35; c.rotation.z = -0.35; h.add(a, c, ball(0.1, cr)); return h; }, 0.5, 0.44, 0.36, 0.06);
  } else if (id === 'jack') {
    torso(lam(0x3a2866)); const hd = ball(0.31, lam(0xff7a1a, { emissive: 0x6a2400 }), 0, 0.94, 0, 12, 8); hd.scale.y = 0.86; g.add(hd, cyl(0.04, 0.06, 0.14, lam(0x2f7a3a), 0, 1.25, 0, 5));
    for (const s of [-1, 1]) g.add(cone(0.07, 0.1, bas(0xffe14d), 0.29, 1.0, s * 0.11, 3).rotateZ(-Math.PI / 2));
    g.add(box(0.02, 0.06, 0.26, bas(0xffe14d), 0.3, 0.84, 0));
    arm(lam(0x3a2866), () => ball(0.085, lam(0x2f7a3a)));
  } else if (id === 'squeak') {   // the rat from A Rat's Life: brown fur, pink ears, nose and tail
    const fur = lam(0x8a6a4f), pink = lam(0xf2a0a8);
    torso(fur); g.add(ball(0.12, lam(0xc9a98a), 0.2, 0.28, 0, 8, 6));
    const hd = ball(0.27, fur, 0, 0.92, 0, 12, 10); hd.scale.set(1.1, 1, 0.95); g.add(hd, cone(0.14, 0.34, fur, 0.3, 0.88, 0, 8).rotateZ(-Math.PI / 2), ball(0.06, pink, 0.5, 0.88, 0, 6, 5));
    for (const s of [-1, 1]) {
      const e = ball(0.17, fur, -0.04, 1.18, s * 0.2, 8, 6); e.scale.z = 0.45; const ei = ball(0.12, pink, 0.0, 1.18, s * 0.21, 8, 6); ei.scale.z = 0.4; g.add(e, ei);
      for (const k of [-1, 0, 1]) { const w = cyl(0.006, 0.006, 0.34, lam(0xe8e8e8), 0.4, 0.86 + k * 0.035, s * 0.14, 3); w.rotation.x = Math.PI / 2; w.rotation.z = k * 0.14; w.rotation.y = s * 0.3; g.add(w); }
    }
    eyes(0.2, 0.99, 0.12, 0.05, 0x12091f, 0xffffff);
    for (let i = 0; i < 5; i++) { const a = i / 4; g.add(ball(0.045 - a * 0.015, pink, -0.3 - a * 0.14, 0.3 + a * 0.2, Math.sin(a * 5) * 0.07, 5, 4)); }
    arm(fur, () => ball(0.08, pink));
  } else if (id === 'pounce') {   // the cat from A Rat's Life: ginger fur, cream muzzle, green eyes
    const fur = lam(0xe08a2e), cream = lam(0xfff2dd);
    torso(fur); g.add(ball(0.13, cream, 0.2, 0.3, 0, 8, 6));
    g.add(ball(0.29, fur, 0, 0.92, 0, 12, 10), ball(0.14, cream, 0.24, 0.84, 0, 8, 6), ball(0.045, bas(0xff8fa3), 0.36, 0.89, 0, 6, 5));
    for (const s of [-1, 1]) {
      const e = cone(0.11, 0.22, fur, -0.02, 1.2, s * 0.17, 4); e.rotation.x = s * 0.3; g.add(e, cone(0.06, 0.12, lam(0xffb3b8), 0.02, 1.17, s * 0.17, 4).rotateX(s * 0.3));
      for (const k of [0, 1]) { const w = cyl(0.006, 0.006, 0.3, lam(0xf4f4f4), 0.34, 0.84 - k * 0.03, s * 0.12, 3); w.rotation.x = Math.PI / 2; w.rotation.y = s * 0.35; g.add(w); }
    }
    for (const z of [-0.07, 0, 0.07]) g.add(box(0.02, 0.1, 0.04, lam(0xb8651a), 0.24, 1.14, z));
    eyes(0.24, 0.99, 0.11, 0.075, 0x9dff5a, 0x12091f);
    const tl = cyl(0.045, 0.06, 0.62, fur, -0.36, 0.62, 0, 6); tl.rotation.z = 0.5; g.add(tl, ball(0.06, cream, -0.5, 0.92, 0, 6, 5));
    arm(fur, () => ball(0.09, cream));
  } else if (id === 'sprocket') {   // a boxy robot who counts every dollar
    const st = lam(0x8fa3b8), dk = lam(0x4d5b6e), lit = bas(0x4fd6ff);
    g.add(box(0.46, 0.5, 0.52, st, 0, 0.3, 0), box(0.02, 0.2, 0.3, dk, 0.24, 0.34, 0), cyl(0.08, 0.08, 0.08, dk, 0, 0.6, 0, 8), box(0.42, 0.36, 0.46, st, 0, 0.84, 0));
    for (const [z, c] of [[-0.09, 0xff4d5e], [0, 0xffd23e], [0.09, 0x5dff8f]]) g.add(ball(0.03, bas(c), 0.255, 0.38, z, 6, 5));
    for (const sd of [-1, 1]) g.add(box(0.02, 0.1, 0.12, lit, 0.215, 0.9, sd * 0.11), cyl(0.05, 0.05, 0.06, dk, 0, 0.84, sd * 0.26, 8).rotateX(Math.PI / 2));
    for (let i = -2; i <= 2; i++) g.add(box(0.02, 0.06, 0.03, bas(0x12091f), 0.215, 0.73, i * 0.05));
    g.add(cyl(0.012, 0.012, 0.2, dk, 0, 1.12, 0, 4), ball(0.045, bas(0xffd23e), 0, 1.24, 0, 6, 5));
    arm(dk, () => { const h = new THREE.Group(); h.add(box(0.14, 0.04, 0.12, st, 0.04, 0.05, 0), box(0.14, 0.04, 0.12, st, 0.04, -0.05, 0)); return h; }, 0.5, 0.32, 0.36, 0.05);
  } else if (id === 'widget') {   // a round one-eyed robot with a spring on its head
    const or = lam(0xffa62e), dk = lam(0x5a4636);
    g.add(ball(0.33, or, 0, 0.36, 0, 12, 10), cyl(0.335, 0.335, 0.07, dk, 0, 0.36, 0, 14), cyl(0.1, 0.1, 0.1, dk, 0, 0.7, 0, 8), ball(0.27, lam(0xfff1d6), 0, 0.92, 0, 12, 10));
    g.add(cyl(0.15, 0.15, 0.08, dk, 0.22, 0.94, 0, 12).rotateZ(Math.PI / 2), ball(0.11, bas(0x5dff8f), 0.25, 0.94, 0, 10, 8), ball(0.05, bas(0x12091f), 0.34, 0.94, 0, 6, 5));
    for (const sd of [-1, 1]) g.add(cyl(0.06, 0.06, 0.08, or, 0, 0.92, sd * 0.28, 8).rotateX(Math.PI / 2));
    for (let i = 0; i < 4; i++) g.add(cyl(0.05 - i * 0.006, 0.05 - i * 0.006, 0.02, dk, (i % 2) * 0.02, 1.2 + i * 0.05, 0, 6));
    g.add(ball(0.055, bas(0xff4d5e), 0.01, 1.42, 0, 6, 5));
    arm(dk, () => ball(0.085, or), 0.5, 0.34, 0.32, 0.05);
  } else if (id === 'frost') {   // a snowman with a carrot nose, a green scarf and a red bobble hat
    const sn = lam(0xf4f8ff, { emissive: 0x2a3040 }), coal = bas(0x15151c), stick = lam(0x6a4a2a);
    g.add(ball(0.34, sn, 0, 0.36, 0, 12, 10), ball(0.27, sn, 0, 0.92, 0, 12, 10), cone(0.06, 0.26, lam(0xff8a1a), 0.36, 0.9, 0, 6).rotateZ(-Math.PI / 2));
    eyes(0.22, 1.0, 0.1, 0.05, 0x15151c, 0x15151c);
    for (const y of [0.3, 0.45]) g.add(ball(0.035, coal, 0.33, y, 0, 6, 5));
    g.add(cyl(0.25, 0.27, 0.12, lam(0x2f9a5a), 0, 0.68, 0, 12), box(0.06, 0.26, 0.1, lam(0x2f9a5a), 0.2, 0.55, 0.14));
    g.add(cone(0.24, 0.3, lam(0xe8314a), 0, 1.25, 0, 10), cyl(0.25, 0.25, 0.07, sn, 0, 1.12, 0, 12), ball(0.07, sn, 0, 1.42, 0, 6, 5));
    arm(stick, () => { const h = new THREE.Group(); for (const a of [-0.5, 0.5]) { const f = cyl(0.015, 0.015, 0.14, stick, 0.05, 0, 0, 4); f.rotation.z = Math.PI / 2 + a; h.add(f); } return h; }, 0.62, 0.3, 0.42, 0.03);
  } else if (BLOBS[id]) {   // Stomp House heroes: a coloured blob with big eyes and one accessory each
    const H = BLOBS[id], body = lam(H[0]), dk = lam(H[1]);
    const b = ball(0.37, body, 0, 0.62, 0, 14, 10); b.scale.set(1, 1.18, 1); g.add(b, ball(0.18, lam(0xffffff, { emissive: 0x555555, transparent: true, opacity: 0.35 }), 0.25, 0.46, 0, 8, 6));
    eyes(0.3, 0.74, 0.14, 0.1);
    const sm = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 5, 10, Math.PI), bas(0x1b1030)); sm.position.set(0.35, 0.55, 0); sm.rotation.set(0, Math.PI / 2, Math.PI); g.add(sm);
    if (id === 'sprout') { g.add(cyl(0.02, 0.025, 0.22, dk, 0, 1.16, 0, 5)); const l1 = ball(0.14, lam(0x7dff8a, { emissive: 0x1d5a2a }), 0.1, 1.3, 0.06, 8, 6), l2 = ball(0.1, lam(0x7dff8a, { emissive: 0x1d5a2a }), -0.06, 1.28, -0.06, 8, 6); l1.scale.set(1.6, 0.35, 0.9); l2.scale.set(1.5, 0.35, 0.9); l1.rotation.z = 0.35; l2.rotation.z = -0.3; g.add(l1, l2); }
    else if (id === 'zip') g.add(cyl(0.02, 0.02, 0.3, dk, 0, 1.24, 0, 5), ball(0.07, bas(0xff5a5a), 0, 1.42, 0, 6, 5));
    else if (id === 'rex') for (const [z, h] of [[-0.16, 0.2], [0, 0.3], [0.16, 0.2]]) g.add(cone(0.1, h, lam(0xffb347, { emissive: 0x5a3000 }), 0, 1.15 + h / 2 - 0.04, z, 4));
    else if (id === 'mitts') for (const sd of [-1, 1]) {   // cat ears and whiskers
      g.add(cone(0.11, 0.26, dk, 0, 1.13, sd * 0.19, 4), cone(0.06, 0.14, lam(0xffd9b0), 0.03, 1.11, sd * 0.19, 4));
      for (const k of [0, 1]) { const w = cyl(0.006, 0.006, 0.26, lam(0x1b1030), 0.36, 0.6 - k * 0.04, sd * 0.2, 3); w.rotation.x = Math.PI / 2; w.rotation.y = sd * 0.3; g.add(w); }
    }
    else if (id === 'moxie') g.add(cyl(0.3, 0.33, 0.1, dk, 0, 1.12, 0, 12), ball(0.19, dk, 0, 1.16, 0, 10, 6), ball(0.08, lam(0xffe066, { emissive: 0x5a4a00 }), 0, 1.36, 0, 8, 6));   // beanie with a yellow bobble
    else if (id === 'gizmo') {   // goggles pushed up on the forehead
      g.add(cyl(0.215, 0.215, 0.06, lam(0x3a3a44), 0, 1.0, 0, 14));
      for (const sd of [-1, 1]) g.add(cyl(0.095, 0.095, 0.07, lam(0x6a5a44), 0.2, 1.0, sd * 0.1, 10).rotateZ(Math.PI / 2), cyl(0.065, 0.065, 0.08, bas(0x9ff3ff), 0.21, 1.0, sd * 0.1, 10).rotateZ(Math.PI / 2));
    }
    else { g.add(cyl(0.3, 0.33, 0.1, dk, 0, 1.12, 0, 12), cyl(0.02, 0.02, 0.16, dk, 0, 1.25, 0, 4), box(0.04, 0.012, 0.34, lam(0x4aa8ff, { emissive: 0x16508a }), 0, 1.34, 0), box(0.34, 0.012, 0.04, lam(0x4aa8ff, { emissive: 0x16508a }), 0, 1.34, 0), ball(0.035, bas(0xff5a5a), 0, 1.34, 0, 5, 4)); }
    arm(dk, () => ball(0.08, body), 0.5, 0.34, 0.3, 0.07);
  } else {   // bones, the ride boss
    torso(lam(0x18111f), 0.22, 0.5); for (let i = 0; i < 4; i++) g.add(box(0.03, 0.045, 0.34 - i * 0.03, lam(0xf2efe6), 0.2, 0.56 - i * 0.1, 0));
    g.add(ball(0.26, lam(0xf2efe6), 0, 0.94, 0, 10, 8), box(0.18, 0.12, 0.22, lam(0xf2efe6), 0.12, 0.76, 0)); eyes(0.22, 0.97, 0.1, 0.08, 0x12091f, 0x5dff8f);
    for (let i = -2; i <= 2; i++) g.add(box(0.02, 0.07, 0.025, bas(0x18111f), 0.215, 0.75, i * 0.04));
    g.add(cyl(0.3, 0.3, 0.03, lam(0x18111f), 0, 1.16, 0, 12), cyl(0.19, 0.19, 0.3, lam(0x18111f), 0, 1.32, 0, 12), cyl(0.195, 0.195, 0.06, bas(0x5dff8f), 0, 1.22, 0, 12));
    arm(lam(0xf2efe6), () => ball(0.08, lam(0xf2efe6)), 0.52, 0.28, 0.42, 0.045);
  }
  g.userData = { id, arms, up: 0, ph: Math.random() * 6 };
  return g;
}

const BLOBS = { sprout: [0x4fd16a, 0x24803b], zip: [0x4aa8ff, 0x1f5fae], rex: [0xff5a5a, 0xa82a2a], pip: [0xffd23f, 0xb88a00], mitts: [0xff9a3c, 0xb85a14], moxie: [0xc07bff, 0x7440c0], gizmo: [0x3fd9c4, 0x1a8a7c] };
// small round pictures of each rider for the screens
const portraits = {};
function makePortraits() {
  const ps = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  ps.add(new THREE.HemisphereLight(0xffffff, 0x554488, 1.9)); const d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(2, 2, 1); ps.add(d);
  cam.position.set(2.5, 1.25, 1.05); cam.lookAt(0, 0.78, 0);
  renderer.setPixelRatio(1); renderer.setSize(160, 160, false); renderer.setClearColor(0x2a1d5c, 1);
  for (const r of C.RIDERS) { const g = makeRider(r.id); for (const a of g.userData.arms) a.rotation.z = 1.1; ps.add(g); renderer.render(ps, cam); portraits[r.id] = canvas.toDataURL(); ps.remove(g); }
  renderer.setClearColor(0x000000, 1); renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); resize();
}

// ---------- the train ----------
// Three looks for the same train: the coaster car, an old black steam engine and a Christmas night express. Seats, length and physics are the same for all of them.
const train = { cars: [], riders: [], paintMats: [], type: null };
function buildTrain(type = 'coaster') {
  for (const c of train.cars) { scene.remove(c.g); c.g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  train.cars = []; train.type = type;
  const steam = type === 'steam', xmas = type === 'xmas', engine = steam || xmas;
  const paint = lam(0x35d46a, xmas ? { emissive: 0x0a3a1a } : {});   // the paint colour: the whole car, or the stripe on the Christmas train
  const body = xmas ? lam(0xa3182a, { emissive: 0x2a0508 }) : paint, dark = lam(engine ? 0x17171d : 0x1a1232), chrome = lam(engine ? 0xffc93a : 0xcfd6e6, engine ? { emissive: 0x4a3200 } : {});
  const boilerMat = xmas ? lam(0x14532d, { emissive: 0x04180c }) : dark, wheelMat = xmas ? chrome : lam(0xc0263a, { emissive: 0x3a0b08 }), snow = lam(0xffffff, { emissive: 0x8a96a8 }), lit = bas(0xffe9a0);
  const glow = (c, sc, x, y, z, op = 0.8) => { const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: c, blending: THREE.AdditiveBlending, depthWrite: false, opacity: op })); gl.scale.set(sc, sc, 1); gl.position.set(x, y, z); return gl; };
  const rot = (m, ax, a) => { m.rotation[ax] = a; return m; };
  train.paintMats = [paint];
  for (let c = 0; c < NCARS; c++) {
    const g = new THREE.Group();
    g.add(box(2.3, 0.5, 1.3, body, 0, 0.5, 0), box(2.3, 0.08, 1.36, dark, 0, 0.22, 0), box(0.12, 0.55, 1.3, body, -1.09, 0.95, 0), box(0.5, 0.3, 1.3, body, 0.9, 0.85, 0), box(1.1, 0.12, 1.1, dark, -0.45, 0.7, 0));
    g.add(rot(cyl(0.035, 0.035, 1.2, chrome, 0.42, 1.12, 0, 6), 'x', Math.PI / 2));
    for (const sx of [-0.75, 0.75]) for (const sz of [-0.5, 0.5]) g.add(rot(cyl(0.16, 0.16, 0.1, dark, sx, 0.1, sz, 10), 'x', Math.PI / 2));
    if (engine) g.add(box(2.32, 0.07, 1.34, xmas ? paint : chrome, 0, 0.72, 0), box(0.5, 0.1, 0.16, dark, -1.4, 0.3, 0));   // a stripe and a coupler
    if (xmas) {   // a passenger car: lit windows down both sides, and a snowy roof on the two cars behind the engine
      for (const sz of [-0.66, 0.66]) for (const x of [-0.75, -0.25, 0.25, 0.75]) g.add(box(0.3, 0.24, 0.03, lit, x, 0.47, sz));
      g.add(glow(0xffe9a0, 2.6, 0, 0.5, 0.8, 0.3), glow(0xffe9a0, 2.6, 0, 0.5, -0.8, 0.3));
      if (c > 0) {   // no roof on the front car: it would sit right in the middle of the view from the seat behind it
        const roof = new THREE.Group(); g.userData.roof = roof; g.add(roof);
        for (const sx of [-1.08, 1.08]) for (const sz of [-0.6, 0.6]) roof.add(cyl(0.035, 0.035, 1.5, chrome, sx, 1.5, sz, 5));
        roof.add(box(2.5, 0.1, 1.5, body, 0, 2.28, 0), box(2.36, 0.12, 1.36, snow, 0, 2.38, 0), box(1.7, 0.1, 0.9, snow, -0.1, 2.47, 0));
      } else g.add(box(0.16, 0.1, 1.34, snow, -1.09, 1.27, 0), box(0.54, 0.08, 1.34, snow, 0.9, 1.04, 0));   // snow on the front car's walls instead
    }
    if (c === 0 && engine) {   // the engine: boiler, smokestack, dome, lamp, cowcatcher and big wheels
      g.add(rot(cyl(0.5, 0.5, 1.5, boilerMat, 1.4, 0.95, 0, 14), 'z', Math.PI / 2));
      for (const x of [0.75, 1.4, 2.12]) g.add(rot(cyl(0.525, 0.525, 0.07, chrome, x, 0.95, 0, 14), 'z', Math.PI / 2));
      g.add(cyl(0.2, 0.14, 0.75, dark, 1.75, 1.7, 0, 10), cyl(0.3, 0.2, 0.2, xmas ? body : chrome, 1.75, 2.12, 0, 10), ball(0.2, chrome, 1.15, 1.45, 0, 10, 8));
      const cow = cone(0.75, 0.8, xmas ? chrome : lam(0xc0263a, { emissive: 0x3a0b08 }), 2.35, 0.3, 0, 4); cow.rotation.z = -Math.PI / 2; cow.scale.set(0.55, 1, 1); g.add(cow);
      for (const sz of [-0.68, 0.68]) { for (const sx of [0.95, 1.7]) g.add(rot(cyl(0.32, 0.32, 0.08, wheelMat, sx, 0.26, sz, 12), 'x', Math.PI / 2), rot(cyl(0.1, 0.1, 0.1, xmas ? body : chrome, sx, 0.26, sz, 8), 'x', Math.PI / 2)); g.add(box(0.85, 0.06, 0.04, chrome, 1.32, 0.3, sz * 1.08)); }
      if (xmas) {   // a red face plate with a gold star, one big lamp on top, a bell, and snow along the boiler
        g.add(rot(cyl(0.46, 0.46, 0.06, body, 2.17, 0.95, 0, 14), 'z', Math.PI / 2), rot(cyl(0.26, 0.26, 0.05, chrome, 2.21, 0.95, 0, 5), 'z', Math.PI / 2), rot(cyl(0.26, 0.26, 0.05, chrome, 2.215, 0.95, 0, 5), 'z', -Math.PI / 2));
        g.add(box(0.3, 0.3, 0.3, dark, 2.0, 1.62, 0), ball(0.24, bas(0xfff7c0), 2.14, 1.62, 0, 10, 8), glow(0xfff0a0, 3, 2.3, 1.62, 0, 0.75));
        g.add(box(0.05, 0.3, 0.05, chrome, 0.75, 1.6, 0), ball(0.16, chrome, 0.75, 1.82, 0, 8, 6));
        const sn = ball(0.42, snow, 1.3, 1.36, 0, 10, 6); sn.scale.set(1.5, 0.3, 0.9); g.add(sn);
      } else g.add(cyl(0.05, 0.05, 0.3, chrome, 0.8, 1.55, 0, 6), ball(0.15, bas(0xfff7a1), 2.2, 0.95, 0, 8, 6), glow(0xfff0a0, 2, 2.3, 0.95, 0));   // steam: a whistle and a small lamp on the nose
    } else if (c === 0) {   // the grinning front
      g.add(box(0.5, 0.6, 1.3, body, 1.3, 0.62, 0), box(0.06, 0.2, 0.9, bas(0x12091f), 1.56, 0.5, 0));
      for (let i = -3; i <= 3; i++) g.add(box(0.07, 0.13, 0.09, bas(0xffffff), 1.57, 0.5 + (i % 2 ? 0.035 : -0.035), i * 0.12));
      for (const sd of [-1, 1]) g.add(ball(0.13, bas(0xfff7a1), 1.54, 0.8, sd * 0.36, 8, 6), glow(0xfff0a0, 1.6, 1.62, 0.8, sd * 0.36));
    }
    if (c === NCARS - 1 && xmas) g.add(ball(0.12, bas(0xff3b3b), -1.18, 0.6, 0, 8, 6), glow(0xff3b3b, 1.6, -1.25, 0.6, 0, 0.7));   // a red tail lamp
    scene.add(g); train.cars.push({ g, seats: [V3(-0.42, 0.72, -0.32), V3(-0.42, 0.72, 0.32)] });
  }
}
// smoke from the engine's stack: grey for the steam engine, white for the Christmas train
const puffs = [], _pf = V3();
let puffT = 0;
function puff(pos, color, size, rise) {
  let p = puffs.find(x => x.life <= 0);
  if (!p) { if (puffs.length >= 24) return; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, transparent: true, depthWrite: false })); scene.add(sp); p = { s: sp, life: 0 }; puffs.push(p); }
  p.life = p.max = 1.5; p.size = size; p.rise = rise; p.s.material.color.setHex(color); p.s.position.copy(pos); p.s.visible = true;
}
function trainFx(dt) {
  for (const p of puffs) if (p.life > 0) { p.life -= dt; const k = 1 - p.life / p.max; p.s.position.y += p.rise * dt; p.s.scale.setScalar(p.size * (0.6 + k * 1.9)); p.s.material.opacity = 0.7 * (1 - k); if (p.life <= 0) p.s.visible = false; }
  if (train.type === 'coaster' || !train.cars.length || (ride && (ride.st.phase === 'fly' || ride.gulp)) || (puffT -= dt) > 0) return;
  puffT = 0.17; train.cars[0].g.localToWorld(_pf.set(1.75, 2.35, 0)); puff(_pf, train.type === 'xmas' ? 0xffffff : 0xb9bdc9, 1.5, 2.6);
}
// the seat view is from inside the second car, so that car's roof comes off while you look out of it
function seatRoof(on) { const rf = train.cars[1] && train.cars[1].g.userData.roof; if (rf) rf.visible = on; }
const trainNow = () => C.TRAINS.find(x => x.id === (save && save.train)) || C.TRAINS[0];
function applyCrew() {
  for (const r of train.riders) r.parent && r.parent.remove(r);
  train.riders = [];
  if (train.type !== trainNow().id) buildTrain(trainNow().id);
  const crew = (save ? save.crew : ['biscuit', 'crooner', 'bolt']).filter(id => C.RIDERS.some(r => r.id === id));
  const list = crew.length ? crew : ['biscuit'], lead = B && B.job ? B.job.who : null, ids = [];
  if (lead) ids.push(lead);
  for (let i = 0; ids.length < NCARS * 2; i++) ids.push(list[i % list.length]);
  for (let j = 0; j < NCARS * 2; j++) { const r = makeRider(ids[j]), car = train.cars[j >> 1]; r.position.copy(car.seats[j & 1]); car.g.add(r); r.userData.car = car; r.userData.seat = car.seats[j & 1]; train.riders.push(r); }
  const p = C.PAINTS.find(p => p.id === (save ? save.paint : 'slime')) || C.PAINTS[0]; train.paintMats[0].color.setHex(p.c);
}
const _m = new THREE.Matrix4(), _o = { p: V3(), t: V3(), n: V3(), b: V3() }, _q = new THREE.Quaternion();
function placeTrain(path, s) {
  for (let c = 0; c < NCARS; c++) { path.at(s - c * GAP, _o); const g = train.cars[c].g; g.position.copy(_o.p); g.quaternion.setFromRotationMatrix(_m.makeBasis(_o.t, _o.n, _o.b)); }
}
function seatRiders() { for (const r of train.riders) { r.visible = true; r.userData.car.g.add(r); r.position.copy(r.userData.seat); r.quaternion.identity(); r.scale.setScalar(1); r.userData.spin = null; } }
function poseRiders(dt, up, t, flail) {
  for (const r of train.riders) { const u = r.userData; u.up += (up - u.up) * Math.min(1, dt * 8); u.arms.forEach((a, i) => { a.rotation.z = 0.15 + u.up * 1.35 + (flail ? Math.sin(t * 15 + u.ph + i * 2) * 1.2 : u.up * Math.sin(t * 11 + u.ph + i) * 0.22); }); }
}

// ---------- the track you can see ----------
const trackG = new THREE.Group(); scene.add(trackG);
const railMat = lam(0x44ff8c, { emissive: 0x1c9e4e, side: THREE.DoubleSide }), spineMat = lam(0x3a2a70, { side: THREE.DoubleSide }), tieMat = lam(0xffffff), postMat = lam(0x30245c);
const TIE_COL = { lift: 0xffd23e, lift5: 0xffd23e, boost: 0xff5a2a, boost2: 0x4fd6ff, tun: 0x9a6bff, loop: 0x4fd6ff, loop2: 0xb07bff, sta: 0xb7a6e6, cork: 0xff5d9a, jump: 0xff7a1a, dn5: 0xff5d9a };
let tunnels = [];
function tubeGeo(path, lat, down, rad, seg = 6) {
  const M = path.M, pos = new Float32Array(M * seg * 3), idx = [], c = V3();
  for (let i = 0; i < M; i++) {
    c.copy(path.P[i]).addScaledVector(path.B[i], lat).addScaledVector(path.N[i], -down);
    for (let j = 0; j < seg; j++) { const a = j / seg * 6.283, k = (i * seg + j) * 3, cx = Math.cos(a) * rad, sy = Math.sin(a) * rad; pos[k] = c.x + path.B[i].x * cx + path.N[i].x * sy; pos[k + 1] = c.y + path.B[i].y * cx + path.N[i].y * sy; pos[k + 2] = c.z + path.B[i].z * cx + path.N[i].z * sy; }
  }
  for (let i = 0; i < M - 1; i++) { if (path.GAP[i] || path.GAP[i + 1]) continue; for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg; idx.push(a, a + seg, b, b, a + seg, b + seg); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function clearGroup(g) { for (const ch of [...g.children]) { g.remove(ch); ch.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map && o.isSprite) { o.material.map.dispose(); o.material.dispose(); } }); } }
function rebuildTrack(lay, path) {
  clearGroup(trackG); tunnels = [];
  trackG.add(mesh(tubeGeo(path, 0.5, 0, 0.09), railMat), mesh(tubeGeo(path, -0.5, 0, 0.09), railMat), mesh(tubeGeo(path, 0, 0.32, 0.16), spineMat));
  const n = Math.max(1, Math.floor(path.L / 1.1)), ties = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.08, 1.2), tieMat, n), col = new THREE.Color(), p = V3();
  for (let i = 0; i < n; i++) {
    path.at((i + 0.5) * path.L / n, _o); p.copy(_o.p).addScaledVector(_o.n, -0.14);
    _m.makeBasis(_o.t, _o.n, _o.b).setPosition(p); if (path.GAP[_o.i]) _m.makeScale(0, 0, 0);
    ties.setMatrixAt(i, _m); ties.setColorAt(i, col.setHex(TIE_COL[lay.pieces[_o.pi].type] || 0x6a55a8));
  }
  trackG.add(ties);
  const sup = lay.points.filter(q => !q.loop && !q.nosup && q.p.y > 2.4);
  if (sup.length) { const sm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.22, 1, 6), postMat, sup.length); sup.forEach((q, i) => sm.setMatrixAt(i, _m.compose(V3(q.p.x, (q.p.y - 0.4) / 2, q.p.z), _q.identity(), V3(1, q.p.y - 0.4, 1)))); trackG.add(sm); }
  lay.pieces.forEach((pc, i) => {
    const cc = C.cellCenter(pc.x, pc.z, pc.lv), rot = -pc.h * Math.PI / 2;
    if (pc.type === 'tun') {
      const g = new THREE.Group(), stone = lam(0x2a2046), rim = bas(0x5dff8f);
      g.add(box(U - 0.6, 3.2, 0.35, stone, 0, 1.2, 1.5), box(U - 0.6, 3.2, 0.35, stone, 0, 1.2, -1.5), box(U - 0.6, 0.4, 3.35, stone, 0, 2.95, 0));
      for (const sx of [-1, 1]) { g.add(box(0.14, 3.3, 0.14, rim, sx * (U / 2 - 0.3), 1.2, 1.55), box(0.14, 3.3, 0.14, rim, sx * (U / 2 - 0.3), 1.2, -1.55), box(0.14, 0.14, 3.2, rim, sx * (U / 2 - 0.3), 2.9, 0)); }
      for (let k = 0; k < 4; k++) for (const s of [-1, 1]) g.add(ball(0.07, bas(k % 2 ? 0xffe14d : 0xff5d6c), -2.4 + k * 1.6 + s * 0.12, 1.9 + (k % 2) * 0.4, k % 2 ? 1.28 : -1.28, 6, 5));
      const ghost = makeGhost(); ghost.scale.setScalar(1.5); ghost.rotation.y = Math.PI; ghost.visible = false; g.add(ghost);
      g.position.copy(cc); g.rotation.y = rot; trackG.add(g); tunnels[i] = { ghost, t: -1 };
    } else if (pc.type === 'jump') {
      const g = new THREE.Group(), fire = bas(0xff7a1a), hot = bas(0xffd23e);
      const ring = mesh(new THREE.TorusGeometry(2.3, 0.22, 6, 24), fire, U / 2, 1.9, 0); ring.rotation.y = Math.PI / 2; g.add(ring);
      for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283, fl = cone(0.3, 0.9, k % 2 ? fire : hot, U / 2, 1.9 + Math.sin(a) * 2.5, Math.cos(a) * 2.5, 5); fl.rotation.x = -a + Math.PI / 2; g.add(fl); }
      for (let k = 0; k < 7; k++) g.add(cone(0.5 + (k % 3) * 0.2, 1.6 + (k % 2), k % 2 ? fire : hot, U / 2 - 3 + k, -cc.y + 0.8 + (k % 2) * 0.5, (k % 3 - 1) * 0.9, 5));
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xff8a2a, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 })); gl.scale.set(11, 11, 1); gl.position.set(U / 2, 1.6, 0); g.add(gl);
      g.position.copy(cc); g.rotation.y = rot; trackG.add(g);
    } else if (pc.type === 'boost' || pc.type === 'boost2') {
      const big = pc.type === 'boost2';
      for (let k = 0; k < (big ? 4 : 3); k++) { const a = cone(big ? 0.75 : 0.55, big ? 1.4 : 1, bas(big ? 0x4fd6ff : 0xff7a1a, { transparent: true, opacity: 0.85 }), (big ? -3 : -2) + k * 2, 2.6, 0, 4); a.rotation.z = -Math.PI / 2; const g = new THREE.Group(); g.add(a); g.position.copy(cc); g.rotation.y = rot; trackG.add(g); }
    }
  });
}

// builder markers: where the next piece goes, and where the track has to end
const cursor = new THREE.Group();
{
  const a = cone(1.1, 2.6, bas(0xffd23e, { transparent: true, opacity: 0.9 }), 0, 0, 0, 4); a.rotation.z = -Math.PI / 2; a.scale.z = 0.35; cursor.add(a);
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(U, 0.1, U)), new THREE.LineBasicMaterial({ color: 0xffd23e })); e.position.y = -0.4; cursor.add(e);
  scene.add(cursor);
}
const goal = new THREE.Group();
{
  const r = mesh(new THREE.TorusGeometry(2.2, 0.22, 6, 28), bas(0xffd23e)); r.rotation.x = Math.PI / 2; goal.add(r);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xffd23e, blending: THREE.AdditiveBlending, depthWrite: false })); sp.scale.set(7, 7, 1); goal.add(sp);
  const e0 = C.entryPt(C.START.x, C.START.z, C.START.h, 0); goal.position.set(e0.x, BASE + 0.1, e0.z); scene.add(goal);
}

// Riders launched off the end fly out past the fence. Anything in their way lies down until the ride is reset.
function clearLane(L) {
  const dir = V3(L.t.x, 0, L.t.z).normalize(), p = V3(), q = new THREE.Quaternion(), sc = V3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const inLane = v => { const ax = (v.x - L.p.x) * dir.x + (v.z - L.p.z) * dir.z, lat = Math.abs((v.x - L.p.x) * -dir.z + (v.z - L.p.z) * dir.x); return ax > -4 && ax < 135 && lat < 26; };
  for (const im of world.inst) {
    if (!im.userData.keep) { im.userData.keep = []; for (let i = 0; i < im.count; i++) { const m = new THREE.Matrix4(); im.getMatrixAt(i, m); im.userData.keep.push(m); } }
    im.userData.keep.forEach((m, i) => { m.decompose(p, q, sc); im.setMatrixAt(i, inLane(p) ? zero : m); }); im.instanceMatrix.needsUpdate = true;
  }
  for (const t of world.trees) t.visible = world.park === 'haunt' && !inLane(t.position);
}
function restoreLane() {
  for (const im of world.inst) if (im.userData.keep) { im.userData.keep.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true; }
  for (const t of world.trees) t.visible = world.park === 'haunt';
}

// ---------- fireworks ----------
function firework(pos, color) {
  const n = 70, p = new Float32Array(n * 3), v = [];
  for (let i = 0; i < n; i++) { p[i * 3] = pos.x; p[i * 3 + 1] = pos.y; p[i * 3 + 2] = pos.z; const d = V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(9 + Math.random() * 9); v.push(d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 3.4, map: GLOW, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  scene.add(pts); world.fw.push({ pts, v, life: 1.8 }); AU.burst(0.5, 500, 0.25);
}
function fireworksShow(n = 7) { const cs = [0x5dff8f, 0xff9a2e, 0xb07bff, 0xff5d9a, 0x4fd6ff, 0xffd23e]; for (let i = 0; i < n; i++) setTimeout(() => firework(V3((Math.random() - 0.5) * 90, 28 + Math.random() * 28, (Math.random() - 0.5) * 60), cs[i % cs.length]), i * 260); }
function updateFx(dt) {
  for (let i = world.fw.length - 1; i >= 0; i--) {
    const f = world.fw[i], p = f.pts.geometry.attributes.position; f.life -= dt;
    for (let k = 0; k < f.v.length; k++) { f.v[k].y -= 6 * dt; f.v[k].multiplyScalar(1 - 0.9 * dt); p.array[k * 3] += f.v[k].x * dt; p.array[k * 3 + 1] += f.v[k].y * dt; p.array[k * 3 + 2] += f.v[k].z * dt; }
    p.needsUpdate = true; f.pts.material.opacity = clamp(f.life, 0, 1);
    if (f.life <= 0) { scene.remove(f.pts); f.pts.geometry.dispose(); f.pts.material.dispose(); world.fw.splice(i, 1); }
  }
}
function updateWorld(t, dt) {
  for (const m of world.moon) if (m === world.sky || m === world.stars) m.position.copy(camera.position);
  world.wheel.rotation.z = t * 0.12; for (const ch of world.wheel.children) if (ch.userData.cab) ch.rotation.z = -world.wheel.rotation.z;
  for (const g of world.ghosts) { const u = g.userData, a = u.a + t * u.sp; g.position.set(Math.cos(a) * u.r, u.h + Math.sin(t * 0.8 + u.a) * 3, Math.sin(a) * u.r * 0.8); g.rotation.y = -a - Math.PI / 2; }
  for (const b of world.bats) { const u = b.userData, a = u.a + t * u.sp; b.position.set(Math.cos(a) * u.r, u.h + Math.sin(t * 1.3 + u.a) * 4, Math.sin(a) * u.r); b.rotation.y = -a; const f = Math.sin(t * 14 + u.a) * 0.8; u.l.rotation.z = f; u.r.rotation.z = -f; }
  cursor.children[0].position.y = 1.2 + Math.sin(t * 5) * 0.35; goal.rotation.y = t * 1.5; goal.children[1].material.opacity = 0.5 + Math.sin(t * 4) * 0.3;
  if (world.park === 'sea') {
    for (const f of world.fish) { const u = f.userData, a = u.a + t * u.sp; f.position.set(Math.cos(a) * u.r, u.h + Math.sin(t * 0.6 + u.a) * 2, Math.sin(a) * u.r); f.rotation.y = -a + (u.sp > 0 ? 0 : Math.PI); }
    for (const j of world.jelly) { const u = j.userData, k = Math.sin(t * 1.4 + u.ph); j.position.set(u.x, u.h + k * 3, u.z); j.scale.y = j.scale.x * (1 + k * 0.12); }
    const bp = world.bubbles.geometry.attributes.position; for (let i = 0; i < bp.count; i++) { let y = bp.getY(i) + dt * (3 + (i % 5)); if (y > 70) y = 0; bp.setY(i, y); } bp.needsUpdate = true;
  }
  if (world.park === 'pole') {
    world.aurora.uniforms.t.value = t;
    const fp = world.flakes.geometry.attributes.position; for (let i = 0; i < fp.count; i++) { let y = fp.getY(i) - dt * (2.2 + (i % 4) * 0.6); if (y < 0) y = 120; fp.setY(i, y); fp.setX(i, fp.getX(i) + Math.sin(t * 0.7 + i) * dt * 0.8); } fp.needsUpdate = true;
  }
  // lightning over the fairground: two quick flashes, a bolt far off, thunder a moment later
  if (world.park === 'haunt' && (world.boltT -= dt) <= 0) { world.boltT = 10 + Math.random() * 16; world.flash = 0.42; strike(); if (screen !== 'title') setTimeout(() => AU.thunder(), 500 + Math.random() * 900); }
  const fl = world.flash > 0 && world.park === 'haunt' ? ((world.flash -= dt) > 0.3 || (world.flash < 0.2 && world.flash > 0.06) ? 1 : 0) : 0;
  world.hemi.intensity = 1.25 + fl * 3; if (world.bolt) world.bolt.visible = fl > 0;
  for (const ch of propsG.children) { const an = PROPS[ch.userData.p.t].anim; if (an) an(ch, t); }
  trainFx(dt);
  updateFx(dt);
}
function strike() {
  if (world.bolt) { scene.remove(world.bolt); world.bolt.geometry.dispose(); }
  const a = Math.random() * 6.283, d = 300 + Math.random() * 150, pts = []; let x = Math.cos(a) * d, z = Math.sin(a) * d;
  for (let i = 0; i <= 9; i++) { pts.push(V3(x, 230 - i * 25, z)); x += (Math.random() - 0.5) * 34; z += (Math.random() - 0.5) * 34; }
  world.bolt = world.bolt ? Object.assign(world.bolt, { geometry: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, 1.3, 4) }) : mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, 1.3, 4), bas(0xeaf0ff, { fog: false }));
  scene.add(world.bolt);
}

// ---------- screens ----------
let screen = 'title';
function show(name) {
  screen = name;
  for (const s of document.querySelectorAll('.scr')) s.classList.toggle('on', s.id === 's' + name[0].toUpperCase() + name.slice(1));
  const building = name === 'build';
  world.grid.material.opacity = building ? 0.3 : 0.1;
  cursor.visible = building && B && !B.lay.closed; goal.visible = building && B && !B.lay.closed && !(B.job && B.job.req.minFlop);
  AU.quiet = name === 'ride';
}
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }
function pop(msg) { const p = $('#pop'); p.textContent = msg; p.classList.remove('on'); void p.offsetWidth; p.classList.add('on'); }
const starHtml = n => '<span class="stars">' + [0, 1, 2].map(i => i < n ? '<b>★</b>' : '★').join('') + '</span>';
const rulesHtml = list => list.map(r => `<li class="${r.ok === true ? 'ok' : r.ok === false ? 'no' : ''}"><i>${r.ok === true ? '✔' : r.ok === false ? '✖' : '❔'}</i>${esc(r.label)}<span>${esc(r.now || (r.ok === null ? 'ride to find out' : ''))}</span></li>`).join('');

function showWho() {
  const list = $('#whoList'); list.innerHTML = '';
  for (const p of players) {
    const row = document.createElement('div'); row.className = 'row';
    const b = document.createElement('button'); b.className = 'name' + (me && me.id === p.id ? ' go' : ''); b.textContent = p.name; b.onclick = () => { AU.click(); pickPlayer(p); showMenu(); };
    const x = document.createElement('button'); x.className = 'warn'; x.textContent = '✖'; x.title = 'Delete ' + p.name;
    x.onclick = () => { if (x.dataset.sure) { players = players.filter(q => q.id !== p.id); store.set('players', players); store.del('v1.' + p.id); if (me && me.id === p.id) { me = null; save = null; store.del('last'); $('#whoBtn').textContent = 'Who am I?'; } showWho(); } else { x.dataset.sure = 1; x.textContent = 'Sure?'; setTimeout(() => { x.textContent = '✖'; delete x.dataset.sure; }, 2500); } };
    row.append(b, x); list.append(row);
  }
  $('#whoAdd').style.display = players.length >= 6 ? 'none' : 'flex';
  show('who');
  if (!players.length) setTimeout(() => $('#whoName').focus(), 50);
}
function addPlayer() {
  const name = $('#whoName').value.trim().slice(0, 12); if (!name) { $('#whoName').focus(); return; }
  const p = { id: Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), name }; players.push(p); store.set('players', players); $('#whoName').value = ''; pickPlayer(p); persist(); showMenu();
}

// one tab of jobs per park, so no tab is ever more than two rows of cards
let menuTab = 'haunt';
function drawJobs() {
  const tabs = $('#jobTabs'), grid = $('#jobGrid'), list = C.tabJobs(menuTab); tabs.innerHTML = ''; grid.innerHTML = '';
  for (const tb of C.TABS) {
    const tj = C.tabJobs(tb.id), got = tj.reduce((a, j) => a + starsOf(j.id), 0), b = document.createElement('button');
    b.dataset.tab = tb.id; if (tb.id === menuTab) b.className = 'go';
    b.innerHTML = tb.em + ' ' + esc(tb.name) + ' <small>' + (jobOpen(tj[0]) ? '★ ' + got + ' / ' + tj.length * 3 : '🔒') + '</small>';
    b.onclick = () => { AU.click(); menuTab = tb.id; drawJobs(); }; tabs.append(b);
  }
  const need = C.jobNeeds(list[0]), gate = need && !jobOpen(list[0]) ? C.JOBS.find(j => j.id === need) : null;
  $('#menuSub').textContent = gate ? 'Finish “' + gate.title + '” at the Fairground to open this park.' : 'Riders are lining up. Each one wants a different ride. Build it, test it, and earn stars.';
  list.forEach((j, i) => {
    const open = jobOpen(j), d = document.createElement('div'); d.className = 'card' + (open ? '' : ' locked'); d.dataset.job = j.id;
    d.innerHTML = `<span class="num">${open ? i + 1 : '🔒'}</span><img src="${portraits[j.who]}" alt=""><div class="t">${esc(j.title)}</div><div class="who">for ${esc(C.RIDERS.find(r => r.id === j.who).name)}</div>${starHtml(starsOf(j.id))}`;
    d.onclick = () => { if (!open) { AU.buzz(); return; } AU.click(); openBuild(j); };
    grid.append(d);
  });
}
function showMenu() {
  if (!me) return showWho();
  B = null; stopRide(); applyCrew(); setPark('haunt'); drawProps(); startDemo();
  $('#menuWho').textContent = '👤 ' + me.name; $('#menuStars').innerHTML = '<b style="color:var(--gold)">★</b> ' + totalStars() + ' / ' + C.JOBS.length * 3;
  drawJobs();
  const b = save.best;
  $('#records').innerHTML = `<div class="t" style="font-size:1.4rem;font-weight:700">🏆 My records</div>Fastest: <b>${b.mph} mph</b><br>Highest: <b>${b.ft} ft</b><br>Most screams: <b>${b.screams}</b><br>Longest flop: <b>${b.flop} ft</b>${b.moon ? ` · on the Moon: <b>${b.moon} ft</b>` : ''}`;
  $('#freeNote').textContent = slots().length > 1 ? slots().length + ' coasters saved. Build anything.' : 'Every piece. No budget. Build anything.';
  const have = save.badges || {}; $('#badges').innerHTML = BADGES.map(x => `<div class="bdg${have[x.id] ? ' on' : ''}" title="${esc(x.how)}"><i>${have[x.id] ? x.em : '❔'}</i><b>${esc(x.name)}</b><small>${esc(x.how)}</small></div>`).join('');
  const un = C.RIDERS.filter(r => totalStars() >= r.stars).length; $('#crewNote').textContent = `${un} of ${C.RIDERS.length} riders unlocked`;
  show('menu');
}
let crewPage = 0;
const CREW_PER = 16;
function showCrew() {
  const ts = totalStars(), grid = $('#crewGrid'), pages = Math.ceil(C.RIDERS.length / CREW_PER); grid.innerHTML = '';
  crewPage = clamp(crewPage, 0, pages - 1);
  $('#crewPager').innerHTML = pages > 1 ? `<button id="crewPrev"${crewPage ? '' : ' disabled'}>◀</button><span>Page ${crewPage + 1} of ${pages}</span><button id="crewNext"${crewPage < pages - 1 ? '' : ' disabled'}>▶</button>` : '';
  if (pages > 1) { $('#crewPrev').onclick = () => { AU.click(); crewPage--; showCrew(); }; $('#crewNext').onclick = () => { AU.click(); crewPage++; showCrew(); }; }
  const tr = $('#trainRow'); tr.innerHTML = '';
  for (const tn of C.TRAINS) {
    const b = document.createElement('button'); b.dataset.train = tn.id; b.textContent = tn.em + ' ' + tn.name; if (trainNow().id === tn.id) b.className = 'go';
    b.onclick = () => { save.train = tn.id; persist(); applyCrew(); AU.horn(); showCrew(); }; tr.append(b);
  }
  for (const r of C.RIDERS.slice(crewPage * CREW_PER, (crewPage + 1) * CREW_PER)) {
    const open = ts >= r.stars, d = document.createElement('div'); d.className = 'card' + (open ? '' : ' locked') + (save.crew.includes(r.id) ? ' sel' : '');
    d.innerHTML = `<img src="${portraits[r.id]}" alt=""><div class="t">${esc(r.name)}</div><div class="who">${open ? (save.crew.includes(r.id) ? 'riding' : 'tap to add') : '🔒 ' + r.stars + ' stars'}</div>`;
    d.onclick = () => { if (!open) { AU.buzz(); return; } AU.click(); if (save.crew.includes(r.id)) { if (save.crew.length > 1) save.crew = save.crew.filter(x => x !== r.id); } else { save.crew.push(r.id); if (save.crew.length > 6) save.crew.shift(); } persist(); applyCrew(); showCrew(); };
    grid.append(d);
  }
  const row = $('#paintRow'); row.innerHTML = '';
  for (const p of C.PAINTS) {
    const open = ts >= p.stars, b = document.createElement('button'); b.textContent = open ? p.name : '🔒 ' + p.stars + '★'; b.disabled = !open; b.style.background = '#' + p.c.toString(16).padStart(6, '0'); b.style.color = '#10091f'; if (save.paint === p.id) b.className = 'sel';
    b.onclick = () => { AU.click(); save.paint = p.id; persist(); applyCrew(); showCrew(); }; row.append(b);
  }
  show('crew');
}

// ---------- the Gobbler: it lives under the station and runs the track behind the train ----------
function makeGobbler() {
  const g = new THREE.Group(), fur = lam(0x4a1a80, { emissive: 0x1d0838 }), gum = lam(0xc0143f, { emissive: 0x55001a }), tooth = lam(0xfff6d8, { emissive: 0x5a553f }), eye = bas(0xffe23e), pupil = bas(0x0b0620);
  const body = ball(1.7, fur, 0, 1.9, 0, 14, 10); body.scale.set(1.15, 1, 1.2); g.add(body);
  const mouth = new THREE.Group(); mouth.position.set(0, 1.7, 1.55);
  const hole = ball(1.15, gum, 0, 0, 0, 12, 8); hole.scale.set(1.15, 0.85, 0.5); mouth.add(hole);
  for (let i = 0; i < 7; i++) { const x = (i - 3) * 0.33, z = 0.5 - Math.abs(x) * 0.22; mouth.add(cone(0.15, 0.5, tooth, x, 0.62 - Math.abs(x) * 0.2, z, 5).rotateX(Math.PI), cone(0.15, 0.5, tooth, x + 0.16, -0.62 + Math.abs(x) * 0.2, z, 5)); }
  g.add(mouth);
  for (const [x, y, r] of [[0, 4.1, 0.42], [-0.95, 3.7, 0.34], [0.95, 3.7, 0.34]]) g.add(cyl(0.09, 0.13, 1, fur, x * 0.8, y - 0.6, 0.5), ball(r, eye, x, y, 0.6), ball(r * 0.45, pupil, x, y, 0.6 + r * 0.75));
  const legs = [], arms = [];
  for (let i = 0; i < 6; i++) { const l = new THREE.Group(); l.position.set(i % 2 ? 0.95 : -0.95, 0.9, 0.9 - Math.floor(i / 2) * 0.9); l.add(cyl(0.16, 0.12, 1, fur, 0, -0.45, 0), ball(0.22, fur, 0, -0.95, 0.1)); legs.push(l); g.add(l); }
  for (const sx of [-1, 1]) { const a = new THREE.Group(); a.position.set(sx * 1.6, 2.1, 0.5); a.add(cyl(0.15, 0.12, 1.5, fur, 0, 0, 0.75).rotateX(Math.PI / 2)); for (let k = -1; k <= 1; k++) a.add(cone(0.08, 0.35, tooth, k * 0.14, 0, 1.6, 4).rotateX(Math.PI / 2)); arms.push(a); g.add(a); }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xff2d6a, transparent: true, opacity: 0.45, depthWrite: false, fog: false })); glow.scale.set(9, 9, 1); glow.position.set(0, 2, -0.5); g.add(glow);
  g.userData = { mouth, legs, arms }; g.visible = false; scene.add(g);
  return g;
}
const gob = makeGobbler();
const chaseNow = () => B ? (B.job ? B.job.chase || null : slots()[save.slot].gob ? C.GOBBLER : null) : null;
// where it is this frame. Before its head start is over it waits under the station, then climbs out.
function placeGobbler(r, dt, t) {
  const st = r.st, c = st.chase, u = gob.userData;
  gob.visible = !!c && st.phase !== 'fly'; if (!gob.visible) return;
  const L = r.path.L, s = r.gulp ? st.s - 2 * GAP - 0.6 : c.s, up = clamp((st.t - (c.head - 1.5)) / 1.5, 0, 1);
  r.path.at(r.path.closed ? ((s % L) + L) % L : clamp(s, 0, L), _o);
  const run = st.t > c.head && !st.done;
  gob.position.copy(_o.p).addScaledVector(_o.n, -4.6 * (1 - up) + (run ? Math.abs(Math.sin(t * 9)) * 0.3 : 0));
  _m.makeBasis(_cl.copy(_o.n).cross(_o.t), _o.n, _o.t); gob.quaternion.setFromRotationMatrix(_m);
  gob.scale.setScalar(r.gulp ? Math.min(1.9, 1.25 + (r.gulpT += dt) * 2) : 1.25);
  u.mouth.scale.y = r.gulp ? 0.35 + Math.abs(Math.sin(t * 13)) * 0.75 : 0.65 + Math.sin(t * 7) * 0.35;
  u.legs.forEach((l, i) => { l.rotation.x = run ? Math.sin(t * 16 + i * 1.05) * 0.9 : 0; });
  u.arms.forEach((a, i) => { a.rotation.x = -0.35 + Math.sin(t * 6 + i * 2) * 0.25; });
  if (!r.woke && st.t > c.head - 1.5) { r.woke = true; AU.growl(); pop('THE GOBBLER IS COMING! 👾'); }
}

// ---------- badges ----------
const BADGES = [
  { id: 'first', em: '🎟️', name: 'First Ride', how: 'Ride any coaster', ok: () => true },
  { id: 'flop', em: '🤸', name: 'Big Flop', how: 'Flop 200 ft at the fairground', ok: (res, r) => res.flopFt >= 200 && r.park === 'haunt' },
  { id: 'moonflop', em: '🌙', name: 'Moon Launch', how: 'Flop 800 ft on the Moon', ok: (res, r) => res.flopFt >= 800 && r.park === 'moon' },
  { id: 'fast', em: '⚡', name: 'Speed Freak', how: 'Go 45 mph', ok: res => res.topMph >= 45 },
  { id: 'tall', em: '🗼', name: 'Sky High', how: 'Build 90 ft tall', ok: res => res.maxFt >= 90 },
  { id: 'scream', em: '😱', name: 'Scream Machine', how: '10 screams in one ride', ok: res => res.screams >= 10 },
  { id: 'loops', em: '➰', name: 'Loop-a-Lot', how: '3 loops in one ride', ok: res => res.loops >= 3 },
  { id: 'gobwin', em: '🏃', name: 'Too Fast to Eat', how: 'Get home ahead of the Gobbler', ok: res => res.outcome === 'home' && res.gapFt != null },
  { id: 'gobbled', em: '👾', name: 'Monster Snack', how: 'Get gobbled', ok: res => res.outcome === 'caught' },
  { id: 'pit', em: '🔥', name: 'Toasty', how: 'Fall in the fire pit', ok: res => !!res.fell },
  { id: 'stuck', em: '🛑', name: 'Oops', how: 'Get a train stuck', ok: res => res.outcome === 'stuck' },
  { id: 'sea', em: '🐙', name: 'Deep Diver', how: 'Ride home under the sea', ok: (res, r) => res.outcome === 'home' && r.park === 'sea' },
  { id: 'long', em: '⏱️', name: 'Long Rider', how: 'A ride home that lasts 60 seconds', ok: res => res.outcome === 'home' && res.time >= 60 },
  { id: 'decor', em: '🎃', name: 'Decorator', how: 'Put 10 decorations in a park', ok: () => false },
  { id: 'stars', em: '🌟', name: 'Star Collector', how: 'Earn 30 stars', ok: () => totalStars() >= 30 },
  { id: 'all', em: '👑', name: 'Park Legend', how: 'Earn every star', ok: () => totalStars() >= C.JOBS.length * 3 },
];
function earn(id) { const b = save.badges || (save.badges = {}); if (b[id]) return null; b[id] = true; return BADGES.find(x => x.id === id); }

// ---------- decorations: Free Build only, saved with the coaster ----------
const PROPS = {
  pumpkin: { em: '🎃', make() { const g = new THREE.Group(), b = ball(0.9, lam(0xff7a1a, { emissive: 0x7a2a00 }), 0, 0.72, 0, 10, 8); b.scale.y = 0.8; g.add(b, cyl(0.1, 0.14, 0.4, lam(0x2f7a3a), 0, 1.55, 0, 5), ball(0.16, bas(0xffe23e), -0.3, 0.9, 0.78, 5, 4), ball(0.16, bas(0xffe23e), 0.3, 0.9, 0.78, 5, 4), box(0.6, 0.12, 0.1, bas(0xffe23e), 0, 0.5, 0.85)); return g; } },
  ghost: { em: '👻', make() { const g = makeGhost(); g.scale.setScalar(2.2); g.position.y = 2.4; const w = new THREE.Group(); w.add(g); return w; } },
  tree: { em: '🌲', make() { const g = new THREE.Group(), m = lam(0x1d5a3c); g.add(cyl(0.3, 0.4, 1.6, lam(0x3a2412), 0, 0.8, 0, 6), cone(2, 3.4, m, 0, 3, 0, 7), cone(1.4, 2.8, m, 0, 5, 0, 7)); return g; } },
  torch: { em: '🔥', make() { const g = new THREE.Group(), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xff9a2e, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.set(4, 4, 1); s.position.y = 3.1; g.add(cyl(0.12, 0.16, 2.8, lam(0x3a2412), 0, 1.4, 0, 6), cone(0.32, 0.9, bas(0xffd23e), 0, 3.1, 0, 6), s); return g; } },
  grave: { em: '🪦', make() { const g = new THREE.Group(), m = lam(0x8f8fa3); g.add(box(1.2, 1.3, 0.32, m, 0, 0.65, 0), cyl(0.6, 0.6, 0.32, m, 0, 1.3, 0, 10).rotateX(Math.PI / 2)); return g; } },
  balloons: { em: '🎈', make() { const g = new THREE.Group(); [[0xff5d9a, -0.5, 4.2], [0x4fd6ff, 0.5, 4.6], [0xffd23e, 0, 5.2]].forEach(([c, x, y]) => { const b = ball(0.55, lam(c, { emissive: 0x222222 }), x, y, 0, 8, 6); b.scale.y = 1.2; g.add(b, cyl(0.02, 0.02, y, bas(0xffffff), x * 0.5, y / 2, 0, 3)); }); return g; } },
  flag: { em: '🚩', make() { const g = new THREE.Group(); g.add(cyl(0.09, 0.09, 6, lam(0xd7dde3), 0, 3, 0, 6), box(2, 1.2, 0.06, bas(0xff5d9a), 1.05, 5.3, 0)); return g; } },
  // Buildings are far bigger than a pumpkin, so each has a blocking radius `r` (metres) that keeps it off the track and the station.
  haunted: { em: '🏚️', r: 5.5, make() {
    const g = new THREE.Group(), wall = lam(0x5a468f, { emissive: 0x24164a }), roof = lam(0x2a1a52, { emissive: 0x0e0820 }), win = bas(0xffe23e);
    g.add(box(8, 5.5, 6, wall, 0, 2.75, 0), box(5, 8, 5, wall, -1.5, 4, -0.5), cone(4.2, 3.4, roof, -1.5, 9.7, -0.5, 4).rotateY(Math.PI / 4), box(8.8, 0.6, 6.8, roof, 0, 5.6, 0), cyl(0.5, 0.5, 3, roof, 2.6, 6.8, 1.2, 6), box(1.4, 2.6, 0.2, lam(0x120a28), 2, 1.3, 3.05));
    for (const [x, y] of [[-2.6, 3.6], [0.2, 3.6], [-1.5, 7.2]]) g.add(box(1, 1.3, 0.2, win, x, y, 3.05));
    g.add(cone(0.9, 2.6, lam(0x1d5a3c), 4.6, 1.3, 2.6, 6), cone(0.7, 2.2, lam(0x1d5a3c), -4.8, 1.1, 2.8, 6));
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xffe23e, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 })); gl.scale.set(9, 6, 1); gl.position.set(-0.8, 4, 3.4); g.add(gl); return g; } },
  booth: { em: '🎫', r: 2.8, make() {
    const g = new THREE.Group(), red = lam(0xd6352b, { emissive: 0x3a0b08 }), cream = lam(0xfbe7c6, { emissive: 0x2a2010 });
    g.add(box(3.4, 3, 3, red, 0, 1.5, 0), box(3.9, 0.35, 3.5, cream, 0, 3.15, 0), cone(2.5, 1.2, cream, 0, 3.9, 0, 4).rotateY(Math.PI / 4), box(1.8, 1.1, 0.15, bas(0xffe23e), 0, 1.9, 1.55), box(2.2, 0.2, 0.7, cream, 0, 1.25, 1.75));
    const s = label('TICKETS', { size: 0.8, color: '#ffe23e', edge: '#d6352b' }); s.position.set(0, 4.9, 0); g.add(s); return g; } },
  snack: { em: '🍿', r: 4.4, make() {
    const g = new THREE.Group(), a = lam(0xff5d9a, { emissive: 0x3a0f22 }), w = lam(0xffffff, { emissive: 0x333333 });
    g.add(box(4, 2.6, 3, lam(0x5a3a22), 0, 1.3, 0), box(4.6, 0.3, 3.8, w, 0, 2.9, 0.2));
    for (let i = 0; i < 5; i++) g.add(box(0.9, 0.32, 3.9, i % 2 ? w : a, -1.8 + i * 0.9, 3.15, 0.2).rotateX(-0.1));
    g.add(cyl(0.9, 0.7, 1.2, w, 3.3, 0.6, 1.4, 8), cyl(0.9, 0.9, 0.2, a, 3.3, 1.3, 1.4, 8)); for (let i = 0; i < 6; i++) g.add(ball(0.32, bas(0xfff4c2), 3.3 + Math.cos(i * 1.05) * 0.4, 1.7 + (i % 2) * 0.2, 1.4 + Math.sin(i * 1.05) * 0.4, 5, 4));
    g.add(box(2.6, 1.1, 0.12, bas(0xffe23e), -0.2, 1.7, 1.55)); return g; } },
  clock: { em: '🕰️', r: 3.4, make() {
    const g = new THREE.Group(), brick = lam(0x7a4a3a, { emissive: 0x1a0c08 }), roof = lam(0x1d5a3c), face = bas(0xfff2cf);
    g.add(box(4.4, 9, 4.4, brick, 0, 4.5, 0), box(5.2, 0.5, 5.2, lam(0x5a3326), 0, 9.2, 0), box(4.8, 4.6, 4.8, brick, 0, 11.6, 0), cone(3.8, 4.4, roof, 0, 16.1, 0, 4).rotateY(Math.PI / 4));
    for (const [rx, rz, ry] of [[0, 2.45, 0], [2.45, 0, Math.PI / 2], [0, -2.45, Math.PI], [-2.45, 0, -Math.PI / 2]]) {
      const f = new THREE.Group(), d = cyl(1.7, 1.7, 0.2, face, 0, 0, 0, 16); d.rotation.x = Math.PI / 2;
      f.add(d, box(0.14, 1.2, 0.1, bas(0x12091f), 0, 0.5, 0.15), box(0.1, 0.9, 0.1, bas(0x12091f), 0.4, 0.2, 0.15).rotateZ(-1.1)); f.position.set(rx, 11.8, rz); f.rotation.y = ry; g.add(f);
    }
    g.add(box(1.2, 2.4, 0.2, lam(0x2b1a10), 0, 1.2, 2.25)); return g; } },
  trainstation: { em: '🚉', r: 6.4, make() {
    const g = new THREE.Group(), wall = lam(0xe8d9b5, { emissive: 0x2a2418 }), roof = lam(0x2b4fa8, { emissive: 0x0a1230 }), trim = lam(0x7a4a3a);
    g.add(box(11, 3.6, 5, wall, 0, 1.8, 0), box(12, 0.5, 6.2, roof, 0, 3.9, 0), box(12.6, 0.3, 3, roof, 0, 3.4, 4.3), box(4, 2.4, 3.2, wall, 0, 4.9, 0), cone(3.2, 1.8, roof, 0, 7, 0, 4).rotateY(Math.PI / 4), cyl(0.15, 0.15, 3.4, trim, -5.6, 1.7, 4.8, 5), cyl(0.15, 0.15, 3.4, trim, 5.6, 1.7, 4.8, 5));
    for (const x of [-4, -2, 2, 4]) g.add(box(1.1, 1.5, 0.2, bas(0xffe23e), x, 2, 2.55));
    g.add(box(1.4, 2.2, 0.2, lam(0x2b1a10), 0, 1.1, 2.55), box(11.6, 0.12, 0.3, lam(0x5a5a66), 0, 0.12, 5.2), box(11.6, 0.12, 0.3, lam(0x5a5a66), 0, 0.12, 6.0));
    const s = label('STATION', { size: 1.1, color: '#5dff8f', edge: '#2b4fa8' }); s.position.set(0, 8.9, 0); g.add(s); return g; } },
  // The ones below move: anim(g, t) runs every frame.
  ticketbot: { em: '🤖', make() {   // a robot that waves a ticket
    const g = new THREE.Group(), st = lam(0x8fa3b8, { emissive: 0x1a2430 }), dk = lam(0x4d5b6e), arm = new THREE.Group();
    g.add(cyl(0.5, 0.75, 0.5, dk, 0, 0.25, 0, 8), box(1.3, 1.5, 1, st, 0, 1.3, 0), cyl(0.18, 0.18, 0.2, dk, 0, 2.1, 0, 6), box(1.1, 0.9, 0.9, st, 0, 2.6, 0), box(0.5, 0.5, 0.06, bas(0xffe23e), 0, 1.4, 0.52));
    for (const sd of [-1, 1]) g.add(box(0.24, 0.24, 0.06, bas(0x4fd6ff), sd * 0.26, 2.7, 0.47));
    g.add(box(0.5, 0.08, 0.06, bas(0x12091f), 0, 2.35, 0.47), cyl(0.03, 0.03, 0.5, dk, 0, 3.3, 0, 4), ball(0.13, bas(0xff4d5e), 0, 3.6, 0, 6, 5), box(0.2, 1, 0.2, dk, -0.8, 1.4, 0));
    arm.position.set(0.8, 1.9, 0); arm.add(box(0.2, 1.1, 0.2, dk, 0, 0.55, 0), box(0.55, 0.34, 0.06, bas(0xffe23e), 0, 1.25, 0)); g.add(arm); g.userData.arm = arm; g.scale.setScalar(1.5); return g; },
    anim(g, t) { g.userData.arm.rotation.z = -0.5 + Math.sin(t * 5 + g.position.x) * 0.5; } },
  sweepbot: { em: '🧹', make() {   // a round robot that rolls back and forth with a broom
    const g = new THREE.Group(), b = new THREE.Group(), or = lam(0xffa62e, { emissive: 0x3a2000 }), dk = lam(0x5a4636);
    b.add(ball(0.75, or, 0, 0.9, 0, 12, 10), cyl(0.77, 0.77, 0.14, dk, 0, 0.9, 0, 14), ball(0.5, lam(0xfff1d6, { emissive: 0x2a2418 }), 0, 1.9, 0, 10, 8), ball(0.2, bas(0x5dff8f), 0.42, 1.95, 0, 8, 6), cyl(0.25, 0.25, 0.3, dk, 0, 0.15, 0, 10));
    const br = cyl(0.28, 0.28, 1.5, lam(0xc9472a), 1.15, 0.28, 0, 8); br.rotation.x = Math.PI / 2; const stick = box(0.9, 0.08, 0.08, dk, 0.75, 0.72, 0); stick.rotation.z = -0.6;
    b.add(br, stick); g.add(b); g.userData.b = b; g.scale.setScalar(1.4); return g; },
    anim(g, t) { const a = t * 0.9 + g.position.z, b = g.userData.b; b.position.x = Math.sin(a) * 2.6; b.rotation.y = Math.cos(a) >= 0 ? 0 : Math.PI; b.position.y = Math.abs(Math.sin(t * 6)) * 0.06; } },
  lamp: { em: '💡', make() {
    const g = new THREE.Group(), dk = lam(0x2a2140), gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: 0xfff0a0, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 }));
    gl.scale.set(5, 5, 1); gl.position.set(0, 4.5, 0);
    g.add(cyl(0.3, 0.4, 0.3, dk, 0, 0.15, 0, 8), cyl(0.09, 0.12, 4.2, dk, 0, 2.2, 0, 6), cone(0.5, 0.35, dk, 0, 4.95, 0, 6), ball(0.34, bas(0xfff0a0), 0, 4.5, 0, 8, 6), gl); return g; } },
  fountain: { em: '⛲', r: 3.2, make() {
    const g = new THREE.Group(), stone = lam(0x9a9ca6, { emissive: 0x1c1c24 }), jets = [];
    g.add(cyl(3, 3.1, 0.8, stone, 0, 0.4, 0, 14), cyl(2.7, 2.7, 0.1, bas(0x3fb8e8), 0, 0.82, 0, 14), cyl(0.4, 0.55, 2.2, stone, 0, 1.7, 0, 8), cyl(1.4, 0.5, 0.45, stone, 0, 2.9, 0, 12), cyl(1.25, 1.25, 0.08, bas(0x3fb8e8), 0, 3.14, 0, 12));
    for (let i = 0; i < 10; i++) { const j = ball(0.16, bas(0xcff3ff), 0, 3.2, 0, 6, 5); jets.push(j); g.add(j); }
    g.userData.jets = jets; return g; },
    anim(g, t) { g.userData.jets.forEach((j, i) => { const k = (t * 0.8 + i / 10 * 2) % 1, a = (i % 5) * 1.2566; j.position.set(Math.cos(a) * k * 2.1, 3.2 + Math.sin(k * Math.PI) * 1.5 - k * 2.2, Math.sin(a) * k * 2.1); }); } },
  carousel: { em: '🎠', r: 5.2, make() {
    const g = new THREE.Group(), sp = new THREE.Group(), gold = lam(0xffc93a, { emissive: 0x4a3200 }), red = lam(0xd6352b, { emissive: 0x3a0b08 }), cream = lam(0xfbe7c6, { emissive: 0x2a2010 }), horses = [];
    g.add(cyl(4.8, 5, 0.5, lam(0x7a4a3a), 0, 0.25, 0, 16));
    sp.add(cyl(0.5, 0.5, 5.6, gold, 0, 3.3, 0, 10), cyl(5, 5, 0.35, cream, 0, 5.9, 0, 16), cone(5.1, 2.3, red, 0, 7.2, 0, 16), ball(0.35, gold, 0, 8.5, 0, 8, 6));
    for (let i = 0; i < 8; i++) sp.add(ball(0.2, bas([0xffe23e, 0x4fd6ff, 0xff5d9a, 0x5dff8f][i % 4]), Math.cos(i * 0.785) * 5, 5.6, Math.sin(i * 0.785) * 5, 6, 5));
    [0x4aa8ff, 0xff5d9a, 0x5dff8f, 0xffd23e, 0xb07bff, 0xff7a1a].forEach((c, i) => {
      const a = i * Math.PI / 3, h = new THREE.Group(), m = lam(c, { emissive: 0x202020 });
      h.add(box(1.3, 0.55, 0.42, m, 0, 0, 0), box(0.35, 0.75, 0.36, m, 0.6, 0.5, 0), box(0.5, 0.3, 0.34, m, 0.85, 0.8, 0), box(0.12, 0.6, 0.12, m, -0.45, -0.5, 0), box(0.12, 0.6, 0.12, m, 0.45, -0.5, 0));
      h.position.set(Math.cos(a) * 3.4, 2, Math.sin(a) * 3.4); h.rotation.y = -a - Math.PI / 2; h.userData.ph = i * 1.7;
      sp.add(cyl(0.06, 0.06, 5.2, gold, Math.cos(a) * 3.4, 3.2, Math.sin(a) * 3.4, 5), h); horses.push(h);
    });
    g.add(sp); g.userData.sp = sp; g.userData.horses = horses; return g; },
    anim(g, t) { g.userData.sp.rotation.y = -t * 0.55; for (const h of g.userData.horses) h.position.y = 2 + Math.sin(t * 2.2 + h.userData.ph) * 0.45; } },
  // North Pole only (pole: true): they show in the tray when the coaster is in the North Pole park.
  candycane: { em: '🍭', pole: true, name: 'Candy cane', make() { const g = new THREE.Group(), m = candyMat(); g.add(cyl(0.35, 0.35, 5, m, 0, 2.5, 0, 10), mesh(new THREE.TorusGeometry(1, 0.35, 8, 14, Math.PI), m, 1, 5, 0)); return g; } },
  snowman: { em: '⛄', pole: true, name: 'Snowman', make() {
    const g = new THREE.Group(), sn = lam(0xf4f8ff, { emissive: 0x1a2030 }), coal = bas(0x15151c);
    g.add(ball(1.3, sn, 0, 1.15, 0, 12, 9), ball(0.95, sn, 0, 2.9, 0, 12, 9), ball(0.7, sn, 0, 4.2, 0, 10, 8), cone(0.15, 0.8, lam(0xff8a1a), 0, 4.2, 0.85, 6).rotateX(Math.PI / 2), ball(0.1, coal, -0.25, 4.4, 0.6, 5, 4), ball(0.1, coal, 0.25, 4.4, 0.6, 5, 4), cyl(0.8, 0.85, 0.28, lam(0xd6352b), 0, 3.6, 0, 10), cyl(0.5, 0.5, 0.08, coal, 0, 4.82, 0, 10), cyl(0.36, 0.36, 0.7, coal, 0, 5.2, 0, 10));
    for (const y of [2.7, 3.1]) g.add(ball(0.09, coal, 0, y, 0.93, 5, 4));
    for (const sd of [-1, 1]) { const a = cyl(0.06, 0.06, 1.6, lam(0x5a3a22), sd * 1.5, 3.2, 0, 4); a.rotation.z = sd * 1.0; g.add(a); } return g; } },
  xmastree: { em: '🎄', pole: true, name: 'Christmas tree', make() {
    const g = new THREE.Group(), m = lam(0x1f7a46, { emissive: 0x06200f }), lights = [];
    g.add(cyl(0.3, 0.4, 1.2, lam(0x5a3a22), 0, 0.6, 0, 6), cone(2.4, 2.8, m, 0, 2.4, 0, 9), cone(1.9, 2.4, m, 0, 3.9, 0, 9), cone(1.3, 2, m, 0, 5.3, 0, 9));
    const sx = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, r = i % 2 ? 0.22 : 0.55; i ? sx.lineTo(Math.sin(a) * r, Math.cos(a) * r) : sx.moveTo(0, r); }
    const st = mesh(new THREE.ShapeGeometry(sx), bas(0xffe23e, { side: THREE.DoubleSide }), 0, 6.6, 0); g.add(st);
    const cols = [0xff4d5e, 0xffe23e, 0x4fd6ff, 0x5dff8f, 0xff8a1a, 0xc77dff];
    for (let i = 0; i < 18; i++) { const y = 1.4 + (i / 18) * 4.6, r = 2.3 * (1 - (y - 1.2) / 5.6) + 0.1, a = i * 2.4; const b = ball(0.14, bas(cols[i % 6]), Math.cos(a) * r, y, Math.sin(a) * r, 5, 4); lights.push(b); g.add(b); }
    g.userData.lights = lights; return g; },
    anim(g, t) { g.userData.lights.forEach((b, i) => { b.visible = ((t * 2.5 + i * 0.37 + g.position.x) % 2) > 0.5; }); } },
  presents: { em: '🎁', pole: true, name: 'Presents', make() {
    const g = new THREE.Group();
    [[1.3, 1.1, 1.3, 0xd6352b, 0xffe23e, 0, 0], [1, 0.9, 1, 0x2f9a5a, 0xffffff, 1.3, 0.3], [0.8, 0.8, 0.8, 0x4a7bff, 0xff5d9a, 0.4, 1.2], [0.7, 0.6, 0.7, 0xffe23e, 0xd6352b, 0.3, 0.1]].forEach(([w, h, d, c, rc, x, z], i) => {
      const y = i === 3 ? 1.1 + h / 2 : h / 2, rib = bas(rc);
      g.add(box(w, h, d, lam(c, { emissive: 0x181818 }), x, y, z), box(w + 0.02, h + 0.02, 0.16, rib, x, y, z), box(0.16, h + 0.02, d + 0.02, rib, x, y, z), ball(0.16, rib, x, y + h / 2 + 0.08, z, 6, 4));
    }); return g; } },
  gingerbread: { em: '🏠', pole: true, name: 'Gingerbread house', r: 3.6, make() {
    const g = new THREE.Group(), gb = lam(0xb5652d, { emissive: 0x2a1206 }), icing = lam(0xffffff, { emissive: 0x444444 }), cm = candyMat();
    g.add(box(5, 3.6, 4, gb, 0, 1.8, 0));
    for (const sd of [-1, 1]) { const r = box(5.6, 0.35, 3.1, icing, 0, 4.4, sd * 1.05); r.rotation.x = sd * 0.72; g.add(r); }
    const tri = new THREE.Shape(); tri.moveTo(-2, 0); tri.lineTo(2, 0); tri.lineTo(0, 1.7); tri.lineTo(-2, 0);
    for (const sx of [-1, 1]) { const f = mesh(new THREE.ShapeGeometry(tri), gb, sx * 2.5, 3.6, 0); f.rotation.y = sx * Math.PI / 2; g.add(f); }
    g.add(box(1.1, 1.9, 0.15, lam(0x6a3414), 0, 0.95, 2.05), box(5.1, 0.25, 4.1, icing, 0, 3.6, 0));
    for (const x of [-1.6, 1.6]) g.add(box(0.9, 0.9, 0.15, bas(0xffd56a), x, 2, 2.05), box(1.1, 0.15, 0.18, icing, x, 2.5, 2.08));
    const gum = [0xff4d5e, 0x5dff8f, 0xffe23e, 0x4fd6ff]; for (let i = 0; i < 8; i++) g.add(ball(0.2, bas(gum[i % 4]), -2.1 + i * 0.6, 3.75, 2.05, 6, 4));
    for (const x of [-2.6, 2.6]) g.add(cyl(0.18, 0.18, 2.4, cm, x, 1.2, 2.3, 8)); return g; } },
  reindeer: { em: '🦌', pole: true, name: 'Reindeer', make() {
    const g = new THREE.Group(), fur = lam(0x8a5a34, { emissive: 0x1e1008 }), dk = lam(0x3a2414), ant = lam(0xe8d9b5), legs = [];
    g.add(box(2.2, 1, 0.9, fur, 0, 1.9, 0), box(0.5, 1.1, 0.5, fur, 1.05, 2.6, 0), box(0.9, 0.55, 0.55, fur, 1.4, 3.2, 0), ball(0.14, bas(0x15151c), 1.88, 3.2, 0, 6, 4), ball(0.32, lam(0xfff4e6), -1.1, 2.1, 0, 6, 5));
    for (const sd of [-1, 1]) { g.add(ball(0.08, bas(0x15151c), 1.6, 3.35, sd * 0.25, 5, 4), cyl(0.06, 0.06, 0.9, ant, 1.15, 3.85, sd * 0.25, 4), cyl(0.05, 0.05, 0.5, ant, 1.35, 4.15, sd * 0.35, 4).rotateZ(-0.8)); }
    for (const [x, z] of [[0.85, 0.3], [0.85, -0.3], [-0.85, 0.3], [-0.85, -0.3]]) { const l = new THREE.Group(); l.add(box(0.22, 1.5, 0.22, dk, 0, -0.75, 0)); l.position.set(x, 1.5, z); g.add(l); legs.push(l); }
    g.userData.legs = legs; g.scale.setScalar(1.2); return g; },
    anim(g, t) { const k = Math.sin(t * 3 + g.position.z) * 0.12; g.userData.legs.forEach((l, i) => { l.rotation.z = (i % 2 ? k : -k); }); g.children[2].rotation.z = Math.sin(t * 1.3 + g.position.x) * 0.15; } },
  sleigh: { em: '🛷', pole: true, name: 'Sleigh', r: 2.6, make() {
    const g = new THREE.Group(), red = lam(0xc0222e, { emissive: 0x30060a }), gold = lam(0xffc93a, { emissive: 0x4a3200 });
    g.add(box(3.6, 1.1, 2, red, 0, 1.3, 0), box(1, 1.6, 2, red, -1.4, 2.1, 0), box(3.7, 0.15, 2.1, gold, 0, 1.9, 0));
    for (const z of [-0.85, 0.85]) { g.add(box(4.2, 0.14, 0.14, gold, 0.2, 0.3, z), mesh(new THREE.TorusGeometry(0.4, 0.07, 6, 10, Math.PI), gold, 2.3, 0.7, z).rotateZ(-Math.PI / 2)); for (const x of [-1.2, 1.2]) g.add(box(0.12, 0.7, 0.12, gold, x, 0.65, z)); }
    g.add(box(1, 0.8, 0.8, lam(0x2f9a5a), 0.6, 2.1, 0.3), box(0.7, 0.6, 0.7, lam(0x4a7bff), -0.2, 2, -0.4)); return g; } },
};
let _candy = null;   // red and white stripes, made once
function candyMat() {
  if (_candy) return _candy;
  const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g2 = c.getContext('2d');
  for (let i = 0; i < 8; i++) { g2.fillStyle = i % 2 ? '#ffffff' : '#e8314a'; g2.fillRect(0, i * 8, 4, 8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 3);
  return (_candy = new THREE.MeshLambertMaterial({ map: t, emissive: 0x220808 }));
}
// Can this decoration go here? Small ones have no rules. A building has to clear every track cell and the station.
function propBlocked(type, x, z) {
  const r = PROPS[type].r; if (!r) return null;
  const c0 = C.cellCenter(C.START.x, C.START.z, 0), pad = r + 6;
  if (Math.abs(x - c0.x) < pad + U / 2 && Math.abs(z - c0.z) < pad + 4.3) return 'That’s on the track.';
  const cell = (v, n) => Math.floor(v / U + n / 2);
  for (let cx = cell(x - r, C.GX); cx <= cell(x + r, C.GX); cx++) for (let cz = cell(z - r, C.GZ); cz <= cell(z + r, C.GZ); cz++) if (B.lay.occ.has(cx + ',' + cz)) return 'That’s on the track.';
  return null;
}
const MAX_PROPS = 100, propsG = new THREE.Group(); scene.add(propsG);
let propsKey = '';
function drawProps() {
  const list = B && !B.job ? slots()[save.slot].props || [] : [], key = JSON.stringify(list);
  if (key === propsKey) return; propsKey = key;
  for (const ch of [...propsG.children]) { propsG.remove(ch); ch.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  for (const p of list) if (PROPS[p.t]) { const m = PROPS[p.t].make(); m.position.x = p.x; m.position.z = p.z; m.rotation.y = PROPS[p.t].r ? (Math.abs(p.x + p.z) / 2 % 4 | 0) * Math.PI / 2 : (p.x * 7 + p.z * 13) % 6.28; m.userData.p = p; propsG.add(m); }
}
const _ray = new THREE.Raycaster(), _floor = new THREE.Plane(V3(0, 1, 0), 0), _hit = V3();
// ---------- picking one track piece to take out ----------
// Each piece gets invisible boxes over its cells so a click can find it; the picked one glows yellow.
const pickG = new THREE.Group(), selG = new THREE.Group(), pickMat = new THREE.MeshBasicMaterial({ visible: false }), selMat = bas(0xffe23e, { transparent: true, opacity: 0.32, depthWrite: false });
scene.add(pickG, selG);
function rebuildPicks(lay) {
  clearGroup(pickG);
  lay.pieces.forEach((pc, i) => { if (!i) return; for (const [cx, cz, lo, hi] of pc.cells) { const c = C.cellCenter(cx, cz, (lo + hi) / 2), m = box(U, (hi - lo) * C.H + 3, U, pickMat, c.x, c.y, c.z); m.userData.pi = i; pickG.add(m); } });
}
function selectPiece(i) {
  clearGroup(selG); B.pick = i == null ? null : i;
  const tb = $('#takeBtn');
  if (B.pick == null) { tb.classList.remove('on'); return; }
  const pc = B.lay.pieces[i];
  for (const [cx, cz, lo, hi] of pc.cells) { const c = C.cellCenter(cx, cz, (lo + hi) / 2); selG.add(box(U - 0.4, (hi - lo) * C.H + 3, U - 0.4, selMat, c.x, c.y, c.z)); }
  tb.textContent = '✖ Take out the ' + C.PIECES[pc.type].name; tb.classList.add('on'); AU.click();
}
// Takes one piece out and lays the rest again. If the rest no longer fits, nothing changes: never chop his track without telling him.
function takeOut() {
  if (screen !== 'build' || !B || B.pick == null) return;
  const i = B.pick, name = C.PIECES[B.lay.pieces[i].type].name, seq = B.seq.filter((_, k) => k !== i - 1);
  if (C.layout(seq, parkNow()).seq.length < seq.length) { AU.buzz(); toast('Taking out the ' + name + ' would make the track crash or hit the fence. Try a different piece.'); return; }
  AU.undo(); setSeq(seq); toast('Took out the ' + name + '.');
}
// a click in the build view: put down or take away a decoration, or pick a track piece
function clickBuild(e) {
  if (screen !== 'build' || !B) return;
  if (B.prop && !B.job) return clickProp(e);
  _ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  const hit = _ray.intersectObjects([...(B.job ? [] : propsG.children), ...pickG.children], true).find(h => !h.object.isSprite);
  let on = hit && hit.object;
  if (on && on.userData.pi != null) { selectPiece(on.userData.pi === B.pick ? null : on.userData.pi); return; }
  while (on && on.parent !== propsG) on = on.parent;
  if (on) { const list = slots()[save.slot].props; list.splice(list.indexOf(on.userData.p), 1); AU.undo(); persist(); drawProps(); return; }
  if (B.pick != null) selectPiece(null);
}
// click the ground with a decoration picked: puts one down, or takes away the one that's there
function clickProp(e) {
  if (screen !== 'build' || !B || B.job || !B.prop) return;
  _ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  const slot = slots()[save.slot], list = slot.props || (slot.props = []);
  let on = _ray.intersectObjects(propsG.children, true).find(h => !h.object.isSprite); on = on && on.object;   // clicking any part of one takes it away
  while (on && on.parent !== propsG) on = on.parent;
  if (on) { list.splice(list.indexOf(on.userData.p), 1); AU.undo(); persist(); drawProps(); return; }
  if (!_ray.ray.intersectPlane(_floor, _hit)) return;
  const x = Math.round(_hit.x / 2) * 2, z = Math.round(_hit.z / 2) * 2;
  if (Math.abs(x) > C.GX * U / 2 + 24 || Math.abs(z) > C.GZ * U / 2 + 24) { AU.buzz(); toast('That’s too far from the park.'); return; }
  const why = propBlocked(B.prop, x, z); if (why) { AU.buzz(); toast(why); return; }
  const big = PROPS[B.prop].r; if (big && list.some(p => Math.hypot(p.x - x, p.z - z) < big + (PROPS[p.t] ? PROPS[p.t].r || 1.5 : 0))) { AU.buzz(); toast('Something is already there.'); return; }
  const near = list.findIndex(p => Math.hypot(p.x - x, p.z - z) < 2.5);
  if (near >= 0) { list.splice(near, 1); AU.undo(); }
  else if (list.length >= MAX_PROPS) { AU.buzz(); toast('That’s all ' + MAX_PROPS + ' decorations. Click one to take it away.'); return; }
  else { list.push({ t: B.prop, x, z }); AU.place(3); if (list.length >= 10) { const b = earn('decor'); if (b) toast('🏅 New badge: ' + b.em + ' ' + b.name + '!'); } }
  persist(); drawProps();
}

// ---------- building ----------
let B = null;
const parkNow = () => B ? (B.job ? B.job.park || 'haunt' : slots()[save.slot].park || 'haunt') : 'haunt';
// Free Build keeps up to eight coasters. Older saves had one, in save.free.
const MAX_SLOTS = 8;
function slots() {
  if (!Array.isArray(save.tracks) || !save.tracks.length) save.tracks = [{ seq: save.free || [] }];
  save.slot = clamp(save.slot | 0, 0, save.tracks.length - 1);
  return save.tracks;
}
function pickSlot(i) { save.slot = i; if (B.prop && PROPS[B.prop].pole && (slots()[i].park || 'haunt') !== 'pole') B.prop = null; AU.click(); setSeq(slots()[save.slot].seq); setPark(parkNow()); }
const PARK_HI = { haunt: 'Back at the haunted fairground.', moon: 'Welcome to the Moon. Everything falls slowly here!', sea: 'Under the sea! Water pushes back hard on a fast train.', pole: 'The North Pole! Twice the room, and you can build up to 200 ft.' };
function pickPark(name) {
  if (name === parkNow()) return;
  if (C.layout(B.seq, name).seq.length < B.seq.length) { C.useGrid(parkNow()); AU.buzz(); toast('This coaster is too big for that park. Make a new coaster there.'); return; }   // never cut pieces off
  slots()[save.slot].park = name; if (B.prop && PROPS[B.prop].pole && name !== 'pole') B.prop = null; AU.click(); setPark(name); setSeq(B.seq); toast(PARK_HI[name]);
}
function newSlot() {
  const t = slots();
  if (t.length >= MAX_SLOTS) { AU.buzz(); toast('That’s all ' + MAX_SLOTS + ' coaster spots. Delete one to make room.'); return; }
  t.push({ seq: [] }); pickSlot(t.length - 1); toast('New coaster! Your other ones are saved.');
}
function showCode() {
  AU.click(); $('#codeOut').textContent = B.seq.length ? C.encodeTrack(B.seq, parkNow()) : '(build something first)'; $('#codeIn').value = ''; $('#codeMsg').textContent = ''; $('#code').classList.add('on');
}
function loadCode() {
  const got = C.decodeTrack($('#codeIn').value), t = slots();
  if (!got) { AU.buzz(); $('#codeMsg').textContent = 'That code doesn’t look right. Check the letters.'; return; }
  if (B.seq.length && t.length >= MAX_SLOTS) { AU.buzz(); $('#codeMsg').textContent = 'All ' + MAX_SLOTS + ' coaster spots are full. Delete one to make room.'; return; }
  if (B.seq.length) { t.push({ seq: [] }); save.slot = t.length - 1; }   // keep what he was building
  t[save.slot].park = got.park; $('#code').classList.remove('on'); AU.joined(); setSeq(got.seq); setPark(got.park); toast(got.dropped ? 'Loaded, but some pieces didn’t fit. Check the code.' : 'Coaster loaded!');
}
let delSure = 0;
function delSlot() {
  const t = slots();
  if (Date.now() < delSure) { delSure = 0; if (t.length > 1) t.splice(save.slot, 1); else t[0] = { seq: [] }; AU.undo(); pickSlot(Math.min(save.slot, t.length - 1)); }
  else { delSure = Date.now() + 2500; const b = $('#slotDel'); if (b) b.textContent = 'Sure? Tap again'; setTimeout(() => { const b2 = $('#slotDel'); if (b2) b2.textContent = '✖ Delete this coaster'; }, 2500); }
}
const orb = { yaw: 0.45, pitch: 0.72, dist: 78, target: V3(0, 4, 10), want: V3(0, 4, 10) };
function openBuild(job) {
  stopDemo(); B = { job, seq: [], lay: null, path: null, prop: null };
  if (job) menuTab = C.jobTab(job);
  setTrainBtn();
  applyCrew();
  const pal = $('#palette'); pal.innerHTML = '';
  C.ORDER.forEach((t, i) => {
    const p = C.PIECES[t], b = document.createElement('button'); b.dataset.piece = t;
    b.innerHTML = `<span class="ic">${p.icon}</span>${p.name}<span class="pr">$${p.cost}</span><small>${p.note || '&nbsp;'}</small><small>key ${p.keyName}</small>`;
    if (job && !job.pieces.includes(t)) b.className = 'hide';
    b.onclick = () => addPiece(t); pal.append(b);
  });
  pal.classList.toggle('many', pal.querySelectorAll('button:not(.hide)').length > 12);
  setSeq(job ? save.drafts[job.id] || [] : slots()[save.slot].seq, true);
  orb.yaw = 0.45; orb.pitch = 0.72; orb.dist = parkNow() === 'pole' ? 120 : 78; orb.target.copy(orb.want);
  setPark(parkNow());
  show('build');
}
function setSeq(seq, quiet) {
  B.lay = C.layout(seq, parkNow()); B.seq = B.lay.seq; B.path = C.buildPath(B.lay);
  rebuildTrack(B.lay, B.path); rebuildPicks(B.lay); selectPiece(null); seatRiders(); placeTrain(B.path, S0);
  if (B.job) save.drafts[B.job.id] = B.seq; else slots()[save.slot].seq = B.seq;
  if (!quiet) persist();
  const cu = B.lay.cur, cc = C.cellCenter(cu.x, cu.z, cu.lv);
  cursor.position.copy(cc); cursor.rotation.y = -cu.h * Math.PI / 2;
  orb.want.set(clamp(cc.x, -C.GX * U / 2, C.GX * U / 2), cc.y * 0.6 + 2, clamp(cc.z, -C.GZ * U / 2, C.GZ * U / 2));
  cursor.visible = !B.lay.closed; goal.visible = !B.lay.closed && !(B.job && B.job.req.minFlop);
  drawProps(); refreshBuild();
}
function refreshBuild() {
  const { job, lay } = B, card = $('#jobCard');
  if (job) {
    const who = C.RIDERS.find(r => r.id === job.who);
    card.innerHTML = `<div class="who"><img src="${portraits[job.who]}" alt=""><div><h3>${esc(job.title)}</h3><div class="say">“${esc(job.say)}”</div></div></div><ul class="rules">${rulesHtml(C.checkRules(job.req, lay, null))}</ul><div class="tip">💀 Boss Bones: ${esc(job.tip)}</div><div class="tip" style="border:0;padding-top:.2rem;color:#c9b8ff">Bonus star: ${esc(C.checkRules(job.bonus, lay, null)[0].label)} · for ${esc(who.name)}</div>`;
  } else {
    const t = slots();
    card.innerHTML = `<h3 style="font-size:1.5rem;color:var(--g)">Free Build</h3><div class="say">Every piece is open. Leave the track unfinished to launch your riders off the end.</div>
      <div class="slots">${t.map((x, i) => `<button data-slot="${i}" class="${i === save.slot ? 'go' : ''}" title="${x.seq.length} pieces">🎢 ${x.name ? esc(x.name) : i + 1}</button>`).join('')}${t.length < MAX_SLOTS ? '<button id="slotNew">＋ New</button>' : ''}</div>
      <div class="namerow"><label for="slotName">✏️ Name</label><input id="slotName" maxlength="12" autocomplete="off" placeholder="Coaster ${save.slot + 1}" value="${esc(t[save.slot].name || '')}"></div>
      <div class="sub" style="font-size:.95rem;margin-top:.2rem">Coaster ${save.slot + 1} of ${t.length}. Every coaster saves by itself.</div>
      <div class="slots"><button id="parkHaunt" class="${parkNow() === 'haunt' ? 'go' : ''}">👻 Fair</button><button id="parkMoon" class="${parkNow() === 'moon' ? 'go' : ''}">🌙 Moon</button><button id="parkSea" class="${parkNow() === 'sea' ? 'go' : ''}">🌊 Sea</button><button id="parkPole" class="${parkNow() === 'pole' ? 'go' : ''}">❄️ Pole</button><button id="gobBtn" class="${t[save.slot].gob ? 'go' : ''}">👾 Gobbler</button></div>
      <div class="slots props">${Object.entries(PROPS).filter(([, p]) => !p.pole || parkNow() === 'pole').map(([k, p]) => `<button data-prop="${k}" class="${B.prop === k ? 'go' : ''}"${p.name ? ` title="${p.name}"` : ''}>${p.em}</button>`).join('')}</div>
      <div class="sub" style="font-size:.95rem;margin-top:.3rem">${B.prop ? 'Click the ground to put one down. Click it again to take it away.' : 'Pick a decoration, then click the ground. Click a decoration to take it away.'}</div>
      <div class="slots"><button id="codeBtn" style="font-size:.95rem">🔗 Share code</button><button id="slotDel" class="warn" style="font-size:.95rem">✖ Delete this coaster</button></div>
      <div class="tip">💀 Boss Bones: Speed comes from height. A hill with no chain has to be lower than the drop before it.</div>`;
    for (const b of card.querySelectorAll('[data-slot]')) b.onclick = () => pickSlot(+b.dataset.slot);
    if ($('#slotNew')) $('#slotNew').onclick = newSlot;
    const nm = $('#slotName');   // the name saves as he types; it lives on his machine only, never in share codes
    nm.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') nm.blur(); });
    nm.oninput = () => { const v = nm.value.replace(/\s+/g, ' ').slice(0, 12), x = slots()[save.slot]; if (v.trim()) x.name = v; else delete x.name; const sb = card.querySelector(`[data-slot="${save.slot}"]`); if (sb) sb.textContent = '🎢 ' + (v.trim() || save.slot + 1); persist(); };
    nm.onchange = () => { const x = slots()[save.slot]; if (x.name) x.name = x.name.trim(); persist(); };
    $('#slotDel').onclick = delSlot; $('#parkHaunt').onclick = () => pickPark('haunt'); $('#parkMoon').onclick = () => pickPark('moon'); $('#parkSea').onclick = () => pickPark('sea'); $('#parkPole').onclick = () => pickPark('pole');
    for (const b of card.querySelectorAll('[data-prop]')) b.onclick = () => { B.prop = B.prop === b.dataset.prop ? null : b.dataset.prop; AU.click(); refreshBuild(); }; $('#codeBtn').onclick = showCode;
    $('#gobBtn').onclick = () => { const x = slots()[save.slot]; x.gob = !x.gob; AU.click(); if (x.gob) AU.growl(); persist(); refreshBuild(); toast(x.gob ? 'The Gobbler will chase this coaster at 20 mph!' : 'The Gobbler went back to sleep.'); };
  }
  const max = job ? job.req.maxCost || job.req.exactCost || 0 : 0, over = max && lay.cost > max;
  $('#money').className = over ? 'over' : ''; $('#money').innerHTML = `$${lay.cost}` + (max ? ` <small>of $${max}</small>` : ' <small>spent</small>');
  $('#bar').className = over ? 'over' : ''; $('#bar').style.display = max ? '' : 'none'; $('#bar').firstElementChild.style.width = (max ? clamp(lay.cost / max, 0, 1) * 100 : 0) + '%';
  $('#endInfo').innerHTML = lay.closed ? '✅ The track is joined up!' : `End of the track is <b style="color:var(--g)">${lay.cur.lv * 10} ft</b> up<br>Tallest point: ${lay.maxLv * 10} ft<br>Pieces: ${lay.seq.length}`;
  for (const b of $('#palette').children) b.classList.toggle('off', !C.canPlace(lay, b.dataset.piece).ok);
  $('#undoBtn').disabled = !lay.seq.length; $('#clearBtn').disabled = !lay.seq.length;
}
function addPiece(t) {
  if (screen !== 'build' || !B) return;
  if (B.job && !B.job.pieces.includes(t)) return;
  const r = C.canPlace(B.lay, t);
  if (!r.ok) { AU.buzz(); toast(r.why); return; }
  setSeq([...B.seq, t]); AU.place(C.ORDER.indexOf(t));
  if (B.lay.closed) { AU.joined(); toast('The track is joined up. Press RIDE!'); }
}
function setTrainBtn() { const tn = trainNow(); $('#trainBtn').textContent = tn.em + ' Train: ' + tn.name; }
function nextTrain() {
  if (screen !== 'build' || !B) return;
  save.train = C.TRAINS[(C.TRAINS.indexOf(trainNow()) + 1) % C.TRAINS.length].id; persist();
  applyCrew(); seatRiders(); placeTrain(B.path, S0); setTrainBtn(); AU.horn();
}
function undo() { if (screen !== 'build' || !B || !B.seq.length) return; AU.undo(); setSeq(B.seq.slice(0, -1)); }
let clearSure = 0;
function clearTrack() {
  if (!B || !B.seq.length) return;
  const b = $('#clearBtn');
  if (Date.now() < clearSure) { clearSure = 0; b.textContent = '🗑 Start over'; AU.undo(); setSeq([]); } else { clearSure = Date.now() + 2500; b.textContent = 'Sure? Tap again'; setTimeout(() => { b.textContent = '🗑 Start over'; }, 2500); }
}
function pressRide() {
  if (screen !== 'build' || !B) return;
  if (!B.seq.length) { AU.buzz(); toast('Add some track first!'); return; }
  AU.click();
  if (B.job) { $('#guessRules').innerHTML = rulesHtml(C.checkRules(B.job.req, B.lay, null)); $('#guess').classList.add('on'); }
  else startRide(null);
}

// ---------- riding ----------
let ride = null, demo = null, lastView = 'seat';
// The on-ride photo: one frame from a camera in front of the train, looking back at the riders, taken at the scariest moment.
const photoCam = new THREE.PerspectiveCamera(42, 16 / 10, 0.1, 2600), photoCv = document.createElement('canvas'); photoCv.width = 640; photoCv.height = 400;
function takePhoto(r) {
  const st = r.st; if (st.phase === 'fly') return;
  for (const rd of train.riders) rd.visible = true;
  r.path.at(st.s, _o); photoCam.position.copy(_o.p).addScaledVector(_o.t, 2.7).addScaledVector(_o.n, 1.75).addScaledVector(_o.b, 0.7); photoCam.up.copy(_o.n);
  r.path.at(st.s - GAP * 0.55, _o); photoCam.lookAt(_cl.copy(_o.p).addScaledVector(_o.n, 1.05));
  photoCam.aspect = canvas.width / canvas.height; photoCam.updateProjectionMatrix();
  renderer.render(scene, photoCam);
  const g = photoCv.getContext('2d'), cw = canvas.width, ch = canvas.height, w = Math.min(cw, ch * 1.6), h = w / 1.6;
  try { g.drawImage(canvas, (cw - w) / 2, (ch - h) / 2, w, h, 0, 0, 640, 400); r.photo = photoCv.toDataURL('image/jpeg', 0.85); } catch { r.photo = null; }
}
const VIEWS = ['seat', 'chase', 'far', 'back'];
const flyG = new THREE.Group(); scene.add(flyG);
function startRide(guess) {
  $('#guess').classList.remove('on'); $('#result').classList.remove('on');
  clearGroup(flyG); restoreLane(); seatRiders();
  ride = { st: C.createRide(B.path, C.PARKS[parkNow()], chaseNow()), beat: 0, beatI: 0, hb: 0, slow: 0, gulp: false, gulpT: 0, woke: false, park: parkNow(), path: B.path, lay: B.lay, job: B.job, guess, photoS: photoSpot(B.path), photo: null, view: lastView, speed: TEST ? 6 : 1, acc: 0, preI: 0, armsT: 0, endT: 0, shown: false, chain: 0, cam: V3(), look: V3(), first: true };
  $('#fastBtn').classList.remove('go'); $('#gScr').textContent = '–'; $('#gGobble').hidden = !ride.st.chase; $('#gGob').textContent = '–';
  $('#pop').classList.remove('on'); $('#pop').textContent = '';
  cursor.visible = goal.visible = false;
  $('#hornBtn').textContent = { coaster: '📯 Horn', steam: '🚂 Whistle', xmas: '🔔 Bell' }[train.type];
  show('ride'); AU.horn();
}
// where to take the photo: a little way into the biggest drop, else the first loop, twister or jump
function photoSpot(path) {
  let best = null;
  for (const e of path.events) if (e.type === 'drop' && e.ft >= 20 && (!best || e.ft > best.ft)) best = e;
  if (best) return best.s0 + (best.s - best.s0) * 0.45;
  const e = path.events.find(e => e.type === 'loop' || e.type === 'cork' || e.type === 'jump' || e.type === 'tun');
  return e ? e.s0 + 5 : -1;
}
function stopRide() { gob.visible = false; seatRoof(true); if (ride) { ride = null; AU.ride(0, false); seatRiders(); clearGroup(flyG); restoreLane(); camera.fov = 60; camera.updateProjectionMatrix(); } }
function rideFx(fx, r) {
  const st = r.st;
  for (const e of fx) {
    if (e === 'air') { pop('Tummy flip! 😱'); AU.tone(500, 0.5, 'sine', 0.12, 1100); r.armsT = 1.2; }
    else if (e === 'stall') AU.uhoh();
    else if (e === 'launch') {
      AU.scream(2.2, 1.1); AU.whoosh(); pop(st.fell ? 'INTO THE PIT!' : 'FLOP!!!'); r.armsT = 99; if (!TEST && r.speed === 1) r.slow = 0.9;   // the first moment of a flop plays in slow motion
      for (const rd of train.riders) { scene.attach(rd); rd.userData.spin = V3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(5 + Math.random() * 6); }
      const L = st.launch, dir = V3(L.t.x, 0, L.t.z).normalize(), side = V3(-dir.z, 0, dir.x);
      clearLane(L);
      const far = r.park === 'moon' ? 1600 : r.park === 'pole' ? 1000 : 300, each = r.park === 'moon' ? 100 : r.park === 'pole' ? 50 : 25;
      for (let ft = each; ft <= far; ft += each) { const p = V3(L.p.x, 0, L.p.z).addScaledVector(dir, ft / C.M2FT); const line = box(0.25, 0.06, 7, bas(ft % 100 ? 0xffffff : 0xffd23e, { transparent: true, opacity: 0.7 }), p.x, 0.1, p.z); line.rotation.y = Math.atan2(dir.x, dir.z) + Math.PI / 2; flyG.add(line); if (ft % (each * 2) === 0) { const lb = label(ft + ' ft', { size: r.park === 'moon' ? 5 : 2.2 }); lb.position.copy(p).addScaledVector(side, 5).setY(2); flyG.add(lb); } }
    }
    else if (e.type === 'bounce') { if (e.b.kind === 'rider') AU.boing(); else AU.thud(); }
    else if (e.type === 'land') { AU.thud(); const lb = label(Math.round(e.b.d) + ' ft', { size: 1.6, color: '#ffd23e', edge: '#ffd23e' }); lb.position.copy(e.b.p).setY(2.6); flyG.add(lb); }
    else if (e.type === 'drop' && e.ft >= 20) pop(e.ft + ' ft drop! ' + '😱'.repeat(e.ft >= 60 ? 3 : e.ft >= 40 ? 2 : 1));
    else if (e.type === 'loop') pop(e.big ? 'MEGA LOOP! 😱😱😱' : 'LOOP! 😱😱');
    else if (e.type === 'cork') pop('TWISTER! 😱😱');
    else if (e.type === 'jump') { pop('FIRE JUMP! 😱😱'); AU.thud(); }
    else if (e.type === 'boost') pop(e.big ? 'MEGA ROCKET! 😱😱' : 'ROCKET! 😱');
  }
}
function stepRideLive(r, dt, live) {
  const st = r.st, path = r.path;
  r.acc += dt * r.speed * (r.slow > 0 ? 0.2 : 1); let n = 0;
  while (r.acc >= C.DT && !st.done && n++ < 200) {
    r.acc -= C.DT; C.stepRide(st);
    if (live) rideFx(st.fx, r);
    // things that start before the points are scored: the scream at the top of a drop, the ghost at a tunnel mouth
    while (r.preI < path.events.length && st.s >= path.events[r.preI].s0 + 1.5 && !st.back) {
      const e = path.events[r.preI++];
      if (e.type === 'drop' && e.ft >= 20) { if (live) AU.scream(0.9 + e.ft / 60, 0.9 + Math.random() * 0.3); r.armsT = Math.max(r.armsT, (e.s - e.s0) / Math.max(st.v, 6) + 0.6); }
      if (e.type === 'loop') { r.armsT = Math.max(r.armsT, e.big ? 3 : 2); if (live) AU.scream(e.big ? 1.6 : 1.4, e.big ? 1.3 : 1.2); }
      if (e.type === 'boost' && live) AU.whoosh();
      if (e.type === 'cork') { r.armsT = Math.max(r.armsT, 1.6); if (live) AU.scream(1.5, 1.3); }
      if (e.type === 'jump') { r.armsT = Math.max(r.armsT, 1.4); if (live) { AU.whoosh(); AU.scream(1.2, 1.1); } }
      if (e.type === 'tun') { const t = tunnels[e.pi]; if (t) t.t = 0; if (live) { AU.boo(); pop('BOO! 😱'); } r.armsT = Math.max(r.armsT, 1); }
    }
    if (st.onLift && st.v > 0.5) { r.chain += C.DT * st.v; if (r.chain > 0.9) { r.chain = 0; if (live) AU.clack(); } }
  }
  r.armsT -= dt * r.speed;
}
function placeRide(r, dt, t) {
  const st = r.st;
  if (st.phase === 'fly') {
    for (const b of st.bodies) {
      if (b.kind === 'car') { const g = train.cars[b.i].g; g.position.copy(b.p).setY(b.p.y - 0.5); if (!b.rest) g.rotateZ(-dt * 1.5 * (b.i + 1)); }
      else { const rd = train.riders[b.i]; rd.position.copy(b.p); if (!b.rest && rd.userData.spin) { const w = rd.userData.spin; _q.setFromAxisAngle(V3(w.x, w.y, w.z).normalize(), w.length() * dt); rd.quaternion.premultiply(_q); } else if (b.rest) { _q.setFromEuler(new THREE.Euler(0, rd.userData.ph, Math.PI / 2)); rd.quaternion.slerp(_q, Math.min(1, dt * 6)); rd.position.y = 0.3; } }
    }
    poseRiders(dt, 1, t, !st.done);
  } else { placeTrain(r.path, st.s); poseRiders(dt, r.armsT > 0 ? 1 : 0, t, false); }
  for (const tn of tunnels) if (tn && tn.t >= 0) { tn.t += dt * r.speed; const k = tn.t / 0.9; tn.ghost.visible = k < 1; tn.ghost.position.set(3.2 - k * 5.5, 1.5 + Math.sin(k * 3.14) * 0.5, 0); tn.ghost.scale.setScalar(0.6 + k * 2.2); if (k >= 1) tn.t = -1; }
}
const _cp = V3(), _cl = V3(), _up = V3(), _cq = new THREE.Quaternion();
function rideCamera(r, dt, view) {
  const st = r.st, path = r.path, k = r.first ? 1 : 1 - Math.exp(-dt * 6);
  let fov = 60;
  const mode = st.phase === 'fly' ? 'fly' : view;
  if (mode !== r.mode && mode !== 'seat') { r.cam.copy(camera.position); r.look.copy(camera.position).add(camera.getWorldDirection(_cl).multiplyScalar(12)); }
  r.mode = mode;
  if (st.phase === 'fly') {
    let far = null; for (const b of st.bodies) if (b.kind === 'rider' && (!far || b.d > far.d)) far = b;
    const L = st.launch, dir = V3(L.t.x, 0, L.t.z).normalize(), side = V3(-dir.z, 0, dir.x);
    _cl.copy(far.p); _cp.copy(far.p).addScaledVector(side, 17).addScaledVector(dir, -7).setY(Math.max(4, far.p.y * 0.6 + 4));
    r.look.lerp(_cl, k); r.cam.lerp(_cp, 1 - Math.exp(-dt * 3)); camera.position.copy(r.cam); camera.up.set(0, 1, 0); camera.lookAt(r.look);
  } else if (view === 'seat') {
    path.at(st.s - GAP, _o); _cp.copy(_o.p).addScaledVector(_o.n, 1.62).addScaledVector(_o.t, -0.45);
    const sh = Math.min(0.05, Math.abs(st.v) * 0.0016); _cp.x += (Math.random() - 0.5) * sh; _cp.y += (Math.random() - 0.5) * sh;
    _up.copy(_o.n); path.at(st.s - GAP + 4, _o);
    _m.makeBasis(_up.clone().cross(_o.t).negate().normalize(), _up, _o.t.clone().negate()); _cq.setFromRotationMatrix(_m);
    camera.position.copy(_cp); if (r.first) camera.quaternion.copy(_cq); else camera.quaternion.slerp(_cq, 1 - Math.exp(-dt * 14));
    camera.rotateX(-0.1); fov = 68 + Math.min(24, Math.abs(st.v) * 1.0);
  } else if (view === 'chase') {
    path.at(st.s - GAP, _o); _cl.copy(_o.p).addScaledVector(_o.n, 1.2); _cp.copy(_o.p).addScaledVector(_o.t, -9).add(V3(0, 4.5, 0));
    r.look.lerp(_cl, k * 1.5 > 1 ? 1 : k * 1.5); r.cam.lerp(_cp, k); camera.position.copy(r.cam); camera.up.set(0, 1, 0); camera.lookAt(r.look); fov = 62 + Math.min(14, Math.abs(st.v) * 0.6);
  } else if (view === 'back') {   // from in front of the train, looking back at the riders and whatever is behind them
    path.at(Math.min(st.s + 3.5, path.L), _o); _cp.copy(_o.p).addScaledVector(_o.n, 2.7).addScaledVector(_o.t, st.s + 3.5 > path.L ? st.s + 3.5 - path.L : 0);
    path.at(st.s - GAP * 2, _o); _cl.copy(_o.p).addScaledVector(_o.n, 1.4);
    r.look.lerp(_cl, k * 2 > 1 ? 1 : k * 2); r.cam.lerp(_cp, k * 2 > 1 ? 1 : k * 2); camera.position.copy(r.cam); camera.up.set(0, 1, 0); camera.lookAt(r.look); fov = 66;
  } else {
    path.at(st.s - GAP, _o); _cl.copy(_o.p); _cp.set(_o.p.x * 0.35, 26 + _o.p.y * 0.5, _o.p.z * 0.35 + 62);
    r.look.lerp(_cl, k); r.cam.lerp(_cp, k); camera.position.copy(r.cam); camera.up.set(0, 1, 0); camera.lookAt(r.look);
  }
  const hide = mode === 'seat';   // you sit in the second car, so its two riders step out of the picture
  for (let j = 2; j < 4; j++) train.riders[j].visible = !hide;
  r.first = false;
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix(); }
}
function updateRide(dt, t) {
  const r = ride, st = r.st;
  if (!st.done) stepRideLive(r, dt, true);
  if (r.hands > 0) { r.hands -= dt; r.armsT = Math.max(r.armsT, 0.2); }
  const live = !st.done && st.phase !== 'fly';
  if (r.slow > 0) r.slow -= dt;
  if (live && musicOn && (r.beat += dt * (2.2 + Math.abs(st.v) * 0.28)) >= 1) { r.beat = 0; AU.rideNote(r.beatI++); }
  if (st.chase) {
    const c = st.chase, gapFt = Math.max(0, Math.round((st.s - 2 * GAP - 2 - c.s) * C.M2FT)), out = st.t > c.head;
    $('#gGob').textContent = st.outcome === 'caught' ? '0' : st.outcome === 'home' ? '✔' : gapFt;
    if (live && out && (r.hb -= dt) <= 0) { r.hb = clamp(gapFt / 110, 0.3, 1.2); AU.heart(clamp(0.5 - gapFt / 400, 0.12, 0.45)); }
    if (st.outcome === 'caught' && !r.gulp) { r.gulp = true; AU.chomp(); AU.scream(1.2, 1.4); pop('GOBBLED! 👾'); for (const rd of train.riders) rd.visible = false; }
  }
  placeRide(r, dt * (r.slow > 0 ? 0.2 : 1), t); placeGobbler(r, dt, t);
  if (!r.photo && r.photoS > 0 && st.s >= r.photoS && !st.back && !st.done) takePhoto(r); rideCamera(r, dt, r.gulp ? 'back' : st.done && st.phase !== 'fly' && r.endT > 0.5 ? 'chase' : r.view);
  seatRoof(r.mode !== 'seat'); if (r.gulp) for (const rd of train.riders) rd.visible = false;
  AU.ride(st.v, !st.done && st.phase !== 'fly');
  $('#gMph').textContent = Math.round(Math.abs(st.v) * MPH); r.path.at(st.s, _o); $('#gFt').textContent = Math.max(0, Math.round(_o.ft)); $('#gTime').textContent = Math.round(st.t);
  const sc = C.screamsFor(st).total; $('#gScr').textContent = sc ? '😱'.repeat(Math.min(sc, 5)) + (sc > 5 ? '+' + (sc - 5) : '') : '–';
  if (st.done) { r.endT += dt; if (!r.shown && r.endT > (st.outcome === 'fly' ? 1.6 : 1.1) / (TEST ? 6 : 1)) { r.shown = true; showResult(); } }
}

function bossSays(res, job, pass) {
  if (res.outcome === 'stuck' && res.stall) {
    const s = res.stall;
    if (s.type === 'loop' && ride.park === 'sea') return `The train fell back out of the loop. Water pushes back hard down here, so the train was only going <b>${res.topMph} mph</b> at its fastest. Try a taller drop, or put a 🚀 Rocket right before the loop.`;
    if (s.type === 'loop2') return `The train fell back out of the Mega Loop. It is <b>60 ft</b> tall, and the train only started rolling from <b>${s.refFt} ft</b>. Put a drop taller than 60 ft right before it, or a ☄️ Mega Rocket.`;
    if (s.type === 'loop') return `The train fell back out of the loop. The loop is <b>30 ft</b> tall, and the train only started rolling from <b>${s.refFt} ft</b>. Put a taller drop right before it.`;
    if (s.ft > 4 && ride.park === 'sea') return `The train ran out of zoom <b>${s.ft} ft</b> up. It started rolling from <b>${s.refFt} ft</b>, but water eats speed fast. Down here a hill has to be <b>much</b> lower than the drop before it. Make that hill 10 ft lower, or the drop taller.`;
    if (s.ft > 4 && s.refFt >= s.ft - 2) return `The train ran out of zoom <b>${s.ft} ft</b> up. It started rolling from <b>${s.refFt} ft</b>, and rubbing on the rails eats a little speed. A hill with no chain has to be <b>lower</b> than the drop before it.`;
    if (s.ft > 4) return `The train ran out of zoom <b>${s.ft} ft</b> up. It was only rolling from <b>${s.refFt} ft</b>. Make that hill lower, or use a ⛓ Chain Lift to pull it up.`;
    return `The train rolled to a stop on flat track. With no drop to give it speed it can only roll about 9 squares. Add a ⛓ Chain Lift and a drop!`;
  }
  if (res.outcome === 'caught' && ride.st.back) return `The train ran out of zoom on a hill and rolled <b>backwards</b>, right into the Gobbler. A hill with no chain has to be lower than the drop or Rocket before it.`;
  if (res.outcome === 'caught') return `The Gobbler caught the train after <b>${res.time} seconds</b>. It runs <b>${ride.st.chase.mph} mph</b> and never slows down, and your train was only doing <b>${res.caughtMph} mph</b>. ${ride.lay.seq.includes('lift') ? 'A ⛓ Chain Lift crawls at 8 mph. ' : ''}Start with a 🚀 Rocket, and keep the slow parts short.`;
  if (res.outcome === 'fly' && ride.park === 'sea' && !(job && !pass)) return `The riders only floated <b>${res.flopFt} ft</b>. Water pushes back on everything that moves, so they slowed down fast and sank gently to the sand.`;
  if (job && !pass) {
    const bad = C.checkRules(job.req, ride.lay, res).filter(r => r.ok !== true)[0];
    if (res.fell) return `The train hit the Fire Jump too slowly and went in the pit. It needs <b>22 mph</b> or more. ${ride.park === 'haunt' ? 'Put a taller drop, or a Rocket, right before it.' : 'No drop is tall enough for that here. Put a 🚀 Rocket right before the jump.'}`;
    if (res.outcome === 'fly' && job.req.home) return 'The riders went flying because the track never came back to the station. Bring the end of the track to the gold ring.';
    if (bad && /mph or more/.test(bad.label)) return `Top speed was <b>${res.topMph} mph</b>. Speed comes from height: ${{ haunt: '20 ft is about 26 mph, 40 ft about 35, 60 ft about 42, 80 ft about 47.', moon: 'on the Moon 20 ft is only about 15 mph and 80 ft about 21. A 🚀 Rocket is 35 mph anywhere.', sea: 'under the sea 40 ft is only about 20 mph and 80 ft about 24. A 🚀 Rocket is 35 mph anywhere.' }[ride.park]}`;
    if (bad && /exactly/.test(bad.label)) { const d = res.cost - job.req.exactCost; return `It cost <b>$${res.cost}</b>. This rider wants exactly <b>$${job.req.exactCost}</b>, so that is <b>$${Math.abs(d)}</b> ${d > 0 ? 'too much. Swap something for a cheaper piece.' : 'short. Swap a Straight for a piece that costs more.'}`; }
    if (bad && /Top speed from/.test(bad.label)) return res.topMph > job.req.maxMph ? `<b>${res.topMph} mph</b> is too fast for this rider. A shorter drop makes a slower train.` : `<b>${res.topMph} mph</b> is too slow. A taller drop makes a faster train.`;
    if (bad && /seconds/.test(bad.label)) return `The ride lasted <b>${res.time} seconds</b>. More track means more time, and a slow train takes longer than a fast one.`;
    if (bad && /screams/.test(bad.label)) return `That was <b>${res.screams}</b> screams. Taller drops, Boo Tunnels, loops and more speed all add screams.`;
    if (bad && /Costs/.test(bad.label)) return `It works, but it cost <b>$${res.cost}</b>. Look for pieces you don’t need. A Big Drop is cheaper than two Drops.`;
    if (bad && /fly/.test(bad.label)) return res.outcome === 'fly' ? `They flew <b>${res.flopFt} ft</b>. More speed at the end, and a Hill Up as a ramp, sends them farther.` : 'For this job the train has to shoot off the END of the track. Leave it unfinished!';
    if (bad && /hills/.test(bad.label)) return 'A hill is going up and then dropping 10 ft or more. This rider wants two of them.';
    if (bad) return 'So close. Check the list and fix the one with the ✖.';
  }
  if (res.fell) return `Too slow for the Fire Jump! The train needs <b>22 mph</b> to clear it and was only going <b>${Math.round(ride.st.launch.v * MPH)} mph</b>.`;
  if (res.outcome === 'fly' && ride.park === 'moon') return `The riders flew <b>${res.flopFt} ft</b>. On the Moon a drop makes less speed, but everything stays in the air six times longer. For a giant flop use a 🚀 Rocket: its speed doesn’t care about gravity.`;
  if (res.outcome === 'fly') return `The riders flew <b>${res.flopFt} ft</b> from the end of the track. They were going <b>${Math.round(ride.st.launch.v * MPH)} mph</b> when they left it.`;
  if (res.outcome === 'home' && res.gapFt != null && (pass || !job)) return `You beat the Gobbler! The closest it got was <b>${res.gapFt} ft</b>. It left <b>${ride.st.chase.head} seconds</b> after you and ran <b>${ride.st.chase.mph} mph</b> the whole way.`;
  return pass ? 'Now THAT is a ride. Pay the builder!' : `Top speed <b>${res.topMph} mph</b> from a track <b>${res.maxFt} ft</b> tall. Want it faster? Build it taller.`;
}
function showResult() {
  const r = ride, res = C.resultOf(r.st), job = r.job, body = $('#resultBody');
  const shut = C.TABS.filter(t => !jobOpen(C.tabJobs(t.id)[0])), before = totalStars(), wasR = C.RIDERS.filter(x => before >= x.stars).map(x => x.id), wasP = C.PAINTS.filter(x => before >= x.stars).map(x => x.id);
  let pass = false, bonus = false, called = false, rules = [], stars = 0, title, cls = 'lose';
  if (job) {
    rules = C.checkRules(job.req, r.lay, res); pass = C.allOk(rules); bonus = pass && C.allOk(C.checkRules(job.bonus, r.lay, res)); called = pass && r.guess === true;
    if (pass) { const s = save.stars[job.id] || (save.stars[job.id] = {}); s.done = true; if (bonus) s.bonus = true; if (called) s.called = true; }
    stars = (pass ? 1 : 0) + (bonus ? 1 : 0) + (called ? 1 : 0);
    title = pass ? 'JOB DONE!' : res.outcome === 'caught' ? 'GOBBLED!' : res.outcome === 'stuck' ? 'Stuck!' : 'Not yet…'; cls = pass ? 'win' : 'lose';
  } else { title = res.outcome === 'home' ? 'What a ride!' : res.outcome === 'fly' ? 'FLOP! ' + res.flopFt + ' ft' : res.outcome === 'caught' ? 'GOBBLED!' : 'Stuck!'; cls = res.outcome === 'stuck' || res.outcome === 'caught' ? 'lose' : 'win'; }
  const b = save.best, rec = [];
  if (res.topMph > b.mph) { b.mph = res.topMph; rec.push('fastest'); } if (res.maxFt > b.ft) { b.ft = res.maxFt; rec.push('highest'); }
  if (res.screams > b.screams) { b.screams = res.screams; rec.push('most screams'); } if (r.park === 'moon') { if (res.flopFt > (b.moon || 0)) { b.moon = res.flopFt; rec.push('longest Moon flop'); } } else if (res.flopFt > b.flop) { b.flop = res.flopFt; rec.push('longest flop'); }
  const got = BADGES.filter(x => x.ok(res, r)).map(x => earn(x.id)).filter(Boolean);
  persist();
  const after = totalStars(), newR = C.RIDERS.filter(x => after >= x.stars && !wasR.includes(x.id)), newP = C.PAINTS.filter(x => after >= x.stars && !wasP.includes(x.id));
  const tj = job ? C.tabJobs(C.jobTab(job)) : [], next = job ? tj[tj.indexOf(job) + 1] || null : null;
  const guessNote = job && r.guess !== null ? (r.guess === pass ? (pass ? '' : '<br>You said “not yet”, and you were right. Good eye.') : (pass ? '<br>You said “not yet”, but it worked! Guess 👍 next time for the third star.' : '<br>You guessed yes. Now you know what to fix.')) : '';
  const cname = !job && B && slots()[save.slot].name;
  body.innerHTML = (cname ? `<div class="sub" style="text-align:center;font-size:1.1rem">🎢 ${esc(cname)}</div>` : '') + `<h2 class="${cls}">${esc(title)}</h2>` +
    (job ? `<div class="bigstars">${[0, 1, 2].map(i => i < stars ? '<b>★</b>' : '★').join('')}</div><div class="starnotes">★ job done · ★ ${esc(C.checkRules(job.bonus, r.lay, null)[0].label.toLowerCase())} · ★ you called it</div>` : '') +
    `<div class="cols"><table>
      <tr><td>Top speed</td><td>${res.topMph} mph</td></tr><tr><td>Highest point</td><td>${res.maxFt} ft</td></tr>
      <tr><td>Ride time</td><td>${res.time} s</td></tr><tr><td>Track cost</td><td>$${res.cost}</td></tr>
      ${res.outcome === 'fly' ? `<tr><td>Flop distance</td><td>${res.flopFt} ft</td></tr>` : ''}${res.outcome === 'home' && res.gapFt != null ? `<tr><td>Gobbler got within</td><td>${res.gapFt} ft</td></tr>` : ''}
      <tr><td>Screams</td><td>${res.screams ? '😱'.repeat(Math.min(res.screams, 10)) : 'none'}</td></tr>
      ${res.parts.map(p => `<tr><td class="sub" style="padding-left:1rem;font-size:1rem">${esc(p.label)}</td><td style="font-size:1rem">+${p.n}</td></tr>`).join('')}
    </table><div>${job ? `<ul class="rules" style="margin:0">${rulesHtml(rules)}</ul>` : `<div class="sub" style="font-size:1.1rem;line-height:1.6">Records<br>Fastest: ${b.mph} mph<br>Highest: ${b.ft} ft<br>Most screams: ${b.screams}<br>Longest flop: ${b.flop} ft</div>`}${r.photo ? `<div class="photo"><img src="${r.photo}" alt=""><span>📸 Ride photo</span></div>` : ''}</div></div>
    <div class="boss">💀 <b>Boss Bones:</b> ${bossSays(res, job, pass)}${guessNote}</div>` +
    (rec.length ? `<div class="unlock">🏆 New record: ${rec.join(', ')}!</div>` : '') +
    (got.length ? `<div class="unlock">🏅 New badge: ${got.map(x => x.em + ' ' + esc(x.name)).join(', ')}!</div>` : '') +
    (shut.filter(t => jobOpen(C.tabJobs(t.id)[0])).map(t => `<div class="unlock">${t.em} New park: the ${esc(t.name)} jobs are open in the office!</div>`).join('')) +
    (newR.length || newP.length ? `<div class="unlock">🔓 Unlocked: ${[...newR.map(x => x.name), ...newP.map(x => x.name + ' paint')].join(', ')}!</div>` : '') +
    `<div class="row"><button id="resFix">🔧 ${pass ? 'Change it' : 'Fix it'}</button><button id="resAgain">🔁 Ride again</button>${pass && next ? '<button id="resNext" class="go">Next job ➡</button>' : ''}<button id="resMenu"${pass && !next ? ' class="go"' : ''}>🏠 Office</button></div>`;
  $('#result').classList.add('on');
  $('#resFix').onclick = () => { AU.click(); backToBuild(); };
  $('#resAgain').onclick = () => { AU.click(); startRide(r.guess); };
  $('#resMenu').onclick = () => { AU.click(); $('#result').classList.remove('on'); showMenu(); };
  if ($('#resNext')) $('#resNext').onclick = () => { AU.click(); $('#result').classList.remove('on'); stopRide(); openBuild(next); };
  if (pass || (!job && res.outcome !== 'stuck' && res.outcome !== 'caught')) { AU.fanfare(); if (pass) { fireworksShow(job === tj[tj.length - 1] ? 16 : 7); for (let i = 0; i < stars; i++) setTimeout(() => AU.star(i), 500 + i * 300); } }
  r.result = res;
}
function backToBuild() { $('#result').classList.remove('on'); stopRide(); setSeq(B.seq, true); show('build'); }

// the title screen runs a show ride forever
const DEMO = 'liftx4 l l dn2x4 loop tun l l stx2';
function startDemo() {
  if (demo) return;
  const lay = C.layout(C.parseSeq(DEMO)), path = C.buildPath(lay);
  rebuildTrack(lay, path); seatRiders();
  demo = { st: C.createRide(path), path, lay, speed: 1, acc: 0, preI: 0, armsT: 0, chain: 0, wait: 0, cam: V3(60, 30, 80), look: V3(), first: true, t0: performance.now() / 1000 };
  cursor.visible = goal.visible = false;
}
function stopDemo() { demo = null; }
function updateDemo(dt, t) {
  const d = demo;
  if (d.st.done) { d.wait += dt; if (d.wait > 1.5) { d.st = C.createRide(d.path); d.preI = 0; d.wait = 0; d.armsT = 0; } }
  else stepRideLive(d, dt, false);
  placeRide(d, dt, t);
  const a = t * 0.07 + 0.6, far = Math.floor((t - d.t0) / 11) % 2 === 0 || screen !== 'title';
  if (far) { camera.up.set(0, 1, 0); _cp.set(Math.sin(a) * 92, 30 + Math.sin(t * 0.2) * 6, Math.cos(a) * 82 + 6); d.cam.lerp(_cp, 1 - Math.exp(-dt * 1.5)); d.look.lerp(_cl.set(0, 10, 0), 1 - Math.exp(-dt * 2)); camera.position.copy(d.cam); camera.lookAt(d.look); if (camera.fov !== 60) { camera.fov = 60; camera.updateProjectionMatrix(); } }
  else rideCamera(d, dt, 'chase');
}

// ---------- input ----------
let drag = null;
canvas.addEventListener('pointerdown', e => { if (screen === 'build') { drag = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); } });
canvas.addEventListener('pointermove', e => { if (drag && screen === 'build') { drag.moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y); orb.yaw -= (e.clientX - drag.x) * 0.006; orb.pitch = clamp(orb.pitch + (e.clientY - drag.y) * 0.005, 0.12, 1.45); drag.x = e.clientX; drag.y = e.clientY; } });
canvas.addEventListener('pointerup', e => { if (drag && drag.moved < 6 && e.button === 0) clickBuild(e); drag = null; });
const zoomMax = () => C.GX > 14 ? 280 : 170;
canvas.addEventListener('wheel', e => { if (screen === 'build') { orb.dist = clamp(orb.dist * Math.exp(e.deltaY * 0.001), 22, zoomMax()); e.preventDefault(); } }, { passive: false });
canvas.addEventListener('contextmenu', e => e.preventDefault());
const hold = (id, fn) => { let t = null; const b = $(id); b.addEventListener('pointerdown', () => { fn(); t = setInterval(fn, 60); }); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => clearInterval(t)); };
hold('#camL', () => { orb.yaw += 0.07; }); hold('#camR', () => { orb.yaw -= 0.07; });
hold('#camIn', () => { orb.dist = clamp(orb.dist * 0.95, 22, 170); }); hold('#camOut', () => { orb.dist = clamp(orb.dist * 1.05, 22, zoomMax()); });
hold('#camUp', () => { orb.pitch = clamp(orb.pitch + 0.05, 0.12, 1.45); }); hold('#camDn', () => { orb.pitch = clamp(orb.pitch - 0.05, 0.12, 1.45); });

$('#playBtn').onclick = () => { AU.click(); me ? showMenu() : showWho(); };
$('#whoBtn').onclick = () => { AU.click(); showWho(); };
$('#whoBack').onclick = () => { AU.click(); show('title'); };
$('#whoAddBtn').onclick = addPlayer;
$('#takeBtn').onclick = takeOut;
$('#whoName').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') addPlayer(); });
const setMusicBtn = () => { $('#musicBtn').textContent = musicOn ? '🎵 Music: on' : '🎵 Music: off'; };
$('#musicBtn').onclick = () => { musicOn = !musicOn; store.set('music', musicOn); AU.init(); AU.music(musicOn); setMusicBtn(); };
$('#menuBack').onclick = () => { AU.click(); $('#whoBtn').textContent = me ? '👤 ' + me.name : 'Who am I?'; show('title'); };
$('#freeCard').onclick = () => { AU.click(); openBuild(null); };
$('#crewCard').onclick = () => { AU.click(); crewPage = 0; showCrew(); };
$('#crewDone').onclick = () => { AU.click(); showMenu(); };
$('#buildBack').onclick = () => { AU.click(); persist(); showMenu(); };
$('#trainBtn').onclick = nextTrain; $('#undoBtn').onclick = undo; $('#clearBtn').onclick = clearTrack; $('#rideBtn').onclick = pressRide;
$('#guessYes').onclick = () => { AU.click(); startRide(true); };
$('#guessNo').onclick = () => { AU.click(); startRide(false); };
$('#guessBack').onclick = () => { AU.click(); $('#guess').classList.remove('on'); };
$('#viewBtn').onclick = () => { if (ride) { ride.view = VIEWS[(VIEWS.indexOf(ride.view) + 1) % VIEWS.length]; ride.first = true; lastView = ride.view; AU.click(); } };
$('#fastBtn').onclick = () => { if (ride) { ride.speed = ride.speed === 1 ? 3 : 1; $('#fastBtn').classList.toggle('go', ride.speed !== 1); AU.click(); } };
$('#stopBtn').onclick = () => { AU.click(); backToBuild(); };
const handsUp = () => { if (ride && !ride.st.done) { ride.hands = 1.5; AU.scream(0.8, 1.25 + Math.random() * 0.2); } };
for (const b of document.querySelectorAll('#rideBtns button')) b.addEventListener('click', () => b.blur());   // so Space is always hands up, never the last button
$('#handsBtn').onclick = handsUp; $('#hornBtn').onclick = () => AU.horn();
$('#codeLoad').onclick = loadCode; $('#codeClose').onclick = () => { AU.click(); $('#code').classList.remove('on'); };
$('#codeIn').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') loadCode(); });
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (screen === 'build' && !$('#guess').classList.contains('on') && !$('#code').classList.contains('on')) {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const t = C.ORDER.find(t => C.PIECES[t].key === k);
    if (t) { addPiece(t); e.preventDefault(); }
    else if (k === 'Backspace' || k === 'z') { undo(); e.preventDefault(); }
    else if (k === 'Delete' && B && B.pick != null) { takeOut(); e.preventDefault(); }
    else if (k === 'Escape' && B && B.pick != null) { selectPiece(null); e.preventDefault(); }
    else if (k === 'Enter') { pressRide(); e.preventDefault(); }
  } else if (screen === 'ride' && !$('#result').classList.contains('on')) {
    if (e.repeat) { if (e.key === ' ') e.preventDefault(); return; }
    if (e.key === ' ') { handsUp(); e.preventDefault(); } else if (e.key === 'h') AU.horn(); else if (e.key === 'v') $('#viewBtn').click(); else if (e.key === 'f') $('#fastBtn').click(); else if (e.key === 'Escape') $('#stopBtn').click();
  }
});

// ---------- go ----------
buildWorld(); buildTrain(); makePortraits();
const last = store.get('last', null), lp = players.find(p => p.id === last);
if (lp) { pickPlayer(lp); $('#whoBtn').textContent = '👤 ' + lp.name; } else applyCrew();
setMusicBtn(); startDemo(); show('title');

let prev = performance.now(), frozen = qs.has('freeze');
function frame(now) {
  const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
  if (!frozen) tick(dt, now / 1000);
  requestAnimationFrame(frame);
}
function tick(dt, t) {
  selG.visible = screen === 'build';
  if (ride) updateRide(dt, t);
  else if (screen === 'build' && B) {
    orb.target.lerp(orb.want, 1 - Math.exp(-dt * 4));
    const cp = Math.cos(orb.pitch); camera.up.set(0, 1, 0);
    camera.position.set(orb.target.x + Math.sin(orb.yaw) * cp * orb.dist, orb.target.y + Math.sin(orb.pitch) * orb.dist, orb.target.z + Math.cos(orb.yaw) * cp * orb.dist); camera.lookAt(orb.target);
    poseRiders(dt, 0, t, false);
  } else if (demo) updateDemo(dt, t);
  updateWorld(t, dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

if (DEBUG) {
  let fake = 0;
  window.__sl = {
    C, get screen() { return screen; }, get B() { return B; }, get train() { return train; }, propBlocked, PROPS, takeOut, selectPiece, pickG, puffs, propsG, get menuTab() { return menuTab; }, get ride() { return ride; }, get save() { return save; }, get me() { return me; },
    setSeq: s => setSeq(typeof s === 'string' ? C.parseSeq(s) : s), camera, orb,
    renderer, THREE_Raycaster: THREE.Raycaster,
    pump(ms) { for (let i = 0; i < ms / 16; i++) { fake += 0.016; tick(0.016, fake); } },
    errors: [],
  };
  addEventListener('error', e => window.__sl.errors.push(String(e.message)));
}
