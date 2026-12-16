import { furnitureFrom, type CatalogItem } from '../core/furniture/catalog';
import { furnitureAt, normAngle } from '../core/furniture/geometry';
import { furnitureDims, hitFurnitureDim, type DimSide, type FDim } from '../core/furniture/dims';
import { snapFurniturePose, type Guide, type PoseSnap } from '../core/furniture/snap';
import { namedRoomAt } from '../core/geometry/rooms';
import type { Pt } from '../core/geometry/vec';
import { addFurnitureCommand, patchFurnitureCommand } from '../core/model/furniture';
import type { Command } from '../core/model/history';
import type { Floor, Furniture } from '../core/model/types';

export interface FurnitureToolHost {
  floor(): Floor;
  execute(cmd: Command): void;
  snapTol(): number;
  grid(): number;
}

/** Položka vybraná v knihovně, čeká na klepnutí do plátna (katalog nebo vlastní šablona). */
export type Armed = Pick<CatalogItem, 'id' | 'name' | 'category' | 'shape' | 'w' | 'd' | 'h' | 'clearance' | 'base'>;

/**
 * Nástroj Planneru: klepnutí vybere položku nebo (po výběru v knihovně) vloží novou, tažení položku posune.
 * Během tažení se model nemění; poloha je jen v `dragPos` a při puštění se provede jediný příkaz (jeden krok Zpět).
 */
export class FurnitureTool {
  selectedId: string | null = null;
  armed: Armed | null = null;
  /** přichycená poloha „ducha“ vkládané položky */
  hoverPose: PoseSnap | null = null;
  /** vodicí čáry zarovnání při tažení / vkládání */
  guides: Guide[] = [];
  /** klepnutá kóta vybrané položky (store otevře zadání čísla) */
  dimHit: { side: DimSide; value: number } | null = null;
  /** místnost, do které se naposled klepnulo (řídí knihovnu) */
  roomCtx: { id: string | null; type: string | null; name: string } | null = null;
  /** tažená položka: živá poloha */
  dragPos: { id: string; x: number; y: number; rotation: number; wall: PoseSnap['wall'] } | null = null;
  /** dvouprstové otočení: živý úhel (přichycený po 15°) */
  rotPreview: { id: string; rotation: number } | null = null;
  private rot: { id: string; start: number; base: number } | null = null;
  private grab: { id: string; dx: number; dy: number; x0: number; y0: number } | null = null;

  constructor(private host: FurnitureToolHost) {}

  get rotating(): boolean { return !!this.rot; }
  /** Začne otáčet vybranou položku; `fingerDeg` je úhel spojnice prstů na obrazovce. */
  beginRotate(id: string, fingerDeg: number): void {
    const f = this.host.floor().layers.furniture.find((x) => x.id === id);
    if (!f || f.locked) return;
    this.endDrag();
    this.rot = { id, start: fingerDeg, base: f.rotation };
    this.rotPreview = { id, rotation: f.rotation };
  }
  rotateTo(fingerDeg: number): void {
    const r = this.rot; if (!r) return;
    this.rotPreview = { id: r.id, rotation: normAngle(r.base + fingerDeg - r.start, 15) };
  }
  endRotate(): void {
    const p = this.rotPreview, r = this.rot;
    this.rot = null; this.rotPreview = null;
    if (!p || !r || p.rotation === r.base) return;
    this.host.execute(patchFurnitureCommand(this.host.floor(), p.id, { rotation: p.rotation, wall: null }));
  }
  get dragging(): boolean { return !!this.dragPos; }
  get selected(): Furniture | null { return this.host.floor().layers.furniture.find((f) => f.id === this.selectedId) ?? null; }

  private snap(f: { id?: string; w: number; d: number; rotation: number; shape?: 'rect' | 'circle' }, p: Pt): PoseSnap {
    return snapFurniturePose(this.host.floor(), f, p, { tol: this.host.snapTol() * 1.2, grid: this.host.grid() });
  }
  /** Kóty vybrané položky k nejbližším zdem (při tažení / otáčení podle živé polohy). */
  dims(): FDim[] {
    const f = this.selected; if (!f) return [];
    const d = this.dragPos && this.dragPos.id === f.id ? this.dragPos : null;
    const rot = this.rotPreview && this.rotPreview.id === f.id ? this.rotPreview.rotation : d?.rotation ?? f.rotation;
    return furnitureDims(this.host.floor(), { x: d?.x ?? f.x, y: d?.y ?? f.y, w: f.w, d: f.d, rotation: rot });
  }
  private roomAt(p: Pt) {
    const r = namedRoomAt(this.host.floor(), p);
    return r ? { id: r.record?.id ?? null, type: r.record?.type || null, name: r.record?.name ?? '' } : null;
  }
  /** Položka pod bodem (dotyk má větší dosah). */
  hitAt(p: Pt): Furniture | null { return furnitureAt(this.host.floor(), p, this.host.snapTol() * 0.4); }

