import { describe, expect, it } from 'vitest';
import { History, addRoofPlaneCommand, createFloor, drawWallCommand, setFloorCommand, normalizeFloor, patchRoofPlaneCommand, removeRoofPlaneCommand, type Floor, type RoofPlane, type Wall } from '../model';
import { buildWizardItems } from '../solver/wizard';
import { checkClosure } from '../solver/closure';
import { detectRooms } from './rooms';
import { areaBelow, belowPieces, ridgeSegments, areaByBand, contourSegments, distFromEave, heightAt, hitRoof, roofFromWall, roofMarker, measureMismatch, pitchFromMeasure, planeHeightAt, wallTopProfile } from './roof';
import { signedArea, type Pt } from './vec';

// Místnost 6000 × 5000, osa y dolů. Rovina 45° (tan = 1), pata ve výšce 1000.
const ROOM: Pt[] = [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 5000 }, { x: 0, y: 5000 }];
const m = (value: number) => ({ value, status: 'measured' as const });
const plane = (id: string, a: Pt, b: Pt, direction: 1 | -1, extra: Partial<RoofPlane> = {}): RoofPlane => ({
  id, eave: { a, b }, eaveHeight: m(1000), pitchDeg: m(45), direction, boundary: null, measure: null, ...extra,
});
/** pata na y = 0, stoupá do +y */
const north = (id = 'rp1') => plane(id, { x: 0, y: 0 }, { x: 6000, y: 0 }, 1);
/** pata na y = 5000, stoupá do −y */
const south = (id = 'rp2') => plane(id, { x: 6000, y: 5000 }, { x: 0, y: 5000 }, 1);
/** pata na x = 0, stoupá do +x */
const west = (id = 'rp3') => plane(id, { x: 0, y: 0 }, { x: 0, y: 5000 }, -1);

function floorWith(planes: RoofPlane[], extra: Partial<Floor> = {}): Floor {
  return { ...createFloor(), ceilingHeight: 2500, roofPlanes: planes, ...extra };
}
const wall = (floor: Floor, a: Pt, b: Pt, height: number | null = null): Wall => {
  floor.nodes.push({ id: 'na', x: a.x, y: a.y, locked: false }, { id: 'nb', x: b.x, y: b.y, locked: false });
  return { id: 'w1', a: 'na', b: 'nb', thickness: m(100), justify: 'inner', type: 'partition', height };
};

