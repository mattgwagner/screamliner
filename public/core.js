// Screamliner core: track layout, the path the train follows, the ride physics and the job rules.
// No DOM in here, so the same code runs in the page and in the node tests.
import * as THREE from './three.min.js';

export const U = 8;          // one grid square, metres
export const H = 3;          // one level, metres. One level reads as 10 ft everywhere on screen.
export const BASE = 1.6;     // rail height at level 0
// The build plot. Most parks are 14 by 10 squares and 90 ft tall; the North Pole is 24 by 18 and 200 ft.
// The station sits on the same spot in both, so the scenery around it never moves. useGrid switches them.
export const GRIDS = { small: { gx: 14, gz: 10, max: 9, start: { x: 5, z: 8, h: 0, lv: 0 } }, big: { gx: 24, gz: 18, max: 20, start: { x: 10, z: 12, h: 0, lv: 0 } } };
export let GX = 14, GZ = 10, MAXLV = 9, START = GRIDS.small.start, gridPark = 'haunt';
export function useGrid(park) { const g = PARKS[park] && PARKS[park].big ? GRIDS.big : GRIDS.small; GX = g.gx; GZ = g.gz; MAXLV = g.max; START = g.start; gridPark = park; return g; }
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const MPH = 2.23694, M2FT = 3.28084, G = 9.81;
export const DT = 1 / 120, GAP = 2.7, NCARS = 3, S0 = 5.5;
export const LOOP_R = 4.5, LOOP_LAT = 1.3, MEGA_R = 9;

export const PIECES = {
  sta: { name: 'Station', cost: 0 },
  st: { name: 'Straight', cost: 10, icon: '⬆', key: 'ArrowUp', keyName: '↑' },
  l: { name: 'Left', cost: 15, icon: '↰', key: 'ArrowLeft', keyName: '←' },
  r: { name: 'Right', cost: 15, icon: '↱', key: 'ArrowRight', keyName: '→' },
  lift: { name: 'Chain Lift', cost: 40, icon: '⛓', key: 'c', keyName: 'C', d: 2, note: 'up 20 ft' },
  up: { name: 'Hill Up', cost: 20, icon: '↗', key: 'u', keyName: 'U', d: 1, note: 'up 10 ft' },
  dn: { name: 'Drop', cost: 20, icon: '↘', key: 'd', keyName: 'D', d: -1, note: 'down 10 ft' },
  dn2: { name: 'Big Drop', cost: 30, icon: '⏬', key: 'b', keyName: 'B', d: -2, note: 'down 20 ft' },
  loop: { name: 'Loop', cost: 100, icon: '➰', key: 'o', keyName: 'O', note: '30 ft tall' },
  tun: { name: 'Boo Tunnel', cost: 50, icon: '👻', key: 't', keyName: 'T' },
  boost: { name: 'Rocket', cost: 60, icon: '🚀', key: 'k', keyName: 'K', note: 'zoom to 35 mph' },
  cork: { name: 'Twister', cost: 80, icon: '🌀', key: 'w', keyName: 'W', note: 'spins you over' },
  jump: { name: 'Fire Jump', cost: 70, icon: '🔥', key: 'j', keyName: 'J', note: 'needs 22 mph' },
  lift5: { name: 'Mega Lift', cost: 90, icon: '⏫', key: 'm', keyName: 'M', d: 5, note: 'up 50 ft' },
  dn5: { name: 'Mega Drop', cost: 60, icon: '🔻', key: 'p', keyName: 'P', d: -5, note: 'down 50 ft' },
  loop2: { name: 'Mega Loop', cost: 180, icon: '⭕', key: 'g', keyName: 'G', note: '60 ft tall' },
  boost2: { name: 'Mega Rocket', cost: 120, icon: '☄️', key: 'x', keyName: 'X', note: 'zoom to 60 mph' },
};
const LIFTS = { lift: 8, lift5: 24 }, BOOSTS = { boost: 16, boost2: 60 / 2.23694 }, LOOPS = { loop: { R: LOOP_R, len: 2, tall: 3, n: 8 }, loop2: { R: MEGA_R, len: 3, tall: 6, n: 12 } };
export const isLoop = t => !!LOOPS[t];
export const JUMP_V = 22 / MPH;   // the train needs 22 mph to clear a Fire Jump
// g is how hard things fall, drag is how hard the air or water pushes back on the train, water slows flying riders the same way
// roll is how much the wheels drag (ice slides easier), big is the North Pole's bigger, taller plot
export const PARKS = { haunt: { g: G, drag: 0.001 }, moon: { g: 1.62, drag: 0 }, sea: { g: 4, drag: 0.012, water: 1.2 }, pole: { g: G, drag: 0.0006, roll: 0.12, big: true } };
export const CLASSIC = ['st', 'l', 'r', 'lift', 'up', 'dn', 'dn2', 'loop', 'tun', 'boost', 'cork', 'jump'];
export const ORDER = ['st', 'l', 'r', 'lift', 'lift5', 'up', 'dn', 'dn2', 'dn5', 'loop', 'loop2', 'tun', 'boost', 'boost2', 'cork', 'jump'];

export function cellCenter(x, z, lv) { return new THREE.Vector3((x - GX / 2 + 0.5) * U, BASE + lv * H, (z - GZ / 2 + 0.5) * U); }
export function dirV(h) { return new THREE.Vector3(DIRS[h][0], 0, DIRS[h][1]); }
export function entryPt(x, z, h, lv) { return cellCenter(x, z, lv).addScaledVector(dirV(h), -U / 2); }

