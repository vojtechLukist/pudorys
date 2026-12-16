import { collectionOf, nextId } from './project';
import type { Command } from './history';
import { ANNOTATION_NAMES, type Annotation, type Floor } from './types';

/** Příkazy nad poznámkami (undo/redo přes stejnou History). */
export function addAnnotationCommand(floor: Floor, item: Omit<Annotation, 'id'> & { id?: string }): Command {
  const full = { ...item, id: item.id ?? nextId(floor, 'annotations') } as Annotation;
  return { label: 'Vložit: ' + ANNOTATION_NAMES[full.kind].toLowerCase(), ops: [{ t: 'add', coll: 'annotations', item: full, index: collectionOf(floor, 'annotations').length }] };
}

export function patchAnnotationCommand(floor: Floor, id: string, after: Partial<Annotation>): Command {
  const cur = collectionOf(floor, 'annotations').find((a) => a.id === id) as unknown as Record<string, unknown> | undefined;
  if (!cur) return { label: 'Úprava', ops: [] };
  const before: Record<string, unknown> = {};
  for (const k of Object.keys(after)) before[k] = structuredClone(cur[k]);
  return { label: 'Úprava poznámky', ops: [{ t: 'patch', coll: 'annotations', id, before, after: structuredClone(after) as Record<string, unknown> }] };
}

export function removeAnnotationCommand(floor: Floor, id: string): Command {
  const l = collectionOf(floor, 'annotations');
  const index = l.findIndex((a) => a.id === id);
  if (index < 0) return { label: 'Smazat', ops: [] };
  return { label: 'Smazat poznámku', ops: [{ t: 'remove', coll: 'annotations', item: structuredClone(l[index]!), index }] };
}
