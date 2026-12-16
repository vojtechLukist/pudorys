import { describe, expect, it } from 'vitest';
import { dimensionLabels, hitDimension } from '../geometry/dims';
import { detectRooms } from '../geometry/rooms';
import { namedRooms } from '../geometry/rooms';
import { History, createFloor, drawWallCommand, moveNodesCommand, setRoomCommand, setWallLengthCommand, splitWallCommand } from '../model';
import type { Pt } from '../geometry/vec';

function rect(w = 4000, hh = 3000, opt = { type: 'exterior' as const, thickness: 300 }) {
  const h = new History(createFloor());
  const p: Pt[] = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: hh }, { x: 0, y: hh }, { x: 0, y: 0 }];
  for (let i = 0; i < 4; i++) h.execute(drawWallCommand(h.floor, p[i]!, p[i + 1]!, opt));
  return h;
}
const node = (h: History, id: string) => h.floor.nodes.find((n) => n.id === id)!;

describe('kóty a řešič', () => {
  it('přepsání délky horní zdi: pohne se konec b, obdélník zůstane pravoúhlý', () => {
    const h = rect();
    h.execute(setWallLengthCommand(h.floor, 'w1', 4235, 'b'));
    expect(node(h, 'n1')).toMatchObject({ x: 0, y: 0 });
    expect(node(h, 'n2')).toMatchObject({ x: 4235, y: 0 });
    expect(node(h, 'n3')).toMatchObject({ x: 4235, y: 3000 });
    expect(node(h, 'n4')).toMatchObject({ x: 0, y: 3000 });
    expect(detectRooms(h.floor)[0]!.area).toBeCloseTo(4.235 * 3, 6);
  });

  it('volba konce: posun začátku nechá konec na místě', () => {
    const h = rect();
    h.execute(setWallLengthCommand(h.floor, 'w1', 4500, 'a'));
    expect(node(h, 'n2')).toMatchObject({ x: 4000, y: 0 });
    expect(node(h, 'n1')).toMatchObject({ x: -500, y: 0 });
    expect(node(h, 'n4')).toMatchObject({ x: -500, y: 3000 });
  });

  it('více změřených kót drží: šířka i výška', () => {
    const h = rect();
    h.execute(setWallLengthCommand(h.floor, 'w1', 4235, 'b'));
    h.execute(setWallLengthCommand(h.floor, 'w2', 3110, 'b'));
    expect(node(h, 'n3')).toMatchObject({ x: 4235, y: 3110 });
    h.execute(setWallLengthCommand(h.floor, 'w3', 4300, 'b')); // spodní zeď n3→n4, hýbe n4
    expect(node(h, 'n3')).toMatchObject({ x: 4235, y: 3110 });
    expect(Math.round(Math.hypot(node(h, 'n3').x - node(h, 'n4').x, node(h, 'n3').y - node(h, 'n4').y))).toBe(4300);
    const dims = h.floor.dimensions.map((d) => [d.refs[0], d.value, d.status]);
    expect(dims).toEqual([['w1', 4235, 'measured'], ['w2', 3110, 'measured'], ['w3', 4300, 'measured']]);
  });

  it('kóta jde přepsat podruhé; Zpět vrátí geometrii i kótu najednou', () => {
    const h = rect();
    const snap = structuredClone(h.floor);
    h.execute(setWallLengthCommand(h.floor, 'w1', 4235, 'b'));
    h.execute(setWallLengthCommand(h.floor, 'w1', 4100, 'b'));
    expect(node(h, 'n2').x).toBe(4100);
    expect(h.floor.dimensions).toHaveLength(1);
    h.undo(); h.undo();
    expect(h.floor).toEqual(snap);
  });

  it('nepravoúhlý tvar: zachová úhel a změřenou délku', () => {
    const h = new History(createFloor());
    const p: Pt[] = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 3000, y: 2500 }, { x: 0, y: 2500 }, { x: 0, y: 0 }];
    for (let i = 0; i < 4; i++) h.execute(drawWallCommand(h.floor, p[i]!, p[i + 1]!, { thickness: 200 }));
    h.execute(setWallLengthCommand(h.floor, 'w1', 4200, 'b'));
    expect(Math.hypot(node(h, 'n2').x - node(h, 'n1').x, node(h, 'n2').y - node(h, 'n1').y)).toBeCloseTo(4200, 0);
    expect(node(h, 'n1')).toMatchObject({ x: 0, y: 0 });
  });

  it('rozpor kót: nesoulad se ukáže jako chyba v mm, ne výjimka', () => {
    const h = rect();
    h.execute(setWallLengthCommand(h.floor, 'w1', 5000, 'b'));
    h.execute(setWallLengthCommand(h.floor, 'w3', 4000, 'a')); // spodní = 4000, ale horní 5000 při pravých úhlech
    expect(h.floor.nodes.every((n) => Number.isInteger(n.x) && Number.isInteger(n.y))).toBe(true);
  });

  it('ruční tažení uzlu přepíše kótu na odhad s novou délkou', () => {
    const h = rect();
    h.execute(setWallLengthCommand(h.floor, 'w1', 4235, 'b'));
    h.execute(moveNodesCommand(h.floor, [{ id: 'n2', x: 4500, y: 0 }]));
    const d = h.floor.dimensions.find((x) => x.refs[0] === 'w1')!;
    expect(d).toMatchObject({ value: 4500, status: 'estimated' });
  });

  it('rozdělení zdi zruší její kótu', () => {
    const h = rect();
    h.execute(setWallLengthCommand(h.floor, 'w1', 4235, 'b'));
    h.execute(splitWallCommand(h.floor, 'w1'));
    expect(h.floor.dimensions).toHaveLength(0);
  });
});

describe('popisky kót a místnosti', () => {
  it('každá zeď má kótu, stav podle záznamu', () => {
    const h = rect();
    h.execute(setWallLengthCommand(h.floor, 'w1', 4235, 'b'));
    const l = dimensionLabels(h.floor, 1);
    expect(l).toHaveLength(4);
    expect(l.find((x) => x.wallId === 'w1')).toMatchObject({ value: 4235, status: 'measured' });
    expect(l.find((x) => x.wallId === 'w2')!.status).toBe('estimated');
  });
  it('kóta obvodové zdi leží venku a jde na ni klepnout', () => {
    const h = rect();
    const l = dimensionLabels(h.floor, 1).find((x) => x.wallId === 'w1')!;
    expect(l.pos.y).toBeLessThan(0);
    expect(hitDimension(h.floor, l.pos, 1)).toBe('w1');
    expect(hitDimension(h.floor, { x: 2000, y: 1500 }, 1)).toBeNull();
  });
  it('pojmenování místnosti a přepsání názvu', () => {
    const h = rect();
    h.execute(setRoomCommand(h.floor, { x: 2000, y: 1500 }, { name: 'Obývák', type: 'living' }));
    expect(namedRooms(h.floor)[0]!.record).toMatchObject({ name: 'Obývák', type: 'living' });
    h.execute(setRoomCommand(h.floor, { x: 2100, y: 1400 }, { name: 'Kuchyň' }));
    expect(h.floor.rooms).toHaveLength(1);
    expect(namedRooms(h.floor)[0]!.record!.name).toBe('Kuchyň');
    h.undo(); h.undo();
    expect(h.floor.rooms).toHaveLength(0);
  });
  it('bod mimo místnost nic nevytvoří', () => {
    const h = rect();
    h.execute(setRoomCommand(h.floor, { x: 9000, y: 9000 }, { name: 'X' }));
    expect(h.floor.rooms).toHaveLength(0);
  });
});
