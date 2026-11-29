// Two-phase (Kociemba) Rubik's cube solver, written for the make.fun
// rubiks-cube-solver-01-run-20261129 bounty. Node stdlib only, fully
// deterministic: the search budget is counted in search nodes, never in
// wall-clock time, so two runs on the same set write identical bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACE = 'URFDLB';
const FACE_OF = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5];
// Quarter-turn cubie tables. A move sends position i the cubie that used to
// sit at perm[i]; orientation grows by delta[i].
const CP_PERM = [
  [3, 0, 1, 2, 4, 5, 6, 7], // U
  [4, 1, 2, 0, 7, 5, 6, 3], // R
  [1, 5, 2, 3, 0, 4, 6, 7], // F
  [0, 1, 2, 3, 5, 6, 7, 4], // D
  [0, 2, 6, 3, 4, 1, 5, 7], // L
  [0, 1, 3, 7, 4, 5, 2, 6], // B
];
const CO_DELTA = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const EP_PERM = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11],
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11],
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11],
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
];
const EO_DELTA = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];
// Facelet indices of each cubie position, Kociemba order (U,R,F,D,L,B faces).
const CORNER_FACELETS = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const CORNER_COLORS = [
  [0, 1, 2], [0, 2, 4], [0, 4, 5], [0, 5, 1],
  [3, 2, 1], [3, 4, 2], [3, 5, 4], [3, 1, 5],
];
const EDGE_FACELETS = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const EDGE_COLORS = [
  [0, 1], [0, 2], [0, 4], [0, 5], [3, 1], [3, 2],
  [3, 4], [3, 5], [2, 1], [2, 4], [5, 4], [5, 1],
];
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const BINOM = [];
for (let n = 0; n <= 12; n++) {
  BINOM.push(new Array(13).fill(0));
  BINOM[n][0] = 1;
  for (let k = 1; k <= n; k++) BINOM[n][k] = BINOM[n - 1][k - 1] + BINOM[n - 1][k];
}
const ALL_MOVES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
// Phase 2 keeps the UD slice intact: U and D any power, the rest half turns.
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16];
const NODE_CAP = 3000000;
const ROTATED_AXIS_NODE_CAP = 1200000;
function nodeBudgetForAxis(axis) {
  return axis === 0 ? NODE_CAP : ROTATED_AXIS_NODE_CAP;
}

function permRank(p, n) {
  let r = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    r += c * FACT[n - 1 - i];
  }
  return r;
}
function permUnrank(r, n, out) {
  let used = 0;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    let idx = (r / f) | 0;
    r -= idx * f;
    let v = -1;
    for (let k = 0; k < n; k++) {
      if (!(used & (1 << k))) {
        if (idx === 0) { v = k; break; }
        idx--;
      }
    }
    out[i] = v;
    used |= 1 << v;
  }
}
function twistEncode(co) {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + co[i];
  return t;
}
function twistDecode(t, co) {
  let sum = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; sum += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (sum % 3)) % 3;
}
function flipEncode(eo) {
  let f = 0;
  for (let i = 0; i < 11; i++) f = (f << 1) | eo[i];
  return f;
}
function flipDecode(f, eo) {
  let sum = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = f & 1; sum += eo[i]; f >>= 1; }
  eo[11] = sum & 1;
}
function sliceEncode(ep) {
  let rank = 0;
  let k = 1;
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) { rank += BINOM[i][k]; k++; }
  return 494 - rank;
}
function sliceDecode(s, ep) {
  let rem = 494 - s;
  const pos = [0, 0, 0, 0];
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (BINOM[p + 1][k] <= rem) p++;
    pos[k - 1] = p;
    rem -= BINOM[p][k];
  }
  let si = 8;
  let oi = 0;
  for (let i = 0; i < 12; i++) {
    ep[i] = (i === pos[0] || i === pos[1] || i === pos[2] || i === pos[3]) ? si++ : oi++;
  }
}

