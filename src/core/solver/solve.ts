import type { Floor } from '../model/types';
import type { Pt } from '../geometry/vec';

export interface SolveOptions {
  /** uzly, které se nesmějí pohnout (např. druhý konec měřené zdi) */
  lock?: ReadonlySet<string>;
  maxIter?: number;
  /** Stav, ze kterého se berou „původní“ úhly a směry zdí (před předběžným posunem). Výchozí: `floor`. */
  reference?: Floor;
}

export interface SolveResult {
  positions: Map<string, Pt>;
  /** největší zbytková odchylka měřených kót v mm (nesoulad, který nešlo rozpustit) */
  maxDimError: number;
  iterations: number;
}

type Res = (x: Float64Array) => number;

const W_DIM = 3000;  // změřená kóta – téměř tvrdá vazba
const W_SHAPE = 1000; // zachování pravých úhlů / přímek / vodorovných a svislých zdí
const W_ANGLE = 4;   // zachování ostatních úhlů
const W_DIR = 40;     // ostatní směry zdí
const W_ANCHOR = 0.01; // co nejmenší posun nezměřeného
const W_LOCK = 1e4;
const ORTHO_TOL = Math.cos((87 * Math.PI) / 180);

/**
 * Dorovná skicu podle změřených kót (`wallLength`, status measured): nejmenší čtverce (Levenberg–Marquardt)
 * nad souřadnicemi uzlů. Změřené zůstává, nezměřené se přizpůsobí tak, aby se zachovaly pravé úhly,
 * přímky a ostatní úhly a uzly se pohnuly co nejméně.
 */
