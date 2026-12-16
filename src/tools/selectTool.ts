import { hitOpeningDim, type OpeningField } from '../core/geometry/dims';
import { hitTest, type Hit } from '../core/geometry/hit';
import { nearestWall, openingStart } from '../core/geometry/openings';
import { roomAtPoint } from '../core/geometry/rooms';
import { snapPoint } from '../core/geometry/snap';
import { dist, dot, norm, perp, sub, type Pt } from '../core/geometry/vec';
import { mergeNodesCommand, moveNodesCommand, moveOpeningCommand } from '../core/model/commands';
import { snapStart } from './openingTool';
import type { Command } from '../core/model/history';
import type { Floor, Opening } from '../core/model/types';

export interface SelectToolHost {
  floor(): Floor;
  execute(cmd: Command): void;
  snapTol(): number;
  grid(): number;
}

interface Drag {
  mode: 'node' | 'wall' | 'opening';
  opening?: { id: string; wall: string; offset: Opening['offset']; grab: number | null; moved: boolean };
  start: Pt;
  orig: Map<string, Pt>;
  normal?: Pt;
  moved: boolean;
  /** uzel, na který by se při puštění sloučil (jen u tažení uzlu) */
  mergeInto: string | null;
}

/**
 * Nástroj Výběr: klepnutí vybere uzel/zeď, tažení posune uzel nebo celou zeď kolmo.
 * Během tažení se model mění „naživo“ pro náhled; při puštění se vrátí a provede jediný příkaz.
 */
export class SelectTool {
  selection: Hit | null = null;
  private drag: Drag | null = null;
  /** Zeď, jejíž kóta byla právě klepnuta (otevře se zadání čísla). */
  dimHit: string | null = null;
  /** Klepnutá kóta vybraného otvoru (od A / šířka / od B). */
  openingDimHit: { id: string; field: OpeningField } | null = null;

  constructor(private host: SelectToolHost) {}

  get dragging(): boolean { return this.drag?.moved ?? false; }

  /** Jen výběr (klepnutí prstem). */
  pick(raw: Pt): void {
    this.openingDimHit = null;
    const cur = this.selection;
    if (cur?.kind === 'opening') {
      const l = hitOpeningDim(this.host.floor(), cur.id, raw, this.host.snapTol() / 14);
      if (l) { this.openingDimHit = { id: l.openingId, field: l.field }; this.dimHit = null; return; }
    }
    const hit = hitTest(this.host.floor(), raw, this.host.snapTol());
    this.dimHit = hit?.kind === 'dim' ? hit.id : null;
    this.selection = hit?.kind === 'dim' ? { kind: 'wall', id: hit.id } : hit;
  }

  down(raw: Pt): void {
    const floor = this.host.floor();
    this.pick(raw);
    this.drag = null;
    const sel = this.selection;
    if (this.openingDimHit) { return; }
    if (!sel || sel.kind === 'room' || sel.kind === 'roof' || sel.kind === 'roofOpening' || sel.kind === 'dormer' || sel.kind === 'obstacle' || this.dimHit) return;
    const pos = new Map(floor.nodes.map((n) => [n.id, { x: n.x, y: n.y }]));
    if (sel.kind === 'opening') {
      const o = floor.openings.find((x) => x.id === sel.id)!;
      const w = floor.walls.find((x) => x.id === o.wall)!;
      const a = pos.get(w.a)!, b = pos.get(w.b)!;
      const hit = nearestWall(floor, raw, this.host.snapTol());
      const L = dist(a, b);
      this.drag = {
        mode: 'opening', start: raw, orig: new Map(), moved: false, mergeInto: null,
        opening: { id: o.id, wall: o.wall, offset: structuredClone(o.offset), grab: hit && hit.wallId === o.wall ? hit.along - openingStart(o, L) : null, moved: false },
      };
      return;
    }
    if (sel.kind === 'node') {
      this.drag = { mode: 'node', start: raw, orig: new Map([[sel.id, pos.get(sel.id)!]]), moved: false, mergeInto: null };
    } else {
      const w = floor.walls.find((x) => x.id === sel.id)!;
      const a = pos.get(w.a)!, b = pos.get(w.b)!;
      this.drag = {
        mode: 'wall', start: raw, moved: false, mergeInto: null,
        orig: new Map([[w.a, a], [w.b, b]]), normal: perp(norm(sub(b, a))),
      };
    }
  }