// Move tables, indexed [coord * 18 + move]; move = face * 3 + power.
const twistMove = new Uint16Array(2187 * 18);
const flipMove = new Uint16Array(2048 * 18);
const sliceMove = new Uint16Array(495 * 18);
const cornerPermMove = new Uint16Array(40320 * 18);
const edgePermMove = new Uint16Array(40320 * 18);
const slicePermMove = new Uint16Array(24 * 18);
// Edge permutation of each of the 18 moves, as source indices.
const epPerm18 = new Uint8Array(18 * 12);

const POP = new Uint8Array(256);
for (let i = 1; i < 256; i++) POP[i] = POP[i >> 1] + (i & 1);
function rank8(p) {
  let mask = 0xff;
  let r = 0;
  for (let i = 0; i < 8; i++) {
    const v = p[i];
    r += POP[mask & ((1 << v) - 1)] * FACT[7 - i];
    mask &= ~(1 << v);
  }
  return r;
}
const perms8 = new Uint8Array(40320 * 8);
function buildMoveTables() {
  const tmp = new Array(8);
  for (let c = 0; c < 40320; c++) {
    permUnrank(c, 8, tmp);
    for (let i = 0; i < 8; i++) perms8[c * 8 + i] = tmp[i];
  }
  const co = new Array(8);
  const co2 = new Array(8);
  const eo = new Array(12);
  const eo2 = new Array(12);
  const ep = new Array(12);
  const ep2 = new Array(12);
  const cp = new Array(8);
  const cp2 = new Array(8);
  const sub = new Array(8);
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    const times = (m % 3) + 1;
    const cpp = CP_PERM[face];
    const cod = CO_DELTA[face];
    const epp = EP_PERM[face];
    const eod = EO_DELTA[face];
    for (let i = 0; i < 12; i++) ep[i] = i;
    for (let q = 0; q < times; q++) {
      for (let i = 0; i < 12; i++) ep2[i] = ep[epp[i]];
      for (let i = 0; i < 12; i++) ep[i] = ep2[i];
    }
    for (let i = 0; i < 12; i++) epPerm18[m * 12 + i] = ep[i];
    for (let t = 0; t < 2187; t++) {
      twistDecode(t, co);
      for (let q = 0; q < times; q++) {
        for (let i = 0; i < 8; i++) co2[i] = (co[cpp[i]] + cod[i]) % 3;
        for (let i = 0; i < 8; i++) co[i] = co2[i];
      }
      twistMove[t * 18 + m] = twistEncode(co);
    }
    for (let f = 0; f < 2048; f++) {
      flipDecode(f, eo);
      for (let q = 0; q < times; q++) {
        for (let i = 0; i < 12; i++) eo2[i] = eo[epp[i]] ^ eod[i];
        for (let i = 0; i < 12; i++) eo[i] = eo2[i];
      }
      flipMove[f * 18 + m] = flipEncode(eo);
    }
    for (let s = 0; s < 495; s++) {
      sliceDecode(s, ep);
      for (let q = 0; q < times; q++) {
        for (let i = 0; i < 12; i++) ep2[i] = ep[epp[i]];
        for (let i = 0; i < 12; i++) ep[i] = ep2[i];
      }
      sliceMove[s * 18 + m] = sliceEncode(ep);
    }
    for (let c = 0; c < 40320; c++) {
      const off = c * 8;
      for (let i = 0; i < 8; i++) cp[i] = perms8[off + i];
      for (let q = 0; q < times; q++) {
        for (let i = 0; i < 8; i++) cp2[i] = cp[cpp[i]];
        for (let i = 0; i < 8; i++) cp[i] = cp2[i];
      }
      cornerPermMove[c * 18 + m] = rank8(cp);
    }
    if (P2_MOVES.includes(m)) {
      for (let e = 0; e < 40320; e++) {
        const off = e * 8;
        for (let i = 0; i < 8; i++) ep[i] = perms8[off + i];
        for (let i = 8; i < 12; i++) ep[i] = i;
        for (let q = 0; q < times; q++) {
          for (let i = 0; i < 12; i++) ep2[i] = ep[epp[i]];
          for (let i = 0; i < 12; i++) ep[i] = ep2[i];
        }
        edgePermMove[e * 18 + m] = rank8(ep);
      }
      for (let s = 0; s < 24; s++) {
        permUnrank(s, 4, sub);
        for (let i = 0; i < 8; i++) ep[i] = i;
        for (let i = 0; i < 4; i++) ep[8 + i] = 8 + sub[i];
        for (let q = 0; q < times; q++) {
          for (let i = 0; i < 12; i++) ep2[i] = ep[epp[i]];
          for (let i = 0; i < 12; i++) ep[i] = ep2[i];
        }
        for (let i = 0; i < 4; i++) sub[i] = ep[8 + i] - 8;
        slicePermMove[s * 18 + m] = permRank(sub, 4);
      }
    }
  }
}

