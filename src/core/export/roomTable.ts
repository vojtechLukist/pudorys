import { namedRooms } from '../geometry/rooms';
import type { Floor } from '../model/types';

export interface RoomRow { name: string; area: number; perimeter: number; height: number | null }
export interface RoomTable { rows: RoomRow[]; totalArea: number }

/** Tabulka místností (název, plocha m², obvod m, výška mm): seřazeno shora dolů, zleva doprava. */
export function roomTable(floor: Floor): RoomTable {
  const rooms = namedRooms(floor);
  const rows = rooms
    .map((r) => ({ r, c: r.polygon.reduce((s, p) => ({ x: s.x + p.x / r.polygon.length, y: s.y + p.y / r.polygon.length }), { x: 0, y: 0 }) }))
    .sort((p, q) => Math.round(p.c.y / 1000) - Math.round(q.c.y / 1000) || p.c.x - q.c.x)
    .map(({ r }, i) => ({
      name: r.record?.name?.trim() || `Místnost ${i + 1}`,
      area: Math.round(r.area * 100) / 100,
      perimeter: Math.round(r.perimeter * 100) / 100,
      height: r.record?.height ?? null,
    }));
  return { rows, totalArea: Math.round(rows.reduce((s, r) => s + r.area, 0) * 100) / 100 };
}