// Works out where one piece would go from the cursor. Returns { ok, why } or { ok, cells, next, pts }.
function plan(type, cur, occ, first) {
  const { x, z, lv, h } = cur, d = DIRS[h];
  const cells = [], pts = [];
  let next;
  const E = entryPt(x, z, h, lv), f = dirV(h);
  if (type === 'l' || type === 'r') {
    const nh = type === 'r' ? (h + 1) % 4 : (h + 3) % 4, n = dirV(nh);
    const O = E.clone().addScaledVector(n, U / 2), r = U / 2;
    for (const a of [Math.PI / 6, Math.PI / 3, Math.PI / 2]) pts.push({ p: O.clone().addScaledVector(n, -r * Math.cos(a)).addScaledVector(f, r * Math.sin(a)) });
    cells.push([x, z, lv, lv]);
    next = { x: x + DIRS[nh][0], z: z + DIRS[nh][1], lv, h: nh };
  } else if (LOOPS[type]) {
    const { R, len, tall, n } = LOOPS[type], mid = len * U / 2, rt = dirV((h + 1) % 4);
    const info = { c: E.clone().addScaledVector(f, mid).add(new THREE.Vector3(0, R, 0)), rt };
    pts.push({ p: E.clone().addScaledVector(f, mid).addScaledVector(rt, -LOOP_LAT) });
    for (let k = 1; k <= n; k++) {
      const a = k * 2 * Math.PI / n;
      pts.push({ p: E.clone().addScaledVector(f, mid + R * Math.sin(a)).add(new THREE.Vector3(0, R * (1 - Math.cos(a)), 0)).addScaledVector(rt, LOOP_LAT * (a / Math.PI - 1)), loop: info });
    }
    pts.push({ p: E.clone().addScaledVector(f, len * U) });
    for (let j = 0; j < len; j++) cells.push([x + j * d[0], z + j * d[1], lv, lv + tall]);
    next = { x: x + len * d[0], z: z + len * d[1], lv, h };
  } else if (type === 'cork' || type === 'jump') {
    const hop = type === 'jump' ? [0.5, 1.3, 0.5] : [0.9, 1.5, 0.9];   // the Twister humps up so an upside-down train clears the ground
    for (let k = 1; k <= 3; k++) pts.push({ p: E.clone().addScaledVector(f, k * U / 2).add(new THREE.Vector3(0, hop[k - 1], 0)), nosup: type === 'jump' });
    pts.push({ p: E.clone().addScaledVector(f, 2 * U) });
    cells.push([x, z, lv, lv + 1], [x + d[0], z + d[1], lv, lv + 1]);
    next = { x: x + 2 * d[0], z: z + 2 * d[1], lv, h };
  } else {
    const dl = PIECES[type].d || 0, nl = lv + dl;
    pts.push({ p: entryPt(x + d[0], z + d[1], h, nl) });
    cells.push([x, z, Math.min(lv, nl), Math.max(lv, nl) + (type === 'tun' ? 1 : 0)]);
    next = { x: x + d[0], z: z + d[1], lv: nl, h };
  }
  if (!first) {
    if (next.lv < 0) return { ok: false, why: 'The track is already on the ground. It can’t go lower!' };
    if (next.lv > MAXLV) return { ok: false, why: 'That would go over ' + MAXLV * 10 + ' ft, the tallest this park allows.' };
    for (const [cx, cz, lo, hi] of cells) {
      if (cx < 0 || cz < 0 || cx >= GX || cz >= GZ) return { ok: false, why: 'That goes off the edge of the park. Turn first!' };
      for (const e of occ.get(cx + ',' + cz) || []) if (!(lo >= e.hi + 2 || hi <= e.lo - 2)) return { ok: false, why: 'Something is in the way there. Go around, or go 20 ft over it!' };
    }
  }
  return { ok: true, cells, next, pts };
}

// seq is the list of piece types after the station. Pieces that don't fit are dropped from the end.
export function layout(seq, park = 'haunt') {
  useGrid(park);
  const cur = { ...START }, occ = new Map(), pieces = [], points = [];
  let cost = 0, closed = false, maxLv = 0;
  points.push({ p: entryPt(cur.x, cur.z, cur.h, cur.lv), pi: 0, loop: null });
  const all = ['sta', ...seq];
  for (let i = 0; i < all.length && !closed; i++) {
    const type = all[i];
    if (!PIECES[type]) break;
    const r = plan(type, cur, occ, i === 0);
    if (!r.ok) break;
    for (const [cx, cz, lo, hi] of r.cells) { const k = cx + ',' + cz; if (!occ.has(k)) occ.set(k, []); occ.get(k).push({ lo, hi }); }
    for (const q of r.pts) points.push({ p: q.p, pi: i, loop: q.loop || null, nosup: !!q.nosup });
    pieces.push({ type, x: cur.x, z: cur.z, lv: cur.lv, h: cur.h, cells: r.cells });
    cost += PIECES[type].cost;
    Object.assign(cur, r.next);
    maxLv = Math.max(maxLv, cur.lv + (LOOPS[type] ? LOOPS[type].tall : 0));
    if (i > 0 && cur.x === START.x && cur.z === START.z && cur.h === START.h && cur.lv === START.lv) closed = true;
  }
  const count = {};
  for (const p of pieces) count[p.type] = (count[p.type] || 0) + 1;
  return { seq: pieces.slice(1).map(p => p.type), pieces, points, cur, closed, cost, occ, maxLv, count, park, gx: GX, gz: GZ };
}

export function canPlace(lay, type) {
  useGrid(lay.park);
  if (lay.closed) return { ok: false, why: 'The track is finished! Press RIDE, or Undo to change it.' };
  const c = lay.cur;
  if (c.x < 0 || c.z < 0 || c.x >= GX || c.z >= GZ) return { ok: false, why: 'The track ends at the fence. Press Undo and turn sooner.' };
  const r = plan(type, lay.cur, lay.occ, false);
  return r.ok ? { ok: true } : { ok: false, why: r.why };
}

