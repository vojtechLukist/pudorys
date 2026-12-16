import { describe, expect, it } from 'vitest';
import { dimensionLabels } from '../core/geometry/dims';
import { hitTest, wallLength } from '../core/geometry/hit';
import { detectRooms } from '../core/geometry/rooms';
import { createFloor, drawWallCommand, History, mergeNodesCommand, splitWallCommand, deleteWallCommand } from '../core/model';
import { SelectTool } from './selectTool';

function room() {
  const h = new History(createFloor());
  const pts = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }, { x: 0, y: 0 }];
  for (let i = 0; i < 4; i++) h.execute(drawWallCommand(h.floor, pts[i]!, pts[i + 1]!, { type: 'exterior', thickness: 300, justify: 'center' }));
  const tool = new SelectTool({ floor: () => h.floor, execute: (c) => h.execute(c), snapTol: () => 100, grid: () => 10 });
  return { h, tool };
}

describe('hit-test', () => {
  it('uzel má přednost, pak zeď, jinak nic', () => {
    const { h } = room();
    expect(hitTest(h.floor, { x: 20, y: 30 }, 100)).toEqual({ kind: 'node', id: 'n1' });
    expect(hitTest(h.floor, { x: 500, y: 90 }, 100)).toEqual({ kind: 'wall', id: 'w1' });
    expect(hitTest(h.floor, { x: 2000, y: 1500 }, 100)).toMatchObject({ kind: 'room' });
    expect(hitTest(h.floor, { x: 9000, y: 9000 }, 100)).toBeNull();
    // kóta obvodové zdi leží venku; klepnutí na ni má přednost
    const lab = dimensionLabels(h.floor, 100 / 14).find((l) => l.wallId === 'w1')!;
    expect(lab.pos.y).toBeLessThan(0);
    expect(hitTest(h.floor, lab.pos, 100)).toEqual({ kind: 'dim', id: 'w1' });
  });
  it('délka zdi', () => {
    const { h } = room();
    expect(wallLength(h.floor, 'w1')).toBe(4000);
  });
});

describe('nástroj Výběr', () => {
  it('klepnutí vybere zeď, prázdné místo zruší výběr', () => {
    const { h, tool } = room();
    tool.down({ x: 500, y: 20 }); tool.up({ x: 500, y: 20 });
    expect(tool.selection).toEqual({ kind: 'wall', id: 'w1' });
    tool.down({ x: 9000, y: 9000 }); tool.up({ x: 9000, y: 9000 });
    expect(tool.selection).toBeNull();
    tool.down({ x: 2000, y: 1500 }); tool.up({ x: 2000, y: 1500 });
    expect(tool.selection).toMatchObject({ kind: 'room' });
    // klepnutí na kótu vybere zeď a nahlásí dimHit, bez tažení
    const lp = dimensionLabels(h.floor, 100 / 14).find((l) => l.wallId === 'w1')!.pos;
    tool.down(lp); tool.up(lp);
    expect(tool.dimHit).toBe('w1');
    expect(tool.selection).toEqual({ kind: 'wall', id: 'w1' });
  });

  it('náhled tažení uzlu je vidět naživo', () => {
    const { h, tool } = room();
    tool.down({ x: 4000, y: 0 });
    tool.move({ x: 4300, y: -200 });
    expect(h.floor.nodes.find((n) => n.id === 'n2')).toMatchObject({ x: 4300, y: -200 });
    tool.up({ x: 4300, y: -200 });
    expect(h.floor.nodes.find((n) => n.id === 'n2')).toMatchObject({ x: 4300, y: -200 });
  });

  it('tažení uzlu: přesně jeden krok Zpět', () => {
    const { h, tool } = room();
    const snap = structuredClone(h.floor);
    tool.down({ x: 4000, y: 0 }); tool.move({ x: 4500, y: 0 }); tool.up({ x: 4500, y: 0 });
    expect(h.floor.nodes[1]!.x).toBe(4500);
    h.undo();
    expect(h.floor).toEqual(snap);
  });

  it('tažení zdi jde kolmo a sousední zdi se protáhnou (plocha 4000×3500)', () => {
    const { h, tool } = room();
    tool.down({ x: 2000, y: 0 }); // horní zeď w1 (y=0)
    tool.move({ x: 2300, y: -500 }); tool.up({ x: 2300, y: -500 });
    expect(h.floor.nodes.find((n) => n.id === 'n1')).toMatchObject({ x: 0, y: -500 });
    expect(h.floor.nodes.find((n) => n.id === 'n2')).toMatchObject({ x: 4000, y: -500 });
    expect(detectRooms(h.floor)[0]!.area).toBeCloseTo(3.7 * 3.2, 6); // osa: 4000×3500 − tloušťka 300
  });

  it('puštění uzlu na jiný uzel je sloučí a zdegenerovanou zeď smaže', () => {
    const { h, tool } = room();
    tool.down({ x: 4000, y: 0 }); tool.move({ x: 4000, y: 3000 }); tool.up({ x: 4000, y: 3000 });
    expect(h.floor.nodes.find((n) => n.id === 'n2')).toBeUndefined();
    expect(h.floor.walls.every((w) => w.a !== w.b)).toBe(true);
    expect(h.floor.walls).toHaveLength(3);
  });

  it('mergeNodes: duplicitní zeď se odstraní', () => {
    const { h } = room();
    h.execute(mergeNodesCommand(h.floor, 'n2', 'n4'));
    const keys = h.floor.walls.map((w) => [w.a, w.b].sort().join('|'));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('rozdělení zdi uprostřed a smazání', () => {
    const { h } = room();
    h.execute(splitWallCommand(h.floor, 'w1'));
    expect(h.floor.walls).toHaveLength(5);
    expect(h.floor.nodes.find((n) => n.id === 'n5')).toMatchObject({ x: 2000, y: 0 });
    h.execute(deleteWallCommand(h.floor, 'w1'));
    expect(h.floor.walls).toHaveLength(4);
    h.undo(); h.undo();
    expect(h.floor.walls).toHaveLength(4);
  });

  it('zrušené tažení vrátí model; výběr zmizí po smazání prvku', () => {
    const { h, tool } = room();
    tool.down({ x: 4000, y: 0 }); tool.move({ x: 5000, y: 500 }); tool.cancel();
    expect(h.floor.nodes[1]).toMatchObject({ x: 4000, y: 0 });
    tool.down({ x: 500, y: 20 }); tool.up({ x: 500, y: 20 });
    h.execute(deleteWallCommand(h.floor, 'w1'));
    expect(tool.validSelection()).toBeNull();
  });
});
