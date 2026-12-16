import { planWallDraw, type Endpoint } from '../geometry/split';
import { dist, dot, len, pointInPolygon, sub, type Pt } from '../geometry/vec';
import { detectRooms } from '../geometry/rooms';
import { solveFloor } from '../solver/solve';
import { applyCommand, type Command, type Op } from './history';
import { collectionOf, nextId } from './project';
import { OPENING_PRESETS, WALL_PRESETS, type Collection, type Floor, type Justify, type Opening, type OpeningKind, type Room, type Status, type Wall, type WallType } from './types';

/** Staví příkaz nad kopií patra, aby šlo (ne)vznikající id a indexy navazovat jedno na druhé. */
class Builder {
  readonly ops: Op[] = [];
  readonly work: Floor;
  constructor(floor: Floor, readonly label: string) { this.work = structuredClone(floor); }

  private push(op: Op): void { this.ops.push(op); applyCommand(this.work, { label: '', ops: [op] }); }
  add<T extends { id: string }>(coll: Collection, item: T): T {
    this.push({ t: 'add', coll, item, index: collectionOf(this.work, coll).length });
    return item;
  }
  remove(coll: Collection, id: string): void {
    const l = collectionOf(this.work, coll);
    const index = l.findIndex((i) => i.id === id);
    if (index < 0) return;
    this.push({ t: 'remove', coll, item: structuredClone(l[index]!), index });
  }
  patch(coll: Collection, id: string, after: Record<string, unknown>): void {
    const cur = (collectionOf(this.work, coll) as unknown as Record<string, unknown>[]).find((i) => i.id === id);
    if (!cur) return;
    const before: Record<string, unknown> = {};
    for (const k of Object.keys(after)) before[k] = structuredClone(cur[k]);
    this.push({ t: 'patch', coll, id, before, after });
  }
  id(coll: Collection): string { return nextId(this.work, coll); }
  done(): Command { return { label: this.label, ops: this.ops }; }
}

const nodePt = (f: Floor, id: string): Pt => f.nodes.find((n) => n.id === id)!;

/**
 * Rozdělí zeď uzlem (T/X spoj). Zeď `wallId` zůstane úsekem a→uzel, vznikne uzel→b se stejnými vlastnostmi.
 * Otvory se přesunou na úsek, kam spadají. Vrací id nového úseku.
 */
function splitWall(b: Builder, wallId: string, nodeId: string): string {
  const w = b.work.walls.find((x) => x.id === wallId)!;
  const pa = nodePt(b.work, w.a), pb = nodePt(b.work, w.b), pn = nodePt(b.work, nodeId);
  const total = dist(pa, pb), d1 = dist(pa, pn);
  for (const d of b.work.dimensions.filter((x) => x.refs.includes(wallId))) b.remove('dimensions', d.id);
  const newId = b.id('walls');
  const tail: Wall = { ...structuredClone(w), id: newId, a: nodeId, b: w.b };
  b.patch('walls', wallId, { b: nodeId });
  b.add('walls', tail);
  for (const o of b.work.openings.filter((x) => x.wall === wallId)) {
    const startFromA = o.offset.from === 'a' ? o.offset.value : total - o.offset.value - o.width.value;
    if (startFromA >= d1) {
      const off = startFromA - d1;
      b.patch('openings', o.id, {
        wall: newId,
        offset: { ...o.offset, value: Math.round(o.offset.from === 'a' ? off : total - d1 - off - o.width.value) },
      });
    } else if (o.offset.from === 'b') {
      // zůstává na prvním úseku, ale odsazení od b se musí přepočítat vůči novému konci
      b.patch('openings', o.id, { offset: { ...o.offset, from: 'a', value: Math.round(startFromA) } });
    }
  }
  return newId;
}

export interface DrawWallOptions {
  type?: WallType;
  thickness?: number;
  justify?: Justify;
  status?: Status;
  height?: number | null;
}

