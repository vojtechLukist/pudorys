import { icon } from '../ui/icons';
import { drawFloor } from '../render/draw';
import { themeFrom } from '../render/theme';
import { sampleFloor } from './sample';
import { planBounds } from '../core/export/layout';

type Theme = 'light' | 'dark';
const q = new URLSearchParams(location.search);
const view = q.get('view') ?? 'sheet';          // sheet | app
const scene = q.get('scene') ?? 'edit';          // edit | measure | empty | export | menu
const themeParam = q.get('theme');               // light | dark

const floor = sampleFloor();

// ---------------------------------------------------------------- komponenty (markup)
const tools: [string, string, string][] = [
  ['select', 'Výběr', ''], ['wall', 'Zeď', ''], ['room', 'Místnost', ''], ['window', 'Okno', ''],
  ['door', 'Dveře', ''], ['opening', 'Otvor', ''], ['dimension', 'Kóta', ''], ['text', 'Text', ''],
];

const rail = (active = 'select', tip = '') => `
  <nav class="rail panel" aria-label="Nástroje">
    ${tools.map(([id, name], i) => `${i === 3 || i === 6 ? '<div class="div"></div>' : ''}
      <button class="tool ${id === active ? 'active' : ''}" aria-label="${name}" aria-pressed="${id === active}">${icon(id, 26)}${tip === id ? `<span class="tip">${name}</span>` : ''}</button>`).join('')}
  </nav>`;

const topbar = (name = 'Rodinný dům', sub = '1. NP · uloženo') => `
  <header class="topbar">
    <div class="bar panel">
      <button class="project btn ghost" aria-label="Projekt"><b>${name}</b><span>${sub}</span></button>
    </div>
    <div class="bar panel">
      <button class="btn icon ghost" aria-label="Zpět">${icon('undo')}</button>
      <button class="btn icon ghost" aria-label="Znovu" disabled>${icon('redo')}</button>
    </div>
    <div class="spacer"></div>
    <div class="bar panel">
      <button class="btn icon ghost active" aria-label="Kóty a popisky">${icon('layers')}</button>
      <button class="btn icon ghost" aria-label="Průvodce rozměry">${icon('ruler')}</button>
      <div class="sep"></div>
      <button class="btn primary" style="min-height:44px">${icon('export', 20)}Export</button>
    </div>
  </header>`;

const props = () => `
  <aside class="props panel" aria-label="Vlastnosti">
    <header><h3>Zeď w2</h3><span class="chip ok">změřeno</span></header>
    <div class="sect"><div class="label">Délka</div>
      <label class="field"><span class="pre">Délka čáry</span><input class="num" value="423,5" inputmode="decimal" /><span class="unit">cm</span></label>
      <div class="seg" role="group" aria-label="Při změně se posune">
        <button>Začátek</button><button class="on">Oba konce</button><button>Konec</button></div>
    </div>
    <div class="sect"><div class="label">Typ zdi</div>
      <div class="seg"><button class="on">Nosná</button><button>Příčka</button><button>SDK</button></div>
      <label class="field est"><span class="pre">Tloušťka <span class="chip warn" style="height:20px;margin-left:6px">odhad</span></span><input class="num" value="30" /><span class="unit">cm</span></label>
    </div>
    <div class="sect"><div class="label">Kreslená čára je</div>
      <div class="seg"><button class="on">Vnitřní líc</button><button>Osa</button><button>Vnější líc</button></div>
    </div>
    <div class="row"><span>Zobrazit kótu</span><button class="switch on" aria-label="Zobrazit kótu" role="switch" aria-checked="true"></button></div>
    <div class="line" style="gap:8px"><button class="btn" style="flex:1">${icon('split', 20)}Rozdělit</button><button class="btn danger icon" aria-label="Smazat">${icon('trash', 20)}</button></div>
  </aside>`;

const keypad = (value = '362,5', caret = true) => `
  <section class="keypad panel" aria-label="Zadání rozměru">
    <div class="kp-display">
      <div class="what"><small>Kuchyň</small><b>Zeď horní – délka</b></div>
      <div class="kp-value">${value}${caret ? '<span class="caret"></span>' : ''}<span class="u">cm</span></div>
    </div>
    <div class="kp-grid">
      ${['7', '8', '9'].map((k) => `<button class="key">${k}</button>`).join('')}<button class="key fn" aria-label="Smazat znak">${icon('backspace', 24)}</button>
      ${['4', '5', '6'].map((k) => `<button class="key">${k}</button>`).join('')}<button class="key ok next-ok" style="grid-column:4;grid-row:2 / span 3">OK</button>
      ${['1', '2', '3'].map((k) => `<button class="key">${k}</button>`).join('')}
      <button class="key">,</button><button class="key">0</button><button class="key fn">Další</button>
    </div>
  </section>`;