const wrapA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// Turns a layout into a smooth path: sample points with a frame (tangent, up, right) and distance along the track.
export function buildPath(lay) {
  const n0 = lay.points.length, nseg = n0 - 1, closed = lay.closed;
  let cp = lay.points.map(q => q.p);
  if (closed) cp = cp.slice(0, -1);
  const curve = new THREE.CatmullRomCurve3(cp, closed, 'centripetal');
  const K = 12, P = [], SEG = [];
  for (let i = 0; i < nseg; i++) for (let k = 0; k < K; k++) { P.push(curve.getPoint((i + k / K) / nseg)); SEG.push(i); }
  P.push(closed ? P[0].clone() : curve.getPoint(1)); SEG.push(nseg - 1);
  const M = P.length, S = new Float64Array(M), T = [], N = [], B = [], PI = new Int32Array(M), F = new Float64Array(M), KV = new Float64Array(M), LOOP = [], GAP = new Uint8Array(M), FLAT = new Uint8Array(M);
  for (let i = 1; i < M; i++) S[i] = S[i - 1] + P[i].distanceTo(P[i - 1]);
  const L = S[M - 1];
  const idx = i => closed ? ((i % (M - 1)) + (M - 1)) % (M - 1) : Math.max(0, Math.min(M - 1, i));
  for (let i = 0; i < M; i++) {
    T.push(P[idx(i + 1)].clone().sub(P[idx(i - 1)]).normalize());
    const tag = lay.points[SEG[i] + 1];
    PI[i] = tag.pi; LOOP.push(tag.loop);
    const ty = lay.pieces[tag.pi].type;
    FLAT[i] = ty === 'jump' || ty === 'cork' ? 1 : 0;
    F[i] = tag.loop || LOOPS[ty] || FLAT[i] ? lay.pieces[tag.pi].lv * 10 : (P[i].y - BASE) / H * 10;
  }
  if (closed) { PI[M - 1] = PI[0]; LOOP[M - 1] = LOOP[0]; F[M - 1] = F[0]; }
  // where each piece starts and ends along the track
  const range = lay.pieces.map(() => [Infinity, -Infinity]);
  for (let i = 0; i < M - 1; i++) { const r = range[PI[i]]; r[0] = Math.min(r[0], S[i]); r[1] = Math.max(r[1], S[i + 1]); }
  const prog = i => (S[i] - range[PI[i]][0]) / ((range[PI[i]][1] - range[PI[i]][0]) || 1);
  for (let i = 0; i < M - 1; i++) if (lay.pieces[PI[i]].type === 'jump') { const k = prog(i); GAP[i] = k > 0.28 && k < 0.72 ? 1 : 0; }
  // how hard the track turns (for banking) and how hard it crests (for airtime)
  const kap = new Float64Array(M);
  for (let i = 0; i < M; i++) {
    const a = idx(i - 1), b = idx(i + 1);
    let ds = S[b] - S[a]; if (ds <= 0) ds += L; if (ds <= 0) ds = 1;
    if (!LOOP[i]) {
      kap[i] = wrapA(Math.atan2(T[b].z, T[b].x) - Math.atan2(T[a].z, T[a].x)) / ds;
      KV[i] = (T[b].y - T[a].y) / ds;
    }
  }
  const smooth = (arr, w) => { const out = new Float64Array(M); for (let i = 0; i < M; i++) { let s = 0; for (let k = -w; k <= w; k++) s += arr[idx(i + k)]; out[i] = s / (2 * w + 1); } return out; };
  const bank = smooth(smooth(kap, 5), 5), kv = smooth(KV, 3);
  const Y = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < M; i++) {
    let n;
    if (LOOP[i]) { const d = P[i].clone().sub(LOOP[i].c); d.addScaledVector(LOOP[i].rt, -d.dot(LOOP[i].rt)); n = d.normalize().negate(); }
    else {
      n = Y.clone().addScaledVector(T[i], -T[i].y).normalize();
      let b = Math.max(-0.6, Math.min(0.6, bank[i] * 2.2)); const side = T[i].clone().cross(n);
      if (lay.pieces[PI[i]].type === 'cork' && i < M - 1) { const k = prog(i); b += 2 * Math.PI * k - Math.sin(2 * Math.PI * k); }   // one full roll, eased in and out
      n.multiplyScalar(Math.cos(b)).addScaledVector(side, Math.sin(b));
    }
    n.addScaledVector(T[i], -n.dot(T[i])).normalize();
    N.push(n); B.push(T[i].clone().cross(n).normalize());
  }
  // things that happen along the way: drops, loops, tunnels, rockets
  const events = [], jumps = [];
  let top = 0, bot = 0;
  const close = () => { const ft = Math.round((F[top] - F[bot]) / 10) * 10; if (ft >= 10) events.push({ type: 'drop', s: S[bot], s0: S[top], ft }); };
  for (let i = 1; i < M; i++) {
    if (F[i] > F[top] && bot === top) top = bot = i;
    else if (F[i] < F[bot]) bot = i;
    else if (F[i] > F[bot] + 5) { close(); top = bot = i; }   // 5 ft: the curve wobbles a foot or so on a flat after a drop
  }
  close();
  lay.pieces.forEach((p, i) => {
    if (LOOPS[p.type]) events.push({ type: 'loop', big: p.type === 'loop2', s: range[i][1] - 1, s0: range[i][0] + LOOPS[p.type].len * U / 2 });
    if (p.type === 'tun') events.push({ type: 'tun', s: (range[i][0] + range[i][1]) / 2, s0: range[i][0], pi: i });
    if (BOOSTS[p.type]) events.push({ type: 'boost', big: p.type === 'boost2', s: (range[i][0] + range[i][1]) / 2, s0: range[i][0] });
    if (p.type === 'cork') events.push({ type: 'cork', s: range[i][1] - 1, s0: range[i][0] });
    if (p.type === 'jump') { const len = range[i][1] - range[i][0]; events.push({ type: 'jump', s: range[i][0] + 0.75 * len, s0: range[i][0] }); jumps.push(range[i][0] + 0.28 * len); }
  });
  events.sort((a, b) => a.s - b.s);

  jumps.sort((a, b) => a - b);
  const path = { P, T, N, B, S, PI, F, kv, L, M, closed, events, range, lay, GAP, jumps };
  path.at = (s, o) => {
    o = o || { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() };
    if (closed) s = ((s % L) + L) % L;
    else if (s < 0) { o.p.copy(P[0]).addScaledVector(T[0], s); o.t.copy(T[0]); o.n.copy(N[0]); o.b.copy(B[0]); o.i = 0; o.pi = PI[0]; o.ft = F[0]; o.kv = 0; return o; }
    else if (s >= L) { o.p.copy(P[M - 1]).addScaledVector(T[M - 1], s - L); o.t.copy(T[M - 1]); o.n.copy(N[M - 1]); o.b.copy(B[M - 1]); o.i = M - 1; o.pi = PI[M - 1]; o.ft = F[M - 1]; o.kv = 0; return o; }
    let lo = 0, hi = M - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const k = (s - S[lo]) / ((S[hi] - S[lo]) || 1);
    o.p.lerpVectors(P[lo], P[hi], k); o.t.lerpVectors(T[lo], T[hi], k).normalize();
    o.n.lerpVectors(N[lo], N[hi], k).normalize(); o.b.crossVectors(o.t, o.n).normalize();
    o.i = lo; o.pi = PI[lo]; o.ft = FLAT[lo] ? F[lo] : (P[lo].y + (P[hi].y - P[lo].y) * k - BASE) / H * 10; o.kv = FLAT[lo] ? 0 : kv[lo];
    return o;
  };
  return path;
}

