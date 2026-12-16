// Podkroví (PODKROVI.md §8): světlá výška, vrstevnice, plochy pásem, horní hrana zdi, výpočet sklonu.
// Vše se dopočítává z `floor.roofPlanes` a nikdy se neukládá. Bez rovin platí jen rovný strop.
import { DEFAULT_HEIGHT_CONTOURS, type Dormer, type Floor, type Obstacle, type RoofMeasure, type RoofOpening, type RoofPlane, type Wall } from '../model/types';
import { detectRooms } from './rooms';
import { computeWallGeometry } from './walls';
import { distToSegment, dot, norm, perp, pointInPolygon, segmentIntersection, signedArea, sub, type Pt } from './vec';

const EPS = 1e-6;
const rad = (deg: number) => (deg * Math.PI) / 180;
const tanOf = (p: RoofPlane) => Math.tan(rad(p.pitchDeg.value));

/** Jednotkový vektor, kterým rovina od paty stoupá (kolmo na patu, na stranu `direction`). */
export function riseDir(p: RoofPlane): Pt {
  const u = norm(sub(p.eave.b, p.eave.a));
  const n = perp(u);
  return { x: n.x * p.direction, y: n.y * p.direction };
}

/** Kolmá vzdálenost bodu od paty ve směru stoupání (záporná = před patou). */
export function distFromEave(p: RoofPlane, x: Pt): number {
  return dot(riseDir(p), sub(x, p.eave.a));
}

/** Výška roviny nad bodem; null, pokud rovina nad bodem neleží (před patou nebo mimo `boundary`). */
export function planeHeightAt(p: RoofPlane, x: Pt): number | null {
  const s = distFromEave(p, x);
  if (s < -EPS) return null;
  if (p.boundary && !pointInPolygon(x, p.boundary)) return null;
  return p.eaveHeight.value + tanOf(p) * Math.max(s, 0);
}

/** Je v bodě rovný strop? (volitelně jen v `ceilingArea`, vypnutelný přes `noFlatCeiling`) */
function flatCeilingAt(floor: Floor, x: Pt): boolean {
  if (floor.noFlatCeiling) return false;
  return !floor.ceilingArea || pointInPolygon(x, floor.ceilingArea);
}

/**
 * Světlá výška v bodě = minimum z rovného stropu a všech rovin nad bodem.
 * Když nad bodem není nic (přiznané podkroví bez roviny), vrací Infinity.
 */
export function heightAt(floor: Floor, x: Pt): number {
  let h = flatCeilingAt(floor, x) ? floor.ceilingHeight : Infinity;
  // uvnitř vikýře se roviny nepočítají, platí jeho vlastní strop
  const dm = dormerAt(floor, x);
  if (dm) return Math.min(h, dm.ceilingHeight);
  for (const p of floor.roofPlanes ?? []) {
    const ph = planeHeightAt(p, x);
    if (ph !== null && ph < h) h = ph;
  }
  return h;
}

// ───────────────────────── vikýře, střešní okna, překážky ─────────────────────────

const planeOf = (floor: Floor, id: string) => (floor.roofPlanes ?? []).find((p) => p.id === id);

/** Bod v souřadnicích patra z (podél paty od a, kolmo od paty) pro danou rovinu. */
function planePoint(p: RoofPlane, along: number, s: number): Pt {
  const u = norm(sub(p.eave.b, p.eave.a)), nu = riseDir(p);
  return { x: p.eave.a.x + u.x * along + nu.x * s, y: p.eave.a.y + u.y * along + nu.y * s };
}

/** Obdélník vikýře v půdorysu (4 rohy); null, pokud chybí jeho rovina. */
export function dormerPoly(floor: Floor, d: Dormer): Pt[] | null {
  const p = planeOf(floor, d.plane);
  if (!p) return null;
  const o = d.offset.value, w = d.width.value, s0 = d.setback, s1 = d.setback + d.depth;
  return [planePoint(p, o, s0), planePoint(p, o + w, s0), planePoint(p, o + w, s1), planePoint(p, o, s1)];
}