describe('světlá výška', () => {
  it('bez rovin je to rovný strop (stávající chování)', () => {
    const f = createFloor('f1', 'Přízemí', 2600);
    expect(heightAt(f, { x: 100, y: 100 })).toBe(2600);
    expect(areaByBand(f, ROOM).bands.map((b) => b.area)).toEqual([0, 0, 0, 30]);
  });

  it('starý soubor bez roofPlanes se otevře a chová stejně', () => {
    const old = JSON.parse(JSON.stringify(createFloor())) as Partial<Floor>;
    delete old.roofPlanes;
    const f = normalizeFloor(old as Floor);
    expect(f.roofPlanes).toEqual([]);
    expect(heightAt(f, { x: 1, y: 1 })).toBe(2600);
  });

  it('jednostranná šikmina s rovným stropem nahoře', () => {
    const f = floorWith([north()]);
    expect(heightAt(f, { x: 3000, y: 0 })).toBe(1000);
    expect(heightAt(f, { x: 3000, y: 500 })).toBeCloseTo(1500, 6);
    expect(heightAt(f, { x: 3000, y: 4000 })).toBe(2500);
    expect(planeHeightAt(north(), { x: 3000, y: -10 })).toBeNull(); // před patou rovina není
  });

  it('sedlová střecha: minimum ze dvou rovin, přiznaná do špičky', () => {
    const f = floorWith([north(), south()], { noFlatCeiling: true });
    expect(heightAt(f, { x: 3000, y: 500 })).toBeCloseTo(1500, 6);
    expect(heightAt(f, { x: 3000, y: 4800 })).toBeCloseTo(1200, 6);
    expect(heightAt(f, { x: 3000, y: 2500 })).toBeCloseTo(3500, 6); // hřeben
  });

  it('sedlová střecha s půdou: rovný strop uřízne hřeben', () => {
    const f = floorWith([north(), south()]);
    expect(heightAt(f, { x: 3000, y: 2500 })).toBe(2500);
  });

  it('valba: dvě roviny v rohu', () => {
    const f = floorWith([north(), west()]);
    expect(heightAt(f, { x: 300, y: 1000 })).toBeCloseTo(1300, 6);
    expect(heightAt(f, { x: 1000, y: 300 })).toBeCloseTo(1300, 6);
    expect(heightAt(f, { x: 500, y: 500 })).toBeCloseTo(1500, 6);
  });

  it('rovný strop jen v části patra', () => {
    const f = floorWith([north()], { ceilingHeight: 2000, ceilingArea: [{ x: 2000, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 5000 }, { x: 2000, y: 5000 }] });
    expect(heightAt(f, { x: 3000, y: 2500 })).toBe(2000); // pod rovným stropem
    expect(heightAt(f, { x: 1000, y: 2500 })).toBeCloseTo(3500, 6); // mimo něj jen šikmina
    expect(heightAt(f, { x: 1000, y: 100 })).toBeCloseTo(1100, 6);
    const f2 = floorWith([], { ceilingArea: f.ceilingArea });
    expect(heightAt(f2, { x: 100, y: 100 })).toBe(Infinity); // nic nad bodem
  });

  it('rovina omezená hranicí platí jen uvnitř ní', () => {
    const b = [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 5000 }, { x: 0, y: 5000 }];
    const f = floorWith([north('rp1')].map((p) => ({ ...p, boundary: b })));
    expect(heightAt(f, { x: 1000, y: 500 })).toBeCloseTo(1500, 6);
    expect(heightAt(f, { x: 4000, y: 500 })).toBe(2500);
  });
});

describe('vrstevnice', () => {
  it('jednostranná šikmina: úsečka rovnoběžná s patou', () => {
    const f = floorWith([north()]);
    const s = contourSegments(f, 1500, ROOM);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ plane: 'rp1' });
    const ys = [s[0]!.a.y, s[0]!.b.y];
    expect(ys[0]).toBeCloseTo(500, 6); expect(ys[1]).toBeCloseTo(500, 6);
    expect(Math.abs(s[0]!.a.x - s[0]!.b.x)).toBeCloseTo(6000, 6);
  });

  it('nad úrovní rovného stropu vrstevnice není', () => {
    expect(contourSegments(floorWith([north()]), 2600, ROOM)).toEqual([]);
  });

  it('valba: vrstevnice se lomí v rohu, nepřebitá část se ořízne', () => {
    const f = floorWith([north(), west()]);
    const s = contourSegments(f, 1500, ROOM);
    expect(s).toHaveLength(2);
    const a = s.find((x) => x.plane === 'rp1')!, c = s.find((x) => x.plane === 'rp3')!;
    expect(Math.min(a.a.x, a.b.x)).toBeCloseTo(500, 6);
    expect(Math.max(a.a.x, a.b.x)).toBeCloseTo(6000, 6);
    expect(Math.min(c.a.y, c.b.y)).toBeCloseTo(500, 6);
    expect(Math.max(c.a.y, c.b.y)).toBeCloseTo(5000, 6);
  });
});