// ---------- the ride ----------
export const GOBBLER = { head: 3.5, mph: 20 };   // Free Build's Gobbler: a 3.5 second head start, then 20 mph along the track
export function createRide(path, park = PARKS.haunt, chase = null) {
  return {
    chase: chase ? { s: -8, head: chase.head, v: chase.mph / MPH, mph: chase.mph, gap: Infinity } : null,
    g: park.g, drag: park.drag, water: park.water || 0, roll: (park.roll ?? 0.22) * park.g / G, jumpI: 0, fell: false,
    path, lay: path.lay, s: S0, v: 0, t: 0, phase: 'run', left: false, done: false, outcome: null,
    topV: 0, maxFt: 0, evI: 0, got: [], air: 0, airCool: 0, back: false, backT: 0, refFt: 0, stall: null,
    onLift: false, onBoost: false, bodies: null, flyT: 0, flop: 0, launch: null, fx: [],
    o: path.at(0),
  };
}

export function stepRide(st) {
  const { path, lay, o } = st;
  st.fx.length = 0;
  if (st.done) return;
  if (st.phase === 'fly') return stepFly(st);
  st.t += DT;
  if (st.chase && st.phase !== 'fly') {   // the Gobbler runs the track behind the train at a steady speed; the station is safe
    const c = st.chase, safe = path.closed && st.left && st.s >= path.L - 2;
    c.s = -8 + c.v * Math.max(0, st.t - c.head);
    const gap = st.s - (NCARS - 1) * GAP - 2 - c.s;
    if (st.t > c.head && gap < c.gap) c.gap = gap;
    if (!safe) { if (gap <= 0) { c.caughtMph = Math.round(Math.abs(st.v) * MPH); st.done = true; st.outcome = 'caught'; st.v = 0; return; } }
  }
  let sy = 0, onLift = 0, onBoost = 0, onSta = false, inAir = false;
  for (let c = 0; c < NCARS; c++) {
    path.at(st.s - c * GAP, o);
    sy += o.t.y; if (path.GAP[o.i]) inAir = true;
    const ty = lay.pieces[o.pi].type;
    if (LIFTS[ty]) onLift = Math.max(onLift, LIFTS[ty]); else if (BOOSTS[ty]) onBoost = Math.max(onBoost, BOOSTS[ty]); else if (ty === 'sta') onSta = true;
  }
  let a = inAir ? 0 : -st.g * sy / NCARS;
  if (st.v !== 0 && !inAir) a -= Math.sign(st.v) * (st.roll + st.drag * st.v * st.v);
  st.v += a * DT;
  if (!st.left) { if (st.v < 6) st.v = Math.min(6, Math.max(st.v, 0) + 4 * DT); if (st.s > U + GAP * NCARS) st.left = true; }
  if (onLift && st.v < 3.5) st.v = Math.min(3.5, Math.max(st.v, 0) + onLift * DT);
  if (onBoost && st.v > -1 && st.v < onBoost) st.v = Math.min(onBoost, Math.max(st.v, 0) + (onBoost > 16 ? 34 : 22) * DT);
  st.onLift = onLift > 0; st.onBoost = onBoost > 0;
  path.at(st.s, o);
  const ft = o.ft;
  if (onLift || onBoost || !st.left) st.refFt = ft; else if (st.v > 0) st.refFt = Math.max(st.refFt, ft);
  if (path.closed && st.left && st.s >= path.L - 2) {
    const rem = path.L + S0 - st.s;
    st.v = Math.max(1.5, Math.min(st.v, Math.sqrt(2 * 10 * Math.max(rem, 0)) + 0.3));
    if (rem <= 0.03) { st.done = true; st.outcome = 'home'; st.v = 0; return; }
  }
  if (st.v < 0 && !st.back) { st.back = true; st.stall = { ft, refFt: st.refFt, type: lay.pieces[o.pi].type, s: st.s }; st.fx.push('stall'); }
  if (st.back) {
    st.backT += DT;
    if (inAir) { st.fell = true; return startFly(st, st.s); }   // rolled back onto the missing rails
    if (st.s <= S0 + 0.3 && st.v < 0) { st.done = true; st.outcome = 'stuck'; st.v = 0; return; }
    if (st.backT > 6) { st.done = true; st.outcome = 'stuck'; return; }
  }
  st.s += st.v * DT;
  if (st.v > st.topV) st.topV = st.v;
  if (ft > st.maxFt) st.maxFt = ft;
  st.airCool -= DT;
  if (!st.back) {
    while (st.evI < path.events.length && st.s >= path.events[st.evI].s) { const e = path.events[st.evI++]; st.got.push(e); st.fx.push(e); }
    path.at(st.s - GAP, o);
    if (st.air < 2 && st.airCool <= 0 && st.v * st.v * -o.kv > st.g * 1.15) { st.air++; st.airCool = 3; st.fx.push('air'); }
  }
  if (st.jumpI < path.jumps.length && st.s >= path.jumps[st.jumpI] && !st.back) { st.jumpI++; if (st.v < JUMP_V) { st.fell = true; return startFly(st, st.s); } }
  if (!path.closed && st.s >= path.L) startFly(st);
  if (st.t > 400) { st.done = true; st.outcome = 'stuck'; if (!st.stall) st.stall = { ft, refFt: st.refFt, type: 'st', s: st.s }; }
}

function startFly(st, at = st.path.L) {
  const { path, o } = st, v = Math.max(st.v, 1.2);
  st.phase = 'fly'; st.bodies = []; st.fx.push('launch');
  path.at(at, o);
  st.launch = { p: o.p.clone(), t: o.t.clone(), v };
  for (let c = 0; c < NCARS; c++) {
    path.at(at - c * GAP, o);
    st.bodies.push({ kind: 'car', i: c, p: o.p.clone().addScaledVector(o.n, 0.5), v: st.launch.t.clone().multiplyScalar(v * (1 - 0.06 * c)), r: 0.6, rest: false });
    for (let k = 0; k < 2; k++) {
      const j = c * 2 + k, side = k ? 1 : -1;
      const vel = st.launch.t.clone().multiplyScalar(v * (0.94 + 0.045 * ((j * 5) % 6))).addScaledVector(o.n, 1.4 + 0.6 * (j % 3)).addScaledVector(o.b, side * (0.5 + 0.35 * c));
      st.bodies.push({ kind: 'rider', i: j, p: o.p.clone().addScaledVector(o.n, 1.2).addScaledVector(o.b, side * 0.32), v: vel, r: 0.42, rest: false });
    }
  }
}

