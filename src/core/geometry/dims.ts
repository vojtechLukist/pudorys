import type { Floor, Status } from '../model/types';
import { computeOpenings } from './openings';
import { computeWallGeometry, wallSides } from './walls';
import { detectRooms } from './rooms';
import { pointInPolygon } from './vec';
import { dist, norm, perp, sub, type Pt } from './vec';

export interface DimLabel {
  /** 'wall' | 'diag' */
  kind?: 'wall' | 'diag';
  /** u zdi její id; u úhlopříčky `diag:<uzelA>:<uzelB>` */
  wallId: string;
  /** konce úhlopříčky */
  a?: string; b?: string;
  /** poloha popisku ve světových mm (na kótovací čáře, mimo zeď) */
  pos: Pt;
  /** u zdi: jednotková normála od zdi ke kótovací čáře a její vzdálenost od čáry zdi (mm) */
  side?: Pt; offMm?: number;
  value: number;
  status: Status;
}

/** Automatické kóty: délka každé zdi (čára uzel–uzel) na vnitřní straně. `pxMm` = 1 px v mm. */
export function dimensionLabels(floor: Floor, pxMm: number): DimLabel[] {
  const g = computeWallGeometry(floor);
  const rooms = detectRooms(floor);
  const pos = new Map(floor.nodes.map((n) => [n.id, n as Pt]));
  const out: DimLabel[] = [];
  for (const w of floor.walls) {
    const a = pos.get(w.a), b = pos.get(w.b);
    if (!a || !b) continue;
    const value = Math.round(dist(a, b));
    if (value === 0) continue;
    const n = perp(norm(sub(b, a))); // vlevo
    const s = wallSides(w, g.topo);
    const fwd = g.topo.faceOf.get(`${w.id}:1`), bwd = g.topo.faceOf.get(`${w.id}:0`);
    const leftBounded = fwd !== undefined && g.topo.faces[fwd]!.bounded;
    const rightBounded = bwd !== undefined && g.topo.faces[bwd]!.bounded;
    const interiorLeft = leftBounded || !rightBounded;
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // Obvodová zeď (místnost jen z jedné strany): kóta venku, za tloušťkou zdi. Ostatní: uvnitř, blízko zdi.
    const inL = rooms.some((r) => pointInPolygon({ x: m.x + n.x * 300, y: m.y + n.y * 300 }, r.polygon));
    const inR = rooms.some((r) => pointInPolygon({ x: m.x - n.x * 300, y: m.y - n.y * 300 }, r.polygon));
    let dir = interiorLeft ? 1 : -1;
    let off = 24 * pxMm;
    if (inL !== inR) { dir = inL ? -1 : 1; off = (dir === 1 ? s.left : s.right) + 6 * pxMm + 26 * pxMm; }
    const side = { x: n.x * dir, y: n.y * dir };
    const rec = floor.dimensions.find((d) => d.kind === 'wallLength' && d.refs[0] === w.id);
    const status: Status = rec && Math.abs(rec.value - value) <= 1 ? rec.status : 'estimated';
    out.push({ kind: 'wall', wallId: w.id, pos: { x: m.x + side.x * off, y: m.y + side.y * off }, side, offMm: off, value, status });
  }
  // úhlopříčky (jen ty, které už mají kótu)
  for (const d of floor.dimensions) {
    if (d.kind !== 'diagonal') continue;
    const a = pos.get(d.refs[0]!), b = pos.get(d.refs[1]!);
    if (!a || !b) continue;
    const value = Math.round(dist(a, b));
    const status: Status = Math.abs(d.value - value) <= 2 ? d.status : 'estimated';
    // popisek kousek od středu, aby nepřekrýval kóty zdí
    const n = perp(norm(sub(b, a)));
    out.push({ kind: 'diag', wallId: `diag:${d.refs[0]}:${d.refs[1]}`, a: d.refs[0], b: d.refs[1], pos: { x: (a.x + b.x) / 2 + n.x * 10 * pxMm, y: (a.y + b.y) / 2 + n.y * 10 * pxMm }, value, status });
  }
  return out;
}

/** Zeď, jejíž kóta leží pod bodem (poloměr `radius` mm). */
export function hitDimension(floor: Floor, p: Pt, pxMm: number, radiusPx = 34): string | null {
  let best: { id: string; d: number } | null = null;
  for (const l of dimensionLabels(floor, pxMm)) {
    const d = dist(l.pos, p);
    if (d <= radiusPx * pxMm && (!best || d < best.d)) best = { id: l.wallId, d };
  }
  return best?.id ?? null;
}

export type OpeningField = 'offA' | 'width' | 'offB';
export interface OpeningDimLabel { openingId: string; field: OpeningField; pos: Pt; value: number; status: Status }

/** Kóty vybraného otvoru: od uzlu A, šířka, od uzlu B – na straně místnosti u zdi. */
export function openingDimLabels(floor: Floor, openingId: string, pxMm: number): OpeningDimLabel[] {
  const o = floor.openings.find((x) => x.id === openingId);
  const geom = computeOpenings(floor).find((x) => x.id === openingId);
  const w = floor.walls.find((x) => x.id === o?.wall);
  if (!o || !geom || !w) return [];
  const g = computeWallGeometry(floor);
  const fwd = g.topo.faceOf.get(`${w.id}:1`), bwd = g.topo.faceOf.get(`${w.id}:0`);
  const leftBounded = fwd !== undefined && g.topo.faces[fwd]!.bounded;
  const rightBounded = bwd !== undefined && g.topo.faces[bwd]!.bounded;
  const interiorLeft = leftBounded || !rightBounded;
  const off = (interiorLeft ? geom.left : geom.right) + 20 * pxMm;
  const dir = interiorLeft ? 1 : -1;
  const at = (t: number): Pt => ({ x: geom.a.x + geom.u.x * t + geom.n.x * off * dir, y: geom.a.y + geom.u.y * t + geom.n.y * off * dir });
  const fromA = o.offset.from === 'a';
  const stOff: Status = o.offset.status;
  const stRest: Status = o.offset.status === 'measured' ? 'derived' : 'estimated';
  return [
    { openingId, field: 'offA', pos: at(geom.start / 2), value: Math.round(geom.start), status: fromA ? stOff : stRest },
    { openingId, field: 'width', pos: at((geom.start + geom.end) / 2), value: Math.round(geom.end - geom.start), status: o.width.status },
    { openingId, field: 'offB', pos: at((geom.end + geom.L) / 2), value: Math.round(geom.L - geom.end), status: !fromA ? stOff : stRest },
  ];
}

export function hitOpeningDim(floor: Floor, openingId: string, p: Pt, pxMm: number, radiusPx = 30): OpeningDimLabel | null {
  let best: { l: OpeningDimLabel; d: number } | null = null;
  for (const l of openingDimLabels(floor, openingId, pxMm)) {
    const d = dist(l.pos, p);
    if (d <= radiusPx * pxMm && (!best || d < best.d)) best = { l, d };
  }
  return best?.l ?? null;
}
