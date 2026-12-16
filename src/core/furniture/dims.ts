import { roomAtPoint } from '../geometry/rooms';
import { dist, segmentIntersection, type Pt } from '../geometry/vec';
import type { Floor, Furniture } from '../model/types';
import { faceOf, wallFaces } from './walls';

export type DimSide = 'front' | 'back' | 'left' | 'right';
export interface FDim { side: DimSide; from: Pt; to: Pt; value: number; pos: Pt; /** jednotkový směr od položky ke zdi */ dir: Pt }

const rad = (d: number) => (d * Math.PI) / 180;
/** Směry stran položky ve světových souřadnicích: front = +y místního systému. */
export function sideDir(rotation: number, side: DimSide): Pt {
  const c = Math.cos(rad(rotation)), s = Math.sin(rad(rotation));
  const m: Record<DimSide, Pt> = { front: { x: -s, y: c }, back: { x: s, y: -c }, right: { x: c, y: s }, left: { x: -c, y: -s } };
  return m[side];
}

/** Kóty od okrajů položky ke zdem místnosti ve čtyřech směrech (stran, které zeď nezasáhne, nejsou). */
export function furnitureDims(floor: Floor, f: Pick<Furniture, 'x' | 'y' | 'w' | 'd' | 'rotation'>): FDim[] {
  const room = roomAtPoint(floor, f);
  if (!room) return [];
  const out: FDim[] = [];
  for (const side of ['front', 'back', 'left', 'right'] as DimSide[]) {
    const dir = sideDir(f.rotation, side);
    const half = side === 'front' || side === 'back' ? f.d / 2 : f.w / 2;
    const from = { x: f.x + dir.x * half, y: f.y + dir.y * half };
    const far = { x: from.x + dir.x * 1e6, y: from.y + dir.y * 1e6 };
    let hit: { p: Pt; d: number } | null = null;
    const poly = room.polygon;
    for (let i = 0; i < poly.length; i++) {
      const h = segmentIntersection(from, far, poly[i]!, poly[(i + 1) % poly.length]!);
      if (!h) continue;
      const d = dist(from, h.p);
      if (!hit || d < hit.d) hit = { p: h.p, d };
    }
    if (!hit || hit.d < 1) continue;
    out.push({ side, from, to: hit.p, value: Math.round(hit.d), pos: { x: (from.x + hit.p.x) / 2, y: (from.y + hit.p.y) / 2 }, dir });
  }
  return out;
}

/** Kóta, jejíž popisek leží pod bodem (poloměr `radiusPx` při 1 px = `pxMm`). */
export function hitFurnitureDim(dims: FDim[], p: Pt, pxMm: number, radiusPx = 30): FDim | null {
  let best: { d: FDim; dd: number } | null = null;
  for (const d of dims) {
    const dd = dist(d.pos, p);
    if (dd <= radiusPx * pxMm && (!best || dd < best.dd)) best = { d, dd };
  }
  return best?.d ?? null;
}

/**
 * Přepis kóty číslem: položka se posune tak, aby odstup na dané straně byl `value`.
 * Přilepená položka zůstane přilepená, když se posouvá podél zdi; posun od zdi / ke zdi ji odlepí.
 */
export function moveForGap(floor: Floor, f: Furniture, dim: FDim, value: number): Pick<Furniture, 'x' | 'y' | 'wall'> {
  const delta = dim.value - value;
  const x = Math.round(f.x + dim.dir.x * delta), y = Math.round(f.y + dim.dir.y * delta);
  if (!f.wall) return { x, y, wall: null };
  const face = faceOf(wallFaces(floor), f.wall.id, f.wall.side ?? 'L');
  if (!face || Math.abs(dim.dir.x * face.n.x + dim.dir.y * face.n.y) > 0.5) return { x, y, wall: null };
  const offset = Math.round(f.wall.offset + (dim.dir.x * face.u.x + dim.dir.y * face.u.y) * delta);
  return { x, y, wall: { ...f.wall, offset } };
}
