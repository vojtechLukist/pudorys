/** Barvy výkresu. Za běhu se čtou z CSS proměnných (--draw-*, src/ui/tokens.css); export a testy používají pevné světlé hodnoty. */
export interface PlanTheme {
  paper: string; grid: string; gridMajor: string; wall: string; partition: string; hatch: string;
  ink: string; hair: string; glass: string; room: string; roomText: string; roomSub: string;
  dim: string; dimLine: string; dimEst: string; dimEstLine: string; dimMuted: string;
  select: string; guide: string; err: string; errSoft: string; accentOn: string; accentSoft: string;
  ui: string; mono: string;
}

const UI = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif';
const MONO = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace';

export const LIGHT_THEME: PlanTheme = {
  paper: '#F6F6F3', grid: 'rgba(24,40,54,0.075)', gridMajor: 'rgba(24,40,54,0.14)', wall: '#2A3138', partition: '#FFFFFF',
  hatch: 'rgba(18,24,30,0.62)', ink: '#12181E', hair: 'rgba(18,24,30,0.55)', glass: '#4C8DA0', room: 'rgba(11,114,133,0.055)',
  roomText: '#26323B', roomSub: '#56626D', dim: '#1B242C', dimLine: 'rgba(27,36,44,0.72)', dimEst: '#B45309', dimEstLine: 'rgba(224,123,22,0.9)',
  dimMuted: '#5F6770', select: '#0B7285', guide: 'rgba(11,114,133,0.7)', err: '#C9372C', errSoft: 'rgba(179,38,30,0.14)',
  accentOn: '#FFFFFF', accentSoft: 'rgba(11,114,133,0.12)', ui: UI, mono: MONO,
};

export const DARK_THEME: PlanTheme = {
  ...LIGHT_THEME,
  paper: '#171B1F', grid: 'rgba(190,205,220,0.075)', gridMajor: 'rgba(190,205,220,0.14)', wall: '#8C98A4', partition: '#232A30',
  hatch: 'rgba(200,212,224,0.5)', ink: '#D9E0E6', hair: 'rgba(217,224,230,0.55)', glass: '#5FA3B6', room: 'rgba(76,195,211,0.05)',
  roomText: '#DCE3E9', roomSub: '#98A5B1', dim: '#CBD4DC', dimLine: 'rgba(203,212,220,0.7)', dimEst: '#FFB35C', dimEstLine: 'rgba(255,171,77,0.9)',
  dimMuted: '#98A5B1', select: '#4CC3D3', guide: 'rgba(76,195,211,0.75)', err: '#FF7A70', errSoft: 'rgba(255,138,130,0.18)',
  accentOn: '#04222A', accentSoft: 'rgba(76,195,211,0.16)',
};

export function themeFrom(el: Element): PlanTheme {
  const cs = getComputedStyle(el);
  const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
  const L = LIGHT_THEME;
  return {
    paper: v('--draw-paper', L.paper), grid: v('--draw-grid', L.grid), gridMajor: v('--draw-grid-major', L.gridMajor), wall: v('--draw-wall', L.wall),
    partition: v('--draw-partition', L.partition), hatch: v('--draw-hatch', L.hatch), ink: v('--draw-ink', L.ink), hair: v('--draw-hair', L.hair),
    glass: v('--draw-glass', L.glass), room: v('--draw-room', L.room), roomText: v('--draw-room-text', L.roomText), roomSub: v('--draw-room-sub', L.roomSub),
    dim: v('--draw-dim', L.dim), dimLine: v('--draw-dim-line', L.dimLine), dimEst: v('--draw-dim-est', L.dimEst), dimEstLine: v('--draw-dim-est-line', L.dimEstLine),
    dimMuted: v('--text-3', L.dimMuted), select: v('--draw-select', L.select), guide: v('--draw-guide', L.guide), err: v('--draw-err', L.err),
    errSoft: v('--err-soft', L.errSoft), accentOn: v('--on-accent', L.accentOn), accentSoft: v('--accent-soft', L.accentSoft),
    ui: v('--font-ui', UI), mono: v('--font-mono', MONO),
  };
}