function dormerAt(floor: Floor, x: Pt): Dormer | null {
  for (const d of floor.dormers ?? []) {
    const poly = dormerPoly(floor, d);
    if (poly && pointInPolygon(x, poly)) return d;
  }
  return null;
}

export interface RoofWindowGeom {
  /** průmět do půdorysu (4 rohy: spodní hrana vlevo, vpravo, horní vpravo, vlevo) */
  poly: Pt[];
  /** výška spodní a horní hrany od podlahy, mm */
  sill: number; top: number;
}

/**
 * Střešní okno v půdorysu: spodní hrana je ve výšce `sillHeight`, což na rovině vychází na vzdálenost
 * (sill − eaveHeight)/tan od paty; délka po šikmině se do půdorysu promítne krát cos(sklon).
 */
export function roofWindowGeom(floor: Floor, r: RoofOpening): RoofWindowGeom | null {
  const p = planeOf(floor, r.plane);
  if (!p) return null;
  const tn = tanOf(p), a = rad(p.pitchDeg.value);
  const s0 = tn > 1e-9 ? Math.max(0, (r.sillHeight.value - p.eaveHeight.value) / tn) : 0;
  const s1 = s0 + r.lengthOnSlope.value * Math.cos(a);
  const o = r.offset.value, w = r.width.value;
  const sill = p.eaveHeight.value + tn * s0;
  return { poly: [planePoint(p, o, s0), planePoint(p, o + w, s0), planePoint(p, o + w, s1), planePoint(p, o, s1)], sill: Math.round(sill), top: Math.round(sill + r.lengthOnSlope.value * Math.sin(a)) };
}

/** Obdélník překážky v půdorysu (4 rohy). */
export function obstaclePoly(o: Obstacle): Pt[] {
  const c = Math.cos(rad(o.rotation)), s = Math.sin(rad(o.rotation));
  return [[-o.w / 2, -o.d / 2], [o.w / 2, -o.d / 2], [o.w / 2, o.d / 2], [-o.w / 2, o.d / 2]].map(([x, y]) => ({ x: o.x + x! * c - y! * s, y: o.y + x! * s + y! * c }));
}

/** Rovina, která v bodě určuje výšku (nejnižší z těch nad bodem); pro umístění okna nebo vikýře. */
export function planeAtPoint(floor: Floor, x: Pt): RoofPlane | null {
  let best: { p: RoofPlane; h: number } | null = null;
  for (const p of floor.roofPlanes ?? []) {
    const h = planeHeightAt(p, x);
    if (h !== null && (!best || h < best.h)) best = { p, h };
  }
  return best?.p ?? null;
}

/** Poloha bodu vůči rovině: (podél paty od a, kolmo od paty). */
export function planeCoords(p: RoofPlane, x: Pt): { along: number; s: number } {
  const u = norm(sub(p.eave.b, p.eave.a));
  return { along: dot(u, sub(x, p.eave.a)), s: distFromEave(p, x) };
}

// ───────────────────────── body zlomu podél úsečky ─────────────────────────

/** Řešení α + β·t = target, t∈(0,1). */
function solveLinear(alpha: number, beta: number, target: number, out: number[]): void {
  if (Math.abs(beta) < 1e-12) return;
  const t = (target - alpha) / beta;
  if (t > 1e-9 && t < 1 - 1e-9) out.push(t);
}

/** Parametry t∈(0,1) úsečky A→B, kde se může změnit sklon nebo výška (hranice, paty, průsečíky rovin). */
function breakpoints(floor: Floor, A: Pt, B: Pt, extra: Pt[][] = []): number[] {
  const ts: number[] = [];
  const planes = floor.roofPlanes ?? [];
  const polys = [...extra, ...(floor.ceilingArea ? [floor.ceilingArea] : []), ...planes.flatMap((p) => (p.boundary ? [p.boundary] : [])), ...dormerPolys(floor)];
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const hit = segmentIntersection(A, B, poly[i]!, poly[(i + 1) % poly.length]!);
      if (hit) ts.push(hit.t);
    }
  }
  // výška roviny podél úsečky: h(t) = e + tan·s(t), s(t) lineární
  const lin = planes.map((p) => {
    const s0 = distFromEave(p, A), s1 = distFromEave(p, B);
    return { s0, ds: s1 - s0, tn: tanOf(p), e: p.eaveHeight.value };
  });
  for (const l of lin) {
    solveLinear(l.s0, l.ds, 0, ts);
    if (!floor.noFlatCeiling && l.tn > 1e-9) solveLinear(l.e + l.tn * l.s0, l.tn * l.ds, floor.ceilingHeight, ts);
  }
  for (let i = 0; i < lin.length; i++) {
    for (let j = i + 1; j < lin.length; j++) {
      const p = lin[i]!, q = lin[j]!;
      solveLinear(p.e + p.tn * p.s0 - (q.e + q.tn * q.s0), p.tn * p.ds - q.tn * q.ds, 0, ts);
    }
  }
  ts.sort((a, b) => a - b);
  return ts.filter((t, i) => i === 0 || t - ts[i - 1]! > 1e-9);
}