function buildPrune(sizeA, moveA, sizeB, moveB, moves) {
  const size = sizeA * sizeB;
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  dist[0] = 0;
  queue[0] = 0;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const idx = queue[head++];
    const d = dist[idx] + 1;
    const a = (idx / sizeB) | 0;
    const b = idx - a * sizeB;
    const aBase = a * 18;
    const bBase = b * 18;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const nidx = moveA[aBase + m] * sizeB + moveB[bBase + m];
      if (dist[nidx] === 255) {
        dist[nidx] = d;
        queue[tail++] = nidx;
      }
    }
  }
  return dist;
}

let pruneSliceTwist;
let pruneSliceFlip;
let pruneTwistFlip;
let pruneCornerSlice;
let pruneEdgeSlice;
// Backward BFS table for phase 2: every phase-2 state within BACK_DEPTH
// moves of solved, packed as (cornerPerm * 40320 + edgePerm) * 24 +
// slicePerm in a sorted Float64Array, with its distance and one move that
// steps closer to solved. Phase-2 search then only walks forward until
// the remaining depth fits this table.
const BACK_DEPTH = 7;
const P2_INV = [2, 1, 0, 5, 4, 3, 6, 7, 8, 9];
let p2Keys;
let p2Dist;
let p2Move;
function p2Lookup(cp, ep, sp) {
  const key = (cp * 40320 + ep) * 24 + sp;
  let lo = 0;
  let hi = p2Keys.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = p2Keys[mid];
    if (v === key) return mid;
    if (v < key) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}
