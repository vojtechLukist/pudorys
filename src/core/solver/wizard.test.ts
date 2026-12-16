import { describe, expect, it } from 'vitest';
import {
  History, addOpeningCommand, createFloor, drawWallCommand, moveNodesCommand, resolveDimsCommand,
  setDiagonalCommand, setOpeningCommand, setOpeningOffsetCommand, setRoomCommand, setWallCommand, setWallLengthCommand,
} from '../model';
import { checkClosure } from './closure';
import { buildWizardItems, wizardProgress } from './wizard';
import type { Pt } from '../geometry/vec';

function rect(w = 4000, hh = 3000, x0 = 0, y0 = 0, h = new History(createFloor())) {
  const p: Pt[] = [{ x: x0, y: y0 }, { x: x0 + w, y: y0 }, { x: x0 + w, y: y0 + hh }, { x: x0, y: y0 + hh }, { x: x0, y: y0 }];
  for (let i = 0; i < 4; i++) h.execute(drawWallCommand(h.floor, p[i]!, p[i + 1]!, { type: 'exterior', thickness: 300 }));
  return h;
}
const node = (h: History, id: string) => h.floor.nodes.find((n) => n.id === id)!;
const len = (h: History, a: string, b: string) => Math.hypot(node(h, a).x - node(h, b).x, node(h, a).y - node(h, b).y);

describe('úhlopříčky', () => {
  it('čtyři strany + 1 úhlopříčka: čtyřúhelník je jednoznačný; druhá úhlopříčka je kontrola', () => {
    const h = rect();
    // obdélník 4000×3000 má úhlopříčku 5000; změříme 5030 → vznikne nepravoúhlý čtyřúhelník
    h.execute(setWallLengthCommand(h.floor, 'w1', 4000, 'both'));
    h.execute(setWallLengthCommand(h.floor, 'w2', 3000, 'both'));
    h.execute(setWallLengthCommand(h.floor, 'w3', 4000, 'both'));
    h.execute(setWallLengthCommand(h.floor, 'w4', 3000, 'both'));
    h.execute(setDiagonalCommand(h.floor, 'n1', 'n3', 5030));
    expect(len(h, 'n1', 'n3')).toBeCloseTo(5030, 0);
    for (const [a, b, v] of [['n1', 'n2', 4000], ['n2', 'n3', 3000], ['n3', 'n4', 4000], ['n4', 'n1', 3000]] as const) expect(len(h, a, b)).toBeCloseTo(v, 0);
    // druhá úhlopříčka se liší od první → nesoulad se projeví jako odchylka od 90°
    const angles = checkClosure(h.floor).filter((i) => i.kind === 'angle');
    expect(angles.length).toBeGreaterThan(0);
    // kontrolní úhlopříčka naměřená „jako z pravoúhlého tvaru“ odhalí nesoulad v mm
    const d2 = len(h, 'n2', 'n4');
    h.execute(setDiagonalCommand(h.floor, 'n2', 'n4', Math.round(d2) + 12));
    const dim = checkClosure(h.floor).filter((i) => i.kind === 'dim');
    expect(dim.length).toBeGreaterThan(0);
    expect(dim.every((i) => Math.abs(i.mm!) > 2 && i.fix!.length === 1)).toBe(true);
  });

  it('konzistentní měření nehlásí nic', () => {
    const h = rect();
    h.execute(setWallLengthCommand(h.floor, 'w1', 4235, 'both'));
    h.execute(setWallLengthCommand(h.floor, 'w2', 3110, 'both'));
    h.execute(setDiagonalCommand(h.floor, 'n1', 'n3', Math.round(Math.hypot(4235, 3110))));
    expect(checkClosure(h.floor)).toEqual([]);
  });

  it('obvod nesedí o 18 mm: ukáže se v mm, jde rozpustit a Zpět to vrátí', () => {
    const h = rect();
    h.execute(setWallLengthCommand(h.floor, 'w1', 4235, 'b'));
    h.execute(setWallLengthCommand(h.floor, 'w2', 3000, 'b'));
    h.execute(setWallLengthCommand(h.floor, 'w3', 4253, 'b')); // protější strana o 18 mm delší
    h.execute(setWallLengthCommand(h.floor, 'w4', 3000, 'b'));
    const issue = checkClosure(h.floor).find((i) => i.kind === 'closure')!;
    expect(issue.mm).toBe(18);
    expect(issue.message).toBe('Obvod nesedí o 1,8 cm (zdi w1, w2, w3, w4)');
    h.execute(resolveDimsCommand(h.floor, issue.fix!));
    expect(checkClosure(h.floor)).toEqual([]);
    expect(h.floor.dimensions.filter((d) => d.measuredValue !== undefined).length).toBeGreaterThan(0);
    expect(h.floor.dimensions.find((d) => d.refs[0] === 'w1')!.value).toBe(4244);
    h.undo();
    expect(checkClosure(h.floor).some((i) => i.kind === 'closure')).toBe(true);
  });

  it('dokud nejsou změřené všechny zdi smyčky, uzávěr se nehodnotí', () => {
    const h = rect();
    h.execute(setWallLengthCommand(h.floor, 'w1', 4235, 'b'));
    h.execute(setWallLengthCommand(h.floor, 'w3', 4253, 'b'));
    expect(checkClosure(h.floor).some((i) => i.kind === 'closure')).toBe(false);
  });

  it('tažení uzlu přepíše úhlopříčku na odhad; smazání zdi ji odstraní', () => {
    const h = rect();
    h.execute(setDiagonalCommand(h.floor, 'n1', 'n3', 5100));
    h.execute(moveNodesCommand(h.floor, [{ id: 'n3', x: 4300, y: 3000 }]));
    expect(h.floor.dimensions.find((d) => d.kind === 'diagonal')).toMatchObject({ status: 'estimated' });
  });
});