  move(raw: Pt): void {
    const d = this.drag;
    if (!d) return;
    const floor = this.host.floor();
    const delta = sub(raw, d.start);
    if (!d.moved && Math.hypot(delta.x, delta.y) < this.host.snapTol() * 0.5) return;
    d.moved = true;
    d.mergeInto = null;
    if (d.mode === 'opening') {
      const od = d.opening!;
      const o = floor.openings.find((x) => x.id === od.id)!;
      const hit = nearestWall(floor, raw, this.host.snapTol() * 2);
      if (!hit) return;
      const w = floor.walls.find((x) => x.id === hit.wallId)!;
      const L = dist(floor.nodes.find((n) => n.id === w.a)!, floor.nodes.find((n) => n.id === w.b)!);
      const grab = hit.wallId === od.wall && od.grab !== null ? od.grab : o.width.value / 2;
      const start = snapStart(hit.along - grab + o.width.value / 2, o.width.value, L, this.host.grid(), this.host.snapTol());
      o.wall = hit.wallId; o.offset = { value: start, from: 'a', status: 'estimated' };
      od.moved = true;
      return;
    }
    const set = (id: string, p: Pt) => { const n = floor.nodes.find((x) => x.id === id)!; n.x = Math.round(p.x); n.y = Math.round(p.y); };
    if (d.mode === 'node') {
      const [id, o] = [...d.orig][0]!;
      const target = { x: o.x + delta.x, y: o.y + delta.y };
      const snap = snapPoint(floor, target, { tol: this.host.snapTol(), grid: this.host.grid(), ignore: new Set([id]), angles: false });
      if (snap.kind === 'node' && snap.nodeId) d.mergeInto = snap.nodeId;
      set(id, snap.pt);
    } else {
      const g = this.host.grid();
      let s = dot(delta, d.normal!);
      if (g > 0) s = Math.round(s / g) * g;
      for (const [id, o] of d.orig) set(id, { x: o.x + d.normal!.x * s, y: o.y + d.normal!.y * s });
    }
  }

  up(raw: Pt): void {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    this.drag = d;
    this.move(raw);
    this.drag = null;
    if (!d.moved) return;
    const floor = this.host.floor();
    if (d.mode === 'opening') {
      const od = d.opening!;
      const o = floor.openings.find((x) => x.id === od.id)!;
      const wall = o.wall, start = o.offset.value;
      o.wall = od.wall; o.offset = od.offset;
      if (od.moved) this.host.execute(moveOpeningCommand(floor, od.id, wall, start));
      return;
    }
    const result = new Map<string, Pt>();
    for (const id of d.orig.keys()) { const n = floor.nodes.find((x) => x.id === id)!; result.set(id, { x: n.x, y: n.y }); }
    // vrátit původní stav, ať příkaz zaznamená správné „před“
    for (const [id, o] of d.orig) { const n = floor.nodes.find((x) => x.id === id)!; n.x = o.x; n.y = o.y; }
    if (d.mergeInto) {
      const id = [...d.orig.keys()][0]!;
      this.host.execute(mergeNodesCommand(floor, id, d.mergeInto));
      this.selection = { kind: 'node', id: d.mergeInto };
    } else {
      this.host.execute(moveNodesCommand(floor, [...result].map(([id, p]) => ({ id, ...p }))));
    }
  }

  /** Zruší rozdělané tažení a vrátí model. */
  cancel(): void {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    const floor = this.host.floor();
    if (d.mode === 'opening' && d.opening) {
      const o = floor.openings.find((x) => x.id === d.opening!.id);
      if (o) { o.wall = d.opening.wall; o.offset = d.opening.offset; }
      return;
    }
    for (const [id, o] of d.orig) { const n = floor.nodes.find((x) => x.id === id); if (n) { n.x = o.x; n.y = o.y; } }
  }

  /** Výběr přežije jen dokud prvek existuje (Zpět, smazání). */
  validSelection(): Hit | null {
    const s = this.selection, f = this.host.floor();
    if (!s) return null;
    const ok = s.kind === 'node' ? f.nodes.some((n) => n.id === s.id)
      : s.kind === 'room' ? !!s.at && !!roomAtPoint(f, s.at)
      : s.kind === 'opening' ? f.openings.some((o) => o.id === s.id)
      : s.kind === 'roof' ? (f.roofPlanes ?? []).some((p) => p.id === s.id)
      : s.kind === 'roofOpening' ? (f.roofOpenings ?? []).some((p) => p.id === s.id)
      : s.kind === 'dormer' ? (f.dormers ?? []).some((p) => p.id === s.id)
      : s.kind === 'obstacle' ? (f.obstacles ?? []).some((p) => p.id === s.id)
      : f.walls.some((w) => w.id === s.id);
    if (!ok) this.selection = null;
    return this.selection;
  }
}