const wizard = (done = 34, total = 52) => `
  <section class="wizard panel" aria-label="Průvodce rozměry">
    <div class="wz-top"><b>${done} / ${total} rozměrů</b><span>${Math.round((100 * done) / total)} %</span></div>
    <div class="bar-track"><div class="bar-fill" style="width:${(100 * done) / total}%"></div></div>
    <div class="wz-now"><span class="chip neutral">Kuchyň</span><div class="t"><small>Právě měříte</small><b>Zeď horní – délka</b></div></div>
    <div class="wz-actions"><button class="btn icon" aria-label="Předchozí">${icon('chevronLeft')}</button><button class="btn">${icon('skip', 20)}Přeskočit</button><button class="btn">Chybí (18)</button></div>
  </section>`;

const menu = () => `
  <div class="menu panel" role="menu">
    <button>${icon('split', 22)}Rozdělit uprostřed</button>
    <button>${icon('flip', 22)}Přehodit stranu</button>
    <button>${icon('info', 22)}Vlastnosti<kbd>→</kbd></button>
    <hr />
    <button class="danger">${icon('trash', 22)}Smazat zeď</button>
  </div>`;

const toast = (kind: 'ok' | 'warn' | 'err', text: string, action = '') => `
  <div class="toast ${kind}" role="status">${icon(kind === 'ok' ? 'check' : 'alert', 22)}<span>${text}</span>${action ? `<button class="btn">${action}</button>` : ''}</div>`;

const empty = () => `
  <section class="empty panel">
    <div class="badge">${icon('pencil', 32)}</div>
    <h2>Nový projekt</h2>
    <p>Klepněte Pencilem a začněte kreslit první zeď. Rozměry doplníte potom.</p>
    <div class="acts"><button class="btn primary">${icon('wall', 20)}Začít kreslit</button><button class="btn">${icon('file', 20)}Otevřít soubor</button></div>
    <div class="gestures"><span class="chip">Pencil: kreslí</span><span class="chip">Prst: posun</span><span class="chip">2 prsty: zoom</span></div>
  </section>`;

const exportDialog = () => `
  <div class="scrim"><section class="dialog" role="dialog" aria-label="Export">
    <header><h2>Export</h2><button class="btn icon ghost" aria-label="Zavřít">${icon('x')}</button></header>
    <div class="sect"><div class="label">Název projektu</div><label class="field"><input class="num" style="text-align:left;font-family:var(--font-ui)" value="Rodinný dům" /></label></div>
    <div class="grid2">
      <div class="sect"><div class="label">Měřítko</div><div class="seg"><button class="on">1:50</button><button>1:100</button></div></div>
      <div class="sect"><div class="label">Papír</div><div class="seg"><button class="on">A4</button><button>A3</button></div></div>
    </div>
    <div class="preview"><div class="sheet"><canvas data-sheet></canvas></div></div>
    <footer><button class="btn primary">PDF</button><button class="btn">SVG</button><button class="btn">PNG</button><button class="btn">Projekt</button></footer>
    <div class="fine">PDF má 2 listy: půdorys a tabulku místností. Odhady jsou oranžové, se značkou „~“.</div>
  </section></div>`;

// ---------------------------------------------------------------- obrazovka aplikace
function appScreen(theme: Theme, sc: string): string {
  let inner = '';
  if (sc === 'empty') inner = topbar('Nový projekt', 'bez názvu') + rail('wall') + empty();
  else if (sc === 'measure') inner = topbar() + rail('select') + `<div class="dock">${wizard()}${keypad()}</div>`;
  else if (sc === 'export') inner = topbar() + rail('select') + exportDialog();
  else if (sc === 'menu') inner = topbar() + rail('select', 'select') + `<div style="position:absolute;left:46%;top:36%">${menu()}</div>` + `<div class="toast-pos">${toast('ok', 'Uloženo')}</div>`;
  else inner = topbar() + rail('select') + props() + `<div class="toast-pos">${toast('warn', 'Obvod nesedí o 1,8 cm', 'Zobrazit')}</div>`;
  return `<div class="app" data-theme="${theme}"><canvas data-plan></canvas>${sc === 'empty' ? '' : ''}${inner}</div>`;
}