/**
 * Nakreslí zeď A→B. Přichytí koncové body na uzly, rozdělí zdi při T/X spojích.
 * Vrací příkaz (nic nemění) – proveďte ho přes History.execute.
 */
export function drawWallCommand(floor: Floor, a: Endpoint, bEnd: Endpoint, opt: DrawWallOptions = {}): Command {
  const b = new Builder(floor, 'Zeď');
  const type = opt.type ?? 'partition';
  const thickness = Math.round(opt.thickness ?? WALL_PRESETS[type].thickness);
  const plan = planWallDraw(b.work, a, bEnd);
  const ids: string[] = [];
  // 1) uzly (a rozdělení zdí, na které se napojujeme)
  for (const br of plan.breaks) {
    let nodeId = br.nodeId;
    if (!nodeId) {
      nodeId = b.id('nodes');
      b.add('nodes', { id: nodeId, x: Math.round(br.pt.x), y: Math.round(br.pt.y), locked: false });
    }
    if (br.splitWall) {
      const w = b.work.walls.find((x) => x.id === br.splitWall);
      // zeď mohla být rozdělena dřív v tomtéž tahu → najdi úsek, který bod obsahuje
      const target = w && pieceContaining(b.work, w.id, nodeId);
      if (target) splitWall(b, target, nodeId);
    }
    ids.push(nodeId);
  }
  // 2) úseky nové zdi
  for (let i = 0; i + 1 < ids.length; i++) {
    const from = ids[i]!, to = ids[i + 1]!;
    if (from === to) continue;
    if (b.work.walls.some((w) => (w.a === from && w.b === to) || (w.a === to && w.b === from))) continue;
    b.add('walls', {
      id: b.id('walls'), a: from, b: to,
      thickness: { value: thickness, status: opt.status ?? 'estimated' },
      justify: opt.justify ?? 'inner', type, height: opt.height ?? null,
    } satisfies Wall);
  }
  return b.done();
}

/** Úsek původní zdi (po případném předchozím dělení), na kterém leží uzel. */
function pieceContaining(f: Floor, wallId: string, nodeId: string): string | null {
  const p = nodePt(f, nodeId);
  const orig = f.walls.find((w) => w.id === wallId);
  if (!orig) return null;
  // všechny úseky řetězu navazujícího na původní zeď (stejná přímka)
  for (const w of f.walls) {
    if (w.a === nodeId || w.b === nodeId) continue;
    const pa = nodePt(f, w.a), pb = nodePt(f, w.b);
    const ab = sub(pb, pa), L = len(ab);
    if (L === 0) continue;
    const t = dot(sub(p, pa), ab) / (L * L);
    const dd = Math.abs((p.x - pa.x) * ab.y - (p.y - pa.y) * ab.x) / L;
    if (dd <= 1 && t > 0 && t < 1) return w.id;
  }
  return null;
}

export function moveNodeCommand(floor: Floor, nodeId: string, x: number, y: number): Command {
  const b = new Builder(floor, 'Posun uzlu');
  b.patch('nodes', nodeId, { x: Math.round(x), y: Math.round(y) });
  return b.done();
}

export function setWallCommand(
  floor: Floor, wallId: string,
  p: { thickness?: number; thicknessStatus?: Status; justify?: Justify; type?: WallType },
): Command {
  const b = new Builder(floor, 'Vlastnosti zdi');
  const w = floor.walls.find((x) => x.id === wallId);
  if (!w) return b.done();
  const after: Record<string, unknown> = {};
  if (p.thickness !== undefined) after.thickness = { value: Math.round(p.thickness), status: p.thicknessStatus ?? 'measured' };
  if (p.justify) after.justify = p.justify;
  if (p.type) after.type = p.type;
  b.patch('walls', wallId, after);
  return b.done();
}