function stepFly(st) {
  st.flyT += DT;
  let moving = 0;
  for (const b of st.bodies) {
    if (b.rest) continue;
    moving++;
    b.v.y -= st.g * DT; if (st.water) b.v.multiplyScalar(1 - st.water * DT);
    b.p.addScaledVector(b.v, DT);
    if (b.p.y < b.r) {
      b.p.y = b.r;
      if (b.v.y < 0) {
        if (b.v.y > -1.3) {
          b.v.y = 0; const k = Math.max(0, 1 - 3.2 * DT); b.v.x *= k; b.v.z *= k;
          if (Math.hypot(b.v.x, b.v.z) < 0.4) { b.rest = true; if (b.kind === 'rider') st.fx.push({ type: 'land', b }); }
        } else { b.v.y = -b.v.y * 0.42; b.v.x *= 0.74; b.v.z *= 0.74; st.fx.push({ type: 'bounce', b }); }
      }
    }
    if (b.kind === 'rider') { b.d = Math.hypot(b.p.x - st.launch.p.x, b.p.z - st.launch.p.z) * M2FT; if (b.d > st.flop) st.flop = b.d; }
  }
  if (!moving || st.flyT > 45) { st.done = true; st.outcome = 'fly'; }
}

export function screamsFor(st) {
  const parts = [];
  for (const e of st.got) {
    if (e.type === 'drop' && e.ft >= 20) parts.push({ label: e.ft + ' ft drop', n: e.ft >= 100 ? 4 : e.ft >= 60 ? 3 : e.ft >= 40 ? 2 : 1 });
    if (e.type === 'loop') parts.push(e.big ? { label: 'Mega Loop', n: 3 } : { label: 'Loop', n: 2 });
    if (e.type === 'tun') parts.push({ label: 'Boo Tunnel', n: 1 });
    if (e.type === 'boost') parts.push(e.big ? { label: 'Mega Rocket', n: 2 } : { label: 'Rocket', n: 1 });
    if (e.type === 'cork') parts.push({ label: 'Twister', n: 2 });
    if (e.type === 'jump') parts.push({ label: 'Fire Jump', n: 2 });
  }
  for (let i = 0; i < st.air; i++) parts.push({ label: 'Tummy-flip hill', n: 1 });
  const mph = Math.round(st.topV * MPH);
  if (mph >= 30) parts.push({ label: 'Top speed ' + mph + ' mph', n: mph >= 60 ? 3 : mph >= 45 ? 2 : 1 });
  return { parts, total: Math.min(10, parts.reduce((a, p) => a + p.n, 0)) };
}

export function resultOf(st) {
  const sc = screamsFor(st);
  return {
    outcome: st.outcome, time: Math.round(st.t), topMph: Math.round(st.topV * MPH), maxFt: Math.round(st.maxFt / 5) * 5,
    screams: sc.total, parts: sc.parts, hills: st.got.filter(e => e.type === 'drop').length, loops: st.got.filter(e => e.type === 'loop').length, megas: st.got.filter(e => e.type === 'loop' && e.big).length, caughtMph: st.chase ? st.chase.caughtMph ?? null : null, gapFt: st.chase && isFinite(st.chase.gap) ? Math.max(0, Math.round(st.chase.gap * M2FT)) : null, corks: st.got.filter(e => e.type === 'cork').length, jumps: st.got.filter(e => e.type === 'jump').length, fell: st.fell,
    flopFt: Math.round(st.flop), stall: st.stall && { ft: Math.round(st.stall.ft), refFt: Math.round(st.stall.refFt), type: st.stall.type },
    cost: st.lay.cost,
  };
}

export function simulate(lay, park = PARKS[lay.park] || PARKS.haunt, chase) {
  const st = createRide(buildPath(lay), park, chase);
  let n = 0;
  while (!st.done && n++ < 80000) stepRide(st);
  return resultOf(st);
}

