<script lang="ts">
  import type { AppState } from './store.svelte';
  import { fmtCm, parseCm } from '../core/units';
  let { app }: { app: AppState } = $props();
  const r = $derived(app.selectedRoom);
  const types: [string, string][] = [
    ['living', 'Obývák'], ['kitchen', 'Kuchyň'], ['bedroom', 'Ložnice'], ['bathroom', 'Koupelna'],
    ['wc', 'WC'], ['hall', 'Chodba'], ['pantry', 'Spíž'], ['office', 'Pracovna'], ['other', 'Jiná'],
  ];
  let name = $state('');
  let height = $state('');
  $effect(() => { height = r?.height ? fmtCm(r.height) : ''; });
  function applyHeight() { const v = parseCm(height); if (v >= 1000 && v <= 6000) app.setRoom({ height: v }); }
  $effect(() => { name = r?.name ?? ''; });
  const fmt = (v: number) => v.toFixed(2).replace('.', ',');
  const m = (v: number) => fmt(v / 1000).replace(',00', '');
  const band = (from: number, to: number) => (from === 0 ? 'pod ' + m(to) + ' m' : !Number.isFinite(to) ? 'od ' + m(from) + ' m' : m(from) + '–' + m(to) + ' m');
</script>

{#if r}
  <aside class="props panel" aria-label="Vlastnosti místnosti">
    <header><h3>{r.name || 'Místnost'}</h3></header>
    <div class="sect tight">
      <div class="stat"><span>Plocha</span><b>{fmt(r.area)} m²</b></div>
      <div class="stat"><span>Obvod</span><b>{fmt(r.perimeter)} m</b></div>
      {#each r.bands as b}<div class="stat"><span>Plocha {band(b.from, b.to)}</span><b>{fmt(b.area)} m²</b></div>{/each}
    </div>
    <div class="sect"><div class="label">Typ</div>
      <div class="seg wrap">{#each types as [v, n]}<button class:on={r.type === v} onclick={() => app.setRoom({ type: v, name: n })}>{n}</button>{/each}</div>
    </div>
    <div class="sect"><div class="label">Název</div>
      <label class="field plain"><input placeholder="např. Dětský pokoj" bind:value={name} onkeydown={(e) => e.key === 'Enter' && app.setRoom({ name })} onblur={() => name !== r.name && app.setRoom({ name })} /></label>
    </div>
    <div class="sect"><div class="label">Výška místnosti</div>
      <label class="field"><input class="num" inputmode="decimal" placeholder="260" bind:value={height} onkeydown={(e) => e.key === 'Enter' && applyHeight()} onblur={applyHeight} /><span class="unit">cm</span></label>
    </div>
  </aside>
{/if}