/** Smaže zeď i její otvory a uzly, které by zůstaly osamocené. */
export function deleteWallCommand(floor: Floor, wallId: string): Command {
  const b = new Builder(floor, 'Smazání zdi');
  const w = floor.walls.find((x) => x.id === wallId);
  if (!w) return b.done();
  for (const o of floor.openings.filter((x) => x.wall === wallId)) b.remove('openings', o.id);
  for (const d of floor.dimensions.filter((x) => x.refs.includes(wallId))) b.remove('dimensions', d.id);
  b.remove('walls', wallId);
  for (const nid of new Set([w.a, w.b])) {
    if (!b.work.walls.some((x) => x.a === nid || x.b === nid)) {
      for (const d of b.work.dimensions.filter((x) => x.kind === 'diagonal' && x.refs.includes(nid))) b.remove('dimensions', d.id);
      b.remove('nodes', nid);
    }
  }
  return b.done();
}

export function addRoomCommand(floor: Floor, name: string, type: string, seed: Pt): Command {
  const b = new Builder(floor, 'Místnost');
  const room: Room = { id: b.id('rooms'), name, type, seed: { x: Math.round(seed.x), y: Math.round(seed.y) } };
  b.add('rooms', room);
  return b.done();
}

/** Posune několik uzlů najednou (tažení uzlu / celé zdi). Jeden příkaz = jeden krok Zpět. */
export function moveNodesCommand(floor: Floor, moves: { id: string; x: number; y: number }[]): Command {
  const b = new Builder(floor, 'Posun');
  for (const m of moves) b.patch('nodes', m.id, { x: Math.round(m.x), y: Math.round(m.y) });
  const moved = new Set(moves.map((m) => m.id));
  // ručně posunutá úhlopříčka přepisuje svou kótu
  for (const d of b.work.dimensions.filter((x) => x.kind === 'diagonal' && x.refs.some((r) => moved.has(r)))) {
    const l = Math.round(dist(nodePt(b.work, d.refs[0]!), nodePt(b.work, d.refs[1]!)));
    if (l !== d.value) b.patch('dimensions', d.id, { value: l, status: 'estimated' });
  }
  // ručně posunutá zeď přepisuje svou kótu: nová délka, status zpět na odhad
  for (const w of b.work.walls.filter((x) => moved.has(x.a) || moved.has(x.b))) {
    const d = b.work.dimensions.find((x) => x.kind === 'wallLength' && x.refs[0] === w.id);
    if (!d) continue;
    const len = Math.round(dist(nodePt(b.work, w.a), nodePt(b.work, w.b)));
    if (len !== d.value) b.patch('dimensions', d.id, { value: len, status: 'estimated' });
  }
  return b.done();
}

/**
 * Sloučí uzel `from` do uzlu `into` (puštění uzlu na jiný uzel): zdi se přepojí, zdi
 * zdegenerované na bod nebo duplicitní se odstraní i s otvory.
 */
export function mergeNodesCommand(floor: Floor, from: string, into: string): Command {
  const b = new Builder(floor, 'Spojení uzlů');
  if (from === into) return b.done();
  for (const w of b.work.walls.filter((x) => x.a === from || x.b === from)) {
    b.patch('walls', w.id, { a: w.a === from ? into : w.a, b: w.b === from ? into : w.b });
  }
  const seen = new Set<string>();
  for (const w of [...b.work.walls]) {
    const key = [w.a, w.b].sort().join('|');
    if (w.a === w.b || seen.has(key)) {
      for (const o of b.work.openings.filter((x) => x.wall === w.id)) b.remove('openings', o.id);
      b.remove('walls', w.id);
    } else seen.add(key);
  }
  for (const d of b.work.dimensions.filter((x) => x.kind === 'diagonal' && x.refs.includes(from))) b.remove('dimensions', d.id);
  b.remove('nodes', from);
  return b.done();
}

