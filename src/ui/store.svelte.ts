import { wallLength, type Hit } from '../core/geometry/hit';
import { namedRoomAt } from '../core/geometry/rooms';
import type { OpeningField } from '../core/geometry/dims';
import { computeOpenings, nearestWall, swingsIntoRoom } from '../core/geometry/openings';
import { areaByBand, measureMismatch, pitchFromMeasure, planeAtPoint, planeCoords, roofFromWall } from '../core/geometry/roof';
import { addPartCommand, patchPartCommand, removePartCommand, OBSTACLE_NAMES, OBSTACLE_PRESETS, type Dormer, type Obstacle, type ObstacleKind, type RoofOpening, addRoofPlaneCommand, patchRoofPlaneCommand, removeRoofPlaneCommand, setFloorCommand, type RoofMeasure } from '../core/model';
import { OpeningTool } from '../tools/openingTool';
import { parseCm, typeCm } from '../core/units';
import { buildWizardItems, wizardProgress, type WizardItem } from '../core/solver/wizard';
import { checkClosure, type ClosureIssue } from '../core/solver/closure';
import { createFloor, normalizeFloor, deleteWallCommand, History, deleteOpeningCommand, resolveDimsCommand, setDiagonalCommand, OPENING_NAMES, setOpeningCommand, setOpeningOffsetCommand, type OpeningPatch, type OpeningKind, setRoomCommand, setWallCommand, setWallLengthCommand, splitWallCommand, type MoveEnd, type DrawWallOptions, type Command, type Floor, type Justify, type WallType } from '../core/model';
import { SelectTool } from '../tools/selectTool';
import { FurnitureTool, type Armed } from '../tools/furnitureTool';
import { addFurnitureCommand, patchFurnitureCommand, removeFurnitureCommand, type Furniture } from '../core/model';
import { normAngle } from '../core/furniture/geometry';
import { moveForGap, type DimSide } from '../core/furniture/dims';
import { snapFurniturePose } from '../core/furniture/snap';
import { syncFurniturePoses } from '../core/furniture/walls';
import { gridStep, type Viewport } from '../render/viewport';
import { WallTool } from '../tools/wallTool';
import { NoteTool } from '../tools/noteTool';
import { syncAnnotations } from '../core/annotations/anchor';
import { addAnnotationCommand, patchAnnotationCommand, removeAnnotationCommand, NOTE_DEFAULTS, type Annotation, type AnnotationKind } from '../core/model';

const syncedFloor = (f: Floor): Floor => { normalizeFloor(f); syncFurniturePoses(f); syncAnnotations(f); return f; };

export type ToolName = 'select' | 'wall' | 'window' | 'door' | 'passage' | 'roof' | 'attic' | 'note';
/** co nástroj „Prvky podkroví“ vkládá */
export type AtticKind = 'roofWindow' | 'dormer' | ObstacleKind;
const OPENING_TOOLS: Record<string, OpeningKind> = { window: 'window', door: 'door', passage: 'passage' };
const KEY = 'pudorys.floor.v1';

/** Stav aplikace. `rev` se zvýší po každé změně modelu/nástroje a překreslí plátno. */
export class AppState {
  history = new History(createFloor());
  rev = $state(0);
  view = $state<Viewport>({ scale: 0.08, ox: 120, oy: 120 });
  /** záložka: Půdorys (kreslení) nebo Planner (nábytek; zdi jen ke čtení) */
  mode = $state<'plan' | 'planner'>('plan');
  tool = $state<ToolName>('wall');
  wallType = $state<WallType>('exterior');
  justify = $state<Justify>('inner');
  snapGrid = $state(true);
  fingerDraw = $state(false);
  wall: WallTool;
  select: SelectTool;
  opening: OpeningTool;
  pl: FurnitureTool;
  note: NoteTool;
  /** vrstvy: poznámky a pracovní poznámky (zap/vyp) */
  showNotes = $state(true);
  showWork = $state(true);
  /** rozepsaný text vybrané poznámky (do historie se zapíše až po dopsání) */
  noteDraft = $state<{ id: string; text: string } | null>(null);
  /** textové pole panelu poznámky (kvůli klávesnici iPadu se zaměřuje přímo v obsluze klepnutí) */
  noteInput: HTMLTextAreaElement | null = null;
  /** Planner: právě zadávaný rozměr položky na číselné klávesnici (cm; u úhlu stupně) */
  fEdit = $state<{ field: 'w' | 'd' | 'h' | 'rot' | 'gap'; side?: DimSide; typed: string } | null>(null);
  /** vlastní šablony nábytku (uložené mimo projekt) */
  templates = $state<Armed[]>((() => { try { return JSON.parse(localStorage.getItem('pudorys.furnTemplates') ?? '[]') as Armed[]; } catch { return []; } })());
  /** Právě přepisovaná kóta délky zdi + napsané číslice. */
  dimEdit = $state<{ roofOp?: { id: string; field: 'offset' | 'width' | 'length' | 'sill' }; roofEave?: string; wallId?: string; opening?: { id: string; field: OpeningField }; diag?: { a: string; b: string }; thick?: string; move: MoveEnd; typed: string } | null>(null);
  /** Průvodce rozměry: zapnutý, index položky v seznamu, přeskočené klíče. */
  wizard = $state<{ on: boolean; index: number; skipped: string[] }>({ on: false, index: 0, skipped: [] });
  /** Průvodce právě prošel všechno (zobrazí se hláška). */
  wizardDone = $state(false);
  showClosure = $state(false);
  showDims = $state(true);
  atticKind = $state<AtticKind>('roofWindow');
  /** hláška po klepnutí, které nic nevložilo (např. střešní okno mimo šikminu) */
  atticNote = $state('');
  /** podkroví: vrstevnice, nízké zóny, hřeben a plochy po pásmech */
  roofView = $state(true);
  /** kontextové menu (dlouhý stisk): poloha na obrazovce */
  menu = $state<{ x: number; y: number } | null>(null);
  /** světlý / tmavý režim (výchozí podle systému) */
  theme = $state<'light' | 'dark'>((() => { try { const t = localStorage.getItem('pudorys.theme'); if (t === 'light' || t === 'dark') return t; } catch { /* ok */ } return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; })());
  setTheme(t: 'light' | 'dark'): void { this.theme = t; try { localStorage.setItem('pudorys.theme', t); } catch { /* ok */ } }
  showExport = $state(false);
  projectName = $state(localStorage.getItem('pudorys.name') ?? 'Půdorys');
  setProjectName(n: string): void { this.projectName = n; try { localStorage.setItem('pudorys.name', n); } catch { /* ok */ } }

