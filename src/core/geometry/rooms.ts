import type { Floor } from '../model/types';
import { computeWallGeometry } from './walls';
import { heKey } from './topology';
import { perimeter, pointInPolygon, signedArea, type Pt } from './vec';

export interface DetectedRoom {
  /** Obrys po vnitřních lících zdí (světlé rozměry). */
  polygon: Pt[];
  /** m² */
  area: number;
  /** m */
  perimeter: number;
  walls: string[];
  /** uzly obrysu v pořadí smyčky */
  nodes: string[];
}

/** Všechny uzavřené smyčky zdí → místnosti. Vnější (neohraničená) plocha se nevrací. */
export function detectRooms(floor: Floor): DetectedRoom[] {
  const g = computeWallGeometry(floor);
  const out: DetectedRoom[] = [];
  for (const face of g.topo.faces) {
    if (!face.bounded) continue;
    const poly: Pt[] = [];
    for (const h of face.halfEdges) {
      const e = g.ends.get(heKey(h));
      const back = g.ends.get(`${h.wall}:${h.forward ? 0 : 1}`);
      if (!e || !back) continue;
      // plocha je vlevo: začátek hrany = levý roh odchozího konce, cíl = pravý roh protilehlého konce
      poly.push(e.left, back.right);
    }
    const clean = dedupe(poly);
    if (clean.length < 3) continue;
    out.push({
      polygon: clean,
      area: Math.abs(signedArea(clean)) / 1e6,
      perimeter: perimeter(clean) / 1e3,
      walls: [...new Set(face.halfEdges.map((h) => h.wall))],
      nodes: face.halfEdges.map((h) => h.from),
    });
  }
  return out;
}

/** Místnost obsahující „semínko“ (Room.seed); null, pokud žádná smyčka bod neobklopuje. */
export function roomAtPoint(floor: Floor, p: Pt): DetectedRoom | null {
  let best: DetectedRoom | null = null;
  for (const r of detectRooms(floor)) {
    if (pointInPolygon(p, r.polygon) && (!best || r.area < best.area)) best = r;
  }
  return best;
}

function dedupe(poly: Pt[]): Pt[] {
  const res: Pt[] = [];
  for (const p of poly) {
    const q = res[res.length - 1];
    if (!q || Math.hypot(q.x - p.x, q.y - p.y) > 1e-6) res.push(p);
  }
  while (res.length > 1 && Math.hypot(res[0]!.x - res[res.length - 1]!.x, res[0]!.y - res[res.length - 1]!.y) <= 1e-6) res.pop();
  return res;
}

export interface NamedRoom extends DetectedRoom { record: import('../model/types').Room | null }

/** Místnosti spárované se záznamy (název/typ) přes „semínko“ uvnitř obrysu. */
export function namedRooms(floor: Floor): NamedRoom[] {
  return detectRooms(floor).map((r) => ({
    ...r,
    record: floor.rooms.find((x) => pointInPolygon(x.seed, r.polygon)) ?? null,
  }));
}

/** Nejmenší místnost obsahující bod (i s názvem a typem). */
export function namedRoomAt(floor: Floor, p: Pt): NamedRoom | null {
  let best: NamedRoom | null = null;
  for (const r of namedRooms(floor)) if (pointInPolygon(p, r.polygon) && (!best || r.area < best.area)) best = r;
  return best;
}
