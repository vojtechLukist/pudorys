import type { Floor } from '../model/types';
import { hitDimension } from './dims';
import { hitOpening } from './openings';
import { hitAttic, hitRoof } from './roof';
import { roomAtPoint } from './rooms';
import { computeWallGeometry } from './walls';
import { dist, distToSegment, pointInPolygon, type Pt } from './vec';

export type Hit = { kind: 'node' | 'wall' | 'dim' | 'room' | 'opening' | 'roof' | 'roofOpening' | 'dormer' | 'obstacle'; id: string; /** u místnosti: bod klepnutí */ at?: Pt };

/**
 * Co je pod bodem: kóta, uzel, zeď (uvnitř polygonu nebo v dosahu `tol` od obrysu), nakonec místnost.
 * `tol` odpovídá 14 px na obrazovce (z něj se odvodí velikost pixelu pro kóty).
 */
export function hitTest(floor: Floor, p: Pt, tol: number): Hit | null {
  // Klepnutí do těla zdi vybírá zeď. Kóta (popisek délky) ji přebije jen při přesném zásahu popisku (16 px);
  // široký dosah (34 px) platí jen mimo zeď, jinak by blízký popisek přebil zeď a otevřela by se klávesnice.
  const g0 = computeWallGeometry(floor);
  const inWall = [...g0.polygons.values()].some((poly) => pointInPolygon(p, poly));
  const dimWall = hitDimension(floor, p, tol / 14, inWall ? 16 : 34);
  if (dimWall) return { kind: 'dim', id: dimWall };
  let bestNode: { id: string; d: number } | null = null;
  for (const n of floor.nodes) {
    const d = dist(n, p);
    if (d <= tol && (!bestNode || d < bestNode.d)) bestNode = { id: n.id, d };
  }
  if (bestNode) return { kind: 'node', id: bestNode.id };

  const op = hitOpening(floor, p, tol);
  if (op) return { kind: 'opening', id: op };
  const at = hitAttic(floor, p, tol);
  if (at) return at;
  const rf = hitRoof(floor, p, tol);
  if (rf) return { kind: 'roof', id: rf };
  const g = computeWallGeometry(floor);
  let best: { id: string; d: number } | null = null;
  for (const [id, poly] of g.polygons) {
    let d = pointInPolygon(p, poly) ? 0 : Infinity;
    if (d !== 0) {
      for (let i = 0; i < poly.length; i++) d = Math.min(d, distToSegment(p, poly[i]!, poly[(i + 1) % poly.length]!).d);
    }
    if (d <= tol * 0.8 && (!best || d < best.d)) best = { id, d };
  }
  if (best) return { kind: 'wall', id: best.id };
  return roomAtPoint(floor, p) ? { kind: 'room', id: Math.round(p.x) + ',' + Math.round(p.y), at: { x: Math.round(p.x), y: Math.round(p.y) } } : null;
}

export function wallLength(floor: Floor, wallId: string): number {
  const w = floor.walls.find((x) => x.id === wallId);
  const a = w && floor.nodes.find((n) => n.id === w.a), b = w && floor.nodes.find((n) => n.id === w.b);
  return a && b ? Math.round(dist(a, b)) : 0;
}
