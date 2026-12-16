import { chromium } from '@playwright/test';
const base = process.argv[2] ?? 'http://localhost:5173';
const only = process.argv[3];
const vps = { ipad: [1180, 820], portrait: [820, 1180], pro: [1366, 1024] };
const jobs = [];
for (const [n, [w, h]] of Object.entries(vps)) for (const theme of ['light', 'dark']) for (const scene of ['edit', 'measure']) jobs.push({ name: `${n}-${scene}-${theme}`, w, h, url: `/design.html?view=app&scene=${scene}&theme=${theme}` });
for (const theme of ['light', 'dark']) {
  jobs.push({ name: `ipad-empty-${theme}`, w: 1180, h: 820, url: `/design.html?view=app&scene=empty&theme=${theme}` });
  jobs.push({ name: `ipad-export-${theme}`, w: 1180, h: 820, url: `/design.html?view=app&scene=export&theme=${theme}` });
  jobs.push({ name: `ipad-menu-${theme}`, w: 1180, h: 820, url: `/design.html?view=app&scene=menu&theme=${theme}` });
  jobs.push({ name: `sheet-${theme}`, w: 1180, h: 820, full: true, url: `/design.html?view=sheet&theme=${theme}` });
}
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
for (const j of jobs) {
  if (only && !j.name.includes(only)) continue;
  const page = await browser.newPage({ viewport: { width: j.w, height: j.h }, deviceScaleFactor: 2 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.goto(base + j.url); await page.waitForTimeout(500);
  await page.screenshot({ path: `design-shots/${j.name}.png`, fullPage: !!j.full });
  console.log(j.name, errs.length ? 'ERR ' + errs.join(' | ') : 'ok');
  await page.close();
}
await browser.close();
