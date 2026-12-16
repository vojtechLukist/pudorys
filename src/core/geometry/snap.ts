import type { Floor } from '../model/types';
import { dist, type Pt } from './vec';

export type SnapKind = 'node' | 'mid' | 'angle' | 'align' | 'grid' | 'free';
export interface SnapResult { pt: Pt; kind: SnapKind; nodeId?: string; guides: { from: Pt; to: Pt }[] }
export interface SnapOptions {
  /** dosah přichycení ve světových mm (≈ px / scale) */
  tol: number;
  grid: number;       // 0 = vypnuto
  anchor?: Pt | null; // počátek kreslené zdi → úhlové přichycení
  angleTolDeg?: number;
  angles?: boolean;
  /** uzly, které se při přichycení ignorují (právě tažený uzel) */
  ignore?: ReadonlySet<string>;
}

/** Přichycení: uzly > středy zdí > úhly 90°/45° (+ zarovnání na uzly) > mřížka. Výsledek v celých mm. */
export function snapPoint(floor: Floor, raw: Pt, o: SnapOptions): SnapResult {
  const guides: SnapResult['guides'] = [];
  const nodes = floor.nodes.filter((n) => !o.ignore?.has(n.id));
  let bestN: { n: Floor['nodes'][number]; d: number } | null = null;
  for (const n of nodes) {
    const d = dist(n, raw);
    if (d <= o.tol && (!bestN || d < bestN.d)) bestN = { n, d };
  }
  if (bestN) return { pt: { x: bestN.n.x, y: bestN.n.y }, kind: 'node', nodeId: bestN.n.id, guides };

  const pos = new Map(floor.nodes.map((n) => [n.id, n]));
  for (const w of floor.walls) {
    if (o.ignore?.has(w.a) || o.ignore?.has(w.b)) continue;
    const a = pos.get(w.a), b = pos.get(w.b);
    if (!a || !b) continue;
    const m = { x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) };
    if (dist(m, raw) <= o.tol) return { pt: m, kind: 'mid', guides };
  }

  const anchor = o.anchor;
  if (anchor && o.angles !== false) {
    const dx = raw.x - anchor.x, dy = raw.y - anchor.y;
    const r = Math.hypot(dx, dy);
    if (r > 0) {
      const step = Math.PI / 4;
      const ang = Math.atan2(dy, dx);
      const snapped = Math.round(ang / step) * step;
      const tolRad = ((o.angleTolDeg ?? 3) * Math.PI) / 180;
      if (Math.abs(ang - snapped) <= tolRad) {
        const ux = Math.cos(snapped), uy = Math.sin(snapped);
        let len = r;
        let kind: SnapKind = 'angle';
        // zarovnání na uzly: průsečík paprsku s x=n.x / y=n.y
        let bestAlign: { len: number; d: number; from: Pt } | null = null;
        for (const n of nodes) {
          for (const axis of ['x', 'y'] as const) {
            const u = axis === 'x' ? ux : uy;
            if (Math.abs(u) < 1e-6) continue;
            const l = ((axis === 'x' ? n.x - anchor.x : n.y - anchor.y)) / u;
            if (l <= 0) continue;
            const d = Math.abs(l - r);
            if (d <= o.tol && (!bestAlign || d < bestAlign.d)) bestAlign = { len: l, d, from: n };
          }
        }
        if (bestAlign) { len = bestAlign.len; kind = 'align'; }
        else if (o.grid > 0) len = Math.round(r / o.grid) * o.grid;
        const pt = { x: Math.round(anchor.x + ux * len), y: Math.round(anchor.y + uy * len) };
        if (bestAlign) guides.push({ from: { x: bestAlign.from.x, y: bestAlign.from.y }, to: pt });
        return { pt, kind, guides };
      }
    }
  }

  // zarovnání jedné souřadnice na existující uzel (vodicí čára)
  let x = raw.x, y = raw.y, aligned = false;
  let bx = o.tol, by = o.tol;
  for (const n of nodes) {
    if (Math.abs(n.x - raw.x) <= bx) { bx = Math.abs(n.x - raw.x); x = n.x; aligned = true; }
    if (Math.abs(n.y - raw.y) <= by) { by = Math.abs(n.y - raw.y); y = n.y; aligned = true; }
  }
  if (o.grid > 0) {
    if (x === raw.x) x = Math.round(raw.x / o.grid) * o.grid;
    if (y === raw.y) y = Math.round(raw.y / o.grid) * o.grid;
  }
  const pt = { x: Math.round(x), y: Math.round(y) };
  if (aligned) for (const n of nodes) if (n.x === pt.x || n.y === pt.y) guides.push({ from: { x: n.x, y: n.y }, to: pt });
  return { pt, kind: aligned ? 'align' : o.grid > 0 ? 'grid' : 'free', guides };
}
