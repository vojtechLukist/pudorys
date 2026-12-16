import { describe, expect, it } from 'vitest';
import {
  History, addOpeningCommand, createFloor, deleteOpeningCommand, deleteWallCommand, drawWallCommand,
  moveOpeningCommand, setOpeningCommand, setOpeningOffsetCommand, splitWallCommand,
} from '../model';
import { openingDimLabels } from './dims';
import { computeOpenings, hitOpening, nearestWall } from './openings';
import { OpeningTool, snapStart } from '../../tools/openingTool';
import { SelectTool } from '../../tools/selectTool';
import type { Pt } from './vec';

function room() {
  const h = new History(createFloor());
  const p: Pt[] = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }, { x: 0, y: 0 }];
  for (let i = 0; i < 4; i++) h.execute(drawWallCommand(h.floor, p[i]!, p[i + 1]!, { type: 'exterior', thickness: 300 }));
  return h;
}

describe('geometrie otvorů', () => {
  it('okno uprostřed horní zdi: průřez zdí přes celou tloušťku', () => {
    const h = room();
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 1400));
    const g = computeOpenings(h.floor)[0]!;
    expect(g.start).toBe(1400); expect(g.end).toBe(2600); expect(g.problems).toEqual([]);
    const xs = g.quad.map((p) => Math.round(p.x)), ys = g.quad.map((p) => Math.round(p.y));
    expect(Math.min(...xs)).toBe(1400); expect(Math.max(...xs)).toBe(2600);
    expect(Math.max(...ys) - Math.min(...ys)).toBe(300); // tloušťka zdi
  });

  it('vzdálenost od B: začátek se dopočítá', () => {
    const h = room();
    h.execute(addOpeningCommand(h.floor, 'w1', 'door', 100));
    h.execute(setOpeningOffsetCommand(h.floor, 'o1', 'b', 500));
    const g = computeOpenings(h.floor)[0]!;
    expect(g.end).toBe(3500); expect(g.start).toBe(2600);
    expect(h.floor.openings[0]!.offset).toMatchObject({ from: 'b', value: 500, status: 'measured' });
  });

  it('kontrola: přesah zdi a překryv otvorů', () => {
    const h = room();
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 3500));
    expect(computeOpenings(h.floor)[0]!.problems).toContain('Otvor přesahuje zeď');
    h.execute(moveOpeningCommand(h.floor, 'o1', 'w1', 500));
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 900));
    const p = computeOpenings(h.floor).map((x) => x.problems);
    expect(p[0]).toContain('Překrývá jiný otvor'); expect(p[1]).toContain('Překrývá jiný otvor');
    h.execute(moveOpeningCommand(h.floor, 'o2', 'w1', 2000));
    expect(computeOpenings(h.floor).every((x) => x.problems.length === 0)).toBe(true);
  });

  it('hit-test otvoru a nejbližší zeď', () => {
    const h = room();
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 1400));
    expect(hitOpening(h.floor, { x: 2000, y: 0 }, 100)).toBe('o1');
    expect(hitOpening(h.floor, { x: 500, y: 0 }, 100)).toBeNull();
    expect(nearestWall(h.floor, { x: 2000, y: 60 }, 100)).toMatchObject({ wallId: 'w1', along: 2000 });
    expect(nearestWall(h.floor, { x: 2000, y: 1500 }, 100)).toBeNull();
  });

  it('kóty k oběma rohům', () => {
    const h = room();
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 1000));
    const l = openingDimLabels(h.floor, 'o1', 1);
    expect(l.map((x) => [x.field, x.value])).toEqual([['offA', 1000], ['width', 1200], ['offB', 1800]]);
    expect(l.every((x) => x.pos.y > 0)).toBe(true); // uvnitř místnosti
  });
});