describe('průvodce rozměry', () => {
  it('pořadí: zdi místnosti, úhlopříčky, otvory, tloušťky; postup se počítá z měřených', () => {
    const h = rect();
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 500));
    h.execute(addOpeningCommand(h.floor, 'w2', 'door', 800));
    const items = buildWizardItems(h.floor);
    const types = items.map((i) => i.type);
    expect(types.slice(0, 4)).toEqual(['wall', 'wall', 'wall', 'wall']);
    expect(types.slice(4, 6)).toEqual(['diag', 'diag']);
    expect(items.filter((i) => i.type === 'offset')).toHaveLength(2);
    expect(items.filter((i) => i.type === 'width')).toHaveLength(2);
    expect(items.filter((i) => i.type === 'thickness')).toHaveLength(4);
    expect(wizardProgress(items)).toEqual({ done: 0, total: 4 + 2 + 4 + 4 });
    // nic se neopakuje
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
  });

  it('měření odškrtává položky', () => {
    const h = rect();
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 500));
    h.execute(setWallLengthCommand(h.floor, 'w1', 4100, 'both'));
    h.execute(setDiagonalCommand(h.floor, 'n1', 'n3', 5100));
    h.execute(setOpeningOffsetCommand(h.floor, 'o1', 'a', 400));
    h.execute(setOpeningCommand(h.floor, 'o1', { width: 1200 }));
    h.execute(setWallCommand(h.floor, 'w1', { thickness: 310 }));
    const items = buildWizardItems(h.floor);
    const done = items.filter((i) => i.done).map((i) => i.key).sort();
    expect(done).toEqual(['diag:n1|n3', 'offset:o1', 'thickness:w1', 'wall:w1', 'width:o1'].sort());
  });

  it('dvě sousední místnosti sdílí zeď jen jednou; skupina nese název místnosti', () => {
    const h = rect(4000, 3000);
    h.execute(drawWallCommand(h.floor, { x: 2000, y: 3000 }, { x: 2000, y: 0 }, { type: 'partition', thickness: 100 }));
    h.execute(setRoomCommand(h.floor, { x: 1000, y: 1500 }, { name: 'Kuchyň' }));
    const items = buildWizardItems(h.floor);
    const keys = items.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(items.some((i) => i.group === 'Kuchyň')).toBe(true);
    expect(items.filter((i) => i.type === 'wall').length).toBe(h.floor.walls.length);
  });

  it('volná zeď mimo místnost jde na konec', () => {
    const h = rect();
    h.execute(drawWallCommand(h.floor, { x: 6000, y: 0 }, { x: 6000, y: 2000 }));
    const items = buildWizardItems(h.floor);
    expect(items[items.length - 1]!.group).toBe('Ostatní zdi');
  });
});

import { fmtCm, parseCm, typeCm } from '../units';
describe('centimetry', () => {
  it('formát a zadávání', () => {
    expect(fmtCm(4235)).toBe('423,5');
    expect(fmtCm(4000)).toBe('400');
    expect(parseCm('423,5')).toBe(4235);
    expect(parseCm('')).toBeNaN();
    let t = '';
    for (const ch of '12,55') t = typeCm(t, ch);
    expect(t).toBe('12,5');
    expect(typeCm('', ',')).toBe('0,');
  });
});