  arm(item: Armed | null): void { this.armed = item; this.hoverPose = null; this.guides = []; this.endDrag(); }
  hover(p: Pt): void {
    const a = this.armed; if (!a) return;
    this.hoverPose = this.snap({ w: a.w, d: a.d, rotation: 0, shape: a.shape }, p);
    this.guides = this.hoverPose.guides;
  }

  /** Položka je vložena a vybrána. */
  private place(p: Pt): void {
    const item = this.armed; if (!item) return;
    const pose = this.snap({ w: item.w, d: item.d, rotation: 0, shape: item.shape }, p);
    const room = this.roomAt(pose);
    this.host.execute(addFurnitureCommand(this.host.floor(), { ...furnitureFrom({ ...item, shape: item.shape ?? 'rect' }, pose, room?.id ?? null), rotation: pose.rotation, wall: pose.wall }));
    const l = this.host.floor().layers.furniture;
    this.selectedId = l[l.length - 1]!.id;
    if (room) this.roomCtx = room;
    this.armed = null; this.hoverPose = null; this.guides = [];
  }

  /** Stisk / klepnutí. Vrací true, když ho nástroj spotřeboval (plátno se pak neposouvá). */
  down(p: Pt): boolean {
    if (this.armed) { this.place(p); return true; }
    this.dimHit = null;
    const sel = this.selected;
    if (sel) {
      const dh = hitFurnitureDim(this.dims(), p, this.host.snapTol() / 14);
      if (dh) { this.dimHit = { side: dh.side, value: dh.value }; return true; }
    }
    const hit = this.hitAt(p);
    if (hit) {
      this.selectedId = hit.id;
      if (hit.room) { const r = this.host.floor().rooms.find((x) => x.id === hit.room); if (r) this.roomCtx = { id: r.id, type: r.type || null, name: r.name }; }
      if (!hit.locked) this.grab = { id: hit.id, dx: hit.x - p.x, dy: hit.y - p.y, x0: hit.x, y0: hit.y };
      return true;
    }
    this.selectedId = null;
    const r = this.roomAt(p);
    if (r) this.roomCtx = r;
    return false;
  }

  /** Začátek tažení položky, kterou prst zasáhl při dotyku (u myši a pera to dělá `down`). */
  beginDrag(id: string, p: Pt): void {
    const f = this.host.floor().layers.furniture.find((x) => x.id === id);
    if (!f) return;
    this.selectedId = id;
    if (!f.locked) this.grab = { id, dx: f.x - p.x, dy: f.y - p.y, x0: f.x, y0: f.y };
  }

  move(p: Pt): void {
    const g = this.grab; if (!g) return;
    const f = this.host.floor().layers.furniture.find((x) => x.id === g.id); if (!f) return;
    const q = this.snap(f, { x: p.x + g.dx, y: p.y + g.dy });
    this.dragPos = { id: g.id, x: q.x, y: q.y, rotation: q.rotation, wall: q.wall };
    this.guides = q.guides;
  }

  up(): void { this.endDrag(true); }

  private endDrag(commit = false): void {
    const d = this.dragPos, g = this.grab;
    this.dragPos = null; this.grab = null; this.guides = [];
    if (!commit || !d || !g || (d.x === g.x0 && d.y === g.y0)) return;
    const room = this.roomAt(d);
    this.host.execute(patchFurnitureCommand(this.host.floor(), d.id, { x: d.x, y: d.y, rotation: d.rotation, wall: d.wall, room: room?.id ?? null }));
    if (room) this.roomCtx = room;
  }

  cancel(): void { this.endRotate(); this.endDrag(); this.armed = null; this.hoverPose = null; this.guides = []; }
  /** Zahodí výběr, který už neplatí (položka smazána / Zpět). */
  validate(): void { if (this.selectedId && !this.selected) this.selectedId = null; }
}