/** Rozdělí zeď v poměru t (0–1, výchozí střed) novým uzlem. */
export function splitWallCommand(floor: Floor, wallId: string, t = 0.5): Command {
  const b = new Builder(floor, 'Rozdělení zdi');
  const w = floor.walls.find((x) => x.id === wallId);
  if (!w) return b.done();
  const pa = nodePt(floor, w.a), pb = nodePt(floor, w.b);
  const nodeId = b.id('nodes');
  b.add('nodes', { id: nodeId, x: Math.round(pa.x + (pb.x - pa.x) * t), y: Math.round(pa.y + (pb.y - pa.y) * t), locked: false });
  splitWall(b, wallId, nodeId);
  return b.done();
}

export type MoveEnd = 'a' | 'b' | 'both';

/**
 * Přepíše kótu délky zdi číslem (status measured) a dorovná výkres řešičem.
 * `move` určuje, který konec zdi se pohne (druhý je zamčený); 'both' = oba podle potřeby.
 * Ostatní změřené kóty zůstávají.
 */
export function setWallLengthCommand(floor: Floor, wallId: string, value: number, move: MoveEnd = 'b', now = new Date().toISOString().slice(0, 16)): Command {
  const b = new Builder(floor, 'Kóta');
  const w = floor.walls.find((x) => x.id === wallId);
  const v = Math.round(value);
  if (!w || !(v >= 1)) return b.done();
  const existing = b.work.dimensions.find((d) => d.kind === 'wallLength' && d.refs[0] === wallId);
  const fields = { value: v, status: 'measured' as const, measuredAt: now, face: w.justify };
  if (existing) b.patch('dimensions', existing.id, fields);
  else b.add('dimensions', { id: b.id('dimensions'), kind: 'wallLength' as const, refs: [wallId], ...fields });

  const lock = new Set<string>();
  if (move === 'a') lock.add(w.b);
  if (move === 'b') lock.add(w.a);
  // konec, který se nemá hýbat, zůstane; druhý se nejdřív přesune na požadovanou délku v původním směru
  const pa = nodePt(b.work, w.a), pb = nodePt(b.work, w.b);
  const L = dist(pa, pb);
  if (L > 0) {
    const ux = (pb.x - pa.x) / L, uy = (pb.y - pa.y) / L;
    if (move === 'b') b.patch('nodes', w.b, { x: Math.round(pa.x + ux * v), y: Math.round(pa.y + uy * v) });
    else if (move === 'a') b.patch('nodes', w.a, { x: Math.round(pb.x - ux * v), y: Math.round(pb.y - uy * v) });
  }
  const { positions } = solveFloor(b.work, { lock, reference: floor });
  for (const n of b.work.nodes) {
    const p = positions.get(n.id)!;
    if (p.x !== n.x || p.y !== n.y) b.patch('nodes', n.id, { x: p.x, y: p.y });
  }
  return b.done();
}

/** Pojmenuje místnost obklopující bod `at` (vytvoří nebo upraví záznam se „semínkem“). */
export function setRoomCommand(floor: Floor, at: Pt, p: { name?: string; type?: string; height?: number }): Command {
  const b = new Builder(floor, 'Místnost');
  const poly = detectRooms(floor).filter((r) => pointInPolygon(at, r.polygon)).sort((x, y) => x.area - y.area)[0]?.polygon;
  if (!poly) return b.done();
  const rec = floor.rooms.find((r) => pointInPolygon(r.seed, poly));
  if (rec) b.patch('rooms', rec.id, { ...(p.name !== undefined ? { name: p.name } : {}), ...(p.type !== undefined ? { type: p.type } : {}), ...(p.height !== undefined ? { height: Math.round(p.height) } : {}) });
  else b.add('rooms', { id: b.id('rooms'), name: p.name ?? '', type: p.type ?? 'other', seed: { x: Math.round(at.x), y: Math.round(at.y) }, ...(p.height !== undefined ? { height: Math.round(p.height) } : {}) } satisfies Room);
  return b.done();
}