function dormerPolys(floor: Floor): Pt[][] {
  return (floor.dormers ?? []).flatMap((d) => { const q = dormerPoly(floor, d); return q ? [q] : []; });
}

const lerp = (A: Pt, B: Pt, t: number): Pt => ({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t });

// ───────────────────────── vrstevnice ─────────────────────────

export interface ContourSegment { a: Pt; b: Pt; plane: string }

/**
 * Vrstevnice h = k uvnitř polygonu `clip` (obvykle místnost): pro každou rovinu přímka rovnoběžná s patou
 * ve vzdálenosti (k − eaveHeight)/tan, ponechaná jen tam, kde je opravdu výsledná světlá výška k
 * (nepřebije ji jiná rovina ani rovný strop) a kde rovina platí.
 */
export function contourSegments(floor: Floor, k: number, clip: Pt[]): ContourSegment[] {
  const out: ContourSegment[] = [];
  for (const p of floor.roofPlanes ?? []) {
    const tn = tanOf(p);
    const sk = tn > 1e-9 ? (k - p.eaveHeight.value) / tn : NaN;
    if (!(sk > 0)) continue;
    const u = norm(sub(p.eave.b, p.eave.a)), nu = riseDir(p);
    const ts = clip.map((q) => dot(u, sub(q, p.eave.a)));
    const lo = Math.min(...ts) - 1, hi = Math.max(...ts) + 1;
    const base = { x: p.eave.a.x + nu.x * sk, y: p.eave.a.y + nu.y * sk };
    const A = { x: base.x + u.x * lo, y: base.y + u.y * lo }, B = { x: base.x + u.x * hi, y: base.y + u.y * hi };
    const cuts = [0, ...breakpoints(floor, A, B, [clip]), 1];
    let prev: ContourSegment | null = null;
    for (let i = 0; i + 1 < cuts.length; i++) {
      const mid = lerp(A, B, (cuts[i]! + cuts[i + 1]!) / 2);
      const ph = planeHeightAt(p, mid);
      const ok = ph !== null && Math.abs(ph - k) < 0.5 && Math.abs(heightAt(floor, mid) - k) < 0.5 && pointInPolygon(mid, clip);
      if (!ok) { prev = null; continue; }
      const b = lerp(A, B, cuts[i + 1]!);
      if (prev) prev.b = b;
      else { prev = { a: lerp(A, B, cuts[i]!), b, plane: p.id }; out.push(prev); }
    }
  }
  return out;
}

// ───────────────────────── plochy pásem ─────────────────────────

/** Polorovina n·x ≤ c. */
interface Half { n: Pt; c: number }

const clipHalf = (poly: Pt[], h: Half): Pt[] => {
  const res: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    const da = dot(h.n, a) - h.c, db = dot(h.n, b) - h.c;
    if (da <= 0) res.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) res.push(lerp(a, b, da / (da - db)));
  }
  return res;
};
const flip = (h: Half): Half => ({ n: { x: -h.n.x, y: -h.n.y }, c: -h.c });

/** Konvexní polygon jako seznam polorovin. (Nekonvexní `boundary` / `ceilingArea` se pro plochy nepodporují.) */
function polyHalves(poly: Pt[]): Half[] {
  const sa = signedArea(poly);
  return poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    const d = sub(b, a);
    const n = sa > 0 ? { x: d.y, y: -d.x } : { x: -d.y, y: d.x };
    return { n, c: dot(n, a) };
  });
}