  constructor() {
    this.load();
    this.select = new SelectTool({
      floor: () => this.history.floor,
      execute: (c: Command) => { this.history.execute(c); this.changed(); },
      snapTol: () => 14 / this.view.scale,
      grid: () => (this.snapGrid ? gridStep(this.view.scale) : 0),
    });
    this.opening = new OpeningTool({
      floor: () => this.history.floor,
      execute: (c: Command) => { this.history.execute(c); this.changed(); },
      snapTol: () => 14 / this.view.scale,
      grid: () => (this.snapGrid ? gridStep(this.view.scale) : 0),
      onPlaced: (id: string) => { this.tool = 'select'; this.select.selection = { kind: 'opening', id }; this.touch(); },
    });
    this.pl = new FurnitureTool({
      floor: () => this.history.floor,
      execute: (c: Command) => { this.history.execute(c); this.changed(); },
      snapTol: () => 14 / this.view.scale,
      grid: () => (this.snapGrid ? gridStep(this.view.scale) : 0),
    });
    this.note = new NoteTool({
      floor: () => this.history.floor,
      execute: (c: Command) => { this.history.execute(c); this.changed(); },
      snapTol: () => 14 / this.view.scale,
      layers: () => ({ showNotes: this.showNotes, showWork: this.showWork }),
    });
    this.wall = new WallTool({
      floor: () => this.history.floor,
      execute: (c: Command) => { this.history.execute(c); this.changed(); },
      snapTol: () => 14 / this.view.scale,
      grid: () => (this.snapGrid ? gridStep(this.view.scale) : 0),
      options: (): DrawWallOptions => ({ type: this.wallType, justify: this.justify }),
    });
    this.wall.unit = 10; // zadávání v centimetrech
  }

  setMode(m: 'plan' | 'planner'): void {
    if (m === this.mode) return;
    this.dimEdit = null; this.wizard.on = false; this.menu = null; this.showClosure = false; this.showExport = false;
    this.opening.cancel(); this.wall.finish(); this.select.cancel(); this.pl.cancel(); this.fEdit = null;
    this.mode = m; this.touch();
  }
  // ------------------------------------------------------------ Planner: nábytek

