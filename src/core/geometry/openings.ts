import type { Floor, Opening, Wall } from '../model/types';
import { computeWallGeometry, wallSides, type WallGeometry } from './walls';
import { dist, distToSegment, norm, perp, pointInPolygon, sub, type Pt } from './vec';

/** Poloha otvoru ve zdi. Měří se podél kreslené čáry zdi (uzel–uzel): 0 = uzel A, L = uzel B. */
export interface OpeningGeom {
  id: string;
  wallId: string;
  start: number;
  end: number;
  L: number;
  a: Pt;
  b: Pt;
  /** jednotkový směr a→b a levá normála */
  u: Pt;
  n: Pt;
  /** tloušťka zdi vlevo / vpravo od čáry */
  left: number;
  right: number;
  /** průřez zdí (a+start … a+end, přes celou tloušťku): a0l, a1l, a1r, a0r */
  quad: Pt[];
  problems: string[];
}

export const EPS = 0.5;

/** Počátek otvoru podél zdi z uložené polohy (`offset` + `from`). */
export function openingStart(o: Opening, L: number): number {
  return o.offset.from === 'a' ? o.offset.value : L - o.offset.value - o.width.value;
}

/** Geometrie všech otvorů vč. kontrol (přesah zdi, překryv s jiným otvorem). */
export function computeOpenings(floor: Floor, g: WallGeometry = computeWallGeometry(floor)): OpeningGeom[] {
  const pos = new Map(floor.nodes.map((n) => [n.id, n as Pt]));
  const walls = new Map(floor.walls.map((w) => [w.id, w]));
  const out: OpeningGeom[] = [];
  for (const o of floor.openings) {
    const w = walls.get(o.wall);
    const a = w && pos.get(w.a), b = w && pos.get(w.b);
    if (!w || !a || !b) continue;
    const L = dist(a, b);
    if (L === 0) continue;
    const u = norm(sub(b, a)), n = perp(u);
    const s = wallSides(w, g.topo);
    const start = openingStart(o, L), end = start + o.width.value;
    const at = (t: number, k: number): Pt => ({ x: a.x + u.x * t + n.x * k, y: a.y + u.y * t + n.y * k });
    const problems: string[] = [];
    if (start < -EPS || end > L + EPS) problems.push('Otvor přesahuje zeď');
    out.push({
      id: o.id, wallId: w.id, start, end, L, a, b, u, n, left: s.left, right: s.right,
      quad: [at(start, s.left), at(end, s.left), at(end, -s.right), at(start, -s.right)], problems,
    });
  }
  for (const p of out) {
    for (const q of out) {
      if (p.id < q.id && p.wallId === q.wallId && p.end > q.start + EPS && p.start < q.end - EPS) {
        p.problems.push('Překrývá jiný otvor'); q.problems.push('Překrývá jiný otvor');
      }
    }
  }
  return out;
}

export interface WallPoint { wallId: string; /** poloha podél čáry (mm od A) */ along: number; dist: number }

/** Nejbližší zeď k bodu (do vzdálenosti `maxDist` od čáry zdi, tloušťka se přičítá). */
export function nearestWall(floor: Floor, p: Pt, maxDist: number): WallPoint | null {
  const pos = new Map(floor.nodes.map((n) => [n.id, n as Pt]));
  let best: WallPoint | null = null;
  for (const w of floor.walls) {
    const a = pos.get(w.a), b = pos.get(w.b);
    if (!a || !b) continue;
    const { d, t } = distToSegment(p, a, b);
    const lim = maxDist + w.thickness.value / 2;
    if (d <= lim && (!best || d < best.dist)) best = { wallId: w.id, along: t * dist(a, b), dist: d };
  }
  return best;
}

/** Otvor pod bodem (průřez zdí, rozšířený o `tol`). */
export function hitOpening(floor: Floor, p: Pt, tol: number): string | null {
  let best: { id: string; d: number } | null = null;
  for (const o of computeOpenings(floor)) {
    let d = pointInPolygon(p, o.quad) ? 0 : Infinity;
    if (d !== 0) for (let i = 0; i < 4; i++) d = Math.min(d, distToSegment(p, o.quad[i]!, o.quad[(i + 1) % 4]!).d);
    if (d <= tol * 0.6 && (!best || d < best.d)) best = { id: o.id, d };
  }
  return best?.id ?? null;
}

export function wallOf(floor: Floor, id: string): Wall | undefined { return floor.walls.find((w) => w.id === id); }

/** Otevírají se dveře do místnosti (true), ven (false), nebo nejde říct (null – zeď bez místnosti)? */
export function swingsIntoRoom(floor: Floor, openingId: string): boolean | null {
  const o = floor.openings.find((x) => x.id === openingId);
  if (!o || !o.swing) return null;
  const g = computeWallGeometry(floor);
  const fwd = g.topo.faceOf.get(`${o.wall}:1`), bwd = g.topo.faceOf.get(`${o.wall}:0`);
  const leftBounded = fwd !== undefined && g.topo.faces[fwd]!.bounded;
  const rightBounded = bwd !== undefined && g.topo.faces[bwd]!.bounded;
  if (leftBounded === rightBounded) return null;
  return o.swing === 'left' ? leftBounded : rightBounded;
}
