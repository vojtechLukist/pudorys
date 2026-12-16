import { describe, expect, it } from 'vitest';
import { syncAnnotations } from '../core/annotations/anchor';
import { noteAt, noteBox, noteCorners, printedNotesBounds } from '../core/annotations/geometry';
import { planLayout } from '../core/export/layout';
import { addAnnotationCommand, createFloor, History, normalizeFloor, patchAnnotationCommand, removeAnnotationCommand, type Command, type Floor } from '../core/model';
import { NoteTool } from './noteTool';

/** čtverec 4×4 m: zdi w1 (nahoře), w2, w3, w4 */
function square(): Floor {
  const f = createFloor();
  f.nodes = [{ id: 'n1', x: 0, y: 0, locked: false }, { id: 'n2', x: 4000, y: 0, locked: false }, { id: 'n3', x: 4000, y: 4000, locked: false }, { id: 'n4', x: 0, y: 4000, locked: false }];
  const w = (id: string, a: string, b: string) => ({ id, a, b, thickness: { value: 300, status: 'estimated' as const }, justify: 'center' as const, type: 'exterior' as const, height: null });
  f.walls = [w('w1', 'n1', 'n2'), w('w2', 'n2', 'n3'), w('w3', 'n3', 'n4'), w('w4', 'n4', 'n1')];
  return f;
}
function setup(f = square()) {
  const h = new History(f);
  const t = new NoteTool({ floor: () => h.floor, execute: (c: Command) => { h.execute(c); syncAnnotations(h.floor); }, snapTol: () => 100, layers: () => ({ showNotes: true, showWork: true }) });
  return { h, t };
}

describe('model poznámek', () => {
  it('starý projekt bez poznámek se otevře beze změny', () => {
    const old = JSON.parse(JSON.stringify(createFloor())) as Floor;
    delete old.annotations;
    expect(normalizeFloor(old).annotations).toEqual([]);
  });
  it('přidání, úprava a smazání jdou vrátit i opakovat', () => {
    const h = new History(createFloor());
    h.execute(addAnnotationCommand(h.floor, { kind: 'title', text: 'SKLEP', x: 0, y: 0, rotation: 0, size: 400, bold: true, anchor: null, leaderTo: null, linkedToFloorName: false, print: true }));
    expect(h.floor.annotations![0]).toMatchObject({ id: 'an1', text: 'SKLEP' });
    h.execute(patchAnnotationCommand(h.floor, 'an1', { text: '1.NP', size: 555 }));
    expect(h.floor.annotations![0]).toMatchObject({ text: '1.NP', size: 555 });
    h.execute(removeAnnotationCommand(h.floor, 'an1'));
    expect(h.floor.annotations).toHaveLength(0);
    h.undo(); expect(h.floor.annotations).toHaveLength(1);
    h.undo(); expect(h.floor.annotations![0]!.text).toBe('SKLEP');
    h.redo(); expect(h.floor.annotations![0]!.text).toBe('1.NP');
    expect(normalizeFloor(JSON.parse(JSON.stringify(h.floor)) as Floor).annotations).toEqual(h.floor.annotations);
  });
});

describe('geometrie poznámek', () => {
  it('rámeček roste s textem, velikostí a počtem řádků', () => {
    const a = { text: 'SKLEP', size: 200, bold: false };
    expect(noteBox({ ...a, text: 'SKLEP SKLEP' }).w).toBeGreaterThan(noteBox(a).w);
    expect(noteBox({ ...a, size: 400 }).w).toBeCloseTo(noteBox(a).w * 2, 3);
    expect(noteBox({ ...a, text: 'a\nb' }).h).toBeGreaterThan(noteBox(a).h);
  });
  it('otočená poznámka se trefuje v otočeném rámečku', () => {
    const f = createFloor();
    f.annotations = [{ id: 'an1', kind: 'label', text: 'Dlouhý text poznámky', x: 0, y: 0, rotation: 90, size: 200, bold: false, anchor: null, leaderTo: null, linkedToFloorName: false, print: true }];
    const b = noteBox(f.annotations[0]!);
    expect(noteAt(f, { x: 0, y: b.w / 2 - 10 }, 0)?.id).toBe('an1');
    expect(noteAt(f, { x: b.w / 2 - 10, y: 0 }, 0)).toBeNull();
    const c = noteCorners(f.annotations[0]!);
    expect(Math.max(...c.map((p) => p.y)) - Math.min(...c.map((p) => p.y))).toBeCloseTo(b.w, 3);
  });
  it('vrstvy: skrytá poznámka se netrefí', () => {
    const f = createFloor();
    f.annotations = [{ id: 'an1', kind: 'workNote', text: 'x', x: 0, y: 0, rotation: 0, size: 200, bold: false, anchor: null, leaderTo: null, linkedToFloorName: false, print: false }];
    expect(noteAt(f, { x: 0, y: 0 }, 0, { showWork: false })).toBeNull();
    expect(noteAt(f, { x: 0, y: 0 }, 0, { showWork: true })?.id).toBe('an1');
  });
});