describe('plochy pásem', () => {
  it('jednostranná šikmina: pásma 1,20 / 1,50 / 2,20 m', () => {
    const f = floorWith([north()]);
    const r = areaByBand(f, ROOM);
    expect(r.total).toBeCloseTo(30, 6);
    expect(r.bands.map((b) => +b.area.toFixed(6))).toEqual([1.2, 1.8, 4.2, 22.8]);
  });

  it('sedlová střecha: dvě šikminy', () => {
    const r = areaByBand(floorWith([north(), south()]), ROOM);
    expect(r.bands.map((b) => +b.area.toFixed(6))).toEqual([2.4, 3.6, 8.4, 15.6]);
  });

  it('valba: sjednocení se nepočítá dvakrát (L-tvar)', () => {
    const f = floorWith([north(), west()]);
    expect(areaBelow(f, ROOM, 1500)).toBeCloseTo(30 - 5.5 * 4.5, 6);
  });

  it('součet pásem je vždy celková plocha', () => {
    for (const f of [floorWith([north(), south(), west()]), floorWith([north()], { noFlatCeiling: true })]) {
      const r = areaByBand(f, ROOM);
      expect(r.bands.reduce((s, b) => s + b.area, 0)).toBeCloseTo(r.total, 6);
    }
  });

  it('rovný strop jen v části: pod ním se počítá i nízký strop', () => {
    const f = floorWith([north()], { ceilingHeight: 2000, ceilingArea: [{ x: 2000, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 5000 }, { x: 2000, y: 5000 }] });
    expect(areaBelow(f, ROOM, 2500)).toBeCloseTo(10 + 4 * 1.5, 6);
  });

  it('přiznané podkroví: nad hřebenem nic, pásma sedí', () => {
    const f = floorWith([north(), south()], { noFlatCeiling: true });
    expect(areaByBand(f, ROOM).bands.map((b) => +b.area.toFixed(6))).toEqual([2.4, 3.6, 8.4, 15.6]);
  });
});

describe('horní hrana zdi', () => {
  it('štítová zeď sedlové střechy do špičky', () => {
    const f = floorWith([north(), south()], { noFlatCeiling: true });
    const w = wall(f, { x: 0, y: 0 }, { x: 0, y: 5000 });
    expect(wallTopProfile(f, w)).toEqual([{ d: 0, h: 1000 }, { d: 2500, h: 3500 }, { d: 5000, h: 1000 }]);
  });

  it('štítová zeď podkroví s půdou: zlom a rovný úsek', () => {
    const f = floorWith([north(), south()]);
    const w = wall(f, { x: 0, y: 0 }, { x: 0, y: 5000 });
    expect(wallTopProfile(f, w)).toEqual([{ d: 0, h: 1000 }, { d: 1500, h: 2500 }, { d: 3500, h: 2500 }, { d: 5000, h: 1000 }]);
  });

  it('příčka rovnoběžná s patou má konstantní výšku', () => {
    const f = floorWith([north()]);
    const w = wall(f, { x: 0, y: 500 }, { x: 6000, y: 500 });
    expect(wallTopProfile(f, w)).toEqual([{ d: 0, h: 1500 }, { d: 6000, h: 1500 }]);
  });

  it('bez rovin je zeď rovná jako dosud; wall.height je horní mez', () => {
    const f = createFloor('f1', 'P', 2600);
    expect(wallTopProfile(f, wall(f, { x: 0, y: 0 }, { x: 3000, y: 0 }))).toEqual([{ d: 0, h: 2600 }, { d: 3000, h: 2600 }]);
    const g = floorWith([north()]);
    expect(wallTopProfile(g, wall(g, { x: 0, y: 0 }, { x: 0, y: 5000 }, 2000)).at(-1)).toEqual({ d: 5000, h: 2000 });
  });
});