describe('příkazy otvorů', () => {
  it('dveře mají panty a směr; překlopení; Zpět', () => {
    const h = room();
    h.execute(addOpeningCommand(h.floor, 'w1', 'door', 500));
    expect(h.floor.openings[0]).toMatchObject({ hinge: 'a', swing: 'left', width: { value: 900 } });
    h.execute(setOpeningCommand(h.floor, 'o1', { flipHinge: true }));
    h.execute(setOpeningCommand(h.floor, 'o1', { flipSwing: true }));
    expect(h.floor.openings[0]).toMatchObject({ hinge: 'b', swing: 'right' });
    h.undo(); h.undo();
    expect(h.floor.openings[0]).toMatchObject({ hinge: 'a', swing: 'left' });
  });

  it('okno nemá panty; změna druhu doplní rozměry', () => {
    const h = room();
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 500));
    expect(h.floor.openings[0]).toMatchObject({ hinge: null, swing: null, sill: 900 });
    h.execute(setOpeningCommand(h.floor, 'o1', { kind: 'door' }));
    expect(h.floor.openings[0]).toMatchObject({ kind: 'door', hinge: 'a', sill: 0, height: 2100 });
  });

  it('šířka: změřená, celé mm', () => {
    const h = room();
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 500));
    h.execute(setOpeningCommand(h.floor, 'o1', { width: 1234.6 }));
    expect(h.floor.openings[0]!.width).toEqual({ value: 1235, status: 'measured' });
  });

  it('smazání zdi smaže její otvory; smazání otvoru jde vrátit', () => {
    const h = room();
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 500));
    h.execute(deleteOpeningCommand(h.floor, 'o1'));
    expect(h.floor.openings).toHaveLength(0);
    h.undo();
    expect(h.floor.openings).toHaveLength(1);
    h.execute(deleteWallCommand(h.floor, 'w1'));
    expect(h.floor.openings).toHaveLength(0);
    h.undo();
    expect(h.floor.openings).toHaveLength(1);
  });

  it('rozdělení zdi: otvor zůstane na správném úseku se správnou polohou', () => {
    const h = room();
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 2500)); // 2500–3700
    h.execute(splitWallCommand(h.floor, 'w1')); // v 2000
    const o = h.floor.openings[0]!;
    expect(o.wall).not.toBe('w1');
    expect(o.offset.value).toBe(500);
    const g = computeOpenings(h.floor)[0]!;
    expect(Math.round(g.quad[0]!.x)).toBe(2500);
  });
});

describe('nástroj Okno/Dveře a tažení', () => {
  const mk = () => {
    const h = room();
    let placed = '';
    const tool = new OpeningTool({ floor: () => h.floor, execute: (c) => h.execute(c), snapTol: () => 50, grid: () => 100, onPlaced: (id) => { placed = id; } });
    const sel = new SelectTool({ floor: () => h.floor, execute: (c) => h.execute(c), snapTol: () => 50, grid: () => 100 });
    return { h, tool, sel, placed: () => placed };
  };

  it('klepnutí na zeď vloží otvor na mřížku, mimo zeď nic', () => {
    const { h, tool, placed } = mk();
    tool.kind = 'window';
    tool.move({ x: 2020, y: 20 }); expect(tool.preview).toMatchObject({ wallId: 'w1', start: 1400 });
    tool.up({ x: 2020, y: 20 });
    expect(h.floor.openings).toHaveLength(1); expect(placed()).toBe('o1');
    tool.up({ x: 2000, y: 1500 });
    expect(h.floor.openings).toHaveLength(1);
  });

  it('přichytí se k rohu', () => {
    expect(snapStart(650, 1200, 4000, 100, 50)).toBe(0);
    expect(snapStart(3380, 1200, 4000, 100, 50)).toBe(2800);
    expect(snapStart(2000, 1200, 4000, 100, 50)).toBe(1400);
  });

  it('tažení po zdi: jeden příkaz; náhled naživo; Zpět', () => {
    const { h, sel } = mk();
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 500)); // 500–1700, střed 1100
    const snap = structuredClone(h.floor);
    sel.down({ x: 1100, y: 0 });
    expect(sel.selection).toEqual({ kind: 'opening', id: 'o1' });
    sel.move({ x: 2100, y: 10 });
    expect(h.floor.openings[0]!.offset.value).toBe(1500);
    sel.up({ x: 2100, y: 10 });
    expect(h.floor.openings[0]!.offset.value).toBe(1500);
    h.undo();
    expect(h.floor).toEqual(snap);
  });

  it('přetažení na jinou zeď', () => {
    const { h, sel } = mk();
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 500));
    sel.down({ x: 1100, y: 0 }); sel.move({ x: 4005, y: 1500 }); sel.up({ x: 4005, y: 1500 });
    expect(h.floor.openings[0]!.wall).toBe('w2');
  });

  it('klepnutí na kótu vybraného otvoru', () => {
    const { h, sel } = mk();
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 1000));
    sel.pick({ x: 1600, y: 0 });
    expect(sel.selection).toEqual({ kind: 'opening', id: 'o1' });
    const l = openingDimLabels(h.floor, 'o1', 50 / 14).find((x) => x.field === 'offA')!;
    sel.pick(l.pos);
    expect(sel.openingDimHit).toEqual({ id: 'o1', field: 'offA' });
    expect(sel.selection).toEqual({ kind: 'opening', id: 'o1' });
  });
});

describe('směr otevírání', () => {
  it('dveře se otevírají do místnosti a po překlopení ven', async () => {
    const { swingsIntoRoom } = await import('./openings');
    const h = room();
    h.execute(addOpeningCommand(h.floor, 'w1', 'door', 500));
    const inside = swingsIntoRoom(h.floor, 'o1');
    expect(inside).not.toBeNull();
    h.execute(setOpeningCommand(h.floor, 'o1', { flipSwing: true }));
    expect(swingsIntoRoom(h.floor, 'o1')).toBe(!inside);
  });
});
