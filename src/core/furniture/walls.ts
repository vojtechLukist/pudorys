import { computeWallGeometry, type WallGeometry } from '../geometry/walls';
import { add, dot, mul, norm, perp, sub, type Pt } from '../geometry/vec';
import type { Floor, Furniture } from '../model/types';
import { normAngle } from './geometry';

/**
 * Líc zdi přivrácený k místnosti (nebo k volné ploše, když zeď místnost nemá).
 * Měří se od uzlu A zdi: `t` podél zdi, `s` kolmo (kladně vlevo od a→b).
 */
export interface WallFace {
  wallId: string;
  /** strana zdi, na které leží plocha: L = vlevo od a→b, R = vpravo */
  side: 'L' | 'R';
  origin: Pt;
  /** jednotkový směr a→b a levá normála */
  u: Pt;
  nl: Pt;
  /** směr dovnitř plochy (od líce pryč od zdi) */
  n: Pt;
  /** kolmá poloha líce vůči čáře zdi (kladná vlevo) */
  s: number;
  /** rozsah líce podél zdi (po zkosení rohů) */
  t0: number; t1: number;
}

export function wallFaces(floor: Floor, geo: WallGeometry = computeWallGeometry(floor)): WallFace[] {
  const pos = new Map(floor.nodes.map((n) => [n.id, n as Pt]));
  const out: WallFace[] = [];
  for (const w of floor.walls) {
    const a = pos.get(w.a), b = pos.get(w.b), poly = geo.polygons.get(w.id);
    if (!a || !b || !poly) continue;
    const u = norm(sub(b, a)), nl = perp(u);
    const fwd = geo.topo.faceOf.get(`${w.id}:1`), bwd = geo.topo.faceOf.get(`${w.id}:0`);
    const lb = fwd !== undefined && geo.topo.faces[fwd]!.bounded;
    const rb = bwd !== undefined && geo.topo.faces[bwd]!.bounded;
    const mk = (side: 'L' | 'R', p0: Pt, p1: Pt): WallFace => {
      const t0 = dot(sub(p0, a), u), t1 = dot(sub(p1, a), u);
      return { wallId: w.id, side, origin: a, u, nl, n: side === 'L' ? nl : mul(nl, -1), s: dot(sub(p0, a), nl), t0: Math.min(t0, t1), t1: Math.max(t0, t1) };
    };
    // polygon: a-vlevo, b-vlevo, b-vpravo, a-vpravo
    if (lb || !rb) out.push(mk('L', poly[0]!, poly[1]!));
    if (rb || !lb) out.push(mk('R', poly[3]!, poly[2]!));
  }
  return out;
}

export const faceOf = (faces: WallFace[], wallId: string, side: 'L' | 'R' = 'L'): WallFace | undefined =>
  faces.find((f) => f.wallId === wallId && f.side === side);

/** Poloha středu a otočení položky přilepené zády k líci: `t` = poloha středu podél zdi od uzlu A. */
export function attachedPose(face: WallFace, t: number, d: number): { x: number; y: number; rotation: number } {
  const c = add(add(face.origin, mul(face.u, t)), add(mul(face.nl, face.s), mul(face.n, d / 2)));
  return { x: Math.round(c.x), y: Math.round(c.y), rotation: Math.round(normAngle((Math.atan2(-face.n.x, face.n.y) * 180) / Math.PI)) };
}

/** Nový střed a otočení přilepené položky podle aktuálních zdí; null, když zeď zanikla (položka se odlepí). */
export function furniturePose(floor: Floor, f: Furniture, faces: WallFace[] = wallFaces(floor)): { x: number; y: number; rotation: number } | null {
  if (!f.wall) return { x: f.x, y: f.y, rotation: f.rotation };
  const face = faceOf(faces, f.wall.id, f.wall.side ?? 'L');
  return face ? attachedPose(face, f.wall.offset, f.d) : null;
}

/**
 * Po každé změně zdí přepočítá polohu přilepených položek (jedou se zdí). Poloha je jen mezipaměť odvozená
 * z `wall`, takže se nepíše do historie; položce, jejíž zeď zanikla, se zruší přilepení.
 */
export function syncFurniturePoses(floor: Floor): void {
  const list = floor.layers.furniture;
  if (!list.some((f) => f.wall)) return;
  const faces = wallFaces(floor);
  for (const f of list) {
    if (!f.wall) continue;
    const p = furniturePose(floor, f, faces);
    if (!p) { f.wall = null; continue; }
    f.x = p.x; f.y = p.y; f.rotation = p.rotation;
  }
}