/** Co z `poly` leží mimo konvexní oblast (průnik polorovin). Prázdný seznam polorovin = celá rovina. */
function subtract(poly: Pt[], region: Half[]): Pt[][] {
  const out: Pt[][] = [];
  let rest = poly;
  for (const h of region) {
    out.push(clipHalf(rest, flip(h)));
    rest = clipHalf(rest, h);
  }
  return out;
}

const areaOf = (poly: Pt[]) => (poly.length < 3 ? 0 : Math.abs(signedArea(poly)));

/** Konvexní oblast bez konvexních děr (díry = vikýře, kde rovina neplatí). */
interface Reg { halves: Half[]; holes: Half[][] }

/** Oblasti, kde je světlá výška menší než k; jejich sjednocení = {heightAt < k}. */
function lowRegions(floor: Floor, k: number): Reg[] {
  const regs: Reg[] = [];
  const holes = dormerPolys(floor).map(polyHalves);
  if (!floor.noFlatCeiling && floor.ceilingHeight < k) regs.push({ halves: floor.ceilingArea ? polyHalves(floor.ceilingArea) : [], holes: [] });
  for (const d of floor.dormers ?? []) {
    const q = dormerPoly(floor, d);
    if (q && d.ceilingHeight < k) regs.push({ halves: polyHalves(q), holes: [] });
  }
  for (const p of floor.roofPlanes ?? []) {
    const nu = riseDir(p), tn = tanOf(p), e = p.eaveHeight.value;
    const halves: Half[] = [{ n: { x: -nu.x, y: -nu.y }, c: -dot(nu, p.eave.a) }];
    if (tn > 1e-9) {
      const sk = (k - e) / tn;
      if (sk <= 0) continue;
      halves.push({ n: nu, c: dot(nu, p.eave.a) + sk });
    } else if (e >= k) continue;
    if (p.boundary) halves.push(...polyHalves(p.boundary));
    regs.push({ halves, holes });
  }
  return regs;
}

/** Části polygonu `room`, kde je světlá výška menší než k (navzájem se nepřekrývají). */
export function belowPieces(floor: Floor, room: Pt[], k: number): Pt[][] {
  const regs = lowRegions(floor, k);
  const out: Pt[][] = [];
  /** část kusu mimo oblast (oblast = konvexní bez děr) */
  const minus = (pc: Pt[], r: Reg): Pt[][] => [
    ...subtract(pc, r.halves),
    ...r.holes.map((hole) => [...r.halves, ...hole].reduce((poly, h) => clipHalf(poly, h), pc)),
  ];
  regs.forEach((reg, i) => {
    let pieces: Pt[][] = [reg.halves.reduce((poly, h) => clipHalf(poly, h), room)];
    for (const hole of reg.holes) pieces = pieces.flatMap((pc) => (pc.length < 3 ? [] : subtract(pc, hole)));
    for (let j = 0; j < i; j++) pieces = pieces.flatMap((pc) => (pc.length < 3 ? [] : minus(pc, regs[j]!)));
    out.push(...pieces.filter((pc) => pc.length >= 3 && areaOf(pc) > 1));
  });
  return out;
}

/** Plocha (m²) části polygonu `room`, kde je světlá výška menší než k. */
export function areaBelow(floor: Floor, room: Pt[], k: number): number {
  return belowPieces(floor, room, k).reduce((s, pc) => s + areaOf(pc), 0) / 1e6;
}

export interface Band { from: number; to: number; area: number }
export interface BandAreas { total: number; bands: Band[] }

/** Plocha místnosti po pásmech výšky (m²). Pásma: [0,h1), [h1,h2), …, [hn,∞). */
export function areaByBand(floor: Floor, room: Pt[], contours: number[] = floor.heightContours ?? DEFAULT_HEIGHT_CONTOURS): BandAreas {
  const ks = [...contours].sort((a, b) => a - b);
  const total = areaOf(room) / 1e6;
  const below = ks.map((k) => Math.min(areaBelow(floor, room, k), total));
  const bands: Band[] = [];
  let prev = 0, from = 0;
  ks.forEach((k, i) => { bands.push({ from, to: k, area: below[i]! - prev }); prev = below[i]!; from = k; });
  bands.push({ from, to: Infinity, area: total - prev });
  return { total, bands };
}

