import { computeOpenings } from '../geometry/openings';
import { namedRooms } from '../geometry/rooms';
import { nearestWall, hitOpening } from '../geometry/openings';
import { centroid, type Pt } from '../geometry/vec';
import type { Annotation, Floor } from '../model/types';

type Anchor = NonNullable<Annotation['anchor']>;

/** Referenční bod prvku, ke kterému je poznámka ukotvená: střed zdi / střed otvoru / těžiště místnosti. */
export function anchorRef(floor: Floor, type: Anchor['type'], id: string): Pt | null {
  if (type === 'wall') {
    const w = floor.walls.find((x) => x.id === id);
    const a = w && floor.nodes.find((n) => n.id === w.a), b = w && floor.nodes.find((n) => n.id === w.b);
    return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
  }
  if (type === 'opening') {
    const g = computeOpenings(floor).find((o) => o.id === id);
    if (!g) return null;
    const t = (g.start + g.end) / 2;
    return { x: g.a.x + g.u.x * t, y: g.a.y + g.u.y * t };
  }
  const r = namedRooms(floor).find((x) => x.record?.id === id);
  return r ? centroid(r.polygon) : null;
}

/** Ukotvení pro bod, na který se poznámka pustila: otvor, pak zeď, pak pojmenovaná místnost; jinak null. */
export function findAnchor(floor: Floor, p: Pt, tol: number): Anchor | null {
  let hit: { type: Anchor['type']; id: string } | null = null;
  const op = hitOpening(floor, p, tol);
  if (op) hit = { type: 'opening', id: op };
  else {
    const w = nearestWall(floor, p, tol * 0.5);
    if (w) hit = { type: 'wall', id: w.wallId };
    else {
      const r = namedRooms(floor).filter((x) => x.record && pointIn(p, x.polygon)).sort((a, b) => a.area - b.area)[0];
      if (r?.record) hit = { type: 'room', id: r.record.id };
    }
  }
  if (!hit) return null;
  const ref = anchorRef(floor, hit.type, hit.id);
  return ref ? { ...hit, offset: { x: Math.round(p.x - ref.x), y: Math.round(p.y - ref.y) } } : null;
}

function pointIn(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * Po změně výkresu přepočítá polohu ukotvených poznámek (jedou s prvkem). Poloha je jen odvozená mezipaměť,
 * do historie se nepíše; poznámce, jejíž prvek zanikl, se ukotvení zruší a zůstane, kde je.
 */
export function syncAnnotations(floor: Floor): void {
  const list = floor.annotations;
  if (!list?.some((a) => a.anchor)) return;
  for (const a of list) {
    if (!a.anchor) continue;
    const ref = anchorRef(floor, a.anchor.type, a.anchor.id);
    if (!ref) { a.anchor = null; continue; }
    const p = { x: Math.round(ref.x + a.anchor.offset.x), y: Math.round(ref.y + a.anchor.offset.y) };
    if (a.kind === 'callout') a.leaderTo = p; else { a.x = p.x; a.y = p.y; }
  }
}