describe('sklon z měření', () => {
  it('výška stropu + vodorovná vzdálenost', () => {
    expect(pitchFromMeasure(1000, { method: 'ceilingRun', values: { ceiling: 2500, run: 1500 } })).toEqual({ pitchDeg: 45 });
  });
  it('délka šikminy + výška stropu', () => {
    expect(pitchFromMeasure(1000, { method: 'slopeLength', values: { slopeLength: 2000, ceiling: 2000 } })).toEqual({ pitchDeg: 30 });
  });
  it('dvě výšky: dopočítá i výšku paty', () => {
    expect(pitchFromMeasure(0, { method: 'twoHeights', values: { h1: 1500, d1: 500, h2: 2500, d2: 1500 } })).toEqual({ pitchDeg: 45, eaveHeight: 1000 });
  });
  it('nesmyslné hodnoty nedají sklon', () => {
    expect(pitchFromMeasure(1000, { method: 'slopeLength', values: { slopeLength: 1000, ceiling: 2500 } })).toBeNull();
    expect(pitchFromMeasure(1000, { method: 'ceilingRun', values: { ceiling: 900, run: 1500 } })).toBeNull();
  });
  it('nesoulad v mm vůči uložené rovině', () => {
    const p = plane('rp1', { x: 0, y: 0 }, { x: 1, y: 0 }, 1, { measure: { method: 'ceilingRun', values: { ceiling: 2540, run: 1500 } } });
    expect(measureMismatch(p)).toBe(40);
    expect(measureMismatch(north())).toBeNull();
  });
});

describe('příkazy (undo/redo)', () => {
  it('přidání, úprava, smazání a zpět', () => {
    const h = new History(normalizeFloor(createFloor()));
    h.execute(addRoofPlaneCommand(h.floor, { ...north(), id: undefined }));
    expect(h.floor.roofPlanes!.map((p) => p.id)).toEqual(['rp1']);
    h.execute(patchRoofPlaneCommand(h.floor, 'rp1', { pitchDeg: m(30) }));
    expect(h.floor.roofPlanes![0]!.pitchDeg.value).toBe(30);
    h.execute(removeRoofPlaneCommand(h.floor, 'rp1'));
    expect(h.floor.roofPlanes).toEqual([]);
    h.undo(); expect(h.floor.roofPlanes).toHaveLength(1);
    h.undo(); expect(h.floor.roofPlanes![0]!.pitchDeg.value).toBe(45);
    h.undo(); expect(h.floor.roofPlanes).toEqual([]);
    h.redo(); expect(h.floor.roofPlanes).toHaveLength(1);
  });

  it('přežije JSON', () => {
    const back = normalizeFloor(JSON.parse(JSON.stringify(floorWith([north()], { noFlatCeiling: true }))) as Floor);
    expect(heightAt(back, { x: 3000, y: 500 })).toBeCloseTo(1500, 6);
  });
});

describe('zadání šikminy ze zdi', () => {
  const room = (): History => {
    const h = new History(createFloor());
    const pts = [{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 5000 }, { x: 0, y: 5000 }];
    for (let i = 0; i < 4; i++) h.execute(drawWallCommand(h.floor, pts[i]!, pts[(i + 1) % 4]!, { type: 'exterior', thickness: 300, justify: 'inner' }));
    return h;
  };
  it('pata leží na vnitřním líci zdi a rovina stoupá do místnosti (obě směry kreslení)', () => {
    const h = room();
    for (const w of h.floor.walls) {
      const rp = roofFromWall(h.floor, w.id)!;
      expect(rp.eaveHeight).toEqual({ value: 1000, status: 'estimated' });
      expect(rp.pitchDeg).toEqual({ value: 40, status: 'estimated' });
      const c = { x: 3000, y: 2500 };
      const plane = { ...rp, id: 'x' } as RoofPlane;
      expect(distFromEave(plane, c)).toBeGreaterThan(0); // střed místnosti je na straně stoupání
      expect(planeHeightAt(plane, c)).toBeGreaterThan(1000);
    }
  });
  it('pata je na líci zdi, ne na ose (zeď 300 s vnitřním lícem po kreslené čáře)', () => {
    const h = room();
    const rp = roofFromWall(h.floor, h.floor.walls[0]!.id)!;
    const ys = new Set([rp.eave.a.y, rp.eave.b.y]);
    expect(ys.size).toBe(1);
    const y = [...ys][0]!;
    const poly = detectRooms(h.floor)[0]!.polygon;
    // pata leží na obrysu místnosti (vnitřní líc)
    const xs = poly.map((p) => p.y);
    expect([Math.min(...xs), Math.max(...xs)]).toContain(y);
  });
  it('značka se najde klepnutím a nic nenajde daleko', () => {
    const f = floorWith([north()]);
    const m = roofMarker(f.roofPlanes![0]!);
    expect(hitRoof(f, m, 100)).toBe('rp1');
    expect(hitRoof(f, { x: m.x + 3000, y: m.y }, 100)).toBeNull();
  });
});