// ---------------------------------------------------------------- otvory

/** Vloží otvor do zdi; `start` = vzdálenost jeho začátku od uzlu A podél zdi (mm). */
export function addOpeningCommand(floor: Floor, wallId: string, kind: OpeningKind, start: number, over: Partial<Pick<Opening, 'height' | 'sill'>> & { width?: number } = {}): Command {
  const b = new Builder(floor, 'Otvor');
  if (!floor.walls.some((w) => w.id === wallId)) return b.done();
  const pr = OPENING_PRESETS[kind];
  b.add('openings', {
    id: b.id('openings'), wall: wallId, kind,
    offset: { value: Math.max(0, Math.round(start)), from: 'a', status: 'estimated' },
    width: { value: Math.round(over.width ?? pr.width), status: 'estimated' },
    height: over.height ?? pr.height, sill: over.sill ?? pr.sill,
    hinge: pr.hinged ? 'a' : null, swing: pr.hinged ? 'left' : null,
  } satisfies Opening);
  return b.done();
}

/** Přesune otvor na zeď `wallId` (i jinou) do polohy `start`; je to odhad, ne měření. */
export function moveOpeningCommand(floor: Floor, id: string, wallId: string, start: number): Command {
  const b = new Builder(floor, 'Posun otvoru');
  const o = floor.openings.find((x) => x.id === id);
  if (!o) return b.done();
  b.patch('openings', id, { wall: wallId, offset: { value: Math.round(start), from: 'a', status: 'estimated' } });
  return b.done();
}

export interface OpeningPatch {
  kind?: OpeningKind; width?: number; height?: number; sill?: number;
  flipHinge?: boolean; flipSwing?: boolean;
}

/** Změna vlastností otvoru. Změna druhu doplní výchozí rozměry a směr dveří. */
export function setOpeningCommand(floor: Floor, id: string, p: OpeningPatch): Command {
  const b = new Builder(floor, 'Vlastnosti otvoru');
  const o = floor.openings.find((x) => x.id === id);
  if (!o) return b.done();
  const after: Record<string, unknown> = {};
  if (p.kind && p.kind !== o.kind) {
    const pr = OPENING_PRESETS[p.kind];
    after.kind = p.kind; after.height = pr.height; after.sill = pr.sill;
    after.hinge = pr.hinged ? (o.hinge ?? 'a') : null;
    after.swing = pr.hinged ? (o.swing ?? 'left') : null;
  }
  if (p.width !== undefined) after.width = { value: Math.round(p.width), status: 'measured' };
  if (p.height !== undefined) after.height = Math.round(p.height);
  if (p.sill !== undefined) after.sill = Math.round(p.sill);
  if (p.flipHinge && (after.hinge ?? o.hinge)) after.hinge = (after.hinge ?? o.hinge) === 'a' ? 'b' : 'a';
  if (p.flipSwing && (after.swing ?? o.swing)) after.swing = (after.swing ?? o.swing) === 'left' ? 'right' : 'left';
  b.patch('openings', id, after);
  return b.done();
}

/**
 * Zadání změřené vzdálenosti od rohu: `from` = od kterého uzlu zdi (a/b) k nejbližší hraně otvoru.
 * Šířka otvoru se nemění, otvor se posune.
 */
export function setOpeningOffsetCommand(floor: Floor, id: string, from: 'a' | 'b', value: number): Command {
  const b = new Builder(floor, 'Kóta otvoru');
  const o = floor.openings.find((x) => x.id === id);
  if (!o) return b.done();
  b.patch('openings', id, { offset: { value: Math.max(0, Math.round(value)), from, status: 'measured' } });
  return b.done();
}

export function deleteOpeningCommand(floor: Floor, id: string): Command {
  const b = new Builder(floor, 'Smazání otvoru');
  b.remove('openings', id);
  return b.done();
}

