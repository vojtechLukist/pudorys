export interface Pt { x: number; y: number }

export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Pt, b: Pt): number => a.x * b.x + a.y * b.y;
export const cross = (a: Pt, b: Pt): number => a.x * b.y - a.y * b.x;
export const len = (a: Pt): number => Math.hypot(a.x, a.y);
export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
export const norm = (a: Pt): Pt => { const l = len(a); return l === 0 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l }; };
/** Levá normála v souřadnicích s osou y dolů se nemění matematicky: (x,y) → (-y,x). */
export const perp = (a: Pt): Pt => ({ x: -a.y, y: a.x });
export const roundMm = (p: Pt): Pt => ({ x: Math.round(p.x), y: Math.round(p.y) });

/** Průsečík přímek p+t·d a q+s·e; null pro rovnoběžné. */
export function intersectLines(p: Pt, d: Pt, q: Pt, e: Pt): Pt | null {
  const den = cross(d, e);
  if (Math.abs(den) < 1e-9 * (len(d) * len(e) || 1)) return null;
  const t = cross(sub(q, p), e) / den;
  return add(p, mul(d, t));
}

/** Podepsaná plocha (shoelace). Kladná = proti směru hodin v matematických souřadnicích. */
export function signedArea(poly: Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

export function perimeter(poly: Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) s += dist(poly[i]!, poly[(i + 1) % poly.length]!);
  return s;
}

export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Vzdálenost bodu od úsečky + parametr t∈[0,1] nejbližšího bodu. */
export function distToSegment(p: Pt, a: Pt, b: Pt): { d: number; t: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2));
  return { d: dist(p, add(a, mul(ab, t))), t };
}

/** Průsečík dvou úseček (včetně t, s); null pokud se neprotínají. */
export function segmentIntersection(a: Pt, b: Pt, c: Pt, d: Pt): { p: Pt; t: number; s: number } | null {
  const r = sub(b, a), q = sub(d, c);
  const den = cross(r, q);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross(sub(c, a), q) / den;
  const s = cross(sub(c, a), r) / den;
  if (t < 0 || t > 1 || s < 0 || s > 1) return null;
  return { p: add(a, mul(r, t)), t, s };
}

export function centroid(poly: Pt[]): Pt {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!, q = poly[(i + 1) % poly.length]!;
    const f = p.x * q.y - q.x * p.y;
    a += f; cx += (p.x + q.x) * f; cy += (p.y + q.y) * f;
  }
  return a === 0 ? poly[0]! : { x: cx / (3 * a), y: cy / (3 * a) };
}
