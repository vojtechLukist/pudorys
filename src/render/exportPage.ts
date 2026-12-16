import { dimensionLabels } from '../core/geometry/dims';
import { MARGIN_MM, PX_PER_PAPER_MM as K, TITLE_MM, PAPER, type PageLayout, type PaperName } from '../core/export/layout';
import type { RoomTable } from '../core/export/roomTable';
import type { Floor } from '../core/model/types';
import { fmtCm } from '../core/units';
import { drawFloor } from './draw';
import { LIGHT_THEME } from './theme';

/** Co potřebuje kreslení listu vedle samotného výkresu. */
export interface PageMeta { project: string; date: string; /** vytisknout i pracovní poznámky */ work?: boolean }

const INK = '#2b2f33', LINE = '#2b2f33', MUTED = '#6b7280';
const fm = (v: number) => v.toFixed(2).replace('.', ',');

/** Rozměr listu v CSS px (96 dpi). */
export const pagePx = (mmW: number, mmH: number) => ({ w: mmW * K, h: mmH * K });

/** List s půdorysem: výkres + razítko (projekt, měřítko, formát, datum, legenda, měřítková úsečka). */
export function drawPlanPage(ctx: CanvasRenderingContext2D, floor: Floor, lay: PageLayout, meta: PageMeta): void {
  const { w, h } = pagePx(lay.pageW, lay.pageH);
  drawFloor(ctx, w, h, floor, lay.viewport, { grid: false, preview: null, showDims: true, paper: '#ffffff', theme: { ...LIGHT_THEME, paper: '#ffffff' }, notes: { show: true, work: !!meta.work, printOnly: true } });

  const m = MARGIN_MM * K, tH = TITLE_MM * K;
  ctx.strokeStyle = LINE; ctx.lineWidth = 1.2; ctx.setLineDash([]);
  ctx.beginPath(); ctx.rect(m, m, w - 2 * m, h - 2 * m); ctx.stroke();
  const ty = h - m - tH;
  ctx.beginPath(); ctx.moveTo(m, ty); ctx.lineTo(w - m, ty); ctx.stroke();

  const dims = dimensionLabels(floor, 1 / lay.viewport.scale);
  const est = dims.filter((d) => d.status === 'estimated').length;

  ctx.textAlign = 'left'; ctx.fillStyle = INK;
  ctx.font = '700 17px Helvetica, Arial, sans-serif';
  ctx.fillText(meta.project, m + 12, ty + 26);
  ctx.font = '400 12px Helvetica, Arial, sans-serif'; ctx.fillStyle = MUTED;
  const titles = (floor.annotations ?? []).filter((a) => a.kind === 'title' && a.print && a.text.trim()).map((a) => a.text.replace(/\s*\n\s*/g, ' ').trim());
  const heading = titles.join(' · ');
  ctx.fillText((heading.length > 46 ? heading.slice(0, 45) + '…' : heading || 'Půdorys') + ' · rozměry v cm', m + 12, ty + 46);
  ctx.fillText(`Měřítko 1:${lay.denom}   ·   ${lay.paper}   ·   ${meta.date}`, m + 12, ty + 64);

  // legenda kót
  const lx = m + w * 0.36;
  ctx.font = '600 12px Helvetica, Arial, sans-serif';
  const chips: [string, string, string, string][] = [['423', '#e3eefd', '#1a73e8', '#0b57b5'], ['~423', '#fff3e0', '#e8890c', '#b45f00']];
  ctx.fillStyle = MUTED; ctx.font = '400 12px Helvetica, Arial, sans-serif';
  ctx.fillText('Legenda kót', lx, ty + 24);
  chips.forEach(([t, fill, stroke, text], i) => {
    const y = ty + 44 + i * 20;
    ctx.beginPath(); ctx.roundRect(lx, y - 12, 44, 17, 5); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = stroke; ctx.stroke();
    ctx.fillStyle = text; ctx.textAlign = 'center'; ctx.font = (i ? 'italic ' : '') + '600 12px Helvetica, Arial, sans-serif'; ctx.fillText(t, lx + 22, y);
    ctx.textAlign = 'left'; ctx.fillStyle = INK; ctx.font = '400 12px Helvetica, Arial, sans-serif';
    ctx.fillText(i ? `neověřená kóta (odhad)${est ? ` – ${est}×` : ''}` : 'změřená kóta', lx + 54, y);
  });

  // měřítková úsečka 1 m
  const sx = w - m - 150, sy = ty + 34, L = 1000 * lay.viewport.scale;
  ctx.strokeStyle = INK; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + L, sy); ctx.moveTo(sx, sy - 5); ctx.lineTo(sx, sy + 5); ctx.moveTo(sx + L, sy - 5); ctx.lineTo(sx + L, sy + 5); ctx.stroke();
  ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.font = '400 12px Helvetica, Arial, sans-serif';
  ctx.fillText('1 m', sx + L + 8, sy + 4);
}

