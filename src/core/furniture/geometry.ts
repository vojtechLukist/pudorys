import type { Pt } from '../geometry/vec';
import type { Floor, Furniture } from '../model/types';

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Převod bodu do místních souřadnic položky (střed = 0, osa y = „front“). */
export function toLocal(f: Pick<Furniture, 'x' | 'y' | 'rotation'>, p: Pt): Pt {
  const dx = p.x - f.x, dy = p.y - f.y, c = Math.cos(rad(-f.rotation)), s = Math.sin(rad(-f.rotation));
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}
export function fromLocal(f: Pick<Furniture, 'x' | 'y' | 'rotation'>, p: Pt): Pt {
  const c = Math.cos(rad(f.rotation)), s = Math.sin(rad(f.rotation));
  return { x: f.x + p.x * c - p.y * s, y: f.y + p.x * s + p.y * c };
}

/** Rohy obdélníku položky ve světových mm (po směru hodinových ručiček od levého horního). */
export function furnitureCorners(f: Furniture): Pt[] {
  const hw = f.w / 2, hd = f.d / 2;
  return [{ x: -hw, y: -hd }, { x: hw, y: -hd }, { x: hw, y: hd }, { x: -hw, y: hd }].map((p) => fromLocal(f, p));
}

/** Leží bod uvnitř položky (kruh = elipsa)? `tol` rozšiřuje obrys (malé položky se hůř trefují). */
export function pointInFurniture(f: Furniture, p: Pt, tol = 0): boolean {
  const l = toLocal(f, p), hw = f.w / 2 + tol, hd = f.d / 2 + tol;
  if (f.shape === 'circle') return (l.x / hw) ** 2 + (l.y / hd) ** 2 <= 1;
  return Math.abs(l.x) <= hw && Math.abs(l.y) <= hd;
}

/** Horní položka pod bodem (poslední v seznamu je nahoře). */
export function furnitureAt(floor: Floor, p: Pt, tol = 0): Furniture | null {
  const l = floor.layers.furniture;
  for (let i = l.length - 1; i >= 0; i--) if (pointInFurniture(l[i]!, p, tol)) return l[i]!;
  return null;
}

/** Úhel na rozsah 0 ≤ a < 360, volitelně přichycený na násobky `step` (výchozí 15°). */
export function normAngle(deg: number, step = 0): number {
  const a = step > 0 ? Math.round(deg / step) * step : deg;
  return ((a % 360) + 360) % 360;
}
