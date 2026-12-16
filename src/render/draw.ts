import { dimensionLabels, openingDimLabels, type OpeningField } from '../core/geometry/dims';
import { computeOpenings, type OpeningGeom } from '../core/geometry/openings';
import type { OpeningPreview } from '../tools/openingTool';
import type { ClosureIssue } from '../core/solver/closure';
import { namedRooms } from '../core/geometry/rooms';
import { computeWallGeometry } from '../core/geometry/walls';
import { areaByBand, belowPieces, contourSegments, dormerPoly, obstaclePoly, ridgeSegments, roofMarker, roofWindowGeom } from '../core/geometry/roof';
import { centroid, type Pt } from '../core/geometry/vec';
import { DEFAULT_HEIGHT_CONTOURS, OBSTACLE_NAMES, type Floor, type Wall } from '../core/model/types';
import type { Hit } from '../core/geometry/hit';
import type { WallPreview } from '../tools/wallTool';
import { fmtCm } from '../core/units';
import { gridStep, toScreen, type Viewport } from './viewport';
import { drawFurnitureSymbol, hasSymbol } from './furnitureSymbols';
import { LIGHT_THEME, type PlanTheme } from './theme';
import { drawNotes, type NoteDrawOpts } from './notes';

const fmtM2 = (v: number) => v.toFixed(2).replace('.', ',') + ' m²';

export interface DrawOpts {
  grid: boolean; preview: WallPreview | null; selection?: Hit | null;
  /** kóta, která se právě přepisuje (zdi + napsané číslo) */
  dimEdit?: { wallId?: string; opening?: { id: string; field: OpeningField }; diag?: { a: string; b: string }; thick?: string; typed: string } | null;
  /** nesoulady z kontroly uzávěru (značky v plátně) */
  issues?: ClosureIssue[];
  openingPreview?: OpeningPreview | null;
  showDims?: boolean;
  /** barvy výkresu (výchozí světlé) */
  theme?: PlanTheme;
  /** barva podkladu (pro export bílá) */
  paper?: string;
  /** nastavení kreslené zdi: tloušťka a která strana čáry je „líc“ (pro náhled strany) */
  drawStyle?: { thickness: number; justify: 'inner' | 'center' | 'outer' };
  /** místnosti bez názvu a popisky v plátně */
  labels?: boolean;
  /** zdi a otvory jen ke čtení (Planner): ztlumené */
  muted?: boolean;
  /** podkroví: vrstevnice výšek, nízké zóny, hřeben a plochy po pásmech (výchozí zapnuto) */
  roofView?: boolean;
  /** vykreslit vrstvu nábytku */
  furniture?: boolean;
  /** Planner: vybraná položka, živá poloha tažené položky a „duch“ vkládané položky */
  furnitureSel?: string | null;
  furnitureDrag?: { id: string; x: number; y: number; rotation: number } | null;
  /** kóty vybrané položky ke zdem a vodicí čáry zarovnání */
  furnitureDims?: { side: string; from: Pt; to: Pt; value: number; pos: Pt; label?: string }[];
  furnitureGuides?: { from: Pt; to: Pt }[];
  furnitureRot?: { id: string; rotation: number } | null;
  /** poznámky (vrstvy, výběr, tažení, rozepsaný text); bez toho se nekreslí */
  notes?: NoteDrawOpts;
  furnitureGhost?: { rotation?: number; catalogId: string | null; side?: 'L' | 'R'; w: number; d: number; shape?: 'rect' | 'circle'; x: number; y: number } | null;
}