export function solveFloor(floor: Floor, opts: SolveOptions = {}): SolveResult {
  const nodes = floor.nodes;
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  const n2 = nodes.length * 2;
  const x0 = new Float64Array(n2);
  nodes.forEach((n, i) => { x0[2 * i] = n.x; x0[2 * i + 1] = n.y; });
  const ref = new Float64Array(n2);
  nodes.forEach((n, i) => {
    const r0 = opts.reference?.nodes.find((q) => q.id === n.id) ?? n;
    ref[2 * i] = r0.x; ref[2 * i + 1] = r0.y;
  });
  const res: Res[] = [];
  const dimRes: Res[] = [];

  const wallsOf = new Map<string, { other: string }[]>();
  for (const w of floor.walls) {
    if (!idx.has(w.a) || !idx.has(w.b)) continue;
    (wallsOf.get(w.a) ?? wallsOf.set(w.a, []).get(w.a)!).push({ other: w.b });
    (wallsOf.get(w.b) ?? wallsOf.set(w.b, []).get(w.b)!).push({ other: w.a });
  }

  const dist = (x: Float64Array, i: number, j: number) => Math.hypot(x[2 * i]! - x[2 * j]!, x[2 * i + 1]! - x[2 * j + 1]!);
  // 1) změřené délky zdí
  for (const d of floor.dimensions) {
    if ((d.kind !== 'wallLength' && d.kind !== 'diagonal') || d.status !== 'measured') continue;
    const w = d.kind === 'wallLength' ? floor.walls.find((x) => x.id === d.refs[0]) : undefined;
    if (d.kind === 'wallLength' && !w) continue;
    const i = idx.get(w ? w.a : d.refs[0]!), j = idx.get(w ? w.b : d.refs[1]!);
    if (i === undefined || j === undefined) continue;
    const r: Res = (x) => (dist(x, i, j) - d.value) * W_DIM;
    res.push(r); dimRes.push((x) => dist(x, i, j) - d.value);
  }
  // 2) tvar: úhly v uzlech podle výchozího stavu
  const unit = (x: Float64Array, c: number, o: number): [number, number] => {
    const dx = x[2 * o]! - x[2 * c]!, dy = x[2 * o + 1]! - x[2 * c + 1]!;
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  };
  for (const [nid, list] of wallsOf) {
    const c = idx.get(nid)!;
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        const oa = idx.get(list[a]!.other)!, ob = idx.get(list[b]!.other)!;
        const [ux, uy] = unit(ref, c, oa), [vx, vy] = unit(ref, c, ob);
        const dot0 = ux * vx + uy * vy;
        const L = 1000;
        if (Math.abs(dot0) < 1 - ORTHO_TOL) { // ≈ 90°
          res.push((x) => { const [a1, a2] = unit(x, c, oa), [b1, b2] = unit(x, c, ob); return (a1 * b1 + a2 * b2) * L * W_SHAPE / 10; });
        } else if (dot0 < -ORTHO_TOL) { // ≈ 180° (rovná čára)
          res.push((x) => { const [a1, a2] = unit(x, c, oa), [b1, b2] = unit(x, c, ob); return (a1 * b2 - a2 * b1) * L * W_SHAPE / 10; });
        } else if (dot0 > ORTHO_TOL) {
          continue; // splývající zdi – nic nehlídat
        } else {
          res.push((x) => { const [a1, a2] = unit(x, c, oa), [b1, b2] = unit(x, c, ob); return (a1 * b1 + a2 * b2 - dot0) * L * W_ANGLE; });
        }
      }
    }
  }
  // 2b) směr zdí: vodorovné/svislé zůstanou vodorovné/svislé (bez toho by se skica místo posunu otočila),
  //     ostatní si směr jen jemně drží
  for (const w of floor.walls) {
    const i = idx.get(w.a), j = idx.get(w.b);
    if (i === undefined || j === undefined) continue;
    let [tx, ty] = unit(ref, i, j);
    const axis = Math.abs(tx) > 0.9994 || Math.abs(ty) > 0.9994;
    if (axis) { if (Math.abs(tx) > Math.abs(ty)) { tx = Math.sign(tx); ty = 0; } else { tx = 0; ty = Math.sign(ty); } }
    const wt = axis ? W_SHAPE : W_DIR;
    res.push((x) => { const [a1, a2] = unit(x, i, j); return (a1 * ty - a2 * tx) * 1000 * wt / 10; });
  }
  // 3) kotvy: co nejmenší pohyb, zamčené uzly pevně
  nodes.forEach((n, i) => {
    const w = opts.lock?.has(n.id) || n.locked ? W_LOCK : W_ANCHOR;
    res.push((x) => (x[2 * i]! - x0[2 * i]!) * w);
    res.push((x) => (x[2 * i + 1]! - x0[2 * i + 1]!) * w);
  });

  const x = Float64Array.from(x0);
  const evalAll = (v: Float64Array) => Float64Array.from(res, (f) => f(v));
  let r = evalAll(x);
  let cost = dot(r, r);
  let lambda = 1e-2;
  let iter = 0;
  const maxIter = opts.maxIter ?? 150;
  for (; iter < maxIter; iter++) {
    // numerický Jacobián (každý sloupec = jedna souřadnice)
    const h = 0.05;
    const m = res.length;
    const J = new Float64Array(m * n2);
    for (let k = 0; k < n2; k++) {
      const old = x[k]!;
      x[k] = old + h;
      const rp = evalAll(x);
      x[k] = old;
      for (let i = 0; i < m; i++) J[i * n2 + k] = (rp[i]! - r[i]!) / h;
    }
    const A = new Float64Array(n2 * n2), g = new Float64Array(n2);
    for (let i = 0; i < m; i++) {
      const row = i * n2;
      for (let p = 0; p < n2; p++) {
        const jp = J[row + p]!;
        if (jp === 0) continue;
        g[p] = g[p]! - jp * r[i]!;
        for (let q = p; q < n2; q++) A[p * n2 + q] = A[p * n2 + q]! + jp * J[row + q]!;
      }
    }
    for (let p = 0; p < n2; p++) for (let q = 0; q < p; q++) A[p * n2 + q] = A[q * n2 + p]!;
    let improved = false;
    for (let tries = 0; tries < 8; tries++) {
      const M = Float64Array.from(A);
      for (let p = 0; p < n2; p++) M[p * n2 + p] = M[p * n2 + p]! + lambda * (A[p * n2 + p]! + 1e-9) + 1e-12;
      const step = solveSym(M, g, n2);
      if (!step) { lambda *= 10; continue; }
      const xn = Float64Array.from(x, (v, k) => v + step[k]!);
      const rn = evalAll(xn);
      const cn = dot(rn, rn);
      if (cn < cost) {
        let maxStep = 0; for (const s of step) maxStep = Math.max(maxStep, Math.abs(s));
        x.set(xn); r = rn; cost = cn; lambda = Math.max(lambda / 10, 1e-12); improved = true;
        if (maxStep < 1e-4) iter = maxIter;
        break;
      }
      lambda *= 10;
    }
    if (!improved) break;
  }

  const positions = new Map<string, Pt>();
  nodes.forEach((n, i) => positions.set(n.id, { x: Math.round(x[2 * i]!), y: Math.round(x[2 * i + 1]!) }));
  // chyba po zaokrouhlení
  const xr = new Float64Array(n2);
  nodes.forEach((n, i) => { const p = positions.get(n.id)!; xr[2 * i] = p.x; xr[2 * i + 1] = p.y; });
  let maxDimError = 0;
  for (const f of dimRes) maxDimError = Math.max(maxDimError, Math.abs(f(xr)));
  return { positions, maxDimError, iterations: iter };
}

function dot(a: Float64Array, b: Float64Array): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!; return s; }

/** Řeší M·s = g pro symetrickou pozitivně definitní M (Cholesky); null při selhání. */
function solveSym(M: Float64Array, g: Float64Array, n: number): Float64Array | null {
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = M[i * n + j]!;
      for (let k = 0; k < j; k++) s -= L[i * n + k]! * L[j * n + k]!;
      if (i === j) { if (s <= 1e-14) return null; L[i * n + i] = Math.sqrt(s); }
      else L[i * n + j] = s / L[j * n + j]!;
    }
  }
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = g[i]!; for (let k = 0; k < i; k++) s -= L[i * n + k]! * y[k]!; y[i] = s / L[i * n + i]!; }
  const out = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = y[i]!; for (let k = i + 1; k < n; k++) s -= L[k * n + i]! * out[k]!; out[i] = s / L[i * n + i]!; }
  return out;
}
