import type { Floor, Wall } from '../model/types';
import { buildTopology, heKey, type HalfEdge, type Topology } from './topology';
import { add, dist, intersectLines, mul, norm, perp, signedArea, sub, type Pt } from './vec';

/** Šířky zdi vlevo / vpravo od kreslené čáry a→b. */
export interface Sides { left: number; right: number }

/**
 * Určí, na které straně od kreslené čáry zeď „roste“. Pro 'inner' je čára líc přivrácený
 * k ohraničené ploše (místnosti); je-li ohraničená na obou/žádné straně, bere se levá.
 */
export function wallSides(w: Wall, topo: Topology): Sides {
  const t = w.thickness.value;
  if (w.justify === 'center') return { left: t / 2, right: t / 2 };
  const fwd = topo.faceOf.get(`${w.id}:1`), bwd = topo.faceOf.get(`${w.id}:0`);
  const leftBounded = fwd !== undefined && topo.faces[fwd]!.bounded;
  const rightBounded = bwd !== undefined && topo.faces[bwd]!.bounded;
  // 'inner': tloušťka jde od místnosti pryč; 'outer': k místnosti (čára je vnější líc)
  let wallOnLeft: boolean; // roste tloušťka vlevo?
  if (leftBounded && !rightBounded) wallOnLeft = w.justify === 'outer';
  else if (rightBounded && !leftBounded) wallOnLeft = w.justify === 'inner';
  else wallOnLeft = w.justify === 'outer';
  return wallOnLeft ? { left: t, right: 0 } : { left: 0, right: t };
}

/** Rohy konce zdi v uzlu (vzhledem k odchozímu směru z uzlu). */
export interface EndCorners { left: Pt; right: Pt }

export interface WallGeometry {
  topo: Topology;
  /** Čtyřúhelník zdi: a-vlevo, b-vlevo, b-vpravo, a-vpravo (vlevo/vpravo dle směru a→b). */
  polygons: Map<string, Pt[]>;
  /** Rohy na koncích zdi, klíč `${wall}:${forward}` (forward = konec v uzlu a). */
  ends: Map<string, EndCorners>;
  /** Výplň křižovatek (stupeň ≥ 3), jinak by mezi zdmi zůstala díra, např. ve středu X. Klíč = uzel. */
  junctions: Map<string, Pt[]>;
}

const MITER_LIMIT = 6; // × větší tloušťka; jinak zkosení

export function computeWallGeometry(floor: Floor): WallGeometry {
  const topo = buildTopology(floor);
  const pos = new Map<string, Pt>(floor.nodes.map((n) => [n.id, n]));
  const wallById = new Map(floor.walls.map((w) => [w.id, w]));
  const sides = new Map<string, Sides>();
  for (const w of floor.walls) sides.set(w.id, wallSides(w, topo));

  // Šířky vlevo/vpravo vzhledem k ODCHOZÍMU směru konce.
  const outSides = (h: HalfEdge): Sides => {
    const s = sides.get(h.wall)!;
    return h.forward ? s : { left: s.right, right: s.left };
  };
  const dirOf = (h: HalfEdge): Pt => norm(sub(pos.get(h.to)!, pos.get(h.from)!));

  const ends = new Map<string, EndCorners>();
  for (const [nodeId, ring] of topo.rings) {
    const c = pos.get(nodeId)!;
    if (ring.length === 0) continue;
    // výchozí kolmé (rovné) zakončení
    for (const h of ring) {
      const d = dirOf(h), n = perp(d), s = outSides(h);
      ends.set(heKey(h), { left: add(c, mul(n, s.left)), right: add(c, mul(n, -s.right)) });
    }
    if (ring.length < 2) continue;
    for (let i = 0; i < ring.length; i++) {
      const e1 = ring[i]!, e2 = ring[(i + 1) % ring.length]!;
      if (e1 === e2) continue;
      const d1 = dirOf(e1), d2 = dirOf(e2);
      const s1 = outSides(e1), s2 = outSides(e2);
      // facing hrany: levá hrana e1 a pravá hrana e2
      const p1 = add(c, mul(perp(d1), s1.left));
      const p2 = add(c, mul(perp(d2), -s2.right));
      const hit = intersectLines(p1, d1, p2, d2);
      if (!hit) continue; // rovnoběžné – zůstane rovné zakončení
      const limit = MITER_LIMIT * Math.max(s1.left + s1.right, s2.left + s2.right, 1);
      if (dist(hit, c) > limit) continue; // příliš ostrý roh – zkosení
      ends.get(heKey(e1))!.left = hit;
      ends.get(heKey(e2))!.right = hit;
    }
  }

  const polygons = new Map<string, Pt[]>();
  for (const w of wallById.values()) {
    const ea = ends.get(`${w.id}:1`), eb = ends.get(`${w.id}:0`);
    if (!ea || !eb) continue;
    // konec b je počítán vůči odchozímu směru z b, takže left/right jsou prohozené
    polygons.set(w.id, [ea.left, eb.right, eb.left, ea.right]);
  }
  const junctions = new Map<string, Pt[]>();
  for (const [nodeId, ring] of topo.rings) {
    if (ring.length < 3) continue;
    const pts: Pt[] = [];
    for (const h of ring) {
      const e = ends.get(heKey(h))!;
      for (const p of [e.right, e.left]) {
        const q = pts[pts.length - 1];
        if (!q || Math.hypot(q.x - p.x, q.y - p.y) > 1e-6) pts.push(p);
      }
    }
    if (pts.length > 1 && Math.hypot(pts[0]!.x - pts[pts.length - 1]!.x, pts[0]!.y - pts[pts.length - 1]!.y) <= 1e-6) pts.pop();
    if (pts.length >= 3 && Math.abs(signedArea(pts)) > 1e-6) junctions.set(nodeId, pts);
  }
  return { topo, polygons, ends, junctions };
}
