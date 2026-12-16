<script lang="ts">
  import { suggestDenom, type Denom, type PaperName } from '../core/export';
  import type { AppState } from './store.svelte';
  import { drawPreview, exportPdf, exportPng, exportSvg, layoutFor, type ExportOpts } from './exporter';
  import { exportJson, saveFile } from './files';
  import Icon from './Icon.svelte';

  let { app }: { app: AppState } = $props();
  let paper = $state<PaperName>('A4');
  let denom = $state<Denom | null>(null); // null = podle toho, co se vejde
  let page = $state<'plan' | 'table'>('plan');
  let work = $state(false);
  const hasWork = $derived((app.floor.annotations ?? []).some((a) => a.kind === 'workNote'));
  let busy = $state(false);
  let msg = $state('');
  let canvas: HTMLCanvasElement | undefined = $state();

  const eff = $derived<Denom>(denom ?? suggestDenom(app.floor, paper));
  const opts = $derived<ExportOpts>({ paper, denom: eff, project: app.projectName, work });
  const lay = $derived(app.showExport ? layoutFor(app.floor, opts) : null);

  $effect(() => {
    void app.rev; void page;
    if (!app.showExport || !canvas) return;
    drawPreview(canvas, app.floor, opts, page, 480);
  });

  const stem = $derived((app.projectName || 'pudorys').replace(/[^\p{L}\p{N}_-]+/gu, '_'));
  async function run(kind: 'pdf' | 'svg' | 'png' | 'json') {
    busy = true; msg = '';
    try {
      const fn = `${stem}-1-${eff}`;
      const r = kind === 'pdf' ? await saveFile(`${fn}.pdf`, await exportPdf(app.floor, opts))
        : kind === 'svg' ? await saveFile(`${fn}.svg`, exportSvg(app.floor, opts))
        : kind === 'png' ? await saveFile(`${fn}.png`, await exportPng(app.floor, opts))
        : await saveFile(`${stem}.pudorys`, exportJson(app.floor, app.projectName));
      msg = r === 'saved' ? 'Uloženo' : r === 'copied' ? 'Zkopírováno do schránky' : 'Uložení se nepodařilo';
    } catch (e) { msg = 'Export se nepodařil: ' + (e as Error).message; }
    busy = false;
  }
</script>

{#if app.showExport}
  <div class="scrim" role="presentation" onpointerdown={(e) => { if (e.target === e.currentTarget) app.showExport = false; }}>
    <div class="dialog" role="dialog" tabindex="-1" aria-label="Export">
      <header><h2>Export</h2><button class="btn icon ghost" aria-label="Zavřít" onclick={() => (app.showExport = false)}><Icon name="x" /></button></header>
      <div class="sect"><div class="label">Název projektu (do razítka)</div>
        <label class="field plain"><input value={app.projectName} oninput={(e) => app.setProjectName((e.target as HTMLInputElement).value)} /></label></div>
      <div class="grid2">
        <div class="sect"><div class="label">Měřítko</div>
          <div class="seg"><button class:on={eff === 50} onclick={() => (denom = 50)}>1:50</button><button class:on={eff === 100} onclick={() => (denom = 100)}>1:100</button></div></div>
        <div class="sect"><div class="label">Papír</div>
          <div class="seg"><button class:on={paper === 'A4'} onclick={() => (paper = 'A4')}>A4</button><button class:on={paper === 'A3'} onclick={() => (paper = 'A3')}>A3</button></div></div>
      </div>
      {#if lay && !lay.fits}<div class="notice err"><Icon name="alert" size={20} /><span>V měřítku 1:{eff} se půdorys na {paper} nevejde. Zkuste 1:100 nebo A3.</span></div>{/if}
      {#if hasWork}<div class="row"><span>Tisknout pracovní poznámky</span><button class="switch" class:on={work} role="switch" aria-label="Tisknout pracovní poznámky" aria-checked={work} onclick={() => (work = !work)}></button></div>{/if}
      <div class="seg tabs">
        <button class:on={page === 'plan'} onclick={() => (page = 'plan')}>List 1: půdorys</button>
        <button class:on={page === 'table'} onclick={() => (page = 'table')}>List 2: místnosti</button>
      </div>
      <div class="preview"><div class="sheet"><canvas bind:this={canvas}></canvas></div></div>
      <footer>
        <button class="btn primary" disabled={busy} onclick={() => run('pdf')}>PDF</button>
        <button class="btn" disabled={busy} onclick={() => run('svg')}>SVG</button>
        <button class="btn" disabled={busy} onclick={() => run('png')}>PNG</button>
        <button class="btn" disabled={busy} onclick={() => run('json')}>Projekt</button>
      </footer>
      {#if msg}<div class="notice ok"><Icon name="check" size={20} /><span>{msg}</span></div>{/if}
      <div class="fine">{denom === null ? 'Měřítko vybráno automaticky (nejhrubší, které se vejde). ' : ''}PDF má 2 listy: půdorys a tabulku místností. Odhady jsou oranžové, se značkou „~“. SVG je vektorový výkres prvního listu.</div>
    </div>
  </div>
{/if}