// ---------- jobs ----------
const BASIC = ['st', 'l', 'r'], ALL = CLASSIC, MEGA = ORDER;
export const JOBS = [
  { id: 'round', title: 'Round and Round', who: 'biscuit', say: 'Officer Biscuit here! Build me a track that goes around and comes back to the station.', pieces: BASIC,
    req: { home: 1, maxCost: 150 }, bonus: { maxCost: 70 }, tip: 'Four turns make a circle. The gold star on the ground is where the track has to end.' },
  { id: 'moon', title: 'Up to the Moon', who: 'crooner', say: 'I want to sing to the moon! Take me at least 40 ft up, then bring me home.', pieces: [...BASIC, 'lift', 'dn'],
    req: { home: 1, minFt: 40, maxCost: 400 }, bonus: { maxCost: 250 }, tip: 'A Chain Lift pulls the train up 20 ft. What goes up has to come back down before the station!' },
  { id: 'fast', title: 'Speed Demon', who: 'bolt', say: 'FASTER. My bolts need to rattle. Hit 40 mph or more!', pieces: [...BASIC, 'lift', 'dn', 'dn2'],
    req: { home: 1, minMph: 40, maxCost: 450 }, bonus: { minMph: 45 }, tip: 'Speed comes from height. The taller the drop, the faster the train.' },
  { id: 'hills', title: 'Two Hills', who: 'rummage', say: 'Up, down, up, down! Two hills please. But the chain only has 2 lifts left in it.', pieces: [...BASIC, 'lift', 'up', 'dn', 'dn2'],
    req: { home: 1, minHills: 2, maxLifts: 2, maxCost: 500 }, bonus: { maxCost: 350 }, tip: 'A Hill Up has no chain. The train has to coast over it, so it must be lower than the drop before it.' },
  { id: 'boo', title: 'Tunnel of Boo', who: 'boo', say: 'Boo! I love a good scare. Give me a ride worth 4 screams.', pieces: [...BASIC, 'lift', 'up', 'dn', 'dn2', 'tun'],
    req: { home: 1, minScreams: 4, maxCost: 600 }, bonus: { minScreams: 6 }, tip: 'Big drops, Boo Tunnels and going fast all make screams.' },
  { id: 'loop', title: 'Loop-de-Boo', who: 'clonk', say: 'CLONK WANT UPSIDE DOWN. One loop. All the way around.', pieces: [...BASIC, 'lift', 'up', 'dn', 'dn2', 'tun', 'loop'],
    req: { home: 1, minLoops: 1, maxCost: 700 }, bonus: { minLoops: 2 }, tip: 'The loop is 30 ft tall. The train needs a drop taller than that right before it.' },
  { id: 'gentle', title: 'Not Too Fast', who: 'clanky', say: 'My old bones rattle! Faster than 20 mph, but never over 30. And make it last 20 seconds.', pieces: [...BASIC, 'lift', 'up', 'dn', 'dn2', 'tun', 'loop'],
    req: { home: 1, minMph: 20, maxMph: 30, minTime: 20, maxCost: 600 }, bonus: { maxCost: 400 }, tip: 'A 20 ft drop is about 26 mph. A 40 ft drop is about 35 mph. Too slow to last? Use two small hills.' },
  { id: 'flop', title: 'FLOP!', who: 'snipper', say: 'Snip snip! Do NOT finish the track. Launch us off the end and make us fly 120 ft!', pieces: [...BASIC, 'lift', 'up', 'dn', 'dn2', 'tun', 'loop', 'boost'],
    req: { minFlop: 120, maxCost: 500 }, bonus: { minFlop: 200 }, tip: 'Go fast, then end the track on a Hill Up like a ski jump.' },
  { id: 'long', title: 'The Long Haul', who: 'jack', say: 'No rush. I want a ride that lasts 40 seconds or more, and I only have $700.', pieces: [...BASIC, 'lift', 'up', 'dn', 'dn2', 'tun', 'loop', 'boost'],
    req: { home: 1, minTime: 40, maxCost: 700 }, bonus: { minTime: 45 }, tip: 'A slow train takes longer. Little hills and long flat runs make the seconds add up.' },
  { id: 'finale', title: 'The Screamliner', who: 'bones', say: 'The big one. 80 ft tall, a loop, and 8 screams. Make them hear it in the next town.', pieces: [...BASIC, 'lift', 'up', 'dn', 'dn2', 'tun', 'loop', 'boost'],
    req: { home: 1, minFt: 80, minLoops: 1, minScreams: 8, maxCost: 900 }, bonus: { maxCost: 600 }, tip: 'Lift first, biggest drop next, then spend the speed on the loop and the tunnels.' },
  { id: 'twist', title: 'Twister', who: 'crooner', say: 'You spin me right round! Two Twisters, then take me home.', pieces: ALL,
    req: { home: 1, minCorks: 2, maxCost: 900 }, bonus: { minScreams: 10 }, tip: 'A Twister rolls the whole train over. It needs room: two squares in a straight line.' },
  { id: 'leap', title: 'Leap of Fright', who: 'rummage', say: 'See that fire? I want to JUMP it. And I want to land.', pieces: ALL,
    req: { home: 1, minJumps: 1, maxCost: 800 }, bonus: { minJumps: 2 }, tip: 'The train has to hit the Fire Jump at 22 mph or more. Too slow and everybody goes in the pit.' },
  { id: 'moonshot', title: 'Moon Shot', who: 'bolt', park: 'moon', say: 'We moved the park to the MOON. Launch us 500 ft off the end of the track!', pieces: ALL,
    req: { minFlop: 500, maxCost: 800 }, bonus: { minFlop: 1000 }, tip: 'Things fall slowly on the Moon, so a drop makes much less speed. A Rocket doesn’t care about gravity!' },
  { id: 'gobble', title: 'Gobbler Run', who: 'boo', chase: { head: 3.5, mph: 20 }, say: 'Something BIG lives under the station. It chases the train! Get us 40 ft up and home before it eats us.', pieces: ALL,
    req: { home: 1, chase: 1, minFt: 40, maxCost: 700 }, bonus: { maxCost: 300 }, tip: 'The Gobbler runs 20 mph and never slows down. A Chain Lift crawls at 8 mph. What is faster than 20?' },
  { id: 'gauntlet', title: 'Gobbler Gauntlet', who: 'bones', chase: { head: 4, mph: 25 }, say: 'It is hungrier tonight: 25 mph. I still want 8 screams. Do not let it catch my train.', pieces: ALL,
    req: { home: 1, chase: 1, minScreams: 8, maxCost: 1000 }, bonus: { minScreams: 10 }, tip: 'Every slow spot lets it catch up. A Rocket up a hill is much faster than a chain.' },
  { id: 'deep', title: 'Deep Sea Loop', who: 'snipper', park: 'sea', say: 'Welcome to MY house, the bottom of the sea. Take me through a loop down here and bring me home.', pieces: ALL,
    req: { home: 1, minLoops: 1, maxCost: 900 }, bonus: { minScreams: 8 }, tip: 'Water pushes back much harder than air. A 60 ft drop makes 42 mph up top and only 23 mph down here. The loop needs more than that.' },
  { id: 'exact', title: 'Exact Change', who: 'sprocket', say: 'BEEP. I count every dollar. Build me a ride home that costs EXACTLY $500. Not $490. Not $510.', pieces: [...BASIC, 'lift', 'up', 'dn', 'dn2', 'tun', 'loop', 'boost'],
    req: { home: 1, exactCost: 500 }, bonus: { minLoops: 1 }, tip: 'Add it up as you go. A Boo Tunnel costs $40 more than a Straight, and a Rocket costs $50 more. Swap one in to climb to the number.' },
  { id: 'trio', title: 'Triple Trouble', who: 'widget', say: 'WHEEE! All three in ONE ride: a Loop, a Twister and a Fire Jump. Then home!', pieces: ALL,
    req: { home: 1, minLoops: 1, minCorks: 1, minJumps: 1, maxCost: 700 }, bonus: { maxCost: 500 }, tip: 'Each of those is two squares long, so put some on the way out and some on the way back. Do the Fire Jump while the train is still fast.' },
  { id: 'moonloop', title: 'Loop-de-Moon', who: 'squeak', park: 'moon', say: 'No chain. No hill. I still want a loop, and I want to come home.', pieces: [...BASIC, 'loop'],
    req: { home: 1, minLoops: 1, maxCost: 300 }, bonus: { minLoops: 2 }, tip: 'Climbing is easy when gravity is weak. On the Moon the push out of the station is enough to get around a 30 ft loop!' },
  { id: 'moonjump', title: 'Crater Jump', who: 'rex', park: 'moon', say: 'RAWR! Jump the fire on the Moon. And land it!', pieces: ALL,
    req: { home: 1, minJumps: 1, maxCost: 400 }, bonus: { minJumps: 2 }, tip: 'A Fire Jump needs 22 mph. On the Moon even an 80 ft drop only makes 21 mph. What goes 35 mph anywhere?' },
  { id: 'moonwalk', title: 'Moon Walk', who: 'zip', park: 'moon', say: 'Slow and floaty, please. A ride home that lasts 45 seconds, and I have $500.', pieces: [...BASIC, 'lift', 'up', 'dn', 'dn2', 'tun', 'loop'],
    req: { home: 1, minTime: 45, maxCost: 500 }, bonus: { minTime: 50 }, tip: 'A 20 ft drop is only about 15 mph up here. Take the long way around the park and the seconds add up.' },
  { id: 'seasprint', title: 'Torpedo', who: 'pounce', park: 'sea', say: 'Fast like a fish! 30 mph, 40 ft up, and home again.', pieces: ALL,
    req: { home: 1, minMph: 30, minFt: 40, maxCost: 400 }, bonus: { minScreams: 6 }, tip: 'Down here even an 80 ft drop only makes 24 mph. A Rocket is 35 mph anywhere.' },
  { id: 'seahills', title: 'Sea Bumps', who: 'sprout', park: 'sea', say: 'Take me 60 ft up, then over two hills, then home. No Rockets, they scare the fish.', pieces: [...BASIC, 'lift', 'up', 'dn', 'dn2', 'tun'],
    req: { home: 1, minFt: 60, minHills: 2, maxCost: 500 }, bonus: { maxCost: 350 }, tip: 'Water eats speed. After a 60 ft drop, the next hill can only be 20 ft tall down here.' },
  { id: 'seawhirl', title: 'Whirlpool', who: 'pip', park: 'sea', say: 'Spin me twice and make it LOUD! Two Twisters and 9 screams.', pieces: ALL,
    req: { home: 1, minCorks: 2, minScreams: 9, maxCost: 600 }, bonus: { minScreams: 10 }, tip: 'Speed screams are hard to get in water. Twisters, Rockets and Boo Tunnels still count the same.' },
  { id: 'sky', title: 'Above the Clouds', who: 'frost', park: 'pole', say: 'Up here the sky is huge! Take me 150 ft up, higher than any other park, then bring me home.', pieces: MEGA,
    req: { home: 1, minFt: 150, maxCost: 800 }, bonus: { minFt: 200 }, tip: 'A Mega Lift climbs 50 ft in one square. A Mega Drop comes down 50 ft. The North Pole lets you go all the way up to 200 ft.' },
  { id: 'hyper', title: 'Hyper Speed', who: 'bolt', park: 'pole', say: 'Ice is slippery. Slippery is FAST. Hit 60 mph and get me home!', pieces: MEGA,
    req: { home: 1, minMph: 60, maxCost: 900 }, bonus: { minMph: 75 }, tip: 'Speed comes from height. Here a 100 ft drop makes about 55 mph, 150 ft about 66 and 200 ft about 75.' },
  { id: 'megaloop', title: 'Mega Loop', who: 'clonk', park: 'pole', say: 'CLONK WANT BIGGER LOOP. MEGA LOOP.', pieces: MEGA,
    req: { home: 1, minMega: 1, maxCost: 900 }, bonus: { minMega: 2 }, tip: 'The Mega Loop is 60 ft tall, twice the little one. Same rule: the drop right before it has to be taller than the loop.' },
  { id: 'sleigh', title: 'Sleigh Ride', who: 'jack', park: 'pole', say: 'Look at all this snow! A nice long ride around it, a whole minute or more, and I have $900.', pieces: MEGA,
    req: { home: 1, minTime: 60, maxCost: 900 }, bonus: { minTime: 65 }, tip: 'Fast rides end fast. Use the whole park: long flat runs and little 20 ft hills keep the train slow.' },
  { id: 'snowball', title: 'Snowball!', who: 'snipper', park: 'pole', say: 'Snip snip! Leave the track open and throw us 400 ft into the snow!', pieces: MEGA,
    req: { minFlop: 400, maxCost: 800 }, bonus: { minFlop: 800 }, tip: 'Go high, drop, then end on a Hill Up like a ski jump. For the bonus, something at the very top can make you faster than any drop.' },
  { id: 'northstar', title: 'The North Star', who: 'bones', park: 'pole', say: 'The biggest coaster ever built. 200 ft tall, a Mega Loop, a Twister and a Fire Jump, then home.', pieces: MEGA,
    req: { home: 1, minFt: 200, minMega: 1, minCorks: 1, minJumps: 1, maxCost: 1200 }, bonus: { maxCost: 1050 }, tip: 'Climb all the way first. Every trick after the big drop costs a little speed, so put the Mega Loop first.' },
];
// The office shows one tab of jobs per park. Inside a tab each job opens when the one before it is done; the Moon and Deep Sea tabs start after a fairground job.
export const TABS = [{ id: 'haunt', name: 'Fairground', em: '👻' }, { id: 'moon', name: 'Moon', em: '🌙' }, { id: 'sea', name: 'Deep Sea', em: '🌊' }, { id: 'pole', name: 'North Pole', em: '❄️' }];
const TAB_GATE = { moon: 'leap', sea: 'gauntlet', pole: 'finale' };
export const jobTab = job => job.park || 'haunt';
export const tabJobs = tab => JOBS.filter(j => jobTab(j) === tab);
// the id of the job that has to be done before this one opens, or null
export function jobNeeds(job) { const list = tabJobs(jobTab(job)), i = list.indexOf(job); return i > 0 ? list[i - 1].id : TAB_GATE[jobTab(job)] || null; }

