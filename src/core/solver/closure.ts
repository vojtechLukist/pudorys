import { measureMismatch } from '../geometry/roof';
import { computeWallGeometry } from '../geometry/walls';
import { dimensionActual } from '../model/commands';
import type { Floor } from '../model/types';
import { fmtCm } from '../units';

export interface ClosureIssue {
  id: string;
  kind: 'dim' | 'angle' | 'closure' | 'roof';
  message: string;
  /** odchylka v mm (kóta) */
  mm?: number;
  /** úhel ve stupních (roh) */
  deg?: number;
  dimId?: string;
  nodeId?: string;
  wallId?: string;
  /** šikmina, jejíž měření nesedí */
  roofId?: string;
  /** zdi smyčky (u uzávěru) */
  wallIds?: string[];
  /** návrh, jak nesoulad rozpustit: nové hodnoty kót */
  fix?: { dimId: string; value: number }[];
}

const DIM_TOL_MM = 2;     // zaokrouhlení souřadnic na mm dává do ~1,4 mm samo
const ROOF_TOL_MM = 5;
const ANGLE_TOL_DEG = 0.25;
const fmt = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
const signed = (v: number) => (v > 0 ? '+' : '') + v;

/**
 * Kontrola uzávěru: co z naměřeného se ve výkresu nepodařilo dodržet.
 *  - kóta (zeď, úhlopříčka), jejíž skutečná délka se liší od naměřené o víc než ~2 mm,
 *  - roh blízký pravému úhlu, který pravý úhel nemá (např. 89,6°).
 */
export function checkClosure(floor: Floor): ClosureIssue[] {
  const out: ClosureIssue[] = [];
  for (const d of floor.dimensions) {
    if (d.status !== 'measured' || (d.kind !== 'wallLength' && d.kind !== 'diagonal')) continue;
    const actual = dimensionActual(floor, d);
    if (actual === null) continue;
    const diff = actual - d.value;
    if (Math.abs(diff) <= DIM_TOL_MM) continue;
    const what = d.kind === 'wallLength' ? `Zeď ${d.refs[0]}` : `Úhlopříčka ${d.refs[0]}–${d.refs[1]}`;
    out.push({
      id: 'dim:' + d.id, kind: 'dim', dimId: d.id, mm: diff, wallId: d.kind === 'wallLength' ? d.refs[0] : undefined,
      fix: [{ dimId: d.id, value: actual }],
      message: `${what}: naměřeno ${fmtCm(d.value)}, ve výkresu vychází ${fmtCm(actual)} (${signed(diff / 10)} cm)`,
    });
  }
  for (const p of floor.roofPlanes ?? []) {
    const mm = measureMismatch(p);
    if (mm !== null && mm > ROOF_TOL_MM) out.push({ id: 'roof:' + p.id, kind: 'roof', roofId: p.id, mm, message: `Šikmina ${p.id}: měření a sklon se liší o ${mm} mm` });
  }
  const g = computeWallGeometry(floor);
  out.push(...loopClosureIssues(floor, g));
  // úhly v rozích místností
  const pos = new Map(floor.nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  for (const face of g.topo.faces) {
    if (!face.bounded) continue;
    const hs = face.halfEdges;
    for (let i = 0; i < hs.length; i++) {
      const prev = hs[(i - 1 + hs.length) % hs.length]!, next = hs[i]!;
      const c = pos.get(next.from), p = pos.get(prev.from), n = pos.get(next.to);
      if (!c || !p || !n || seen.has(c.id)) continue;
      const back = Math.atan2(p.y - c.y, p.x - c.x), fwd = Math.atan2(n.y - c.y, n.x - c.x);
      let ang = ((back - fwd) * 180) / Math.PI;
      ang = ((ang % 360) + 360) % 360;
      const dev = ang - 90;
      if (Math.abs(dev) > ANGLE_TOL_DEG && Math.abs(dev) < 10) {
        seen.add(c.id);
        out.push({ id: 'angle:' + c.id, kind: 'angle', nodeId: c.id, deg: ang, message: `Roh ${c.id}: ${fmt(ang)}° místo 90°` });
      }
    }
  }
  return out;
}

/**
 * Uzávěr smyčky: když jsou naměřené všechny zdi místnosti a jejich směry jsou 0/45/90/…°, musí se součet
 * vektorů (délka · směr) rovnat nule. Jinak „obvod nesedí o X mm“. Návrh opravy rozpustí chybu
 * po obvodu úměrně délkám zdí (Bowditchovo pravidlo).
 */
function loopClosureIssues(floor: Floor, g: ReturnType<typeof computeWallGeometry>): ClosureIssue[] {
  const out: ClosureIssue[] = [];
  const pos = new Map(floor.nodes.map((n) => [n.id, n]));
  for (const face of g.topo.faces) {
    if (!face.bounded) continue;
    const hs = face.halfEdges;
    if (new Set(hs.map((h) => h.wall)).size !== hs.length) continue; // zeď procházená dvakrát (výběžek)
    const legs: { wall: string; dimId: string; l: number; dx: number; dy: number }[] = [];
    let ok = true;
    for (const h of hs) {
      const d = floor.dimensions.find((x) => x.kind === 'wallLength' && x.refs[0] === h.wall && x.status === 'measured');
      const a = pos.get(h.from), b = pos.get(h.to);
      if (!d || !a || !b) { ok = false; break; }
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const snapped = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
      if (Math.abs(ang - snapped) > (5 * Math.PI) / 180) { ok = false; break; }
      legs.push({ wall: h.wall, dimId: d.id, l: d.value, dx: Math.round(Math.cos(snapped) * 1e6) / 1e6, dy: Math.round(Math.sin(snapped) * 1e6) / 1e6 });
    }
    if (!ok || legs.length < 3) continue;
    const ex = legs.reduce((s, q) => s + q.l * q.dx, 0), ey = legs.reduce((s, q) => s + q.l * q.dy, 0);
    const err = Math.hypot(ex, ey);
    if (err <= DIM_TOL_MM) continue;
    const wx = legs.reduce((s, q) => s + Math.abs(q.l * q.dx), 0) || 1, wy = legs.reduce((s, q) => s + Math.abs(q.l * q.dy), 0) || 1;
    const fix = legs.map((q) => {
      const vx = q.l * q.dx - (ex * Math.abs(q.l * q.dx)) / wx;
      const vy = q.l * q.dy - (ey * Math.abs(q.l * q.dy)) / wy;
      return { dimId: q.dimId, value: Math.round(Math.hypot(vx, vy)) };
    });
    const ids = legs.map((q) => q.wall);
    out.push({
      id: 'closure:' + ids.join('+'), kind: 'closure', mm: Math.round(err), wallIds: ids, fix,
      message: `Obvod nesedí o ${fmtCm(err)} cm (zdi ${ids.join(', ')})`,
    });
  }
  return out;
}
