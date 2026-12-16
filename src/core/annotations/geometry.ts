import { distToSegment, type Pt } from '../geometry/vec';
import type { Annotation, Floor } from '../model/types';

/** Odhad šířky řádku v mm (bez měření písma, aby kreslení, hit-test i rozložení výkresu dávaly totéž). */
export function lineWidth(line: string, size: number, bold: boolean): number {
  let w = 0;
  for (const ch of line) {
    if (ch === ' ') w += 0.28;
    else if ('il.,:;|!\'`'.includes(ch)) w += 0.27;
    else if ('fjrt()[]-/'.includes(ch)) w += 0.36;
    else if ('mwMW'.includes(ch)) w += 0.82;
    else if (ch >= 'A' && ch <= 'Z') w += 0.68;
    else if (ch >= '0' && ch <= '9') w += 0.56;
    else w += 0.54;
  }
  return w * size * (bold ? 1.07 : 1);
}

export const LINE_GAP = 1.25;

export interface NoteBox { lines: string[]; w: number; h: number; pad: number }

/** Rozměr rámečku poznámky (mm) včetně vnitřního okraje. */
export function noteBox(a: Pick<Annotation, 'text' | 'size' | 'bold'>): NoteBox {
  const lines = (a.text || ' ').split('\n');
  const pad = a.size * 0.3;
  const w = Math.max(...lines.map((l) => lineWidth(l, a.size, a.bold)), a.size * 0.5) + 2 * pad;
  const h = lines.length * a.size * LINE_GAP + 2 * pad - a.size * (LINE_GAP - 1);
  return { lines, w, h, pad };
}

const rot = (p: Pt, deg: number): Pt => { const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }; };

/** Čtyři rohy rámečku ve světových souřadnicích (po směru: vlevo nahoře, vpravo nahoře, vpravo dole, vlevo dole). */
export function noteCorners(a: Pick<Annotation, 'text' | 'size' | 'bold' | 'x' | 'y' | 'rotation'>, at: Pt = a): Pt[] {
  const b = noteBox(a);
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => {
    const q = rot({ x: (i * b.w) / 2, y: (j * b.h) / 2 }, a.rotation);
    return { x: at.x + q.x, y: at.y + q.y };
  });
}

/** Do souřadnic poznámky (střed, osy otočené o rotation). */
export function toLocal(a: Pick<Annotation, 'x' | 'y' | 'rotation'>, p: Pt, at: Pt = a): Pt {
  return rot({ x: p.x - at.x, y: p.y - at.y }, -a.rotation);
}

export type NoteHit = { id: string; part: 'body' | 'tip' };

/** Je poznámka vidět (vrstvy)? Pracovní poznámky mají vlastní přepínač. */
export const noteVisible = (a: Annotation, showNotes: boolean, showWork: boolean): boolean => (a.kind === 'workNote' ? showWork : showNotes);

/**
 * Poznámka pod bodem (poslední vložená je nahoře). Konec šipky vybrané poznámky má přednost.
 * `tol` je rezerva v mm kolem rámečku (dotyk).
 */
export function noteAt(floor: Floor, p: Pt, tol: number, o: { showNotes?: boolean; showWork?: boolean; selectedId?: string | null } = {}): NoteHit | null {
  const list = floor.annotations ?? [];
  const sel = list.find((a) => a.id === o.selectedId);
  if (sel?.leaderTo && Math.hypot(p.x - sel.leaderTo.x, p.y - sel.leaderTo.y) <= tol * 1.4) return { id: sel.id, part: 'tip' };
  for (let i = list.length - 1; i >= 0; i--) {
    const a = list[i]!;
    if (!noteVisible(a, o.showNotes ?? true, o.showWork ?? true)) continue;
    const b = noteBox(a), q = toLocal(a, p);
    if (Math.abs(q.x) <= b.w / 2 + tol && Math.abs(q.y) <= b.h / 2 + tol) return { id: a.id, part: 'body' };
    if (a.kind === 'callout' && a.leaderTo) {
      const tip = a.leaderTo;
      if (Math.hypot(p.x - tip.x, p.y - tip.y) <= tol * 0.8) return { id: a.id, part: 'tip' };
      if (distToSegment(p, a, tip).d <= tol * 0.4) return { id: a.id, part: 'body' };
    }
  }
  return null;
}

/** Bod, kde šipka vychází z rámečku (průsečík spojnice střed → hrot s okrajem). */
export function leaderStart(a: Annotation, tip: Pt, at: Pt = a): Pt {
  const b = noteBox(a), q = toLocal(a, tip, at);
  const k = Math.max(Math.abs(q.x) / (b.w / 2), Math.abs(q.y) / (b.h / 2));
  if (k <= 1) return at;
  const e = rot({ x: q.x / k, y: q.y / k }, a.rotation);
  return { x: at.x + e.x, y: at.y + e.y };
}

/** Obálka tištěných poznámek (rozšiřuje list výkresu); null, když žádné nejsou. */
export function printedNotesBounds(floor: Floor): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let b: { minX: number; minY: number; maxX: number; maxY: number } | null = null;
  const grow = (p: Pt) => { b = b ? { minX: Math.min(b.minX, p.x), minY: Math.min(b.minY, p.y), maxX: Math.max(b.maxX, p.x), maxY: Math.max(b.maxY, p.y) } : { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }; };
  for (const a of floor.annotations ?? []) {
    if (!a.print || a.kind === 'workNote') continue;
    noteCorners(a).forEach(grow);
    if (a.kind === 'callout' && a.leaderTo) grow(a.leaderTo);
  }
  return b;
}
