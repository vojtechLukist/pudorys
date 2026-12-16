import type { PlanTheme } from './theme';

/** Co symbol potřebuje vědět o položce. */
export interface SymbolItem { catalogId: string | null; shape?: 'rect' | 'circle'; w: number; d: number; side?: 'L' | 'R' }

/**
 * Půdorysné značky nábytku jako v architektonickém výkresu. Kreslí se v mm v místních souřadnicích položky
 * (střed = 0, záda / strana u zdi = −y, přední strana = +y); volající už posunul a otočil plátno.
 * Žádná geometrie modelu, jen tahy.
 */
export function hasSymbol(id: string | null): boolean {
  return !!id && id !== 'generic-rect' && id !== 'generic-circle' && !!SYMBOLS[kindOf(id)];
}

/** `bed-140` → `bed`; šablony ukládají původní id jako základ. */
const kindOf = (id: string): string => (id.startsWith('bed-') ? 'bed' : id);

type Ctx = CanvasRenderingContext2D;
interface Pen { c: Ctx; t: PlanTheme; k: number; w: number; d: number; item: SymbolItem }
type Sym = (p: Pen) => void;

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  c.moveTo(x + q, y); c.lineTo(x + w - q, y); c.arcTo(x + w, y, x + w, y + q, q);
  c.lineTo(x + w, y + h - q); c.arcTo(x + w, y + h, x + w - q, y + h, q);
  c.lineTo(x + q, y + h); c.arcTo(x, y + h, x, y + h - q, q);
  c.lineTo(x, y + q); c.arcTo(x, y, x + q, y, q); c.closePath();
}

/** Plocha světlé výplně + obrys (hlavní tělo předmětu). */
function solid(p: Pen, path: () => void, lw = 1.4): void {
  const { c, t, k } = p;
  c.beginPath(); path();
  c.fillStyle = t.paper; c.fill(); c.fillStyle = t.room; c.fill();
  c.lineWidth = lw / k; c.strokeStyle = t.ink; c.setLineDash([]); c.stroke();
}
/** Tenký detail (vnitřní čára). */
function line(p: Pen, path: () => void, o: { fill?: boolean; dash?: number[]; lw?: number; strong?: boolean } = {}): void {
  const { c, t, k } = p;
  c.beginPath(); path();
  if (o.fill) { c.fillStyle = t.hatch.replace(/[\d.]+\)$/, '0.10)'); c.fill(); }
  c.lineWidth = (o.lw ?? 1) / k; c.strokeStyle = o.strong ? t.ink : t.hair; c.setLineDash((o.dash ?? []).map((v) => v / k)); c.stroke(); c.setLineDash([]);
}
// poloměry se ořezávají na ≥ 0: u malých rozměrů by záporný poloměr vyvolal výjimku a přerušil vykreslení celého plánu
const circ = (c: Ctx, x: number, y: number, r: number) => { const q = Math.max(0, r); c.moveTo(x + q, y); c.arc(x, y, q, 0, Math.PI * 2); };
const ell = (c: Ctx, x: number, y: number, rx: number, ry: number) => { const a = Math.max(0, rx), b = Math.max(0, ry); c.moveTo(x + a, y); c.ellipse(x, y, a, b, 0, 0, Math.PI * 2); };
const seg = (c: Ctx, x1: number, y1: number, x2: number, y2: number) => { c.moveTo(x1, y1); c.lineTo(x2, y2); };

/** Židle: čtverec se zesíleným opěradlem na straně `back` (úhel ve stupních, 0 = opěradlo nahoře). */
function chair(p: Pen, x: number, y: number, rotDeg: number, s = 420): void {
  const { c } = p;
  c.save(); c.translate(x, y); c.rotate((rotDeg * Math.PI) / 180);
  solid(p, () => rr(c, -s / 2, -s / 2, s, s, 50), 1);
  line(p, () => seg(c, -s / 2 + 40, -s / 2 + 70, s / 2 - 40, -s / 2 + 70), { lw: 1.6, strong: true });
  c.restore();
}