/** Vykreslí patro v architektonickém stylu. Žádná logika modelu – jen převod geometrie z core na tahy. */
export function drawFloor(ctx: CanvasRenderingContext2D, w: number, h: number, floor: Floor, v: Viewport, o: DrawOpts): void {
  const t = o.theme ?? LIGHT_THEME;
  ctx.fillStyle = o.paper ?? t.paper;
  ctx.fillRect(0, 0, w, h);
  if (o.grid) drawGrid(ctx, w, h, v, t);

  const S = (p: Pt) => toScreen(v, p);
  const path = (pts: Pt[]) => {
    ctx.beginPath();
    pts.forEach((p, i) => { const s = S(p); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
    ctx.closePath();
  };

  ctx.save();
  if (o.muted) ctx.globalAlpha = 0.5;
  const rooms = namedRooms(floor);
  for (const r of rooms) { path(r.polygon); ctx.fillStyle = t.room; ctx.fill(); }
  const roofView = o.roofView !== false && !!floor.roofPlanes?.length;
  if (roofView) drawRoofHeights(ctx, floor, rooms.map((r) => r.polygon), v, t);

  const g = computeWallGeometry(floor);
  const wallById = new Map<string, Wall>(floor.walls.map((x) => [x.id, x]));
  const solid = (wl: Wall) => wl.type === 'exterior' || wl.type === 'loadBearing';
  for (const [id, poly] of g.polygons) {
    const wl = wallById.get(id)!;
    path(poly);
    ctx.fillStyle = solid(wl) ? t.wall : t.partition;
    ctx.fill();
  }
  for (const poly of g.junctions.values()) { path(poly); ctx.fillStyle = t.wall; ctx.fill(); }
  // příčky: šrafa; příčky a SDK mají tenký obrys (SDK čárkovaně)
  ctx.beginPath();
  for (const [id, poly] of g.polygons) {
    if (wallById.get(id)!.type !== 'partition') continue;
    hatchSegments(poly.map(S), 7).forEach(([a, b]) => { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); });
  }
  ctx.lineWidth = 1; ctx.strokeStyle = t.hatch; ctx.lineCap = 'butt'; ctx.stroke();
  for (const [id, poly] of g.polygons) {
    const wl = wallById.get(id)!;
    if (solid(wl)) continue;
    path(poly); ctx.lineWidth = wl.type === 'drywall' ? 1 : 1.25; ctx.strokeStyle = t.ink;
    ctx.setLineDash(wl.type === 'drywall' ? [5, 3] : []); ctx.stroke(); ctx.setLineDash([]);
  }

  drawOpenings(ctx, floor, v, o, t);
  ctx.restore();
  if (o.furniture) drawFurniture(ctx, floor, v, t, o);

  // názvy a plochy místností
  if (o.labels !== false) {
    for (const r of rooms) {
      const xs = r.polygon.map((p) => p.x * v.scale);
      if (Math.max(...xs) - Math.min(...xs) < 70) continue;
      const c = S(centroid(r.polygon));
      const name = r.record?.name?.trim();
      ctx.textAlign = 'center';
      if (name) { ctx.font = `600 15px ${t.ui}`; ctx.fillStyle = t.roomText; ctx.fillText(name, c.x, c.y - 2); }
      ctx.font = `500 12px ${t.mono}`; ctx.fillStyle = t.roomSub; ctx.fillText(fmtM2(r.area), c.x, c.y + (name ? 16 : 4));
      if (roofView) {
        // plocha po pásmech výšky (jen pásma, která v místnosti jsou)
        let yy = c.y + (name ? 30 : 18);
        ctx.font = `500 11px ${t.mono}`; ctx.fillStyle = t.roomSub;
        for (const b of areaByBand(floor, r.polygon).bands) {
          if (b.area < 0.005) continue;
          ctx.fillText(bandName(b.from, b.to) + ': ' + fmtM2(b.area), c.x, yy); yy += 13;
        }
      }
    }
  }

  if (o.showDims !== false) drawDims(ctx, floor, v, o, t);
  drawExtras(ctx, floor, v, o, t);
  drawRoofPlanes(ctx, floor, v, o, t);
  if (o.roofView !== false) drawAttic(ctx, floor, v, o, t);
  if (o.notes) drawNotes(ctx, floor, v, t, o.notes);

  const sel = o.selection;
  if (sel) {
    if (sel.kind === 'wall') {
      const wl = wallById.get(sel.id), poly = g.polygons.get(sel.id);
      if (wl && poly) {
        path(poly); ctx.strokeStyle = t.select; ctx.lineWidth = 2; ctx.stroke();
        const na = floor.nodes.find((n) => n.id === wl.a)!, nb = floor.nodes.find((n) => n.id === wl.b)!;
        handle(ctx, S(na), t, false); handle(ctx, S(nb), t, false);
        const len = Math.round(Math.hypot(nb.x - na.x, nb.y - na.y));
        const m = S({ x: (na.x + nb.x) / 2, y: (na.y + nb.y) / 2 });
        accentPill(ctx, m.x, m.y - 26, fmtCm(len) + ' cm', t);
      }
    } else if (sel.kind === 'node') {
      const n = floor.nodes.find((x) => x.id === sel.id);
      if (n) handle(ctx, S(n), t, true);
    }
  }

  const p = o.preview;
  if (p) {
    if (p.snap) for (const gd of p.snap.guides) {
      const a = S(gd.from), b = S(gd.to);
      ctx.setLineDash([2, 5]); ctx.lineCap = 'round'; ctx.strokeStyle = t.guide; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'butt';
    }
    drawSideBand(ctx, v, p, o.drawStyle, t);
    const a = S(p.a), b = S(p.b);
    ctx.strokeStyle = t.select; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.arc(a.x, a.y, 4, 0, Math.PI * 2); ctx.fillStyle = t.select; ctx.fill();
    const snapped = p.snap && p.snap.kind !== 'free' && p.snap.kind !== 'grid';
    ctx.beginPath(); ctx.arc(b.x, b.y, snapped ? 7 : 5, 0, Math.PI * 2); ctx.fillStyle = t.select; ctx.fill();
    if (snapped) { ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke(); }
    const label = `${fmtCm(p.length)}${p.typed ? ' ▌' : ''} cm · ${String(p.angleDeg).replace('.', ',')}°`;
    accentPill(ctx, (a.x + b.x) / 2, (a.y + b.y) / 2 - 24, label, t, 16);
  }
}

/** Zatím jen zástupná značka (obrys + název); půdorysné symboly přijdou v P4. */
function shapePath(ctx: CanvasRenderingContext2D, w: number, d: number, circle: boolean): void {
  ctx.beginPath();
  if (circle) ctx.ellipse(0, 0, w / 2, d / 2, 0, 0, Math.PI * 2); else ctx.rect(-w / 2, -d / 2, w, d);
}

function drawFurniture(ctx: CanvasRenderingContext2D, floor: Floor, v: Viewport, t: PlanTheme, o: DrawOpts): void {
  const drag = o.furnitureDrag;
  for (const f of floor.layers.furniture) {
    const pos = drag && drag.id === f.id ? drag : f;
    const c = toScreen(v, pos);
    ctx.save();
    const rot = o.furnitureRot && o.furnitureRot.id === f.id ? o.furnitureRot.rotation : pos === drag ? drag!.rotation : f.rotation;
    ctx.translate(c.x, c.y); ctx.rotate((rot * Math.PI) / 180);
    const w = f.w * v.scale, d = f.d * v.scale, circle = f.shape === 'circle';
    drawFurnitureSymbol(ctx, f, t, v.scale);
    if (o.furnitureSel === f.id) { shapePath(ctx, w + 6, d + 6, circle); ctx.lineWidth = 2; ctx.strokeStyle = t.select; ctx.stroke(); }
    ctx.restore();
    if (w > 60 && !hasSymbol(f.catalogId)) {
      ctx.font = `500 12px ${t.ui}`; ctx.fillStyle = t.roomText; ctx.textAlign = 'center';
      ctx.fillText(f.name, c.x, c.y + 4);
    }
    if (o.furnitureRot && o.furnitureRot.id === f.id) accentPill(ctx, c.x, c.y - Math.max(w, d) / 2 - 24, rot + '°', t, 16);
    if (f.locked) { ctx.font = `600 11px ${t.ui}`; ctx.fillStyle = t.roomSub; ctx.fillText('zamčeno', c.x, c.y + 19); }
  }
  const g = o.furnitureGhost;
  if (g) {
    const c = toScreen(v, g);
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(((g.rotation ?? 0) * Math.PI) / 180); ctx.globalAlpha = 0.55;
    drawFurnitureSymbol(ctx, g, t, v.scale);
    shapePath(ctx, g.w * v.scale, g.d * v.scale, g.shape === 'circle');
    ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeStyle = t.select; ctx.stroke();
    ctx.restore();
  }
  for (const gd of o.furnitureGuides ?? []) {
    const a = toScreen(v, gd.from), b = toScreen(v, gd.to);
    ctx.setLineDash([2, 5]); ctx.lineCap = 'round'; ctx.strokeStyle = t.guide; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'butt';
  }
  for (const dm of o.furnitureDims ?? []) {
    const a = toScreen(v, dm.from), b = toScreen(v, dm.to), m = toScreen(v, dm.pos);
    ctx.strokeStyle = t.select; ctx.lineWidth = 1.25;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    const ang = Math.atan2(b.y - a.y, b.x - a.x), nx = -Math.sin(ang) * 5, ny = Math.cos(ang) * 5;
    ctx.beginPath(); for (const q of [a, b]) { ctx.moveTo(q.x - nx, q.y - ny); ctx.lineTo(q.x + nx, q.y + ny); } ctx.stroke();
    accentPill(ctx, m.x, m.y, dm.label ?? fmtCm(dm.value), t, 14);
  }
}

/** Úchyt: kolečko s bílým okrajem a jemným stínem. */
function handle(ctx: CanvasRenderingContext2D, p: Pt, t: PlanTheme, big: boolean): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 1;
  ctx.beginPath(); ctx.arc(p.x, p.y, big ? 11 : 9, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(p.x, p.y, big ? 8 : 6.5, 0, Math.PI * 2); ctx.fillStyle = t.select; ctx.fill();
}

function accentPill(ctx: CanvasRenderingContext2D, x: number, y: number, txt: string, t: PlanTheme, size = 14): void {
  ctx.font = `600 ${size}px ${t.mono}`; ctx.textAlign = 'center';
  const tw = ctx.measureText(txt).width + 18, hh = size + 12;
  ctx.beginPath(); ctx.roundRect(x - tw / 2, y - hh / 2, tw, hh, 8); ctx.fillStyle = t.select; ctx.fill();
  ctx.fillStyle = t.accentOn; ctx.fillText(txt, x, y + size * 0.36);
}

function statePill(ctx: CanvasRenderingContext2D, x: number, y: number, txt: string, fill: string, stroke: string, text: string, t: PlanTheme, w = 1.2): void {
  ctx.font = `600 12px ${t.mono}`; ctx.textAlign = 'center';
  const tw = ctx.measureText(txt).width + 14;
  ctx.beginPath(); ctx.roundRect(x - tw / 2, y - 11, tw, 22, 7);
  ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = w; ctx.strokeStyle = stroke; ctx.stroke();
  ctx.fillStyle = text; ctx.fillText(txt, x, y + 4);
}

/** Šrafa 45° uvnitř mnohoúhelníku (v px obrazovky), `gap` = kolmá vzdálenost čar. */
export function hatchSegments(poly: Pt[], gap: number): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  if (poly.length < 3) return out;
  const cs = poly.map((p) => p.x + p.y);
  const step = gap * Math.SQRT2;
  const c0 = Math.ceil(Math.min(...cs) / step) * step, c1 = Math.max(...cs);
  for (let c = c0; c <= c1; c += step) {
    const xs: Pt[] = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!, q = poly[(i + 1) % poly.length]!;
      const sp = p.x + p.y - c, sq = q.x + q.y - c;
      if ((sp <= 0) !== (sq <= 0)) { const k = sp / (sp - sq); xs.push({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k }); }
    }
    xs.sort((a, b) => a.x - b.x);
    for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i]!, xs[i + 1]!]);
  }
  return out;
}

