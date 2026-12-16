import { collectionOf, nextId } from './project';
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

/** Smazání roviny smaže i její střešní okna a vikýře (jinak by visely do prázdna). */
export function removeRoofPlaneCommand(floor: Floor, id: string): Command {
  const list = floor.roofPlanes ?? [];
  const index = list.findIndex((p) => p.id === id);
  if (index < 0) return { label: 'Smazat šikminu', ops: [] };
  const ops: Command['ops'] = [];
  for (const coll of ['roofOpenings', 'dormers'] as const) {
    const items = collectionOf(floor, coll) as { id: string; plane: string }[];
    items.forEach((it, i) => { if (it.plane === id) ops.push({ t: 'remove', coll, item: structuredClone(it), index: i }); });
  }
  // od konce, ať indexy při návratu sedí
  ops.sort((a, b) => (a.t === 'remove' && b.t === 'remove' && a.coll === b.coll ? b.index - a.index : 0));
  ops.push({ t: 'remove', coll: 'roofPlanes', item: structuredClone(list[index]!), index });
  return { label: 'Smazat šikminu', ops };
}

type PartColl = 'roofOpenings' | 'dormers' | 'obstacles';
/** Obecné příkazy pro střešní okna, vikýře a překážky. */
export function addPartCommand<T extends { id: string }>(floor: Floor, coll: PartColl, item: Omit<T, 'id'>, label: string): Command {
  const full = { ...item, id: nextId(floor, coll) } as unknown as T;
  return { label, ops: [{ t: 'add', coll, item: full, index: collectionOf(floor, coll).length }] };
}
export function patchPartCommand(floor: Floor, coll: PartColl, id: string, after: Record<string, unknown>, label: string): Command {
  const cur = (collectionOf(floor, coll) as unknown as Record<string, unknown>[]).find((i) => i.id === id);
  if (!cur) return { label, ops: [] };
  const before: Record<string, unknown> = {};
  for (const k of Object.keys(after)) before[k] = structuredClone(cur[k]);
  return { label, ops: [{ t: 'patch', coll, id, before, after: structuredClone(after) }] };
}
export function removePartCommand(floor: Floor, coll: PartColl, id: string, label: string): Command {
  const l = collectionOf(floor, coll);
  const index = l.findIndex((i) => i.id === id);
  if (index < 0) return { label, ops: [] };
  return { label, ops: [{ t: 'remove', coll, item: structuredClone(l[index]!), index }] };
}

/** Úprava vlastností patra (rovný strop, výšky vrstevnic). `undefined` volitelné pole odstraní. */
export function setFloorCommand(floor: Floor, after: Partial<Pick<Floor, 'ceilingHeight' | 'ceilingArea' | 'noFlatCeiling' | 'heightContours'>>): Command {
  const cur = floor as unknown as Record<string, unknown>;
  const before: Record<string, unknown> = {};
  for (const k of Object.keys(after)) before[k] = structuredClone(cur[k]);
  return { label: 'Úprava patra', ops: [{ t: 'floor', before, after: structuredClone(after) as Record<string, unknown> }] };
}
