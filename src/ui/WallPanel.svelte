<script lang="ts">
  import type { WallType, Justify } from '../core/model';
  import type { AppState } from './store.svelte';
  import { fmtCm, parseCm } from '../core/units';
  import Icon from './Icon.svelte';

  let { app }: { app: AppState } = $props();
  const w = $derived(app.selectedWall);
  const types: [WallType, string][] = [['exterior', 'Obvodová'], ['loadBearing', 'Nosná'], ['partition', 'Příčka'], ['drywall', 'SDK']];
  const justs: [Justify, string][] = [['inner', 'Vnitřní líc'], ['center', 'Osa'], ['outer', 'Vnější líc']];
  const presets = [75, 100, 150, 200, 250, 300, 400, 500]; // mm
  let custom = $state('');
  function applyCustom() {
    const v = parseCm(custom);
    if (v >= 20 && v <= 2000) { app.setWall({ thickness: v }); custom = ''; }
  }
</script>

{#if w}
  <aside class="props panel" aria-label="Vlastnosti zdi">
    <header><h3>Zeď {w.id}</h3><span class="chip {w.thickness.status === 'estimated' ? 'warn' : 'ok'}">{w.thickness.status === 'estimated' ? 'odhad' : 'změřeno'}</span></header>
    <div class="sect tight">
      <div class="stat"><span>Délka čáry</span><b>{fmtCm(app.selectedLength)} cm</b></div>
      <div class="stat"><span>Tloušťka</span><b class:est={w.thickness.status === 'estimated'}>{fmtCm(w.thickness.value)} cm</b></div>
    </div>
    <div class="sect"><div class="label">Typ zdi</div>
      <div class="seg wrap">{#each types as [v, n]}<button class:on={w.type === v} onclick={() => app.setWall({ type: v })}>{n}</button>{/each}</div>
    </div>
    <div class="sect"><div class="label">Tloušťka (cm)</div>
      <div class="seg wrap">{#each presets as t}<button class:on={w.thickness.value === t} onclick={() => app.setWall({ thickness: t })}>{fmtCm(t)}</button>{/each}</div>
      <label class="field"><span class="pre">Jiná</span><input class="num" inputmode="decimal" placeholder="—" bind:value={custom} onkeydown={(e) => e.key === 'Enter' && applyCustom()} /><span class="unit">cm</span>
        {#if custom}<button class="go" onclick={applyCustom}>OK</button>{/if}</label>
    </div>
    <div class="sect"><div class="label">Kreslená čára je</div>
      <div class="seg">{#each justs as [v, n]}<button class:on={w.justify === v} onclick={() => app.setWall({ justify: v })}>{n}</button>{/each}</div>
    </div>
    <div style="display:flex;gap:8px">
      <button class="btn" style="flex:1" onclick={() => app.splitSelected()}><Icon name="split" size={20} />Rozdělit</button>
      <button class="btn danger icon" aria-label="Smazat zeď" onclick={() => app.deleteSelected()}><Icon name="trash" size={20} /></button>
    </div>
  </aside>
{:else if app.selection?.kind === 'node'}
  {@const n = app.floor.nodes.find((x) => x.id === app.selection!.id)}
  {#if n}
    <aside class="props panel">
      <header><h3>Uzel {n.id}</h3></header>
      <div class="sect tight">
        <div class="stat"><span>X</span><b>{fmtCm(n.x)} cm</b></div>
        <div class="stat"><span>Y</span><b>{fmtCm(n.y)} cm</b></div>
      </div>
      <p class="hint">Tažením uzel posunete; puštěním na jiný uzel je spojíte.</p>
    </aside>
  {/if}
{/if}