// ───────────────────────── horní hrana zdi ─────────────────────────

export interface WallTopPoint { /** mm od uzlu a */ d: number; /** světlá výška v mm */ h: number }

/**
 * Horní hrana zdi jako lomená čára: světlá výška podél osy zdi, body v místech zlomu.
 * Je-li zadaná `wall.height`, je horní mez. Kde nad zdí nic není (přiznané podkroví bez roviny), platí
 * `wall.height` nebo `ceilingHeight`.
 */
export function wallTopProfile(floor: Floor, wall: Wall): WallTopPoint[] {
  const na = floor.nodes.find((n) => n.id === wall.a), nb = floor.nodes.find((n) => n.id === wall.b);
  if (!na || !nb) return [];
  const A: Pt = na, B: Pt = nb;
  const L = Math.hypot(B.x - A.x, B.y - A.y);
  if (L === 0) return [];
  const fallback = wall.height ?? floor.ceilingHeight;
  const hAt = (t: number) => {
    const h = heightAt(floor, lerp(A, B, t));
    const v = Number.isFinite(h) ? h : fallback;
    return wall.height != null ? Math.min(v, wall.height) : v;
  };
  const e = 0.25 / L; // čtvrt milimetru: rozliší výšku před a za skokem (nespojitost na hranici roviny)
  const pts: WallTopPoint[] = [{ d: 0, h: hAt(0) }];
  for (const t of breakpoints(floor, A, B)) {
    const l = hAt(t - e), r = hAt(t + e);
    if (Math.abs(l - r) > 0.5) pts.push({ d: t * L, h: l }, { d: t * L, h: r });
    else pts.push({ d: t * L, h: hAt(t) });
  }
  pts.push({ d: L, h: hAt(1) });
  // vyhodit body ležící na přímce mezi sousedy
  const res: WallTopPoint[] = [];
  for (const p of pts) {
    while (res.length >= 2) {
      const a = res[res.length - 2]!, b = res[res.length - 1]!;
      const cr = (b.d - a.d) * (p.h - a.h) - (b.h - a.h) * (p.d - a.d);
      if (b.d > a.d && p.d > b.d && Math.abs(cr) < 0.5 * (p.d - a.d)) res.pop(); else break;
    }
    res.push(p);
  }
  return res.map((p) => ({ d: Math.round(p.d), h: Math.round(p.h) }));
}

// ───────────────────────── sklon z měření ─────────────────────────

export interface MeasureResult { pitchDeg: number; /** jen u `twoHeights`: výška paty vyplývající ze dvou výšek */ eaveHeight?: number }
const r2 = (x: number) => Math.round(x * 100) / 100;
const deg = (r: number) => (r * 180) / Math.PI;

/** Sklon (a případně výška paty) ze zadaných hodnot; null, pokud hodnoty nedávají smysl. */
export function pitchFromMeasure(eaveHeight: number, m: RoofMeasure): MeasureResult | null {
  if (m.method === 'ceilingRun') {
    const { ceiling, run } = m.values;
    if (!(run > 0) || !(ceiling > eaveHeight)) return null;
    return { pitchDeg: r2(deg(Math.atan2(ceiling - eaveHeight, run))) };
  }
  if (m.method === 'slopeLength') {
    const { slopeLength, ceiling } = m.values;
    const dz = ceiling - eaveHeight;
    if (!(slopeLength > 0) || !(dz > 0) || dz > slopeLength) return null;
    return { pitchDeg: r2(deg(Math.asin(dz / slopeLength))) };
  }
  const { h1, d1, h2, d2 } = m.values;
  if (d1 === d2) return null;
  const tn = (h2 - h1) / (d2 - d1);
  if (!(tn > 0)) return null;
  return { pitchDeg: r2(deg(Math.atan(tn))), eaveHeight: Math.round(h1 - tn * d1) };
}

