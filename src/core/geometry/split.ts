import type { Floor } from '../model/types';
import { distToSegment, segmentIntersection, sub, dot, len, type Pt } from './vec';

export type Endpoint = { nodeId: string } | { x: number; y: number };

/** Bod zlomu podél kreslené zdi (T, X, průchod uzlem nebo koncový bod). */
export interface BreakPoint {
  t: number;
  /** existující uzel, nebo null → vznikne nový na `pt` */
  nodeId: string | null;
  pt: Pt;
  /** zeď, kterou je třeba v tomto bodě rozdělit (T/X spoj) */
  splitWall: string | null;
}

export interface WallDrawPlan {
  breaks: BreakPoint[];
}

/**
 * Naplánuje nakreslení zdi A→B do existujícího půdorysu: přichytí koncové body na uzly,
 * rozdělí zdi, na které se připojuje (T), vloží uzly do křížení (X) i do uzlů ležících na trase.
 * Čistá funkce – nemění `floor`.
 */
export function planWallDraw(floor: Floor, a: Endpoint, b: Endpoint, tol = 1): WallDrawPlan {
  const nodePos = new Map(floor.nodes.map((n) => [n.id, n as Pt]));
  const resolve = (e: Endpoint): { pt: Pt; nodeId: string | null } => {
    if ('nodeId' in e) return { pt: nodePos.get(e.nodeId)!, nodeId: e.nodeId };
    const pt = { x: Math.round(e.x), y: Math.round(e.y) };
    const near = floor.nodes.find((n) => Math.hypot(n.x - pt.x, n.y - pt.y) <= tol);
    return near ? { pt: near, nodeId: near.id } : { pt, nodeId: null };
  };
  const A = resolve(a), B = resolve(b);
  const ab = sub(B.pt, A.pt);
  const L = len(ab);
  if (L < 1) return { breaks: [] };
  const tOf = (p: Pt): number => dot(sub(p, A.pt), ab) / (L * L);

  const breaks: BreakPoint[] = [];
  const wallAt = (p: Pt, ignoreNodes: Set<string>): string | null => {
    for (const w of floor.walls) {
      if (ignoreNodes.has(w.a) || ignoreNodes.has(w.b)) continue;
      const pa = nodePos.get(w.a), pb = nodePos.get(w.b);
      if (!pa || !pb) continue;
      if (distToSegment(p, pa, pb).d <= tol) return w.id;
    }
    return null;
  };

  breaks.push({ t: 0, nodeId: A.nodeId, pt: A.pt, splitWall: A.nodeId ? null : wallAt(A.pt, new Set()) });
  breaks.push({ t: 1, nodeId: B.nodeId, pt: B.pt, splitWall: B.nodeId ? null : wallAt(B.pt, new Set()) });

  // existující uzly ležící na trase
  for (const n of floor.nodes) {
    if (n.id === A.nodeId || n.id === B.nodeId) continue;
    const { d, t } = distToSegment(n, A.pt, B.pt);
    if (d <= tol && t > 0 && t < 1) breaks.push({ t, nodeId: n.id, pt: n, splitWall: null });
  }
  // křížení s existujícími zdmi
  for (const w of floor.walls) {
    const pa = nodePos.get(w.a), pb = nodePos.get(w.b);
    if (!pa || !pb) continue;
    const hit = segmentIntersection(A.pt, B.pt, pa, pb);
    if (!hit) continue;
    const p = { x: Math.round(hit.p.x), y: Math.round(hit.p.y) };
    // průsečík v koncovém uzlu zdi řeší větev „existující uzel“ výše / koncové body
    if (Math.hypot(p.x - pa.x, p.y - pa.y) <= tol || Math.hypot(p.x - pb.x, p.y - pb.y) <= tol) continue;
    const t = tOf(p);
    if (t <= 0 || t >= 1) continue; // T-spoj na konci kreslené zdi řeší koncové body
    if (breaks.some((q) => Math.abs(q.t - t) * L <= tol)) continue;
    breaks.push({ t, nodeId: null, pt: p, splitWall: w.id });
  }

  breaks.sort((p, q) => p.t - q.t);
  // sloučení bodů splývajících v toleranci (preferuj existující uzel)
  const merged: BreakPoint[] = [];
  for (const br of breaks) {
    const last = merged[merged.length - 1];
    if (last && Math.abs(br.t - last.t) * L <= tol) {
      if (!last.nodeId && br.nodeId) merged[merged.length - 1] = br;
      continue;
    }
    merged.push(br);
  }
  return { breaks: merged };
}
