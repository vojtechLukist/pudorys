<script lang="ts">
  import { OPENING_NAMES, type OpeningKind } from '../core/model';
  import type { AppState } from './store.svelte';
  import { fmtCm, parseCm } from '../core/units';
  import Icon from './Icon.svelte';

  let { app }: { app: AppState } = $props();
  const o = $derived(app.selectedOpening);
  const kinds: OpeningKind[] = ['window', 'balconyDoor', 'door', 'slidingDoor', 'passage'];
  const widths = [600, 700, 800, 900, 1000, 1200, 1500, 2000];
  const heights = [1200, 1500, 2000, 2100];
  const sills = [0, 60, 90, 100, 120].map((c) => c * 10);
  let custom = $state('');
  let customSill = $state('');
  function applySill() {
    const v = parseCm(customSill);
    if (v >= 0 && v <= 4000) { app.setOpening({ sill: v }); customSill = ''; }
  }
  function applyWidth() {
    const v = parseCm(custom);
    if (v >= 100 && v <= 6000) { app.setOpening({ width: v }); custom = ''; }
  }
  const hasSill = $derived(o ? ['window', 'balconyDoor', 'niche'].includes(o.kind) : false);
  const hinged = $derived(!!o?.hinge);
</script>

{#if o}
  <aside class="props panel" aria-label="Vlastnosti otvoru">
    <header><h3>{OPENING_NAMES[o.kind]} {o.id}</h3></header>
    {#if app.selectedOpeningProblems.length}
      <div class="notice err"><Icon name="alert" size={20} /><span>{app.selectedOpeningProblems.join(' · ')}</span></div>
    {/if}
    <div class="sect"><div class="label">Druh</div>
      <div class="seg wrap">{#each kinds as k}<button class:on={o.kind === k} onclick={() => app.setOpening({ kind: k })}>{OPENING_NAMES[k]}</button>{/each}</div>
    </div>
    {#if hinged}
      <div class="sect"><div class="label">Dveře</div>
        <button class="btn" onclick={() => app.setOpening({ flipHinge: true })}><Icon name="flip" size={20} />Panty u rohu {o.hinge === 'a' ? 'A' : 'B'}</button>
        <button class="btn" onclick={() => app.setOpening({ flipSwing: true })}><Icon name="flip" size={20} />Otevírání: {app.selectedSwingInside === null ? (o.swing === 'left' ? 'doleva' : 'doprava') : app.selectedSwingInside ? 'do místnosti' : 'ven'}</button>
      </div>
    {/if}
    <div class="sect"><div class="label">Šířka · {fmtCm(o.width.value)} cm</div>
      <div class="seg wrap">{#each widths as t}<button class:on={o.width.value === t} onclick={() => app.setOpening({ width: t })}>{fmtCm(t)}</button>{/each}</div>
      <label class="field"><span class="pre">Jiná</span><input class="num" inputmode="decimal" placeholder="—" bind:value={custom} onkeydown={(e) => e.key === 'Enter' && applyWidth()} /><span class="unit">cm</span>{#if custom}<button class="go" onclick={applyWidth}>OK</button>{/if}</label>
    </div>
    <div class="sect"><div class="label">Výška</div>
      <div class="seg wrap">{#each heights as t}<button class:on={o.height === t} onclick={() => app.setOpening({ height: t })}>{fmtCm(t)}</button>{/each}</div>
    </div>
    {#if hasSill}
      <div class="sect"><div class="label">Výška od země · {fmtCm(o.sill)} cm</div>
        <div class="seg wrap">{#each sills as t}<button class:on={o.sill === t} onclick={() => app.setOpening({ sill: t })}>{fmtCm(t)}</button>{/each}</div>
        <label class="field"><span class="pre">Jiná</span><input class="num" inputmode="decimal" placeholder="—" bind:value={customSill} onkeydown={(e) => e.key === 'Enter' && applySill()} /><span class="unit">cm</span>{#if customSill}<button class="go" onclick={applySill}>OK</button>{/if}</label>
        <div class="hint">Horní hrana od země: {fmtCm(o.sill + o.height)} cm</div>
      </div>
    {/if}
    <div class="sect"><div class="label">Vzdálenost od rohů</div>
      <div class="seg">
        <button onclick={() => app.openOpeningDim(o.id, 'offA')}>od A</button>
        <button onclick={() => app.openOpeningDim(o.id, 'width')}>šířka</button>
        <button onclick={() => app.openOpeningDim(o.id, 'offB')}>od B</button>
      </div>
    </div>
    <button class="btn danger" onclick={() => app.deleteOpening()}><Icon name="trash" size={20} />Smazat otvor</button>
  </aside>
{/if}