// One line per rule. ok is true, false, or null when only a ride can tell.
export function checkRules(rules, lay, res) {
  const out = [], R = res, add = (label, ok, now) => out.push({ label, ok, now });
  if (rules.home) add('Comes back to the station', R ? R.outcome === 'home' : lay.closed ? null : false, lay.closed ? '' : 'not joined up yet');
  if (rules.chase) add('Stays ahead of the Gobbler', R ? R.outcome !== 'caught' : null, R ? (R.outcome === 'caught' ? 'gobbled!' : R.gapFt != null ? 'closest: ' + R.gapFt + ' ft' : '') : '');
  if (rules.minFlop) add('Riders fly ' + rules.minFlop + ' ft or more', R ? R.outcome === 'fly' && R.flopFt >= rules.minFlop : lay.closed ? false : null, R && R.outcome === 'fly' ? R.flopFt + ' ft' : '');
  if (rules.minFt) add('Goes ' + rules.minFt + ' ft up or higher', R ? R.maxFt >= rules.minFt : lay.maxLv * 10 >= rules.minFt ? null : false, R ? R.maxFt + ' ft' : 'track reaches ' + lay.maxLv * 10 + ' ft');
  if (rules.minMph && rules.maxMph) add('Top speed from ' + rules.minMph + ' to ' + rules.maxMph + ' mph', R ? R.topMph >= rules.minMph && R.topMph <= rules.maxMph : null, R ? R.topMph + ' mph' : '');
  else if (rules.minMph) add('Top speed ' + rules.minMph + ' mph or more', R ? R.topMph >= rules.minMph : null, R ? R.topMph + ' mph' : '');
  if (rules.minTime) add('Lasts ' + rules.minTime + ' seconds or more', R ? R.outcome === 'home' && R.time >= rules.minTime : null, R ? R.time + ' s' : '');
  if (rules.minHills) add(rules.minHills + ' hills or more', R ? R.hills >= rules.minHills : null, R ? String(R.hills) : '');
  if (rules.minLoops) add(rules.minLoops === 1 ? 'Goes around a loop' : rules.minLoops + ' loops', R ? R.loops >= rules.minLoops : (lay.count.loop || 0) + (lay.count.loop2 || 0) >= rules.minLoops ? null : false, R ? String(R.loops) : '');
  if (rules.minMega) add(rules.minMega === 1 ? 'Goes around a Mega Loop' : rules.minMega + ' Mega Loops', R ? R.megas >= rules.minMega : (lay.count.loop2 || 0) >= rules.minMega ? null : false, R ? String(R.megas) : '');
  if (rules.minCorks) add(rules.minCorks === 1 ? 'Spins through a Twister' : rules.minCorks + ' Twisters', R ? R.corks >= rules.minCorks : (lay.count.cork || 0) >= rules.minCorks ? null : false, R ? String(R.corks) : '');
  if (rules.minJumps) add(rules.minJumps === 1 ? 'Clears a Fire Jump' : 'Clears ' + rules.minJumps + ' Fire Jumps', R ? R.jumps >= rules.minJumps : (lay.count.jump || 0) >= rules.minJumps ? null : false, R ? String(R.jumps) : '');
  if (rules.minScreams) add(rules.minScreams + ' screams or more', R ? R.screams >= rules.minScreams : null, R ? String(R.screams) : '');
  if (rules.maxLifts) add('Only ' + rules.maxLifts + ' Chain Lifts', (lay.count.lift || 0) <= rules.maxLifts, (lay.count.lift || 0) + ' used');
  if (rules.maxCost) add('Costs $' + rules.maxCost + ' or less', lay.cost <= rules.maxCost, '$' + lay.cost);
  if (rules.exactCost) add('Costs exactly $' + rules.exactCost, lay.cost === rules.exactCost, '$' + lay.cost);
  return out;
}
export const allOk = list => list.every(x => x.ok === true);