  /** Vybraná položka (kopie, aby se panel po změně překreslil). */
  get selectedFurniture(): Furniture | null {
    void this.rev;
    this.pl.validate();
    const f = this.pl.selected;
    return f ? { ...f, clearance: { ...f.clearance } } : null;
  }
  private patchF(p: Partial<Furniture>): void {
    const f = this.pl.selected; if (!f) return;
    this.history.execute(patchFurnitureCommand(this.floor, f.id, p)); this.changed();
  }
  setFurniture(p: { name?: string; w?: number; d?: number; h?: number; locked?: boolean; side?: 'L' | 'R' }): void {
    const f = this.pl.selected; if (!f) return;
    const q: Partial<Furniture> = { ...p };
    if (f.shape === 'circle' && (p.w || p.d)) { q.w = q.d = (p.w ?? p.d)!; }
    this.patchF(q);
  }
  rotateFurniture(deg: number, abs = false): void {
    const f = this.pl.selected; if (!f) return;
    this.patchF({ rotation: normAngle(abs ? deg : f.rotation + deg), wall: null });
  }
  duplicateFurniture(): void {
    const f = this.pl.selected; if (!f) return;
    const { id: _id, ...rest } = structuredClone(f);
    this.history.execute(addFurnitureCommand(this.floor, { ...rest, x: f.x + 300, y: f.y + 300, wall: null, locked: false }));
    this.pl.selectedId = this.floor.layers.furniture.at(-1)!.id; this.changed();
  }
  deleteFurniture(): void {
    const f = this.pl.selected; if (!f) return;
    this.history.execute(removeFurnitureCommand(this.floor, f.id)); this.pl.selectedId = null; this.fEdit = null; this.changed();
  }
  saveTemplate(): void {
    const f = this.pl.selected; if (!f) return;
    const t: Armed = { id: 'mine-' + Date.now().toString(36), base: f.catalogId ?? undefined, name: f.name, category: f.category, shape: f.shape ?? 'rect', w: f.w, d: f.d, h: f.h, clearance: { ...f.clearance } };
    this.templates = [...this.templates, t];
    try { localStorage.setItem('pudorys.furnTemplates', JSON.stringify(this.templates)); } catch { /* ok */ }
  }
  deleteTemplate(id: string): void {
    this.templates = this.templates.filter((t) => t.id !== id);
    try { localStorage.setItem('pudorys.furnTemplates', JSON.stringify(this.templates)); } catch { /* ok */ }
  }
  /** Po klepnutí na kótu vybrané položky otevře zadání odstupu. */
  syncFDim(): void {
    const h = this.pl.dimHit; if (!h) return;
    this.pl.dimHit = null; this.fEdit = { field: 'gap', side: h.side, typed: '' }; this.touch();
  }
  /** Přepínač „Přilepit ke zdi“: zapnutí najde nejbližší zeď, vypnutí položku odlepí. */
  toggleAttach(): void {
    const f = this.pl.selected; if (!f) return;
    if (f.wall) { this.patchF({ wall: null }); return; }
    const s = snapFurniturePose(this.floor, f, { x: f.x, y: f.y }, { tol: 4000, grid: 0 });
    if (s.wall) this.patchF({ x: s.x, y: s.y, rotation: s.rotation, wall: s.wall });
  }
  openFurnDim(field: 'w' | 'd' | 'h' | 'rot'): void { this.fEdit = { field, typed: '' }; this.touch(); }
  get fPrompt(): string {
    const f = this.pl.selected, e = this.fEdit; if (!f || !e) return '';
    if (e.field === 'gap') return 'Odstup ' + { front: 'vpředu', back: 'vzadu', left: 'vlevo', right: 'vpravo' }[e.side ?? 'front'] + ' ke zdi: napište cm';
    const what = { w: f.shape === 'circle' ? 'průměr' : 'šířka', d: 'hloubka', h: 'výška', rot: 'otočení' }[e.field];
    return f.name + ' – ' + what + ': napište ' + (e.field === 'rot' ? '°' : 'cm');
  }
  fKey(k: string): void {
    const e = this.fEdit; if (!e) return;
    if (/^\d$/.test(k) || (k === ',' && e.field !== 'rot')) this.fEdit = { ...e, typed: e.field === 'rot' ? (e.typed.length < 3 ? e.typed + k : e.typed) : typeCm(e.typed, k) };
    else if (k === '⌫') this.fEdit = { ...e, typed: e.typed.slice(0, -1) };
    else if (k === 'ESC') this.fEdit = null;
    else if (k === 'OK') {
      if (e.field === 'gap') {
        const f = this.pl.selected, v = parseCm(e.typed), dim = this.pl.dims().find((d) => d.side === e.side);
        if (!f || !dim || !(v >= 0)) return;
        this.patchF(moveForGap(this.floor, f, dim, v));
      } else if (e.field === 'rot') { if (e.typed) this.rotateFurniture(parseInt(e.typed, 10), true); }
      else { const v = parseCm(e.typed); if (!(v >= 20)) return; this.setFurniture({ [e.field]: v }); }
      this.fEdit = null;
    } else if (k === 'NEXT') {
      if (e.field === 'gap') { const sides = this.pl.dims().map((d) => d.side); if (sides.length) this.fEdit = { field: 'gap', side: sides[(sides.indexOf(e.side as DimSide) + 1) % sides.length]!, typed: '' }; this.touch(); return; }
      const order: ('w' | 'd' | 'h')[] = ['w', 'd', 'h'];
      if (e.field === 'rot') this.fEdit = null; else this.fEdit = { field: order[(order.indexOf(e.field) + 1) % 3]!, typed: '' };
    }
    this.touch();
  }
  // ------------------------------------------------------------ podkroví (šikminy)

  /** Vybraná šikmina (kopie) + nesoulad měření v mm. */
  get selectedRoof() {
    const s = this.selection;
    const p = s?.kind === 'roof' ? this.floor.roofPlanes?.find((x) => x.id === s.id) : undefined;
    return p ? { ...structuredClone(p), mismatch: measureMismatch(p) } : null;
  }
  /** Nástroj Šikmina: klepnutí na zeď na ní založí střešní rovinu (výchozí hodnoty = odhad) a vybere ji. */
  roofTap(at: { x: number; y: number }): void {
    const hit = nearestWall(this.floor, at, this.view.scale > 0 ? 24 / this.view.scale : 300);
    if (!hit) return;
    const plane = roofFromWall(this.floor, hit.wallId);
    if (!plane) return;
    this.history.execute(addRoofPlaneCommand(this.floor, plane));
    const id = this.floor.roofPlanes!.at(-1)!.id;
    this.tool = 'select'; this.select.selection = { kind: 'roof', id }; this.changed();
  }
  setRoofEave(mm: number): void {
    const p = this.selectedRoof; if (!p || !(mm >= 0 && mm <= 6000)) return;
    this.history.execute(patchRoofPlaneCommand(this.floor, p.id, { eaveHeight: { value: Math.round(mm), status: 'measured' } })); this.changed();
  }
  /** Uloží měření a dopočítá sklon (status derived). false = hodnoty nedávají smysl. */
  setRoofMeasure(m: RoofMeasure): boolean {
    const p = this.selectedRoof; if (!p) return false;
    const res = pitchFromMeasure(p.eaveHeight.value, m);
    if (!res) return false;
    const after: Parameters<typeof patchRoofPlaneCommand>[2] = { measure: m, pitchDeg: { value: res.pitchDeg, status: 'derived' } };
    if (res.eaveHeight !== undefined && p.eaveHeight.status !== 'measured') after.eaveHeight = { value: res.eaveHeight, status: 'derived' };
    this.history.execute(patchRoofPlaneCommand(this.floor, p.id, after)); this.changed();
    const cur = this.wizardCurrent;
    if (cur?.type === 'roofPitch' && cur.roofId === p.id) this.wizardAdvance();
    return true;
  }
  flipRoof(): void {
    const p = this.selectedRoof; if (!p) return;
    this.history.execute(patchRoofPlaneCommand(this.floor, p.id, { direction: p.direction === 1 ? -1 : 1 })); this.changed();
  }
  deleteRoof(): void {
    const p = this.selectedRoof; if (!p) return;
    this.history.execute(removeRoofPlaneCommand(this.floor, p.id)); this.select.selection = null; this.dimEdit = null; this.changed();
  }
  setCeiling(p: { ceilingHeight?: number; noFlatCeiling?: boolean }): void {
    this.history.execute(setFloorCommand(this.floor, p.noFlatCeiling === false ? { ...p, noFlatCeiling: undefined } : p)); this.changed();
  }
  /** Výšky vrstevnic v mm (prázdné = výchozí 1,20 / 1,50 / 2,20 m). */
  setContours(mm: number[] | null): void {
    const v = mm ? [...new Set(mm.filter((x) => x > 0 && x <= 6000).map(Math.round))].sort((a, b) => a - b) : null;
    this.history.execute(setFloorCommand(this.floor, { heightContours: v && v.length ? v : undefined })); this.changed();
  }
  // ------------------------------------------------------------ prvky podkroví (okna, vikýře, překážky)

