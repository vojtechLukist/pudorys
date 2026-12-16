import { collectionOf } from './project';
import type { Collection, Floor } from './types';

/**
 * Elementární operace nad kolekcemi patra. Každá je přesně vratná, takže příkaz = seznam operací
 * (historie jako seznam příkazů, ne kopie projektu) a jde ho serializovat do JSON.
 */
export type Op =
  | { t: 'add'; coll: Collection; item: { id: string }; index: number }
  | { t: 'remove'; coll: Collection; item: { id: string }; index: number }
  | { t: 'patch'; coll: Collection; id: string; before: Record<string, unknown>; after: Record<string, unknown> }
  /** úprava vlastností samotného patra (rovný strop, vrstevnice) */
  | { t: 'floor'; before: Record<string, unknown>; after: Record<string, unknown> };

export interface Command {
  label: string;
  ops: Op[];
}

function list(floor: Floor, coll: Collection): { id: string }[] {
  return collectionOf(floor, coll);
}

/** Hodnota `undefined` vlastnost patra odstraní (volitelná pole). */
function setFloor(floor: Floor, v: Record<string, unknown>): void {
  const f = floor as unknown as Record<string, unknown>;
  for (const [k, x] of Object.entries(structuredClone(v))) { if (x === undefined) delete f[k]; else f[k] = x; }
}

function apply(floor: Floor, op: Op): void {
  if (op.t === 'floor') { setFloor(floor, op.after); return; }
  const l = list(floor, op.coll);
  if (op.t === 'add') l.splice(op.index, 0, structuredClone(op.item));
  else if (op.t === 'remove') l.splice(l.findIndex((i) => i.id === op.item.id), 1);
  else Object.assign(l.find((i) => i.id === op.id)!, structuredClone(op.after));
}

function revert(floor: Floor, op: Op): void {
  if (op.t === 'floor') { setFloor(floor, op.before); return; }
  const l = list(floor, op.coll);
  if (op.t === 'add') l.splice(l.findIndex((i) => i.id === op.item.id), 1);
  else if (op.t === 'remove') l.splice(op.index, 0, structuredClone(op.item));
  else Object.assign(l.find((i) => i.id === op.id)!, structuredClone(op.before));
}

export function applyCommand(floor: Floor, cmd: Command): void {
  for (const op of cmd.ops) apply(floor, op);
}
export function revertCommand(floor: Floor, cmd: Command): void {
  for (let i = cmd.ops.length - 1; i >= 0; i--) revert(floor, cmd.ops[i]!);
}

/** Zpět/Znovu. Příkazy se vytvářejí vůči aktuálnímu stavu (viz commands.ts) a sem jen provádějí. */
export class History {
  private done: Command[] = [];
  private undone: Command[] = [];
  constructor(public floor: Floor) {}

  execute(cmd: Command): void {
    if (cmd.ops.length === 0) return;
    applyCommand(this.floor, cmd);
    this.done.push(cmd);
    this.undone = [];
  }
  get canUndo(): boolean { return this.done.length > 0; }
  get canRedo(): boolean { return this.undone.length > 0; }
  undo(): boolean {
    const c = this.done.pop();
    if (!c) return false;
    revertCommand(this.floor, c);
    this.undone.push(c);
    return true;
  }
  redo(): boolean {
    const c = this.undone.pop();
    if (!c) return false;
    applyCommand(this.floor, c);
    this.done.push(c);
    return true;
  }
  /** Serializovatelný seznam provedených příkazů. */
  get commands(): readonly Command[] { return this.done; }
}
