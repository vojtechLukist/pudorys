import { describe, expect, it } from 'vitest';
import { History, createFloor, drawWallCommand, setRoomCommand } from '../model';
import { makePdf } from './pdf';
import { PAPER, planBounds, planLayout, suggestDenom } from './layout';
import { roomTable } from './roomTable';
import { toScreen } from '../../render/viewport';

function house(w: number, h: number) {
  const hs = new History(createFloor());
  const p = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }, { x: 0, y: 0 }];
  for (let i = 0; i < 4; i++) hs.execute(drawWallCommand(hs.floor, p[i]!, p[i + 1]!, { type: 'exterior', thickness: 300 }));
  return hs;
}

describe('rozvržení stránky', () => {
  it('malý dům 8×6 m se na A4 vejde v 1:50, na šířku', () => {
    const h = house(8000, 6000);
    const l = planLayout(h.floor, 'A4', 50);
    expect(l.fits).toBe(true);
    expect(l.landscape).toBe(true);
    expect(l.pageW).toBe(PAPER.A4.h);
    expect(suggestDenom(h.floor, 'A4')).toBe(50);
  });
  it('dům 15×10 m se v 1:50 na A4 nevejde → navrhne 1:100', () => {
    const h = house(15000, 10000);
    expect(planLayout(h.floor, 'A4', 50).fits).toBe(false);
    expect(suggestDenom(h.floor, 'A4')).toBe(100);
    expect(planLayout(h.floor, 'A4', 100).fits).toBe(true);
    expect(planLayout(h.floor, 'A3', 50).fits).toBe(true);
  });
  it('plán je na listu vystředěný a v mezích okrajů', () => {
    const h = house(8000, 6000);
    const l = planLayout(h.floor, 'A4', 50);
    const b = planBounds(h.floor)!;
    const k = 96 / 25.4;
    const a = toScreen(l.viewport, { x: b.minX, y: b.minY }), c = toScreen(l.viewport, { x: b.maxX, y: b.maxY });
    expect(a.x / k).toBeGreaterThanOrEqual(10);
    expect(c.x / k).toBeLessThanOrEqual(l.pageW - 10);
    expect(c.y / k).toBeLessThanOrEqual(l.pageH - 10 - 22);
    expect(Math.abs((a.x + c.x) / 2 / k - l.pageW / 2)).toBeLessThan(1);
  });
  it('1:50 = 1 m ve skutečnosti je 20 mm na papíře', () => {
    const l = planLayout(house(8000, 6000).floor, 'A4', 50);
    expect((1000 * l.viewport.scale) / (96 / 25.4)).toBeCloseTo(20, 6);
  });
  it('prázdný výkres nespadne', () => {
    expect(() => planLayout(createFloor(), 'A4', 50)).not.toThrow();
  });
});

describe('tabulka místností', () => {
  it('název, plocha, obvod; součet', () => {
    const h = house(4000, 3000);
    h.execute(setRoomCommand(h.floor, { x: 2000, y: 1500 }, { name: 'Kuchyň', height: 2600 }));
    const t = roomTable(h.floor);
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0]).toMatchObject({ name: 'Kuchyň', height: 2600 });
    expect(t.rows[0]!.area).toBeCloseTo(12, 2);
    expect(t.totalArea).toBe(t.rows[0]!.area);
  });
  it('nepojmenovaná místnost dostane pořadové jméno', () => {
    expect(roomTable(house(4000, 3000).floor).rows[0]!.name).toBe('Místnost 1');
  });
});

describe('PDF', () => {
  it('platná struktura: hlavička, xref ukazuje na objekty, počet stránek', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const pdf = makePdf([{ jpeg, pxW: 10, pxH: 5, mmW: 297, mmH: 210 }, { jpeg, pxW: 10, pxH: 5, mmW: 210, mmH: 297 }]);
    const s = new TextDecoder('latin1').decode(pdf);
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(s).toContain('/Count 2');
    const start = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(start, start + 4)).toBe('xref');
    const entries = [...s.slice(start).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    expect(entries).toHaveLength(9);
    entries.forEach((o, i) => expect(s.slice(o, o + 8)).toMatch(new RegExp(`^${i + 1} 0 obj`)));
    expect(s).toContain('/MediaBox [0 0 841.89 595.28]');
  });
});

import { SvgContext } from '../../render/svgContext';
import { drawPlanPage, drawTablePage, pagePx } from '../../render/exportPage';
import { addOpeningCommand } from '../model';

describe('SVG export ze stejného kódu', () => {
  it('list s půdorysem má zdi, kóty, razítko a rozměr listu v mm', () => {
    const h = house(8000, 6000);
    h.execute(addOpeningCommand(h.floor, 'w1', 'window', 1000));
    h.execute(addOpeningCommand(h.floor, 'w2', 'door', 800));
    h.execute(setRoomCommand(h.floor, { x: 4000, y: 3000 }, { name: 'Obývák' }));
    const lay = planLayout(h.floor, 'A4', 50);
    const { w, h: ph } = pagePx(lay.pageW, lay.pageH);
    const ctx = new SvgContext(w, ph);
    drawPlanPage(ctx as unknown as CanvasRenderingContext2D, h.floor, lay, { project: 'Dům Novák', date: '1. 1. 2027' });
    const svg = ctx.toSvg();
    expect(svg).toContain('width="297mm" height="210mm"');
    expect(svg).toContain('Dům Novák');
    expect(svg).toContain('Měřítko 1:50');
    expect(svg).toContain('Obývák');
    expect(svg).toContain('~'); // neověřené kóty jsou označené
    expect(svg).toContain('font-style="italic"');
    expect(svg).not.toContain('NaN');
    expect((svg.match(/<path/g) ?? []).length).toBeGreaterThan(20);
  });
  it('tabulka místností se vykreslí', () => {
    const h = house(4000, 3000);
    h.execute(setRoomCommand(h.floor, { x: 2000, y: 1500 }, { name: 'Kuchyň', height: 2600 }));
    const { w, h: ph } = pagePx(210, 297);
    const ctx = new SvgContext(w, ph);
    drawTablePage(ctx as unknown as CanvasRenderingContext2D, roomTable(h.floor), 'A4', { project: 'X', date: 'd' });
    const svg = ctx.toSvg();
    expect(svg).toContain('Kuchyň');
    expect(svg).toContain('12,00');
    expect(svg).toContain('260');
    expect(svg).not.toContain('NaN');
  });
});
