import { describe, expect, it } from 'vitest';
import { snapPoint } from '../core/geometry/snap';
import { detectRooms } from '../core/geometry/rooms';
import { createFloor, History } from '../core/model';
import { pinch, toScreen, toWorld, zoomAt, gridStep } from '../render/viewport';
import { WallTool } from './wallTool';

function setup() {
  const h = new History(createFloor());
  const tool = new WallTool({
    floor: () => h.floor, execute: (c) => h.execute(c), snapTol: () => 100, grid: () => 10,
    options: () => ({ type: 'exterior', thickness: 300 }),
  });
  return { h, tool };
}

describe('viewport', () => {
  it('toWorld je inverzní k toScreen', () => {
    const v = { scale: 0.1, ox: 30, oy: -20 };
    const p = toWorld(v, toScreen(v, { x: 1234, y: -567 }));
    expect(p.x).toBeCloseTo(1234); expect(p.y).toBeCloseTo(-567);
  });
  it('zoom drží bod pod kurzorem', () => {
    const v = { scale: 0.1, ox: 30, oy: 40 };
    const at = { x: 200, y: 150 };
    const w0 = toWorld(v, at), v2 = zoomAt(v, at, 2), w1 = toWorld(v2, at);
    expect(v2.scale).toBeCloseTo(0.2);
    expect(w1.x).toBeCloseTo(w0.x); expect(w1.y).toBeCloseTo(w0.y);
  });
  it('pinch zoomuje a posouvá bez rotace', () => {
    const v = { scale: 0.1, ox: 0, oy: 0 };
    const v2 = pinch(v, { x: 100, y: 100 }, { x: 200, y: 100 }, { x: 100, y: 100 }, { x: 300, y: 100 });
    expect(v2.scale).toBeCloseTo(0.2);
    expect(toWorld(v2, { x: 100, y: 100 }).x).toBeCloseTo(toWorld(v, { x: 100, y: 100 }).x);
  });
  it('mřížka 10/50/100 podle zoomu', () => {
    expect([gridStep(1), gridStep(0.2), gridStep(0.05)]).toEqual([10, 50, 100]);
  });
});

describe('přichytávání', () => {
  it('na existující uzel', () => {
    const { h, tool } = setup();
    tool.down({ x: 0, y: 0 }); tool.up({ x: 3000, y: 0 });
    const r = snapPoint(h.floor, { x: 2950, y: 40 }, { tol: 100, grid: 10 });
    expect(r.kind).toBe('node'); expect(r.pt).toEqual({ x: 3000, y: 0 });
  });
  it('úhel 90° a délka na mřížku', () => {
    const { h } = setup();
    const r = snapPoint(h.floor, { x: 52, y: 2043 }, { tol: 5, grid: 50, anchor: { x: 0, y: 0 } });
    expect(r.pt).toEqual({ x: 0, y: 2050 }); expect(r.kind).toBe('angle');
  });
  it('mimo toleranci úhlu zůstane volný úhel', () => {
    const { h } = setup();
    const r = snapPoint(h.floor, { x: 1000, y: 300 }, { tol: 5, grid: 0, anchor: { x: 0, y: 0 } });
    expect(r.pt).toEqual({ x: 1000, y: 300 });
  });
  it('45°', () => {
    const { h } = setup();
    const r = snapPoint(h.floor, { x: 1000, y: 1010 }, { tol: 5, grid: 0, anchor: { x: 0, y: 0 } });
    expect(Math.abs(r.pt.x - r.pt.y)).toBeLessThanOrEqual(1);
  });
});

describe('nástroj Zeď', () => {
  it('číselné zadání: 4235 + Enter ve směru kurzoru', () => {
    const { h, tool } = setup();
    tool.down({ x: 0, y: 0 }); tool.up({ x: 2, y: 3 }); // klepnutí = počátek
    expect(tool.anchor).toEqual({ x: 0, y: 0 });
    tool.move({ x: 1500, y: 4 });
    '4235'.split('').forEach((c) => tool.type(c));
    expect(tool.preview()!.length).toBe(4235);
    tool.enter();
    expect(h.floor.nodes.map((n) => [n.x, n.y])).toEqual([[0, 0], [4235, 0]]);
    expect(tool.anchor).toEqual({ x: 4235, y: 0 });
  });
  it('řetěz čtyř zdí uzavřený na počátečním bodu → místnost, řetěz skončí', () => {
    const { h, tool } = setup();
    tool.down({ x: 0, y: 0 }); tool.up({ x: 0, y: 0 });
    for (const p of [{ x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }, { x: 0, y: 0 }]) {
      tool.down(p); tool.up(p);
    }
    expect(tool.active).toBe(false);
    expect(h.floor.walls).toHaveLength(4);
    expect(detectRooms(h.floor)).toHaveLength(1);
    expect(detectRooms(h.floor)[0]!.area).toBeCloseTo(12, 6);
  });
  it('tah Pencilem vytvoří zeď a pokračuje; Zpět vrátí', () => {
    const { h, tool } = setup();
    tool.down({ x: 0, y: 0 }); tool.up({ x: 3000, y: 4 });
    expect(h.floor.walls).toHaveLength(1);
    expect(tool.active).toBe(true);
    h.undo();
    expect(h.floor.walls).toHaveLength(0);
  });
  it('backspace a finish', () => {
    const { tool } = setup();
    tool.down({ x: 0, y: 0 }); tool.up({ x: 0, y: 0 });
    tool.type('1'); tool.type('2'); tool.backspace();
    expect(tool.typed).toBe('1');
    tool.finish();
    expect(tool.active).toBe(false);
  });
});