function fit(w: number, h: number, sc: string) {
  const b = planBounds(floor)!;
  const pw = b.maxX - b.minX, ph = b.maxY - b.minY;
  const demo = sc === 'x' && w < 700;
  const L = demo ? 70 : 112, T = demo ? 40 : 84, R = demo ? 70 : sc === 'edit' ? 332 : 24, B = demo ? 40 : sc === 'measure' ? 24 : 40;
  let areaW = w - L - R, areaH = h - T - B;
  if (sc === 'measure') { areaH = h - T - (w > 900 ? 24 : 440); areaW = w > 900 ? w - L - 440 : w - L - 24; }
  const pad = demo ? 400 : 1800;
  const scale = Math.min(areaW / (pw + pad), areaH / (ph + pad));
  return { scale, ox: L + (areaW - pw * scale) / 2 - b.minX * scale, oy: T + (areaH - ph * scale) / 2 - b.minY * scale };
}

function paint(root: HTMLElement) {
  root.querySelectorAll<HTMLCanvasElement>('canvas[data-plan]').forEach((c) => {
    const app = c.closest('.app') as HTMLElement;
    const r = app.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const v = fit(r.width, r.height, app.querySelector('.keypad') ? 'measure' : app.querySelector('.props') ? 'edit' : 'x');
    const wall = floor.walls.find((w) => w.type === 'loadBearing')!;
    const kitchenTop = floor.walls.find((w) => { const a = floor.nodes.find((n) => n.id === w.a)!, b = floor.nodes.find((n) => n.id === w.b)!; return Math.abs((a.y + b.y) / 2) < 1 && (a.x + b.x) / 2 > 6000; });
    const t = themeFrom(app);
    const selId = scene === 'edit' ? wall.id : scene === 'measure' ? kitchenTop?.id : undefined;
    drawFloor(ctx, r.width, r.height, floor, v, { grid: true, preview: null, theme: t, selection: selId ? ({ kind: 'wall', id: selId } as never) : null, dimEdit: scene === 'measure' && kitchenTop ? { wallId: kitchenTop.id, typed: '362,5' } : null });
  });
  root.querySelectorAll<HTMLCanvasElement>('canvas[data-sheet]').forEach((c) => {
    const box = c.parentElement!.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(box.width * dpr); c.height = Math.round(box.height * dpr);
    const ctx = c.getContext('2d')!;
    const k = 2.2; // náhled = zmenšený list, písmo se zmenšuje s ním
    ctx.setTransform(dpr / k, 0, 0, dpr / k, 0, 0);
    // list exportu vždy ve světlé paletě
    const probe = document.createElement('div'); probe.dataset.theme = 'light'; document.body.appendChild(probe);
    const t = themeFrom(probe); probe.remove();
    t.paper = '#FFFFFF';
    const b = planBounds(floor)!;
    const W = box.width * k, H = box.height * k;
    const s = Math.min((W - 80) / (b.maxX - b.minX + 1600), (H - 80) / (b.maxY - b.minY + 1600));
    drawFloor(ctx, W, H, floor, { scale: s, ox: W / 2 - ((b.minX + b.maxX) / 2) * s, oy: H / 2 - ((b.minY + b.maxY) / 2) * s }, { grid: false, preview: null, theme: t, paper: '#FFFFFF' });
  });
}