function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number, v: Viewport, t: PlanTheme): void {
  const step = gridStep(v.scale);
  const px = step * v.scale;
  const i0 = Math.floor(-v.ox / px) - 1, i1 = Math.ceil((w - v.ox) / px) + 1;
  const j0 = Math.floor(-v.oy / px) - 1, j1 = Math.ceil((h - v.oy) / px) + 1;
  ctx.lineWidth = 1;
  for (const major of [false, true]) {
    ctx.strokeStyle = major ? t.gridMajor : t.grid;
    ctx.beginPath();
    for (let i = i0; i <= i1; i++) { if ((i % 5 === 0) !== major) continue; const x = Math.round(i * px + v.ox) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let j = j0; j <= j1; j++) { if ((j % 5 === 0) !== major) continue; const y = Math.round(j * px + v.oy) + 0.5; ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
  }
}

/**
 * Architektonické kóty zdí: vynášecí čáry, šikmé značky, text nad kótovací čarou (monospace).
 * Poloha čáry (strana a vzdálenost) pochází z dimensionLabels(), takže odpovídá klepnutí.
 * Odhad = oranžově kurzívou s „~“.
 */
function drawDims(ctx: CanvasRenderingContext2D, floor: Floor, v: Viewport, o: DrawOpts, t: PlanTheme): void {
  const pos = new Map(floor.nodes.map((n) => [n.id, n as Pt]));
  const opWall = o.selection?.kind === 'opening' ? floor.openings.find((x) => x.id === o.selection!.id)?.wall : undefined;
  for (const l of dimensionLabels(floor, 1 / v.scale)) {
    if (l.wallId === opWall) continue; // u vybraného otvoru se místo kóty zdi ukážou kóty k rohům
    const est = l.status === 'estimated';
    const editing = l.kind === 'diag'
      ? !!o.dimEdit?.diag && l.wallId === `diag:${o.dimEdit.diag.a}:${o.dimEdit.diag.b}`
      : !!o.dimEdit?.wallId && o.dimEdit.wallId === l.wallId;
    const lineCol = editing ? t.select : est ? t.dimEstLine : t.dimLine;
    const label = editing ? (o.dimEdit!.typed || fmtCm(l.value)) + (o.dimEdit!.typed ? ' ▏' : '') : (est ? '~' : '') + fmtCm(l.value);

    if (l.kind === 'diag' && l.a && l.b) {
      const na = floor.nodes.find((n) => n.id === l.a), nb = floor.nodes.find((n) => n.id === l.b);
      if (na && nb) {
        const p = toScreen(v, na), q = toScreen(v, nb);
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.setLineDash([6, 4]); ctx.lineWidth = editing ? 2 : 1; ctx.strokeStyle = editing ? t.select : t.dimMuted; ctx.stroke(); ctx.setLineDash([]);
        const m = toScreen(v, l.pos);
        if (editing) accentPill(ctx, m.x, m.y, label, t); else textHalo(ctx, label, m.x, m.y + 4, est ? t.dimEst : t.dim, t, est);
      }
      continue;
    }
    const w = floor.walls.find((x) => x.id === l.wallId);
    const A = w && pos.get(w.a), B = w && pos.get(w.b);
    if (!A || !B || !l.side || l.offMm === undefined) continue;
    const a = toScreen(v, A), b = toScreen(v, B);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 70) continue;
    const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len, nx = l.side.x, ny = l.side.y;
    const D = l.offMm * v.scale, gap = 4, over = 6;
    const P = (s: number, d: number): Pt => ({ x: a.x + ux * s + nx * d, y: a.y + uy * s + ny * d });
    // vynášecí a kótovací čára
    ctx.lineWidth = 0.75; ctx.strokeStyle = lineCol; ctx.lineCap = 'butt'; ctx.beginPath();
    for (const s of [0, len]) { const p0 = P(s, Math.max(gap, D - 26)), p1 = P(s, D + over); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); }
    const l0 = P(-over, D), l1 = P(len + over, D); ctx.moveTo(l0.x, l0.y); ctx.lineTo(l1.x, l1.y);
    ctx.stroke();
    // šikmé značky 45°
    ctx.lineWidth = 1.75; ctx.lineCap = 'round'; ctx.beginPath();
    for (const s of [0, len]) { const c = P(s, D), tx = (ux + nx) * 0.7071 * 5, ty = (uy + ny) * 0.7071 * 5; ctx.moveTo(c.x - tx, c.y - ty); ctx.lineTo(c.x + tx, c.y + ty); }
    ctx.stroke(); ctx.lineCap = 'butt';
    // text: čitelně (nepřevrácený), na straně od zdi
    let ang = Math.atan2(uy, ux); if (ang > Math.PI / 2 - 1e-6 || ang <= -Math.PI / 2 - 1e-6) ang += Math.PI;
    const c = P(len / 2, D);
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(ang);
    const away = (-Math.sin(ang)) * nx + Math.cos(ang) * ny;
    const yoff = away > 0 ? 14 : -5;
    if (editing) accentPill(ctx, 0, yoff - 4, label, t);
    else textHalo(ctx, label, 0, yoff, est ? t.dimEst : t.dim, t, est);
    ctx.restore();
  }
  // při přepisu: označit začátek (A) a konec (B) zdi
  if (o.dimEdit?.wallId) {
    const w = floor.walls.find((x) => x.id === o.dimEdit!.wallId);
    if (!w) return;
    for (const [id, letter] of [[w.a, 'A'], [w.b, 'B']] as const) {
      const n = floor.nodes.find((x) => x.id === id);
      if (n) letterDot(ctx, toScreen(v, n), letter, t);
    }
  }
}

