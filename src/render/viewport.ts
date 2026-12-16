import type { Pt } from '../core/geometry/vec';

/** screen = world · scale + offset. scale = px na 1 mm. */
export interface Viewport { scale: number; ox: number; oy: number }

export const MIN_SCALE = 0.02;
export const MAX_SCALE = 3;

export const toScreen = (v: Viewport, p: Pt): Pt => ({ x: p.x * v.scale + v.ox, y: p.y * v.scale + v.oy });
export const toWorld = (v: Viewport, p: Pt): Pt => ({ x: (p.x - v.ox) / v.scale, y: (p.y - v.oy) / v.scale });

const clamp = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

export function pan(v: Viewport, dx: number, dy: number): Viewport {
  return { ...v, ox: v.ox + dx, oy: v.oy + dy };
}

/** Zoom kolem bodu na obrazovce; bod pod prstem zůstane na místě. */
export function zoomAt(v: Viewport, at: Pt, factor: number): Viewport {
  const scale = clamp(v.scale * factor);
  const w = toWorld(v, at);
  return { scale, ox: at.x - w.x * scale, oy: at.y - w.y * scale };
}

/** Gesto dvou prstů: přechod z dvojice (p0,q0) do (p1,q1) – zoom + posun, bez rotace. */
export function pinch(v: Viewport, p0: Pt, q0: Pt, p1: Pt, q1: Pt): Viewport {
  const d0 = Math.hypot(q0.x - p0.x, q0.y - p0.y) || 1;
  const d1 = Math.hypot(q1.x - p1.x, q1.y - p1.y) || 1;
  const m0 = { x: (p0.x + q0.x) / 2, y: (p0.y + q0.y) / 2 };
  const m1 = { x: (p1.x + q1.x) / 2, y: (p1.y + q1.y) / 2 };
  const scale = clamp(v.scale * (d1 / d0));
  const w = toWorld(v, m0);
  return { scale, ox: m1.x - w.x * scale, oy: m1.y - w.y * scale };
}

/** Krok mřížky v mm podle zoomu: 10 / 50 / 100. */
export function gridStep(scale: number): number {
  if (scale * 10 >= 6) return 10;
  if (scale * 50 >= 6) return 50;
  return 100;
}