const SYMBOLS: Record<string, Sym> = {
  bed: ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 50));
    const n = w >= 1200 ? 2 : 1, gap = 90, pw = n === 2 ? (w - 3 * gap) / 2 : Math.min(w - 2 * gap, 620), ph = Math.min(380, d * 0.19);
    for (let i = 0; i < n; i++) {
      const x = n === 2 ? -w / 2 + gap + i * (pw + gap) : -pw / 2;
      line(P, () => rr(c, x, -d / 2 + 110, pw, ph, 70), { lw: 1.1, strong: true });
    }
    const y0 = -d / 2 + 110 + ph + 90;
    line(P, () => rr(c, -w / 2 + 35, y0, w - 70, d / 2 - 40 - y0, 40), { lw: 1.2, strong: true });
    line(P, () => seg(c, -w / 2 + 35, y0 + 230, w / 2 - 35, y0 + 230)); // přehnutá přikrývka
    line(P, () => seg(c, -w / 2 + 35, y0 + 270, w / 2 - 35, y0 + 270), { dash: [4, 3] });
  },
  nightstand: ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 30));
    line(P, () => circ(c, 0, -d / 6, Math.min(w, d) * 0.2));           // lampa
    line(P, () => seg(c, -w / 2 + 40, d / 2 - 90, w / 2 - 40, d / 2 - 90)); // zásuvka
  },
  wardrobe: ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 10));
    const n = Math.max(1, Math.round(w / 600)), pw = w / n;
    for (let i = 0; i < n; i++) {
      const x0 = -w / 2 + i * pw;
      if (i) line(P, () => seg(c, x0, -d / 2, x0, d / 2), { strong: true });
      line(P, () => seg(c, x0 + 15, d / 2 - 15, x0 + pw - 15, -d / 2 + 60), { dash: [7, 5] }); // čárkovaná dvířka
    }
    line(P, () => seg(c, -w / 2 + 30, -d / 2 + 45, w / 2 - 30, -d / 2 + 45)); // tyč
  },
  dresser: ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 20));
    line(P, () => rr(c, -w / 2 + 30, -d / 2 + 30, w - 60, d - 60, 10));
    for (const x of [-w / 3, 0, w / 3]) line(P, () => circ(c, x, d / 2 - 45, 10), { lw: 1.4, strong: true });
  },
  'sofa-3': ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    const bk = d * 0.24, arm = Math.min(220, w * 0.1);
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 70));
    line(P, () => rr(c, -w / 2 + 20, -d / 2 + 20, w - 40, bk - 20, 40), { fill: true });       // opěradlo
    line(P, () => rr(c, -w / 2 + 20, -d / 2 + bk, arm - 20, d - bk - 20, 40), { fill: true });   // područky
    line(P, () => rr(c, w / 2 - arm, -d / 2 + bk, arm - 20, d - bk - 20, 40), { fill: true });
    const sw = (w - 2 * arm) / 3;
    for (let i = 0; i < 3; i++) line(P, () => rr(c, -w / 2 + arm + i * sw + 6, -d / 2 + bk + 6, sw - 12, d - bk - 30, 35), { strong: true });
  },
  'sofa-corner': ({ c, w, d, item, ...p }) => {
    const P = { c, w, d, item, ...p } as Pen;
    const left = item.side === 'L';
    c.save(); if (left) c.scale(-1, 1);
    const t = d * 0.53, ch = w * 0.37, bk = 200;
    solid(P, () => { c.moveTo(-w / 2, -d / 2); c.lineTo(w / 2, -d / 2); c.lineTo(w / 2, d / 2); c.lineTo(w / 2 - ch, d / 2); c.lineTo(w / 2 - ch, -d / 2 + t); c.lineTo(-w / 2, -d / 2 + t); c.closePath(); });
    line(P, () => { c.moveTo(-w / 2 + 20, -d / 2 + bk); c.lineTo(w / 2 - bk, -d / 2 + bk); c.lineTo(w / 2 - bk, d / 2 - 20); }, { lw: 1.2, strong: true }); // opěradla
    line(P, () => seg(c, -w / 2 + 20, -d / 2 + t - 20, w / 2 - ch - 20, -d / 2 + t - 20)); 
    const n = 3, sw = (w - ch - 2 * 60) / n;
    for (let i = 1; i < n; i++) line(P, () => seg(c, -w / 2 + 60 + i * sw, -d / 2 + bk, -w / 2 + 60 + i * sw, -d / 2 + t - 20));
    line(P, () => seg(c, w / 2 - ch + 20, -d / 2 + t + 10, w / 2 - bk - 10, -d / 2 + t + 10));
    c.restore();
  },
  'coffee-table': ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 60));
    line(P, () => rr(c, -w / 2 + 55, -d / 2 + 55, w - 110, d - 110, 30));
  },
  'tv-stand': ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 15));
    line(P, () => rr(c, -w * 0.3, -d / 2 + 90, w * 0.6, 40, 8), { fill: true, strong: true });  // televize
    line(P, () => seg(c, -w / 2 + 25, d / 2 - 60, w / 2 - 25, d / 2 - 60));
  },
  'dining-table': ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    const n = Math.max(2, Math.floor(w / 620));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w / n) * (i + 0.5);
      chair(P, x, -d / 2 - 70, 0); chair(P, x, d / 2 + 70, 180);
    }
    chair(P, -w / 2 - 70, 0, 270); chair(P, w / 2 + 70, 0, 90);
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 30));
    line(P, () => rr(c, -w / 2 + 40, -d / 2 + 40, w - 80, d - 80, 15));
  },
  'round-table': ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    const n = w >= 1100 ? 6 : 4, r = w / 2;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; chair(P, Math.cos(a) * (r + 70), Math.sin(a) * (r + 70), (a * 180) / Math.PI + 90); }
    solid(P, () => circ(c, 0, 0, r));
    line(P, () => circ(c, 0, 0, r - 45));
  },
  'base-cabinet': ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 8));
    line(P, () => seg(c, -w / 2, d / 2 - 22, w / 2, d / 2 - 22));
    line(P, () => seg(c, -60, d / 2 - 55, 60, d / 2 - 55), { lw: 1.6, strong: true });
  },
  'sink-600': (p) => sink(p, false), 'sink-800': (p) => sink(p, true),
  dishwasher: ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 8));
    line(P, () => rr(c, -w / 2 + 45, -d / 2 + 45, w - 90, d - 150, 10));
    for (const f of [0.3, 0.5, 0.7]) line(P, () => seg(c, -w / 2 + 70, -d / 2 + 45 + (d - 150) * f, w / 2 - 70, -d / 2 + 45 + (d - 150) * f), { dash: [6, 4] });
    line(P, () => seg(c, -w / 2, d / 2 - 55, w / 2, d / 2 - 55));
    line(P, () => circ(c, 0, d / 2 - 28, 10), { strong: true });
  },
  'hob-oven': ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 8));
    line(P, () => rr(c, -w / 2 + 40, -d / 2 + 40, w - 80, d - 140, 14));
    const rs: [number, number, number][] = [[-0.23, -0.22, 82], [0.23, -0.22, 62], [-0.23, 0.14, 62], [0.23, 0.14, 82]];
    for (const [fx, fy, r] of rs) { line(P, () => circ(c, w * fx, d * fy, r), { strong: true }); line(P, () => circ(c, w * fx, d * fy, r * 0.45)); }
    for (const x of [-0.3, -0.1, 0.1, 0.3]) line(P, () => circ(c, w * x, d / 2 - 38, 12), { strong: true });
  },
  fridge: ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 25));
    line(P, () => seg(c, -w / 2, d / 2 - 75, w / 2, d / 2 - 75));                      // dveře
    line(P, () => seg(c, w / 2 - 70, d / 2 - 75, w / 2 - 70, d / 2 - 15), { lw: 1.8, strong: true }); // madlo
    line(P, () => { c.moveTo(-w / 2 + 40, d / 2 - 75); c.lineTo(0, -d / 2 + 70); c.lineTo(w / 2 - 40, d / 2 - 75); }, { dash: [7, 5] }); // symbol velkého spotřebiče
  },
  island: ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    for (let i = 0; i < 3; i++) { c.beginPath(); const x = -w / 3 + (w / 3) * i; solid(P, () => circ(c, x, d / 2 + 110, 170), 1); }
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 25));
    line(P, () => rr(c, -w / 2 + 50, -d / 2 + 50, w - 100, d - 100, 10));
  },
  wc: ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    const tk = 150;
    solid(P, () => rr(c, -w / 2 + 10, -d / 2, w - 20, tk, 22));
    line(P, () => circ(c, 0, -d / 2 + tk / 2, 20), { strong: true });                  // splachovací tlačítko
    solid(P, () => ell(c, 0, -d / 2 + tk + (d - tk) / 2 - 6, w / 2 - 6, (d - tk) / 2 - 2));
    line(P, () => ell(c, 0, -d / 2 + tk + (d - tk) / 2 + 4, w / 2 - 55, (d - tk) / 2 - 55));
  },
  washbasin: ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 25));
    line(P, () => ell(c, 0, d * 0.08, w * 0.34, d * 0.34), { strong: true });
    line(P, () => circ(c, 0, d * 0.08, 14));
    line(P, () => { circ(c, 0, -d / 2 + 50, 18); seg(c, 0, -d / 2 + 68, 0, -d / 2 + 110); }, { strong: true });
  },
  shower: ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 20));
    line(P, () => rr(c, -w / 2 + 50, -d / 2 + 50, w - 100, d - 100, 10));
    line(P, () => circ(c, 0, 0, 38), { strong: true }); line(P, () => circ(c, 0, 0, 8));  // odtok
    line(P, () => { circ(c, -w / 2 + 120, -d / 2 + 120, 55); seg(c, -w / 2 + 80, -d / 2 + 120, -w / 2 + 160, -d / 2 + 120); seg(c, -w / 2 + 120, -d / 2 + 80, -w / 2 + 120, -d / 2 + 160); }); // sprchová hlavice
    line(P, () => { c.moveTo(w / 2, d / 2); c.lineTo(w / 2, d / 2 + w); c.arc(w / 2, d / 2, w, Math.PI / 2, Math.PI); }, { dash: [8, 6] }); // dveře kouta
  },
  bathtub: ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 80));
    line(P, () => rr(c, -w / 2 + 70, -d / 2 + 70, w - 140, d - 140, 240), { strong: true });
    line(P, () => circ(c, -w / 2 + 190, 0, 28), { strong: true });                     // odtok
    line(P, () => { circ(c, -w / 2 + 38, -35, 14); circ(c, -w / 2 + 38, 35, 14); });   // baterie
  },
  washer: ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 20));
    line(P, () => seg(c, -w / 2, -d / 2 + 90, w / 2, -d / 2 + 90));
    line(P, () => circ(c, 0, 45, Math.min(w, d) * 0.34), { strong: true });
    line(P, () => circ(c, 0, 45, Math.min(w, d) * 0.22));
    line(P, () => circ(c, w * 0.3, -d / 2 + 45, 16), { strong: true });
  },
  desk: ({ c, w, d, ...p }) => {
    const P = { c, w, d, ...p } as Pen;
    chair(P, 0, d / 2 + 40, 180, 480);
    solid(P, () => rr(c, -w / 2, -d / 2, w, d, 15));
    line(P, () => rr(c, -230, -d / 2 + 60, 460, 36, 8), { fill: true, strong: true });   // monitor
    line(P, () => rr(c, -190, -d / 2 + 180, 380, 120, 12));                                // klávesnice
  },
};

