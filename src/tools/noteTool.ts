import { findAnchor } from '../core/annotations/anchor';
import { noteAt } from '../core/annotations/geometry';
import type { Pt } from '../core/geometry/vec';
import { addAnnotationCommand, patchAnnotationCommand } from '../core/model/annotations';
import type { Command } from '../core/model/history';
import { NOTE_DEFAULTS, type Annotation, type AnnotationKind, type Floor } from '../core/model/types';

export interface NoteToolHost {
  floor(): Floor;
  execute(cmd: Command): void;
  snapTol(): number;
  layers(): { showNotes: boolean; showWork: boolean };
}

export type NoteResult = 'inserted' | 'selected' | 'moved' | 'none';

/**
 * Nástroj Poznámka: klepnutí do prázdna vloží poznámku vybraného typu, klepnutí na poznámku ji vybere, tažení ji posune
 * (u popisku s odkazem lze táhnout i konec šipky). Při tažení se model nemění; při puštění se provede jediný příkaz
 * a poznámka se ukotví na zeď / otvor / místnost pod ní.
 */
export class NoteTool {
  selectedId: string | null = null;
  /** typ vkládané poznámky */
  kind: AnnotationKind = 'label';
  /** tažená poznámka: živá poloha (střed rámečku, nebo konec šipky) */
  dragPos: { id: string; part: 'body' | 'tip'; x: number; y: number } | null = null;
  private grab: { id: string; part: 'body' | 'tip'; dx: number; dy: number; x0: number; y0: number; down: Pt } | null = null;

  constructor(private host: NoteToolHost) {}

  get selected(): Annotation | null { return this.host.floor().annotations?.find((a) => a.id === this.selectedId) ?? null; }
  get dragging(): boolean { return !!this.dragPos; }
  private tol(): number { return this.host.snapTol() * 0.5; }

  hitAt(p: Pt) {
    const l = this.host.layers();
    return noteAt(this.host.floor(), p, this.tol(), { ...l, selectedId: this.selectedId });
  }

  /** Stisk: zasáhne-li poznámku, vybere ji a připraví tažení. */
  down(p: Pt): boolean {
    const hit = this.hitAt(p);
    if (!hit) { this.grab = null; return false; }
    this.selectedId = hit.id;
    this.beginDrag(hit.id, hit.part, p);
    return true;
  }

  /** Začátek tažení (u dotyku ho spouští plátno, až se prst pohne). */
  beginDrag(id: string, part: 'body' | 'tip', p: Pt): void {
    const a = this.host.floor().annotations?.find((x) => x.id === id); if (!a) return;
    const o = part === 'tip' && a.leaderTo ? a.leaderTo : a;
    this.selectedId = id;
    this.grab = { id, part, dx: o.x - p.x, dy: o.y - p.y, x0: o.x, y0: o.y, down: p };
  }

  move(p: Pt): void {
    const g = this.grab; if (!g) return;
    if (!this.dragPos && Math.hypot(p.x - g.down.x, p.y - g.down.y) < this.tol() * 0.4) return;
    this.dragPos = { id: g.id, part: g.part, x: Math.round(p.x + g.dx), y: Math.round(p.y + g.dy) };
  }

  /** Puštění: dokončí tažení, nebo (bez tažení) vloží novou poznámku do prázdna. */
  up(p: Pt, canInsert = true): NoteResult {
    const d = this.dragPos, g = this.grab;
    this.dragPos = null; this.grab = null;
    if (d && g) { this.commitMove(d); return 'moved'; }
    if (g) return 'selected';
    if (!canInsert || this.hitAt(p)) return 'none';
    this.insert(p);
    return 'inserted';
  }

  /** Klepnutí prstem (stisk + puštění bez tažení). */
  tap(p: Pt, canInsert = true): NoteResult { this.down(p); return this.up(p, canInsert); }

  private commitMove(d: { id: string; part: 'body' | 'tip'; x: number; y: number }): void {
    const f = this.host.floor(), a = f.annotations?.find((x) => x.id === d.id); if (!a) return;
    const tol = this.host.snapTol();
    if (d.part === 'tip') { this.host.execute(patchAnnotationCommand(f, a.id, { leaderTo: { x: d.x, y: d.y }, anchor: findAnchor(f, d, tol) })); return; }
    if (a.kind === 'callout') { this.host.execute(patchAnnotationCommand(f, a.id, { x: d.x, y: d.y })); return; }
    this.host.execute(patchAnnotationCommand(f, a.id, { x: d.x, y: d.y, anchor: findAnchor(f, d, tol) }));
  }

  insert(p: Pt, kind: AnnotationKind = this.kind): void {
    const f = this.host.floor(), def = NOTE_DEFAULTS[kind], tol = this.host.snapTol();
    const at = { x: Math.round(p.x), y: Math.round(p.y) };
    const tip = { x: at.x + Math.round(def.size * 4), y: at.y + Math.round(def.size * 3) };
    this.host.execute(addAnnotationCommand(f, {
      kind, text: def.text, x: at.x, y: at.y, rotation: 0, size: def.size, bold: def.bold,
      anchor: kind === 'callout' ? findAnchor(f, tip, tol) : findAnchor(f, at, tol),
      leaderTo: kind === 'callout' ? tip : null, linkedToFloorName: false, print: def.print,
    }));
    const l = this.host.floor().annotations!;
    this.selectedId = l[l.length - 1]!.id;
  }

  cancel(): void { this.dragPos = null; this.grab = null; }
  /** Zahodí výběr, který už neplatí (poznámka smazána / Zpět). */
  validate(): void { if (this.selectedId && !this.selected) this.selectedId = null; }
}
