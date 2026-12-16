import { describe, expect, it } from 'vitest';
import { addFurnitureCommand, createFloor, History, normalizeFloor, patchFurnitureCommand, removeFurnitureCommand, type Floor, type Furniture } from './index';

const bed = (): Omit<Furniture, 'id'> => ({
  catalogId: 'bed-200', name: 'Postel 200×200', category: 'bedroom', w: 2000, d: 2000, h: 450, x: 3200, y: 1500, rotation: 90,
  room: null, wall: null, clearance: { front: 600, left: 600, right: 600, back: 0 }, locked: false, connections: [],
});

describe('vrstva nábytku', () => {
  it('nové patro má prázdnou vrstvu', () => expect(createFloor().layers.furniture).toEqual([]));

  it('starý soubor bez layers se dá otevřít', () => {
    const old = JSON.parse(JSON.stringify(createFloor())) as Partial<Floor>;
    delete old.layers;
    const f = normalizeFloor(old as Floor);
    expect(f.layers.furniture).toEqual([]);
    expect(normalizeFloor({ ...createFloor(), layers: {} as never }).layers.furniture).toEqual([]);
  });

  it('přidání, úprava, smazání a undo/redo', () => {
    const h = new History(createFloor());
    h.execute(addFurnitureCommand(h.floor, bed()));
    expect(h.floor.layers.furniture.map((f) => f.id)).toEqual(['fu1']);
    h.execute(addFurnitureCommand(h.floor, bed()));
    expect(h.floor.layers.furniture[1]!.id).toBe('fu2');
    h.execute(patchFurnitureCommand(h.floor, 'fu1', { x: 4000, rotation: 0 }));
    expect(h.floor.layers.furniture[0]).toMatchObject({ x: 4000, rotation: 0 });
    h.execute(removeFurnitureCommand(h.floor, 'fu1'));
    expect(h.floor.layers.furniture.map((f) => f.id)).toEqual(['fu2']);
    h.undo(); expect(h.floor.layers.furniture.map((f) => f.id)).toEqual(['fu1', 'fu2']);
    h.undo(); expect(h.floor.layers.furniture[0]).toMatchObject({ x: 3200, rotation: 90 });
    h.redo(); expect(h.floor.layers.furniture[0]).toMatchObject({ x: 4000 });
  });

  it('přežije JSON (uložení a načtení)', () => {
    const h = new History(createFloor());
    h.execute(addFurnitureCommand(h.floor, bed()));
    const back = normalizeFloor(JSON.parse(JSON.stringify(h.floor)) as Floor);
    expect(back.layers.furniture[0]).toMatchObject({ id: 'fu1', w: 2000, wall: null });
  });
});