function letterDot(ctx: CanvasRenderingContext2D, s: Pt, letter: string, t: PlanTheme): void {
  ctx.beginPath(); ctx.arc(s.x, s.y, 12, 0, Math.PI * 2); ctx.fillStyle = t.select; ctx.fill();
  ctx.fillStyle = t.accentOn; ctx.font = `700 13px ${t.ui}`; ctx.textAlign = 'center'; ctx.fillText(letter, s.x, s.y + 4.5);
}

/** Text kóty s obrysem v barvě podkladu, aby byl čitelný i přes čáry. */
function textHalo(ctx: CanvasRenderingContext2D, txt: string, x: number, y: number, color: string, t: PlanTheme, italic: boolean): void {
  ctx.font = `${italic ? 'italic ' : ''}500 12px ${t.mono}`; ctx.textAlign = 'center';
  ctx.lineWidth = 3.5; ctx.strokeStyle = t.paper; ctx.lineJoin = 'round'; ctx.strokeText(txt, x, y);
  ctx.fillStyle = color; ctx.fillText(txt, x, y);
}

/** Okna, dveře a otvory: zeď se v místě otvoru „vyřízne“ a nakreslí se značka (rám, křídlo + oblouk…). */
function drawOpenings(ctx: CanvasRenderingContext2D, floor: Floor, v: Viewport, o: DrawOpts, t: PlanTheme): void {
  const geoms = computeOpenings(floor);
  const S = (p: Pt) => toScreen(v, p);
  const at = (g: OpeningGeom, s: number, k: number): Pt => ({ x: g.a.x + g.u.x * s + g.n.x * k, y: g.a.y + g.u.y * s + g.n.y * k });
  const line = (a: Pt, b: Pt, wd: number, color: string, dash: number[] = []) => {
    const p = S(a), q = S(b);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.lineWidth = wd; ctx.strokeStyle = color; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
  };
  const quadPath = (q: Pt[]) => { ctx.beginPath(); q.forEach((p, i) => { const s = S(p); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); }); ctx.closePath(); };
  const selected = o.selection?.kind === 'opening' ? o.selection.id : null;
  const paper = o.paper ?? t.paper;

  for (const g of geoms) {
    const op = floor.openings.find((x) => x.id === g.id)!;
    quadPath(g.quad); ctx.fillStyle = paper; ctx.fill();
    const L = g.left, R = -g.right, mid = (L + R) / 2, w = g.end - g.start;
    line(at(g, g.start, L), at(g, g.start, R), 1.25, t.ink);
    line(at(g, g.end, L), at(g, g.end, R), 1.25, t.ink);
    if (op.kind === 'window' || op.kind === 'balconyDoor') {
      line(at(g, g.start, L), at(g, g.end, L), 1, t.ink);
      line(at(g, g.start, R), at(g, g.end, R), 1, t.ink);
      line(at(g, g.start, mid), at(g, g.end, mid), 1, t.glass);
      if (op.kind === 'window') {
        const d = (L - R) * 0.18;
        line(at(g, g.start, mid + d), at(g, g.end, mid + d), 0.75, t.glass);
        line(at(g, g.start, mid - d), at(g, g.end, mid - d), 0.75, t.glass);
      }
    }
    if ((op.kind === 'door' || op.kind === 'balconyDoor') && op.hinge && op.swing) {
      const sgn = op.swing === 'left' ? 1 : -1;
      const kf = op.swing === 'left' ? L : R;      // líc na straně otevírání
      const hs = op.hinge === 'a' ? g.start : g.end, cs = op.hinge === 'a' ? g.end : g.start;
      const P0 = at(g, hs, kf), C0 = at(g, cs, kf);
      const tip = { x: P0.x + g.n.x * sgn * w, y: P0.y + g.n.y * sgn * w };
      line(P0, tip, 1.75, t.ink);
      const ps = S(P0), cs2 = S(C0), ts = S(tip);
      const a0 = Math.atan2(cs2.y - ps.y, cs2.x - ps.x), a1 = Math.atan2(ts.y - ps.y, ts.x - ps.x);
      const cr = (cs2.x - ps.x) * (ts.y - ps.y) - (cs2.y - ps.y) * (ts.x - ps.x);
      ctx.beginPath(); ctx.arc(ps.x, ps.y, w * v.scale, a0, a1, cr < 0); ctx.lineWidth = 0.75; ctx.strokeStyle = t.hair; ctx.stroke();
    } else if (op.kind === 'slidingDoor') {
      line(at(g, g.start, mid + 30), at(g, g.start + w * 0.55, mid + 30), 2.5, t.ink);
      line(at(g, g.start + w * 0.45, mid - 30), at(g, g.end, mid - 30), 2.5, t.ink);
    } else if (op.kind === 'niche') {
      quadPath(g.quad); ctx.setLineDash([4, 3]); ctx.lineWidth = 1.25; ctx.strokeStyle = t.ink; ctx.stroke(); ctx.setLineDash([]);
    }
    if (g.problems.length) {
      quadPath(g.quad); ctx.fillStyle = t.errSoft; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = t.err; ctx.stroke();
    }
    if (g.id === selected) { quadPath(g.quad); ctx.lineWidth = 2.5; ctx.strokeStyle = t.select; ctx.stroke(); }
  }

  // náhled vkládání
  const pv = o.openingPreview;
  if (pv) {
    const wl = floor.walls.find((x) => x.id === pv.wallId);
    const a = wl && floor.nodes.find((n) => n.id === wl.a), b = wl && floor.nodes.find((n) => n.id === wl.b);
    if (wl && a && b) {
      const Ln = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / Ln, uy = (b.y - a.y) / Ln;
      const th = wl.thickness.value / 2;
      const p0 = { x: a.x + ux * pv.start, y: a.y + uy * pv.start }, p1 = { x: p0.x + ux * pv.width, y: p0.y + uy * pv.width };
      const nx = -uy * th, ny = ux * th;
      quadPath([{ x: p0.x + nx, y: p0.y + ny }, { x: p1.x + nx, y: p1.y + ny }, { x: p1.x - nx, y: p1.y - ny }, { x: p0.x - nx, y: p0.y - ny }]);
      ctx.fillStyle = t.accentSoft; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = t.select; ctx.stroke();
    }
  }

  // kóty k rohům vybraného otvoru
  if (selected) {
    for (const l of openingDimLabels(floor, selected, 1 / v.scale)) {
      const editing = o.dimEdit?.opening?.id === l.openingId && o.dimEdit.opening.field === l.field;
      const s = S(l.pos);
      const txt = editing ? (o.dimEdit!.typed || fmtCm(l.value)) + (o.dimEdit!.typed ? ' ▏' : '') : (l.status === 'estimated' ? '~' : '') + fmtCm(l.value);
      if (editing) accentPill(ctx, s.x, s.y, txt, t);
      else {
        const est = l.status === 'estimated';
        statePill(ctx, s.x, s.y, txt, paper, est ? t.dimEstLine : l.status === 'derived' ? t.dimMuted : t.dimLine, est ? t.dimEst : l.status === 'derived' ? t.dimMuted : t.dim, t);
      }
    }
  }
}

