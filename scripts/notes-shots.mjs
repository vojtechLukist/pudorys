import { chromium } from '@playwright/test';
const base = process.argv[2] ?? 'http://localhost:5173';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, colorScheme: theme });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.addInitScript((t) => { localStorage.clear(); localStorage.setItem('pudorys.theme', t); }, theme);
  await page.goto(base + '/');
  await page.waitForFunction(() => window.__app);
  await page.evaluate(async () => {
    const m = await import('/src/design/sample.ts'); const app = window.__app;
    app.replaceFloor(m.sampleFloor());
    const xs = app.floor.nodes.map((n) => n.x), ys = app.floor.nodes.map((n) => n.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const W = innerWidth, H = innerHeight, L = 110, R = 340, T = 90, B = 40;
    const s = Math.min((W - L - R) / (maxX - minX + 1600), (H - T - B) / (maxY - minY + 1600));
    app.view = { scale: s, ox: L + (W - L - R - (maxX - minX) * s) / 2 - minX * s, oy: T + (H - T - B - (maxY - minY) * s) / 2 - minY * s };
    window.__b = { minX, maxX, minY, maxY };
    app.setTool('note');
  });
  const pos = (wx, wy) => page.evaluate(([x, y]) => { const v = window.__app.view; return { x: x * v.scale + v.ox, y: y * v.scale + v.oy }; }, [wx, wy]);
  async function insert(kind, wx, wy, text) {
    await page.evaluate((k) => window.__app.setNoteKind(k), kind);
    const p = await pos(wx, wy);
    await page.mouse.click(p.x, p.y);
    const focused = await page.evaluate(() => document.activeElement?.tagName);
    if (focused !== 'TEXTAREA') console.log('!! textarea nemá fokus:', focused);
    await page.keyboard.type(text);
  }
  const b = await page.evaluate(() => window.__b);
  await insert('title', b.minX + 1500, b.minY - 700, '1.NP');
  await page.mouse.click(30, 700); // klepnutí mimo = dopsání (nevloží novou)
  await insert('label', b.minX + 2500, b.minY + 1800, 'zde rozvaděč\nvlhká zeď');
  await page.mouse.click(30, 700);
  await insert('callout', b.maxX - 2000, b.maxY + 900, 'přeměřit okno');
  await page.mouse.click(30, 700);
  await insert('workNote', b.minX + 800, b.maxY - 1200, 'zkontrolovat');
  const state = await page.evaluate(() => JSON.stringify(window.__app.floor.annotations.map((a) => [a.kind, a.text, a.size, a.anchor?.type ?? null])));
  console.log(theme, state);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `design-shots/notes-${theme}.png` });
  console.log(theme, errs.length ? 'ERR ' + errs.join(' | ') : 'ok');
  await ctx.close();
}
await browser.close();