/**
 * Nesoulad mezi uloženou rovinou (výška paty, sklon) a zadaným měřením, v mm (největší odchylka výšky
 * v měřeném místě). null = rovina nemá měření. Jako u úhlopříček: ukáže, kde se čísla nesejdou.
 */
export function measureMismatch(p: RoofPlane): number | null {
  const m = p.measure;
  if (!m) return null;
  const e = p.eaveHeight.value, tn = tanOf(p), sn = Math.sin(rad(p.pitchDeg.value));
  let diff: number;
  if (m.method === 'ceilingRun') diff = Math.abs(e + tn * m.values.run - m.values.ceiling);
  else if (m.method === 'slopeLength') diff = Math.abs(e + sn * m.values.slopeLength - m.values.ceiling);
  else diff = Math.max(Math.abs(e + tn * m.values.d1 - m.values.h1), Math.abs(e + tn * m.values.d2 - m.values.h2));
  return Math.round(diff);
}

// ───────────────────────── zadání šikminy ─────────────────────────

/** Výchozí hodnoty nové šikminy (PODKROVI.md §3): nadezdívka 1000 mm, sklon 40°, obojí odhad. */
export const ROOF_DEFAULTS = { eaveHeight: 1000, pitchDeg: 40 };

/**
 * Nová střešní rovina podél zdi: pata leží na líci zdi na straně místnosti, rovina stoupá do místnosti.
 * Strana se pozná podle toho, na které straně zdi je místnost (jinak vpravo od směru zdi).
 */
export function roofFromWall(floor: Floor, wallId: string): Omit<RoofPlane, 'id'> | null {
  const w = floor.walls.find((x) => x.id === wallId);
  const na = w && floor.nodes.find((n) => n.id === w.a), nb = w && floor.nodes.find((n) => n.id === w.b);
  if (!w || !na || !nb) return null;
  const u = norm(sub(nb, na));
  if (u.x === 0 && u.y === 0) return null;
  const n = perp(u);
  const mid = { x: (na.x + nb.x) / 2, y: (na.y + nb.y) / 2 };
  const d = w.thickness.value / 2 + 150;
  const rooms = detectRooms(floor);
  const inRoom = (p: Pt) => rooms.some((r) => pointInPolygon(p, r.polygon));
  const direction: 1 | -1 = !inRoom({ x: mid.x + n.x * d, y: mid.y + n.y * d }) && inRoom({ x: mid.x - n.x * d, y: mid.y - n.y * d }) ? -1 : 1;
  const nu = { x: n.x * direction, y: n.y * direction };
  const poly = computeWallGeometry(floor).polygons.get(wallId);
  const shift = poly ? Math.max(0, ...poly.map((q) => dot(nu, sub(q, na)))) : 0;
  const mv = (p: Pt) => ({ x: Math.round(p.x + nu.x * shift), y: Math.round(p.y + nu.y * shift) });
  return {
    eave: { a: mv(na), b: mv(nb) },
    eaveHeight: { value: ROOF_DEFAULTS.eaveHeight, status: 'estimated' },
    pitchDeg: { value: ROOF_DEFAULTS.pitchDeg, status: 'estimated' },
    direction, boundary: null, measure: null,
  };
}

/** Značka roviny v půdorysu (klepnutím se rovina vybere): kousek od středu paty směrem do místnosti. */
export function roofMarker(p: RoofPlane): Pt {
  const nu = riseDir(p);
  return { x: (p.eave.a.x + p.eave.b.x) / 2 + nu.x * 350, y: (p.eave.a.y + p.eave.b.y) / 2 + nu.y * 350 };
}

/** Rovina, jejíž značka leží v dosahu `tol` od bodu. */
export function hitRoof(floor: Floor, at: Pt, tol: number): string | null {
  let best: { id: string; d: number } | null = null;
  for (const p of floor.roofPlanes ?? []) {
    const m = roofMarker(p), d = Math.hypot(m.x - at.x, m.y - at.y);
    if (d <= tol * 1.4 && (!best || d < best.d)) best = { id: p.id, d };
  }
  return best?.id ?? null;
}

// ───────────────────────── hřeben ─────────────────────────

export interface RidgeSegment { a: Pt; b: Pt; /** světlá výška na hřebeni, mm */ h: number }

