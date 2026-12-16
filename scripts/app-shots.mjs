import { chromium } from '@playwright/test';
const base = process.argv[2] ?? 'http://localhost:5173';
const only = process.argv[3];
const vps = { ipad: [1180, 820], portrait: [820, 1180], pro: [1366, 1024] };
const scenes = ['empty', 'select', 'wall', 'measure', 'opening', 'closure', 'export', 'menu'];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
for (const [vn, [w, h]] of Object.entries(vps)) for (const theme of ['light', 'dark']) for (const sc of scenes) {
  const name = `app-${vn}-${sc}-${theme}`;
  if (only && !name.includes(only)) continue;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: theme });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.addInitScript((t) => { localStorage.clear(); localStorage.setItem('pudorys.theme', t); }, theme);
  await page.goto(base + '/');
  await page.waitForFunction(() => window.__app);
  if (sc !== 'empty') {
    await page.evaluate(async () => {
      const m = await import('/src/design/sample.ts');
      const app = window.__app;
      app.replaceFloor(m.sampleFloor());
      const xs = app.floor.nodes.map((n) => n.x), ys = app.floor.nodes.map((n) => n.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const W = innerWidth, H = innerHeight, L = 110, R = 340, T = 90, B = 40;
      const s = Math.min((W - L - R) / (maxX - minX + 1600), (H - T - B) / (maxY - minY + 1600));
      app.view = { scale: s, ox: L + (W - L - R - (maxX - minX) * s) / 2 - minX * s, oy: T + (H - T - B - (maxY - minY) * s) / 2 - minY * s };
      app.setTool(window.__sc === 'wall' ? 'wall' : 'select');
    });
  }
  await page.evaluate((s) => {
    const app = window.__app;
    if (s === 'select') { const w = app.floor.walls.find((x) => x.type === 'loadBearing') ?? app.floor.walls[0]; app.select.selection = { kind: 'wall', id: w.id }; app.touch(); }
    if (s === 'wall') app.setTool('wall');
    if (s === 'opening') { const o = app.floor.openings.find((x) => x.kind === 'window'); if (o) { app.select.selection = { kind: 'opening', id: o.id }; app.touch(); } }
    if (s === 'measure') { app.setTool('select'); app.startWizard(); }
    if (s === 'closure') app.showClosure = true;
    if (s === 'export') app.showExport = true;
    if (s === 'menu') { const w = app.floor.walls[0]; app.select.selection = { kind: 'wall', id: w.id }; app.touch(); app.menu = { x: innerWidth * 0.5, y: innerHeight * 0.4 }; }
  }, sc);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `design-shots/${name}.png` });
  console.log(name, errs.length ? 'ERR ' + errs.join(' | ') : 'ok');
  await ctx.close();
}
await browser.close();