/** Průvodce a kontrola: rozpracovaná úhlopříčka / tloušťka a značky nesouladů. */
const fmtMeters = (mm: number) => (mm / 1000).toFixed(2).replace('.', ',');
const bandName = (from: number, to: number) => (from === 0 ? 'pod ' + fmtMeters(to) : !Number.isFinite(to) ? 'od ' + fmtMeters(from) : fmtMeters(from) + '–' + fmtMeters(to));

/** Vrstevnice výšek (čárkovaně se štítkem), podbarvení nízké zóny pod první hranicí a hřeben (čerchovaně). */
function drawRoofHeights(ctx: CanvasRenderingContext2D, floor: Floor, rooms: Pt[][], v: Viewport, t: PlanTheme): void {
  const S = (p: Pt) => toScreen(v, p);
  const ks = [...(floor.heightContours ?? DEFAULT_HEIGHT_CONTOURS)].sort((a, b) => a - b);
  for (const room of rooms) {
    // nízká zóna: jemné podbarvení + šrafa
    if (ks.length) {
      for (const piece of belowPieces(floor, room, ks[0]!)) {
        const pts = piece.map(S);
        ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath();
        ctx.save(); ctx.globalAlpha = 0.13; ctx.fillStyle = t.dimEst; ctx.fill(); ctx.restore();
        ctx.save(); ctx.clip(); ctx.beginPath();
        hatchSegments(pts, 9).forEach(([a, b]) => { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); });
        ctx.lineWidth = 1; ctx.strokeStyle = t.dimEstLine; ctx.globalAlpha = 0.45; ctx.stroke(); ctx.restore();
      }
    }
    for (const k of ks) {
      const segs = contourSegments(floor, k, room);
      ctx.setLineDash([7, 4]); ctx.lineWidth = 1.25; ctx.strokeStyle = t.glass; ctx.lineCap = 'butt';
      ctx.beginPath(); for (const sg of segs) { const a = S(sg.a), b = S(sg.b); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); } ctx.stroke(); ctx.setLineDash([]);
      const longest = segs.reduce<typeof segs[number] | null>((m, sg) => (!m || Math.hypot(sg.b.x - sg.a.x, sg.b.y - sg.a.y) > Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y) ? sg : m), null);
      if (longest && Math.hypot(longest.b.x - longest.a.x, longest.b.y - longest.a.y) * v.scale > 70) {
        const m = S({ x: longest.a.x + (longest.b.x - longest.a.x) * 0.8, y: longest.a.y + (longest.b.y - longest.a.y) * 0.8 }); // mimo střed, kde je název a značka
        textHalo(ctx, 'h ' + fmtMeters(k), m.x, m.y + 4, t.glass, t, false);
      }
    }
    // hřeben
    for (const r of ridgeSegments(floor, room)) {
      const a = S(r.a), b = S(r.b);
      ctx.setLineDash([12, 3, 2, 3]); ctx.lineWidth = 1.6; ctx.strokeStyle = t.ink;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
      if (Math.hypot(b.x - a.x, b.y - a.y) > 90) textHalo(ctx, 'hřeben ' + fmtMeters(r.h), a.x + (b.x - a.x) * 0.2, a.y + (b.y - a.y) * 0.2 - 6, t.ink, t, false);
    }
  }
}

