import { describe, expect, it } from 'vitest';
import { addFurnitureCommand, createFloor, History, moveNodeCommand, type Floor, type Furniture } from '../model';
import { furnitureDims, moveForGap } from './dims';
import { snapFurniturePose } from './snap';
import { attachedPose, faceOf, furniturePose, syncFurniturePoses, wallFaces } from './walls';

/** Místnost 4000 × 3000 (světlé rozměry; čára zdi = vnitřní líc, zdi 300 rostou ven). */
function room(): Floor {
  const f = createFloor();
  f.nodes = [{ id: 'n1', x: 0, y: 0, locked: false }, { id: 'n2', x: 4000, y: 0, locked: false }, { id: 'n3', x: 4000, y: 3000, locked: false }, { id: 'n4', x: 0, y: 3000, locked: false }];
  const ids: [string, string, string][] = [['w1', 'n1', 'n2'], ['w2', 'n2', 'n3'], ['w3', 'n3', 'n4'], ['w4', 'n4', 'n1']];
  f.walls = ids.map(([id, a, b]) => ({ id, a, b, thickness: { value: 300, status: 'measured' as const }, justify: 'inner' as const, type: 'exterior' as const, height: null }));
  return f;
}
const item = (o: Partial<Furniture> = {}): Furniture => ({
  id: 'fu1', catalogId: 'bed-160', name: 'Postel', category: 'bedroom', w: 1600, d: 2000, h: 450, x: 2000, y: 1500, rotation: 0,
  room: null, wall: null, clearance: { front: 0, left: 0, right: 0, back: 0 }, locked: false, connections: [], ...o,
});

describe('líce zdí', () => {
  it('každá zeď má líc do místnosti s normálou dovnitř', () => {
    const faces = wallFaces(room());
    expect(faces).toHaveLength(4);
    const n = (id: string) => { const f = faceOf(faces, id, faces.find((x) => x.wallId === id)!.side)!; return [Math.round(f.n.x) || 0, Math.round(f.n.y) || 0]; };
    expect(n('w1')).toEqual([0, 1]); expect(n('w2')).toEqual([-1, 0]); expect(n('w3')).toEqual([0, -1]); expect(n('w4')).toEqual([1, 0]);
    for (const f of faces) expect(f.t1 - f.t0).toBeGreaterThan(2900);
  });
  it('přilepená poloha: záda ke zdi, otočení podle zdi', () => {
    const faces = wallFaces(room());
    const top = faces.find((f) => f.wallId === 'w1')!, left = faces.find((f) => f.wallId === 'w4')!, bottom = faces.find((f) => f.wallId === 'w3')!;
    expect(attachedPose(top, 2000, 2000)).toEqual({ x: 2000, y: 1000, rotation: 0 });
    expect(attachedPose(bottom, 1000, 600)).toMatchObject({ y: 2700, rotation: 180 });
    expect(attachedPose(left, 1500, 600)).toMatchObject({ x: 300, y: 1500, rotation: 270 });
  });
});

describe('přichycení', () => {
  const o = { tol: 150, grid: 10 };
  it('u zdi se položka otočí zády ke zdi a přilepí', () => {
    const r = snapFurniturePose(room(), item({ rotation: 90 }), { x: 2003, y: 940 }, o);
    expect(r).toMatchObject({ y: 1000, rotation: 0, wall: { id: 'w1', side: 'L' } });
    expect(r.wall!.offset).toBe(2000);
  });
  it('mimo dosah zůstane volná a hrana jde na mřížku', () => {
    const r = snapFurniturePose(room(), item(), { x: 2003, y: 1503 }, o);
    expect(r.wall).toBeNull();
    expect((r.x - 800) % 10).toBe(0);
  });
  it('v rohu se přichytí k líci kolmé zdi', () => {
    const r = snapFurniturePose(room(), item(), { x: 900, y: 1070 }, o);
    expect(r.x).toBe(800); expect(r.wall!.offset).toBe(800);
  });
  it('zarovná hrany na jinou položku', () => {
    const f = room();
    f.layers.furniture.push(item({ id: 'fu9', x: 3000, y: 1500, w: 600, d: 600 }));
    const r = snapFurniturePose(f, item({ id: 'fu1', w: 800, d: 800 }), { x: 2310, y: 2503 }, { tol: 40, grid: 0, walls: false });
    expect(r.x).toBe(2300); // pravá hrana 2700 = levá hrana druhé položky
    expect(r.guides.length).toBeGreaterThan(0);
  });
});

describe('jede se zdí', () => {
  it('posun zdi posune přilepenou položku', () => {
    const h = new History(room());
    const r = snapFurniturePose(h.floor, item(), { x: 2000, y: 1100 }, { tol: 150, grid: 10 });
    h.execute(addFurnitureCommand(h.floor, { ...item(), x: r.x, y: r.y, rotation: r.rotation, wall: r.wall, id: undefined } as never));
    expect(h.floor.layers.furniture[0]).toMatchObject({ y: 1000 });
    h.execute(moveNodeCommand(h.floor, 'n1', 0, 500)); h.execute(moveNodeCommand(h.floor, 'n2', 4000, 500));
    syncFurniturePoses(h.floor);
    expect(h.floor.layers.furniture[0]).toMatchObject({ y: 1500, wall: { id: 'w1' } });
    h.undo(); h.undo(); syncFurniturePoses(h.floor);
    expect(h.floor.layers.furniture[0]).toMatchObject({ y: 1000 });
  });
  it('zmizí-li zeď, položka se odlepí a zůstane', () => {
    const f = room();
    f.layers.furniture.push(item({ wall: { id: 'w1', offset: 2000 }, y: 1000 }));
    f.walls = f.walls.filter((w) => w.id !== 'w1');
    syncFurniturePoses(f);
    expect(f.layers.furniture[0]!.wall).toBeNull();
    expect(furniturePose(f, f.layers.furniture[0]!)).toMatchObject({ y: 1000 });
  });
});

describe('kóty', () => {
  it('odstupy ke zdem ve čtyřech směrech', () => {
    const f = room(); const it1 = item({ x: 2000, y: 1500, w: 1000, d: 1000 });
    const d = Object.fromEntries(furnitureDims(f, it1).map((x) => [x.side, x.value]));
    expect(d).toEqual({ front: 1000, back: 1000, left: 1500, right: 1500 });
  });
  it('po otočení o 90° se strany otočí s položkou', () => {
    const f = room(); const it1 = item({ x: 1000, y: 1500, w: 800, d: 400, rotation: 90 });
    const d = Object.fromEntries(furnitureDims(f, it1).map((x) => [x.side, x.value]));
    expect(d.left! + d.right! + 800).toBe(3000);
    expect(d.back! + d.front! + 400).toBe(4000);
  });
  it('přepis kóty posune položku, přilepenou podél zdi nechá přilepenou', () => {
    const f = room(); const it1 = item({ x: 2000, y: 1000, wall: { id: 'w1', offset: 2000, side: 'L' } });
    f.layers.furniture.push(it1);
    const dims = furnitureDims(f, it1);
    const right = dims.find((x) => x.side === 'right')!;
    const mv = moveForGap(f, it1, right, 500);      // vpravo má být 500 mm
    expect(mv.x).toBe(2700);
    expect(mv.wall).toMatchObject({ id: 'w1', offset: 2700 });
    const front = dims.find((x) => x.side === 'front')!;
    expect(moveForGap(f, it1, front, 800).wall).toBeNull();
  });
});
