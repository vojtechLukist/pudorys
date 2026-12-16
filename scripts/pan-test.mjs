import { chromium } from '@playwright/test';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
for (const [w,h,n] of [[1180,820,'ipad'],[820,1180,'portrait']]) {
  const page = await (await browser.newContext({ viewport:{width:w,height:h}, deviceScaleFactor:1 })).newPage();
  await page.goto('http://localhost:5173/'); await page.waitForFunction(() => window.__app);
  await page.evaluate(async () => {
    const m = await import('/src/design/sample.ts'); const app = window.__app;
    app.replaceFloor(m.sampleFloor()); app.view = { scale: 0.1, ox: 220, oy: 160 }; app.setTool('select'); app.startWizard();
  });
  await page.waitForTimeout(900);
  const r = await page.evaluate(() => { const a = window.__app; const d = document.querySelector('.dock').getBoundingClientRect(); const w = a.floor.walls.find(x=>x.id===a.dimEdit?.wallId); const pts=[w.a,w.b].map(id=>a.floor.nodes.find(n=>n.id===id)).map(n=>({x:n.x*a.view.scale+a.view.ox,y:n.y*a.view.scale+a.view.oy})); return { dock:[d.left,d.top], pts }; });
  console.log(n, JSON.stringify(r));
  await page.screenshot({ path: `design-shots/pan-${n}.png` });
}
await browser.close();
