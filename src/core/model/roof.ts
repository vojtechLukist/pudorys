import { nextId } from './project';
import type { Command } from './history';
import type { Floor, RoofPlane } from './types';

/** Příkazy nad střešními rovinami (undo/redo přes stejnou History). Výšky ani vrstevnice se neukládají. */
export function addRoofPlaneCommand(floor: Floor, plane: Omit<RoofPlane, 'id'> & { id?: string }): Command {
  const full = { ...plane, id: plane.id ?? nextId(floor, 'roofPlanes') } as RoofPlane;
  return { label: 'Přidat šikminu', ops: [{ t: 'add', coll: 'roofPlanes', item: full, index: (floor.roofPlanes ?? []).length }] };
}

export function patchRoofPlaneCommand(floor: Floor, id: string, after: Partial<Omit<RoofPlane, 'id'>>): Command {
  const cur = (floor.roofPlanes ?? []).find((p) => p.id === id) as unknown as Record<string, unknown> | undefined;
  if (!cur) return { label: 'Úprava šikminy', ops: [] };
  const before: Record<string, unknown> = {};
  for (const k of Object.keys(after)) before[k] = structuredClone(cur[k]);
  return { label: 'Úprava šikminy', ops: [{ t: 'patch', coll: 'roofPlanes', id, before, after: structuredClone(after) as Record<string, unknown> }] };
}

export function removeRoofPlaneCommand(floor: Floor, id: string): Command {
  const list = floor.roofPlanes ?? [];
  const index = list.findIndex((p) => p.id === id);
  if (index < 0) return { label: 'Smazat šikminu', ops: [] };
  return { label: 'Smazat šikminu', ops: [{ t: 'remove', coll: 'roofPlanes', item: structuredClone(list[index]!), index }] };
}

/** Úprava vlastností patra (rovný strop, výšky vrstevnic). `undefined` volitelné pole odstraní. */
export function setFloorCommand(floor: Floor, after: Partial<Pick<Floor, 'ceilingHeight' | 'ceilingArea' | 'noFlatCeiling' | 'heightContours'>>): Command {
  const cur = floor as unknown as Record<string, unknown>;
  const before: Record<string, unknown> = {};
  for (const k of Object.keys(after)) before[k] = structuredClone(cur[k]);
  return { label: 'Úprava patra', ops: [{ t: 'floor', before, after: structuredClone(after) as Record<string, unknown> }] };
}
