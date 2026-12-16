import { describe, expect, it } from 'vitest';
import { History, createFloor, drawWallCommand, deleteWallCommand, setWallCommand, moveNodeCommand } from '../model';
import type { DrawWallOptions } from '../model';
import { detectRooms, roomAtPoint } from './rooms';
import { computeWallGeometry } from './walls';
import { signedArea, type Pt } from './vec';

function poly(h: History, pts: Pt[], closed: boolean, opt: DrawWallOptions = {}) {
  for (let i = 0; i + 1 < pts.length; i++) h.execute(drawWallCommand(h.floor, pts[i]!, pts[i + 1]!, opt));
  if (closed) h.execute(drawWallCommand(h.floor, pts[pts.length - 1]!, pts[0]!, opt));
}
const rect = (x: number, y: number, w: number, hh: number): Pt[] => [
  { x, y }, { x: x + w, y }, { x: x + w, y: y + hh }, { x, y: y + hh },
];
const area = (p: Pt[]) => Math.abs(signedArea(p));

describe('místnost z uzavřené smyčky', () => {
  for (const [name, pts] of [
    ['proti směru hodin', rect(0, 0, 4000, 3000)],
    ['po směru hodin', rect(0, 0, 4000, 3000).reverse()],
  ] as const) {
    it(`obvodové zdi 300 s vnitřním lícem – ${name}: světlá plocha 12 m²`, () => {
      const h = new History(createFloor());
      poly(h, pts, true, { type: 'exterior', thickness: 300 });
      const rooms = detectRooms(h.floor);
      expect(rooms).toHaveLength(1);
      expect(rooms[0]!.area).toBeCloseTo(12, 6);
      expect(rooms[0]!.perimeter).toBeCloseTo(14, 6);
    });
  }

  it('zeď roste ven od místnosti (vnější rozměr 4600 × 3600)', () => {
    const h = new History(createFloor());
    poly(h, rect(0, 0, 4000, 3000), true, { type: 'exterior', thickness: 300 });
    const g = computeWallGeometry(h.floor);
    const all = [...g.polygons.values()].flat();
    const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(4600, 6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(3600, 6);
  });

  it('osa (center) a vnější líc dávají jinou světlou plochu', () => {
    const h = new History(createFloor());
    poly(h, rect(0, 0, 4000, 3000), true, { type: 'exterior', thickness: 300, justify: 'center' });
    expect(detectRooms(h.floor)[0]!.area).toBeCloseTo(3.7 * 2.7, 6);
    const h2 = new History(createFloor());
    poly(h2, rect(0, 0, 4000, 3000), true, { type: 'exterior', thickness: 300, justify: 'outer' });
    expect(detectRooms(h2.floor)[0]!.area).toBeCloseTo(3.4 * 2.4, 6);
  });

  it('otevřená lomená čára nevytvoří místnost', () => {
    const h = new History(createFloor());
    poly(h, rect(0, 0, 4000, 3000).slice(0, 3), false);
    expect(detectRooms(h.floor)).toHaveLength(0);
  });

  it('seed: bod uvnitř najde místnost, venku ne', () => {
    const h = new History(createFloor());
    poly(h, rect(0, 0, 4000, 3000), true);
    expect(roomAtPoint(h.floor, { x: 2000, y: 1500 })).not.toBeNull();
    expect(roomAtPoint(h.floor, { x: 5000, y: 1500 })).toBeNull();
  });
});

describe('spoje zdí', () => {
  it('L: dva rohové úseky se stýkají v jednom bodě bez překryvu', () => {
    const h = new History(createFloor());
    poly(h, [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 2000 }], false, { thickness: 200, justify: 'center' });
    const g = computeWallGeometry(h.floor);
    const w1 = g.polygons.get('w1')!, w2 = g.polygons.get('w2')!;
    // čistý roh: vnější (-100.. ) a vnitřní bod jsou sdílené oběma zdmi
    const key = (p: Pt) => `${Math.round(p.x)},${Math.round(p.y)}`;
    const shared = w1.map(key).filter((k) => w2.map(key).includes(k));
    expect(shared.sort()).toEqual(['2900,100', '3100,-100'].sort());
    // plochy: 3000×200 + 2000×200 minus překryv v rohu ořezán → součet = osy + 100×200 … ověříme přesně
    expect(area(w1) + area(w2)).toBeCloseTo((3000 + 2000) * 200, 6);
  });

  it('T: příčka doprostřed zdi rozdělí zeď a skončí na jejím líci', () => {
    const h = new History(createFloor());
    poly(h, rect(0, 0, 4000, 3000), true, { type: 'exterior', thickness: 300 });
    h.execute(drawWallCommand(h.floor, { x: 2000, y: 3000 }, { x: 2000, y: 1000 }, { type: 'partition', thickness: 100 }));
    expect(h.floor.walls).toHaveLength(6); // 4 + 1 rozdělená + příčka
    const deg = (id: string) => h.floor.walls.filter((w) => w.a === id || w.b === id).length;
    expect(h.floor.nodes.filter((n) => deg(n.id) === 3)).toHaveLength(1);
    const g = computeWallGeometry(h.floor);
    const part = h.floor.walls.find((w) => w.type === 'partition')!;
    const ys = g.polygons.get(part.id)!.map((p) => p.y);
    // příčka končí na vnitřním líci spodní zdi (y = 3000 je vnitřní líc; zeď roste do y>3000)
    expect(Math.max(...ys)).toBeCloseTo(3000, 6);
  });

  it('T: úplné rozdělení čtyřúhelníku příčkou → dvě místnosti', () => {
    const h = new History(createFloor());
    poly(h, rect(0, 0, 4000, 3000), true, { type: 'exterior', thickness: 300 });
    h.execute(drawWallCommand(h.floor, { x: 2000, y: 3000 }, { x: 2000, y: 0 }, { type: 'partition', thickness: 100 }));
    const rooms = detectRooms(h.floor);
    expect(rooms).toHaveLength(2);
    const total = rooms.reduce((s, r) => s + r.area, 0);
    expect(total).toBeCloseTo(12 - 0.3, 6); // celek minus plocha příčky 3000×100
  });

  it('X: křížení dvou zdí vytvoří společný uzel stupně 4', () => {
    const h = new History(createFloor());
    h.execute(drawWallCommand(h.floor, { x: 0, y: 1000 }, { x: 4000, y: 1000 }, { thickness: 200, justify: 'center' }));
    h.execute(drawWallCommand(h.floor, { x: 2000, y: 0 }, { x: 2000, y: 2000 }, { thickness: 200, justify: 'center' }));
    expect(h.floor.walls).toHaveLength(4);
    expect(h.floor.nodes).toHaveLength(5);
    const g = computeWallGeometry(h.floor);
    // celková plocha = dva pruhy minus čtvercový překryv, žádné přesahy
    const sum = [...g.polygons.values(), ...g.junctions.values()].reduce((s, p) => s + area(p), 0);
    expect(sum).toBeCloseTo(4000 * 200 + 2000 * 200 - 200 * 200, 6);
  });

  it('T: výplň křižovatky nepřekrývá zdi (součet ploch = sjednocení)', () => {
    const h = new History(createFloor());
    h.execute(drawWallCommand(h.floor, { x: 0, y: 0 }, { x: 4000, y: 0 }, { thickness: 200, justify: 'center' }));
    h.execute(drawWallCommand(h.floor, { x: 2000, y: 0 }, { x: 2000, y: 2000 }, { thickness: 100, justify: 'center' }));
    const g = computeWallGeometry(h.floor);
    const sum = [...g.polygons.values(), ...g.junctions.values()].reduce((s, p) => s + area(p), 0);
    // vodorovná 4000×200 + svislá od líce (y=100) do 2000 → 1900×100
    expect(sum).toBeCloseTo(4000 * 200 + 1900 * 100, 6);
  });

  it('X: čtyři místnosti z mřížky 2×2', () => {
    const h = new History(createFloor());
    poly(h, rect(0, 0, 4000, 4000), true, { type: 'exterior', thickness: 300 });
    h.execute(drawWallCommand(h.floor, { x: 0, y: 2000 }, { x: 4000, y: 2000 }, { thickness: 100 }));
    h.execute(drawWallCommand(h.floor, { x: 2000, y: 0 }, { x: 2000, y: 4000 }, { thickness: 100 }));
    expect(detectRooms(h.floor)).toHaveLength(4);
  });

  it('ostré úhly nevytvoří nekonečné špičky (zkosení)', () => {
    const h = new History(createFloor());
    poly(h, [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 0, y: 40 }], false, { thickness: 300, justify: 'center' });
    const g = computeWallGeometry(h.floor);
    for (const p of g.polygons.values()) for (const q of p) expect(Math.hypot(q.x - 3000, q.y)).toBeLessThan(10000);
  });
});