function buildPhase2Backward() {
  const encoded = [0];
  let seen = new Float64Array([0]);
  let frontier = new Float64Array([0]);
  for (let d = 0; d < BACK_DEPTH; d++) {
    const cand = new Float64Array(frontier.length * P2_MOVES.length);
    let ci = 0;
    for (let i = 0; i < frontier.length; i++) {
      const key = frontier[i];
      const sp = key % 24;
      const tmp = (key - sp) / 24;
      const ep = tmp % 40320;
      const cp = (tmp - ep) / 40320;
      for (let j = 0; j < P2_MOVES.length; j++) {
        const m = P2_MOVES[j];
        const nkey = (cornerPermMove[cp * 18 + m] * 40320 + edgePermMove[ep * 18 + m]) * 24 + slicePermMove[sp * 18 + m];
        cand[ci++] = nkey * 16 + P2_INV[j];
      }
    }
    cand.sort();
    const next = [];
    let prevKey = -1;
    let sp = 0;
    for (let i = 0; i < cand.length; i++) {
      const enc = cand[i];
      const key = Math.floor(enc / 16);
      if (key === prevKey) continue;
      prevKey = key;
      while (sp < seen.length && seen[sp] < key) sp++;
      if (sp < seen.length && seen[sp] === key) continue;
      next.push(enc);
    }
    frontier = new Float64Array(next.length);
    for (let i = 0; i < next.length; i++) {
      const enc = next[i];
      const key = Math.floor(enc / 16);
      frontier[i] = key;
      encoded.push(key * 256 + (d + 1) * 16 + (enc % 16));
    }
    const merged = new Float64Array(seen.length + frontier.length);
    let a = 0;
    let b = 0;
    let k = 0;
    while (a < seen.length && b < frontier.length) merged[k++] = seen[a] < frontier[b] ? seen[a++] : frontier[b++];
    while (a < seen.length) merged[k++] = seen[a++];
    while (b < frontier.length) merged[k++] = frontier[b++];
    seen = merged;
    if (frontier.length === 0) break;
  }
  const all = Float64Array.from(encoded);
  all.sort();
  p2Keys = new Float64Array(all.length);
  p2Dist = new Uint8Array(all.length);
  p2Move = new Uint8Array(all.length);
  for (let i = 0; i < all.length; i++) {
    const enc = all[i];
    p2Move[i] = enc % 16;
    p2Dist[i] = Math.floor(enc / 16) % 16;
    p2Keys[i] = Math.floor(enc / 256);
  }
}
function buildTables() {
  buildMoveTables();
  pruneSliceTwist = buildPrune(495, sliceMove, 2187, twistMove, ALL_MOVES);
  pruneSliceFlip = buildPrune(495, sliceMove, 2048, flipMove, ALL_MOVES);
  pruneTwistFlip = buildPrune(2187, twistMove, 2048, flipMove, ALL_MOVES);
  pruneCornerSlice = buildPrune(40320, cornerPermMove, 24, slicePermMove, P2_MOVES);
  pruneEdgeSlice = buildPrune(40320, edgePermMove, 24, slicePermMove, P2_MOVES);
  buildPhase2Backward();
}

const cornerByKey = new Map();
for (let j = 0; j < 8; j++) cornerByKey.set([...CORNER_COLORS[j]].sort((a, b) => a - b).join(','), j);
const edgeByKey = new Map();
for (let j = 0; j < 12; j++) edgeByKey.set([...EDGE_COLORS[j]].sort((a, b) => a - b).join(','), j);

function parseCube(text) {
  const s = text.trim();
  const centers = [4, 13, 22, 31, 40, 49];
  const colorMap = {};
  for (let f = 0; f < 6; f++) colorMap[s[centers[f]]] = f;
  const col = new Array(54);
  for (let i = 0; i < 54; i++) col[i] = colorMap[s[i]];
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    const fl = CORNER_FACELETS[i];
    const cols = [col[fl[0]], col[fl[1]], col[fl[2]]];
    const j = cornerByKey.get([...cols].sort((a, b) => a - b).join(','));
    cp[i] = j;
    co[i] = cols.indexOf(CORNER_COLORS[j][0]);
  }
  for (let i = 0; i < 12; i++) {
    const fl = EDGE_FACELETS[i];
    const cols = [col[fl[0]], col[fl[1]]];
    const j = edgeByKey.get([...cols].sort((a, b) => a - b).join(','));
    ep[i] = j;
    eo[i] = cols[0] === EDGE_COLORS[j][0] ? 0 : 1;
  }
  return { cp, co, ep, eo };
}

function simplify(moves) {
  const st = [];
  for (const m of moves) {
    const f = (m / 3) | 0;
    if (st.length && ((st[st.length - 1] / 3) | 0) === f) {
      const prev = st.pop();
      const q = ((prev % 3) + 1 + (m % 3) + 1) % 4;
      if (q !== 0) st.push(f * 3 + (q - 1));
    } else {
      st.push(m);
    }
  }
  return st;
}