/**
 * Hřeben (a nároží / úžlabí): přímka, kde se dvě roviny potkají ve stejné výšce, a to jen tam, kde je ta výška
 * opravdu světlá výška (nepřebije ji rovný strop ani jiná rovina) a kde obě roviny platí.
 */
export function ridgeSegments(floor: Floor, clip: Pt[]): RidgeSegment[] {
  const out: RidgeSegment[] = [];
  const planes = floor.roofPlanes ?? [];
  const c = clip.reduce((q, r) => ({ x: q.x + r.x / clip.length, y: q.y + r.y / clip.length }), { x: 0, y: 0 });
  for (let i = 0; i < planes.length; i++) {
    for (let j = i + 1; j < planes.length; j++) {
      const p = planes[i]!, q = planes[j]!;
      const ni = riseDir(p), nj = riseDir(q), ti = tanOf(p), tj = tanOf(q);
      const grad = { x: ti * ni.x - tj * nj.x, y: ti * ni.y - tj * nj.y };
      const gl = Math.hypot(grad.x, grad.y);
      if (gl < 1e-9) continue;
      const hi = (x: Pt) => p.eaveHeight.value + ti * distFromEave(p, x), hj = (x: Pt) => q.eaveHeight.value + tj * distFromEave(q, x);
      const g0 = hi(c) - hj(c);
      const base = { x: c.x - (g0 * grad.x) / (gl * gl), y: c.y - (g0 * grad.y) / (gl * gl) };
      const d = { x: -grad.y / gl, y: grad.x / gl };
      const ts = clip.map((r) => dot(d, sub(r, base)));
      const lo = Math.min(...ts) - 1, hi2 = Math.max(...ts) + 1;
      const A = { x: base.x + d.x * lo, y: base.y + d.y * lo }, B = { x: base.x + d.x * hi2, y: base.y + d.y * hi2 };
      const cuts = [0, ...breakpoints(floor, A, B, [clip]), 1];
      let prev: RidgeSegment | null = null;
      for (let k = 0; k + 1 < cuts.length; k++) {
        const mid = lerp(A, B, (cuts[k]! + cuts[k + 1]!) / 2);
        const a = planeHeightAt(p, mid), b = planeHeightAt(q, mid);
        const ok = a !== null && b !== null && Math.abs(a - b) < 0.5 && Math.abs(heightAt(floor, mid) - a) < 0.5 && pointInPolygon(mid, clip);
        if (!ok) { prev = null; continue; }
        const end = lerp(A, B, cuts[k + 1]!);
        if (prev) prev.b = end;
        else { prev = { a: lerp(A, B, cuts[k]!), b: end, h: Math.round(a!) }; out.push(prev); }
      }
    }
  }
  return out;
}

// ───────────────────────── výběr klepnutím ─────────────────────────

export type AtticHit = { kind: 'roofOpening' | 'dormer' | 'obstacle'; id: string };

/** Co z podkroví leží pod bodem: překážka a střešní okno uvnitř, vikýř u svého obrysu (jinak by zakryl místnost). */
export function hitAttic(floor: Floor, at: Pt, tol: number): AtticHit | null {
  for (const o of floor.obstacles ?? []) {
    const q = obstaclePoly(o);
    if (pointInPolygon(at, q) || edgeDist(at, q) <= tol * 0.6) return { kind: 'obstacle', id: o.id };
  }
  for (const r of floor.roofOpenings ?? []) {
    const g = roofWindowGeom(floor, r);
    if (g && (pointInPolygon(at, g.poly) || edgeDist(at, g.poly) <= tol * 0.6)) return { kind: 'roofOpening', id: r.id };
  }
  for (const d of floor.dormers ?? []) {
    const q = dormerPoly(floor, d);
    if (q && edgeDist(at, q) <= tol * 0.8) return { kind: 'dormer', id: d.id };
  }
  return null;
}

function edgeDist(at: Pt, poly: Pt[]): number {
  let d = Infinity;
  for (let i = 0; i < poly.length; i++) d = Math.min(d, distToSegment(at, poly[i]!, poly[(i + 1) % poly.length]!).d);
  return d;
}