/** Střešní okna (průmět s křížem), vikýře (obrys) a překážky (sloupek, vaznice, kleština, komín). */
function drawAttic(ctx: CanvasRenderingContext2D, floor: Floor, v: Viewport, o: DrawOpts, t: PlanTheme): void {
  const S = (p: Pt) => toScreen(v, p);
  const poly = (pts: Pt[]) => { ctx.beginPath(); pts.map(S).forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); };
  const isSel = (kind: string, id: string) => o.selection?.kind === kind && o.selection.id === id;
  const center = (pts: Pt[]) => S({ x: pts.reduce((s, q) => s + q.x, 0) / pts.length, y: pts.reduce((s, q) => s + q.y, 0) / pts.length });
  const est = (m: { status: string }) => m.status === 'estimated';
  for (const d of floor.dormers ?? []) {
    const q = dormerPoly(floor, d); if (!q) continue;
    const on = isSel('dormer', d.id), e = est(d.width) || est(d.offset);
    poly(q); ctx.save(); ctx.globalAlpha = 0.1; ctx.fillStyle = t.select; ctx.fill(); ctx.restore();
    ctx.lineWidth = on ? 3 : 2; ctx.strokeStyle = on ? t.select : e ? t.dimEstLine : t.ink; ctx.stroke();
    const c = center(q), txt = 'vikýř h ' + fmtMeters(d.ceilingHeight);
    if (on) accentPill(ctx, c.x, c.y, txt, t, 13); else textHalo(ctx, txt, c.x, c.y + 4, e ? t.dimEst : t.ink, t, e);
  }
  for (const r of floor.roofOpenings ?? []) {
    const g = roofWindowGeom(floor, r); if (!g) continue;
    const on = isSel('roofOpening', r.id), e = est(r.width) || est(r.lengthOnSlope) || est(r.sillHeight);
    const col = on ? t.select : e ? t.dimEstLine : t.glass;
    poly(g.poly); ctx.save(); ctx.globalAlpha = 0.18; ctx.fillStyle = t.glass; ctx.fill(); ctx.restore();
    ctx.lineWidth = on ? 3 : 1.75; ctx.strokeStyle = col; ctx.stroke();
    const pts = g.poly.map(S);
    ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(pts[0]!.x, pts[0]!.y); ctx.lineTo(pts[2]!.x, pts[2]!.y); ctx.moveTo(pts[1]!.x, pts[1]!.y); ctx.lineTo(pts[3]!.x, pts[3]!.y); ctx.stroke();
    const c = center(g.poly), txt = (e ? '~' : '') + fmtCm(r.width.value) + '×' + fmtCm(r.lengthOnSlope.value) + ' · h ' + fmtMeters(g.sill);
    if (on) accentPill(ctx, c.x, c.y - 26, txt, t, 12); else textHalo(ctx, txt, c.x, c.y - 24, e ? t.dimEst : t.dim, t, e);
  }
  for (const ob of floor.obstacles ?? []) {
    const q = obstaclePoly(ob), on = isSel('obstacle', ob.id), beam = ob.kind === 'purlin' || ob.kind === 'tie';
    poly(q);
    ctx.save(); ctx.globalAlpha = beam ? 0.12 : 0.55; ctx.fillStyle = ob.kind === 'chimney' ? t.wall : t.hatch; ctx.fill(); ctx.restore();
    ctx.lineWidth = on ? 3 : 1.5; ctx.strokeStyle = on ? t.select : t.ink; ctx.setLineDash(beam ? [8, 4] : []); ctx.stroke(); ctx.setLineDash([]);
    const pts = q.map(S);
    if (ob.kind === 'post' || ob.kind === 'chimney') { ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(pts[0]!.x, pts[0]!.y); ctx.lineTo(pts[2]!.x, pts[2]!.y); ctx.moveTo(pts[1]!.x, pts[1]!.y); ctx.lineTo(pts[3]!.x, pts[3]!.y); ctx.stroke(); }
    const c = center(q), name = OBSTACLE_NAMES[ob.kind].toLowerCase() + (beam && ob.h !== null ? ' od ' + fmtMeters(ob.h) : '');
    const big = Math.max(Math.hypot(pts[1]!.x - pts[0]!.x, pts[1]!.y - pts[0]!.y), Math.hypot(pts[2]!.x - pts[1]!.x, pts[2]!.y - pts[1]!.y)) > 60;
    if (on) accentPill(ctx, c.x, c.y - 24, name, t, 12); else if (big) textHalo(ctx, name, c.x, c.y - 8, t.ink, t, false);
  }
}

