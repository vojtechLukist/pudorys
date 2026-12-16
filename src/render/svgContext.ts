/**
 * Minimální náhrada CanvasRenderingContext2D, která místo kreslení zapisuje SVG. Umí jen to, co používá
 * render/draw.ts, takže výkres pro export vzniká ze stejného kódu jako na obrazovce.
 * Souřadnice jsou CSS px (96 dpi); `toSvg` je převede na mm v hlavičce.
 */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r = (n: number) => String(Math.round(n * 100) / 100);

let measureCtx: CanvasRenderingContext2D | null | undefined;
function measurer(): CanvasRenderingContext2D | null {
  if (measureCtx === undefined) {
    try { measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null; } catch { measureCtx = null; }
  }
  return measureCtx;
}

export class SvgContext {
  fillStyle = '#000';
  strokeStyle = '#000';
  lineWidth = 1;
  lineCap = 'butt';
  font = '10px sans-serif';
  textAlign = 'start';
  lineJoin = 'miter';
  globalAlpha = 1;
  shadowColor = '';
  shadowBlur = 0;
  shadowOffsetY = 0;
  private tf = { x: 0, y: 0, a: 0 };
  private stack: { x: number; y: number; a: number }[] = [];
  private dash: number[] = [];
  private d = '';
  private cur: { x: number; y: number } | null = null;
  private out: string[] = [];

  constructor(public readonly width: number, public readonly height: number) {}