function solveCube(start, initBest = 22, nodeCap = NODE_CAP, allowDepth12 = true) {
  const tw0 = twistEncode(start.co);
  const fl0 = flipEncode(start.eo);
  const sl0 = sliceEncode(start.ep);
  const h1 = Math.max(pruneSliceTwist[sl0 * 2187 + tw0], pruneSliceFlip[sl0 * 2048 + fl0], pruneTwistFlip[tw0 * 2048 + fl0]);
  let nodes = 0;
  let cap = nodeCap;
  let aborted = false;
  // The incumbent bound starts at initBest (22 for the first axis):
  // phase-2 searches are only run for endpoints that could finish under
  // it, which keeps every phase-2 search shallow. The bound tightens as
  // better solutions land, and relaxes to 24 only if nothing fits.
  let best = initBest;
  let endpointCap = Infinity;
  let endpointAborted = false;
  let bestMoves = null;
  let seedEndpoint = null;
  let seedScore = 100;
  const phase1Moves = [];
  const phase2Moves = [];
  const cp0 = permRank(start.cp, 8);

  // Meet-in-the-middle phase 2: walk forward until the remaining depth
  // fits the backward table, then finish with exact table moves.
  function phase2DFS(cp, ep, sp, rem, prevFace, prevPrevFace) {
    if (cp === 0 && ep === 0 && sp === 0) return true;
    if (rem === 0) return false;
    const h = Math.max(pruneCornerSlice[cp * 24 + sp], pruneEdgeSlice[ep * 24 + sp]);
    if (h > rem) return false;
    if (rem <= BACK_DEPTH) {
      const idx = p2Lookup(cp, ep, sp);
      if (idx < 0 || p2Dist[idx] > rem) return false;
      let c = cp;
      let e = ep;
      let s = sp;
      while (c !== 0 || e !== 0 || s !== 0) {
        const m = P2_MOVES[p2Move[p2Lookup(c, e, s)]];
        phase2Moves.push(m);
        c = cornerPermMove[c * 18 + m];
        e = edgePermMove[e * 18 + m];
        s = slicePermMove[s * 18 + m];
      }
      return true;
    }
    nodes++;
    if (nodes > cap) { aborted = true; return false; }
    if (nodes > endpointCap) { endpointAborted = true; return false; }
    for (let i = 0; i < P2_MOVES.length; i++) {
      const m = P2_MOVES[i];
      const face = FACE_OF[m];
      if (face === prevFace) continue;
      // Opposite faces commute: keep one canonical order per axis.
      if (face % 3 === prevFace % 3 && face < prevFace) continue;
      if (face === prevPrevFace && face % 3 === prevFace % 3) continue;
      const ncp = cornerPermMove[cp * 18 + m];
      const nep = edgePermMove[ep * 18 + m];
      const nsp = slicePermMove[sp * 18 + m];
      const nh = Math.max(pruneCornerSlice[ncp * 24 + nsp], pruneEdgeSlice[nep * 24 + nsp]);
      if (nh > rem - 1) continue;
      phase2Moves.push(m);
      if (phase2DFS(ncp, nep, nsp, rem - 1, face, prevFace)) return true;
      phase2Moves.pop();
      if (aborted || endpointAborted) return false;
    }
    return false;
  }

  // Phase-2 coordinates and heuristic for the endpoint phase1Moves reaches.
  // The edge permutation is rebuilt from the move list here, at endpoints
  // only, instead of being maintained at every phase-1 node.
  function endpointInfo(cpC) {
    const ep = start.ep.slice();
    const tmp = new Array(12);
    for (const m of phase1Moves) {
      const base = m * 12;
      for (let i = 0; i < 12; i++) tmp[i] = ep[epPerm18[base + i]];
      for (let i = 0; i < 12; i++) ep[i] = tmp[i];
    }
    const epC = permRank(ep, 8);
    let spC = 0;
    for (let i = 8; i < 12; i++) {
      let c = 0;
      for (let j = i + 1; j < 12; j++) if (ep[j] < ep[i]) c++;
      spC += c * FACT[11 - i];
    }
    const h2 = Math.max(pruneCornerSlice[cpC * 24 + spC], pruneEdgeSlice[epC * 24 + spC]);
    return { cpC, epC, spC, h2 };
  }

  // Iterative-deepening phase 2 for one endpoint, depths h2..maxDepth.
  // Each endpoint gets its own node budget: an endpoint whose phase-2
  // optimum sits far above its heuristic is abandoned instead of eating
  // the whole cube budget proving it.
  function solvePhase2(info, maxDepth, budget = 200000) {
    endpointCap = nodes + budget;
    endpointAborted = false;
    for (let d = info.h2; d <= maxDepth; d++) {
      phase2Moves.length = 0;
      if (phase2DFS(info.cpC, info.epC, info.spC, d, -1, -1)) return true;
      if (aborted || endpointAborted) return false;
    }
    return false;
  }

  function onEndpoint(cpC) {
    const info = endpointInfo(cpC);
    const score = phase1Moves.length + info.h2;
    if (score < seedScore) {
      seedScore = score;
      seedEndpoint = { moves: phase1Moves.slice(), info };
    }
    if (score >= best) return;
    if (solvePhase2(info, best - phase1Moves.length - 1)) {
      const combined = simplify(phase1Moves.concat(phase2Moves));
      if (combined.length < best) {
        best = combined.length;
        bestMoves = combined;
      }
    }
  }

  function phase1DFS(tw, fl, sl, cpC, rem, prevFace, prevPrevFace) {
    if (tw === 0 && fl === 0 && sl === 0) {
      onEndpoint(cpC);
      return;
    }
    if (rem === 0) return;
    let h = pruneSliceTwist[sl * 2187 + tw];
    const hf = pruneSliceFlip[sl * 2048 + fl];
    if (hf > h) h = hf;
    const ht = pruneTwistFlip[tw * 2048 + fl];
    if (ht > h) h = ht;
    if (h > rem) return;
    nodes++;
    if (nodes > cap) { aborted = true; return; }
    for (let m = 0; m < 18; m++) {
      const face = FACE_OF[m];
      if (face === prevFace) continue;
      if (face % 3 === prevFace % 3 && face < prevFace) continue;
      if (face === prevPrevFace && face % 3 === prevFace % 3) continue;
      phase1Moves.push(m);
      phase1DFS(twistMove[tw * 18 + m], flipMove[fl * 18 + m], sliceMove[sl * 18 + m], cornerPermMove[cpC * 18 + m], rem - 1, face, prevFace);
      phase1Moves.pop();
      if (aborted) return;
    }
  }

  for (let d1 = h1; d1 <= 11 && d1 < best && !aborted; d1++) {
    phase1Moves.length = 0;
    phase1DFS(tw0, fl0, sl0, cp0, d1, -1, -1);
    if (best <= 18) break;
  }
  // Depth 12 costs an order of magnitude more phase-1 nodes; spend it
  // only when the incumbent is still weak.
  if (allowDepth12 && best >= 20 && !aborted) {
    phase1Moves.length = 0;
    phase1DFS(tw0, fl0, sl0, cp0, 12, -1, -1);
  }
  if (!bestMoves && initBest >= 22) {
    best = 24;
    nodes = 0;
    aborted = false;
    for (let d1 = h1; d1 <= 12 && d1 < best && !aborted; d1++) {
      phase1Moves.length = 0;
      phase1DFS(tw0, fl0, sl0, cp0, d1, -1, -1);
    }
  }

  if (!bestMoves && initBest >= 22) {
    // Deterministic fallback with the node cap lifted: finish the best
    // endpoint seen exactly. Phase 2 never needs more than 18 moves, so an
    // answer always exists on this path. Later axes skip this: they only
    // run to beat an incumbent, never to produce the first answer.
    nodes = 0;
    cap = Infinity;
    aborted = false;
    if (seedEndpoint) {
      phase1Moves.length = 0;
      for (const m of seedEndpoint.moves) phase1Moves.push(m);
      if (solvePhase2(seedEndpoint.info, 18, Infinity)) {
        bestMoves = simplify(phase1Moves.concat(phase2Moves));
      }
    }
  }
  return bestMoves;
}