describe('NoteTool', () => {
  it('klepnutí do prázdna vloží poznámku zvoleného typu a vybere ji', () => {
    const { h, t } = setup();
    t.kind = 'title';
    expect(t.tap({ x: 9000, y: 9000 })).toBe('inserted');
    expect(h.floor.annotations![0]).toMatchObject({ kind: 'title', bold: true, x: 9000, y: 9000, print: true });
    expect(t.selectedId).toBe('an1');
    expect(t.tap({ x: 9000, y: 9000 })).toBe('selected');
    expect(h.floor.annotations).toHaveLength(1);
  });
  it('pracovní poznámka se ve výchozím stavu netiskne', () => {
    const { h, t } = setup(); t.kind = 'workNote'; t.tap({ x: 9000, y: 9000 });
    expect(h.floor.annotations![0]!.print).toBe(false);
  });
  it('tažení je jediný krok Zpět a pustění na zeď poznámku ukotví; zeď ji pak veze', () => {
    const { h, t } = setup(); t.kind = 'label'; t.tap({ x: 9000, y: 9000 });
    t.down({ x: 9000, y: 9000 }); t.move({ x: 5000, y: 2000 }); t.move({ x: 4000, y: 2000 }); t.up({ x: 4000, y: 2000 });
    expect(h.floor.annotations![0]).toMatchObject({ x: 4000, y: 2000, anchor: { type: 'wall', id: 'w2' } });
    expect(h.commands).toHaveLength(2);
    h.floor.nodes.find((n) => n.id === 'n2')!.x = 5000; h.floor.nodes.find((n) => n.id === 'n3')!.x = 5000;
    syncAnnotations(h.floor);
    expect(h.floor.annotations![0]).toMatchObject({ x: 5000, y: 2000 });
    h.undo(); expect(h.floor.annotations![0]).toMatchObject({ x: 9000, y: 9000, anchor: null });
  });
  it('smazaná zeď poznámku uvolní a nechá ji na místě', () => {
    const { h, t } = setup(); t.kind = 'label'; t.tap({ x: 4000, y: 2000 });
    expect(h.floor.annotations![0]!.anchor?.type).toBe('wall');
    h.floor.walls = h.floor.walls.filter((w) => w.id !== 'w2'); syncAnnotations(h.floor);
    expect(h.floor.annotations![0]).toMatchObject({ anchor: null, x: 4000, y: 2000 });
  });
  it('popisek s odkazem: šipka se drží prvku, text zůstává, konec jde přetáhnout', () => {
    const { h, t } = setup(); t.kind = 'callout'; t.tap({ x: 9000, y: 9000 });
    const a = h.floor.annotations![0]!;
    expect(a.leaderTo).not.toBeNull();
    t.selectedId = a.id;
    t.down({ x: a.leaderTo!.x, y: a.leaderTo!.y }); t.move({ x: 4000, y: 1000 }); t.up({ x: 4000, y: 1000 });
    expect(h.floor.annotations![0]).toMatchObject({ x: 9000, y: 9000, leaderTo: { x: 4000, y: 1000 }, anchor: { type: 'wall', id: 'w2' } });
    h.floor.nodes.find((n) => n.id === 'n2')!.y = 1000; h.floor.nodes.find((n) => n.id === 'n3')!.y = 5000;
    syncAnnotations(h.floor);
    expect(h.floor.annotations![0]!.leaderTo).toEqual({ x: 4000, y: 2000 });
    expect(h.floor.annotations![0]).toMatchObject({ x: 9000, y: 9000 });
  });
});

describe('poznámky a export', () => {
  it('tištěné poznámky rozšíří list, pracovní ne', () => {
    const f = square();
    const base = planLayout(f, 'A3', 100);
    f.annotations = [
      { id: 'an1', kind: 'title', text: 'GARÁŽ', x: 12000, y: 2000, rotation: 0, size: 400, bold: true, anchor: null, leaderTo: null, linkedToFloorName: false, print: true },
      { id: 'an2', kind: 'workNote', text: 'x', x: -30000, y: 0, rotation: 0, size: 200, bold: false, anchor: null, leaderTo: null, linkedToFloorName: false, print: false },
    ];
    expect(printedNotesBounds(f)!.maxX).toBeGreaterThan(12000);
    expect(printedNotesBounds(f)!.minX).toBeGreaterThan(-1);
    expect(planLayout(f, 'A3', 100).planPaperW).toBeGreaterThan(base.planPaperW);
  });
});
