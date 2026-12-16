import { computeWallGeometry } from '../geometry/walls';
import type { Floor } from '../model/types';
import type { Viewport } from '../../render/viewport';
import { printedNotesBounds } from '../annotations/geometry';

export type PaperName = 'A4' | 'A3';
export type Denom = 50 | 100;
export const PAPER: Record<PaperName, { w: number; h: number }> = { A4: { w: 210, h: 297 }, A3: { w: 297, h: 420 } };

/** 1 mm papíru v CSS px (96 dpi), ve kterých kreslí celý renderer. */
export const PX_PER_PAPER_MM = 96 / 25.4;

export const MARGIN_MM = 10;
export const TITLE_MM = 22; // razítko dole

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

/** Obálka zdí (vč. tloušťky) v mm, nebo null pro prázdný výkres. */
export function planBounds(floor: Floor): Bounds | null {
  const g = computeWallGeometry(floor);
  let b: Bounds | null = null;
  for (const poly of g.polygons.values()) {
    for (const p of poly) {
      b = b
        ? { minX: Math.min(b.minX, p.x), minY: Math.min(b.minY, p.y), maxX: Math.max(b.maxX, p.x), maxY: Math.max(b.maxY, p.y) }
        : { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
    }
  }
  const n = printedNotesBounds(floor);
  if (n) b = b ? { minX: Math.min(b.minX, n.minX), minY: Math.min(b.minY, n.minY), maxX: Math.max(b.maxX, n.maxX), maxY: Math.max(b.maxY, n.maxY) } : n;
  return b;
}

/** Místo kolem zdí pro kóty (mm ve skutečnosti). */
const DIM_PAD_MM = 700;

export interface PageLayout {
  paper: PaperName;
  denom: Denom;
  landscape: boolean;
  /** rozměr listu v mm */
  pageW: number; pageH: number;
  /** viewport v CSS px stránky (scale = px na mm modelu) */
  viewport: Viewport;
  /** půdorys se na list vejde */
  fits: boolean;
  /** kolik mm papíru plán zabírá */
  planPaperW: number; planPaperH: number;
}

/**
 * Vybere orientaci (na šířku / na výšku), kde se plán vejde, a vystředí ho v kreslicí ploše
 * (list bez okrajů a razítka). Nevejde-li se ani jedna, vrátí fits=false a lepší z nich.
 */
export function planLayout(floor: Floor, paper: PaperName, denom: Denom): PageLayout {
  const b = planBounds(floor) ?? { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };
  const wMm = b.maxX - b.minX + 2 * DIM_PAD_MM, hMm = b.maxY - b.minY + 2 * DIM_PAD_MM;
  const pw = wMm / denom, ph = hMm / denom; // plán na papíře v mm
  const P = PAPER[paper];
  const options = [true, false].map((landscape) => {
    const pageW = landscape ? P.h : P.w, pageH = landscape ? P.w : P.h;
    const areaW = pageW - 2 * MARGIN_MM, areaH = pageH - 2 * MARGIN_MM - TITLE_MM;
    const over = Math.max(pw / areaW, ph / areaH);
    return { landscape, pageW, pageH, areaW, areaH, over };
  });
  const fit = options.filter((o) => o.over <= 1).sort((p, q) => Math.abs(p.areaW / p.areaH - pw / ph) - Math.abs(q.areaW / q.areaH - pw / ph))[0];
  const pick = fit ?? options.sort((p, q) => p.over - q.over)[0]!;
  const scale = PX_PER_PAPER_MM / denom;
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  const ax = MARGIN_MM + pick.areaW / 2, ay = MARGIN_MM + pick.areaH / 2; // střed kreslicí plochy (mm papíru)
  return {
    paper, denom, landscape: pick.landscape, pageW: pick.pageW, pageH: pick.pageH,
    viewport: { scale, ox: ax * PX_PER_PAPER_MM - cx * scale, oy: ay * PX_PER_PAPER_MM - cy * scale },
    fits: !!fit, planPaperW: pw, planPaperH: ph,
  };
}

/** Nejhrubší měřítko (1:50 před 1:100), v němž se plán na daný papír vejde; jinak 100. */
export function suggestDenom(floor: Floor, paper: PaperName): Denom {
  return planLayout(floor, paper, 50).fits ? 50 : 100;
}