describe('průvodce a kontrola s podkrovím', () => {
  it('průvodce nabídne výšku nadezdívky a sklon každé šikminy', () => {
    const f = floorWith([north()]);
    f.roofPlanes![0]!.eaveHeight.status = 'estimated'; f.roofPlanes![0]!.pitchDeg.status = 'estimated';
    const it = buildWizardItems(f).filter((i) => i.type === 'roofEave' || i.type === 'roofPitch');
    expect(it.map((i) => [i.type, i.done])).toEqual([['roofEave', false], ['roofPitch', false]]);
    f.roofPlanes![0]!.eaveHeight.status = 'measured';
    expect(buildWizardItems(f).find((i) => i.type === 'roofEave')!.done).toBe(true);
  });
  it('nesoulad měření se hlásí v kontrole', () => {
    const p = plane('rp1', { x: 0, y: 0 }, { x: 6000, y: 0 }, 1, { measure: { method: 'ceilingRun', values: { ceiling: 2540, run: 1500 } } });
    const issues = checkClosure(floorWith([p]));
    expect(issues.map((i) => [i.kind, i.mm])).toEqual([['roof', 40]]);
    expect(checkClosure(floorWith([north()]))).toEqual([]);
  });
  it('změna patra jde vrátit (rovný strop)', () => {
    const h = new History(createFloor());
    h.execute(setFloorCommand(h.floor, { noFlatCeiling: true, ceilingHeight: 2400 }));
    expect(h.floor).toMatchObject({ noFlatCeiling: true, ceilingHeight: 2400 });
    h.undo();
    expect(h.floor.noFlatCeiling).toBeUndefined();
    expect(h.floor.ceilingHeight).toBe(2600);
  });
});

describe('hřeben a kusy pod hranicí', () => {
  it('sedlová střecha do špičky: hřeben uprostřed ve výšce 3500', () => {
    const f = floorWith([north(), south()], { noFlatCeiling: true });
    const r = ridgeSegments(f, ROOM);
    expect(r).toHaveLength(1);
    expect(r[0]!.h).toBe(3500);
    expect(r[0]!.a.y).toBeCloseTo(2500, 6); expect(r[0]!.b.y).toBeCloseTo(2500, 6);
    expect(Math.abs(r[0]!.a.x - r[0]!.b.x)).toBeCloseTo(6000, 6);
  });
  it('rovný strop hřeben uřízne, takže žádný není', () => {
    expect(ridgeSegments(floorWith([north(), south()]), ROOM)).toEqual([]);
  });
  it('valba: nároží po úhlopříčce', () => {
    const r = ridgeSegments(floorWith([north(), west()], { noFlatCeiling: true }), ROOM);
    expect(r).toHaveLength(1);
    const [a, b] = [r[0]!.a, r[0]!.b].sort((p, q) => p.x - q.x);
    expect(a!.x).toBeCloseTo(0, 6); expect(a!.y).toBeCloseTo(0, 6);
    expect(b!.x).toBeCloseTo(5000, 6); expect(b!.y).toBeCloseTo(5000, 6);
  });
  it('kusy pod hranicí dávají stejnou plochu jako areaBelow', () => {
    const f = floorWith([north(), west()]);
    const sum = belowPieces(f, ROOM, 1500).reduce((s, p) => s + Math.abs(signedArea(p)), 0) / 1e6;
    expect(sum).toBeCloseTo(areaBelow(f, ROOM, 1500), 9);
    expect(sum).toBeCloseTo(5.25, 6);
  });
});
