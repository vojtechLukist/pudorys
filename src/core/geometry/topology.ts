import type { Floor } from '../model/types';
import { signedArea, type Pt } from './vec';

/** Orientovaná hrana grafu: zeď procházená z `from` do `to`. Plocha místnosti je vlevo. */
export interface HalfEdge { wall: string; from: string; to: string; forward: boolean }

export interface Face {
  halfEdges: HalfEdge[];
  /** Plocha uzlové smyčky (osy); > 0 = ohraničená plocha, ≤ 0 = vnější/okolní. */
  area: number;
  bounded: boolean;
}

export interface Topology {
  /** Pro každý uzel odchozí konce seřazené proti směru hodin (podle úhlu). */
  rings: Map<string, HalfEdge[]>;
  faces: Face[];
  /** Klíč `${wall}:${forward}` → index plochy vlevo od té hrany. */
  faceOf: Map<string, number>;
}

export const heKey = (h: HalfEdge): string => `${h.wall}:${h.forward ? 1 : 0}`;

export function buildTopology(floor: Floor): Topology {
  const pos = new Map<string, Pt>(floor.nodes.map((n) => [n.id, n]));
  const rings = new Map<string, HalfEdge[]>();
  for (const n of floor.nodes) rings.set(n.id, []);
  for (const w of floor.walls) {
    if (!pos.has(w.a) || !pos.has(w.b) || w.a === w.b) continue;
    rings.get(w.a)!.push({ wall: w.id, from: w.a, to: w.b, forward: true });
    rings.get(w.b)!.push({ wall: w.id, from: w.b, to: w.a, forward: false });
  }
  const angle = (h: HalfEdge): number => {
    const a = pos.get(h.from)!, b = pos.get(h.to)!;
    return Math.atan2(b.y - a.y, b.x - a.x);
  };
  for (const ring of rings.values()) ring.sort((p, q) => angle(p) - angle(q));

  const faces: Face[] = [];
  const faceOf = new Map<string, number>();
  for (const ring of rings.values()) {
    for (const start of ring) {
      if (faceOf.has(heKey(start))) continue;
      const loop: HalfEdge[] = [];
      let cur = start;
      let guard = 0;
      while (!faceOf.has(heKey(cur)) && guard++ < 100000) {
        faceOf.set(heKey(cur), faces.length);
        loop.push(cur);
        // v cílovém uzlu: hrana těsně po směru hodin od zpětné hrany
        const r = rings.get(cur.to)!;
        const back = r.findIndex((h) => h.wall === cur.wall && h.to === cur.from);
        cur = r[(back - 1 + r.length) % r.length]!;
      }
      const area = signedArea(loop.map((h) => pos.get(h.from)!));
      faces.push({ halfEdges: loop, area, bounded: area > 1e-6 });
    }
  }
  return { rings, faces, faceOf };
}