function moveText(m) {
  const p = m % 3;
  return FACE[(m / 3) | 0] + (p === 0 ? '' : p === 1 ? '2' : "'");
}

// Whole-cube rotations, used to run the same two-phase search on the RL
// and FB subgroup axes: rotate the facelet string, solve, then map the
// moves back. Facelet geometry: each facelet's cubie coordinate and
// outward normal in the Kociemba net layout.
const FACELET_POS = [];
const FACELET_NORM = [];
{
  const defs = [
    { base: 0, norm: [0, 1, 0], pos: (r, c) => [c - 1, 1, r - 1] },
    { base: 9, norm: [1, 0, 0], pos: (r, c) => [1, 1 - r, 1 - c] },
    { base: 18, norm: [0, 0, 1], pos: (r, c) => [c - 1, 1 - r, 1] },
    { base: 27, norm: [0, -1, 0], pos: (r, c) => [c - 1, -1, 1 - r] },
    { base: 36, norm: [-1, 0, 0], pos: (r, c) => [-1, 1 - r, c - 1] },
    { base: 45, norm: [0, 0, -1], pos: (r, c) => [1 - c, 1 - r, -1] },
  ];
  for (const d of defs) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        FACELET_POS[d.base + r * 3 + c] = d.pos(r, c);
        FACELET_NORM[d.base + r * 3 + c] = d.norm;
      }
    }
  }
}
const FACE_NORMALS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
function buildRotation(rot) {
  const indexByKey = new Map();
  for (let i = 0; i < 54; i++) {
    indexByKey.set(FACELET_POS[i].join(',') + '|' + FACELET_NORM[i].join(','), i);
  }
  const faceByNormal = new Map();
  for (let f = 0; f < 6; f++) faceByNormal.set(FACE_NORMALS[f].join(','), f);
  const faceletPerm = new Array(54);
  for (let i = 0; i < 54; i++) {
    const p = rot(FACELET_POS[i]);
    const n = rot(FACELET_NORM[i]);
    faceletPerm[i] = indexByKey.get(p.join(',') + '|' + n.join(','));
  }
  const rename = new Array(6);
  const faceBack = new Array(6);
  for (let f = 0; f < 6; f++) {
    rename[f] = faceByNormal.get(rot(FACE_NORMALS[f]).join(','));
    faceBack[rename[f]] = f;
  }
  return { faceletPerm, rename, faceBack };
}
const ROTATIONS = [
  null,
  buildRotation(([x, y, z]) => [y, -x, z]),
  buildRotation(([x, y, z]) => [x, z, -y]),
];
function rotateString(text, rot) {
  const s = text.trim();
  const out = new Array(54);
  for (let i = 0; i < 54; i++) {
    out[rot.faceletPerm[i]] = FACE[rot.rename[FACE.indexOf(s[i])]];
  }
  return out.join('');
}
function solveAll(text) {
  let bestMoves = null;
  let bestLen = 100;
  for (let axis = 0; axis < ROTATIONS.length; axis++) {
    if (bestLen <= 18) break;
    const rot = ROTATIONS[axis];
    const s2 = rot ? rotateString(text, rot) : text;
    const moves = solveCube(parseCube(s2), Math.min(22, bestLen), nodeBudgetForAxis(axis), true);
    if (!moves) continue;
    const mapped = rot ? moves.map((m) => rot.faceBack[(m / 3) | 0] * 3 + (m % 3)) : moves;
    const simp = simplify(mapped);
    if (simp.length < bestLen) {
      bestLen = simp.length;
      bestMoves = simp;
    }
  }
  return bestMoves;
}

buildTables();
const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(inputDir).sort()) {
  const moves = solveAll(readFileSync(join(inputDir, id, 'cube.txt'), 'utf8'));
  mkdirSync(join(outputDir, id), { recursive: true });
  writeFileSync(join(outputDir, id, 'solution.txt'), moves.map(moveText).join(' ') + '\n');
}
