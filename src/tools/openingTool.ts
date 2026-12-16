import { dist, type Pt } from '../core/geometry/vec';
import { nearestWall } from '../core/geometry/openings';
import { addOpeningCommand } from '../core/model/commands';
import type { Command } from '../core/model/history';
import { OPENING_PRESETS, type Floor, type OpeningKind } from '../core/model/types';

export interface OpeningToolHost {
  floor(): Floor;
  execute(cmd: Command): void;
  snapTol(): number;
  grid(): number;
  /** po vložení: id nového otvoru (UI přepne na Výběr a vybere ho) */
  onPlaced(openingId: string): void;
}

export interface OpeningPreview { wallId: string; start: number; width: number; kind: OpeningKind }

/** Poloha (začátek) otvoru šířky `width` na zdi délky `L` pro kurzor v poloze `along`. */
export function snapStart(along: number, width: number, L: number, grid: number, tol: number): number {
  let start = along - width / 2;
  if (start <= tol) start = 0;                           // přichycení k rohu A
  else if (L - (start + width) <= tol) start = L - width; // přichycení k rohu B
  else if (grid > 0) start = Math.round(start / grid) * grid;
  return Math.round(Math.max(0, Math.min(start, Math.max(0, L - width))));
}

/** Nástroj Okno / Dveře / Otvor: kurzor ukáže, kam se otvor vloží; puštění ho vloží. */
export class OpeningTool {
  kind: OpeningKind = 'window';
  preview: OpeningPreview | null = null;
  constructor(private host: OpeningToolHost) {}

  move(raw: Pt): void {
    const f = this.host.floor();
    const hit = nearestWall(f, raw, this.host.snapTol());
    if (!hit) { this.preview = null; return; }
    const w = f.walls.find((x) => x.id === hit.wallId)!;
    const a = f.nodes.find((n) => n.id === w.a)!, b = f.nodes.find((n) => n.id === w.b)!;
    const width = OPENING_PRESETS[this.kind].width;
    this.preview = { wallId: w.id, start: snapStart(hit.along, width, dist(a, b), this.host.grid(), this.host.snapTol()), width, kind: this.kind };
  }

  up(raw: Pt): void {
    this.move(raw);
    const p = this.preview;
    if (!p) return;
    this.host.execute(addOpeningCommand(this.host.floor(), p.wallId, p.kind, p.start));
    const f = this.host.floor();
    this.preview = null;
    this.host.onPlaced(f.openings[f.openings.length - 1]!.id);
  }

  cancel(): void { this.preview = null; }
}