// ---------------------------------------------------------------- list komponent
const sw = (name: string, light = true) => `<div class="sw"><i style="background:var(${name})"></i><span>${name.replace('--', '')}</span></div>`;
function sheetCol(theme: Theme): string {
  const states = (cls: string, label: string, extra = '') => ['', 'is-hover', 'is-pressed', 'active', 'is-disabled'].map((s) => `<button class="${cls} ${s}" ${s === 'is-disabled' ? 'disabled' : ''}>${label}${extra}</button>`).join('');
  return `<div class="theme-col" data-theme="${theme}">
    <h1>${theme === 'light' ? 'Světlý režim' : 'Tmavý režim'}</h1>

    <div class="group"><h4>Barvy</h4><div class="swatches">
      ${['--bg', '--surface-solid', '--text-1', '--text-2', '--text-3', '--accent', '--ok', '--warn', '--err'].map((n) => sw(n)).join('')}</div>
      <div class="swatches">${['--draw-paper', '--draw-wall', '--draw-partition', '--draw-ink', '--draw-dim', '--draw-dim-est', '--draw-room', '--draw-select'].map((n) => sw(n)).join('')}</div></div>

    <div class="group"><h4>Typografie</h4>
      <div class="type-row"><small>28 / bold</small><span style="font:700 28px var(--font-display);letter-spacing:-.02em">Půdorys 1. NP</span></div>
      <div class="type-row"><small>20 / semibold</small><span style="font:600 20px var(--font-display)">Obývák</span></div>
      <div class="type-row"><small>15 / regular</small><span>Klepněte Pencilem a začněte kreslit zeď</span></div>
      <div class="type-row"><small>13 / medium</small><span style="font-size:13px;font-weight:500;color:var(--text-2)">Při změně se posune oba konce</span></div>
      <div class="type-row"><small>mono 17</small><span class="mono" style="font-size:17px">423,5 &nbsp; 1 250 &nbsp; 32,40 m²</span></div></div>

    <div class="group"><h4>Tlačítka · výchozí / hover / stisk / aktivní / zakázané</h4>
      <div class="state-grid"><span class="cap">výchozí</span><span class="cap">hover</span><span class="cap">stisk</span><span class="cap">aktivní</span><span class="cap">zakázané</span>
        ${states('btn', 'Zrušit')}${states('btn primary', 'OK')}${states('btn ghost', 'Další')}</div></div>

    <div class="group"><h4>Nástroje</h4><div class="demo" style="padding:12px">
      ${['', 'is-hover', 'is-pressed', 'active', 'is-disabled'].map((s) => `<button class="tool ${s}">${icon('wall', 26)}</button>`).join('')}</div></div>

    <div class="group"><h4>Ikony (Lucide styl, tah 1,75)</h4><div class="icons">
      ${['select', 'wall', 'room', 'window', 'door', 'opening', 'dimension', 'text', 'undo', 'redo', 'export', 'layers', 'ruler', 'split', 'flip', 'trash'].map((n) => `<div>${icon(n, 26)}${n}</div>`).join('')}</div></div>

    <div class="group"><h4>Pole, segmenty, přepínač, stavy kót</h4><div class="demo" style="flex-direction:column;align-items:stretch;max-width:420px">
      <label class="field"><span class="pre">Tloušťka</span><input class="num" value="30" /><span class="unit">cm</span></label>
      <label class="field focus"><span class="pre">Délka (zaostřeno)</span><input class="num" value="423,5" /><span class="unit">cm</span></label>
      <label class="field est"><span class="pre">Odhad</span><input class="num" value="~52,5" /><span class="unit">cm</span></label>
      <label class="field err"><span class="pre">Chyba</span><input class="num" value="0" /><span class="unit">cm</span></label>
      <div class="seg"><button>Začátek</button><button class="on">Oba konce</button><button>Konec</button><button disabled>Zakázané</button></div>
      <div class="line"><button class="switch on"></button><button class="switch"></button><button class="switch is-disabled"></button>
        <span class="chip ok">změřeno</span><span class="chip warn">odhad</span><span class="chip err">kolize</span><span class="chip neutral">dopočteno</span></div></div></div>

    <div class="group"><h4>Číselná klávesnice · průvodce</h4><div class="demo">${keypad()}${wizard()}</div></div>
    <div class="group"><h4>Menu, toasty</h4><div class="demo">${menu()}<div class="line" style="flex-direction:column;align-items:flex-start">${toast('ok', 'Uloženo')}${toast('warn', 'Obvod nesedí o 1,8 cm', 'Zobrazit')}${toast('err', 'Dveře kolidují s oknem')}</div></div></div>
    <div class="group"><h4>Prázdný stav</h4><div class="demo" style="justify-content:center">${empty()}</div></div>

    <div class="group"><h4>Výkres: styl čar a kót</h4><div class="drawing-demo app" data-theme="${theme}"><canvas data-plan></canvas></div></div>
  </div>`;
}

const root = document.getElementById('root')!;
if (view === 'app') {
  const theme = (themeParam as Theme) || 'light';
  document.body.dataset.theme = theme;
  root.innerHTML = appScreen(theme, scene);
} else {
  document.body.style.overflow = 'auto';
  root.style.height = 'auto';
  root.innerHTML = `<div class="sheet-root">${(themeParam ? [themeParam as Theme] : (['light', 'dark'] as Theme[])).map(sheetCol).join('')}</div>`;
  if (themeParam) (root.firstElementChild as HTMLElement).style.gridTemplateColumns = '1fr';
}
document.fonts?.ready.then(() => paint(root));
requestAnimationFrame(() => paint(root));
window.addEventListener('resize', () => paint(root));
