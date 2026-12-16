import { collectionOf, nextId } from './project';
import type { Command } from './history';
import type { Floor, Furniture } from './types';

/** Příkazy nad vrstvou nábytku (undo/redo přes stejnou History jako zdi). */
export function addFurnitureCommand(floor: Floor, item: Omit<Furniture, 'id'> & { id?: string }): Command {
  const full = { ...item, id: item.id ?? nextId(floor, 'furniture') } as Furniture;
  return { label: 'Vložit ' + full.name, ops: [{ t: 'add', coll: 'furniture', item: full, index: floor.layers.furniture.length }] };
}

export function patchFurnitureCommand(floor: Floor, id: string, after: Partial<Furniture>): Command {
  const cur = floor.layers.furniture.find((f) => f.id === id) as unknown as Record<string, unknown> | undefined;
  if (!cur) return { label: 'Úprava', ops: [] };
  const before: Record<string, unknown> = {};
  for (const k of Object.keys(after)) before[k] = structuredClone(cur[k]);
  return { label: 'Úprava ' + String(cur.name), ops: [{ t: 'patch', coll: 'furniture', id, before, after: structuredClone(after) as Record<string, unknown> }] };
}

export function removeFurnitureCommand(floor: Floor, id: string): Command {
  const index = collectionOf(floor, 'furniture').findIndex((f) => f.id === id);
  if (index < 0) return { label: 'Smazat', ops: [] };
  const item = structuredClone(floor.layers.furniture[index]!);
  return { label: 'Smazat ' + item.name, ops: [{ t: 'remove', coll: 'furniture', item, index }] };
}