  beginPath(): void { this.d = ''; this.cur = null; }
  moveTo(x: number, y: number): void { this.d += `M${r(x)} ${r(y)}`; this.cur = { x, y }; }
  lineTo(x: number, y: number): void { this.d += this.cur ? `L${r(x)} ${r(y)}` : `M${r(x)} ${r(y)}`; this.cur = { x, y }; }
  closePath(): void { this.d += 'Z'; }
  arc(x: number, y: number, rad: number, a0: number, a1: number, ccw = false): void {
    let sweep = a1 - a0;
    if (!ccw && sweep < 0) sweep = ((sweep % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    if (ccw && sweep > 0) sweep = -(((-sweep) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const P = (a: number) => ({ x: x + Math.cos(a) * rad, y: y + Math.sin(a) * rad });
    const s = P(a0);
    this.lineTo(s.x, s.y);
    if (Math.abs(sweep) >= 2 * Math.PI - 1e-6) {
      const m = P(a0 + Math.PI);
      this.d += `A${r(rad)} ${r(rad)} 0 1 ${ccw ? 0 : 1} ${r(m.x)} ${r(m.y)}A${r(rad)} ${r(rad)} 0 1 ${ccw ? 0 : 1} ${r(s.x)} ${r(s.y)}`;
      this.cur = s;
      return;
    }
    const e = P(a0 + sweep);
    this.d += `A${r(rad)} ${r(rad)} 0 ${Math.abs(sweep) > Math.PI ? 1 : 0} ${sweep > 0 ? 1 : 0} ${r(e.x)} ${r(e.y)}`;
    this.cur = e;
  }
  roundRect(x: number, y: number, w: number, h: number, rad: number | number[] = 0): void {
    const k = Math.min(Array.isArray(rad) ? rad[0]! : rad, w / 2, h / 2);
    this.d += `M${r(x + k)} ${r(y)}H${r(x + w - k)}A${r(k)} ${r(k)} 0 0 1 ${r(x + w)} ${r(y + k)}V${r(y + h - k)}A${r(k)} ${r(k)} 0 0 1 ${r(x + w - k)} ${r(y + h)}H${r(x + k)}A${r(k)} ${r(k)} 0 0 1 ${r(x)} ${r(y + h - k)}V${r(y + k)}A${r(k)} ${r(k)} 0 0 1 ${r(x + k)} ${r(y)}Z`;
    this.cur = { x: x + k, y };
  }
  rect(x: number, y: number, w: number, h: number): void { this.d += `M${r(x)} ${r(y)}H${r(x + w)}V${r(y + h)}H${r(x)}Z`; this.cur = { x, y }; }
  setLineDash(d: number[]): void { this.dash = d; }
  save(): void { this.stack.push({ ...this.tf }); }
  restore(): void { const t = this.stack.pop(); if (t) this.tf = t; }
  /** Posun a otočení se uplatní jen na text (jediné, co se kreslí v otočeném systému). */
  translate(x: number, y: number): void { const c = Math.cos(this.tf.a), s = Math.sin(this.tf.a); this.tf.x += x * c - y * s; this.tf.y += x * s + y * c; }
  rotate(a: number): void { this.tf.a += a; }
  private op(): string { return this.globalAlpha < 1 ? ` opacity="${r(this.globalAlpha)}"` : ''; }
  fill(): void { if (this.d) this.out.push(`<path d="${this.d}" fill="${esc(this.fillStyle)}" stroke="none"${this.op()}/>`); }
  stroke(): void {
    if (!this.d) return;
    const dash = this.dash.length ? ` stroke-dasharray="${this.dash.join(' ')}"` : '';
    const cap = this.lineCap !== 'butt' ? ` stroke-linecap="${this.lineCap}"` : '';
    this.out.push(`<path d="${this.d}" fill="none" stroke="${esc(this.strokeStyle)}" stroke-width="${r(this.lineWidth)}"${dash}${cap} stroke-linejoin="round"${this.op()}/>`);
  }
  fillRect(x: number, y: number, w: number, h: number): void { this.out.push(`<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" fill="${esc(this.fillStyle)}"/>`); }
  strokeRect(x: number, y: number, w: number, h: number): void { this.out.push(`<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" fill="none" stroke="${esc(this.strokeStyle)}" stroke-width="${r(this.lineWidth)}"/>`); }

  private parseFont(): { size: number; weight: string; style: string } {
    const m = /(italic\s+)?(\d{3}|bold)?\s*(\d+(?:\.\d+)?)px/.exec(this.font);
    return { style: m?.[1] ? 'italic' : 'normal', weight: m?.[2] ?? '400', size: m ? parseFloat(m[3]!) : 10 };
  }
  private text(t: string, x: number, y: number, halo: boolean): void {
    const f = this.parseFont();
    const mono = /monospace|Mono|Consolas/.test(this.font);
    const tr = this.tf.a || this.tf.x || this.tf.y ? ` transform="translate(${r(this.tf.x)} ${r(this.tf.y)}) rotate(${r((this.tf.a * 180) / Math.PI)})"` : '';
    const paint = halo ? `fill="none" stroke="${esc(this.strokeStyle)}" stroke-width="${r(this.lineWidth)}" stroke-linejoin="round"` : `fill="${esc(this.fillStyle)}"`;
    const anchor = this.textAlign === 'center' ? 'middle' : this.textAlign === 'right' || this.textAlign === 'end' ? 'end' : 'start';
    this.out.push(`<text x="${r(x)}" y="${r(y)}"${tr} ${paint} font-family="${mono ? 'Courier New, monospace' : 'Helvetica, Arial, sans-serif'}" font-size="${f.size}" font-weight="${f.weight}" font-style="${f.style}" text-anchor="${anchor}">${esc(t)}</text>`);
  }
  fillText(t: string, x: number, y: number): void { this.text(t, x, y, false); }
  strokeText(t: string, x: number, y: number): void { this.text(t, x, y, true); }
  measureText(t: string): { width: number } {
    const m = measurer();
    if (m) { m.font = this.font; return { width: m.measureText(t).width }; }
    return { width: t.length * this.parseFont().size * 0.58 };
  }

  /** px → mm: 96 dpi. */
  toSvg(): string {
    const mm = (px: number) => r((px * 25.4) / 96);
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${mm(this.width)}mm" height="${mm(this.height)}mm" viewBox="0 0 ${r(this.width)} ${r(this.height)}">\n${this.out.join('\n')}\n</svg>\n`;
  }
}
