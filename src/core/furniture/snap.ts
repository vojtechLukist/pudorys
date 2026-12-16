import { computeWallGeometry } from '../geometry/walls';
import { dot, sub, type Pt } from '../geometry/vec';
import type { Floor, Furniture } from '../model/types';
import { furnitureCorners, normAngle } from './geometry';
import { attachedPose, wallFaces, type WallFace } from './walls';

export interface Guide { from: Pt; to: Pt }
export interface SnapIn { id?: string; w: number; d: number; rotation: number; shape?: 'rect' | 'circle' }
export interface SnapOpts { tol: number; grid: number; faces?: WallFace[]; /** přichytávat ke zdem (výchozí ano) */ walls?: boolean }
export interface PoseSnap {
  x: number; y: number; rotation: number;
  wall: NonNullable<Furniture['wall']> | null;
  guides: Guide[];
}

const rad = (d: number) => (d * Math.PI) / 180;
/** Poloviční rozměr otočeného obdélníku ve směru jednotkového vektoru n. */
export function halfExtent(f: SnapIn, n: Pt): number {
  const c = Math.cos(rad(f.rotation)), s = Math.sin(rad(f.rotation));
  return Math.abs(n.x * c + n.y * s) * (f.w / 2) + Math.abs(-n.x * s + n.y * c) * (f.d / 2);
}

interface Box { l: number; r: number; t: number; b: number }
const boxOf = (f: Furniture): Box => {
  const cs = furnitureCorners(f);
  return { l: Math.min(...cs.map((p) => p.x)), r: Math.max(...cs.map((p) => p.x)), t: Math.min(...cs.map((p) => p.y)), b: Math.max(...cs.map((p) => p.y)) };
};

/** Přichytí jednu osu: hrany a střed položky ke hranám a středům ostatních. Vrací posun a vodicí čáru. */
function alignAxis(axis: 'x' | 'y', c: number, half: number, others: Box[], me: { lo: number; hi: number }, tol: number): { delta: number; guide: Guide } | null {
  let best: { delta: number; guide: Guide } | null = null;
  const feats = [c - half, c, c + half];
  for (const o of others) {
    const [lo, hi] = axis === 'x' ? [o.l, o.r] : [o.t, o.b];
    for (const line of [lo, (lo + hi) / 2, hi]) {
      for (const f of feats) {
        const d = line - f;
        if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.delta))) {
          const [olo, ohi] = axis === 'x' ? [o.t, o.b] : [o.l, o.r];
          const a = Math.min(olo, me.lo), z = Math.max(ohi, me.hi);
          best = { delta: d, guide: axis === 'x' ? { from: { x: line, y: a }, to: { x: line, y: z } } : { from: { x: a, y: line }, to: { x: z, y: line } } };
        }
      }
    }
  }
  return best;
}

/**
 * Přichycení položky při tažení / vkládání. Nejdřív zdi (otočí se zády ke zdi, přilepí k líci a jezdí po něm,
 * přichytí se k rohům), jinak zarovnání hran na ostatní položky a mřížka. `raw` = požadovaný střed.
 */
export function snapFurniturePose(floor: Floor, f: SnapIn, raw: Pt, o: SnapOpts): PoseSnap {
  const guides: Guide[] = [];
  const others = floor.layers.furniture.filter((x) => x.id !== f.id).map(boxOf);
  const faces = o.faces ?? wallFaces(floor, computeWallGeometry(floor));

  // 1) zeď: nejbližší líc, ke kterému se položka svým okrajem blíží
  let best: { face: WallFace; gap: number; t: number } | null = null;
  if (o.walls !== false) for (const face of faces) {
    const rel = sub(raw, face.origin);
    const dn = dot(rel, face.n) - face.s;           // vzdálenost středu od líce dovnitř
    const t = dot(rel, face.u);
    if (dn < 0 || t < face.t0 - o.tol || t > face.t1 + o.tol) continue;
    const gap = dn - halfExtent(f, face.n);
    if (gap <= o.tol && (!best || Math.abs(gap) < Math.abs(best.gap))) best = { face, gap, t };
  }
  if (best) {
    const { face } = best;
    const half = f.w / 2;
    let t = best.t;
    const lo = face.t0 + half, hi = face.t1 - half;
    if (hi < lo) t = (face.t0 + face.t1) / 2;
    else {
      t = Math.min(hi, Math.max(lo, t));
      // roh: líc položky na líc kolmé zdi
      if (Math.abs(t - lo) <= o.tol) t = lo; else if (Math.abs(t - hi) <= o.tol) t = hi;
      else {
        // zarovnání hran na jiné položky podél zdi (jen u zdí rovnoběžných s osami)
        const axis = Math.abs(face.u.x) > 0.999 ? 'x' : Math.abs(face.u.y) > 0.999 ? 'y' : null;
        let done = false;
        if (axis) {
          const p0 = attachedPose(face, t, f.d);
          const c = axis === 'x' ? p0.x : p0.y;
          const al = alignAxis(axis, c, half, others, axis === 'x' ? { lo: p0.y - f.d / 2, hi: p0.y + f.d / 2 } : { lo: p0.x - f.d / 2, hi: p0.x + f.d / 2 }, o.tol);
          if (al) { t = Math.min(hi, Math.max(lo, t + al.delta * (face.u.x + face.u.y))); guides.push(al.guide); done = true; }
        }
        if (!done && o.grid > 0) t = Math.min(hi, Math.max(lo, Math.round((t - half - face.t0) / o.grid) * o.grid + face.t0 + half));
      }
    }
    const pose = attachedPose(face, t, f.d);
    return { ...pose, wall: { id: face.wallId, offset: Math.round(t), side: face.side }, guides };
  }

  // 2) volně: hrany na ostatní položky, jinak hrana na mřížku
  const r = normAngle(f.rotation);
  const hx = halfExtent({ ...f, rotation: r }, { x: 1, y: 0 }), hy = halfExtent({ ...f, rotation: r }, { x: 0, y: 1 });
  let x = raw.x, y = raw.y;
  const ax = alignAxis('x', x, hx, others, { lo: y - hy, hi: y + hy }, o.tol);
  if (ax) { x += ax.delta; guides.push(ax.guide); } else if (o.grid > 0) x = Math.round((x - hx) / o.grid) * o.grid + hx;
  const ay = alignAxis('y', y, hy, others, { lo: x - hx, hi: x + hx }, o.tol);
  if (ay) { y += ay.delta; guides.push(ay.guide); } else if (o.grid > 0) y = Math.round((y - hy) / o.grid) * o.grid + hy;
  return { x: Math.round(x), y: Math.round(y), rotation: Math.round(r), wall: null, guides };
}