  /** Nástroj Prvky podkroví: klepnutí vloží střešní okno / vikýř na šikminu pod prstem, nebo překážku. */
  atticTap(at: { x: number; y: number }): void {
    this.atticNote = '';
    const k = this.atticKind;
    const x = Math.round(at.x), y = Math.round(at.y);
    if (k === 'roofWindow' || k === 'dormer') {
      const pl = planeAtPoint(this.floor, at);
      if (!pl) { this.atticNote = 'Tady není šikmina. Nejdřív ji založte nástrojem Šikmina.'; this.touch(); return; }
      const c = planeCoords(pl, at);
      const est = (v: number) => ({ value: Math.round(v), status: 'estimated' as const });
      if (k === 'roofWindow') {
        const w = 780;
        this.history.execute(addPartCommand<RoofOpening>(this.floor, 'roofOpenings', { plane: pl.id, kind: 'roofWindow', offset: est(Math.max(0, c.along - w / 2)), width: est(w), lengthOnSlope: est(1180), sillHeight: est(pl.eaveHeight.value + 400) }, 'Přidat střešní okno'));
        this.select.selection = { kind: 'roofOpening', id: this.floor.roofOpenings!.at(-1)!.id };
      } else {
        const depth = 1500, width = 1500;
        this.history.execute(addPartCommand<Dormer>(this.floor, 'dormers', { plane: pl.id, offset: est(Math.max(0, c.along - width / 2)), width: est(width), setback: Math.max(0, Math.round(c.s - depth / 2)), depth, ceilingHeight: 2200 }, 'Přidat vikýř'));
        this.select.selection = { kind: 'dormer', id: this.floor.dormers!.at(-1)!.id };
      }
    } else {
      const pr = OBSTACLE_PRESETS[k];
      this.history.execute(addPartCommand<Obstacle>(this.floor, 'obstacles', { kind: k, x, y, w: pr.w, d: pr.d, rotation: 0, h: pr.h }, 'Přidat ' + OBSTACLE_NAMES[k].toLowerCase()));
      this.select.selection = { kind: 'obstacle', id: this.floor.obstacles!.at(-1)!.id };
    }
    this.tool = 'select'; this.changed();
  }
  get selectedAttic(): { kind: 'roofOpening'; item: RoofOpening } | { kind: 'dormer'; item: Dormer } | { kind: 'obstacle'; item: Obstacle } | null {
    const s = this.selection;
    if (s?.kind === 'roofOpening') { const i = this.floor.roofOpenings?.find((x) => x.id === s.id); return i ? { kind: 'roofOpening', item: structuredClone(i) } : null; }
    if (s?.kind === 'dormer') { const i = this.floor.dormers?.find((x) => x.id === s.id); return i ? { kind: 'dormer', item: structuredClone(i) } : null; }
    if (s?.kind === 'obstacle') { const i = this.floor.obstacles?.find((x) => x.id === s.id); return i ? { kind: 'obstacle', item: structuredClone(i) } : null; }
    return null;
  }
  /** Zadané rozměry (mm) se ukládají jako změřené. */
  setRoofOpening(p: { offset?: number; width?: number; lengthOnSlope?: number; sillHeight?: number }): void {
    const a = this.selectedAttic; if (a?.kind !== 'roofOpening') return;
    const after: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(p)) after[k] = { value: Math.round(v), status: 'measured' };
    this.history.execute(patchPartCommand(this.floor, 'roofOpenings', a.item.id, after, 'Úprava střešního okna')); this.changed();
  }
  setDormer(p: { offset?: number; width?: number; setback?: number; depth?: number; ceilingHeight?: number }): void {
    const a = this.selectedAttic; if (a?.kind !== 'dormer') return;
    const after: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(p)) after[k] = k === 'offset' || k === 'width' ? { value: Math.round(v), status: 'measured' } : Math.round(v);
    this.history.execute(patchPartCommand(this.floor, 'dormers', a.item.id, after, 'Úprava vikýře')); this.changed();
  }
  setObstacle(p: Partial<Omit<Obstacle, 'id'>>): void {
    const a = this.selectedAttic; if (a?.kind !== 'obstacle') return;
    this.history.execute(patchPartCommand(this.floor, 'obstacles', a.item.id, p, 'Úprava překážky')); this.changed();
  }
  /** Změna druhu překážky přenese i výchozí rozměry a výšku druhu. */
  setObstacleKind(k: ObstacleKind): void { const pr = OBSTACLE_PRESETS[k]; this.setObstacle({ kind: k, w: pr.w, d: pr.d, h: pr.h }); }
  deleteAttic(): void {
    const a = this.selectedAttic; if (!a) return;
    const coll = a.kind === 'roofOpening' ? 'roofOpenings' : a.kind === 'dormer' ? 'dormers' : 'obstacles';
    this.history.execute(removePartCommand(this.floor, coll, a.item.id, 'Smazat')); this.select.selection = null; this.dimEdit = null; this.changed();
  }
  openRoofOp(id: string, field: 'offset' | 'width' | 'length' | 'sill'): void { this.dimEdit = { roofOp: { id, field }, move: 'b', typed: '' }; this.touch(); }
  openRoofEave(id: string): void { this.dimEdit = { roofEave: id, move: 'b', typed: '' }; this.touch(); }
  get isOpeningTool(): boolean { return this.tool in OPENING_TOOLS; }
  get selectedOpening() {
    const s = this.selection;
    const o = s?.kind === 'opening' ? this.floor.openings.find((x) => x.id === s.id) : undefined;
    return o ? { ...o, offset: { ...o.offset }, width: { ...o.width } } : null;
  }
  /** true = do místnosti, false = ven, null = nelze určit */
  get selectedSwingInside(): boolean | null { const o = this.selectedOpening; return o ? swingsIntoRoom(this.floor, o.id) : null; }
  get selectedOpeningProblems(): string[] {
    const o = this.selectedOpening;
    return o ? computeOpenings(this.floor).find((g) => g.id === o.id)?.problems ?? [] : [];
  }
  setOpening(p: OpeningPatch): void {
    const o = this.selectedOpening; if (!o) return;
    this.history.execute(setOpeningCommand(this.floor, o.id, p)); this.changed();
  }
  deleteOpening(): void {
    const o = this.selectedOpening; if (!o) return;
    this.history.execute(deleteOpeningCommand(this.floor, o.id)); this.select.selection = null; this.dimEdit = null; this.changed();
  }
  openOpeningDim(id: string, field: OpeningField): void { this.dimEdit = { opening: { id, field }, move: 'b', typed: '' }; this.touch(); }
  /** Aktuální výběr (rev čte kvůli reaktivitě). */
  get selection(): Hit | null { void this.rev; return this.select.validSelection(); }
  /** Kopie (ne živý objekt modelu), aby se komponenty po změně uvnitř zdi překreslily. */
  get selectedWall() {
    const s = this.selection;
    const w = s?.kind === 'wall' ? this.floor.walls.find((x) => x.id === s.id) : undefined;
    return w ? { ...w, thickness: { ...w.thickness } } : null;
  }
  get selectedLength(): number { const w = this.selectedWall; return w ? wallLength(this.floor, w.id) : 0; }
  get selectedRoom() {
    const s = this.selection;
    if (s?.kind !== 'room' || !s.at) return null;
    const r = namedRoomAt(this.floor, s.at);
    return r ? { at: s.at, area: r.area, perimeter: r.perimeter, name: r.record?.name ?? '', type: r.record?.type ?? '', height: r.record?.height ?? null, bands: this.floor.roofPlanes?.length ? areaByBand(this.floor, r.polygon).bands.filter((b) => b.area >= 0.005) : [] } : null;
  }
  setRoom(p: { name?: string; type?: string; height?: number }): void {
    const s = this.selection; if (s?.kind !== 'room' || !s.at) return;
    this.history.execute(setRoomCommand(this.floor, s.at, p)); this.changed();
  }
  // ------------------------------------------------------------ přepisování kót

  /** Po klepnutí v nástroji Výběr: otevře/zavře přepisování kóty. */
  syncDim(): void {
    const id = this.select.dimHit, od = this.select.openingDimHit;
    this.wizard.on = false;
    if (id?.startsWith('diag:')) { const [, x, y] = id.split(':'); this.openDiag(x!, y!); }
    else if (id) this.openDim(id);
    else if (od) this.openOpeningDim(od.id, od.field);
    else this.dimEdit = null;
  }
  openDim(wallId: string, move: MoveEnd = this.dimEdit?.move ?? 'b'): void { this.dimEdit = { wallId, move, typed: '' }; this.touch(); }
  openDiag(a: string, b: string): void { this.dimEdit = { diag: { a, b }, move: 'both', typed: '' }; this.touch(); }
  cancelDim(): void { this.dimEdit = null; this.wizard.on = false; this.touch(); }
  setDimMove(m: MoveEnd): void { if (this.dimEdit) this.dimEdit = { ...this.dimEdit, move: m }; }
  dimKey(k: string): void {
    const d = this.dimEdit; if (!d) return;
    if (/^\d$/.test(k) || k === ',') this.dimEdit = { ...d, typed: typeCm(d.typed, k) };
    else if (k === '⌫') this.dimEdit = { ...d, typed: d.typed.slice(0, -1) };
    else if (k === 'OK') this.commitDim();
    else if (k === 'NEXT') { if (this.wizard.on) this.wizardSkip(); else this.nextDim(); }
    else if (k === 'PREV') this.wizardPrev();
    else if (k === 'ESC') { this.cancelDim(); return; }
    this.touch();
  }
  /** Text výzvy nad klávesnicí podle toho, co se právě píše. */
  get dimPrompt(): string {
    const d = this.dimEdit; if (!d) return '';
    if (d.opening) {
      const o = this.floor.openings.find((x) => x.id === d.opening!.id);
      return (o ? OPENING_NAMES[o.kind] + ' ' + o.id : 'Otvor') + ' – ' + { offA: 'od rohu A', width: 'šířka', offB: 'od rohu B' }[d.opening.field] + ': napište cm';
    }
    if (d.roofOp) return 'Střešní okno ' + d.roofOp.id + ' – ' + { offset: 'vzdálenost od začátku paty', width: 'šířka', length: 'délka po šikmině', sill: 'výška spodní hrany od podlahy' }[d.roofOp.field] + ': napište cm';
    if (d.roofEave) return 'Šikmina ' + d.roofEave + ' – výška nadezdívky od podlahy: napište cm';
    if (d.diag) return 'Úhlopříčka ' + d.diag.a + '–' + d.diag.b + ': napište cm';
    if (d.thick) return 'Zeď ' + d.thick + ' – tloušťka: napište cm';
    return 'Zeď ' + d.wallId + ': napište délku v cm';
  }
  private nextDim(): void {
    const d = this.dimEdit; if (!d) return;
    if (d.opening) {
      const order: OpeningField[] = ['offA', 'width', 'offB'];
      const next = order[(order.indexOf(d.opening.field) + 1) % order.length]!;
      this.dimEdit = { ...d, opening: { id: d.opening.id, field: next }, typed: '' };
      return;
    }
    if (!d.wallId) { this.dimEdit = null; return; }
    const ws = this.floor.walls; if (!ws.length) return;
    const i = ws.findIndex((w) => w.id === d.wallId);
    const next = ws[(i + 1) % ws.length]!;
    this.select.selection = { kind: 'wall', id: next.id };
    this.dimEdit = { wallId: next.id, move: d.move, typed: '' };
  }
  private commitDim(): void {
    const d = this.dimEdit; if (!d) return;
    const v = parseCm(d.typed);
    if (d.opening) {
      const { id, field } = d.opening;
      if (field === 'width' ? !(v >= 1) : !(v >= 0)) return;
      this.history.execute(field === 'width' ? setOpeningCommand(this.floor, id, { width: v }) : setOpeningOffsetCommand(this.floor, id, field === 'offA' ? 'a' : 'b', v));
      this.changed();
      if (this.wizard.on) { this.wizardAdvance(); return; }
      if (field === 'offA') this.nextDim(); else this.dimEdit = null; // od A → šířka → hotovo
      this.touch();
      return;
    }
    if (d.roofOp) {
      const { id, field } = d.roofOp;
      if (field === 'width' || field === 'length' ? !(v >= 50) : !(v >= 0)) return;
      this.select.selection = { kind: 'roofOpening', id };
      this.setRoofOpening({ offset: { offset: v }, width: { width: v }, length: { lengthOnSlope: v }, sill: { sillHeight: v } }[field]);
      if (this.wizard.on) this.wizardAdvance(); else this.dimEdit = null;
      return;
    }
    if (d.roofEave) {
      if (!(v >= 0)) return;
      this.select.selection = { kind: 'roof', id: d.roofEave };
      this.setRoofEave(v);
      if (this.wizard.on) this.wizardAdvance(); else this.dimEdit = null;
      return;
    }
    if (d.diag) {
      if (!(v >= 1)) return;
      this.history.execute(setDiagonalCommand(this.floor, d.diag.a, d.diag.b, v, 'both'));
      this.changed();
      if (this.wizard.on) this.wizardAdvance(); else this.dimEdit = null;
      return;
    }
    if (d.thick) {
      if (!(v >= 20)) return;
      this.history.execute(setWallCommand(this.floor, d.thick, { thickness: v }));
      this.changed();
      if (this.wizard.on) this.wizardAdvance(); else this.dimEdit = null;
      return;
    }
    if (!(v >= 1) || !d.wallId) return;
    this.history.execute(setWallLengthCommand(this.floor, d.wallId, v, d.move));
    this.changed();
    if (this.wizard.on) { this.wizardAdvance(); return; }
    this.nextDim(); // rovnou další zeď
  }

  // ------------------------------------------------------------ průvodce rozměry (průchod 2)

  private itemsCache: { rev: number; items: WizardItem[] } | null = null;
  /** Všechny měřitelné věci v pořadí místnost po místnosti (přepočítá se po každé změně). */
  get wizardItems(): WizardItem[] {
    if (!this.itemsCache || this.itemsCache.rev !== this.rev) this.itemsCache = { rev: this.rev, items: buildWizardItems(this.floor) };
    return this.itemsCache.items;
  }
  get wizardCurrent(): WizardItem | null { return this.wizard.on ? this.wizardItems[this.wizard.index] ?? null : null; }
  get wizardProgress() { return wizardProgress(this.wizardItems); }
  /** Co ještě není změřeno (vč. přeskočených) – seznam „chybí“. */
  get wizardMissing(): { item: WizardItem; index: number; skipped: boolean }[] {
    return this.wizardItems.map((item, index) => ({ item, index, skipped: this.wizard.skipped.includes(item.key) })).filter((x) => !x.item.done);
  }
  startWizard(): void {
    this.setTool('select');
    this.wizard.skipped = [];
    this.wizard.on = true;
    const items = this.wizardItems;
    const first = items.findIndex((i) => !i.done);
    this.wizardGo(first < 0 ? 0 : first);
  }
  exitWizard(): void { this.wizard.on = false; this.dimEdit = null; this.select.selection = null; this.touch(); }
  /** Přepne přepisování na položku seznamu. */
  wizardGo(index: number): void {
    const items = this.wizardItems;
    const it = items[index];
    if (!it) { this.exitWizard(); return; }
    this.wizard.index = index;
    const move = this.dimEdit?.move ?? 'both';
    if (it.type === 'wall' && it.wallId) { this.select.selection = { kind: 'wall', id: it.wallId }; this.dimEdit = { wallId: it.wallId, move, typed: '' }; }
    else if (it.type === 'thickness' && it.wallId) { this.select.selection = { kind: 'wall', id: it.wallId }; this.dimEdit = { thick: it.wallId, move, typed: '' }; }
    else if (it.type === 'diag' && it.a && it.b) { this.select.selection = null; this.dimEdit = { diag: { a: it.a, b: it.b }, move, typed: '' }; }
    else if (it.type === 'roofEave' && it.roofId) { this.select.selection = { kind: 'roof', id: it.roofId }; this.dimEdit = { roofEave: it.roofId, move, typed: '' }; }
    else if (it.partId && (it.type === 'roOffset' || it.type === 'roWidth' || it.type === 'roLength' || it.type === 'roSill')) {
      this.select.selection = { kind: 'roofOpening', id: it.partId };
      this.dimEdit = { roofOp: { id: it.partId, field: { roOffset: 'offset', roWidth: 'width', roLength: 'length', roSill: 'sill' }[it.type] as 'offset' }, move, typed: '' };
    }
    else if (it.type === 'roofPitch' && it.roofId) { this.select.selection = { kind: 'roof', id: it.roofId }; this.dimEdit = null; }
    else if (it.openingId) { this.select.selection = { kind: 'opening', id: it.openingId }; this.dimEdit = { opening: { id: it.openingId, field: it.type === 'offset' ? 'offA' : 'width' }, move, typed: '' }; }
    this.touch();
  }
  /** Další nezměřená, nepřeskočená položka za aktuální (dokola); po poslední skončí. */
  wizardAdvance(): void {
    const items = this.wizardItems, n = items.length;
    for (let k = 1; k <= n; k++) {
      const i = (this.wizard.index + k) % n;
      const it = items[i]!;
      if (!it.done && !this.wizard.skipped.includes(it.key)) { this.wizardGo(i); return; }
    }
    this.wizardDone = true;
    this.exitWizard();
  }
  wizardSkip(): void {
    const it = this.wizardCurrent; if (!it) return;
    if (!this.wizard.skipped.includes(it.key)) this.wizard.skipped = [...this.wizard.skipped, it.key];
    this.wizardAdvance();
  }
  wizardPrev(): void {
    if (!this.wizard.on) return;
    const n = this.wizardItems.length; if (!n) return;
    this.wizardGo((this.wizard.index - 1 + n) % n);
  }

  // ------------------------------------------------------------ kontrola uzávěru

  private issuesCache: { rev: number; issues: ClosureIssue[] } | null = null;
  get closureIssues(): ClosureIssue[] {
    if (!this.issuesCache || this.issuesCache.rev !== this.rev) this.issuesCache = { rev: this.rev, issues: checkClosure(this.floor) };
    return this.issuesCache.issues;
  }
  /** Rozpustí nesoulad (chyba se rozdělí po obvodu / kóta dostane hodnotu z výkresu). */
  resolveIssue(i: ClosureIssue): void {
    if (!i.fix) return;
    this.history.execute(resolveDimsCommand(this.floor, i.fix)); this.changed();
  }
  /** Přeměřit: otevře kótu, která nesoulad způsobila. */
  remeasureIssue(i: ClosureIssue): void {
    this.wizard.on = false; this.tool = 'select'; this.showClosure = false;
    if (i.roofId) { this.select.selection = { kind: 'roof', id: i.roofId }; this.touch(); return; }
    const d = i.dimId ? this.floor.dimensions.find((x) => x.id === i.dimId) : undefined;
    if (d?.kind === 'diagonal') { this.openDiag(d.refs[0]!, d.refs[1]!); return; }
    const wall = d?.refs[0] ?? i.wallIds?.[0] ?? i.wallId;
    if (wall) { this.select.selection = { kind: 'wall', id: wall }; this.openDim(wall, 'both'); }
  }

  setTool(t: ToolName): void {
    this.commitNoteDraft(); this.note.cancel(); if (t !== 'note') this.note.selectedId = null;
    this.dimEdit = null; this.wizard.on = false; this.opening.cancel();
    if (t in OPENING_TOOLS) this.opening.kind = OPENING_TOOLS[t]!; this.wall.finish(); this.select.cancel(); this.tool = t; this.touch(); }
  setWall(p: { thickness?: number; justify?: Justify; type?: WallType }): void {
    const w = this.selectedWall; if (!w) return;
    this.history.execute(setWallCommand(this.floor, w.id, p)); this.changed();
  }
  splitSelected(): void { const w = this.selectedWall; if (!w) return; this.history.execute(splitWallCommand(this.floor, w.id)); this.changed(); }
  deleteSelected(): void { const w = this.selectedWall; if (!w) return; this.history.execute(deleteWallCommand(this.floor, w.id)); this.select.selection = null; this.changed(); }
  get floor(): Floor { return this.history.floor; }
  touch(): void { this.rev++; }
  changed(): void { syncFurniturePoses(this.floor); syncAnnotations(this.floor); this.note.validate(); this.rev++; this.save(); }
  undo(): void { this.noteDraft = null; this.pl.cancel(); this.wall.finish(); this.select.cancel(); if (this.history.undo()) this.changed(); }
  redo(): void { this.noteDraft = null; this.pl.cancel(); this.wall.finish(); this.select.cancel(); if (this.history.redo()) this.changed(); }
  replaceFloor(f: Floor): void { this.note.selectedId = null; this.noteDraft = null; this.select.selection = null; this.pl.cancel(); this.pl.selectedId = null; this.fEdit = null; this.history = new History(syncedFloor(f)); this.wall.finish(); this.changed(); }
  clear(): void { this.note.selectedId = null; this.noteDraft = null; this.select.selection = null; this.pl.cancel(); this.pl.selectedId = null; this.fEdit = null; this.history = new History(createFloor()); this.wall.finish(); this.changed(); }

  // ------------------------------------------------------------ poznámky

  /** Vybraná poznámka (kopie, aby se panel po změně překreslil). */
  get selectedNote(): Annotation | null {
    void this.rev;
    this.note.validate();
    const a = this.note.selected;
    return a ? { ...a, anchor: a.anchor ? { ...a.anchor, offset: { ...a.anchor.offset } } : null, leaderTo: a.leaderTo ? { ...a.leaderTo } : null } : null;
  }
  /** Textové pole zaměří a vybere v něm text (volat přímo z obsluhy klepnutí, jinak iPad klávesnici neotevře). */
  focusNoteText(): void {
    const a = this.note.selected, el = this.noteInput; if (!a || !el) return;
    el.value = a.text; this.noteDraft = { id: a.id, text: a.text };
    el.focus(); el.select();
  }
  /** Dopsaný text zapíše jedním příkazem; prázdný text poznámku smaže. */
  commitNoteDraft(): void {
    const d = this.noteDraft; this.noteDraft = null;
    if (!d) return;
    const a = this.floor.annotations?.find((x) => x.id === d.id);
    if (!a || a.text === d.text) return;
    if (!d.text.trim()) { this.history.execute(removeAnnotationCommand(this.floor, a.id)); this.note.selectedId = null; }
    else this.history.execute(patchAnnotationCommand(this.floor, a.id, { text: d.text }));
    this.changed();
  }
  selectNote(id: string | null): void { this.commitNoteDraft(); this.note.selectedId = id; this.touch(); }
  setNoteKind(k: AnnotationKind): void { this.note.kind = k; this.touch(); }
  /** Změní typ vybrané poznámky (velikost a tučnost zůstanou, jen u nadpisu se použije výchozí). */
  changeNoteType(k: AnnotationKind): void {
    this.commitNoteDraft();
    const a = this.note.selected; this.note.kind = k; if (!a || a.kind === k) { this.touch(); return; }
    const d = NOTE_DEFAULTS[k];
    const tip = a.leaderTo ?? { x: a.x + Math.round(a.size * 4), y: a.y + Math.round(a.size * 3) };
    this.history.execute(patchAnnotationCommand(this.floor, a.id, { kind: k, leaderTo: k === 'callout' ? tip : null, print: k === 'workNote' ? false : a.kind === 'workNote' ? true : a.print, ...(k === 'title' ? { size: d.size, bold: true } : {}) }));
    this.changed();
  }
  setNote(p: Partial<Pick<Annotation, 'size' | 'bold' | 'print' | 'rotation'>>): void {
    this.commitNoteDraft();
    const a = this.note.selected; if (!a) return;
    const q = { ...p };
    if (q.size !== undefined) q.size = Math.max(20, Math.min(5000, Math.round(q.size)));
    if (q.rotation !== undefined) q.rotation = ((Math.round(q.rotation) % 360) + 360) % 360;
    this.history.execute(patchAnnotationCommand(this.floor, a.id, q)); this.changed();
  }
  rotateNote(deg: number): void { const a = this.note.selected; if (a) this.setNote({ rotation: a.rotation + deg }); }
  detachNote(): void { const a = this.note.selected; if (!a?.anchor) return; this.history.execute(patchAnnotationCommand(this.floor, a.id, { anchor: null })); this.changed(); }
  duplicateNote(): void {
    this.commitNoteDraft();
    const a = this.note.selected; if (!a) return;
    const { id: _id, ...rest } = structuredClone(a);
    const dx = Math.round(a.size * 1.5), dy = Math.round(a.size * 1.5);
    this.history.execute(addAnnotationCommand(this.floor, { ...rest, x: a.x + dx, y: a.y + dy, anchor: null, leaderTo: a.leaderTo ? { x: a.leaderTo.x + dx, y: a.leaderTo.y + dy } : null }));
    this.note.selectedId = this.floor.annotations!.at(-1)!.id; this.changed();
  }
  deleteNote(): void {
    const a = this.note.selected; if (!a) return;
    this.noteDraft = null; this.history.execute(removeAnnotationCommand(this.floor, a.id)); this.note.selectedId = null; this.changed();
  }

  private save(): void { try { localStorage.setItem(KEY, JSON.stringify(this.history.floor)); } catch { /* bez úložiště */ } }
  private load(): void {
    try {
      const s = localStorage.getItem(KEY);
      if (s) this.history = new History(syncedFloor(JSON.parse(s) as Floor));
    } catch { /* poškozená data se ignorují */ }
  }
}