export const RIDERS = [
  { id: 'biscuit', name: 'Biscuit', stars: 0 }, { id: 'crooner', name: 'Crooner', stars: 0 }, { id: 'bolt', name: 'Bolt', stars: 0 },
  { id: 'boo', name: 'Boo', stars: 3 }, { id: 'rummage', name: 'Rummage', stars: 6 }, { id: 'clonk', name: 'Clonk', stars: 9 },
  { id: 'clanky', name: 'Clanky', stars: 13 }, { id: 'snipper', name: 'Snipper', stars: 17 }, { id: 'jack', name: 'Jack', stars: 22 },
  { id: 'bones', name: 'Boss Bones', stars: 30 },
  { id: 'squeak', name: 'Squeak', stars: 33 }, { id: 'pounce', name: 'Pounce', stars: 35 }, { id: 'sprout', name: 'Sprout', stars: 38 },
  { id: 'zip', name: 'Zip', stars: 41 }, { id: 'rex', name: 'Rex', stars: 44 }, { id: 'pip', name: 'Pip', stars: 47 },
  { id: 'mitts', name: 'Mitts', stars: 50 }, { id: 'moxie', name: 'Moxie', stars: 53 }, { id: 'gizmo', name: 'Gizmo', stars: 56 },
  { id: 'sprocket', name: 'Sprocket', stars: 60 }, { id: 'widget', name: 'Widget', stars: 64 }, { id: 'frost', name: 'Frost', stars: 68 },
];
// What the train looks like. Looks and sound only: every train rides the same.
export const TRAINS = [{ id: 'coaster', name: 'Coaster', em: '🎢' }, { id: 'steam', name: 'Steam Engine', em: '🚂' }, { id: 'xmas', name: 'North Star Express', em: '🎄' }];
export const PAINTS = [
  { id: 'slime', name: 'Slime', stars: 0, c: 0x35d46a }, { id: 'grape', name: 'Grape', stars: 2, c: 0x8a4dff }, { id: 'pumpkin', name: 'Pumpkin', stars: 5, c: 0xff7a1a },
  { id: 'ice', name: 'Ice', stars: 10, c: 0x4fd6ff }, { id: 'cherry', name: 'Cherry', stars: 15, c: 0xe8314a }, { id: 'gold', name: 'Gold', stars: 24, c: 0xffc93a },
];

export const parseSeq = str => str.trim().split(/\s+/).flatMap(tok => { const m = tok.match(/^(\w+?)(?:x(\d+))?$/); return Array(m[2] ? +m[2] : 1).fill(m[1]); });

// A coaster as a short code a friend can type: one letter per piece, a number after it for repeats, M in front for the Moon.
const LET = { st: 'S', l: 'L', r: 'R', lift: 'C', up: 'U', dn: 'D', dn2: 'B', loop: 'O', tun: 'T', boost: 'K', cork: 'W', jump: 'J', lift5: 'E', dn5: 'P', loop2: 'G', boost2: 'X' };
const PARK_LET = { moon: 'M', sea: 'A', pole: 'N' };
export function encodeTrack(seq, park) {
  let out = PARK_LET[park] ? PARK_LET[park] + '-' : '';
  for (let i = 0; i < seq.length;) { let n = 1; while (seq[i + n] === seq[i]) n++; out += LET[seq[i]] + (n > 1 ? n : ''); i += n; }
  return out;
}
export function decodeTrack(code) {
  const c = String(code).toUpperCase().replace(/[^A-Z0-9]/g, ''), seq = [], back = Object.fromEntries(Object.entries(LET).map(([k, v]) => [v, k]));
  const park = Object.keys(PARK_LET).find(k => c[0] === PARK_LET[k]) || 'haunt';
  for (const m of c.slice(park === 'haunt' ? 0 : 1).matchAll(/([A-Z])(\d*)/g)) { if (!back[m[1]]) return null; for (let i = 0; i < Math.min(+m[2] || 1, 60); i++) seq.push(back[m[1]]); }
  const was = gridPark, fit = layout(seq, park).seq;
  useGrid(was);
  return fit.length ? { seq: fit, park, dropped: fit.length < seq.length } : null;
}
