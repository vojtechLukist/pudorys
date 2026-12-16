import { snapPoint, type SnapResult } from '../core/geometry/snap';
import { dist, type Pt } from '../core/geometry/vec';
import { parseCm, typeCm } from '../core/units';
import { drawWallCommand, type DrawWallOptions } from '../core/model/commands';
import type { Command } from '../core/model/history';
import type { Floor } from '../core/model/types';

export interface WallToolHost {
  floor(): Floor;
  execute(cmd: Command): void;
  /** px → mm podle aktuálního zoomu */
  snapTol(): number;
  grid(): number;
  options(): DrawWallOptions;
}

export interface WallPreview {
  a: Pt; b: Pt; length: number; angleDeg: number; typed: boolean; snap: SnapResult | null;
}

const MIN_LEN = 50; // mm – kratší tah se bere jako klepnutí

/**
 * Nástroj Zeď jako stavový automat: nečinný → kreslí řetěz (anchor). Nezná plátno ani DOM;
 * dostává body ve světových mm a mění model jen přes příkazy.
 */
export class WallTool {
  anchor: Pt | null = null;
  private chainStart: Pt | null = null;
  private cursor: Pt | null = null;
  private lastDir: Pt = { x: 1, y: 0 };
  private downAt: Pt | null = null;
  private startedByDown = false;
  typed = '';
  /** kolik mm je jedna napsaná jednotka (UI: 10 = centimetry) */
  unit = 1;
  snap: SnapResult | null = null;

  constructor(private host: WallToolHost) {}

  get active(): boolean { return this.anchor !== null; }

  move(raw: Pt): void {
    this.snap = snapPoint(this.host.floor(), raw, {
      tol: this.host.snapTol(), grid: this.host.grid(), anchor: this.anchor,
    });
    this.cursor = this.snap.pt;
    if (this.anchor && dist(this.anchor, this.cursor) > 0) {
      const l = dist(this.anchor, this.cursor);
      this.lastDir = { x: (this.cursor.x - this.anchor.x) / l, y: (this.cursor.y - this.anchor.y) / l };
    }
  }

  down(raw: Pt): void {
    this.move(raw);
    this.downAt = this.cursor;
    this.startedByDown = false;
    if (!this.anchor) {
      this.anchor = this.cursor;
      this.chainStart = this.cursor;
      this.startedByDown = true;
      this.typed = '';
    }
  }

  up(raw: Pt): void {
    this.move(raw);
    if (!this.anchor || !this.cursor) return;
    // klepnutí, které právě založilo počátek: čeká se na další bod
    if (this.startedByDown && this.downAt && dist(this.downAt, this.cursor) < MIN_LEN) return;
    this.commitTo(this.cursor);
  }

  /** Číslice, desetinná čárka se ignoruje (celé mm). */
  type(ch: string): void {
    if (!this.anchor) return;
    if (this.unit === 1) { if (/^\d$/.test(ch) && this.typed.length < 6) this.typed += ch; }
    else this.typed = typeCm(this.typed, ch);
  }
  backspace(): void { this.typed = this.typed.slice(0, -1); }

  private typedLength(): number {
    return this.unit === 1 ? parseInt(this.typed || '0', 10) : parseCm(this.typed);
  }

  /** Enter: zeď přesně zadané délky ve směru ke kurzoru. */
  enter(): void {
    if (!this.anchor) return;
    const L = this.typedLength();
    if (!(L >= 1)) return;
    const d = this.direction();
    const end = { x: Math.round(this.anchor.x + d.x * L), y: Math.round(this.anchor.y + d.y * L) };
    this.commitTo(end);
  }

  /** Ukončí řetěz (dvojklepnutí / „Další zeď“ / Esc). */
  finish(): void {
    this.anchor = null; this.chainStart = null; this.typed = ''; this.startedByDown = false; this.downAt = null;
  }

  preview(): WallPreview | null {
    if (!this.anchor || !this.cursor) return null;
    let b = this.cursor;
    const typed = this.typed !== '';
    if (typed) {
      const L = this.typedLength() || 0;
      const d = this.direction();
      b = { x: Math.round(this.anchor.x + d.x * L), y: Math.round(this.anchor.y + d.y * L) };
    }
    const length = Math.round(dist(this.anchor, b));
    const angleDeg = Math.round((Math.atan2(-(b.y - this.anchor.y), b.x - this.anchor.x) * 180) / Math.PI * 10) / 10;
    return { a: this.anchor, b, length, angleDeg, typed, snap: this.snap };
  }

  private direction(): Pt {
    if (this.anchor && this.cursor && dist(this.anchor, this.cursor) > 0) {
      const l = dist(this.anchor, this.cursor);
      return { x: (this.cursor.x - this.anchor.x) / l, y: (this.cursor.y - this.anchor.y) / l };
    }
    return this.lastDir;
  }

  private commitTo(end: Pt): void {
    const a = this.anchor!;
    if (dist(a, end) < 1) return;
    const floor = this.host.floor();
    const startNode = this.chainStart ? floor.nodes.find((n) => n.x === this.chainStart!.x && n.y === this.chainStart!.y) : undefined;
    this.host.execute(drawWallCommand(floor, a, end, this.host.options()));
    const after = this.host.floor();
    const closes = !!this.chainStart && end.x === this.chainStart.x && end.y === this.chainStart.y
      && (startNode !== undefined || after.nodes.some((n) => n.x === end.x && n.y === end.y));
    this.typed = '';
    this.startedByDown = false;
    if (closes) { this.finish(); return; }
    this.anchor = end;
    this.cursor = end;
  }
}
