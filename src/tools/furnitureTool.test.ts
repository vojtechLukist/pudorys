import { describe, expect, it } from 'vitest';
import { CATALOG } from '../core/furniture/catalog';
import { createFloor, History, type Command } from '../core/model';
import { FurnitureTool } from './furnitureTool';

function setup() {
  const h = new History(createFloor());
  const t = new FurnitureTool({ floor: () => h.floor, execute: (c: Command) => h.execute(c), snapTol: () => 20, grid: () => 10 });
  t.arm(CATALOG.find((i) => i.id === 'bed-200')!);
  t.down({ x: 1003, y: 998 });
  return { h, t };
}

describe('FurnitureTool', () => {
  it('klepnutí vloží položku na mřížku a vybere ji', () => {
    const { h, t } = setup();
    expect(h.floor.layers.furniture).toHaveLength(1);
    expect(h.floor.layers.furniture[0]).toMatchObject({ x: 1000, y: 1000 });
    expect(t.selectedId).toBe('fu1'); expect(t.armed).toBeNull();
  });
  it('tažení je jediný krok Zpět', () => {
    const { h, t } = setup();
    t.down({ x: 1000, y: 1000 }); t.move({ x: 1200, y: 1500 }); t.move({ x: 1400, y: 1800 }); t.up();
    expect(h.floor.layers.furniture[0]).toMatchObject({ x: 1400, y: 1800 });
    expect(h.commands).toHaveLength(2);
    h.undo(); expect(h.floor.layers.furniture[0]).toMatchObject({ x: 1000, y: 1000 });
  });
  it('zamčená položka se netáhne', () => {
    const { h, t } = setup();
    h.floor.layers.furniture[0]!.locked = true;
    t.down({ x: 1000, y: 1000 }); t.move({ x: 2000, y: 2000 }); t.up();
    expect(h.floor.layers.furniture[0]).toMatchObject({ x: 1000, y: 1000 });
  });
  it('dvouprstové otočení se přichytává po 15° a je jeden krok Zpět', () => {
    const { h, t } = setup();
    t.beginRotate('fu1', 10);
    t.rotateTo(10 + 38);
    expect(t.rotPreview).toEqual({ id: 'fu1', rotation: 45 });
    t.rotateTo(10 - 100);
    expect(t.rotPreview!.rotation).toBe(255);
    t.rotateTo(10 + 38);
    t.endRotate();
    expect(h.floor.layers.furniture[0]!.rotation).toBe(45);
    expect(h.commands).toHaveLength(2);
    h.undo(); expect(h.floor.layers.furniture[0]!.rotation).toBe(0);
  });
  it('otočení bez změny nevytvoří příkaz a zamčená se neotáčí', () => {
    const { h, t } = setup();
    t.beginRotate('fu1', 0); t.rotateTo(5); t.endRotate();
    expect(h.commands).toHaveLength(1);
    h.floor.layers.furniture[0]!.locked = true;
    t.beginRotate('fu1', 0); expect(t.rotating).toBe(false);
  });
});