// ---------------------------------------------------------------- úhlopříčky a rozpuštění nesouladu

/**
 * Změřená úhlopříčka mezi uzly `a` a `b` (typicky kontrola čtyřúhelníku). Řešič výkres dorovná.
 * `move`: který konec se pohne ('both' = oba podle potřeby).
 */
export function setDiagonalCommand(floor: Floor, a: string, bNode: string, value: number, move: MoveEnd = 'both', now = new Date().toISOString().slice(0, 16)): Command {
  const b = new Builder(floor, 'Úhlopříčka');
  const v = Math.round(value);
  if (a === bNode || !(v >= 1) || !floor.nodes.some((n) => n.id === a) || !floor.nodes.some((n) => n.id === bNode)) return b.done();
  const existing = b.work.dimensions.find((d) => d.kind === 'diagonal' && d.refs.includes(a) && d.refs.includes(bNode));
  const fields = { value: v, status: 'measured' as const, measuredAt: now };
  if (existing) b.patch('dimensions', existing.id, { ...fields, measuredValue: undefined });
  else b.add('dimensions', { id: b.id('dimensions'), kind: 'diagonal' as const, refs: [a, bNode], ...fields });
  const lock = new Set<string>();
  if (move === 'a') lock.add(bNode);
  if (move === 'b') lock.add(a);
  const pa = nodePt(b.work, a), pb = nodePt(b.work, bNode);
  const L = dist(pa, pb);
  if (L > 0 && move !== 'both') {
    const ux = (pb.x - pa.x) / L, uy = (pb.y - pa.y) / L;
    if (move === 'b') b.patch('nodes', bNode, { x: Math.round(pa.x + ux * v), y: Math.round(pa.y + uy * v) });
    else b.patch('nodes', a, { x: Math.round(pb.x - ux * v), y: Math.round(pb.y - uy * v) });
  }
  const { positions } = solveFloor(b.work, { lock, reference: floor });
  for (const n of b.work.nodes) {
    const p = positions.get(n.id)!;
    if (p.x !== n.x || p.y !== n.y) b.patch('nodes', n.id, { x: p.x, y: p.y });
  }
  return b.done();
}

/** Aktuální délka, kterou kóta ve výkresu skutečně má. */
export function dimensionActual(floor: Floor, d: { kind: string; refs: string[] }): number | null {
  if (d.kind === 'wallLength') {
    const w = floor.walls.find((x) => x.id === d.refs[0]);
    return w ? Math.round(dist(nodePt(floor, w.a), nodePt(floor, w.b))) : null;
  }
  if (d.kind === 'diagonal') {
    const a = floor.nodes.find((n) => n.id === d.refs[0]), c = floor.nodes.find((n) => n.id === d.refs[1]);
    return a && c ? Math.round(dist(a, c)) : null;
  }
  return null;
}

/**
 * Rozpustí nesoulad: kóty dostanou nové hodnoty (původní naměřené číslo se uchová v \`measuredValue\`)
 * a výkres se dorovná řešičem. \`fixes\` navrhuje checkClosure().
 */
export function resolveDimsCommand(floor: Floor, fixes: { dimId: string; value: number }[]): Command {
  const b = new Builder(floor, 'Rozpuštění nesouladu');
  for (const f of fixes) {
    const d = b.work.dimensions.find((x) => x.id === f.dimId);
    if (!d || f.value === d.value) continue;
    b.patch('dimensions', d.id, { value: Math.round(f.value), measuredValue: d.measuredValue ?? d.value });
  }
  if (b.ops.length === 0) return b.done();
  const { positions } = solveFloor(b.work, { reference: floor });
  for (const n of b.work.nodes) {
    const p = positions.get(n.id)!;
    if (p.x !== n.x || p.y !== n.y) b.patch('nodes', n.id, { x: p.x, y: p.y });
  }
  return b.done();
}