describe('příkazy a Zpět/Znovu', () => {
  it('všechny souřadnice a tloušťky jsou celé mm', () => {
    const h = new History(createFloor());
    h.execute(drawWallCommand(h.floor, { x: 0.4, y: 0.6 }, { x: 4235.5, y: 10.49 }, { thickness: 299.6 }));
    for (const n of h.floor.nodes) { expect(Number.isInteger(n.x)).toBe(true); expect(Number.isInteger(n.y)).toBe(true); }
    expect(Number.isInteger(h.floor.walls[0]!.thickness.value)).toBe(true);
  });

  it('Zpět a Znovu přesně obnoví stav po sérii příkazů', () => {
    const h = new History(createFloor());
    const snap0 = structuredClone(h.floor);
    poly(h, rect(0, 0, 4000, 3000), true, { type: 'exterior', thickness: 300 });
    h.execute(drawWallCommand(h.floor, { x: 2000, y: 3000 }, { x: 2000, y: 0 }));
    h.execute(setWallCommand(h.floor, 'w1', { thickness: 250 }));
    h.execute(moveNodeCommand(h.floor, 'n1', 10, 10));
    h.execute(deleteWallCommand(h.floor, 'w2'));
    const final = structuredClone(h.floor);
    while (h.canUndo) h.undo();
    expect(h.floor).toEqual(snap0);
    while (h.canRedo) h.redo();
    expect(h.floor).toEqual(final);
  });

  it('nový příkaz po Zpět zahodí větev Znovu', () => {
    const h = new History(createFloor());
    h.execute(drawWallCommand(h.floor, { x: 0, y: 0 }, { x: 1000, y: 0 }));
    h.undo();
    expect(h.canRedo).toBe(true);
    h.execute(drawWallCommand(h.floor, { x: 0, y: 0 }, { x: 0, y: 1000 }));
    expect(h.canRedo).toBe(false);
  });

  it('smazání zdi odstraní osamocené uzly, ale ne sdílené', () => {
    const h = new History(createFloor());
    poly(h, [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 }], false);
    h.execute(deleteWallCommand(h.floor, 'w1'));
    expect(h.floor.nodes.map((n) => n.id).sort()).toEqual(['n2', 'n3']);
  });

  it('dělení zdi přenese otvor na správný úsek', () => {
    const h = new History(createFloor());
    h.execute(drawWallCommand(h.floor, { x: 0, y: 0 }, { x: 4000, y: 0 }));
    h.floor.openings.push({ id: 'o1', wall: 'w1', kind: 'window', offset: { value: 3000, from: 'a', status: 'estimated' }, width: { value: 800, status: 'estimated' }, height: 1500, sill: 900, hinge: null, swing: null });
    h.execute(drawWallCommand(h.floor, { x: 2000, y: -1000 }, { x: 2000, y: 0 }));
    const o = h.floor.openings[0]!;
    expect(o.wall).not.toBe('w1');
    expect(o.offset.value).toBe(1000); // 3000 − 2000
  });
});
