import { makePdf, planLayout, roomTable, PAPER, type Denom, type PaperName } from '../core/export';
import type { Floor } from '../core/model';
import { drawPlanPage, drawTablePage, pagePx } from '../render/exportPage';
import { SvgContext } from '../render/svgContext';

export interface ExportOpts { paper: PaperName; denom: Denom; project: string; /** vytisknout i pracovní poznámky */ work?: boolean }

const DPI = 220;
const today = () => new Date().toLocaleDateString('cs-CZ');
const meta = (o: ExportOpts) => ({ project: o.project || 'Půdorys', date: today(), work: o.work });

function canvasFor(mmW: number, mmH: number, dpi: number): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const { w, h } = pagePx(mmW, mmH);
  const k = dpi / 96;
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const ctx = c.getContext('2d')!;
  ctx.scale(k, k);
  return { c, ctx };
}
const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), type, q));

export const layoutFor = (floor: Floor, o: ExportOpts) => planLayout(floor, o.paper, o.denom);

/** Náhled prvního listu do plátna na obrazovce (šířka v CSS px). */
export function drawPreview(target: HTMLCanvasElement, floor: Floor, o: ExportOpts, page: 'plan' | 'table', cssWidth: number): void {
  const lay = layoutFor(floor, o);
  const { w, h } = page === 'plan' ? pagePx(lay.pageW, lay.pageH) : pagePx(PAPER[o.paper].w, PAPER[o.paper].h);
  const k = cssWidth / w, dpr = Math.min(2, window.devicePixelRatio || 1);
  target.width = Math.round(cssWidth * dpr); target.height = Math.round(h * k * dpr);
  target.style.width = cssWidth + 'px'; target.style.height = h * k + 'px';
  const ctx = target.getContext('2d')!;
  ctx.setTransform(k * dpr, 0, 0, k * dpr, 0, 0);
  if (page === 'plan') drawPlanPage(ctx, floor, lay, meta(o)); else drawTablePage(ctx, roomTable(floor), o.paper, meta(o));
}

export async function exportPdf(floor: Floor, o: ExportOpts): Promise<Blob> {
  const lay = layoutFor(floor, o);
  const pages = [];
  {
    const { c, ctx } = canvasFor(lay.pageW, lay.pageH, DPI);
    drawPlanPage(ctx, floor, lay, meta(o));
    const jpeg = new Uint8Array(await (await toBlob(c, 'image/jpeg', 0.92)).arrayBuffer());
    pages.push({ jpeg, pxW: c.width, pxH: c.height, mmW: lay.pageW, mmH: lay.pageH });
  }
  {
    const P = PAPER[o.paper];
    const { c, ctx } = canvasFor(P.w, P.h, DPI);
    drawTablePage(ctx, roomTable(floor), o.paper, meta(o));
    const jpeg = new Uint8Array(await (await toBlob(c, 'image/jpeg', 0.92)).arrayBuffer());
    pages.push({ jpeg, pxW: c.width, pxH: c.height, mmW: P.w, mmH: P.h });
  }
  return new Blob([makePdf(pages, o.project || 'Pudorys') as BlobPart], { type: 'application/pdf' });
}

/** Vektorový výkres (list s půdorysem). */
export function exportSvg(floor: Floor, o: ExportOpts): Blob {
  const lay = layoutFor(floor, o);
  const { w, h } = pagePx(lay.pageW, lay.pageH);
  const ctx = new SvgContext(w, h);
  drawPlanPage(ctx as unknown as CanvasRenderingContext2D, floor, lay, meta(o));
  return new Blob([ctx.toSvg()], { type: 'image/svg+xml' });
}

export async function exportPng(floor: Floor, o: ExportOpts): Promise<Blob> {
  const lay = layoutFor(floor, o);
  const { c, ctx } = canvasFor(lay.pageW, lay.pageH, 150);
  drawPlanPage(ctx, floor, lay, meta(o));
  return toBlob(c, 'image/png');
}