function sink(p: Pen, wide: boolean): void {
  const { c, w, d } = p;
  solid(p, () => rr(c, -w / 2, -d / 2, w, d, 8));
  const bw = wide ? w * 0.5 : w - 150, bx = -w / 2 + 70;
  line(p, () => rr(c, bx, -d / 2 + 100, bw, d - 190, 40), { strong: true });
  line(p, () => circ(c, bx + bw / 2, -d / 2 + 100 + (d - 190) / 2, 24));
  if (wide) for (let i = 0; i < 5; i++) line(p, () => seg(c, bx + bw + 40 + i * 28, -d / 2 + 110, bx + bw + 40 + i * 28, d / 2 - 100));
  line(p, () => { circ(c, bx + bw / 2, -d / 2 + 52, 20); seg(c, bx + bw / 2, -d / 2 + 72, bx + bw / 2, -d / 2 + 100); }, { strong: true });
}

/** Vykreslí značku. Volající má plátno posunuté do středu položky a otočené; `k` = px na mm. */
export function drawFurnitureSymbol(ctx: Ctx, item: SymbolItem, t: PlanTheme, k: number): void {
  const sym = item.catalogId ? SYMBOLS[kindOf(item.catalogId)] : undefined;
  ctx.save();
  try {
    ctx.scale(k, k); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const pen: Pen = { c: ctx, t, k, w: item.w, d: item.d, item };
    if (sym) sym(pen);
    else if (item.shape === 'circle') solid(pen, () => circ(ctx, 0, 0, item.w / 2));
    else solid(pen, () => rr(ctx, -item.w / 2, -item.d / 2, item.w, item.d, 6));
  } catch { /* vadná značka nesmí shodit celý plán */ } finally { ctx.restore(); }
}