/** Druhý list: tabulka místností (název, plocha, obvod, výška). */
export function drawTablePage(ctx: CanvasRenderingContext2D, table: RoomTable, paper: PaperName, meta: PageMeta): { mmW: number; mmH: number } {
  const P = PAPER[paper];
  const { w, h } = pagePx(P.w, P.h);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
  const m = MARGIN_MM * K;
  ctx.strokeStyle = LINE; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.rect(m, m, w - 2 * m, h - 2 * m); ctx.stroke();
  ctx.textAlign = 'left'; ctx.fillStyle = INK; ctx.font = '700 22px Helvetica, Arial, sans-serif';
  ctx.fillText('Tabulka místností', m + 16, m + 40);
  ctx.font = '400 13px Helvetica, Arial, sans-serif'; ctx.fillStyle = MUTED;
  ctx.fillText(`${meta.project}  ·  ${meta.date}`, m + 16, m + 62);

  const cols = [
    { t: 'č.', x: m + 16, a: 'left' as const },
    { t: 'Místnost', x: m + 60, a: 'left' as const },
    { t: 'Plocha (m²)', x: w - m - 250, a: 'right' as const },
    { t: 'Obvod (m)', x: w - m - 140, a: 'right' as const },
    { t: 'Výška (cm)', x: w - m - 16, a: 'right' as const },
  ];
  let y = m + 100;
  const rowH = 30;
  ctx.font = '700 14px Helvetica, Arial, sans-serif'; ctx.fillStyle = INK;
  for (const c of cols) { ctx.textAlign = c.a; ctx.fillText(c.t, c.x, y); }
  ctx.strokeStyle = LINE; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(m + 10, y + 9); ctx.lineTo(w - m - 10, y + 9); ctx.stroke();
  y += rowH;
  ctx.font = '400 14px Helvetica, Arial, sans-serif';
  const maxRows = Math.floor((h - m - 70 - y) / rowH);
  table.rows.slice(0, Math.max(0, maxRows)).forEach((r, i) => {
    ctx.fillStyle = INK;
    const cells = [String(i + 1), r.name, fm(r.area), fm(r.perimeter), r.height ? fmtCm(r.height) : '–'];
    cols.forEach((c, j) => { ctx.textAlign = c.a; ctx.fillText(cells[j]!, c.x, y); });
    ctx.strokeStyle = '#d5d9dc'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(m + 10, y + 9); ctx.lineTo(w - m - 10, y + 9); ctx.stroke();
    y += rowH;
  });
  ctx.strokeStyle = LINE; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(m + 10, y - 12); ctx.lineTo(w - m - 10, y - 12); ctx.stroke();
  ctx.font = '700 14px Helvetica, Arial, sans-serif'; ctx.fillStyle = INK;
  ctx.textAlign = 'left'; ctx.fillText('Celkem', m + 60, y + 8);
  ctx.textAlign = 'right'; ctx.fillText(fm(table.totalArea), cols[2]!.x, y + 8);
  return { mmW: P.w, mmH: P.h };
}
