import {
  History, addOpeningCommand, createFloor, drawWallCommand, setOpeningCommand, setRoomCommand, setWallLengthCommand,
  type Floor, type OpeningKind,
} from '../core/model';
import { nearestWall } from '../core/geometry/openings';

/** Ukázkový půdorys pro design: obývák, kuchyň a koupelna, okna a dveře, část kót změřená. */
export function sampleFloor(): Floor {
  const h = new History(createFloor());
  const ext = { type: 'loadBearing' as const, thickness: 300 };
  const P = [{ x: 0, y: 0 }, { x: 9000, y: 0 }, { x: 9000, y: 6000 }, { x: 0, y: 6000 }, { x: 0, y: 0 }];
  for (let i = 0; i < 4; i++) h.execute(drawWallCommand(h.floor, P[i]!, P[i + 1]!, ext));
  h.execute(drawWallCommand(h.floor, { x: 5400, y: 0 }, { x: 5400, y: 6000 }, { type: 'partition', thickness: 150 }));
  h.execute(drawWallCommand(h.floor, { x: 5400, y: 3200 }, { x: 9000, y: 3200 }, { type: 'drywall', thickness: 100 }));

  const at = (kind: OpeningKind, x: number, y: number, width: number, extra: { sill?: number; height?: number } = {}) => {
    const hit = nearestWall(h.floor, { x, y }, 200);
    if (!hit) throw new Error(`žádná zeď u ${x},${y}`);
    h.execute(addOpeningCommand(h.floor, hit.wallId, kind, Math.max(0, hit.along - width / 2), { width, ...extra }));
    const id = h.floor.openings[h.floor.openings.length - 1]!.id;
    h.execute(setOpeningCommand(h.floor, id, { width }));
  };
  at('window', 1800, 0, 1800);
  at('window', 4200, 6000, 1500);
  at('window', 7200, 0, 1500);
  at('window', 8000, 6000, 600);
  at('balconyDoor', 2000, 6000, 900);
  at('door', 5400, 1500, 900);
  at('door', 5400, 4400, 800);
  at('door', 4400, 0, 1000);

  const rooms: [number, number, string][] = [[2700, 3000, 'Obývák'], [7200, 1600, 'Kuchyň'], [7200, 4600, 'Koupelna']];
  for (const [x, y, name] of rooms) h.execute(setRoomCommand(h.floor, { x, y }, { name }));

  // část kót změřená (zbytek zůstává odhad)
  for (const w of h.floor.walls) {
    const a = h.floor.nodes.find((n) => n.id === w.a)!, b = h.floor.nodes.find((n) => n.id === w.b)!;
    const len = Math.round(Math.hypot(a.x - b.x, a.y - b.y));
    if (len >= 5000) h.execute(setWallLengthCommand(h.floor, w.id, len, 'both'));
  }
  return h.floor;
}