/** Šikminy: pata (tenká čára), šipka stoupání do místnosti a značka se sklonem a výškou paty. Odhad oranžově. */
function drawRoofPlanes(ctx: CanvasRenderingContext2D, floor: Floor, v: Viewport, o: DrawOpts, t: PlanTheme): void {
  for (const rp of floor.roofPlanes ?? []) {
    const a = toScreen(v, rp.eave.a), b = toScreen(v, rp.eave.b), m = toScreen(v, roofMarker(rp));
    const on = o.selection?.kind === 'roof' && o.selection.id === rp.id;
    const est = rp.pitchDeg.status === 'estimated' || rp.eaveHeight.status === 'estimated';
    const col = on ? t.select : est ? t.dimEstLine : t.dimLine;
    ctx.lineWidth = on ? 2.5 : 1.25; ctx.strokeStyle = col; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    // šipka od středu paty ke značce
    const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(m.x, m.y); ctx.stroke();
    const ang = Math.atan2(m.y - c.y, m.x - c.x);
    ctx.beginPath(); ctx.moveTo(m.x, m.y);
    ctx.lineTo(m.x - 8 * Math.cos(ang - 0.5), m.y - 8 * Math.sin(ang - 0.5)); ctx.moveTo(m.x, m.y);
    ctx.lineTo(m.x - 8 * Math.cos(ang + 0.5), m.y - 8 * Math.sin(ang + 0.5)); ctx.stroke(); ctx.lineCap = 'butt';
    const txt = (est ? '~' : '') + String(Math.round(rp.pitchDeg.value * 10) / 10).replace('.', ',') + '° · h ' + fmtCm(rp.eaveHeight.value);
    const lx = m.x + 26 * Math.cos(ang), ly = m.y + 26 * Math.sin(ang);
    if (on) accentPill(ctx, lx, ly, txt, t, 13);
    else statePill(ctx, lx, ly, txt, t.paper, col, est ? t.dimEst : t.dim, t);
  }
}

