import { describe, expect, it } from 'vitest';
import { CATALOG, categoriesForRoom, furnitureFrom, itemsIn } from './catalog';
import { furnitureAt, furnitureCorners, normAngle, pointInFurniture } from './geometry';
import { addFurnitureCommand, createFloor, History } from '../model';

describe('katalog', () => {
  it('má jedinečná id a rozumné rozměry', () => {
    expect(new Set(CATALOG.map((i) => i.id)).size).toBe(CATALOG.length);
    for (const i of CATALOG) {
      expect(i.w).toBeGreaterThan(0); expect(i.d).toBeGreaterThan(0); expect(i.h).toBeGreaterThan(0);
      expect(Number.isInteger(i.w) && Number.isInteger(i.d)).toBe(true);
      if (i.shape === 'circle') expect(i.w).toBe(i.d);
    }
  });
  it('obsahuje položky z PLANNER.md', () => {
    const bed = CATALOG.find((i) => i.id === 'bed-200')!;
    expect([bed.w, bed.d]).toEqual([2000, 2000]);
    const wc = CATALOG.find((i) => i.id === 'wc')!;
    expect(wc.clearance).toMatchObject({ front: 600, left: 200, right: 200 });
    expect(itemsIn('kitchen').length).toBeGreaterThanOrEqual(7);
  });
  it('knihovna řadí kategorie podle typu místnosti', () => {
    expect(categoriesForRoom('kitchen')[0]).toBe('kitchen');
    expect(categoriesForRoom('bathroom')[0]).toBe('bathroom');
    expect(categoriesForRoom(null)).toHaveLength(6);
    expect(new Set(categoriesForRoom('wc')).size).toBe(6);
  });
});

describe('geometrie nábytku', () => {
  const f = (o = {}) => ({ id: 'fu1', ...furnitureFrom(CATALOG.find((i) => i.id === 'bed-200')!, { x: 1000, y: 1000 }), ...o }) as ReturnType<typeof mk>;
  const mk = () => ({ id: '', ...furnitureFrom(CATALOG[0]!, { x: 0, y: 0 }) });
  it('rohy po otočení o 90°', () => {
    const c = furnitureCorners(f({ w: 400, d: 200, rotation: 90 }));
    expect(c.map((p) => [Math.round(p.x), Math.round(p.y)])).toEqual([[1100, 800], [1100, 1200], [900, 1200], [900, 800]]);
  });
  it('hit test respektuje otočení a kruh', () => {
    const bar = f({ w: 1000, d: 200, rotation: 90 });
    expect(pointInFurniture(bar, { x: 1000, y: 1400 })).toBe(true);
    expect(pointInFurniture(bar, { x: 1400, y: 1000 })).toBe(false);
    const round = f({ shape: 'circle', w: 1000, d: 1000 });
    expect(pointInFurniture(round, { x: 1450, y: 1000 })).toBe(true);
    expect(pointInFurniture(round, { x: 1400, y: 1400 })).toBe(false);
  });
  it('furnitureAt vrací horní položku', () => {
    const h = new History(createFloor());
    h.execute(addFurnitureCommand(h.floor, furnitureFrom(CATALOG[0]!, { x: 500, y: 500 })));
    h.execute(addFurnitureCommand(h.floor, furnitureFrom(CATALOG[0]!, { x: 500, y: 500 })));
    expect(furnitureAt(h.floor, { x: 500, y: 500 })!.id).toBe('fu2');
    expect(furnitureAt(h.floor, { x: 9000, y: 9000 })).toBeNull();
  });
  it('úhly', () => {
    expect(normAngle(-90)).toBe(270); expect(normAngle(370)).toBe(10); expect(normAngle(97, 15)).toBe(90);
  });
});
