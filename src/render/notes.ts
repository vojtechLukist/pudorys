import { leaderStart, LINE_GAP, noteBox, noteCorners, noteVisible } from '../core/annotations/geometry';
import type { Pt } from '../core/geometry/vec';
import type { Floor } from '../core/model/types';
import { toScreen, type Viewport } from './viewport';
import type { PlanTheme } from './theme';

export interface NoteDrawOpts {
  /** vrstvy (v exportu se použijí jen tištěné poznámky) */
  show: boolean; work: boolean;
  /** export: poznámky s print = true; pracovní podle přepínače `work` v exportu */
  printOnly?: boolean;
  selectedId?: string | null;
  drag?: { id: string; part: 'body' | 'tip'; x: number; y: number } | null;
  draft?: { id: string; text: string } | null;
}

const WORK_FILL = '#FFE58A', WORK_EDGE = '#C9A227', WORK_TEXT = '#3A2F00';

/** Poznámky nad výkresem: podklad v barvě papíru (zdi pod textem nevidět), text, šipka popisku s odkazem. */
export function drawNotes(ctx: CanvasRenderingContext2D, floor: Floor, v: Viewport, t: PlanTheme, o: NoteDrawOpts): void {
  const list = floor.annotations;
  if (!list?.length) return;
  const S = (p: Pt) => toScreen(v, p);
  for (const a of list) {
    if (o.printOnly ? (a.kind === 'workNote' ? !o.work : !a.print) : !noteVisible(a, o.show, o.work)) continue;
    const text = o.draft && o.draft.id === a.id ? o.draft.text : a.text;
    const d = o.drag && o.drag.id === a.id ? o.drag : null;
    const at = d && d.part === 'body' ? { x: d.x, y: d.y } : { x: a.x, y: a.y };
    const tip = a.kind === 'callout' && a.leaderTo ? (d && d.part === 'tip' ? { x: d.x, y: d.y } : a.leaderTo) : null;
    const m = { ...a, text }, box = noteBox(m);
    const sel = o.selectedId === a.id;
    const work = a.kind === 'workNote';

    if (tip) { // šipka od okraje rámečku k místu ve výkresu
      const s = S(leaderStart(m, tip, at)), e = S(tip);
      const ang = Math.atan2(e.y - s.y, e.x - s.x), L = 11, W = 4.5;
      ctx.strokeStyle = t.ink; ctx.lineWidth = 1.4; ctx.setLineDash([]); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(e.x - Math.cos(ang) * (L - 2), e.y - Math.sin(ang) * (L - 2)); ctx.stroke(); ctx.lineCap = 'butt';
      ctx.fillStyle = t.ink;
      ctx.beginPath(); ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x - Math.cos(ang) * L + Math.sin(ang) * W, e.y - Math.sin(ang) * L - Math.cos(ang) * W);
      ctx.lineTo(e.x - Math.cos(ang) * L - Math.sin(ang) * W, e.y - Math.sin(ang) * L + Math.cos(ang) * W);
      ctx.closePath(); ctx.fill();
    }

    const c = noteCorners(m, at).map(S);
    ctx.beginPath(); c.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
    if (work) { ctx.fillStyle = WORK_FILL; ctx.fill(); } else { ctx.globalAlpha = 0.9; ctx.fillStyle = o.printOnly ? '#ffffff' : t.paper; ctx.fill(); ctx.globalAlpha = 1; }
    if (work) { ctx.lineWidth = 1; ctx.strokeStyle = WORK_EDGE; ctx.setLineDash([]); ctx.stroke(); }
    else if (a.kind !== 'title') { ctx.lineWidth = 0.9; ctx.strokeStyle = t.hair; ctx.setLineDash([]); ctx.stroke(); }
    if (sel) { ctx.lineWidth = 2; ctx.strokeStyle = t.select; ctx.setLineDash([]); ctx.stroke(); }

    const px = a.size * v.scale, ctr = S(at);
    ctx.save();
    ctx.translate(ctr.x, ctr.y); ctx.rotate((a.rotation * Math.PI) / 180);
    ctx.font = `${a.bold ? 700 : 500} ${px}px ${t.ui}`;
    ctx.fillStyle = work ? WORK_TEXT : t.ink; ctx.textAlign = 'center';
    const n = box.lines.length;
    box.lines.forEach((ln, i) => ctx.fillText(ln, 0, (i - (n - 1) / 2) * px * LINE_GAP + px * 0.34));
    ctx.restore();

    if (sel && tip) { const e = S(tip); ctx.beginPath(); ctx.arc(e.x, e.y, 7, 0, Math.PI * 2); ctx.fillStyle = t.select; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke(); }
  }
}