function drawExtras(ctx: CanvasRenderingContext2D, floor: Floor, v: Viewport, o: DrawOpts, t: PlanTheme): void {
  const S = (p: Pt) => toScreen(v, p);
  const de = o.dimEdit;
  if (de?.diag) {
    const a = floor.nodes.find((n) => n.id === de.diag!.a), b = floor.nodes.find((n) => n.id === de.diag!.b);
    if (a && b) {
      const p = S(a), q = S(b);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeStyle = t.select; ctx.stroke(); ctx.setLineDash([]);
      const cur = Math.round(Math.hypot(a.x - b.x, a.y - b.y));
      accentPill(ctx, (p.x + q.x) / 2, (p.y + q.y) / 2, de.typed ? de.typed + ' ▏' : fmtCm(cur), t);
      letterDot(ctx, p, 'A', t); letterDot(ctx, q, 'B', t);
    }
  }
  if (de?.thick) {
    const w = floor.walls.find((x) => x.id === de.thick);
    const a = w && floor.nodes.find((n) => n.id === w.a), b = w && floor.nodes.find((n) => n.id === w.b);
    if (w && a && b) {
      const m = S({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      accentPill(ctx, m.x, m.y, 'tloušťka ' + (de.typed ? de.typed + ' ▏' : fmtCm(w.thickness.value)), t);
    }
  }
  // nesoulady z kontroly uzávěru
  for (const is of o.issues ?? []) {
    if (is.kind === 'angle') {
      const n = floor.nodes.find((x) => x.id === is.nodeId);
      if (n) { const s = S(n); statePill(ctx, s.x, s.y - 20, (is.deg!.toFixed(1)).replace('.', ',') + '°', t.errSoft, t.err, t.err, t); }
    } else if (is.kind === 'closure') {
      const ns = floor.nodes.filter((n) => floor.walls.some((w) => is.wallIds?.includes(w.id) && (w.a === n.id || w.b === n.id)));
      if (ns.length) {
        const cx = ns.reduce((s, n) => s + n.x, 0) / ns.length, cy = ns.reduce((s, n) => s + n.y, 0) / ns.length;
        const s = S({ x: cx, y: cy });
        statePill(ctx, s.x, s.y + 34, 'obvod ± ' + fmtCm(is.mm!) + ' cm', t.errSoft, t.err, t.err, t, 1.5);
      }
    } else if (is.kind === 'dim' && is.dimId) {
      const d = floor.dimensions.find((x) => x.id === is.dimId);
      if (d?.kind === 'diagonal') {
        const a = floor.nodes.find((n) => n.id === d.refs[0]), b = floor.nodes.find((n) => n.id === d.refs[1]);
        if (a && b) { const s = S({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); statePill(ctx, s.x, s.y - 18, (is.mm! > 0 ? '+' : '') + fmtCm(is.mm!) + ' cm', t.errSoft, t.err, t.err, t); }
      }
    }
  }
}

/**
 * Náhled, na kterou stranu od kreslené čáry zeď poroste (dokud ještě není uzavřená místnost, která by
 * to určila): pás s tloušťkou zdi a štítek na druhé straně. Stejné pravidlo jako wallSides().
 */
function drawSideBand(ctx: CanvasRenderingContext2D, v: Viewport, p: WallPreview, st: DrawOpts['drawStyle'], t: PlanTheme): void {
  if (!st || p.length < 1) return;
  const dx = (p.b.x - p.a.x) / p.length, dy = (p.b.y - p.a.y) / p.length;
  const nx = -dy, ny = dx; // perp() z core
  const th = st.thickness;
  const left = st.justify === 'center' ? th / 2 : st.justify === 'outer' ? th : 0;
  const right = st.justify === 'center' ? th / 2 : st.justify === 'outer' ? 0 : th;
  const P = (pt: Pt, k: number) => toScreen(v, { x: pt.x + nx * k, y: pt.y + ny * k });
  const q = [P(p.a, left), P(p.b, left), P(p.b, -right), P(p.a, -right)];
  ctx.beginPath(); q.forEach((s, i) => (i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y))); ctx.closePath();
  ctx.globalAlpha = 0.55; ctx.fillStyle = t.wall; ctx.fill(); ctx.globalAlpha = 1;
  if (st.justify === 'center') return;
  const sgn = left > 0 ? -1 : 1;
  const m = toScreen(v, { x: (p.a.x + p.b.x) / 2, y: (p.a.y + p.b.y) / 2 });
  const sa = toScreen(v, p.a), sb = toScreen(v, p.b);
  const len = Math.hypot(sb.x - sa.x, sb.y - sa.y) || 1;
  const px = (-(sb.y - sa.y)) / len, py = (sb.x - sa.x) / len;
  const label = st.justify === 'inner' ? 'místnost uvnitř' : 'venku';
  ctx.font = `600 12px ${t.ui}`; ctx.textAlign = 'center';
  const tw = ctx.measureText(label).width + 14;
  const cx = m.x + px * sgn * 30, cy = m.y + py * sgn * 30;
  ctx.beginPath(); ctx.roundRect(cx - tw / 2, cy - 10, tw, 20, 10);
  ctx.fillStyle = t.paper; ctx.fill(); ctx.strokeStyle = t.dimMuted; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = t.roomText; ctx.fillText(label, cx, cy + 4);
}
